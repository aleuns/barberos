import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ProfilePhotoUploader } from '../components/ProfilePhotoUploader';
import { describeApiError, humanizeApiError } from '../lib/humanizeApiError';

type ProfessionalProfile = {
  id: string;
  nombre: string;
  apellido: string;
  email?: string | null;
  telefono?: string | null;
  fotoUrl?: string | null;
  fotoUpdatedAt?: string | null;
  publicRole?: string | null;
  bioShort?: string | null;
  especialidades?: string | null;
  instagramUrl?: string | null;
  facebookUrl?: string | null;
  tiktokUrl?: string | null;
  colorCalendario?: string | null;
  porcentajeComision?: number | null;
  serviceIds?: string[];
};

type SecurityStatus = {
  email: string;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  phone: string | null;
  phoneVerified: boolean;
  phoneVerifiedAt: string | null;
  phoneVerificationRequestedAt: string | null;
  phoneVerificationPending: boolean;
  phoneVerificationStatus: 'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'EXPIRED' | 'BLOCKED';
  phoneVerificationExpiresAt: string | null;
  phoneVerificationCooldownUntil: string | null;
  phoneVerificationAttemptsRemaining: number | null;
  phoneVerificationMaxAttempts: number | null;
};

type ProfileFormState = {
  nombre: string;
  apellido: string;
  email: string;
  telefono: string;
  publicRole: string;
  especialidades: string;
  bioShort: string;
  instagramUrl: string;
  facebookUrl: string;
  tiktokUrl: string;
};

type PasswordFormState = {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
};

const inputClassName = 'mt-2 w-full rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-ink shadow-sm outline-none transition focus:border-copper focus:ring-2 focus:ring-copper/20';
const textAreaClassName = `${inputClassName} min-h-[112px] resize-none`;
const sectionButtonBaseClassName = 'rounded-full px-4 py-2 text-sm font-medium transition';

function toProfileFormState(profile: ProfessionalProfile): ProfileFormState {
  return {
    nombre: profile.nombre ?? '',
    apellido: profile.apellido ?? '',
    email: profile.email ?? '',
    telefono: profile.telefono ?? '',
    publicRole: profile.publicRole ?? '',
    especialidades: profile.especialidades ?? '',
    bioShort: profile.bioShort ?? '',
    instagramUrl: profile.instagramUrl ?? '',
    facebookUrl: profile.facebookUrl ?? '',
    tiktokUrl: profile.tiktokUrl ?? '',
  };
}

