# InsightForge — Business Performance & Decision Intelligence Platform

**Tagline:** Transforming Business Data into Smarter Decisions.

InsightForge is a full-stack business operations analytics web application designed for sales operations, inventory management, supply chain & procurement, customer behavior & retention, HR & workforce analytics, process efficiency, demand forecasting, what-if scenario modeling, Excel reporting, and Power BI Star Schema preparation.

It intentionally excludes listed-company equity research, stock recommendations, price predictions, and investor portfolio features.

## Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons
- **Backend:** Express + TypeScript (`server.ts`), built-in `node:sqlite` (`data/insightforge.sqlite`, 14 relational tables with foreign keys & indexes)
- **Analytics & ML Engine:** Pure TypeScript modules (`src/lib/`) — descriptive stats, ABC/XYZ matrix, RFM & cohort segmentation, Pearson correlation, OLS regression, Logistic Churn Regression, K-Means clustering, Z-Score/IQR anomaly detection, and chronological 80/20 forecasting validation (MAE, RMSE, MAPE, R²)
- **Exports:** Server-side `exceljs` 10-worksheet `.xlsx` workbooks with live Excel formulas, client-side `jsPDF` + `jspdf-autotable` 15-section executive PDF reports, and `papaparse` / `xlsx` parsing & CSV exports
- **Optional AI Narrative:** Consent-gated `/api/solve-narrative` endpoint using `@google/genai` (only sends aggregated KPIs when explicitly opted in; never sends raw rows or PII)

## Key Commands

```bash
npm install
npm run dev      # Starts Express + Vite dev server on http://localhost:3000
npm run build    # Builds Vite frontend + esbuild backend bundle (server.js)
npm start        # Runs production server on PORT (default 3000)
npx --yes tsx --test src/lib/analytics.test.ts   # Runs 11 analytical unit tests
```

## Security Safeguards

- User passwords salted and hashed via `crypto.scryptSync`, verified with `crypto.timingSafeEqual`.
- HMAC-SHA256 bearer tokens held in React memory only (never stored in `localStorage`).
- Strict `owner_user_id` scoping on every private project, dataset, analysis, and report route.
- Parameterized prepared SQL statements throughout `server/db.ts` and `server.ts`.
- Original uploaded CSV/XLSX data stays immutable during Data Lab cleaning.
- Optional environment variables: `SESSION_SECRET`, `GEMINI_API_KEY`.
