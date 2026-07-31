import { buildRegisterPath, initMetaPixel, normalizeBenefitCode, normalizeReferralCode, resolveRegisterEntry, trackMetaEvent, trackMetaPageView } from '@barberos/shared';
import { useEffect, useMemo, useState } from 'react';
import { Footer } from './components/Footer';
import { HeroSection } from './components/HeroSection';
import { Navbar } from './components/Navbar';
import { ProblemSection } from './components/ProblemSection';
import { BenefitsSection } from './components/BenefitsSection';
import { FeaturesSection } from './components/FeaturesSection';
import { ReportsSection } from './components/ReportsSection';
import { HowItWorksSection } from './components/HowItWorksSection';
import { PlansSection } from './components/PlansSection';
import { RoadmapSection } from './components/RoadmapSection';
import { ContactSection } from './components/ContactSection';
import { ShareSection } from './components/ShareSection';
import { BetaAndroidPage } from './components/BetaAndroidPage';
import { PrivacyPage, TermsPage } from './components/LegalPage';
import { SpecialtiesHomeSection } from './components/specialties/SpecialtiesHomeSection';
import { SpecialtiesIndexPage } from './components/specialties/SpecialtiesIndexPage';
import { SpecialtyLandingPage } from './components/specialties/SpecialtyLandingPage';
import {
  appLoginUrl,
  appPublicUrl,
  appRegisterUrl,
  buildCanonicalUrl,
  currentMarketingBrand,
  currentMarketingSite,
  currentMarketingTheme,
  landingApiUrl,
} from './data/config';
import { setLandingSeoMetadata } from './lib/landingSeo';
import { buildCommercialRegisterHref } from './data/register';

type ReferralPublicPayload = {
  valid: boolean;
  code: string;
  publicName: string;
  promotionType: 'FREE_DAYS';
  freeDays: number;
  publicLink: string;
  widgetLink: string;
  qrSvgUrl: string | null;
  qrPngUrl: string | null;
  widgetSnippet: string;
  shareText: string;
  ctaLabel: string;
};

type MercadoPagoReturnPayload = {
  status: 'approved' | 'pending' | 'rejected' | 'cancelled' | 'unknown';
  subscriptionStatus: string | null;
  accountStatus: string | null;
  message: string;
  loginUrl: string;
  appUrl: string;
};

type LandingRoute = {
  mode: 'default' | 'referral' | 'widget' | 'paymentReturn' | 'privacy' | 'terms' | 'betaAndroid' | 'specialtiesIndex' | 'specialtyLanding';
  referralCode: string;
  benefitCode: string;
  redirectToCanonical?: boolean;
  specialtySlug?: string;
};

function hasMercadoPagoReturnParams(url: URL) {
  return [
    'preapproval_id',
    'payment_id',
    'collection_id',
    'external_reference',
    'status',
    'collection_status',
  ].some((key) => url.searchParams.has(key));
}

function getFallbackMercadoPagoReturnPayload(): MercadoPagoReturnPayload {
  return {
    status: 'unknown',
    subscriptionStatus: null,
    accountStatus: null,
    message: 'No pudimos confirmar el estado todavía.',
    loginUrl: appLoginUrl,
    appUrl: `${appPublicUrl}/app`,
  };
}

export function buildRegisterHref(referralCode: string, baseUrl = appRegisterUrl) {
  const currentAttribution = typeof window === 'undefined'
    ? null
    : resolveRegisterEntry(window.location.search);
  const registerUrl = new URL(buildRegisterPath({
    plan: 'INITIAL',
    referralCode,
    benefitCode: currentAttribution?.benefitCode || undefined,
    campaignCode: currentAttribution?.campaignCode || undefined,
    specialtySlug: currentAttribution?.specialtySlug || undefined,
    prospectId: currentAttribution?.prospectId || undefined,
    utmSource: currentAttribution?.utmSource || undefined,
    utmMedium: currentAttribution?.utmMedium || undefined,
    utmCampaign: currentAttribution?.utmCampaign || undefined,
    utmContent: currentAttribution?.utmContent || undefined,
    utmTerm: currentAttribution?.utmTerm || undefined,
    fbclid: currentAttribution?.fbclid || undefined,
  }), baseUrl);
  return registerUrl.toString();
}

