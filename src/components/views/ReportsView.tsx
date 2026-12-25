import { useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import type { DatasetFull, DatasetSourceType, ReportHistoryItem, UnifiedDemoData } from '../../types/domain';
import {
  computeCustomerAnalytics,
  computeExecutiveKPIs,
  computeInventoryAnalytics,
  computeOperationsAnalytics,
  computeSalesAnalytics,
} from '../../lib/analytics';
import { formatMoney, type DetectedCurrency, type NormalizedDatasetResult } from '../../lib/columnMapper';
import { downloadCSV, downloadExcelReport, downloadExecutivePDF } from '../../lib/exportClient';
import { DataTable, PageHeader, Panel } from '../ui/Primitives';
import { apiUrl } from '../../lib/api';

interface ReportsViewProps {
  mode: 'excel' | 'generator';
  token: string;
  projectId: string;
  isDemo?: boolean;
  demo: UnifiedDemoData;
  datasetName: string;
  sourceType: DatasetSourceType;
  isUploadedMode?: boolean;
  activeUploadedDataset?: DatasetFull | null;
  normalized?: NormalizedDatasetResult | null;
  reportHistory: ReportHistoryItem[];
  onReportGenerated: () => void;
  onDemoReportGenerated?: (item: ReportHistoryItem) => void;
}

const EXCEL_SHEETS = [
  '1. Executive Summary',
  '2. Original Data',
  '3. Cleaned Data',
  '4. KPI Calculations (SUM/AVG/COUNTA formulas)',
  '5. Sales Analysis',
  '6. Inventory Analysis',
  '7. Customer Analysis',
  '8. Operations Analysis',
  '9. Recommendations (with conditional formatting)',
  '10. Data Sources',
];

const PDF_SECTIONS = [
  '01. Cover Page',
  '02. Executive Summary',
  '03. Business Problem',
  '04. Objectives',
  '05. Dataset Description',
  '06. Data Quality Assessment',
  '07. Analytical Methodology',
  '08. KPI Calculations',
  '09. Quantitative Visual Reference',
  '10. Key Findings',
  '11. Potential Contributing Factors',
  '12. Recommendations',
  '13. Risks & Limitations',
  '14. Conclusion',
  '15. Data Sources',
];

export function ReportsView({
  mode,
  token,
  projectId,
  isDemo = false,
  demo,
  datasetName,
  sourceType,
  isUploadedMode = false,
  activeUploadedDataset = null,
  normalized = null,
  reportHistory,
  onReportGenerated,
  onDemoReportGenerated,
}: ReportsViewProps) {
  const [title, setTitle] = useState(
    isUploadedMode && activeUploadedDataset
      ? `${activeUploadedDataset.name} — Performance Report`
      : 'Q4 Operations & Business Performance Brief'
  );
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const currencyCode: DetectedCurrency = isUploadedMode && normalized ? normalized.currency.code : 'USD';
  const formatCurrency = (v: number) => formatMoney(v, currencyCode, true);
  const reportingPeriod = isUploadedMode && normalized ? normalized.dateRange.label : 'Jul 2025 – Dec 2026';
  const activeDatasetId = isUploadedMode && activeUploadedDataset ? activeUploadedDataset.id : 'demo-suite';
  const exportRows = isUploadedMode && activeUploadedDataset ? activeUploadedDataset.rows : demo.sales;
  const hasProfit = !isUploadedMode || Boolean(normalized?.hasProfitBasis);
  const hasRevenue = !isUploadedMode || Boolean(normalized?.availableRoles.has('revenue'));

  const scopedDemo =
    isUploadedMode && normalized
      ? { sales: normalized.rows, inventory: [], supplyChain: [], customers: [], hr: [], operations: [] }
      : demo;

  const kpis = computeExecutiveKPIs(scopedDemo);
  const salesAn = computeSalesAnalytics(scopedDemo.sales);
  const invAn = computeInventoryAnalytics(scopedDemo.inventory);
  const custAn = computeCustomerAnalytics(scopedDemo.customers, scopedDemo.sales);
  const opsAn = computeOperationsAnalytics(scopedDemo.operations);

  const recordHistory = async (format: 'pdf' | 'xlsx' | 'csv', sectionsIncluded: number) => {
    if (isDemo) {
      onDemoReportGenerated?.({
        id: `demo-report-${Date.now()}`,
        projectId,
        datasetId: activeDatasetId,
        datasetName,
        title,
        format,
        sectionsIncluded,
        createdAt: new Date().toISOString(),
      });
      return;
    }
    await fetch(apiUrl('/api/reports'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        projectId,
        datasetId: activeDatasetId,
        datasetName,
        title,
        format,
        sectionsIncluded,
      }),
    }).catch(() => {});
    onReportGenerated();
  };

  const handleDownloadExcel = async () => {
    setBusy(true);
    setStatus('');
    try {
      await downloadExcelReport(
        token,
        {
          title,
          datasetName,
          sourceType: sourceType === 'synthetic_demo' ? 'Synthetic Demonstration Dataset' : 'User-Uploaded Dataset',
          reportingPeriod,
          originalRows: exportRows.slice(0, 450),
          cleanedRows: exportRows.slice(0, 450),
          kpis: [
            { label: 'Total Sales Revenue', value: hasRevenue ? formatCurrency(kpis.totalSales) : 'Unavailable', formulaNote: normalized?.lineage.revenue || 'SUM(revenue)' },
            { label: 'Total Records', value: String(exportRows.length), formulaNote: 'COUNTA(rows)' },
            { label: 'Gross Profit', value: hasProfit ? formatCurrency(kpis.grossProfit) : 'Unavailable', formulaNote: hasProfit ? (normalized?.profitBasisNote || 'SUM(gross_profit)') : 'Missing cost/profit column' },
            { label: 'Gross Margin %', value: hasProfit ? `${kpis.grossMarginPct}%` : 'Unavailable', formulaNote: hasProfit ? 'Gross Profit / Revenue' : 'Missing cost/profit column' },
            { label: 'Inventory Turnover', value: isUploadedMode ? 'Unavailable' : `${kpis.inventoryTurnover}x`, formulaNote: 'Annualized COGS / Closing Value' },
            { label: 'Customer Retention', value: isUploadedMode ? 'Unavailable' : `${kpis.customerRetentionPct}%`, formulaNote: 'Active / Total Customers' },
            { label: 'On-Time Delivery', value: isUploadedMode ? 'Unavailable' : `${kpis.onTimeDeliveryPct}%`, formulaNote: 'On-Time POs / Total POs' },
          ],
          salesSummary: salesAn.products.map((p) => ({
            Product: p.product,
            Category: p.category,
            Units: p.units,
            Revenue: p.revenue,
            GrossProfit: p.profit,
            SharePct: p.sharePct,
          })),
          inventorySummary: invAn.classified.map((c) => ({
            SKU: c.sku,
            Product: c.product,
            Warehouse: c.warehouse,
            ClosingStock: c.closingStock,
            ReorderLevel: c.reorderLevel,
            Value: c.inventoryValue,
            StockoutEvents: c.stockoutEvents,
            ABC_XYZ: c.matrix,
          })),
          customerSummary: custAn.rfmSegments.map((s) => ({
            Segment: s.segment,
            Customers: s.count,
            Revenue: s.revenue,
          })),
          operationsSummary: opsAn.facilities.map((f) => ({
            Facility: f.facility,
            AttainmentPct: f.attainmentPct,
            UtilizationPct: f.utilizationPct,
            WastePct: f.wasteRatePct,
            CostPerUnit: f.costPerUnit,
          })),
          recommendations: [
            {
              id: 'r1',
              problem: `${invAn.belowReorderCount} SKU-warehouse lines below reorder point`,
              evidence: `${invAn.totalStockoutEvents} logged stockout events`,
              kpi: 'Stockout Rate',
              action: 'Adjust safety stock on high-value A-class and volatile Z-class SKUs.',
              priority: 'High',
              expectedDirection: 'Reduce stockouts',
              dependencies: 'Supplier lead times',
              risks: 'Higher carrying cost',
              limitations: 'Historical demand velocity only',
            },
            {
              id: 'r2',
              problem: `${invAn.deadStockCount} dead stock SKU-locations (>90 days idle)`,
              evidence: `${formatCurrency(invAn.deadStockValue)} tied up`,
              kpi: 'Inventory Turnover / DIO',
              action: 'Execute targeted clearance or inter-warehouse stock balancing.',
              priority: 'Medium',
              expectedDirection: 'Release working capital',
              dependencies: 'Sales promotion approval',
              risks: 'Short-term margin compression',
              limitations: 'Based on last sale date',
            },
          ],
          sources: [
            {
              name: datasetName,
              type: sourceType,
              url: 'Internal Workspace',
              license: 'Synthetic Demo / CC0',
              notes: 'All workbook figures derived directly from active dataset rows.',
            },
          ],
        },
        `${title.replace(/[^a-z0-9]+/gi, '_')}.xlsx`
      );
      await recordHistory('xlsx', 10);
      setStatus('10-worksheet Excel workbook generated and downloaded.');
    } catch (err: any) {
      setStatus(err.message || 'Excel export failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPDF = async () => {
    downloadExecutivePDF({
      title,
      businessProblem: 'Cross-functional performance review evaluating sales concentration, inventory stockout/ageing risk, supplier delivery reliability, customer retention, and fulfillment efficiency.',
      datasetName,
      sourceClassification: sourceType === 'synthetic_demo' ? 'Synthetic Demonstration Dataset' : 'User-Uploaded Dataset',
      reportingPeriod,
      qualityScore: isUploadedMode && activeUploadedDataset ? activeUploadedDataset.qualityScore : 98.5,
      rowCount: isUploadedMode ? exportRows.length : demo.sales.length + demo.inventory.length + demo.supplyChain.length,
      kpis: [
        { label: 'Total Sales Revenue', value: hasRevenue ? formatCurrency(kpis.totalSales) : 'Unavailable', context: `${exportRows.length} records` },
        { label: 'Gross Margin', value: hasProfit ? `${kpis.grossMarginPct}%` : 'Unavailable', context: hasProfit ? formatCurrency(kpis.grossProfit) : 'Missing cost/profit col' },
        { label: 'Inventory Turnover', value: isUploadedMode ? 'Unavailable' : `${kpis.inventoryTurnover}x`, context: isUploadedMode ? 'Requires inventory table' : `DIO: ${invAn.dio} days` },
        { label: 'On-Time Delivery', value: isUploadedMode ? 'Unavailable' : `${kpis.onTimeDeliveryPct}%`, context: isUploadedMode ? 'Requires PO table' : 'PO promised vs actual' },
        { label: 'Customer Retention', value: isUploadedMode ? 'Unavailable' : `${kpis.customerRetentionPct}%`, context: isUploadedMode ? 'Requires customer table' : 'Active within 115 days' },
        { label: 'Employee Turnover', value: isUploadedMode ? 'Unavailable' : `${kpis.employeeTurnoverPct}%`, context: isUploadedMode ? 'Requires HR table' : 'Aggregate HR table' },
      ],
      findings: [
        `Total revenue reached ${formatCurrency(kpis.totalSales)} with top 20% products accounting for ${salesAn.top20RevenueShare}% of revenue.`,
        `${invAn.belowReorderCount} SKU-warehouse records sit below reorder point; dead stock (>90d) ties up ${formatCurrency(invAn.deadStockValue)}.`,
        `Discount % shows an inverse correlation with gross margin (r = ${salesAn.discountVsMarginCorr}).`,
      ],
      factors: [
        'Supplier lead-time variance and carrier handoff bottlenecks lengthen fulfillment cycles.',
        'Product returns and unresolved complaints correlate with lower repeat purchase depth.',
      ],
      recommendations: [
        {
          id: 'p1',
          problem: 'Reorder-point shortfalls on active SKUs',
          evidence: `${invAn.belowReorderCount} records below reorder level`,
          kpi: 'Stockout Rate',
          action: 'Re-calibrate safety stock buffers on AZ/AX inventory items.',
          priority: 'High',
          expectedDirection: 'Fewer stockouts',
          dependencies: 'Confirmed vendor lead times',
          risks: 'Higher working capital tie-up',
          limitations: 'No promotional calendar ingested',
        },
        {
          id: 'p2',
          problem: 'Discount erosion of realized margin',
          evidence: `r = ${salesAn.discountVsMarginCorr} vs gross margin`,
          kpi: 'Gross Margin %',
          action: 'Apply approval thresholds above 10% discount.',
          priority: 'Medium',
          expectedDirection: 'Protect margin',
          dependencies: 'Commercial team buy-in',
          risks: 'Price pushback in distributor tier',
          limitations: 'Elasticity differs by SKU',
        },
      ],
      limitations: [
        'Synthetic demo data shown for portfolio demonstration unless replaced by user upload.',
        'Correlation does not imply causation.',
      ],
      filename: `${title.replace(/[^a-z0-9]+/gi, '_')}.pdf`,
    });
    await recordHistory('pdf', 15);
    setStatus('15-section executive PDF report downloaded.');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'excel' ? 'Excel Automation & Reports' : 'Business Report Generator'}
        subtitle={
          mode === 'excel'
            ? 'Generate real multi-sheet .xlsx workbooks via ExcelJS featuring live SUM/AVERAGE/COUNTA formulas, auto-filters, frozen headers, and conditional formatting.'
            : 'Build presentation-ready management deliverables exported directly as PDF, Excel (.xlsx), or raw CSV.'
        }
        sourceType={sourceType}
        datasetLabel={datasetName}
      />

      <Panel title="Configure Deliverable" subtitle="Custom title appears on the cover page / Executive Summary sheet">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <label htmlFor="rep-title" className="sr-only">
              Report title
            </label>
            <input
              id="rep-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-md focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              disabled={busy}
              onClick={handleDownloadExcel}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-md"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {busy ? 'Generating...' : 'Download Excel (.xlsx)'}
            </button>
            <button
              onClick={handleDownloadPDF}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md"
            >
              <FileText className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              onClick={async () => {
                downloadCSV(exportRows, `${title.replace(/[^a-z0-9]+/gi, '_')}.csv`);
                await recordHistory('csv', 1);
                setStatus('CSV dataset export downloaded.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        </div>
        {status && <p className="text-xs text-emerald-800 mt-3">{status}</p>}
      </Panel>

      <div className="grid lg:grid-cols-2 gap-5">
        <Panel title="10-Worksheet Excel Structure" subtitle="Auto-generated via ExcelJS with live formulas">
          <ul className="space-y-1.5 text-xs text-slate-700">
            {EXCEL_SHEETS.map((s) => (
              <li key={s} className="py-1 border-b border-slate-100 last:border-0 font-mono">
                {s}
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="15-Section Executive PDF Standard" subtitle="Generated via jsPDF + AutoTable">
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-slate-700">
            {PDF_SECTIONS.map((s) => (
              <li key={s} className="py-1 border-b border-slate-100 font-mono">
                {s}
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel
        title="Report Generation History"
        subtitle={isDemo ? 'Stored in your isolated browser memory for this demo session' : 'Persisted in PostgreSQL database for your workspace'}
      >
        <DataTable
          columns={['Title', 'Dataset', 'Format', 'Sections', 'Generated At']}
          rows={reportHistory.map((r) => ({
            Title: r.title,
            Dataset: r.datasetName,
            Format: r.format.toUpperCase(),
            Sections: r.sectionsIncluded,
            'Generated At': r.createdAt.slice(0, 16).replace('T', ' '),
          }))}
          emptyText="No reports exported yet. Download an Excel workbook or PDF above to log your first report."
        />
      </Panel>
    </div>
  );
}
