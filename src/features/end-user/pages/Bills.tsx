import "./Bills.css";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  DataTable,
  ErrorState,
  LoadingState,
  PaginationControls,
} from "../../../shared/components/SharedComponents";
import { useAuth } from "../../auth/context/useAuth";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import { getEndUserBills } from "../services/endUserService";
import type { EndUserBill, JsonServerPage } from "../types/endUser";

const formatCurrency = (amount: number) =>
  `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const formatPeriod = (period: string) => {
  const [year, month] = period.split("-");
  return new Date(Number(year), Number(month) - 1, 1).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
};

const formatDate = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

function Bills() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const customerId = user?.role === "end-user" ? user.customerId : undefined;
  const [statusFilter, setStatusFilter] = useState("All");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [bills, setBills] = useState<EndUserBill[]>([]);
  const [result, setResult] = useState<JsonServerPage<EndUserBill> | null>(null);
  const [retry, setRetry] = useState(0);
  const requestKey = JSON.stringify([customerId, page, perPage, statusFilter, retry]);
  const [loadState, setLoadState] = useState<{ key: string; error?: string } | null>(null);
  const loading = loadState?.key !== requestKey;
  const error = loadState?.key === requestKey ? loadState.error ?? "" : "";

  useEffect(() => {
    let active = true;
    if (!customerId) return () => { active = false; };

    getEndUserBills(customerId, page, perPage, statusFilter)
      .then(({ data }) => {
        if (!active) return;
        setBills(data.data);
        setResult(data);
        setLoadState({ key: requestKey });
      })
      .catch((cause: unknown) => {
        console.error("Unable to load customer bills.", cause);
        if (active) {
          setLoadState({
            key: requestKey,
            error: "Unable to load your bills. Check whether JSON Server is running.",
          });
        }
      });

    return () => { active = false; };
  }, [customerId, page, perPage, statusFilter, retry, requestKey]);

  if (!customerId) {
    return (
      <div className="bills-page">
        <ErrorState
          title="Bills unavailable"
          description="The signed-in demo account is not linked to a customer record."
        />
      </div>
    );
  }

  return (
    <div className="bills-page">
      <div className="bills-header">
        <div>
          <h1>My Bills</h1>
          <p>View and manage your electricity bills.</p>
        </div>

        <select
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value);
            setPage(1);
          }}
          aria-label="Filter bills by status"
        >
          <option value="All">All Statuses</option>
          <option value="Paid">Paid</option>
          <option value="Pending">Pending</option>
          <option value="Overdue">Overdue</option>
        </select>
      </div>

      {error && (
        <ErrorState
          title="Bills unavailable"
          description={error}
          onRetry={() => setRetry((current) => current + 1)}
        />
      )}
      {loading && <LoadingState label="Loading your bills..." />}
      {!loading && !error && (
        <>
        <DataTable
          data={bills}
          getRowKey={(bill) => bill.id}
          ariaLabel="Bill history"
          containerClassName="bills-table-container"
          tableClassName="bills-table"
          hidePagination
          emptyTitle="No bills found"
          emptyDescription="There are no bills for the selected status."
          columns={[
            { id: "month", header: "Month", render: (bill) => formatPeriod(bill.billingPeriod) },
            { id: "amount", header: "Amount", render: (bill) => formatCurrency(bill.amount) },
            { id: "due-date", header: "Due Date", render: (bill) => formatDate(bill.dueDate) },
            {
              id: "status",
              header: "Status",
              render: (bill) => (
                <span className={`bill-status ${bill.status.toLowerCase()}`}>
                  {bill.status}
                </span>
              ),
            },
            {
              id: "action",
              header: "Action",
              render: (bill) => (
                <button
                  type="button"
                  className="bill-action"
                  onClick={() => navigate(APP_ROUTES.user.billDetails(bill.id))}
                >
                  {bill.status === "Paid" ? "View" : "View / Pay"}
                </button>
              ),
            },
          ]}
        />
          {result && (
            <PaginationControls
              page={page}
              pages={result.pages}
              total={result.items}
              perPage={perPage}
              itemLabel="bills"
              onPageChange={setPage}
              onPerPageChange={(nextPerPage) => {
                setPerPage(nextPerPage);
                setPage(1);
              }}
            />
          )}
          <p className="bills-note">
            Demo payments update bill status in JSON Server. No external payment gateway is used.
          </p>
        </>
      )}
    </div>
  );
}

export default Bills;
