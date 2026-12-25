import type { CleaningOperation, ColumnProfile, DataQualityReport, DataRow } from '../types/domain';
import { parseSmartNumber } from './universalAnalyzer';

function toNumeric(v: unknown): number | null {
  return parseSmartNumber(v);
}

function isDateLike(v: string): boolean {
  if (!/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(v) && !/^\d{1,2}[-/]\d{1,2}[-/]\d{4}/.test(v)) return false;
  const t = Date.parse(v);
  return Number.isFinite(t);
}

function median(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function profileDataset(rows: DataRow[], columns?: string[]): DataQualityReport {
  const cols = columns && columns.length > 0 ? columns : rows[0] ? Object.keys(rows[0]) : [];
  const rowCount = rows.length;
  const columnCount = cols.length;

  // Duplicate detection across normalized JSON signature
  const seen = new Set<string>();
  let duplicateRowCount = 0;
  for (const r of rows) {
    const key = cols.map((c) => String(r[c] ?? '').trim().toLowerCase()).join('||');
    if (seen.has(key)) duplicateRowCount++;
    else seen.add(key);
  }

  let totalMissingCells = 0;
  let totalInconsistent = 0;
  const columnProfiles: ColumnProfile[] = [];
  const warnings: string[] = [];

  for (const col of cols) {
    let missingCount = 0;
    const uniq = new Set<string>();
    const sampleValues: string[] = [];
    const nums: number[] = [];
    let dateCount = 0;
    let boolCount = 0;
    let nonEmpty = 0;
    let whitespaceIssues = 0;
    const caseVariants = new Map<string, Set<string>>();

    for (const r of rows) {
      const raw = r[col];
      if (raw === null || raw === undefined || String(raw).trim() === '') {
        missingCount++;
        totalMissingCells++;
        continue;
      }
      nonEmpty++;
      const s = String(raw);
      if (s !== s.trim()) whitespaceIssues++;
      const trimmed = s.trim();
      uniq.add(trimmed);
      if (sampleValues.length < 4 && !sampleValues.includes(trimmed)) sampleValues.push(trimmed);

      const lower = trimmed.toLowerCase();
      if (!caseVariants.has(lower)) caseVariants.set(lower, new Set());
      caseVariants.get(lower)!.add(trimmed);

      const num = toNumeric(trimmed);
      if (num !== null) nums.push(num);
      else if (isDateLike(trimmed)) dateCount++;
      else if (['true', 'false', 'yes', 'no'].includes(lower)) boolCount++;
    }

    let caseInconsistencies = 0;
    caseVariants.forEach((variants) => {
      if (variants.size > 1) caseInconsistencies += variants.size - 1;
    });

    const detectedType: ColumnProfile['detectedType'] =
      nonEmpty > 0 && nums.length / nonEmpty >= 0.8
        ? 'number'
        : nonEmpty > 0 && dateCount / nonEmpty >= 0.75
          ? 'date'
          : nonEmpty > 0 && boolCount / nonEmpty >= 0.85
            ? 'boolean'
            : 'string';

    const profile: ColumnProfile = {
      name: col,
      detectedType,
      missingCount,
      missingPct: rowCount > 0 ? round2((missingCount / rowCount) * 100) : 0,
      uniqueCount: uniq.size,
      sampleValues,
      inconsistentFormatCount: whitespaceIssues + caseInconsistencies,
    };

    totalInconsistent += whitespaceIssues + caseInconsistencies;

    if (detectedType === 'number' && nums.length > 0) {
      const sorted = [...nums].sort((a, b) => a - b);
      const meanVal = nums.reduce((a, b) => a + b, 0) / nums.length;
      const variance = nums.reduce((s, x) => s + (x - meanVal) ** 2, 0) / nums.length;
      const q1 = sorted[Math.floor(sorted.length * 0.25)];
      const q3 = sorted[Math.floor(sorted.length * 0.75)];
      const iqr = q3 - q1;
      const lo = q1 - 1.5 * iqr;
      const hi = q3 + 1.5 * iqr;
      const outlierCount = iqr > 0 ? nums.filter((x) => x < lo || x > hi).length : 0;

      profile.min = round2(sorted[0]);
      profile.max = round2(sorted[sorted.length - 1]);
      profile.mean = round2(meanVal);
      profile.median = round2(median(sorted));
      profile.stdDev = round2(Math.sqrt(variance));
      profile.outlierCount = outlierCount;

      if (outlierCount > 0) {
        warnings.push(`Column "${col}" contains ${outlierCount} potential IQR outlier(s).`);
      }
    }

    if (profile.missingPct >= 5) {
      warnings.push(`Column "${col}" is missing ${profile.missingPct}% of values (${missingCount} rows).`);
    }
    if (whitespaceIssues > 0 || caseInconsistencies > 0) {
      warnings.push(`Column "${col}" has ${whitespaceIssues + caseInconsistencies} formatting inconsistency flag(s) (extra whitespace or mixed casing).`);
    }
    columnProfiles.push(profile);
  }

  if (duplicateRowCount > 0) {
    warnings.unshift(`Detected ${duplicateRowCount} exact duplicate row(s). Consider removing duplicates before modeling.`);
  }

  const totalCells = Math.max(1, rowCount * columnCount);
  const missingCellPct = round2((totalMissingCells / totalCells) * 100);
  const completenessScore = Math.max(0, round2(100 - missingCellPct));
  const uniquenessScore = rowCount > 0 ? Math.max(0, round2(100 - (duplicateRowCount / rowCount) * 100)) : 100;
  const validityScore = Math.max(0, round2(100 - Math.min(40, (totalInconsistent / totalCells) * 100)));
  const overallScore = round2(completenessScore * 0.45 + uniquenessScore * 0.35 + validityScore * 0.2);

  return {
    rowCount,
    columnCount,
    duplicateRowCount,
    totalMissingCells,
    missingCellPct,
    completenessScore,
    uniquenessScore,
    validityScore,
    overallScore,
    warnings,
    columns: columnProfiles,
  };
}

export function applyCleaningOperation(
  rows: DataRow[],
  columns: string[],
  op: CleaningOperation
): { rows: DataRow[]; columns: string[]; summary: string } {
  let nextRows = rows.map((r) => ({ ...r }));
  let nextCols = [...columns];

  switch (op.type) {
    case 'remove_duplicates': {
      const seen = new Set<string>();
      const out: DataRow[] = [];
      let removed = 0;
      for (const r of nextRows) {
        const key = nextCols.map((c) => String(r[c] ?? '').trim().toLowerCase()).join('||');
        if (seen.has(key)) removed++;
        else {
          seen.add(key);
          out.push(r);
        }
      }
      return { rows: out, columns: nextCols, summary: `Removed ${removed} duplicate row(s).` };
    }

    case 'drop_missing_rows': {
      const before = nextRows.length;
      nextRows = nextRows.filter((r) =>
        nextCols.every((c) => r[c] !== null && r[c] !== undefined && String(r[c]).trim() !== '')
      );
      return {
        rows: nextRows,
        columns: nextCols,
        summary: `Dropped ${before - nextRows.length} row(s) containing missing values.`,
      };
    }

    case 'impute_missing_numeric': {
      if (!op.column) return { rows: nextRows, columns: nextCols, summary: 'No column selected.' };
      const col = op.column;
      const validNums = nextRows
        .map((r) => toNumeric(r[col]))
        .filter((v): v is number => v !== null)
        .sort((a, b) => a - b);
      let fillVal = 0;
      if (op.strategy === 'mean' && validNums.length > 0) {
        fillVal = round2(validNums.reduce((a, b) => a + b, 0) / validNums.length);
      } else if (op.strategy === 'median' && validNums.length > 0) {
        fillVal = round2(median(validNums));
      }
      let filled = 0;
      for (const r of nextRows) {
        if (r[col] === null || r[col] === undefined || String(r[col]).trim() === '') {
          r[col] = fillVal;
          filled++;
        }
      }
      return {
        rows: nextRows,
        columns: nextCols,
        summary: `Filled ${filled} missing value(s) in "${col}" using ${op.strategy || 'zero'} (${fillVal}).`,
      };
    }

    case 'impute_missing_categorical': {
      if (!op.column) return { rows: nextRows, columns: nextCols, summary: 'No column selected.' };
      const col = op.column;
      const counts = new Map<string, number>();
      for (const r of nextRows) {
        const s = String(r[col] ?? '').trim();
        if (s) counts.set(s, (counts.get(s) || 0) + 1);
      }
      let modeVal = 'Unknown';
      let bestCount = -1;
      counts.forEach((cnt, val) => {
        if (cnt > bestCount) {
          bestCount = cnt;
          modeVal = val;
        }
      });
      const fillVal = op.strategy === 'mode' ? modeVal : 'Unknown';
      let filled = 0;
      for (const r of nextRows) {
        if (r[col] === null || r[col] === undefined || String(r[col]).trim() === '') {
          r[col] = fillVal;
          filled++;
        }
      }
      return {
        rows: nextRows,
        columns: nextCols,
        summary: `Filled ${filled} missing text value(s) in "${col}" with "${fillVal}".`,
      };
    }

    case 'trim_whitespace': {
      let touched = 0;
      for (const r of nextRows) {
        for (const c of nextCols) {
          if (typeof r[c] === 'string') {
            const trimmed = (r[c] as string).trim();
            if (trimmed !== r[c]) {
              r[c] = trimmed;
              touched++;
            }
          }
        }
      }
      return { rows: nextRows, columns: nextCols, summary: `Trimmed whitespace on ${touched} cell(s).` };
    }

    case 'standardize_case': {
      if (!op.column) return { rows: nextRows, columns: nextCols, summary: 'No column selected.' };
      const col = op.column;
      for (const r of nextRows) {
        const s = String(r[col] ?? '').trim();
        if (!s) continue;
        if (op.strategy === 'upper') r[col] = s.toUpperCase();
        else if (op.strategy === 'lower') r[col] = s.toLowerCase();
        else r[col] = s.replace(/\b\w/g, (ch) => ch.toUpperCase()).replace(/(\B\w+)/g, (w) => w.toLowerCase());
      }
      return { rows: nextRows, columns: nextCols, summary: `Standardized casing in "${col}" to ${op.strategy || 'title'}.` };
    }

    case 'rename_column': {
      if (!op.column || !op.newName || !op.newName.trim()) {
        return { rows: nextRows, columns: nextCols, summary: 'Source and target column names are required.' };
      }
      const oldCol = op.column;
      const newCol = op.newName.trim().replace(/\s+/g, '_');
      if (nextCols.includes(newCol)) {
        return { rows: nextRows, columns: nextCols, summary: `Column "${newCol}" already exists.` };
      }
      nextCols = nextCols.map((c) => (c === oldCol ? newCol : c));
      nextRows = nextRows.map((r) => {
        const copy: DataRow = {};
        for (const c of Object.keys(r)) {
          copy[c === oldCol ? newCol : c] = r[c];
        }
        return copy;
      });
      return { rows: nextRows, columns: nextCols, summary: `Renamed "${oldCol}" to "${newCol}".` };
    }

    case 'filter_outliers_iqr': {
      if (!op.column) return { rows: nextRows, columns: nextCols, summary: 'No column selected.' };
      const col = op.column;
      const nums = nextRows
        .map((r) => toNumeric(r[col]))
        .filter((v): v is number => v !== null)
        .sort((a, b) => a - b);
      if (nums.length < 4) return { rows: nextRows, columns: nextCols, summary: 'Insufficient numeric rows for IQR filtering.' };
      const q1 = nums[Math.floor(nums.length * 0.25)];
      const q3 = nums[Math.floor(nums.length * 0.75)];
      const iqr = q3 - q1;
      const lo = q1 - 1.5 * iqr;
      const hi = q3 + 1.5 * iqr;
      const before = nextRows.length;
      nextRows = nextRows.filter((r) => {
        const n = toNumeric(r[col]);
        if (n === null) return true;
        return n >= lo && n <= hi;
      });
      return {
        rows: nextRows,
        columns: nextCols,
        summary: `Filtered ${before - nextRows.length} outlier row(s) outside [${round2(lo)}, ${round2(hi)}] on "${col}".`,
      };
    }

    case 'add_calculated_column': {
      if (!op.formula || !op.formula.targetName.trim()) {
        return { rows: nextRows, columns: nextCols, summary: 'Target column name and operands are required.' };
      }
      const { targetName, leftCol, operator, rightColOrValue, rightIsColumn } = op.formula;
      const cleanName = targetName.trim().replace(/\s+/g, '_');
      if (!nextCols.includes(cleanName)) nextCols.push(cleanName);
      for (const r of nextRows) {
        const a = toNumeric(r[leftCol]) ?? 0;
        const b = rightIsColumn ? toNumeric(r[rightColOrValue]) ?? 0 : Number(rightColOrValue) || 0;
        let val = 0;
        if (operator === '+') val = a + b;
        else if (operator === '-') val = a - b;
        else if (operator === '*') val = a * b;
        else if (operator === '/') val = b !== 0 ? a / b : 0;
        r[cleanName] = round2(val);
      }
      return {
        rows: nextRows,
        columns: nextCols,
        summary: `Created calculated column "${cleanName}" = ${leftCol} ${operator} ${rightColOrValue}.`,
      };
    }
  }
}

export function mergeDatasets(
  leftRows: DataRow[],
  leftCols: string[],
  rightRows: DataRow[],
  rightCols: string[],
  keyColumn: string
): { rows: DataRow[]; columns: string[]; matchedCount: number } {
  const rightIndex = new Map<string, DataRow>();
  for (const r of rightRows) {
    const k = String(r[keyColumn] ?? '').trim().toLowerCase();
    if (k && !rightIndex.has(k)) rightIndex.set(k, r);
  }
  const newRightCols = rightCols.filter((c) => c !== keyColumn && !leftCols.includes(c));
  const mergedCols = [...leftCols, ...newRightCols];
  let matchedCount = 0;

  const mergedRows = leftRows.map((l) => {
    const k = String(l[keyColumn] ?? '').trim().toLowerCase();
    const match = rightIndex.get(k);
    if (match) matchedCount++;
    const out: DataRow = { ...l };
    for (const c of newRightCols) {
      out[c] = match ? match[c] : '';
    }
    return out;
  });
  return { rows: mergedRows, columns: mergedCols, matchedCount };
}
