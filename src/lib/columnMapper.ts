import type { DataRow, DomainKey } from '../types/domain';
import { isDateString, parseSmartNumber } from './universalAnalyzer';

export type SemanticRole =
  | 'order_id'
  | 'order_date'
  | 'product'
  | 'sku'
  | 'category'
  | 'region'
  | 'channel'
  | 'salesperson'
  | 'units'
  | 'unit_price'
  | 'unit_cost'
  | 'revenue'
  | 'cogs'
  | 'gross_profit'
  | 'net_profit'
  | 'discount_pct'
  | 'returns'
  | 'customer_id'
  | 'customer_name'
  | 'email'
  | 'order_count'
  | 'recency_days'
  | 'lifetime_value'
  | 'complaints'
  | 'churned'
  | 'warehouse'
  | 'closing_stock'
  | 'reorder_level'
  | 'inventory_value'
  | 'stockout_events'
  | 'days_since_last_sale'
  | 'annual_cogs'
  | 'supplier'
  | 'carrier'
  | 'lead_time_days'
  | 'delay_days'
  | 'on_time'
  | 'defect_qty'
  | 'ordered_qty'
  | 'received_qty'
  | 'department'
  | 'active'
  | 'absent_days_ytd'
  | 'training_hours'
  | 'output_index'
  | 'facility'
  | 'actual_units'
  | 'target_units'
  | 'capacity_units'
  | 'waste_units'
  | 'operating_cost'
  | 'processing_hrs'
  | 'delivery_cycle_hrs';

export interface SemanticFieldDef {
  role: SemanticRole;
  label: string;
  domain: DomainKey;
  dataType: 'number' | 'date' | 'string' | 'boolean';
  aliases: string[];
  description: string;
}

