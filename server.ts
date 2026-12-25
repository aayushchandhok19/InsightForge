import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import ExcelJS from 'exceljs';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { db, ensureUserCompany, getOrCreateDemoUser, hashPassword, initDatabase, logAudit, verifyPassword } from './server/db.ts';
import { getNifty100LiveSnapshot, getNiftyCompanyHistory } from './server/nifty100.ts';

dotenv.config();
initDatabase();

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24; // 24h

interface TokenPayload {
  userId: string;
  email: string;
  isDemo: boolean;
  exp: number;
}

function signToken(payload: Omit<TokenPayload, 'exp'>): string {
  const full: TokenPayload = { ...payload, exp: Date.now() + TOKEN_TTL_MS };
  const encoded = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.exp || Date.now() > parsed.exp || !parsed.userId) return null;
    return parsed;
  } catch {
    return null;
  }
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function issueSessionToken(payload: Omit<TokenPayload, 'exp'>): string {
  const token = signToken(payload);
  const exp = Date.now() + TOKEN_TTL_MS;
  db.prepare(
    'INSERT OR REPLACE INTO user_sessions (token_hash, user_id, expires_at, revoked, created_at) VALUES (?, ?, ?, 0, ?)'
  ).run(hashToken(token), payload.userId, exp, new Date().toISOString());
  return token;
}

interface AuthedRequest extends Request {
  auth?: TokenPayload;
  rawToken?: string;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session token' });
    return;
  }
  const sess = db
    .prepare('SELECT revoked, expires_at FROM user_sessions WHERE token_hash = ?')
    .get(hashToken(token)) as { revoked: number; expires_at: number } | undefined;
  if (sess && (sess.revoked === 1 || Date.now() > sess.expires_at)) {
    res.status(401).json({ error: 'Session has been revoked or expired' });
    return;
  }
  req.auth = payload;
  req.rawToken = token;
  next();
}

function loadUserProfile(userId: string) {
  const user = db.prepare('SELECT id, email, is_demo, created_at FROM users WHERE id = ?').get(userId) as
    | { id: string; email: string; is_demo: number; created_at: string }
    | undefined;
  if (!user) return null;
  const profile = db
    .prepare('SELECT full_name, organization, role_title, pii_masking_default FROM user_profiles WHERE user_id = ?')
    .get(userId) as
    | { full_name: string; organization: string; role_title: string; pii_masking_default: number }
    | undefined;
  const ws = db.prepare('SELECT id, name FROM workspaces WHERE owner_user_id = ? LIMIT 1').get(userId) as
    | { id: string; name: string }
    | undefined;
  if (!ws || !profile) return null;
  const comp = ensureUserCompany(user.id, profile.organization);
  return {
    id: user.id,
    email: user.email,
    fullName: profile.full_name,
    organization: profile.organization,
    roleTitle: profile.role_title,
    workspaceId: ws.id,
    workspaceName: ws.name,
    companyId: comp.companyId,
    companyName: comp.companyName,
    companyRole: comp.role,
    isDemo: Boolean(user.is_demo),
    piiMaskingDefault: Boolean(profile.pii_masking_default),
    createdAt: user.created_at,
  };
}

const registerSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(8).max(128),
  fullName: z.string().min(2).max(100),
  organization: z.string().max(120).optional().default(''),
  roleTitle: z.string().max(80).optional().default('Business Analyst'),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const projectCreateSchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().max(600).optional().default(''),
  industry: z.string().max(100).optional().default('Operations'),
});

const datasetUploadSchema = z.object({
  projectId: z.string().min(1),
  name: z.string().min(2).max(140),
  domain: z.enum(['sales', 'inventory', 'supply_chain', 'customer', 'hr', 'operations', 'general', 'unified']),
  sourceType: z.enum(['synthetic_demo', 'user_uploaded', 'public_dataset']),
  sourceName: z.string().min(1).max(160),
  sourceUrl: z.string().url().optional().or(z.literal('')),
  license: z.string().max(120).optional(),
  description: z.string().max(600).optional().default(''),
  dateRangeStart: z.string().optional(),
  dateRangeEnd: z.string().optional(),
  columns: z.array(z.string().min(1).max(120)).min(1).max(150),
  rows: z.array(z.record(z.string(), z.any())).min(1).max(15000),
  isOriginal: z.boolean().optional().default(true),
  parentDatasetId: z.string().optional(),
  qualityScore: z.number().min(0).max(100).optional().default(100),
  columnMapping: z.record(z.string(), z.string()).optional(),
  originalFilename: z.string().max(200).optional(),
  mimeType: z.string().max(100).optional(),
  sizeBytes: z.number().int().min(0).optional(),
});

