import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { BillRecord } from "../contracts/data";

export function exportBillPdf(params: {
  bill: BillRecord;
  customerName: string;
  customerEmail: string;
  meterNumber: string;
  zoneName: string;
}): void {
  const { bill, customerName, customerEmail, meterNumber, zoneName } = params;
  const doc = new jsPDF();

  doc.setFontSize(18);
  doc.setTextColor(32, 43, 60);
  doc.text("MDMS Electricity Bill", 14, 20);

  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated: ${new Date().toLocaleString("en-IN")}`, 14, 27);

  autoTable(doc, {
    startY: 34,
    theme: "grid",
    headStyles: { fillColor: [66, 104, 213] },
    head: [["Field", "Details"]],
    body: [
      ["Bill ID", bill.id],
      ["Customer", `${customerName} (${customerEmail})`],
      ["Zone", zoneName],
      ["Meter Number", meterNumber],
      ["Billing Period", `${bill.billingStartDate} to ${bill.billingEndDate}`],
      ["Units Consumed", `${bill.unitsConsumed.toFixed(2)} kWh`],
      ["Total Amount", `INR ${bill.amount.toLocaleString("en-IN")}`],
      ["Due Date", bill.dueDate],
      ["Status", bill.status],
      ["Paid Date", bill.paidDate ?? "Not paid"],
    ],
  });

  doc.save(`MDMS-Bill-${bill.id}.pdf`);
}


export function exportZoneReportPdf(params: {
  zoneName: string;
  from: string;
  to: string;
  meterLabel: string;
  totalKwh: number;
  rows: Array<{
    timestamp: string;
    meterId: string;
    usage: number;
    status?: string;
  }>;
}): void {
  const { zoneName, from, to, meterLabel, totalKwh, rows } = params;
  const doc = new jsPDF();

  doc.setFontSize(18);
  doc.setTextColor(32, 43, 60);
  doc.text("MDMS Zone Consumption Report", 14, 20);

  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(`Zone: ${zoneName} | Scope: ${meterLabel}`, 14, 28);
  doc.text(
    `Date Range: ${from} to ${to} | Total: ${totalKwh.toFixed(2)} kWh`,
    14,
    34,
  );

  autoTable(doc, {
    startY: 42,
    theme: "grid",
    headStyles: { fillColor: [79, 70, 229] },
    head: [["Timestamp", "Meter", "Usage (kWh)", "Status"]],
    body: rows.map((row) => [
      row.timestamp,
      row.meterId,
      row.usage.toFixed(2),
      row.status ?? "Recorded",
    ]),
  });

  doc.save(`MDMS-Zone-Report-${from}-to-${to}.pdf`);
}

export function exportAuditLogsPdf(params: {
  title?: string;
  rows: Array<{
    id: string;
    timestamp: string;
    user: string;
    action: string;
    resource: string;
    status: string;
  }>;
}): void {
  const { title = "MDMS Enterprise Audit Logs", rows } = params;
  const doc = new jsPDF();

  doc.setFontSize(18);
  doc.setTextColor(32, 43, 60);
  doc.text(title, 14, 20);

  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Generated: ${new Date().toLocaleString("en-IN")} | Records: ${rows.length}`,
    14,
    27,
  );

  autoTable(doc, {
    startY: 34,
    theme: "grid",
    headStyles: { fillColor: [79, 70, 229] },
    head: [["Log ID", "Timestamp", "User", "Action", "Resource", "Status"]],
    body: rows.map((row) => [
      row.id,
      row.timestamp,
      row.user,
      row.action,
      row.resource,
      row.status,
    ]),
  });

  doc.save(`MDMS-Audit-Logs-${new Date().toISOString().slice(0, 10)}.pdf`);
}
