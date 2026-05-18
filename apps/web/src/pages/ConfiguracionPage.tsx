import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { DismissibleErrorNotice } from '../components/DismissibleErrorNotice';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { getPlanLabelKey } from '../lib/accountPlan';
import { humanizeApiError } from '../lib/humanizeApiError';
import { useOnboarding } from '../lib/onboarding';
import { getRoleLabel } from '../shared/domain/labels';
import { useI18n } from '../shared/i18n/i18n';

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

type SettingsSection = 'plan' | 'barberias' | 'preferences' | 'security';

type BarberiaRow = {
  id: string;
  nombre: string;
  rol: string;
  activa: boolean;
  telefono?: string | null;
  email?: string | null;
  direccion?: string | null;
  ciudad?: string | null;
  pais?: string | null;
};

type BarberiaFormState = {
  nombre: string;
  pais: string;
  ciudad: string;
  direccion: string;
  telefono: string;
  email: string;
};

const sectionPathMap: Record<SettingsSection, string> = {
  plan: '/app/configuracion/plan/estado',
  barberias: '/app/configuracion/barberias',
  preferences: '/app/configuracion/preferencias',
  security: '/app/configuracion/seguridad',
};

function createEmptyBarberiaForm(): BarberiaFormState {
  return {
    nombre: '',
    pais: 'Argentina',
    ciudad: '',
    direccion: '',
    telefono: '',
    email: '',
  };
}

function buildBarberiaForm(barberia?: BarberiaRow | null): BarberiaFormState {
  if (!barberia) {
    return createEmptyBarberiaForm();
  }

  return {
    nombre: barberia.nombre,
    pais: barberia.pais || 'Argentina',
    ciudad: barberia.ciudad || '',
    direccion: barberia.direccion || '',
    telefono: barberia.telefono || '',
    email: barberia.email || '',
  };
}

function resolveActiveSection(pathname: string, canViewPlan: boolean): SettingsSection {
  if (pathname.endsWith('/configuracion/barberias')) {
    return 'barberias';
  }

  if (pathname.endsWith('/configuracion/seguridad')) {
    return 'security';
  }

  if (pathname.endsWith('/configuracion/preferencias') || pathname.endsWith('/configuracion/accesibilidad/idioma')) {
    return 'preferences';
  }

  return canViewPlan ? 'plan' : 'barberias';
}

type BarberiaDialogProps = {
  open: boolean;
  title: string;
  submitLabel: string;
  form: BarberiaFormState;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent) => void;
  onChange: (patch: Partial<BarberiaFormState>) => void;
  t: (key: string, values?: Record<string, string | number>) => string;
};

