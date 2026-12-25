import test from 'node:test';
import assert from 'node:assert/strict';
import { getMessyDemoRows, getSyntheticDemoData } from './sampleDatasets';
import {
  computeCustomerAnalytics,
  computeExecutiveKPIs,
  computeHRAnalytics,
  computeInventoryAnalytics,
  computeOperationsAnalytics,
  computeSalesAnalytics,
  computeSupplyChainAnalytics,
  pearsonCorrelation,
  runScenarioSimulation,
} from './analytics';
import { applyCleaningOperation, mergeDatasets, profileDataset } from './dataLab';
import { detectAnomalies, evaluateTimeSeriesForecast, runKMeans, runLogisticChurnModel, runOLSRegression } from './ml';
import { classifyBusinessDomain, runBusinessProblemSolver } from './problemSolver';
import {
  analyzeUniversalDataset,
  computeDateTrend,
  computeHistogram,
  computeScatterRegression,
  groupAndAggregate,
  parseSmartNumber,
} from './universalAnalyzer';
import * as XLSX from 'xlsx';
import {
  autoDetectColumnMapping,
  computeMappedKPIs,
  normalizeRowsWithMapping,
  parseSmartDate,
} from './columnMapper';
import { NIFTY_100_CONSTITUENTS } from '../../server/nifty100';

const demo = getSyntheticDemoData();

test('synthetic demo suite is deterministic and non-empty across all 6 operational domains', () => {
  assert.ok(demo.sales.length >= 250, 'sales rows should be substantial');
  assert.equal(demo.inventory.length, 64, '16 SKUs across 4 warehouses = 64');
  assert.equal(demo.supplyChain.length, 140);
  assert.equal(demo.customers.length, 110);
  assert.equal(demo.hr.length, 84);
  assert.equal(demo.operations.length, 72);
});

test('executive KPIs are calculated coherently from actual dataset rows', () => {
  const kpis = computeExecutiveKPIs(demo);
  assert.ok(kpis.totalSales > 0);
  assert.equal(kpis.totalOrders, demo.sales.length);
  assert.ok(kpis.grossMarginPct > 10 && kpis.grossMarginPct < 80);
  assert.ok(kpis.onTimeDeliveryPct > 0 && kpis.onTimeDeliveryPct <= 100);
  assert.ok(kpis.customerRetentionPct > 0 && kpis.customerRetentionPct <= 100);
  assert.ok(kpis.inventoryTurnover > 0);
});

test('pearson correlation matches exact analytical identity', () => {
  assert.equal(pearsonCorrelation([1, 2, 3, 4, 5], [2, 4, 6, 8, 10]), 1);
  assert.equal(pearsonCorrelation([1, 2, 3, 4, 5], [10, 8, 6, 4, 2]), -1);
});

test('inventory ABC/XYZ classification covers every SKU-warehouse row', () => {
  const inv = computeInventoryAnalytics(demo.inventory);
  assert.equal(inv.classified.length, demo.inventory.length);
  assert.equal(inv.abcCounts.A + inv.abcCounts.B + inv.abcCounts.C, demo.inventory.length);
  assert.equal(inv.xyzCounts.X + inv.xyzCounts.Y + inv.xyzCounts.Z, demo.inventory.length);
  assert.ok(inv.dio > 0);
});

test('customer RFM segmentation and cohort analysis partition all customers', () => {
  const cu = computeCustomerAnalytics(demo.customers, demo.sales);
  const segmented = cu.rfmSegments.reduce((s, x) => s + x.count, 0);
  assert.equal(segmented, demo.customers.length);
  assert.ok(cu.cohorts.length >= 2);
});

test('HR, Supply Chain, and Operations modules calculate valid summary metrics', () => {
  const sc = computeSupplyChainAnalytics(demo.supplyChain);
  assert.equal(sc.totalPOs, 140);
  assert.ok(sc.suppliers.length >= 6);

  const hr = computeHRAnalytics(demo.hr);
  assert.equal(hr.activeCount + hr.exitedCount, hr.totalHeadcount);

  const ops = computeOperationsAnalytics(demo.operations);
  assert.equal(ops.facilities.length, 4);
  assert.ok(ops.avgUtilizationPct > 0);
});

test('time-series forecasting performs chronological train/test split and reports valid metrics', () => {
  const sa = computeSalesAnalytics(demo.sales);
  const series = sa.monthlyTrend.map((m) => ({ period: m.month, value: m.revenue }));
  const evalRes = evaluateTimeSeriesForecast(series, 'holt_exponential', 4);
  assert.ok(evalRes !== null);
  assert.equal(evalRes.trainSize + evalRes.testSize, series.length);
  assert.equal(evalRes.points.filter((p) => p.split === 'forecast').length, 4);
  assert.ok(evalRes.mae >= 0 && evalRes.rmse >= evalRes.mae && evalRes.mape >= 0);
});

