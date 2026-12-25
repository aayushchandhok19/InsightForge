import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Download, FileSpreadsheet, Play } from 'lucide-react';
import type {
  DatasetFull,
  DatasetSourceType,
  ProblemSolverResult,
  UnifiedDemoData,
} from '../../types/domain';
import type { ColumnMapping } from '../../lib/columnMapper';
import { runBusinessProblemSolver } from '../../lib/problemSolver';
import { downloadExcelReport, exportProblemSolverPDF } from '../../lib/exportClient';
import { DataTable, KpiMetric, PageHeader, Panel } from '../ui/Primitives';
import { apiUrl } from '../../lib/api';

const EXAMPLE_QUESTIONS = [
  'Why did revenue decline recently?',
  'Which products generate the highest profit?',
  'Which region performs worst?',
  'Which customers stopped purchasing?',
  'Which products are frequently out of stock or dead stock?',
  'Why are delivery delays increasing?',
  'What should management do next?',
];

interface ProblemSolverViewProps {
  token: string;
  projectId: string;
  isDemo?: boolean;
  demo: UnifiedDemoData;
  uploadedDatasets: DatasetFull[];
  datasetsMeta?: { id: string; name: string; rowCount: number }[];
  onEnsureDatasetLoaded?: (id: string) => Promise<DatasetFull | null>;
  activeUploadedDataset?: DatasetFull | null;
  activeColumnMapping?: ColumnMapping;
  activeSourceType: DatasetSourceType;
  onAnalysisSaved: () => void;
  onDemoAnalysisSaved?: (item: {
    id: string;
    projectId: string;
    datasetId: string;
    datasetName: string;
    domain: string;
    question: string;
    summary: string;
    sufficientData: boolean;
    createdAt: string;
  }) => void;
}

