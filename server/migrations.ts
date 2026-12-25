import type { PoolClient } from 'pg';

export interface Migration {
  id: string;
  description: string;
  sql: string;
}

/**
 * Idempotent PostgreSQL migrations using TEXT primary/foreign keys
 * to preserve existing string IDs (e.g., user-demo-insightforge, ws-demo-insightforge,
 * proj-demo-operations, comp-demo-insightforge) across all tables and relationships.
 */
export const MIGRATIONS: Migration[] = [
  {
    id: '001_initial_insightforge_schema',
    description: 'Create 17-table multi-company InsightForge PostgreSQL schema with TEXT IDs and JSONB payloads',
    sql: `
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        is_demo BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS companies (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT UNIQUE NOT NULL,
        plan_tier TEXT NOT NULL DEFAULT 'standard',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS company_memberships (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'admin', 'analyst', 'viewer')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (company_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS user_sessions (
        token_hash CHAR(64) PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at BIGINT NOT NULL,
        revoked BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS user_profiles (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        full_name TEXT NOT NULL,
        organization TEXT NOT NULL DEFAULT '',
        role_title TEXT NOT NULL DEFAULT 'Business Analyst',
        pii_masking_default BOOLEAN NOT NULL DEFAULT TRUE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS workspaces (
        id TEXT PRIMARY KEY,
        company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
        owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
        owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        industry TEXT NOT NULL DEFAULT 'Multi-Channel Operations',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS data_sources (
        id TEXT PRIMARY KEY,
        source_type TEXT NOT NULL,
        name TEXT NOT NULL,
        url TEXT,
        license TEXT,
        description TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS datasets (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
        owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        data_source_id TEXT REFERENCES data_sources(id) ON DELETE SET NULL,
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
        columns_json JSONB NOT NULL,
        column_mapping_json JSONB,
        is_original BOOLEAN NOT NULL DEFAULT TRUE,
        parent_dataset_id TEXT,
        quality_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        rows_json JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS dataset_columns (
        id TEXT PRIMARY KEY,
        dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
        column_name TEXT NOT NULL,
        detected_type TEXT NOT NULL,
        missing_count INTEGER NOT NULL DEFAULT 0,
        unique_count INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS uploaded_files (
        id TEXT PRIMARY KEY,
        dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
        owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        original_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS analysis_sessions (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        dataset_id TEXT,
        domain TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS business_problems (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES analysis_sessions(id) ON DELETE CASCADE,
        question TEXT NOT NULL,
        detected_domain TEXT NOT NULL,
        sufficient_data BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS analysis_results (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES analysis_sessions(id) ON DELETE CASCADE,
        owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        dataset_id TEXT NOT NULL,
        dataset_name TEXT NOT NULL,
        domain TEXT NOT NULL,
        question TEXT NOT NULL,
        summary TEXT NOT NULL,
        sufficient_data BOOLEAN NOT NULL DEFAULT TRUE,
        result_json JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS recommendations (
        id TEXT PRIMARY KEY,
        analysis_result_id TEXT NOT NULL REFERENCES analysis_results(id) ON DELETE CASCADE,
        problem TEXT NOT NULL,
        evidence TEXT NOT NULL,
        kpi TEXT NOT NULL,
        action TEXT NOT NULL,
        priority TEXT NOT NULL,
        expected_direction TEXT NOT NULL,
        dependencies TEXT NOT NULL,
        risks TEXT NOT NULL,
        limitations TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS reports (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        dataset_id TEXT NOT NULL,
        dataset_name TEXT NOT NULL,
        title TEXT NOT NULL,
        format TEXT NOT NULL,
        sections_included INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        details TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_memberships_user ON company_memberships(user_id);
      CREATE INDEX IF NOT EXISTS idx_memberships_company ON company_memberships(company_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires ON user_sessions(expires_at);
      CREATE INDEX IF NOT EXISTS idx_workspaces_owner ON workspaces(owner_user_id);
      CREATE INDEX IF NOT EXISTS idx_projects_company ON projects(company_id);
      CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner_user_id);
      CREATE INDEX IF NOT EXISTS idx_datasets_company ON datasets(company_id);
      CREATE INDEX IF NOT EXISTS idx_datasets_project ON datasets(project_id);
      CREATE INDEX IF NOT EXISTS idx_datasets_owner ON datasets(owner_user_id);
      CREATE INDEX IF NOT EXISTS idx_dataset_columns_dataset ON dataset_columns(dataset_id);
      CREATE INDEX IF NOT EXISTS idx_analysis_owner ON analysis_results(owner_user_id);
      CREATE INDEX IF NOT EXISTS idx_reports_owner ON reports(owner_user_id);
      CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(user_id);
    `,
  },
  {
    id: '002_safe_additive_columns_and_cleanup',
    description: 'Ensure additive tenant/mapping columns exist on legacy installations',
    sql: `
      ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS company_id TEXT;
      ALTER TABLE projects ADD COLUMN IF NOT EXISTS company_id TEXT;
      ALTER TABLE datasets ADD COLUMN IF NOT EXISTS company_id TEXT;
      ALTER TABLE datasets ADD COLUMN IF NOT EXISTS column_mapping_json JSONB;
    `,
  },
];

export async function runMigrations(client: PoolClient): Promise<string[]> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const appliedRes = await client.query<{ id: string }>('SELECT id FROM schema_migrations');
  const applied = new Set(appliedRes.rows.map((r) => r.id));
  const newlyApplied: string[] = [];

  // Use a PostgreSQL advisory lock so concurrent serverless cold starts do not race migrations.
  await client.query('SELECT pg_advisory_lock(748291045)');
  try {
    for (const migration of MIGRATIONS) {
      if (applied.has(migration.id)) continue;
      await client.query('BEGIN');
      try {
        await client.query(migration.sql);
        await client.query(
          'INSERT INTO schema_migrations (id, description) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
          [migration.id, migration.description]
        );
        await client.query('COMMIT');
        newlyApplied.push(migration.id);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock(748291045)');
  }

  return newlyApplied;
}