export { buildCommercialRegisterHref };

function toRgbChannels(hex: string) {
  const value = hex.slice(1);
  return `${Number.parseInt(value.slice(0, 2), 16)} ${Number.parseInt(value.slice(2, 4), 16)} ${Number.parseInt(value.slice(4, 6), 16)}`;
}

function useLandingRoute() {
  return useMemo<LandingRoute>(() => {
    if (typeof window === 'undefined') {
      return {
        mode: 'default' as const,
        referralCode: '',
        benefitCode: '',
      };
    }

    const url = new URL(window.location.href);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    if (pathname === '/privacidad') {
      return {
        mode: 'privacy' as const,
        referralCode: '',
        benefitCode: '',
      };
    }

    if (pathname === '/terminos') {
      return {
        mode: 'terms' as const,
        referralCode: '',
        benefitCode: '',
      };
    }

    if (pathname === '/beta/android') {
      return {
        mode: 'betaAndroid' as const,
        referralCode: '',
        benefitCode: '',
      };
    }

    if (pathname === '/payment/mercadopago/return') {
      return {
        mode: 'paymentReturn' as const,
        referralCode: '',
        benefitCode: '',
        redirectToCanonical: false,
      };
    }

    if (pathname === '/' && hasMercadoPagoReturnParams(url)) {
      return {
        mode: 'paymentReturn' as const,
        referralCode: '',
        benefitCode: '',
        redirectToCanonical: true,
      };
    }

    if (pathname === '/especialidades') {
      return {
        mode: 'specialtiesIndex' as const,
        referralCode: '',
        benefitCode: normalizeBenefitCode(url.searchParams.get('code') ?? url.searchParams.get('promo') ?? ''),
      };
    }

    if (pathname.startsWith('/especialidades/')) {
      const specialtySlug = decodeURIComponent(pathname.slice('/especialidades/'.length)).replace(/^\/+|\/+$/g, '');
      return {
        mode: 'specialtyLanding' as const,
        referralCode: '',
        benefitCode: normalizeBenefitCode(url.searchParams.get('code') ?? url.searchParams.get('promo') ?? ''),
        specialtySlug,
      };
    }

    if (pathname.startsWith('/r/')) {
      return {
        mode: 'referral' as const,
        referralCode: normalizeReferralCode(decodeURIComponent(pathname.slice(3))),
        benefitCode: '',
      };
    }

    if (pathname === '/widgets/referral') {
      return {
        mode: 'widget' as const,
        referralCode: normalizeReferralCode(url.searchParams.get('code') ?? url.searchParams.get('ref') ?? ''),
        benefitCode: '',
      };
    }

    return {
      mode: 'default' as const,
      referralCode: normalizeReferralCode(url.searchParams.get('ref') ?? ''),
      benefitCode: normalizeBenefitCode(url.searchParams.get('code') ?? url.searchParams.get('promo') ?? ''),
    };
  }, []);
}

