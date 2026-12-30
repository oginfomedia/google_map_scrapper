const STATUS_STYLES = {
  PENDING: 'bg-slate-100 text-[#64748B] border-[#E2E8F0]',
  DISCOVERING: 'bg-[#EFF6FF] text-[#2563EB] border-blue-200',
  PROCESSING: 'bg-blue-50 text-[#1D4ED8] border-blue-200',
  COMPLETED: 'bg-green-50 text-[#16A34A] border-green-200',
  PARTIAL: 'bg-amber-50 text-amber-700 border-amber-200',
  FAILED: 'bg-red-50 text-[#DC2626] border-red-200',
  RUNNING: 'bg-[#EFF6FF] text-[#2563EB] border-blue-200',
  QUEUED: 'bg-slate-100 text-[#64748B] border-[#E2E8F0]',
  DISCOVERED: 'bg-sky-50 text-[#2563EB] border-sky-200',
  COLLECTED: 'bg-blue-50 text-[#1D4ED8] border-blue-200',
  ANALYZED: 'bg-indigo-50 text-[#2563EB] border-indigo-200',
  QUALIFIED: 'bg-green-50 text-[#16A34A] border-green-200',
  NOT_QUALIFIED: 'bg-slate-100 text-[#64748B] border-[#E2E8F0]',
  NEEDS_REVIEW: 'bg-amber-50 text-amber-700 border-amber-200',
  VERIFIED: 'bg-green-50 text-[#16A34A] border-green-200',
  UNVERIFIED: 'bg-slate-100 text-[#64748B] border-[#E2E8F0]',
  HIGH: 'bg-red-50 text-[#DC2626] border-red-200',
  MEDIUM: 'bg-amber-50 text-amber-700 border-amber-200',
  LOW: 'bg-slate-100 text-[#64748B] border-[#E2E8F0]',
  NEW: 'bg-[#EFF6FF] text-[#2563EB] border-blue-200',
  CONTACTED: 'bg-indigo-50 text-[#2563EB] border-indigo-200',
  INTERESTED: 'bg-sky-50 text-[#2563EB] border-sky-200',
  NOT_INTERESTED: 'bg-slate-100 text-[#64748B] border-[#E2E8F0]',
  CONVERTED: 'bg-green-100 text-[#16A34A] border-green-300',
  LOST: 'bg-red-50 text-[#DC2626] border-red-200',
  NO_WEBSITE: 'bg-amber-50 text-amber-700 border-amber-200',
  ACCESSIBLE: 'bg-green-50 text-[#16A34A] border-green-200',
  NOT_ACCESSIBLE: 'bg-red-50 text-[#DC2626] border-red-200',
  ERROR: 'bg-red-50 text-[#DC2626] border-red-200',
  TIMEOUT: 'bg-amber-50 text-amber-700 border-amber-200',
  INVALID_URL: 'bg-red-50 text-[#DC2626] border-red-200',
  ROBOTS_BLOCKED: 'bg-slate-100 text-[#64748B] border-[#E2E8F0]',
  DRAFT: 'bg-[#EFF6FF] text-[#2563EB] border-blue-200',
  APPROVED: 'bg-indigo-50 text-[#2563EB] border-indigo-200',
  SENT: 'bg-green-50 text-[#16A34A] border-green-200',
  OVERDUE: 'bg-red-50 text-[#DC2626] border-red-200',
};

export default function StatusBadge({ status }) {
  const label = status || 'UNKNOWN';
  const style = STATUS_STYLES[label] || 'bg-slate-100 text-[#64748B] border-[#E2E8F0]';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide border whitespace-nowrap ${style}`}
    >
      {label}
    </span>
  );
}
