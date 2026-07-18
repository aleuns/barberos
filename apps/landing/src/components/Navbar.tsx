import { CalendarDays, Menu, Scissors, Stethoscope, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { appLoginUrl, currentMarketingSite, navigationLinks, productName } from '../data/config';
import { buildCommercialRegisterHref } from '../data/register';

export function Navbar({ referralCode = '', benefitCode = '' }: { referralCode?: string; benefitCode?: string }) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const primaryCta = buildCommercialRegisterHref({ referralCode, benefitCode: benefitCode || undefined });
  const BrandIcon = currentMarketingSite.id === 'salon'
    ? Scissors
    : currentMarketingSite.id === 'consulta'
      ? Stethoscope
      : CalendarDays;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 14);
    onScroll();
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-all ${scrolled ? 'border-b border-white/10 bg-charcoal/90 shadow-panel backdrop-blur-xl' : 'bg-transparent'}`}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
        <a href="/" className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-full border border-gold/40 bg-gold/10 text-gold">
            <BrandIcon size={18} />
          </span>
          <span>
            <span className="block font-display text-2xl text-ivory">{productName}</span>
            <span className="block text-xs uppercase tracking-[0.32em] text-mist">{currentMarketingSite.tagline}</span>
          </span>
        </a>

        <nav className="hidden items-center gap-7 lg:flex">
          {navigationLinks.map((link) => (
            <a key={link.href} href={link.href} className="text-sm text-mist transition hover:text-ivory">
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          <a href={primaryCta} data-meta-cta-location="navbar_primary" data-meta-register-plan="PROFESSIONAL" className="rounded-full border border-gold/40 px-5 py-2.5 text-sm font-semibold text-ivory transition hover:border-gold hover:bg-gold/10">
            Probar gratis
          </a>
          <a href={appLoginUrl} className="rounded-full bg-gold px-5 py-2.5 text-sm font-semibold text-obsidian transition hover:bg-sand">
            Ingresar al sistema
          </a>
        </div>

        <button
          type="button"
          className="inline-flex rounded-full border border-white/10 p-3 text-ivory lg:hidden"
          onClick={() => setOpen((value) => !value)}
          aria-label="Abrir menu"
        >
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      {open ? (
        <div className="border-t border-white/10 bg-charcoal/95 px-4 pb-6 pt-4 lg:hidden">
          <div className="flex flex-col gap-2">
            {navigationLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="rounded-2xl px-4 py-3 text-sm text-mist transition hover:bg-white/5 hover:text-ivory"
                onClick={() => setOpen(false)}
              >
                {link.label}
              </a>
            ))}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <a href={primaryCta} data-meta-cta-location="navbar_mobile_primary" data-meta-register-plan="PROFESSIONAL" className="rounded-full border border-gold/40 px-5 py-3 text-center text-sm font-semibold text-ivory" onClick={() => setOpen(false)}>
              Probar gratis
            </a>
            <a href={appLoginUrl} className="rounded-full bg-gold px-5 py-3 text-center text-sm font-semibold text-obsidian" onClick={() => setOpen(false)}>
              Ingresar al sistema
            </a>
          </div>
        </div>
      ) : null}
    </header>
  );
}