import crypto from 'node:crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response, type RequestHandler } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import ExcelJS from 'exceljs';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import {
  checkDatabaseHealth,
  DatabaseError,
  ensureUserCompany,
  hashPassword,
  initDatabase,
  isDatabaseConfigured,
  logAudit,
  query,
  verifyPassword,
  withTransaction,
} from './db.ts';
import { getNifty100LiveSnapshot, getNiftyCompanyHistory } from './nifty100.ts';

dotenv.config();

const DEV_EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24; // 24h

function getSessionSecret(): string {
  const configured = (process.env.SESSION_SECRET || '').trim();
  if (configured.length >= 16) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new DatabaseError(
      'Server authentication secret is not configured (SESSION_SECRET must be set to at least 16 characters in production).',
      503,
      'SESSION_SECRET_MISSING'
    );
  }
  return configured || DEV_EPHEMERAL_SECRET;
}

interface TokenPayload {
  userId: string;
  email: string;
  isDemo: boolean;
  demoSessionId?: string;
  exp: number;
}

function signToken(payload: Omit<TokenPayload, 'exp'>): string {
  const full: TokenPayload = { ...payload, exp: Date.now() + TOKEN_TTL_MS };
  const encoded = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  let expected: string;
  try {
    expected = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  } catch {
    return null;
  }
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

async function issuePersistedSessionToken(payload: Omit<TokenPayload, 'exp'>): Promise<string> {
  const token = signToken(payload);
  const exp = Date.now() + TOKEN_TTL_MS;
  await query(
    `INSERT INTO user_sessions (token_hash, user_id, expires_at, revoked)
     VALUES ($1, $2, $3, FALSE)
     ON CONFLICT (token_hash) DO UPDATE SET expires_at = EXCLUDED.expires_at, revoked = FALSE`,
    [hashToken(token), payload.userId, exp]
  );
  return token;
}

interface AuthedRequest extends Request {
  auth?: TokenPayload;
  rawToken?: string;
}

// Wrap async route handlers for Express 4 so rejected promises always reach the error handler.
function asyncHandler(fn: (req: AuthedRequest, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req as AuthedRequest, res, next)).catch(next);
  };
}

function buildIsolatedDemoUser(demoSessionId: string) {
  return {
    id: 'user-demo-insightforge',
    email: 'demo@insightforge.local',
    fullName: 'Demo Analyst',
    organization: 'InsightForge Sandbox (Synthetic Data)',
    roleTitle: 'Operations Analytics Lead',
    workspaceId: 'ws-demo-insightforge',
    workspaceName: `Demo Workspace (${demoSessionId.slice(0, 6)})`,
    companyId: 'comp-demo-insightforge',
    companyName: 'InsightForge Sandbox (Synthetic Data)',
    companyRole: 'viewer',
    isDemo: true,
    piiMaskingDefault: true,
    createdAt: new Date().toISOString(),
  };
}

const requireAuth: RequestHandler = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  let payload: TokenPayload | null;
  try {
    payload = verifyToken(token);
  } catch (err) {
    if (err instanceof DatabaseError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    payload = null;
  }

  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session token' });
    return;
  }

  // Isolated browser-specific demo tokens are stateless and never query/mutate shared DB rows.
  if (payload.isDemo) {
    req.auth = payload;
    req.rawToken = token;
    next();
    return;
  }

  await initDatabase();
  const sessRes = await query<{ revoked: boolean; expires_at: string }>(
    'SELECT revoked, expires_at::text FROM user_sessions WHERE token_hash = $1',
    [hashToken(token)]
  );
  const sess = sessRes.rows[0];
  // Fail-closed: token MUST exist in user_sessions, not be revoked, and not be expired.
  if (!sess || sess.revoked || Date.now() > Number(sess.expires_at)) {
    res.status(401).json({ error: 'Session has been revoked or expired' });
    return;
  }

  req.auth = payload;
  req.rawToken = token;
  next();
});

function blockDemoMutation(req: AuthedRequest, res: Response): boolean {
  if (req.auth?.isDemo) {
    res.status(403).json({
      error: 'Demo uploads stay isolated strictly inside your browser memory. Create a free account to save data persistently in PostgreSQL.',
      code: 'DEMO_READONLY_BACKEND',
    });
    return true;
  }
  return false;
}

async function loadUserProfile(userId: string) {
  const userRes = await query<{ id: string; email: string; is_demo: boolean; created_at: Date }>(
    'SELECT id, email, is_demo, created_at FROM users WHERE id = $1 LIMIT 1',
    [userId]
  );
  const user = userRes.rows[0];
  if (!user) return null;

  const profileRes = await query<{
    full_name: string;
    organization: string;
    role_title: string;
    pii_masking_default: boolean;
  }>('SELECT full_name, organization, role_title, pii_masking_default FROM user_profiles WHERE user_id = $1 LIMIT 1', [
    userId,
  ]);
  const wsRes = await query<{ id: string; name: string }>(
    'SELECT id, name FROM workspaces WHERE owner_user_id = $1 LIMIT 1',
    [userId]
  );
  const profile = profileRes.rows[0];
  const ws = wsRes.rows[0];
  if (!ws || !profile) return null;

  const comp = await ensureUserCompany(user.id, profile.organization);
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
    createdAt: new Date(user.created_at).toISOString(),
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
  rows: z.array(z.record(z.string(), z.any())).min(1).max(10000),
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
  datasetName: z.string().min(1).max(200),
  domain: z.string().min(1).max(60),
  question: z.string().min(3).max(500),
  summary: z.string().max(1200),
  sufficientData: z.boolean(),
  result: z.record(z.string(), z.any()),
  recommendations: z
    .array(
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
    )
    .optional()
    .default([]),
});

