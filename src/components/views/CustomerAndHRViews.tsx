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
import { Eye, EyeOff } from 'lucide-react';
import type { DataRow, DatasetSourceType } from '../../types/domain';
import {
  computeCustomerAnalytics,
  computeHRAnalytics,
  formatCurrency,
  maskPII,
} from '../../lib/analytics';
import { DataTable, IntegrityBanner, KpiMetric, PageHeader, Panel } from '../ui/Primitives';

export function CustomerView({
  customers,
  sales,
  datasetName,
  sourceType,
  defaultMaskPII,
}: {
  customers: DataRow[];
  sales: DataRow[];
  datasetName: string;
  sourceType: DatasetSourceType;
  defaultMaskPII: boolean;
}) {
  const [mask, setMask] = useState(defaultMaskPII);
  const cu = useMemo(() => computeCustomerAnalytics(customers, sales), [customers, sales]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer Analytics"
        subtitle="Retention rate, repeat purchasing, churn indicators, complaints & returns, RFM behavioral segmentation, and signup cohort retention."
        sourceType={sourceType}
        datasetLabel={datasetName}
        periodLabel={`${cu.total} accounts`}
        actions={
          <button
            onClick={() => setMask((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
          >
            {mask ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {mask ? 'PII Masked' : 'Show Full IDs'}
          </button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric label="Active Retention Rate" value={`${cu.retentionPct}%`} context={`${cu.total - cu.churned} active accounts`} />
        <KpiMetric label="Repeat Purchase Rate" value={`${cu.repeatRatePct}%`} context={`${cu.returning} returning · ${cu.newOnly} single`} />
        <KpiMetric label="Avg Historical CLV" value={formatCurrency(cu.avgCLV)} context="Cumulative spend / account" />
        <KpiMetric label="Complaints & Returns" value={`${cu.totalComplaints} / ${cu.totalReturns}`} context="Logged across period" />
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <Panel title="RFM Segment Revenue ($)" subtitle="Recency, Frequency & Monetary quartile groups" className="lg:col-span-6">
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cu.rfmSegments} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="segment" tick={{ fontSize: 10, fill: '#64748B' }} tickFormatter={(v) => String(v).split(' ')[0]} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickFormatter={(v) => `$${Math.round(v / 1000)}k`} axisLine={false} tickLine={false} />
                <Tooltip formatter={(val: any) => [formatCurrency(Number(val)), 'Revenue']} contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                <Bar dataKey="revenue" fill="#1D4ED8" radius={[4, 4, 0, 0]} barSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Signup Cohort Order Depth (%)" subtitle="% of each quarterly cohort reaching 1, 2, 3, and 4+ orders" className="lg:col-span-6">
          <DataTable
            columns={['Cohort', 'Customers', '1+ Order %', '2+ Orders %', '3+ Orders %', '4+ Orders %']}
            rows={cu.cohorts.map((c) => ({
              Cohort: c.cohort,
              Customers: c.customers,
              '1+ Order %': c.o1Pct,
              '2+ Orders %': c.o2Pct,
              '3+ Orders %': c.o3Pct,
              '4+ Orders %': c.o4PlusPct,
            }))}
          />
        </Panel>
      </div>

      <Panel title="Customer RFM Accounts Table" subtitle="Personally identifiable fields protected when PII masking is enabled">
        <DataTable
          columns={['Customer ID', 'Account', 'Email', 'Region', 'Tier', 'Orders', 'Spent ($)', 'Recency (d)', 'RFM', 'Segment']}
          rows={cu.rfmCustomers.slice(0, 25).map((r) => ({
            'Customer ID': maskPII(r.customerId, mask),
            Account: maskPII(r.customerName, mask),
            Email: maskPII(r.email, mask),
            Region: r.region,
            Tier: r.tier,
            Orders: r.orders,
            'Spent ($)': Math.round(r.spent),
            'Recency (d)': r.recencyDays,
            RFM: r.rfmScore,
            Segment: r.rfmSegment,
          }))}
        />
      </Panel>
    </div>
  );
}

export function HRView({
  hr,
  datasetName,
  sourceType,
}: {
  hr: DataRow[];
  datasetName: string;
  sourceType: DatasetSourceType;
}) {
  const an = useMemo(() => computeHRAnalytics(hr), [hr]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="HR & Workforce Analytics"
        subtitle="Department-level headcount, turnover, absenteeism, recruitment time to hire, training hours, and operational output index."
        sourceType={sourceType}
        datasetLabel={datasetName}
        periodLabel={`${an.totalHeadcount} workforce records`}
      />

      <IntegrityBanner message="Responsible Analytics Policy: InsightForge evaluates workforce metrics strictly at aggregate department and role-level granularity. Sensitive personal attributes and discriminatory individual rankings are excluded." />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric label="Active Headcount" value={String(an.activeCount)} context={`${an.exitedCount} historical exits`} />
        <KpiMetric label="Turnover Rate" value={`${an.turnoverPct}%`} context={`Absent vs Exit r = ${an.absentVsTurnoverCorr}`} />
        <KpiMetric label="Avg Absent Days (YTD)" value={String(an.avgAbsentDays)} context={`Time to hire: ${an.avgTimeToHire}d`} />
        <KpiMetric label="Avg Training Hours" value={`${an.avgTrainingHrs}h`} context={`Training vs Output r = ${an.trainingVsOutputCorr}`} />
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <Panel title="Department Turnover Rate (%)" className="lg:col-span-6">
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={an.departments} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="department" tick={{ fontSize: 10, fill: '#64748B' }} tickFormatter={(v) => String(v).split(' ')[0]} tickLine={false} />
                <YAxis unit="%" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                <Bar dataKey="turnoverPct" name="Turnover %" fill="#DC2626" radius={[4, 4, 0, 0]} barSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Avg Training Hours vs Output Index" className="lg:col-span-6">
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={an.departments} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="department" tick={{ fontSize: 10, fill: '#64748B' }} tickFormatter={(v) => String(v).split(' ')[0]} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                <Bar dataKey="avgTrainingHours" name="Training (hrs)" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="avgOutputIndex" name="Output Index" fill="#0F172A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <Panel title="Department Workforce Summary">
        <DataTable
          columns={['Department', 'Headcount', 'Exited', 'Turnover %', 'Avg Absent (d)', 'Training (h)', 'Output Index', 'Time to Hire (d)']}
          rows={an.departments.map((d) => ({
            Department: d.department,
            Headcount: d.headcount,
            Exited: d.exited,
            'Turnover %': d.turnoverPct,
            'Avg Absent (d)': d.avgAbsentDays,
            'Training (h)': d.avgTrainingHours,
            'Output Index': d.avgOutputIndex,
            'Time to Hire (d)': d.avgTimeToHire,
          }))}
        />
      </Panel>
    </div>
  );
}
