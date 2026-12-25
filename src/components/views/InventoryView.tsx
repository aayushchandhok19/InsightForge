import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DataRow, DatasetSourceType } from '../../types/domain';
import { computeInventoryAnalytics, formatCurrency } from '../../lib/analytics';
import { DataTable, KpiMetric, PageHeader, Panel } from '../ui/Primitives';

interface InventoryViewProps {
  inventory: DataRow[];
  datasetName: string;
  sourceType: DatasetSourceType;
}

export function InventoryView({ inventory, datasetName, sourceType }: InventoryViewProps) {
  const [warehouse, setWarehouse] = useState('All');
  const [abcFilter, setAbcFilter] = useState('All');

  const warehouses = useMemo(() => ['All', ...new Set(inventory.map((r) => String(r.warehouse)))], [inventory]);
  const filtered = useMemo(
    () => inventory.filter((r) => warehouse === 'All' || String(r.warehouse) === warehouse),
    [inventory, warehouse]
  );

  const inv = useMemo(() => computeInventoryAnalytics(filtered), [filtered]);
  const rowsToDisplay = useMemo(
    () => inv.classified.filter((c) => abcFilter === 'All' || c.abc === abcFilter),
    [inv.classified, abcFilter]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory Analytics"
        subtitle="Turnover, DIO, stockout frequency, reorder-point gaps, ageing buckets, dead stock valuation, and ABC/XYZ segmentation."
        sourceType={sourceType}
        datasetLabel={datasetName}
        periodLabel={`${filtered.length} SKU-locations`}
        actions={
          <div className="flex items-center gap-2">
            <select
              aria-label="Filter by warehouse"
              value={warehouse}
              onChange={(e) => setWarehouse(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md"
            >
              {warehouses.map((w) => (
                <option key={w} value={w}>{w === 'All' ? 'All Warehouses' : w}</option>
              ))}
            </select>
            <select
              aria-label="Filter by ABC class"
              value={abcFilter}
              onChange={(e) => setAbcFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md"
            >
              <option value="All">All ABC Classes</option>
              <option value="A">Class A (Top 70% value)</option>
              <option value="B">Class B (Next 20% value)</option>
              <option value="C">Class C (Bottom 10% value)</option>
            </select>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric label="Closing Inventory Value" value={formatCurrency(inv.totalValue)} context={`${inv.totalSoldUnits.toLocaleString()} units sold`} />
        <KpiMetric label="Turnover & DIO" value={`${inv.avgTurnover}x`} context={`${inv.dio} days on hand`} />
        <KpiMetric label="Below Reorder Level" value={String(inv.belowReorderCount)} context={`${inv.totalStockoutEvents} stockout events`} />
        <KpiMetric label="Dead Stock (>90 Days)" value={formatCurrency(inv.deadStockValue)} context={`${inv.deadStockCount} items · ${inv.excessStockCount} excess`} />
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <Panel title="Inventory Ageing Buckets ($)" subtitle="Value grouped by days since last recorded sale" className="lg:col-span-6">
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={inv.ageing} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickFormatter={(v) => `$${Math.round(v / 1000)}k`} axisLine={false} tickLine={false} />
                <Tooltip formatter={(val: any) => [formatCurrency(Number(val)), 'Inventory Value']} contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                <Bar dataKey="value" fill="#1D4ED8" radius={[4, 4, 0, 0]} barSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="ABC × XYZ Distribution" subtitle="Consumption value (A/B/C) vs demand volatility CV (X/Y/Z)" className="lg:col-span-6">
          <div className="grid grid-cols-3 gap-3 text-center">
            {(['A', 'B', 'C'] as const).map((a) =>
              (['X', 'Y', 'Z'] as const).map((x) => {
                const key = `${a}${x}`;
                const count = inv.classified.filter((c) => c.matrix === key).length;
                const risk = key === 'AZ' || key === 'BZ';
                return (
                  <div
                    key={key}
                    className={`p-4 rounded-md border ${risk ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-200'}`}
                  >
                    <p className="text-xs font-semibold text-slate-600">{key}</p>
                    <p className="text-2xl font-display font-bold text-slate-900 tabular-nums mt-1">{count}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">{risk ? 'Volatile high-val' : 'SKUs'}</p>
                  </div>
                );
              })
            )}
          </div>
        </Panel>
      </div>

      <Panel title="SKU-Warehouse Classification Table" subtitle="Reorder risk, stockout count, and ABC/XYZ matrix tags">
        <DataTable
          columns={['SKU', 'Product', 'Warehouse', 'Closing', 'Reorder', 'Value ($)', 'Stockouts', 'Idle (d)', 'ABC/XYZ']}
          rows={rowsToDisplay.slice(0, 30).map((r) => ({
            SKU: r.sku,
            Product: r.product,
            Warehouse: r.warehouse,
            Closing: r.closingStock,
            Reorder: r.reorderLevel,
            'Value ($)': Math.round(r.inventoryValue),
            Stockouts: r.stockoutEvents,
            'Idle (d)': r.daysSinceLastSale,
            'ABC/XYZ': r.matrix,
          }))}
        />
      </Panel>
    </div>
  );
}
