import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DataRow, DatasetSourceType, NavRoute, UnifiedDemoData } from '../../types/domain';
import {
  computeExecutiveKPIs,
  computeInventoryAnalytics,
  computeSalesAnalytics,
  computeSupplyChainAnalytics,
  formatCurrency,
} from '../../lib/analytics';
import { formatMoney, type DetectedCurrency, type NormalizedDatasetResult } from '../../lib/columnMapper';
import { IntegrityBanner, KpiMetric, PageHeader, Panel } from '../ui/Primitives';

interface ExecutiveOverviewProps {
  demo: UnifiedDemoData;
  datasetName: string;
  sourceType: DatasetSourceType;
  isUploadedMode?: boolean;
  normalized?: NormalizedDatasetResult | null;
  onOpenMapper?: () => void;
  onNavigate: (r: NavRoute) => void;
}

export function ExecutiveOverview({
  demo,
  datasetName,
  sourceType,
  isUploadedMode = false,
  normalized = null,
  onOpenMapper,
  onNavigate,
}: ExecutiveOverviewProps) {
  const [regionFilter, setRegionFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [periodFilter, setPeriodFilter] = useState<'all' | 'last12' | 'last6'>('all');

  const baseSales: DataRow[] = isUploadedMode && normalized ? normalized.rows : demo.sales;
  const currencyCode: DetectedCurrency = isUploadedMode && normalized ? normalized.currency.code : 'USD';
  const currencySym = isUploadedMode && normalized ? normalized.currency.symbol : '$';
  const hasRevenue = !isUploadedMode || Boolean(normalized?.availableRoles.has('revenue'));
  const hasProfit = !isUploadedMode || Boolean(normalized?.hasProfitBasis);
  const hasRegion = !isUploadedMode || Boolean(normalized?.availableRoles.has('region'));
  const hasCategory = !isUploadedMode || Boolean(normalized?.availableRoles.has('category'));
  const hasReturns = !isUploadedMode || Boolean(normalized?.availableRoles.has('returns'));
  const hasDate = !isUploadedMode || Boolean(normalized?.availableRoles.has('order_date'));

  const regions = useMemo(
    () => (hasRegion ? ['All', ...new Set(baseSales.map((r) => String(r.region || '')).filter(Boolean))] : ['All']),
    [baseSales, hasRegion]
  );
  const categories = useMemo(
    () => (hasCategory ? ['All', ...new Set(baseSales.map((r) => String(r.category || '')).filter(Boolean))] : ['All']),
    [baseSales, hasCategory]
  );

  const filteredSales = useMemo(() => {
    const monthsSorted = hasDate ? [...new Set(baseSales.map((r) => String(r.month || '')).filter(Boolean))].sort() : [];
    const allowedMonths =
      periodFilter === 'last6' && monthsSorted.length >= 6
        ? new Set(monthsSorted.slice(-6))
        : periodFilter === 'last12' && monthsSorted.length >= 12
          ? new Set(monthsSorted.slice(-12))
          : null;

    return baseSales.filter((r) => {
      if (hasRegion && regionFilter !== 'All' && String(r.region) !== regionFilter) return false;
      if (hasCategory && categoryFilter !== 'All' && String(r.category) !== categoryFilter) return false;
      if (allowedMonths && !allowedMonths.has(String(r.month))) return false;
      return true;
    });
  }, [baseSales, hasDate, hasRegion, hasCategory, periodFilter, regionFilter, categoryFilter]);

  const filteredDemo = useMemo(() => {
    if (isUploadedMode) {
      return {
        sales: filteredSales,
        inventory: [],
        supplyChain: [],
        customers: [],
        hr: [],
        operations: [],
      };
    }
    const inventory = demo.inventory.filter((r) => {
      if (categoryFilter !== 'All' && String(r.category) !== categoryFilter) return false;
      if (regionFilter !== 'All' && !String(r.warehouse).toLowerCase().includes(regionFilter.toLowerCase())) return false;
      return true;
    });
    const supplyChain = demo.supplyChain.filter((r) => {
      if (categoryFilter !== 'All' && String(r.category) !== categoryFilter) return false;
      if (regionFilter !== 'All' && !String(r.warehouse).toLowerCase().includes(regionFilter.toLowerCase())) return false;
      return true;
    });
    const customers = demo.customers.filter((r) => (regionFilter !== 'All' ? String(r.region) === regionFilter : true));

    return {
      sales: filteredSales,
      inventory: inventory.length > 0 ? inventory : demo.inventory,
      supplyChain: supplyChain.length > 0 ? supplyChain : demo.supplyChain,
      customers: customers.length > 0 ? customers : demo.customers,
      hr: demo.hr,
      operations: demo.operations,
    };
  }, [demo, isUploadedMode, filteredSales, categoryFilter, regionFilter]);

  const kpis = useMemo(() => computeExecutiveKPIs(filteredDemo), [filteredDemo]);
  const salesAn = useMemo(() => computeSalesAnalytics(filteredSales), [filteredSales]);
  const invAn = useMemo(() => computeInventoryAnalytics(filteredDemo.inventory), [filteredDemo.inventory]);
  const scAn = useMemo(() => computeSupplyChainAnalytics(filteredDemo.supplyChain), [filteredDemo.supplyChain]);

  const periodLabel = useMemo(() => {
    if (isUploadedMode && normalized) {
      return periodFilter === 'last6'
        ? 'Last 6 Months'
        : periodFilter === 'last12'
          ? 'Last 12 Months'
          : normalized.dateRange.label;
    }
    return periodFilter === 'last6' ? 'Last 6 Months' : periodFilter === 'last12' ? 'Last 12 Months' : 'Jul 2025 – Dec 2026 (18M)';
  }, [isUploadedMode, normalized, periodFilter]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Executive Business Dashboard"
        subtitle={
          isUploadedMode
            ? `KPIs computed directly from your uploaded dataset (${currencyCode}). Missing optional columns honestly display Unavailable.`
            : 'Consolidated operational KPIs calculated live from the active dataset across sales, inventory, supply chain, customer retention, HR, and fulfillment.'
        }
        sourceType={sourceType}
        datasetLabel={datasetName}
        periodLabel={periodLabel}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {hasDate && (
              <select
                aria-label="Filter reporting period"
                value={periodFilter}
                onChange={(e) => setPeriodFilter(e.target.value as 'all' | 'last12' | 'last6')}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
              >
                <option value="all">Full Period</option>
                <option value="last12">Last 12 Months</option>
                <option value="last6">Last 6 Months</option>
              </select>
            )}
            {hasRegion && regions.length > 1 && (
              <select
                aria-label="Filter by region"
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
              >
                {regions.map((r) => (
                  <option key={r} value={r}>
                    {r === 'All' ? 'All Regions' : r}
                  </option>
                ))}
              </select>
            )}
            {hasCategory && categories.length > 1 && (
              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c === 'All' ? 'All Categories' : c}
                  </option>
                ))}
              </select>
            )}
            {onOpenMapper && (
              <button
                type="button"
                onClick={onOpenMapper}
                className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors"
              >
                {isUploadedMode ? 'Edit Column Mapping' : 'Upload / Switch Data'}
              </button>
            )}
          </div>
        }
      />

      {sourceType === 'synthetic_demo' ? (
        <IntegrityBanner message="You are viewing the clearly labeled InsightForge Synthetic Demonstration Suite. Click 'Upload / Switch Data' above or visit Data Lab to make your own CSV/TSV/XLSX file the active dataset across all views." />
      ) : (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-900">
          <span className="font-semibold">Active Uploaded Data:</span> {datasetName} ({filteredSales.length.toLocaleString()} rows · {currencyCode}).{' '}
          {normalized?.profitBasisNote}
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
        <KpiMetric
          label="Total Sales Revenue"
          value={hasRevenue ? formatMoney(kpis.totalSales, currencyCode, true) : 'Unavailable'}
          context={
            hasRevenue
              ? `${kpis.totalOrders.toLocaleString()} records${isUploadedMode && normalized?.lineage.revenue ? ` · ${normalized.lineage.revenue}` : ''}`
              : 'Map Revenue column'
          }
        />
        <KpiMetric
          label="Average Order Value"
          value={hasRevenue ? formatMoney(kpis.avgOrderValue, currencyCode, false) : 'Unavailable'}
          context={hasRevenue ? 'Revenue / Records' : 'Requires Revenue column'}
        />
        <KpiMetric
          label="Gross Profit"
          value={hasProfit ? formatMoney(kpis.grossProfit, currencyCode, true) : 'Unavailable'}
          context={hasProfit ? (isUploadedMode ? 'From mapped profit/cost' : 'Where unit cost exists') : 'Missing cost / profit column'}
          trend={
            hasProfit
              ? { text: `${kpis.grossMarginPct}% margin`, tone: kpis.grossMarginPct >= 35 ? 'positive' : 'neutral' }
              : undefined
          }
        />
        <KpiMetric
          label="Product Return Rate"
          value={hasReturns ? `${kpis.returnRatePct}%` : 'Unavailable'}
          context={hasReturns ? 'Returned / Total records' : 'Missing returns column'}
          trend={
            hasReturns
              ? { text: kpis.returnRatePct > 6 ? 'Watch' : 'Nominal', tone: kpis.returnRatePct > 6 ? 'negative' : 'positive' }
              : undefined
          }
        />
        <KpiMetric
          label="Inventory Turnover"
          value={isUploadedMode ? 'Unavailable' : `${kpis.inventoryTurnover}x`}
          context={isUploadedMode ? 'Requires inventory table' : `DIO: ${invAn.dio} days`}
        />
        <KpiMetric
          label="Stockout Rate"
          value={isUploadedMode ? 'Unavailable' : `${kpis.stockoutRatePct}%`}
          context={isUploadedMode ? 'Requires stockout_events' : `${invAn.belowReorderCount} SKUs below reorder`}
          trend={
            !isUploadedMode
              ? { text: kpis.stockoutRatePct > 25 ? 'Elevated' : 'Controlled', tone: kpis.stockoutRatePct > 25 ? 'negative' : 'positive' }
              : undefined
          }
        />
        <KpiMetric
          label="Customer Retention"
          value={isUploadedMode ? 'Unavailable' : `${kpis.customerRetentionPct}%`}
          context={isUploadedMode ? 'Requires customer churn table' : 'Active within 115 days'}
        />
        <KpiMetric
          label="On-Time Delivery"
          value={isUploadedMode ? 'Unavailable' : `${kpis.onTimeDeliveryPct}%`}
          context={isUploadedMode ? 'Requires PO / delivery table' : `Avg lead: ${scAn.avgLeadTime}d`}
          trend={
            !isUploadedMode
              ? { text: kpis.onTimeDeliveryPct >= 80 ? 'On target' : 'Below SLA', tone: kpis.onTimeDeliveryPct >= 80 ? 'positive' : 'negative' }
              : undefined
          }
        />
      </div>

      {/* Charts Row 1 */}
      <div className="grid lg:grid-cols-12 gap-5">
        <Panel
          title={hasProfit ? 'Revenue & Gross Profit Trend' : 'Revenue Trend Over Time'}
          subtitle={hasDate && hasRevenue ? 'Monthly totals across filtered dimensions' : 'Requires mapped date and revenue columns'}
          className="lg:col-span-8"
          right={
            <button onClick={() => onNavigate('sales')} className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap">
              Open Sales Analytics
            </button>
          }
        >
          {hasDate && hasRevenue && salesAn.monthlyTrend.length > 0 ? (
            <div className="h-[290px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={salesAn.monthlyTrend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1D4ED8" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#1D4ED8" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={{ stroke: '#CBD5E1' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} tickFormatter={(v) => `${currencySym}${Math.round(v / 1000)}k`} />
                  <Tooltip
                    formatter={(val: any) => [formatMoney(Number(val), currencyCode, false), '']}
                    contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }}
                  />
                  <Area type="monotone" dataKey="revenue" name="Revenue" stroke="#1D4ED8" strokeWidth={2} fill="url(#revGrad)" />
                  {hasProfit && (
                    <Area type="monotone" dataKey="grossProfit" name="Gross Profit" stroke="#0F172A" strokeWidth={1.75} fillOpacity={0} />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-[290px] items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 px-6 text-center text-xs text-slate-500">
              Time-series chart requires both a mapped date column and a numeric revenue column. Open Universal Data Analyzer to chart arbitrary columns.
            </div>
          )}
        </Panel>

        <Panel
          title={hasRegion ? 'Revenue by Region' : 'Top Categories / Products'}
          subtitle={hasRevenue ? 'Filtered contribution' : 'Requires revenue column'}
          className="lg:col-span-4"
        >
          {hasRevenue && (hasRegion ? salesAn.regions.length > 0 : salesAn.products.length > 0) ? (
            <div className="h-[290px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={hasRegion ? salesAn.regions : salesAn.products.slice(0, 6).map((p) => ({ name: p.product.slice(0, 12), revenue: p.revenue, profit: p.profit }))}
                  layout="vertical"
                  margin={{ top: 8, right: 16, left: 8, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} tickFormatter={(v) => `${currencySym}${Math.round(v / 1000)}k`} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: '#334155' }} width={72} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(val: any) => [formatMoney(Number(val), currencyCode, false), '']} contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                  <Bar dataKey="revenue" name="Revenue" fill="#1D4ED8" radius={[0, 4, 4, 0]} barSize={20} />
                  {hasProfit && <Bar dataKey="profit" name="Gross Profit" fill="#94A3B8" radius={[0, 4, 4, 0]} barSize={12} />}
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-[290px] items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 px-6 text-center text-xs text-slate-500">
              Map a Region or Product column alongside Revenue to render breakdown bars.
            </div>
          )}
        </Panel>
      </div>

      {/* Charts Row 2 */}
      {!isUploadedMode ? (
        <div className="grid lg:grid-cols-12 gap-5">
          <Panel
            title="Supplier On-Time Delivery Performance"
            subtitle="Percentage of POs received on or before promised date"
            className="lg:col-span-6"
            right={
              <button onClick={() => onNavigate('supply-chain')} className="text-xs font-medium text-blue-700 hover:underline">
                Supply Chain
              </button>
            }
          >
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={scAn.suppliers.map((s) => ({ name: s.supplier.split(' ')[0], otd: s.onTimePct }))} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} unit="%" axisLine={false} tickLine={false} />
                  <Tooltip formatter={(val: any) => [`${val}%`, 'On-Time %']} contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                  <Bar dataKey="otd" fill="#0F172A" radius={[4, 4, 0, 0]} barSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel
            title="Workforce & Operations Snapshot"
            subtitle="Non-filtered enterprise baseline"
            className="lg:col-span-6"
            right={
              <button onClick={() => onNavigate('operations')} className="text-xs font-medium text-blue-700 hover:underline">
                Operations
              </button>
            }
          >
            <div className="grid grid-cols-2 gap-4 mb-4">
              <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200">
                <p className="text-xs text-slate-500">Employee Turnover</p>
                <p className="text-xl font-display font-bold text-slate-900 tabular-nums mt-1">{kpis.employeeTurnoverPct}%</p>
              </div>
              <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200">
                <p className="text-xs text-slate-500">Operating Cost / Unit</p>
                <p className="text-xl font-display font-bold text-slate-900 tabular-nums mt-1">${kpis.avgOperatingCostPerUnit}</p>
              </div>
            </div>
            <div className="space-y-2.5 text-xs text-slate-600">
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span>Dead stock (&gt;90 days without sale)</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">{formatCurrency(invAn.deadStockValue)}</span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span>Top 20% product revenue concentration</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">{salesAn.top20RevenueShare}%</span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span>Discount vs. gross margin correlation (r)</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">{salesAn.discountVsMarginCorr}</span>
              </div>
            </div>
          </Panel>
        </div>
      ) : (
        <Panel
          title="Uploaded Schema Lineage & Diagnostics"
          subtitle="Exact source columns used to compute executive KPIs"
          right={
            <button onClick={() => onNavigate('universal-analyzer')} className="text-xs font-medium text-blue-700 hover:underline">
              Open Universal Analyzer
            </button>
          }
        >
          <div className="grid sm:grid-cols-3 gap-4 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <p className="font-semibold text-slate-700">Revenue Source</p>
              <p className="mt-1 font-mono text-slate-900">{normalized?.lineage.revenue || 'Not mapped'}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <p className="font-semibold text-slate-700">Profit / Cost Basis</p>
              <p className="mt-1 text-slate-900">{normalized?.profitBasisNote || 'Not available'}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <p className="font-semibold text-slate-700">Format Issues Detected</p>
              <p className="mt-1 font-mono text-slate-900">
                {normalized?.invalidDateCount ?? 0} invalid dates · {normalized?.invalidNumericCount ?? 0} non-numeric entries
              </p>
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}
