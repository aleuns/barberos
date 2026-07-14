import type { PublicSpecialtyFaqItem } from '../../data/specialties';

type SpecialtyFaqProps = {
  items: PublicSpecialtyFaqItem[];
};

export function SpecialtyFaq({ items }: SpecialtyFaqProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section className="py-14 sm:py-20">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <h2 className="font-display text-4xl text-ivory sm:text-5xl">Preguntas frecuentes</h2>
        <div className="mt-8 space-y-4">
          {items.map((item) => (
            <article key={item.question} className="rounded-[1.6rem] border border-white/10 bg-white/[0.04] p-6">
              <h3 className="font-semibold text-ivory">{item.question}</h3>
              <p className="mt-3 text-sm leading-7 text-mist">{item.answer}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}