const reportSaveSchema = z.object({
  projectId: z.string().min(1),
  datasetId: z.string().min(1),
  datasetName: z.string().min(1).max(200),
  title: z.string().min(2).max(200),
  format: z.enum(['pdf', 'xlsx', 'csv']),
  sectionsIncluded: z.number().int().min(1).max(30),
});

const excelExportSchema = z.object({
  title: z.string().max(200).optional().default('Business Performance Report'),
  datasetName: z.string().max(200).optional().default('Active Dataset'),
  sourceType: z.string().max(100).optional().default('Synthetic Demonstration'),
  reportingPeriod: z.string().max(120).optional().default('All Available Records'),
  originalRows: z.array(z.record(z.string(), z.any())).max(1000).optional().default([]),
  cleanedRows: z.array(z.record(z.string(), z.any())).max(1000).optional(),
  kpis: z.array(z.object({ label: z.string(), value: z.string(), formulaNote: z.string() })).max(80).optional().default([]),
  salesSummary: z.array(z.record(z.string(), z.any())).max(500).optional(),
  inventorySummary: z.array(z.record(z.string(), z.any())).max(500).optional(),
  customerSummary: z.array(z.record(z.string(), z.any())).max(500).optional(),
  operationsSummary: z.array(z.record(z.string(), z.any())).max(500).optional(),
  recommendations: z
    .array(
      z.object({
        problem: z.string(),
        evidence: z.string(),
        kpi: z.string(),
        action: z.string(),
        priority: z.string(),
        expectedDirection: z.string(),
        risks: z.string(),
      })
    )
    .max(50)
    .optional()
    .default([]),
  sources: z
    .array(
      z.object({
        name: z.string(),
        type: z.string(),
        url: z.string(),
        license: z.string(),
        notes: z.string(),
      })
    )
    .max(50)
    .optional()
    .default([]),
});

function toOriginUrl(hostOrUrl?: string): string {
  const val = (hostOrUrl || '').trim().replace(/\/+$/, '');
  if (!val) return '';
  return /^https?:\/\//i.test(val) ? val : `https://${val}`;
}

function buildAllowedOrigins(): Set<string> {
  const raw = (process.env.ALLOWED_ORIGINS || '').trim();
  const list = raw
    ? raw
        .split(',')
        .map((o) => toOriginUrl(o))
        .filter(Boolean)
    : [];
  const defaults = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ];
  const envOrigins = [
    toOriginUrl(process.env.APP_URL),
    toOriginUrl(process.env.VERCEL_URL),
    toOriginUrl(process.env.VERCEL_BRANCH_URL),
    toOriginUrl(process.env.VERCEL_PROJECT_PRODUCTION_URL),
  ].filter(Boolean);
  return new Set([...list, ...envOrigins, ...defaults].map((o) => o.toLowerCase()));
}

function getRequestHost(req: Request): string {
  const forwarded = req.headers['x-forwarded-host'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded || req.headers.host || '';
  return raw.split(',')[0].trim().toLowerCase();
}

function isSameOriginRequest(origin: string, req: Request): boolean {
  const reqHost = getRequestHost(req);
  if (!reqHost) return false;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return parsed.host.toLowerCase() === reqHost;
  } catch {
    return false;
  }
}

function isOriginAllowed(origin: string, req: Request): boolean {
  const normalized = origin.trim().replace(/\/+$/, '').toLowerCase();
  if (!normalized) return true;

  // Always allow genuine same-origin requests (Vercel production aliases, preview URLs, custom domains, any local port)
  if (isSameOriginRequest(normalized, req)) return true;

  // Explicitly configured origins (ALLOWED_ORIGINS, APP_URL, Vercel URLs, local dev defaults)
  if (buildAllowedOrigins().has(normalized)) return true;

  // In non-production dev preview, allow AI Studio *.run.app preview origins
  if (process.env.NODE_ENV !== 'production' && /^https:\/\/[a-z0-9-]+\.run\.app$/i.test(normalized)) {
    return true;
  }

  return false;
}

function parseJsonField<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(
  helmet({
    // Keep cross-origin resource loading & Vite preview iframe compatibility intact
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false,
  })
);

app.use(
  cors((req, callback) => {
    const origin = req.headers.origin;
    if (!origin || isOriginAllowed(origin, req)) {
      callback(null, {
        origin: origin ? true : false,
        credentials: false,
        methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
        maxAge: 600,
      });
      return;
    }
    callback(new Error('Origin not allowed by CORS'));
  })
);

// Keep JSON limit under Vercel's 4.5 MB serverless request payload limit
app.use(express.json({ limit: '4mb' }));

// Rate limiting (in-memory per runtime instance; protects auth, AI narrative, and export routes)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please wait a few minutes and try again.' },
});

const heavyEndpointLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Rate limit exceeded for this action. Please wait briefly before retrying.' },
});

