import { Link } from 'react-router-dom';

type AlertCardProps = {
  title: string;
  description: string;
  severity?: 'info' | 'warning' | 'critical';
  actionLabel?: string;
  href?: string;
};

const severityClassMap = {
  info: 'border-sky-200 bg-sky-50 text-sky-950',
  warning: 'border-amber-200 bg-amber-50 text-amber-950',
  critical: 'border-rose-200 bg-rose-50 text-rose-950',
} as const;

export function AlertCard({ title, description, severity = 'info', actionLabel, href }: AlertCardProps) {
  return (
    <article className={`rounded-3xl border p-4 shadow-sm sm:p-5 ${severityClassMap[severity]}`}>
      <p className="text-xs font-semibold uppercase tracking-[0.18em]">{severity === 'critical' ? 'Crítico' : severity === 'warning' ? 'Alerta' : 'Info'}</p>
      <h3 className="mt-2 text-lg font-semibold">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-current/80">{description}</p>
      {actionLabel && href ? (
        <Link to={href} className="mt-4 inline-flex text-sm font-semibold underline decoration-current/30 underline-offset-4">
          {actionLabel}
        </Link>
      ) : null}
    </article>
  );
}