import type { TranslateFn } from '../../shared/i18n/i18n';

type SecurityTrustedDeviceRow = {
  id: string;
  deviceLabel?: string | null;
  userAgent?: string | null;
  expiresAt: string;
  createdAt: string;
  lastUsedAt?: string | null;
  revokedAt?: string | null;
};

type SecurityStatus = {
  email: string;
  emailVerified: boolean;
  emailVerifiedAt?: string | null;
  twoFactorEnabled: boolean;
  twoFactorMethod: 'TOTP' | 'EMAIL' | null;
  recoveryCodesRemaining: number;
  trustedDevices: SecurityTrustedDeviceRow[];
};

type UserSecuritySnapshot = {
  email?: string;
  emailVerified?: boolean;
  emailVerifiedAt?: string | null;
} | null;

type TotpSetup = {
  challengeId: string;
  manualEntryKey: string;
  otpauthUrl: string;
  expiresAt: string;
} | null;

type SecuritySettingsProps = {
  t: TranslateFn;
  locale: string;
  user: UserSecuritySnapshot;
  securityStatus: SecurityStatus | null;
  loadingSecurity: boolean;
  sendingVerification: boolean;
  verificationMessage: string | null;
  securityActionLoading: string | null;
  securityMessage: string | null;
  recoveryCodesPreview: string[];
  totpSetup: TotpSetup;
  totpCode: string;
  isSuperadminWithoutTwoFactor: boolean;
  onSendVerificationEmail: () => Promise<void>;
  onDisableTwoFactor: () => Promise<void>;
  onStartTotpSetup: () => Promise<void>;
  onEnableEmailTwoFactor: () => Promise<void>;
  onConfirmTotpSetup: () => Promise<void>;
  onRegenerateRecoveryCodes: () => Promise<void>;
  onRevokeTrustedDevice: (deviceId: string) => Promise<void>;
  onTotpCodeChange: (value: string) => void;
};

