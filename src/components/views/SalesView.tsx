import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DataRow, DatasetSourceType, NavRoute } from '../../types/domain';
import { computeSalesAnalytics } from '../../lib/analytics';
import { formatMoney, type DetectedCurrency, type NormalizedDatasetResult } from '../../lib/columnMapper';
import { MissingDomainColumnsCard } from '../MissingDomainColumnsCard';
import { DataTable, KpiMetric, PageHeader, Panel } from '../ui/Primitives';

interface SalesViewProps {
  sales: DataRow[];
  datasetName: string;
  sourceType: DatasetSourceType;
  isUploadedMode?: boolean;
  normalized?: NormalizedDatasetResult | null;
  rawColumns?: string[];
  onOpenMapper?: () => void;
  onUseDemo?: () => void;
  onNavigate?: (r: NavRoute) => void;
}

export function SalesView({
  sales,
  datasetName,
  sourceType,
  isUploadedMode = false,
  normalized = null,
  rawColumns = [],
  onOpenMapper,
  onUseDemo,
  onNavigate,
}: SalesViewProps) {
  const [channel, setChannel] = useState('All');
  const [region, setRegion] = useState('All');

  const currencyCode: DetectedCurrency = isUploadedMode && normalized ? normalized.currency.code : 'USD';
  const currencySym = isUploadedMode && normalized ? normalized.currency.symbol : '$';
  const hasRevenue = !isUploadedMode || Boolean(normalized?.availableRoles.has('revenue'));
  const hasProfit = !isUploadedMode || Boolean(normalized?.hasProfitBasis);
  const hasChannel = !isUploadedMode || Boolean(normalized?.availableRoles.has('channel'));
  const hasRegion = !isUploadedMode || Boolean(normalized?.availableRoles.has('region'));
  const hasDate = !isUploadedMode || Boolean(normalized?.availableRoles.has('order_date'));
  const hasCategory = !isUploadedMode || Boolean(normalized?.availableRoles.has('category'));
  const hasDiscount = !isUploadedMode || Boolean(normalized?.availableRoles.has('discount_pct'));
  const hasSalesperson = !isUploadedMode || Boolean(normalized?.availableRoles.has('salesperson'));

  const channels = useMemo(
    () => (hasChannel ? ['All', ...new Set(sales.map((r) => String(r.channel || '')).filter(Boolean))] : ['All']),
    [sales, hasChannel]
  );
  const regions = useMemo(
    () => (hasRegion ? ['All', ...new Set(sales.map((r) => String(r.region || '')).filter(Boolean))] : ['All']),
    [sales, hasRegion]
  );

  const filtered = useMemo(
    () =>
      sales.filter(
        (r) =>
          (!hasChannel || channel === 'All' || String(r.channel) === channel) &&
          (!hasRegion || region === 'All' || String(r.region) === region)
      ),
    [sales, hasChannel, hasRegion, channel, region]
  );

  const sa = useMemo(() => computeSalesAnalytics(filtered), [filtered]);
  const totalProfit = sa.regions.reduce((s, r) => s + r.profit, 0);
  const marginPct = sa.totalRevenue > 0 ? ((totalProfit / sa.totalRevenue) * 100).toFixed(1) : '0.0';

  if (isUploadedMode && !hasRevenue) {
    return (
      <div className="space-y-6">
        <PageHeader title="Sales Analytics" subtitle="Requires mapped revenue or units × unit price columns." sourceType={sourceType} datasetLabel={datasetName} />
        <MissingDomainColumnsCard
          domainTitle="Sales Analytics"
          datasetName={datasetName}
          missingFields={['revenue (or units + unit_price)']}
          availableColumns={rawColumns}
          onOpenMapper={() => onOpenMapper?.()}
          onUseDemo={() => onUseDemo?.()}
          onNavigate={onNavigate}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sales Analytics"
        subtitle={`Revenue trends, Pareto concentration, category breakdown, and pricing diagnostics (${currencyCode}).`}
        sourceType={sourceType}
        datasetLabel={datasetName}
        periodLabel={`${filtered.length.toLocaleString()} records`}
        actions={
          <div className="flex items-center gap-2">
            {hasChannel && channels.length > 1 && (
              <select
                aria-label="Filter by sales channel"
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md"
              >
                {channels.map((c) => (
                  <option key={c} value={c}>{c === 'All' ? 'All Channels' : c}</option>
                ))}
              </select>
            )}
            {hasRegion && regions.length > 1 && (
              <select
                aria-label="Filter by sales region"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md"
              >
                {regions.map((r) => (
                  <option key={r} value={r}>{r === 'All' ? 'All Regions' : r}</option>
                ))}
              </select>
            )}
          </div>
        }
      />

      {isUploadedMode && !hasProfit && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          Profit &amp; Margin columns are not present in this upload — revenue metrics are shown accurately, while gross profit and margin % honestly display <span className="font-semibold">Unavailable</span>.
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric
          label="Filtered Revenue"
          value={formatMoney(sa.totalRevenue, currencyCode, true)}
          context={isUploadedMode && normalized?.lineage.revenue ? `← ${normalized.lineage.revenue}` : `${filtered.length} transactions`}
        />
        <KpiMetric
          label="Gross Margin"
          value={hasProfit ? `${marginPct}%` : 'Unavailable'}
          context={hasProfit ? formatMoney(totalProfit, currencyCode, true) : 'Requires profit/cost col'}
        />
        <KpiMetric
          label="Top 20% Product Share"
          value={`${sa.top20RevenueShare}%`}
          context="Pareto concentration"
        />
        <KpiMetric
          label="Discount vs Margin (r)"
          value={hasDiscount && hasProfit ? String(sa.discountVsMarginCorr) : 'Unavailable'}
          context={hasDiscount ? `vs Units r = ${sa.discountVsUnitsCorr}` : 'Requires discount & cost cols'}
        />
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <Panel title="Monthly Revenue & MoM Growth %" subtitle="Seasonality and growth cadence" className="lg:col-span-7">
          {hasDate && sa.monthlyTrend.length > 0 ? (
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={sa.monthlyTrend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748B' }} tickLine={false} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#64748B' }} tickFormatter={(v) => `${currencySym}${Math.round(v / 1000)}k`} axisLine={false} tickLine={false} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: '#64748B' }} unit="%" axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                  <Bar yAxisId="left" dataKey="revenue" name={`Revenue (${currencySym})`} fill="#1D4ED8" radius={[3, 3, 0, 0]} />
                  <Line yAxisId="right" type="monotone" dataKey="momGrowthPct" name="MoM Growth %" stroke="#0F172A" strokeWidth={2} dot={{ r: 2 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-[280px] items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
              No mapped date column available for monthly trend aggregation.
            </div>
          )}
        </Panel>

        <Panel title={hasProfit ? 'Category Revenue & Profit' : 'Category Revenue'} className="lg:col-span-5">
          {hasCategory && sa.categories.length > 0 ? (
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sa.categories} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748B' }} tickFormatter={(v) => String(v).split(' ')[0]} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickFormatter={(v) => `${currencySym}${Math.round(v / 1000)}k`} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(val: any) => [formatMoney(Number(val), currencyCode, false), '']} contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                  <Bar dataKey="revenue" name="Revenue" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                  {hasProfit && <Bar dataKey="profit" name="Gross Profit" fill="#64748B" radius={[4, 4, 0, 0]} />}
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-[280px] items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
              Map a Category column to compare category revenue mix.
            </div>
          )}
        </Panel>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <Panel title="Product Pareto Ranking" subtitle="Cumulative revenue share across SKUs">
          <DataTable
            columns={['Product', 'Category', 'Units', `Revenue (${currencySym})`, 'Share %', 'Cumulative %']}
            rows={sa.products.slice(0, 12).map((p) => ({
              Product: p.product,
              Category: p.category,
              Units: p.units,
              [`Revenue (${currencySym})`]: Math.round(p.revenue),
              'Share %': p.sharePct,
              'Cumulative %': p.cumulativePct,
            }))}
          />
        </Panel>

        <Panel title="Salesperson Performance" subtitle="Revenue, orders, AOV, and average discount applied">
          {hasSalesperson ? (
            <DataTable
              columns={['Salesperson', 'Orders', `Revenue (${currencySym})`, `AOV (${currencySym})`, 'Avg Discount %']}
              rows={sa.salespeople.map((s) => ({
                Salesperson: s.name,
                Orders: s.orders,
                [`Revenue (${currencySym})`]: Math.round(s.revenue),
                [`AOV (${currencySym})`]: Math.round(s.avgOrderValue),
                'Avg Discount %': hasDiscount ? s.avgDiscountPct : 'N/A',
              }))}
            />
          ) : (
            <div className="flex h-[180px] items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 px-6 text-center text-xs text-slate-500">
              No salesperson / rep column mapped in the active dataset.
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
