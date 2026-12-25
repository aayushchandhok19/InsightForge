-- InsightForge Multi-Company PostgreSQL Production Schema
-- Mirrors the active 17-table SQLite schema initialized in server/db.ts
-- Includes company-level RBAC isolation, revocable sessions, column mappings, and RLS policies.

CREATE TABLE users (
  id UUID PRIMARY KEY,
  email VARCHAR(180) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE companies (
  id UUID PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  slug VARCHAR(80) UNIQUE NOT NULL,
  plan_tier VARCHAR(32) NOT NULL DEFAULT 'standard',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE company_memberships (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role VARCHAR(24) NOT NULL CHECK (role IN ('owner', 'admin', 'analyst', 'viewer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, user_id)
);

CREATE TABLE user_sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at BIGINT NOT NULL,
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE user_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  full_name VARCHAR(100) NOT NULL,
  organization VARCHAR(120) DEFAULT '',
  role_title VARCHAR(80) DEFAULT 'Business Analyst',
  pii_masking_default BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE workspaces (
  id UUID PRIMARY KEY,
  company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE projects (
  id UUID PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  description TEXT DEFAULT '',
  industry VARCHAR(100) DEFAULT 'Operations',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE data_sources (
  id VARCHAR(80) PRIMARY KEY,
  source_type VARCHAR(30) NOT NULL,
  name VARCHAR(160) NOT NULL,
  url TEXT,
  license VARCHAR(120),
  description TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE datasets (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data_source_id VARCHAR(80) REFERENCES data_sources(id) ON DELETE SET NULL,
  name VARCHAR(140) NOT NULL,
  domain VARCHAR(40) NOT NULL,
  source_type VARCHAR(30) NOT NULL,
  source_name VARCHAR(160) NOT NULL,
  source_url TEXT,
  license VARCHAR(120),
  description TEXT DEFAULT '',
  date_range_start DATE,
  date_range_end DATE,
  row_count INT NOT NULL DEFAULT 0,
  column_count INT NOT NULL DEFAULT 0,
  columns_json JSONB NOT NULL,
  column_mapping_json JSONB,
  is_original BOOLEAN NOT NULL DEFAULT TRUE,
  parent_dataset_id UUID,
  quality_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  rows_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE dataset_columns (
  id UUID PRIMARY KEY,
  dataset_id UUID NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
  column_name VARCHAR(120) NOT NULL,
  detected_type VARCHAR(24) NOT NULL,
  missing_count INT NOT NULL DEFAULT 0,
  unique_count INT NOT NULL DEFAULT 0
);

CREATE TABLE uploaded_files (
  id UUID PRIMARY KEY,
  dataset_id UUID NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  original_filename VARCHAR(200) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  size_bytes INT NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE analysis_sessions (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dataset_id TEXT,
  domain VARCHAR(40) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE business_problems (
  id UUID PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES analysis_sessions(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  detected_domain VARCHAR(40) NOT NULL,
  sufficient_data BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE analysis_results (
  id UUID PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES analysis_sessions(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  dataset_id TEXT NOT NULL,
  dataset_name VARCHAR(160) NOT NULL,
  domain VARCHAR(40) NOT NULL,
  question TEXT NOT NULL,
  summary TEXT NOT NULL,
  sufficient_data BOOLEAN NOT NULL DEFAULT TRUE,
  result_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE recommendations (
  id UUID PRIMARY KEY,
  analysis_result_id UUID NOT NULL REFERENCES analysis_results(id) ON DELETE CASCADE,
  problem TEXT NOT NULL,
  evidence TEXT NOT NULL,
  kpi VARCHAR(120) NOT NULL,
  action TEXT NOT NULL,
  priority VARCHAR(16) NOT NULL,
  expected_direction TEXT NOT NULL,
  dependencies TEXT NOT NULL,
  risks TEXT NOT NULL,
  limitations TEXT NOT NULL
);

CREATE TABLE reports (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dataset_id TEXT NOT NULL,
  dataset_name VARCHAR(160) NOT NULL,
  title VARCHAR(200) NOT NULL,
  format VARCHAR(10) NOT NULL,
  sections_included INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY,
  user_id UUID,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(60) NOT NULL,
  entity_id TEXT,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for tenant & owner isolation
CREATE INDEX idx_memberships_user ON company_memberships(user_id);
CREATE INDEX idx_memberships_company ON company_memberships(company_id);
CREATE INDEX idx_sessions_user ON user_sessions(user_id);
CREATE INDEX idx_projects_company ON projects(company_id);
CREATE INDEX idx_projects_owner ON projects(owner_user_id);
CREATE INDEX idx_datasets_company ON datasets(company_id);
CREATE INDEX idx_datasets_project ON datasets(project_id);
CREATE INDEX idx_datasets_owner ON datasets(owner_user_id);
CREATE INDEX idx_analysis_owner ON analysis_results(owner_user_id);
CREATE INDEX idx_reports_owner ON reports(owner_user_id);
CREATE INDEX idx_audit_user ON audit_logs(user_id);

-- Production Row-Level Security (RLS) policy template (set app.current_company_id per request transaction)
ALTER TABLE datasets ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_isolation_datasets ON datasets
  USING (company_id = current_setting('app.current_company_id', true)::UUID);

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_isolation_projects ON projects
  USING (company_id = current_setting('app.current_company_id', true)::UUID);
