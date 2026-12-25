import React, { useEffect, useMemo, useRef, useState } from 'react';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { Download, FileSpreadsheet, Search, Upload } from 'lucide-react';
import type { DataRow, DatasetFull, UnifiedDemoData } from '../../types/domain';
import {
  analyzeUniversalDataset,
  computeDateTrend,
  computeHistogram,
  computeScatterRegression,
  groupAndAggregate,
} from '../../lib/universalAnalyzer';
import { downloadCSV, downloadExcelReport } from '../../lib/exportClient';
import { DataTable, KpiMetric, PageHeader, Panel } from '../ui/Primitives';

interface UniversalExplorerViewProps {
  token: string;
  demo: UnifiedDemoData;
  uploadedDatasets: DatasetFull[];
  datasetsMeta?: { id: string; name: string; rowCount: number }[];
  onEnsureDatasetLoaded?: (id: string) => Promise<DatasetFull | null>;
  activeDataset: { name: string; rows: DataRow[]; sourceLabel: string } | null;
  onDatasetLoaded: (ds: { name: string; rows: DataRow[]; sourceLabel: string }) => void;
}

export function UniversalExplorerView({
  token,
  demo,
  uploadedDatasets,
  datasetsMeta = [],
  onEnsureDatasetLoaded,
  activeDataset,
  onDatasetLoaded,
}: UniversalExplorerViewProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [selectedSource, setSelectedSource] = useState<string>(
    activeDataset ? 'custom-active' : 'demo-sales'
  );
  const [uploadError, setUploadError] = useState('');
  const [excelSheets, setExcelSheets] = useState<string[]>([]);
  const [pendingWorkbook, setPendingWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [pendingFileName, setPendingFileName] = useState('');

  // Dynamic chart selectors
  const [groupCol, setGroupCol] = useState('');
  const [metricCol, setMetricCol] = useState('');
  const [aggFn, setAggFn] = useState<'sum' | 'avg' | 'count' | 'min' | 'max'>('sum');
  const [histCol, setHistCol] = useState('');
  const [scatterX, setScatterX] = useState('');
  const [scatterY, setScatterY] = useState('');
  const [dateCol, setDateCol] = useState('');
  const [dateMetric, setDateMetric] = useState('');
  const [tableSearch, setTableSearch] = useState('');
  const [page, setPage] = useState(0);
  const [exportMsg, setExportMsg] = useState('');

  useEffect(() => {
    if (activeDataset) {
      setSelectedSource('custom-active');
    }
  }, [activeDataset]);

  const currentData = useMemo((): { name: string; rows: DataRow[]; sourceLabel: string } => {
    if (selectedSource === 'custom-active' && activeDataset) return activeDataset;
    if (selectedSource === 'demo-sales') return { name: 'Demo Sales Orders', rows: demo.sales, sourceLabel: 'Synthetic Demo' };
    if (selectedSource === 'demo-inventory') return { name: 'Demo Inventory SKUs', rows: demo.inventory, sourceLabel: 'Synthetic Demo' };
    if (selectedSource === 'demo-supply') return { name: 'Demo Supply Chain POs', rows: demo.supplyChain, sourceLabel: 'Synthetic Demo' };
    if (selectedSource === 'demo-hr') return { name: 'Demo HR Workforce', rows: demo.hr, sourceLabel: 'Synthetic Demo' };
    const saved = uploadedDatasets.find((d) => d.id === selectedSource);
    if (saved) return { name: saved.name, rows: saved.rows, sourceLabel: saved.sourceType === 'user_uploaded' ? 'Uploaded File' : 'Workspace Dataset' };
    return { name: 'Demo Sales Orders', rows: demo.sales, sourceLabel: 'Synthetic Demo' };
  }, [selectedSource, activeDataset, demo, uploadedDatasets]);

  const cols = useMemo(() => {
    const keySet = new Set<string>();
    for (const r of currentData.rows.slice(0, 50)) {
      Object.keys(r).forEach((k) => {
        if (k.trim() !== '') keySet.add(k);
      });
    }
    return [...keySet];
  }, [currentData.rows]);

  const analysis = useMemo(() => analyzeUniversalDataset(currentData.rows, cols), [currentData.rows, cols]);

  // Reset chart selectors cleanly whenever dataset changes
  useEffect(() => {
    setGroupCol(analysis.defaultGroupCol || '');
    setMetricCol(analysis.defaultMetricCol || '');
    setHistCol(analysis.numericColumns[0] || '');
    setScatterX(analysis.numericColumns[0] || '');
    setScatterY(analysis.numericColumns[1] || analysis.numericColumns[0] || '');
    setDateCol(analysis.defaultDateCol || '');
    setDateMetric(analysis.defaultMetricCol || '');
    setPage(0);
    setTableSearch('');
  }, [currentData.name, analysis.defaultGroupCol, analysis.defaultMetricCol, analysis.defaultDateCol, analysis.numericColumns.join('|')]);

  const loadWorkbookSheet = (wb: XLSX.WorkBook, sheetName: string, fileName: string) => {
    const ws = wb.Sheets[sheetName];
    const json = XLSX.utils.sheet_to_json<DataRow>(ws, { defval: '' });
    if (!json || json.length === 0) {
      setUploadError(`Sheet "${sheetName}" has no readable data rows.`);
      return;
    }
    const cleanTitle = `${fileName.replace(/\.(xlsx|xls)$/i, '')} — ${sheetName}`;
    onDatasetLoaded({ name: cleanTitle, rows: json, sourceLabel: 'Uploaded Excel Sheet' });
    setSelectedSource('custom-active');
    setUploadError('');
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError('');
    setExcelSheets([]);
    setPendingWorkbook(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!['csv', 'tsv', 'xlsx', 'xls'].includes(ext || '')) {
      setUploadError('Unsupported file format. Please upload .csv, .tsv, .xlsx, or .xls.');
      return;
    }

    if (ext === 'csv' || ext === 'tsv') {
      Papa.parse<DataRow>(file, {
        header: true,
        dynamicTyping: false, // Keep raw strings so parseSmartNumber handles INR/USD/commas/parentheses reliably!
        skipEmptyLines: 'greedy',
        complete: (res) => {
          const cleanRows = (res.data || []).filter((r) => Object.values(r).some((v) => String(v ?? '').trim() !== ''));
          if (cleanRows.length === 0) {
            setUploadError('No readable rows detected in CSV file.');
            return;
          }
          onDatasetLoaded({
            name: file.name.replace(/\.(csv|tsv)$/i, ''),
            rows: cleanRows,
            sourceLabel: 'Uploaded CSV',
          });
          setSelectedSource('custom-active');
        },
        error: () => setUploadError('Failed to parse CSV file.'),
      });
    } else {
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const buf = new Uint8Array(ev.target?.result as ArrayBuffer);
          const wb = XLSX.read(buf, { type: 'array', cellDates: false });
          if (wb.SheetNames.length === 0) {
            setUploadError('Excel workbook contains no sheets.');
            return;
          }
          setPendingWorkbook(wb);
          setPendingFileName(file.name);
          setExcelSheets(wb.SheetNames);
          loadWorkbookSheet(wb, wb.SheetNames[0], file.name);
        } catch {
          setUploadError('Failed to read Excel workbook. Ensure the file is not password-protected or corrupted.');
        }
      };
      reader.readAsArrayBuffer(file);
    }
    e.target.value = '';
  };

  const grouped = useMemo(
    () => (groupCol && (aggFn === 'count' || metricCol) ? groupAndAggregate(currentData.rows, groupCol, metricCol, aggFn, 12) : []),
    [currentData.rows, groupCol, metricCol, aggFn]
  );

  const histogram = useMemo(
    () => (histCol ? computeHistogram(currentData.rows, histCol, 10) : []),
    [currentData.rows, histCol]
  );

  const scatter = useMemo(
    () => (scatterX && scatterY ? computeScatterRegression(currentData.rows, scatterX, scatterY, 220) : null),
    [currentData.rows, scatterX, scatterY]
  );

  const trend = useMemo(
    () => (dateCol && dateMetric ? computeDateTrend(currentData.rows, dateCol, dateMetric, 'sum') : []),
    [currentData.rows, dateCol, dateMetric]
  );

  const filteredRows = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    if (!q) return currentData.rows;
    return currentData.rows.filter((r) => cols.some((c) => String(r[c] ?? '').toLowerCase().includes(q)));
  }, [currentData.rows, cols, tableSearch]);

  const pageSize = 15;
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const pagedRows = filteredRows.slice(page * pageSize, (page + 1) * pageSize);

  const handleExcelExport = async () => {
    setExportMsg('');
    try {
      await downloadExcelReport(
        token,
        {
          title: `Universal Analysis — ${currentData.name}`,
          datasetName: currentData.name,
          sourceType: currentData.sourceLabel,
          reportingPeriod: `${analysis.rowCount} rows × ${analysis.columnCount} columns`,
          originalRows: currentData.rows.slice(0, 500),
          kpis: [
            { label: 'Rows Analyzed', value: String(analysis.rowCount), formulaNote: 'All imported records' },
            { label: 'Columns Detected', value: String(analysis.columnCount), formulaNote: `${analysis.numericColumns.length} numeric / ${analysis.categoricalColumns.length} categorical` },
            { label: 'Data Quality Score', value: `${analysis.qualityScore}/100`, formulaNote: 'Completeness × 0.65 + Uniqueness × 0.35' },
            { label: 'Duplicate Rows', value: String(analysis.duplicateRows), formulaNote: 'Exact normalized row match' },
          ],
          recommendations: analysis.insights.map((ins, i) => ({
            id: `uni-ins-${i + 1}`,
            problem: `Automated Insight #${i + 1}`,
            evidence: ins,
            kpi: 'Dataset Health / Concentration',
            action: 'Verify source definitions and explore subgroup charts before operational decisions.',
            priority: i === 0 ? 'Low' : 'Medium',
            expectedDirection: 'Improved analytical clarity',
            dependencies: 'Source dataset dictionary verification',
            risks: 'Correlations do not establish causation.',
            limitations: 'Derived strictly from uploaded table columns without external context.',
          })),
          sources: [
            {
              name: currentData.name,
              type: currentData.sourceLabel,
              url: 'Workspace Upload / Live Source',
              license: 'User Data',
              notes: 'Analyzed via InsightForge Universal CSV/XLSX Engine',
            },
          ],
        },
        `InsightForge_Universal_${currentData.name.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 32)}.xlsx`
      );
      setExportMsg('Excel workbook exported.');
    } catch (err: any) {
      setExportMsg(err.message || 'Excel export failed.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Universal CSV & Excel Data Analyzer"
        subtitle="Upload ANY .csv, .tsv, or multi-sheet .xlsx file with arbitrary column names, currencies (₹, $, €, £), commas, or dates. InsightForge automatically detects types, computes complete statistics, correlates numeric columns, and builds interactive charts."
        datasetLabel={currentData.name}
        periodLabel={`${analysis.rowCount.toLocaleString()} rows × ${analysis.columnCount} cols`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileRef} type="file" accept=".csv,.tsv,.xlsx,.xls" className="hidden" onChange={handleUpload} />
            <button
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Any CSV / XLSX
            </button>
            <button
              onClick={handleExcelExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              Export Excel
            </button>
            <button
              onClick={() => downloadCSV(currentData.rows, `${currentData.name.replace(/[^a-zA-Z0-9]+/g, '_')}.csv`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        }
      />

      {/* Source Switcher & Multi-Sheet Picker */}
      <Panel title="Active Dataset Selection" subtitle="Switch between your uploaded CSV/XLSX files, live NIFTY 100 snapshot, saved workspace tables, or demo data">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <select
            aria-label="Choose dataset to analyze"
            value={selectedSource}
            onChange={async (e) => {
              const val = e.target.value;
              setSelectedSource(val);
              if (
                val !== 'custom-active' &&
                !val.startsWith('demo-') &&
                !uploadedDatasets.some((d) => d.id === val) &&
                onEnsureDatasetLoaded
              ) {
                await onEnsureDatasetLoaded(val);
              }
            }}
            className="min-w-[260px] px-3 py-2 bg-white border border-slate-300 rounded-md font-medium text-slate-800"
          >
            {activeDataset && <option value="custom-active">Active: {activeDataset.name} ({activeDataset.rows.length} rows)</option>}
            <optgroup label="Saved Workspace Datasets">
              {uploadedDatasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.rowCount} rows)
                </option>
              ))}
              {datasetsMeta
                .filter((m) => !uploadedDatasets.some((d) => d.id === m.id))
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.rowCount} rows)
                  </option>
                ))}
            </optgroup>
            <optgroup label="Demo Tables">
              <option value="demo-sales">Demo Sales Orders ({demo.sales.length} rows)</option>
              <option value="demo-inventory">Demo Inventory SKUs ({demo.inventory.length} rows)</option>
              <option value="demo-supply">Demo Supply Chain POs ({demo.supplyChain.length} rows)</option>
              <option value="demo-hr">Demo HR Workforce ({demo.hr.length} rows)</option>
            </optgroup>
          </select>

          {pendingWorkbook && excelSheets.length > 1 && (
            <div className="flex items-center gap-2">
              <span className="text-slate-500 font-medium">Excel Worksheet:</span>
              <select
                aria-label="Select Excel worksheet"
                onChange={(e) => loadWorkbookSheet(pendingWorkbook, e.target.value, pendingFileName)}
                className="px-2.5 py-2 bg-white border border-slate-300 rounded-md text-slate-800"
              >
                {excelSheets.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          )}

          {exportMsg && <span className="text-emerald-700 font-medium">{exportMsg}</span>}
          {uploadError && <span className="text-red-700 font-medium">{uploadError}</span>}
        </div>
      </Panel>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiMetric label="Total Rows" value={analysis.rowCount.toLocaleString()} context={`${analysis.duplicateRows} duplicate rows`} />
        <KpiMetric label="Total Columns" value={String(analysis.columnCount)} context={`${analysis.numericColumns.length} num · ${analysis.categoricalColumns.length} cat · ${analysis.dateColumns.length} date`} />
        <KpiMetric label="Data Quality Score" value={`${analysis.qualityScore} / 100`} context="Completeness & uniqueness" />
        <KpiMetric
          label="Missing Cells"
          value={analysis.totalMissingCells.toLocaleString()}
          context={`${analysis.missingCellPct}% of all cells`}
        />
        <KpiMetric
          label="Strongest Correlation"
          value={analysis.strongestCorrelations[0] ? `r = ${analysis.strongestCorrelations[0].r}` : '—'}
          context={analysis.strongestCorrelations[0] ? `${analysis.strongestCorrelations[0].colA} vs ${analysis.strongestCorrelations[0].colB}` : 'Need ≥2 numeric cols'}
        />
      </div>

      {/* Automated Plain-English Findings */}
      <Panel title="Automatically Derived Key Findings" subtitle="Computed strictly from your active dataset rows — works with any CSV or XLSX schema">
        <ul className="list-disc pl-5 space-y-2 text-sm text-slate-700">
          {analysis.insights.map((ins, i) => (
            <li key={i} className="leading-relaxed">{ins}</li>
          ))}
        </ul>
      </Panel>

      {/* Group-By & Date Trend Charts */}
      <div className="grid lg:grid-cols-12 gap-5">
        <Panel
          title="Dynamic Group-By Breakdown"
          subtitle="Aggregate any numeric column across any category"
          className={trend.length > 1 ? 'lg:col-span-6' : 'lg:col-span-12'}
        >
          {analysis.categoricalColumns.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No categorical columns detected for grouping.</p>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2 text-xs">
                <select aria-label="Group by column" value={groupCol} onChange={(e) => setGroupCol(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white">
                  {analysis.categoricalColumns.map((c) => <option key={c} value={c}>Group: {c}</option>)}
                </select>
                <select aria-label="Aggregation function" value={aggFn} onChange={(e) => setAggFn(e.target.value as any)} className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white">
                  <option value="sum">SUM</option>
                  <option value="avg">AVG</option>
                  <option value="count">COUNT</option>
                  <option value="max">MAX</option>
                  <option value="min">MIN</option>
                </select>
                {aggFn !== 'count' && (
                  <select aria-label="Metric column" value={metricCol} onChange={(e) => setMetricCol(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white">
                    {analysis.numericColumns.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                )}
              </div>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={grouped} margin={{ top: 8, right: 12, left: 0, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748B' }} angle={-18} textAnchor="end" interval={0} height={54} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                    <Bar dataKey="value" name={aggFn === 'count' ? 'Row Count' : `${aggFn.toUpperCase()}(${metricCol})`} fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </Panel>

        {trend.length > 1 && (
          <Panel title="Time-Series Trend (Monthly)" subtitle={`Aggregated by ${dateCol}`} className="lg:col-span-6">
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2 text-xs">
                <select aria-label="Date column" value={dateCol} onChange={(e) => setDateCol(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white">
                  {analysis.dateColumns.map((c) => <option key={c} value={c}>Date: {c}</option>)}
                </select>
                <select aria-label="Trend metric column" value={dateMetric} onChange={(e) => setDateMetric(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white">
                  {analysis.numericColumns.map((c) => <option key={c} value={c}>Sum: {c}</option>)}
                </select>
              </div>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trend} margin={{ top: 8, right: 16, left: 4, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                    <Line type="monotone" dataKey="value" name={dateMetric} stroke="#0F172A" strokeWidth={2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </Panel>
        )}
      </div>

      {/* Distribution Histogram & Scatter OLS Regression */}
      {analysis.numericColumns.length > 0 && (
        <div className="grid lg:grid-cols-12 gap-5">
          <Panel title="Distribution Histogram" subtitle="Inspect spread, skewness, and value concentration" className="lg:col-span-6">
            <div className="mb-3 flex items-center gap-2 text-xs">
              <select aria-label="Histogram column" value={histCol} onChange={(e) => setHistCol(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white">
                {analysis.numericColumns.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={histogram} margin={{ top: 8, right: 12, left: 0, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="range" tick={{ fontSize: 10, fill: '#64748B' }} angle={-18} textAnchor="end" interval={0} height={52} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                  <Bar dataKey="count" name="Frequency" fill="#0F172A" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          {analysis.numericColumns.length >= 2 && scatter && (
            <Panel
              title="Scatter & OLS Linear Regression"
              subtitle={`${scatter.equation} · r = ${scatter.r} · R² = ${scatter.rSquared} (n = ${scatter.n})`}
              className="lg:col-span-6"
            >
              <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                <select aria-label="Scatter X axis" value={scatterX} onChange={(e) => setScatterX(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white">
                  {analysis.numericColumns.map((c) => <option key={c} value={c}>X: {c}</option>)}
                </select>
                <select aria-label="Scatter Y axis" value={scatterY} onChange={(e) => setScatterY(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white">
                  {analysis.numericColumns.map((c) => <option key={c} value={c}>Y: {c}</option>)}
                </select>
              </div>
              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis type="number" dataKey="x" name={scatterX} tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis type="number" dataKey="y" name={scatterY} tick={{ fontSize: 11, fill: '#64748B' }} />
                    <ZAxis range={[28, 28]} />
                    <Tooltip cursor={{ strokeDasharray: '3 3' }} contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                    <Scatter name="Observations" data={scatter.points} fill="#1D4ED8" fillOpacity={0.65} />
                    {scatter.linePoints.length === 2 && (
                      <Scatter name="OLS Trendline" data={scatter.linePoints} line={{ stroke: '#DC2626', strokeWidth: 2 }} shape={() => <g />} />
                    )}
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          )}
        </div>
      )}

      {/* Correlation Matrix */}
      {analysis.correlationMatrix.columns.length >= 2 && (
        <Panel title="Pearson Correlation Matrix" subtitle="Shows linear relationships across up to 12 detected numeric columns (-1 to +1)">
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr>
                  <th className="p-2 text-left text-slate-500 font-semibold border border-slate-200 bg-slate-50">Column</th>
                  {analysis.correlationMatrix.columns.map((c) => (
                    <th key={c} className="p-2 font-semibold text-slate-700 border border-slate-200 bg-slate-50 whitespace-nowrap">
                      {c.length > 14 ? c.slice(0, 13) + '…' : c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {analysis.correlationMatrix.columns.map((rowName, i) => (
                  <tr key={rowName}>
                    <td className="p-2 font-semibold text-slate-800 border border-slate-200 bg-slate-50 whitespace-nowrap">{rowName}</td>
                    {analysis.correlationMatrix.values[i].map((val, j) => {
                      const abs = Math.abs(val);
                      const bg =
                        i === j
                          ? 'bg-slate-200 text-slate-700'
                          : val > 0
                            ? abs >= 0.7
                              ? 'bg-blue-700 text-white'
                              : abs >= 0.4
                                ? 'bg-blue-200 text-blue-950'
                                : 'bg-blue-50 text-slate-700'
                            : abs >= 0.7
                              ? 'bg-red-700 text-white'
                              : abs >= 0.4
                                ? 'bg-red-200 text-red-950'
                                : 'bg-red-50 text-slate-700';
                      return (
                        <td key={j} className={`p-2 text-center font-mono tabular-nums border border-slate-200 ${bg}`}>
                          {val.toFixed(2)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {/* Full Numeric Summary Statistics Table */}
      {analysis.numericStats.length > 0 && (
        <Panel title="Descriptive Statistics (All Numeric Columns)" subtitle="Complete statistical summary including quartiles, skewness, CV%, and IQR outliers">
          <DataTable
            columns={['Column', 'Valid', 'Missing %', 'Sum', 'Mean', 'Median', 'Std Dev', 'Min', 'Q1', 'Q3', 'Max', 'Skew', 'Outliers']}
            rows={analysis.numericStats.map((s) => ({
              Column: s.name,
              Valid: s.valid,
              'Missing %': s.missingPct,
              Sum: s.sum,
              Mean: s.mean,
              Median: s.median,
              'Std Dev': s.stdDev,
              Min: s.min,
              Q1: s.q1,
              Q3: s.q3,
              Max: s.max,
              Skew: s.skewness,
              Outliers: s.outlierCount,
            }))}
          />
        </Panel>
      )}

      {/* Searchable Raw Data Table */}
      <Panel
        title="Raw Data Explorer"
        subtitle={`Showing ${pagedRows.length} of ${filteredRows.length.toLocaleString()} matching records (page ${page + 1} of ${pageCount})`}
        right={
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={tableSearch}
              onChange={(e) => {
                setTableSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Filter rows…"
              className="pl-7 pr-2.5 py-1.5 text-xs border border-slate-300 rounded-md w-48"
            />
          </div>
        }
      >
        <DataTable columns={cols} rows={pagedRows} />
        {pageCount > 1 && (
          <div className="mt-3 flex items-center justify-between text-xs text-slate-600">
            <button
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="px-3 py-1 border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40"
            >
              Previous
            </button>
            <span className="font-mono tabular-nums">
              Page {page + 1} / {pageCount}
            </span>
            <button
              disabled={page >= pageCount - 1}
              onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
              className="px-3 py-1 border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </Panel>
    </div>
  );
}
