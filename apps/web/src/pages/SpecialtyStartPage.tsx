import type { PublicSpecialtyArea } from '@barberos/api-client';
import { buildRegisterPath, resolveBrandTheme, resolveRegisterEntry } from '@barberos/shared';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { RegistrationFlowLayout } from '../components/RegistrationFlowLayout';
import {
  prioritizeRegisterSpecialtyAreas,
  resolveRegisterSpecialtyFallback,
  resolveRegisterSpecialtySelection,
  scopeRegisterSpecialtyAreas,
} from '../lib/registerSpecialties';

type RegisterDraft = {
  nombre: string;
  apellido: string;
  email: string;
  telefono: string;
  businessName: string;
  countryCode: string;
  password: string;
  referralCode: string;
  benefitCode: string;
};

type LocationState = {
  registerDraft?: RegisterDraft;
  initialConfiguration?: {
    areaName: string;
    specialtyName: string;
  };
};

function resolveTitle(siteId?: string | null, specialtyName?: string | null) {
  if (specialtyName) {
    return `Vas a configurar ${specialtyName}`;
  }

  if (siteId === 'salon') {
    return 'Elegí tu especialidad de salón';
  }

  if (siteId === 'consulta') {
    return 'Elegí tu especialidad de consulta';
  }

  return '¿Qué tipo de negocio querés gestionar?';
}

function describeAreaSpecialties(area: PublicSpecialtyArea) {
  const names = area.specialties.slice(0, 3).map((specialty) => specialty.name);
  const remaining = area.specialties.length - names.length;

  if (remaining > 0) {
    return `${names.join(', ')} y otras especialidades.`;
  }

  return names.join(', ');
}

