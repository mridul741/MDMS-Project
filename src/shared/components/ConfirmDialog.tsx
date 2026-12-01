import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { Modal } from "./SharedComponents";

export function ConfirmDialog({
  open,
  title,
  description,
  details,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  details?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}) {
  return (
    <Modal
      open={open}
      title={title}
      description={description}
      onClose={() => {
        if (!loading) onCancel();
      }}
      className="mdms-modal mdms-confirm-modal"
    >
      <div className="mdms-confirm-body">
        {details && (
          <div className={`mdms-confirm-details mdms-confirm-details-${tone}`}>
            <AlertTriangle size={17} aria-hidden="true" />
            <div>{details}</div>
          </div>
        )}
        <div className="mdms-confirm-actions">
          <button
            type="button"
            className="mdms-confirm-cancel"
            disabled={loading}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`mdms-confirm-submit mdms-confirm-submit-${tone}`}
            disabled={loading}
            onClick={() => void onConfirm()}
          >
            {loading ? "Saving..." : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
