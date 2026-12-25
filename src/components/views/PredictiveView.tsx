import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import type { DatasetSourceType, NavRoute, UnifiedDemoData } from '../../types/domain';
import { computeSalesAnalytics } from '../../lib/analytics';
import { formatMoney, type DetectedCurrency, type NormalizedDatasetResult } from '../../lib/columnMapper';
import {
  detectAnomalies,
  evaluateTimeSeriesForecast,
  runKMeans,
  runLogisticChurnModel,
  runOLSRegression,
} from '../../lib/ml';
import { MissingDomainColumnsCard } from '../MissingDomainColumnsCard';
import { DataTable, KpiMetric, PageHeader, Panel } from '../ui/Primitives';

export function PredictiveView({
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
  const [algo, setAlgo] = useState<'holt_exponential' | 'moving_average' | 'linear_trend'>('holt_exponential');
  const [horizon, setHorizon] = useState<number>(4);
  const [kClusters, setKClusters] = useState<number>(3);

  const currencyCode: DetectedCurrency = isUploadedMode && normalized ? normalized.currency.code : 'USD';
  const currencySym = isUploadedMode && normalized ? normalized.currency.symbol : '$';
  const activeSales = isUploadedMode && normalized ? normalized.rows : demo.sales;
  const hasDateAndRev =
    !isUploadedMode || (Boolean(normalized?.availableRoles.has('order_date')) && Boolean(normalized?.availableRoles.has('revenue')));
  const hasProfitAndDiscount =
    !isUploadedMode || (Boolean(normalized?.hasProfitBasis) && Boolean(normalized?.availableRoles.has('discount_pct')));
  const hasCustomerChurn =
    !isUploadedMode ||
    (Boolean(normalized?.availableRoles.has('churned')) && Boolean(normalized?.availableRoles.has('recency_days')));

  const salesAn = useMemo(() => computeSalesAnalytics(activeSales), [activeSales]);
  const forecast = useMemo(
    () =>
      hasDateAndRev && salesAn.monthlyTrend.length >= 6
        ? evaluateTimeSeriesForecast(
            salesAn.monthlyTrend.map((m) => ({ period: m.month, value: m.revenue })),
            algo,
            horizon,
            `Monthly Revenue (${currencySym})`
          )
        : null,
    [hasDateAndRev, salesAn.monthlyTrend, algo, horizon, currencySym]
  );

  const ols = useMemo(
    () => (hasProfitAndDiscount ? runOLSRegression(activeSales, 'discount_pct', 'gross_profit') : null),
    [hasProfitAndDiscount, activeSales]
  );
  const churn = useMemo(() => (hasCustomerChurn ? runLogisticChurnModel(demo.customers) : null), [hasCustomerChurn, demo.customers]);
  const km = useMemo(() => (hasCustomerChurn ? runKMeans(demo.customers, kClusters) : null), [hasCustomerChurn, demo.customers, kClusters]);
  const anomalies = useMemo(
    () => (hasDateAndRev ? detectAnomalies(activeSales, 'revenue', 'order_id') : []),
    [hasDateAndRev, activeSales]
  );

  const clusterColors = ['#1D4ED8', '#0F172A', '#D97706', '#059669'];

  if (isUploadedMode && !hasDateAndRev) {
    return (
      <div className="space-y-6">
        <PageHeader title="Predictive Analytics" subtitle="Requires mapped date and revenue columns." sourceType={sourceType} datasetLabel={datasetName} />
        <MissingDomainColumnsCard
          domainTitle="Predictive Forecasting"
          datasetName={datasetName}
          missingFields={['order_date (date series)', 'revenue (numeric target)']}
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
        title="Predictive Analytics"
        subtitle="Chronologically validated forecasting, OLS linear regression, logistic churn classification, K-Means segmentation, and statistical anomaly detection — every metric calculated live."
        sourceType={sourceType}
        datasetLabel={datasetName}
        periodLabel="80/20 chronological split"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select forecasting algorithm"
              value={algo}
              onChange={(e) => setAlgo(e.target.value as any)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md"
            >
              <option value="holt_exponential">Holt Exponential Smoothing</option>
              <option value="moving_average">Moving Average (3M)</option>
              <option value="linear_trend">OLS Linear Trend</option>
            </select>
            <select
              aria-label="Select forecast horizon"
              value={horizon}
              onChange={(e) => setHorizon(Number(e.target.value))}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md"
            >
              <option value={3}>3-Month Horizon</option>
              <option value={4}>4-Month Horizon</option>
              <option value={6}>6-Month Horizon</option>
            </select>
          </div>
        }
      />

      {isUploadedMode && !forecast && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          Time-series forecasting requires at least 6 distinct monthly periods in the active dataset (detected {salesAn.monthlyTrend.length} month(s)). Anomaly detection and available summaries still run below.
        </div>
      )}

      {forecast && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiMetric label="Holdout MAE" value={formatMoney(forecast.mae, currencyCode, true)} context={`Train ${forecast.trainSize} · Test ${forecast.testSize} mos`} />
            <KpiMetric label="Holdout RMSE" value={formatMoney(forecast.rmse, currencyCode, true)} context="Root mean squared error" />
            <KpiMetric label="Holdout MAPE" value={`${forecast.mape}%`} context="Mean abs % error" />
            <KpiMetric
              label="Holdout Accuracy (100−MAPE)"
              value={`${Math.max(0, 100 - forecast.mape).toFixed(1)}%`}
              context={`R² = ${forecast.rSquared} on ${forecast.testSize}M holdout`}
            />
          </div>

          <Panel
            title={`Demand & Revenue Forecast — ${forecast.modelName}`}
            subtitle="Solid line = actual revenue; dashed blue = holdout test & forward predictions; thin gray = RMSE uncertainty band"
          >
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={forecast.points} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 10, fill: '#64748B' }} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickFormatter={(v) => `${currencySym}${Math.round(v / 1000)}k`} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(val: any) => (val === null ? '—' : formatMoney(Number(val), currencyCode, false))} contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line type="monotone" dataKey="actual" name="Actual Revenue" stroke="#0F172A" strokeWidth={2.2} connectNulls={false} dot={{ r: 2.5 }} />
                  <Line type="monotone" dataKey="predicted" name="Model Predicted / Forecast" stroke="#1D4ED8" strokeWidth={2} strokeDasharray="5 4" dot={{ r: 2 }} />
                  <Line type="monotone" dataKey="upperBound" name="Upper Band" stroke="#CBD5E1" strokeWidth={1.2} strokeDasharray="3 3" dot={false} />
                  <Line type="monotone" dataKey="lowerBound" name="Lower Band" stroke="#CBD5E1" strokeWidth={1.2} strokeDasharray="3 3" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-4 pt-4 border-t border-slate-100 grid md:grid-cols-2 gap-4 text-xs text-slate-600">
              <div>
                <p className="font-semibold text-slate-700 mb-1">Assumptions &amp; Features</p>
                <ul className="list-disc pl-4 space-y-1">
                  {forecast.assumptions.map((a, i) => <li key={i}>{a}</li>)}
                </ul>
              </div>
              <div>
                <p className="font-semibold text-slate-700 mb-1">Model Limitations</p>
                <ul className="list-disc pl-4 space-y-1">
                  {forecast.limitations.map((l, i) => <li key={i}>{l}</li>)}
                </ul>
              </div>
            </div>
          </Panel>
        </>
      )}

      {/* Regression & Logistic Churn */}
      <div className="grid lg:grid-cols-2 gap-5">
        {ols && (
          <Panel title="OLS Linear Regression: Discount % → Gross Profit" subtitle={ols.equation}>
            <div className="grid grid-cols-3 gap-3 mb-4 text-center">
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                <p className="text-[11px] text-slate-500">Pearson r</p>
                <p className="text-base font-mono font-semibold text-slate-900 tabular-nums">{ols.pearsonR}</p>
              </div>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                <p className="text-[11px] text-slate-500">R²</p>
                <p className="text-base font-mono font-semibold text-slate-900 tabular-nums">{ols.rSquared}</p>
              </div>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                <p className="text-[11px] text-slate-500">Sample n</p>
                <p className="text-base font-mono font-semibold text-slate-900 tabular-nums">{ols.n}</p>
              </div>
            </div>
            <div className="h-[230px]">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" dataKey="x" name="Discount %" unit="%" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis type="number" dataKey="actual" name="Gross Profit" tick={{ fontSize: 11, fill: '#64748B' }} tickFormatter={(v) => `$${v}`} />
                  <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                  <Scatter name="Orders" data={ols.scatterPoints} fill="#1D4ED8" fillOpacity={0.65} />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        )}

        {churn && (
          <Panel
            title="Logistic Regression Churn Classifier"
            subtitle={`75/25 stratified split (Train ${churn.trainSize} / Test ${churn.testSize})`}
          >
            <div className="grid grid-cols-4 gap-2 mb-4 text-center">
              <div className="p-2 bg-slate-50 border border-slate-200 rounded">
                <p className="text-[11px] text-slate-500">Accuracy</p>
                <p className="text-sm font-mono font-semibold text-slate-900 tabular-nums">{churn.accuracy}%</p>
              </div>
              <div className="p-2 bg-slate-50 border border-slate-200 rounded">
                <p className="text-[11px] text-slate-500">Precision</p>
                <p className="text-sm font-mono font-semibold text-slate-900 tabular-nums">{churn.precision}%</p>
              </div>
              <div className="p-2 bg-slate-50 border border-slate-200 rounded">
                <p className="text-[11px] text-slate-500">Recall</p>
                <p className="text-sm font-mono font-semibold text-slate-900 tabular-nums">{churn.recall}%</p>
              </div>
              <div className="p-2 bg-slate-50 border border-slate-200 rounded">
                <p className="text-[11px] text-slate-500">F1 Score</p>
                <p className="text-sm font-mono font-semibold text-slate-900 tabular-nums">{churn.f1}%</p>
              </div>
            </div>
            <p className="text-xs text-slate-500 mb-2">
              Confusion Matrix — TP: <span className="font-mono">{churn.confusion.tp}</span> · TN: <span className="font-mono">{churn.confusion.tn}</span> · FP: <span className="font-mono">{churn.confusion.fp}</span> · FN: <span className="font-mono">{churn.confusion.fn}</span>
            </p>
            <DataTable
              columns={['Feature', 'Standardized Weight']}
              rows={churn.coefficients.map((c) => ({ Feature: c.feature, 'Standardized Weight': c.weight }))}
            />
          </Panel>
        )}
      </div>

      {/* K-Means & Anomalies */}
      <div className="grid lg:grid-cols-12 gap-5">
        {km && (
          <Panel
            title={`K-Means Customer Segmentation (k=${km.k})`}
            subtitle={`SSE inertia = ${km.sse} on standardized Recency & Spend`}
            className="lg:col-span-6"
            right={
              <select
                aria-label="Number of K-Means clusters"
                value={kClusters}
                onChange={(e) => setKClusters(Number(e.target.value))}
                className="px-2 py-1 text-xs bg-white border border-slate-300 rounded"
              >
                <option value={2}>k = 2</option>
                <option value={3}>k = 3</option>
                <option value={4}>k = 4</option>
              </select>
            }
          >
            <div className="h-[220px] mb-3">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" dataKey="recency" name="Recency (d)" unit="d" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis type="number" dataKey="monetary" name="Spend ($)" tick={{ fontSize: 11, fill: '#64748B' }} tickFormatter={(v) => `$${Math.round(v / 1000)}k`} />
                  <ZAxis range={[36, 36]} />
                  <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }} />
                  {Array.from({ length: km.k }, (_, ci) => (
                    <Scatter
                      key={ci}
                      name={`Cluster ${ci + 1}`}
                      data={km.points.filter((p) => p.cluster === ci)}
                      fill={clusterColors[ci % clusterColors.length]}
                    />
                  ))}
                </ScatterChart>
              </ResponsiveContainer>
            </div>
            <DataTable
              columns={['Cluster', 'Count', 'Avg Recency (d)', 'Avg Spend ($)', 'Avg Orders']}
              rows={km.clusterSummary.map((c) => ({
                Cluster: c.cluster,
                Count: c.count,
                'Avg Recency (d)': c.avgRecency,
                'Avg Spend ($)': Math.round(c.avgSpend),
                'Avg Orders': c.avgOrders,
              }))}
            />
          </Panel>
        )}

        <Panel
          title="Revenue Anomaly Detection (Z-Score & IQR)"
          subtitle="Transactions flagged for |Z| ≥ 2.2 or outside 1.5×IQR fence"
          className="lg:col-span-6"
        >
          <DataTable
            columns={['Order ID', 'Date', 'Revenue ($)', 'Z-Score', 'Type']}
            rows={anomalies.map((a) => ({
              'Order ID': a.label,
              Date: a.date,
              'Revenue ($)': Math.round(a.value),
              'Z-Score': a.zScore,
              Type: a.direction,
            }))}
            emptyText="No extreme outliers exceeded the anomaly threshold."
          />
        </Panel>
      </div>
    </div>
  );
}
