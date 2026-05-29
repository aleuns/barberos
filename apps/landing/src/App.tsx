import { buildRegisterPath, normalizeReferralCode } from '@barberos/shared';
import { useEffect, useMemo, useState } from 'react';
import { Footer } from './components/Footer';
import { HeroSection } from './components/HeroSection';
import { Navbar } from './components/Navbar';
import { ProblemSection } from './components/ProblemSection';
import { BenefitsSection } from './components/BenefitsSection';
import { ReportsSection } from './components/ReportsSection';
import { HowItWorksSection } from './components/HowItWorksSection';
import { PlansSection } from './components/PlansSection';
import { TestimonialsSection } from './components/TestimonialsSection';
import { RoadmapSection } from './components/RoadmapSection';
import { ContactSection } from './components/ContactSection';
import { ShareSection } from './components/ShareSection';
import { appRegisterUrl, landingApiUrl } from './data/config';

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

export function buildRegisterHref(referralCode: string, baseUrl = appRegisterUrl) {
  const registerUrl = new URL(buildRegisterPath({
    plan: 'INITIAL',
    referralCode,
  }), baseUrl);
  return registerUrl.toString();
}

function useLandingRoute() {
  return useMemo(() => {
    if (typeof window === 'undefined') {
      return {
        mode: 'default' as const,
        referralCode: '',
      };
    }

    const url = new URL(window.location.href);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    if (pathname.startsWith('/r/')) {
      return {
        mode: 'referral' as const,
        referralCode: normalizeReferralCode(decodeURIComponent(pathname.slice(3))),
      };
    }

    if (pathname === '/widgets/referral') {
      return {
        mode: 'widget' as const,
        referralCode: normalizeReferralCode(url.searchParams.get('code') ?? url.searchParams.get('ref') ?? ''),
      };
    }

    return {
      mode: 'default' as const,
      referralCode: normalizeReferralCode(url.searchParams.get('ref') ?? ''),
    };
  }, []);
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
            <a href={registerHref} className="inline-flex items-center justify-center rounded-2xl bg-[#36a700] px-6 py-3.5 text-sm font-semibold uppercase tracking-[0.06em] text-white transition hover:bg-[#309300]">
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
                <a href={registerHref} className="inline-flex items-center justify-center rounded-2xl bg-[#36a700] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#309300]">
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
  const [loadingPayload, setLoadingPayload] = useState(route.mode !== 'default');

  useEffect(() => {
    if (route.mode === 'default') {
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

  if (route.mode === 'widget') {
    return loadingPayload ? <ReferralWidget payload={null} /> : <ReferralWidget payload={payload} />;
  }

  const referralCode = payload?.code ?? route.referralCode;

  return (
    <div className="min-h-screen bg-obsidian text-ivory">
      <Navbar />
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
        <HeroSection />
        <ProblemSection />
        <BenefitsSection />
        <ReportsSection />
        <HowItWorksSection />
        <PlansSection referralCode={referralCode} />
        <TestimonialsSection />
        <RoadmapSection />
        <ContactSection />
        <ShareSection />
      </main>
      <Footer />
    </div>
  );
}