function formatDate(value: string | null | undefined, locale: string) {
  if (!value) {
    return null;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed.toLocaleDateString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function SecuritySettings({
  t,
  locale,
  user,
  securityStatus,
  loadingSecurity,
  sendingVerification,
  verificationMessage,
  securityActionLoading,
  securityMessage,
  recoveryCodesPreview,
  totpSetup,
  totpCode,
  isSuperadminWithoutTwoFactor,
  onSendVerificationEmail,
  onDisableTwoFactor,
  onStartTotpSetup,
  onEnableEmailTwoFactor,
  onConfirmTotpSetup,
  onRegenerateRecoveryCodes,
  onRevokeTrustedDevice,
  onTotpCodeChange,
}: SecuritySettingsProps) {
  const emailVerified = securityStatus?.emailVerified ?? user?.emailVerified;
  const emailVerifiedAt = securityStatus?.emailVerifiedAt ?? user?.emailVerifiedAt;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr),320px]">
      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.security.eyebrow')}</p>
        <h2 className="font-display text-3xl text-ink">{t('settingsPage.security.title')}</h2>
        <p className="mt-2 text-sm text-stone-600">{t('settingsPage.security.description')}</p>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.security.emailLabel')}</p>
            <p className="mt-2 text-lg font-semibold text-ink">{securityStatus?.email ?? user?.email ?? t('settingsPage.notAvailable')}</p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.security.statusLabel')}</p>
            <p className={`mt-2 inline-flex rounded-full px-3 py-1 text-sm font-semibold ${emailVerified ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
              {emailVerified ? t('settingsPage.security.verifiedBadge') : t('settingsPage.security.unverifiedBadge')}
            </p>
            {emailVerifiedAt ? <p className="mt-2 text-sm text-stone-600">{t('settingsPage.security.verifiedAtLabel')}: {formatDate(emailVerifiedAt, locale) ?? emailVerifiedAt}</p> : null}
          </div>
        </div>

        <div className="mt-6 rounded-[1.75rem] border border-dashed border-stone-200 bg-stone-50 p-5 text-sm text-stone-700">
          <p className="font-semibold text-ink">{t('settingsPage.security.validationTitle')}</p>
          <p className="mt-2">{emailVerified ? t('settingsPage.security.validationVerifiedDescription') : t('settingsPage.security.validationPendingDescription')}</p>
          {!emailVerified ? (
            <button type="button" disabled={sendingVerification} className="mt-4 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" onClick={() => void onSendVerificationEmail()}>
              {sendingVerification ? t('common.status.saving') : t('settingsPage.security.sendVerificationAction')}
            </button>
          ) : null}
          {verificationMessage ? <p className="mt-3 text-sm text-emerald-700">{verificationMessage}</p> : null}
        </div>

        <div className="mt-6 rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5 text-sm text-stone-700">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-semibold text-ink">Segundo factor</p>
              <p className="mt-2">
                {loadingSecurity
                  ? 'Cargando configuración de seguridad...'
                  : securityStatus?.twoFactorEnabled
                    ? `Activo por ${securityStatus.twoFactorMethod === 'TOTP' ? 'app Authenticator' : 'email'}. Códigos de recuperación disponibles: ${securityStatus.recoveryCodesRemaining}.`
                    : 'Todavía no activaste un segundo factor para este usuario.'}
              </p>
            </div>
            {securityStatus?.twoFactorEnabled ? (
              <button type="button" className="rounded-2xl border border-red-200 px-4 py-3 text-sm font-semibold text-red-700 disabled:opacity-60" disabled={securityActionLoading === 'disable'} onClick={() => void onDisableTwoFactor()}>
                {securityActionLoading === 'disable' ? t('common.status.saving') : 'Desactivar 2FA'}
              </button>
            ) : null}
          </div>

          <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            <p className="font-semibold">Aviso operativo</p>
            <p className="mt-2">La obligatoriedad de 2FA para usuarios Superadmin todavía no está forzada automáticamente por política en el login.</p>
            <p className="mt-1">Hasta aplicar esa validación, la recomendación operativa es usar Authenticator en toda cuenta Superadmin y tratar email sólo como fallback.</p>
          </div>

          {isSuperadminWithoutTwoFactor ? (
            <div className="mt-4 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">
              <p className="font-semibold">Pendiente crítico para este usuario</p>
              <p className="mt-2">Tu cuenta es Superadmin y todavía no tiene 2FA activo. La base soporta 2FA, pero la exigencia obligatoria por rol aún no quedó validada en el acceso.</p>
              <p className="mt-1">Activá Authenticator antes de seguir operando con privilegios de sistema.</p>
            </div>
          ) : null}

          {!securityStatus?.twoFactorEnabled ? (
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" disabled={securityActionLoading === 'totp:start'} onClick={() => void onStartTotpSetup()}>
                {securityActionLoading === 'totp:start' ? t('common.status.saving') : 'Activar con Authenticator'}
              </button>
              <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:opacity-60" disabled={securityActionLoading === 'email:enable' || !emailVerified} onClick={() => void onEnableEmailTwoFactor()}>
                {securityActionLoading === 'email:enable' ? t('common.status.saving') : 'Activar con email'}
              </button>
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:opacity-60" disabled={securityActionLoading === 'recovery:regenerate'} onClick={() => void onRegenerateRecoveryCodes()}>
                {securityActionLoading === 'recovery:regenerate' ? t('common.status.saving') : 'Regenerar recovery codes'}
              </button>
            </div>
          )}

          {totpSetup ? (
            <div className="mt-5 rounded-2xl border border-stone-200 bg-white p-4">
              <p className="font-semibold text-ink">Configurar app Authenticator</p>
              <p className="mt-2 text-sm text-stone-600">Usá la clave manual o el link `otpauth` en tu app. Luego ingresá el código actual para confirmar.</p>
              <p className="mt-3 rounded-xl bg-stone-100 px-3 py-2 font-mono text-sm text-stone-800 break-all">{totpSetup.manualEntryKey}</p>
              <p className="mt-2 text-xs text-stone-500 break-all">{totpSetup.otpauthUrl}</p>
              <div className="mt-4 flex flex-col gap-3 md:flex-row">
                <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={totpCode} onChange={(event) => onTotpCodeChange(event.target.value)} placeholder="Código de 6 dígitos" />
                <button type="button" className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" disabled={securityActionLoading === 'totp:confirm'} onClick={() => void onConfirmTotpSetup()}>
                  {securityActionLoading === 'totp:confirm' ? t('common.status.saving') : 'Confirmar Authenticator'}
                </button>
              </div>
            </div>
          ) : null}

          {securityMessage ? <p className="mt-4 text-sm text-emerald-700">{securityMessage}</p> : null}
          {recoveryCodesPreview.length > 0 ? (
            <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <p className="font-semibold text-amber-900">Guardá estos códigos de recuperación</p>
              <p className="mt-2 text-sm text-amber-900/80">Cada código sirve una sola vez. Copialos ahora; esta vista puede desaparecer al refrescar.</p>
              <div className="mt-3 grid gap-2 md:grid-cols-2">
                {recoveryCodesPreview.map((code) => <p key={code} className="rounded-xl bg-white px-3 py-2 font-mono text-sm text-stone-800">{code}</p>)}
              </div>
            </div>
          ) : null}
        </div>

        <div className="mt-6 rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5 text-sm text-stone-700">
          <p className="font-semibold text-ink">Equipos confiables</p>
          <p className="mt-2">Si marcás “recordar este equipo” en el login, el sistema puede omitir el segundo factor por 30 días en ese navegador.</p>
          <div className="mt-4 space-y-3">
            {securityStatus?.trustedDevices?.length ? securityStatus.trustedDevices.map((device) => (
              <div key={device.id} className="rounded-2xl border border-stone-200 bg-white px-4 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-ink">{device.deviceLabel || 'Equipo sin nombre'}</p>
                    <p className="mt-1 text-xs text-stone-500">{device.userAgent || 'User-Agent no disponible'}</p>
                    <p className="mt-1 text-xs text-stone-500">Último uso: {formatDate(device.lastUsedAt ?? device.createdAt, locale) ?? device.lastUsedAt ?? device.createdAt}</p>
                    <p className="mt-1 text-xs text-stone-500">Vence: {formatDate(device.expiresAt, locale) ?? device.expiresAt}</p>
                  </div>
                  <button type="button" className="rounded-2xl border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 disabled:opacity-60" disabled={securityActionLoading === `device:${device.id}`} onClick={() => void onRevokeTrustedDevice(device.id)}>
                    {securityActionLoading === `device:${device.id}` ? t('common.status.saving') : 'Revocar'}
                  </button>
                </div>
              </div>
            )) : <p className="text-sm text-stone-500">Todavía no hay equipos confiables registrados.</p>}
          </div>
        </div>
      </div>

      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.security.nextStepEyebrow')}</p>
        <h2 className="font-display text-2xl text-ink">{t('settingsPage.security.nextStepTitle')}</h2>
        <p className="mt-3 text-sm text-stone-600">La base ya queda lista para exigir 2FA obligatorio por rol, revocar sesiones sensibles y sumar políticas por cuenta. Esa validación obligatoria para Superadmin sigue pendiente de enforcement en login. Email sirve como fallback; Authenticator es la opción recomendada para Superadmin.</p>
      </div>
    </div>
  );
}
