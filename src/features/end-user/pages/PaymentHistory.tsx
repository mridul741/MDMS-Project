import { useEffect, useState } from "react";
import { Check, Clock3, CreditCard, Download, ReceiptText } from "lucide-react";
import { useAuth } from "../../auth/context/useAuth";
import {
  LoadingState,
  ErrorState,
  PaginationControls,
} from "../../../shared/components/SharedComponents";
import type { PaymentRecord } from "../../../shared/contracts/data";
import { exportPaymentReceiptPdf } from "../../../shared/utils/pdfUtils";
import { getCustomerPayments } from "../services/paymentService";
import "./PaymentHistory.css";

function PaymentHistory() {
  const { user } = useAuth();
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);

  useEffect(() => {
    if (!user) return;
    let active = true;
    getCustomerPayments(user.id)
      .then((data) => {
        if (active) {
          setPayments(data);
          setPage(1);
        }
      })
      .catch((cause: unknown) => {
        console.error("Unable to load payment history.", cause);
        if (active) setError("Unable to load payment history. Please try again.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [user]);

  const handleDownloadReceipt = (payment: PaymentRecord) => {
    if (!user || payment.status !== "Success") return;
    exportPaymentReceiptPdf({ payment, customerName: user.name, customerEmail: user.email });
  };

  const pages = Math.max(1, Math.ceil(payments.length / perPage));
  const visiblePayments = payments.slice((page - 1) * perPage, page * perPage);
  const successfulPayments = payments.filter((payment) => payment.status === "Success");
  const totalPaid = successfulPayments.reduce((total, payment) => total + payment.amount, 0);
  const latestPayment = payments.reduce<PaymentRecord | null>((latest, payment) =>
    !latest || Date.parse(payment.paidAt) > Date.parse(latest.paidAt) ? payment : latest, null);
  const formatAmount = (amount: number) => `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  if (loading) return <LoadingState label="Loading payment history..." />;
  if (error) {
    return (
      <div className="payment-history-page">
        <ErrorState title="Payment history unavailable" description={error} />
      </div>
    );
  }

  return (
    <div className="payment-history-page">
      <header className="payment-history-header">
        <div className="payment-history-title">
          <span className="payment-history-kicker">ACCOUNT ACTIVITY</span>
          <h1>Payment History</h1>
          <p>Review transactions and download receipts for successful payments.</p>
        </div>
        <div className="payment-history-header-icon" aria-hidden="true"><ReceiptText size={24} /></div>
      </header>

      {payments.length === 0 ? (
        <div className="payment-empty-state">
          <span><CreditCard size={24} /></span>
          <h2>No payments yet</h2>
          <p>Your completed and attempted payments will appear here.</p>
        </div>
      ) : (
        <>
          <section className="payment-summary-grid" aria-label="Payment summary">
            <article className="payment-summary-card">
              <span className="payment-summary-icon payment-summary-icon-blue"><CreditCard size={18} /></span>
              <div><span>Total paid</span><strong>{formatAmount(totalPaid)}</strong><small>Successful transactions</small></div>
            </article>
            <article className="payment-summary-card">
              <span className="payment-summary-icon payment-summary-icon-green"><Check size={18} /></span>
              <div><span>Successful payments</span><strong>{successfulPayments.length}</strong><small>Of {payments.length} total transactions</small></div>
            </article>
            <article className="payment-summary-card">
              <span className="payment-summary-icon payment-summary-icon-violet"><Clock3 size={18} /></span>
              <div>
                <span>Most recent activity</span>
                <strong>{latestPayment ? new Date(latestPayment.paidAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—"}</strong>
                <small>{latestPayment?.status ?? "No activity"}</small>
              </div>
            </article>
          </section>

          <section className="payment-history-card">
            <div className="payment-history-card-heading">
              <div><h2>Transactions</h2><p>Your recent bill payment activity</p></div>
              <span className="payment-count-badge">{payments.length} {payments.length === 1 ? "payment" : "payments"}</span>
            </div>
            <div className="payment-table-scroll">
              <table className="payments-table">
                <thead>
                  <tr>
                    <th>Transaction</th><th>Bill</th><th>Date</th><th>Method</th>
                    <th className="payment-amount-heading">Amount</th><th>Status</th><th>Receipt</th>
                  </tr>
                </thead>
                <tbody>
                  {visiblePayments.map((payment) => (
                    <tr key={payment.id}>
                      <td><span className="payment-transaction-id">{payment.transactionId}</span></td>
                      <td><span className="payment-bill-id">#{payment.billId}</span></td>
                      <td>
                        <span className="payment-date">{new Date(payment.paidAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>
                        <small className="payment-time">{new Date(payment.paidAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</small>
                      </td>
                      <td><span className="payment-method"><CreditCard size={14} />{payment.paymentMethod}</span></td>
                      <td className="payment-amount">{formatAmount(payment.amount)}</td>
                      <td><span className={`payment-status payment-status-${payment.status.toLowerCase()}`}><i />{payment.status}</span></td>
                      <td>
                        {payment.status === "Success" ? (
                          <button type="button" className="payment-receipt-button" onClick={() => handleDownloadReceipt(payment)}>
                            <Download size={15} /> Download
                          </button>
                        ) : <span className="payment-no-receipt">Unavailable</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationControls
              page={page}
              pages={pages}
              total={payments.length}
              perPage={perPage}
              onPageChange={setPage}
              onPerPageChange={(size) => { setPerPage(size); setPage(1); }}
              itemLabel="payments"
            />
          </section>
        </>
      )}
    </div>
  );
}

export default PaymentHistory;
