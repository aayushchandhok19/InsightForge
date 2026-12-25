import type { DataRow } from '../types/domain';

export type UniversalColumnType = 'number' | 'date' | 'boolean' | 'categorical' | 'text';

export interface NumericStats {
  name: string;
  count: number;
  valid: number;
  missing: number;
  missingPct: number;
  sum: number;
  mean: number;
  median: number;
  mode: number | null;
  min: number;
  max: number;
  range: number;
  stdDev: number;
  q1: number;
  q3: number;
  iqr: number;
  skewness: number;
  outlierCount: number;
  cvPct: number;
}

export interface UniversalColumnSummary {
  name: string;
  type: UniversalColumnType;
  missing: number;
  missingPct: number;
  unique: number;
  sampleValues: string[];
  topValues: { value: string; count: number; pct: number }[];
  stats?: NumericStats;
}

export interface CorrelationPair {
  colA: string;
  colB: string;
  r: number;
  n: number;
  strength: 'Strong' | 'Moderate' | 'Weak' | 'None';
}

export interface UniversalDatasetAnalysis {
  rowCount: number;
  columnCount: number;
  duplicateRows: number;
  totalMissingCells: number;
  missingCellPct: number;
  qualityScore: number;
  qualityBreakdown: {
    completeness: number;
    uniqueness: number;
    validity: number;
    explanation: string;
  };
  invalidDateCount: number;
  numericFormatIssues: number;
  numericColumns: string[];
  dateColumns: string[];
  categoricalColumns: string[];
  booleanColumns: string[];
  textColumns: string[];
  columns: UniversalColumnSummary[];
  numericStats: NumericStats[];
  correlationMatrix: { columns: string[]; values: number[][] };
  strongestCorrelations: CorrelationPair[];
  insights: string[];
  defaultGroupCol: string | null;
  defaultMetricCol: string | null;
  defaultDateCol: string | null;
}

/**
 * Parses numeric values from real-world CSV/XLSX files safely:
 * handles USD ($), INR (₹), EUR (€), GBP (£), standard & Indian commas (1,25,000),
 * percent signs (%), whitespace, and accounting parentheses (450.25) -> -450.25.
 */
export function parseSmartNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return null;
  if (v === null || v === undefined) return null;
  const raw = String(v).trim();
  if (!raw || raw === '-' || raw === '—' || raw.toLowerCase() === 'n/a' || raw.toLowerCase() === 'na' || raw.toLowerCase() === 'null') {
    return null;
  }

  // Accounting negative format: (1,234.56) or ($1,234.56)
  let isNegParen = false;
  let s = raw;
  if (/^\(.*\)$/.test(s)) {
    isNegParen = true;
    s = s.slice(1, -1).trim();
  }

  // Reject pure date strings or IDs with letters other than currency symbols/commas/trailing %
  if (/[a-df-zA-DF-Z]/.test(s.replace(/INR|USD|EUR|GBP|Rs\.?/gi, ''))) {
    // Allow scientific notation like 1.5e6
    if (!/^[+-]?\d+(\.\d+)?[eE][+-]?\d+$/.test(s.replace(/,/g, ''))) {
      return null;
    }
  }

  // Reject obvious date formats like 2026-12-24 or 24/12/2026
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(s) || /^\d{1,2}[-/]\d{1,2}[-/]\d{4}$/.test(s)) {
    return null;
  }

  // Strip currency codes/symbols, spaces, commas, and trailing %
  s = s
    .replace(/INR|USD|EUR|GBP|Rs\.?/gi, '')
    .replace(/[₹$€£,\s%]/g, '')
    .trim();

  if (!s || s === '+' || s === '-') return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return isNegParen ? -Math.abs(n) : n;
}

