import "./BillDetails.css";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ErrorState, LoadingState } from "../../../shared/components/SharedComponents";
import { useAuth } from "../../auth/context/useAuth";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import {
  getEndUserBill,
  getEndUserMeters,
  payEndUserBill,
} from "../services/endUserService";
import type { EndUserBill, EndUserMeter } from "../types/endUser";

const formatCurrency = (amount: number) =>
  `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const formatDate = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

const formatPeriod = (period: string) => {
  const [year, month] = period.split("-");
  return new Date(Number(year), Number(month) - 1, 1).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
};

function BillDetails() {
  const { billId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const customerId = user?.role === "end-user" ? user.customerId : undefined;
  const [bill, setBill] = useState<EndUserBill | null>(null);
  const [meter, setMeter] = useState<EndUserMeter | null>(null);
  const [retry, setRetry] = useState(0);
  const requestKey = JSON.stringify([customerId, billId, retry]);
  const [loadState, setLoadState] = useState<{ key: string; error?: string } | null>(null);
  const loading = loadState?.key !== requestKey;
  const error = loadState?.key === requestKey ? loadState.error ?? "" : "";
  const [paying, setPaying] = useState(false);
  const [paymentMessage, setPaymentMessage] = useState("");
  const [paymentError, setPaymentError] = useState("");

  useEffect(() => {
    let active = true;
    if (!customerId || !billId) return () => { active = false; };

    Promise.all([
      getEndUserBill(customerId, billId),
      getEndUserMeters(customerId),
    ])
      .then(([billResponse, metersResponse]) => {
        if (!active) return;
        setBill(billResponse.data);
        setMeter(metersResponse.data.find((item) => item.id === billResponse.data.meterId) ?? null);
        setLoadState({ key: requestKey });
      })
      .catch((cause: unknown) => {
        console.error("Unable to load bill details.", cause);
        if (active) {
          setLoadState({
            key: requestKey,
            error: "Unable to load this bill. It may not belong to your account.",
          });
        }
      });

    return () => { active = false; };
  }, [customerId, billId, retry, requestKey]);

  const handlePayment = async () => {
    if (!customerId || !billId) return;
    setPaying(true);
    setPaymentError("");
    setPaymentMessage("");
    try {
      const response = await payEndUserBill(customerId, billId);
      setBill(response.data);
      setPaymentMessage(`Payment recorded for ${formatCurrency(response.data.amount)}.`);
    } catch (cause: unknown) {
      console.error("Unable to record demo payment.", cause);
      setPaymentError(cause instanceof Error
        ? cause.message
        : "Unable to record payment. Please try again.");
    } finally {
      setPaying(false);
    }
  };

  if (!customerId || !billId) {
    return (
      <div className="bill-details-page">
        <ErrorState
          title="Bill unavailable"
          description={!customerId
            ? "The signed-in demo account is not linked to a customer record."
            : "A bill ID is required."}
        />
      </div>
    );
  }
  if (loading) return <LoadingState label="Loading bill details..." />;

  if (error || !bill) {
    return (
      <div className="bill-details-page">
        <ErrorState
          title="Bill unavailable"
          description={error || "This bill could not be found."}
          onRetry={() => setRetry((current) => current + 1)}
        />
        <button type="button" onClick={() => navigate(APP_ROUTES.user.bills)}>
          Back to Bills
        </button>
      </div>
    );
  }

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
          <p>View your electricity bill information.</p>
        </div>
        <span className={`bill-status ${bill.status.toLowerCase()}`}>
          {bill.status}
        </span>
      </div>

      {paymentMessage && <p className="bill-payment-success" role="status">{paymentMessage}</p>}
      {paymentError && <p className="bill-payment-error" role="alert">{paymentError}</p>}

      <section className="bill-summary">
        <p>Total Amount</p>
        <h2>{formatCurrency(bill.amount)}</h2>
        <p>Billing Month: {formatPeriod(bill.billingPeriod)}</p>
      </section>

      <section className="bill-info-card">
        <h2>Bill Information</h2>
        <div className="bill-info-grid">
          <div><span>Bill ID</span><strong>{bill.id}</strong></div>
          <div><span>Meter Number</span><strong>{meter?.meterNumber ?? bill.meterId}</strong></div>
          <div>
            <span>Billing Period</span>
            <strong>{formatDate(bill.billingStartDate)} – {formatDate(bill.billingEndDate)}</strong>
          </div>
          <div><span>Due Date</span><strong>{formatDate(bill.dueDate)}</strong></div>
          <div><span>Units Consumed</span><strong>{bill.unitsConsumed.toLocaleString("en-IN")} kWh</strong></div>
          <div>
            <span>Payment Status</span>
            <strong>{bill.status}{bill.paidDate ? ` on ${formatDate(bill.paidDate)}` : ""}</strong>
          </div>
        </div>
      </section>

      <div className="bill-details-actions">
        <button type="button" onClick={() => window.print()}>Print Bill</button>
        {bill.status !== "Paid" && (
          <button
            type="button"
            className="bill-pay-button"
            disabled={paying}
            onClick={handlePayment}
          >
            {paying ? "Recording payment..." : "Pay Now"}
          </button>
        )}
      </div>

      <p className="bill-demo-note">
        This demo records payment by updating the bill in JSON Server. No external payment gateway is used.
      </p>
    </div>
  );
}

export default BillDetails;
