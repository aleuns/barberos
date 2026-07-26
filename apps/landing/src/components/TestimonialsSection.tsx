import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { currentMarketingSite } from '../data/config';
import { testimonials } from '../data/testimonials';
import { sanitizeVisibleBrandCopy } from '../lib/brandingCopy';

function getVisibleCards(width: number) {
  if (width < 768) return 1;
  if (width < 1120) return 2;
  return 3;
}

export function TestimonialsSection() {
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(() => (typeof window === 'undefined' ? 3 : getVisibleCards(window.innerWidth)));

  useEffect(() => {
    const onResize = () => setVisible(getVisibleCards(window.innerWidth));
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setIndex((current) => (current + visible) % testimonials.length);
    }, 6500);
    return () => window.clearInterval(interval);
  }, [visible]);

  const visibleCards = useMemo(() => {
    return Array.from({ length: visible }, (_, offset) => testimonials[(index + offset) % testimonials.length]);
  }, [index, visible]);

  const move = (direction: number) => {
    setIndex((current) => (current + direction * visible + testimonials.length) % testimonials.length);
  };

  return (
    <section id="opiniones" className="border-t border-white/5 bg-charcoal py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="w-full text-center lg:text-left">
            <p className="text-xs font-semibold uppercase tracking-[0.4em] text-gold/80">Opiniones</p>
            <h2 className="mt-4 font-display text-4xl leading-tight text-ivory sm:text-5xl lg:text-center">Amado por mas de 100k usuarios</h2>
          </div>

          <div className="flex items-center gap-3">
            <button type="button" onClick={() => move(-1)} className="rounded-full border border-white/12 p-3 text-ivory transition hover:border-gold/40 hover:bg-white/5" aria-label="Ver opiniones anteriores">
              <ChevronLeft size={18} />
            </button>
            <button type="button" onClick={() => move(1)} className="rounded-full border border-white/12 p-3 text-ivory transition hover:border-gold/40 hover:bg-white/5" aria-label="Ver opiniones siguientes">
              <ChevronRight size={18} />
            </button>
          </div>
        </div>

        <div className="mt-12 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {visibleCards.map((testimonial) => (
            <article key={`${testimonial.barbershop}-${testimonial.owner}`} className="rounded-[1.8rem] border border-white/8 bg-white/[0.03] p-6 shadow-panel">
              <p className="text-xs uppercase tracking-[0.28em] text-gold/80">{testimonial.city}</p>
              <h3 className="mt-4 font-display text-3xl text-ivory">{testimonial.barbershop}</h3>
              <p className="mt-2 text-sm font-semibold text-sand">{testimonial.owner}</p>
              <p className="mt-5 text-base leading-8 text-mist">“{sanitizeVisibleBrandCopy(testimonial.text, currentMarketingSite)}”</p>
              <div className="mt-6 inline-flex rounded-full border border-gold/25 bg-gold/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-gold">
                {testimonial.metric}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}