export function isDateString(v: unknown): boolean {
  if (v === null || v === undefined) return false;
  const s = String(v).trim();
  if (!s || s.length < 6 || s.length > 32) return false;
  const matched =
    /^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(s) ||
    /^\d{1,2}[-/]\d{1,2}[-/]\d{4}/.test(s) ||
    /^[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}$/.test(s) ||
    /^\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}$/.test(s) ||
    /^\d{4}[-/]\d{2}$/.test(s);
  if (!matched) return false;
  const t = Date.parse(s);
  return Number.isFinite(t);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function quantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function computeNumericStats(name: string, rows: DataRow[]): NumericStats {
  const nums: number[] = [];
  let missing = 0;

  for (const r of rows) {
    const val = parseSmartNumber(r[name]);
    if (val === null) missing++;
    else nums.push(val);
  }

  const count = rows.length;
  const valid = nums.length;
  const missingPct = count > 0 ? round2((missing / count) * 100) : 0;

  if (valid === 0) {
    return {
      name, count, valid: 0, missing, missingPct,
      sum: 0, mean: 0, median: 0, mode: null, min: 0, max: 0, range: 0,
      stdDev: 0, q1: 0, q3: 0, iqr: 0, skewness: 0, outlierCount: 0, cvPct: 0,
    };
  }

  const sorted = [...nums].sort((a, b) => a - b);
  const sum = nums.reduce((a, b) => a + b, 0);
  const mean = sum / valid;
  const median = quantile(sorted, 0.5);
  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const iqr = q3 - q1;
  const min = sorted[0];
  const max = sorted[sorted.length - 1];

  // Mode (rounded to 2 decimals)
  const freq = new Map<number, number>();
  let mode: number | null = null;
  let bestCount = 1;
  for (const x of nums) {
    const key = round2(x);
    const c = (freq.get(key) || 0) + 1;
    freq.set(key, c);
    if (c > bestCount) {
      bestCount = c;
      mode = key;
    }
  }

  const variance = valid > 1 ? nums.reduce((s, x) => s + (x - mean) ** 2, 0) / (valid - 1) : 0;
  const stdDev = Math.sqrt(variance);
  const skewness =
    valid > 2 && stdDev > 0
      ? nums.reduce((s, x) => s + ((x - mean) / stdDev) ** 3, 0) / valid
      : 0;

  const lo = q1 - 1.5 * iqr;
  const hi = q3 + 1.5 * iqr;
  const outlierCount = iqr > 0 ? nums.filter((x) => x < lo || x > hi).length : 0;
  const cvPct = Math.abs(mean) > 1e-9 ? round2((stdDev / Math.abs(mean)) * 100) : 0;

  return {
    name,
    count,
    valid,
    missing,
    missingPct,
    sum: round2(sum),
    mean: round2(mean),
    median: round2(median),
    mode,
    min: round2(min),
    max: round2(max),
    range: round2(max - min),
    stdDev: round2(stdDev),
    q1: round2(q1),
    q3: round2(q3),
    iqr: round2(iqr),
    skewness: round2(skewness),
    outlierCount,
    cvPct,
  };
}

export function computeCorrelationMatrix(
  rows: DataRow[],
  numericCols: string[]
): { columns: string[]; values: number[][]; pairs: CorrelationPair[] } {
  const cols = numericCols.slice(0, 12);
  const nCols = cols.length;
  const values: number[][] = Array.from({ length: nCols }, () => new Array(nCols).fill(0));
  const pairs: CorrelationPair[] = [];

  for (let i = 0; i < nCols; i++) {
    values[i][i] = 1;
    for (let j = i + 1; j < nCols; j++) {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const r of rows) {
        const x = parseSmartNumber(r[cols[i]]);
        const y = parseSmartNumber(r[cols[j]]);
        if (x !== null && y !== null) {
          xs.push(x);
          ys.push(y);
        }
      }
      let rVal = 0;
      if (xs.length >= 3) {
        const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
        const my = ys.reduce((a, b) => a + b, 0) / ys.length;
        let num = 0;
        let dx2 = 0;
        let dy2 = 0;
        for (let k = 0; k < xs.length; k++) {
          const dx = xs[k] - mx;
          const dy = ys[k] - my;
          num += dx * dy;
          dx2 += dx * dx;
          dy2 += dy * dy;
        }
        const denom = Math.sqrt(dx2 * dy2);
        rVal = denom > 0 ? round2(num / denom) : 0;
      }
      values[i][j] = rVal;
      values[j][i] = rVal;
      const absR = Math.abs(rVal);
      const strength: CorrelationPair['strength'] =
        absR >= 0.7 ? 'Strong' : absR >= 0.4 ? 'Moderate' : absR >= 0.2 ? 'Weak' : 'None';
      pairs.push({ colA: cols[i], colB: cols[j], r: rVal, n: xs.length, strength });
    }
  }

  pairs.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
  return { columns: cols, values, pairs };
}

