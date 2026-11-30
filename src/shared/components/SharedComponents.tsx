import { useId, useRef, useState, type Key, type ReactNode } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, Search, X } from "lucide-react";
import "./shared-components.css";

export function PageHeading({
  title,
  description,
  actions,
  className = "",
  actionsClassName = "",
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
  actionsClassName?: string;
}) {
  return (
    <header className={`mdms-page-heading ${className}`.trim()}>
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && (
        <div className={`mdms-page-heading-actions ${actionsClassName}`.trim()}>
          {actions}
        </div>
      )}
    </header>
  );
}

export function AccountIdentity({
  name,
  role,
  detail,
  className = "",
  avatarClassName = "",
  nameClassName = "",
  detailClassName = "",
}: {
  name: string;
  role: string;
  detail?: string;
  className?: string;
  avatarClassName?: string;
  nameClassName?: string;
  detailClassName?: string;
}) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className={`mdms-account-identity ${className}`.trim()}>
      <div className={`mdms-account-avatar ${avatarClassName}`.trim()} aria-hidden="true">
        {initials}
      </div>
      <h2 className={`mdms-account-name ${nameClassName}`.trim()}>{name}</h2>
      <p className={`mdms-account-detail ${detailClassName}`.trim()}>
        {role}{detail ? ` · ${detail}` : ""}
      </p>
    </div>
  );
}

export function StatusBadge({
  value,
  className = "mdms-status",
}: {
  value: string;
  className?: string;
}) {
  const tone =
    value === "Active" || value === "Resolved" || value === "Normal"
      ? "success"
      : value === "Critical"
        ? "critical"
        : value === "Warning" || value === "Pending"
          ? "warning"
          : value === "Low"
            ? "info"
            : "muted";

  return (
    <span className={`${className} ${className}-${tone}`}>
      <i />
      {value}
    </span>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder,
  className = "mdms-search-field",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className?: string;
}) {
  return (
    <label className={className}>
      <Search size={16} aria-hidden="true" />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
        >
          <X size={14} />
        </button>
      )}
    </label>
  );
}