const analysisSaveSchema = z.object({
  projectId: z.string().min(1),
  datasetId: z.string().min(1),
  datasetName: z.string().min(1),
  domain: z.string().min(1),
  question: z.string().min(3).max(500),
  summary: z.string().max(1200),
  sufficientData: z.boolean(),
  result: z.record(z.string(), z.any()),
  recommendations: z.array(
    z.object({
      id: z.string(),
      problem: z.string(),
      evidence: z.string(),
      kpi: z.string(),
      action: z.string(),
      priority: z.string(),
      expectedDirection: z.string(),
      dependencies: z.string(),
      risks: z.string(),
      limitations: z.string(),
    })
  ).optional().default([]),
});

const reportSaveSchema = z.object({
  projectId: z.string().min(1),
  datasetId: z.string().min(1),
  datasetName: z.string().min(1),
  title: z.string().min(2).max(200),
  format: z.enum(['pdf', 'xlsx', 'csv']),
  sectionsIncluded: z.number().int().min(1).max(30),
});

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '25mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'insightforge-api' });
});

// Public data sources catalog (non-sensitive reference metadata)
app.get('/api/data-sources', (_req, res) => {
  const rows = db
    .prepare('SELECT id, source_type as sourceType, name, url, license, description, created_at as createdAt FROM data_sources ORDER BY name')
    .all();
  res.json({ sources: rows });
});

// Live NIFTY 100 Market Intelligence Proxy (strictly allowlisted NSE symbols, 60s cache)
app.get('/api/market/nifty100', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const snapshot = await getNifty100LiveSnapshot(force);
    res.json({
      ...snapshot,
      sources: [
        {
          name: 'Yahoo Finance Chart API (v8)',
          url: 'https://query1.finance.yahoo.com/v8/finance/chart/RELIANCE.NS',
          role: 'Live/last-traded NSE equity & ^CNX100 index quotes, 52W range, volume, OHLCV history',
        },
        {
          name: 'NSE Indices Ltd. (Official Reference)',
          url: 'https://www.niftyindices.com/indices/equity/broad-based-indices/nifty-100',
          role: 'NIFTY 100 constituent universe methodology (NIFTY 50 + NIFTY Next 50)',
        },
        {
          name: 'National Stock Exchange of India (NSE)',
          url: 'https://www.nseindia.com/',
          role: 'Primary exchange reference (direct API blocks automated clients via HTTP 403)',
        },
      ],
    });
  } catch (err) {
    console.error('NIFTY 100 snapshot failed:', err);
    res.status(502).json({ error: 'Unable to fetch live NIFTY 100 market data right now.' });
  }
});

app.get('/api/market/nifty100/:symbol', async (req, res) => {
  try {
    const symbol = String(req.params.symbol || '').trim().toUpperCase();
    const range = typeof req.query.range === 'string' ? req.query.range : '6mo';
    if (!/^[A-Z0-9&-]{1,20}$/.test(symbol)) {
      res.status(400).json({ error: 'Invalid NSE ticker symbol format.' });
      return;
    }
    const detail = await getNiftyCompanyHistory(symbol, range);
    if (!detail) {
      res.status(404).json({ error: 'Symbol is not in the allowlisted NIFTY 100 constituent universe.' });
      return;
    }
    res.json(detail);
  } catch (err) {
    console.error('NIFTY 100 history failed:', err);
    res.status(502).json({ error: 'Unable to fetch company historical price series.' });
  }
});

// Auth: seamless demo workspace session
app.post('/api/auth/demo', (_req, res) => {
  const demo = getOrCreateDemoUser();
  const token = issueSessionToken({ userId: demo.id, email: demo.email, isDemo: true });
  res.json({ token, user: demo });
});

// Auth: register private user account
app.post('/api/auth/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration details' });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  const now = new Date().toISOString();
  const userId = crypto.randomUUID();
  const workspaceId = crypto.randomUUID();
  const projectId = crypto.randomUUID();
  const passwordHash = hashPassword(parsed.data.password);

  db.prepare('INSERT INTO users (id, email, password_hash, is_demo, created_at) VALUES (?, ?, ?, 0, ?)').run(
    userId,
    email,
    passwordHash,
    now
  );
  db.prepare(
    'INSERT INTO user_profiles (user_id, full_name, organization, role_title, pii_masking_default, updated_at) VALUES (?, ?, ?, ?, 1, ?)'
  ).run(userId, parsed.data.fullName.trim(), parsed.data.organization.trim(), parsed.data.roleTitle.trim(), now);
  db.prepare('INSERT INTO workspaces (id, owner_user_id, name, created_at) VALUES (?, ?, ?, ?)').run(
    workspaceId,
    userId,
    `${parsed.data.fullName.trim()}'s Workspace`,
    now
  );
  db.prepare(
    'INSERT INTO projects (id, workspace_id, owner_user_id, name, description, industry, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    projectId,
    workspaceId,
    userId,
    'My Operations Analytics Project',
    'Private workspace project for uploaded CSV/XLSX datasets, diagnostics, and reports.',
    'General Business Operations',
    now,
    now
  );

  ensureUserCompany(userId, parsed.data.organization.trim() || `${parsed.data.fullName.trim()} Org`);
  logAudit(userId, 'USER_REGISTER', 'user', userId, 'Created new user account, company tenant, and workspace');
  const user = loadUserProfile(userId);
  const token = issueSessionToken({ userId, email, isDemo: false });
  res.status(201).json({ token, user });
});