export function SpecialtyStartPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const entry = useMemo(() => resolveRegisterEntry(searchParams), [searchParams]);
  const fallbackAreas = useMemo(
    () => prioritizeRegisterSpecialtyAreas(resolveRegisterSpecialtyFallback(entry.acquisitionSiteId)),
    [entry.acquisitionSiteId],
  );
  const [areas, setAreas] = useState<PublicSpecialtyArea[]>(fallbackAreas);
  const [catalogError, setCatalogError] = useState('');
  const initialSelection = useMemo(() => resolveRegisterSpecialtySelection({ areas, specialtySlug: entry.specialtySlug }), [areas, entry.specialtySlug]);
  const [selectedAreaSlug, setSelectedAreaSlug] = useState<string | null>(
    initialSelection.areaSlug ?? (fallbackAreas.length === 1 ? fallbackAreas[0].slug : null),
  );
  const [selectedSpecialtySlug, setSelectedSpecialtySlug] = useState<string | null>(initialSelection.specialtySlug);
  const [changeMode, setChangeMode] = useState(false);

  const selectedArea = areas.find((area) => area.slug === selectedAreaSlug) ?? null;
  const selectedSpecialty = selectedArea?.specialties.find((specialty) => specialty.slug === selectedSpecialtySlug) ?? null;
  const registrationTheme = resolveBrandTheme({
    specialty: {
      slug: selectedSpecialty?.slug,
      area: { slug: selectedArea?.slug },
    },
  });
  const confirmedSpecialty = Boolean(entry.specialtySlug && selectedSpecialty && !changeMode);
  const canContinue = Boolean(selectedArea && selectedSpecialty);

  useEffect(() => {
    let cancelled = false;

    void api.get<{ items: PublicSpecialtyArea[] }>('/public/specialty-areas', {
      params: entry.acquisitionSiteId ? { site: entry.acquisitionSiteId } : undefined,
    })
      .then((response) => {
        if (cancelled) {
          return;
        }

        const scopedAreas = response.data.items?.length
          ? scopeRegisterSpecialtyAreas(response.data.items, entry.acquisitionSiteId)
          : [];
        const nextAreas = prioritizeRegisterSpecialtyAreas(
          scopedAreas.length ? scopedAreas : resolveRegisterSpecialtyFallback(entry.acquisitionSiteId),
        );
        const nextSelection = resolveRegisterSpecialtySelection({ areas: nextAreas, specialtySlug: entry.specialtySlug });
        setAreas(nextAreas);
        setSelectedAreaSlug((current) => current && nextAreas.some((area) => area.slug === current)
          ? current
          : nextSelection.areaSlug ?? (nextAreas.length === 1 ? nextAreas[0].slug : null));
        setSelectedSpecialtySlug((current) => current && nextAreas.some((area) => area.specialties.some((specialty) => specialty.slug === current)) ? current : nextSelection.specialtySlug);
        setCatalogError('');
      })
      .catch(() => {
        if (!cancelled) {
          setCatalogError('No pudimos cargar todas las especialidades. Podés continuar con el catálogo reducido.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [entry.acquisitionSiteId, entry.specialtySlug]);

  function continueToAccount() {
    if (!selectedArea || !selectedSpecialty) {
      return;
    }

    navigate(buildRegisterPath({
      plan: entry.plan ?? 'PROFESSIONAL',
      referralCode: entry.referralCode || undefined,
      benefitCode: entry.benefitCode || undefined,
      campaignCode: entry.campaignCode || undefined,
      areaSlug: selectedArea.slug,
      specialtySlug: selectedSpecialty.slug,
      acquisitionSiteId: entry.acquisitionSiteId || undefined,
      prospectId: entry.prospectId || undefined,
      utmSource: entry.utmSource || undefined,
      utmMedium: entry.utmMedium || undefined,
      utmCampaign: entry.utmCampaign || undefined,
      utmContent: entry.utmContent || undefined,
      utmTerm: entry.utmTerm || undefined,
      fbclid: entry.fbclid || undefined,
    }), {
      state: {
        ...(location.state as LocationState | null),
        initialConfiguration: {
          areaName: selectedArea.name,
          specialtyName: selectedSpecialty.name,
        },
      },
    });
  }

  return (
    <RegistrationFlowLayout theme={registrationTheme} footer={(
      <footer className="fixed inset-x-0 bottom-0 border-t border-stone-200 bg-white/95 px-4 py-4 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4">
          <p className="hidden text-sm text-stone-500 sm:block">{selectedSpecialty ? `${selectedArea?.name} · ${selectedSpecialty.name}` : 'Elegí una especialidad para continuar.'}</p>
          <button type="button" className="ml-auto rounded-2xl bg-copper px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50" disabled={!canContinue} onClick={continueToAccount}>
            Continuar
          </button>
        </div>
      </footer>
    )}>
      <section>
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-copper">Paso 1 de 2</p>
        <h1 className="mt-3 max-w-2xl font-display text-4xl leading-tight text-ink sm:text-5xl">{resolveTitle(entry.acquisitionSiteId, confirmedSpecialty ? selectedSpecialty?.name ?? null : null)}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-stone-600">Esta elección adapta la terminología, la configuración inicial y las sugerencias del onboarding. Podés cambiarla antes de crear tu cuenta.</p>

        {confirmedSpecialty ? (
          <div className="mt-7 rounded-2xl border border-copper/30 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Configuración inicial</p>
            <p className="mt-2 font-display text-2xl text-ink">{selectedArea?.name} · {selectedSpecialty?.name}</p>
            <button type="button" className="mt-4 text-sm font-semibold text-copper underline decoration-copper/40 underline-offset-4" onClick={() => setChangeMode(true)}>
              Cambiar especialidad
            </button>
          </div>
        ) : null}

        {!confirmedSpecialty ? (
          <div className="mt-7 space-y-6">
            {areas.length > 1 ? (
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">1. Elegí un área</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {areas.map((area) => {
                    const isSelected = area.slug === selectedAreaSlug;
                    return (
                      <button
                        key={area.id}
                        type="button"
                        className={`min-h-28 rounded-2xl border p-4 text-left transition ${isSelected ? 'border-copper bg-white shadow-sm' : 'border-stone-200 bg-white/70 hover:border-copper/40 hover:bg-white'}`}
                        onClick={() => {
                          setSelectedAreaSlug(area.slug);
                          setSelectedSpecialtySlug(null);
                        }}
                      >
                        <p className="font-semibold text-ink">{area.name}</p>
                        {area.description ? <p className="mt-1 text-sm leading-5 text-stone-500">{area.description}</p> : null}
                        <p className="mt-3 text-xs leading-5 text-stone-600">{describeAreaSpecialties(area)}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {selectedArea ? (
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">{areas.length > 1 ? '2.' : '1.'} Elegí una especialidad</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {selectedArea.specialties.map((specialty) => {
                    const isSelected = specialty.slug === selectedSpecialtySlug;
                    return (
                      <button
                        key={specialty.id}
                        type="button"
                        className={`min-h-28 rounded-2xl border p-5 text-left transition ${isSelected ? 'border-copper bg-white shadow-sm ring-1 ring-copper/30' : 'border-stone-200 bg-white/70 hover:border-copper/40 hover:bg-white'}`}
                        onClick={() => setSelectedSpecialtySlug(specialty.slug)}
                      >
                        <p className="font-semibold text-ink">{specialty.name}</p>
                        {specialty.summary ? <p className="mt-1 text-sm leading-5 text-stone-500">{specialty.summary}</p> : null}
                        {isSelected ? <p className="mt-3 text-xs font-semibold uppercase tracking-[0.16em] text-copper">Seleccionada</p> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {catalogError ? <p className="mt-5 text-sm text-amber-700">{catalogError}</p> : null}
      </section>
    </RegistrationFlowLayout>
  );
}