export function Modal({
  title,
  description,
  open,
  onClose,
  children,
  className = "mdms-modal",
  backdropClassName = "mdms-modal-backdrop",
  closeButtonClassName = "mdms-modal-close",
}: {
  title: string;
  description: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  backdropClassName?: string;
  closeButtonClassName?: string;
}) {
  const titleId = useId();
  if (!open) return null;

  return (
    <div
      className={backdropClassName}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        aria-labelledby={titleId}
        aria-modal="true"
        className={className}
        role="dialog"
      >
        <header>
          <div>
            <h2 id={titleId}>{title}</h2>
            <p>{description}</p>
          </div>
          <button
            type="button"
            className={closeButtonClassName}
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

export function SectionCard({
  title,
  description,
  actions,
  children,
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mdms-section-card">
      {(title || description || actions) && (
        <header className="mdms-section-card-heading">
          <div>
            {title && <h2>{title}</h2>}
            {description && <p>{description}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export function MetricCard({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <article className="mdms-metric-card">
      <div className="mdms-metric-card-heading">
        <span>{label}</span>
        {icon && (
          <span className="mdms-metric-card-icon" aria-hidden="true">
            {icon}
          </span>
        )}
      </div>
      <strong>{value}</strong>
      {detail && <div className="mdms-metric-card-detail">{detail}</div>}
    </article>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mdms-empty-state">
      <Inbox size={25} aria-hidden="true" />
      <strong>{title}</strong>
      {description && <span>{description}</span>}
      {action && <div>{action}</div>}
    </div>
  );
}

export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="mdms-loading-state" role="status">
      {label}
    </div>
  );
}

export function ErrorState({
  title = "Unable to load this content",
  description = "Please try again. If the problem continues, contact your administrator.",
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="mdms-error-state" role="alert">
      <AlertTriangle size={23} aria-hidden="true" />
      <strong>{title}</strong>
      <span>{description}</span>
      {onRetry && (
        <button type="button" className="mdms-button mdms-button-secondary" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export interface DataTableColumn<Row> {
  id: string;
  header: ReactNode;
  render: (row: Row) => ReactNode;
  className?: string;
}

export interface DataTablePagination {
  page: number;
  pages: number;
  total: number;
  perPage: number;
  onPageChange: (page: number) => void;
  onPerPageChange?: (perPage: number) => void;
  itemLabel?: string;
  disabled?: boolean;
}

export function PaginationControls({
  page,
  pages,
  total,
  perPage,
  onPageChange,
  onPerPageChange,
  itemLabel = "records",
  disabled = false,
}: {
  page: number;
  pages: number;
  total: number;
  perPage: number;
  onPageChange: (page: number) => void;
  onPerPageChange?: (perPage: number) => void;
  itemLabel?: string;
  disabled?: boolean;
}) {
  const pageCount = Math.max(pages, 1);
  const firstItem = total === 0 ? 0 : (page - 1) * perPage + 1;
  const lastItem = Math.min(page * perPage, total);

  return (
    <div className="mdms-server-pagination">
      {onPerPageChange && (
        <label>
          Rows per page
          <select
            value={perPage}
            onChange={(event) => onPerPageChange(Number(event.target.value))}
          >
            {[5, 10, 25, 50].map((size) => (
              <option key={size} value={size}>{size}</option>
            ))}
          </select>
        </label>
      )}
      <span aria-live="polite">
        Showing {firstItem}-{lastItem} of {total} {itemLabel}
      </span>
      <div className="mdms-table-pagination">
        <button
          type="button"
          aria-label="Previous page"
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft size={16} />
        </button>
        <span>Page {page} of {pageCount}</span>
        <button
          type="button"
          aria-label="Next page"
          disabled={disabled || page >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

export function DataTable<Row>({
  columns,
  data,
  getRowKey,
  ariaLabel = "Data table",
  pageSize = 10,
  pageSizeOptions = [10, 25, 50],
  emptyTitle = "No records found",
  emptyDescription = "There are no records to display.",
  pagination,
  hidePagination = false,
  loading = false,
  loadingText = "Loading records...",
  containerClassName = "",
  scrollClassName = "",
  tableClassName = "",
}: {
  columns: readonly DataTableColumn<Row>[];
  data: readonly Row[];
  getRowKey: (row: Row) => Key;
  ariaLabel?: string;
  pageSize?: number;
  pageSizeOptions?: readonly number[];
  emptyTitle?: string;
  emptyDescription?: string;
  pagination?: DataTablePagination;
  hidePagination?: boolean;
  loading?: boolean;
  loadingText?: string;
  containerClassName?: string;
  scrollClassName?: string;
  tableClassName?: string;
}) {
  const defaultPageSize = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : 10;
  const availablePageSizes = Array.from(
    new Set([
      defaultPageSize,
      ...pageSizeOptions.filter((option) => Number.isInteger(option) && option > 0),
    ]),
  ).sort((left, right) => left - right);
  const [rowsPerPage, setRowsPerPage] = useState(defaultPageSize);
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(data.length / rowsPerPage));
  const currentPage = Math.min(page, pageCount);
  const firstRow = data.length === 0 ? 0 : (currentPage - 1) * rowsPerPage + 1;
  const lastRow = Math.min(currentPage * rowsPerPage, data.length);
  const visibleRows = pagination || hidePagination ? data : data.slice(firstRow - 1, lastRow);

  return (
    <div className={`mdms-data-table ${containerClassName}`.trim()}>
      <div className={`mdms-table-scroll ${scrollClassName}`.trim()}>
        <table aria-label={ariaLabel} className={tableClassName}>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.id} className={column.className} scope="col">
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="mdms-empty-cell" colSpan={Math.max(columns.length, 1)} role="status">
                  {loadingText}
                </td>
              </tr>
            ) : visibleRows.length > 0 ? (
              visibleRows.map((row) => (
                <tr key={getRowKey(row)}>
                  {columns.map((column) => (
                    <td key={column.id} className={column.className}>
                      {column.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              <tr>
                <td className="mdms-empty-cell" colSpan={Math.max(columns.length, 1)}>
                  <EmptyState title={emptyTitle} description={emptyDescription} />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pagination ? (
        <PaginationControls
          page={pagination.page}
          pages={pagination.pages}
          total={pagination.total}
          perPage={pagination.perPage}
          onPageChange={pagination.onPageChange}
          onPerPageChange={pagination.onPerPageChange}
          itemLabel={pagination.itemLabel}
          disabled={pagination.disabled}
        />
      ) : !hidePagination && (
        <footer className="mdms-table-footer">
          <label>
            Rows per page
            <select
              value={rowsPerPage}
              onChange={(event) => {
                setRowsPerPage(Number(event.target.value));
                setPage(1);
              }}
            >
              {availablePageSizes.map((size) => (
                <option key={size} value={size}>{size}</option>
              ))}
            </select>
          </label>
          <span aria-live="polite">
            {firstRow}-{lastRow} of {data.length}
          </span>
          <div className="mdms-table-pagination">
            <button
              type="button"
              aria-label="Previous page"
              disabled={currentPage <= 1}
              onClick={() => setPage(currentPage - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <span>{currentPage} / {pageCount}</span>
            <button
              type="button"
              aria-label="Next page"
              disabled={currentPage >= pageCount}
              onClick={() => setPage(currentPage + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}

export function Tabs({
  tabs,
  defaultTab,
  ariaLabel = "Sections",
}: {
  tabs: readonly { id: string; label: string; content: ReactNode }[];
  defaultTab?: string;
  ariaLabel?: string;
}) {
  const generatedId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [selectedId, setSelectedId] = useState(
    () => tabs.find((tab) => tab.id === defaultTab)?.id ?? tabs[0]?.id ?? "",
  );
  const activeTab = tabs.find((tab) => tab.id === selectedId) ?? tabs[0];

  if (!activeTab) return null;

  return (
    <div className="mdms-tabs">
      <div className="mdms-tab-list" role="tablist" aria-label={ariaLabel}>
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            ref={(element) => { tabRefs.current[index] = element; }}
            id={`${generatedId}-${tab.id}-tab`}
            type="button"
            role="tab"
            aria-selected={tab.id === activeTab.id}
            aria-controls={`${generatedId}-${tab.id}-panel`}
            tabIndex={tab.id === activeTab.id ? 0 : -1}
            className={tab.id === activeTab.id ? "active" : ""}
            onClick={() => setSelectedId(tab.id)}
            onKeyDown={(event) => {
              const activeIndex = tabs.findIndex((item) => item.id === activeTab.id);
              let nextIndex = activeIndex;
              if (event.key === "ArrowRight") nextIndex = (activeIndex + 1) % tabs.length;
              if (event.key === "ArrowLeft") nextIndex = (activeIndex - 1 + tabs.length) % tabs.length;
              if (event.key === "Home") nextIndex = 0;
              if (event.key === "End") nextIndex = tabs.length - 1;
              if (nextIndex !== activeIndex) {
                event.preventDefault();
                setSelectedId(tabs[nextIndex].id);
                tabRefs.current[nextIndex]?.focus();
              }
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <section
        id={`${generatedId}-${activeTab.id}-panel`}
        className="mdms-tab-panel"
        role="tabpanel"
        aria-labelledby={`${generatedId}-${activeTab.id}-tab`}
        tabIndex={0}
      >
        {activeTab.content}
      </section>
    </div>
  );
}

export function ConfirmationDialog({
  open,
  title,
  description,
  onConfirm,
  onCancel,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  confirmVariant = "danger",
  confirmDisabled = false,
}: {
  open: boolean;
  title: string;
  description: string;
  onConfirm: () => void;
  onCancel: () => void;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmVariant?: "primary" | "danger";
  confirmDisabled?: boolean;
}) {
  return (
    <Modal
      title={title}
      description={description}
      open={open}
      onClose={onCancel}
      className="mdms-modal mdms-confirmation-dialog"
    >
      <div className="mdms-confirmation-actions">
        <button type="button" className="mdms-button mdms-button-secondary" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button
          type="button"
          className={`mdms-button mdms-button-${confirmVariant}`}
          disabled={confirmDisabled}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
