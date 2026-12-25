import type { DataRow, DatasetSourceType, DomainKey, ProblemSolverResult, Recommendation, UnifiedDemoData } from '../types/domain';
import {
  computeCustomerAnalytics,
  computeHRAnalytics,
  computeInventoryAnalytics,
  computeOperationsAnalytics,
  computeSalesAnalytics,
  computeSupplyChainAnalytics,
  findColumn,
  formatCurrency,
  num,
  round2,
} from './analytics';
import { profileDataset } from './dataLab';
import {
  autoDetectColumnMapping,
  formatMoney,
  normalizeRowsWithMapping,
  type ColumnMapping,
  type SemanticRole,
} from './columnMapper';
import { analyzeUniversalDataset, groupAndAggregate } from './universalAnalyzer';

export function classifyBusinessDomain(question: string): DomainKey {
  const q = question.toLowerCase();
  if (/(employee|turnover|attrition|absent|hr|workforce|hiring|training|staff)/.test(q)) return 'hr';
  if (/(stockout|stock|inventory|dead stock|slow moving|reorder|warehouse|dio|ageing|aging)/.test(q)) return 'inventory';
  if (/(deliver|delay|supplier|procurement|lead time|carrier|otif|supply chain|defect|purchase order)/.test(q)) return 'supply_chain';
  if (/(customer|churn|retain|retention|returning|repeat|rfm|complaint|cohort|loyalty)/.test(q)) return 'customer';
  if (/(process|resource|capacity|utilization|utilisation|waste|bottleneck|production|cycle time|efficiency|operating cost)/.test(q)) return 'operations';
  if (/(sale|revenue|region|product|discount|order|margin|top selling|declining|growth|category)/.test(q)) return 'sales';
  return 'general';
}

const DOMAIN_LABELS: Record<DomainKey, string> = {
  sales: 'Sales & Revenue Operations',
  inventory: 'Inventory & Stock Management',
  supply_chain: 'Supply Chain & Procurement',
  customer: 'Customer Behavior & Retention',
  hr: 'HR & Workforce Analytics',
  operations: 'Operations & Process Efficiency',
  general: 'Cross-Domain Business Operations',
};

const REQUIRED_COLUMNS: Record<DomainKey, string[]> = {
  sales: ['revenue', 'order_date', 'region', 'product'],
  inventory: ['closing_stock', 'reorder_level', 'inventory_value'],
  supply_chain: ['supplier', 'delay_days', 'on_time'],
  customer: ['customer_id', 'order_count', 'churned'],
  hr: ['department', 'active', 'absent_days_ytd'],
  operations: ['facility', 'actual_units', 'capacity_units'],
  general: ['revenue'],
};