// Health check (reports live PostgreSQL status without leaking credentials)
app.get(
  '/api/health',
  asyncHandler(async (_req, res) => {
    const dbStatus = await checkDatabaseHealth();
    const ok = dbStatus.configured ? dbStatus.connected : false;
    res.status(ok || !dbStatus.configured ? 200 : 503).json({
      ok: true,
      service: 'insightforge-api',
      runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-express',
      database: {
        engine: 'postgresql',
        configured: dbStatus.configured,
        connected: dbStatus.connected,
        ...(dbStatus.latencyMs !== undefined ? { latencyMs: dbStatus.latencyMs } : {}),
        ...(dbStatus.error ? { message: dbStatus.error } : {}),
      },
      aiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
      sessionSecretConfigured: (process.env.SESSION_SECRET || '').trim().length >= 16,
      pythonBridgeConfigured: Boolean((process.env.PYTHON_API_URL || '').trim()),
    });
  })
);

// Public data sources catalog (non-sensitive reference metadata)
app.get(
  '/api/data-sources',
  asyncHandler(async (_req, res) => {
    await initDatabase();
    const result = await query(
      'SELECT id, source_type as "sourceType", name, url, license, description, created_at as "createdAt" FROM data_sources ORDER BY name'
    );
    res.json({ sources: result.rows });
  })
);

// Live NIFTY 100 Market Intelligence Proxy (strictly allowlisted NSE symbols, 60s cache)
app.get(
  '/api/market/nifty100',
  asyncHandler(async (req, res) => {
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
  })
);

app.get(
  '/api/market/nifty100/:symbol',
  asyncHandler(async (req, res) => {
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
  })
);

// Auth: isolated browser-specific demo workspace session (never shares uploaded rows across visitors)
app.post(
  '/api/auth/demo',
  authLimiter,
  asyncHandler(async (_req, res) => {
    const demoSessionId = crypto.randomUUID();
    const user = buildIsolatedDemoUser(demoSessionId);
    const token = signToken({
      userId: user.id,
      email: user.email,
      isDemo: true,
      demoSessionId,
    });
    res.json({
      token,
      user,
      storageMode: 'browser-memory',
      notice: 'Demo workspace is isolated in your browser memory. Uploads are never shared with other visitors.',
    });
  })
);

// Auth: register private user account (persisted in PostgreSQL)
app.post(
  '/api/auth/register',
  authLimiter,
  asyncHandler(async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration details' });
      return;
    }

    await initDatabase();
    const email = parsed.data.email.trim().toLowerCase();
    const existing = await query('SELECT id FROM users WHERE email = $1 LIMIT 1', [email]);
    if (existing.rows.length > 0) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }

    const userId = crypto.randomUUID();
    const workspaceId = crypto.randomUUID();
    const projectId = crypto.randomUUID();
    const companyId = crypto.randomUUID();
    const passwordHash = hashPassword(parsed.data.password);
    const fullName = parsed.data.fullName.trim();
    const organization = parsed.data.organization.trim();
    const roleTitle = parsed.data.roleTitle.trim();
    const companyName = organization || `${fullName} Org`;
    const slug = `${companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${companyId.slice(0, 8)}`;

    await withTransaction(async (client) => {
      await client.query(
        'INSERT INTO users (id, email, password_hash, is_demo) VALUES ($1, $2, $3, FALSE)',
        [userId, email, passwordHash]
      );
      await client.query(
        'INSERT INTO user_profiles (user_id, full_name, organization, role_title, pii_masking_default) VALUES ($1, $2, $3, $4, TRUE)',
        [userId, fullName, organization, roleTitle]
      );
      await client.query(
        'INSERT INTO companies (id, name, slug, plan_tier) VALUES ($1, $2, $3, $4)',
        [companyId, companyName, slug, 'standard']
      );
      await client.query(
        'INSERT INTO company_memberships (id, company_id, user_id, role) VALUES ($1, $2, $3, $4)',
        [crypto.randomUUID(), companyId, userId, 'owner']
      );
      await client.query(
        'INSERT INTO workspaces (id, company_id, owner_user_id, name) VALUES ($1, $2, $3, $4)',
        [workspaceId, companyId, userId, `${fullName}'s Workspace`]
      );
      await client.query(
        'INSERT INTO projects (id, workspace_id, company_id, owner_user_id, name, description, industry) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [
          projectId,
          workspaceId,
          companyId,
          userId,
          'My Operations Analytics Project',
          'Private workspace project for uploaded CSV/XLSX datasets, diagnostics, and reports.',
          'General Business Operations',
        ]
      );
    });

    await logAudit(userId, 'USER_REGISTER', 'user', userId, 'Created new user account, company tenant, and workspace');
    const user = await loadUserProfile(userId);
    const token = await issuePersistedSessionToken({ userId, email, isDemo: false });
    res.status(201).json({ token, user });
  })
);