export function groupAndAggregate(
  rows: DataRow[],
  groupCol: string,
  metricCol: string,
  agg: 'sum' | 'avg' | 'count' | 'min' | 'max' = 'sum',
  topN = 12
): { name: string; value: number; count: number; sharePct: number }[] {
  const buckets = new Map<string, number[]>();
  for (const r of rows) {
    const rawKey = r[groupCol];
    const key = rawKey === null || rawKey === undefined || String(rawKey).trim() === '' ? '(Blank)' : String(rawKey).trim();
    if (!buckets.has(key)) buckets.set(key, []);
    if (agg === 'count') {
      buckets.get(key)!.push(1);
    } else {
      const n = parseSmartNumber(r[metricCol]);
      if (n !== null) buckets.get(key)!.push(n);
    }
  }

  const out: { name: string; value: number; count: number }[] = [];
  buckets.forEach((vals, key) => {
    if (vals.length === 0) return;
    let value = 0;
    if (agg === 'count') value = vals.length;
    else if (agg === 'sum') value = vals.reduce((a, b) => a + b, 0);
    else if (agg === 'avg') value = vals.reduce((a, b) => a + b, 0) / vals.length;
    else if (agg === 'min') value = Math.min(...vals);
    else if (agg === 'max') value = Math.max(...vals);
    out.push({ name: key, value: round2(value), count: vals.length });
  });

  out.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const totalPositive = out.reduce((s, o) => s + Math.max(0, o.value), 0);
  return out.slice(0, topN).map((o) => ({
    ...o,
    sharePct: totalPositive > 0 && o.value > 0 ? round2((o.value / totalPositive) * 100) : 0,
  }));
}

export function computeHistogram(
  rows: DataRow[],
  col: string,
  bins = 10
): { range: string; count: number; pct: number }[] {
  const nums = rows.map((r) => parseSmartNumber(r[col])).filter((v): v is number => v !== null);
  if (nums.length === 0) return [];
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  if (min === max) {
    return [{ range: `${round2(min)}`, count: nums.length, pct: 100 }];
  }
  const safeBins = Math.max(3, Math.min(20, bins));
  const width = (max - min) / safeBins;
  const counts = new Array(safeBins).fill(0);
  for (const x of nums) {
    let idx = Math.floor((x - min) / width);
    if (idx >= safeBins) idx = safeBins - 1;
    if (idx < 0) idx = 0;
    counts[idx]++;
  }
  const fmt = (v: number) => (Math.abs(v) >= 1000 ? `${round2(v / 1000)}K` : `${round2(v)}`);
  return counts.map((count, i) => ({
    range: `${fmt(min + i * width)}–${fmt(min + (i + 1) * width)}`,
    count,
    pct: round2((count / nums.length) * 100),
  }));
}

