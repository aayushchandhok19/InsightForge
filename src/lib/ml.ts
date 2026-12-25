import type { DataRow, ForecastEvaluation } from '../types/domain';
import { mean, num, pearsonCorrelation, round2, stdDev } from './analytics';

// Chronological 80/20 Train/Test Time-Series Forecasting
// Supports: Moving Average, Holt's Exponential Smoothing (Level + Trend), and Linear Trend Regression
export function evaluateTimeSeriesForecast(
  series: { period: string; value: number }[],
  algorithm: 'moving_average' | 'holt_exponential' | 'linear_trend',
  horizon = 4,
  targetMetric = 'Monthly Revenue ($)'
): ForecastEvaluation | null {
  if (series.length < 8) return null;

  const sorted = [...series].sort((a, b) => a.period.localeCompare(b.period));
  const values = sorted.map((s) => s.value);
  const testSize = Math.max(2, Math.floor(sorted.length * 0.2));
  const trainSize = sorted.length - testSize;
  const trainVals = values.slice(0, trainSize);
  const testVals = values.slice(trainSize);

  const predictOutOfSample = (train: number[], stepsAhead: number): number[] => {
    if (algorithm === 'moving_average') {
      const window = Math.min(3, train.length);
      const history = [...train];
      const preds: number[] = [];
      for (let i = 0; i < stepsAhead; i++) {
        const avg = mean(history.slice(-window));
        preds.push(Math.max(0, round2(avg)));
        history.push(avg);
      }
      return preds;
    }

    if (algorithm === 'holt_exponential') {
      const alpha = 0.45;
      const beta = 0.2;
      let level = train[0];
      let trend = train.length > 1 ? train[1] - train[0] : 0;
      for (let i = 1; i < train.length; i++) {
        const prevLevel = level;
        level = alpha * train[i] + (1 - alpha) * (level + trend);
        trend = beta * (level - prevLevel) + (1 - beta) * trend;
      }
      return Array.from({ length: stepsAhead }, (_, h) => Math.max(0, round2(level + (h + 1) * trend)));
    }

    // OLS Linear Trend
    const n = train.length;
    const xs = Array.from({ length: n }, (_, i) => i);
    const mx = mean(xs);
    const my = mean(train);
    let numSum = 0;
    let denSum = 0;
    for (let i = 0; i < n; i++) {
      numSum += (xs[i] - mx) * (train[i] - my);
      denSum += (xs[i] - mx) ** 2;
    }
    const slope = denSum === 0 ? 0 : numSum / denSum;
    const intercept = my - slope * mx;
    return Array.from({ length: stepsAhead }, (_, h) => Math.max(0, round2(intercept + slope * (n + h))));
  };

  // In-sample fitted values for chart clarity
  const fittedTrain = trainVals.map((v, i) => {
    if (i === 0) return round2(v);
    if (algorithm === 'moving_average') {
      return round2(mean(trainVals.slice(Math.max(0, i - 3), i)));
    }
    return round2(predictOutOfSample(trainVals.slice(0, Math.max(2, i)), 1)[0] ?? v);
  });

  // Chronological holdout evaluation
  const testPreds = predictOutOfSample(trainVals, testSize);
  const absErrors = testVals.map((actual, i) => Math.abs(actual - testPreds[i]));
  const sqErrors = testVals.map((actual, i) => (actual - testPreds[i]) ** 2);
  const pctErrors = testVals.map((actual, i) => (actual > 0 ? Math.abs((actual - testPreds[i]) / actual) * 100 : 0));

  const mae = round2(mean(absErrors));
  const rmse = round2(Math.sqrt(mean(sqErrors)));
  const mape = round2(mean(pctErrors));
  const testMean = mean(testVals);
  const ssTot = testVals.reduce((s, y) => s + (y - testMean) ** 2, 0);
  const ssRes = sqErrors.reduce((s, e) => s + e, 0);
  const rSquared = ssTot > 0 ? round2(Math.max(-1, Math.min(1, 1 - ssRes / ssTot))) : 0;

  // Refit on full series for forward forecast horizon
  const futurePreds = predictOutOfSample(values, horizon);
  const lastPeriod = sorted[sorted.length - 1].period;
  const intervalMargin = Math.max(rmse, stdDev(values) * 0.25);

  const nextMonthLabel = (base: string, offset: number): string => {
    const match = base.match(/^(\d{4})-(\d{2})$/);
    if (!match) return `F+${offset}`;
    const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1 + offset, 1));
    return d.toISOString().slice(0, 7);
  };

  const points: ForecastEvaluation['points'] = [
    ...sorted.slice(0, trainSize).map((s, i) => ({
      period: s.period,
      actual: round2(s.value),
      predicted: fittedTrain[i],
      split: 'train' as const,
    })),
    ...sorted.slice(trainSize).map((s, i) => ({
      period: s.period,
      actual: round2(s.value),
      predicted: testPreds[i],
      split: 'test' as const,
      lowerBound: Math.max(0, round2(testPreds[i] - intervalMargin)),
      upperBound: round2(testPreds[i] + intervalMargin),
    })),
    ...futurePreds.map((p, h) => ({
      period: nextMonthLabel(lastPeriod, h + 1),
      actual: null,
      predicted: p,
      split: 'forecast' as const,
      lowerBound: Math.max(0, round2(p - intervalMargin * (1 + h * 0.12))),
      upperBound: round2(p + intervalMargin * (1 + h * 0.12)),
    })),
  ];

  const modelLabels = {
    moving_average: 'Simple Moving Average (Window = 3)',
    holt_exponential: "Holt's Double Exponential Smoothing (α=0.45, β=0.20)",
    linear_trend: 'OLS Linear Trend Regression',
  };

  return {
    modelName: modelLabels[algorithm],
    targetMetric,
    trainSize,
    testSize,
    horizon,
    mae,
    rmse,
    mape,
    rSquared,
    points,
    features: ['Chronological period index', `Historical ${targetMetric} values`],
    assumptions: [
      'Chronological 80/20 split prevents future data leakage into training.',
      'Historical operational patterns continue without sudden structural shocks or supply disruptions.',
      '95% uncertainty band approximated using holdout RMSE widened linearly across the horizon.',
    ],
    limitations: [
      'Short historical sample (<24 months) limits full annual seasonality modeling.',
      'Does not ingest external macroeconomic shocks, marketing campaigns, or pricing changes.',
      'Forecasts are directional decision aids, not guaranteed business outcomes.',
    ],
  };
}