export function ProblemSolverView({
  token,
  projectId,
  isDemo = false,
  demo,
  uploadedDatasets,
  datasetsMeta = [],
  onEnsureDatasetLoaded,
  activeUploadedDataset,
  activeColumnMapping,
  activeSourceType,
  onAnalysisSaved,
  onDemoAnalysisSaved,
}: ProblemSolverViewProps) {
  const [question, setQuestion] = useState(EXAMPLE_QUESTIONS[0]);
  const [selectedScope, setSelectedScope] = useState<string>(
    activeUploadedDataset ? activeUploadedDataset.id : 'demo-suite'
  );
  const [consentAI, setConsentAI] = useState(false);
  const [aiNote, setAiNote] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [exportMsg, setExportMsg] = useState('');
  const [result, setResult] = useState<ProblemSolverResult>(() =>
    activeUploadedDataset
      ? runBusinessProblemSolver({
          question: EXAMPLE_QUESTIONS[0],
          activeDatasetRows: activeUploadedDataset.rows,
          activeDatasetColumns: activeUploadedDataset.columns,
          datasetId: activeUploadedDataset.id,
          datasetName: activeUploadedDataset.name,
          sourceType: activeUploadedDataset.sourceType,
          forceSingleDataset: true,
          columnMapping: activeColumnMapping,
        })
      : runBusinessProblemSolver({
          question: EXAMPLE_QUESTIONS[0],
          demoSuite: demo,
          activeDatasetRows: demo.sales,
          activeDatasetColumns: Object.keys(demo.sales[0]),
          datasetId: 'demo-suite',
          datasetName: 'Apex Retail & Supply Operations (Demo)',
          sourceType: 'synthetic_demo',
        })
  );

  // Sync scope & re-run whenever the global active dataset changes
  useEffect(() => {
    if (activeUploadedDataset) {
      setSelectedScope(activeUploadedDataset.id);
      setResult(
        runBusinessProblemSolver({
          question,
          activeDatasetRows: activeUploadedDataset.rows,
          activeDatasetColumns: activeUploadedDataset.columns,
          datasetId: activeUploadedDataset.id,
          datasetName: activeUploadedDataset.name,
          sourceType: activeUploadedDataset.sourceType,
          forceSingleDataset: true,
          columnMapping: activeColumnMapping,
        })
      );
    } else {
      setSelectedScope('demo-suite');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUploadedDataset?.id, activeColumnMapping]);

  const runAnalysis = async (customQ?: string) => {
    const q = (customQ ?? question).trim();
    if (!q) return;
    setAiNote('');
    setExportMsg('');

    let res: ProblemSolverResult;
    if (selectedScope === 'demo-suite') {
      res = runBusinessProblemSolver({
        question: q,
        demoSuite: demo,
        activeDatasetRows: demo.sales,
        activeDatasetColumns: Object.keys(demo.sales[0]),
        datasetId: 'demo-suite',
        datasetName: 'Apex Retail & Supply Operations (Demo)',
        sourceType: activeSourceType,
      });
    } else if (selectedScope === 'sales-only-check') {
      res = runBusinessProblemSolver({
        question: q,
        activeDatasetRows: demo.sales,
        activeDatasetColumns: Object.keys(demo.sales[0]),
        datasetId: 'sales-only-check',
        datasetName: 'Sales Orders Table Only (No HR/Inv Columns)',
        sourceType: 'synthetic_demo',
        forceSingleDataset: true,
      });
    } else {
      let ds =
        (activeUploadedDataset && activeUploadedDataset.id === selectedScope ? activeUploadedDataset : undefined) ||
        uploadedDatasets.find((u) => u.id === selectedScope);
      if (!ds && onEnsureDatasetLoaded) {
        ds = (await onEnsureDatasetLoaded(selectedScope)) || undefined;
      }
      if (!ds) return;
      res = runBusinessProblemSolver({
        question: q,
        activeDatasetRows: ds.rows,
        activeDatasetColumns: ds.columns,
        datasetId: ds.id,
        datasetName: ds.name,
        sourceType: ds.sourceType,
        forceSingleDataset: true,
        columnMapping: ds.id === activeUploadedDataset?.id ? activeColumnMapping : (ds.columnMapping as ColumnMapping | undefined),
      });
    }

    setResult(res);

    if (isDemo) {
      onDemoAnalysisSaved?.({
        id: `demo-analysis-${Date.now()}`,
        projectId,
        datasetId: res.datasetId,
        datasetName: res.datasetName,
        domain: res.domain,
        question: res.question,
        summary: res.findings[0] || '',
        sufficientData: res.sufficientData,
        createdAt: new Date().toISOString(),
      });
    } else {
      // Save to persistent history in PostgreSQL
      fetch(apiUrl('/api/analyses'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          projectId,
          datasetId: res.datasetId,
          datasetName: res.datasetName,
          domain: res.domain,
          question: res.question,
          summary: res.findings[0] || '',
          sufficientData: res.sufficientData,
          result: res,
          recommendations: res.recommendations,
        }),
      })
        .then((r) => {
          if (r.ok) onAnalysisSaved();
        })
        .catch(() => {});
    }

    // Optional AI narrative enhancement strictly gated by user consent toggle
    if (consentAI && res.sufficientData) {
      setAiBusy(true);
      try {
        const aiRes = await fetch(apiUrl('/api/solve-narrative'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            question: res.question,
            domainLabel: res.domainLabel,
            kpis: res.kpis.map((k) => ({ label: k.label, value: k.value })),
            findings: res.findings,
            consentGranted: true,
          }),
        });
        const data = await aiRes.json();
        if (aiRes.ok && data.narrative) {
          setResult((prev) => ({ ...prev, aiEnhancedNarrative: data.narrative }));
        } else {
          setAiNote(data.error || 'AI narrative unavailable.');
        }
      } catch {
        setAiNote('Could not reach optional AI narrative service.');
      } finally {
        setAiBusy(false);
      }
    }
  };

  const handleExcelExport = async () => {
    setExportMsg('');
    try {
      await downloadExcelReport(
        token,
        {
          title: `Problem Solver — ${result.domainLabel}`,
          datasetName: result.datasetName,
          sourceType: result.sourceType,
          reportingPeriod: result.reportingPeriod,
          originalRows: result.tableRows,
          kpis: result.kpis.map((k) => ({ label: k.label, value: k.value, formulaNote: k.context || result.methodology })),
          recommendations: result.recommendations,
          sources: [
            {
              name: result.datasetName,
              type: result.sourceType,
              url: 'Internal Workspace Dataset',
              license: 'User / Demo',
              notes: result.methodology,
            },
          ],
        },
        `InsightForge_${result.domain}_Analysis.xlsx`
      );
      setExportMsg('Excel workbook exported successfully.');
    } catch (err: any) {
      setExportMsg(err.message || 'Excel export failed.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Business Problem Solver"
        subtitle="Ask any operational question in natural language. InsightForge identifies the domain, checks required columns honestly, executes statistical calculations, and returns traceable recommendations."
        sourceType={result.sourceType}
        datasetLabel={result.datasetName}
        periodLabel={result.reportingPeriod}
      />

      {/* Query Composer */}
      <Panel title="Ask a Business Question" subtitle="Select your dataset scope and run verified analysis">
        <div className="space-y-4">
          <div className="grid md:grid-cols-12 gap-3">
            <div className="md:col-span-7">
              <label htmlFor="ps-question" className="sr-only">
                Business question
              </label>
              <input
                id="ps-question"
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && runAnalysis()}
                placeholder="e.g., Why are sales declining in the East region?"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none"
              />
            </div>
            <div className="md:col-span-5 flex gap-2">
              <select
                aria-label="Target dataset scope"
                value={selectedScope}
                onChange={(e) => setSelectedScope(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
              >
                <option value="demo-suite">Demo Operations Suite (All 6 tables)</option>
                <option value="sales-only-check">Sales-Only Table (Test schema validation)</option>
                {activeUploadedDataset && !uploadedDatasets.some((u) => u.id === activeUploadedDataset.id) && (
                  <option value={activeUploadedDataset.id}>
                    {activeUploadedDataset.name} ({activeUploadedDataset.rowCount} rows · Active)
                  </option>
                )}
                {uploadedDatasets.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.rowCount} rows){u.id === activeUploadedDataset?.id ? ' · Active' : ''}
                  </option>
                ))}
                {datasetsMeta
                  .filter((m) => !uploadedDatasets.some((u) => u.id === m.id) && m.id !== activeUploadedDataset?.id)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.rowCount} rows)
                    </option>
                  ))}
              </select>
              <button
                onClick={() => runAnalysis()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                Run Analysis
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
            <span className="text-slate-500 font-medium">Examples:</span>
            {EXAMPLE_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => {
                  setQuestion(q);
                  runAnalysis(q);
                }}
                className="text-blue-700 hover:text-blue-900 underline underline-offset-2 text-left"
              >
                {q}
              </button>
            ))}
          </div>

          <label className="flex items-start gap-2 pt-2 border-t border-slate-100 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={consentAI}
              onChange={(e) => setConsentAI(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-500"
            />
            <span>
              Optional: Enhance executive narrative with server-side AI (sends aggregated KPI summaries only — never raw rows or customer PII).
            </span>
          </label>
        </div>
      </Panel>

      {/* Structured 12-Part Analysis Result */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-500">
          Domain: <span className="font-semibold text-slate-900">{result.domainLabel}</span>
          <span className="mx-2" aria-hidden="true">·</span>
          Quality Score: <span className="font-mono font-semibold text-slate-900 tabular-nums">{result.dataQualitySummary.overallScore}/100</span>
          <span className="mx-2" aria-hidden="true">·</span>
          Rows: <span className="font-mono font-semibold text-slate-900 tabular-nums">{result.dataQualitySummary.rowCount}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleExcelExport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            Export Excel
          </button>
          <button
            onClick={() => {
              exportProblemSolverPDF(result);
              setExportMsg('PDF brief downloaded.');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
          >
            <Download className="w-3.5 h-3.5 text-blue-700" />
            Export PDF
          </button>
        </div>
      </div>
      {exportMsg && <p className="text-xs text-slate-600">{exportMsg}</p>}
      {aiBusy && <p className="text-xs text-blue-700">Generating optional executive narrative from summary KPIs...</p>}
      {aiNote && <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">{aiNote}</p>}

      {!result.sufficientData && (
        <div className="flex items-start gap-3 p-4 rounded-lg border border-amber-300 bg-amber-50 text-amber-950 text-sm">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Insufficient columns to answer this question accurately</p>
            <p className="text-xs mt-1 leading-relaxed">
              Missing required field(s): <span className="font-mono font-semibold">{result.missingColumns.join(', ')}</span>.
              InsightForge never fabricates answers when source records lack the necessary variables.
            </p>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {result.kpis.map((k) => (
          <KpiMetric key={k.label} label={k.label} value={k.value} context={k.context} />
        ))}
      </div>

      {/* Methodology & AI Brief */}
      <Panel title="Calculation Methodology & Executive Brief" subtitle={result.question}>
        <p className="text-sm text-slate-700 leading-relaxed">{result.methodology}</p>
        {result.aiEnhancedNarrative && (
          <div className="mt-4 pt-4 border-t border-slate-200">
            <p className="text-xs font-semibold text-blue-700 mb-1">Optional AI Narrative Summary (from aggregated KPIs)</p>
            <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">{result.aiEnhancedNarrative}</p>
          </div>
        )}
      </Panel>

      {/* Chart + Table */}
      <div className="grid lg:grid-cols-12 gap-5">
        {result.chartData.length > 0 && (
          <Panel title={result.chartTitle} className="lg:col-span-6">
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={result.chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {result.chartKeys.map((ck) => (
                    <Bar key={ck.key} dataKey={ck.key} name={ck.label} fill={ck.color} radius={[4, 4, 0, 0]} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        )}

        <Panel
          title="Supporting Analytical Table"
          subtitle="Calculated outputs traceable directly to source rows"
          className={result.chartData.length > 0 ? 'lg:col-span-6' : 'lg:col-span-12'}
        >
          <DataTable columns={result.tableColumns} rows={result.tableRows} />
        </Panel>
      </div>

      {/* Findings & Contributing Factors */}
      <div className="grid md:grid-cols-2 gap-5">
        <Panel title="Key Evidence-Based Findings">
          <ul className="space-y-2.5 text-sm text-slate-700 list-disc pl-5">
            {result.findings.map((f, i) => (
              <li key={i} className="leading-relaxed">
                {f}
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Possible Contributing Factors & Limitations">
          <p className="text-xs font-semibold text-slate-500 mb-2">Contributing Factors</p>
          <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5 mb-4">
            {result.contributingFactors.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
          <p className="text-xs font-semibold text-slate-500 mb-2">Analytical Limitations</p>
          <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-5">
            {result.limitations.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </Panel>
      </div>

      {/* Structured Recommendation Engine Output */}
      <Panel title="Actionable Recommendations" subtitle="Evidence-backed actions prioritized with explicit risks and dependencies">
        <div className="divide-y divide-slate-200">
          {result.recommendations.map((rec) => (
            <div key={rec.id} className="py-4 first:pt-0 last:pb-0 grid lg:grid-cols-12 gap-4">
              <div className="lg:col-span-4">
                <p className="text-xs font-semibold text-slate-500">
                  Priority:{' '}
                  <span className={rec.priority === 'High' ? 'text-red-700' : rec.priority === 'Medium' ? 'text-amber-700' : 'text-slate-700'}>
                    {rec.priority}
                  </span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  KPI: {rec.kpi}
                </p>
                <h3 className="text-sm font-display font-semibold text-slate-900 mt-1">{rec.problem}</h3>
                <p className="text-xs text-slate-600 mt-1">{rec.evidence}</p>
              </div>
              <div className="lg:col-span-5">
                <p className="text-xs font-semibold text-slate-500">Recommended Action</p>
                <p className="text-sm text-slate-800 mt-1 leading-relaxed">{rec.action}</p>
                <p className="text-xs text-emerald-700 mt-1.5">Expected direction: {rec.expectedDirection}</p>
              </div>
              <div className="lg:col-span-3 text-xs text-slate-600 space-y-1">
                <p><span className="font-semibold text-slate-700">Dependencies:</span> {rec.dependencies}</p>
                <p><span className="font-semibold text-slate-700">Risks:</span> {rec.risks}</p>
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