test('OLS, Logistic Churn, K-Means, and Anomaly detection return real computed outputs', () => {
  const ols = runOLSRegression(demo.sales, 'discount_pct', 'gross_profit');
  assert.ok(ols !== null && ols.n === demo.sales.length);

  const churn = runLogisticChurnModel(demo.customers);
  assert.ok(churn !== null && churn.accuracy >= 0 && churn.accuracy <= 100);

  const km = runKMeans(demo.customers, 3);
  assert.ok(km !== null && km.clusterSummary.reduce((s, c) => s + c.count, 0) === demo.customers.length);

  const anomalies = detectAnomalies(demo.sales, 'revenue', 'order_id');
  assert.ok(Array.isArray(anomalies));
});

test('Data Lab detects duplicates/missing cells and cleans non-destructively', () => {
  const raw = getMessyDemoRows();
  const cols = Object.keys(raw[0]);
  const before = profileDataset(raw, cols);
  assert.equal(before.duplicateRowCount, 1);
  assert.ok(before.totalMissingCells >= 3);

  const dedup = applyCleaningOperation(raw, cols, { type: 'remove_duplicates' });
  assert.equal(dedup.rows.length, raw.length - 1);
  assert.equal(raw.length, 8, 'original rows must stay immutable');

  const trimmed = applyCleaningOperation(dedup.rows, cols, { type: 'trim_whitespace' });
  const imputed = applyCleaningOperation(trimmed.rows, cols, { type: 'impute_missing_numeric', column: 'revenue', strategy: 'median' });
  const after = profileDataset(imputed.rows, cols);
  assert.ok(after.overallScore > before.overallScore);

  const merged = mergeDatasets(
    [{ id: '1', a: 10 }, { id: '2', a: 20 }],
    ['id', 'a'],
    [{ id: '1', b: 'North' }],
    ['id', 'b'],
    'id'
  );
  assert.equal(merged.matchedCount, 1);
  assert.deepEqual(merged.columns, ['id', 'a', 'b']);
});

test('Business Problem Solver routes domains accurately and refuses to fabricate missing columns', () => {
  assert.equal(classifyBusinessDomain('Why is employee turnover high?'), 'hr');
  assert.equal(classifyBusinessDomain('Which products are frequently out of stock?'), 'inventory');
  assert.equal(classifyBusinessDomain('Why are delivery delays increasing?'), 'supply_chain');
  assert.equal(classifyBusinessDomain('Which customers are not returning?'), 'customer');
  assert.equal(classifyBusinessDomain('Why are sales declining?'), 'sales');

  const validSales = runBusinessProblemSolver({
    question: 'Why are sales declining in the East region?',
    demoSuite: demo,
    activeDatasetRows: demo.sales,
    activeDatasetColumns: Object.keys(demo.sales[0]),
    datasetId: 'demo',
    datasetName: 'Demo Suite',
    sourceType: 'synthetic_demo',
  });
  assert.equal(validSales.sufficientData, true);
  assert.ok(validSales.recommendations.length >= 1);

  const missingHR = runBusinessProblemSolver({
    question: 'What factors are associated with employee turnover?',
    activeDatasetRows: demo.sales,
    activeDatasetColumns: Object.keys(demo.sales[0]),
    datasetId: 'sales-only',
    datasetName: 'Sales Only CSV',
    sourceType: 'user_uploaded',
    forceSingleDataset: true,
  });
  assert.equal(missingHR.sufficientData, false);
  assert.ok(missingHR.missingColumns.includes('department'));
  assert.ok(missingHR.missingColumns.includes('absent_days_ytd'));
});

