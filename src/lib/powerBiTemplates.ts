export interface PowerBITemplate {
  id: string;
  title: string;
  focus: string;
  audience: string;
  factTable: string;
  dimensions: string[];
  visuals: string[];
  slicers: string[];
  drillThrough: string;
}

export const POWER_BI_TEMPLATES: PowerBITemplate[] = [
  {
    id: 'pbi-exec',
    title: 'Dashboard 1: Executive Business Intelligence',
    focus: 'Consolidated revenue, order volume, gross margin, growth trends, and operational KPI scorecards.',
    audience: 'C-Suite, Operations Directors, Business Heads',
    factTable: 'Fact_Sales',
    dimensions: ['Dim_Date', 'Dim_Product', 'Dim_Customer', 'Dim_Region'],
    visuals: ['KPI Summary Strip (Revenue, Gross Margin %, AOV, Orders)', 'Monthly Revenue & YoY Growth Combo Chart', 'Regional Profit Matrix', 'Channel Contribution Donut'],
    slicers: ['Date Range (Year / Quarter / Month)', 'Region', 'Channel', 'Customer Segment'],
    drillThrough: 'Right-click any Region or Month -> Drill through to Sales Detail Table.',
  },
  {
    id: 'pbi-sales',
    title: 'Dashboard 2: Sales Intelligence',
    focus: 'Daily/monthly sales velocity, Pareto product concentration, salesperson performance, discounts, and return impact.',
    audience: 'Sales Managers, Commercial Analysts',
    factTable: 'Fact_Sales',
    dimensions: ['Dim_Date', 'Dim_Product', 'Dim_Customer'],
    visuals: ['Pareto Cumulative Revenue Curve', 'Discount % vs Units Sold Scatter', 'Salesperson League Table (Revenue vs Avg Discount)', 'Seasonality Heatmap'],
    slicers: ['Category', 'Salesperson', 'Discount Band', 'Returned Flag'],
    drillThrough: 'Drill through by Product SKU to view historical pricing and return orders.',
  },
  {
    id: 'pbi-inv-sc',
    title: 'Dashboard 3: Inventory & Supply Chain',
    focus: 'Inventory turnover, DIO, stockout frequency, ABC/XYZ matrix, supplier OTIF scorecards, and delivery delays.',
    audience: 'Supply Chain Managers, Procurement Leads, Warehouse Heads',
    factTable: 'Fact_Inventory & Fact_PurchaseOrders',
    dimensions: ['Dim_Date', 'Dim_Product', 'Dim_Supplier', 'Dim_Warehouse'],
    visuals: ['ABC × XYZ Matrix Heatmap', 'Stockout Events by Warehouse Bar Chart', 'Supplier On-Time Delivery vs Defect Rate Scatter', 'Inventory Ageing Buckets'],
    slicers: ['Warehouse', 'Supplier', 'ABC Class', 'Carrier'],
    drillThrough: 'Drill through on any Supplier to inspect delayed PO line items.',
  },
  {
    id: 'pbi-customer',
    title: 'Dashboard 4: Customer Intelligence',
    focus: 'Retention rate, repeat purchasing, RFM segmentation, churn indicators, returns, and complaint analysis.',
    audience: 'CRM Leads, Customer Success Managers',
    factTable: 'Fact_Sales & Dim_Customer',
    dimensions: ['Dim_Date', 'Dim_Customer'],
    visuals: ['RFM Segment Treemap (Revenue & Count)', 'Signup Cohort Retention Matrix', 'New vs Returning Revenue Stacked Area', 'Complaints vs Churn Flag Table'],
    slicers: ['Customer Segment', 'Region', 'RFM Label', 'Signup Quarter'],
    drillThrough: 'Drill through by Account ID (masked where PII protection enabled) to order history.',
  },
  {
    id: 'pbi-hr-ops',
    title: 'Dashboard 5: HR & Operations Efficiency',
    focus: 'Headcount, department turnover, absenteeism, training hours, facility capacity utilization, waste, and bottlenecks.',
    audience: 'HR Business Partners, Plant & Fulfillment Managers',
    factTable: 'Fact_HR & Fact_Operations',
    dimensions: ['Dim_Date', 'Dim_Warehouse'],
    visuals: ['Department Turnover & Absenteeism Cluster Bar', 'Training Hours vs Output Index Scatter', 'Facility Capacity Utilization Gauge', 'Bottleneck Stage Frequency Bar'],
    slicers: ['Department', 'Facility', 'Role Level', 'Period'],
    drillThrough: 'Drill through by Facility to inspect monthly cost-per-unit variance.',
  },
];

export const STAR_SCHEMA_TABLES = [
  { name: 'Fact_Sales', type: 'Fact', pk: 'order_id', fks: ['order_date -> Dim_Date', 'sku -> Dim_Product', 'customer_id -> Dim_Customer'] },
  { name: 'Fact_Inventory', type: 'Fact', pk: 'sku + warehouse', fks: ['sku -> Dim_Product', 'warehouse -> Dim_Warehouse'] },
  { name: 'Fact_PurchaseOrders', type: 'Fact', pk: 'po_id', fks: ['order_date -> Dim_Date', 'supplier -> Dim_Supplier', 'warehouse -> Dim_Warehouse'] },
  { name: 'Fact_Operations', type: 'Fact', pk: 'month + facility', fks: ['facility -> Dim_Warehouse'] },
  { name: 'Dim_Date', type: 'Dimension', pk: 'Date', fks: [] },
  { name: 'Dim_Product', type: 'Dimension', pk: 'sku', fks: [] },
  { name: 'Dim_Customer', type: 'Dimension', pk: 'customer_id', fks: [] },
  { name: 'Dim_Supplier', type: 'Dimension', pk: 'supplier', fks: [] },
  { name: 'Dim_Warehouse', type: 'Dimension', pk: 'warehouse', fks: [] },
];

