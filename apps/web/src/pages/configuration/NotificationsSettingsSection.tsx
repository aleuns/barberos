import { BellRing, SlidersHorizontal, Volume2 } from 'lucide-react';
import type { NotificationPreferenceAreaKey, NotificationSeverity } from '@barberos/shared';
import { useNotifications } from '../../lib/notifications';

const areaOptions: Array<{ key: NotificationPreferenceAreaKey; label: string; description: string }> = [
  { key: 'appointments', label: 'Solicitudes de turno', description: 'Solicitudes manuales y confirmaciones pendientes.' },
  { key: 'payments', label: 'Pagos y planes', description: 'Cobros, pagos rechazados y eventos de facturacion.' },
  { key: 'subscriptions', label: 'Suscripciones', description: 'Renovaciones en riesgo, limites y estado de cuenta.' },
  { key: 'referrals', label: 'Referidos', description: 'Conversiones, recompensas y eventos globales del programa de referidos.' },
  { key: 'system', label: 'Alertas del sistema', description: 'Eventos tecnicos relevantes para operacion o soporte.' },
  { key: 'security', label: 'Seguridad', description: 'Eventos sensibles de acceso o configuracion.' },
  { key: 'inventory', label: 'Inventario', description: 'Stock bajo y alertas operativas de productos.' },
  { key: 'sales', label: 'Ventas', description: 'Novedades comerciales e incidencias de facturacion.' },
  { key: 'general', label: 'General', description: 'Mensajes informativos no clasificados en otra area.' },
];

const severityOptions: Array<{ key: NotificationSeverity; label: string; allowNull?: boolean }> = [
  { key: 'success', label: 'Exito' },
  { key: 'info', label: 'Informacion' },
  { key: 'warning', label: 'Advertencia' },
  { key: 'error', label: 'Error' },
  { key: 'critical', label: 'Critica', allowNull: true },
  { key: 'action_required', label: 'Accion requerida', allowNull: true },
];

function msToSeconds(value: number | null) {
  if (value == null) {
    return '';
  }

  return String(Math.round(value / 1000));
}

