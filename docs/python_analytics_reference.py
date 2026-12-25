"""
InsightForge — Optional Python Analytics Microservice Reference (FastAPI + Pandas + Scikit-learn)

Runtime Note:
The hosted InsightForge container runs Node.js v22 + Express + TypeScript (Python 3.11 is present
without pre-installed Pandas / Scikit-learn / Statsmodels wheels). Therefore, the active web app
executes all KPI, profiling, forecasting, correlation, OLS regression, and Excel export logic
natively in TypeScript with zero external dependency failures.

Use this companion blueprint whenever deploying a dedicated Python analytics worker locally or in
Docker alongside InsightForge:

    pip install fastapi uvicorn pandas numpy scipy statsmodels scikit-learn openpyxl yfinance
    uvicorn docs.python_analytics_reference:app --host 0.0.0.0 --port 8001
"""

from __future__ import annotations

import io
import re
from typing import Any

try:
    import numpy as np
    import pandas as pd
    from fastapi import FastAPI, File, HTTPException, UploadFile
    from sklearn.linear_model import LinearRegression
except ImportError as exc:
    raise SystemExit(
        "Install optional Python packages first: "
        "pip install fastapi uvicorn pandas numpy scipy scikit-learn openpyxl"
    ) from exc


app = FastAPI(title="InsightForge Python Analytics Engine", version="1.0.0")


def parse_smart_numeric(series: pd.Series) -> pd.Series:
    """Parse INR (₹), USD ($), EUR (€), GBP (£), commas, %, and accounting negatives."""
    def _clean(val: Any) -> float | None:
        if val is None or (isinstance(val, float) and np.isnan(val)):
            return None
        s = str(val).strip()
        if not s or s.lower() in {"n/a", "na", "null", "-", "—"}:
            return None
        is_neg = s.startswith("(") and s.endswith(")")
        if is_neg:
            s = s[1:-1]
        s = re.sub(r"(INR|USD|EUR|GBP|Rs\.?)", "", s, flags=re.IGNORECASE)
        s = re.sub(r"[₹$€£,\s%]", "", s)
        try:
            num = float(s)
            return -abs(num) if is_neg else num
        except ValueError:
            return None

    return series.map(_clean)


@app.post("/analyze-upload")
async def analyze_upload(file: UploadFile = File(...), sheet_name: str | None = None):
    """Schema-agnostic profiling & correlation analysis for any CSV or Excel upload."""
    content = await file.read()
    filename = (file.filename or "").lower()

    if filename.endswith(".csv") or filename.endswith(".tsv"):
        sep = "\t" if filename.endswith(".tsv") else ","
        df = pd.read_csv(io.BytesIO(content), sep=sep, dtype=str)
    elif filename.endswith(".xlsx") or filename.endswith(".xls"):
        df = pd.read_excel(io.BytesIO(content), sheet_name=sheet_name or 0, dtype=str)
    else:
        raise HTTPException(status_code=400, detail="Unsupported file format. Use .csv, .tsv, or .xlsx.")

    numeric_cols: dict[str, pd.Series] = {}
    summary_stats: list[dict[str, Any]] = []

    for col in df.columns:
        parsed = parse_smart_numeric(df[col])
        non_empty = int(df[col].notna().sum())
        valid = int(parsed.notna().sum())
        if non_empty > 0 and valid / non_empty >= 0.75:
            numeric_cols[col] = parsed
            q1 = float(parsed.quantile(0.25))
            q3 = float(parsed.quantile(0.75))
            iqr = q3 - q1
            outliers = int(((parsed < q1 - 1.5 * iqr) | (parsed > q3 + 1.5 * iqr)).sum()) if iqr > 0 else 0
            summary_stats.append({
                "column": col,
                "valid": valid,
                "missing": int(len(df) - valid),
                "mean": round(float(parsed.mean()), 2),
                "median": round(float(parsed.median()), 2),
                "std_dev": round(float(parsed.std(ddof=1)), 2) if valid > 1 else 0.0,
                "min": round(float(parsed.min()), 2),
                "max": round(float(parsed.max()), 2),
                "iqr_outliers": outliers,
            })

    correlations: dict[str, dict[str, float]] = {}
    if len(numeric_cols) >= 2:
        num_df = pd.DataFrame(numeric_cols)
        corr_df = num_df.corr(method="pearson").round(2).fillna(0.0)
        correlations = corr_df.to_dict()

    return {
        "row_count": int(len(df)),
        "column_count": int(len(df.columns)),
        "duplicate_rows": int(df.duplicated().sum()),
        "numeric_stats": summary_stats,
        "correlations": correlations,
    }


@app.post("/regression")
async def ols_regression(payload: dict[str, list[float]]):
    """Fit simple linear regression using scikit-learn on paired X, Y numeric arrays."""
    xs = payload.get("x", [])
    ys = payload.get("y", [])
    if len(xs) < 2 or len(xs) != len(ys):
        raise HTTPException(status_code=400, detail="Equal-length numeric arrays (>=2 rows) required.")
    arr_x = np.array(xs, dtype=float).reshape(-1, 1)
    arr_y = np.array(ys, dtype=float)
    model = LinearRegression().fit(arr_x, arr_y)
    return {
        "slope": round(float(model.coef_[0]), 4),
        "intercept": round(float(model.intercept_), 4),
        "r_squared": round(float(model.score(arr_x, arr_y)), 4),
    }
