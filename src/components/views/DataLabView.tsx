import React, { useMemo, useRef, useState } from 'react';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { Compass, Download, ExternalLink, Save, Sparkles, Upload } from 'lucide-react';
import type { DataRow, DatasetFull, DomainKey, UnifiedDemoData } from '../../types/domain';
import { applyCleaningOperation, mergeDatasets, profileDataset } from '../../lib/dataLab';
import { getMessyDemoRows } from '../../lib/sampleDatasets';
import { downloadCSV } from '../../lib/exportClient';
import { DataTable, IntegrityBanner, KpiMetric, PageHeader, Panel } from '../ui/Primitives';
import { apiUrl } from '../../lib/api';

interface DataLabViewProps {
  token: string;
  projectId: string;
  isDemo?: boolean;
  demo: UnifiedDemoData;
  uploadedDatasets: DatasetFull[];
  datasetsMeta?: { id: string; name: string }[];
  onEnsureDatasetLoaded?: (id: string) => Promise<DatasetFull | null>;
  onDatasetSaved: (ds: DatasetFull) => void;
  onAnalyzeInExplorer: (name: string, rows: DataRow[]) => void;
  onActivateDataset?: (name: string, rows: DataRow[], columns: string[]) => void;
}

const PUBLIC_SOURCES = [
  {
    name: 'UCI Online Retail II Dataset',
    type: 'Public Open Dataset',
    url: 'https://archive.ics.uci.edu/dataset/502/online+retail+ii',
    license: 'CC BY 4.0',
    updated: '2010–2011 UK Transactions',
    desc: 'Ideal for RFM segmentation, repeat purchasing, cohort retention, and seasonality forecasting.',
  },
  {
    name: 'Kaggle Supply Chain & Logistics Datasets',
    type: 'Public Open Dataset',
    url: 'https://www.kaggle.com/datasets?search=supply+chain+logistics',
    license: 'Varies by dataset',
    updated: 'Community curated',
    desc: 'Shipment lead times, warehouse operations, procurement cost, and carrier delay benchmarks.',
  },
  {
    name: 'World Bank Open Data',
    type: 'Public Open Dataset',
    url: 'https://data.worldbank.org/',
    license: 'CC BY 4.0',
    updated: 'Annual global indicators',
    desc: 'Logistics Performance Index (LPI), merchandise trade, and workforce productivity macro indicators.',
  },
  {
    name: 'Open Government Data (OGD) India',
    type: 'Public Open Dataset',
    url: 'https://data.gov.in/',
    license: 'GODL-India',
    updated: 'Periodic official releases',
    desc: 'Official Indian retail, industrial output, transport, and employment datasets.',
  },
];

