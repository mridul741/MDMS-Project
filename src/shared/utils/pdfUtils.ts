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
