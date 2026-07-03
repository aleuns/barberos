import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { landingAssistantPlatformConfigSchema, type LandingAssistantPlatformConfig } from '@barberos/shared';
import { api, resolveAssetUrl } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { SystemPageHeader, SystemSectionNav } from './SystemShared';

type LandingAssistantConfigResponse = {
  config: LandingAssistantPlatformConfig;
};

type SaveStatus = {
  tone: 'success' | 'error' | 'warning';
  message: string;
} | null;

type LandingAssistantAssetUploadResponse = {
  imageUrl?: string | null;
};

const defaultLandingAssistantConfig = landingAssistantPlatformConfigSchema.parse({});

const assetFields: Array<{
  key: keyof LandingAssistantPlatformConfig['assets'];
  label: string;
  fallbackLabel: string;
}> = [
  { key: 'GREETING', label: 'Neutral / Saludo', fallbackLabel: 'Sin GIF de saludo configurado' },
  { key: 'RESTING', label: 'Reposo', fallbackLabel: 'Sin GIF de reposo configurado' },
  { key: 'WAITING', label: 'Esperando', fallbackLabel: 'Sin GIF de espera configurado' },
  { key: 'ALERT', label: 'Alerta', fallbackLabel: 'Sin GIF de alerta configurado' },
  { key: 'RESPONDING', label: 'Contestando', fallbackLabel: 'Sin GIF de respuesta configurado' },
  { key: 'SCARED', label: 'No entendido', fallbackLabel: 'Sin GIF de no entendido configurado' },
  { key: 'PROBLEM', label: 'Problema técnico', fallbackLabel: 'Sin GIF de problema configurado' },
  { key: 'SUCCESS', label: 'Logro', fallbackLabel: 'Sin GIF de logro configurado' },
];

const suggestedOptions = [
  'Reservar turno',
  'Ver servicios y precios',
  'Cambiar o cancelar turno',
  'Consultar horarios',
  'Hablar con el salón',
];

const acceptedAssetTypes = ['image/gif', 'image/webp', 'image/png', 'image/jpeg'];
const acceptedAssetTypesLabel = 'GIF, WEBP, PNG o JPG';
const maxAssetFileSize = Math.floor(3.2 * 1024 * 1024);
const assistantAssetSurfaceColor = '#ecebe7';

function cloneConfig(config: LandingAssistantPlatformConfig): LandingAssistantPlatformConfig {
  return {
    ...config,
    assets: { ...config.assets },
    defaultPrimaryOptions: [...config.defaultPrimaryOptions],
  };
}

function normalizeForSave(config: LandingAssistantPlatformConfig): LandingAssistantPlatformConfig {
  return {
    ...config,
    assistantName: config.assistantName.trim(),
    welcomeMessage: config.welcomeMessage.trim(),
    collapsedTooltip: config.collapsedTooltip.trim(),
    defaultPrimaryOptions: config.defaultPrimaryOptions.map((item) => item.trim()).filter(Boolean),
    assets: Object.fromEntries(
      Object.entries(config.assets).map(([key, value]) => [key, value?.trim() || null]),
    ) as LandingAssistantPlatformConfig['assets'],
  };
}

function isProbablyValidUrl(value: string | null | undefined) {
  if (!value?.trim()) {
    return true;
  }

  if (value.trim().startsWith('/uploads/')) {
    return true;
  }

  try {
    const candidate = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(value.trim()) ? value.trim() : `https://${value.trim()}`;
    new URL(candidate);
    return true;
  } catch {
    return false;
  }
}

function statusToneClass(tone: NonNullable<SaveStatus>['tone']) {
  switch (tone) {
    case 'success':
      return 'border-emerald-200 bg-emerald-50 text-emerald-900';
    case 'warning':
      return 'border-amber-200 bg-amber-50 text-amber-900';
    default:
      return 'border-rose-200 bg-rose-50 text-rose-900';
  }
}