// Auth: login (PostgreSQL persisted users only)
app.post(
  '/api/auth/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required' });
      return;
    }

    await initDatabase();
    const email = parsed.data.email.trim().toLowerCase();
    const rowRes = await query<{ id: string; email: string; password_hash: string; is_demo: boolean }>(
      'SELECT id, email, password_hash, is_demo FROM users WHERE email = $1 LIMIT 1',
      [email]
    );
    const row = rowRes.rows[0];

    if (!row || row.is_demo || !verifyPassword(parsed.data.password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    await logAudit(row.id, 'USER_LOGIN', 'user', row.id);
    const user = await loadUserProfile(row.id);
    const token = await issuePersistedSessionToken({ userId: row.id, email: row.email, isDemo: false });
    res.json({ token, user });
  })
);

// Auth: logout & revoke session token
app.post(
  '/api/auth/logout',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.auth!.isDemo && req.rawToken) {
      await query('UPDATE user_sessions SET revoked = TRUE WHERE token_hash = $1', [hashToken(req.rawToken)]);
      await logAudit(req.auth!.userId, 'USER_LOGOUT', 'session', req.auth!.userId);
    }
    res.json({ ok: true });
  })
);

app.get(
  '/api/auth/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.auth!.isDemo) {
      res.json({ user: buildIsolatedDemoUser(req.auth!.demoSessionId || 'demo') });
      return;
    }
    const user = await loadUserProfile(req.auth!.userId);
    if (!user) {
      res.status(404).json({ error: 'User profile not found' });
      return;
    }
    res.json({ user });
  })
);

// Multi-company tenant metadata
app.get(
  '/api/company',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.auth!.isDemo) {
      res.json({
        company: {
          id: 'comp-demo-insightforge',
          name: 'InsightForge Sandbox (Synthetic Data)',
          role: 'viewer',
          memberCount: 1,
          datasetCount: 0,
          isolationModel: 'Browser-isolated in-memory demo session (zero shared uploads across visitors)',
        },
      });
      return;
    }
    const user = await loadUserProfile(req.auth!.userId);
    if (!user) {
      res.status(404).json({ error: 'User profile not found' });
      return;
    }
    const members = await query<{ count: string }>(
      'SELECT COUNT(*)::text as count FROM company_memberships WHERE company_id = $1',
      [user.companyId]
    );
    const datasets = await query<{ count: string }>(
      'SELECT COUNT(*)::text as count FROM datasets WHERE owner_user_id = $1',
      [user.id]
    );
    res.json({
      company: {
        id: user.companyId,
        name: user.companyName,
        role: user.companyRole,
        memberCount: Number(members.rows[0]?.count || 0),
        datasetCount: Number(datasets.rows[0]?.count || 0),
        isolationModel: 'PostgreSQL owner_user_id + company_id scoped queries with fail-closed revocable sessions',
      },
    });
  })
);

app.patch(
  '/api/profile',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (blockDemoMutation(req, res)) return;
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
    const current = await loadUserProfile(userId);
    if (!current) {
      res.status(404).json({ error: 'Profile not found' });
      return;
    }
    await query(
      `UPDATE user_profiles
       SET full_name = $1, organization = $2, role_title = $3, pii_masking_default = $4, updated_at = NOW()
       WHERE user_id = $5`,
      [
        parsed.data.fullName ?? current.fullName,
        parsed.data.organization ?? current.organization,
        parsed.data.roleTitle ?? current.roleTitle,
        parsed.data.piiMaskingDefault ?? current.piiMaskingDefault,
        userId,
      ]
    );
    if (parsed.data.workspaceName) {
      await query('UPDATE workspaces SET name = $1 WHERE owner_user_id = $2', [parsed.data.workspaceName, userId]);
    }
    await logAudit(userId, 'PROFILE_UPDATE', 'user_profile', userId);
    res.json({ user: await loadUserProfile(userId) });
  })
);

// Delete user account / all private data (privacy control)
app.delete(
  '/api/account/data',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (blockDemoMutation(req, res)) return;
    const userId = req.auth!.userId;
    await withTransaction(async (client) => {
      await client.query('DELETE FROM datasets WHERE owner_user_id = $1', [userId]);
      await client.query('DELETE FROM analysis_results WHERE owner_user_id = $1', [userId]);
      await client.query('DELETE FROM reports WHERE owner_user_id = $1', [userId]);
    });
    await logAudit(userId, 'DATA_PURGE', 'user', userId, 'User cleared all uploaded datasets, analyses, and reports');
    res.json({ ok: true });
  })
);

// Projects CRUD (strict owner isolation)
app.get(
  '/api/projects',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.auth!.isDemo) {
      res.json({
        projects: [
          {
            id: 'proj-demo-operations',
            workspaceId: 'ws-demo-insightforge',
            name: 'Apex Retail & Supply Operations (Demo)',
            description: 'Isolated in-memory synthetic demonstration workspace. Refreshing resets demo uploads.',
            industry: 'Omnichannel Retail & Distribution',
            datasetCount: 0,
            analysisCount: 0,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      });
      return;
    }
    const userId = req.auth!.userId;
    const result = await query(
      `SELECT
        p.id,
        p.workspace_id as "workspaceId",
        p.name,
        p.description,
        p.industry,
        p.created_at as "createdAt",
        p.updated_at as "updatedAt",
        (SELECT COUNT(*)::int FROM datasets d WHERE d.project_id = p.id AND d.owner_user_id = p.owner_user_id) as "datasetCount",
        (SELECT COUNT(*)::int FROM analysis_results a WHERE a.project_id = p.id AND a.owner_user_id = p.owner_user_id) as "analysisCount"
      FROM projects p
      WHERE p.owner_user_id = $1
      ORDER BY p.updated_at DESC`,
      [userId]
    );
    res.json({ projects: result.rows });
  })
);

