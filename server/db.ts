import crypto from 'node:crypto';
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import { runMigrations } from './migrations.ts';

/**
 * Typed error raised when DATABASE_URL is missing or PostgreSQL is unreachable.
 * Never leaks connection strings, passwords, or internal SQL details to clients.
 */
export class DatabaseError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 503, code = 'DATABASE_UNAVAILABLE', cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'DatabaseError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

function resolveSslConfig(connectionString: string): boolean | { rejectUnauthorized: boolean } {
  const override = (process.env.PG_SSL || '').trim().toLowerCase();
  if (override === 'false' || override === '0' || override === 'disable') return false;
  if (override === 'true' || override === '1' || override === 'require') {
    return { rejectUnauthorized: false };
  }
  const lower = connectionString.toLowerCase();
  if (
    lower.includes('sslmode=require') ||
    lower.includes('sslmode=verify-ca') ||
    lower.includes('sslmode=verify-full') ||
    lower.includes('neon.tech') ||
    lower.includes('supabase.co') ||
    lower.includes('supabase.com') ||
    lower.includes('render.com') ||
    lower.includes('amazonaws.com')
  ) {
    return { rejectUnauthorized: false };
  }
  const isLocal = lower.includes('localhost') || lower.includes('127.0.0.1');
  if (process.env.NODE_ENV === 'production' && !isLocal) {
    return { rejectUnauthorized: false };
  }
  return false;
}

// Reuse a single pg.Pool across warm Vercel serverless invocations on the same runtime instance.
declare global {
  // eslint-disable-next-line no-var
  var __insightforgePgPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __insightforgeInitPromise: Promise<void> | undefined;
}

export function getPool(): Pool {
  const connectionString = (process.env.DATABASE_URL || '').trim();
  if (!connectionString) {
    throw new DatabaseError(
      'PostgreSQL is not configured on this server (DATABASE_URL environment variable is required).',
      503,
      'DATABASE_NOT_CONFIGURED'
    );
  }

  if (!globalThis.__insightforgePgPool) {
    const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
    const pool = new Pool({
      connectionString,
      ssl: resolveSslConfig(connectionString),
      max: isServerless ? 5 : 10,
      idleTimeoutMillis: isServerless ? 10_000 : 30_000,
      connectionTimeoutMillis: 8_000,
      allowExitOnIdle: isServerless,
    });

    pool.on('error', (err) => {
      console.error('PostgreSQL pool idle client error:', err.message);
    });

    globalThis.__insightforgePgPool = pool;
  }

  return globalThis.__insightforgePgPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  const pool = getPool();
  try {
    return await pool.query<T>(text, params);
  } catch (err) {
    if (err instanceof DatabaseError) throw err;
    console.error('PostgreSQL query error:', err instanceof Error ? err.message : err);
    throw new DatabaseError('Database operation failed. Please try again shortly.', 503, 'DATABASE_QUERY_ERROR', err);
  }
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = getPool();
  let client: PoolClient;
  try {
    client = await pool.connect();
  } catch (err) {
    console.error('PostgreSQL connection error:', err instanceof Error ? err.message : err);
    throw new DatabaseError('Unable to connect to PostgreSQL database.', 503, 'DATABASE_CONNECTION_ERROR', err);
  }
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err instanceof DatabaseError) throw err;
    console.error('PostgreSQL transaction error:', err instanceof Error ? err.message : err);
    throw new DatabaseError('Database transaction failed.', 500, 'DATABASE_TX_ERROR', err);
  } finally {
    client.release();
  }
}

export async function initDatabase(): Promise<void> {
  if (!isDatabaseConfigured()) {
    throw new DatabaseError(
      'PostgreSQL is not configured on this server (DATABASE_URL environment variable is required).',
      503,
      'DATABASE_NOT_CONFIGURED'
    );
  }

  if (!globalThis.__insightforgeInitPromise) {
    globalThis.__insightforgeInitPromise = (async () => {
      const pool = getPool();
      let client: PoolClient | undefined;
      try {
        client = await pool.connect();
        await runMigrations(client);
        await seedReferenceDataSources(client);
      } catch (err) {
        // Clear cached promise so subsequent requests can retry after a transient outage
        globalThis.__insightforgeInitPromise = undefined;
        console.error('PostgreSQL initialization error:', err instanceof Error ? err.message : err);
        throw new DatabaseError(
          'Database initialization failed. Verify DATABASE_URL and network access.',
          503,
          'DATABASE_INIT_ERROR',
          err
        );
      } finally {
        client?.release();
      }
    })();
  }

  return globalThis.__insightforgeInitPromise;
}

