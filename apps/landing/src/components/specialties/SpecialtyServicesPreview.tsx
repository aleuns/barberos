type SpecialtyServicesPreviewProps = {
  exampleServices: string[];
  serviceCategories: string[];
};

export function SpecialtyServicesPreview({ exampleServices, serviceCategories }: SpecialtyServicesPreviewProps) {
  if (exampleServices.length === 0 && serviceCategories.length === 0) {
    return null;
  }

  return (
    <section className="py-14 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="font-display text-4xl text-ivory sm:text-5xl">Servicios que podés cargar desde el primer día</h2>
        <div className="mt-8 grid gap-6 lg:grid-cols-[0.65fr,0.35fr]">
          <div className="rounded-[1.7rem] border border-white/10 bg-white/[0.04] p-6">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-gold/75">Ejemplos de servicios</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {exampleServices.map((item) => (
                <span key={item} className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-ivory">{item}</span>
              ))}
            </div>
          </div>
          <div className="rounded-[1.7rem] border border-white/10 bg-gold/10 p-6">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-gold/80">Categorías sugeridas</p>
            <ul className="mt-5 space-y-3 text-sm text-ivory">
              {serviceCategories.map((item) => (
                <li key={item}>• {item}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}