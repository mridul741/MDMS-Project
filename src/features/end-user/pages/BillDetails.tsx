
import "./BillDetails.css";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ErrorState,
  LoadingState,
} from "../../../shared/components/SharedComponents";
import { useToast } from "../../../shared/components/useToast";
import type {
  BillRecord,
  MeterRecord,
  ZoneRecord,
} from "../../../shared/contracts/data";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import { exportBillPdf } from "../../../shared/utils/pdfUtils";
import { useAuth } from "../../auth/context/useAuth";
import {
  getBillById,
  getCustomerMeters,
  getZoneById,
} from "../services/endUserPortalService";
import {
  processPayment,
  type PaymentMethod,
} from "../services/paymentService";

function BillDetails() {
  const { billId = "" } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [bill, setBill] = useState<BillRecord | null>(null);
  const [meter, setMeter] = useState<MeterRecord | null>(null);
  const [zone, setZone] = useState<ZoneRecord | null>(null);
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("UPI");
  const [paymentProcessing, setPaymentProcessing] = useState(false);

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
    if (!user || paymentProcessing || bill.status === "Paid") {
      return;
    }

    setPaymentProcessing(true);

    try {
      const payment = await processPayment(
        bill.id,
        user.id,
        paymentMethod,
      );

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
      setPaymentProcessing(false);
    }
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

      {bill.status !== "Paid" && (
        <section className="bill-payment-card">
          <h2>Make a Payment</h2>

          <label htmlFor="payment-method">
            Select Payment Method
          </label>

          <select
            id="payment-method"
            value={paymentMethod}
            onChange={(event) =>
              setPaymentMethod(event.target.value as PaymentMethod)
            }
            disabled={paymentProcessing}
          >
            <option value="UPI">UPI</option>
            <option value="Card">Credit / Debit Card</option>
            <option value="Net Banking">Net Banking</option>
          </select>

          <button
            type="button"
            className="bill-pay-button"
            onClick={handlePayment}
            disabled={paymentProcessing}
          >
            {paymentProcessing
              ? "Processing Payment..."
              : `Pay ₹${bill.amount.toFixed(2)} Now`}
          </button>

          <p className="bill-demo-note">
            Demo payment gateway: no real money will be charged.
          </p>
        </section>
      )}

      {bill.status === "Paid" && (
        <section className="bill-payment-success">
          <strong>Payment completed</strong>
          <p>This bill has already been paid. Thank you!</p>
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
