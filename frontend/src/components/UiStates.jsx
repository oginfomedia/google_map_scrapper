import { AlertCircle } from 'lucide-react';

export function LoadingSkeleton({ rows = 4 }) {
  return (
    <div className="saas-card p-5 space-y-3 animate-pulse">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="h-11 rounded-xl bg-slate-200/70" />
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="saas-card border-dashed border-[#E2E8F0] p-10 text-center">
      {Icon && (
        <div className="mx-auto h-12 w-12 rounded-2xl bg-[#EFF6FF] border border-blue-100 text-[#2563EB] flex items-center justify-center mb-3.5">
          <Icon className="h-5 w-5" />
        </div>
      )}
      <p className="text-sm font-semibold text-[#0F172A]">{title}</p>
      {description && (
        <p className="text-xs text-[#64748B] mt-1.5 max-w-md mx-auto leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorBanner({ message }) {
  if (!message) return null;
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex items-start gap-2.5 text-sm text-[#DC2626]">
      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
      <span className="font-medium text-[#DC2626]">{message}</span>
    </div>
  );
}

export function Pagination({ page, totalPages, total, label = 'items', onPageChange }) {
  if (!totalPages || totalPages <= 1) return null;
  return (
    <div className="px-5 py-3.5 border-t border-[#E2E8F0] bg-slate-50/50 flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
      <span>
        Page <strong className="text-[#0F172A]">{page}</strong> of{' '}
        <strong className="text-[#0F172A]">{totalPages}</strong> ({total} {label})
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 font-medium text-[#0F172A] disabled:opacity-50 hover:bg-slate-50 transition-colors"
        >
          Previous
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 font-medium text-[#0F172A] disabled:opacity-50 hover:bg-slate-50 transition-colors"
        >
          Next
        </button>
      </div>
    </div>
  );
}
