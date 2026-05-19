type ReportCardProps = {
  title: string;
  description: string;
  availability: 'available' | 'preview' | 'planned';
  bullets: string[];
};

const availabilityCopy = {
  available: { label: 'Disponible', className: 'border-emerald-200 bg-emerald-50 text-emerald-900' },
  preview: { label: 'Vista inicial', className: 'border-amber-200 bg-amber-50 text-amber-900' },
  planned: { label: 'Preparado', className: 'border-stone-200 bg-stone-100 text-stone-700' },
} as const;

export function ReportCard({ title, description, availability, bullets }: ReportCardProps) {
  const badge = availabilityCopy[availability];

  return (
    <article className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-2xl text-ink">{title}</h3>
          <p className="mt-2 text-sm leading-6 text-stone-600">{description}</p>
        </div>
        <span className={`shrink-0 rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] ${badge.className}`}>
          {badge.label}
        </span>
      </div>

      <ul className="mt-4 space-y-2 text-sm leading-6 text-stone-700">
        {bullets.map((bullet) => (
          <li key={bullet} className="flex gap-2.5">
            <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-copper" />
            <span>{bullet}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}