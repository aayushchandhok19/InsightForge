export type NavRoute =
  | 'overview'
  | 'problem-solver'
  | 'nifty-100'
  | 'universal-analyzer'
  | 'sales'
  | 'inventory'
  | 'supply-chain'
  | 'customers'
  | 'hr'
  | 'operations'
  | 'predictive'
  | 'scenario'
  | 'data-lab'
  | 'power-bi'
  | 'excel-reports'
  | 'report-generator'
  | 'projects'
  | 'settings';

export type DatasetSourceType =
  | 'synthetic_demo'
  | 'user_uploaded'
  | 'public_dataset';

export type DomainKey =
  | 'sales'
  | 'inventory'
  | 'supply_chain'
  | 'customer'
  | 'hr'
  | 'operations'
  | 'general';

export type DataRow = Record<string, string | number | boolean | null | undefined>;

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  organization: string;
  roleTitle: string;
  workspaceId: string;
  workspaceName: string;
  companyId?: string;
  companyName?: string;
  companyRole?: string;
  isDemo: boolean;
  piiMaskingDefault: boolean;
  createdAt: string;
}

export interface ProjectSummary {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  industry: string;
  datasetCount: number;
  analysisCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ColumnProfile {
  name: string;
  detectedType: 'number' | 'date' | 'string' | 'boolean';
  missingCount: number;
  missingPct: number;
  uniqueCount: number;
  sampleValues: string[];
  min?: number;
  max?: number;
  mean?: number;
  median?: number;
  stdDev?: number;
  outlierCount?: number;
  inconsistentFormatCount?: number;
}

export interface DataQualityReport {
  rowCount: number;
  columnCount: number;
  duplicateRowCount: number;
  totalMissingCells: number;
  missingCellPct: number;
  completenessScore: number;
  uniquenessScore: number;
  validityScore: number;
  overallScore: number;
  warnings: string[];
  columns: ColumnProfile[];
}

export interface DatasetMetadata {
  id: string;
  projectId: string;
  name: string;
  domain: DomainKey | 'unified';
  sourceType: DatasetSourceType;
  sourceName: string;
  sourceUrl?: string;
  license?: string;
  description: string;
  dateRangeStart?: string;
  dateRangeEnd?: string;
  rowCount: number;
  columnCount: number;
  columns: string[];
  isOriginal: boolean;
  parentDatasetId?: string;
  qualityScore: number;
  columnMapping?: Record<string, string>;
  createdAt: string;
}

export interface DatasetFull extends DatasetMetadata {
  rows: DataRow[];
}

export interface Recommendation {
  id: string;
  problem: string;
  evidence: string;
  kpi: string;
  action: string;
  priority: 'High' | 'Medium' | 'Low';
  expectedDirection: string;
  dependencies: string;
  risks: string;
  limitations: string;
}

export interface ChartSeriesPoint {
  name: string;
  [key: string]: string | number;
}

export interface ProblemSolverResult {
  id: string;
  question: string;
  domain: DomainKey;
  domainLabel: string;
  datasetId: string;
  datasetName: string;
  sourceType: DatasetSourceType;
  reportingPeriod: string;
  sufficientData: boolean;
  missingColumns: string[];
  dataQualitySummary: {
    overallScore: number;
    rowCount: number;
    missingPct: number;
    duplicateCount: number;
    notes: string[];
  };
  methodology: string;
  kpis: { label: string; value: string; context?: string }[];
  chartTitle: string;
  chartType: 'bar' | 'line' | 'pie' | 'composed';
  chartData: ChartSeriesPoint[];
  chartKeys: { key: string; label: string; color: string }[];
  tableColumns: string[];
  tableRows: Record<string, string | number>[];
  findings: string[];
  contributingFactors: string[];
  recommendations: Recommendation[];
  limitations: string[];
  aiEnhancedNarrative?: string;
  createdAt: string;
}

export interface AnalysisHistoryItem {
  id: string;
  projectId: string;
  datasetId: string;
  datasetName: string;
  domain: string;
  question: string;
  summary: string;
  sufficientData: boolean;
  createdAt: string;
}

export interface ReportHistoryItem {
  id: string;
  projectId: string;
  datasetId: string;
  datasetName: string;
  title: string;
  format: 'pdf' | 'xlsx' | 'csv';
  sectionsIncluded: number;
  createdAt: string;
}

export interface CleaningOperation {
  type:
    | 'remove_duplicates'
    | 'impute_missing_numeric'
    | 'impute_missing_categorical'
    | 'drop_missing_rows'
    | 'trim_whitespace'
    | 'standardize_case'
    | 'rename_column'
    | 'filter_outliers_iqr'
    | 'add_calculated_column';
  column?: string;
  strategy?: 'mean' | 'median' | 'zero' | 'mode' | 'unknown' | 'upper' | 'lower' | 'title';
  newName?: string;
  formula?: {
    targetName: string;
    leftCol: string;
    operator: '+' | '-' | '*' | '/';
    rightColOrValue: string;
    rightIsColumn: boolean;
  };
}

export interface ForecastEvaluation {
  modelName: string;
  targetMetric: string;
  trainSize: number;
  testSize: number;
  horizon: number;
  mae: number;
  rmse: number;
  mape: number;
  rSquared: number;
  points: {
    period: string;
    actual: number | null;
    predicted: number;
    split: 'train' | 'test' | 'forecast';
    lowerBound?: number;
    upperBound?: number;
  }[];
  features: string[];
  assumptions: string[];
  limitations: string[];
}

export interface ScenarioInputs {
  priceChangePct: number;
  inventoryHoldingCostReductionPct: number;
  deliveryTimeReductionDays: number;
  customerRetentionImprovementPts: number;
  absenteeismReductionPts: number;
  returnRateReductionPts: number;
  procurementQtyChangePct: number;
}

export interface ScenarioMetricComparison {
  metric: string;
  unit: string;
  baseline: number;
  scenario: number;
  delta: number;
  deltaPct: number;
  direction: 'favorable' | 'unfavorable' | 'neutral';
  basis: string;
}

export interface UnifiedDemoData {
  sales: DataRow[];
  inventory: DataRow[];
  supplyChain: DataRow[];
  customers: DataRow[];
  hr: DataRow[];
  operations: DataRow[];
}