// Auth: login
app.post('/api/auth/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required' });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  const row = db
    .prepare('SELECT id, email, password_hash, is_demo FROM users WHERE email = ?')
    .get(email) as { id: string; email: string; password_hash: string; is_demo: number } | undefined;

  if (!row || row.is_demo === 1 || !verifyPassword(parsed.data.password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }
  logAudit(row.id, 'USER_LOGIN', 'user', row.id);
  const user = loadUserProfile(row.id);
  const token = issueSessionToken({ userId: row.id, email: row.email, isDemo: false });
  res.json({ token, user });
});

// Auth: logout & revoke session token
app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  if (req.rawToken) {
    db.prepare('UPDATE user_sessions SET revoked = 1 WHERE token_hash = ?').run(hashToken(req.rawToken));
  }
  logAudit(req.auth!.userId, 'USER_LOGOUT', 'session', req.auth!.userId);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const user = loadUserProfile(req.auth!.userId);
  if (!user) {
    res.status(404).json({ error: 'User profile not found' });
    return;
  }
  res.json({ user });
});

// Multi-company tenant metadata
app.get('/api/company', requireAuth, (req: AuthedRequest, res) => {
  const user = loadUserProfile(req.auth!.userId);
  if (!user) {
    res.status(404).json({ error: 'User profile not found' });
    return;
  }
  const members = db
    .prepare('SELECT COUNT(*) as count FROM company_memberships WHERE company_id = ?')
    .get(user.companyId) as { count: number };
  const datasets = db
    .prepare('SELECT COUNT(*) as count FROM datasets WHERE owner_user_id = ?')
    .get(user.id) as { count: number };
  res.json({
    company: {
      id: user.companyId,
      name: user.companyName,
      role: user.companyRole,
      memberCount: members.count,
      datasetCount: datasets.count,
      isolationModel: 'Strict tenant/company_id + owner_user_id scoped queries with revocable session tokens',
    },
  });
});

app.patch('/api/profile', requireAuth, (req: AuthedRequest, res) => {
  const schema = z.object({
    fullName: z.string().min(2).max(100).optional(),
    organization: z.string().max(120).optional(),
    roleTitle: z.string().max(80).optional(),
    workspaceName: z.string().min(2).max(120).optional(),
    piiMaskingDefault: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile fields' });
    return;
  }
  const userId = req.auth!.userId;
  const now = new Date().toISOString();
  const current = loadUserProfile(userId);
  if (!current) {
    res.status(404).json({ error: 'Profile not found' });
    return;
  }
  db.prepare(
    'UPDATE user_profiles SET full_name = ?, organization = ?, role_title = ?, pii_masking_default = ?, updated_at = ? WHERE user_id = ?'
  ).run(
    parsed.data.fullName ?? current.fullName,
    parsed.data.organization ?? current.organization,
    parsed.data.roleTitle ?? current.roleTitle,
    (parsed.data.piiMaskingDefault ?? current.piiMaskingDefault) ? 1 : 0,
    now,
    userId
  );
  if (parsed.data.workspaceName) {
    db.prepare('UPDATE workspaces SET name = ? WHERE owner_user_id = ?').run(parsed.data.workspaceName, userId);
  }
  logAudit(userId, 'PROFILE_UPDATE', 'user_profile', userId);
  res.json({ user: loadUserProfile(userId) });
});

// Delete user account / all private data (privacy control)
app.delete('/api/account/data', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  if (req.auth!.isDemo) {
    res.status(400).json({ error: 'Demo sandbox cannot be permanently deleted. Create a personal account to manage private data.' });
    return;
  }
  db.prepare('DELETE FROM datasets WHERE owner_user_id = ?').run(userId);
  db.prepare('DELETE FROM analysis_results WHERE owner_user_id = ?').run(userId);
  db.prepare('DELETE FROM reports WHERE owner_user_id = ?').run(userId);
  logAudit(userId, 'DATA_PURGE', 'user', userId, 'User cleared all uploaded datasets, analyses, and reports');
  res.json({ ok: true });
});

// Projects CRUD (strict owner isolation)
app.get('/api/projects', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  const rows = db
    .prepare(`
      SELECT
        p.id,
        p.workspace_id as workspaceId,
        p.name,
        p.description,
        p.industry,
        p.created_at as createdAt,
        p.updated_at as updatedAt,
        (SELECT COUNT(*) FROM datasets d WHERE d.project_id = p.id AND d.owner_user_id = p.owner_user_id) as datasetCount,
        (SELECT COUNT(*) FROM analysis_results a WHERE a.project_id = p.id AND a.owner_user_id = p.owner_user_id) as analysisCount
      FROM projects p
      WHERE p.owner_user_id = ?
      ORDER BY p.updated_at DESC
    `)
    .all(userId);
  res.json({ projects: rows });
});

