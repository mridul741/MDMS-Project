import "./Bills.css";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ErrorState,
  LoadingState,
  PaginationControls,
  SearchField,
} from "../../../shared/components/SharedComponents";
import type { BillRecord } from "../../../shared/contracts/data";
import { useUrlListQuery } from "../../../shared/hooks/useUrlListQuery";
import type { JsonServerPage } from "../../../shared/services/listQuery";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import { useAuth } from "../../auth/context/useAuth";
import { getCustomerBillsPage } from "../services/endUserPortalService";

const BILL_FILTER_KEYS = ["status"] as const;

function Bills() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { query, setPage, setSearch, setFilter, setSort, setPerPage } = useUrlListQuery({
    defaultSort: "billingPeriod",
    defaultOrder: "desc",
    defaultPerPage: 10,
    filterKeys: BILL_FILTER_KEYS,
  });

  const [result, setResult] = useState<JsonServerPage<BillRecord> | null>(null);
  const queryKey = JSON.stringify([user?.id ?? "", query]);
  const [loadState, setLoadState] = useState<{ key: string; error?: string } | null>(null);
  const loading = Boolean(user) && loadState?.key !== queryKey;
  const error = loadState?.key === queryKey ? loadState?.error ?? "" : "";

  useEffect(() => {
    if (!user) return;
    let active = true;

    getCustomerBillsPage(user.id, query)
      .then((response) => {
        if (!active) return;
        setResult(response.data);
        setLoadState({ key: queryKey });
      })
      .catch((cause: unknown) => {
        console.error("Unable to load bills.", cause);
        if (active) {
          setLoadState({
            key: queryKey,
            error: "Unable to load your bills. Confirm the backend API is running.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [query, queryKey, user]);

  const bills = result?.data ?? [];
  const statusFilter = query.filters?.status ?? "All";
  const sortValue = `${query.sort}|${query.order}`;

  return (
    <div className="bills-page">
      <div className="bills-header" style={{ flexWrap: "wrap" }}>
        <div>
          <h1>My Bills</h1>
          <p>View and manage your electricity bills ({result?.items ?? 0} total).</p>
        </div>

        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
          <SearchField
            value={query.search ?? ""}
            onChange={setSearch}
            placeholder="Search bill ID or period (YYYY-MM)..."
          />

          <select
            value={statusFilter}
            onChange={(e) => setFilter("status", e.target.value)}
            aria-label="Filter bills by status"
          >
            <option value="All">All Statuses</option>
            <option value="Paid">Paid</option>
            <option value="Pending">Pending</option>
            <option value="Overdue">Overdue</option>
          </select>

          <select
            value={sortValue}
            onChange={(e) => {
              const [field, ord] = e.target.value.split("|");
              setSort(field, ord === "asc" ? "asc" : "desc");
            }}
            aria-label="Sort bills"
          >
            <option value="billingPeriod|desc">Newest period</option>
            <option value="billingPeriod|asc">Oldest period</option>
            <option value="amount|desc">Highest amount</option>
            <option value="amount|asc">Lowest amount</option>
          </select>
        </div>
      </div>

      {loading && <LoadingState label="Loading bills..." />}
      {error && <ErrorState description={error} />}

      {!loading && !error && (
        <>
          <div className="bills-table-container">
            <table className="bills-table">
              <thead>
                <tr>
                  <th>Bill ID</th>
                  <th>Period</th>
                  <th>Units</th>
                  <th>Amount</th>
                  <th>Due Date</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                {bills.length > 0 ? (
                  bills.map((bill) => (
                    <tr key={bill.id}>
                      <td>{bill.id}</td>
                      <td>{bill.billingPeriod}</td>
                      <td>{bill.unitsConsumed.toFixed(1)} kWh</td>
                      <td>₹{bill.amount.toLocaleString("en-IN")}</td>
                      <td>{bill.dueDate}</td>
                      <td>
                        <span className={`bill-status ${bill.status.toLowerCase()}`}>
                          {bill.status}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="bill-action"
                          onClick={() => navigate(APP_ROUTES.user.billDetails(bill.id))}
                        >
                          View Details
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7}>No bills match your current filters.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {result && (
            <div style={{ marginTop: "16px" }}>
              <PaginationControls
                page={query.page}
                pages={result.pages}
                total={result.items}
                perPage={query.perPage}
                onPageChange={setPage}
                onPerPageChange={setPerPage}
                itemLabel="bills"
              />
            </div>
          )}
        </>
      )}

      <p className="bills-note">
        Note: All bills are generated on the 1st of every month.
      </p>
    </div>
  );
}

export default Bills;