// OLS Simple Linear Regression
export function runOLSRegression(rows: DataRow[], xCol: string, yCol: string) {
  const pairs = rows
    .map((r) => ({ x: num(r[xCol]), y: num(r[yCol]) }))
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const n = pairs.length;
  if (n < 5) return null;

  const xs = pairs.map((p) => p.x);
  const ys = pairs.map((p) => p.y);
  const mx = mean(xs);
  const my = mean(ys);
  let numSum = 0;
  let denSum = 0;
  for (let i = 0; i < n; i++) {
    numSum += (xs[i] - mx) * (ys[i] - my);
    denSum += (xs[i] - mx) ** 2;
  }
  const slope = denSum === 0 ? 0 : round2(numSum / denSum);
  const intercept = round2(my - slope * mx);
  const r = pearsonCorrelation(xs, ys);
  const r2 = round2(r * r);
  const ssRes = pairs.reduce((s, p) => s + (p.y - (intercept + slope * p.x)) ** 2, 0);
  const rmse = round2(Math.sqrt(ssRes / n));

  return {
    n,
    xCol,
    yCol,
    slope,
    intercept,
    pearsonR: r,
    rSquared: r2,
    rmse,
    equation: `${yCol} = ${intercept} + (${slope} × ${xCol})`,
    scatterPoints: pairs.slice(0, 120).map((p) => ({
      x: round2(p.x),
      actual: round2(p.y),
      fitted: round2(intercept + slope * p.x),
    })),
  };
}

// Logistic Regression via Gradient Descent for binary Churn prediction
export function runLogisticChurnModel(customers: DataRow[]) {
  if (customers.length < 20) return null;
  const dataset = customers.map((c) => ({
    id: String(c.customer_id),
    recency: num(c.recency_days),
    orders: num(c.order_count),
    returns: num(c.returns_count),
    complaints: num(c.complaints_count),
    y: String(c.churned).toLowerCase() === 'yes' ? 1 : 0,
  }));

  // Feature standardization
  const feats: ('recency' | 'orders' | 'returns' | 'complaints')[] = ['recency', 'orders', 'returns', 'complaints'];
  const stats = feats.map((f) => {
    const vals = dataset.map((d) => d[f]);
    const m = mean(vals);
    const s = stdDev(vals) || 1;
    return { m, s };
  });

  const X = dataset.map((d) => feats.map((f, i) => (d[f] - stats[i].m) / stats[i].s));
  const y = dataset.map((d) => d.y);

  // Deterministic stratified 75/25 split (every 4th row in test)
  const trainIdx: number[] = [];
  const testIdx: number[] = [];
  dataset.forEach((_, i) => (i % 4 === 0 ? testIdx.push(i) : trainIdx.push(i)));

  const weights = [0, 0, 0, 0];
  let bias = 0;
  const lr = 0.25;
  const sigmoid = (z: number) => 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));

  for (let epoch = 0; epoch < 180; epoch++) {
    const gradW = [0, 0, 0, 0];
    let gradB = 0;
    for (const i of trainIdx) {
      const z = X[i].reduce((s, xj, j) => s + xj * weights[j], bias);
      const err = sigmoid(z) - y[i];
      for (let j = 0; j < feats.length; j++) gradW[j] += err * X[i][j];
      gradB += err;
    }
    for (let j = 0; j < feats.length; j++) weights[j] -= (lr * gradW[j]) / trainIdx.length;
    bias -= (lr * gradB) / trainIdx.length;
  }

  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  const atRisk: { id: string; probability: number; recency: number; orders: number; actual: string }[] = [];

  for (const i of testIdx) {
    const z = X[i].reduce((s, xj, j) => s + xj * weights[j], bias);
    const prob = sigmoid(z);
    const pred = prob >= 0.5 ? 1 : 0;
    if (pred === 1 && y[i] === 1) tp++;
    else if (pred === 1 && y[i] === 0) fp++;
    else if (pred === 0 && y[i] === 0) tn++;
    else fn++;
    atRisk.push({
      id: dataset[i].id,
      probability: round2(prob * 100),
      recency: dataset[i].recency,
      orders: dataset[i].orders,
      actual: y[i] === 1 ? 'Churned' : 'Active',
    });
  }

  const accuracy = round2(((tp + tn) / Math.max(1, testIdx.length)) * 100);
  const precision = round2((tp / Math.max(1, tp + fp)) * 100);
  const recall = round2((tp / Math.max(1, tp + fn)) * 100);
  const f1 = precision + recall > 0 ? round2((2 * precision * recall) / (precision + recall)) : 0;

  return {
    trainSize: trainIdx.length,
    testSize: testIdx.length,
    accuracy,
    precision,
    recall,
    f1,
    confusion: { tp, fp, tn, fn },
    coefficients: feats.map((f, j) => ({ feature: f, weight: round2(weights[j]) })),
    testPredictions: atRisk.sort((a, b) => b.probability - a.probability).slice(0, 10),
  };
}

