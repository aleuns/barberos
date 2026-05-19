type MetricCardProps = {
  title: string;
  value: string;
  helper?: string;
  tone?: 'default' | 'accent' | 'success' | 'warning' | 'danger';
  loading?: boolean;
  badge?: string;
};

const toneClassMap = {
  default: 'border-stone-200 bg-white text-ink',
  accent: 'border-copper bg-copper text-white',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-950',
  warning: 'border-amber-200 bg-amber-50 text-amber-950',
  danger: 'border-rose-200 bg-rose-50 text-rose-950',
} as const;

export function MetricCard({ title, value, helper, tone = 'default', loading = false, badge }: MetricCardProps) {
  return (
    <article className={`rounded-3xl border p-4 shadow-sm sm:p-5 ${toneClassMap[tone]}`}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs uppercase tracking-[0.18em] text-current/70">{title}</p>
        {badge ? <span className="rounded-full bg-black/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em]">{badge}</span> : null}
      </div>
      {loading ? <div className="mt-4 h-11 w-32 animate-pulse rounded-2xl bg-current/10" /> : <p className="mt-3 font-display text-3xl sm:text-[2.1rem]">{value}</p>}
      {helper ? <p className="mt-2 text-sm leading-6 text-current/75">{helper}</p> : null}
    </article>
  );
}