app.post('/api/projects', requireAuth, (req: AuthedRequest, res) => {
  const parsed = projectCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project data' });
    return;
  }
  const userId = req.auth!.userId;
  const ws = db.prepare('SELECT id FROM workspaces WHERE owner_user_id = ? LIMIT 1').get(userId) as
    | { id: string }
    | undefined;
  if (!ws) {
    res.status(400).json({ error: 'Workspace missing' });
    return;
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO projects (id, workspace_id, owner_user_id, name, description, industry, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(id, ws.id, userId, parsed.data.name.trim(), parsed.data.description.trim(), parsed.data.industry.trim(), now, now);
  logAudit(userId, 'PROJECT_CREATE', 'project', id, parsed.data.name);
  res.status(201).json({
    project: {
      id,
      workspaceId: ws.id,
      name: parsed.data.name.trim(),
      description: parsed.data.description.trim(),
      industry: parsed.data.industry.trim(),
      datasetCount: 0,
      analysisCount: 0,
      createdAt: now,
      updatedAt: now,
    },
  });
});

app.delete('/api/projects/:id', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  const projId = req.params.id;
  const existing = db.prepare('SELECT id FROM projects WHERE id = ? AND owner_user_id = ?').get(projId, userId);
  if (!existing) {
    res.status(404).json({ error: 'Project not found' });
    return;
  }
  db.prepare('DELETE FROM projects WHERE id = ? AND owner_user_id = ?').run(projId, userId);
  logAudit(userId, 'PROJECT_DELETE', 'project', projId);
  res.json({ ok: true });
});

// Datasets CRUD
app.get('/api/datasets', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : null;
  const stmt = projectId
    ? db.prepare(`
        SELECT id, project_id as projectId, name, domain, source_type as sourceType, source_name as sourceName,
               source_url as sourceUrl, license, description, date_range_start as dateRangeStart,
               date_range_end as dateRangeEnd, row_count as rowCount, column_count as columnCount,
               columns_json as columnsJson, column_mapping_json as columnMappingJson, is_original as isOriginal,
               parent_dataset_id as parentDatasetId, quality_score as qualityScore, created_at as createdAt
        FROM datasets WHERE owner_user_id = ? AND project_id = ? ORDER BY created_at DESC
      `)
    : db.prepare(`
        SELECT id, project_id as projectId, name, domain, source_type as sourceType, source_name as sourceName,
               source_url as sourceUrl, license, description, date_range_start as dateRangeStart,
               date_range_end as dateRangeEnd, row_count as rowCount, column_count as columnCount,
               columns_json as columnsJson, column_mapping_json as columnMappingJson, is_original as isOriginal,
               parent_dataset_id as parentDatasetId, quality_score as qualityScore, created_at as createdAt
        FROM datasets WHERE owner_user_id = ? ORDER BY created_at DESC
      `);

  const rows = (projectId ? stmt.all(userId, projectId) : stmt.all(userId)) as Record<string, any>[];
  const datasets = rows.map((r) => ({
    ...r,
    columns: JSON.parse(r.columnsJson),
    columnMapping: r.columnMappingJson ? JSON.parse(r.columnMappingJson) : undefined,
    isOriginal: Boolean(r.isOriginal),
  }));
  res.json({ datasets });
});

app.get('/api/datasets/:id', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  const row = db
    .prepare(`
      SELECT id, project_id as projectId, name, domain, source_type as sourceType, source_name as sourceName,
             source_url as sourceUrl, license, description, date_range_start as dateRangeStart,
             date_range_end as dateRangeEnd, row_count as rowCount, column_count as columnCount,
             columns_json as columnsJson, column_mapping_json as columnMappingJson, rows_json as rowsJson,
             is_original as isOriginal, parent_dataset_id as parentDatasetId, quality_score as qualityScore, created_at as createdAt
      FROM datasets WHERE id = ? AND owner_user_id = ?
    `)
    .get(req.params.id, userId) as Record<string, any> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Dataset not found' });
    return;
  }
  res.json({
    dataset: {
      ...row,
      columns: JSON.parse(row.columnsJson),
      columnMapping: row.columnMappingJson ? JSON.parse(row.columnMappingJson) : undefined,
      rows: JSON.parse(row.rowsJson),
      isOriginal: Boolean(row.isOriginal),
    },
  });
});

