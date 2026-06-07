import { useEffect, useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from 'react';
import { isValidInternationalPhone } from '@barberos/shared';
import { ImageUploadCard } from '../../components/ImageUploadCard';
import { UpgradePlanCard } from '../../components/UpgradePlanCard';
import { resolveAssetUrl } from '../../lib/api';

type LandingGalleryItemFormState = {
  imageUrl: string;
  title: string;
  subtitle: string;
};

type LandingConfigFormState = {
  landingEnabled: boolean;
  bookingEnabled: boolean;
  bookingMode: 'WHATSAPP' | 'CALENDAR_REQUEST' | 'CALENDAR_AUTO';
  bookingConfirmationMode: 'CALENDAR_REQUEST' | 'CALENDAR_AUTO';
  bookingWhatsappDestination: 'BUSINESS' | 'ASSISTED';
  bookingWhatsapp: string;
  bookingWhatsappText: string;
  showAboutSection: boolean;
  showPrices: boolean;
  showBarbers: boolean;
  showServices: boolean;
  showGallery: boolean;
  showAddress: boolean;
  showBookingButton: boolean;
  showWhatsappButton: boolean;
  landingSlug: string;
  landingTitle: string;
  landingSubtitle: string;
  landingBannerImageUrl: string;
  landingBannerPhrase: string;
  landingAboutEyebrow: string;
  landingAboutTitle: string;
  landingAboutText: string;
  landingAboutMarca: string;
  landingAboutEquipo: string;
  landingAboutTurnos: string;
  landingPrimaryColor: string;
  landingWhatsapp: string;
  landingInstagram: string;
  landingFacebook: string;
  landingTiktok: string;
  landingWebsite: string;
  landingEmail: string;
  landingPhone: string;
  landingAddress: string;
  landingCity: string;
  landingProvince: string;
  galleryItems: LandingGalleryItemFormState[];
};

type LandingSlugValidation = {
  ok: boolean;
  message?: string;
};

type PublicLandingSettingsProps = {
  canConfigureLanding: boolean;
  canConfigurePublicBooking: boolean;
  accessSource?: string | null;
  activeOverlayDisplayName?: string | null;
  landingBlockedDescription: string;
  canSeedLandingDemo: boolean;
  loadingLanding: boolean;
  savingLanding: boolean;
  seedingLandingDemo: boolean;
  savingBannerImage: boolean;
  savingGalleryImageIndex: number | null;
  canPreviewLanding: boolean;
  landingPreviewUrl: string | null;
  landingLinkMessage: string | null;
  landingSlugValidation: LandingSlugValidation;
  landingForm: LandingConfigFormState;
  bannerPreviewUrl: string | null;
  galleryPreviewUrls: string[];
  setLandingForm: Dispatch<SetStateAction<LandingConfigFormState>>;
  onSaveLanding: (event: FormEvent) => Promise<void>;
  onSeedLandingDemo: () => Promise<void>;
  onCopyLandingLink: () => Promise<void>;
  onUploadBannerImage: (file: File | null, previewUrl: string | null) => Promise<void>;
  onRemoveBannerImage: () => Promise<void>;
  onUploadGalleryImage: (index: number, file: File | null, previewUrl: string | null) => Promise<void>;
  onRemoveGalleryImage: (index: number) => Promise<void>;
};

function LandingGroup({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5 md:col-span-2">
      <div className="flex flex-col gap-1.5 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.24em] text-copper">{eyebrow}</p>
          <h3 className="mt-1 text-xl font-semibold text-ink">{title}</h3>
          <p className="mt-2 max-w-3xl text-sm text-stone-500">{description}</p>
        </div>
      </div>
      <div className="mt-5 grid gap-4 md:grid-cols-2">{children}</div>
    </section>
  );
}

export function PublicLandingSettings({
  canConfigureLanding,
  canConfigurePublicBooking,
  accessSource,
  activeOverlayDisplayName,
  landingBlockedDescription,
  canSeedLandingDemo,
  loadingLanding,
  savingLanding,
  seedingLandingDemo,
  savingBannerImage,
  savingGalleryImageIndex,
  canPreviewLanding,
  landingPreviewUrl,
  landingLinkMessage,
  landingSlugValidation,
  landingForm,
  bannerPreviewUrl,
  galleryPreviewUrls,
  setLandingForm,
  onSaveLanding,
  onSeedLandingDemo,
  onCopyLandingLink,
  onUploadBannerImage,
  onRemoveBannerImage,
  onUploadGalleryImage,
  onRemoveGalleryImage,
}: PublicLandingSettingsProps) {
  const overlayBenefitMessage = accessSource === 'ACCESS_OVERLAY'
    ? `Función habilitada por beneficio activo: ${activeOverlayDisplayName ?? 'Overlay de acceso activo'}.`
    : null;
  const [bookingConfirmationPreference, setBookingConfirmationPreference] = useState<'CALENDAR_AUTO' | 'CALENDAR_REQUEST'>(landingForm.bookingConfirmationMode);

  useEffect(() => {
    setBookingConfirmationPreference(landingForm.bookingConfirmationMode);
  }, [landingForm.bookingConfirmationMode]);

  const opensWhatsappAtEnd = landingForm.bookingMode === 'WHATSAPP';
  const whatsappDestination = landingForm.bookingWhatsappDestination;

  function selectConfirmationPreference(nextMode: 'CALENDAR_AUTO' | 'CALENDAR_REQUEST') {
    setBookingConfirmationPreference(nextMode);
    if (!opensWhatsappAtEnd) {
      setLandingForm((current) => ({ ...current, bookingMode: nextMode, bookingConfirmationMode: nextMode }));
      return;
    }

    setLandingForm((current) => ({ ...current, bookingConfirmationMode: nextMode }));
  }

  function setWhatsappAtEnd(enabled: boolean) {
    if (enabled) {
      const nextConfirmationPreference = bookingConfirmationPreference === 'CALENDAR_AUTO'
        ? 'CALENDAR_REQUEST'
        : bookingConfirmationPreference;
      setBookingConfirmationPreference(nextConfirmationPreference);
      setLandingForm((current) => ({
        ...current,
        bookingMode: 'WHATSAPP',
        bookingConfirmationMode: nextConfirmationPreference,
      }));
      return;
    }

    setLandingForm((current) => ({
      ...current,
      bookingMode: bookingConfirmationPreference,
      bookingConfirmationMode: bookingConfirmationPreference,
    }));
  }

  if (!canConfigureLanding) {
    return (
      <UpgradePlanCard
        eyebrow="Landing pública"
        title="Tu acceso efectivo actual no habilita una landing propia"
        description={landingBlockedDescription}
        badgeLabel="Acceso efectivo requerido"
        ctaLabel="Ver plan y estado"
        ctaTo="/app/configuracion/plan/estado"
      />
    );
  }

  return (
    <div className="space-y-6">
      <form onSubmit={(event) => void onSaveLanding(event)} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.18em] text-copper">Landing pública</p>
            <h2 className="font-display text-3xl text-ink">Presencia pública por cuenta</h2>
            <p className="mt-2 max-w-3xl text-sm text-stone-600">Configurá el slug público, el mensaje principal y los datos de contacto que verá el cliente en la ruta pública.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            {canSeedLandingDemo ? (
              <button
                type="button"
                disabled={loadingLanding || savingLanding || seedingLandingDemo}
                className="rounded-2xl border border-copper/50 bg-copper/10 px-4 py-3 text-sm font-semibold text-copper disabled:cursor-not-allowed disabled:opacity-50"
                onClick={() => void onSeedLandingDemo()}
              >
                {seedingLandingDemo ? 'Cargando demo...' : 'Cargar demo'}
              </button>
            ) : null}
            <button
              type="button"
              disabled={!canPreviewLanding || !landingPreviewUrl}
              className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => {
                if (landingPreviewUrl) {
                  window.open(landingPreviewUrl, '_blank', 'noopener,noreferrer');
                }
              }}
            >
              Previsualizar
            </button>
            <button
              type="button"
              disabled={!canPreviewLanding || !landingPreviewUrl}
              className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => void onCopyLandingLink()}
            >
              Copiar link
            </button>
          </div>
        </div>

        {overlayBenefitMessage ? (
          <p className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            {overlayBenefitMessage}
          </p>
        ) : null}

        {loadingLanding ? <p className="mt-5 text-sm text-stone-500">Cargando configuración de landing...</p> : null}
        {landingPreviewUrl ? <p className="mt-4 text-sm text-stone-600">URL sugerida: <span className="font-semibold text-ink">{landingPreviewUrl}</span></p> : null}
        {!landingForm.landingEnabled && landingPreviewUrl ? <p className="mt-2 text-sm text-amber-700">Activá la landing para publicar y habilitar la previsualización pública.</p> : null}
        {landingLinkMessage ? <p className="mt-2 text-sm text-emerald-700">{landingLinkMessage}</p> : null}

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <LandingGroup
            eyebrow="Publicación"
            title="Visibilidad y reservas"
            description="Definí si la landing está publicada, cómo reserva el cliente y qué bloques se muestran públicamente."
          >
            <label className="rounded-2xl border border-stone-200 bg-white px-4 py-4 text-sm text-stone-700 md:col-span-2">
              <span className="flex items-center gap-3 font-medium text-ink">
                <input type="checkbox" checked={landingForm.landingEnabled} onChange={(event) => setLandingForm((current) => ({ ...current, landingEnabled: event.target.checked }))} />
                Publicar landing pública
              </span>
              <span className="mt-2 block text-stone-500">Cuando esta opción está activa, la landing queda visible en el slug configurado.</span>
            </label>

            <div className="rounded-2xl border border-stone-200 bg-white px-4 py-4 text-sm text-stone-700 md:col-span-2">
              <span className="flex items-center gap-3 font-medium text-ink">
                <input
                  type="checkbox"
                  checked={landingForm.bookingEnabled}
                  disabled={!canConfigurePublicBooking}
                  onChange={(event) => setLandingForm((current) => ({ ...current, bookingEnabled: event.target.checked }))}
                />
                Habilitar reserva pública
              </span>
              <span className="mt-2 block text-stone-500">
                {canConfigurePublicBooking
                  ? 'Definí cómo se confirma la reserva y si querés abrir WhatsApp al finalizar.'
                  : 'Tu acceso efectivo actual no permite habilitar reservas públicas desde la landing.'}
              </span>

              {canConfigurePublicBooking ? (
                <div className="mt-4 space-y-4">
                  <div className="space-y-3 rounded-2xl border border-stone-200 bg-stone-50/80 p-3">
                    <p className="text-sm font-medium text-ink">¿Cómo querés confirmar las reservas?</p>
                    <div className="grid gap-3 md:grid-cols-2">
                      <label className={`rounded-2xl border px-4 py-4 ${bookingConfirmationPreference === 'CALENDAR_AUTO' ? 'border-ink bg-white' : 'border-stone-200 bg-white'} ${opensWhatsappAtEnd && whatsappDestination === 'ASSISTED' ? 'opacity-60' : ''}`}>
                        <span className="flex items-start gap-3">
                          <input
                            type="radio"
                            name="bookingConfirmationPreference"
                            checked={bookingConfirmationPreference === 'CALENDAR_AUTO'}
                            onChange={() => selectConfirmationPreference('CALENDAR_AUTO')}
                            disabled={!landingForm.bookingEnabled || (opensWhatsappAtEnd && whatsappDestination === 'ASSISTED')}
                          />
                          <span>
                            <span className="block font-medium text-ink">Confirmación automática</span>
                            <span className="mt-1 block text-sm text-stone-500">El cliente elige un horario disponible y el turno queda confirmado automáticamente.</span>
                            {opensWhatsappAtEnd && whatsappDestination === 'ASSISTED' ? <span className="mt-2 block text-xs font-medium text-stone-500">WhatsApp asistido por BarberOS por ahora funciona con solicitud para aprobar.</span> : null}
                          </span>
                        </span>
                      </label>

                      <label className={`rounded-2xl border px-4 py-4 ${bookingConfirmationPreference === 'CALENDAR_REQUEST' ? 'border-ink bg-white' : 'border-stone-200 bg-white'}`}>
                        <span className="flex items-start gap-3">
                          <input
                            type="radio"
                            name="bookingConfirmationPreference"
                            checked={bookingConfirmationPreference === 'CALENDAR_REQUEST'}
                            onChange={() => selectConfirmationPreference('CALENDAR_REQUEST')}
                            disabled={!landingForm.bookingEnabled}
                          />
                          <span>
                            <span className="block font-medium text-ink">Solicitud para aprobar</span>
                            <span className="mt-1 block text-sm text-stone-500">El cliente propone un horario y vos lo aprobás antes de confirmarlo.</span>
                          </span>
                        </span>
                      </label>
                    </div>
                  </div>

                  <div className="space-y-3 rounded-2xl border border-stone-200 bg-stone-50/80 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-medium text-ink">¿Querés usar WhatsApp al finalizar?</p>
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-800">Recomendado</span>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      <label className={`rounded-2xl border px-4 py-4 ${!opensWhatsappAtEnd ? 'border-ink bg-white' : 'border-stone-200 bg-white'}`}>
                        <span className="flex items-start gap-3">
                          <input
                            type="radio"
                            name="bookingWhatsappAfter"
                            checked={!opensWhatsappAtEnd}
                            onChange={() => setWhatsappAtEnd(false)}
                            disabled={!landingForm.bookingEnabled}
                          />
                          <span>
                            <span className="block font-medium text-ink">No usar WhatsApp</span>
                            <span className="mt-1 block text-sm text-stone-500">El cliente completa la reserva desde la landing y vos la gestionás desde el panel.</span>
                          </span>
                        </span>
                      </label>

                      <label className={`rounded-2xl border px-4 py-4 ${opensWhatsappAtEnd ? 'border-ink bg-white' : 'border-stone-200 bg-white'}`}>
                        <span className="flex items-start gap-3">
                          <input
                            type="radio"
                            name="bookingWhatsappAfter"
                            checked={opensWhatsappAtEnd}
                            onChange={() => setWhatsappAtEnd(true)}
                            disabled={!landingForm.bookingEnabled}
                          />
                          <span>
                            <span className="block font-medium text-ink">Abrir WhatsApp al finalizar</span>
                            <span className="mt-1 block text-sm text-stone-500">Después de cargar la reserva, el cliente puede continuar por WhatsApp.</span>
                          </span>
                        </span>
                      </label>
                    </div>
                    <p className="text-sm text-stone-500">Ideal para continuar la conversación sin perder los datos cargados.</p>

                    {opensWhatsappAtEnd ? (
                      <div className="space-y-3 rounded-2xl border border-stone-200 bg-white px-4 py-4">
                        <p className="text-sm font-medium text-ink">¿A qué WhatsApp escriben?</p>
                        <div className="grid gap-3 md:grid-cols-2">
                          <label className={`rounded-2xl border px-4 py-4 ${whatsappDestination === 'BUSINESS' ? 'border-ink bg-stone-50' : 'border-stone-200 bg-white'}`}>
                            <span className="flex items-start gap-3">
                              <input
                                type="radio"
                                checked={whatsappDestination === 'BUSINESS'}
                                onChange={() => setLandingForm((current) => ({ ...current, bookingWhatsappDestination: 'BUSINESS' }))}
                                disabled={!landingForm.bookingEnabled}
                              />
                              <span>
                                <span className="block font-medium text-ink">WhatsApp de mi negocio</span>
                                <span className="mt-1 block text-sm text-stone-500">Los clientes escriben al número de tu barbería o peluquería.</span>
                              </span>
                            </span>
                          </label>

                          <label className={`rounded-2xl border px-4 py-4 ${whatsappDestination === 'ASSISTED' ? 'border-ink bg-stone-50' : 'border-stone-200 bg-white'}`}>
                            <span className="flex items-start gap-3">
                              <input
                                type="radio"
                                checked={whatsappDestination === 'ASSISTED'}
                                onChange={() => {
                                  setBookingConfirmationPreference('CALENDAR_REQUEST');
                                  setLandingForm((current) => ({
                                    ...current,
                                    bookingWhatsappDestination: 'ASSISTED',
                                    bookingConfirmationMode: 'CALENDAR_REQUEST',
                                  }));
                                }}
                                disabled={!landingForm.bookingEnabled}
                              />
                              <span>
                                <span className="block font-medium text-ink">WhatsApp asistido por BarberOS</span>
                                <span className="mt-1 block text-sm text-stone-500">BarberOS reconoce la reserva y te avisa en el panel.</span>
                              </span>
                            </span>
                          </label>
                        </div>

                        {whatsappDestination === 'BUSINESS' ? (
                          <label className="text-sm text-stone-700">
                            <span className="mb-2 block font-medium">Número de WhatsApp del negocio</span>
                            <input
                              className="w-full rounded-2xl border border-stone-300 px-4 py-3"
                              placeholder="Ej: +54 9 291 123 4567"
                              value={landingForm.bookingWhatsapp}
                              onChange={(event) => setLandingForm((current) => ({ ...current, bookingWhatsapp: event.target.value }))}
                            />
                            <span className="mt-2 block text-stone-500">Usá el número con código de país y área. Ejemplo: +54 9 291 123 4567.</span>
                            {landingForm.bookingWhatsapp && !isValidInternationalPhone(landingForm.bookingWhatsapp) ? <span className="mt-2 block text-red-700">Ingresá un WhatsApp válido con código de país. Ejemplo: +54 9 291 123 4567.</span> : null}
                          </label>
                        ) : (
                          <p className="text-sm text-stone-500">BarberOS usará el número asistido configurado para recibir el mensaje inicial y asociarlo con la solicitud.</p>
                        )}
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="md:col-span-2">
              <p className="mb-3 text-sm font-medium text-ink">Secciones visibles</p>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                {[
                  ['showAboutSection', 'Mostrar Acerca Section'],
                  ['showPrices', 'Mostrar precios'],
                  ['showBarbers', 'Mostrar profesionales'],
                  ['showServices', 'Mostrar servicios'],
                  ['showGallery', 'Mostrar galería'],
                  ['showAddress', 'Mostrar dirección'],
                  ['showBookingButton', 'Mostrar botón de reserva'],
                  ['showWhatsappButton', 'Mostrar botón de WhatsApp'],
                ].map(([field, label]) => (
                  <label key={field} className="rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700">
                    <span className="flex items-center gap-3 font-medium text-ink">
                      <input
                        type="checkbox"
                        checked={landingForm[field as keyof Pick<LandingConfigFormState, 'showAboutSection' | 'showPrices' | 'showBarbers' | 'showServices' | 'showGallery' | 'showAddress' | 'showBookingButton' | 'showWhatsappButton'>]}
                        onChange={(event) => setLandingForm((current) => ({ ...current, [field]: event.target.checked }))}
                      />
                      {label}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          </LandingGroup>

          <LandingGroup
            eyebrow="Hero"
            title="Marca principal"
            description="Ordená el bloque superior: URL pública, color, textos y la imagen principal del hero."
          >
            <label className="text-sm text-stone-700">
              <span className="mb-2 block font-medium">Slug público</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingSlug} onChange={(event) => setLandingForm((current) => ({ ...current, landingSlug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }))} required minLength={3} />
              {!landingSlugValidation.ok ? <span className="mt-2 block text-sm text-red-700">{landingSlugValidation.message}</span> : null}
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block font-medium">Color primario</span>
              <input className="h-[50px] w-full rounded-2xl border border-stone-300 px-2 py-2" type="color" value={landingForm.landingPrimaryColor || '#9a5a2b'} onChange={(event) => setLandingForm((current) => ({ ...current, landingPrimaryColor: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700 md:col-span-2">
              <span className="mb-2 block font-medium">Título</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingTitle} onChange={(event) => setLandingForm((current) => ({ ...current, landingTitle: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700 md:col-span-2">
              <span className="mb-2 block font-medium">Subtítulo</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingSubtitle} onChange={(event) => setLandingForm((current) => ({ ...current, landingSubtitle: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700 md:col-span-2">
              <span className="mb-2 flex items-center justify-between font-medium">
                <span>Frase destacada</span>
                <span className="text-xs text-stone-500">{landingForm.landingBannerPhrase.length}/90</span>
              </span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingBannerPhrase} maxLength={90} onChange={(event) => setLandingForm((current) => ({ ...current, landingBannerPhrase: event.target.value }))} />
            </label>
            <div className="md:col-span-2">
              <ImageUploadCard
                title="Imagen principal"
                helperText="JPG, PNG o WEBP. Máximo 2 MB. El recorte se optimiza para un hero horizontal de landing."
                preview={landingForm.landingBannerImageUrl || bannerPreviewUrl ? (
                  <div className="overflow-hidden rounded-[1.5rem] border border-stone-200 bg-stone-100">
                    <img
                      src={bannerPreviewUrl || resolveAssetUrl(landingForm.landingBannerImageUrl) || landingForm.landingBannerImageUrl || undefined}
                      alt={landingForm.landingTitle || 'Imagen principal de la landing'}
                      className="h-72 w-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="grid h-72 place-items-center rounded-[1.5rem] border border-dashed border-stone-300 bg-white text-sm text-stone-500">
                    Subí la imagen principal del hero
                  </div>
                )}
                currentImageUrl={landingForm.landingBannerImageUrl}
                previewUrl={bannerPreviewUrl}
                onImageChange={(file, previewUrl) => {
                  void onUploadBannerImage(file, previewUrl);
                }}
                onRemove={() => {
                  void onRemoveBannerImage();
                }}
                disabled={savingLanding || savingBannerImage}
                aspect={16 / 9}
                cropShape="rect"
                cropTitle="Ajustá la imagen principal"
                cropDescription="Priorizá el plano horizontal que va detrás del título principal. Buscá aire lateral y foco en el look o ambiente."
                fileNameBase="landing-banner"
              />
            </div>
          </LandingGroup>

          <LandingGroup
            eyebrow="Acerca"
            title="Relato comercial"
            description="Editá el bloque narrativo de la landing: bajada principal y las tres tarjetas que refuerzan marca, equipo y turnos."
          >
            <label className="text-sm text-stone-700 md:col-span-2">
              <span className="mb-2 block font-medium">Acerca: encabezado</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingAboutEyebrow} onChange={(event) => setLandingForm((current) => ({ ...current, landingAboutEyebrow: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700 md:col-span-2">
              <span className="mb-2 block font-medium">Acerca: título</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingAboutTitle} onChange={(event) => setLandingForm((current) => ({ ...current, landingAboutTitle: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700 md:col-span-2">
              <span className="mb-2 block font-medium">Acerca</span>
              <textarea className="min-h-[160px] w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingAboutText} onChange={(event) => setLandingForm((current) => ({ ...current, landingAboutText: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block font-medium">Acerca Marca</span>
              <textarea className="min-h-[110px] w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingAboutMarca} onChange={(event) => setLandingForm((current) => ({ ...current, landingAboutMarca: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block font-medium">Acerca Equipo</span>
              <textarea className="min-h-[110px] w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingAboutEquipo} onChange={(event) => setLandingForm((current) => ({ ...current, landingAboutEquipo: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700 md:col-span-2">
              <span className="mb-2 block font-medium">Acerca Turnos</span>
              <textarea className="min-h-[110px] w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingAboutTurnos} onChange={(event) => setLandingForm((current) => ({ ...current, landingAboutTurnos: event.target.value }))} />
            </label>
          </LandingGroup>

          <LandingGroup
            eyebrow="Galería"
            title="Piezas editoriales"
            description="Cargá hasta tres imágenes grandes con título y texto corto para la grilla comercial de la landing."
          >
            <div className="md:col-span-2">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Formato recomendado: fotos verticales o retratos de campaña</p>
              <div className="mt-4 grid gap-4 xl:grid-cols-3">
                {landingForm.galleryItems.map((item, index) => (
                  <div key={`gallery-item-${index}`} className="rounded-[1.5rem] border border-stone-200 bg-white p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-copper">Pieza {index + 1}</p>
                    <div className="mt-4 space-y-3">
                      <ImageUploadCard
                        title="Imagen de campaña"
                        helperText="JPG, PNG o WEBP. Máximo 2 MB. El recorte se optimiza para una pieza editorial vertical."
                        preview={item.imageUrl || galleryPreviewUrls[index] ? (
                          <div className="overflow-hidden rounded-[1.25rem] border border-stone-200 bg-stone-100">
                            <img
                              src={galleryPreviewUrls[index] || resolveAssetUrl(item.imageUrl) || item.imageUrl || undefined}
                              alt={item.title || `Pieza ${index + 1}`}
                              className="h-72 w-full object-cover"
                            />
                          </div>
                        ) : (
                          <div className="grid h-72 place-items-center rounded-[1.25rem] border border-dashed border-stone-300 bg-stone-50 text-sm text-stone-500">
                            Subí una imagen vertical para la galería
                          </div>
                        )}
                        currentImageUrl={item.imageUrl}
                        previewUrl={galleryPreviewUrls[index] || null}
                        onImageChange={(file, previewUrl) => {
                          void onUploadGalleryImage(index, file, previewUrl);
                        }}
                        onRemove={() => {
                          void onRemoveGalleryImage(index);
                        }}
                        disabled={savingLanding || savingGalleryImageIndex === index}
                        aspect={4 / 5}
                        cropShape="rect"
                        cropTitle="Ajustá la pieza editorial"
                        cropDescription="Priorizá el encuadre vertical de la modelo, el peinado o el look. Esta pieza sale grande en la landing pública."
                        fileNameBase={`landing-gallery-${index + 1}`}
                      />
                      <label className="block text-sm text-stone-700">
                        <span className="mb-2 block font-medium">Título</span>
                        <input
                          className="w-full rounded-2xl border border-stone-300 px-4 py-3"
                          value={item.title}
                          maxLength={80}
                          onChange={(event) => setLandingForm((current) => ({
                            ...current,
                            galleryItems: current.galleryItems.map((galleryItem, galleryIndex) => galleryIndex === index ? {
                              ...galleryItem,
                              title: event.target.value,
                            } : galleryItem),
                          }))}
                        />
                      </label>
                      <label className="block text-sm text-stone-700">
                        <span className="mb-2 block font-medium">Texto corto</span>
                        <textarea
                          className="min-h-[110px] w-full rounded-2xl border border-stone-300 px-4 py-3"
                          value={item.subtitle}
                          maxLength={180}
                          onChange={(event) => setLandingForm((current) => ({
                            ...current,
                            galleryItems: current.galleryItems.map((galleryItem, galleryIndex) => galleryIndex === index ? {
                              ...galleryItem,
                              subtitle: event.target.value,
                            } : galleryItem),
                          }))}
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </LandingGroup>

          <LandingGroup
            eyebrow="Contacto"
            title="Datos públicos y redes"
            description="Completá los canales visibles en la landing. El WhatsApp de reservas se define arriba cuando el modo es WhatsApp."
          >
            <label className="text-sm text-stone-700">
              <span className="mb-2 block font-medium">WhatsApp institucional</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingWhatsapp} onChange={(event) => setLandingForm((current) => ({ ...current, landingWhatsapp: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block font-medium">Teléfono público</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingPhone} onChange={(event) => setLandingForm((current) => ({ ...current, landingPhone: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block font-medium">Email público</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingEmail} onChange={(event) => setLandingForm((current) => ({ ...current, landingEmail: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block font-medium">Sitio web</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingWebsite} onChange={(event) => setLandingForm((current) => ({ ...current, landingWebsite: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block font-medium">Instagram</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingInstagram} onChange={(event) => setLandingForm((current) => ({ ...current, landingInstagram: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block font-medium">Facebook</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingFacebook} onChange={(event) => setLandingForm((current) => ({ ...current, landingFacebook: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block font-medium">TikTok</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingTiktok} onChange={(event) => setLandingForm((current) => ({ ...current, landingTiktok: event.target.value }))} />
            </label>
            <div className="hidden md:block" />
            <label className="text-sm text-stone-700 md:col-span-2">
              <span className="mb-2 block font-medium">Dirección</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingAddress} onChange={(event) => setLandingForm((current) => ({ ...current, landingAddress: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block font-medium">Ciudad</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingCity} onChange={(event) => setLandingForm((current) => ({ ...current, landingCity: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block font-medium">Provincia</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={landingForm.landingProvince} onChange={(event) => setLandingForm((current) => ({ ...current, landingProvince: event.target.value }))} />
            </label>
          </LandingGroup>
        </div>

        <div className="mt-6 flex justify-end">
          <button type="submit" disabled={savingLanding || !landingSlugValidation.ok} className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
            {savingLanding ? 'Guardando...' : 'Guardar landing'}
          </button>
        </div>
      </form>
    </div>
  );
}
