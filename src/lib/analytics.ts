import type { DataRow, ScenarioInputs, ScenarioMetricComparison } from '../types/domain';
import { parseSmartNumber } from './universalAnalyzer';

export function num(v: unknown): number {
  return parseSmartNumber(v) ?? 0;
}

export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  const variance = values.reduce((s, x) => s + (x - m) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

export function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return 0;
  const mx = mean(xs.slice(0, n));
  const my = mean(ys.slice(0, n));
  let numSum = 0;
  let dx2 = 0;
  let dy2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    numSum += dx * dy;
    dx2 += dx * dx;
    dy2 += dy * dy;
  }
  const denom = Math.sqrt(dx2 * dy2);
  return denom === 0 ? 0 : round2(numSum / denom);
}

export function findColumn(columns: string[], candidates: string[]): string | undefined {
  const lowerMap = new Map(columns.map((c) => [c.toLowerCase().replace(/[^a-z0-9]/g, ''), c]));
  for (const cand of candidates) {
    const norm = cand.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (lowerMap.has(norm)) return lowerMap.get(norm);
  }
  for (const cand of candidates) {
    const norm = cand.toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const [k, orig] of lowerMap.entries()) {
      if (k.includes(norm)) return orig;
    }
  }
  return undefined;
}

export function formatCurrency(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

export function formatExactCurrency(v: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(v);
}

export function maskPII(val: string, enabled: boolean): string {
  if (!enabled || !val) return val;
  if (val.includes('@')) {
    const [local, domain] = val.split('@');
    return `${local.slice(0, 2)}***@${domain}`;
  }
  if (/^Account \d+/.test(val)) return `Acct-***${val.slice(-3)}`;
  if (/^CUST-\d+/.test(val)) return `CUST-***${val.slice(-2)}`;
  return val;
}

export interface ExecutiveKPIs {
  totalSales: number;
  totalOrders: number;
  avgOrderValue: number;
  grossProfit: number;
  grossMarginPct: number;
  returnRatePct: number;
  inventoryTurnover: number;
  stockoutRatePct: number;
  customerRetentionPct: number;
  onTimeDeliveryPct: number;
  employeeTurnoverPct: number;
  avgOperatingCostPerUnit: number;
}

export function computeExecutiveKPIs(data: {
  sales: DataRow[];
  inventory: DataRow[];
  supplyChain: DataRow[];
  customers: DataRow[];
  hr: DataRow[];
  operations: DataRow[];
}): ExecutiveKPIs {
  const totalSales = round2(data.sales.reduce((s, r) => s + num(r.revenue), 0));
  const totalOrders = data.sales.length;
  const avgOrderValue = totalOrders > 0 ? round2(totalSales / totalOrders) : 0;
  const grossProfit = round2(data.sales.reduce((s, r) => s + num(r.gross_profit), 0));
  const grossMarginPct = totalSales > 0 ? round2((grossProfit / totalSales) * 100) : 0;
  const returnedOrders = data.sales.filter((r) => String(r.returned).toLowerCase() === 'yes' || r.returned === true).length;
  const returnRatePct = totalOrders > 0 ? round2((returnedOrders / totalOrders) * 100) : 0;

  const totalCOGS = data.sales.reduce((s, r) => s + num(r.cogs), 0);
  const totalInvValue = data.inventory.reduce((s, r) => s + num(r.inventory_value), 0);
  const inventoryTurnover = totalInvValue > 0 ? round2((totalCOGS * (12 / 18)) / totalInvValue) : 0;
  const stockoutItems = data.inventory.filter((r) => num(r.stockout_events) > 0).length;
  const stockoutRatePct = data.inventory.length > 0 ? round2((stockoutItems / data.inventory.length) * 100) : 0;

  const activeCust = data.customers.filter((r) => String(r.churned).toLowerCase() !== 'yes').length;
  const customerRetentionPct = data.customers.length > 0 ? round2((activeCust / data.customers.length) * 100) : 0;

  const onTimeCount = data.supplyChain.filter((r) => String(r.on_time).toLowerCase() === 'yes').length;
  const onTimeDeliveryPct = data.supplyChain.length > 0 ? round2((onTimeCount / data.supplyChain.length) * 100) : 0;

  const exitedCount = data.hr.filter((r) => String(r.active).toLowerCase() === 'no').length;
  const employeeTurnoverPct = data.hr.length > 0 ? round2((exitedCount / data.hr.length) * 100) : 0;

  const totalOpCost = data.operations.reduce((s, r) => s + num(r.operating_cost), 0);
  const totalUnitsProd = data.operations.reduce((s, r) => s + num(r.actual_units), 0);
  const avgOperatingCostPerUnit = totalUnitsProd > 0 ? round2(totalOpCost / totalUnitsProd) : 0;

  return {
    totalSales,
    totalOrders,
    avgOrderValue,
    grossProfit,
    grossMarginPct,
    returnRatePct,
    inventoryTurnover,
    stockoutRatePct,
    customerRetentionPct,
    onTimeDeliveryPct,
    employeeTurnoverPct,
    avgOperatingCostPerUnit,
  };
}

export function computeSalesAnalytics(sales: DataRow[]) {
  const byMonth = new Map<string, { month: string; revenue: number; grossProfit: number; orders: number; units: number; returns: number }>();
  const byProduct = new Map<string, { product: string; category: string; revenue: number; profit: number; units: number }>();
  const byCategory = new Map<string, { name: string; revenue: number; profit: number; orders: number }>();
  const byRegion = new Map<string, { name: string; revenue: number; profit: number; orders: number; returns: number }>();
  const bySalesperson = new Map<string, { name: string; revenue: number; orders: number; discountSum: number }>();

  const discounts: number[] = [];
  const unitsArr: number[] = [];
  const margins: number[] = [];

  for (const r of sales) {
    const m = String(r.month || String(r.order_date || '').slice(0, 7) || 'Unknown');
    const rev = num(r.revenue);
    const gp = num(r.gross_profit);
    const u = num(r.units_sold);
    const disc = num(r.discount_pct);
    const ret = String(r.returned).toLowerCase() === 'yes' ? 1 : 0;

    if (!byMonth.has(m)) byMonth.set(m, { month: m, revenue: 0, grossProfit: 0, orders: 0, units: 0, returns: 0 });
    const me = byMonth.get(m)!;
    me.revenue = round2(me.revenue + rev);
    me.grossProfit = round2(me.grossProfit + gp);
    me.orders += 1;
    me.units += u;
    me.returns += ret;

    const prod = String(r.product || 'Unknown');
    const cat = String(r.category || 'General');
    if (!byProduct.has(prod)) byProduct.set(prod, { product: prod, category: cat, revenue: 0, profit: 0, units: 0 });
    const pe = byProduct.get(prod)!;
    pe.revenue = round2(pe.revenue + rev);
    pe.profit = round2(pe.profit + gp);
    pe.units += u;

    if (!byCategory.has(cat)) byCategory.set(cat, { name: cat, revenue: 0, profit: 0, orders: 0 });
    const ce = byCategory.get(cat)!;
    ce.revenue = round2(ce.revenue + rev);
    ce.profit = round2(ce.profit + gp);
    ce.orders += 1;

    const reg = String(r.region || 'Unknown');
    if (!byRegion.has(reg)) byRegion.set(reg, { name: reg, revenue: 0, profit: 0, orders: 0, returns: 0 });
    const re = byRegion.get(reg)!;
    re.revenue = round2(re.revenue + rev);
    re.profit = round2(re.profit + gp);
    re.orders += 1;
    re.returns += ret;

    const sp = String(r.salesperson || 'Unassigned');
    if (!bySalesperson.has(sp)) bySalesperson.set(sp, { name: sp, revenue: 0, orders: 0, discountSum: 0 });
    const se = bySalesperson.get(sp)!;
    se.revenue = round2(se.revenue + rev);
    se.orders += 1;
    se.discountSum += disc;

    discounts.push(disc);
    unitsArr.push(u);
    margins.push(rev > 0 ? (gp / rev) * 100 : 0);
  }

  const monthlyTrend = [...byMonth.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((m, i, arr) => ({
      ...m,
      momGrowthPct: i > 0 && arr[i - 1].revenue > 0 ? round2(((m.revenue - arr[i - 1].revenue) / arr[i - 1].revenue) * 100) : 0,
    }));

  const productsSorted = [...byProduct.values()].sort((a, b) => b.revenue - a.revenue);
  const totalRev = productsSorted.reduce((s, p) => s + p.revenue, 0);
  let cumulative = 0;
  const paretoProducts = productsSorted.map((p) => {
    cumulative += p.revenue;
    return {
      ...p,
      sharePct: totalRev > 0 ? round2((p.revenue / totalRev) * 100) : 0,
      cumulativePct: totalRev > 0 ? round2((cumulative / totalRev) * 100) : 0,
    };
  });

  const top20Count = Math.max(1, Math.ceil(paretoProducts.length * 0.2));
  const top20RevenueShare = totalRev > 0 ? round2((paretoProducts.slice(0, top20Count).reduce((s, p) => s + p.revenue, 0) / totalRev) * 100) : 0;

  return {
    monthlyTrend,
    products: paretoProducts,
    categories: [...byCategory.values()].sort((a, b) => b.revenue - a.revenue),
    regions: [...byRegion.values()].sort((a, b) => b.revenue - a.revenue),
    salespeople: [...bySalesperson.values()]
      .map((s) => ({
        name: s.name,
        revenue: s.revenue,
        orders: s.orders,
        avgOrderValue: s.orders > 0 ? round2(s.revenue / s.orders) : 0,
        avgDiscountPct: s.orders > 0 ? round2(s.discountSum / s.orders) : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue),
    discountVsUnitsCorr: pearsonCorrelation(discounts, unitsArr),
    discountVsMarginCorr: pearsonCorrelation(discounts, margins),
    top20RevenueShare,
    totalRevenue: round2(totalRev),
  };
}

export function computeInventoryAnalytics(inventory: DataRow[]) {
  const totalValue = round2(inventory.reduce((s, r) => s + num(r.inventory_value), 0));
  const totalSoldUnits = inventory.reduce((s, r) => s + num(r.units_sold), 0);
  const totalCOGSApprox = inventory.reduce((s, r) => s + num(r.units_sold) * num(r.unit_cost), 0);
  const totalStockoutEvents = inventory.reduce((s, r) => s + num(r.stockout_events), 0);
  const deadStockItems = inventory.filter((r) => num(r.days_since_last_sale) > 90);
  const slowMovingItems = inventory.filter((r) => num(r.days_since_last_sale) > 45 && num(r.days_since_last_sale) <= 90);
  const belowReorder = inventory.filter((r) => num(r.closing_stock) < num(r.reorder_level));
  const excessStock = inventory.filter((r) => num(r.closing_stock) > num(r.reorder_level) * 2.2);

  // ABC by annual consumption value (units_sold * unit_cost)
  const enriched = inventory.map((r) => {
    const annualVal = num(r.units_sold) * num(r.unit_cost);
    const cv = num(r.avg_daily_demand) > 0 ? num(r.demand_std_dev) / num(r.avg_daily_demand) : 0;
    return { ...r, annualVal, cv };
  });
  enriched.sort((a, b) => b.annualVal - a.annualVal);
  let cum = 0;
  const totalAnnualVal = enriched.reduce((s, e) => s + e.annualVal, 0);

  const abcCounts = { A: 0, B: 0, C: 0 };
  const xyzCounts = { X: 0, Y: 0, Z: 0 };
  const classified = enriched.map((e) => {
    cum += e.annualVal;
    const pct = totalAnnualVal > 0 ? (cum / totalAnnualVal) * 100 : 100;
    const abc = pct <= 70 ? 'A' : pct <= 90 ? 'B' : 'C';
    const xyz = e.cv <= 0.25 ? 'X' : e.cv <= 0.5 ? 'Y' : 'Z';
    abcCounts[abc]++;
    xyzCounts[xyz]++;
    return {
      sku: String((e as DataRow).sku),
      product: String((e as DataRow).product),
      warehouse: String((e as DataRow).warehouse),
      closingStock: num((e as DataRow).closing_stock),
      reorderLevel: num((e as DataRow).reorder_level),
      inventoryValue: round2(num((e as DataRow).inventory_value)),
      stockoutEvents: num((e as DataRow).stockout_events),
      daysSinceLastSale: num((e as DataRow).days_since_last_sale),
      leadTimeDays: num((e as DataRow).lead_time_days),
      abc,
      xyz,
      matrix: `${abc}${xyz}`,
      cv: round2(e.cv),
    };
  });

  // Ageing buckets
  const ageing = [
    { bucket: '0–30 days', count: 0, value: 0 },
    { bucket: '31–60 days', count: 0, value: 0 },
    { bucket: '61–90 days', count: 0, value: 0 },
    { bucket: '90+ days (Dead)', count: 0, value: 0 },
  ];
  for (const r of inventory) {
    const d = num(r.days_since_last_sale);
    const val = num(r.inventory_value);
    const idx = d <= 30 ? 0 : d <= 60 ? 1 : d <= 90 ? 2 : 3;
    ageing[idx].count += 1;
    ageing[idx].value = round2(ageing[idx].value + val);
  }

  const byWarehouseMap = new Map<string, { warehouse: string; value: number; stockouts: number; deadCount: number }>();
  for (const r of inventory) {
    const wh = String(r.warehouse);
    if (!byWarehouseMap.has(wh)) byWarehouseMap.set(wh, { warehouse: wh, value: 0, stockouts: 0, deadCount: 0 });
    const entry = byWarehouseMap.get(wh)!;
    entry.value = round2(entry.value + num(r.inventory_value));
    entry.stockouts += num(r.stockout_events);
    if (num(r.days_since_last_sale) > 90) entry.deadCount += 1;
  }

  const avgTurnover = totalValue > 0 ? round2((totalCOGSApprox * (12 / 18)) / totalValue) : 0;
  const dio = avgTurnover > 0 ? round2(365 / avgTurnover) : 0;

  return {
    totalValue,
    totalSoldUnits,
    avgTurnover,
    dio,
    totalStockoutEvents,
    deadStockCount: deadStockItems.length,
    deadStockValue: round2(deadStockItems.reduce((s, r) => s + num(r.inventory_value), 0)),
    slowMovingCount: slowMovingItems.length,
    belowReorderCount: belowReorder.length,
    excessStockCount: excessStock.length,
    abcCounts,
    xyzCounts,
    ageing,
    byWarehouse: [...byWarehouseMap.values()],
    classified,
  };
}

export function computeSupplyChainAnalytics(supplyChain: DataRow[]) {
  const bySupplier = new Map<
    string,
    {
      supplier: string;
      pos: number;
      cost: number;
      onTime: number;
      ordered: number;
      received: number;
      defects: number;
      leadTimeSum: number;
      delaySum: number;
    }
  >();
  const byCarrier = new Map<string, { carrier: string; shipments: number; onTime: number; avgDelay: number; delaySum: number }>();
  let totalPick = 0;
  let totalPack = 0;
  let totalTransit = 0;

  for (const r of supplyChain) {
    const sup = String(r.supplier);
    if (!bySupplier.has(sup)) {
      bySupplier.set(sup, { supplier: sup, pos: 0, cost: 0, onTime: 0, ordered: 0, received: 0, defects: 0, leadTimeSum: 0, delaySum: 0 });
    }
    const se = bySupplier.get(sup)!;
    se.pos += 1;
    se.cost = round2(se.cost + num(r.procurement_cost));
    if (String(r.on_time).toLowerCase() === 'yes') se.onTime += 1;
    se.ordered += num(r.ordered_qty);
    se.received += num(r.received_qty);
    se.defects += num(r.defect_qty);
    se.leadTimeSum += num(r.actual_days);
    se.delaySum += num(r.delay_days);

    const car = String(r.carrier);
    if (!byCarrier.has(car)) byCarrier.set(car, { carrier: car, shipments: 0, onTime: 0, avgDelay: 0, delaySum: 0 });
    const ce = byCarrier.get(car)!;
    ce.shipments += 1;
    if (String(r.on_time).toLowerCase() === 'yes') ce.onTime += 1;
    ce.delaySum += num(r.delay_days);

    totalPick += num(r.pick_hrs);
    totalPack += num(r.pack_hrs);
    totalTransit += num(r.transit_hrs);
  }

  const n = Math.max(1, supplyChain.length);
  const suppliers = [...bySupplier.values()]
    .map((s) => ({
      supplier: s.supplier,
      pos: s.pos,
      procurementCost: s.cost,
      onTimePct: round2((s.onTime / Math.max(1, s.pos)) * 100),
      fillRatePct: round2((s.received / Math.max(1, s.ordered)) * 100),
      defectRatePct: round2((s.defects / Math.max(1, s.ordered)) * 100),
      avgLeadTime: round2(s.leadTimeSum / Math.max(1, s.pos)),
      avgDelay: round2(s.delaySum / Math.max(1, s.pos)),
    }))
    .sort((a, b) => a.onTimePct - b.onTimePct);

  const carriers = [...byCarrier.values()].map((c) => ({
    carrier: c.carrier,
    shipments: c.shipments,
    onTimePct: round2((c.onTime / Math.max(1, c.shipments)) * 100),
    avgDelay: round2(c.delaySum / Math.max(1, c.shipments)),
  }));

  const stageBreakdown = [
    { stage: 'Order Picking', avgHours: round2(totalPick / n) },
    { stage: 'Packing & QC', avgHours: round2(totalPack / n) },
    { stage: 'Carrier Transit', avgHours: round2(totalTransit / n) },
  ];

  const totalCost = round2(supplyChain.reduce((s, r) => s + num(r.procurement_cost), 0));
  const onTimePct = round2((supplyChain.filter((r) => String(r.on_time).toLowerCase() === 'yes').length / n) * 100);
  const totalDefects = supplyChain.reduce((s, r) => s + num(r.defect_qty), 0);
  const totalOrdered = supplyChain.reduce((s, r) => s + num(r.ordered_qty), 0);
  const defectRatePct = round2((totalDefects / Math.max(1, totalOrdered)) * 100);
  const avgLeadTime = round2(supplyChain.reduce((s, r) => s + num(r.actual_days), 0) / n);

  return {
    totalPOs: supplyChain.length,
    totalCost,
    onTimePct,
    defectRatePct,
    avgLeadTime,
    suppliers,
    carriers,
    stageBreakdown,
  };
}

export function computeCustomerAnalytics(customers: DataRow[], sales: DataRow[]) {
  const total = customers.length;
  const returning = customers.filter((c) => num(c.order_count) > 1).length;
  const churned = customers.filter((c) => String(c.churned).toLowerCase() === 'yes').length;
  const retentionPct = total > 0 ? round2(((total - churned) / total) * 100) : 0;
  const repeatRatePct = total > 0 ? round2((returning / total) * 100) : 0;
  const totalRevenue = round2(customers.reduce((s, c) => s + num(c.total_spent), 0));
  const avgCLV = total > 0 ? round2(totalRevenue / total) : 0;
  const totalComplaints = customers.reduce((s, c) => s + num(c.complaints_count), 0);
  const totalReturns = customers.reduce((s, c) => s + num(c.returns_count), 0);

  // RFM Quintile Scoring (simplified tertile/quartile bands so small datasets stay balanced)
  const recencies = customers.map((c) => num(c.recency_days)).sort((a, b) => a - b);
  const freqs = customers.map((c) => num(c.order_count)).sort((a, b) => a - b);
  const mons = customers.map((c) => num(c.total_spent)).sort((a, b) => a - b);
  const q = (arr: number[], p: number) => arr[Math.min(arr.length - 1, Math.floor(arr.length * p))] ?? 0;

  const scoreHigh = (v: number, arr: number[]) => (v >= q(arr, 0.75) ? 4 : v >= q(arr, 0.5) ? 3 : v >= q(arr, 0.25) ? 2 : 1);
  const scoreLow = (v: number, arr: number[]) => (v <= q(arr, 0.25) ? 4 : v <= q(arr, 0.5) ? 3 : v <= q(arr, 0.75) ? 2 : 1);

  const segmentCounts = new Map<string, { segment: string; count: number; revenue: number }>();
  const rfmCustomers = customers.map((c) => {
    const R = scoreLow(num(c.recency_days), recencies);
    const F = scoreHigh(num(c.order_count), freqs);
    const M = scoreHigh(num(c.total_spent), mons);
    const label =
      R >= 3 && F >= 3 && M >= 3
        ? 'Champions'
        : R >= 3 && F >= 2
          ? 'Loyal Active'
          : R <= 2 && F >= 3
            ? 'At-Risk High Value'
            : R <= 2 && M <= 2
              ? 'Dormant / Churn Risk'
              : 'Promising / Growth';
    if (!segmentCounts.has(label)) segmentCounts.set(label, { segment: label, count: 0, revenue: 0 });
    const se = segmentCounts.get(label)!;
    se.count += 1;
    se.revenue = round2(se.revenue + num(c.total_spent));
    return {
      customerId: String(c.customer_id),
      customerName: String(c.customer_name),
      email: String(c.email),
      region: String(c.region),
      tier: String(c.segment),
      orders: num(c.order_count),
      spent: round2(num(c.total_spent)),
      recencyDays: num(c.recency_days),
      rfmScore: `${R}${F}${M}`,
      rfmSegment: label,
      returns: num(c.returns_count),
      complaints: num(c.complaints_count),
    };
  });

  // Cohort retention (by signup quarter, showing % active in order months 0..3+)
  const cohortMap = new Map<string, { cohort: string; size: number; m0: number; m1: number; m2: number; m3: number }>();
  for (const c of customers) {
    const sd = String(c.signup_date || '2025-07-01');
    const yr = sd.slice(0, 4);
    const mo = Number(sd.slice(5, 7));
    const qLabel = `${yr}-Q${Math.ceil(mo / 3)}`;
    if (!cohortMap.has(qLabel)) cohortMap.set(qLabel, { cohort: qLabel, size: 0, m0: 0, m1: 0, m2: 0, m3: 0 });
    const co = cohortMap.get(qLabel)!;
    co.size += 1;
    const custOrders = sales.filter((s) => s.customer_id === c.customer_id);
    if (custOrders.length >= 1) co.m0 += 1;
    if (custOrders.length >= 2) co.m1 += 1;
    if (custOrders.length >= 3) co.m2 += 1;
    if (custOrders.length >= 4) co.m3 += 1;
  }
  const cohorts = [...cohortMap.values()]
    .sort((a, b) => a.cohort.localeCompare(b.cohort))
    .map((c) => ({
      cohort: c.cohort,
      customers: c.size,
      o1Pct: round2((c.m0 / Math.max(1, c.size)) * 100),
      o2Pct: round2((c.m1 / Math.max(1, c.size)) * 100),
      o3Pct: round2((c.m2 / Math.max(1, c.size)) * 100),
      o4PlusPct: round2((c.m3 / Math.max(1, c.size)) * 100),
    }));

  return {
    total,
    returning,
    newOnly: total - returning,
    churned,
    retentionPct,
    repeatRatePct,
    avgCLV,
    totalComplaints,
    totalReturns,
    rfmSegments: [...segmentCounts.values()].sort((a, b) => b.revenue - a.revenue),
    rfmCustomers,
    cohorts,
  };
}

export function computeHRAnalytics(hr: DataRow[]) {
  const totalHeadcount = hr.length;
  const activeCount = hr.filter((r) => String(r.active).toLowerCase() === 'yes').length;
  const exitedCount = totalHeadcount - activeCount;
  const turnoverPct = totalHeadcount > 0 ? round2((exitedCount / totalHeadcount) * 100) : 0;
  const avgAbsentDays = round2(mean(hr.map((r) => num(r.absent_days_ytd))));
  const avgTrainingHrs = round2(mean(hr.map((r) => num(r.training_hours))));
  const avgOutputIdx = round2(mean(hr.map((r) => num(r.output_index))));
  const avgTimeToHire = round2(mean(hr.map((r) => num(r.time_to_hire_days))));
  const totalMonthlyPayroll = round2(hr.filter((r) => String(r.active).toLowerCase() === 'yes').reduce((s, r) => s + num(r.monthly_cost), 0));

  const byDept = new Map<
    string,
    { dept: string; headcount: number; exited: number; absentSum: number; trainSum: number; outputSum: number; tthSum: number; costSum: number }
  >();
  for (const r of hr) {
    const d = String(r.department);
    if (!byDept.has(d)) byDept.set(d, { dept: d, headcount: 0, exited: 0, absentSum: 0, trainSum: 0, outputSum: 0, tthSum: 0, costSum: 0 });
    const e = byDept.get(d)!;
    e.headcount += 1;
    if (String(r.active).toLowerCase() === 'no') e.exited += 1;
    e.absentSum += num(r.absent_days_ytd);
    e.trainSum += num(r.training_hours);
    e.outputSum += num(r.output_index);
    e.tthSum += num(r.time_to_hire_days);
    if (String(r.active).toLowerCase() === 'yes') e.costSum += num(r.monthly_cost);
  }

  const departments = [...byDept.values()].map((d) => ({
    department: d.dept,
    headcount: d.headcount,
    exited: d.exited,
    turnoverPct: round2((d.exited / Math.max(1, d.headcount)) * 100),
    avgAbsentDays: round2(d.absentSum / Math.max(1, d.headcount)),
    avgTrainingHours: round2(d.trainSum / Math.max(1, d.headcount)),
    avgOutputIndex: round2(d.outputSum / Math.max(1, d.headcount)),
    avgTimeToHire: round2(d.tthSum / Math.max(1, d.headcount)),
    monthlyPayroll: d.costSum,
  }));

  const trainingVsOutputCorr = pearsonCorrelation(
    hr.map((r) => num(r.training_hours)),
    hr.map((r) => num(r.output_index))
  );
  const absentVsTurnoverCorr = pearsonCorrelation(
    hr.map((r) => num(r.absent_days_ytd)),
    hr.map((r) => (String(r.active).toLowerCase() === 'no' ? 1 : 0))
  );

  return {
    totalHeadcount,
    activeCount,
    exitedCount,
    turnoverPct,
    avgAbsentDays,
    avgTrainingHrs,
    avgOutputIdx,
    avgTimeToHire,
    totalMonthlyPayroll,
    departments: departments.sort((a, b) => b.turnoverPct - a.turnoverPct),
    trainingVsOutputCorr,
    absentVsTurnoverCorr,
  };
}

export function computeOperationsAnalytics(operations: DataRow[]) {
  const totalTarget = operations.reduce((s, r) => s + num(r.target_units), 0);
  const totalActual = operations.reduce((s, r) => s + num(r.actual_units), 0);
  const totalCapacity = operations.reduce((s, r) => s + num(r.capacity_units), 0);
  const totalWaste = operations.reduce((s, r) => s + num(r.waste_units), 0);
  const totalDefects = operations.reduce((s, r) => s + num(r.defect_units), 0);
  const totalCost = round2(operations.reduce((s, r) => s + num(r.operating_cost), 0));

  const byFacility = new Map<
    string,
    { facility: string; actual: number; target: number; capacity: number; waste: number; defects: number; cost: number; procSum: number; cycleSum: number; count: number }
  >();
  const byMonth = new Map<string, { month: string; actual: number; target: number; utilizationSum: number; count: number }>();
  const bottleneckCounts = new Map<string, number>();

  for (const r of operations) {
    const fac = String(r.facility);
    if (!byFacility.has(fac)) {
      byFacility.set(fac, { facility: fac, actual: 0, target: 0, capacity: 0, waste: 0, defects: 0, cost: 0, procSum: 0, cycleSum: 0, count: 0 });
    }
    const fe = byFacility.get(fac)!;
    fe.actual += num(r.actual_units);
    fe.target += num(r.target_units);
    fe.capacity += num(r.capacity_units);
    fe.waste += num(r.waste_units);
    fe.defects += num(r.defect_units);
    fe.cost += num(r.operating_cost);
    fe.procSum += num(r.order_processing_hrs);
    fe.cycleSum += num(r.delivery_cycle_hrs);
    fe.count += 1;

    const mo = String(r.month);
    if (!byMonth.has(mo)) byMonth.set(mo, { month: mo, actual: 0, target: 0, utilizationSum: 0, count: 0 });
    const me = byMonth.get(mo)!;
    me.actual += num(r.actual_units);
    me.target += num(r.target_units);
    me.utilizationSum += num(r.utilization_pct);
    me.count += 1;

    const bn = String(r.bottleneck_stage || 'Unspecified');
    bottleneckCounts.set(bn, (bottleneckCounts.get(bn) || 0) + 1);
  }

  return {
    totalTarget,
    totalActual,
    attainmentPct: totalTarget > 0 ? round2((totalActual / totalTarget) * 100) : 0,
    avgUtilizationPct: totalCapacity > 0 ? round2((totalActual / totalCapacity) * 100) : 0,
    wasteRatePct: totalActual > 0 ? round2((totalWaste / totalActual) * 100) : 0,
    defectRatePct: totalActual > 0 ? round2((totalDefects / totalActual) * 100) : 0,
    costPerUnit: totalActual > 0 ? round2(totalCost / totalActual) : 0,
    avgProcessingHrs: round2(mean(operations.map((r) => num(r.order_processing_hrs)))),
    avgDeliveryCycleHrs: round2(mean(operations.map((r) => num(r.delivery_cycle_hrs)))),
    facilities: [...byFacility.values()].map((f) => ({
      facility: f.facility,
      attainmentPct: round2((f.actual / Math.max(1, f.target)) * 100),
      utilizationPct: round2((f.actual / Math.max(1, f.capacity)) * 100),
      wasteRatePct: round2((f.waste / Math.max(1, f.actual)) * 100),
      defectRatePct: round2((f.defects / Math.max(1, f.actual)) * 100),
      costPerUnit: round2(f.cost / Math.max(1, f.actual)),
      avgProcessingHrs: round2(f.procSum / Math.max(1, f.count)),
      avgDeliveryCycleHrs: round2(f.cycleSum / Math.max(1, f.count)),
    })),
    monthlyTrend: [...byMonth.values()]
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((m) => ({
        month: m.month,
        actual: m.actual,
        target: m.target,
        utilizationPct: round2(m.utilizationSum / Math.max(1, m.count)),
      })),
    bottlenecks: [...bottleneckCounts.entries()]
      .map(([stage, occurrences]) => ({ stage, occurrences }))
      .sort((a, b) => b.occurrences - a.occurrences),
  };
}

// Business Scenario Simulator (hypothetical sensitivity math grounded in actual baseline!)
export function runScenarioSimulation(
  baseline: ExecutiveKPIs,
  invValue: number,
  monthlyPayroll: number,
  inputs: ScenarioInputs
): ScenarioMetricComparison[] {
  // Price elasticity assumption: -0.65 (every +1% price change alters volume by -0.65%)
  const volumeFactor = 1 + inputs.priceChangePct * -0.0065;
  const retentionBoostFactor = 1 + inputs.customerRetentionImprovementPts * 0.012;
  const returnDropBenefit = 1 + inputs.returnRateReductionPts * 0.005;
  const procScaleFactor = 1 + inputs.procurementQtyChangePct * 0.01;

  const baseRevenue = baseline.totalSales;
  const scenRevenue = round2(baseRevenue * (1 + inputs.priceChangePct / 100) * volumeFactor * retentionBoostFactor);

  // Gross Profit recalculation holding base COGS per unit proportional to volume
  const baseCOGS = baseRevenue - baseline.grossProfit;
  const scenCOGS = baseCOGS * volumeFactor * retentionBoostFactor * (1 + Math.max(0, inputs.procurementQtyChangePct) * 0.0015);
  const scenGrossProfit = round2(scenRevenue - scenCOGS + baseRevenue * (inputs.returnRateReductionPts / 100) * 0.35);
  const scenMarginPct = scenRevenue > 0 ? round2((scenGrossProfit / scenRevenue) * 100) : 0;

  // Annualized inventory holding cost baseline (approx 22% of inventory value)
  const baseHoldingCost = round2(invValue * 0.22);
  const scenHoldingCost = round2(baseHoldingCost * (1 - inputs.inventoryHoldingCostReductionPct / 100) * (0.65 + 0.35 * procScaleFactor));

  // Return Rate
  const scenReturnRate = Math.max(0, round2(baseline.returnRatePct - inputs.returnRateReductionPts));

  // On-Time Delivery improves with lead/delivery time reduction
  const scenOTD = Math.min(99.5, Math.max(40, round2(baseline.onTimeDeliveryPct + inputs.deliveryTimeReductionDays * 2.4)));

  // Customer Retention
  const scenRetention = Math.min(99, Math.max(20, round2(baseline.customerRetentionPct + inputs.customerRetentionImprovementPts)));

  // Estimated annualized productivity impact of reducing absenteeism (illustrative labor utilization basis)
  const annualPayroll = monthlyPayroll * 12;
  const baseAbsenteeismCost = round2(annualPayroll * 0.045);
  const scenAbsenteeismCost = round2(baseAbsenteeismCost * Math.max(0.25, 1 - inputs.absenteeismReductionPts * 0.14));

  const row = (
    metric: string,
    unit: string,
    b: number,
    s: number,
    higherIsBetter: boolean,
    basis: string
  ): ScenarioMetricComparison => {
    const delta = round2(s - b);
    const deltaPct = b !== 0 ? round2((delta / b) * 100) : 0;
    const direction =
      Math.abs(delta) < 0.01 ? 'neutral' : (delta > 0 && higherIsBetter) || (delta < 0 && !higherIsBetter) ? 'favorable' : 'unfavorable';
    return { metric, unit, baseline: round2(b), scenario: round2(s), delta, deltaPct, direction, basis };
  };

  return [
    row(
      'Projected Period Revenue',
      '$',
      baseRevenue,
      scenRevenue,
      true,
      'Elasticity assumption: -0.65 volume response per +1% price change; +1.2% volume per +1pt retention.'
    ),
    row(
      'Projected Gross Profit',
      '$',
      baseline.grossProfit,
      scenGrossProfit,
      true,
      `Assumes unit COGS scales with volume and ${returnDropBenefit.toFixed(3)}x recovery factor from fewer returns.`
    ),
    row('Gross Margin', '%', baseline.grossMarginPct, scenMarginPct, true, 'Scenario gross profit divided by scenario revenue.'),
    row(
      'Annual Inventory Holding Cost',
      '$',
      baseHoldingCost,
      scenHoldingCost,
      false,
      'Baseline assumed at 22% annual carrying rate of current closing inventory value.'
    ),
    row('Product Return Rate', '%', baseline.returnRatePct, scenReturnRate, false, 'Direct percentage-point reduction scenario.'),
    row('On-Time Delivery Rate', '%', baseline.onTimeDeliveryPct, scenOTD, true, 'Model assumes +2.4 pts OTD per 1 day of cycle reduction (capped at 99.5%).'),
    row('Customer Retention Rate', '%', baseline.customerRetentionPct, scenRetention, true, 'Direct percentage-point retention scenario.'),
    row(
      'Est. Annual Absenteeism Cost',
      '$',
      baseAbsenteeismCost,
      scenAbsenteeismCost,
      false,
      'Illustrative basis: 4.5% of active payroll adjusted by reduced absence days.'
    ),
  ];
}
