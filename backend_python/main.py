"""
InsightForge Optional Python Analytics API (FastAPI).
Deploy independently and set PYTHON_API_URL in the Node/Express server environment
so /api/python/status and /api/python/analyze proxy directly to this service.
"""

from __future__ import annotations

import os
from typing import Any

import pandas as pd
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from analyzer import forecast_series, load_dataframe, profile_dataframe

app = FastAPI(title="InsightForge Python Analytics API", version="1.0.0")

allowed_origins = os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in allowed_origins if o.strip()],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Authorization", "X-Internal-Token"],
)


class RowsAnalyzeRequest(BaseModel):
    rows: list[dict[str, Any]] = Field(..., min_length=1, max_length=50000)


class ForecastRequest(BaseModel):
    periods: list[str] = Field(..., min_length=4)
    values: list[float] = Field(..., min_length=4)
    horizon: int = Field(default=3, ge=1, le=12)


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "ok": True,
        "service": "insightforge-python-api",
        "libraries": ["fastapi", "pandas", "numpy", "scikit-learn", "openpyxl"],
    }


@app.post("/analyze-rows")
def analyze_rows(payload: RowsAnalyzeRequest) -> dict[str, Any]:
    try:
        df = pd.DataFrame(payload.rows)
        return profile_dataframe(df)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Analysis failed: {exc}") from exc


@app.post("/analyze-upload")
async def analyze_upload(
    file: UploadFile = File(...),
    sheet_name: str | None = Form(default=None),
) -> dict[str, Any]:
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > 15 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File exceeds 15 MB limit.")
    try:
        df, sheets = load_dataframe(content, file.filename or "upload.csv", sheet_name)
        report = profile_dataframe(df)
        report["sheets"] = sheets
        report["selectedSheet"] = sheet_name or sheets[0]
        return report
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not parse file: {exc}") from exc


@app.post("/forecast")
def forecast(payload: ForecastRequest) -> dict[str, Any]:
    if len(payload.periods) != len(payload.values):
        raise HTTPException(status_code=400, detail="periods and values must have identical lengths.")
    try:
        return forecast_series(payload.periods, payload.values, payload.horizon)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