app.post(
  '/api/projects',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (blockDemoMutation(req, res)) return;
    const parsed = projectCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project data' });
      return;
    }
    const userId = req.auth!.userId;
    const wsRes = await query<{ id: string; company_id: string | null }>(
      'SELECT id, company_id FROM workspaces WHERE owner_user_id = $1 LIMIT 1',
      [userId]
    );
    const ws = wsRes.rows[0];
    if (!ws) {
      res.status(400).json({ error: 'Workspace missing' });
      return;
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await query(
      `INSERT INTO projects (id, workspace_id, company_id, owner_user_id, name, description, industry, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)`,
      [id, ws.id, ws.company_id, userId, parsed.data.name.trim(), parsed.data.description.trim(), parsed.data.industry.trim(), now]
    );
    await logAudit(userId, 'PROJECT_CREATE', 'project', id, parsed.data.name);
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
  })
);

app.delete(
  '/api/projects/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (blockDemoMutation(req, res)) return;
    const userId = req.auth!.userId;
    const projId = req.params.id;
    const existing = await query('SELECT id FROM projects WHERE id = $1 AND owner_user_id = $2', [projId, userId]);
    if (existing.rows.length === 0) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    await query('DELETE FROM projects WHERE id = $1 AND owner_user_id = $2', [projId, userId]);
    await logAudit(userId, 'PROJECT_DELETE', 'project', projId);
    res.json({ ok: true });
  })
);

// Datasets CRUD (strict owner isolation; demo sessions return empty so visitors never see shared rows)
app.get(
  '/api/datasets',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.auth!.isDemo) {
      res.json({ datasets: [] });
      return;
    }
    const userId = req.auth!.userId;
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : null;
    const result = projectId
      ? await query(
          `SELECT id, project_id as "projectId", name, domain, source_type as "sourceType", source_name as "sourceName",
                  source_url as "sourceUrl", license, description, date_range_start as "dateRangeStart",
                  date_range_end as "dateRangeEnd", row_count as "rowCount", column_count as "columnCount",
                  columns_json as "columnsJson", column_mapping_json as "columnMappingJson", is_original as "isOriginal",
                  parent_dataset_id as "parentDatasetId", quality_score as "qualityScore", created_at as "createdAt"
           FROM datasets WHERE owner_user_id = $1 AND project_id = $2 ORDER BY created_at DESC`,
          [userId, projectId]
        )
      : await query(
          `SELECT id, project_id as "projectId", name, domain, source_type as "sourceType", source_name as "sourceName",
                  source_url as "sourceUrl", license, description, date_range_start as "dateRangeStart",
                  date_range_end as "dateRangeEnd", row_count as "rowCount", column_count as "columnCount",
                  columns_json as "columnsJson", column_mapping_json as "columnMappingJson", is_original as "isOriginal",
                  parent_dataset_id as "parentDatasetId", quality_score as "qualityScore", created_at as "createdAt"
           FROM datasets WHERE owner_user_id = $1 ORDER BY created_at DESC`,
          [userId]
        );

    const datasets = result.rows.map((r) => ({
      ...r,
      columns: parseJsonField<string[]>(r.columnsJson, []),
      columnMapping: r.columnMappingJson ? parseJsonField<Record<string, string>>(r.columnMappingJson, {}) : undefined,
      isOriginal: Boolean(r.isOriginal),
      qualityScore: Number(r.qualityScore),
      createdAt: new Date(r.createdAt).toISOString(),
    }));
    res.json({ datasets });
  })
);

app.get(
  '/api/datasets/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.auth!.isDemo) {
      res.status(404).json({ error: 'Demo datasets live strictly in your browser memory.' });
      return;
    }
    const userId = req.auth!.userId;
    const result = await query(
      `SELECT id, project_id as "projectId", name, domain, source_type as "sourceType", source_name as "sourceName",
              source_url as "sourceUrl", license, description, date_range_start as "dateRangeStart",
              date_range_end as "dateRangeEnd", row_count as "rowCount", column_count as "columnCount",
              columns_json as "columnsJson", column_mapping_json as "columnMappingJson", rows_json as "rowsJson",
              is_original as "isOriginal", parent_dataset_id as "parentDatasetId", quality_score as "qualityScore", created_at as "createdAt"
       FROM datasets WHERE id = $1 AND owner_user_id = $2 LIMIT 1`,
      [req.params.id, userId]
    );
    const row = result.rows[0];
    if (!row) {
      res.status(404).json({ error: 'Dataset not found' });
      return;
    }
    res.json({
      dataset: {
        ...row,
        columns: parseJsonField<string[]>(row.columnsJson, []),
        columnMapping: row.columnMappingJson ? parseJsonField<Record<string, string>>(row.columnMappingJson, {}) : undefined,
        rows: parseJsonField<Record<string, any>[]>(row.rowsJson, []),
        isOriginal: Boolean(row.isOriginal),
        qualityScore: Number(row.qualityScore),
        createdAt: new Date(row.createdAt).toISOString(),
      },
    });
  })
);