function PublicMercadoPagoReturnPage({ redirectToCanonical = false }: { redirectToCanonical?: boolean }) {
  const [payload, setPayload] = useState<MercadoPagoReturnPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    let cancelled = false;
    const currentUrl = new URL(window.location.href);
    const canonicalPath = '/payment/mercadopago/return';

    if (redirectToCanonical && currentUrl.pathname !== canonicalPath) {
      const canonicalUrl = `${canonicalPath}${currentUrl.search}`;
      window.history.replaceState({}, '', canonicalUrl);
    }

    setLoading(true);
    void fetch(`${landingApiUrl}/payments/mercado-pago/return-status${currentUrl.search || ''}`)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error('No pudimos verificar el estado del pago.');
        }

        return response.json() as Promise<MercadoPagoReturnPayload>;
      })
      .then((nextPayload) => {
        if (!cancelled) {
          setPayload(nextPayload);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPayload(getFallbackMercadoPagoReturnPayload());
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [redirectToCanonical]);

  const resolvedPayload = payload ?? getFallbackMercadoPagoReturnPayload();
  const eyebrow = loading ? 'Mercado Pago' : resolvedPayload.status === 'approved'
    ? 'Pago aprobado'
    : resolvedPayload.status === 'pending'
      ? 'Pago pendiente'
      : resolvedPayload.status === 'rejected'
        ? 'Pago rechazado'
        : resolvedPayload.status === 'cancelled'
          ? 'Pago cancelado'
          : 'Estado no confirmado';

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(54,167,0,0.18),_transparent_28%),linear-gradient(180deg,#171717_0%,#090909_100%)] px-4 py-10 text-ivory sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl rounded-[2rem] border border-white/10 bg-white/[0.06] p-6 shadow-[0_30px_80px_rgba(0,0,0,0.42)] backdrop-blur sm:p-8">
        <p className="text-[11px] uppercase tracking-[0.28em] text-amber-200">{eyebrow}</p>
        <h1 className="mt-4 text-3xl font-semibold text-ivory sm:text-5xl">
          {loading ? 'Estamos verificando tu pago...' : resolvedPayload.message}
        </h1>
        <p className="mt-4 text-sm leading-7 text-stone-300 sm:text-base">
          {loading
            ? 'Estamos sincronizando el estado real de tu suscripción con el backend para evitar duplicados o una activación incompleta.'
            : 'Cuando termine la validación, podés volver a ingresar a Barber Manager desde la plataforma principal.'}
        </p>

        <div className="mt-8 grid gap-4 rounded-[1.5rem] border border-white/10 bg-black/20 p-5 sm:grid-cols-2">
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-stone-400">Estado público</p>
            <p className="mt-2 text-lg font-semibold text-ivory">{loading ? 'Verificando' : resolvedPayload.status}</p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-stone-400">Suscripción</p>
            <p className="mt-2 text-lg font-semibold text-ivory">{loading ? 'Sincronizando' : resolvedPayload.subscriptionStatus ?? 'Sin datos'}</p>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <a href={resolvedPayload.loginUrl} className="inline-flex items-center justify-center rounded-2xl bg-[#36a700] px-6 py-3.5 text-sm font-semibold uppercase tracking-[0.06em] text-white transition hover:bg-[#309300]">
            Ingresar a la plataforma
          </a>
          <a href={resolvedPayload.appUrl} className="inline-flex items-center justify-center rounded-2xl border border-white/15 bg-white/5 px-6 py-3.5 text-sm font-semibold uppercase tracking-[0.06em] text-ivory transition hover:bg-white/10">
            Abrir panel
          </a>
        </div>
      </div>
    </div>
  );
}