export const SEMANTIC_FIELDS: SemanticFieldDef[] = [
  // Sales
  { role: 'order_id', label: 'Order / Invoice ID', domain: 'sales', dataType: 'string', aliases: ['order_id', 'invoice_no', 'invoice', 'bill_no', 'bill_id', 'txn_id', 'transaction_id', 'receipt_id', 'order_number'], description: 'Unique transaction identifier' },
  { role: 'order_date', label: 'Transaction / Bill Date', domain: 'sales', dataType: 'date', aliases: ['order_date', 'date', 'bill_date', 'invoice_date', 'txn_date', 'transaction_date', 'sale_date', 'sales_date', 'created_at', 'period', 'month', 'order_month'], description: 'Used for trend, growth, and forecasting' },
  { role: 'product', label: 'Product / Item Name', domain: 'sales', dataType: 'string', aliases: ['product', 'product_name', 'item', 'item_name', 'description', 'sku_name', 'merchandise', 'goods', 'product_title'], description: 'Product-level revenue & Pareto analysis' },
  { role: 'sku', label: 'SKU / Item Code', domain: 'inventory', dataType: 'string', aliases: ['sku', 'sku_code', 'item_code', 'product_code', 'product_id', 'part_no', 'part_number', 'barcode'], description: 'Inventory & SKU tracking key' },
  { role: 'category', label: 'Category / Segment', domain: 'sales', dataType: 'string', aliases: ['category', 'product_category', 'cat', 'segment', 'sub_category', 'subcategory', 'group', 'department_cat', 'line', 'product_line'], description: 'Category mix & drill-down' },
  { role: 'region', label: 'Region / Zone / Geography', domain: 'sales', dataType: 'string', aliases: ['region', 'zone', 'territory', 'area', 'state', 'country', 'city', 'location', 'branch', 'market', 'store_region'], description: 'Regional performance comparison' },
  { role: 'channel', label: 'Sales Channel', domain: 'sales', dataType: 'string', aliases: ['channel', 'sales_channel', 'platform', 'source', 'medium', 'store_type', 'distribution_channel'], description: 'Channel mix & conversion analysis' },
  { role: 'salesperson', label: 'Salesperson / Rep', domain: 'sales', dataType: 'string', aliases: ['salesperson', 'sales_rep', 'rep', 'agent', 'account_manager', 'seller', 'executive', 'emp_name'], description: 'Rep performance ranking' },
  { role: 'units', label: 'Quantity / Units Sold', domain: 'sales', dataType: 'number', aliases: ['units', 'qty', 'quantity', 'units_sold', 'volume', 'count', 'items_sold', 'order_qty', 'sold_qty'], description: 'Volume metrics and unit economics' },
  { role: 'unit_price', label: 'Unit Price / ASP', domain: 'sales', dataType: 'number', aliases: ['unit_price', 'price', 'selling_price', 'rate', 'mrp', 'asp', 'avg_price'], description: 'Price sensitivity & realized ASP' },
  { role: 'unit_cost', label: 'Unit Cost', domain: 'sales', dataType: 'number', aliases: ['unit_cost', 'cost_per_unit', 'purchase_price', 'landed_cost', 'buy_price', 'standard_cost'], description: 'Enables COGS & gross margin calculation' },
  { role: 'revenue', label: 'Revenue / Sales Amount', domain: 'sales', dataType: 'number', aliases: ['revenue', 'sales', 'total_sales', 'gross_sales', 'net_sales', 'amount', 'total_amount', 'turnover', 'gross_turnover', 'order_value', 'line_total', 'income', 'total_revenue'], description: 'Primary top-line revenue KPI' },
  { role: 'cogs', label: 'Cost of Goods Sold (COGS)', domain: 'sales', dataType: 'number', aliases: ['cogs', 'cost_of_goods', 'total_cost', 'cost', 'direct_cost', 'expense', 'expenses', 'spend_cost'], description: 'Used to compute Gross Profit when profit is absent' },
  { role: 'gross_profit', label: 'Gross Profit', domain: 'sales', dataType: 'number', aliases: ['gross_profit', 'profit', 'margin_amount', 'gp', 'contribution', 'gross_margin_value', 'earnings'], description: 'Realized profit & gross margin %' },
  { role: 'net_profit', label: 'Net Profit / Net Margin Amt', domain: 'sales', dataType: 'number', aliases: ['net_profit', 'net_income', 'net_margin', 'net_margin_amount', 'pat', 'ebitda', 'operating_profit'], description: 'Bottom-line net profitability' },
  { role: 'discount_pct', label: 'Discount % / Discount', domain: 'sales', dataType: 'number', aliases: ['discount_pct', 'discount_percent', 'discount', 'disc_pct', 'rebate_pct', 'markdown_pct'], description: 'Discount vs margin erosion correlation' },
  { role: 'returns', label: 'Returns / Refund Flag', domain: 'sales', dataType: 'number', aliases: ['returns', 'returned', 'return_qty', 'return_flag', 'refund', 'refunded', 'rto', 'is_returned'], description: 'Return rate tracking' },

  // Customer
  { role: 'customer_id', label: 'Customer / Buyer ID', domain: 'customer', dataType: 'string', aliases: ['customer_id', 'buyer_id', 'client_id', 'cust_id', 'account_id', 'member_id', 'user_id'], description: 'Unique customer key for retention & RFM' },
  { role: 'customer_name', label: 'Customer Name (PII)', domain: 'customer', dataType: 'string', aliases: ['customer_name', 'buyer_name', 'client_name', 'account_name', 'full_name', 'customer'], description: 'Masked in AI prompts by default' },
  { role: 'email', label: 'Customer Email (PII)', domain: 'customer', dataType: 'string', aliases: ['email', 'customer_email', 'buyer_email', 'contact_email'], description: 'Masked in AI prompts & exports when enabled' },
  { role: 'order_count', label: 'Order Count', domain: 'customer', dataType: 'number', aliases: ['order_count', 'orders', 'total_orders', 'purchase_count', 'frequency'], description: 'Repeat purchase rate & RFM Frequency' },
  { role: 'recency_days', label: 'Recency (Days Since Order)', domain: 'customer', dataType: 'number', aliases: ['recency_days', 'recency', 'days_since_last_order', 'inactive_days'], description: 'RFM Recency & dormancy signal' },
  { role: 'lifetime_value', label: 'Lifetime Value / Spend', domain: 'customer', dataType: 'number', aliases: ['lifetime_value', 'clv', 'ltv', 'total_spend', 'cumulative_spend', 'monetary'], description: 'Historical customer spend' },
  { role: 'complaints', label: 'Complaints Count', domain: 'customer', dataType: 'number', aliases: ['complaints', 'tickets', 'support_tickets', 'issues_count'], description: 'Service friction signal' },
  { role: 'churned', label: 'Churned / Inactive Flag', domain: 'customer', dataType: 'boolean', aliases: ['churned', 'is_churned', 'attrited', 'inactive', 'lost_customer', 'dormant'], description: 'Retention & churn rate KPI' },

  // Inventory
  { role: 'warehouse', label: 'Warehouse / Store', domain: 'inventory', dataType: 'string', aliases: ['warehouse', 'wh', 'store', 'depot', 'distribution_center', 'site', 'node'], description: 'Stock balance by location' },
  { role: 'closing_stock', label: 'Closing Stock / On-Hand', domain: 'inventory', dataType: 'number', aliases: ['closing_stock', 'stock_on_hand', 'on_hand', 'available_stock', 'current_stock', 'qty_on_hand', 'inventory_qty', 'stock'], description: 'Current inventory level' },
  { role: 'reorder_level', label: 'Reorder Point / Min Stock', domain: 'inventory', dataType: 'number', aliases: ['reorder_level', 'reorder_point', 'rop', 'min_stock', 'safety_stock', 'par_level'], description: 'Below-reorder stockout alert threshold' },
  { role: 'inventory_value', label: 'Inventory Value', domain: 'inventory', dataType: 'number', aliases: ['inventory_value', 'stock_value', 'carrying_value', 'valuation', 'on_hand_value'], description: 'Capital tied in inventory' },
  { role: 'stockout_events', label: 'Stockout Events', domain: 'inventory', dataType: 'number', aliases: ['stockout_events', 'stockouts', 'oos_count', 'out_of_stock_events'], description: 'Lost-sale stockout frequency' },
  { role: 'days_since_last_sale', label: 'Ageing / Days Since Sale', domain: 'inventory', dataType: 'number', aliases: ['days_since_last_sale', 'age_days', 'aging_days', 'days_idle', 'dormant_days'], description: 'Slow/dead stock identification' },
  { role: 'annual_cogs', label: 'Annual COGS (Inventory)', domain: 'inventory', dataType: 'number', aliases: ['annual_cogs', 'annual_consumption', 'yearly_cogs'], description: 'Inventory turnover & DIO numerator' },

  // Supply Chain
  { role: 'supplier', label: 'Supplier / Vendor', domain: 'supply_chain', dataType: 'string', aliases: ['supplier', 'vendor', 'supplier_name', 'vendor_name', 'manufacturer', 'partner'], description: 'Supplier OTIF scorecard' },
  { role: 'carrier', label: 'Carrier / Logistics Partner', domain: 'supply_chain', dataType: 'string', aliases: ['carrier', 'courier', 'transporter', 'logistics_partner', 'shipper', 'fleet'], description: 'Carrier transit delay comparison' },
  { role: 'lead_time_days', label: 'Actual Lead Time (Days)', domain: 'supply_chain', dataType: 'number', aliases: ['lead_time_days', 'lead_time', 'actual_lead_time', 'transit_days', 'delivery_days'], description: 'Procurement lead time KPI' },
  { role: 'delay_days', label: 'Delay Days', domain: 'supply_chain', dataType: 'number', aliases: ['delay_days', 'late_days', 'days_late', 'sla_breach_days'], description: 'Late shipment severity' },
  { role: 'on_time', label: 'On-Time Delivery Flag', domain: 'supply_chain', dataType: 'boolean', aliases: ['on_time', 'otif', 'delivered_on_time', 'is_on_time', 'sla_met'], description: 'On-Time Delivery %' },
  { role: 'defect_qty', label: 'Defect / Damaged Qty', domain: 'supply_chain', dataType: 'number', aliases: ['defect_qty', 'defects', 'damaged_qty', 'rejected_qty', 'scrap_qty'], description: 'Quality / defect rate %' },
  { role: 'ordered_qty', label: 'Ordered Qty (PO)', domain: 'supply_chain', dataType: 'number', aliases: ['ordered_qty', 'po_qty', 'order_quantity'], description: 'Fill rate denominator' },
  { role: 'received_qty', label: 'Received Qty (PO)', domain: 'supply_chain', dataType: 'number', aliases: ['received_qty', 'delivered_qty', 'grn_qty'], description: 'Fill rate numerator' },

  // HR
  { role: 'department', label: 'Department / Team', domain: 'hr', dataType: 'string', aliases: ['department', 'dept', 'team', 'business_unit', 'division', 'function'], description: 'Department turnover & absence breakdown' },
  { role: 'active', label: 'Active Employee Flag', domain: 'hr', dataType: 'boolean', aliases: ['active', 'is_active', 'employed', 'retention_status', 'current_employee'], description: 'Workforce attrition & retention' },
  { role: 'absent_days_ytd', label: 'Absent Days (YTD)', domain: 'hr', dataType: 'number', aliases: ['absent_days_ytd', 'absent_days', 'absence_days', 'leaves_unplanned', 'sick_days'], description: 'Absenteeism KPI' },
  { role: 'training_hours', label: 'Training Hours', domain: 'hr', dataType: 'number', aliases: ['training_hours', 'learning_hours', 'upskill_hrs', 'training_hrs'], description: 'Training vs output analysis' },
  { role: 'output_index', label: 'Output / Productivity Index', domain: 'hr', dataType: 'number', aliases: ['output_index', 'productivity_index', 'performance_score', 'kpi_score', 'efficiency_score'], description: 'Departmental productivity metric' },

  // Operations
  { role: 'facility', label: 'Facility / Plant / Hub', domain: 'operations', dataType: 'string', aliases: ['facility', 'plant', 'factory', 'hub', 'center', 'operations_unit'], description: 'Facility attainment comparison' },
  { role: 'actual_units', label: 'Actual Output Units', domain: 'operations', dataType: 'number', aliases: ['actual_units', 'output_units', 'produced_units', 'actual_output'], description: 'Throughput attainment numerator' },
  { role: 'target_units', label: 'Target Output Units', domain: 'operations', dataType: 'number', aliases: ['target_units', 'planned_units', 'target_output', 'goal_units'], description: 'Target attainment denominator' },
  { role: 'capacity_units', label: 'Rated Capacity Units', domain: 'operations', dataType: 'number', aliases: ['capacity_units', 'max_capacity', 'capacity', 'rated_capacity'], description: 'Capacity utilization denominator' },
  { role: 'waste_units', label: 'Waste / Rework Units', domain: 'operations', dataType: 'number', aliases: ['waste_units', 'scrap_units', 'rework_units', 'loss_units'], description: 'Waste rate %' },
  { role: 'operating_cost', label: 'Operating Cost', domain: 'operations', dataType: 'number', aliases: ['operating_cost', 'opex', 'facility_cost', 'run_cost', 'overhead_cost'], description: 'Cost per unit calculation' },
  { role: 'processing_hrs', label: 'Processing Time (Hours)', domain: 'operations', dataType: 'number', aliases: ['processing_hrs', 'processing_hours', 'process_time', 'handling_hrs'], description: 'Processing speed KPI' },
  { role: 'delivery_cycle_hrs', label: 'Delivery Cycle (Hours)', domain: 'operations', dataType: 'number', aliases: ['delivery_cycle_hrs', 'cycle_time_hrs', 'end_to_end_hrs', 'order_cycle_hrs'], description: 'Order-to-delivery cycle time' },
];

