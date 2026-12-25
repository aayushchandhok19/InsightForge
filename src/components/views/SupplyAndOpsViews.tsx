import { useMemo } from 'react';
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
import type { DataRow, DatasetSourceType } from '../../types/domain';
import { computeOperationsAnalytics, computeSupplyChainAnalytics, formatCurrency } from '../../lib/analytics';
import { DataTable, KpiMetric, PageHeader, Panel } from '../ui/Primitives';

export function SupplyChainView({
  supplyChain,
  datasetName,
  sourceType,
}: {
  supplyChain: DataRow[];
  datasetName: string;
  sourceType: DatasetSourceType;
}) {
  const sc = useMemo(() => computeSupplyChainAnalytics(supplyChain), [supplyChain]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Supply Chain & Procurement Analytics"
        subtitle="Supplier OTIF performance, purchase order spend, defect rates, lead-time variance, carrier reliability, and order-cycle stage timing."
        sourceType={sourceType}
        datasetLabel={datasetName}
        periodLabel={`${sc.totalPOs} purchase orders`}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric label="On-Time Delivery Rate" value={`${sc.onTimePct}%`} context="Promised vs actual" />
        <KpiMetric label="Procurement Spend" value={formatCurrency(sc.totalCost)} context={`${sc.totalPOs} POs`} />
        <KpiMetric label="Average Lead Time" value={`${sc.avgLeadTime} days`} context="Actual receipt duration" />
        <KpiMetric label="Supplier Defect Rate" value={`${sc.defectRatePct}%`} context="Defective / Ordered qty" />
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <Panel title="Supplier On-Time % vs Defect Rate %" className="lg:col-span-7">
          <div className="h-[270px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={sc.suppliers.map((s) => ({ name: s.supplier.split(' ')[0], otd: s.onTimePct, defect: s.defectRatePct }))} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} />
                <YAxis yAxisId="left" domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="right" orientation="right" unit="%" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                <Bar yAxisId="left" dataKey="otd" name="On-Time %" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="defect" name="Defect %" stroke="#DC2626" strokeWidth={2} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Order Cycle Time Breakdown" subtitle="Average hours per fulfillment stage" className="lg:col-span-5">
          <div className="h-[270px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sc.stageBreakdown} layout="vertical" margin={{ top: 12, right: 20, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis type="number" unit="h" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="stage" width={100} tick={{ fontSize: 11, fill: '#334155' }} axisLine={false} tickLine={false} />
                <Tooltip formatter={(val: any) => [`${val} hrs`, 'Avg Duration']} contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                <Bar dataKey="avgHours" fill="#0F172A" radius={[0, 4, 4, 0]} barSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <Panel title="Supplier Performance Scorecard" className="lg:col-span-8">
          <DataTable
            columns={['Supplier', 'POs', 'Spend ($)', 'On-Time %', 'Fill %', 'Defect %', 'Lead (d)', 'Delay (d)']}
            rows={sc.suppliers.map((s) => ({
              Supplier: s.supplier,
              POs: s.pos,
              'Spend ($)': Math.round(s.procurementCost),
              'On-Time %': s.onTimePct,
              'Fill %': s.fillRatePct,
              'Defect %': s.defectRatePct,
              'Lead (d)': s.avgLeadTime,
              'Delay (d)': s.avgDelay,
            }))}
          />
        </Panel>
        <Panel title="Carrier Performance" className="lg:col-span-4">
          <DataTable
            columns={['Carrier', 'Shipments', 'On-Time %', 'Avg Delay (d)']}
            rows={sc.carriers.map((c) => ({
              Carrier: c.carrier,
              Shipments: c.shipments,
              'On-Time %': c.onTimePct,
              'Avg Delay (d)': c.avgDelay,
            }))}
          />
        </Panel>
      </div>
    </div>
  );
}

export function OperationsView({
  operations,
  datasetName,
  sourceType,
}: {
  operations: DataRow[];
  datasetName: string;
  sourceType: DatasetSourceType;
}) {
  const ops = useMemo(() => computeOperationsAnalytics(operations), [operations]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operations Analytics"
        subtitle="Production attainment vs target, capacity utilization, waste and defect rates, cost per unit, cycle durations, and bottleneck frequency."
        sourceType={sourceType}
        datasetLabel={datasetName}
        periodLabel={`${operations.length} facility-month records`}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric label="Target Attainment" value={`${ops.attainmentPct}%`} context={`${ops.totalActual.toLocaleString()} / ${ops.totalTarget.toLocaleString()} units`} />
        <KpiMetric label="Capacity Utilization" value={`${ops.avgUtilizationPct}%`} context="Actual / Capacity" />
        <KpiMetric label="Waste Rate" value={`${ops.wasteRatePct}%`} context={`Defects: ${ops.defectRatePct}%`} />
        <KpiMetric label="Operating Cost / Unit" value={`$${ops.costPerUnit}`} context={`Process avg: ${ops.avgProcessingHrs}h`} />
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <Panel title="Actual vs Target Output Trend" subtitle="Aggregate monthly throughput" className="lg:col-span-7">
          <div className="h-[270px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={ops.monthlyTrend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748B' }} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                <Bar dataKey="actual" name="Actual Units" fill="#1D4ED8" radius={[3, 3, 0, 0]} />
                <Line type="monotone" dataKey="target" name="Target Units" stroke="#0F172A" strokeWidth={2} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Bottleneck Stage Frequency" subtitle="Occurrences logged across facility-months" className="lg:col-span-5">
          <div className="h-[270px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ops.bottlenecks} layout="vertical" margin={{ top: 8, right: 16, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="stage" width={108} tick={{ fontSize: 11, fill: '#334155' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                <Bar dataKey="occurrences" name="Logged Events" fill="#D97706" radius={[0, 4, 4, 0]} barSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <Panel title="Facility Efficiency Comparison">
        <DataTable
          columns={['Facility', 'Attainment %', 'Utilization %', 'Waste %', 'Defect %', 'Cost / Unit ($)', 'Process (h)', 'Cycle (h)']}
          rows={ops.facilities.map((f) => ({
            Facility: f.facility,
            'Attainment %': f.attainmentPct,
            'Utilization %': f.utilizationPct,
            'Waste %': f.wasteRatePct,
            'Defect %': f.defectRatePct,
            'Cost / Unit ($)': f.costPerUnit,
            'Process (h)': f.avgProcessingHrs,
            'Cycle (h)': f.avgDeliveryCycleHrs,
          }))}
        />
      </Panel>
    </div>
  );
}
