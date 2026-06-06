import { Link } from 'react-router-dom';

type UpgradePlanCardProps = {
  eyebrow: string;
  title: string;
  description: string;
  ctaLabel: string;
  ctaTo: string;
  badgeLabel?: string | null;
  note?: string | null;
};

export function UpgradePlanCard({ eyebrow, title, description, ctaLabel, ctaTo, badgeLabel, note }: UpgradePlanCardProps) {
  return (
    <div className="rounded-[2rem] border border-amber-200 bg-[linear-gradient(135deg,_rgba(250,245,232,0.95),_rgba(255,255,255,1))] p-6 shadow-sm">
      <p className="text-sm uppercase tracking-[0.22em] text-copper">{eyebrow}</p>
      <h2 className="mt-3 font-display text-3xl text-ink">{title}</h2>
      <p className="mt-3 max-w-2xl text-sm leading-7 text-stone-600">{description}</p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link to={ctaTo} className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white">
          {ctaLabel}
        </Link>
        {badgeLabel ? (
          <span className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">
            {badgeLabel}
          </span>
        ) : null}
      </div>
      {note ? <p className="mt-4 text-sm text-stone-500">{note}</p> : null}
    </div>
  );
}