import { AlertTriangle, Send, X } from 'lucide-react';

export default function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  confirmingLabel,
  confirming = false,
  loading = false,
  tone = 'danger',
  onConfirm,
  onCancel,
}) {
  if (!open) return null;

  const isBusy = Boolean(confirming || loading);
  const isPrimary = tone === 'primary';
  const busyText = confirmingLabel || (isPrimary ? 'Sending...' : 'Deleting...');

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="saas-card shadow-xl max-w-md w-full p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`h-10 w-10 rounded-xl border flex items-center justify-center shrink-0 ${
                isPrimary
                  ? 'bg-[#EFF6FF] border-blue-100 text-[#2563EB]'
                  : 'bg-red-50 border-red-100 text-[#DC2626]'
              }`}
            >
              {isPrimary ? <Send className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
            </div>
            <h3 className="text-base font-bold text-[#0F172A]">{title}</h3>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="p-1.5 rounded-lg text-[#64748B] hover:bg-slate-100 hover:text-[#0F172A] disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-sm text-[#64748B] leading-relaxed">{message}</p>

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="saas-btn-secondary py-2"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onConfirm}
            className={
              isPrimary
                ? 'saas-btn-primary py-2'
                : 'rounded-xl bg-[#DC2626] hover:bg-red-700 disabled:opacity-60 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors'
            }
          >
            {isBusy ? busyText : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
