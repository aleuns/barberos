import { appLoginUrl, contactEmail, contactWhatsapp, currentMarketingBrand, currentMarketingSite, navigationLinks, productName } from '../data/config';

export function Footer() {
  const isSalon = currentMarketingSite.id === 'salon';
  const isLightMarketing = true;

  return (
    <footer className={`border-t py-10 ${isLightMarketing ? 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-surface))]' : 'border-white/5 bg-obsidian'}`}>
      <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-[1.2fr,0.8fr,0.8fr] lg:px-8">
        <div>
          <img src={isLightMarketing ? currentMarketingBrand.logoHorizontal : currentMarketingBrand.logoHorizontalDark} alt={productName} className="h-11 w-auto max-w-full object-contain object-left" />
          <p className="mt-3 text-sm leading-7 text-mist">{currentMarketingSite.description}</p>
          <p className="mt-4 text-xs leading-6 text-mist/60">Producto en evolucion. Algunas funcionalidades pueden estar disponibles segun el plan o etapa de implementacion.</p>
        </div>

        <div>
          <p className="text-xs uppercase tracking-[0.3em] text-gold/75">Links</p>
          <div className="mt-4 space-y-3 text-sm text-mist">
            {navigationLinks.map((link) => (
              <div key={link.href}>
                <a href={link.href} className="transition hover:text-ivory">{link.label}</a>
              </div>
            ))}
            <div>
              <a href={appLoginUrl} className="transition hover:text-ivory">Ingresar</a>
            </div>
            <div>
              <a href="/privacidad" className="transition hover:text-ivory">Política de privacidad</a>
            </div>
            <div>
              <a href="/terminos" className="transition hover:text-ivory">Términos y condiciones</a>
            </div>
          </div>
        </div>

        <div>
          <p className="text-xs uppercase tracking-[0.3em] text-gold/75">Contacto</p>
          <div className="mt-4 space-y-3 text-sm text-mist">
            <div>
              <a href={`https://wa.me/${contactWhatsapp}`} target="_blank" rel="noreferrer" className="transition hover:text-ivory">
                WhatsApp: +{contactWhatsapp}
              </a>
            </div>
            <div>
              <a href={`mailto:${contactEmail}`} className="transition hover:text-ivory">
                {contactEmail}
              </a>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}