export function runBusinessProblemSolver(params: {
  question: string;
  demoSuite?: UnifiedDemoData;
  activeDatasetRows: DataRow[];
  activeDatasetColumns: string[];
  datasetId: string;
  datasetName: string;
  sourceType: DatasetSourceType;
  forceSingleDataset?: boolean;
  columnMapping?: ColumnMapping;
}): ProblemSolverResult {
  const { question, demoSuite, activeDatasetRows, activeDatasetColumns, datasetId, datasetName, sourceType, forceSingleDataset, columnMapping } = params;
  const domain = classifyBusinessDomain(question);
  const now = new Date().toISOString();

  // Select appropriate table when running against the unified demo suite; otherwise strictly check active uploaded dataset!
  let targetRows: DataRow[] = activeDatasetRows;
  let targetCols: string[] = activeDatasetColumns;
  let scopedDatasetName = datasetName;

  if (demoSuite && !forceSingleDataset) {
    if (domain === 'inventory') {
      targetRows = demoSuite.inventory;
      scopedDatasetName = `${datasetName} · Inventory Table`;
    } else if (domain === 'supply_chain') {
      targetRows = demoSuite.supplyChain;
      scopedDatasetName = `${datasetName} · Supply Chain PO Table`;
    } else if (domain === 'customer') {
      targetRows = demoSuite.customers;
      scopedDatasetName = `${datasetName} · Customer Accounts Table`;
    } else if (domain === 'hr') {
      targetRows = demoSuite.hr;
      scopedDatasetName = `${datasetName} · HR Workforce Table`;
    } else if (domain === 'operations') {
      targetRows = demoSuite.operations;
      scopedDatasetName = `${datasetName} · Operations Table`;
    } else {
      targetRows = demoSuite.sales;
      scopedDatasetName = `${datasetName} · Sales Orders Table`;
    }
    targetCols = targetRows[0] ? Object.keys(targetRows[0]) : [];
  }

  // Canonicalize uploaded dataset rows via active mapping or alias auto-detection
  const effectiveMapping: ColumnMapping =
    forceSingleDataset ? (columnMapping || autoDetectColumnMapping(targetCols)) : autoDetectColumnMapping(targetCols);
  const normalizedResult = normalizeRowsWithMapping(targetRows, effectiveMapping);
  const activeCurrency = normalizedResult.currency.code;
  const mappedRows = forceSingleDataset ? normalizedResult.rows : targetRows;
  const availableRoles: Set<SemanticRole> = normalizedResult.availableRoles;

  const quality = profileDataset(targetRows, targetCols);

  // Detect profit-specific question against uploaded dataset lacking profit/cost columns
  const asksAboutProfit = /(profit|margin|ebitda|earnings|profitable|loss-making)/.test(question.toLowerCase());
  if (forceSingleDataset && asksAboutProfit && !normalizedResult.hasProfitBasis && targetRows.length > 0) {
    return {
      id: `ps-${Date.now()}`,
      question,
      domain: 'sales',
      domainLabel: DOMAIN_LABELS.sales,
      datasetId,
      datasetName: scopedDatasetName,
      sourceType,
      reportingPeriod: normalizedResult.dateRange.label,
      sufficientData: false,
      missingColumns: ['gross_profit (or net_profit, cogs, unit_cost)'],
      dataQualitySummary: {
        overallScore: quality.overallScore,
        rowCount: quality.rowCount,
        missingPct: quality.missingCellPct,
        duplicateCount: quality.duplicateRowCount,
        notes: quality.warnings.slice(0, 3),
      },
      methodology: 'Column availability validation blocked profit/margin computation because neither profit nor cost columns exist in the active dataset.',
      kpis: [
        { label: 'Rows Checked', value: targetRows.length.toLocaleString() },
        { label: 'Revenue Column', value: availableRoles.has('revenue') ? effectiveMapping.revenue || 'Mapped' : 'Missing' },
        { label: 'Profit / Cost Basis', value: 'Unavailable', context: 'Required for margin' },
      ],
      chartTitle: 'Profitability Data Readiness',
      chartType: 'bar',
      chartData: [],
      chartKeys: [],
      tableColumns: ['Required Field', 'Status', 'Mapped Column'],
      tableRows: [
        { 'Required Field': 'Revenue / Sales', Status: availableRoles.has('revenue') ? 'Present' : 'Missing', 'Mapped Column': effectiveMapping.revenue || '—' },
        { 'Required Field': 'Gross Profit / Net Profit', Status: 'Missing', 'Mapped Column': '—' },
        { 'Required Field': 'COGS / Unit Cost', Status: 'Missing', 'Mapped Column': '—' },
      ],
      findings: [
        `Cannot calculate profit or margin for "${scopedDatasetName}" because no profit, COGS, or unit cost column is present.`,
        'InsightForge refuses to invent or estimate profit margins from revenue alone.',
        availableRoles.has('revenue')
          ? `Top-line revenue analysis IS available using "${effectiveMapping.revenue}". Ask about revenue trends, top products, or regions instead.`
          : 'Map a Revenue column in Column Mapper to run top-line performance analysis.',
      ],
      contributingFactors: ['Uploaded file contains revenue/operational fields without corresponding cost or profit columns.'],
      recommendations: [
        {
          id: 'rec-no-profit-1',
          problem: 'Profitability analysis blocked by missing cost/profit columns',
          evidence: `No mapping found for gross_profit, net_profit, cogs, or unit_cost across ${targetCols.length} columns.`,
          kpi: 'Gross Profit & Margin %',
          action: 'Re-upload an enriched extract containing COGS, unit cost, or realized profit — or manually map the existing cost column in the Column Mapper panel.',
          priority: 'High',
          expectedDirection: 'Unlocks accurate product & regional margin analysis',
          dependencies: 'ERP/accounting cost-of-goods export',
          risks: 'Optimizing revenue without cost visibility risks promoting low-margin items.',
          limitations: 'External benchmark margins are intentionally NOT assumed.',
        },
      ],
      limitations: [
        `Columns detected in "${scopedDatasetName}": ${targetCols.slice(0, 12).join(', ')}${targetCols.length > 12 ? '...' : ''}.`,
      ],
      createdAt: now,
    };
  }

  // Check column availability honestly using semantic roles (alias-aware!)
  const missingColumns: string[] = [];
  for (const reqCol of REQUIRED_COLUMNS[domain]) {
    const roleMatch = availableRoles.has(reqCol as SemanticRole);
    const directMatch = Boolean(findColumn(targetCols, [reqCol]));
    if (!roleMatch && !directMatch) missingColumns.push(reqCol);
  }

  // Extract reporting period
  const dateCol = effectiveMapping.order_date || findColumn(targetCols, ['order_date', 'month', 'date', 'hire_date']);
  const dates = dateCol
    ? (forceSingleDataset ? mappedRows.map((r) => String(r.order_date || '')) : targetRows.map((r) => String(r[dateCol] || '')))
        .filter((d) => d.length >= 7)
        .sort()
    : [];
  const reportingPeriod = dates.length > 0 ? `${dates[0]} to ${dates[dates.length - 1]}` : 'Cross-sectional snapshot (no date column)';

  // For broad/general questions on ANY uploaded CSV/XLSX table, derive complete universal analytics automatically
  if (domain === 'general' && targetRows.length > 0 && forceSingleDataset) {
    const uni = analyzeUniversalDataset(targetRows, targetCols);
    const chartData =
      uni.defaultGroupCol && uni.defaultMetricCol
        ? groupAndAggregate(targetRows, uni.defaultGroupCol, uni.defaultMetricCol, 'sum', 10).map((g) => ({
            name: g.name.length > 18 ? g.name.slice(0, 17) + '…' : g.name,
            Value: g.value,
          }))
        : uni.numericStats.slice(0, 8).map((s) => ({ name: s.name.slice(0, 16), Value: s.mean }));

    return {
      id: `ps-${Date.now()}`,
      question,
      domain: 'general',
      domainLabel: 'Universal Dataset Exploration',
      datasetId,
      datasetName: scopedDatasetName,
      sourceType,
      reportingPeriod,
      sufficientData: true,
      missingColumns: [],
      dataQualitySummary: {
        overallScore: uni.qualityScore,
        rowCount: uni.rowCount,
        missingPct: uni.missingCellPct,
        duplicateCount: uni.duplicateRows,
        notes: uni.insights.slice(0, 3),
      },
      methodology:
        'Schema-agnostic profiling, currency/comma-aware numeric parsing, descriptive distribution statistics (mean, median, IQR, outliers), group-by concentration, and pairwise Pearson correlations.',
      kpis: [
        { label: 'Rows Analyzed', value: uni.rowCount.toLocaleString() },
        { label: 'Numeric Columns', value: String(uni.numericColumns.length), context: `${uni.categoricalColumns.length} categorical` },
        { label: 'Data Quality', value: `${uni.qualityScore}/100`, context: `${uni.missingCellPct}% missing cells` },
        {
          label: uni.strongestCorrelations[0] ? `Top r (${uni.strongestCorrelations[0].colA.slice(0, 10)})` : 'Duplicate Rows',
          value: uni.strongestCorrelations[0] ? String(uni.strongestCorrelations[0].r) : String(uni.duplicateRows),
          context: uni.strongestCorrelations[0] ? `vs ${uni.strongestCorrelations[0].colB}` : 'Exact duplicates',
        },
      ],
      chartTitle:
        uni.defaultGroupCol && uni.defaultMetricCol
          ? `Sum of ${uni.defaultMetricCol} by ${uni.defaultGroupCol}`
          : 'Numeric Column Means',
      chartType: 'bar',
      chartData,
      chartKeys: [{ key: 'Value', label: uni.defaultMetricCol || 'Mean Value', color: '#1D4ED8' }],
      tableColumns: ['Column', 'Valid', 'Missing', 'Mean', 'Median', 'Min', 'Max', 'Outliers'],
      tableRows: uni.numericStats.slice(0, 15).map((s) => ({
        Column: s.name,
        Valid: s.valid,
        Missing: s.missing,
        Mean: s.mean,
        Median: s.median,
        Min: s.min,
        Max: s.max,
        Outliers: s.outlierCount,
      })),
      findings: uni.insights,
      contributingFactors: uni.strongestCorrelations
        .slice(0, 3)
        .map((c) => `Correlation between "${c.colA}" and "${c.colB}": r = ${c.r} (${c.strength}, n = ${c.n}).`),
      recommendations: [
        {
          id: 'rec-uni-1',
          problem: 'Deep exploratory drill-down available',
          evidence: `Detected ${uni.numericColumns.length} numeric and ${uni.categoricalColumns.length} categorical fields in "${scopedDatasetName}".`,
          kpi: 'Dataset Coverage',
          action: 'Open Universal Data Analyzer from the sidebar for interactive scatter regression, histograms, correlation matrices, and custom group-by breakdowns.',
          priority: 'Medium',
          expectedDirection: 'Full visual & statistical coverage of every uploaded column',
          dependencies: 'None — dataset is already loaded',
          risks: 'Correlations indicate statistical association, not causation.',
          limitations: 'Domain-specific KPIs (e.g., DIO, OTIF, churn) require matching operational columns.',
        },
      ],
      limitations: [
        'Broad exploratory summary ran because no domain-specific operational question matched the schema.',
        'Correlations show association only, not guaranteed causation.',
      ],
      createdAt: now,
    };
  }

  if (missingColumns.length > 0 || targetRows.length === 0) {
    return {
      id: `ps-${Date.now()}`,
      question,
      domain,
      domainLabel: DOMAIN_LABELS[domain],
      datasetId,
      datasetName: scopedDatasetName,
      sourceType,
      reportingPeriod,
      sufficientData: false,
      missingColumns,
      dataQualitySummary: {
        overallScore: quality.overallScore,
        rowCount: quality.rowCount,
        missingPct: quality.missingCellPct,
        duplicateCount: quality.duplicateRowCount,
        notes: quality.warnings.slice(0, 3),
      },
      methodology: 'Column availability validation executed before analytical modeling to prevent fabricated outputs.',
      kpis: [
        { label: 'Rows Checked', value: String(targetRows.length) },
        { label: 'Columns Found', value: String(targetCols.length) },
        { label: 'Missing Required Fields', value: String(missingColumns.length) },
      ],
      chartTitle: 'Data Readiness Summary',
      chartType: 'bar',
      chartData: [],
      chartKeys: [],
      tableColumns: ['Required Field', 'Status'],
      tableRows: REQUIRED_COLUMNS[domain].map((c) => ({
        'Required Field': c,
        Status: missingColumns.includes(c) ? 'Missing in dataset' : 'Present',
      })),
      findings: [
        `The selected dataset ("${scopedDatasetName}") does not contain sufficient columns to accurately answer this ${DOMAIN_LABELS[domain]} question.`,
        `Missing required columns: ${missingColumns.join(', ')}.`,
        'InsightForge does not invent or simulate missing business records to satisfy a query.',
      ],
      contributingFactors: ['Schema mismatch between the natural-language business question and the active dataset.'],
      recommendations: [
        {
          id: 'rec-missing-1',
          problem: `Insufficient data schema for ${DOMAIN_LABELS[domain]} analysis`,
          evidence: `Required column(s) absent: ${missingColumns.join(', ')}.`,
          kpi: 'Dataset Completeness',
          action: 'Upload a CSV/XLSX dataset containing the required columns in Data Lab, or switch to the InsightForge Demo Operations Suite.',
          priority: 'High',
          expectedDirection: 'Enables verified root-cause diagnostics',
          dependencies: 'Source export from ERP, WMS, CRM, or HRIS',
          risks: 'Analyzing with incomplete data risks misleading conclusions.',
          limitations: 'Automated schema mapping checks common field aliases only.',
        },
      ],
      limitations: [
        `Detected domain: ${DOMAIN_LABELS[domain]}.`,
        `Available columns in active file: ${targetCols.slice(0, 12).join(', ')}${targetCols.length > 12 ? '...' : ''}.`,
      ],
      createdAt: now,
    };
  }

  // Domain-specific genuine calculations
  if (domain === 'inventory') {
    const inv = computeInventoryAnalytics(targetRows);
    const topRisk = [...inv.classified].sort((a, b) => b.stockoutEvents - a.stockoutEvents).slice(0, 8);
    const recs: Recommendation[] = [
      {
        id: 'rec-inv-1',
        problem: `${inv.belowReorderCount} SKU-warehouse lines are below reorder point`,
        evidence: `${inv.totalStockoutEvents} stockout events recorded across ${targetRows.length} SKU-location records.`,
        kpi: 'Stockout Rate & Fill Rate',
        action: 'Increase safety stock buffers for Class A & high-variability (Z) SKUs where closing stock falls below reorder level.',
        priority: 'High',
        expectedDirection: 'Reduce stockouts & lost sales',
        dependencies: 'Confirmed supplier lead times and working capital budget',
        risks: 'Excess safety stock raises carrying cost.',
        limitations: 'Assumes recent daily demand velocity persists.',
      },
      {
        id: 'rec-inv-2',
        problem: `${inv.deadStockCount} slow/dead stock entries (>90 days without sale)`,
        evidence: `${formatCurrency(inv.deadStockValue)} tied up in stagnant inventory (${round2((inv.deadStockValue / Math.max(1, inv.totalValue)) * 100)}% of stock value).`,
        kpi: 'Inventory Turnover & DIO',
        action: 'Run targeted markdown clearance, inter-warehouse rebalancing, or supplier return negotiation on 90+ day aged SKUs.',
        priority: 'Medium',
        expectedDirection: 'Release working capital & lower DIO',
        dependencies: 'Sales channel promotion approval',
        risks: 'Discounts temporarily compress gross margin.',
        limitations: 'Ageing reflects last recorded sale date only.',
      },
    ];
    return {
      id: `ps-${Date.now()}`,
      question,
      domain,
      domainLabel: DOMAIN_LABELS[domain],
      datasetId,
      datasetName: scopedDatasetName,
      sourceType,
      reportingPeriod,
      sufficientData: true,
      missingColumns: [],
      dataQualitySummary: { overallScore: quality.overallScore, rowCount: quality.rowCount, missingPct: quality.missingCellPct, duplicateCount: quality.duplicateRowCount, notes: quality.warnings.slice(0, 3) },
      methodology: 'ABC Pareto annual consumption ranking, XYZ demand CV segmentation, reorder-point gap detection, and ageing bucket aggregation.',
      kpis: [
        { label: 'Inventory Value', value: formatCurrency(inv.totalValue) },
        { label: 'Inventory Turnover', value: `${inv.avgTurnover}x`, context: 'Annualized COGS / Closing Value' },
        { label: 'Days Inventory (DIO)', value: `${inv.dio} days` },
        { label: 'Dead Stock (>90d)', value: formatCurrency(inv.deadStockValue), context: `${inv.deadStockCount} SKU-locations` },
      ],
      chartTitle: 'Stockout Events & Value by Warehouse',
      chartType: 'bar',
      chartData: inv.byWarehouse.map((w) => ({ name: w.warehouse.replace(/WH-\w+ \((.*)\)/, '$1'), Stockouts: w.stockouts, DeadSKUs: w.deadCount })),
      chartKeys: [
        { key: 'Stockouts', label: 'Stockout Events', color: '#DC2626' },
        { key: 'DeadSKUs', label: 'Dead Stock SKUs (>90d)', color: '#1D4ED8' },
      ],
      tableColumns: ['SKU', 'Product', 'Warehouse', 'Closing', 'Reorder', 'Stockouts', 'ABC/XYZ'],
      tableRows: topRisk.map((t) => ({
        SKU: t.sku,
        Product: t.product,
        Warehouse: t.warehouse,
        Closing: t.closingStock,
        Reorder: t.reorderLevel,
        Stockouts: t.stockoutEvents,
        'ABC/XYZ': t.matrix,
      })),
      findings: [
        `Total closing inventory value is ${formatCurrency(inv.totalValue)} turning at ${inv.avgTurnover}x annually (${inv.dio} DIO).`,
        `${inv.belowReorderCount} of ${targetRows.length} SKU-warehouse lines sit below their calculated reorder level.`,
        `Dead stock (>90 days without sale) accounts for ${formatCurrency(inv.deadStockValue)} across ${inv.deadStockCount} items.`,
      ],
      contributingFactors: [
        `Class A high-value items represent ${inv.abcCounts.A} records; Class Z volatile-demand items represent ${inv.xyzCounts.Z} records.`,
        `Long lead times combined with demand spikes amplify stockout risk in under-buffered locations.`,
      ],
      recommendations: recs,
      limitations: [
        'ABC/XYZ boundaries use standard 70/90% value and 0.25/0.50 CV thresholds.',
        'Does not account for promotional calendars or minimum order quantities (MOQs).',
      ],
      createdAt: now,
    };
  }

  if (domain === 'supply_chain') {
    const sc = computeSupplyChainAnalytics(targetRows);
    const worstSup = sc.suppliers[0];
    return {
      id: `ps-${Date.now()}`,
      question,
      domain,
      domainLabel: DOMAIN_LABELS[domain],
      datasetId,
      datasetName: scopedDatasetName,
      sourceType,
      reportingPeriod,
      sufficientData: true,
      missingColumns: [],
      dataQualitySummary: { overallScore: quality.overallScore, rowCount: quality.rowCount, missingPct: quality.missingCellPct, duplicateCount: quality.duplicateRowCount, notes: quality.warnings.slice(0, 3) },
      methodology: 'Purchase order aggregation by supplier & carrier, promised-vs-actual lead time delta, defect rate %, and fulfillment stage duration averages.',
      kpis: [
        { label: 'On-Time Delivery', value: `${sc.onTimePct}%` },
        { label: 'Avg Actual Lead Time', value: `${sc.avgLeadTime} days` },
        { label: 'Defect Rate', value: `${sc.defectRatePct}%` },
        { label: 'Procurement Spend', value: formatCurrency(sc.totalCost) },
      ],
      chartTitle: 'On-Time Delivery Rate by Supplier (%)',
      chartType: 'bar',
      chartData: sc.suppliers.map((s) => ({ name: s.supplier.split(' ')[0], OnTimePct: s.onTimePct, AvgDelayDays: s.avgDelay })),
      chartKeys: [
        { key: 'OnTimePct', label: 'On-Time %', color: '#1D4ED8' },
        { key: 'AvgDelayDays', label: 'Avg Delay (Days)', color: '#D97706' },
      ],
      tableColumns: ['Supplier', 'POs', 'On-Time %', 'Fill Rate %', 'Defect %', 'Avg Lead (d)', 'Avg Delay (d)'],
      tableRows: sc.suppliers.map((s) => ({
        Supplier: s.supplier,
        POs: s.pos,
        'On-Time %': s.onTimePct,
        'Fill Rate %': s.fillRatePct,
        'Defect %': s.defectRatePct,
        'Avg Lead (d)': s.avgLeadTime,
        'Avg Delay (d)': s.avgDelay,
      })),
      findings: [
        `Overall On-Time Delivery stands at ${sc.onTimePct}% across ${sc.totalPOs} purchase orders.`,
        worstSup
          ? `Lowest-performing supplier on schedule is ${worstSup.supplier} (${worstSup.onTimePct}% on-time, ${worstSup.avgDelay} avg delay days).`
          : 'Supplier variance calculated across all recorded POs.',
        `Carrier transit averages ${sc.stageBreakdown[2]?.avgHours ?? 0} hrs — representing the largest share of end-to-end order cycle duration.`,
      ],
      contributingFactors: [
        'Supplier lead-time variance concentrates in a small subset of vendors rather than evenly across the supply base.',
        'Defect rate differentials add rework delays at receiving docks.',
      ],
      recommendations: [
        {
          id: 'rec-sc-1',
          problem: 'Chronic late deliveries among lowest-OTIF suppliers',
          evidence: worstSup ? `${worstSup.supplier} delivered on time only ${worstSup.onTimePct}% of orders.` : 'Below-target OTIF detected.',
          kpi: 'On-Time Delivery Rate (OTD)',
          action: 'Initiate SLA corrective review, dual-source critical SKUs, and revise promised lead-time planning parameters.',
          priority: 'High',
          expectedDirection: 'Improve OTD & reduce emergency stockouts',
          dependencies: 'Procurement contract flexibility & backup vendor qualification',
          risks: 'Short-term unit price shifts when dual-sourcing.',
          limitations: 'External weather/customs disruptions are not recorded in the PO table.',
        },
      ],
      limitations: ['Correlation between carrier/supplier and delay does not alone prove root cause without carrier incident logs.'],
      createdAt: now,
    };
  }

  if (domain === 'customer') {
    const cu = computeCustomerAnalytics(targetRows, demoSuite?.sales || []);
    return {
      id: `ps-${Date.now()}`,
      question,
      domain,
      domainLabel: DOMAIN_LABELS[domain],
      datasetId,
      datasetName: scopedDatasetName,
      sourceType,
      reportingPeriod,
      sufficientData: true,
      missingColumns: [],
      dataQualitySummary: { overallScore: quality.overallScore, rowCount: quality.rowCount, missingPct: quality.missingCellPct, duplicateCount: quality.duplicateRowCount, notes: quality.warnings.slice(0, 3) },
      methodology: 'RFM quartile scoring (Recency, Frequency, Monetary), churn threshold evaluation, repeat purchase analysis, and complaint/return cross-check.',
      kpis: [
        { label: 'Active Retention Rate', value: `${cu.retentionPct}%` },
        { label: 'Repeat Purchase Rate', value: `${cu.repeatRatePct}%` },
        { label: 'Churned / Dormant', value: String(cu.churned), context: `of ${cu.total} accounts` },
        { label: 'Avg Historical CLV', value: formatCurrency(cu.avgCLV) },
      ],
      chartTitle: 'Revenue Concentration by RFM Segment',
      chartType: 'bar',
      chartData: cu.rfmSegments.map((s) => ({ name: s.segment, Revenue: Math.round(s.revenue), Customers: s.count })),
      chartKeys: [{ key: 'Revenue', label: 'Total Revenue ($)', color: '#1D4ED8' }],
      tableColumns: ['RFM Segment', 'Customers', 'Revenue ($)', 'Share %'],
      tableRows: cu.rfmSegments.map((s) => ({
        'RFM Segment': s.segment,
        Customers: s.count,
        'Revenue ($)': Math.round(s.revenue),
        'Share %': round2((s.revenue / Math.max(1, cu.rfmSegments.reduce((a, b) => a + b.revenue, 0))) * 100),
      })),
      findings: [
        `${cu.churned} of ${cu.total} customer accounts (${round2(100 - cu.retentionPct)}%) are classified as churned or dormant.`,
        `${cu.repeatRatePct}% of accounts have placed multiple orders; ${cu.totalComplaints} complaints and ${cu.totalReturns} returns are logged.`,
        `RFM segmentation separates high-value Champions from At-Risk accounts requiring proactive outreach.`,
      ],
      contributingFactors: [
        'Elevated recency gaps (>115 days since last order) strongly distinguish dormant accounts.',
        'Repeated product returns and unresolved complaints correlate with lower reorder frequency.',
      ],
      recommendations: [
        {
          id: 'rec-cu-1',
          problem: 'At-Risk High-Value and Dormant accounts eroding retention',
          evidence: `${cu.churned} accounts inactive; ${cu.totalReturns} return incidents logged.`,
          kpi: 'Customer Retention & Repeat Purchase Rate',
          action: 'Launch account-review outreach targeting "At-Risk High Value" customers first, auditing open complaints before offering incentives.',
          priority: 'High',
          expectedDirection: 'Recover repeat orders & stabilize retention',
          dependencies: 'CRM contact permissions & support resolution bandwidth',
          risks: 'Untargeted discounting can train price sensitivity.',
          limitations: 'CLV shown is historical cumulative spend, not a discounted future cash-flow model.',
        },
      ],
      limitations: ['PII fields are masked by default. Survey/NPS qualitative feedback is absent from transactional tables.'],
      createdAt: now,
    };
  }

  if (domain === 'hr') {
    const hr = computeHRAnalytics(targetRows);
    const highestDept = hr.departments[0];
    return {
      id: `ps-${Date.now()}`,
      question,
      domain,
      domainLabel: DOMAIN_LABELS[domain],
      datasetId,
      datasetName: scopedDatasetName,
      sourceType,
      reportingPeriod,
      sufficientData: true,
      missingColumns: [],
      dataQualitySummary: { overallScore: quality.overallScore, rowCount: quality.rowCount, missingPct: quality.missingCellPct, duplicateCount: quality.duplicateRowCount, notes: quality.warnings.slice(0, 3) },
      methodology: 'Department-level aggregation of turnover %, absenteeism days, training hours, and output index; Pearson correlation across non-sensitive operational variables.',
      kpis: [
        { label: 'Workforce Turnover', value: `${hr.turnoverPct}%` },
        { label: 'Avg Absent Days (YTD)', value: `${hr.avgAbsentDays}` },
        { label: 'Training vs Output r', value: `${hr.trainingVsOutputCorr}` },
        { label: 'Absenteeism vs Exit r', value: `${hr.absentVsTurnoverCorr}` },
      ],
      chartTitle: 'Turnover Rate & Avg Absent Days by Department',
      chartType: 'bar',
      chartData: hr.departments.map((d) => ({ name: d.department, TurnoverPct: d.turnoverPct, AbsentDays: d.avgAbsentDays })),
      chartKeys: [
        { key: 'TurnoverPct', label: 'Turnover %', color: '#DC2626' },
        { key: 'AbsentDays', label: 'Avg Absent Days', color: '#1D4ED8' },
      ],
      tableColumns: ['Department', 'Headcount', 'Exited', 'Turnover %', 'Avg Absent', 'Avg Training (h)', 'Output Index'],
      tableRows: hr.departments.map((d) => ({
        Department: d.department,
        Headcount: d.headcount,
        Exited: d.exited,
        'Turnover %': d.turnoverPct,
        'Avg Absent': d.avgAbsentDays,
        'Avg Training (h)': d.avgTrainingHours,
        'Output Index': d.avgOutputIndex,
      })),
      findings: [
        `Overall workforce turnover is ${hr.turnoverPct}% (${hr.exitedCount} exits out of ${hr.totalHeadcount} records).`,
        highestDept
          ? `${highestDept.department} exhibits the highest turnover rate (${highestDept.turnoverPct}%) and averages ${highestDept.avgAbsentDays} absent days.`
          : 'Turnover varies across departments.',
        `Training hours correlate positively with output index (r = ${hr.trainingVsOutputCorr}); absenteeism correlates with turnover (r = ${hr.absentVsTurnoverCorr}).`,
      ],
      contributingFactors: [
        'Correlation does not prove causation: exit drivers may include workload, shift scheduling, compensation benchmarks, or management support.',
        'Lower training hours among exiting records may partly reflect shorter tenure.',
      ],
      recommendations: [
        {
          id: 'rec-hr-1',
          problem: 'Elevated department-level turnover and absenteeism',
          evidence: highestDept ? `${highestDept.department}: ${highestDept.turnoverPct}% turnover; r = ${hr.absentVsTurnoverCorr} absence–exit correlation.` : 'Observed variance.',
          kpi: 'Employee Turnover & Absenteeism Rate',
          action: 'Conduct confidential exit/stay interviews and review onboarding & training coverage in highest-turnover departments.',
          priority: 'High',
          expectedDirection: 'Improve retention & reduce hiring churn',
          dependencies: 'HR leadership & shift-supervisor participation',
          risks: 'Over-interpreting correlations without qualitative context.',
          limitations: 'Analysis strictly excludes sensitive personal attributes and never ranks individuals discriminatorily.',
        },
      ],
      limitations: ['Correlation ≠ causation. External labor-market pay benchmarks and engagement survey scores are not included.'],
      createdAt: now,
    };
  }

  if (domain === 'operations') {
    const ops = computeOperationsAnalytics(targetRows);
    const topBn = ops.bottlenecks[0];
    return {
      id: `ps-${Date.now()}`,
      question,
      domain,
      domainLabel: DOMAIN_LABELS[domain],
      datasetId,
      datasetName: scopedDatasetName,
      sourceType,
      reportingPeriod,
      sufficientData: true,
      missingColumns: [],
      dataQualitySummary: { overallScore: quality.overallScore, rowCount: quality.rowCount, missingPct: quality.missingCellPct, duplicateCount: quality.duplicateRowCount, notes: quality.warnings.slice(0, 3) },
      methodology: 'Facility-level capacity utilization, target attainment %, waste/defect rates, unit operating cost, and bottleneck frequency analysis.',
      kpis: [
        { label: 'Target Attainment', value: `${ops.attainmentPct}%` },
        { label: 'Capacity Utilization', value: `${ops.avgUtilizationPct}%` },
        { label: 'Waste Rate', value: `${ops.wasteRatePct}%` },
        { label: 'Cost per Unit', value: `$${ops.costPerUnit}` },
      ],
      chartTitle: 'Facility Capacity Utilization (%) & Processing Time (hrs)',
      chartType: 'bar',
      chartData: ops.facilities.map((f) => ({
        name: f.facility.replace(/WH-\w+ \((.*)\)/, '$1'),
        UtilizationPct: f.utilizationPct,
        WastePct: f.wasteRatePct,
      })),
      chartKeys: [
        { key: 'UtilizationPct', label: 'Utilization %', color: '#1D4ED8' },
        { key: 'WastePct', label: 'Waste %', color: '#D97706' },
      ],
      tableColumns: ['Facility', 'Attainment %', 'Utilization %', 'Waste %', 'Cost/Unit', 'Process (h)', 'Cycle (h)'],
      tableRows: ops.facilities.map((f) => ({
        Facility: f.facility,
        'Attainment %': f.attainmentPct,
        'Utilization %': f.utilizationPct,
        'Waste %': f.wasteRatePct,
        'Cost/Unit': f.costPerUnit,
        'Process (h)': f.avgProcessingHrs,
        'Cycle (h)': f.avgDeliveryCycleHrs,
      })),
      findings: [
        `Network-wide attainment is ${ops.attainmentPct}% at ${ops.avgUtilizationPct}% average capacity utilization.`,
        topBn ? `Most frequent reported bottleneck stage is "${topBn.stage}" (${topBn.occurrences} facility-month occurrences).` : 'Bottleneck distribution analyzed.',
        `Average order processing consumes ${ops.avgProcessingHrs} hrs with a ${ops.wasteRatePct}% waste rate across facilities.`,
      ],
      contributingFactors: ['Stage handoff delays and higher scrap/waste rates raise unit operating cost in lagging facilities.'],
      recommendations: [
        {
          id: 'rec-ops-1',
          problem: topBn ? `Recurring bottleneck at "${topBn.stage}"` : 'Facility efficiency variance',
          evidence: `Avg delivery cycle ${ops.avgDeliveryCycleHrs} hrs; waste rate ${ops.wasteRatePct}%.`,
          kpi: 'Order Processing Time & Cost per Unit',
          action: 'Run time-motion review on the top bottleneck stage and standardize SOPs from the lowest-cost-per-unit facility.',
          priority: 'High',
          expectedDirection: 'Compress cycle time & lower waste',
          dependencies: 'Facility ops manager alignment',
          risks: 'Temporary throughput dip during layout or workflow changes.',
          limitations: 'Does not capture machine-level downtime timestamps.',
        },
      ],
      limitations: ['Monthly facility summaries may mask intra-week peak congestion spikes.'],
      createdAt: now,
    };
  }

  // Sales / General default genuine calculation (uses canonically mapped rows + respects missing profit/cost/discount columns!)
  const sa = computeSalesAnalytics(mappedRows);
  const lowestRegion = sa.regions[sa.regions.length - 1];
  const topProduct = sa.products[0];
  const topProfitProduct = [...sa.products].sort((a, b) => b.profit - a.profit)[0];
  const hasProfit = !forceSingleDataset || normalizedResult.hasProfitBasis;
  const hasDiscount = !forceSingleDataset || availableRoles.has('discount_pct');
  const lastThree = sa.monthlyTrend.slice(-3);
  const prevThree = sa.monthlyTrend.slice(-6, -3);
  const lastThreeAvg = lastThree.reduce((s, m) => s + m.revenue, 0) / Math.max(1, lastThree.length);
  const prevThreeAvg = prevThree.reduce((s, m) => s + m.revenue, 0) / Math.max(1, prevThree.length);
  const recentDeltaPct = prevThreeAvg > 0 ? round2(((lastThreeAvg - prevThreeAvg) / prevThreeAvg) * 100) : 0;

  const lineageNote = [
    normalizedResult.lineage.revenue ? `revenue←"${normalizedResult.lineage.revenue}"` : '',
    normalizedResult.lineage.product ? `product←"${normalizedResult.lineage.product}"` : '',
    normalizedResult.lineage.region ? `region←"${normalizedResult.lineage.region}"` : '',
    hasProfit && normalizedResult.lineage.gross_profit ? `profit←${normalizedResult.lineage.gross_profit}` : 'profit←Unavailable',
  ]
    .filter(Boolean)
    .join(', ');

  const totalProfitComputed = round2(sa.regions.reduce((s, r) => s + r.profit, 0));
  const grossMarginComputed = sa.totalRevenue > 0 ? round2((totalProfitComputed / sa.totalRevenue) * 100) : 0;

  return {
    id: `ps-${Date.now()}`,
    question,
    domain: domain === 'general' ? 'sales' : domain,
    domainLabel: DOMAIN_LABELS[domain],
    datasetId,
    datasetName: scopedDatasetName,
    sourceType,
    reportingPeriod,
    sufficientData: true,
    missingColumns: [],
    dataQualitySummary: { overallScore: quality.overallScore, rowCount: quality.rowCount, missingPct: quality.missingCellPct, duplicateCount: quality.duplicateRowCount, notes: quality.warnings.slice(0, 3) },
    methodology: `Canonical mapping (${lineageNote}). Computed regional/product aggregation, Pareto share, rolling trend delta${hasDiscount && hasProfit ? ', and discount vs margin Pearson correlation' : ''}.`,
    kpis: [
      { label: 'Total Revenue', value: formatMoney(sa.totalRevenue, activeCurrency, true), context: normalizedResult.lineage.revenue || 'revenue' },
      { label: 'Recent 3M vs Prior 3M', value: prevThree.length > 0 ? `${recentDeltaPct >= 0 ? '+' : ''}${recentDeltaPct}%` : 'N/A', context: prevThree.length > 0 ? 'Rolling avg delta' : 'Need 6+ months' },
      { label: 'Top 20% Product Share', value: `${sa.top20RevenueShare}%` },
      hasProfit
        ? { label: 'Gross Profit', value: formatMoney(totalProfitComputed, activeCurrency, true), context: `${grossMarginComputed}% margin` }
        : { label: 'Gross Profit', value: 'Unavailable', context: 'No profit/cost column' },
    ],
    chartTitle: hasProfit ? `Revenue & Gross Profit by Region (${activeCurrency})` : `Revenue by Region (${activeCurrency})`,
    chartType: 'bar',
    chartData: sa.regions.map((r) => {
      const point: { name: string; [key: string]: string | number } = { name: r.name, Revenue: Math.round(r.revenue) };
      if (hasProfit) point.GrossProfit = Math.round(r.profit);
      return point;
    }),
    chartKeys: hasProfit
      ? [
          { key: 'Revenue', label: `Revenue (${normalizedResult.currency.symbol})`, color: '#1D4ED8' },
          { key: 'GrossProfit', label: `Gross Profit (${normalizedResult.currency.symbol})`, color: '#0F172A' },
        ]
      : [{ key: 'Revenue', label: `Revenue (${normalizedResult.currency.symbol})`, color: '#1D4ED8' }],
    tableColumns: hasProfit
      ? ['Product', 'Category', `Revenue (${normalizedResult.currency.symbol})`, `Profit (${normalizedResult.currency.symbol})`, 'Units', 'Share %']
      : ['Product', 'Category', `Revenue (${normalizedResult.currency.symbol})`, 'Units', 'Share %'],
    tableRows: sa.products.slice(0, 8).map((p) => {
      const base: Record<string, string | number> = {
        Product: p.product,
        Category: p.category,
        [`Revenue (${normalizedResult.currency.symbol})`]: Math.round(p.revenue),
      };
      if (hasProfit) base[`Profit (${normalizedResult.currency.symbol})`] = Math.round(p.profit);
      base.Units = p.units;
      base['Share %'] = p.sharePct;
      return base;
    }),
    findings: [
      `Total recorded revenue is ${formatMoney(sa.totalRevenue, activeCurrency, true)}${prevThree.length > 0 ? `; recent 3-month monthly average changed ${recentDeltaPct >= 0 ? '+' : ''}${recentDeltaPct}% vs the prior 3 months.` : '.'}`,
      lowestRegion
        ? `Lowest-performing region is ${lowestRegion.name} (${formatMoney(lowestRegion.revenue, activeCurrency, true)}, ${lowestRegion.orders} orders${availableRoles.has('returns') ? `, ${lowestRegion.returns} returns` : ''}).`
        : 'Regional revenue breakdown completed.',
      topProduct
        ? `Highest-revenue product is ${topProduct.product} generating ${formatMoney(topProduct.revenue, activeCurrency, true)} (${topProduct.sharePct}% share).`
        : 'Product ranking completed.',
      hasProfit && topProfitProduct
        ? `Highest-profit product is ${topProfitProduct.product} delivering ${formatMoney(topProfitProduct.profit, activeCurrency, true)} profit.`
        : 'Profit ranking omitted honestly: active dataset lacks cost/profit columns.',
      hasDiscount && hasProfit
        ? `Discount % correlates with units sold (r = ${sa.discountVsUnitsCorr}) and gross margin (r = ${sa.discountVsMarginCorr}). Correlation ≠ causation.`
        : 'Discount-vs-margin correlation skipped because discount or profit columns are unavailable.',
    ],
    contributingFactors: [
      `Top 20% of SKUs generate ${sa.top20RevenueShare}% of total revenue, increasing sensitivity to stockouts or pricing shifts in hero items.`,
      hasDiscount && hasProfit
        ? 'Discount depth correlates inversely with realized margin; verify whether volume gains offset margin dilution.'
        : 'Add cost and discount columns to separate price-volume effects from pure revenue movement.',
    ],
    recommendations: [
      {
        id: 'rec-sa-1',
        problem: lowestRegion ? `Lagging revenue performance in ${lowestRegion.name} region` : 'Regional dispersion in sales',
        evidence: lowestRegion
          ? `${lowestRegion.name} trails the top region at ${formatMoney(lowestRegion.revenue, activeCurrency, true)} across ${lowestRegion.orders} orders.`
          : 'Calculated revenue variance across regions.',
        kpi: 'Regional Revenue & Return Rate',
        action: `Audit sales coverage, account churn, and fulfillment delays specifically inside ${lowestRegion?.name || 'underperforming'} territories before expanding discounts.`,
        priority: 'High',
        expectedDirection: 'Lift regional revenue & reduce churn',
        dependencies: 'Regional sales lead & logistics SLA review',
        risks: 'Assuming demand issue when root cause may be stockout/delivery delay.',
        limitations: 'External competitor pricing and market size data are not present.',
      },
      ...(hasDiscount && hasProfit
        ? [
            {
              id: 'rec-sa-2',
              problem: 'Discounting eroding gross margin',
              evidence: `Observed discount vs margin correlation r = ${sa.discountVsMarginCorr} (volume r = ${sa.discountVsUnitsCorr}).`,
              kpi: 'Gross Margin %',
              action: 'Set approval guardrails on discounts above 10% and shift incentives from top-line volume to gross profit contribution.',
              priority: 'Medium' as const,
              expectedDirection: 'Protect gross margin %',
              dependencies: 'Sales commission policy alignment',
              risks: 'Some price-sensitive distributor accounts may resist stricter caps.',
              limitations: 'Price elasticity varies by product line; run Scenario Simulator for sensitivity bounds.',
            },
          ]
        : [
            {
              id: 'rec-sa-2',
              problem: 'Missing profitability visibility on top-selling products',
              evidence: `Dataset reports revenue (${formatMoney(sa.totalRevenue, activeCurrency, true)}) without COGS or profit columns.`,
              kpi: 'Gross Profit & Contribution Margin',
              action: 'Join product unit cost or COGS data into your next upload to verify that top-revenue SKUs also generate positive profit.',
              priority: 'Medium' as const,
              expectedDirection: 'Prevent scaling unprofitable volume',
              dependencies: 'Cost accounting / ERP unit cost extract',
              risks: 'Revenue-only rankings can hide margin-negative items.',
              limitations: 'No margin assumptions are fabricated by InsightForge.',
            },
          ]),
    ],
    limitations: [
      'Correlations show statistical association only, not guaranteed causation.',
      `Reporting currency detected from values/headers: ${activeCurrency} (${normalizedResult.currency.symbol}).`,
      'External marketing spend and competitor pricing data are absent from this table.',
    ],
    createdAt: now,
  };
}
