import { useMemo, useState } from 'react';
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
import { RotateCcw } from 'lucide-react';
import type { DatasetSourceType, NavRoute, ScenarioInputs, UnifiedDemoData } from '../../types/domain';
import {
  computeExecutiveKPIs,
  computeHRAnalytics,
  computeInventoryAnalytics,
  runScenarioSimulation,
} from '../../lib/analytics';
import { formatMoney, type DetectedCurrency, type NormalizedDatasetResult } from '../../lib/columnMapper';
import { MissingDomainColumnsCard } from '../MissingDomainColumnsCard';
import { DataTable, IntegrityBanner, PageHeader, Panel } from '../ui/Primitives';

const DEFAULT_SCENARIO: ScenarioInputs = {
  priceChangePct: 3,
  inventoryHoldingCostReductionPct: 10,
  deliveryTimeReductionDays: 1.5,
  customerRetentionImprovementPts: 3,
  absenteeismReductionPts: 1.5,
  returnRateReductionPts: 1.2,
  procurementQtyChangePct: -4,
};

export function ScenarioSimulatorView({
  demo,
  datasetName,
  sourceType,
  isUploadedMode = false,
  normalized = null,
  rawColumns = [],
  onOpenMapper,
  onUseDemo,
  onNavigate,
}: {
  demo: UnifiedDemoData;
  datasetName: string;
  sourceType: DatasetSourceType;
  isUploadedMode?: boolean;
  normalized?: NormalizedDatasetResult | null;
  rawColumns?: string[];
  onOpenMapper?: () => void;
  onUseDemo?: () => void;
  onNavigate?: (r: NavRoute) => void;
}) {
  const [inputs, setInputs] = useState<ScenarioInputs>(DEFAULT_SCENARIO);

  const currencyCode: DetectedCurrency = isUploadedMode && normalized ? normalized.currency.code : 'USD';
  const currencySym = isUploadedMode && normalized ? normalized.currency.symbol : '$';
  const hasRevenue = !isUploadedMode || Boolean(normalized?.availableRoles.has('revenue'));

  const scopedDemo = useMemo(
    () =>
      isUploadedMode && normalized
        ? { sales: normalized.rows, inventory: [], supplyChain: [], customers: [], hr: [], operations: [] }
        : demo,
    [isUploadedMode, normalized, demo]
  );

  const baseline = useMemo(() => computeExecutiveKPIs(scopedDemo), [scopedDemo]);
  const inv = useMemo(() => computeInventoryAnalytics(scopedDemo.inventory), [scopedDemo.inventory]);
  const hr = useMemo(() => computeHRAnalytics(scopedDemo.hr), [scopedDemo.hr]);

  const comparison = useMemo(
    () => runScenarioSimulation(baseline, inv.totalValue, hr.totalMonthlyPayroll, inputs),
    [baseline, inv.totalValue, hr.totalMonthlyPayroll, inputs]
  );

  const financialChart = comparison
    .filter((c) => c.unit === '$')
    .map((c) => ({
      name: c.metric.replace('Projected ', '').replace('Est. Annual ', '').replace('Annual ', ''),
      Baseline: Math.round(c.baseline),
      Scenario: Math.round(c.scenario),
    }));

  const setField = (key: keyof ScenarioInputs, val: number) => setInputs((p) => ({ ...p, [key]: val }));

  if (isUploadedMode && !hasRevenue) {
    return (
      <div className="space-y-6">
        <PageHeader title="Business Scenario Simulator" subtitle="Requires a mapped revenue column." sourceType={sourceType} datasetLabel={datasetName} />
        <MissingDomainColumnsCard
          domainTitle="Scenario Simulator"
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
        title="Business Scenario Simulator"
        subtitle="Test hypothetical operational adjustments against the active dataset baseline. Outputs represent modeled sensitivity projections, never achieved results."
        sourceType={sourceType}
        datasetLabel={datasetName}
        periodLabel="Hypothetical What-If Model"
        actions={
          <button
            onClick={() => setInputs(DEFAULT_SCENARIO)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Preset
          </button>
        }
      />

      <IntegrityBanner message="HYPOTHETICAL SIMULATION NOTICE: Every projected scenario figure below is computed from explicit elasticity and carrying-cost assumptions applied to your current baseline. Do not report scenario outputs as realized financial performance." />

      <div className="grid lg:grid-cols-12 gap-5">
        <Panel title="Scenario Assumptions" subtitle="Adjust levers to calculate expected impact" className="lg:col-span-5">
          <div className="space-y-4">
            {[
              { key: 'priceChangePct', label: 'Selling Price Adjustment', min: -15, max: 20, step: 1, unit: '%' },
              { key: 'inventoryHoldingCostReductionPct', label: 'Inventory Holding Cost Reduction', min: 0, max: 35, step: 1, unit: '%' },
              { key: 'deliveryTimeReductionDays', label: 'Delivery Cycle Reduction', min: -2, max: 5, step: 0.5, unit: ' days' },
              { key: 'customerRetentionImprovementPts', label: 'Customer Retention Change', min: -5, max: 12, step: 0.5, unit: ' pts' },
              { key: 'absenteeismReductionPts', label: 'Absenteeism Reduction', min: 0, max: 5, step: 0.5, unit: ' pts' },
              { key: 'returnRateReductionPts', label: 'Product Return Rate Reduction', min: 0, max: 4, step: 0.2, unit: ' pts' },
              { key: 'procurementQtyChangePct', label: 'Procurement Order Qty Adjustment', min: -25, max: 25, step: 1, unit: '%' },
            ].map((s) => {
              const val = inputs[s.key as keyof ScenarioInputs];
              return (
                <div key={s.key}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <label htmlFor={`scen-${s.key}`} className="font-medium text-slate-700">
                      {s.label}
                    </label>
                    <span className="font-mono font-semibold text-blue-700 tabular-nums">
                      {val > 0 ? `+${val}` : val}
                      {s.unit}
                    </span>
                  </div>
                  <input
                    id={`scen-${s.key}`}
                    type="range"
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    value={val}
                    onChange={(e) => setField(s.key as keyof ScenarioInputs, Number(e.target.value))}
                    className="w-full accent-blue-700"
                  />
                </div>
              );
            })}
          </div>
        </Panel>

        <Panel title={`Baseline vs Hypothetical Scenario (${currencySym})`} subtitle="Illustrative financial sensitivity comparison" className="lg:col-span-7">
          <div className="h-[340px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={financialChart} margin={{ top: 10, right: 12, left: 0, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748B' }} angle={-10} textAnchor="end" interval={0} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickFormatter={(v) => `${currencySym}${Math.round(v / 1000)}k`} axisLine={false} tickLine={false} />
                <Tooltip formatter={(val: any) => [formatMoney(Number(val), currencyCode, true), '']} contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Baseline" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Scenario" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <Panel title="Calculated Delta Table (Hypothetical Projection)" subtitle="Includes exact assumptions and basis per metric">
        <DataTable
          columns={['Metric', 'Baseline', 'Scenario (Est.)', 'Abs Delta', 'Delta %', 'Direction', 'Model Assumption']}
          rows={comparison.map((c) => ({
            Metric: c.metric,
            Baseline: c.unit === '$' ? formatMoney(c.baseline, currencyCode, true) : `${c.baseline}%`,
            'Scenario (Est.)': c.unit === '$' ? formatMoney(c.scenario, currencyCode, true) : `${c.scenario}%`,
            'Abs Delta': c.unit === '$' ? `${c.delta >= 0 ? '+' : ''}${formatMoney(c.delta, currencyCode, true)}` : `${c.delta >= 0 ? '+' : ''}${c.delta}%`,
            'Delta %': `${c.deltaPct >= 0 ? '+' : ''}${c.deltaPct}%`,
            Direction: c.direction === 'favorable' ? 'Favorable' : c.direction === 'unfavorable' ? 'Unfavorable' : 'Unchanged',
            'Model Assumption': c.basis,
          }))}
        />
      </Panel>
    </div>
  );
}
