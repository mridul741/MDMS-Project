
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type {
  BillRecord,
  PaymentRecord,
} from "../contracts/data";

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
      ...(bill.chargeBreakdown
        ? [
            ["Energy Charge", `INR ${bill.chargeBreakdown.energyCharge.toFixed(2)}`],
            ["Fixed Charge", `INR ${bill.chargeBreakdown.fixedCharge.toFixed(2)}`],
            ["Electricity Tax", `INR ${bill.chargeBreakdown.electricityTax.toFixed(2)}`],
            ["Late Fee", `INR ${bill.chargeBreakdown.lateFee.toFixed(2)}`],
          ]
        : []),
      ["Total Amount", `INR ${bill.amount.toLocaleString("en-IN")}`],
      ...(bill.days && bill.days.length > 0
        ? [[
            "Daily cost reconciliation",
            `${bill.days.length} days; INR ${bill.days.reduce((total, day) => total + day.cost, 0).toFixed(2)} before late fee`,
          ]]
        : []),
      ["Due Date", bill.dueDate],
      ["Status", bill.status],
      ["Paid Date", bill.paidDate ?? "Not paid"],
    ],
  });

  doc.save(`MDMS-Bill-${bill.id}.pdf`);
}

export function exportPaymentReceiptPdf(params: {
  payment: PaymentRecord;
  customerName: string;
  customerEmail: string;
}): void {
  const { payment, customerName, customerEmail } = params;
  const doc = new jsPDF();

  doc.setFontSize(20);
  doc.setTextColor(32, 43, 60);
  doc.text("MDMS Payment Receipt", 14, 22);

  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text("Mahadevapura Digital Metering System", 14, 30);
  doc.text(
    `Generated: ${new Date().toLocaleString("en-IN")}`,
    14,
    37,
  );

  autoTable(doc, {
    startY: 46,
    theme: "grid",
    headStyles: { fillColor: [66, 104, 213] },
    head: [["Payment Information", "Details"]],
    body: [
      ["Receipt / Transaction ID", payment.transactionId],
      ["Payment Record ID", payment.id],
      ["Bill ID", payment.billId],
      ["Customer Name", customerName],
      ["Customer Email", customerEmail],
      ["Payment Date", new Date(payment.paidAt).toLocaleString("en-IN")],
      ["Payment Method", payment.paymentMethod],
      [
        "Amount Paid",
        `INR ${payment.amount.toLocaleString("en-IN", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`,
      ],
      ["Payment Status", payment.status],
    ],
  });

  doc.setFontSize(11);
  doc.setTextColor(22, 101, 52);
  doc.text("Thank you for your payment!", 14, 125);

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    "This is a computer-generated receipt for the MDMS demonstration system.",
    14,
    134,
  );

  doc.save(`MDMS-Receipt-${payment.transactionId}.pdf`);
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
