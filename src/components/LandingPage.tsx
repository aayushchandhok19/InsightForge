import { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Boxes,
  Compass,
  FileSpreadsheet,
  GitBranch,
  LineChart,
  Sliders,
  Truck,
  Users,
  Workflow,
} from 'lucide-react';

interface LandingPageProps {
  onLaunchDemo: () => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
}

const MODULES = [
  {
    icon: Compass,
    title: '01. Business Problem Solver',
    desc: 'Ask operational questions in plain English. Validates dataset columns first, computes real KPIs and root-cause breakdowns, and refuses to fabricate missing data.',
  },
  {
    icon: BarChart3,
    title: '02. Sales & Revenue Operations',
    desc: 'Multi-period trends, Pareto revenue concentration, regional variance, salesperson benchmarks, discount elasticity checks, and return rate analysis.',
  },
  {
    icon: Boxes,
    title: '03. Inventory Management',
    desc: 'ABC/XYZ matrix segmentation, DIO and turnover ratios, stockout risk flags, reorder-point gaps, ageing buckets, and stagnant stock valuation.',
  },
  {
    icon: Truck,
    title: '04. Supply Chain & Procurement',
    desc: 'Supplier OTIF scorecards, defect rates, lead-time slippage, carrier comparison, and pick-pack-transit fulfillment bottleneck timing.',
  },
  {
    icon: Users,
    title: '05. Customer & Retention',
    desc: 'RFM behavioral segmentation, signup cohort retention curves, repeat order rates, complaint tracking, and privacy-first PII masking.',
  },
  {
    icon: LineChart,
    title: '06. Predictive & Scenarios',
    desc: 'Chronological 80/20 validated forecasting (MAE, RMSE, MAPE), OLS regression, logistic churn risk, K-Means clustering, and interactive what-if modeling.',
  },
];

const WORKFLOW_STEPS = [
  {
    num: '01',
    title: 'Connect or upload operational data',
    detail: 'Import CSV, XLSX, or XLS spreadsheets in Data Lab, or start with the clearly labeled synthetic operations suite.',
  },
  {
    num: '02',
    title: 'Audit quality before modeling',
    detail: 'Inspect missing cells, duplicates, inconsistent casing, and IQR outliers. Cleaning creates a safe copy — originals stay untouched.',
  },
  {
    num: '03',
    title: 'Diagnose problems & test scenarios',
    detail: 'Query the Business Problem Solver, explore six domain dashboards, run validated forecasts, and simulate operational changes.',
  },
  {
    num: '04',
    title: 'Export executive deliverables',
    detail: 'Download 10-sheet Excel workbooks with live formulas, 15-section management PDFs, and Power BI-ready Star Schema tables with DAX.',
  },
];