function formatDateTime(value?: string | null) {
  if (!value) {
    return null;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed.toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function renderStatusPill(label: string, tone: 'success' | 'warning' | 'neutral') {
  const toneClassName = tone === 'success'
    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
    : tone === 'warning'
      ? 'border-amber-200 bg-amber-50 text-amber-700'
      : 'border-stone-200 bg-stone-100 text-stone-600';

  return <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${toneClassName}`}>{label}</span>;
}

export function ProfessionalProfilePage() {
  const { user, barberias, activeBarberiaId, sucursales, activeSucursalId, effectiveRole } = useAuth();
  const [profile, setProfile] = useState<ProfessionalProfile | null>(null);
  const [security, setSecurity] = useState<SecurityStatus | null>(null);
  const [activeSection, setActiveSection] = useState<'profile' | 'security'>('profile');
  const [profileForm, setProfileForm] = useState<ProfileFormState>({
    nombre: '',
    apellido: '',
    email: '',
    telefono: '',
    publicRole: '',
    especialidades: '',
    bioShort: '',
    instagramUrl: '',
    facebookUrl: '',
    tiktokUrl: '',
  });
  const [passwordForm, setPasswordForm] = useState<PasswordFormState>({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [profileUnavailableMessage, setProfileUnavailableMessage] = useState<string | null>(null);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [securityMessage, setSecurityMessage] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [removingPhoto, setRemovingPhoto] = useState(false);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [sendingEmailVerification, setSendingEmailVerification] = useState(false);
  const [startingPhoneVerification, setStartingPhoneVerification] = useState(false);
  const [confirmingPhoneVerification, setConfirmingPhoneVerification] = useState(false);
  const [resendingPhoneVerification, setResendingPhoneVerification] = useState(false);
  const [phoneVerificationCode, setPhoneVerificationCode] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);

  const activeBarberia = useMemo(() => barberias.find((item) => item.id === activeBarberiaId) ?? null, [activeBarberiaId, barberias]);
  const activeSucursal = useMemo(() => sucursales.find((item) => item.id === activeSucursalId) ?? null, [activeSucursalId, sucursales]);
  const validationPhone = profile?.telefono?.trim() || security?.phone?.trim() || '';

  function syncProfile(nextProfile: ProfessionalProfile) {
    setProfile(nextProfile);
    setProfileForm(toProfileFormState(nextProfile));
    setPhotoPreviewUrl(null);
  }

  function syncSecurity(nextSecurity: SecurityStatus, fallbackPhone?: string | null) {
    setSecurity(nextSecurity);
  }

  function resolvePhoneVerificationStartError(error: unknown) {
    const message = describeApiError(error, { fallback: 'No pudimos iniciar la validación. Intentá nuevamente.' }).message.toLowerCase();

    if (message.includes('móvil válido') || message.includes('formato internacional')) {
      return 'Revisá el teléfono. Usá código de área y número sin espacios innecesarios.';
    }

    if (message.includes('esperá')) {
      return 'Esperá unos segundos antes de pedir otro código.';
    }

    if (message.includes('whatsapp') && (message.includes('deshabilitado') || message.includes('no está disponible') || message.includes('no está operativo'))) {
      return 'WhatsApp está deshabilitado por configuración. No se puede enviar el código todavía.';
    }

    return 'No pudimos iniciar la validación. Intentá nuevamente.';
  }

  function resolvePhoneVerificationResendError(error: unknown) {
    const message = describeApiError(error, { fallback: 'No pudimos reenviar el código de tu móvil.' }).message.toLowerCase();

    if (message.includes('esperá')) {
      return 'Esperá unos segundos antes de pedir otro código.';
    }

    if (message.includes('whatsapp') && (message.includes('deshabilitado') || message.includes('no está disponible') || message.includes('no está operativo'))) {
      return 'WhatsApp está deshabilitado por configuración. No se puede enviar el código todavía.';
    }

    return humanizeApiError(error, { fallback: 'No pudimos reenviar el código de tu móvil.' });
  }

  useEffect(() => {
    let active = true;

    if (effectiveRole !== 'BARBERO' || !activeBarberiaId) {
      setProfile(null);
      setSecurity(null);
      setProfileUnavailableMessage(null);
      setLoading(false);
      return () => {
        active = false;
      };
    }

    setLoading(true);
    setError(null);
    setProfileUnavailableMessage(null);
    setProfileMessage(null);
    setSecurityMessage(null);

    void Promise.allSettled([
      api.get<ProfessionalProfile>('/me/professional-profile'),
      api.get<SecurityStatus>('/auth/security'),
    ])
      .then(([profileResult, securityResult]) => {
        if (!active) {
          return;
        }

        if (profileResult.status === 'fulfilled') {
          syncProfile(profileResult.value.data);
        } else {
          setProfile(null);
          setProfileUnavailableMessage(humanizeApiError(profileResult.reason, { fallback: 'No encontramos un perfil profesional activo para esta barbería.' }));
        }

        if (securityResult.status === 'fulfilled') {
          syncSecurity(securityResult.value.data, profileResult.status === 'fulfilled' ? profileResult.value.data.telefono ?? '' : '');
          return;
        }

        setSecurity(null);
        setError(humanizeApiError(securityResult.reason, { fallback: 'No pudimos cargar la configuración de seguridad de tu cuenta.' }));
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [activeBarberiaId, effectiveRole]);

  async function handleProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setProfileMessage(null);

    try {
      setSavingProfile(true);
      const response = await api.put<ProfessionalProfile>('/me/professional-profile', profileForm);
      syncProfile(response.data);
      setProfileMessage('Guardamos tus datos profesionales para esta barbería.');
    } catch (submitError) {
      setError(humanizeApiError(submitError, { fallback: 'No pudimos guardar tu perfil profesional.' }));
    } finally {
      setSavingProfile(false);
    }
  }

  async function handlePhotoChange(file: File | null, nextPreviewUrl: string | null) {
    if (!file) {
      return;
    }

    setError(null);
    setProfileMessage(null);
    setPhotoPreviewUrl(nextPreviewUrl);

    try {
      setUploadingPhoto(true);
      const formData = new FormData();
      formData.append('file', file);
      const response = await api.post<ProfessionalProfile>('/me/professional-profile/foto', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      syncProfile(response.data);
      setProfileMessage('Actualizamos tu foto profesional.');
    } catch (uploadError) {
      setPhotoPreviewUrl(null);
      setError(humanizeApiError(uploadError, { fallback: 'No pudimos actualizar tu foto profesional.' }));
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handlePhotoRemove() {
    setError(null);
    setProfileMessage(null);

    try {
      setRemovingPhoto(true);
      const response = await api.delete<ProfessionalProfile>('/me/professional-profile/foto');
      syncProfile(response.data);
      setPhotoPreviewUrl(null);
      setProfileMessage('Quitamos tu foto profesional.');
    } catch (removeError) {
      setError(humanizeApiError(removeError, { fallback: 'No pudimos quitar tu foto profesional.' }));
    } finally {
      setRemovingPhoto(false);
    }
  }

  async function handleEmailVerification() {
    setError(null);
    setSecurityMessage(null);

    try {
      setSendingEmailVerification(true);
      const response = await api.post<{ alreadyVerified?: boolean }>('/auth/email-verification/send');
      setSecurityMessage(response.data.alreadyVerified
        ? 'Tu correo ya estaba validado.'
        : 'Te enviamos un correo para validar tu acceso.');
    } catch (verificationError) {
      setError(humanizeApiError(verificationError, { fallback: 'No pudimos enviar la validación de correo.' }));
    } finally {
      setSendingEmailVerification(false);
    }
  }

  async function handlePhoneVerification() {
    if (!validationPhone) {
      setSecurityMessage('Agregá un teléfono profesional antes de iniciar la validación.');
      return;
    }

    setError(null);
    setSecurityMessage(null);

    try {
      setStartingPhoneVerification(true);
      const response = await api.post<{ security: SecurityStatus; deliveryAvailable: boolean; deliveryMessage?: string | null }>('/me/phone-verification/start', {
        phone: validationPhone,
      });
      syncSecurity(response.data.security, validationPhone);
      setPhoneVerificationCode('');
      setSecurityMessage(response.data.deliveryMessage
        ?? (response.data.deliveryAvailable
          ? 'Te enviamos un código por WhatsApp para validar tu móvil.'
          : 'Guardamos tu solicitud, pero no pudimos enviar el código por WhatsApp.'));
    } catch (phoneError) {
      setError(resolvePhoneVerificationStartError(phoneError));
    } finally {
      setStartingPhoneVerification(false);
    }
  }

  async function handlePhoneVerificationConfirm() {
    if (!phoneVerificationCode.trim()) {
      setSecurityMessage('Ingresá el código de verificación que te llegó por WhatsApp.');
      return;
    }

    setError(null);
    setSecurityMessage(null);

    try {
      setConfirmingPhoneVerification(true);
      const response = await api.post<{ security: SecurityStatus; verified: boolean }>('/me/phone-verification/confirm', {
        code: phoneVerificationCode.trim(),
      });
      syncSecurity(response.data.security, validationPhone);
      setPhoneVerificationCode('');
      setSecurityMessage('Validamos tu móvil correctamente.');
    } catch (phoneError) {
      setError(humanizeApiError(phoneError, { fallback: 'No pudimos confirmar el código de tu móvil.' }));
    } finally {
      setConfirmingPhoneVerification(false);
    }
  }

  async function handlePhoneVerificationResend() {
    setError(null);
    setSecurityMessage(null);

    try {
      setResendingPhoneVerification(true);
      const response = await api.post<{ security: SecurityStatus; deliveryAvailable: boolean; deliveryMessage?: string | null }>('/me/phone-verification/resend', {});
      syncSecurity(response.data.security, validationPhone);
      setPhoneVerificationCode('');
      setSecurityMessage(response.data.deliveryMessage
        ?? (response.data.deliveryAvailable
          ? 'Te reenviamos un nuevo código por WhatsApp.'
          : 'Regeneramos el desafío, pero no pudimos enviar el código por WhatsApp.'));
    } catch (phoneError) {
      setError(resolvePhoneVerificationResendError(phoneError));
    } finally {
      setResendingPhoneVerification(false);
    }
  }

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setSecurityMessage('La confirmación de la nueva clave no coincide.');
      return;
    }

    setError(null);
    setSecurityMessage(null);

    try {
      setUpdatingPassword(true);
      const response = await api.post<{ ok: boolean; emailNoticeSent: boolean }>('/auth/password/change', {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setSecurityMessage(response.data.emailNoticeSent
        ? 'Actualizamos tu clave y enviamos un aviso a tu correo de acceso.'
        : 'Actualizamos tu clave. El aviso por correo no estuvo disponible en este momento.');
    } catch (passwordError) {
      setError(humanizeApiError(passwordError, { fallback: 'No pudimos actualizar tu clave.' }));
    } finally {
      setUpdatingPassword(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="overflow-hidden rounded-[2rem] border border-stone-200 bg-white shadow-sm">
        <div className="bg-[radial-gradient(circle_at_top_left,_rgba(169,93,45,0.18),_transparent_45%),linear-gradient(135deg,_#fffaf5_0%,_#ffffff_65%)] p-6 sm:p-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.24em] text-copper">Mi perfil</p>
              <h1 className="mt-2 font-display text-3xl text-ink sm:text-4xl">Tu presencia profesional y tu seguridad</h1>
              <p className="mt-2 max-w-2xl text-sm leading-7 text-stone-600">
                Gestioná tu identidad pública en esta barbería y mantené protegida tu cuenta sin exponer permisos operativos que no te corresponden.
              </p>
            </div>

            <div className="grid gap-3 rounded-[1.75rem] border border-white/80 bg-white/90 p-4 text-sm text-stone-700 shadow-sm sm:grid-cols-2">
              <div>
                <p className="text-[11px] uppercase tracking-[0.18em] text-stone-500">Barbería activa</p>
                <p className="mt-1 font-semibold text-ink">{activeBarberia?.nombre ?? 'Sin barbería activa'}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.18em] text-stone-500">Sucursal activa</p>
                <p className="mt-1 font-semibold text-ink">{activeSucursal?.nombre ?? 'Sin sucursal activa'}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.18em] text-stone-500">Correo de acceso</p>
                <p className="mt-1 font-semibold text-ink">{security?.email ?? user?.email ?? 'Sin datos'}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.18em] text-stone-500">Rol operativo</p>
                <p className="mt-1 font-semibold text-ink">{effectiveRole ?? 'Sin rol activo'}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-stone-200 px-4 py-4 sm:px-8">
          <div className="inline-flex rounded-full border border-stone-200 bg-stone-50 p-1">
            <button
              type="button"
              className={`${sectionButtonBaseClassName} ${activeSection === 'profile' ? 'bg-stone-950 text-white shadow-sm' : 'text-stone-600 hover:text-stone-900'}`}
              onClick={() => setActiveSection('profile')}
            >
              Datos profesionales
            </button>
            <button
              type="button"
              className={`${sectionButtonBaseClassName} ${activeSection === 'security' ? 'bg-stone-950 text-white shadow-sm' : 'text-stone-600 hover:text-stone-900'}`}
              onClick={() => setActiveSection('security')}
            >
              Seguridad
            </button>
          </div>
        </div>
      </div>

      {error ? <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}
      {profileMessage ? <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{profileMessage}</div> : null}
      {securityMessage ? <div className="rounded-2xl border border-copper/20 bg-copper/10 px-4 py-3 text-sm text-ink">{securityMessage}</div> : null}

      {loading ? (
        <div className="grid gap-6 lg:grid-cols-[1.05fr_1.35fr]">
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="h-6 w-32 rounded-full bg-stone-100" />
            <div className="mt-6 h-20 rounded-3xl bg-stone-100" />
            <div className="mt-4 h-16 rounded-3xl bg-stone-100" />
          </div>
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="h-6 w-40 rounded-full bg-stone-100" />
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div className="h-14 rounded-2xl bg-stone-100" />
              <div className="h-14 rounded-2xl bg-stone-100" />
              <div className="h-14 rounded-2xl bg-stone-100" />
              <div className="h-14 rounded-2xl bg-stone-100" />
            </div>
          </div>
        </div>
      ) : !security ? (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-stone-50 px-5 py-6 text-sm text-stone-600">
          No pudimos cargar la seguridad de tu cuenta. Reintentá con la barbería activa correcta o revisá la conectividad antes de volver a ingresar.
        </div>
      ) : activeSection === 'profile' ? profile ? (
        <div className="grid gap-6 lg:grid-cols-[1.05fr_1.35fr]">
          <section className="space-y-6 rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Imagen y visibilidad</p>
              <h2 className="mt-3 font-display text-2xl text-ink">Cómo aparecés en esta barbería</h2>
            </div>

            <div className="rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
              <div className="space-y-3 text-left">
                <p className="font-display text-2xl text-ink">{`${profile.nombre} ${profile.apellido}`.trim()}</p>
                <p className="text-sm text-stone-600">{profile.publicRole?.trim() || 'Sin rol público configurado'}</p>
                {profile.bioShort?.trim() ? <p className="text-sm leading-7 text-stone-600">{profile.bioShort.trim()}</p> : null}
              </div>
            </div>

            <ProfilePhotoUploader
              nombre={profile.nombre}
              apellido={profile.apellido}
              currentPhotoUrl={profile.fotoUrl ?? null}
              previewUrl={photoPreviewUrl}
              onPhotoChange={(file, previewUrl) => {
                void handlePhotoChange(file, previewUrl);
              }}
              onRemove={() => {
                void handlePhotoRemove();
              }}
              disabled={uploadingPhoto || removingPhoto}
              title="Foto profesional"
              helperText={uploadingPhoto ? 'Subiendo foto...' : removingPhoto ? 'Quitando foto...' : 'JPG, PNG o WEBP. Máximo 2 MB. Recorte automático.'}
              fileNameBase="perfil-profesional"
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4">
                <p className="text-[11px] uppercase tracking-[0.18em] text-stone-500">Comisión</p>
                <p className="mt-2 text-lg font-semibold text-ink">{profile.porcentajeComision != null ? `${profile.porcentajeComision}%` : 'No configurada'}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4">
                <p className="text-[11px] uppercase tracking-[0.18em] text-stone-500">Servicios asignados</p>
                <p className="mt-2 text-lg font-semibold text-ink">{profile.serviceIds?.length ?? 0}</p>
              </div>
            </div>
          </section>

          <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Datos profesionales</p>
            <h2 className="mt-3 font-display text-2xl text-ink">Tu perfil visible y de contacto</h2>

            <form className="mt-6 space-y-5" onSubmit={handleProfileSubmit}>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-stone-700">
                  Nombre visible
                  <input
                    className={inputClassName}
                    value={profileForm.nombre}
                    onChange={(event) => setProfileForm((current) => ({ ...current, nombre: event.target.value }))}
                    placeholder="Tu nombre"
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Apellido visible
                  <input
                    className={inputClassName}
                    value={profileForm.apellido}
                    onChange={(event) => setProfileForm((current) => ({ ...current, apellido: event.target.value }))}
                    placeholder="Tu apellido"
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Email profesional
                  <input
                    className={inputClassName}
                    type="email"
                    value={profileForm.email}
                    onChange={(event) => setProfileForm((current) => ({ ...current, email: event.target.value }))}
                    placeholder="contacto@profesional.com"
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Teléfono profesional
                  <input
                    className={inputClassName}
                    value={profileForm.telefono}
                    onChange={(event) => setProfileForm((current) => ({ ...current, telefono: event.target.value }))}
                    placeholder="54911..."
                  />
                </label>
              </div>

              <label className="block text-sm font-medium text-stone-700">
                Rol o especialidad corta
                <input
                  className={inputClassName}
                  value={profileForm.publicRole}
                  onChange={(event) => setProfileForm((current) => ({ ...current, publicRole: event.target.value }))}
                  placeholder="Colorista, barber clásico, especialista en fades..."
                />
              </label>

              <label className="block text-sm font-medium text-stone-700">
                Especialidades
                <textarea
                  className={textAreaClassName}
                  value={profileForm.especialidades}
                  onChange={(event) => setProfileForm((current) => ({ ...current, especialidades: event.target.value }))}
                  placeholder="Contá en qué te especializás, por ejemplo barba, color o fades."
                />
              </label>

              <label className="block text-sm font-medium text-stone-700">
                Bio profesional
                <textarea
                  className={textAreaClassName}
                  value={profileForm.bioShort}
                  onChange={(event) => setProfileForm((current) => ({ ...current, bioShort: event.target.value }))}
                  placeholder="Una presentación breve para tu perfil profesional."
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block text-sm font-medium text-stone-700">
                  Instagram
                  <input
                    className={inputClassName}
                    value={profileForm.instagramUrl}
                    onChange={(event) => setProfileForm((current) => ({ ...current, instagramUrl: event.target.value }))}
                    placeholder="https://instagram.com/..."
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  Facebook
                  <input
                    className={inputClassName}
                    value={profileForm.facebookUrl}
                    onChange={(event) => setProfileForm((current) => ({ ...current, facebookUrl: event.target.value }))}
                    placeholder="https://facebook.com/..."
                  />
                </label>

                <label className="block text-sm font-medium text-stone-700">
                  TikTok
                  <input
                    className={inputClassName}
                    value={profileForm.tiktokUrl}
                    onChange={(event) => setProfileForm((current) => ({ ...current, tiktokUrl: event.target.value }))}
                    placeholder="https://tiktok.com/@..."
                  />
                </label>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="rounded-2xl bg-copper px-5 py-3 text-sm font-semibold text-white transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={savingProfile}
                >
                  {savingProfile ? 'Guardando...' : 'Guardar perfil profesional'}
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-stone-50 px-5 py-6 text-sm text-stone-600">
          {profileUnavailableMessage ?? 'No encontramos un perfil profesional activo para esta barbería. Si el acceso existe pero el vínculo operativo no aparece, hay que revisar el alta del barbero en esta barbería.'}
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
          <section className="space-y-6 rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Correo y móvil</p>
              <h2 className="mt-3 font-display text-2xl text-ink">Validaciones de acceso</h2>
            </div>

            <div className="rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.18em] text-stone-500">Correo de acceso</p>
                  <p className="mt-2 text-base font-semibold text-ink">{security.email}</p>
                  <p className="mt-2 text-sm text-stone-600">
                    {security.emailVerifiedAt ? `Validado el ${formatDateTime(security.emailVerifiedAt)}` : 'Todavía no validaste este correo.'}
                  </p>
                </div>
                <div className="flex flex-col items-start gap-3 sm:items-end">
                  {security.emailVerified ? renderStatusPill('Correo validado', 'success') : renderStatusPill('Pendiente de validación', 'warning')}
                  <button
                    type="button"
                    className="rounded-2xl border border-stone-200 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-300 hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
                    onClick={handleEmailVerification}
                    disabled={sendingEmailVerification || security.emailVerified}
                  >
                    {sendingEmailVerification ? 'Enviando...' : security.emailVerified ? 'Correo validado' : 'Enviar validación por correo'}
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.18em] text-stone-500">Teléfono para validar</p>
                    <p className="mt-2 text-sm text-stone-600">
                      Este teléfono viene de tus datos profesionales y se usa para la validación por WhatsApp.
                    </p>
                  </div>
                  <div>
                    {security.phoneVerified
                      ? renderStatusPill('Móvil validado', 'success')
                      : security.phoneVerificationStatus === 'BLOCKED'
                        ? renderStatusPill('Bloqueado temporalmente', 'warning')
                      : security.phoneVerificationPending
                        ? renderStatusPill('Código pendiente', 'warning')
                        : security.phoneVerificationStatus === 'EXPIRED'
                          ? renderStatusPill('Código vencido', 'warning')
                        : renderStatusPill('Sin validar', 'neutral')}
                  </div>
                </div>

                <div className="rounded-2xl border border-stone-200 bg-white/80 px-4 py-4">
                  <p className="text-[11px] uppercase tracking-[0.18em] text-stone-500">Teléfono para validar</p>
                  <p className="mt-2 text-base font-semibold text-ink">{validationPhone || 'Sin teléfono profesional cargado'}</p>
                </div>

                <p className="text-sm text-stone-600">
                  {security.phoneVerifiedAt
                    ? `Validado el ${formatDateTime(security.phoneVerifiedAt)}.`
                    : security.phoneVerificationPending && security.phoneVerificationExpiresAt
                      ? `Código vigente hasta ${formatDateTime(security.phoneVerificationExpiresAt)}.`
                      : security.phoneVerificationRequestedAt
                        ? `Última solicitud registrada el ${formatDateTime(security.phoneVerificationRequestedAt)}.`
                      : 'Todavía no registraste una solicitud de validación para tu móvil.'}
                </p>

                {security.phoneVerificationPending ? (
                  <>
                    <label className="block text-sm font-medium text-stone-700">
                      Código de verificación
                      <input
                        className={inputClassName}
                        value={phoneVerificationCode}
                        onChange={(event) => setPhoneVerificationCode(event.target.value.replace(/\D+/g, '').slice(0, 6))}
                        placeholder="123456"
                        inputMode="numeric"
                      />
                    </label>

                    <div className="rounded-2xl border border-stone-200 bg-white/70 p-4 text-sm text-stone-600">
                      <p>Intentos restantes: {security.phoneVerificationAttemptsRemaining ?? 'Sin datos'}.</p>
                      <p className="mt-1">Cooldown de reenvío: {security.phoneVerificationCooldownUntil ? formatDateTime(security.phoneVerificationCooldownUntil) : 'Disponible ahora'}.</p>
                    </div>
                  </>
                ) : null}

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    className="rounded-2xl border border-stone-200 px-4 py-3 text-sm font-semibold text-stone-700 transition hover:border-stone-300 hover:bg-white"
                    onClick={() => setActiveSection('profile')}
                  >
                    Editar teléfono
                  </button>

                  <button
                    type="button"
                    className="rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-60"
                    onClick={handlePhoneVerification}
                    disabled={startingPhoneVerification}
                  >
                    {startingPhoneVerification ? 'Enviando código...' : security.phoneVerificationPending ? 'Generar un nuevo desafío' : 'Solicitar validación de móvil'}
                  </button>

                  {security.phoneVerificationPending ? (
                    <button
                      type="button"
                      className="rounded-2xl border border-stone-200 px-4 py-3 text-sm font-semibold text-stone-700 transition hover:border-stone-300 hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
                      onClick={handlePhoneVerificationConfirm}
                      disabled={confirmingPhoneVerification || phoneVerificationCode.trim().length !== 6}
                    >
                      {confirmingPhoneVerification ? 'Confirmando...' : 'Confirmar código'}
                    </button>
                  ) : null}

                  {(security.phoneVerificationPending || security.phoneVerificationStatus === 'EXPIRED') ? (
                    <button
                      type="button"
                      className="rounded-2xl border border-stone-200 px-4 py-3 text-sm font-semibold text-stone-700 transition hover:border-stone-300 hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
                      onClick={handlePhoneVerificationResend}
                      disabled={resendingPhoneVerification}
                    >
                      {resendingPhoneVerification ? 'Reenviando...' : 'Reenviar código'}
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Clave de acceso</p>
            <h2 className="mt-3 font-display text-2xl text-ink">Actualizar tu contraseña</h2>
            <p className="mt-3 text-sm leading-7 text-stone-600">
              Para cambiar la clave te pedimos tu contraseña actual. Cuando el servicio de correo está disponible, además te enviamos un aviso a tu email de acceso.
            </p>

            <form className="mt-6 space-y-5" onSubmit={handlePasswordSubmit}>
              <label className="block text-sm font-medium text-stone-700">
                Clave actual
                <input
                  className={inputClassName}
                  type="password"
                  value={passwordForm.currentPassword}
                  onChange={(event) => setPasswordForm((current) => ({ ...current, currentPassword: event.target.value }))}
                  placeholder="Ingresá tu clave actual"
                />
              </label>

              <label className="block text-sm font-medium text-stone-700">
                Nueva clave
                <input
                  className={inputClassName}
                  type="password"
                  value={passwordForm.newPassword}
                  onChange={(event) => setPasswordForm((current) => ({ ...current, newPassword: event.target.value }))}
                  placeholder="Mínimo 8 caracteres"
                />
              </label>

              <label className="block text-sm font-medium text-stone-700">
                Confirmar nueva clave
                <input
                  className={inputClassName}
                  type="password"
                  value={passwordForm.confirmPassword}
                  onChange={(event) => setPasswordForm((current) => ({ ...current, confirmPassword: event.target.value }))}
                  placeholder="Repetí la nueva clave"
                />
              </label>

              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-600">
                Tu clave nueva debe tener al menos 8 caracteres y ser distinta de la actual.
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="rounded-2xl bg-copper px-5 py-3 text-sm font-semibold text-white transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={updatingPassword}
                >
                  {updatingPassword ? 'Actualizando...' : 'Actualizar clave'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}