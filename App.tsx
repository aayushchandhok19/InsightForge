import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AnalysisHistoryItem,
  DataRow,
  DatasetFull,
  DatasetMetadata,
  NavRoute,
  ProjectSummary,
  ReportHistoryItem,
  UserProfile,
} from './types/domain';
import { getSyntheticDemoData } from './lib/sampleDatasets';
import {
  autoDetectColumnMapping,
  detectBusinessDomains,
  normalizeRowsWithMapping,
  type ColumnMapping,
} from './lib/columnMapper';
import { analyzeUniversalDataset } from './lib/universalAnalyzer';
import { LandingPage } from './components/LandingPage';
import { apiUrl, readJsonSafe } from './lib/api';
import { AuthModal } from './components/AuthModal';
import { AppShell } from './components/AppShell';
import { ColumnMapperPanel } from './components/ColumnMapperPanel';
import { MissingDomainColumnsCard } from './components/MissingDomainColumnsCard';
import { ExecutiveOverview } from './components/views/ExecutiveOverview';
import { ProblemSolverView } from './components/views/ProblemSolverView';
import { Nifty100View } from './components/views/Nifty100View';
import { UniversalExplorerView } from './components/views/UniversalExplorerView';
import { SalesView } from './components/views/SalesView';
import { InventoryView } from './components/views/InventoryView';
import { OperationsView, SupplyChainView } from './components/views/SupplyAndOpsViews';
import { CustomerView, HRView } from './components/views/CustomerAndHRViews';
import { PredictiveView } from './components/views/PredictiveView';
import { ScenarioSimulatorView } from './components/views/ScenarioSimulatorView';
import { DataLabView } from './components/views/DataLabView';
import { PowerBIView } from './components/views/PowerBIView';
import { ReportsView } from './components/views/ReportsView';
import { ProjectsView, SettingsView } from './components/views/ProjectsAndSettingsViews';
import { PageHeader } from './components/ui/Primitives';

