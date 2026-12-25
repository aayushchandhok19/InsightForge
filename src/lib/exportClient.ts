import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import Papa from 'papaparse';
import type { DataRow, ProblemSolverResult, Recommendation } from '../types/domain';
import { apiUrl } from './api';

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadCSV(rows: DataRow[], filename: string) {
  const csv = Papa.unparse(rows);
  triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export async function downloadExcelReport(
  token: string,
  payload: {
    title: string;
    datasetName: string;
    sourceType: string;
    reportingPeriod: string;
    originalRows: DataRow[];
    cleanedRows?: DataRow[];
    kpis: { label: string; value: string; formulaNote: string }[];
    salesSummary?: DataRow[];
    inventorySummary?: DataRow[];
    customerSummary?: DataRow[];
    operationsSummary?: DataRow[];
    recommendations: Recommendation[];
    sources: { name: string; type: string; url: string; license: string; notes: string }[];
  },
  filename = 'InsightForge_Business_Report.xlsx'
) {
  const res = await fetch(apiUrl('/api/export/excel'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Excel export failed' }));
    throw new Error(err.error || 'Excel export failed');
  }
  const blob = await res.blob();
  triggerBlobDownload(blob, filename);
}

export function downloadExecutivePDF(params: {
  title: string;
  businessProblem: string;
  datasetName: string;
  sourceClassification: string;
  reportingPeriod: string;
  qualityScore: number;
  rowCount: number;
  kpis: { label: string; value: string; context?: string }[];
  findings: string[];
  factors: string[];
  recommendations: Recommendation[];
  limitations: string[];
  filename?: string;
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const navy = [15, 23, 42] as [number, number, number];
  const blue = [29, 78, 216] as [number, number, number];
  const muted = [100, 116, 139] as [number, number, number];

  // Page 1: Cover Page
  doc.setFillColor(...navy);
  doc.rect(0, 0, pageW, 220, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('INSIGHTFORGE  ·  DECISION INTELLIGENCE REPORT', 48, 72);
  doc.setFontSize(26);
  doc.text(doc.splitTextToSize(params.title, pageW - 96), 48, 120);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text('Transforming Business Data into Smarter Decisions', 48, 192);

  doc.setTextColor(...navy);
  doc.setFontSize(11);
  let y = 280;
  const meta: [string, string][] = [
    ['Dataset Analyzed', params.datasetName],
    ['Data Classification', params.sourceClassification],
    ['Reporting Period', params.reportingPeriod],
    ['Records Evaluated', String(params.rowCount)],
    ['Data Quality Score', `${params.qualityScore} / 100`],
    ['Generated On', new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })],
  ];
  autoTable(doc, {
    startY: y,
    margin: { left: 48, right: 48 },
    theme: 'grid',
    head: [['Report Metadata', 'Details']],
    body: meta,
    headStyles: { fillColor: blue, textColor: 255, fontSize: 10 },
    styles: { fontSize: 10, cellPadding: 8 },
  });

  y = (doc as any).lastAutoTable.finalY + 36;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Table of Contents (15-Section Executive Standard)', 48, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...muted);
  const toc = [
    '01. Cover Page   ·   02. Executive Summary   ·   03. Business Problem   ·   04. Objectives',
    '05. Dataset Description   ·   06. Data Quality Assessment   ·   07. Analytical Methodology',
    '08. KPI Calculations   ·   09. Key Quantitative Visuals   ·   10. Key Findings',
    '11. Contributing Factors   ·   12. Evidence-Based Recommendations   ·   13. Risks & Limitations',
    '14. Conclusion   ·   15. Data Sources & Classification',
  ];
  doc.text(toc, 48, y + 22, { lineHeightFactor: 1.7 });

  // Page 2+: Structured Executive Report Content
  doc.addPage();
  let curY = 56;
  const addSection = (title: string, body: string) => {
    if (curY > 700) {
      doc.addPage();
      curY = 56;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...blue);
    doc.text(title, 48, curY);
    curY += 16;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...navy);
    const lines = doc.splitTextToSize(body, pageW - 96);
    doc.text(lines, 48, curY, { lineHeightFactor: 1.45 });
    curY += lines.length * 14 + 14;
  };

  addSection('02. Executive Summary', `This report evaluates ${params.rowCount} records from "${params.datasetName}" (${params.sourceClassification}) covering ${params.reportingPeriod}. All reported KPIs, correlations, and findings are calculated deterministically from the source rows.`);
  addSection('03. Business Problem', params.businessProblem);
  addSection('04. Objectives', 'Quantify core operational performance, pinpoint bottlenecks or anomalies across dimensions, validate data completeness prior to modeling, and translate findings into prioritized, evidence-backed management actions.');
  addSection('05. Dataset Description & 06. Data Quality Assessment', `Overall Data Quality Score: ${params.qualityScore}/100 across ${params.rowCount} records. Classification: ${params.sourceClassification}. Note: synthetic demonstration records are strictly separated from user-uploaded business files.`);
  addSection('07. Analytical Methodology', 'Descriptive statistics, Pareto concentration analysis, ABC/XYZ inventory classification, RFM customer segmentation, Pearson correlation coefficients, and chronological 80/20 forecasting validation where time-series data is available.');

  autoTable(doc, {
    startY: curY,
    margin: { left: 48, right: 48 },
    head: [['08. KPI Metric', 'Calculated Value', 'Basis / Context']],
    body: params.kpis.map((k) => [k.label, k.value, k.context || 'Dataset calculation']),
    headStyles: { fillColor: navy, textColor: 255, fontSize: 9.5 },
    styles: { fontSize: 9.5, cellPadding: 6 },
  });
  curY = (doc as any).lastAutoTable.finalY + 24;

  addSection('10. Key Findings', params.findings.map((f, i) => `${i + 1}. ${f}`).join('\n'));
  addSection('11. Potential Contributing Factors', params.factors.map((f, i) => `• ${f}`).join('\n'));

  if (curY > 620) {
    doc.addPage();
    curY = 56;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...blue);
  doc.text('12. Evidence-Based Recommendations', 48, curY);
  autoTable(doc, {
    startY: curY + 12,
    margin: { left: 48, right: 48 },
    head: [['Priority', 'Problem', 'Evidence', 'Recommended Action', 'Target KPI']],
    body: params.recommendations.map((r) => [r.priority, r.problem, r.evidence, r.action, r.kpi]),
    headStyles: { fillColor: blue, textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8.5, cellPadding: 5 },
    columnStyles: { 0: { cellWidth: 46 } },
  });
  curY = (doc as any).lastAutoTable.finalY + 24;

  addSection('13. Risks & Limitations', params.limitations.map((l) => `• ${l}`).join('\n'));
  addSection('14. Conclusion', 'Focus implementation on High-priority operational actions backed by verified KPI baselines. Re-run diagnostics after collecting the next reporting cycle to measure realized delta against baseline.');
  addSection('15. Data Sources & Integrity Notice', `Primary dataset: ${params.datasetName} (${params.sourceClassification}). Correlation findings do not imply proven causation. Scenario simulations are clearly separated from realized business metrics.`);

  doc.save(params.filename || 'InsightForge_Management_Report.pdf');
}

export function exportProblemSolverPDF(res: ProblemSolverResult) {
  downloadExecutivePDF({
    title: `Analysis Brief: ${res.domainLabel}`,
    businessProblem: res.question,
    datasetName: res.datasetName,
    sourceClassification:
      res.sourceType === 'synthetic_demo' ? 'Synthetic Demonstration Dataset' : res.sourceType === 'public_dataset' ? 'Public Open Dataset' : 'User-Uploaded Dataset',
    reportingPeriod: res.reportingPeriod,
    qualityScore: res.dataQualitySummary.overallScore,
    rowCount: res.dataQualitySummary.rowCount,
    kpis: res.kpis,
    findings: res.findings,
    factors: res.contributingFactors,
    recommendations: res.recommendations,
    limitations: res.limitations,
    filename: `InsightForge_${res.domain}_Analysis.pdf`,
  });
}
