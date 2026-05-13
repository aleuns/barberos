type StatCardProps = {
  label: string;
  value: string;
  tone?: 'light' | 'accent';
};

export function StatCard({ label, value, tone = 'light' }: StatCardProps) {
  return (
    <div className={`rounded-3xl border p-5 shadow-sm ${tone === 'accent' ? 'border-copper bg-copper text-white' : 'border-stone-200 bg-white text-ink'}`}>
      <p className="text-sm uppercase tracking-[0.2em] text-current/70">{label}</p>
      <p className="mt-3 font-display text-3xl">{value}</p>
    </div>
  );
}