// Persist user-defined column mapping override for a dataset
app.patch('/api/datasets/:id/mapping', requireAuth, (req: AuthedRequest, res) => {
  const schema = z.object({
    columnMapping: z.record(z.string(), z.string()),
    domain: z.enum(['sales', 'inventory', 'supply_chain', 'customer', 'hr', 'operations', 'general', 'unified']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid column mapping payload' });
    return;
  }
  const userId = req.auth!.userId;
  const existing = db.prepare('SELECT id FROM datasets WHERE id = ? AND owner_user_id = ?').get(req.params.id, userId);
  if (!existing) {
    res.status(404).json({ error: 'Dataset not found' });
    return;
  }
  if (parsed.data.domain) {
    db.prepare('UPDATE datasets SET column_mapping_json = ?, domain = ? WHERE id = ? AND owner_user_id = ?').run(
      JSON.stringify(parsed.data.columnMapping),
      parsed.data.domain,
      req.params.id,
      userId
    );
  } else {
    db.prepare('UPDATE datasets SET column_mapping_json = ? WHERE id = ? AND owner_user_id = ?').run(
      JSON.stringify(parsed.data.columnMapping),
      req.params.id,
      userId
    );
  }
  logAudit(userId, 'DATASET_MAPPING_UPDATE', 'dataset', req.params.id);
  res.json({ ok: true, columnMapping: parsed.data.columnMapping });
});

app.post('/api/datasets', requireAuth, (req: AuthedRequest, res) => {
  const parsed = datasetUploadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid dataset payload' });
    return;
  }
  const userId = req.auth!.userId;
  const proj = db
    .prepare('SELECT id, company_id as companyId FROM projects WHERE id = ? AND owner_user_id = ?')
    .get(parsed.data.projectId, userId) as { id: string; companyId?: string } | undefined;
  if (!proj) {
    res.status(404).json({ error: 'Project not found or access denied' });
    return;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const d = parsed.data;
  db.prepare(`
    INSERT INTO datasets (
      id, project_id, owner_user_id, company_id, name, domain, source_type, source_name, source_url,
      license, description, date_range_start, date_range_end, row_count, column_count,
      columns_json, column_mapping_json, is_original, parent_dataset_id, quality_score, rows_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    d.projectId,
    userId,
    proj.companyId || null,
    d.name,
    d.domain,
    d.sourceType,
    d.sourceName,
    d.sourceUrl || null,
    d.license || null,
    d.description || '',
    d.dateRangeStart || null,
    d.dateRangeEnd || null,
    d.rows.length,
    d.columns.length,
    JSON.stringify(d.columns),
    d.columnMapping ? JSON.stringify(d.columnMapping) : null,
    d.isOriginal ? 1 : 0,
    d.parentDatasetId || null,
    d.qualityScore,
    JSON.stringify(d.rows),
    now
  );

  // Record column catalog
  const colInsert = db.prepare(
    'INSERT INTO dataset_columns (id, dataset_id, column_name, detected_type, missing_count, unique_count) VALUES (?, ?, ?, ?, ?, ?)'
  );
  for (const col of d.columns) {
    let missing = 0;
    const uniq = new Set<string>();
    let numCount = 0;
    for (const r of d.rows) {
      const v = r[col];
      if (v === null || v === undefined || String(v).trim() === '') missing++;
      else {
        const s = String(v).trim();
        uniq.add(s);
        const normNum = s.replace(/INR|USD|EUR|GBP|Rs\.?/gi, '').replace(/[₹$€£,\s%]/g, '').replace(/^\((.+)\)$/, '-$1');
        if (normNum !== '' && Number.isFinite(Number(normNum))) numCount++;
      }
    }
    const detectedType = d.rows.length - missing > 0 && numCount / (d.rows.length - missing) > 0.75 ? 'number' : 'string';
    colInsert.run(crypto.randomUUID(), id, col, detectedType, missing, uniq.size);
  }

  if (d.originalFilename) {
    db.prepare(
      'INSERT INTO uploaded_files (id, dataset_id, owner_user_id, original_filename, mime_type, size_bytes, uploaded_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), id, userId, d.originalFilename, d.mimeType || 'text/csv', d.sizeBytes || 0, now);
  }

  db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now, d.projectId);
  logAudit(userId, 'DATASET_CREATE', 'dataset', id, `${d.name} (${d.rows.length} rows)`);

  res.status(201).json({
    dataset: {
      id,
      projectId: d.projectId,
      name: d.name,
      domain: d.domain,
      sourceType: d.sourceType,
      sourceName: d.sourceName,
      sourceUrl: d.sourceUrl || undefined,
      license: d.license,
      description: d.description,
      dateRangeStart: d.dateRangeStart,
      dateRangeEnd: d.dateRangeEnd,
      rowCount: d.rows.length,
      columnCount: d.columns.length,
      columns: d.columns,
      isOriginal: d.isOriginal,
      parentDatasetId: d.parentDatasetId,
      qualityScore: d.qualityScore,
      createdAt: now,
    },
  });
});

app.delete('/api/datasets/:id', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  const existing = db.prepare('SELECT id FROM datasets WHERE id = ? AND owner_user_id = ?').get(req.params.id, userId);
  if (!existing) {
    res.status(404).json({ error: 'Dataset not found' });
    return;
  }
  db.prepare('DELETE FROM datasets WHERE id = ? AND owner_user_id = ?').run(req.params.id, userId);
  logAudit(userId, 'DATASET_DELETE', 'dataset', req.params.id);
  res.json({ ok: true });
});

// Analysis history
app.get('/api/analyses', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  const rows = db
    .prepare(`
      SELECT id, project_id as projectId, dataset_id as datasetId, dataset_name as datasetName,
             domain, question, summary, sufficient_data as sufficientData, created_at as createdAt
      FROM analysis_results WHERE owner_user_id = ? ORDER BY created_at DESC LIMIT 50
    `)
    .all(userId) as Record<string, any>[];
  res.json({ analyses: rows.map((r) => ({ ...r, sufficientData: Boolean(r.sufficientData) })) });
});

app.post('/api/analyses', requireAuth, (req: AuthedRequest, res) => {
  const parsed = analysisSaveSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid analysis payload' });
    return;
  }
  const userId = req.auth!.userId;
  const d = parsed.data;
  const now = new Date().toISOString();
  const sessionId = crypto.randomUUID();
  const resultId = crypto.randomUUID();

  db.prepare(
    'INSERT INTO analysis_sessions (id, project_id, owner_user_id, dataset_id, domain, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(sessionId, d.projectId, userId, d.datasetId, d.domain, now);
  db.prepare(
    'INSERT INTO business_problems (id, session_id, question, detected_domain, sufficient_data, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), sessionId, d.question, d.domain, d.sufficientData ? 1 : 0, now);
  db.prepare(
    'INSERT INTO analysis_results (id, session_id, owner_user_id, project_id, dataset_id, dataset_name, domain, question, summary, sufficient_data, result_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    resultId,
    sessionId,
    userId,
    d.projectId,
    d.datasetId,
    d.datasetName,
    d.domain,
    d.question,
    d.summary,
    d.sufficientData ? 1 : 0,
    JSON.stringify(d.result),
    now
  );

  const recInsert = db.prepare(`
    INSERT INTO recommendations (id, analysis_result_id, problem, evidence, kpi, action, priority, expected_direction, dependencies, risks, limitations)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const r of d.recommendations) {
    recInsert.run(
      crypto.randomUUID(),
      resultId,
      r.problem,
      r.evidence,
      r.kpi,
      r.action,
      r.priority,
      r.expectedDirection,
      r.dependencies,
      r.risks,
      r.limitations
    );
  }
  logAudit(userId, 'ANALYSIS_SAVED', 'analysis_result', resultId, d.question);
  res.status(201).json({ id: resultId, createdAt: now });
});

// Reports history
app.get('/api/reports', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  const rows = db
    .prepare(`
      SELECT id, project_id as projectId, dataset_id as datasetId, dataset_name as datasetName,
             title, format, sections_included as sectionsIncluded, created_at as createdAt
      FROM reports WHERE owner_user_id = ? ORDER BY created_at DESC LIMIT 50
    `)
    .all(userId);
  res.json({ reports: rows });
});

app.post('/api/reports', requireAuth, (req: AuthedRequest, res) => {
  const parsed = reportSaveSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid report record' });
    return;
  }
  const userId = req.auth!.userId;
  const d = parsed.data;
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO reports (id, project_id, owner_user_id, dataset_id, dataset_name, title, format, sections_included, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(id, d.projectId, userId, d.datasetId, d.datasetName, d.title, d.format, d.sectionsIncluded, now);
  logAudit(userId, 'REPORT_GENERATED', 'report', id, `${d.title} (${d.format})`);
  res.status(201).json({ report: { id, ...d, createdAt: now } });
});

// Real multi-sheet Excel Workbook generator using ExcelJS with live Excel formulas
app.post('/api/export/excel', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const body = req.body as {
      title: string;
      datasetName: string;
      sourceType: string;
      reportingPeriod: string;
      originalRows: Record<string, any>[];
      cleanedRows?: Record<string, any>[];
      kpis: { label: string; value: string; formulaNote: string }[];
      salesSummary?: Record<string, any>[];
      inventorySummary?: Record<string, any>[];
      customerSummary?: Record<string, any>[];
      operationsSummary?: Record<string, any>[];
      recommendations: {
        problem: string;
        evidence: string;
        kpi: string;
        action: string;
        priority: string;
        expectedDirection: string;
        risks: string;
      }[];
      sources: { name: string; type: string; url: string; license: string; notes: string }[];
    };

    const wb = new ExcelJS.Workbook();
    wb.creator = 'InsightForge Business Intelligence';
    wb.created = new Date();

    const headerFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    const subHeaderFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    const headerFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10, name: 'Calibri' };
    const zebraFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };

    const styleTableSheet = (ws: ExcelJS.Worksheet, rows: Record<string, any>[], maxRows = 500) => {
      if (!rows || rows.length === 0) {
        ws.addRow(['No data records available for this domain in the selected dataset.']);
        return;
      }
      const cols = Object.keys(rows[0]);
      ws.columns = cols.map((c) => ({ header: c, key: c, width: Math.min(28, Math.max(14, c.length + 4)) }));
      const hdr = ws.getRow(1);
      hdr.eachCell((cell) => {
        cell.fill = headerFill;
        cell.font = headerFont;
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      });
      hdr.height = 24;
      rows.slice(0, maxRows).forEach((r, idx) => {
        const added = ws.addRow(r);
        if (idx % 2 === 1) {
          added.eachCell((cell) => {
            cell.fill = zebraFill;
          });
        }
      });
      ws.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: cols.length },
      };
      ws.views = [{ state: 'frozen', ySplit: 1 }];
    };

    // 1. Executive Summary
    const exec = wb.addWorksheet('Executive Summary');
    exec.columns = [{ width: 32 }, { width: 38 }, { width: 42 }];
    const titleRow = exec.addRow(['InsightForge — Executive Business Intelligence Report']);
    titleRow.font = { bold: true, size: 16, color: { argb: 'FF0F172A' } };
    exec.addRow(['Report Title', body.title || 'Business Performance Report']);
    exec.addRow(['Dataset', body.datasetName || 'Active Dataset']);
    exec.addRow(['Data Classification', body.sourceType || 'Synthetic Demonstration']);
    exec.addRow(['Reporting Period', body.reportingPeriod || 'All Available Records']);
    exec.addRow(['Generated At', new Date().toISOString()]);
    exec.addRow([]);
    const kpiTitle = exec.addRow(['Key Performance Indicator', 'Calculated Value', 'Formula / Basis']);
    kpiTitle.eachCell((c) => {
      c.fill = subHeaderFill;
      c.font = headerFont;
    });
    for (const k of body.kpis || []) {
      exec.addRow([k.label, k.value, k.formulaNote]);
    }
    exec.addRow([]);
    exec.addRow(['Workbook Integrity Note', 'Original data is preserved on the "Original Data" worksheet. Calculated values originate strictly from the selected dataset rows.']);

    // 2. Original Data
    styleTableSheet(wb.addWorksheet('Original Data'), body.originalRows || []);

    // 3. Cleaned Data
    styleTableSheet(wb.addWorksheet('Cleaned Data'), body.cleanedRows || body.originalRows || []);

    // 4. KPI Calculations (with live Excel formulas!)
    const kpiWs = wb.addWorksheet('KPI Calculations');
    kpiWs.columns = [
      { header: 'Metric', key: 'metric', width: 30 },
      { header: 'Excel Formula Output', key: 'value', width: 22 },
      { header: 'Formula Reference', key: 'ref', width: 42 },
    ];
    kpiWs.getRow(1).eachCell((c) => {
      c.fill = headerFill;
      c.font = headerFont;
    });
    const origRows = body.originalRows || [];
    const origCols = origRows[0] ? Object.keys(origRows[0]) : [];
    const colLetter = (idx: number) => {
      let n = idx + 1;
      let s = '';
      while (n > 0) {
        const mod = (n - 1) % 26;
        s = String.fromCharCode(65 + mod) + s;
        n = Math.floor((n - mod) / 26);
      }
      return s;
    };
    const lastRow = Math.min(origRows.length, 500) + 1;
    kpiWs.addRow(['Total Record Count (Rows)', { formula: `COUNTA('Original Data'!A2:A${Math.max(2, lastRow)})` }, 'COUNTA on primary column']);
    origCols.forEach((colName, idx) => {
      const sampleVal = origRows[0]?.[colName];
      if (typeof sampleVal === 'number') {
        const L = colLetter(idx);
        kpiWs.addRow([
          `SUM of ${colName}`,
          { formula: `SUM('Original Data'!${L}2:${L}${Math.max(2, lastRow)})` },
          `Dynamic SUM formula referencing Original Data!${L}`,
        ]);
        kpiWs.addRow([
          `AVERAGE of ${colName}`,
          { formula: `IFERROR(AVERAGE('Original Data'!${L}2:${L}${Math.max(2, lastRow)}),0)` },
          `Dynamic AVERAGE formula referencing Original Data!${L}`,
        ]);
      }
    });

    // 5. Sales Analysis
    styleTableSheet(wb.addWorksheet('Sales Analysis'), body.salesSummary || []);
    // 6. Inventory Analysis
    styleTableSheet(wb.addWorksheet('Inventory Analysis'), body.inventorySummary || []);
    // 7. Customer Analysis
    styleTableSheet(wb.addWorksheet('Customer Analysis'), body.customerSummary || []);
    // 8. Operations Analysis
    styleTableSheet(wb.addWorksheet('Operations Analysis'), body.operationsSummary || []);

    // 9. Recommendations
    const recWs = wb.addWorksheet('Recommendations');
    styleTableSheet(
      recWs,
      (body.recommendations || []).map((r) => ({
        Priority: r.priority,
        'Identified Problem': r.problem,
        Evidence: r.evidence,
        'Target KPI': r.kpi,
        'Recommended Action': r.action,
        'Expected Direction': r.expectedDirection,
        Risks: r.risks,
      }))
    );
    // Conditional formatting on Priority column
    if ((body.recommendations || []).length > 0) {
      recWs.addConditionalFormatting({
        ref: `A2:A${body.recommendations.length + 1}`,
        rules: [
          {
            type: 'containsText',
            operator: 'containsText',
            text: 'High',
            priority: 1,
            style: { font: { bold: true, color: { argb: 'FFDC2626' } }, fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFEE2E2' } } },
          },
        ],
      });
    }

    // 10. Data Sources
    styleTableSheet(
      wb.addWorksheet('Data Sources'),
      (body.sources || []).map((s) => ({
        'Source Name': s.name,
        Classification: s.type,
        'URL / Reference': s.url,
        License: s.license,
        Notes: s.notes,
      }))
    );

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="InsightForge_Business_Report.xlsx"');
    const buffer = await wb.xlsx.writeBuffer();
    res.send(Buffer.from(buffer));
  } catch (err) {
    console.error('Excel export failed:', err);
    res.status(500).json({ error: 'Unable to generate Excel workbook.' });
  }
});