export function computeScatterRegression(
  rows: DataRow[],
  xCol: string,
  yCol: string,
  maxPoints = 250
): {
  points: { x: number; y: number }[];
  slope: number;
  intercept: number;
  r: number;
  rSquared: number;
  n: number;
  equation: string;
  linePoints: { x: number; y: number }[];
} {
  const all: { x: number; y: number }[] = [];
  for (const r of rows) {
    const x = parseSmartNumber(r[xCol]);
    const y = parseSmartNumber(r[yCol]);
    if (x !== null && y !== null) all.push({ x, y });
  }
  const n = all.length;
  if (n < 2) {
    return { points: all, slope: 0, intercept: 0, r: 0, rSquared: 0, n, equation: 'Insufficient paired numeric rows', linePoints: [] };
  }

  const mx = all.reduce((s, p) => s + p.x, 0) / n;
  const my = all.reduce((s, p) => s + p.y, 0) / n;
  let num = 0;
  let dx2 = 0;
  let dy2 = 0;
  for (const p of all) {
    const dx = p.x - mx;
    const dy = p.y - my;
    num += dx * dy;
    dx2 += dx * dx;
    dy2 += dy * dy;
  }
  const slope = dx2 > 0 ? num / dx2 : 0;
  const intercept = my - slope * mx;
  const denom = Math.sqrt(dx2 * dy2);
  const r = denom > 0 ? num / denom : 0;
  const rSquared = r * r;

  const xs = all.map((p) => p.x);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const linePoints = [
    { x: round2(minX), y: round2(slope * minX + intercept) },
    { x: round2(maxX), y: round2(slope * maxX + intercept) },
  ];

  // Downsample visually while computing stats over ALL rows
  const step = Math.max(1, Math.ceil(all.length / maxPoints));
  const points = all.filter((_, i) => i % step === 0);

  return {
    points,
    slope: round2(slope),
    intercept: round2(intercept),
    r: round2(r),
    rSquared: round2(rSquared),
    n,
    equation: `y = ${round2(slope)}x ${intercept >= 0 ? '+' : '−'} ${Math.abs(round2(intercept))}`,
    linePoints,
  };
}

export function computeDateTrend(
  rows: DataRow[],
  dateCol: string,
  metricCol: string,
  agg: 'sum' | 'avg' | 'count' = 'sum'
): { period: string; value: number; count: number }[] {
  const buckets = new Map<string, number[]>();
  for (const r of rows) {
    const rawDate = String(r[dateCol] ?? '').trim();
    if (!rawDate) continue;
    let period = rawDate.slice(0, 7); // YYYY-MM if ISO
    if (!/^\d{4}-\d{2}$/.test(period)) {
      const parsed = Date.parse(rawDate);
      if (Number.isFinite(parsed)) {
        period = new Date(parsed).toISOString().slice(0, 7);
      } else {
        continue;
      }
    }
    if (!buckets.has(period)) buckets.set(period, []);
    if (agg === 'count') buckets.get(period)!.push(1);
    else {
      const val = parseSmartNumber(r[metricCol]);
      if (val !== null) buckets.get(period)!.push(val);
    }
  }

  return [...buckets.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([period, vals]) => {
      const value =
        vals.length === 0
          ? 0
          : agg === 'count'
            ? vals.length
            : agg === 'sum'
              ? vals.reduce((a, b) => a + b, 0)
              : vals.reduce((a, b) => a + b, 0) / vals.length;
      return { period, value: round2(value), count: vals.length };
    });
}

