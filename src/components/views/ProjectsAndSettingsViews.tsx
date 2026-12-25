import React, { useEffect, useState } from 'react';
import { FolderPlus, Trash2 } from 'lucide-react';
import type {
  AnalysisHistoryItem,
  DatasetMetadata,
  ProjectSummary,
  ReportHistoryItem,
  UserProfile,
} from '../../types/domain';
import { POSTGRESQL_SCHEMA_DDL } from '../../lib/powerBiTemplates';
import { CopyButton, DataTable, PageHeader, Panel } from '../ui/Primitives';
import { apiUrl } from '../../lib/api';

export function ProjectsView({
  token,
  projects,
  activeProjectId,
  onSelectProject,
  onRefresh,
  datasets,
  analyses,
  reports,
  onDeleteDataset,
}: {
  token: string;
  projects: ProjectSummary[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  onRefresh: () => void;
  datasets: DatasetMetadata[];
  analyses: AnalysisHistoryItem[];
  reports: ReportHistoryItem[];
  onDeleteDataset: (id: string) => void;
}) {
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('Retail & Supply Chain');
  const [desc, setDesc] = useState('');
  const [msg, setMsg] = useState('');

  const createProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setMsg('');
    const res = await fetch(apiUrl('/api/projects'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ name, industry, description: desc }),
    });
    const data = await res.json();
    if (res.ok) {
      setName('');
      setDesc('');
      setMsg(`Created project "${data.project.name}".`);
      onRefresh();
    } else {
      setMsg(data.error || 'Could not create project.');
    }
  };

  const deleteProject = async (id: string) => {
    if (projects.length <= 1) {
      setMsg('At least one workspace project must remain active.');
      return;
    }
    const res = await fetch(apiUrl(`/api/projects/${id}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      onRefresh();
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Projects"
        subtitle="Manage isolated analytics projects, uploaded datasets, saved Business Problem Solver sessions, and generated report history."
        datasetLabel={`${projects.length} project(s)`}
      />

      <div className="grid lg:grid-cols-12 gap-5">
        <Panel title="Create New Project" className="lg:col-span-5">
          <form onSubmit={createProject} className="space-y-3 text-xs">
            <div>
              <label htmlFor="proj-name" className="block font-medium text-slate-700 mb-1">
                Project Name
              </label>
              <input
                id="proj-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Regional Fulfillment Review 2026"
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="proj-ind" className="block font-medium text-slate-700 mb-1">
                Business Sector
              </label>
              <input
                id="proj-ind"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="proj-desc" className="block font-medium text-slate-700 mb-1">
                Description
              </label>
              <textarea
                id="proj-desc"
                rows={2}
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder="Scope, key KPIs, and reporting cycle..."
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Create Project
            </button>
            {msg && <p className="text-emerald-800 pt-1">{msg}</p>}
          </form>
        </Panel>

        <Panel title="Saved Workspace Projects" subtitle="Strictly scoped to your authenticated user ID" className="lg:col-span-7">
          <div className="divide-y divide-slate-200">
            {projects.map((p) => {
              const active = p.id === activeProjectId;
              return (
                <div key={p.id} className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => onSelectProject(p.id)}
                        className="text-sm font-display font-semibold text-slate-900 hover:text-blue-700 truncate text-left"
                      >
                        {p.name}
                      </button>
                      {active && <span className="text-[11px] font-semibold text-blue-700">Active</span>}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{p.industry} · {p.datasetCount} dataset(s) · {p.analysisCount} analysis run(s)</p>
                    {p.description && <p className="text-xs text-slate-600 mt-1">{p.description}</p>}
                  </div>
                  <button
                    aria-label={`Delete project ${p.name}`}
                    onClick={() => deleteProject(p.id)}
                    className="p-1.5 text-slate-400 hover:text-red-700 rounded shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>

      <Panel title="Uploaded & Cleaned Datasets" subtitle="Manage files stored inside your workspace">
        {datasets.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">No custom datasets saved yet. Upload a CSV/XLSX in Data Lab and click "Save Cleaned Copy".</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {datasets.map((d) => (
              <div key={d.id} className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <p className="font-semibold text-slate-900">{d.name}</p>
                  <p className="text-slate-500">{d.sourceType} · {d.rowCount} rows × {d.columnCount} cols · Quality {d.qualityScore}/100</p>
                </div>
                <button
                  aria-label={`Delete dataset ${d.name}`}
                  onClick={() => onDeleteDataset(d.id)}
                  className="text-red-700 hover:underline text-xs"
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <div className="grid lg:grid-cols-2 gap-5">
        <Panel title="Recent Analysis History" subtitle="Problem Solver queries persisted to database">
          <DataTable
            columns={['Question', 'Domain', 'Dataset', 'Sufficient', 'Date']}
            rows={analyses.slice(0, 12).map((a) => ({
              Question: a.question.length > 42 ? a.question.slice(0, 42) + '…' : a.question,
              Domain: a.domain,
              Dataset: a.datasetName,
              Sufficient: a.sufficientData ? 'Yes' : 'Missing cols',
              Date: a.createdAt.slice(0, 10),
            }))}
            emptyText="Run a query in Business Problem Solver to log history."
          />
        </Panel>

        <Panel title="Report Export History">
          <DataTable
            columns={['Title', 'Format', 'Sections', 'Date']}
            rows={reports.slice(0, 12).map((r) => ({
              Title: r.title,
              Format: r.format.toUpperCase(),
              Sections: r.sectionsIncluded,
              Date: r.createdAt.slice(0, 10),
            }))}
            emptyText="Export an Excel workbook or PDF in Report Generator."
          />
        </Panel>
      </div>
    </div>
  );
}

export function SettingsView({
  token,
  user,
  onUserUpdated,
}: {
  token: string;
  user: UserProfile;
  onUserUpdated: (u: UserProfile) => void;
}) {
  const [fullName, setFullName] = useState(user.fullName);
  const [org, setOrg] = useState(user.organization);
  const [wsName, setWsName] = useState(user.workspaceName);
  const [piiMask, setPiiMask] = useState(user.piiMaskingDefault);
  const [msg, setMsg] = useState('');
  const [logs, setLogs] = useState<{ id: string; action: string; entityType: string; details: string; createdAt: string }[]>([]);

  useEffect(() => {
    fetch(apiUrl('/api/audit-logs'), { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => setLogs(d.logs || []))
      .catch(() => {});
  }, [token]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    const res = await fetch(apiUrl('/api/profile'), {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ fullName, organization: org, workspaceName: wsName, piiMaskingDefault: piiMask }),
    });
    const data = await res.json();
    if (res.ok && data.user) {
      onUserUpdated(data.user);
      setMsg('Workspace profile updated.');
    } else {
      setMsg(data.error || 'Could not update profile.');
    }
  };

  const purgeData = async () => {
    const res = await fetch(apiUrl('/api/account/data'), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    setMsg(res.ok ? 'All uploaded datasets, analyses, and reports deleted.' : data.error || 'Unable to purge data.');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings, Privacy & Technical Documentation"
        subtitle="Manage your profile, privacy defaults, audit trail, production PostgreSQL DDL schema, REST API documentation, and deployment guide."
      />

      <div className="grid lg:grid-cols-12 gap-5">
        <Panel title="User Profile & Privacy" className="lg:col-span-6">
          <form onSubmit={saveProfile} className="space-y-3 text-xs">
            <div>
              <label htmlFor="set-name" className="block font-medium text-slate-700 mb-1">Full Name</label>
              <input id="set-name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
            </div>
            <div>
              <label htmlFor="set-org" className="block font-medium text-slate-700 mb-1">Organization</label>
              <input id="set-org" value={org} onChange={(e) => setOrg(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
            </div>
            <div>
              <label htmlFor="set-ws" className="block font-medium text-slate-700 mb-1">Workspace Name</label>
              <input id="set-ws" value={wsName} onChange={(e) => setWsName(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
            </div>
            <label className="flex items-center gap-2 pt-1 cursor-pointer">
              <input type="checkbox" checked={piiMask} onChange={(e) => setPiiMask(e.target.checked)} className="rounded border-slate-300" />
              <span className="text-slate-700">Mask customer PII (names, IDs, emails) by default</span>
            </label>
            <div className="flex items-center gap-3 pt-2">
              <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md">
                Save Changes
              </button>
              {!user.isDemo && (
                <button type="button" onClick={purgeData} className="px-3 py-2 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-md">
                  Delete My Uploaded Data
                </button>
              )}
            </div>
            {msg && <p className="text-emerald-800 pt-1">{msg}</p>}
          </form>
        </Panel>

        <Panel title="Security Audit Trail" subtitle="Latest account and dataset actions" className="lg:col-span-6">
          <DataTable
            columns={['Action', 'Entity', 'Details', 'Time']}
            rows={logs.slice(0, 10).map((l) => ({
              Action: l.action,
              Entity: l.entityType,
              Details: l.details || '—',
              Time: l.createdAt.slice(11, 19),
            }))}
            emptyText="No audit log events recorded yet."
          />
        </Panel>
      </div>

      {/* Technical Documentation for Portfolio & Production Deployment */}
      <Panel
        title="Production PostgreSQL Schema (DDL)"
        subtitle="Active runtime uses PostgreSQL exclusively via DATABASE_URL (17 relational tables + schema_migrations, TEXT IDs, JSONB payloads, advisory-locked migrations). Reference DDL in docs/schema.sql"
        right={<CopyButton text={POSTGRESQL_SCHEMA_DDL} label="Copy SQL" />}
      >
        <pre className="text-[11px] font-mono bg-slate-900 text-slate-100 p-4 rounded-md overflow-x-auto max-h-[300px] leading-relaxed">
          {POSTGRESQL_SCHEMA_DDL}
        </pre>
      </Panel>

      <div className="grid lg:grid-cols-2 gap-5">
        <Panel title="REST API Reference" subtitle="All private endpoints enforce Bearer token authentication & owner isolation">
          <DataTable
            columns={['Method', 'Endpoint', 'Purpose']}
            rows={[
              { Method: 'POST', Endpoint: '/api/auth/demo', Purpose: 'Issue scoped demo session token' },
              { Method: 'POST', Endpoint: '/api/auth/register', Purpose: 'Create account (scrypt password hash)' },
              { Method: 'POST', Endpoint: '/api/auth/login', Purpose: 'Verify credentials & issue revocable session token' },
              { Method: 'POST', Endpoint: '/api/auth/logout', Purpose: 'Revoke active session token in user_sessions' },
              { Method: 'GET', Endpoint: '/api/company', Purpose: 'Company/tenant isolation metadata & role' },
              { Method: 'GET/POST', Endpoint: '/api/projects', Purpose: 'List / create company-scoped projects' },
              { Method: 'GET/POST', Endpoint: '/api/datasets', Purpose: 'List / save uploaded CSV/TSV/XLSX datasets' },
              { Method: 'PATCH', Endpoint: '/api/datasets/:id/mapping', Purpose: 'Persist user-defined semantic column mappings' },
              { Method: 'GET/POST', Endpoint: '/api/analyses', Purpose: 'Problem Solver history & recommendations' },
              { Method: 'GET/POST', Endpoint: '/api/reports', Purpose: 'Track PDF / XLSX / CSV exports' },
              { Method: 'POST', Endpoint: '/api/export/excel', Purpose: 'Stream 10-sheet ExcelJS formula workbook' },
              { Method: 'GET', Endpoint: '/api/python/status', Purpose: 'Honest Python FastAPI bridge health check' },
              { Method: 'POST', Endpoint: '/api/python/analyze', Purpose: 'Proxy to PYTHON_API_URL (Pandas/NumPy/Sklearn)' },
              { Method: 'GET', Endpoint: '/api/market/nifty100', Purpose: 'Live 100 NSE quotes + ^CNX100 proxy (60s cache)' },
              { Method: 'GET', Endpoint: '/api/market/nifty100/:symbol', Purpose: 'OHLCV history, SMA20, volatility & drawdown' },
              { Method: 'POST', Endpoint: '/api/solve-narrative', Purpose: 'Optional consent-gated Gemini summary' },
            ]}
          />
        </Panel>

        <Panel title="Deployment Checklist" subtitle="Environment variables & security controls">
          <ul className="space-y-2 text-xs text-slate-700 leading-relaxed list-disc pl-5">
            <li>Frontend build command: <span className="font-mono">npm run build:web</span> (Vercel output <span className="font-mono">dist/</span>; <span className="font-mono">/api/*</span> runs serverless via <span className="font-mono">api/index.ts</span>).</li>
            <li>Optional standalone server: <span className="font-mono">npm run build:server</span> &amp; <span className="font-mono">npm start</span> (Render/Node 22).</li>
            <li>Mandatory server env vars: <span className="font-mono">DATABASE_URL</span> (PostgreSQL), <span className="font-mono">SESSION_SECRET</span> (prod), and <span className="font-mono">ALLOWED_ORIGINS</span>.</li>
            <li>Optional server env vars: <span className="font-mono">GEMINI_API_KEY</span> (consent-gated AI summaries) and <span className="font-mono">PYTHON_API_URL</span> (external FastAPI bridge).</li>
            <li>Passwords are salted and hashed with <span className="font-mono">crypto.scryptSync</span> and verified using timing-safe comparison.</li>
            <li>Registered session tokens are verified fail-closed against PostgreSQL <span className="font-mono">user_sessions</span>; demo uploads stay isolated in browser memory.</li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}