export default function App() {
  const demo = useMemo(() => getSyntheticDemoData(), []);

  // Auth tokens live strictly in React memory (never persisted in localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [route, setRoute] = useState<NavRoute>('overview');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [bootError, setBootError] = useState('');
  const [mapperOpen, setMapperOpen] = useState(false);

  // Workspace data (PostgreSQL for registered users; isolated browser memory for demo sessions)
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [datasetsMeta, setDatasetsMeta] = useState<DatasetMetadata[]>([]);
  const [uploadedDatasetsFull, setUploadedDatasetsFull] = useState<DatasetFull[]>([]);
  const [analyses, setAnalyses] = useState<AnalysisHistoryItem[]>([]);
  const [reports, setReports] = useState<ReportHistoryItem[]>([]);
  const [activeUniversalDataset, setActiveUniversalDataset] = useState<{
    name: string;
    rows: DataRow[];
    sourceLabel: string;
  } | null>(null);

  // Global Active Dataset state — user uploads drive ALL views instead of demo lock-in!
  const [activeMode, setActiveMode] = useState<'demo' | 'uploaded'>('demo');
  const [activeUploadedDataset, setActiveUploadedDataset] = useState<DatasetFull | null>(null);
  const [activeColumnMapping, setActiveColumnMapping] = useState<ColumnMapping>({});

  const loadWorkspaceData = useCallback(async (authToken: string, isDemoSession = false) => {
    if (isDemoSession) {
      // Demo sandbox uses strictly browser-isolated in-memory state (zero shared DB reads/writes)
      setProjects([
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
      ]);
      setActiveProjectId('proj-demo-operations');
      return;
    }

    const headers = { Authorization: `Bearer ${authToken}` };
    const [pRes, dRes, aRes, rRes] = await Promise.all([
      fetch(apiUrl('/api/projects'), { headers }),
      fetch(apiUrl('/api/datasets'), { headers }),
      fetch(apiUrl('/api/analyses'), { headers }),
      fetch(apiUrl('/api/reports'), { headers }),
    ]);

    if (pRes.ok) {
      const pJson = await pRes.json();
      const list: ProjectSummary[] = pJson.projects || [];
      setProjects(list);
      setActiveProjectId((prev) => (prev && list.some((p) => p.id === prev) ? prev : list[0]?.id || ''));
    }
    if (dRes.ok) {
      const dJson = await dRes.json();
      const metaList: DatasetMetadata[] = dJson.datasets || [];
      setDatasetsMeta(metaList);
      // Load lightweight metadata only on login; full dataset rows hydrate on demand via ensureDatasetLoaded()
      setUploadedDatasetsFull((prev) => prev.filter((cached) => metaList.some((m) => m.id === cached.id)));
    }
    if (aRes.ok) {
      const aJson = await aRes.json();
      setAnalyses(aJson.analyses || []);
    }
    if (rRes.ok) {
      const rJson = await rRes.json();
      setReports(rJson.reports || []);
    }
  }, []);

  const ensureDatasetLoaded = useCallback(
    async (id: string): Promise<DatasetFull | null> => {
      const cached = uploadedDatasetsFull.find((d) => d.id === id);
      if (cached) return cached;
      if (user?.isDemo || !token || id.startsWith('local-') || id.startsWith('demo-')) return null;
      try {
        const res = await fetch(apiUrl(`/api/datasets/${encodeURIComponent(id)}`), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return null;
        const json = await res.json();
        const ds = json.dataset as DatasetFull;
        if (ds) {
          setUploadedDatasetsFull((prev) => [ds, ...prev.filter((x) => x.id !== ds.id)]);
        }
        return ds;
      } catch {
        return null;
      }
    },
    [token, uploadedDatasetsFull, user?.isDemo]
  );

  const enterDemoWorkspace = useCallback(async () => {
    setBootError('');
    try {
      const res = await fetch(apiUrl('/api/auth/demo'), { method: 'POST' });
      const data = await readJsonSafe<{ error?: string; token?: string; user?: UserProfile }>(res);
      if (!res.ok || !data?.token || !data?.user) {
        setBootError(data?.error || `Could not start demo workspace (HTTP ${res.status}).`);
        return;
      }
      setToken(data.token);
      setUser(data.user);
      setDatasetsMeta([]);
      setUploadedDatasetsFull([]);
      setAnalyses([]);
      setReports([]);
      setActiveMode('demo');
      setActiveUploadedDataset(null);
      setActiveColumnMapping({});
      setRoute('overview');
      await loadWorkspaceData(data.token, true);
    } catch {
      setBootError('Unable to reach InsightForge server.');
    }
  }, [loadWorkspaceData]);

  // Honor ?autostart=1 to jump directly into the workspace
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      enterDemoWorkspace();
    }
  }, [enterDemoWorkspace]);

  const handleAuthenticated = async (nextToken: string, nextUser: UserProfile) => {
    setToken(nextToken);
    setUser(nextUser);
    setRoute('overview');
    setUploadedDatasetsFull([]);
    setDatasetsMeta([]);
    setAnalyses([]);
    setReports([]);
    setActiveMode('demo');
    setActiveUploadedDataset(null);
    setActiveColumnMapping({});
    await loadWorkspaceData(nextToken, Boolean(nextUser.isDemo));
  };

  const handleLogout = () => {
    if (token) {
      fetch(apiUrl('/api/auth/logout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    setToken(null);
    setUser(null);
    setProjects([]);
    setDatasetsMeta([]);
    setUploadedDatasetsFull([]);
    setActiveMode('demo');
    setActiveUploadedDataset(null);
    setActiveColumnMapping({});
    setAnalyses([]);
    setReports([]);
    setRoute('overview');
  };

  const handleDeleteDataset = async (id: string) => {
    if (!token) return;
    if (user?.isDemo || id.startsWith('demo-') || id.startsWith('local-')) {
      setUploadedDatasetsFull((prev) => prev.filter((d) => d.id !== id));
      setDatasetsMeta((prev) => prev.filter((d) => d.id !== id));
      if (activeUploadedDataset?.id === id) {
        setActiveMode('demo');
        setActiveUploadedDataset(null);
        setActiveColumnMapping({});
      }
      return;
    }
    const res = await fetch(apiUrl(`/api/datasets/${encodeURIComponent(id)}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setUploadedDatasetsFull((prev) => prev.filter((d) => d.id !== id));
      if (activeUploadedDataset?.id === id) {
        setActiveMode('demo');
        setActiveUploadedDataset(null);
        setActiveColumnMapping({});
      }
      await loadWorkspaceData(token, false);
    }
  };

  const activeProject = projects.find((p) => p.id === activeProjectId) || projects[0];

  const activateUploadedDataset = async (payload: {
    name: string;
    rows: DataRow[];
    columns: string[];
    mapping: ColumnMapping;
    datasetId?: string;
    persistMapping?: boolean;
  }) => {
    const quality = analyzeUniversalDataset(payload.rows, payload.columns);
    const domain = detectBusinessDomains(payload.mapping).primary;
    let savedRecord: DatasetFull | null = null;

    // Persist to PostgreSQL ONLY for registered accounts; demo uploads stay isolated in browser memory!
    if (token && !user?.isDemo && activeProject?.id && !payload.datasetId && payload.rows.length <= 10000) {
      try {
        const bodyPayload = {
          projectId: activeProject.id,
          name: payload.name,
          domain,
          sourceType: 'user_uploaded',
          sourceName: payload.name,
          description: `Uploaded via InsightForge Active Dataset Engine (${payload.rows.length} rows × ${payload.columns.length} cols)`,
          columns: payload.columns,
          rows: payload.rows,
          columnMapping: payload.mapping,
          qualityScore: quality.qualityScore,
          isOriginal: true,
        };
        const serialized = JSON.stringify(bodyPayload);
        if (serialized.length <= 3.8 * 1024 * 1024) {
          const res = await fetch(apiUrl('/api/datasets'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: serialized,
          });
          if (res.ok) {
            const json = await res.json();
            savedRecord = { ...json.dataset, rows: payload.rows, columnMapping: payload.mapping };
            setUploadedDatasetsFull((prev) => [savedRecord!, ...prev.filter((x) => x.id !== savedRecord!.id)]);
            loadWorkspaceData(token, false);
          }
        }
      } catch {
        // Keep active in memory even if cloud persistence fails
      }
    }

    const activeFull: DatasetFull = savedRecord || {
      id: payload.datasetId || (user?.isDemo ? `demo-${Date.now()}` : `local-${Date.now()}`),
      projectId: activeProject?.id || '',
      name: payload.name,
      domain,
      sourceType: 'user_uploaded',
      sourceName: user?.isDemo ? 'Isolated Demo Browser Memory' : payload.name,
      description: user?.isDemo ? 'Isolated in-memory demo upload (not shared with other visitors)' : 'Active user-uploaded dataset',
      rowCount: payload.rows.length,
      columnCount: payload.columns.length,
      columns: payload.columns,
      columnMapping: payload.mapping,
      isOriginal: true,
      qualityScore: quality.qualityScore,
      createdAt: new Date().toISOString(),
      rows: payload.rows,
    };

    if (!savedRecord && user?.isDemo) {
      setUploadedDatasetsFull((prev) => [activeFull, ...prev.filter((x) => x.id !== activeFull.id)]);
      setDatasetsMeta((prev) => {
        const { rows: _r, ...meta } = activeFull;
        return [meta, ...prev.filter((x) => x.id !== meta.id)];
      });
    }

    setActiveUploadedDataset(activeFull);
    setActiveColumnMapping(payload.mapping);
    setActiveMode('uploaded');
    setActiveUniversalDataset({
      name: activeFull.name,
      rows: activeFull.rows,
      sourceLabel: user?.isDemo ? 'Isolated Demo Upload (Browser Memory)' : 'Active Uploaded Dataset',
    });
  };

  const handleSelectSavedDataset = async (id: string) => {
    const target = await ensureDatasetLoaded(id);
    if (!target) return;
    const mapping = (target.columnMapping as ColumnMapping | undefined) || autoDetectColumnMapping(target.columns);
    setActiveUploadedDataset(target);
    setActiveColumnMapping(mapping);
    setActiveMode('uploaded');
    setActiveUniversalDataset({ name: target.name, rows: target.rows, sourceLabel: 'Saved Workspace Dataset' });
  };

  const handleSaveMapping = async (mapping: ColumnMapping) => {
    setActiveColumnMapping(mapping);
    const domain = detectBusinessDomains(mapping).primary;
    if (
      activeUploadedDataset &&
      token &&
      !user?.isDemo &&
      !activeUploadedDataset.id.startsWith('local-') &&
      !activeUploadedDataset.id.startsWith('demo-')
    ) {
      await fetch(apiUrl(`/api/datasets/${encodeURIComponent(activeUploadedDataset.id)}/mapping`), {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ columnMapping: mapping, domain }),
      }).catch(() => {});
    }
    setActiveUploadedDataset((prev) => (prev ? { ...prev, columnMapping: mapping, domain } : prev));
  };

  const switchToDemo = () => {
    setActiveMode('demo');
    setActiveUploadedDataset(null);
    setActiveColumnMapping({});
  };

  const isUploadedMode = activeMode === 'uploaded' && activeUploadedDataset !== null;
  const datasetLabel = isUploadedMode ? activeUploadedDataset.name : 'Demo Suite (6 Tables)';
  const sourceType = isUploadedMode ? activeUploadedDataset.sourceType : ('synthetic_demo' as const);

  const normalizedActive = useMemo(() => {
    if (!isUploadedMode || !activeUploadedDataset) return null;
    return normalizeRowsWithMapping(activeUploadedDataset.rows, activeColumnMapping);
  }, [isUploadedMode, activeUploadedDataset, activeColumnMapping]);

  const hasRole = (role: Parameters<typeof autoDetectColumnMapping> extends never ? string : string) =>
    Boolean(normalizedActive?.availableRoles.has(role as any));

  if (!token || !user) {
    return (
      <>
        {bootError && (
          <div className="bg-red-50 border-b border-red-200 px-6 py-2.5 text-xs text-red-800 text-center">
            {bootError}
          </div>
        )}
        <LandingPage
          onLaunchDemo={enterDemoWorkspace}
          onOpenAuth={(mode) => {
            setAuthMode(mode);
            setAuthModalOpen(true);
          }}
        />
        <AuthModal
          open={authModalOpen}
          initialMode={authMode}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={handleAuthenticated}
          onDemoEnter={enterDemoWorkspace}
        />
      </>
    );
  }

  return (
    <>
      <AppShell
        route={route}
        onNavigate={setRoute}
        user={user}
        activeProjectName={activeProject?.name || 'Workspace'}
        activeDatasetLabel={datasetLabel}
        isUploadedActive={isUploadedMode}
        onOpenDatasetMapper={() => setMapperOpen(true)}
        onLogout={handleLogout}
        onOpenAuth={() => {
          setAuthMode('register');
          setAuthModalOpen(true);
        }}
      >
        {route === 'overview' && (
          <ExecutiveOverview
            demo={demo}
            datasetName={datasetLabel}
            sourceType={sourceType}
            isUploadedMode={isUploadedMode}
            normalized={normalizedActive}
            onOpenMapper={() => setMapperOpen(true)}
            onNavigate={setRoute}
          />
        )}

        {route === 'problem-solver' && (
          <ProblemSolverView
            token={token}
            projectId={activeProject?.id || ''}
            isDemo={Boolean(user.isDemo)}
            demo={demo}
            uploadedDatasets={uploadedDatasetsFull}
            datasetsMeta={datasetsMeta}
            onEnsureDatasetLoaded={ensureDatasetLoaded}
            activeUploadedDataset={isUploadedMode ? activeUploadedDataset : null}
            activeColumnMapping={isUploadedMode ? activeColumnMapping : undefined}
            activeSourceType={sourceType}
            onAnalysisSaved={() => loadWorkspaceData(token, Boolean(user.isDemo))}
            onDemoAnalysisSaved={(item) => setAnalyses((prev) => [item, ...prev])}
          />
        )}

        {route === 'nifty-100' && (
          <Nifty100View
            onAnalyzeInExplorer={(name, rows) => {
              setActiveUniversalDataset({ name, rows, sourceLabel: 'Live NIFTY 100 (Yahoo Finance)' });
              setRoute('universal-analyzer');
            }}
          />
        )}

        {route === 'universal-analyzer' && (
          <UniversalExplorerView
            token={token}
            demo={demo}
            uploadedDatasets={uploadedDatasetsFull}
            datasetsMeta={datasetsMeta}
            onEnsureDatasetLoaded={ensureDatasetLoaded}
            activeDataset={activeUniversalDataset}
            onDatasetLoaded={(ds) => setActiveUniversalDataset(ds)}
          />
        )}

        {route === 'sales' && (
          <SalesView
            sales={isUploadedMode && normalizedActive ? normalizedActive.rows : demo.sales}
            datasetName={datasetLabel}
            sourceType={sourceType}
            isUploadedMode={isUploadedMode}
            normalized={normalizedActive}
            rawColumns={activeUploadedDataset?.columns || []}
            onOpenMapper={() => setMapperOpen(true)}
            onUseDemo={switchToDemo}
            onNavigate={setRoute}
          />
        )}

        {route === 'inventory' &&
          (isUploadedMode && !(hasRole('closing_stock') && hasRole('reorder_level')) ? (
            <div className="space-y-6">
              <PageHeader title="Inventory Analytics" subtitle="Requires mapped inventory columns." sourceType={sourceType} datasetLabel={datasetLabel} />
              <MissingDomainColumnsCard
                domainTitle="Inventory Analytics"
                datasetName={datasetLabel}
                missingFields={['closing_stock', 'reorder_level', 'inventory_value']}
                availableColumns={activeUploadedDataset?.columns || []}
                onOpenMapper={() => setMapperOpen(true)}
                onUseDemo={switchToDemo}
                onNavigate={setRoute}
              />
            </div>
          ) : (
            <InventoryView
              inventory={isUploadedMode && normalizedActive ? normalizedActive.rows : demo.inventory}
              datasetName={datasetLabel}
              sourceType={sourceType}
            />
          ))}

        {route === 'supply-chain' &&
          (isUploadedMode && !(hasRole('supplier') && hasRole('on_time')) ? (
            <div className="space-y-6">
              <PageHeader title="Supply Chain Analytics" subtitle="Requires mapped supplier and delivery columns." sourceType={sourceType} datasetLabel={datasetLabel} />
              <MissingDomainColumnsCard
                domainTitle="Supply Chain Analytics"
                datasetName={datasetLabel}
                missingFields={['supplier', 'on_time', 'delay_days']}
                availableColumns={activeUploadedDataset?.columns || []}
                onOpenMapper={() => setMapperOpen(true)}
                onUseDemo={switchToDemo}
                onNavigate={setRoute}
              />
            </div>
          ) : (
            <SupplyChainView
              supplyChain={isUploadedMode && normalizedActive ? normalizedActive.rows : demo.supplyChain}
              datasetName={datasetLabel}
              sourceType={sourceType}
            />
          ))}

        {route === 'customers' &&
          (isUploadedMode && !(hasRole('customer_id') && hasRole('churned')) ? (
            <div className="space-y-6">
              <PageHeader title="Customer Analytics" subtitle="Requires mapped customer retention columns." sourceType={sourceType} datasetLabel={datasetLabel} />
              <MissingDomainColumnsCard
                domainTitle="Customer Retention Analytics"
                datasetName={datasetLabel}
                missingFields={['customer_id', 'order_count', 'churned']}
                availableColumns={activeUploadedDataset?.columns || []}
                onOpenMapper={() => setMapperOpen(true)}
                onUseDemo={switchToDemo}
                onNavigate={setRoute}
              />
            </div>
          ) : (
            <CustomerView
              customers={isUploadedMode && normalizedActive ? normalizedActive.rows : demo.customers}
              sales={isUploadedMode && normalizedActive ? normalizedActive.rows : demo.sales}
              datasetName={datasetLabel}
              sourceType={sourceType}
              defaultMaskPII={user.piiMaskingDefault}
            />
          ))}

        {route === 'hr' &&
          (isUploadedMode && !(hasRole('department') && hasRole('active')) ? (
            <div className="space-y-6">
              <PageHeader title="HR & Workforce Analytics" subtitle="Requires mapped department and active status columns." sourceType={sourceType} datasetLabel={datasetLabel} />
              <MissingDomainColumnsCard
                domainTitle="HR & Workforce Analytics"
                datasetName={datasetLabel}
                missingFields={['department', 'active', 'absent_days_ytd']}
                availableColumns={activeUploadedDataset?.columns || []}
                onOpenMapper={() => setMapperOpen(true)}
                onUseDemo={switchToDemo}
                onNavigate={setRoute}
              />
            </div>
          ) : (
            <HRView
              hr={isUploadedMode && normalizedActive ? normalizedActive.rows : demo.hr}
              datasetName={datasetLabel}
              sourceType={sourceType}
            />
          ))}

        {route === 'operations' &&
          (isUploadedMode && !(hasRole('facility') && hasRole('capacity_units')) ? (
            <div className="space-y-6">
              <PageHeader title="Operations Analytics" subtitle="Requires mapped facility and capacity columns." sourceType={sourceType} datasetLabel={datasetLabel} />
              <MissingDomainColumnsCard
                domainTitle="Operations Analytics"
                datasetName={datasetLabel}
                missingFields={['facility', 'actual_units', 'capacity_units']}
                availableColumns={activeUploadedDataset?.columns || []}
                onOpenMapper={() => setMapperOpen(true)}
                onUseDemo={switchToDemo}
                onNavigate={setRoute}
              />
            </div>
          ) : (
            <OperationsView
              operations={isUploadedMode && normalizedActive ? normalizedActive.rows : demo.operations}
              datasetName={datasetLabel}
              sourceType={sourceType}
            />
          ))}

        {route === 'predictive' && (
          <PredictiveView
            demo={demo}
            datasetName={datasetLabel}
            sourceType={sourceType}
            isUploadedMode={isUploadedMode}
            normalized={normalizedActive}
            rawColumns={activeUploadedDataset?.columns || []}
            onOpenMapper={() => setMapperOpen(true)}
            onUseDemo={switchToDemo}
            onNavigate={setRoute}
          />
        )}

        {route === 'scenario' && (
          <ScenarioSimulatorView
            demo={demo}
            datasetName={datasetLabel}
            sourceType={sourceType}
            isUploadedMode={isUploadedMode}
            normalized={normalizedActive}
            rawColumns={activeUploadedDataset?.columns || []}
            onOpenMapper={() => setMapperOpen(true)}
            onUseDemo={switchToDemo}
            onNavigate={setRoute}
          />
        )}

        {route === 'data-lab' && (
          <DataLabView
            token={token}
            projectId={activeProject?.id || ''}
            isDemo={Boolean(user.isDemo)}
            demo={demo}
            uploadedDatasets={uploadedDatasetsFull}
            datasetsMeta={datasetsMeta}
            onEnsureDatasetLoaded={ensureDatasetLoaded}
            onDatasetSaved={(ds) => {
              setUploadedDatasetsFull((prev) => [ds, ...prev.filter((x) => x.id !== ds.id)]);
              if (user.isDemo) {
                const { rows: _r, ...meta } = ds;
                setDatasetsMeta((prev) => [meta, ...prev.filter((x) => x.id !== meta.id)]);
              } else {
                loadWorkspaceData(token, false);
              }
            }}
            onAnalyzeInExplorer={(name, rows) => {
              setActiveUniversalDataset({ name, rows, sourceLabel: 'Prepared in Data Lab' });
              setRoute('universal-analyzer');
            }}
            onActivateDataset={(name, rows, columns) => {
              activateUploadedDataset({
                name,
                rows,
                columns,
                mapping: autoDetectColumnMapping(columns),
              });
              setRoute('overview');
            }}
          />
        )}

        {route === 'power-bi' && (
          <PowerBIView
            demo={demo}
            activeUploadedDataset={isUploadedMode ? activeUploadedDataset : null}
          />
        )}

        {route === 'excel-reports' && (
          <ReportsView
            mode="excel"
            token={token}
            projectId={activeProject?.id || ''}
            isDemo={Boolean(user.isDemo)}
            demo={demo}
            datasetName={datasetLabel}
            sourceType={sourceType}
            isUploadedMode={isUploadedMode}
            activeUploadedDataset={isUploadedMode ? activeUploadedDataset : null}
            normalized={normalizedActive}
            reportHistory={reports}
            onReportGenerated={() => loadWorkspaceData(token, Boolean(user.isDemo))}
            onDemoReportGenerated={(item) => setReports((prev) => [item, ...prev])}
          />
        )}

        {route === 'report-generator' && (
          <ReportsView
            mode="generator"
            token={token}
            projectId={activeProject?.id || ''}
            isDemo={Boolean(user.isDemo)}
            demo={demo}
            datasetName={datasetLabel}
            sourceType={sourceType}
            isUploadedMode={isUploadedMode}
            activeUploadedDataset={isUploadedMode ? activeUploadedDataset : null}
            normalized={normalizedActive}
            reportHistory={reports}
            onReportGenerated={() => loadWorkspaceData(token, Boolean(user.isDemo))}
            onDemoReportGenerated={(item) => setReports((prev) => [item, ...prev])}
          />
        )}

        {route === 'projects' && (
          <ProjectsView
            token={token}
            projects={projects}
            activeProjectId={activeProject?.id || ''}
            onSelectProject={setActiveProjectId}
            onRefresh={() => loadWorkspaceData(token, Boolean(user.isDemo))}
            datasets={datasetsMeta}
            analyses={analyses}
            reports={reports}
            onDeleteDataset={handleDeleteDataset}
          />
        )}

        {route === 'settings' && (
          <SettingsView token={token} user={user} onUserUpdated={setUser} />
        )}
      </AppShell>

      <ColumnMapperPanel
        open={mapperOpen}
        onClose={() => setMapperOpen(false)}
        activeMode={activeMode}
        activeDataset={activeUploadedDataset}
        activeMapping={activeColumnMapping}
        savedDatasets={datasetsMeta}
        onUseDemo={switchToDemo}
        onSelectSavedDataset={handleSelectSavedDataset}
        onActivateUploaded={activateUploadedDataset}
        onSaveMapping={handleSaveMapping}
      />

      <AuthModal
        open={authModalOpen}
        initialMode={authMode}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
        onDemoEnter={enterDemoWorkspace}
      />
    </>
  );
}
