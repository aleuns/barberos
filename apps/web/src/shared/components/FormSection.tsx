import type { PropsWithChildren, ReactNode } from 'react';

type FormSectionProps = PropsWithChildren<{
  title: string;
  description?: ReactNode;
  className?: string;
  contentClassName?: string;
}>;

export function FormSection({ title, description, className = '', contentClassName = '', children }: FormSectionProps) {
  return (
    <section className={`rounded-[1.75rem] border border-stone-200 bg-stone-50/70 p-4 sm:p-5 ${className}`.trim()}>
      <div>
        <h3 className="font-display text-2xl text-ink">{title}</h3>
        {description ? <p className="mt-2 text-sm leading-6 text-stone-600">{description}</p> : null}
      </div>
      <div className={`mt-4 space-y-4 ${contentClassName}`.trim()}>{children}</div>
    </section>
  );
}