export function analyzeUniversalDataset(rows: DataRow[], inputColumns?: string[]): UniversalDatasetAnalysis {
  const cols = inputColumns && inputColumns.length > 0 ? inputColumns : rows[0] ? Object.keys(rows[0]) : [];
  const rowCount = rows.length;
  const columnCount = cols.length;

  // Duplicate rows
  const seen = new Set<string>();
  let duplicateRows = 0;
  for (const r of rows) {
    const key = cols.map((c) => String(r[c] ?? '').trim().toLowerCase()).join('||');
    if (seen.has(key)) duplicateRows++;
    else seen.add(key);
  }

  let totalMissingCells = 0;
  const numericColumns: string[] = [];
  const dateColumns: string[] = [];
  const categoricalColumns: string[] = [];
  const booleanColumns: string[] = [];
  const textColumns: string[] = [];
  const columns: UniversalColumnSummary[] = [];
  const numericStats: NumericStats[] = [];

  for (const col of cols) {
    let missing = 0;
    let nonEmpty = 0;
    let numHits = 0;
    let dateHits = 0;
    let boolHits = 0;
    const freq = new Map<string, number>();
    const samples: string[] = [];

    for (const r of rows) {
      const raw = r[col];
      const str = raw === null || raw === undefined ? '' : String(raw).trim();
      if (!str) {
        missing++;
        totalMissingCells++;
        continue;
      }
      nonEmpty++;
      freq.set(str, (freq.get(str) || 0) + 1);
      if (samples.length < 4 && !samples.includes(str)) samples.push(str);

      const lower = str.toLowerCase();
      if (['true', 'false', 'yes', 'no'].includes(lower)) boolHits++;
      else if (parseSmartNumber(str) !== null) numHits++;
      else if (isDateString(str)) dateHits++;
    }

    const unique = freq.size;
    let type: UniversalColumnType = 'text';
    if (nonEmpty > 0 && numHits / nonEmpty >= 0.75) {
      type = 'number';
      numericColumns.push(col);
    } else if (nonEmpty > 0 && dateHits / nonEmpty >= 0.7) {
      type = 'date';
      dateColumns.push(col);
    } else if (nonEmpty > 0 && boolHits / nonEmpty >= 0.85) {
      type = 'boolean';
      booleanColumns.push(col);
    } else if (unique > 0 && (unique <= 30 || (rowCount > 0 && unique / Math.max(1, nonEmpty) <= 0.35))) {
      type = 'categorical';
      categoricalColumns.push(col);
    } else {
      textColumns.push(col);
    }

    const topValues = [...freq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([value, count]) => ({ value, count, pct: nonEmpty > 0 ? round2((count / nonEmpty) * 100) : 0 }));

    let stats: NumericStats | undefined;
    if (type === 'number') {
      stats = computeNumericStats(col, rows);
      numericStats.push(stats);
    }

    columns.push({
      name: col,
      type,
      missing,
      missingPct: rowCount > 0 ? round2((missing / rowCount) * 100) : 0,
      unique,
      sampleValues: samples,
      topValues,
      stats,
    });
  }

  // Track invalid date values & numeric formatting anomalies inside typed columns
  let invalidDateCount = 0;
  let numericFormatIssues = 0;
  for (const col of numericColumns) {
    for (const r of rows) {
      const raw = r[col];
      const s = raw === null || raw === undefined ? '' : String(raw).trim();
      if (s && parseSmartNumber(s) === null) numericFormatIssues++;
    }
  }
  for (const col of dateColumns) {
    for (const r of rows) {
      const raw = r[col];
      const s = raw === null || raw === undefined ? '' : String(raw).trim();
      if (s && !isDateString(s)) invalidDateCount++;
    }
  }

  const totalCells = Math.max(1, rowCount * Math.max(1, columnCount));
  const missingCellPct = round2((totalMissingCells / totalCells) * 100);
  const completeness = round2(Math.max(0, 100 - missingCellPct));
  const uniqueness = rowCount > 0 ? round2(Math.max(0, 100 - (duplicateRows / rowCount) * 100)) : 100;
  const typedCells = Math.max(1, rowCount * Math.max(1, numericColumns.length + dateColumns.length));
  const validity = round2(Math.max(0, 100 - ((invalidDateCount + numericFormatIssues) / typedCells) * 100));
  const qualityScore = round2(completeness * 0.5 + uniqueness * 0.25 + validity * 0.25);
  const qualityBreakdown = {
    completeness,
    uniqueness,
    validity,
    explanation: `Weighted score: 50% Completeness (${completeness}%, ${missingCellPct}% blank cells) + 25% Uniqueness (${uniqueness}%, ${duplicateRows} duplicate rows) + 25% Format Validity (${validity}%, ${invalidDateCount} invalid dates & ${numericFormatIssues} non-numeric entries in numeric columns).`,
  };

  const corr = computeCorrelationMatrix(rows, numericColumns);

  // Pick smart default visual axes
  const defaultGroupCol =
    categoricalColumns.find((c) => !/id|code|symbol/i.test(c)) || categoricalColumns[0] || null;
  const defaultMetricCol =
    numericColumns.find((c) => /rev|sale|amount|price|value|profit|cost|total|score|salary/i.test(c)) ||
    numericColumns[0] ||
    null;
  const defaultDateCol = dateColumns[0] || null;

  // Automated plain-English insights grounded strictly in computed outputs
  const insights: string[] = [];
  if (rowCount === 0) {
    insights.push('Dataset is empty — upload a CSV or XLSX file with at least one header row and one data row.');
  } else {
    insights.push(
      `Profiled ${rowCount.toLocaleString()} rows × ${columnCount} columns (${numericColumns.length} numeric, ${categoricalColumns.length} categorical, ${dateColumns.length} date, ${booleanColumns.length} boolean).`
    );
    if (duplicateRows > 0) {
      insights.push(`Data integrity flag: ${duplicateRows} exact duplicate row(s) detected (${round2((duplicateRows / rowCount) * 100)}% of rows).`);
    }
    if (totalMissingCells > 0) {
      const worstCol = [...columns].sort((a, b) => b.missingPct - a.missingPct)[0];
      insights.push(`Missing data: ${totalMissingCells.toLocaleString()} blank cells (${missingCellPct}%). Highest missingness in "${worstCol.name}" (${worstCol.missingPct}%).`);
    } else {
      insights.push('Zero missing cells detected across all columns (100% completeness).');
    }
    if (defaultGroupCol && defaultMetricCol) {
      const topGrp = groupAndAggregate(rows, defaultGroupCol, defaultMetricCol, 'sum', 3);
      if (topGrp[0]) {
        insights.push(
          `Concentration: "${topGrp[0].name}" leads "${defaultMetricCol}" by "${defaultGroupCol}" with ${topGrp[0].value.toLocaleString()} (${topGrp[0].sharePct}% share across positive groups).`
        );
      }
    }
    const topCorr = corr.pairs.find((p) => Math.abs(p.r) >= 0.45 && p.n >= 5);
    if (topCorr) {
      insights.push(
        `Strongest numeric relationship: "${topCorr.colA}" vs "${topCorr.colB}" (Pearson r = ${topCorr.r}, ${topCorr.strength.toLowerCase()}, n = ${topCorr.n}). Association does not imply causation.`
      );
    }
    const outlierCol = [...numericStats].sort((a, b) => b.outlierCount - a.outlierCount)[0];
    if (outlierCol && outlierCol.outlierCount > 0) {
      insights.push(
        `Outlier alert: "${outlierCol.name}" has ${outlierCol.outlierCount} IQR outlier(s) outside typical spread (median ${outlierCol.median.toLocaleString()}, IQR ${outlierCol.iqr.toLocaleString()}).`
      );
    }
  }

  return {
    rowCount,
    columnCount,
    duplicateRows,
    totalMissingCells,
    missingCellPct,
    qualityScore,
    qualityBreakdown,
    invalidDateCount,
    numericFormatIssues,
    numericColumns,
    dateColumns,
    categoricalColumns,
    booleanColumns,
    textColumns,
    columns,
    numericStats,
    correlationMatrix: { columns: corr.columns, values: corr.values },
    strongestCorrelations: corr.pairs.slice(0, 8),
    insights,
    defaultGroupCol,
    defaultMetricCol,
    defaultDateCol,
  };
}
