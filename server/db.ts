import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'insightforge.sqlite');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_profiles (
      user_id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      organization TEXT NOT NULL DEFAULT '',
      role_title TEXT NOT NULL DEFAULT 'Business Analyst',
      pii_masking_default INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      owner_user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      industry TEXT NOT NULL DEFAULT 'Multi-Channel Operations',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS data_sources (
      id TEXT PRIMARY KEY,
      source_type TEXT NOT NULL,
      name TEXT NOT NULL,
      url TEXT,
      license TEXT,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS datasets (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      owner_user_id TEXT NOT NULL,
      data_source_id TEXT,
      name TEXT NOT NULL,
      domain TEXT NOT NULL,
      source_type TEXT NOT NULL,
      source_name TEXT NOT NULL,
      source_url TEXT,
      license TEXT,
      description TEXT NOT NULL DEFAULT '',
      date_range_start TEXT,
      date_range_end TEXT,
      row_count INTEGER NOT NULL DEFAULT 0,
      column_count INTEGER NOT NULL DEFAULT 0,
      columns_json TEXT NOT NULL,
      is_original INTEGER NOT NULL DEFAULT 1,
      parent_dataset_id TEXT,
      quality_score REAL NOT NULL DEFAULT 0,
      rows_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (data_source_id) REFERENCES data_sources(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS dataset_columns (
      id TEXT PRIMARY KEY,
      dataset_id TEXT NOT NULL,
      column_name TEXT NOT NULL,
      detected_type TEXT NOT NULL,
      missing_count INTEGER NOT NULL DEFAULT 0,
      unique_count INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS uploaded_files (
      id TEXT PRIMARY KEY,
      dataset_id TEXT NOT NULL,
      owner_user_id TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      uploaded_at TEXT NOT NULL,
      FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS analysis_sessions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      owner_user_id TEXT NOT NULL,
      dataset_id TEXT,
      domain TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS business_problems (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      question TEXT NOT NULL,
      detected_domain TEXT NOT NULL,
      sufficient_data INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES analysis_sessions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS analysis_results (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      owner_user_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      dataset_id TEXT NOT NULL,
      dataset_name TEXT NOT NULL,
      domain TEXT NOT NULL,
      question TEXT NOT NULL,
      summary TEXT NOT NULL,
      sufficient_data INTEGER NOT NULL DEFAULT 1,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES analysis_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS recommendations (
      id TEXT PRIMARY KEY,
      analysis_result_id TEXT NOT NULL,
      problem TEXT NOT NULL,
      evidence TEXT NOT NULL,
      kpi TEXT NOT NULL,
      action TEXT NOT NULL,
      priority TEXT NOT NULL,
      expected_direction TEXT NOT NULL,
      dependencies TEXT NOT NULL,
      risks TEXT NOT NULL,
      limitations TEXT NOT NULL,
      FOREIGN KEY (analysis_result_id) REFERENCES analysis_results(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      owner_user_id TEXT NOT NULL,
      dataset_id TEXT NOT NULL,
      dataset_name TEXT NOT NULL,
      title TEXT NOT NULL,
      format TEXT NOT NULL,
      sections_included INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      plan_tier TEXT NOT NULL DEFAULT 'standard',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS company_memberships (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'owner',
      created_at TEXT NOT NULL,
      UNIQUE(company_id, user_id),
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner_user_id);
    CREATE INDEX IF NOT EXISTS idx_datasets_project ON datasets(project_id);
    CREATE INDEX IF NOT EXISTS idx_datasets_owner ON datasets(owner_user_id);
    CREATE INDEX IF NOT EXISTS idx_analysis_owner ON analysis_results(owner_user_id);
    CREATE INDEX IF NOT EXISTS idx_reports_owner ON reports(owner_user_id);
    CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id);
  `);

  // Safe idempotent column migrations for existing databases
  const addColIfMissing = (table: string, col: string, ddl: string) => {
    const info = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!info.some((r) => r.name === col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
    }
  };
  addColIfMissing('workspaces', 'company_id', 'TEXT');
  addColIfMissing('projects', 'company_id', 'TEXT');
  addColIfMissing('datasets', 'company_id', 'TEXT');
  addColIfMissing('datasets', 'column_mapping_json', 'TEXT');

  seedReferenceDataSources();
}

function seedReferenceDataSources() {
  const existing = db.prepare('SELECT COUNT(*) as c FROM data_sources').get() as { c: number };
  if (existing.c > 0) return;

  const insert = db.prepare(`
    INSERT INTO data_sources (id, source_type, name, url, license, description, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const now = new Date().toISOString();
  const sources = [
    [
      'src-synthetic-enterprise',
      'synthetic_demo',
      'InsightForge Synthetic Operations Suite',
      null,
      'CC0 / Portfolio Demo Only',
      'Deterministic synthetic operational data generated for demonstration across Sales, Inventory, Supply Chain, Customer, HR, and Operations. Clearly labeled as non-real demo data.',
      now,
    ],
    [
      'src-uci-retail',
      'public_dataset',
      'UCI Online Retail II Dataset',
      'https://archive.ics.uci.edu/dataset/502/online+retail+ii',
      'CC BY 4.0',
      'Real transactional retail sales data covering UK-based online retail transactions for RFM, basket, and seasonality analysis.',
      now,
    ],
    [
      'src-kaggle-supply',
      'public_dataset',
      'Kaggle Public Supply Chain & Logistics Datasets',
      'https://www.kaggle.com/datasets?search=supply+chain+logistics',
      'Varies by dataset',
      'Community-hosted shipment, lead time, warehouse, and procurement datasets.',
      now,
    ],
    [
      'src-world-bank',
      'public_dataset',
      'World Bank Open Data',
      'https://data.worldbank.org/',
      'CC BY 4.0',
      'Global macroeconomic, trade, logistics performance index (LPI), and labor indicators.',
      now,
    ],
    [
      'src-data-gov-in',
      'public_dataset',
      'Open Government Data (OGD) Platform India',
      'https://data.gov.in/',
      'GODL-India',
      'Official Indian government datasets covering retail indices, logistics, industry, and workforce statistics.',
      now,
    ],
  ];
  for (const row of sources) {
    insert.run(...row);
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(keyHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

export function logAudit(
  userId: string | null,
  action: string,
  entityType: string,
  entityId?: string,
  details?: string
) {
  db.prepare(`
    INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(crypto.randomUUID(), userId, action, entityType, entityId ?? null, details ?? null, new Date().toISOString());
}

export function ensureUserCompany(userId: string, orgName: string): { companyId: string; companyName: string; role: string } {
  const existing = db
    .prepare(
      `SELECT c.id as companyId, c.name as companyName, m.role
       FROM company_memberships m
       JOIN companies c ON c.id = m.company_id
       WHERE m.user_id = ?
       LIMIT 1`
    )
    .get(userId) as { companyId: string; companyName: string; role: string } | undefined;
  if (existing) return existing;

  const companyId = userId === 'user-demo-insightforge' ? 'comp-demo-insightforge' : crypto.randomUUID();
  const safeName = (orgName || 'Personal Company').trim();
  const slug = `${safeName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${companyId.slice(0, 8)}`;
  const now = new Date().toISOString();

  db.prepare('INSERT OR IGNORE INTO companies (id, name, slug, plan_tier, created_at) VALUES (?, ?, ?, ?, ?)').run(
    companyId,
    safeName,
    slug,
    userId === 'user-demo-insightforge' ? 'sandbox' : 'standard',
    now
  );
  db.prepare('INSERT OR IGNORE INTO company_memberships (id, company_id, user_id, role, created_at) VALUES (?, ?, ?, ?, ?)').run(
    crypto.randomUUID(),
    companyId,
    userId,
    'owner',
    now
  );
  db.prepare('UPDATE workspaces SET company_id = ? WHERE owner_user_id = ? AND company_id IS NULL').run(companyId, userId);
  db.prepare('UPDATE projects SET company_id = ? WHERE owner_user_id = ? AND company_id IS NULL').run(companyId, userId);
  db.prepare('UPDATE datasets SET company_id = ? WHERE owner_user_id = ? AND company_id IS NULL').run(companyId, userId);

  return { companyId, companyName: safeName, role: 'owner' };
}

export function getOrCreateDemoUser() {
  const demoEmail = 'demo@insightforge.local';
  const existing = db.prepare('SELECT id, email, is_demo, created_at FROM users WHERE email = ?').get(demoEmail) as
    | { id: string; email: string; is_demo: number; created_at: string }
    | undefined;
  if (existing) {
    const ws = db.prepare('SELECT id, name FROM workspaces WHERE owner_user_id = ? LIMIT 1').get(existing.id) as {
      id: string;
      name: string;
    };
    const profile = db
      .prepare('SELECT full_name, organization, role_title, pii_masking_default FROM user_profiles WHERE user_id = ?')
      .get(existing.id) as {
      full_name: string;
      organization: string;
      role_title: string;
      pii_masking_default: number;
    };
    const comp = ensureUserCompany(existing.id, profile.organization);
    return {
      id: existing.id,
      email: existing.email,
      fullName: profile.full_name,
      organization: profile.organization,
      roleTitle: profile.role_title,
      workspaceId: ws.id,
      workspaceName: ws.name,
      companyId: comp.companyId,
      companyName: comp.companyName,
      companyRole: comp.role,
      isDemo: true,
      piiMaskingDefault: Boolean(profile.pii_masking_default),
      createdAt: existing.created_at,
    };
  }

  const now = new Date().toISOString();
  const userId = 'user-demo-insightforge';
  const workspaceId = 'ws-demo-insightforge';
  const projectId = 'proj-demo-operations';

  // Random unusable password hash so direct password login to demo account is disabled
  const lockedHash = hashPassword(crypto.randomBytes(32).toString('hex'));

  db.prepare('INSERT INTO users (id, email, password_hash, is_demo, created_at) VALUES (?, ?, ?, 1, ?)').run(
    userId,
    demoEmail,
    lockedHash,
    now
  );
  db.prepare(
    'INSERT INTO user_profiles (user_id, full_name, organization, role_title, pii_masking_default, updated_at) VALUES (?, ?, ?, ?, 1, ?)'
  ).run(userId, 'Demo Analyst', 'InsightForge Sandbox (Synthetic Data)', 'Operations Analytics Lead', now);
  db.prepare('INSERT INTO workspaces (id, owner_user_id, name, created_at) VALUES (?, ?, ?, ?)').run(
    workspaceId,
    userId,
    'Demo Operations Workspace',
    now
  );
  db.prepare(
    'INSERT INTO projects (id, workspace_id, owner_user_id, name, description, industry, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    projectId,
    workspaceId,
    userId,
    'Apex Retail & Supply Operations (Demo)',
    'Synthetic multi-domain demonstration project spanning sales, inventory, supply chain, customer retention, HR, and fulfillment operations.',
    'Omnichannel Retail & Distribution',
    now,
    now
  );
  const comp = ensureUserCompany(userId, 'InsightForge Sandbox (Synthetic Data)');

  logAudit(userId, 'DEMO_WORKSPACE_INIT', 'workspace', workspaceId, 'Initialized synthetic demo sandbox');

  return {
    id: userId,
    email: demoEmail,
    fullName: 'Demo Analyst',
    organization: 'InsightForge Sandbox (Synthetic Data)',
    roleTitle: 'Operations Analytics Lead',
    workspaceId,
    workspaceName: 'Demo Operations Workspace',
    companyId: comp.companyId,
    companyName: comp.companyName,
    companyRole: comp.role,
    isDemo: true,
    piiMaskingDefault: true,
    createdAt: now,
  };
}