// Optional consent-gated AI narrative enhancement using @google/genai (sends ONLY aggregated metrics, never raw rows/PII)
app.post('/api/solve-narrative', requireAuth, async (req: AuthedRequest, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(503).json({
      error: 'External AI narrative enhancement is not configured on this server (GEMINI_API_KEY not set). Core deterministic analytics remain fully available.',
    });
    return;
  }
  const schema = z.object({
    question: z.string().min(3).max(500),
    domainLabel: z.string(),
    kpis: z.array(z.object({ label: z.string(), value: z.string() })),
    findings: z.array(z.string()),
    consentGranted: z.literal(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Explicit user consent and valid summary metrics are required.' });
    return;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = [
      'You are a senior business operations analyst summarizing ONLY the verified aggregate findings below.',
      'Do NOT invent numbers, savings, or causation beyond what is stated. Keep the brief concise (2 short paragraphs, plain management prose).',
      `Business Question: ${parsed.data.question}`,
      `Domain: ${parsed.data.domainLabel}`,
      `Verified KPIs: ${parsed.data.kpis.map((k) => `${k.label}: ${k.value}`).join(' | ')}`,
      `Calculated Findings: ${parsed.data.findings.join(' ')}`,
    ].join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });
    res.json({ narrative: response.text || 'Summary unavailable.' });
  } catch (err) {
    console.error('Gemini narrative error:', err);
    res.status(502).json({ error: 'AI narrative service temporarily unavailable.' });
  }
});