export type ColumnMapping = Partial<Record<SemanticRole, string>>;

function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .trim()
    .replace(/[%₹$€£()[\]/\\]/g, ' ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Automatically maps arbitrary user CSV/XLSX headers to canonical InsightForge semantic roles.
 * Prioritizes exact alias matches before substring heuristics, ensuring each source column is matched sensibly.
 */
export function autoDetectColumnMapping(columns: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const usedCols = new Set<string>();
  const normCols = columns.map((raw) => ({ raw, norm: normalizeHeader(raw) }));

  // Pass 1: exact normalized match against role or aliases
  for (const def of SEMANTIC_FIELDS) {
    const exactMatch = normCols.find(
      (c) => !usedCols.has(c.raw) && (c.norm === def.role || def.aliases.includes(c.norm))
    );
    if (exactMatch) {
      mapping[def.role] = exactMatch.raw;
      usedCols.add(exactMatch.raw);
    }
  }

  // Pass 2: high-confidence partial alias match (only aliases length >= 5 to avoid false positives)
  for (const def of SEMANTIC_FIELDS) {
    if (mapping[def.role]) continue;
    const partial = normCols.find((c) => {
      if (usedCols.has(c.raw)) return false;
      // Avoid mapping discount/profit/cost columns to generic 'revenue'
      if (def.role === 'revenue' && /(profit|margin|cost|cogs|discount|tax|unit_price|price)/.test(c.norm)) return false;
      if (def.role === 'gross_profit' && /(net_|pct|percent|margin_pct|rate)/.test(c.norm)) return false;
      if (def.role === 'cogs' && /(unit_cost|annual_cogs|operating_cost)/.test(c.norm)) return false;
      if (def.role === 'order_date' && /(last_sale|hire_date|birth)/.test(c.norm)) return false;
      return def.aliases.some((alias) => alias.length >= 5 && c.norm.includes(alias));
    });
    if (partial) {
      mapping[def.role] = partial.raw;
      usedCols.add(partial.raw);
    }
  }

  return mapping;
}

export type DetectedCurrency = 'INR' | 'USD' | 'EUR' | 'GBP';

export function detectCurrency(rows: DataRow[], mapping: ColumnMapping): { code: DetectedCurrency; symbol: string } {
  const moneyCols = [
    mapping.revenue,
    mapping.gross_profit,
    mapping.net_profit,
    mapping.unit_price,
    mapping.cogs,
    mapping.inventory_value,
    mapping.operating_cost,
  ].filter((c): c is string => Boolean(c));

  const counts: Record<DetectedCurrency, number> = { INR: 0, USD: 0, EUR: 0, GBP: 0 };
  const sample = rows.slice(0, 120);

  // Check column header hints first
  for (const col of moneyCols) {
    if (/₹|inr|rs\.?/i.test(col)) counts.INR += 5;
    if (/\$|usd/i.test(col)) counts.USD += 5;
    if (/€|eur/i.test(col)) counts.EUR += 5;
    if (/£|gbp/i.test(col)) counts.GBP += 5;
  }

  for (const r of sample) {
    for (const col of moneyCols) {
      const s = String(r[col] ?? '');
      if (s.includes('₹') || /\bINR\b|\bRs\.?\b/i.test(s)) counts.INR++;
      if (s.includes('$') || /\bUSD\b/i.test(s)) counts.USD++;
      if (s.includes('€') || /\bEUR\b/i.test(s)) counts.EUR++;
      if (s.includes('£') || /\bGBP\b/i.test(s)) counts.GBP++;
    }
  }

  const ordered = (Object.entries(counts) as [DetectedCurrency, number][]).sort((a, b) => b[1] - a[1]);
  const top = ordered[0][1] > 0 ? ordered[0][0] : 'USD';
  const symbols: Record<DetectedCurrency, string> = { INR: '₹', USD: '$', EUR: '€', GBP: '£' };
  return { code: top, symbol: symbols[top] };
}

export function formatMoney(value: number | null | undefined, currencyCode: DetectedCurrency = 'USD', compact = false): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'N/A';
  const symbols: Record<DetectedCurrency, string> = { INR: '₹', USD: '$', EUR: '€', GBP: '£' };
  const sym = symbols[currencyCode];
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);

  if (compact) {
    if (currencyCode === 'INR') {
      if (abs >= 1e7) return `${sign}${sym}${(abs / 1e7).toFixed(2)}Cr`;
      if (abs >= 1e5) return `${sign}${sym}${(abs / 1e5).toFixed(2)}L`;
      if (abs >= 1e3) return `${sign}${sym}${(abs / 1e3).toFixed(1)}K`;
    } else {
      if (abs >= 1e6) return `${sign}${sym}${(abs / 1e6).toFixed(2)}M`;
      if (abs >= 1e3) return `${sign}${sym}${(abs / 1e3).toFixed(1)}K`;
    }
  }
  const locale = currencyCode === 'INR' ? 'en-IN' : 'en-US';
  return `${sign}${sym}${abs.toLocaleString(locale, { maximumFractionDigits: abs >= 100 ? 0 : 2 })}`;
}

