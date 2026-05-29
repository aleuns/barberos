import { Link } from 'react-router-dom';
import { getPlanLabelKey } from '../../lib/accountPlan';
import type { TranslateFn } from '../../shared/i18n/i18n';

type SubscriptionHistoryRow = {
  id: string;
  type: 'UPGRADE' | 'DOWNGRADE' | 'CANCELLATION' | 'REACTIVATION' | 'WEBHOOK_SYNC' | 'PAYMENT_APPROVED' | 'PAYMENT_FAILED' | 'REPLACED';
  status?: 'NONE' | 'UPGRADE_PENDING' | 'DOWNGRADE_SCHEDULED' | 'CANCELLATION_SCHEDULED' | 'CANCELLED' | 'REACTIVATION_PENDING' | null;
  fromPlan?: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH' | null;
  toPlan?: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH' | null;
  effectiveAt?: string | null;
  note?: string | null;
  processedAt?: string | null;
  createdAt: string;
};

type PlanAction = {
  type: 'internal' | 'external';
  to: string;
  label: string;
};

type AccountSnapshot = {
  plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
  subscription: {
    status?: string | null;
    nextBillingAt?: string | null;
    gracePeriodEndsAt?: string | null;
    pendingPlan?: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH' | null;
    changeStatus?: 'NONE' | 'UPGRADE_PENDING' | 'DOWNGRADE_SCHEDULED' | 'PAUSE_SCHEDULED' | 'CANCELLATION_SCHEDULED' | 'CANCELLED' | 'REACTIVATION_PENDING' | null;
    changeEffectiveAt?: string | null;
    provider?: string | null;
    checkoutUrl?: string | null;
  } | null;
} | null;