function ReferralHero({ payload }: { payload: ReferralPublicPayload }) {
  const registerHref = buildRegisterHref(payload.code);

  return (
    <section className="relative overflow-hidden border-b border-white/10 bg-[radial-gradient(circle_at_top,_rgba(251,191,36,0.24),_transparent_32%),linear-gradient(180deg,#161616_0%,#090909_100%)]">
      <div className="absolute inset-0 bg-[linear-gradient(125deg,rgba(255,255,255,0.04)_0%,transparent_35%,rgba(251,191,36,0.08)_100%)]" />
      <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.2fr_0.8fr] lg:px-8 lg:py-20">
        <div>
          <p className="inline-flex rounded-full border border-amber-300/35 bg-amber-300/10 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.28em] text-amber-200">
            Invitación activa de {payload.publicName}
          </p>
          <h1 className="mt-6 max-w-3xl text-4xl font-semibold leading-tight text-ivory sm:text-6xl">
            Entrá con referido y activá hasta {payload.freeDays} días gratis para probar Barber Manager.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-stone-300 sm:text-lg">
            Este acceso llega desde {payload.publicName}. El beneficio se aplica al alta con el código {payload.code} y siempre respeta el mejor beneficio comercial disponible.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <a href={registerHref} data-meta-cta-location="referral_hero_primary" data-meta-register-plan="INITIAL" className="inline-flex items-center justify-center rounded-2xl bg-[#36a700] px-6 py-3.5 text-sm font-semibold uppercase tracking-[0.06em] text-white transition hover:bg-[#309300]">
              Crear cuenta con referido
            </a>
            <a href="#planes" className="inline-flex items-center justify-center rounded-2xl border border-white/15 bg-white/5 px-6 py-3.5 text-sm font-semibold uppercase tracking-[0.06em] text-ivory transition hover:bg-white/10">
              {payload.ctaLabel}
            </a>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            <div className="rounded-[1.6rem] border border-white/10 bg-white/5 p-5 backdrop-blur">
              <p className="text-[11px] uppercase tracking-[0.22em] text-stone-400">Código</p>
              <p className="mt-3 text-2xl font-semibold text-ivory">{payload.code}</p>
            </div>
            <div className="rounded-[1.6rem] border border-white/10 bg-white/5 p-5 backdrop-blur">
              <p className="text-[11px] uppercase tracking-[0.22em] text-stone-400">Beneficio</p>
              <p className="mt-3 text-2xl font-semibold text-ivory">{payload.freeDays} días</p>
            </div>
            <div className="rounded-[1.6rem] border border-white/10 bg-white/5 p-5 backdrop-blur">
              <p className="text-[11px] uppercase tracking-[0.22em] text-stone-400">Referente</p>
              <p className="mt-3 text-2xl font-semibold text-ivory">{payload.publicName}</p>
            </div>
          </div>
        </div>

        <div className="rounded-[2rem] border border-white/10 bg-white/[0.06] p-6 shadow-[0_32px_90px_rgba(0,0,0,0.45)] backdrop-blur">
          <div className="rounded-[1.5rem] border border-amber-200/15 bg-[#121212] p-5">
            <p className="text-[11px] uppercase tracking-[0.22em] text-stone-400">Kit comercial</p>
            <p className="mt-3 text-2xl font-semibold text-ivory">Link, QR y widget listos para compartir</p>
            <div className="mt-5 overflow-hidden rounded-[1.5rem] border border-white/10 bg-white p-4 text-slate-900">
              {payload.qrSvgUrl ? <img src={payload.qrSvgUrl} alt={`QR del código ${payload.code}`} className="mx-auto h-52 w-52 rounded-2xl bg-white object-contain p-2" /> : null}
            </div>
            <div className="mt-5 space-y-3 text-sm text-stone-300">
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                <p className="text-[11px] uppercase tracking-[0.18em] text-stone-400">Link público</p>
                <p className="mt-2 break-all text-ivory">{payload.publicLink}</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                <p className="text-[11px] uppercase tracking-[0.18em] text-stone-400">Widget embebible</p>
                <p className="mt-2 break-all text-stone-300">{payload.widgetLink}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function ReferralWidget({ payload }: { payload: ReferralPublicPayload | null }) {
  const referralCode = payload?.code ?? '';
  const registerHref = buildRegisterHref(referralCode);

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(251,191,36,0.14),_transparent_38%),linear-gradient(180deg,#151515_0%,#0b0b0b_100%)] p-4 text-ivory">
      <div className="mx-auto max-w-xl rounded-[1.75rem] border border-white/10 bg-white/[0.06] p-5 shadow-[0_24px_70px_rgba(0,0,0,0.38)] backdrop-blur sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.24em] text-amber-200">Widget de referido</p>
            <h1 className="mt-3 text-2xl font-semibold text-ivory">{payload ? `${payload.publicName} te invita a probar Barber Manager` : 'Compartí un referido activo'}</h1>
          </div>
          {payload?.qrSvgUrl ? <img src={payload.qrSvgUrl} alt={`QR ${payload.code}`} className="h-20 w-20 rounded-2xl bg-white p-1.5" /> : null}
        </div>

        <div className="mt-5 rounded-[1.4rem] border border-white/10 bg-black/20 p-4">
          {payload ? (
            <>
              <p className="text-sm leading-6 text-stone-300">
                Usá el código <span className="font-semibold text-ivory">{payload.code}</span> y activá <span className="font-semibold text-amber-200">{payload.freeDays} días gratis</span> en tu alta.
              </p>
              <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                <a href={payload.publicLink} className="inline-flex items-center justify-center rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-sm font-semibold text-ivory transition hover:bg-white/15">
                  Ver detalle
                </a>
                <a href={registerHref} data-meta-cta-location="referral_widget_primary" data-meta-register-plan="INITIAL" className="inline-flex items-center justify-center rounded-2xl bg-[#36a700] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#309300]">
                  Crear cuenta
                </a>
              </div>
            </>
          ) : (
            <p className="text-sm leading-6 text-stone-300">Falta el parámetro <strong className="text-ivory">code</strong> para mostrar el widget de referido.</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const route = useLandingRoute();
  const [payload, setPayload] = useState<ReferralPublicPayload | null>(null);
  const [loadingPayload, setLoadingPayload] = useState(route.mode === 'referral' || route.mode === 'widget');
  const metaPixelId = (import.meta.env.VITE_META_PIXEL_ID as string | undefined)?.trim() ?? '';

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      return;
    }

    document.documentElement.dataset.marketingSite = currentMarketingSite.id;
    const variables = {
      '--landing-primary': toRgbChannels(currentMarketingTheme.primary),
      '--landing-primary-soft': toRgbChannels(currentMarketingTheme.primarySoft),
      '--landing-solid-primary': currentMarketingTheme.primary,
      '--landing-solid-accent': currentMarketingTheme.accent,
      '--landing-secondary-accent': toRgbChannels(currentMarketingTheme.secondaryAccent ?? currentMarketingTheme.accent),
      '--landing-accent': toRgbChannels(currentMarketingTheme.accent),
      '--landing-on-dark-accent': toRgbChannels(
        currentMarketingTheme.brandKey === 'turnoconsulta'
          ? currentMarketingTheme.primarySoft
          : currentMarketingTheme.accent,
      ),
      '--landing-background': toRgbChannels(currentMarketingTheme.background),
      '--landing-surface': toRgbChannels(currentMarketingTheme.surface),
      '--landing-text': toRgbChannels(currentMarketingTheme.text),
      '--landing-muted': toRgbChannels(currentMarketingTheme.muted),
      '--landing-border': toRgbChannels(currentMarketingTheme.border),
    };
    for (const [name, value] of Object.entries(variables)) {
      document.documentElement.style.setProperty(name, value);
    }
    const favicon = document.head.querySelector<HTMLLinkElement>('link[rel="icon"]') ?? document.createElement('link');
    favicon.rel = 'icon';
    favicon.type = 'image/png';
    favicon.href = currentMarketingBrand.favicon;
    if (!favicon.parentElement) {
      document.head.appendChild(favicon);
    }
    setLandingSeoMetadata({
      title: currentMarketingSite.title,
      description: currentMarketingSite.description,
      canonical: buildCanonicalUrl(window.location.pathname),
      siteName: currentMarketingSite.productName,
      image: buildCanonicalUrl(currentMarketingBrand.logoHorizontal),
    });
  }, [route.mode]);

  useEffect(() => {
    if (!metaPixelId) {
      return;
    }

    initMetaPixel(metaPixelId, { debug: import.meta.env.DEV });
  }, [metaPixelId]);

  useEffect(() => {
    if (!metaPixelId || typeof window === 'undefined') {
      return;
    }

    trackMetaPageView({
      path: window.location.pathname,
      search: window.location.search,
      debug: import.meta.env.DEV,
    });

    if (route.mode !== 'default' && route.mode !== 'referral') {
      return;
    }

    trackMetaEvent('landing_viewed', {
      source_app: 'landing',
      landing_variant: route.mode === 'referral' ? 'referral' : 'commercial',
      benefit_code: route.benefitCode || undefined,
      referral_present: Boolean(route.referralCode),
      path: window.location.pathname,
    }, {
      custom: true,
      debug: import.meta.env.DEV,
      dedupeKey: `landing_viewed:${window.location.pathname}${window.location.search}`,
    });
  }, [metaPixelId, route.benefitCode, route.mode, route.referralCode]);

  useEffect(() => {
    if (!metaPixelId || typeof document === 'undefined') {
      return;
    }

    const handleCtaClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }

      const anchor = target.closest<HTMLAnchorElement>('a[data-meta-cta-location]');
      if (!anchor) {
        return;
      }

      trackMetaEvent('cta_clicked', {
        source_app: 'landing',
        cta_location: anchor.dataset.metaCtaLocation,
        register_plan: anchor.dataset.metaRegisterPlan,
        destination_path: anchor.pathname || undefined,
        benefit_code: route.benefitCode || undefined,
        referral_present: Boolean(route.referralCode),
      }, {
        custom: true,
        debug: import.meta.env.DEV,
      });
    };

    document.addEventListener('click', handleCtaClick, true);

    return () => {
      document.removeEventListener('click', handleCtaClick, true);
    };
  }, [metaPixelId, route.benefitCode, route.referralCode]);

  useEffect(() => {
    if (route.mode === 'default' || route.mode === 'paymentReturn' || route.mode === 'privacy' || route.mode === 'terms') {
      setPayload(null);
      setLoadingPayload(false);
      return;
    }

    if (!route.referralCode) {
      setPayload(null);
      setLoadingPayload(false);
      return;
    }

    let cancelled = false;
    setLoadingPayload(true);

    void fetch(`${landingApiUrl}/referrals/codes/${encodeURIComponent(route.referralCode)}/public`)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error('No pudimos cargar el referido.');
        }

        return response.json() as Promise<ReferralPublicPayload>;
      })
      .then((nextPayload) => {
        if (!cancelled) {
          setPayload(nextPayload);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPayload(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingPayload(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [route.mode, route.referralCode]);

  if (route.mode === 'paymentReturn') {
    return <PublicMercadoPagoReturnPage redirectToCanonical={route.redirectToCanonical} />;
  }

  if (route.mode === 'privacy') {
    return <PrivacyPage />;
  }

  if (route.mode === 'terms') {
    return <TermsPage />;
  }

  if (route.mode === 'betaAndroid') {
    return <BetaAndroidPage />;
  }

  if (route.mode === 'widget') {
    return loadingPayload ? <ReferralWidget payload={null} /> : <ReferralWidget payload={payload} />;
  }

  if (route.mode === 'specialtiesIndex') {
    return (
      <div className="min-h-screen bg-obsidian text-ivory">
        <Navbar benefitCode={route.benefitCode} />
        <main>
          <SpecialtiesIndexPage />
        </main>
        <Footer />
      </div>
    );
  }

  if (route.mode === 'specialtyLanding') {
    return (
      <div className="min-h-screen bg-obsidian text-ivory">
        <Navbar benefitCode={route.benefitCode} />
        <main>
          <SpecialtyLandingPage slug={route.specialtySlug ?? ''} />
          <PlansSection benefitCode={route.benefitCode} />
          <ContactSection />
        </main>
        <Footer />
      </div>
    );
  }

  const referralCode = payload?.code ?? route.referralCode;
  const benefitCode = route.benefitCode;

  return (
    <div className="min-h-screen bg-obsidian text-ivory">
      <Navbar referralCode={referralCode} benefitCode={benefitCode} />
      <main>
        {route.mode === 'referral' ? (payload ? <ReferralHero payload={payload} /> : loadingPayload ? (
          <section className="border-b border-white/10 bg-[linear-gradient(180deg,#171717_0%,#090909_100%)]">
            <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
              <div className="max-w-2xl animate-pulse space-y-5">
                <div className="h-4 w-44 rounded-full bg-white/10" />
                <div className="h-14 w-full rounded-[1.5rem] bg-white/10" />
                <div className="h-6 w-4/5 rounded-full bg-white/10" />
              </div>
            </div>
          </section>
        ) : (
          <section className="border-b border-white/10 bg-[linear-gradient(180deg,#171717_0%,#090909_100%)]">
            <div className="mx-auto max-w-5xl px-4 py-16 text-center sm:px-6 lg:px-8">
              <p className="text-sm uppercase tracking-[0.26em] text-stone-400">Referido no disponible</p>
              <h1 className="mt-4 text-4xl font-semibold text-ivory">No encontramos ese código, pero podés revisar los planes igualmente.</h1>
            </div>
          </section>
        )) : null}
        <HeroSection referralCode={referralCode} benefitCode={benefitCode} />
        <ProblemSection />
        <BenefitsSection />
        <FeaturesSection />
        <SpecialtiesHomeSection />
        <ReportsSection />
        <HowItWorksSection />
        <PlansSection referralCode={referralCode} benefitCode={benefitCode} />
        <RoadmapSection />
        <ContactSection />
        <ShareSection />
      </main>
      <Footer />
    </div>
  );
}