/**
 * Parses common real-world date formats (ISO YYYY-MM-DD, DD/MM/YYYY, MM/DD/YYYY, DD-MM-YYYY, "Dec 15, 2026", "15 Dec 2026", Excel serial numbers)
 * into normalized YYYY-MM-DD strings. Returns null if invalid.
 */
export function parseSmartDate(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
    // Excel 1900 epoch serial number
    const utcDays = Math.floor(raw - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : null;
  }
  const s = String(raw).trim();
  if (!s) return null;

  // ISO YYYY-MM-DD or YYYY/MM/DD
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) {
    const [, y, mo, da] = m;
    const mi = Number(mo);
    const di = Number(da);
    if (mi >= 1 && mi <= 12 && di >= 1 && di <= 31) {
      return `${y}-${String(mi).padStart(2, '0')}-${String(di).padStart(2, '0')}`;
    }
    return null;
  }

  // DD/MM/YYYY or MM/DD/YYYY or DD-MM-YYYY
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    let day = a;
    let month = b;
    // If second part > 12, it must be MM/DD/YYYY
    if (b > 12 && a <= 12) {
      month = a;
      day = b;
    } else if (a > 12 && b <= 12) {
      day = a;
      month = b;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const test = new Date(Date.UTC(y, month - 1, day));
      if (test.getUTCFullYear() === y && test.getUTCMonth() === month - 1 && test.getUTCDate() === day) {
        return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      }
    }
    return null;
  }

  // YYYY-MM
  if (/^\d{4}[-/]\d{2}$/.test(s)) {
    const [y, mo] = s.split(/[-/]/);
    if (Number(mo) >= 1 && Number(mo) <= 12) return `${y}-${mo}-01`;
    return null;
  }

  // Fallback textual dates ("Dec 15, 2026", "15 Dec 2026")
  if (isDateString(s)) {
    const ts = Date.parse(s);
    if (Number.isFinite(ts)) return new Date(ts).toISOString().slice(0, 10);
  }
  return null;
}