test('Scenario Simulator calculates baseline vs hypothetical deltas correctly', () => {
  const kpis = computeExecutiveKPIs(demo);
  const inv = computeInventoryAnalytics(demo.inventory);
  const hr = computeHRAnalytics(demo.hr);
  const neutral = runScenarioSimulation(kpis, inv.totalValue, hr.totalMonthlyPayroll, {
    priceChangePct: 0,
    inventoryHoldingCostReductionPct: 0,
    deliveryTimeReductionDays: 0,
    customerRetentionImprovementPts: 0,
    absenteeismReductionPts: 0,
    returnRateReductionPts: 0,
    procurementQtyChangePct: 0,
  });
  for (const row of neutral) {
    assert.equal(row.delta, 0);
  }
  const boosted = runScenarioSimulation(kpis, inv.totalValue, hr.totalMonthlyPayroll, {
    priceChangePct: 5,
    inventoryHoldingCostReductionPct: 12,
    deliveryTimeReductionDays: 2,
    customerRetentionImprovementPts: 4,
    absenteeismReductionPts: 2,
    returnRateReductionPts: 1.5,
    procurementQtyChangePct: -5,
  });
  const otd = boosted.find((r) => r.metric === 'On-Time Delivery Rate')!;
  assert.ok(otd.scenario > otd.baseline);
  const hold = boosted.find((r) => r.metric === 'Annual Inventory Holding Cost')!;
  assert.ok(hold.scenario < hold.baseline);
});

test('parseSmartNumber handles INR, USD, EUR, GBP, Indian commas, %, and accounting negatives', () => {
  assert.equal(parseSmartNumber('₹1,25,000.50'), 125000.5);
  assert.equal(parseSmartNumber('$1,234.56'), 1234.56);
  assert.equal(parseSmartNumber('€450'), 450);
  assert.equal(parseSmartNumber('£99.95'), 99.95);
  assert.equal(parseSmartNumber('(450.25)'), -450.25);
  assert.equal(parseSmartNumber('($1,200)'), -1200);
  assert.equal(parseSmartNumber('12.5%'), 12.5);
  assert.equal(parseSmartNumber('Rs. 2,50,000'), 250000);
  assert.equal(parseSmartNumber('2026-12-24'), null);
  assert.equal(parseSmartNumber('N/A'), null);
  assert.equal(parseSmartNumber('SKU-1001'), null);
});

test('Universal analyzer derives full stats, correlations, scatter OLS, histograms, and Problem Solver summary for arbitrary CSV schemas', () => {
  const arbitraryRows = [
    { Month: '2026-01-15', Branch: 'Mumbai', Spend_INR: '₹1,20,000', Output: 120 },
    { Month: '2026-01-20', Branch: 'Delhi', Spend_INR: '₹80,000', Output: 80 },
    { Month: '2026-02-10', Branch: 'Mumbai', Spend_INR: '₹1,50,000', Output: 150 },
    { Month: '2026-02-18', Branch: 'Bengaluru', Spend_INR: '₹2,00,000', Output: 200 },
    { Month: '2026-03-05', Branch: 'Delhi', Spend_INR: '(₹10,000)', Output: -10 },
  ];
  const analysis = analyzeUniversalDataset(arbitraryRows);
  assert.equal(analysis.rowCount, 5);
  assert.ok(analysis.numericColumns.includes('Spend_INR'));
  assert.ok(analysis.numericColumns.includes('Output'));
  assert.ok(analysis.categoricalColumns.includes('Branch'));
  assert.ok(analysis.dateColumns.includes('Month'));
  assert.equal(analysis.strongestCorrelations[0].r, 1);

  const grouped = groupAndAggregate(arbitraryRows, 'Branch', 'Spend_INR', 'sum');
  assert.equal(grouped[0].name, 'Mumbai');
  assert.equal(grouped[0].value, 270000);

  const hist = computeHistogram(arbitraryRows, 'Output', 4);
  assert.equal(hist.reduce((s, b) => s + b.count, 0), 5);

  const scatter = computeScatterRegression(arbitraryRows, 'Output', 'Spend_INR');
  assert.equal(scatter.slope, 1000);
  assert.equal(scatter.rSquared, 1);

  const trend = computeDateTrend(arbitraryRows, 'Month', 'Output', 'sum');
  assert.equal(trend.length, 3);
  assert.equal(trend[0].period, '2026-01');
  assert.equal(trend[0].value, 200);

  const ps = runBusinessProblemSolver({
    question: 'Summarize this uploaded spreadsheet for me',
    activeDatasetRows: arbitraryRows,
    activeDatasetColumns: Object.keys(arbitraryRows[0]),
    datasetId: 'custom-arb',
    datasetName: 'Branch Spend.csv',
    sourceType: 'user_uploaded',
    forceSingleDataset: true,
  });
  assert.equal(ps.sufficientData, true);
  assert.equal(ps.domain, 'general');
  assert.ok(ps.findings.length >= 3);
});

