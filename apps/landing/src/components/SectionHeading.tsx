type SectionHeadingProps = {
  eyebrow: string;
  title: string;
  description?: string;
  align?: 'left' | 'center';
  tone?: 'dark' | 'light';
};

export function SectionHeading({ eyebrow, title, description, align = 'left', tone = 'dark' }: SectionHeadingProps) {
  const alignment = align === 'center' ? 'mx-auto text-center' : '';
  const colors = tone === 'light'
    ? { eyebrow: 'text-copper', title: 'text-obsidian', description: 'text-mist' }
    : { eyebrow: 'text-gold/80', title: 'text-ivory', description: 'text-mist' };

  return (
    <div className={`max-w-3xl ${alignment}`}>
      <p className={`text-xs font-semibold uppercase tracking-[0.4em] ${colors.eyebrow}`}>{eyebrow}</p>
      <h2 className={`mt-4 font-display text-4xl leading-tight sm:text-5xl ${colors.title}`}>{title}</h2>
      {description ? <p className={`mt-4 text-base leading-7 sm:text-lg ${colors.description}`}>{description}</p> : null}
    </div>
  );
}