// Optional external Python FastAPI Analytics Bridge (NEVER simulates Python in JS)
app.get('/api/python/status', async (_req, res) => {
  const pythonUrl = (process.env.PYTHON_API_URL || '').trim().replace(/\/+$/, '');
  if (!pythonUrl) {
    res.json({
      available: false,
      configured: false,
      runtime: 'typescript-analytics-engine',
      message:
        'External Python FastAPI service is not configured (PYTHON_API_URL unset). InsightForge is running its verified TypeScript analytics engine. Deploy /backend_python/ to enable live Pandas/NumPy/Scikit-learn execution.',
    });
    return;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(`${pythonUrl}/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) {
      res.json({
        available: false,
        configured: true,
        runtime: 'typescript-analytics-engine',
        message: `Python service returned HTTP ${resp.status}. Falling back cleanly to verified TypeScript engine.`,
      });
      return;
    }
    const data = await resp.json();
    res.json({
      available: true,
      configured: true,
      runtime: 'python-fastapi',
      libraries: data.libraries || ['fastapi', 'pandas', 'numpy', 'scikit-learn'],
      message: 'Connected to live Python FastAPI analytics backend.',
    });
  } catch {
    res.json({
      available: false,
      configured: true,
      runtime: 'typescript-analytics-engine',
      message: 'Configured Python FastAPI endpoint is currently unreachable. Running verified TypeScript analytics engine.',
    });
  }
});

app.post('/api/python/analyze', requireAuth, async (req: AuthedRequest, res) => {
  const pythonUrl = (process.env.PYTHON_API_URL || '').trim().replace(/\/+$/, '');
  if (!pythonUrl) {
    res.status(503).json({
      error: 'Python FastAPI backend is not configured (PYTHON_API_URL unset). Use client TypeScript analytics or deploy /backend_python/.',
      available: false,
    });
    return;
  }
  try {
    const resp = await fetch(`${pythonUrl}/analyze-rows`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows: req.body?.rows || [] }),
    });
    const data = await resp.json();
    res.status(resp.status).json(data);
  } catch {
    res.status(502).json({ error: 'Unable to reach external Python FastAPI service.' });
  }
});

// Audit logs for user transparency
app.get('/api/audit-logs', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      'SELECT id, action, entity_type as entityType, entity_id as entityId, details, created_at as createdAt FROM audit_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 30'
    )
    .all(req.auth!.userId);
  res.json({ logs: rows });
});

// Global error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled server error:', err.message);
  res.status(500).json({ error: 'Internal server error' });
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'API endpoint not found' });
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`InsightForge server listening on http://localhost:${PORT}`);
  });
}

startServer();
