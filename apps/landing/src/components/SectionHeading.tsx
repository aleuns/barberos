type SectionHeadingProps = {
  eyebrow: string;
  title: string;
  description?: string;
  align?: 'left' | 'center';
};

export function SectionHeading({ eyebrow, title, description, align = 'left' }: SectionHeadingProps) {
  const alignment = align === 'center' ? 'mx-auto text-center' : '';

  return (
    <div className={`max-w-3xl ${alignment}`}>
      <p className="text-xs font-semibold uppercase tracking-[0.4em] text-gold/80">{eyebrow}</p>
      <h2 className="mt-4 font-display text-4xl leading-tight text-ivory sm:text-5xl">{title}</h2>
      {description ? <p className="mt-4 text-base leading-7 text-mist sm:text-lg">{description}</p> : null}
    </div>
  );
}