export function detectBusinessDomains(mapping: ColumnMapping): { primary: DomainKey; scores: Record<DomainKey, number> } {
  const scores: Record<DomainKey, number> = {
    sales: 0,
    inventory: 0,
    supply_chain: 0,
    customer: 0,
    hr: 0,
    operations: 0,
    general: 0,
  };
  for (const def of SEMANTIC_FIELDS) {
    if (mapping[def.role]) {
      scores[def.domain] += def.role === 'revenue' || def.role === 'closing_stock' || def.role === 'supplier' || def.role === 'churned' || def.role === 'department' || def.role === 'capacity_units' ? 3 : 1;
    }
  }
  const ranked = (Object.entries(scores) as [DomainKey, number][]).sort((a, b) => b[1] - a[1]);
  return {
    primary: ranked[0][1] > 0 ? ranked[0][0] : 'general',
    scores,
  };
}

export interface NormalizedDatasetResult {
  rows: DataRow[];
  availableRoles: Set<SemanticRole>;
  lineage: Partial<Record<SemanticRole, string>>;
  currency: { code: DetectedCurrency; symbol: string };
  primaryDomain: DomainKey;
  domainScores: Record<DomainKey, number>;
  dateRange: { start: string | null; end: string | null; label: string };
  invalidDateCount: number;
  invalidNumericCount: number;
  hasProfitBasis: boolean;
  profitBasisNote: string;
}

