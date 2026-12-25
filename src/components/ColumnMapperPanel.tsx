import React, { useMemo, useState } from 'react';
import { CheckCircle2, Database, FileSpreadsheet, RotateCcw, Sparkles, Upload, X } from 'lucide-react';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type { DataRow, DatasetFull, DatasetMetadata } from '../types/domain';
import {
  autoDetectColumnMapping,
  detectBusinessDomains,
  detectCurrency,
  normalizeRowsWithMapping,
  SEMANTIC_FIELDS,
  type ColumnMapping,
  type SemanticRole,
} from '../lib/columnMapper';
import { analyzeUniversalDataset } from '../lib/universalAnalyzer';

const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

interface Props {
  open: boolean;
  onClose: () => void;
  activeMode: 'demo' | 'uploaded';
  activeDataset: DatasetFull | null;
  activeMapping: ColumnMapping;
  savedDatasets: DatasetMetadata[];
  onUseDemo: () => void;
  onSelectSavedDataset: (id: string) => Promise<void>;
  onActivateUploaded: (payload: {
    name: string;
    rows: DataRow[];
    columns: string[];
    mapping: ColumnMapping;
    datasetId?: string;
    persistMapping?: boolean;
  }) => Promise<void>;
  onSaveMapping: (mapping: ColumnMapping) => Promise<void>;
}

