
import { useEffect, useState } from "react";
import { useAuth } from "../../auth/context/useAuth";
import {
  LoadingState,
  ErrorState,
  PaginationControls,
} from "../../../shared/components/SharedComponents";
import type { PaymentRecord } from "../../../shared/contracts/data";
import { exportPaymentReceiptPdf } from "../../../shared/utils/pdfUtils";
import { getCustomerPayments } from "../services/paymentService";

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
        if (active) {
          setError("Unable to load payment history. Please try again.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user]);

  const handleDownloadReceipt = (payment: PaymentRecord) => {
    if (!user || payment.status !== "Success") return;

    exportPaymentReceiptPdf({
      payment,
      customerName: user.name,
      customerEmail: user.email,
    });
  };

  const pages = Math.max(1, Math.ceil(payments.length / perPage));
  const visiblePayments = payments.slice((page - 1) * perPage, page * perPage);

  if (loading) {
    return <LoadingState label="Loading payment history..." />;
  }

  if (error) {
    return (
      <div className="bill-details-page">
        <ErrorState
          title="Payment history unavailable"
          description={error}
        />
      </div>
    );
  }

  return (
    <div className="bill-details-page">
      <div className="bill-details-header">
        <div>
          <h1>Payment History</h1>
          <p>View your previous electricity bill payments.</p>
        </div>
      </div>

      {payments.length === 0 ? (
        <div className="bill-info-card">
          <h2>No payments yet</h2>
          <p>Your completed and attempted payments will appear here.</p>
        </div>
      ) : (
        <div className="bill-info-card">
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th align="left">Transaction ID</th>
                  <th align="left">Bill ID</th>
                  <th align="left">Date</th>
                  <th align="left">Method</th>
                  <th align="right">Amount</th>
                  <th align="left">Status</th>
                  <th align="left">Receipt</th>
                </tr>
              </thead>

              <tbody>
                {visiblePayments.map((payment) => (
                  <tr key={payment.id}>
                    <td>{payment.transactionId}</td>
                    <td>{payment.billId}</td>
                    <td>
                      {new Date(payment.paidAt).toLocaleString("en-IN")}
                    </td>
                    <td>{payment.paymentMethod}</td>
                    <td align="right">
                      ₹
                      {payment.amount.toLocaleString("en-IN", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </td>
                    <td>
                      <span
                        className={`bill-status ${payment.status.toLowerCase()}`}
                      >
                        {payment.status}
                      </span>
                    </td>
                    <td>
                      {payment.status === "Success" ? (
                        <button
                          type="button"
                          onClick={() => handleDownloadReceipt(payment)}
                        >
                          Download Receipt
                        </button>
                      ) : (
                        <span>Not available</span>
                      )}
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
            onPerPageChange={(size) => {
              setPerPage(size);
              setPage(1);
            }}
            itemLabel="payments"
          />
        </div>
      )}
    </div>
  );
}

export default PaymentHistory;
