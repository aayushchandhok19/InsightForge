import React from 'react';
import { AlertTriangle, Database, SlidersHorizontal } from 'lucide-react';
import type { NavRoute } from '../types/domain';

interface Props {
  domainTitle: string;
  datasetName: string;
  missingFields: string[];
  availableColumns: string[];
  onOpenMapper: () => void;
  onUseDemo: () => void;
  onNavigate?: (route: NavRoute) => void;
}

export const MissingDomainColumnsCard: React.FC<Props> = ({
  domainTitle,
  datasetName,
  missingFields,
  availableColumns,
  onOpenMapper,
  onUseDemo,
  onNavigate,
}) => {
  return (
    <div className="rounded-xl border border-amber-200 bg-white p-8 shadow-sm">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div className="space-y-3 flex-1">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {domainTitle} Not Available for Active Dataset
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              The active dataset <span className="font-semibold text-slate-900">&quot;{datasetName}&quot;</span> does not contain the columns required to compute verified {domainTitle.toLowerCase()} KPIs. InsightForge never fabricates placeholder zeros when source columns are missing.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
            <div>
              <p className="font-semibold uppercase tracking-wider text-amber-800">Missing Required Fields</p>
              <ul className="mt-1.5 space-y-1 text-slate-700">
                {missingFields.map((f) => (
                  <li key={f} className="font-mono text-[11px]">• {f}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="font-semibold uppercase tracking-wider text-slate-600">Columns Detected in File</p>
              <p className="mt-1.5 font-mono text-[11px] leading-relaxed text-slate-600">
                {availableColumns.length > 0 ? availableColumns.slice(0, 14).join(', ') : 'None'}
                {availableColumns.length > 14 ? ` (+${availableColumns.length - 14} more)` : ''}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              onClick={onOpenMapper}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Review / Map Columns
            </button>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('universal-analyzer')}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Explore in Universal Analyzer
              </button>
            )}
            <button
              type="button"
              onClick={onUseDemo}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Database className="h-3.5 w-3.5" />
              Switch to Demo Suite
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