export function LandingPage({ onLaunchDemo, onOpenAuth }: LandingPageProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [opsImgFailed, setOpsImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="text-lg font-display font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            InsightForge
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#capabilities" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#workflow" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Workflow
            </a>
            <a href="#deliverables" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Power BI &amp; Excel
            </a>
            <a href="#integrity" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Integrity
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              onClick={onLaunchDemo}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Launch Workspace
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Split Section */}
        <section className="max-w-7xl mx-auto px-6 pt-14 pb-16 lg:pt-20 lg:pb-20">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-semibold text-blue-700 tracking-wide mb-3">
                Business Performance &amp; Decision Intelligence
              </p>
              <h1 className="text-4xl lg:text-5xl font-display font-bold text-slate-900 leading-[1.12] tracking-tight text-balance">
                Transforming Business Data into Smarter Decisions
              </h1>
              <p className="mt-5 text-base text-slate-600 leading-relaxed max-w-xl">
                InsightForge turns raw sales, inventory, supply chain, customer, HR, and fulfillment records into
                evidence-based diagnostics, validated demand forecasts, scenario simulations, and executive reports.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  onClick={onLaunchDemo}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors"
                >
                  Open Demo Workspace
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => onOpenAuth('register')}
                  className="px-5 py-3 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors"
                >
                  Create Account
                </button>
                <button
                  onClick={() => onOpenAuth('login')}
                  className="px-3 py-3 text-sm font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4 transition-colors"
                >
                  Sign In
                </button>
              </div>

              <p className="mt-6 text-xs text-slate-500">
                Built strictly for operations, supply chain, sales, customer retention, and workforce analytics — with zero equity trading or fabricated metrics.
              </p>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[280px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/hero_analytics_workspace_1798182128870.jpg"
                    alt="Executive analytics boardroom with modern architectural daylight"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-slate-100 to-blue-50">
                    <BarChart3 className="w-12 h-12 text-blue-700 mb-3" />
                    <p className="text-sm font-display font-semibold text-slate-900">InsightForge Executive Workspace</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Full-width 4-column Operational Focus Strip below hero split */}
          <div className="mt-14 pt-8 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <p className="text-2xl font-display font-bold text-slate-900 tabular-nums">6 Domains</p>
              <p className="text-xs text-slate-600 mt-1">Sales, Inventory, Supply Chain, Customer, HR &amp; Operations</p>
            </div>
            <div>
              <p className="text-2xl font-display font-bold text-slate-900 tabular-nums">80/20 Split</p>
              <p className="text-xs text-slate-600 mt-1">Chronological validation reporting MAE, RMSE, MAPE &amp; R²</p>
            </div>
            <div>
              <p className="text-2xl font-display font-bold text-slate-900 tabular-nums">5 Blueprints</p>
              <p className="text-xs text-slate-600 mt-1">Power BI Star Schema exports, Power Query M &amp; DAX library</p>
            </div>
            <div>
              <p className="text-2xl font-display font-bold text-slate-900 tabular-nums">10 Sheets</p>
              <p className="text-xs text-slate-600 mt-1">Automated Excel workbooks with live formulas &amp; 15-section PDFs</p>
            </div>
          </div>
        </section>

        {/* Capabilities Grid */}
        <section id="capabilities" className="bg-slate-50 border-y border-slate-200 py-20">
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <p className="text-xs font-semibold text-blue-700 mb-2">Analytics Modules</p>
              <h2 className="text-3xl font-display font-bold text-slate-900 tracking-tight text-balance">
                Purpose-built operational intelligence across every function
              </h2>
              <p className="text-sm text-slate-600 mt-3 leading-relaxed">
                Every dashboard reads directly from your active dataset (persisted in PostgreSQL for registered accounts or isolated in browser memory for demo sessions), calculates metrics dynamically, and states its reporting period and classification clearly.
              </p>
            </div>

            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {MODULES.map((m) => {
                const Icon = m.icon;
                return (
                  <div key={m.title} className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col gap-3">
                    <Icon className="w-5 h-5 text-blue-700" aria-hidden="true" />
                    <h3 className="text-base font-display font-semibold text-slate-900">{m.title}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{m.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="workflow" className="max-w-7xl mx-auto px-6 py-20">
          <div className="grid lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-center">
              <p className="text-xs font-semibold text-blue-700 mb-2">End-to-End Workflow</p>
              <h2 className="text-3xl font-display font-bold text-slate-900 tracking-tight text-balance">
                From messy spreadsheet to board-ready recommendation
              </h2>
              <div className="mt-8 space-y-6">
                {WORKFLOW_STEPS.map((s) => (
                  <div key={s.num} className="flex gap-4">
                    <span className="font-mono text-sm font-semibold text-blue-700 tabular-nums pt-0.5">{s.num}.</span>
                    <div>
                      <h3 className="text-sm font-display font-semibold text-slate-900">{s.title}</h3>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">{s.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="h-full min-h-[320px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                {!opsImgFailed ? (
                  <img
                    src="/src/assets/images/operations_supply_chain_1798182131495.jpg"
                    alt="Modern organized logistics and distribution warehouse"
                    referrerPolicy="no-referrer"
                    onError={() => setOpsImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-slate-100">
                    <Workflow className="w-12 h-12 text-blue-700 mb-3" />
                    <p className="text-sm font-display font-semibold text-slate-900">Operations &amp; Supply Chain Analytics</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Power BI, Excel & Integrity */}
        <section id="deliverables" className="bg-slate-900 text-white py-20">
          <div className="max-w-7xl mx-auto px-6">
            <div className="grid md:grid-cols-3 gap-10">
              <div>
                <GitBranch className="w-5 h-5 text-blue-400 mb-3" />
                <h3 className="text-lg font-display font-semibold">Power BI Star Schema</h3>
                <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                  Five complete dashboard blueprints with downloadable Fact &amp; Dimension CSV tables, Power Query M transformations, and copy-ready DAX measures. Honest desktop setup guide — zero fake embeds.
                </p>
              </div>
              <div>
                <FileSpreadsheet className="w-5 h-5 text-blue-400 mb-3" />
                <h3 className="text-lg font-display font-semibold">Excel Formula Workbooks</h3>
                <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                  Server-generated .xlsx reports containing ten structured sheets: Executive Summary, Original &amp; Cleaned Data, live SUM/AVERAGE/COUNTA formulas, domain analyses, conditional formatting, and sources.
                </p>
              </div>
              <div id="integrity">
                <Sliders className="w-5 h-5 text-blue-400 mb-3" />
                <h3 className="text-lg font-display font-semibold">Analytical Integrity</h3>
                <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                  Original files stay immutable. Synthetic demo datasets carry clear labels. Scenarios show explicit assumptions. Missing columns trigger honest schema diagnostics instead of invented numbers.
                </p>
              </div>
            </div>

            <div className="mt-12 pt-8 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <p className="text-sm text-slate-300">Ready to inspect real operational metrics inside the interactive platform?</p>
              <button
                onClick={onLaunchDemo}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-900 bg-white hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                Enter Demo Workspace
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white border-t border-slate-200 py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <p className="font-medium text-slate-700">InsightForge · Business Performance &amp; Decision Intelligence Platform</p>
          <p>Portfolio &amp; enterprise analytics architecture · Demo sandbox clearly labeled synthetic data</p>
        </div>
      </footer>
    </div>
  );
}
