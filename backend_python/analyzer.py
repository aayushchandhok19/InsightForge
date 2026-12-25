"""
InsightForge Python Analytics Engine (Pandas, NumPy, SciPy/Scikit-learn).
Computes descriptive statistics, correlation matrices, OLS linear trend forecasts,
and IQR outlier detection strictly from submitted JSON rows or uploaded CSV/XLSX files.
Never fabricates metrics when required columns are absent.
"""

from __future__ import annotations

import io
from typing import Any

import numpy as np
import pandas as pd
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score


def load_dataframe(content: bytes, filename: str, sheet_name: str | None = None) -> tuple[pd.DataFrame, list[str]]:
    lower = filename.lower()
    if lower.endswith(".xlsx") or lower.endswith(".xls"):
        xl = pd.ExcelFile(io.BytesIO(content))
        sheets = list(xl.sheet_names)
        chosen = sheet_name if (sheet_name and sheet_name in sheets) else sheets[0]
        df = xl.parse(chosen)
        return df, sheets
    if lower.endswith(".tsv"):
        df = pd.read_csv(io.BytesIO(content), sep="\t")
        return df, ["TSV"]
    df = pd.read_csv(io.BytesIO(content))
    return df, ["CSV"]


def clean_numeric_series(series: pd.Series) -> pd.Series:
    if pd.api.types.is_numeric_dtype(series):
        return pd.to_numeric(series, errors="coerce")
    cleaned = (
        series.astype(str)
        .str.strip()
        .str.replace(r"^\((.+)\)$", r"-\1", regex=True)
        .str.replace(r"(INR|USD|EUR|GBP|Rs\.?)", "", regex=True, case=False)
        .str.replace(r"[₹$€£,\s%]", "", regex=True)
    )
    return pd.to_numeric(cleaned, errors="coerce")


def profile_dataframe(df: pd.DataFrame) -> dict[str, Any]:
    row_count, col_count = df.shape
    duplicate_rows = int(df.duplicated().sum())
    total_missing = int(df.isna().sum().sum())
    total_cells = max(1, row_count * max(1, col_count))
    missing_pct = round((total_missing / total_cells) * 100.0, 2)

    numeric_stats: list[dict[str, Any]] = []
    numeric_cols: list[str] = []
    date_cols: list[str] = []
    categorical_cols: list[str] = []

    for col in df.columns:
        s = df[col]
        num_s = clean_numeric_series(s)
        non_null = int(s.notna().sum())
        num_valid = int(num_s.notna().sum())

        if non_null > 0 and (num_valid / non_null) >= 0.75:
            numeric_cols.append(str(col))
            vals = num_s.dropna()
            q1 = float(vals.quantile(0.25))
            q3 = float(vals.quantile(0.75))
            iqr = q3 - q1
            outliers = int(((vals < q1 - 1.5 * iqr) | (vals > q3 + 1.5 * iqr)).sum()) if iqr > 0 else 0
            numeric_stats.append({
                "name": str(col),
                "valid": int(vals.count()),
                "missing": int(row_count - vals.count()),
                "sum": round(float(vals.sum()), 2),
                "mean": round(float(vals.mean()), 2),
                "median": round(float(vals.median()), 2),
                "stdDev": round(float(vals.std(ddof=1)), 2) if len(vals) > 1 else 0.0,
                "min": round(float(vals.min()), 2),
                "max": round(float(vals.max()), 2),
                "q1": round(q1, 2),
                "q3": round(q3, 2),
                "iqr": round(iqr, 2),
                "outliers": outliers,
            })
        else:
            dt_s = pd.to_datetime(s, errors="coerce")
            if non_null > 0 and (int(dt_s.notna().sum()) / non_null) >= 0.7:
                date_cols.append(str(col))
            else:
                categorical_cols.append(str(col))

    completeness = max(0.0, 100.0 - missing_pct)
    uniqueness = max(0.0, 100.0 - (duplicate_rows / max(1, row_count)) * 100.0)
    quality_score = round(completeness * 0.65 + uniqueness * 0.35, 2)

    correlations: list[dict[str, Any]] = []
    if len(numeric_cols) >= 2:
        num_df = pd.DataFrame({c: clean_numeric_series(df[c]) for c in numeric_cols[:12]})
        corr_matrix = num_df.corr(method="pearson")
        cols = list(corr_matrix.columns)
        for i in range(len(cols)):
            for j in range(i + 1, len(cols)):
                r_val = corr_matrix.iloc[i, j]
                if pd.notna(r_val):
                    correlations.append({
                        "colA": str(cols[i]),
                        "colB": str(cols[j]),
                        "r": round(float(r_val), 3),
                    })
        correlations.sort(key=lambda x: abs(x["r"]), reverse=True)

    return {
        "engine": "python-pandas",
        "rowCount": int(row_count),
        "columnCount": int(col_count),
        "duplicateRows": duplicate_rows,
        "totalMissingCells": total_missing,
        "missingCellPct": missing_pct,
        "qualityScore": quality_score,
        "numericColumns": numeric_cols,
        "dateColumns": date_cols,
        "categoricalColumns": categorical_cols,
        "numericStats": numeric_stats,
        "strongestCorrelations": correlations[:10],
    }


def forecast_series(periods: list[str], values: list[float], horizon: int = 3) -> dict[str, Any]:
    if len(values) < 4:
        raise ValueError("At least 4 time-series periods are required for out-of-sample trend validation.")

    y = np.array(values, dtype=float)
    x = np.arange(len(y), dtype=float).reshape(-1, 1)

    split_idx = max(2, int(len(y) * 0.8))
    x_train, x_test = x[:split_idx], x[split_idx:]
    y_train, y_test = y[:split_idx], y[split_idx:]

    model = LinearRegression()
    model.fit(x_train, y_train)

    y_test_pred = model.predict(x_test) if len(x_test) > 0 else np.array([])
    mae = float(mean_absolute_error(y_test, y_test_pred)) if len(y_test) > 0 else 0.0
    rmse = float(np.sqrt(mean_squared_error(y_test, y_test_pred))) if len(y_test) > 0 else 0.0
    denom = np.where(np.abs(y_test) < 1e-9, 1.0, np.abs(y_test))
    mape = float(np.mean(np.abs((y_test - y_test_pred) / denom)) * 100.0) if len(y_test) > 0 else 0.0
    r2 = float(r2_score(y_test, y_test_pred)) if len(y_test) >= 2 else 0.0

    # Refit on full series for forward forecast
    full_model = LinearRegression()
    full_model.fit(x, y)
    future_x = np.arange(len(y), len(y) + horizon, dtype=float).reshape(-1, 1)
    future_pred = full_model.predict(future_x)

    return {
        "engine": "python-scikit-learn",
        "model": "OLS Linear Trend (scikit-learn)",
        "trainSize": int(len(x_train)),
        "testSize": int(len(x_test)),
        "horizon": int(horizon),
        "mae": round(mae, 2),
        "rmse": round(rmse, 2),
        "mape": round(mape, 2),
        "rSquared": round(r2, 4),
        "slopePerPeriod": round(float(full_model.coef_[0]), 2),
        "forecast": [round(float(v), 2) for v in future_pred],
        "sourcePeriods": periods,
    }