test('NIFTY 100 constituent universe has exactly 100 unique NSE symbols (50 NIFTY 50 + 50 Next 50)', () => {
  assert.equal(NIFTY_100_CONSTITUENTS.length, 100);
  const uniqueSymbols = new Set(NIFTY_100_CONSTITUENTS.map((c) => c.symbol));
  assert.equal(uniqueSymbols.size, 100);
  assert.equal(NIFTY_100_CONSTITUENTS.filter((c) => c.indexTier === 'NIFTY 50').length, 50);
  assert.equal(NIFTY_100_CONSTITUENTS.filter((c) => c.indexTier === 'NIFTY NEXT 50').length, 50);
});

test('Scenario 1: clean sales CSV computes exact revenue, profit, margin, and trends', () => {
  const clean = [
    { order_id: 'O-1', order_date: '2026-01-10', product: 'Widget A', category: 'Hardware', region: 'North', units: 10, revenue: 1000, cogs: 600 },
    { order_id: 'O-2', order_date: '2026-02-12', product: 'Widget B', category: 'Hardware', region: 'South', units: 5, revenue: 500, cogs: 350 },
    { order_id: 'O-3', order_date: '2026-03-15', product: 'Widget A', category: 'Hardware', region: 'North', units: 20, revenue: 2000, cogs: 1100 },
  ];
  const mapping = autoDetectColumnMapping(Object.keys(clean[0]));
  const { kpis } = computeMappedKPIs(clean, mapping);
  assert.equal(kpis.totalRevenue.available, true);
  assert.equal(kpis.totalRevenue.numericValue, 3500);
  assert.equal(kpis.grossProfit.available, true);
  assert.equal(kpis.grossProfit.numericValue, 1450);
  assert.equal(kpis.grossMarginPct.numericValue, 41.43);
  assert.equal(kpis.totalUnits.numericValue, 35);
});

test('Scenario 2: sales CSV with missing values penalizes quality score with explicit explanation', () => {
  const sparse = [
    { order_date: '2026-01-01', region: 'East', revenue: 1000 },
    { order_date: '', region: 'West', revenue: '' },
    { order_date: '2026-03-01', region: '', revenue: 500 },
    { order_date: '2026-03-01', region: '', revenue: 500 }, // duplicate
  ];
  const analysis = analyzeUniversalDataset(sparse);
  assert.equal(analysis.duplicateRows, 1);
  assert.equal(analysis.totalMissingCells, 4);
  assert.ok(analysis.qualityScore < 80);
  assert.ok(analysis.qualityBreakdown.explanation.includes('Completeness'));
  assert.ok(analysis.qualityBreakdown.explanation.includes('Uniqueness'));
});

test('Scenario 3: multi-sheet XLSX workbook parses distinct sheets independently', () => {
  const wb = XLSX.utils.book_new();
  const sheetSales = XLSX.utils.json_to_sheet([
    { order_date: '2026-01-01', product: 'Alpha', revenue: 1200 },
    { order_date: '2026-02-01', product: 'Beta', revenue: 1800 },
  ]);
  const sheetHR = XLSX.utils.json_to_sheet([
    { department: 'Ops', active: 'yes', absent_days_ytd: 4 },
    { department: 'Sales', active: 'no', absent_days_ytd: 9 },
  ]);
  XLSX.utils.book_append_sheet(wb, sheetSales, 'SalesData');
  XLSX.utils.book_append_sheet(wb, sheetHR, 'HRData');

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const parsedWb = XLSX.read(buf, { type: 'buffer' });
  assert.deepEqual(parsedWb.SheetNames, ['SalesData', 'HRData']);

  const salesRows = XLSX.utils.sheet_to_json<Record<string, any>>(parsedWb.Sheets.SalesData);
  const hrRows = XLSX.utils.sheet_to_json<Record<string, any>>(parsedWb.Sheets.HRData);
  assert.equal(salesRows.length, 2);
  assert.equal(hrRows.length, 2);
  assert.equal(autoDetectColumnMapping(Object.keys(salesRows[0])).revenue, 'revenue');
  assert.equal(autoDetectColumnMapping(Object.keys(hrRows[0])).department, 'department');
});