export function DataLabView({
  token,
  projectId,
  isDemo = false,
  demo,
  uploadedDatasets,
  datasetsMeta = [],
  onEnsureDatasetLoaded,
  onDatasetSaved,
  onAnalyzeInExplorer,
  onActivateDataset,
}: DataLabViewProps) {
  const [tab, setTab] = useState<'prepare' | 'sources'>('prepare');
  const fileRef = useRef<HTMLInputElement>(null);

  // Original immutable buffer vs working cleaned buffer
  const [datasetName, setDatasetName] = useState('Sample Messy Retail CSV (Demo Cleaning Practice)');
  const [domain, setDomain] = useState<DomainKey>('sales');
  const [sourceType, setSourceType] = useState<'synthetic_demo' | 'user_uploaded' | 'public_dataset'>('synthetic_demo');
  const [originalRows, setOriginalRows] = useState<DataRow[]>(() => getMessyDemoRows());
  const [workingRows, setWorkingRows] = useState<DataRow[]>(() => getMessyDemoRows());
  const [workingCols, setWorkingCols] = useState<string[]>(() => Object.keys(getMessyDemoRows()[0]));
  const [logs, setLogs] = useState<string[]>(['Loaded sample dataset with intentional duplicates, blanks, and mixed casing to practice cleaning.']);
  const [saveMsg, setSaveMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [excelSheets, setExcelSheets] = useState<string[]>([]);
  const [pendingWorkbook, setPendingWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [pendingFileName, setPendingFileName] = useState('');

  // Cleaning controls state
  const [selectedCol, setSelectedCol] = useState<string>('revenue');
  const [renameTarget, setRenameTarget] = useState('');
  const [calcTarget, setCalcTarget] = useState('rev_per_unit');
  const [calcLeft, setCalcLeft] = useState('revenue');
  const [calcOp, setCalcOp] = useState<'+' | '-' | '*' | '/'>('/');
  const [calcRight, setCalcRight] = useState('units');
  const [mergeKey, setMergeKey] = useState('order_id');
  const [mergeTargetId, setMergeTargetId] = useState<string>('');

  const quality = useMemo(() => profileDataset(workingRows, workingCols), [workingRows, workingCols]);

  const loadWorkbookSheet = (wb: XLSX.WorkBook, sheetName: string, fileName: string) => {
    const ws = wb.Sheets[sheetName];
    const json = XLSX.utils.sheet_to_json<DataRow>(ws, { defval: '' });
    if (!json || json.length === 0) {
      setErrorMsg(`Worksheet "${sheetName}" contains no readable rows.`);
      return;
    }
    const cols = Object.keys(json[0]).filter((c) => c.trim() !== '');
    const cleanName = wb.SheetNames.length > 1
      ? `${fileName.replace(/\.(xlsx|xls)$/i, '')} (${sheetName})`
      : fileName.replace(/\.(xlsx|xls)$/i, '');
    setDatasetName(cleanName);
    setSourceType('user_uploaded');
    setOriginalRows(json);
    setWorkingRows(json.map((r) => ({ ...r })));
    setWorkingCols(cols);
    setSelectedCol(cols[0] || '');
    setCalcLeft(cols[0] || '');
    setCalcRight(cols[1] || cols[0] || '');
    setLogs([`Loaded Excel worksheet "${sheetName}" from "${fileName}" (${json.length} rows × ${cols.length} columns). Original snapshot preserved.`]);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg('');
    setSaveMsg('');
    setExcelSheets([]);
    setPendingWorkbook(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size === 0) {
      setErrorMsg('The selected file is empty (0 bytes).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg(`File exceeds the 15 MB safety limit (${(file.size / (1024 * 1024)).toFixed(1)} MB).`);
      return;
    }
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!['csv', 'tsv', 'xlsx', 'xls'].includes(ext || '')) {
      setErrorMsg('Unsupported format. Upload a .csv, .tsv, .xlsx, or .xls file.');
      return;
    }

    const loadParsed = (rows: DataRow[]) => {
      const nonEmpty = (rows || []).filter((r) => Object.values(r).some((v) => String(v ?? '').trim() !== ''));
      if (nonEmpty.length === 0) {
        setErrorMsg('The uploaded file contains no readable rows.');
        return;
      }
      const cols = Object.keys(nonEmpty[0]).filter((c) => c.trim() !== '');
      const cleanName = file.name.replace(/\.(csv|tsv|xlsx|xls)$/i, '');
      setDatasetName(cleanName);
      setSourceType('user_uploaded');
      setOriginalRows(nonEmpty);
      setWorkingRows(nonEmpty.map((r) => ({ ...r })));
      setWorkingCols(cols);
      setSelectedCol(cols[0] || '');
      setCalcLeft(cols[0] || '');
      setCalcRight(cols[1] || cols[0] || '');
      setLogs([`Uploaded "${file.name}" (${nonEmpty.length} rows × ${cols.length} columns). Original snapshot preserved.`]);
    };

    if (ext === 'csv' || ext === 'tsv') {
      Papa.parse<DataRow>(file, {
        header: true,
        delimiter: ext === 'tsv' ? '\t' : '',
        dynamicTyping: false, // Preserve raw strings so smart currency/comma parser handles ₹, $, €, £, and (negatives)
        skipEmptyLines: 'greedy',
        complete: (res) => loadParsed(res.data),
        error: () => setErrorMsg('Failed to parse CSV/TSV file.'),
      });
    } else {
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const data = new Uint8Array(ev.target?.result as ArrayBuffer);
          const wb = XLSX.read(data, { type: 'array', cellDates: false });
          if (wb.SheetNames.length === 0) {
            setErrorMsg('Workbook contains no worksheets.');
            return;
          }
          setPendingWorkbook(wb);
          setPendingFileName(file.name);
          setExcelSheets(wb.SheetNames);
          loadWorkbookSheet(wb, wb.SheetNames[0], file.name);
        } catch {
          setErrorMsg('Failed to read Excel workbook.');
        }
      };
      reader.readAsArrayBuffer(file);
    }
    e.target.value = '';
  };

  const runOp = (label: string, fn: () => { rows: DataRow[]; columns: string[]; summary: string }) => {
    setSaveMsg('');
    const result = fn();
    setWorkingRows(result.rows);
    setWorkingCols(result.columns);
    setLogs((prev) => [`${label}: ${result.summary}`, ...prev]);
  };

  const handleSaveToWorkspace = async () => {
    setSaveMsg('');
    setErrorMsg('');
    if (isDemo) {
      const localDs: DatasetFull = {
        id: `demo-local-${Date.now()}`,
        projectId,
        name: `${datasetName} (Cleaned)`,
        domain,
        sourceType,
        sourceName: 'Isolated Demo Browser Memory',
        description: `Prepared in Data Lab with ${logs.length} transformation log entry(s).`,
        rowCount: workingRows.length,
        columnCount: workingCols.length,
        columns: workingCols,
        isOriginal: false,
        qualityScore: quality.overallScore,
        createdAt: new Date().toISOString(),
        rows: workingRows,
      };
      onDatasetSaved(localDs);
      setSaveMsg(`Saved "${localDs.name}" (${localDs.rowCount} rows) in your isolated browser memory. Sign in to persist datasets in PostgreSQL.`);
      return;
    }

    try {
      const payloadBody = {
        projectId,
        name: `${datasetName} (Cleaned)`,
        domain,
        sourceType,
        sourceName: sourceType === 'user_uploaded' ? 'Local File Upload' : 'InsightForge Sandbox',
        description: `Prepared in Data Lab with ${logs.length} transformation log entry(s).`,
        columns: workingCols,
        rows: workingRows.slice(0, 5000),
        isOriginal: false,
        qualityScore: quality.overallScore,
      };
      const serialized = JSON.stringify(payloadBody);
      if (serialized.length > 3.8 * 1024 * 1024) {
        setErrorMsg('Dataset exceeds the 4 MB serverless persistence limit. Reduce rows or keep it active in browser memory.');
        return;
      }
      const res = await fetch(apiUrl('/api/datasets'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: serialized,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not save dataset.');
        return;
      }
      onDatasetSaved({ ...data.dataset, rows: workingRows });
      setSaveMsg(`Saved "${data.dataset.name}" (${data.dataset.rowCount} rows) to your PostgreSQL workspace. Original rows remain untouched.`);
    } catch {
      setErrorMsg('Server error while saving cleaned dataset.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data Lab & Public Sources"
        subtitle="Upload CSV/XLSX spreadsheets, audit data quality prior to modeling, apply non-destructive cleaning and calculated columns, merge tables, or explore reputable public datasets."
        sourceType={sourceType}
        datasetLabel={datasetName}
        periodLabel={`${workingRows.length} rows × ${workingCols.length} cols`}
        actions={
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              onClick={() => setTab('prepare')}
              className={`px-3 py-1.5 text-xs font-medium rounded ${tab === 'prepare' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              Data Preparation
            </button>
            <button
              onClick={() => setTab('sources')}
              className={`px-3 py-1.5 text-xs font-medium rounded ${tab === 'sources' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              Public Data Sources
            </button>
          </div>
        }
      />

      {tab === 'sources' ? (
        <div className="space-y-5">
          <IntegrityBanner message="InsightForge strictly distinguishes (1) Real Public Open Datasets, (2) User-Uploaded Files, and (3) Synthetic Demonstration Datasets. Never present synthetic demo files as real corporate records." />
          <div className="grid md:grid-cols-2 gap-5">
            {PUBLIC_SOURCES.map((s) => (
              <Panel
                key={s.name}
                title={s.name}
                subtitle={`${s.type} · ${s.license} · ${s.updated}`}
                right={
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                  >
                    Open Source
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                }
              >
                <p className="text-sm text-slate-600 leading-relaxed">{s.desc}</p>
                <p className="text-xs text-slate-500 mt-3">
                  Download CSV/XLSX from the official portal above, then upload in the Data Preparation tab to analyze with full quality checks.
                </p>
              </Panel>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* Upload & Quick Switch Bar */}
          <Panel title="Dataset Input" subtitle="Original uploaded files are always preserved in memory and never overwritten without approval">
            <div className="flex flex-wrap items-center gap-3">
              <input ref={fileRef} type="file" accept=".csv,.tsv,.xlsx,.xls" className="hidden" onChange={handleFileUpload} />
              <button
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload CSV / TSV / XLSX
              </button>
              {onActivateDataset && workingRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => onActivateDataset(datasetName, workingRows, workingCols)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 rounded-md"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Set as Active Dataset
                </button>
              )}
              <button
                onClick={() => {
                  setDatasetName('Demo Sales Orders');
                  setDomain('sales');
                  setSourceType('synthetic_demo');
                  setOriginalRows(demo.sales);
                  setWorkingRows(demo.sales.map((r) => ({ ...r })));
                  setWorkingCols(Object.keys(demo.sales[0]));
                  setSelectedCol('revenue');
                  setLogs(['Loaded Demo Sales Orders table for profiling and export.']);
                }}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
              >
                Load Demo Sales Table
              </button>
              <button
                onClick={() => {
                  const messy = getMessyDemoRows();
                  setWorkingRows(messy);
                  setWorkingCols(Object.keys(messy[0]));
                  setOriginalRows(messy);
                  setDatasetName('Sample Messy Retail CSV');
                  setSourceType('synthetic_demo');
                  setLogs(['Reset to messy practice CSV.']);
                }}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
              >
                Load Dirty Practice CSV
              </button>
              <button
                onClick={() => {
                  setWorkingRows(originalRows.map((r) => ({ ...r })));
                  setWorkingCols(Object.keys(originalRows[0] || {}));
                  setLogs((p) => ['Reverted working copy back to untouched Original Data snapshot.', ...p]);
                }}
                className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4"
              >
                Revert to Original ({originalRows.length} rows)
              </button>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <button
                  onClick={() => onAnalyzeInExplorer(datasetName, workingRows)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md"
                >
                  <Compass className="w-3.5 h-3.5" />
                  Analyze in Explorer
                </button>
                <button
                  onClick={() => downloadCSV(workingRows, `${datasetName}_cleaned.csv`)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
                <button
                  onClick={handleSaveToWorkspace}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Cleaned Copy
                </button>
              </div>
            </div>
            {pendingWorkbook && excelSheets.length > 1 && (
              <div className="mt-3 flex items-center gap-2 text-xs">
                <span className="text-slate-600 font-medium">Workbook contains {excelSheets.length} worksheets — select sheet:</span>
                <select
                  aria-label="Select Excel worksheet"
                  onChange={(e) => loadWorkbookSheet(pendingWorkbook, e.target.value, pendingFileName)}
                  className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-slate-800"
                >
                  {excelSheets.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            )}
            {errorMsg && <p className="mt-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">{errorMsg}</p>}
            {saveMsg && <p className="mt-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-3 py-2">{saveMsg}</p>}
          </Panel>

          {/* Quality Score Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiMetric label="Overall Quality Score" value={`${quality.overallScore} / 100`} context="Pre-analysis audit" />
            <KpiMetric label="Completeness" value={`${quality.completenessScore}%`} context={`${quality.totalMissingCells} missing cells`} />
            <KpiMetric label="Uniqueness" value={`${quality.uniquenessScore}%`} context={`${quality.duplicateRowCount} duplicate rows`} />
            <KpiMetric label="Validity / Consistency" value={`${quality.validityScore}%`} context={`${quality.warnings.length} active warnings`} />
          </div>

          {quality.warnings.length > 0 && (
            <Panel title="Data Quality Warnings" subtitle="Resolve flagged issues before predictive modeling">
              <ul className="list-disc pl-5 space-y-1 text-xs text-amber-900">
                {quality.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </Panel>
          )}

          {/* Non-Destructive Cleaning Controls */}
          <div className="grid lg:grid-cols-12 gap-5">
            <Panel title="Cleaning & Transformation Pipeline" subtitle="Operations modify the working copy only" className="lg:col-span-6">
              <div className="space-y-4 text-xs">
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => runOp('Deduplicate', () => applyCleaningOperation(workingRows, workingCols, { type: 'remove_duplicates' }))}
                    className="px-3 py-1.5 font-medium bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                  >
                    Remove Duplicates
                  </button>
                  <button
                    onClick={() => runOp('Trim', () => applyCleaningOperation(workingRows, workingCols, { type: 'trim_whitespace' }))}
                    className="px-3 py-1.5 font-medium bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                  >
                    Trim Whitespace
                  </button>
                  <button
                    onClick={() => runOp('Drop Blanks', () => applyCleaningOperation(workingRows, workingCols, { type: 'drop_missing_rows' }))}
                    className="px-3 py-1.5 font-medium bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                  >
                    Drop Rows w/ Missing
                  </button>
                </div>

                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <label className="block font-semibold text-slate-700">Column-Specific Actions</label>
                  <div className="flex flex-wrap gap-2">
                    <select
                      aria-label="Target column for cleaning"
                      value={selectedCol}
                      onChange={(e) => setSelectedCol(e.target.value)}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-md"
                    >
                      {workingCols.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <button
                      onClick={() => runOp('Impute Median', () => applyCleaningOperation(workingRows, workingCols, { type: 'impute_missing_numeric', column: selectedCol, strategy: 'median' }))}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                    >
                      Fill Missing (Median)
                    </button>
                    <button
                      onClick={() => runOp('Impute Mode', () => applyCleaningOperation(workingRows, workingCols, { type: 'impute_missing_categorical', column: selectedCol, strategy: 'mode' }))}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                    >
                      Fill Text (Mode)
                    </button>
                    <button
                      onClick={() => runOp('Title Case', () => applyCleaningOperation(workingRows, workingCols, { type: 'standardize_case', column: selectedCol, strategy: 'title' }))}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                    >
                      Title Case
                    </button>
                    <button
                      onClick={() => runOp('Filter IQR Outliers', () => applyCleaningOperation(workingRows, workingCols, { type: 'filter_outliers_iqr', column: selectedCol }))}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                    >
                      Remove IQR Outliers
                    </button>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={renameTarget}
                      onChange={(e) => setRenameTarget(e.target.value)}
                      placeholder={`Rename "${selectedCol}" to...`}
                      className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-md"
                    />
                    <button
                      onClick={() => {
                        if (!renameTarget.trim()) return;
                        runOp('Rename', () => applyCleaningOperation(workingRows, workingCols, { type: 'rename_column', column: selectedCol, newName: renameTarget }));
                        setSelectedCol(renameTarget.trim().replace(/\s+/g, '_'));
                        setRenameTarget('');
                      }}
                      className="px-3 py-1.5 bg-slate-900 text-white rounded-md"
                    >
                      Rename
                    </button>
                  </div>
                </div>

                {/* Safe calculated column builder */}
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <label className="block font-semibold text-slate-700">Create Calculated Column</label>
                  <div className="grid grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={calcTarget}
                      onChange={(e) => setCalcTarget(e.target.value)}
                      placeholder="new_col"
                      className="col-span-4 px-2 py-1.5 border border-slate-300 rounded-md"
                    />
                    <select value={calcLeft} onChange={(e) => setCalcLeft(e.target.value)} className="col-span-3 px-1.5 py-1.5 border border-slate-300 rounded-md bg-white">
                      {workingCols.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <select value={calcOp} onChange={(e) => setCalcOp(e.target.value as any)} className="col-span-2 px-1 py-1.5 border border-slate-300 rounded-md bg-white">
                      <option value="+">+</option>
                      <option value="-">-</option>
                      <option value="*">×</option>
                      <option value="/">÷</option>
                    </select>
                    <select value={calcRight} onChange={(e) => setCalcRight(e.target.value)} className="col-span-3 px-1.5 py-1.5 border border-slate-300 rounded-md bg-white">
                      {workingCols.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <button
                    onClick={() =>
                      runOp('Calculate', () =>
                        applyCleaningOperation(workingRows, workingCols, {
                          type: 'add_calculated_column',
                          formula: { targetName: calcTarget, leftCol: calcLeft, operator: calcOp, rightColOrValue: calcRight, rightIsColumn: true },
                        })
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Add Calculated Column
                  </button>
                </div>

                {/* Merge with saved dataset */}
                {(uploadedDatasets.length > 0 || datasetsMeta.length > 0) && (
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <label className="block font-semibold text-slate-700">Merge (Left Join) with Saved Dataset</label>
                    <div className="flex gap-2">
                      <select value={mergeTargetId} onChange={(e) => setMergeTargetId(e.target.value)} className="flex-1 px-2 py-1.5 border border-slate-300 rounded-md bg-white">
                        <option value="">Select dataset...</option>
                        {uploadedDatasets.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                        {datasetsMeta
                          .filter((m) => !uploadedDatasets.some((d) => d.id === m.id))
                          .map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                      </select>
                      <input type="text" value={mergeKey} onChange={(e) => setMergeKey(e.target.value)} placeholder="key_col" className="w-24 px-2 py-1.5 border border-slate-300 rounded-md" />
                      <button
                        onClick={async () => {
                          let target = uploadedDatasets.find((d) => d.id === mergeTargetId) || null;
                          if (!target && mergeTargetId && onEnsureDatasetLoaded) {
                            target = await onEnsureDatasetLoaded(mergeTargetId);
                          }
                          if (!target) return;
                          const res = mergeDatasets(workingRows, workingCols, target.rows, target.columns, mergeKey);
                          runOp('Merge', () => ({ rows: res.rows, columns: res.columns, summary: `Joined on "${mergeKey}" (${res.matchedCount} matched row(s)).` }));
                        }}
                        className="px-3 py-1.5 bg-slate-900 text-white rounded-md"
                      >
                        Merge
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </Panel>

            <Panel title="Transformation Log" subtitle="Full audit trail of non-destructive steps" className="lg:col-span-6">
              <ul className="space-y-2 text-xs text-slate-700 max-h-[300px] overflow-y-auto">
                {logs.map((entry, idx) => (
                  <li key={idx} className="pb-2 border-b border-slate-100 last:border-0 font-mono text-[11px] leading-relaxed">
                    {entry}
                  </li>
                ))}
              </ul>
            </Panel>
          </div>

          <Panel title="Column Data Profiling" subtitle="Detected types, missing %, unique counts, summary statistics, and outlier counts">
            <DataTable
              columns={['Column', 'Type', 'Missing', 'Missing %', 'Unique', 'Min', 'Mean', 'Median', 'Max', 'Outliers']}
              rows={quality.columns.map((c) => ({
                Column: c.name,
                Type: c.detectedType,
                Missing: c.missingCount,
                'Missing %': c.missingPct,
                Unique: c.uniqueCount,
                Min: c.min ?? '—',
                Mean: c.mean ?? '—',
                Median: c.median ?? '—',
                Max: c.max ?? '—',
                Outliers: c.outlierCount ?? 0,
              }))}
            />
          </Panel>

          <Panel title="Working Dataset Preview" subtitle={`Showing first ${Math.min(20, workingRows.length)} of ${workingRows.length} rows`}>
            <DataTable columns={workingCols} rows={workingRows.slice(0, 20)} />
          </Panel>
        </>
      )}
    </div>
  );
}
