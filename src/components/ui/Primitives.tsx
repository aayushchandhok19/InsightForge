import React, { useState } from 'react';
import { Check, Copy, Database, Info } from 'lucide-react';
import type { DatasetSourceType } from '../../types/domain';

export function KpiMetric({
  label,
  value,
  context,
  trend,
}: {
  label: string;
  value: string;
  context?: string;
  trend?: { text: string; tone: 'positive' | 'negative' | 'neutral' };
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-2 min-w-0">
      <p className="text-xs font-medium text-slate-500 truncate">{label}</p>
      <p className="text-2xl font-display font-bold text-slate-900 tabular-nums tracking-tight truncate">{value}</p>
      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 min-h-[16px]">
        <span className="truncate">{context || ''}</span>
        {trend && (
          <span
            className={`font-medium tabular-nums whitespace-nowrap shrink-0 ${
              trend.tone === 'positive'
                ? 'text-emerald-700'
                : trend.tone === 'negative'
                  ? 'text-red-700'
                  : 'text-slate-600'
            }`}
          >
            {trend.text}
          </span>
        )}
      </div>
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  sourceType,
  datasetLabel,
  periodLabel,
  actions,
}: {
  title: string;
  subtitle: string;
  sourceType?: DatasetSourceType;
  datasetLabel?: string;
  periodLabel?: string;
  actions?: React.ReactNode;
}) {
  const sourceText =
    sourceType === 'synthetic_demo'
      ? 'Synthetic Demonstration Data'
      : sourceType === 'public_dataset'
        ? 'Public Open Dataset'
        : sourceType === 'user_uploaded'
          ? 'User-Uploaded Data'
          : undefined;

  return (
    <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200 mb-6">
      <div className="min-w-0 max-w-3xl">
        <h1 className="text-2xl font-display font-bold text-slate-900 tracking-tight text-balance">{title}</h1>
        <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{subtitle}</p>
        {(sourceText || datasetLabel || periodLabel) && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-2.5 text-xs text-slate-500">
            {sourceText && (
              <span className={sourceType === 'synthetic_demo' ? 'font-medium text-amber-800' : 'font-medium text-blue-700'}>
                {sourceText}
              </span>
            )}
            {sourceText && datasetLabel && <span aria-hidden="true">·</span>}
            {datasetLabel && <span className="truncate max-w-xs">{datasetLabel}</span>}
            {periodLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{periodLabel}</span>
              </>
            )}
          </div>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
    </div>
  );
}

export function Panel({
  title,
  subtitle,
  right,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`bg-white border border-slate-200 rounded-lg p-5 min-w-0 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h2 className="text-sm font-display font-semibold text-slate-900">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        {right && <div className="flex items-center gap-2 shrink-0">{right}</div>}
      </div>
      {children}
    </section>
  );
}

export function DataTable({
  columns,
  rows,
  numericColumns = [],
  emptyText = 'No records match the current filters.',
}: {
  columns: string[];
  rows: Record<string, string | number | boolean | null | undefined>[];
  numericColumns?: string[];
  emptyText?: string;
}) {
  if (rows.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-md">
        {emptyText}
      </div>
    );
  }
  const numSet = new Set(numericColumns.map((c) => c.toLowerCase()));
  return (
    <div className="overflow-x-auto border border-slate-200 rounded-md">
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="bg-slate-50 border-b border-slate-200">
            {columns.map((col) => {
              const isNum = numSet.has(col.toLowerCase()) || /(%|\$|revenue|cost|profit|count|orders|units|days|hrs|score|index|value|rate|qty|closing|reorder)/i.test(col);
              return (
                <th
                  key={col}
                  className={`py-2.5 px-3 font-semibold text-slate-700 whitespace-nowrap ${isNum ? 'text-right' : 'text-left'}`}
                >
                  {col}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row, i) => (
            <tr key={i} className="hover:bg-slate-50/80 transition-colors">
              {columns.map((col) => {
                const raw = row[col];
                const isNum =
                  typeof raw === 'number' ||
                  numSet.has(col.toLowerCase()) ||
                  /(%|\$|revenue|cost|profit|count|orders|units|days|hrs|score|index|value|rate|qty|closing|reorder)/i.test(col);
                return (
                  <td
                    key={col}
                    className={`py-2.5 px-3 text-slate-700 whitespace-nowrap ${isNum ? 'text-right font-mono tabular-nums' : 'text-left'}`}
                  >
                    {raw === null || raw === undefined || raw === '' ? <span className="text-slate-400 italic">missing</span> : String(raw)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function IntegrityBanner({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2.5 px-4 py-3 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-600">
      <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
      <p className="leading-relaxed">{message}</p>
    </div>
  );
}

export function EmptyView({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
      <Database className="w-8 h-8 text-slate-400 mx-auto mb-3" aria-hidden="true" />
      <h3 className="text-base font-display font-semibold text-slate-900">{title}</h3>
      <p className="text-sm text-slate-600 mt-1.5 max-w-md mx-auto">{description}</p>
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          className="mt-5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };
  return (
    <button
      onClick={handleCopy}
      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
    >
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-500" />}
      {copied ? 'Copied' : label}
    </button>
  );
}