export function NotificationsSettingsSection() {
  const { preferences, updatePreferences } = useNotifications();

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr),minmax(0,0.85fr)]">
      <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="mt-1 inline-flex rounded-2xl bg-stone-100 p-3 text-stone-700">
            <BellRing size={18} aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm uppercase tracking-[0.18em] text-copper">Notificaciones in-app</p>
            <h2 className="font-display text-3xl text-ink">Sonido, autocierre y severidad</h2>
            <p className="mt-2 text-sm text-stone-600">
              Ajusta como se muestran los toasts dentro de la app. Las notificaciones persistidas siguen existiendo en la bandeja y en los badges aunque un toast no se muestre.
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <label className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-700">
            <span className="flex items-center justify-between gap-3">
              <span>
                <span className="block font-semibold text-ink">Sonido habilitado</span>
                <span className="mt-1 block text-xs text-stone-500">Usa el chime corto generado con Web Audio API.</span>
              </span>
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-stone-300 text-copper focus:ring-copper"
                checked={preferences.soundEnabled}
                onChange={(event) => updatePreferences({ soundEnabled: event.target.checked })}
              />
            </span>
          </label>

          <label className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-700">
            <span className="flex items-center justify-between gap-3">
              <span>
                <span className="block font-semibold text-ink">Autocierre habilitado</span>
                <span className="mt-1 block text-xs text-stone-500">Permite cerrar toasts automaticamente segun severidad.</span>
              </span>
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-stone-300 text-copper focus:ring-copper"
                checked={preferences.autoDismissEnabled}
                onChange={(event) => updatePreferences({ autoDismissEnabled: event.target.checked })}
              />
            </span>
          </label>

          <label className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-700">
            <span className="block font-semibold text-ink">Duracion general por defecto</span>
            <span className="mt-1 block text-xs text-stone-500">Se usa como respaldo para severidades no persistentes.</span>
            <div className="mt-3 flex items-center gap-3">
              <input
                type="number"
                min={1}
                max={60}
                step={1}
                disabled={!preferences.autoDismissEnabled}
                className="w-28 rounded-2xl border border-stone-300 bg-white px-3 py-2 text-sm disabled:bg-stone-100"
                value={Math.round(preferences.defaultToastDurationMs / 1000)}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (!Number.isFinite(value) || value <= 0) {
                    return;
                  }
                  updatePreferences({ defaultToastDurationMs: value * 1000 });
                }}
              />
              <span className="text-xs uppercase tracking-[0.18em] text-stone-500">segundos</span>
            </div>
          </label>

          <label className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-700">
            <span className="block font-semibold text-ink">Toasts visibles simultaneos</span>
            <span className="mt-1 block text-xs text-stone-500">Limita stacking y deja el resto en bandeja y badge.</span>
            <div className="mt-3 flex items-center gap-3">
              <input
                type="number"
                min={1}
                max={10}
                step={1}
                className="w-28 rounded-2xl border border-stone-300 bg-white px-3 py-2 text-sm"
                value={preferences.maxVisibleToasts}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (!Number.isFinite(value) || value < 1) {
                    return;
                  }
                  updatePreferences({ maxVisibleToasts: Math.min(10, value) });
                }}
              />
              <span className="text-xs uppercase tracking-[0.18em] text-stone-500">maximo</span>
            </div>
          </label>
        </div>

        <label className="mt-4 flex items-start justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-4 text-sm text-red-950">
          <span>
            <span className="block font-semibold">Mantener criticas hasta cierre manual</span>
            <span className="mt-1 block text-xs text-red-900/80">
              Recomendado para eventos graves orientados a Administrator o soporte. Si se desactiva, las criticas usan timeout alto.
            </span>
          </span>
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 rounded border-red-300 text-red-700 focus:ring-red-600"
            checked={preferences.keepCriticalUntilManualClose}
            onChange={(event) => updatePreferences({ keepCriticalUntilManualClose: event.target.checked })}
          />
        </label>

        <div className="mt-6 rounded-3xl border border-stone-200 bg-stone-50 p-5">
          <div className="flex items-start gap-3">
            <span className="inline-flex rounded-2xl bg-white p-3 text-stone-700 shadow-sm">
              <SlidersHorizontal size={18} aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-ink">Duraciones por severidad</h3>
              <p className="mt-1 text-sm text-stone-600">Deja el valor vacio en Critica o Accion requerida para mantener cierre manual cuando corresponda.</p>
            </div>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {severityOptions.map((item) => (
              <label key={item.key} className="rounded-2xl border border-stone-200 bg-white px-4 py-4 text-sm text-stone-700">
                <span className="block font-semibold text-ink">{item.label}</span>
                <span className="mt-1 block text-xs text-stone-500">{item.allowNull ? 'Vacio = manual' : 'Tiempo de autocierre'}</span>
                <div className="mt-3 flex items-center gap-3">
                  <input
                    type="number"
                    min={1}
                    max={60}
                    step={1}
                    disabled={!preferences.autoDismissEnabled}
                    className="w-24 rounded-2xl border border-stone-300 bg-white px-3 py-2 text-sm disabled:bg-stone-100"
                    value={msToSeconds(preferences.severityDurationsMs[item.key])}
                    placeholder={item.allowNull ? 'Manual' : 'Seg'}
                    onChange={(event) => {
                      const raw = event.target.value.trim();
                      updatePreferences({
                        severityDurationsMs: {
                          [item.key]: raw === '' ? null : Math.max(1, Number(raw)) * 1000,
                        },
                      });
                    }}
                  />
                  <span className="text-xs uppercase tracking-[0.18em] text-stone-500">seg</span>
                </div>
              </label>
            ))}
          </div>
        </div>
      </section>

      <section className="space-y-6">
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="mt-1 inline-flex rounded-2xl bg-stone-100 p-3 text-stone-700">
              <Volume2 size={18} aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm uppercase tracking-[0.18em] text-copper">Categorias</p>
              <h2 className="font-display text-2xl text-ink">Que areas pueden disparar toast</h2>
              <p className="mt-2 text-sm text-stone-600">Si desactivas una categoria, la notificacion sigue persistida y suma en el badge, pero no se muestra como toast ni dispara sonido.</p>
            </div>
          </div>

          <div className="mt-5 space-y-3">
            {areaOptions.map((option) => (
              <label key={option.key} className="flex items-start justify-between gap-4 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-700">
                <span>
                  <span className="block font-semibold text-ink">{option.label}</span>
                  <span className="mt-1 block text-xs text-stone-500">{option.description}</span>
                </span>
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 rounded border-stone-300 text-copper focus:ring-copper"
                  checked={preferences.enabledAreas[option.key]}
                  onChange={(event) => updatePreferences({ enabledAreas: { [option.key]: event.target.checked } })}
                />
              </label>
            ))}
          </div>
        </div>

        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <p className="text-sm uppercase tracking-[0.18em] text-copper">Comportamiento actual</p>
          <h2 className="font-display text-2xl text-ink">Resumen rapido</h2>
          <dl className="mt-4 space-y-3 text-sm text-stone-600">
            <div className="flex items-center justify-between gap-4">
              <dt>Sonido</dt>
              <dd className="font-semibold text-ink">{preferences.soundEnabled ? 'Activo' : 'Silencioso'}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt>Autocierre</dt>
              <dd className="font-semibold text-ink">{preferences.autoDismissEnabled ? 'Activo' : 'Manual'}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt>Criticas</dt>
              <dd className="font-semibold text-ink">{preferences.keepCriticalUntilManualClose ? 'Cierre manual' : 'Timeout alto'}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt>Stacking</dt>
              <dd className="font-semibold text-ink">Hasta {preferences.maxVisibleToasts} toasts</dd>
            </div>
          </dl>
        </div>
      </section>
    </div>
  );
}