function BarberiaDialog({ open, title, submitLabel, form, submitting, onClose, onSubmit, onChange, t }: BarberiaDialogProps) {
  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div className="w-full max-w-2xl rounded-[2rem] bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.barbershopsEyebrow')}</p>
            <h2 className="font-display text-3xl text-ink">{title}</h2>
          </div>
          <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={onClose}>
            {t('settingsPage.cancelAction')}
          </button>
        </div>

        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">{t('settingsPage.fields.name')}</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.nombre} onChange={(event) => onChange({ nombre: event.target.value })} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">{t('settingsPage.fields.phone')}</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.telefono} onChange={(event) => onChange({ telefono: event.target.value })} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">{t('settingsPage.fields.email')}</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.email} onChange={(event) => onChange({ email: event.target.value })} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">{t('settingsPage.fields.country')}</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.pais} onChange={(event) => onChange({ pais: event.target.value })} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">{t('settingsPage.fields.city')}</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.ciudad} onChange={(event) => onChange({ ciudad: event.target.value })} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">{t('settingsPage.fields.address')}</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.direccion} onChange={(event) => onChange({ direccion: event.target.value })} />
            </label>
          </div>

          <div className="flex justify-end gap-3">
            <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={onClose}>
              {t('settingsPage.cancelAction')}
            </button>
            <button type="submit" disabled={submitting} className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
              {submitting ? t('common.status.saving') : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function ConfiguracionPage() {
  const { barberias, activeBarberiaId, account, refresh, createBarberia, selectBarberia, user } = useAuth();
  const { skipped, completed } = useOnboarding();
  const { locale, setLocale, t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const [barberiaRows, setBarberiaRows] = useState<BarberiaRow[]>([]);
  const [loadingBarberias, setLoadingBarberias] = useState(false);
  const [dialogOpen, setDialogOpen] = useState<'create' | 'edit' | null>(null);
  const [editingBarberia, setEditingBarberia] = useState<BarberiaRow | null>(null);
  const [form, setForm] = useState<BarberiaFormState>(createEmptyBarberiaForm());
  const [savingBarberia, setSavingBarberia] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState<BarberiaRow | null>(null);
  const [processingBarberiaId, setProcessingBarberiaId] = useState<string | null>(null);
  const [sendingVerification, setSendingVerification] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isPlatformSuperadmin = false;
  const availableRoles = useMemo(() => new Set(barberias.map((item) => item.rol)), [barberias]);
  const canManagePlan = isPlatformSuperadmin || availableRoles.has('OWNER');
  const canViewPlan = canManagePlan || availableRoles.has('ADMIN') || availableRoles.has('LECTOR');
  const canCreateBarberias = isPlatformSuperadmin || availableRoles.has('OWNER');
  const activeSection = resolveActiveSection(location.pathname, canViewPlan);

  const planLabelKey = getPlanLabelKey(account?.plan);
  const paymentActionPath = useMemo(() => {
    switch (account?.subscription?.status) {
      case 'PENDING_PAYMENT':
      case 'PENDING_ACTIVATION':
      case 'PAST_DUE':
      case 'PAYMENT_FAILED':
        return '/payment/pending';
      case 'SUSPENDED':
        return '/payment/suspended';
      case 'CANCELLED':
        return '/payment/cancelled';
      default:
        return null;
    }
  }, [account?.subscription?.status]);

  const currentBarberia = useMemo(
    () => barberiaRows.find((item) => item.id === activeBarberiaId) || null,
    [activeBarberiaId, barberiaRows],
  );
  const activeBarberiaCount = useMemo(
    () => barberiaRows.filter((item) => item.activa).length,
    [barberiaRows],
  );

  useEffect(() => {
    async function loadBarberias() {
      try {
        setLoadingBarberias(true);
        setError(null);
        const { data } = await api.get('/barberias');
        setBarberiaRows(data);
      } catch (loadError) {
        setError(humanizeApiError(loadError, { fallback: t('settingsPage.loadBranchesFallback') }));
      } finally {
        setLoadingBarberias(false);
      }
    }

    void loadBarberias();
  }, [activeBarberiaId, t]);

  useEffect(() => {
    if (!dialogOpen) {
      setForm(createEmptyBarberiaForm());
      setEditingBarberia(null);
      return;
    }

    setForm(buildBarberiaForm(editingBarberia));
  }, [dialogOpen, editingBarberia]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      setError(null);
      setSavingBarberia(true);

      if (dialogOpen === 'edit' && editingBarberia) {
        await api.patch(`/barberias/${editingBarberia.id}`, form);
        await refresh();
      } else {
        await createBarberia(form);
      }

      setDialogOpen(null);
      setEditingBarberia(null);
      setForm(createEmptyBarberiaForm());
      await refresh();
    } catch (submitError) {
      const fallback = dialogOpen === 'edit' ? t('settingsPage.updateBranchFallback') : t('settingsPage.createBranchFallback');
      setError(humanizeApiError(submitError, { fallback }));
    } finally {
      setSavingBarberia(false);
    }
  }

  async function handleSelectBarberia(barberiaId: string) {
    try {
      setError(null);
      setProcessingBarberiaId(barberiaId);
      await selectBarberia(barberiaId);
      await refresh();
    } catch (selectError) {
      setError(humanizeApiError(selectError, { fallback: t('settingsPage.selectBranchFallback') }));
    } finally {
      setProcessingBarberiaId(null);
    }
  }

  async function handleDeactivateBarberia() {
    if (!deactivateTarget) {
      return;
    }

    try {
      setError(null);
      setProcessingBarberiaId(deactivateTarget.id);
      await api.post(`/barberias/${deactivateTarget.id}/desactivar`);
      setDeactivateTarget(null);
      await refresh();
    } catch (deactivateError) {
      setError(humanizeApiError(deactivateError, { fallback: t('settingsPage.deactivateBranchFallback') }));
    } finally {
      setProcessingBarberiaId(null);
    }
  }

  function openCreateDialog() {
    setEditingBarberia(null);
    setDialogOpen('create');
  }

  function openEditDialog(barberia: BarberiaRow) {
    setEditingBarberia(barberia);
    setDialogOpen('edit');
  }

  function navigateToSection(section: SettingsSection) {
    navigate(sectionPathMap[section], { replace: location.pathname === '/app/configuracion' });
  }

  const sectionTabs = [
    canViewPlan ? { id: 'plan' as const, label: t('settingsPage.tabs.plan') } : null,
    { id: 'barberias' as const, label: t('settingsPage.tabs.barberias') },
    { id: 'preferences' as const, label: t('settingsPage.tabs.preferences') },
    { id: 'security' as const, label: t('settingsPage.tabs.security') },
  ].filter(Boolean) as Array<{ id: SettingsSection; label: string }>;

  async function handleSendVerificationEmail() {
    try {
      setError(null);
      setVerificationMessage(null);
      setSendingVerification(true);
      await api.post('/auth/email-verification/send');
      setVerificationMessage(t('settingsPage.security.emailVerificationSent'));
      await refresh();
    } catch (sendError) {
      setError(humanizeApiError(sendError, { fallback: t('settingsPage.security.sendVerificationFallback') }));
    } finally {
      setSendingVerification(false);
    }
  }

  const planAction = paymentActionPath
    ? { type: 'internal' as const, to: paymentActionPath, label: t('settingsPage.reviewPaymentAction') }
    : account?.subscription?.checkoutUrl
      ? { type: 'external' as const, to: account.subscription.checkoutUrl, label: t('settingsPage.openCheckoutAction') }
      : null;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm uppercase tracking-[0.2em] text-copper">Tenant</p>
        <h1 className="font-display text-4xl">{t('settingsPage.title')}</h1>
        {!activeBarberiaId && (skipped || completed) ? (
          <p className="mt-2 text-sm text-stone-600">{t('settingsPage.missingActiveBranch')}</p>
        ) : null}
      </div>
      {error ? <DismissibleErrorNotice error={error} onDismiss={() => setError(null)} /> : null}

      <div className="rounded-3xl border border-stone-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap gap-2">
          {sectionTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`rounded-2xl px-4 py-3 text-sm font-semibold ${activeSection === tab.id ? 'bg-ink text-white' : 'border border-stone-300 text-stone-700'}`}
              onClick={() => navigateToSection(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {activeSection === 'plan' && canViewPlan ? (
        <div id="plan-estado" className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.planStatusEyebrow')}</p>
              <h2 className="font-display text-3xl text-ink">{t('settingsPage.planStatusTitle')}</h2>
              <p className="mt-2 max-w-3xl text-sm text-stone-600">{t('settingsPage.planStatusDescription')}</p>
              {!canManagePlan ? <p className="mt-3 text-sm text-stone-500">{t('settingsPage.planReadonlyNote')}</p> : null}
            </div>
            {canManagePlan && planAction ? (
              planAction.type === 'internal' ? (
                <Link to={planAction.to} className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">
                  {planAction.label}
                </Link>
              ) : (
                <a href={planAction.to} target="_blank" rel="noreferrer" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">
                  {planAction.label}
                </a>
              )
            ) : null}
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.planLabel')}</p>
              <p className="mt-2 text-lg font-semibold text-ink">{planLabelKey ? t(planLabelKey) : t('settingsPage.notConfigured')}</p>
            </div>
            <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.subscriptionStatusLabel')}</p>
              <p className="mt-2 text-lg font-semibold text-ink">{account?.subscription?.status ?? t('settingsPage.notConfigured')}</p>
            </div>
            <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.nextBillingAtLabel')}</p>
              <p className="mt-2 text-lg font-semibold text-ink">{formatDate(account?.subscription?.nextBillingAt, locale) ?? t('settingsPage.notAvailable')}</p>
            </div>
            <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.gracePeriodEndsAtLabel')}</p>
              <p className="mt-2 text-lg font-semibold text-ink">{formatDate(account?.subscription?.gracePeriodEndsAt, locale) ?? t('settingsPage.notAvailable')}</p>
            </div>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-stone-100 bg-white px-4 py-4 text-sm text-stone-700">
              <p><strong>{t('settingsPage.providerLabel')}:</strong> {account?.subscription?.provider ?? t('settingsPage.notConfigured')}</p>
              <p className="mt-2"><strong>{t('settingsPage.checkoutLabel')}:</strong> {account?.subscription?.checkoutUrl ?? t('settingsPage.notAvailable')}</p>
            </div>
            <div className="rounded-2xl border border-dashed border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-600">
              <p className="font-semibold text-ink">{t('settingsPage.planManagementTitle')}</p>
              <p className="mt-2">{t('settingsPage.planManagementDescription')}</p>
            </div>
          </div>
        </div>
      ) : null}

      {activeSection === 'barberias' ? (
        <div className="space-y-6">
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.barbershopsEyebrow')}</p>
                <h2 className="font-display text-3xl text-ink">{t('settingsPage.barbershopsTitle')}</h2>
                <p className="mt-2 max-w-3xl text-sm text-stone-600">{t('settingsPage.barbershopsDescription')}</p>
              </div>
              {canCreateBarberias ? (
                <button type="button" className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white" onClick={openCreateDialog}>
                  {t('settingsPage.createBranchAction')}
                </button>
              ) : null}
            </div>

            <div className="mt-5 grid gap-4 lg:grid-cols-[320px,1fr]">
              <div className="rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">{t('settingsPage.activeBranchTitle')}</p>
                {currentBarberia ? (
                  <div className="mt-3 text-sm text-stone-700">
                    <p className="text-lg font-semibold text-ink">{currentBarberia.nombre}</p>
                    <p className="mt-1">{currentBarberia.ciudad || t('common.noCity')} · {currentBarberia.pais || t('settingsPage.notAvailable')}</p>
                    <p className="mt-1">{currentBarberia.direccion || t('common.noAddress')}</p>
                    <p className="mt-1">{currentBarberia.telefono || t('settingsPage.notAvailable')}</p>
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-stone-500">{t('settingsPage.noSelectedBranch')}</p>
                )}
              </div>

              <div className="rounded-[1.75rem] border border-dashed border-stone-200 bg-white p-5 text-sm text-stone-600">
                <p className="font-semibold text-ink">{t('settingsPage.barbershopRulesTitle')}</p>
                <p className="mt-2">{t('settingsPage.barbershopRulesDescription')}</p>
                <p className="mt-3">{t('settingsPage.noDeleteNote')}</p>
              </div>
            </div>

            <div className="mt-6 overflow-x-auto rounded-[1.75rem] border border-stone-200">
              <table className="min-w-full divide-y divide-stone-200 text-sm">
                <thead className="bg-stone-50 text-left text-xs uppercase tracking-[0.18em] text-stone-500">
                  <tr>
                    <th className="px-4 py-3">{t('settingsPage.table.name')}</th>
                    <th className="px-4 py-3">{t('settingsPage.table.city')}</th>
                    <th className="px-4 py-3">{t('settingsPage.table.address')}</th>
                    <th className="px-4 py-3">{t('settingsPage.table.phone')}</th>
                    <th className="px-4 py-3">{t('settingsPage.table.status')}</th>
                    <th className="px-4 py-3">{t('settingsPage.table.current')}</th>
                    <th className="px-4 py-3">{t('settingsPage.table.role')}</th>
                    <th className="px-4 py-3 text-right">{t('settingsPage.table.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 bg-white">
                  {loadingBarberias ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-stone-500">{t('settingsPage.loadingBranches')}</td>
                    </tr>
                  ) : barberiaRows.length ? barberiaRows.map((item) => {
                    const canEdit = isPlatformSuperadmin || item.rol === 'OWNER' || item.rol === 'ADMIN';
                    const canDeactivate = (isPlatformSuperadmin || item.rol === 'OWNER') && item.activa;
                    const isCurrent = item.id === activeBarberiaId;

                    return (
                      <tr key={item.id}>
                        <td className="px-4 py-4 font-medium text-ink">{item.nombre}</td>
                        <td className="px-4 py-4 text-stone-600">{item.ciudad || t('common.noCity')}</td>
                        <td className="px-4 py-4 text-stone-600">{item.direccion || t('common.noAddress')}</td>
                        <td className="px-4 py-4 text-stone-600">{item.telefono || t('settingsPage.notAvailable')}</td>
                        <td className="px-4 py-4">
                          <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${item.activa ? 'bg-emerald-100 text-emerald-700' : 'bg-stone-200 text-stone-700'}`}>
                            {item.activa ? t('settingsPage.activeBadge') : t('settingsPage.inactiveBadge')}
                          </span>
                        </td>
                        <td className="px-4 py-4">
                          {isCurrent ? <span className="inline-flex rounded-full bg-copper/15 px-3 py-1 text-xs font-semibold text-copper">{t('settingsPage.currentBadge')}</span> : <span className="text-stone-400">-</span>}
                        </td>
                        <td className="px-4 py-4 text-stone-600">{getRoleLabel(t, item.rol)}</td>
                        <td className="px-4 py-4">
                          <div className="flex justify-end gap-2">
                            {!isCurrent && item.activa ? (
                              <button type="button" disabled={processingBarberiaId === item.id} className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 disabled:opacity-60" onClick={() => void handleSelectBarberia(item.id)}>
                                {t('settingsPage.selectBranchAction')}
                              </button>
                            ) : null}
                            {canEdit ? (
                              <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700" onClick={() => openEditDialog(item)}>
                                {t('settingsPage.editBranchAction')}
                              </button>
                            ) : null}
                            {canDeactivate ? (
                              <button
                                type="button"
                                disabled={isCurrent || activeBarberiaCount <= 1 || processingBarberiaId === item.id}
                                className="rounded-2xl border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                                onClick={() => setDeactivateTarget(item)}
                              >
                                {t('settingsPage.deactivateBranchAction')}
                              </button>
                            ) : null}
                            {!(!isCurrent && item.activa) && !canEdit && !canDeactivate ? <span className="px-3 py-2 text-xs text-stone-400">{t('settingsPage.noRowActions')}</span> : null}
                          </div>
                        </td>
                      </tr>
                    );
                  }) : (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-stone-500">{t('settingsPage.noBranchesAvailable')}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {activeSection === 'preferences' ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr),320px]">
          <div id="accesibilidad-idioma" className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.preferencesEyebrow')}</p>
            <h2 className="font-display text-3xl text-ink">{t('settingsPage.preferencesTitle')}</h2>
            <p className="mt-2 text-sm text-stone-600">{t('settingsPage.preferencesDescription')}</p>

            <label className="mt-5 block text-sm text-stone-700">
              <span className="mb-2 block font-medium">{t('settingsPage.platformLanguageLabel')}</span>
              <select
                className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3"
                value={locale}
                onChange={(event) => setLocale(event.target.value as 'es-AR' | 'en-US')}
              >
                <option value="es-AR">{t('settingsPage.platformLanguageOptions.esAR')}</option>
                <option value="en-US">{t('settingsPage.platformLanguageOptions.enUS')}</option>
              </select>
            </label>
          </div>

          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.futurePreferencesEyebrow')}</p>
            <h2 className="font-display text-2xl text-ink">{t('settingsPage.futurePreferencesTitle')}</h2>
            <p className="mt-3 text-sm text-stone-600">{t('settingsPage.futurePreferencesDescription')}</p>
          </div>
        </div>
      ) : null}

      {activeSection === 'security' ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr),320px]">
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.security.eyebrow')}</p>
            <h2 className="font-display text-3xl text-ink">{t('settingsPage.security.title')}</h2>
            <p className="mt-2 text-sm text-stone-600">{t('settingsPage.security.description')}</p>

            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.security.emailLabel')}</p>
                <p className="mt-2 text-lg font-semibold text-ink">{user?.email ?? t('settingsPage.notAvailable')}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.security.statusLabel')}</p>
                <p className={`mt-2 inline-flex rounded-full px-3 py-1 text-sm font-semibold ${user?.emailVerified ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  {user?.emailVerified ? t('settingsPage.security.verifiedBadge') : t('settingsPage.security.unverifiedBadge')}
                </p>
                {user?.emailVerifiedAt ? <p className="mt-2 text-sm text-stone-600">{t('settingsPage.security.verifiedAtLabel')}: {formatDate(user.emailVerifiedAt, locale) ?? user.emailVerifiedAt}</p> : null}
              </div>
            </div>

            <div className="mt-6 rounded-[1.75rem] border border-dashed border-stone-200 bg-stone-50 p-5 text-sm text-stone-700">
              <p className="font-semibold text-ink">{t('settingsPage.security.validationTitle')}</p>
              <p className="mt-2">{user?.emailVerified ? t('settingsPage.security.validationVerifiedDescription') : t('settingsPage.security.validationPendingDescription')}</p>
              {!user?.emailVerified ? (
                <button type="button" disabled={sendingVerification} className="mt-4 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" onClick={() => void handleSendVerificationEmail()}>
                  {sendingVerification ? t('common.status.saving') : t('settingsPage.security.sendVerificationAction')}
                </button>
              ) : null}
              {verificationMessage ? <p className="mt-3 text-sm text-emerald-700">{verificationMessage}</p> : null}
            </div>
          </div>

          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.security.nextStepEyebrow')}</p>
            <h2 className="font-display text-2xl text-ink">{t('settingsPage.security.nextStepTitle')}</h2>
            <p className="mt-3 text-sm text-stone-600">{t('settingsPage.security.nextStepDescription')}</p>
          </div>
        </div>
      ) : null}

      <BarberiaDialog
        open={Boolean(dialogOpen)}
        title={dialogOpen === 'edit' ? t('settingsPage.editBranchTitle') : t('settingsPage.createBranchTitle')}
        submitLabel={dialogOpen === 'edit' ? t('settingsPage.editBranchSubmit') : t('settingsPage.createBranchSubmit')}
        form={form}
        submitting={savingBarberia}
        onClose={() => setDialogOpen(null)}
        onSubmit={handleSubmit}
        onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
        t={t}
      />

      {deactivateTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-lg rounded-[2rem] bg-white p-6 shadow-2xl">
            <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('settingsPage.barbershopsEyebrow')}</p>
            <h2 className="mt-2 font-display text-3xl text-ink">{t('settingsPage.deactivateBranchTitle')}</h2>
            <p className="mt-3 text-sm text-stone-600">{t('settingsPage.deactivateBranchDescription', { name: deactivateTarget.nombre })}</p>

            <div className="mt-6 flex justify-end gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => setDeactivateTarget(null)}>
                {t('settingsPage.cancelAction')}
              </button>
              <button type="button" disabled={processingBarberiaId === deactivateTarget.id} className="rounded-2xl bg-red-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" onClick={() => void handleDeactivateBarberia()}>
                {t('settingsPage.confirmDeactivateAction')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
