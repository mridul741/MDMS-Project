
import "./BillDetails.css";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ErrorState,
  LoadingState,
  PaginationControls,
} from "../../../shared/components/SharedComponents";
import { useToast } from "../../../shared/components/useToast";
import type {
  BillRecord,
  MeterRecord,
  PaymentRecord,
  ZoneRecord,
} from "../../../shared/contracts/data";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import {
  exportBillPdf,
  exportPaymentReceiptPdf,
} from "../../../shared/utils/pdfUtils";
import { useAuth } from "../../auth/context/useAuth";
import {
  getBillById,
  getCustomerMeters,
  getZoneById,
} from "../services/endUserPortalService";
import { processPayment } from "../services/paymentService";
import { calculateBill } from "../services/billingCalculator";

function BillDetails() {
  const { billId = "" } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [bill, setBill] = useState<BillRecord | null>(null);
  const [meter, setMeter] = useState<MeterRecord | null>(null);
  const [zone, setZone] = useState<ZoneRecord | null>(null);
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [successfulPayment, setSuccessfulPayment] =
    useState<PaymentRecord | null>(null);
  const [daysPage, setDaysPage] = useState(1);
  const [daysPerPage, setDaysPerPage] = useState(10);
  const paymentLock = useRef(false);

  const requestKey = `${user?.id ?? ""}:${billId}`;
  const [loadState, setLoadState] = useState<{
    key: string;
    error?: string;
  } | null>(null);

  const loading =
    Boolean(user && billId) && loadState?.key !== requestKey;
  const error =
    loadState?.key === requestKey ? loadState?.error ?? "" : "";

  useEffect(() => {
    if (!user || !billId) return;

    let active = true;

    Promise.all([getBillById(billId), getCustomerMeters(user.id)])
      .then(async ([billRes, metersRes]) => {
        if (!active) return;

        const found = billRes.data;

        if (!found || found.customerId !== user.id) {
          setLoadState({
            key: requestKey,
            error:
              "This bill was not found or does not belong to your account.",
          });
          return;
        }

        setBill(found);
        setDaysPage(1);
        setMeter(
          metersRes.data.find((m) => m.id === found.meterId) ?? null,
        );

        try {
          const zoneRes = await getZoneById(found.zoneId);
          if (active) setZone(zoneRes.data);
        } catch {
          // Zone lookup is supplemental.
        }

        if (active) setLoadState({ key: requestKey });
      })
      .catch((cause: unknown) => {
        console.error("Unable to load bill details.", cause);

        if (active) {
          setLoadState({
            key: requestKey,
            error:
              "Unable to load bill details. Confirm the bill exists and JSON Server is running.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [billId, requestKey, user]);

  if (loading) {
    return <LoadingState label="Loading bill details..." />;
  }

  if (error || !bill) {
    return (
      <div className="bill-details-page">
        <ErrorState
          title="Bill unavailable"
          description={error || "Bill not found."}
        />
        <button
          type="button"
          onClick={() => navigate(APP_ROUTES.user.bills)}
          style={{ marginTop: "16px" }}
        >
          Back to Bills
        </button>
      </div>
    );
  }

  const meterLabel = meter?.meterNumber ?? bill.meterId;
  const zoneLabel = zone?.name ?? bill.zoneId;
  const calculatedBreakdown = calculateBill(
    bill.unitsConsumed,
    bill.status === "Overdue",
  );
  const chargeBreakdown = bill.chargeBreakdown ?? {
    energyCharge: calculatedBreakdown.energyCharge,
    fixedCharge: calculatedBreakdown.fixedCharge,
    electricityTax: calculatedBreakdown.tax,
    lateFee: calculatedBreakdown.lateFee,
    baseAmount:
      calculatedBreakdown.totalAmount - calculatedBreakdown.lateFee,
    totalAmount: calculatedBreakdown.totalAmount,
  };
  const billDays = bill.days ?? [];
  const daysPageCount = Math.max(1, Math.ceil(billDays.length / daysPerPage));
  const visibleBillDays = billDays.slice(
    (daysPage - 1) * daysPerPage,
    daysPage * daysPerPage,
  );

  const handleDownloadPdf = () => {
    exportBillPdf({
      bill,
      customerName: user?.name ?? "Customer",
      customerEmail: user?.email ?? "",
      meterNumber: meterLabel,
      zoneName: zoneLabel,
    });

    toast.success(`Downloaded PDF for bill ${bill.id}.`);
  };

  const handlePayment = async () => {
    if (
      !user ||
      paymentLock.current ||
      bill.status === "Paid"
    ) {
      return;
    }

    paymentLock.current = true;
    setPaymentProcessing(true);

    try {
      const payment = await processPayment(bill.id, user.id);

      if (payment.status !== "Success") {
        toast.error("Payment failed. Your bill remains unpaid; you can retry.");
        return;
      }

      setSuccessfulPayment(payment);
      setBill((currentBill) =>
        currentBill
          ? {
              ...currentBill,
              status: "Paid",
              paidDate: payment.paidAt.slice(0, 10),
            }
          : currentBill,
      );

      toast.success("Payment completed successfully!");
    } catch (cause: unknown) {
      console.error("Payment failed.", cause);

      toast.error(
        cause instanceof Error
          ? cause.message
          : "Payment failed. Please try again.",
      );
    } finally {
      paymentLock.current = false;
      setPaymentProcessing(false);
    }
  };

  const handleDownloadReceipt = () => {
    if (!user || !successfulPayment) return;

    exportPaymentReceiptPdf({
      payment: successfulPayment,
      customerName: user.name,
      customerEmail: user.email,
    });
    toast.success("Payment receipt downloaded.");
  };

  return (
    <div className="bill-details-page">
      <button
        type="button"
        className="bill-back-button"
        onClick={() => navigate(APP_ROUTES.user.bills)}
      >
        ← Back to Bills
      </button>

      <div className="bill-details-header">
        <div>
          <h1>Bill Details</h1>
          <p>
            Official electricity statement for{" "}
            {user?.name ?? "Customer"}.
          </p>
        </div>

        <span className={`bill-status ${bill.status.toLowerCase()}`}>
          {bill.status}
        </span>
      </div>

      <section className="bill-summary">
        <p>Total Amount</p>
        <h2>
          ₹
          {bill.amount.toLocaleString("en-IN", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </h2>
        <p>Billing Period: {bill.billingPeriod}</p>
      </section>

      <section className="bill-info-card">
        <h2>Bill Information</h2>

        <div className="bill-info-grid">
          <div>
            <span>Bill ID</span>
            <strong>{bill.id}</strong>
          </div>

          <div>
            <span>Meter Number</span>
            <strong>{meterLabel}</strong>
          </div>

          <div>
            <span>Zone</span>
            <strong>{zoneLabel}</strong>
          </div>

          <div>
            <span>Billing Dates</span>
            <strong>
              {bill.billingStartDate} to {bill.billingEndDate}
            </strong>
          </div>

          <div>
            <span>Due Date</span>
            <strong>{bill.dueDate}</strong>
          </div>

          <div>
            <span>Units Consumed</span>
            <strong>{bill.unitsConsumed.toFixed(2)} kWh</strong>
          </div>

          <div>
            <span>Payment Status</span>
            <strong>{bill.status}</strong>
          </div>

          <div>
            <span>Paid Date</span>
            <strong>{bill.paidDate ?? "Not paid"}</strong>
          </div>
        </div>
      </section>

      <section className="bill-info-card bill-charges-card">
        <h2>Charge Breakdown</h2>
        <div className="bill-charge-list">
          <div><span>Energy charge</span><strong>₹{chargeBreakdown.energyCharge.toFixed(2)}</strong></div>
          <div><span>Fixed charge</span><strong>₹{chargeBreakdown.fixedCharge.toFixed(2)}</strong></div>
          <div><span>Electricity tax (5%)</span><strong>₹{chargeBreakdown.electricityTax.toFixed(2)}</strong></div>
          <div><span>Late fee</span><strong>₹{chargeBreakdown.lateFee.toFixed(2)}</strong></div>
          <div className="bill-charge-total">
            <span>Amount due</span><strong>₹{bill.amount.toFixed(2)}</strong>
          </div>
        </div>
        {billDays.length > 0 && (
          <div className="bill-days-table-wrap">
            <h3>Daily Readings and Costs</h3>
            <table className="bill-days-table">
              <thead>
                <tr><th>Date</th><th>Meter reading</th><th>Usage (kWh)</th><th>Daily cost</th></tr>
              </thead>
              <tbody>
                {visibleBillDays.map((day) => (
                  <tr key={day.date}>
                    <td>{day.date}</td>
                    <td>{day.reading.toFixed(2)}</td>
                    <td>{day.units.toFixed(2)}</td>
                    <td>₹{day.cost.toFixed(2)}</td>
                  </tr>
                ))}
                <tr className="bill-days-total">
                  <td colSpan={2}>Daily costs total</td>
                  <td>{bill.unitsConsumed.toFixed(2)} kWh</td>
                  <td>₹{billDays.reduce((total, day) => total + day.cost, 0).toFixed(2)}</td>
                </tr>
              </tbody>
            </table>
            <PaginationControls
              page={daysPage}
              pages={daysPageCount}
              total={billDays.length}
              perPage={daysPerPage}
              onPageChange={setDaysPage}
              onPerPageChange={(size) => {
                setDaysPerPage(size);
                setDaysPage(1);
              }}
              itemLabel="daily readings"
            />
            <p className="bill-demo-note">
              Daily costs reconcile to the base bill amount; any overdue late fee is shown separately.
            </p>
          </div>
        )}
      </section>

      {bill.status !== "Paid" && (
        <section className="bill-payment-card">
          <h2>Make a Payment</h2>

          <button
            type="button"
            className="bill-pay-button"
            onClick={handlePayment}
            disabled={paymentProcessing}
          >
            {paymentProcessing
              ? "Opening Secure Checkout..."
              : `Pay ₹${bill.amount.toFixed(2)} Now`}
          </button>

          <p className="bill-demo-note">
            Secure Razorpay Test Checkout supports UPI, cards, and net banking.
            Test mode does not charge real money.
          </p>
        </section>
      )}

      {bill.status === "Paid" && (
        <section className="bill-payment-success">
          <strong>Payment completed</strong>
          <p>This bill has already been paid. Thank you!</p>
          {successfulPayment && (
            <>
              <p>Transaction ID: {successfulPayment.transactionId}</p>
              <button type="button" onClick={handleDownloadReceipt}>
                Download Payment Receipt
              </button>
            </>
          )}
        </section>
      )}

      <div className="bill-details-actions">
        <button type="button" onClick={handleDownloadPdf}>
          Download PDF
        </button>

        <button type="button" onClick={() => window.print()}>
          Print Bill
        </button>
      </div>
    </div>
  );
}

export default BillDetails;