app.patch(
  '/api/datasets/:id/mapping',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (blockDemoMutation(req, res)) return;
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
    const existing = await query('SELECT id FROM datasets WHERE id = $1 AND owner_user_id = $2', [
      req.params.id,
      userId,
    ]);
    if (existing.rows.length === 0) {
      res.status(404).json({ error: 'Dataset not found' });
      return;
    }
    if (parsed.data.domain) {
      await query(
        'UPDATE datasets SET column_mapping_json = $1::jsonb, domain = $2 WHERE id = $3 AND owner_user_id = $4',
        [JSON.stringify(parsed.data.columnMapping), parsed.data.domain, req.params.id, userId]
      );
    } else {
      await query('UPDATE datasets SET column_mapping_json = $1::jsonb WHERE id = $2 AND owner_user_id = $3', [
        JSON.stringify(parsed.data.columnMapping),
        req.params.id,
        userId,
      ]);
    }
    await logAudit(userId, 'DATASET_MAPPING_UPDATE', 'dataset', req.params.id);
    res.json({ ok: true, columnMapping: parsed.data.columnMapping });
  })
);

app.post(
  '/api/datasets',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (blockDemoMutation(req, res)) return;
    const parsed = datasetUploadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid dataset payload' });
      return;
    }
    const userId = req.auth!.userId;
    const projRes = await query<{ id: string; company_id: string | null }>(
      'SELECT id, company_id FROM projects WHERE id = $1 AND owner_user_id = $2 LIMIT 1',
      [parsed.data.projectId, userId]
    );
    const proj = projRes.rows[0];
    if (!proj) {
      res.status(404).json({ error: 'Project not found or access denied' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const d = parsed.data;

    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO datasets (
          id, project_id, owner_user_id, company_id, name, domain, source_type, source_name, source_url,
          license, description, date_range_start, date_range_end, row_count, column_count,
          columns_json, column_mapping_json, is_original, parent_dataset_id, quality_score, rows_json, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17::jsonb,$18,$19,$20,$21::jsonb,$22)`,
        [
          id,
          d.projectId,
          userId,
          proj.company_id || null,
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
          d.isOriginal,
          d.parentDatasetId || null,
          d.qualityScore,
          JSON.stringify(d.rows),
          now,
        ]
      );

      // Compute & persist column stats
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
            const normNum = s
              .replace(/INR|USD|EUR|GBP|Rs\.?/gi, '')
              .replace(/[₹$€£,\s%]/g, '')
              .replace(/^\((.+)\)$/, '-$1');
            if (normNum !== '' && Number.isFinite(Number(normNum))) numCount++;
          }
        }
        const detectedType = d.rows.length - missing > 0 && numCount / (d.rows.length - missing) > 0.75 ? 'number' : 'string';
        await client.query(
          `INSERT INTO dataset_columns (id, dataset_id, column_name, detected_type, missing_count, unique_count)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [crypto.randomUUID(), id, col, detectedType, missing, uniq.size]
        );
      }

      if (d.originalFilename) {
        await client.query(
          `INSERT INTO uploaded_files (id, dataset_id, owner_user_id, original_filename, mime_type, size_bytes, uploaded_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [crypto.randomUUID(), id, userId, d.originalFilename, d.mimeType || 'text/csv', d.sizeBytes || 0, now]
        );
      }

      await client.query('UPDATE projects SET updated_at = $1 WHERE id = $2 AND owner_user_id = $3', [
        now,
        d.projectId,
        userId,
      ]);
    });

    await logAudit(userId, 'DATASET_CREATE', 'dataset', id, `${d.name} (${d.rows.length} rows)`);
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
        columnMapping: d.columnMapping,
        isOriginal: d.isOriginal,
        parentDatasetId: d.parentDatasetId,
        qualityScore: d.qualityScore,
        createdAt: now,
      },
    });
  })
);

app.delete(
  '/api/datasets/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (blockDemoMutation(req, res)) return;
    const userId = req.auth!.userId;
    const existing = await query('SELECT id FROM datasets WHERE id = $1 AND owner_user_id = $2', [
      req.params.id,
      userId,
    ]);
    if (existing.rows.length === 0) {
      res.status(404).json({ error: 'Dataset not found' });
      return;
    }
    await query('DELETE FROM datasets WHERE id = $1 AND owner_user_id = $2', [req.params.id, userId]);
    await logAudit(userId, 'DATASET_DELETE', 'dataset', req.params.id);
    res.json({ ok: true });
  })
);

// Analysis history (strict owner + project/dataset ownership checks)
app.get(
  '/api/analyses',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.auth!.isDemo) {
      res.json({ analyses: [] });
      return;
    }
    const userId = req.auth!.userId;
    const result = await query(
      `SELECT id, project_id as "projectId", dataset_id as "datasetId", dataset_name as "datasetName",
              domain, question, summary, sufficient_data as "sufficientData", created_at as "createdAt"
       FROM analysis_results WHERE owner_user_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [userId]
    );
    res.json({
      analyses: result.rows.map((r) => ({
        ...r,
        sufficientData: Boolean(r.sufficientData),
        createdAt: new Date(r.createdAt).toISOString(),
      })),
    });
  })
);