// K-Means Clustering (deterministic k-spaced initialization)
export function runKMeans(customers: DataRow[], k = 3) {
  if (customers.length < k + 2) return null;
  const raw = customers.map((c) => ({
    id: String(c.customer_id),
    recency: num(c.recency_days),
    monetary: num(c.total_spent),
    orders: num(c.order_count),
  }));

  const mR = mean(raw.map((r) => r.recency));
  const sR = stdDev(raw.map((r) => r.recency)) || 1;
  const mM = mean(raw.map((r) => r.monetary));
  const sM = stdDev(raw.map((r) => r.monetary)) || 1;
  const norm = raw.map((r) => ({ x: (r.recency - mR) / sR, y: (r.monetary - mM) / sM }));

  const step = Math.floor(norm.length / k);
  const centroids = Array.from({ length: k }, (_, i) => ({ ...norm[i * step] }));
  const assignments = new Array(norm.length).fill(0);

  for (let iter = 0; iter < 20; iter++) {
    for (let i = 0; i < norm.length; i++) {
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const d = (norm[i].x - centroids[c].x) ** 2 + (norm[i].y - centroids[c].y) ** 2;
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      assignments[i] = best;
    }
    for (let c = 0; c < k; c++) {
      const members = norm.filter((_, i) => assignments[i] === c);
      if (members.length > 0) {
        centroids[c] = { x: mean(members.map((m) => m.x)), y: mean(members.map((m) => m.y)) };
      }
    }
  }

  let sse = 0;
  for (let i = 0; i < norm.length; i++) {
    const c = centroids[assignments[i]];
    sse += (norm[i].x - c.x) ** 2 + (norm[i].y - c.y) ** 2;
  }

  const clusterSummary = Array.from({ length: k }, (_, c) => {
    const members = raw.filter((_, i) => assignments[i] === c);
    return {
      cluster: `Cluster ${c + 1}`,
      count: members.length,
      avgRecency: round2(mean(members.map((m) => m.recency))),
      avgSpend: round2(mean(members.map((m) => m.monetary))),
      avgOrders: round2(mean(members.map((m) => m.orders))),
    };
  });

  const points = raw.map((r, i) => ({
    id: r.id,
    recency: r.recency,
    monetary: round2(r.monetary),
    cluster: assignments[i],
  }));

  return { k, sse: round2(sse), clusterSummary, points };
}

// Z-Score & IQR Anomaly Detection
export function detectAnomalies(rows: DataRow[], metricCol: string, labelCol: string) {
  const vals = rows.map((r) => num(r[metricCol]));
  if (vals.length < 6) return [];
  const m = mean(vals);
  const s = stdDev(vals) || 1;
  const sorted = [...vals].sort((a, b) => a - b);
  const q1 = sorted[Math.floor(sorted.length * 0.25)];
  const q3 = sorted[Math.floor(sorted.length * 0.75)];
  const iqr = q3 - q1;
  const hi = q3 + 1.5 * iqr;
  const lo = q1 - 1.5 * iqr;

  return rows
    .map((r) => {
      const v = num(r[metricCol]);
      const z = round2((v - m) / s);
      const isOutlier = Math.abs(z) >= 2.2 || (iqr > 0 && (v > hi || v < lo));
      return {
        label: String(r[labelCol] || 'Record'),
        value: round2(v),
        zScore: z,
        direction: v > m ? 'High Spike' : 'Low Dip',
        flagged: isOutlier,
        date: String(r.order_date || r.month || ''),
      };
    })
    .filter((a) => a.flagged)
    .sort((a, b) => Math.abs(b.zScore) - Math.abs(a.zScore))
    .slice(0, 15);
}
