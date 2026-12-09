import { useState, type ChangeEvent } from "react";
import axios from "axios";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { useToast } from "../../../shared/components/useToast";
import { downloadCsvTemplate } from "../../../shared/utils/csvUtils";
import { commitCsvImport, previewCsvImport } from "../services/zoneService";
import type { PaginatedResponse } from "../types/zone";
import { DataTable, Modal } from "./ZoneShared";

interface PreviewRow {
  rowNumber: number;
  fields: Record<string, string>;
  isValid: boolean;
  errorMessage?: string | null;
}

interface PreviewResult {
  importJobId: number;
  fileName: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  rows: PreviewRow[];
}

export function CsvImportModal({
  kind,
  open,
  onClose,
  onImported,
}: {
  kind: "meters" | "customers";
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const toast = useToast();
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState("");
  const [previewPage, setPreviewPage] = useState(1);
  const previewPageSize = 10;

  const previewPageCount = Math.max(1, Math.ceil((preview?.rows.length ?? 0) / previewPageSize));
  const previewRows = preview?.rows.slice((previewPage - 1) * previewPageSize, previewPage * previewPageSize) ?? [];
  const previewResult: PaginatedResponse<PreviewRow> | null = preview
    ? {
        data: previewRows,
        first: preview.rows.length ? 1 : 0,
        last: previewPageCount,
        next: previewPage < previewPageCount ? previewPage + 1 : null,
        pages: previewPageCount,
        prev: previewPage > 1 ? previewPage - 1 : null,
        items: preview.rows.length,
      }
    : null;

  const handleDownloadTemplate = () => {
    if (kind === "meters") {
      downloadCsvTemplate(
        "meters-import-template.csv",
        ["MeterNumber", "OwnerEmail", "Address", "TariffCategory"],
        ["MTR-90001", "customer01@mdms.local", "Plot 12, Sector 1", "Residential-A"],
      );
    } else {
      downloadCsvTemplate(
        "customers-import-template.csv",
        ["Name", "Email", "Phone"],
        ["Aarav Nair", "aarav.nair@mdms.local", "+91-98200-90001"],
      );
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError("");
    setPreview(null);
    setPreviewPage(1);
    setPreviewing(true);
    try {
      const response = await previewCsvImport(kind, file);
      setPreview(response.data);
    } catch (cause) {
      const msg = axios.isAxiosError(cause)
        ? ((cause.response?.data as { detail?: string; message?: string } | undefined)?.detail ??
          (cause.response?.data as { message?: string } | undefined)?.message ??
          "Unable to preview CSV file.")
        : "Unable to preview CSV file.";
      setError(msg);
      toast.error(msg);
    } finally {
      setPreviewing(false);
    }
  };

  const handleConfirm = async () => {
    if (!preview || committing || preview.invalidRows > 0 || preview.validRows === 0) return;
    setCommitting(true);
    setError("");
    try {
      const res = await commitCsvImport(kind, preview.importJobId);
      toast.success(res.data.message || `Imported ${res.data.committedCount} ${kind}.`);
      setPreview(null);
      onImported();
      onClose();
    } catch (cause) {
      const msg = axios.isAxiosError(cause)
        ? ((cause.response?.data as { detail?: string; message?: string } | undefined)?.detail ??
          (cause.response?.data as { message?: string } | undefined)?.message ??
          "Failed to commit CSV import.")
        : "Failed to commit CSV import.";
      setError(msg);
      toast.error(msg);
    } finally {
      setCommitting(false);
    }
  };

  const handleClose = () => {
    setPreview(null);
    setPreviewPage(1);
    setError("");
    onClose();
  };

  return (
    <Modal
      title={kind === "meters" ? "Import meters (CSV)" : "Import customers (CSV)"}
      description="Upload a CSV file to preview and validate every row before importing."
      open={open}
      onClose={handleClose}
    >
      <div className="zone-form" style={{ gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <label className="zone-button zone-button-outline" style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Upload size={15} />
            <span>{previewing ? "Validating..." : "Choose CSV file"}</span>
            <input type="file" accept=".csv,text/csv" style={{ display: "none" }} onChange={(e) => void handleFileChange(e)} disabled={previewing || committing} />
          </label>
          <button type="button" className="zone-row-button" onClick={handleDownloadTemplate}>
            <Download size={14} /> Download template
          </button>
        </div>

        {error && <p className="zone-error" role="alert">{error}</p>}

        {preview && (
          <div>
            <p className="zone-muted" style={{ marginBottom: 8 }}>
              <FileSpreadsheet size={14} style={{ verticalAlign: "middle" }} /> <strong>{preview.fileName}</strong> ·{" "}
              {preview.totalRows} total · <span style={{ color: "var(--mdms-success)" }}>{preview.validRows} valid</span> ·{" "}
              <span style={{ color: preview.invalidRows > 0 ? "var(--mdms-danger)" : "inherit" }}>{preview.invalidRows} errors</span>
            </p>
            <DataTable
              rows={previewRows}
              rowKey={(row) => String(row.rowNumber)}
              result={previewResult}
              page={previewPage}
              pageSize={previewPageSize}
              onPageChange={setPreviewPage}
              loading={false}
              columns={[
                { label: "ROW", render: (row) => row.rowNumber },
                { label: "DATA", render: (row) => <span className="zone-muted">{Object.values(row.fields).join(" · ")}</span> },
                {
                  label: "VALIDATION",
                  render: (row) => (
                    <span style={{ color: row.isValid ? "var(--mdms-success)" : "var(--mdms-danger)" }}>
                      {row.isValid ? "Valid" : row.errorMessage || "Invalid row"}
                    </span>
                  ),
                },
              ]}
              emptyText="The selected CSV has no rows to preview."
            />
          </div>
        )}

        <div className="zone-form-actions">
          <button type="button" className="zone-button zone-button-outline" onClick={handleClose} disabled={committing}>
            Cancel
          </button>
          <button
            type="button"
            className="zone-button"
            disabled={!preview || preview.validRows === 0 || preview.invalidRows > 0 || committing}
            onClick={() => void handleConfirm()}
          >
            {committing ? "Importing..." : "Confirm import"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