app.post(
  '/api/analyses',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (blockDemoMutation(req, res)) return;
    const parsed = analysisSaveSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid analysis payload' });
      return;
    }
    const userId = req.auth!.userId;
    const d = parsed.data;

    // Verify project ownership before inserting
    const proj = await query('SELECT id FROM projects WHERE id = $1 AND owner_user_id = $2 LIMIT 1', [
      d.projectId,
      userId,
    ]);
    if (proj.rows.length === 0) {
      res.status(404).json({ error: 'Project not found or access denied' });
      return;
    }
    // Verify dataset ownership when referencing a persisted dataset
    const syntheticDatasetIds = new Set(['demo-suite', 'sales-only-check']);
    if (!syntheticDatasetIds.has(d.datasetId) && !d.datasetId.startsWith('local-') && !d.datasetId.startsWith('demo-')) {
      const ds = await query('SELECT id FROM datasets WHERE id = $1 AND owner_user_id = $2 LIMIT 1', [
        d.datasetId,
        userId,
      ]);
      if (ds.rows.length === 0) {
        res.status(404).json({ error: 'Dataset not found or access denied' });
        return;
      }
    }

    const now = new Date().toISOString();
    const sessionId = crypto.randomUUID();
    const resultId = crypto.randomUUID();

    await withTransaction(async (client) => {
      await client.query(
        'INSERT INTO analysis_sessions (id, project_id, owner_user_id, dataset_id, domain, created_at) VALUES ($1,$2,$3,$4,$5,$6)',
        [sessionId, d.projectId, userId, d.datasetId, d.domain, now]
      );
      await client.query(
        'INSERT INTO business_problems (id, session_id, question, detected_domain, sufficient_data, created_at) VALUES ($1,$2,$3,$4,$5,$6)',
        [crypto.randomUUID(), sessionId, d.question, d.domain, d.sufficientData, now]
      );
      await client.query(
        `INSERT INTO analysis_results (
          id, session_id, owner_user_id, project_id, dataset_id, dataset_name, domain, question, summary, sufficient_data, result_json, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12)`,
        [resultId, sessionId, userId, d.projectId, d.datasetId, d.datasetName, d.domain, d.question, d.summary, d.sufficientData, JSON.stringify(d.result), now]
      );

      for (const r of d.recommendations) {
        await client.query(
          `INSERT INTO recommendations (id, analysis_result_id, problem, evidence, kpi, action, priority, expected_direction, dependencies, risks, limitations)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [crypto.randomUUID(), resultId, r.problem, r.evidence, r.kpi, r.action, r.priority, r.expectedDirection, r.dependencies, r.risks, r.limitations]
        );
      }
    });

    await logAudit(userId, 'ANALYSIS_SAVED', 'analysis_result', resultId, d.question);
    res.status(201).json({ id: resultId, createdAt: now });
  })
);

// Reports history (strict owner + project/dataset ownership checks)
app.get(
  '/api/reports',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.auth!.isDemo) {
      res.json({ reports: [] });
      return;
    }
    const userId = req.auth!.userId;
    const result = await query(
      `SELECT id, project_id as "projectId", dataset_id as "datasetId", dataset_name as "datasetName",
              title, format, sections_included as "sectionsIncluded", created_at as "createdAt"
       FROM reports WHERE owner_user_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [userId]
    );
    res.json({
      reports: result.rows.map((r) => ({
        ...r,
        createdAt: new Date(r.createdAt).toISOString(),
      })),
    });
  })
);