export async function checkDatabaseHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  latencyMs?: number;
  error?: string;
}> {
  if (!isDatabaseConfigured()) {
    return {
      configured: false,
      connected: false,
      error: 'DATABASE_URL environment variable is not set.',
    };
  }
  const start = Date.now();
  try {
    const pool = getPool();
    await pool.query('SELECT 1');
    return {
      configured: true,
      connected: true,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    console.error('PostgreSQL health check failed:', err instanceof Error ? err.message : err);
    return {
      configured: true,
      connected: false,
      error: 'Database connection check failed.',
    };
  }
}

async function seedReferenceDataSources(client: PoolClient): Promise<void> {
  const existing = await client.query<{ c: string }>('SELECT COUNT(*)::text as c FROM data_sources');
  if (Number(existing.rows[0]?.c || 0) > 0) return;

  const sources: [string, string, string, string | null, string, string][] = [
    [
      'src-synthetic-enterprise',
      'synthetic_demo',
      'InsightForge Synthetic Operations Suite',
      null,
      'CC0 / Portfolio Demo Only',
      'Deterministic synthetic operational data generated for demonstration across Sales, Inventory, Supply Chain, Customer, HR, and Operations. Clearly labeled as non-real demo data.',
    ],
    [
      'src-uci-retail',
      'public_dataset',
      'UCI Online Retail II Dataset',
      'https://archive.ics.uci.edu/dataset/502/online+retail+ii',
      'CC BY 4.0',
      'Real transactional retail sales data covering UK-based online retail transactions for RFM, basket, and seasonality analysis.',
    ],
    [
      'src-kaggle-supply',
      'public_dataset',
      'Kaggle Public Supply Chain & Logistics Datasets',
      'https://www.kaggle.com/datasets?search=supply+chain+logistics',
      'Varies by dataset',
      'Community-hosted shipment, lead time, warehouse, and procurement datasets.',
    ],
    [
      'src-world-bank',
      'public_dataset',
      'World Bank Open Data',
      'https://data.worldbank.org/',
      'CC BY 4.0',
      'Global macroeconomic, trade, logistics performance index (LPI), and labor indicators.',
    ],
    [
      'src-data-gov-in',
      'public_dataset',
      'Open Government Data (OGD) Platform India',
      'https://data.gov.in/',
      'GODL-India',
      'Official Indian government datasets covering retail indices, logistics, industry, and workforce statistics.',
    ],
  ];

  for (const row of sources) {
    await client.query(
      `INSERT INTO data_sources (id, source_type, name, url, license, description)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO NOTHING`,
      row
    );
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

export async function logAudit(
  userId: string | null,
  action: string,
  entityType: string,
  entityId?: string,
  details?: string
): Promise<void> {
  try {
    await query(
      `INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, details)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [crypto.randomUUID(), userId, action, entityType, entityId ?? null, details ?? null]
    );
  } catch (err) {
    console.error('Audit log insert failed:', err instanceof Error ? err.message : err);
  }
}

export async function ensureUserCompany(
  userId: string,
  orgName: string
): Promise<{ companyId: string; companyName: string; role: string }> {
  const existing = await query<{ companyId: string; companyName: string; role: string }>(
    `SELECT c.id as "companyId", c.name as "companyName", m.role
     FROM company_memberships m
     JOIN companies c ON c.id = m.company_id
     WHERE m.user_id = $1
     LIMIT 1`,
    [userId]
  );
  if (existing.rows[0]) return existing.rows[0];

  const companyId = userId === 'user-demo-insightforge' ? 'comp-demo-insightforge' : crypto.randomUUID();
  const safeName = (orgName || 'Personal Company').trim();
  const slug = `${safeName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${companyId.slice(0, 8)}`;

  await query(
    `INSERT INTO companies (id, name, slug, plan_tier)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (id) DO NOTHING`,
    [companyId, safeName, slug, userId === 'user-demo-insightforge' ? 'sandbox' : 'standard']
  );
  await query(
    `INSERT INTO company_memberships (id, company_id, user_id, role)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (company_id, user_id) DO NOTHING`,
    [crypto.randomUUID(), companyId, userId, 'owner']
  );
  await query('UPDATE workspaces SET company_id = $1 WHERE owner_user_id = $2 AND company_id IS NULL', [companyId, userId]);
  await query('UPDATE projects SET company_id = $1 WHERE owner_user_id = $2 AND company_id IS NULL', [companyId, userId]);
  await query('UPDATE datasets SET company_id = $1 WHERE owner_user_id = $2 AND company_id IS NULL', [companyId, userId]);

  return { companyId, companyName: safeName, role: 'owner' };
}

/**
 * Preserves canonical user-demo-insightforge TEXT IDs and relationships in PostgreSQL.
 * Note: Demo uploads in the UI are isolated strictly in browser memory per visitor so
 * no visitor can see, modify, or delete another visitor's uploaded demo data.
 */
export async function getOrCreateDemoUser() {
  const demoEmail = 'demo@insightforge.local';
  const existing = await query<{ id: string; email: string; is_demo: boolean; created_at: Date }>(
    'SELECT id, email, is_demo, created_at FROM users WHERE id = $1 OR email = $2 LIMIT 1',
    ['user-demo-insightforge', demoEmail]
  );

  if (!existing.rows[0]) {
    const userId = 'user-demo-insightforge';
    const workspaceId = 'ws-demo-insightforge';
    const projectId = 'proj-demo-operations';
    const lockedHash = hashPassword(crypto.randomBytes(32).toString('hex'));

    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO users (id, email, password_hash, is_demo)
         VALUES ($1, $2, $3, TRUE)
         ON CONFLICT (id) DO NOTHING`,
        [userId, demoEmail, lockedHash]
      );
      await client.query(
        `INSERT INTO user_profiles (user_id, full_name, organization, role_title, pii_masking_default)
         VALUES ($1, $2, $3, $4, TRUE)
         ON CONFLICT (user_id) DO NOTHING`,
        [userId, 'Demo Analyst', 'InsightForge Sandbox (Synthetic Data)', 'Operations Analytics Lead']
      );
      await client.query(
        `INSERT INTO workspaces (id, owner_user_id, name)
         VALUES ($1, $2, $3)
         ON CONFLICT (id) DO NOTHING`,
        [workspaceId, userId, 'Demo Operations Workspace']
      );
      await client.query(
        `INSERT INTO projects (id, workspace_id, owner_user_id, name, description, industry)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO NOTHING`,
        [
          projectId,
          workspaceId,
          userId,
          'Apex Retail & Supply Operations (Demo)',
          'Synthetic multi-domain demonstration project spanning sales, inventory, supply chain, customer retention, HR, and fulfillment operations.',
          'Omnichannel Retail & Distribution',
        ]
      );
    });
    await ensureUserCompany(userId, 'InsightForge Sandbox (Synthetic Data)');
    await logAudit(userId, 'DEMO_WORKSPACE_INIT', 'workspace', workspaceId, 'Initialized synthetic demo sandbox');
  }

  const demoRow = (
    await query<{ id: string; email: string; created_at: Date }>(
      'SELECT id, email, created_at FROM users WHERE id = $1 LIMIT 1',
      ['user-demo-insightforge']
    )
  ).rows[0];
  const ws = (
    await query<{ id: string; name: string }>(
      'SELECT id, name FROM workspaces WHERE owner_user_id = $1 LIMIT 1',
      [demoRow.id]
    )
  ).rows[0];
  const profile = (
    await query<{ full_name: string; organization: string; role_title: string; pii_masking_default: boolean }>(
      'SELECT full_name, organization, role_title, pii_masking_default FROM user_profiles WHERE user_id = $1',
      [demoRow.id]
    )
  ).rows[0];
  const comp = await ensureUserCompany(demoRow.id, profile.organization);

  return {
    id: demoRow.id,
    email: demoRow.email,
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
    createdAt: new Date(demoRow.created_at).toISOString(),
  };
}
