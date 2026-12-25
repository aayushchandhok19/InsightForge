import type { DataRow, UnifiedDemoData } from '../types/domain';

// Deterministic Mulberry32 PRNG so synthetic demo datasets are reproducible & testable
function createRng(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, arr: T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const REGIONS = ['North', 'South', 'East', 'West'];
const CHANNELS = ['Direct B2B', 'E-Commerce', 'Distributor', 'Retail Store'];
const SALESPEOPLE = [
  'R. Kulkarni',
  'M. Nair',
  'A. Deshmukh',
  'S. Chatterjee',
  'D. Mehta',
  'K. Iyer',
  'T. Verma',
  'P. Joshi',
];

const CATEGORIES: { name: string; products: { sku: string; name: string; price: number; cost: number }[] }[] = [
  {
    name: 'Industrial Supplies',
    products: [
      { sku: 'IND-101', name: 'Hydraulic Valve Kit', price: 245, cost: 148 },
      { sku: 'IND-102', name: 'Bearing Assembly Pro', price: 185, cost: 109 },
      { sku: 'IND-103', name: 'Thermal Gasket Pack', price: 78, cost: 41 },
      { sku: 'IND-104', name: 'Pneumatic Control Unit', price: 420, cost: 268 },
    ],
  },
  {
    name: 'Office Equipment',
    products: [
      { sku: 'OFF-201', name: 'Ergonomic Task Chair', price: 320, cost: 186 },
      { sku: 'OFF-202', name: 'Dual Monitor Arm', price: 140, cost: 72 },
      { sku: 'OFF-203', name: 'Smart Conference Hub', price: 590, cost: 365 },
      { sku: 'OFF-204', name: 'Modular Filing Cabinet', price: 260, cost: 158 },
    ],
  },
  {
    name: 'Packaging & Logistics',
    products: [
      { sku: 'PKG-301', name: 'Corrugated Bulk Box (50)', price: 95, cost: 52 },
      { sku: 'PKG-302', name: 'Stretch Wrap Roll Case', price: 120, cost: 74 },
      { sku: 'PKG-303', name: 'Thermal Shipping Labels', price: 64, cost: 31 },
      { sku: 'PKG-304', name: 'Pallet Strapping Kit', price: 210, cost: 124 },
    ],
  },
  {
    name: 'Electronics & Sensors',
    products: [
      { sku: 'ELC-401', name: 'Barcode Scanner Pro', price: 290, cost: 162 },
      { sku: 'ELC-402', name: 'IoT Temp Sensor Node', price: 165, cost: 88 },
      { sku: 'ELC-403', name: 'Warehouse Tablet Dock', price: 340, cost: 218 },
      { sku: 'ELC-404', name: 'RFID Inventory Tag Pack', price: 112, cost: 54 },
    ],
  },
];

const WAREHOUSES = ['WH-West (Mumbai)', 'WH-North (Delhi)', 'WH-South (Bengaluru)', 'WH-East (Kolkata)'];
const SUPPLIERS = [
  'Bharat Precision Ltd',
  'Meridian Components',
  'Apex Polymer Works',
  'Vanguard Tech Supply',
  'Eastern Logistics Corp',
  'Vertex Packaging Co',
  'Deccan Industrial Goods',
  'Solstice Hardware',
];
const CARRIERS = ['BlueDart Freight', 'Delhivery Cargo', 'Gati Express', 'SafeExpress'];
const DEPARTMENTS = ['Operations', 'Sales', 'Supply Chain', 'Warehouse', 'Customer Support', 'Analytics & IT'];

let cachedDemo: UnifiedDemoData | null = null;

export function getSyntheticDemoData(): UnifiedDemoData {
  if (cachedDemo) return cachedDemo;
  const rng = createRng(20261224);

  // Build 110 customer profiles first
  const customerPool = Array.from({ length: 110 }, (_, idx) => {
    const id = `CUST-${String(1001 + idx)}`;
    const region = pick(rng, REGIONS);
    const segment = rng() < 0.22 ? 'Enterprise' : rng() < 0.62 ? 'Mid-Market' : 'SMB';
    const signupMonth = Math.floor(rng() * 14); // 0..13 from Jul 2025
    const signupDate = addMonthsISO('2025-07-01', signupMonth);
    return {
      customer_id: id,
      customer_name: `Account ${1001 + idx}`,
      email: `ops-buyer-${1001 + idx}@example-client.invalid`,
      region,
      segment,
      signup_date: signupDate,
      churnTendency: region === 'East' ? 0.36 : segment === 'SMB' ? 0.28 : 0.14,
    };
  });

  // 1. Generate 450 Sales Orders across 18 months (Jul 2025 – Dec 2026)
  const sales: DataRow[] = [];
  const startMs = new Date('2025-07-01T00:00:00Z').getTime();
  const endMs = new Date('2026-12-20T00:00:00Z').getTime();

  for (let i = 0; i < 450; i++) {
    const monthIdx = Math.floor((i / 450) * 18); // gradual chronological spread
    const jitter = Math.floor(rng() * 26);
    const baseDate = new Date(startMs + monthIdx * 30 * 86400000 + jitter * 86400000);
    const clampedMs = Math.min(endMs, baseDate.getTime());
    const orderDate = new Date(clampedMs).toISOString().slice(0, 10);
    const calMonth = Number(orderDate.slice(5, 7));

    // Realistic seasonality (Q4 bump + slight Q1 dip) & subtle East region decline in H2 2026
    const seasonFactor = calMonth >= 10 ? 1.24 : calMonth <= 2 ? 0.88 : 1.0;
    const cust = pick(rng, customerPool);
    // Slight intentional softening in East region late 2026 so Problem Solver discovers real patterns
    if (cust.region === 'East' && monthIdx >= 13 && rng() < 0.35) continue;
    // Also reduce orders for churn-prone customers late in window
    if (monthIdx > 12 && rng() < cust.churnTendency * 0.55) continue;

    const cat = pick(rng, CATEGORIES);
    const prod = pick(rng, cat.products);
    const channel = pick(rng, CHANNELS);
    const salesperson = pick(rng, SALESPEOPLE);
    const baseUnits =
      cust.segment === 'Enterprise' ? 14 + Math.floor(rng() * 22) : cust.segment === 'Mid-Market' ? 6 + Math.floor(rng() * 14) : 2 + Math.floor(rng() * 8);
    const units = Math.max(1, Math.round(baseUnits * seasonFactor));

    // Higher discounts in Retail/E-Commerce or when pushing volume
    const discountPct =
      channel === 'Distributor' ? round2(6 + rng() * 14) : cust.region === 'East' ? round2(8 + rng() * 14) : round2(rng() * 12);
    const effectivePrice = prod.price * (1 - discountPct / 100);
    const revenue = round2(units * effectivePrice);
    const cogs = round2(units * prod.cost);
    const grossProfit = round2(revenue - cogs);
    const returned = rng() < (cat.name === 'Electronics & Sensors' ? 0.09 : cust.region === 'East' ? 0.085 : 0.042);
    const complaintFlag = returned ? rng() < 0.55 : rng() < 0.04;

    sales.push({
      order_id: `ORD-${String(50001 + sales.length)}`,
      order_date: orderDate,
      month: orderDate.slice(0, 7),
      region: cust.region,
      channel,
      category: cat.name,
      sku: prod.sku,
      product: prod.name,
      customer_id: cust.customer_id,
      customer_name: cust.customer_name,
      customer_segment: cust.segment,
      salesperson,
      units_sold: units,
      unit_price: prod.price,
      unit_cost: prod.cost,
      discount_pct: discountPct,
      revenue,
      cogs,
      gross_profit: grossProfit,
      returned: returned ? 'Yes' : 'No',
      complaint_flag: complaintFlag ? 'Yes' : 'No',
    });
  }

  // Sort sales chronologically
  sales.sort((a, b) => String(a.order_date).localeCompare(String(b.order_date)));

  // 2. Inventory table (16 products × 4 warehouses = 64 SKU-location records)
  const inventory: DataRow[] = [];
  const salesBySku = new Map<string, number>();
  for (const r of sales) {
    const k = String(r.sku);
    salesBySku.set(k, (salesBySku.get(k) || 0) + Number(r.units_sold));
  }

  for (const cat of CATEGORIES) {
    for (const prod of cat.products) {
      const totalSold = salesBySku.get(prod.sku) || 80;
      for (const wh of WAREHOUSES) {
        const share = 0.2 + rng() * 0.14;
        const unitsSold = Math.max(8, Math.round(totalSold * share));
        const avgDailyDemand = round2(unitsSold / 540);
        const demandStdDev = round2(avgDailyDemand * (0.18 + rng() * 0.55));
        const leadTimeDays = Math.round(10 + rng() * 20);
        const openingStock = Math.max(10, Math.round(avgDailyDemand * (24 + rng() * 28)));
        const purchases = Math.max(10, Math.round(unitsSold * (0.94 + rng() * 0.14)));
        const returnsQty = Math.round(unitsSold * (0.02 + rng() * 0.04));
        const damagedQty = Math.round(unitsSold * (rng() * 0.02));
        const reorderLevel = Math.max(8, Math.round(avgDailyDemand * leadTimeDays * 1.55));
        const isDead = rng() < 0.08;
        const isLowStock = !isDead && rng() < 0.26;
        const closingStock = isDead
          ? Math.max(18, Math.round(reorderLevel * 2.1))
          : isLowStock
            ? Math.max(0, Math.round(reorderLevel * (0.25 + rng() * 0.65)))
            : Math.max(reorderLevel + 2, Math.round(avgDailyDemand * (35 + rng() * 48)));
        const stockoutEvents = closingStock === 0 ? 4 + Math.floor(rng() * 4) : closingStock < reorderLevel ? 1 + Math.floor(rng() * 3) : 0;
        const daysSinceLastSale = isDead ? Math.round(95 + rng() * 110) : Math.round(1 + rng() * 42);
        const inventoryValue = round2(closingStock * prod.cost);

        inventory.push({
          sku: prod.sku,
          product: prod.name,
          category: cat.name,
          warehouse: wh,
          opening_stock: openingStock,
          purchases,
          units_sold: unitsSold,
          returns_qty: returnsQty,
          damaged_qty: damagedQty,
          closing_stock: closingStock,
          unit_cost: prod.cost,
          inventory_value: inventoryValue,
          reorder_level: reorderLevel,
          lead_time_days: leadTimeDays,
          avg_daily_demand: avgDailyDemand,
          demand_std_dev: demandStdDev,
          stockout_events: stockoutEvents,
          days_since_last_sale: daysSinceLastSale,
          monthly_holding_cost_pct: round2(1.4 + rng() * 0.9),
        });
      }
    }
  }

  // 3. Supply Chain & Procurement POs (140 records)
  const supplyChain: DataRow[] = [];
  for (let i = 0; i < 140; i++) {
    const monthIdx = Math.floor((i / 140) * 18);
    const poDate = new Date(startMs + monthIdx * 30 * 86400000 + Math.floor(rng() * 25) * 86400000).toISOString().slice(0, 10);
    const supplier = pick(rng, SUPPLIERS);
    const cat = pick(rng, CATEGORIES);
    const warehouse = pick(rng, WAREHOUSES);
    const carrier = pick(rng, CARRIERS);
    const orderedQty = 40 + Math.floor(rng() * 260);
    const defectRateBase = supplier === 'Solstice Hardware' ? 0.055 : supplier === 'Eastern Logistics Corp' ? 0.042 : 0.014;
    const defectQty = Math.round(orderedQty * (defectRateBase + rng() * 0.02));
    const receivedQty = orderedQty - Math.floor(rng() * (rng() < 0.2 ? 12 : 2));
    const unitCost = pick(rng, cat.products).cost;
    const procurementCost = round2(orderedQty * unitCost);
    const promisedDays = 7 + Math.floor(rng() * 9);
    const lateTendency = supplier === 'Eastern Logistics Corp' ? 0.52 : supplier === 'Deccan Industrial Goods' ? 0.38 : 0.16;
    const delayDays = rng() < lateTendency ? 1 + Math.floor(rng() * 9) : 0;
    const actualDays = promisedDays + delayDays;
    const pickHrs = round2(1.5 + rng() * 4.5);
    const packHrs = round2(1.0 + rng() * 3.5);
    const shipHrs = round2(18 + delayDays * 14 + rng() * 32);

    supplyChain.push({
      po_id: `PO-${7100 + i}`,
      order_date: poDate,
      month: poDate.slice(0, 7),
      supplier,
      category: cat.name,
      warehouse,
      carrier,
      ordered_qty: orderedQty,
      received_qty: receivedQty,
      defect_qty: defectQty,
      procurement_cost: procurementCost,
      promised_days: promisedDays,
      actual_days: actualDays,
      delay_days: delayDays,
      on_time: delayDays === 0 ? 'Yes' : 'No',
      pick_hrs: pickHrs,
      pack_hrs: packHrs,
      transit_hrs: shipHrs,
    });
  }

  // 4. Customer aggregate table derived coherently from sales
  const refDateMs = new Date('2026-12-24T00:00:00Z').getTime();
  const ordersByCust = new Map<string, DataRow[]>();
  for (const s of sales) {
    const id = String(s.customer_id);
    if (!ordersByCust.has(id)) ordersByCust.set(id, []);
    ordersByCust.get(id)!.push(s);
  }
  const customers: DataRow[] = customerPool.map((c) => {
    const list = ordersByCust.get(c.customer_id) || [];
    const totalSpent = round2(list.reduce((sum, r) => sum + Number(r.revenue), 0));
    const returnsCount = list.filter((r) => r.returned === 'Yes').length;
    const complaintsCount = list.filter((r) => r.complaint_flag === 'Yes').length;
    const dates = list.map((r) => String(r.order_date)).sort();
    const firstOrder = dates[0] || c.signup_date;
    const lastOrder = dates[dates.length - 1] || c.signup_date;
    const recencyDays = Math.max(1, Math.round((refDateMs - new Date(lastOrder).getTime()) / 86400000));
    const churned = list.length === 0 || recencyDays > 115 ? 'Yes' : 'No';
    return {
      customer_id: c.customer_id,
      customer_name: c.customer_name,
      email: c.email,
      region: c.region,
      segment: c.segment,
      signup_date: c.signup_date,
      first_order_date: firstOrder,
      last_order_date: lastOrder,
      recency_days: recencyDays,
      order_count: list.length,
      total_spent: totalSpent,
      avg_order_value: list.length > 0 ? round2(totalSpent / list.length) : 0,
      returns_count: returnsCount,
      complaints_count: complaintsCount,
      churned,
    };
  });

  // 5. HR & Workforce (84 records — USD payroll aligned with Sales/Inventory currency)
  const hr: DataRow[] = [];
  for (let i = 0; i < 84; i++) {
    const dept = pick(rng, DEPARTMENTS);
    const level = rng() < 0.16 ? 'Lead' : rng() < 0.55 ? 'Mid-Level' : 'Associate';
    const hireMonthOffset = Math.floor(rng() * 36);
    const hireDate = addMonthsISO('2023-07-01', hireMonthOffset);
    const baseTurnoverProb = dept === 'Warehouse' ? 0.28 : dept === 'Customer Support' ? 0.24 : dept === 'Sales' ? 0.18 : 0.1;
    const left = rng() < baseTurnoverProb;
    const absentDays = Math.round((dept === 'Warehouse' ? 7.5 : 3.8) + rng() * (left ? 9 : 4.5));
    const trainingHours = Math.round((left ? 12 : 28) + rng() * 24);
    const monthlyCost = level === 'Lead' ? 8800 + Math.round(rng() * 2400) : level === 'Mid-Level' ? 5400 + Math.round(rng() * 1800) : 3200 + Math.round(rng() * 1100);
    const outputIndex = round2(78 + trainingHours * 0.42 - absentDays * 1.1 + rng() * 18);
    const timeToHireDays = Math.round(dept === 'Analytics & IT' ? 38 + rng() * 24 : dept === 'Warehouse' ? 14 + rng() * 12 : 22 + rng() * 18);

    hr.push({
      employee_id: `EMP-${201 + i}`,
      department: dept,
      role_level: level,
      hire_date: hireDate,
      exit_date: left ? addMonthsISO('2026-01-01', Math.floor(rng() * 11)) : '',
      active: left ? 'No' : 'Yes',
      absent_days_ytd: absentDays,
      training_hours: trainingHours,
      output_index: Math.max(52, Math.min(125, outputIndex)),
      monthly_cost: monthlyCost,
      time_to_hire_days: timeToHireDays,
    });
  }

  // 6. Operations & Fulfillment (72 monthly-facility records)
  const operations: DataRow[] = [];
  const bottlenecks = ['Picking', 'Packing', 'Quality Check', 'Dispatch Dock', 'Carrier Handoff'];
  for (let m = 0; m < 18; m++) {
    const monthStr = addMonthsISO('2025-07-01', m).slice(0, 7);
    for (const wh of WAREHOUSES) {
      const capacity = wh.includes('Mumbai') ? 2400 : wh.includes('Delhi') ? 2100 : wh.includes('Bengaluru') ? 1900 : 1650;
      const demandSpike = m % 12 >= 9 ? 1.14 : 1.0;
      const target = Math.round(capacity * (0.76 + rng() * 0.14) * demandSpike);
      const actual = Math.round(target * (0.86 + rng() * 0.16));
      const wasteUnits = Math.round(actual * (wh.includes('Kolkata') ? 0.046 : 0.022 + rng() * 0.015));
      const defectUnits = Math.round(actual * (0.015 + rng() * 0.024));
      const orderProcessingHrs = round2((wh.includes('Kolkata') ? 6.8 : 3.9) + rng() * 2.4);
      const deliveryCycleHrs = round2(34 + (wh.includes('Kolkata') ? 18 : 6) + rng() * 22);
      const operatingCost = round2(actual * (18.5 + (wh.includes('Mumbai') ? 3.2 : 0) + rng() * 4.5));
      const bottleneck = wh.includes('Kolkata') ? 'Carrier Handoff' : pick(rng, bottlenecks);

      operations.push({
        month: monthStr,
        facility: wh,
        target_units: target,
        actual_units: actual,
        capacity_units: capacity,
        utilization_pct: round2((actual / capacity) * 100),
        defect_units: defectUnits,
        waste_units: wasteUnits,
        order_processing_hrs: orderProcessingHrs,
        delivery_cycle_hrs: deliveryCycleHrs,
        operating_cost: operatingCost,
        cost_per_unit: round2(operatingCost / Math.max(1, actual)),
        headcount: Math.round(capacity / 110 + rng() * 4),
        bottleneck_stage: bottleneck,
      });
    }
  }

  cachedDemo = { sales, inventory, supplyChain, customers, hr, operations };
  return cachedDemo;
}

function addMonthsISO(isoStart: string, months: number): string {
  const d = new Date(isoStart + 'T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

// Create a small intentionally messy CSV dataset for demonstrating Data Lab cleaning workflow
export function getMessyDemoRows(): DataRow[] {
  return [
    { order_id: 'TX-101', order_date: '2026-09-01', region: ' north ', product: 'Task Chair', units: 5, revenue: 1600, discount_pct: 5 },
    { order_id: 'TX-101', order_date: '2026-09-01', region: ' north ', product: 'Task Chair', units: 5, revenue: 1600, discount_pct: 5 },
    { order_id: 'TX-102', order_date: '2026-09-03', region: 'SOUTH', product: 'Monitor Arm', units: 8, revenue: '', discount_pct: 10 },
    { order_id: 'TX-103', order_date: '2026-09-05', region: 'East', product: 'Scanner Pro', units: 3, revenue: 870, discount_pct: '' },
    { order_id: 'TX-104', order_date: '2026-09-07', region: 'west', product: 'Valve Kit', units: 120, revenue: 29400, discount_pct: 2 },
    { order_id: 'TX-105', order_date: '2026-09-09', region: '', product: 'Thermal Labels', units: 14, revenue: 896, discount_pct: 0 },
    { order_id: 'TX-106', order_date: '2026-09-12', region: 'North', product: 'Pallet Kit', units: 6, revenue: 1260, discount_pct: 4 },
    { order_id: 'TX-107', order_date: '2026-09-15', region: 'South', product: 'Filing Cabinet', units: 4, revenue: 1040, discount_pct: 0 },
  ];
}