test('Scenario 4: dataset with different column names/aliases auto-maps and supports user override', () => {
  const aliased = [
    { 'Bill Date': '2026-01-10', 'Gross Turnover': '₹1,20,000', 'Item Name': 'Solar Kit', Zone: 'West', 'Buyer ID': 'B-10', 'Direct Cost': '₹70,000' },
    { 'Bill Date': '2026-02-12', 'Gross Turnover': '₹80,000', 'Item Name': 'Battery Pack', Zone: 'North', 'Buyer ID': 'B-11', 'Direct Cost': '₹50,000' },
  ];
  const autoMap = autoDetectColumnMapping(Object.keys(aliased[0]));
  assert.equal(autoMap.order_date, 'Bill Date');
  assert.equal(autoMap.revenue, 'Gross Turnover');
  assert.equal(autoMap.product, 'Item Name');
  assert.equal(autoMap.region, 'Zone');
  assert.equal(autoMap.customer_id, 'Buyer ID');
  assert.equal(autoMap.cogs, 'Direct Cost');

  const { kpis, normalized } = computeMappedKPIs(aliased, autoMap);
  assert.equal(normalized.currency.code, 'INR');
  assert.equal(kpis.totalRevenue.numericValue, 200000);
  assert.equal(kpis.grossProfit.numericValue, 80000);

  // User override test: remap revenue -> Direct Cost intentionally and confirm KPI shifts
  const overridden = { ...autoMap, revenue: 'Direct Cost' };
  const overRes = computeMappedKPIs(aliased, overridden);
  assert.equal(overRes.kpis.totalRevenue.numericValue, 120000);
});

test('Scenario 5: date and currency formatting variations normalize cleanly', () => {
  assert.equal(parseSmartDate('24/12/2026'), '2026-12-24');
  assert.equal(parseSmartDate('12/24/2026'), '2026-12-24');
  assert.equal(parseSmartDate('Dec 15, 2026'), '2026-12-15');
  assert.equal(parseSmartDate('2026-07-04'), '2026-07-04');
  assert.equal(parseSmartDate('not-a-date'), null);

  const mixed = [
    { order_date: '24/12/2026', revenue: '₹1,25,000.50' },
    { order_date: 'Dec 15, 2026', revenue: '(₹5,000)' },
    { order_date: '2026-11-01', revenue: 'Rs. 10,000' },
  ];
  const map = autoDetectColumnMapping(Object.keys(mixed[0]));
  const norm = normalizeRowsWithMapping(mixed, map);
  assert.equal(norm.currency.code, 'INR');
  assert.equal(norm.rows[0].revenue, 125000.5);
  assert.equal(norm.rows[1].revenue, -5000);
  assert.equal(norm.rows[2].revenue, 10000);
  assert.equal(norm.dateRange.start, '2026-11-01');
  assert.equal(norm.dateRange.end, '2026-12-24');
});

test('Scenario 6: dataset missing profit columns never fabricates zero profit or margin', () => {
  const revOnly = [
    { order_date: '2026-01-10', product: 'Alpha', region: 'East', revenue: 5000 },
    { order_date: '2026-02-15', product: 'Beta', region: 'West', revenue: 3000 },
  ];
  const map = autoDetectColumnMapping(Object.keys(revOnly[0]));
  const { kpis, normalized } = computeMappedKPIs(revOnly, map);
  assert.equal(normalized.hasProfitBasis, false);
  assert.equal(kpis.totalRevenue.available, true);
  assert.equal(kpis.grossProfit.available, false);
  assert.equal(kpis.grossProfit.numericValue, null);
  assert.equal(kpis.grossProfit.formattedValue, 'Unavailable');
  assert.equal(kpis.grossMarginPct.available, false);

  const ps = runBusinessProblemSolver({
    question: 'Which products generate the highest profit?',
    activeDatasetRows: revOnly,
    activeDatasetColumns: Object.keys(revOnly[0]),
    datasetId: 'rev-only',
    datasetName: 'RevenueOnly.csv',
    sourceType: 'user_uploaded',
    forceSingleDataset: true,
    columnMapping: map,
  });
  assert.equal(ps.sufficientData, false);
  assert.ok(ps.missingColumns[0].toLowerCase().includes('profit'));
});

test('Scenario 7: empty or malformed datasets are handled cleanly with diagnostics', () => {
  const emptyAnalysis = analyzeUniversalDataset([]);
  assert.equal(emptyAnalysis.rowCount, 0);
  assert.ok(emptyAnalysis.insights[0].toLowerCase().includes('empty'));

  const malformed = [
    { order_date: 'bad-date-1', revenue: 'abc' },
    { order_date: '2026-01-01', revenue: '100' },
    { order_date: '2026-02-01', revenue: '200' },
    { order_date: '2026-03-01', revenue: '300' },
  ];
  const map = autoDetectColumnMapping(Object.keys(malformed[0]));
  const norm = normalizeRowsWithMapping(malformed, map);
  assert.equal(norm.invalidDateCount, 1);
  assert.equal(norm.invalidNumericCount, 1);
  assert.equal(norm.rows[0].revenue, null);
  assert.equal(norm.rows[0].order_date, null);
});