export const DAX_MEASURES = [
  {
    category: 'Sales & Time Intelligence',
    name: 'Total Revenue',
    formula: `Total Revenue = SUM(Fact_Sales[revenue])`,
  },
  {
    category: 'Sales & Time Intelligence',
    name: 'Gross Margin %',
    formula: `Gross Margin % = DIVIDE(SUM(Fact_Sales[gross_profit]), [Total Revenue], 0)`,
  },
  {
    category: 'Sales & Time Intelligence',
    name: 'Revenue MoM %',
    formula: `Revenue MoM % =
VAR PrevMonth = CALCULATE([Total Revenue], DATEADD(Dim_Date[Date], -1, MONTH))
RETURN DIVIDE([Total Revenue] - PrevMonth, PrevMonth, BLANK())`,
  },
  {
    category: 'Sales & Time Intelligence',
    name: 'Rolling 3M Revenue',
    formula: `Rolling 3M Revenue =
CALCULATE(
    [Total Revenue],
    DATESINPERIOD(Dim_Date[Date], MAX(Dim_Date[Date]), -3, MONTH)
)`,
  },
  {
    category: 'Inventory & Supply Chain',
    name: 'Inventory Turnover',
    formula: `Inventory Turnover =
DIVIDE(SUM(Fact_Sales[cogs]) * (12 / 18), SUM(Fact_Inventory[inventory_value]), 0)`,
  },
  {
    category: 'Inventory & Supply Chain',
    name: 'Days Inventory Outstanding (DIO)',
    formula: `DIO = DIVIDE(365, [Inventory Turnover], BLANK())`,
  },
  {
    category: 'Inventory & Supply Chain',
    name: 'On-Time Delivery %',
    formula: `OTD % =
DIVIDE(
    CALCULATE(COUNTROWS(Fact_PurchaseOrders), Fact_PurchaseOrders[on_time] = "Yes"),
    COUNTROWS(Fact_PurchaseOrders),
    0
)`,
  },
  {
    category: 'Customer & Workforce',
    name: 'Customer Retention %',
    formula: `Retention % =
DIVIDE(
    CALCULATE(COUNTROWS(Dim_Customer), Dim_Customer[churned] = "No"),
    COUNTROWS(Dim_Customer),
    0
)`,
  },
  {
    category: 'Customer & Workforce',
    name: 'Employee Turnover %',
    formula: `Employee Turnover % =
DIVIDE(
    CALCULATE(COUNTROWS(Fact_HR), Fact_HR[active] = "No"),
    COUNTROWS(Fact_HR),
    0
)`,
  },
];

export const POWER_QUERY_M_SCRIPT = `let
    // Step 1: Point to your exported InsightForge CSV folder
    Source = Csv.Document(File.Contents("C:\\InsightForge_Exports\\Fact_Sales.csv"), [Delimiter=",", Encoding=65001, QuoteStyle=QuoteStyle.None]),
    PromotedHeaders = Table.PromoteHeaders(Source, [PromoteAllScalars=true]),
    TypedColumns = Table.TransformColumnTypes(PromotedHeaders, {
        {"order_id", type text},
        {"order_date", type date},
        {"units_sold", Int64.Type},
        {"unit_price", type number},
        {"unit_cost", type number},
        {"discount_pct", type number},
        {"revenue", type number},
        {"cogs", type number},
        {"gross_profit", type number}
    }),
    TrimmedText = Table.TransformColumns(TypedColumns, {{"region", Text.Trim, type text}, {"category", Text.Trim, type text}}),
    CleanNulls = Table.ReplaceValue(TrimmedText, null, 0, Replacer.ReplaceValue, {"discount_pct"})
in
    CleanNulls`;

export const POSTGRESQL_SCHEMA_DDL = `-- InsightForge Production PostgreSQL Schema (compatible with SQLite dev store)
CREATE TABLE users (
  id UUID PRIMARY KEY,
  email VARCHAR(180) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  is_demo BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE user_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  full_name VARCHAR(100) NOT NULL,
  organization VARCHAR(120),
  role_title VARCHAR(80),
  pii_masking_default BOOLEAN DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE workspaces (
  id UUID PRIMARY KEY,
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE projects (
  id UUID PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  industry VARCHAR(100),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE datasets (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(140) NOT NULL,
  domain VARCHAR(40) NOT NULL,
  source_type VARCHAR(30) NOT NULL,
  row_count INT NOT NULL,
  column_count INT NOT NULL,
  quality_score NUMERIC(5,2),
  is_original BOOLEAN DEFAULT TRUE,
  parent_dataset_id UUID,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE analysis_results (
  id UUID PRIMARY KEY,
  session_id UUID NOT NULL,
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  dataset_id UUID NOT NULL,
  domain VARCHAR(40) NOT NULL,
  question TEXT NOT NULL,
  sufficient_data BOOLEAN NOT NULL,
  result_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE reports (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dataset_id UUID NOT NULL,
  title VARCHAR(200) NOT NULL,
  format VARCHAR(10) NOT NULL,
  sections_included INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_datasets_project ON datasets(project_id);
CREATE INDEX idx_analysis_owner ON analysis_results(owner_user_id);`;