function parseBool(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v;
  if (v === null || v === undefined) return null;
  const s = String(v).trim().toLowerCase();
  if (['true', 'yes', 'y', '1', 'returned', 'churned', 'active', 'on-time', 'on time'].includes(s)) return true;
  if (['false', 'no', 'n', '0', 'not returned', 'retained', 'inactive', 'exited', 'late', 'delayed'].includes(s)) return false;
  return null;
}

/**
 * Produces canonically keyed rows based on the active user/auto column mapping.
 * Crucially, it NEVER synthesizes missing profit/cost/discount/domain columns as zeros —
 * callers inspect `availableRoles` and `hasProfitBasis` to know what metrics are legally computable.
 */
export function normalizeRowsWithMapping(rows: DataRow[], mapping: ColumnMapping): NormalizedDatasetResult {
  const availableRoles = new Set<SemanticRole>();
  const lineage: Partial<Record<SemanticRole, string>> = {};
  for (const def of SEMANTIC_FIELDS) {
    const srcCol = mapping[def.role];
    if (srcCol) {
      availableRoles.add(def.role);
      lineage[def.role] = srcCol;
    }
  }

  const currency = detectCurrency(rows, mapping);
  const { primary: primaryDomain, scores: domainScores } = detectBusinessDomains(mapping);

  // Profit basis is valid ONLY if gross_profit, net_profit, OR (revenue + cogs), OR (units + unit_price/revenue + unit_cost) exist
  const hasDirectProfit = availableRoles.has('gross_profit') || availableRoles.has('net_profit');
  const hasRevMinusCogs = availableRoles.has('revenue') && availableRoles.has('cogs');
  const hasUnitMargin = availableRoles.has('unit_cost') && availableRoles.has('units') && (availableRoles.has('revenue') || availableRoles.has('unit_price'));
  const hasProfitBasis = hasDirectProfit || hasRevMinusCogs || hasUnitMargin;

  let profitBasisNote = 'Not available — map Gross Profit, Net Profit, COGS, or Unit Cost column to unlock margin analysis.';
  if (availableRoles.has('gross_profit')) {
    profitBasisNote = `Directly summed from "${mapping.gross_profit}".`;
  } else if (availableRoles.has('net_profit')) {
    profitBasisNote = `Derived from Net Profit column "${mapping.net_profit}".`;
  } else if (hasRevMinusCogs) {
    profitBasisNote = `Calculated as Revenue ("${mapping.revenue}") − COGS ("${mapping.cogs}").`;
  } else if (hasUnitMargin) {
    profitBasisNote = `Calculated as Revenue − (Units "${mapping.units}" × Unit Cost "${mapping.unit_cost}").`;
  }

  let invalidDateCount = 0;
  let invalidNumericCount = 0;
  const dates: string[] = [];

  const normalizedRows: DataRow[] = rows.map((raw) => {
    const out: DataRow = {};
    for (const def of SEMANTIC_FIELDS) {
      const srcCol = mapping[def.role];
      if (!srcCol) continue;
      const val = raw[srcCol];
      if (def.dataType === 'number') {
        if (val === null || val === undefined || String(val).trim() === '') {
          out[def.role] = null;
        } else {
          const n = parseSmartNumber(val);
          if (n === null) {
            invalidNumericCount++;
            out[def.role] = null;
          } else {
            out[def.role] = n;
          }
        }
      } else if (def.dataType === 'date') {
        if (val === null || val === undefined || String(val).trim() === '') {
          out[def.role] = null;
        } else {
          const parsed = parseSmartDate(val);
          if (!parsed) {
            invalidDateCount++;
            out[def.role] = null;
          } else {
            out[def.role] = parsed;
            if (def.role === 'order_date') dates.push(parsed);
          }
        }
      } else if (def.dataType === 'boolean') {
        out[def.role] = parseBool(val);
      } else {
        out[def.role] = val === null || val === undefined ? '' : String(val).trim();
      }
    }

    // Derive revenue ONLY if units * unit_price are both genuinely mapped and revenue isn't
    if (!availableRoles.has('revenue') && availableRoles.has('units') && availableRoles.has('unit_price')) {
      const u = typeof out.units === 'number' ? out.units : null;
      const p = typeof out.unit_price === 'number' ? out.unit_price : null;
      if (u !== null && p !== null) out.revenue = Math.round(u * p * 100) / 100;
    }

    // Derive gross_profit ONLY when a genuine profit basis exists
    if (!availableRoles.has('gross_profit') && hasProfitBasis) {
      if (availableRoles.has('net_profit') && typeof out.net_profit === 'number') {
        out.gross_profit = out.net_profit;
      } else if (hasRevMinusCogs && typeof out.revenue === 'number' && typeof out.cogs === 'number') {
        out.gross_profit = Math.round((out.revenue - out.cogs) * 100) / 100;
      } else if (hasUnitMargin && typeof out.revenue === 'number' && typeof out.units === 'number' && typeof out.unit_cost === 'number') {
        out.gross_profit = Math.round((out.revenue - out.units * out.unit_cost) * 100) / 100;
      }
    }

    // Derive order_month if order_date exists
    if (typeof out.order_date === 'string' && out.order_date.length >= 7) {
      out.month = out.order_date.slice(0, 7);
    }

    // Normalize returned flag for Sales analytics compatibility
    if (availableRoles.has('returns')) {
      const rVal = raw[mapping.returns!];
      const boolVal = parseBool(rVal);
      if (boolVal !== null) out.returned = boolVal;
      else if (typeof out.returns === 'number') out.returned = out.returns > 0;
    }

    // Normalize profit_margin_pct per row if revenue & gross_profit exist
    if (hasProfitBasis && typeof out.revenue === 'number' && out.revenue > 0 && typeof out.gross_profit === 'number') {
      out.gross_margin_pct = Math.round((out.gross_profit / out.revenue) * 10000) / 100;
    }

    return out;
  });

  if (!availableRoles.has('revenue') && availableRoles.has('units') && availableRoles.has('unit_price')) {
    availableRoles.add('revenue');
    lineage.revenue = `Computed: "${mapping.units}" × "${mapping.unit_price}"`;
  }
  if (hasProfitBasis && !availableRoles.has('gross_profit')) {
    availableRoles.add('gross_profit');
    lineage.gross_profit = profitBasisNote;
  }

  dates.sort();
  const start = dates[0] || null;
  const end = dates[dates.length - 1] || null;
  const label = start && end ? `${start} to ${end}` : 'Cross-sectional (no date column)';

  return {
    rows: normalizedRows,
    availableRoles,
    lineage,
    currency,
    primaryDomain,
    domainScores,
    dateRange: { start, end, label },
    invalidDateCount,
    invalidNumericCount,
    hasProfitBasis,
    profitBasisNote,
  };
}

