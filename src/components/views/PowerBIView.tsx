import { useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import type { DatasetFull, UnifiedDemoData } from '../../types/domain';
import {
  DAX_MEASURES,
  POWER_BI_TEMPLATES,
  POWER_QUERY_M_SCRIPT,
  STAR_SCHEMA_TABLES,
} from '../../lib/powerBiTemplates';
import { downloadCSV } from '../../lib/exportClient';
import { CopyButton, IntegrityBanner, PageHeader, Panel } from '../ui/Primitives';
import { apiUrl } from '../../lib/api';

interface PythonStatus {
  available: boolean;
  configured: boolean;
  runtime: string;
  libraries?: string[];
  message: string;
}

export function PowerBIView({
  demo,
  activeUploadedDataset,
}: {
  demo: UnifiedDemoData;
  activeUploadedDataset?: DatasetFull | null;
}) {
  const [activeTemplateId, setActiveTemplateId] = useState(POWER_BI_TEMPLATES[0].id);
  const [pyStatus, setPyStatus] = useState<PythonStatus | null>(null);
  const [checkingPy, setCheckingPy] = useState(false);
  const template = POWER_BI_TEMPLATES.find((t) => t.id === activeTemplateId) || POWER_BI_TEMPLATES[0];

  const checkPythonStatus = async () => {
    setCheckingPy(true);
    try {
      const res = await fetch(apiUrl('/api/python/status'));
      const json = await res.json();
      setPyStatus(json);
    } catch {
      setPyStatus({
        available: false,
        configured: false,
        runtime: 'typescript-analytics-engine',
        message: 'Could not reach server Python bridge status endpoint.',
      });
    } finally {
      setCheckingPy(false);
    }
  };

  useEffect(() => {
    checkPythonStatus();
  }, []);

  const exportStarTable = (name: string) => {
    if (name === 'Fact_Sales') return downloadCSV(demo.sales, 'Fact_Sales.csv');
    if (name === 'Fact_Inventory') return downloadCSV(demo.inventory, 'Fact_Inventory.csv');
    if (name === 'Fact_PurchaseOrders') return downloadCSV(demo.supplyChain, 'Fact_PurchaseOrders.csv');
    if (name === 'Fact_Operations') return downloadCSV(demo.operations, 'Fact_Operations.csv');
    if (name === 'Dim_Customer') return downloadCSV(demo.customers, 'Dim_Customer.csv');
    if (name === 'Dim_Product') {
      const seen = new Set<string>();
      const rows = demo.sales
        .filter((r) => {
          const k = String(r.sku);
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        })
        .map((r) => ({ sku: r.sku, product: r.product, category: r.category, unit_price: r.unit_price, unit_cost: r.unit_cost }));
      return downloadCSV(rows, 'Dim_Product.csv');
    }
    if (name === 'Dim_Supplier') {
      const uniq = [...new Set(demo.supplyChain.map((r) => String(r.supplier)))].map((s, i) => ({ supplier_id: `SUP-${i + 1}`, supplier: s }));
      return downloadCSV(uniq, 'Dim_Supplier.csv');
    }
    if (name === 'Dim_Warehouse') {
      const uniq = [...new Set(demo.inventory.map((r) => String(r.warehouse)))].map((w, i) => ({ warehouse_id: `WH-${i + 1}`, warehouse: w }));
      return downloadCSV(uniq, 'Dim_Warehouse.csv');
    }
    // Dim_Date
    const dates = [...new Set(demo.sales.map((r) => String(r.order_date)))].sort().map((d) => ({
      Date: d,
      Year: d.slice(0, 4),
      Month: d.slice(5, 7),
      YearMonth: d.slice(0, 7),
      Quarter: `Q${Math.ceil(Number(d.slice(5, 7)) / 3)}`,
    }));
    return downloadCSV(dates, 'Dim_Date.csv');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Power BI & Python Architecture"
        subtitle="Five ready-to-build Power BI Desktop dashboard blueprints with Star Schema CSV exports, Power Query M transformation scripts, copyable DAX measures, NIFTY 100 integration, and honest Python runtime architecture analysis."
        datasetLabel="Star Schema Model · 4 Facts / 5 Dimensions"
      />

      <IntegrityBanner message="Power BI Integration Note: Live Microsoft Power BI Embedded requires a Microsoft Entra ID app registration, Power BI Pro/Premium capacity licensing, and server credentials — which are not configured here. Instead of showing a fake embed, InsightForge provides real Power BI-ready Star Schema CSV exports, DAX measures, Power Query M scripts, and Desktop setup instructions." />

      {/* Live Python Bridge Status & Active Upload Export */}
      <div className="grid md:grid-cols-2 gap-4">
        <Panel
          title="Live Python FastAPI Bridge Status"
          subtitle="Honest runtime check via GET /api/python/status"
          right={
            <button
              type="button"
              onClick={checkPythonStatus}
              disabled={checkingPy}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingPy ? 'animate-spin' : ''}`} />
              Re-check
            </button>
          }
        >
          <p className={`text-xs font-semibold ${pyStatus?.available ? 'text-emerald-700' : 'text-amber-700'}`}>
            {pyStatus?.available
              ? `Connected (${pyStatus.runtime})`
              : 'Not Configured — Using Verified TypeScript Analytics Engine'}
          </p>
          <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
            {pyStatus?.message || 'Checking external Python FastAPI endpoint...'}
          </p>
          <p className="mt-2 text-[11px] font-mono text-slate-500">
            Deployable FastAPI service: backend_python/main.py (Pandas · NumPy · Scikit-learn)
          </p>
        </Panel>

        <Panel
          title="Active Uploaded Dataset → Power BI"
          subtitle="Export your mapped upload directly as a clean CSV for Power BI Desktop"
        >
          {activeUploadedDataset ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                <p className="font-semibold text-slate-900">{activeUploadedDataset.name}</p>
                <p className="mt-0.5">{activeUploadedDataset.rowCount.toLocaleString()} rows × {activeUploadedDataset.columnCount} cols</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  downloadCSV(
                    activeUploadedDataset.rows,
                    `${activeUploadedDataset.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_PowerBI.csv`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Download className="w-3.5 h-3.5" />
                Export Clean CSV
              </button>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              No custom dataset is currently active. Upload a CSV, TSV, or XLSX file via the top bar Dataset button to export it directly for Power BI Desktop.
            </p>
          )}
        </Panel>
      </div>

      {/* 5 Dashboard Templates Selector */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {POWER_BI_TEMPLATES.map((t, idx) => {
          const active = t.id === activeTemplateId;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTemplateId(t.id)}
              className={`text-left p-4 rounded-lg border transition-colors ${
                active ? 'bg-blue-50 border-blue-600' : 'bg-white border-slate-200 hover:bg-slate-50'
              }`}
            >
              <p className="text-[11px] font-mono font-semibold text-blue-700">Template 0{idx + 1}</p>
              <p className="text-xs font-display font-semibold text-slate-900 mt-1">{t.title.replace(/^Dashboard \d+: /, '')}</p>
            </button>
          );
        })}
      </div>

      <Panel title={template.title} subtitle={`Audience: ${template.audience}`}>
        <p className="text-sm text-slate-700 mb-4">{template.focus}</p>
        <div className="grid md:grid-cols-3 gap-6 text-xs">
          <div>
            <p className="font-semibold text-slate-900 mb-2">Model Tables</p>
            <p className="text-slate-600 mb-1">Fact: <span className="font-mono font-semibold">{template.factTable}</span></p>
            <p className="text-slate-600">Dims: <span className="font-mono">{template.dimensions.join(', ')}</span></p>
          </div>
          <div>
            <p className="font-semibold text-slate-900 mb-2">Recommended Visuals</p>
            <ul className="list-disc pl-4 space-y-1 text-slate-600">
              {template.visuals.map((v) => <li key={v}>{v}</li>)}
            </ul>
          </div>
          <div>
            <p className="font-semibold text-slate-900 mb-2">Slicers &amp; Drill-Through</p>
            <p className="text-slate-600 mb-2">{template.slicers.join(' · ')}</p>
            <p className="text-slate-500 italic">{template.drillThrough}</p>
          </div>
        </div>
      </Panel>

      {/* Star Schema Download Grid */}
      <Panel title="Star Schema Tables & Relationships (Download CSV for Power BI Desktop)" subtitle="Connect these tables in Model View using One-to-Many (1:*) single-direction relationships">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {STAR_SCHEMA_TABLES.map((tb) => (
            <div key={tb.name} className="p-4 rounded-md border border-slate-200 bg-slate-50 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-slate-900">{tb.name}</span>
                  <span className="text-[11px] font-medium text-blue-700">{tb.type}</span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1">PK: <span className="font-mono">{tb.pk}</span></p>
                {tb.fks.length > 0 && (
                  <ul className="mt-1.5 space-y-0.5 text-[11px] text-slate-500 font-mono">
                    {tb.fks.map((fk) => <li key={fk}>{fk}</li>)}
                  </ul>
                )}
              </div>
              <button
                onClick={() => exportStarTable(tb.name)}
                className="inline-flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-md"
              >
                <Download className="w-3.5 h-3.5" />
                Export {tb.name}.csv
              </button>
            </div>
          ))}
        </div>
      </Panel>

      {/* DAX Measures Library */}
      <Panel title="Copy-Ready DAX Measures Library" subtitle="Includes time-intelligence, inventory turnover, DIO, OTIF, and workforce metrics">
        <div className="grid md:grid-cols-2 gap-4">
          {DAX_MEASURES.map((m) => (
            <div key={m.name} className="border border-slate-200 rounded-md p-3.5 bg-white">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div>
                  <p className="text-xs font-semibold text-slate-900">{m.name}</p>
                  <p className="text-[11px] text-slate-500">{m.category}</p>
                </div>
                <CopyButton text={m.formula} label="Copy DAX" />
              </div>
              <pre className="text-[11px] font-mono bg-slate-900 text-slate-100 p-3 rounded overflow-x-auto leading-relaxed">
                {m.formula}
              </pre>
            </div>
          ))}
        </div>
      </Panel>

      {/* Power Query M & Setup Guide */}
      <div className="grid lg:grid-cols-12 gap-5">
        <Panel
          title="Power Query (M) Transformation Script"
          className="lg:col-span-7"
          right={<CopyButton text={POWER_QUERY_M_SCRIPT} label="Copy M Script" />}
        >
          <pre className="text-[11px] font-mono bg-slate-900 text-slate-100 p-4 rounded-md overflow-x-auto leading-relaxed">
            {POWER_QUERY_M_SCRIPT}
          </pre>
        </Panel>

        <Panel title="Power BI Desktop Setup Steps" className="lg:col-span-5">
          <ol className="list-decimal pl-5 space-y-2.5 text-xs text-slate-700 leading-relaxed">
            <li>Download the 4 Fact CSVs and 5 Dimension CSVs above into one local folder.</li>
            <li>In Power BI Desktop, choose <strong>Get Data → Text/CSV</strong> and load each table.</li>
            <li>Open <strong>Transform Data (Power Query)</strong>, paste the M script, and update the local folder path.</li>
            <li>In <strong>Model View</strong>, link each Fact foreign key to its Dimension primary key (1:* single direction).</li>
            <li>Mark <span className="font-mono">Dim_Date</span> as the official Date Table for time intelligence.</li>
            <li>Create a <span className="font-mono">_Measures</span> table and paste the DAX formulas above.</li>
          </ol>
        </Panel>
      </div>

      {/* Python & Power BI Architecture Analysis */}
      <Panel
        title="Python & Power BI Architecture Audit (Runtime Truth)"
        subtitle="Honest evaluation of what runs natively in this container vs optional companion tooling"
      >
        <div className="grid md:grid-cols-2 gap-6 text-xs text-slate-700 leading-relaxed">
          <div className="space-y-2">
            <p className="font-semibold text-slate-900">Python Analytics Stack Analysis</p>
            <p>
              This hosted container includes <strong>Python 3.11.2</strong>, but third-party data science wheels
              (<span className="font-mono">pandas</span>, <span className="font-mono">scipy</span>,{' '}
              <span className="font-mono">statsmodels</span>, <span className="font-mono">scikit-learn</span>) are not pre-installed.
            </p>
            <p>
              Instead of crashing or pretending Python executed when it did not, InsightForge executes all KPI formulas,
              currency/comma-safe CSV &amp; Excel profiling, IQR outlier detection, Pearson correlation matrices, OLS regression,
              K-Means clustering, and chronological forecasting natively in <strong>pure TypeScript / Node.js v22</strong> with full unit test coverage.
            </p>
            <p className="text-slate-600">
              A complete deployable FastAPI microservice is included in{' '}
              <span className="font-mono font-semibold">backend_python/</span> (<span className="font-mono">main.py</span>,{' '}
              <span className="font-mono">analyzer.py</span>, <span className="font-mono">requirements.txt</span>,{' '}
              <span className="font-mono">Dockerfile</span>). Set <span className="font-mono">PYTHON_API_URL</span> on the Express server to proxy live Pandas/NumPy/Scikit-learn requests automatically.
            </p>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-slate-900">Power BI Integration for NIFTY 100 &amp; Custom Uploads</p>
            <p>
              Power BI Desktop connects directly to any file exported from InsightForge:
            </p>
            <ul className="list-disc pl-5 space-y-1 text-slate-600">
              <li>
                <strong>NIFTY 100 Live Snapshot:</strong> Export <span className="font-mono">Fact_Nifty100_Live.csv</span> from the NIFTY 100 module, or use{' '}
                <em>Get Data → Web</em> pointed at <span className="font-mono">/api/market/nifty100</span> for scheduled refresh in Power BI Desktop.
              </li>
              <li>
                <strong>Any Uploaded CSV / XLSX:</strong> Clean and profile in <em>Data Lab</em>, explore in <em>Universal Data Analyzer</em>, then download clean CSV or 10-sheet formula Excel (<span className="font-mono">.xlsx</span>).
              </li>
              <li>
                <strong>Why not fake iframe embedding?</strong> Live Power BI Embedded requires paid Microsoft Entra ID + Pro/Premium capacity credentials.
              </li>
            </ul>
            <div className="pt-2">
              <div className="flex items-center justify-between mb-1">
                <span className="font-semibold text-slate-800">Sample NIFTY 100 DAX Measures</span>
                <CopyButton
                  text={`Avg Daily Change % = AVERAGE('Fact_Nifty100_Live'[Day_Change_Pct])\nAdvancing Count = CALCULATE(COUNTROWS('Fact_Nifty100_Live'), 'Fact_Nifty100_Live'[Day_Change_Pct] > 0)\nBreadth Ratio = DIVIDE([Advancing Count], CALCULATE(COUNTROWS('Fact_Nifty100_Live'), 'Fact_Nifty100_Live'[Day_Change_Pct] < 0), 0)`}
                  label="Copy NIFTY DAX"
                />
              </div>
              <pre className="text-[11px] font-mono bg-slate-900 text-slate-100 p-3 rounded overflow-x-auto leading-relaxed">
{`Avg Daily Change % = AVERAGE('Fact_Nifty100_Live'[Day_Change_Pct])
Advancing Count = CALCULATE(COUNTROWS('Fact_Nifty100_Live'), 'Fact_Nifty100_Live'[Day_Change_Pct] > 0)
Breadth Ratio = DIVIDE([Advancing Count], CALCULATE(COUNTROWS('Fact_Nifty100_Live'), 'Fact_Nifty100_Live'[Day_Change_Pct] < 0), 0)`}
              </pre>
            </div>
          </div>
        </div>
      </Panel>
    </div>
  );
}