export function SystemLandingAssistantPage() {
  const fileInputRefs = useRef<Partial<Record<keyof LandingAssistantPlatformConfig['assets'], HTMLInputElement | null>>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [assetBusyKey, setAssetBusyKey] = useState<keyof LandingAssistantPlatformConfig['assets'] | null>(null);
  const [assetBusyAction, setAssetBusyAction] = useState<'upload' | 'remove' | null>(null);
  const [assetErrors, setAssetErrors] = useState<Partial<Record<keyof LandingAssistantPlatformConfig['assets'], string>>>({});
  const [status, setStatus] = useState<SaveStatus>(null);
  const [loadedConfig, setLoadedConfig] = useState<LandingAssistantPlatformConfig | null>(null);
  const [draft, setDraft] = useState<LandingAssistantPlatformConfig>(cloneConfig(defaultLandingAssistantConfig));

  const invalidAssetFields = useMemo(
    () => assetFields.filter((field) => !isProbablyValidUrl(draft.assets[field.key])).map((field) => field.key),
    [draft.assets],
  );
  const hasUnsavedChanges = loadedConfig ? JSON.stringify(normalizeForSave(draft)) !== JSON.stringify(normalizeForSave(loadedConfig)) : false;
  const canRestoreDefaults = JSON.stringify(normalizeForSave(draft)) !== JSON.stringify(normalizeForSave(defaultLandingAssistantConfig));

  async function load() {
    setLoading(true);
    try {
      const response = await api.get<LandingAssistantConfigResponse>('/system/landing-assistant');
      const nextConfig = cloneConfig(landingAssistantPlatformConfigSchema.parse(response.data.config ?? {}));
      setLoadedConfig(nextConfig);
      setDraft(cloneConfig(nextConfig));
      setStatus(null);
    } catch (error: any) {
      setStatus({
        tone: 'error',
        message: error?.response?.data?.message ?? 'No pudimos cargar la configuración global del Asistente de landing.',
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function resetToLoaded() {
    if (!loadedConfig) {
      return;
    }

    setDraft(cloneConfig(loadedConfig));
    setStatus(null);
  }

  function restoreDefaults() {
    setDraft(cloneConfig(defaultLandingAssistantConfig));
    setStatus({
      tone: 'warning',
      message: 'Se cargaron los valores por defecto en el borrador. Guardá para aplicarlos globalmente.',
    });
  }

  function setAssetValue(key: keyof LandingAssistantPlatformConfig['assets'], value: string) {
    setAssetErrors((current) => ({ ...current, [key]: '' }));
    setDraft((current) => ({
      ...current,
      assets: {
        ...current.assets,
        [key]: value,
      },
    }));
  }

  function applyPersistedAssetValue(key: keyof LandingAssistantPlatformConfig['assets'], value: string | null) {
    setLoadedConfig((current) => current ? {
      ...current,
      assets: {
        ...current.assets,
        [key]: value,
      },
    } : current);
    setDraft((current) => ({
      ...current,
      assets: {
        ...current.assets,
        [key]: value,
      },
    }));
  }

  async function handleAssetUpload(key: keyof LandingAssistantPlatformConfig['assets'], file: File | null) {
    if (!file) {
      return;
    }

    if (!acceptedAssetTypes.includes(file.type)) {
      setAssetErrors((current) => ({ ...current, [key]: `Formato no soportado. Usá ${acceptedAssetTypesLabel}.` }));
      return;
    }

    if (file.size > maxAssetFileSize) {
      setAssetErrors((current) => ({ ...current, [key]: 'El asset debe pesar menos de 3.2 MB.' }));
      return;
    }

    try {
      setStatus(null);
      setAssetErrors((current) => ({ ...current, [key]: '' }));
      setAssetBusyKey(key);
      setAssetBusyAction('upload');
      const formData = new FormData();
      formData.append('photo', file);
      const response = await api.post<LandingAssistantAssetUploadResponse>(`/system/landing-assistant/assets/${key}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      applyPersistedAssetValue(key, response.data.imageUrl ?? null);
      setStatus({ tone: 'success', message: `Asset ${key} actualizado.` });
    } catch (error) {
      setAssetErrors((current) => ({ ...current, [key]: humanizeApiError(error, { fallback: `No pudimos subir el asset ${key}.` }) }));
    } finally {
      setAssetBusyKey(null);
      setAssetBusyAction(null);
    }
  }

  async function handleAssetRemove(key: keyof LandingAssistantPlatformConfig['assets']) {
    try {
      setStatus(null);
      setAssetErrors((current) => ({ ...current, [key]: '' }));
      setAssetBusyKey(key);
      setAssetBusyAction('remove');
      await api.delete(`/system/landing-assistant/assets/${key}`);
      applyPersistedAssetValue(key, null);
      setStatus({ tone: 'success', message: `Asset ${key} quitado. La landing usará el fallback visual.` });
    } catch (error) {
      setAssetErrors((current) => ({ ...current, [key]: humanizeApiError(error, { fallback: `No pudimos quitar el asset ${key}.` }) }));
    } finally {
      setAssetBusyKey(null);
      setAssetBusyAction(null);
    }
  }

  function handleAssetInputChange(key: keyof LandingAssistantPlatformConfig['assets'], event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    void handleAssetUpload(key, file);
  }

  function setOptionValue(index: number, value: string) {
    setDraft((current) => ({
      ...current,
      defaultPrimaryOptions: current.defaultPrimaryOptions.map((item, itemIndex) => itemIndex === index ? value : item),
    }));
  }

  function addOption() {
    setDraft((current) => ({
      ...current,
      defaultPrimaryOptions: [...current.defaultPrimaryOptions, ''],
    }));
  }

  function removeOption(index: number) {
    setDraft((current) => ({
      ...current,
      defaultPrimaryOptions: current.defaultPrimaryOptions.filter((_, itemIndex) => itemIndex !== index),
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus(null);

    const normalized = normalizeForSave(draft);
    if (normalized.assistantEnabledGlobally && !normalized.assistantName) {
      setStatus({ tone: 'error', message: 'Indicá el nombre del asistente antes de habilitarlo globalmente.' });
      return;
    }

    if (normalized.assistantEnabledGlobally && !normalized.welcomeMessage) {
      setStatus({ tone: 'error', message: 'Indicá el mensaje inicial antes de habilitarlo globalmente.' });
      return;
    }

    setSaving(true);
    try {
      const response = await api.put<LandingAssistantConfigResponse>('/system/landing-assistant', normalized);
      const nextConfig = cloneConfig(landingAssistantPlatformConfigSchema.parse(response.data.config ?? {}));
      setLoadedConfig(nextConfig);
      setDraft(cloneConfig(nextConfig));
      setStatus({ tone: 'success', message: 'Configuración global del Asistente de landing guardada.' });
    } catch (error: any) {
      setStatus({
        tone: 'error',
        message: error?.response?.data?.message ?? 'No pudimos guardar la configuración global del Asistente de landing.',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6" data-testid="system-landing-assistant-page">
      <SystemPageHeader
        title="Asistente de landing"
        description="Configuración global de la mascota/asistente que aparece en las landings públicas. Aplica a todas las barberías; cada Owner sólo decide si lo habilita o no."
      />
      <SystemSectionNav section="configuration" />

      {status ? <div className={`rounded-2xl border p-4 text-sm ${statusToneClass(status.tone)}`}>{status.message}</div> : null}
      {loading ? <div className="rounded-2xl border border-stone-200 bg-white p-5 text-sm text-stone-500 shadow-sm">Cargando configuración global del Asistente de landing...</div> : null}

      {!loading ? (
        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-6">
          <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Estado global</p>
                <h2 className="mt-1 text-2xl font-semibold text-ink">Base global del asistente</h2>
                <p className="mt-2 max-w-3xl text-sm leading-7 text-stone-600">Definí el nombre, copy base y disponibilidad global del asistente para todas las barberías.</p>
              </div>
            </div>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <label className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-700 md:col-span-2">
                <span className="flex items-start gap-3 font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={draft.assistantEnabledGlobally}
                    onChange={(event) => setDraft((current) => ({ ...current, assistantEnabledGlobally: event.target.checked }))}
                  />
                  <span>
                    <span className="block font-medium text-ink">Habilitar globalmente el Asistente de landing</span>
                    <span className="mt-1 block text-sm text-stone-500">Si está deshabilitado globalmente, ninguna barbería podrá mostrar el widget aunque lo active en su landing.</span>
                  </span>
                </span>
              </label>

              <label className="text-sm text-stone-700">
                <span className="mb-2 block font-medium">Nombre del asistente</span>
                <input
                  className="w-full rounded-2xl border border-stone-300 px-4 py-3"
                  value={draft.assistantName}
                  onChange={(event) => setDraft((current) => ({ ...current, assistantName: event.target.value }))}
                  placeholder="Asistente del salón"
                />
              </label>

              <label className="text-sm text-stone-700">
                <span className="mb-2 block font-medium">Tooltip colapsado</span>
                <input
                  className="w-full rounded-2xl border border-stone-300 px-4 py-3"
                  value={draft.collapsedTooltip}
                  onChange={(event) => setDraft((current) => ({ ...current, collapsedTooltip: event.target.value }))}
                  placeholder="¿Necesitás ayuda?"
                />
              </label>

              <label className="text-sm text-stone-700 md:col-span-2">
                <span className="mb-2 block font-medium">Mensaje inicial</span>
                <textarea
                  className="min-h-[120px] w-full rounded-2xl border border-stone-300 px-4 py-3"
                  value={draft.welcomeMessage}
                  onChange={(event) => setDraft((current) => ({ ...current, welcomeMessage: event.target.value }))}
                  placeholder="Hola. Soy el asistente del salón. ¿En qué te puedo ayudar hoy?"
                />
              </label>
            </div>
          </section>

          <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Handoff a humano</p>
            <h2 className="mt-1 text-2xl font-semibold text-ink">Derivación al Centro de Conversaciones</h2>
            <p className="mt-2 max-w-3xl text-sm leading-7 text-stone-600">Si el cliente pide hablar con el salón, el asistente puede derivar la conversación al Centro de Conversaciones.</p>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <label className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-700">
                <span className="flex items-start gap-3 font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={draft.handoffEnabledByDefault}
                    onChange={(event) => setDraft((current) => ({ ...current, handoffEnabledByDefault: event.target.checked }))}
                  />
                  <span>
                    <span className="block font-medium text-ink">Habilitar handoff a humano por defecto</span>
                    <span className="mt-1 block text-sm text-stone-500">Permite que el bot derive a una conversación humana cuando el visitante lo pida.</span>
                  </span>
                </span>
              </label>
              <label className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-700">
                <span className="flex items-start gap-3 font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={draft.askPhoneBeforeHandoff}
                    onChange={(event) => setDraft((current) => ({ ...current, askPhoneBeforeHandoff: event.target.checked }))}
                  />
                  <span>
                    <span className="block font-medium text-ink">Pedir teléfono antes de derivar</span>
                    <span className="mt-1 block text-sm text-stone-500">Recomendado para que el salón reciba un dato reutilizable al tomar la conversación.</span>
                  </span>
                </span>
              </label>
            </div>
          </section>

          <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">GIFs / estados visuales</p>
            <h2 className="mt-1 text-2xl font-semibold text-ink">Assets globales</h2>
            <p className="mt-2 max-w-3xl text-sm leading-7 text-stone-600">Cada estado visual se define una sola vez a nivel plataforma. Subí el archivo y la URL pública se guarda sola. Si falta un asset, la landing usa el fallback visual de la UI.</p>
            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              {assetFields.map((field) => {
                const value = draft.assets[field.key] ?? '';
                const previewUrl = isProbablyValidUrl(value) ? resolveAssetUrl(value) : null;
                const hasInvalidUrl = invalidAssetFields.includes(field.key);
                const isBusy = assetBusyKey === field.key;
                const hasAsset = Boolean(value.trim());
                const assetError = assetErrors[field.key];

                return (
                  <article key={field.key} className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-ink">{field.label}</p>
                        <p className="mt-1 text-xs text-stone-500">Estado {field.key}</p>
                      </div>
                      <div className="h-20 w-20 overflow-hidden rounded-2xl border border-stone-200" style={{ backgroundColor: assistantAssetSurfaceColor }}>
                        {previewUrl ? (
                          <img src={previewUrl || undefined} alt={field.label} className="h-full w-full object-contain p-1" />
                        ) : (
                          <div className="grid h-full w-full place-items-center px-2 text-center text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-400">Fallback</div>
                        )}
                      </div>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRefs.current[field.key]?.click()}
                        disabled={saving || isBusy}
                        className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isBusy && assetBusyAction === 'upload' ? 'Subiendo...' : 'Subir'}
                      </button>
                      {hasAsset ? (
                        <button
                          type="button"
                          onClick={() => void handleAssetRemove(field.key)}
                          disabled={saving || isBusy}
                          className="rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {isBusy && assetBusyAction === 'remove' ? 'Quitando...' : 'Quitar'}
                        </button>
                      ) : null}
                    </div>
                    <input
                      ref={(element) => {
                        fileInputRefs.current[field.key] = element;
                      }}
                      className="sr-only"
                      type="file"
                      accept={acceptedAssetTypes.join(',')}
                      aria-label={`Subir asset ${field.label}`}
                      onChange={(event) => handleAssetInputChange(field.key, event)}
                    />
                    <p className="mt-3 text-xs text-stone-500">{hasAsset ? 'Asset global activo.' : field.fallbackLabel} {acceptedAssetTypesLabel}. Máximo 3.2 MB.</p>
                    {value ? <p className="mt-2 break-all text-[11px] text-stone-400">URL actual: {value}</p> : null}
                    <details className="mt-3 rounded-2xl border border-stone-200 bg-white p-3">
                      <summary className="cursor-pointer text-xs font-semibold uppercase tracking-[0.14em] text-stone-500">Modo avanzado: URL manual</summary>
                      <label className="mt-3 block text-sm text-stone-700">
                        <span className="mb-2 block font-medium">URL del GIF / asset</span>
                        <input
                          className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3"
                          value={value}
                          onChange={(event) => setAssetValue(field.key, event.target.value)}
                          placeholder="https://... o /uploads/..."
                        />
                      </label>
                    </details>
                    {hasInvalidUrl ? <p className="mt-2 text-xs text-amber-700">La URL parece inválida. El backend sólo acepta URLs reales o rutas locales de uploads.</p> : null}
                    {assetError ? <p className="mt-2 text-xs text-rose-700">{assetError}</p> : null}
                  </article>
                );
              })}
            </div>
          </section>

          <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Opciones iniciales del bot</p>
                <h2 className="mt-1 text-2xl font-semibold text-ink">Primary options</h2>
                <p className="mt-2 max-w-3xl text-sm leading-7 text-stone-600">Editá las opciones rápidas que aparecen al iniciar la conversación. Se guardan como lista global para todas las landings.</p>
              </div>
              <button
                type="button"
                onClick={() => setDraft((current) => ({ ...current, defaultPrimaryOptions: [...suggestedOptions] }))}
                className="rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-100"
              >
                Usar sugeridas
              </button>
            </div>
            <div className="mt-6 space-y-3">
              {draft.defaultPrimaryOptions.map((item, index) => (
                <div key={`${index}-${item}`} className="flex gap-3">
                  <input
                    className="w-full rounded-2xl border border-stone-300 px-4 py-3 text-sm"
                    value={item}
                    onChange={(event) => setOptionValue(index, event.target.value)}
                    placeholder={`Opción ${index + 1}`}
                  />
                  <button
                    type="button"
                    onClick={() => removeOption(index)}
                    className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 transition hover:bg-stone-100"
                    aria-label={`Eliminar opción ${index + 1}`}
                  >
                    Quitar
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={addOption}
                disabled={draft.defaultPrimaryOptions.length >= 8}
                className="rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Agregar opción
              </button>
              <p className="self-center text-xs text-stone-500">Hasta 8 opciones. Las vacías se descartan al guardar.</p>
            </div>
          </section>

          <div className="flex flex-wrap justify-end gap-3">
            <button
              type="button"
              onClick={restoreDefaults}
              disabled={saving || !canRestoreDefaults}
              className="rounded-2xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-700 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Restaurar valores por defecto
            </button>
            <button
              type="button"
              onClick={resetToLoaded}
              disabled={saving || !hasUnsavedChanges}
              className="rounded-2xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-700 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Cancelar cambios
            </button>
            <button
              type="submit"
              disabled={saving || !hasUnsavedChanges}
              className="rounded-2xl bg-stone-950 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? 'Guardando...' : 'Guardar'}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
