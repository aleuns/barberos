type SpecialtyPainPointsProps = {
  title: string;
  items: string[];
};

export function SpecialtyPainPoints({ title, items }: SpecialtyPainPointsProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section className="py-14 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="font-display text-4xl text-ivory sm:text-5xl">{title}</h2>
        <div className="mt-8 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <article key={item} className="rounded-[1.5rem] border border-white/10 bg-rose-500/10 p-5">
              <p className="text-sm leading-7 text-ivory">{item}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}