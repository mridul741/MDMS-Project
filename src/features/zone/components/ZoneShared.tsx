import type { ReactNode } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  DataTable as SharedDataTable,
  Modal as SharedModal,
  PageHeading,
  SearchField as SharedSearchField,
  StatusBadge as SharedStatusBadge,
} from "../../../shared/components/SharedComponents";
import type { DataTableColumn } from "../../../shared/components/SharedComponents";
import type { PaginatedResponse } from "../types/zone";

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle: string;
  actions?: ReactNode;
}) {
  return (
    <PageHeading
      title={title}
      description={subtitle}
      actions={actions}
      className="zone-page-heading"
      actionsClassName="zone-heading-actions"
    />
  );
}

export function StatusBadge({ value }: { value: string }) {
  return <SharedStatusBadge value={value} className="zone-status" />;
}

export function SearchField({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return <SharedSearchField value={value} onChange={onChange} placeholder={placeholder} className="zone-search" />;
}

export function Modal({
  title,
  description,
  open,
  onClose,
  children,
}: {
  title: string;
  description: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <SharedModal
      title={title}
      description={description}
      open={open}
      onClose={onClose}
      className="zone-modal"
      backdropClassName="zone-modal-backdrop"
      closeButtonClassName="zone-icon-button"
    >
      {children}
    </SharedModal>
  );
}

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  result,
  page,
  onPageChange,
  loading,
  pageSize = 10,
  showPagination = true,
  emptyText = "No records match your filters.",
}: {
  rows: T[];
  columns: { label: string; render: (row: T) => ReactNode }[];
  rowKey: (row: T) => string;
  result: PaginatedResponse<T> | null;
  page: number;
  onPageChange: (page: number) => void;
  loading: boolean;
  pageSize?: number;
  showPagination?: boolean;
  emptyText?: string;
}) {
  const sharedColumns: DataTableColumn<T>[] = columns.map((column) => ({
    id: column.label,
    header: column.label,
    render: column.render,
  }));

  return (
    <SharedDataTable
      columns={sharedColumns}
      data={rows}
      getRowKey={rowKey}
      ariaLabel="Zone data table"
      loading={loading}
      loadingText="Loading records..."
      tableClassName="zone-table"
      scrollClassName="zone-table-scroll"
      containerClassName="zone-table-container"
      emptyTitle={emptyText}
      emptyDescription="Try changing the search or filters."
      hidePagination={!showPagination || !result}
      pagination={showPagination && result ? {
        page,
        pages: result.pages,
        total: result.items,
        perPage: pageSize,
        onPageChange,
        itemLabel: "records",
        disabled: loading,
      } : undefined}
    />
  );
}
export function UsageChart({
  title,
  subtitle,
  data,
  comparison = true,
  actions,
}: {
  title: string;
  subtitle: string;
  data: { label: string; value: number; previous?: number }[];
  comparison?: boolean;
  actions?: ReactNode;
}) {
  return (
    <section className="zone-panel zone-chart-panel">
      <header className="zone-panel-heading">
        <div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        {actions ?? <span className="zone-chart-unit">Consumption · kWh</span>}
      </header>
      <div className="zone-chart-legend">
        <span><i className="zone-legend-current" /> Current period</span>
        {comparison && <span><i className="zone-legend-previous" /> Previous period</span>}
      </div>
      <div className="zone-chart-canvas">
        {data.length === 0 ? (
          <div className="zone-chart-loading">No actual readings are available for this period.</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            {comparison ? (
              <AreaChart data={data} margin={{ left: 0, right: 12, top: 12, bottom: 0 }}>
                <defs>
                  <linearGradient id="zoneUsageFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--zone-primary)" stopOpacity={0.2} />
                    <stop offset="100%" stopColor="var(--zone-primary)" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--zone-border)" strokeDasharray="4 4" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "var(--zone-muted)", fontSize: 11 }} dy={8} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: "var(--zone-muted)", fontSize: 11 }} width={42} />
                <Tooltip
                  contentStyle={{ background: "var(--zone-card)", borderColor: "var(--zone-border)", borderRadius: 8 }}
                  formatter={(value, name) => [`${Number(value).toLocaleString()} kWh`, name === "value" ? "Current period" : "Previous period"]}
                />
                <Area isAnimationActive={false} type="monotone" dataKey="previous" stroke="var(--zone-chart-previous)" strokeWidth={2} strokeDasharray="5 5" fill="transparent" />
                <Area isAnimationActive={false} type="monotone" dataKey="value" stroke="var(--zone-primary)" strokeWidth={3} fill="url(#zoneUsageFill)" />
              </AreaChart>
            ) : (
              <LineChart data={data} margin={{ left: 0, right: 12, top: 12, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--zone-border)" strokeDasharray="4 4" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "var(--zone-muted)", fontSize: 11 }} dy={8} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: "var(--zone-muted)", fontSize: 11 }} width={42} />
                <Tooltip
                  contentStyle={{ background: "var(--zone-card)", borderColor: "var(--zone-border)", borderRadius: 8 }}
                  formatter={(value) => [`${Number(value).toLocaleString()} kWh`, "Consumption"]}
                />
                <Line isAnimationActive={false} type="monotone" dataKey="value" stroke="var(--zone-primary)" strokeWidth={3} dot={{ r: 3 }} />
              </LineChart>
            )}
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