type PlanSubscriptionSettingsProps = {
  account: AccountSnapshot;
  locale: string;
  t: TranslateFn;
  canManagePlan: boolean;
  planLabelKey: string | null;
  pendingPlanLabelKey: string | null;
  planAction: PlanAction | null;
  planActionMessage: string | null;
  processingPlanAction: string | null;
  loadingPlanHistory: boolean;
  planHistory: SubscriptionHistoryRow[];
  onPlanChange: (targetPlan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH') => Promise<void>;
  onCancelSubscription: () => Promise<void>;
  onReactivateSubscription: () => Promise<void>;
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

function humanizePlanHistoryNote(note: string | null | undefined, t: TranslateFn) {
  if (!note) {
    return t('settingsPage.notAvailable');
  }

  switch (note) {
    case 'upgrade_requested':
      return t('settingsPage.planHistory.notes.upgradeRequested');
    case 'downgrade_scheduled':
      return t('settingsPage.planHistory.notes.downgradeScheduled');
    case 'downgrade_to_initial_scheduled':
      return t('settingsPage.planHistory.notes.downgradeToInitialScheduled');
    case 'scheduled_downgrade_applied':
      return t('settingsPage.planHistory.notes.scheduledDowngradeApplied');
    case 'cancellation_scheduled':
      return t('settingsPage.planHistory.notes.cancellationScheduled');
    case 'scheduled_cancellation_applied':
      return t('settingsPage.planHistory.notes.scheduledCancellationApplied');
    case 'reactivation_requested':
      return t('settingsPage.planHistory.notes.reactivationRequested');
    case 'downgrade_to_initial_applied':
      return t('settingsPage.planHistory.notes.downgradeToInitialApplied');
    case 'downgrade_applied':
      return t('settingsPage.planHistory.notes.downgradeApplied');
    case 'cancellation_applied':
      return t('settingsPage.planHistory.notes.cancellationApplied');
    default:
      break;
  }

  if (note.startsWith('mercadopago_authorized_payment_approved') || note.startsWith('mercadopago_payment_approved') || note.includes('accredited')) {
    return t('settingsPage.planHistory.notes.paymentApproved');
  }

  if (note.startsWith('mercadopago_authorized_payment_rejected') || note.startsWith('mercadopago_payment_rejected') || note.includes('cc_rejected')) {
    return t('settingsPage.planHistory.notes.paymentRejected');
  }

  if (note.startsWith('mercadopago_preapproval_authorized')) {
    return t('settingsPage.planHistory.notes.subscriptionAuthorized');
  }

  if (note.startsWith('mercadopago_preapproval_cancelled')) {
    return t('settingsPage.planHistory.notes.subscriptionCancelled');
  }

  if (note.startsWith('mercadopago_preapproval_pending')) {
    return t('settingsPage.planHistory.notes.subscriptionPending');
  }

  if (note.startsWith('mercadopago_preapproval_paused')) {
    return t('settingsPage.planHistory.notes.subscriptionPaused');
  }

  return t('settingsPage.planHistory.notes.technicalEvent');
}

export function PlanSubscriptionSettings({
  account,
  locale,
  t,
  canManagePlan,
  planLabelKey,
  pendingPlanLabelKey,
  planAction,
  planActionMessage,
  processingPlanAction,
  loadingPlanHistory,
  planHistory,
  onPlanChange,
  onCancelSubscription,
  onReactivateSubscription,
}: PlanSubscriptionSettingsProps) {
  return (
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
        <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-4">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.pendingPlanLabel')}</p>
          <p className="mt-2 text-lg font-semibold text-ink">{pendingPlanLabelKey ? t(pendingPlanLabelKey) : t('settingsPage.notAvailable')}</p>
        </div>
        <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-4">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.changeStatusLabel')}</p>
          <p className="mt-2 text-lg font-semibold text-ink">{account?.subscription?.changeStatus ?? t('settingsPage.notAvailable')}</p>
        </div>
        <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-4">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.changeEffectiveAtLabel')}</p>
          <p className="mt-2 text-lg font-semibold text-ink">{formatDate(account?.subscription?.changeEffectiveAt, locale) ?? t('settingsPage.notAvailable')}</p>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-stone-100 bg-white px-4 py-4 text-sm text-stone-700">
          <p><strong>{t('settingsPage.providerLabel')}:</strong> {account?.subscription?.provider ?? t('settingsPage.notConfigured')}</p>
          <p className="mt-2"><strong>{t('settingsPage.checkoutLabel')}:</strong> {account?.subscription?.checkoutUrl ?? t('settingsPage.notAvailable')}</p>
          {planActionMessage ? <p className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-3 text-emerald-800">{planActionMessage}</p> : null}
          {account?.subscription?.changeStatus === 'UPGRADE_PENDING' ? <p className="mt-3 text-amber-700">{t('settingsPage.planMessages.upgradePending')}</p> : null}
          {account?.subscription?.changeStatus === 'DOWNGRADE_SCHEDULED' ? <p className="mt-3 text-amber-700">{t('settingsPage.planMessages.downgradeScheduled')}</p> : null}
          {account?.subscription?.changeStatus === 'CANCELLATION_SCHEDULED' ? <p className="mt-3 text-amber-700">{t('settingsPage.planMessages.cancellationScheduled')}</p> : null}
        </div>
        <div className="rounded-2xl border border-dashed border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-600">
          <p className="font-semibold text-ink">{t('settingsPage.planManagementTitle')}</p>
          <p className="mt-2">{t('settingsPage.planManagementDescription')}</p>
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Los add-ons quedan preparados sólo como foundation en esta fase: ya impactan límites efectivos cuando corresponda, pero todavía no generan cobro automático, prorrateo ni actualización del monto en Mercado Pago.
          </div>
          {canManagePlan ? (
            <div className="mt-4 flex flex-wrap gap-3">
              {account?.plan === 'INITIAL' ? (
                <>
                  <button type="button" className="rounded-2xl bg-ink px-4 py-3 font-semibold text-white disabled:opacity-60" disabled={processingPlanAction !== null} onClick={() => void onPlanChange('PROFESSIONAL')}>
                    {processingPlanAction === 'change:PROFESSIONAL' ? t('common.status.saving') : t('settingsPage.actions.upgradeToProfessional')}
                  </button>
                  <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 font-semibold text-stone-700 disabled:opacity-60" disabled={processingPlanAction !== null} onClick={() => void onPlanChange('MULTI_BRANCH')}>
                    {processingPlanAction === 'change:MULTI_BRANCH' ? t('common.status.saving') : t('settingsPage.actions.upgradeToMultiBranch')}
                  </button>
                </>
              ) : null}
              {account?.plan === 'PROFESSIONAL' ? (
                <>
                  <button type="button" className="rounded-2xl bg-ink px-4 py-3 font-semibold text-white disabled:opacity-60" disabled={processingPlanAction !== null} onClick={() => void onPlanChange('MULTI_BRANCH')}>
                    {processingPlanAction === 'change:MULTI_BRANCH' ? t('common.status.saving') : t('settingsPage.actions.upgradeToMultiBranch')}
                  </button>
                  <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 font-semibold text-stone-700 disabled:opacity-60" disabled={processingPlanAction !== null} onClick={() => void onPlanChange('INITIAL')}>
                    {processingPlanAction === 'change:INITIAL' ? t('common.status.saving') : t('settingsPage.actions.downgradeToInitial')}
                  </button>
                </>
              ) : null}
              {account?.plan === 'MULTI_BRANCH' ? (
                <>
                  <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 font-semibold text-stone-700 disabled:opacity-60" disabled={processingPlanAction !== null} onClick={() => void onPlanChange('PROFESSIONAL')}>
                    {processingPlanAction === 'change:PROFESSIONAL' ? t('common.status.saving') : t('settingsPage.actions.downgradeToProfessional')}
                  </button>
                  <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 font-semibold text-stone-700 disabled:opacity-60" disabled={processingPlanAction !== null} onClick={() => void onPlanChange('INITIAL')}>
                    {processingPlanAction === 'change:INITIAL' ? t('common.status.saving') : t('settingsPage.actions.downgradeToInitial')}
                  </button>
                </>
              ) : null}
              {account?.plan !== 'INITIAL' && account?.subscription?.changeStatus !== 'CANCELLATION_SCHEDULED' ? (
                <button type="button" className="rounded-2xl border border-red-200 px-4 py-3 font-semibold text-red-700 disabled:opacity-60" disabled={processingPlanAction !== null} onClick={() => void onCancelSubscription()}>
                  {processingPlanAction === 'cancel' ? t('common.status.saving') : t('settingsPage.actions.cancelSubscription')}
                </button>
              ) : null}
              {account?.subscription?.changeStatus === 'CANCELLATION_SCHEDULED' ? (
                <button type="button" className="rounded-2xl border border-emerald-300 px-4 py-3 font-semibold text-emerald-800 disabled:opacity-60" disabled={processingPlanAction !== null} onClick={() => void onReactivateSubscription()}>
                  {processingPlanAction === 'reactivate' ? t('common.status.saving') : t('settingsPage.actions.reactivateSubscription')}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-6 rounded-2xl border border-stone-100 bg-stone-50 px-4 py-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{t('settingsPage.planHistory.title')}</p>
            <p className="mt-2 text-sm text-stone-600">{t('settingsPage.planHistory.description')}</p>
          </div>
        </div>
        {loadingPlanHistory ? <p className="mt-4 text-sm text-stone-500">{t('settingsPage.planHistory.loading')}</p> : null}
        {!loadingPlanHistory && planHistory.length === 0 ? <p className="mt-4 text-sm text-stone-500">{t('settingsPage.planHistory.empty')}</p> : null}
        {!loadingPlanHistory && planHistory.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-sm text-stone-700">
              <thead>
                <tr className="border-b border-stone-200 text-xs uppercase tracking-[0.18em] text-stone-500">
                  <th className="px-3 py-3 font-semibold">{t('settingsPage.planHistory.columns.type')}</th>
                  <th className="px-3 py-3 font-semibold">{t('settingsPage.planHistory.columns.fromPlan')}</th>
                  <th className="px-3 py-3 font-semibold">{t('settingsPage.planHistory.columns.toPlan')}</th>
                  <th className="px-3 py-3 font-semibold">{t('settingsPage.planHistory.columns.status')}</th>
                  <th className="px-3 py-3 font-semibold">{t('settingsPage.planHistory.columns.effectiveAt')}</th>
                  <th className="px-3 py-3 font-semibold">{t('settingsPage.planHistory.columns.note')}</th>
                </tr>
              </thead>
              <tbody>
                {planHistory.map((item) => {
                  const fromPlanLabelKey = getPlanLabelKey(item.fromPlan ?? null);
                  const toPlanLabelKey = getPlanLabelKey(item.toPlan ?? null);

                  return (
                    <tr key={item.id} className="border-b border-stone-100 last:border-b-0">
                      <td className="px-3 py-3 font-medium text-ink">{t(`settingsPage.planHistory.types.${item.type}`)}</td>
                      <td className="px-3 py-3">{fromPlanLabelKey ? t(fromPlanLabelKey) : t('settingsPage.notAvailable')}</td>
                      <td className="px-3 py-3">{toPlanLabelKey ? t(toPlanLabelKey) : t('settingsPage.notAvailable')}</td>
                      <td className="px-3 py-3">{item.status ? t(`settingsPage.planHistory.statuses.${item.status}`) : t('settingsPage.notAvailable')}</td>
                      <td className="px-3 py-3">{formatDate(item.effectiveAt ?? item.processedAt ?? item.createdAt, locale) ?? t('settingsPage.notAvailable')}</td>
                      <td className="px-3 py-3">{humanizePlanHistoryNote(item.note, t)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </div>
  );
}
