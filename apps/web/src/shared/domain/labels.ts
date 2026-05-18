import { useMemo } from 'react';
import { useI18n, type TranslateFn } from '../i18n/i18n';

const domainLabelPaths = {
  barbershop: 'domain.barbershop',
  barbershopPlural: 'domain.barbershopPlural',
  owner: 'domain.owner',
  administrator: 'domain.administrator',
  barber: 'domain.barber',
  branch: 'domain.branch',
  branchPlural: 'domain.branchPlural',
  appointment: 'domain.appointment',
  sale: 'domain.sale',
  salesNote: 'domain.salesNote',
  invoicer: 'domain.invoicer',
  purchase: 'domain.purchase',
  supplier: 'domain.supplier',
  customer: 'domain.customer',
  cash: 'domain.cash',
  currentAccount: 'domain.currentAccount',
  inventory: 'domain.inventory',
  settings: 'domain.settings',
  service: 'domain.service',
  report: 'domain.report'
} as const;

export type DomainLabelKey = keyof typeof domainLabelPaths;

export function getDomainLabel(t: TranslateFn, key: DomainLabelKey) {
  return t(domainLabelPaths[key]);
}

export function getRoleLabel(t: TranslateFn, role: string) {
  const translated = t(`roles.${role}`);
  return translated === `roles.${role}` ? role : translated;
}

export function useDomainLabels() {
  const { t } = useI18n();

  return useMemo(() => {
    return (Object.keys(domainLabelPaths) as DomainLabelKey[]).reduce<Record<DomainLabelKey, string>>((accumulator, key) => {
      accumulator[key] = getDomainLabel(t, key);
      return accumulator;
    }, {} as Record<DomainLabelKey, string>);
  }, [t]);
}