app.post(
  '/api/reports',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (blockDemoMutation(req, res)) return;
    const parsed = reportSaveSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid report record' });
      return;
    }
    const userId = req.auth!.userId;
    const d = parsed.data;

    const proj = await query('SELECT id FROM projects WHERE id = $1 AND owner_user_id = $2 LIMIT 1', [
      d.projectId,
      userId,
    ]);
    if (proj.rows.length === 0) {
      res.status(404).json({ error: 'Project not found or access denied' });
      return;
    }
    if (d.datasetId !== 'demo-suite' && !d.datasetId.startsWith('local-') && !d.datasetId.startsWith('demo-')) {
      const ds = await query('SELECT id FROM datasets WHERE id = $1 AND owner_user_id = $2 LIMIT 1', [
        d.datasetId,
        userId,
      ]);
      if (ds.rows.length === 0) {
        res.status(404).json({ error: 'Dataset not found or access denied' });
        return;
      }
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await query(
      `INSERT INTO reports (id, project_id, owner_user_id, dataset_id, dataset_name, title, format, sections_included, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [id, d.projectId, userId, d.datasetId, d.datasetName, d.title, d.format, d.sectionsIncluded, now]
    );
    await logAudit(userId, 'REPORT_GENERATED', 'report', id, `${d.title} (${d.format})`);
    res.status(201).json({ report: { id, ...d, createdAt: now } });
  })
);

// Real multi-sheet Excel Workbook generator using ExcelJS with live Excel formulas
app.post(
  '/api/export/excel',
  requireAuth,
  heavyEndpointLimiter,
  asyncHandler(async (req, res) => {
    const parsed = excelExportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Excel export payload.' });
      return;
    }
    const body = parsed.data;

    try {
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

      const exec = wb.addWorksheet('Executive Summary');
      exec.columns = [{ width: 32 }, { width: 38 }, { width: 42 }];
      const titleRow = exec.addRow(['InsightForge — Executive Business Intelligence Report']);
      titleRow.font = { bold: true, size: 16, color: { argb: 'FF0F172A' } };
      exec.addRow(['Report Title', body.title]);
      exec.addRow(['Dataset', body.datasetName]);
      exec.addRow(['Data Classification', body.sourceType]);
      exec.addRow(['Reporting Period', body.reportingPeriod]);
      exec.addRow(['Generated At', new Date().toISOString()]);
      exec.addRow([]);
      const kpiTitle = exec.addRow(['Key Performance Indicator', 'Calculated Value', 'Formula / Basis']);
      kpiTitle.eachCell((c) => {
        c.fill = subHeaderFill;
        c.font = headerFont;
      });
      for (const k of body.kpis) {
        exec.addRow([k.label, k.value, k.formulaNote]);
      }
      exec.addRow([]);
      exec.addRow([
        'Workbook Integrity Note',
        'Original data is preserved on the "Original Data" worksheet. Calculated values originate strictly from the selected dataset rows.',
      ]);

      styleTableSheet(wb.addWorksheet('Original Data'), body.originalRows);
      styleTableSheet(wb.addWorksheet('Cleaned Data'), body.cleanedRows || body.originalRows);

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
      const origRows = body.originalRows;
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

      styleTableSheet(wb.addWorksheet('Sales Analysis'), body.salesSummary || []);
      styleTableSheet(wb.addWorksheet('Inventory Analysis'), body.inventorySummary || []);
      styleTableSheet(wb.addWorksheet('Customer Analysis'), body.customerSummary || []);
      styleTableSheet(wb.addWorksheet('Operations Analysis'), body.operationsSummary || []);

      const recWs = wb.addWorksheet('Recommendations');
      styleTableSheet(
        recWs,
        body.recommendations.map((r) => ({
          Priority: r.priority,
          'Identified Problem': r.problem,
          Evidence: r.evidence,
          'Target KPI': r.kpi,
          'Recommended Action': r.action,
          'Expected Direction': r.expectedDirection,
          Risks: r.risks,
        }))
      );
      if (body.recommendations.length > 0) {
        recWs.addConditionalFormatting({
          ref: `A2:A${body.recommendations.length + 1}`,
          rules: [
            {
              type: 'containsText',
              operator: 'containsText',
              text: 'High',
              priority: 1,
              style: {
                font: { bold: true, color: { argb: 'FFDC2626' } },
                fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFEE2E2' } },
              },
            },
          ],
        });
      }

      styleTableSheet(
        wb.addWorksheet('Data Sources'),
        body.sources.map((s) => ({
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
  })
);

// Optional consent-gated AI narrative enhancement using @google/genai (sends ONLY aggregated metrics, never raw rows/PII)
app.post(
  '/api/solve-narrative',
  requireAuth,
  heavyEndpointLimiter,
  asyncHandler(async (req, res) => {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      res.status(503).json({
        error:
          'External AI narrative enhancement is not configured on this server (GEMINI_API_KEY not set). Core deterministic analytics remain fully available.',
      });
      return;
    }
    const schema = z.object({
      question: z.string().min(3).max(500),
      domainLabel: z.string().max(120),
      kpis: z.array(z.object({ label: z.string(), value: z.string() })).max(30),
      findings: z.array(z.string()).max(30),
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
  })
);

// Optional external Python FastAPI Analytics Bridge (never simulates Python in JS)
app.get(
  '/api/python/status',
  asyncHandler(async (_req, res) => {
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
  })
);

app.post(
  '/api/python/analyze',
  requireAuth,
  heavyEndpointLimiter,
  asyncHandler(async (req, res) => {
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
        body: JSON.stringify({ rows: Array.isArray(req.body?.rows) ? req.body.rows : [] }),
      });
      const data = await resp.json();
      res.status(resp.status).json(data);
    } catch {
      res.status(502).json({ error: 'Unable to reach external Python FastAPI service.' });
    }
  })
);

// Audit logs for user transparency
app.get(
  '/api/audit-logs',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.auth!.isDemo) {
      res.json({ logs: [] });
      return;
    }
    const result = await query(
      `SELECT id, action, entity_type as "entityType", entity_id as "entityId", details, created_at as "createdAt"
       FROM audit_logs WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
      [req.auth!.userId]
    );
    res.json({
      logs: result.rows.map((r) => ({
        ...r,
        createdAt: new Date(r.createdAt).toISOString(),
      })),
    });
  })
);

// JSON 404 for unknown API paths
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Global error handler (sanitized — never exposes stack traces, SQL, or credentials)
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof DatabaseError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  if (err instanceof Error && err.message === 'Origin not allowed by CORS') {
    res.status(403).json({ error: 'Cross-origin request blocked by CORS policy.' });
    return;
  }
  const bodyErr = err as { type?: string; status?: number };
  if (bodyErr?.type === 'entity.too.large' || bodyErr?.status === 413) {
    res.status(413).json({
      error: 'Request payload exceeds the 4 MB serverless API limit. For larger files, analyze in-browser or reduce the uploaded row count.',
    });
    return;
  }
  if (bodyErr?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Malformed JSON request body.' });
    return;
  }
  console.error('Unhandled server error:', err instanceof Error ? err.message : err);
  res.status(500).json({ error: 'Internal server error' });
});

export { isDatabaseConfigured };
export default app;
