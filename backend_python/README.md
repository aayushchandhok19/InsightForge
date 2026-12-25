# InsightForge Python Analytics Microservice

This optional FastAPI service executes Pandas, NumPy, and Scikit-learn profiling and forecasting for InsightForge when deployed alongside the main Node.js/Express application.

> **Important:** The default Google AI Studio preview container ships with stdlib Python 3.11 only (no `pip`, `pandas`, or `scikit-learn`). InsightForge never simulates Python execution in JavaScript — when `PYTHON_API_URL` is not configured, the UI honestly reports that Python is unavailable and executes verified TypeScript statistical engines in the browser/server.

## Local Setup
```bash
cd backend_python
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

Then set on the Express server:
```bash
export PYTHON_API_URL="http://localhost:8000"
```

## Endpoints
- `GET /health` — Service readiness and loaded libraries
- `POST /analyze-rows` — Profile JSON row arrays with Pandas/NumPy (`descriptive stats`, `IQR outliers`, `Pearson correlations`)
- `POST /analyze-upload` — Parse CSV, TSV, or multi-sheet XLSX files directly via OpenPyXL/Pandas
- `POST /forecast` — Out-of-sample OLS linear trend evaluation and forward forecast via Scikit-learn

## Docker Deployment
```bash
docker build -t insightforge-python ./backend_python
docker run -p 8000:8000 insightforge-python
```
