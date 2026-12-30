export default function StatCard({ label, value, icon: Icon, tone = 'brand', helper }) {
  const toneStyles = {
    brand: 'bg-[#EFF6FF] text-[#2563EB] border-blue-100',
    emerald: 'bg-green-50 text-[#16A34A] border-green-100',
    rose: 'bg-red-50 text-[#DC2626] border-red-100',
    amber: 'bg-amber-50 text-[#F59E0B] border-amber-100',
    slate: 'bg-slate-100 text-[#64748B] border-[#E2E8F0]',
  };

  return (
    <div className="saas-card-interactive p-5 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B] truncate">
          {label}
        </p>
        <p className="text-2xl sm:text-[28px] font-bold text-[#0F172A] mt-2 tabular-nums leading-none">
          {value ?? 0}
        </p>
        {helper && <p className="text-xs text-[#64748B] mt-2 truncate">{helper}</p>}
      </div>
      {Icon && (
        <div
          className={`h-11 w-11 rounded-xl border flex items-center justify-center shrink-0 ${
            toneStyles[tone] || toneStyles.brand
          }`}
        >
          <Icon className="h-5 w-5" />
        </div>
      )}
    </div>
  );
}
