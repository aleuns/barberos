import { Menu, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { appLoginUrl, currentMarketingBrand, currentMarketingSite, navigationLinks, productName } from '../data/config';
import { buildCommercialRegisterHref } from '../data/register';

export function Navbar({ referralCode = '', benefitCode = '' }: { referralCode?: string; benefitCode?: string }) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const primaryCta = buildCommercialRegisterHref({ referralCode, benefitCode: benefitCode || undefined });
  const isSalon = currentMarketingSite.id === 'salon';
  const isConsulta = currentMarketingSite.id === 'consulta';
  const isLightMarketing = true;
  const navbarSurfaceClass = isSalon
    ? 'landing-navbar--salon'
    : isConsulta
      ? 'landing-navbar--consulta'
      : 'landing-navbar--main';
  const logo = isLightMarketing ? currentMarketingBrand.logoHorizontal : currentMarketingBrand.logoHorizontalDark;
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 14);
    onScroll();
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-all ${isLightMarketing ? `landing-navbar--light ${navbarSurfaceClass} backdrop-blur-xl` : scrolled ? 'border-b border-white/10 bg-charcoal/90 shadow-panel backdrop-blur-xl' : 'bg-transparent'}`}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
        <a href="/" className="flex items-center">
          {!isLightMarketing ? <img src={currentMarketingBrand.icon} alt="" className="h-11 w-11 shrink-0 object-contain" /> : null}
          <span>
            <img src={logo} alt={productName} className={`max-w-[14rem] object-contain object-left ${isLightMarketing ? isConsulta ? 'h-auto w-[10.75rem] sm:w-[11.35rem]' : 'h-10 w-auto sm:h-11' : 'h-7 w-auto'}`} />
            {!isLightMarketing ? <span className="block text-xs uppercase tracking-[0.32em] text-mist">{currentMarketingSite.tagline}</span> : null}
          </span>
        </a>

        <nav className="hidden items-center gap-7 lg:flex">
          {navigationLinks.map((link) => (
            <a key={link.href} href={link.href} className={`text-sm transition ${isLightMarketing ? 'font-medium text-[rgb(var(--landing-primary))] hover:text-copper' : 'text-mist hover:text-ivory'}`}>
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          <a href={primaryCta} data-meta-cta-location="navbar_primary" data-meta-register-plan="PROFESSIONAL" className={`rounded-full px-5 py-2.5 text-sm font-semibold transition ${isLightMarketing ? 'border border-[rgb(var(--landing-primary))] text-[rgb(var(--landing-primary))] hover:bg-[rgb(var(--landing-primary))] hover:text-white' : 'border border-gold/40 text-ivory hover:border-gold hover:bg-gold/10'}`}>
            Probar gratis
          </a>
          <a href={appLoginUrl} className={`rounded-full px-5 py-2.5 text-sm font-semibold transition ${isConsulta || !isSalon ? 'landing-solid-cta' : 'bg-gold text-obsidian hover:bg-sand'}`}>
            Ingresar al sistema
          </a>
        </div>

        <button
          type="button"
          className={`inline-flex rounded-full border p-3 lg:hidden ${isLightMarketing ? 'border-[rgb(var(--landing-primary)/0.35)] text-[rgb(var(--landing-primary))]' : 'border-white/10 text-ivory'}`}
          onClick={() => setOpen((value) => !value)}
          aria-label="Abrir menu"
        >
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      {open ? (
        <div className={`border-t px-4 pb-6 pt-4 lg:hidden ${isLightMarketing ? 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-surface))]' : 'border-white/10 bg-charcoal/95'}`}>
          <div className="flex flex-col gap-2">
            {navigationLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className={`rounded-2xl px-4 py-3 text-sm transition ${isLightMarketing ? 'text-[rgb(var(--landing-primary))] hover:bg-[rgb(var(--landing-primary)/0.08)]' : 'text-mist hover:bg-white/5 hover:text-ivory'}`}
                onClick={() => setOpen(false)}
              >
                {link.label}
              </a>
            ))}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <a href={primaryCta} data-meta-cta-location="navbar_mobile_primary" data-meta-register-plan="PROFESSIONAL" className={`rounded-full border px-5 py-3 text-center text-sm font-semibold ${isLightMarketing ? 'border-[rgb(var(--landing-primary))] text-[rgb(var(--landing-primary))]' : 'border-gold/40 text-ivory'}`} onClick={() => setOpen(false)}>
              Probar gratis
            </a>
            <a href={appLoginUrl} className={`rounded-full px-5 py-3 text-center text-sm font-semibold ${isConsulta || !isSalon ? 'landing-solid-cta' : 'bg-gold text-obsidian'}`} onClick={() => setOpen(false)}>
              Ingresar al sistema
            </a>
          </div>
        </div>
      ) : null}
    </header>
  );
}