export const ColumnMapperPanel: React.FC<Props> = ({
  open,
  onClose,
  activeMode,
  activeDataset,
  activeMapping,
  savedDatasets,
  onUseDemo,
  onSelectSavedDataset,
  onActivateUploaded,
  onSaveMapping,
}) => {
  const [draftMapping, setDraftMapping] = useState<ColumnMapping>(activeMapping);
  const [stagedRows, setStagedRows] = useState<DataRow[] | null>(null);
  const [stagedCols, setStagedCols] = useState<string[]>([]);
  const [stagedName, setStagedName] = useState<string>('');
  const [workbookSheets, setWorkbookSheets] = useState<{ wb: XLSX.WorkBook; names: string[]; fileName: string } | null>(null);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  React.useEffect(() => {
    if (open) {
      setDraftMapping(activeMapping);
      setStagedRows(null);
      setStagedCols([]);
      setStagedName('');
      setWorkbookSheets(null);
      setError(null);
    }
  }, [open, activeMapping]);

  const workingRows = stagedRows ?? (activeMode === 'uploaded' && activeDataset ? activeDataset.rows : []);
  const workingCols = stagedRows ? stagedCols : activeMode === 'uploaded' && activeDataset ? activeDataset.columns : [];

  const profile = useMemo(() => {
    if (workingRows.length === 0 || workingCols.length === 0) return null;
    return analyzeUniversalDataset(workingRows, workingCols);
  }, [workingRows, workingCols]);

  const normPreview = useMemo(() => {
    if (workingRows.length === 0) return null;
    return normalizeRowsWithMapping(workingRows, draftMapping);
  }, [workingRows, draftMapping]);

  const detectedCurrency = useMemo(() => {
    if (workingRows.length === 0) return { code: 'USD', symbol: '$' };
    return detectCurrency(workingRows, draftMapping);
  }, [workingRows, draftMapping]);

  const detectedDomain = useMemo(() => detectBusinessDomains(draftMapping).primary, [draftMapping]);

  if (!open) return null;

  const parseSheetIntoStage = (wb: XLSX.WorkBook, sheetName: string, fileName: string) => {
    const ws = wb.Sheets[sheetName];
    if (!ws) {
      setError(`Sheet "${sheetName}" could not be read.`);
      return;
    }
    const jsonRows = XLSX.utils.sheet_to_json<DataRow>(ws, { defval: '', raw: true });
    if (jsonRows.length === 0) {
      setError(`Sheet "${sheetName}" is empty (no data rows found).`);
      return;
    }
    const cols = Object.keys(jsonRows[0]).filter((c) => c.trim().length > 0 && !c.startsWith('__EMPTY'));
    if (cols.length === 0) {
      setError(`Sheet "${sheetName}" has no valid column headers.`);
      return;
    }
    setStagedRows(jsonRows);
    setStagedCols(cols);
    setStagedName(`${fileName.replace(/\.(xlsx|xls)$/i, '')} (${sheetName})`);
    setDraftMapping(autoDetectColumnMapping(cols));
    setError(null);
  };

  const handleFile = async (file: File) => {
    setError(null);
    if (file.size === 0) {
      setError('Selected file is empty (0 bytes). Please upload a valid CSV, TSV, or Excel file.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError(`File exceeds the 15 MB browser safety limit (${(file.size / (1024 * 1024)).toFixed(1)} MB).`);
      return;
    }

    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array', cellDates: false });
        if (!wb.SheetNames || wb.SheetNames.length === 0) {
          setError('Excel workbook contains no worksheets.');
          return;
        }
        setWorkbookSheets({ wb, names: wb.SheetNames, fileName: file.name });
        setSelectedSheet(wb.SheetNames[0]);
        parseSheetIntoStage(wb, wb.SheetNames[0], file.name);
        return;
      }

      if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
        const rawText = (await file.text()).replace(/^\uFEFF/, '');
        if (!rawText.trim()) {
          setError('The uploaded CSV/TSV file contains no readable content.');
          return;
        }
        const delimiter = lower.endsWith('.tsv') ? '\t' : '';
        const parsed = Papa.parse<DataRow>(rawText, {
          header: true,
          delimiter,
          skipEmptyLines: true,
          dynamicTyping: false,
        });
        if (parsed.errors.length > 0 && parsed.data.length === 0) {
          setError(`Parse error: ${parsed.errors[0].message}`);
          return;
        }
        const cols = (parsed.meta.fields || []).map((c) => c.trim()).filter(Boolean);
        if (cols.length === 0 || parsed.data.length === 0) {
          setError('No valid header columns or data rows were found in the file.');
          return;
        }
        setWorkbookSheets(null);
        setStagedRows(parsed.data);
        setStagedCols(cols);
        setStagedName(file.name.replace(/\.(csv|tsv|txt)$/i, ''));
        setDraftMapping(autoDetectColumnMapping(cols));
        return;
      }

      setError('Unsupported file format. Please upload a .csv, .tsv, .xlsx, or .xls file.');
    } catch (err) {
      setError(`Unable to parse "${file.name}": ${err instanceof Error ? err.message : 'Corrupt or invalid file.'}`);
    }
  };

  const handleApply = async () => {
    setBusy(true);
    setError(null);
    try {
      if (stagedRows && stagedCols.length > 0) {
        await onActivateUploaded({
          name: stagedName || 'Uploaded Dataset',
          rows: stagedRows,
          columns: stagedCols,
          mapping: draftMapping,
          persistMapping: true,
        });
      } else if (activeMode === 'uploaded' && activeDataset) {
        await onSaveMapping(draftMapping);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply dataset mapping.');
    } finally {
      setBusy(false);
    }
  };

  const relevantRoles = SEMANTIC_FIELDS.filter(
    (f) => draftMapping[f.role] || ['order_date', 'revenue', 'gross_profit', 'cogs', 'unit_cost', 'product', 'category', 'region', 'channel', 'units', 'discount_pct', 'customer_id', 'closing_stock', 'supplier', 'department', 'facility'].includes(f.role)
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Active Dataset &amp; Column Mapping Engine</h2>
            <p className="text-xs text-slate-500">
              Upload any CSV, TSV, or multi-sheet XLSX file — InsightForge maps headers to KPIs across every dashboard without silent demo fallback.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close Active Dataset panel"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Quick Upload + Switcher */}
          <div className="grid gap-4 md:grid-cols-3">
            <label className="md:col-span-2 flex cursor-pointer items-center gap-4 rounded-xl border border-dashed border-blue-300 bg-blue-50/50 px-5 py-4 transition hover:bg-blue-50">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white">
                <Upload className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">Upload CSV, TSV, or Excel (.xlsx)</p>
                <p className="text-xs text-slate-600">
                  Max 15 MB · Multi-sheet selection · Auto-detects INR/USD/EUR/GBP, dates, and column aliases
                </p>
              </div>
              <input
                type="file"
                accept=".csv,.tsv,.xlsx,.xls,.txt"
                className="hidden"
                data-testid="active-dataset-file-input"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFile(file);
                  e.target.value = '';
                }}
              />
            </label>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Switch Workspace Source</p>
              <button
                type="button"
                onClick={() => {
                  onUseDemo();
                  onClose();
                }}
                className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition ${
                  activeMode === 'demo' && !stagedRows
                    ? 'border-blue-600 bg-white text-blue-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Database className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Synthetic Demo Suite (6 Tables)</span>
              </button>
              {savedDatasets.length > 0 && (
                <select
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700"
                  defaultValue=""
                  onChange={async (e) => {
                    if (!e.target.value) return;
                    await onSelectSavedDataset(e.target.value);
                    onClose();
                  }}
                >
                  <option value="">Load saved dataset…</option>
                  {savedDatasets.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.rowCount.toLocaleString()} rows)
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {workbookSheets && workbookSheets.names.length > 1 && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <FileSpreadsheet className="h-4 w-4 text-blue-700" />
              <span className="text-xs font-semibold text-slate-800">Select Excel Sheet:</span>
              <select
                value={selectedSheet}
                onChange={(e) => {
                  setSelectedSheet(e.target.value);
                  parseSheetIntoStage(workbookSheets.wb, e.target.value, workbookSheets.fileName);
                }}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
              >
                {workbookSheets.names.map((sn) => (
                  <option key={sn} value={sn}>
                    {sn}
                  </option>
                ))}
              </select>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {workingRows.length > 0 && profile && normPreview ? (
            <>
              {/* Automated Diagnosis Summary */}
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-[11px] font-medium text-slate-500">Rows × Columns</p>
                  <p className="mt-1 text-base font-bold tabular-nums text-slate-900">
                    {workingRows.length.toLocaleString()} × {workingCols.length}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-[11px] font-medium text-slate-500">Data Quality Score</p>
                  <p className="mt-1 text-base font-bold tabular-nums text-slate-900">
                    {profile.qualityScore} / 100
                  </p>
                  <p className="text-[10px] text-slate-500">{profile.missingCellPct}% blank · {profile.duplicateRows} dup</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-[11px] font-medium text-slate-500">Detected Domain / Currency</p>
                  <p className="mt-1 text-base font-bold capitalize text-slate-900">
                    {detectedDomain.replace('_', ' ')} · {detectedCurrency.code}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-[11px] font-medium text-slate-500">Profit / Margin Basis</p>
                  <p className={`mt-1 text-sm font-bold ${normPreview.hasProfitBasis ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {normPreview.hasProfitBasis ? 'Available' : 'Not Found (Honest N/A)'}
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
                <span className="font-semibold text-slate-800">Quality Explanation: </span>
                {profile.qualityBreakdown.explanation}
              </div>

              {/* Interactive Mapping Table */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-blue-700" />
                    <h3 className="text-sm font-semibold text-slate-900">Semantic Column Mapping</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDraftMapping(autoDetectColumnMapping(workingCols))}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Re-run Auto-Detect
                  </button>
                </div>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-3.5 py-2.5">Analytical Field</th>
                        <th className="px-3.5 py-2.5">Domain</th>
                        <th className="px-3.5 py-2.5">Mapped Source Column</th>
                        <th className="px-3.5 py-2.5">Sample Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {relevantRoles.map((def) => {
                        const mappedCol = draftMapping[def.role] || '';
                        const sample = mappedCol ? String(workingRows[0]?.[mappedCol] ?? '—').slice(0, 28) : '—';
                        return (
                          <tr key={def.role} className="hover:bg-slate-50/70">
                            <td className="px-3.5 py-2">
                              <p className="font-semibold text-slate-900">{def.label}</p>
                              <p className="text-[11px] text-slate-500">{def.description}</p>
                            </td>
                            <td className="px-3.5 py-2 capitalize text-slate-600">{def.domain.replace('_', ' ')}</td>
                            <td className="px-3.5 py-2">
                              <select
                                aria-label={`Map ${def.label}`}
                                value={mappedCol}
                                onChange={(e) => {
                                  const next = { ...draftMapping };
                                  if (e.target.value) next[def.role as SemanticRole] = e.target.value;
                                  else delete next[def.role as SemanticRole];
                                  setDraftMapping(next);
                                }}
                                className="w-full max-w-[240px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                              >
                                <option value="">(Not mapped)</option>
                                {workingCols.map((col) => (
                                  <option key={col} value={col}>
                                    {col}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-3.5 py-2 font-mono text-[11px] text-slate-600">{sample}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-6 py-8 text-center">
              <p className="text-sm font-semibold text-slate-800">Currently using Synthetic Demo Operations Suite</p>
              <p className="mt-1 text-xs text-slate-500">
                Upload a CSV, TSV, or Excel file above to replace the demo dataset across Executive Overview, Sales, Predictive Analytics, Scenario Simulator, Business Problem Solver, and Report Exports.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <p className="text-[11px] text-slate-500">
            Mappings drive KPIs, formulas, and AI Analyst answers transparently. Unmapped optional fields show &quot;Unavailable&quot;.
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            {(stagedRows || (activeMode === 'uploaded' && activeDataset)) && (
              <button
                type="button"
                disabled={busy}
                onClick={handleApply}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {busy ? 'Applying…' : stagedRows ? 'Set as Active Dataset' : 'Save Column Mapping'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