export interface MappedKPI {
  id: string;
  label: string;
  available: boolean;
  numericValue: number | null;
  formattedValue: string;
  formula: string;
  sourceColumns: string[];
  missingReason?: string;
}

/**
 * Computes executive KPIs strictly from mapped columns — never returns fake $0 or 0%
 * when the underlying columns are unavailable in the user's file.
 */
export function computeMappedKPIs(rawRows: DataRow[], mapping: ColumnMapping): {
  kpis: Record<string, MappedKPI>;
  normalized: NormalizedDatasetResult;
} {
  const normalized = normalizeRowsWithMapping(rawRows, mapping);
  const { rows, availableRoles, lineage, currency, hasProfitBasis, profitBasisNote } = normalized;
  const round2 = (n: number) => Math.round(n * 100) / 100;

  const hasRevenue = availableRoles.has('revenue');
  const totalRevenue = hasRevenue
    ? round2(rows.reduce((s, r) => s + (typeof r.revenue === 'number' ? r.revenue : 0), 0))
    : null;

  const totalProfit = hasProfitBasis
    ? round2(rows.reduce((s, r) => s + (typeof r.gross_profit === 'number' ? r.gross_profit : 0), 0))
    : null;

  const marginPct =
    hasProfitBasis && totalRevenue !== null && totalRevenue > 0 && totalProfit !== null
      ? round2((totalProfit / totalRevenue) * 100)
      : null;

  const hasUnits = availableRoles.has('units');
  const totalUnits = hasUnits
    ? round2(rows.reduce((s, r) => s + (typeof r.units === 'number' ? r.units : 0), 0))
    : null;

  const orderCount = availableRoles.has('order_id')
    ? new Set(rows.map((r) => String(r.order_id ?? '')).filter(Boolean)).size
    : rows.length;

  const aov = hasRevenue && totalRevenue !== null && orderCount > 0 ? round2(totalRevenue / orderCount) : null;

  const kpis: Record<string, MappedKPI> = {
    totalRevenue: {
      id: 'totalRevenue',
      label: 'Total Revenue',
      available: hasRevenue && totalRevenue !== null,
      numericValue: totalRevenue,
      formattedValue: totalRevenue !== null ? formatMoney(totalRevenue, currency.code, true) : 'Unavailable',
      formula: hasRevenue ? `SUM(${lineage.revenue})` : 'Requires Revenue (or Units × Unit Price) column',
      sourceColumns: mapping.revenue ? [mapping.revenue] : [mapping.units, mapping.unit_price].filter((x): x is string => Boolean(x)),
      missingReason: hasRevenue ? undefined : 'No revenue or sales amount column mapped.',
    },
    grossProfit: {
      id: 'grossProfit',
      label: 'Gross Profit',
      available: hasProfitBasis && totalProfit !== null,
      numericValue: totalProfit,
      formattedValue: totalProfit !== null ? formatMoney(totalProfit, currency.code, true) : 'Unavailable',
      formula: hasProfitBasis ? profitBasisNote : 'Requires Gross Profit, Net Profit, COGS, or Unit Cost column',
      sourceColumns: [mapping.gross_profit, mapping.net_profit, mapping.cogs, mapping.unit_cost].filter((x): x is string => Boolean(x)),
      missingReason: hasProfitBasis ? undefined : 'No profit or cost column found in uploaded file.',
    },
    grossMarginPct: {
      id: 'grossMarginPct',
      label: 'Gross Margin %',
      available: marginPct !== null,
      numericValue: marginPct,
      formattedValue: marginPct !== null ? `${marginPct}%` : 'Unavailable',
      formula: marginPct !== null ? '(Gross Profit / Total Revenue) × 100' : 'Requires both Revenue and Profit/Cost columns',
      sourceColumns: [mapping.revenue, mapping.gross_profit, mapping.cogs, mapping.unit_cost].filter((x): x is string => Boolean(x)),
      missingReason: marginPct !== null ? undefined : 'Cannot compute margin without profit or cost data.',
    },
    totalUnits: {
      id: 'totalUnits',
      label: 'Units Sold',
      available: hasUnits && totalUnits !== null,
      numericValue: totalUnits,
      formattedValue: totalUnits !== null ? totalUnits.toLocaleString() : 'Unavailable',
      formula: hasUnits ? `SUM(${mapping.units})` : 'Requires Quantity / Units column',
      sourceColumns: mapping.units ? [mapping.units] : [],
      missingReason: hasUnits ? undefined : 'No units or quantity column mapped.',
    },
    aov: {
      id: 'aov',
      label: availableRoles.has('order_id') ? 'Avg Order Value' : 'Avg Row Value',
      available: aov !== null,
      numericValue: aov,
      formattedValue: aov !== null ? formatMoney(aov, currency.code, false) : 'Unavailable',
      formula: aov !== null ? (availableRoles.has('order_id') ? `Revenue / DISTINCT(${mapping.order_id})` : 'Revenue / Total Rows') : 'Requires Revenue column',
      sourceColumns: [mapping.revenue, mapping.order_id].filter((x): x is string => Boolean(x)),
      missingReason: aov !== null ? undefined : 'No revenue column mapped.',
    },
  };

  return { kpis, normalized };
}
