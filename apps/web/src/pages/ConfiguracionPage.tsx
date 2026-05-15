import { FormEvent, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { humanizeApiError } from '../lib/humanizeApiError';
import { useOnboarding } from '../lib/onboarding';
import { getRoleLabel } from '../shared/domain/labels';
import { useI18n } from '../shared/i18n/i18n';

export function ConfiguracionPage() {
  const { barberias, activeBarberiaId, refresh, createBarberia, selectBarberia } = useAuth();
  const { skipped, completed } = useOnboarding();
  const { t } = useI18n();
  const [current, setCurrent] = useState<any>(null);
  const [form, setForm] = useState({ nombre: '', pais: 'Argentina', ciudad: '', direccion: '', telefono: '', email: '' });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api.get('/barberias/actual').then((response) => setCurrent(response.data.barberia)).catch((loadError) => {
      setError(humanizeApiError(loadError, { fallback: t('settingsPage.loadCurrentFallback') }));
    });
  }, [activeBarberiaId, t]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      setError(null);
      await createBarberia(form);
      setForm({ nombre: '', pais: 'Argentina', ciudad: '', direccion: '', telefono: '', email: '' });
      await refresh();
    } catch (submitError) {
      setError(humanizeApiError(submitError, { fallback: t('settingsPage.createBranchFallback') }));
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm uppercase tracking-[0.2em] text-copper">Tenant</p>
        <h1 className="font-display text-4xl">{t('settingsPage.title')}</h1>
        {!activeBarberiaId && (skipped || completed) ? (
          <p className="mt-2 text-sm text-stone-600">{t('settingsPage.missingActiveBranch')}</p>
        ) : null}
      </div>
      {error ? <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}
      <div className="grid gap-6 xl:grid-cols-[360px,1fr]">
        <form onSubmit={handleSubmit} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl">{t('settingsPage.createBranchTitle')}</h2>
          <div className="mt-4 space-y-3">
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('settingsPage.fields.name')} value={form.nombre} onChange={(e) => setForm((c) => ({ ...c, nombre: e.target.value }))} />
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('settingsPage.fields.phone')} value={form.telefono} onChange={(e) => setForm((c) => ({ ...c, telefono: e.target.value }))} />
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('settingsPage.fields.email')} value={form.email} onChange={(e) => setForm((c) => ({ ...c, email: e.target.value }))} />
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('settingsPage.fields.country')} value={form.pais} onChange={(e) => setForm((c) => ({ ...c, pais: e.target.value }))} />
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('settingsPage.fields.city')} value={form.ciudad} onChange={(e) => setForm((c) => ({ ...c, ciudad: e.target.value }))} />
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder={t('settingsPage.fields.address')} value={form.direccion} onChange={(e) => setForm((c) => ({ ...c, direccion: e.target.value }))} />
          </div>
          <button className="mt-4 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white">{t('settingsPage.createBranchTitle')}</button>
        </form>
        <div className="space-y-6">
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="font-display text-2xl">{t('settingsPage.activeBranchTitle')}</h2>
            {current ? (
              <div className="mt-4 text-sm text-stone-700">
                <p><strong>{current.nombre}</strong></p>
                <p>{current.ciudad || t('common.noCity')} · {current.pais}</p>
                <p>{current.direccion || t('common.noAddress')}</p>
              </div>
            ) : (
              <p className="mt-4 text-sm text-stone-500">{t('settingsPage.noSelectedBranch')}</p>
            )}
          </div>
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="font-display text-2xl">{t('settingsPage.myBranchesTitle')}</h2>
            <div className="mt-4 space-y-3">
              {barberias.map((item) => (
                <div key={item.id} className="rounded-2xl border border-stone-100 px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold">{item.nombre}</p>
                      <p className="text-sm text-stone-600">{t('settingsPage.role', { role: getRoleLabel(t, item.rol) })}</p>
                    </div>
                    <button className="rounded-full border border-stone-300 px-3 py-1 text-xs font-semibold text-stone-700" onClick={() => void selectBarberia(item.id)}>
                      {t('common.actions.select')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
