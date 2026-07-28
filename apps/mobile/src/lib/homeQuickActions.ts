import type { ResolvedProductProfile, UserRole } from '@barberos/shared';
import { canAccessPermission } from '@barberos/shared';
import type { IconName, QuickActionFamily, QuickActionTone } from '@barberos/ui-foundation';
import { getMobileTerminology, resolveMobileQuickActions } from './mobileTerminology';

export type HomeQuickActionId =
  | 'agenda'
  | 'quick-sale'
  | 'create-appointment'
  | 'customers'
  | 'summary'
  | 'next-appointment';

export type HomeQuickActionDefinition = Readonly<{
  id: HomeQuickActionId;
  label: string;
  description: string;
  icon: IconName;
  tone: QuickActionTone;
  family: QuickActionFamily;
  accessibilityLabel: string;
}>;

type NextAppointment = Readonly<{
  customerName: string;
  time: string;
}>;

type ResolveHomeQuickActionsOptions = Readonly<{
  nextAppointment?: NextAppointment | null;
  profile: ResolvedProductProfile | null | undefined;
  role: UserRole | null;
}>;

function genderedNewLabel(singular: string) {
  return `${singular.toLocaleLowerCase('es-AR').endsWith('a') ? 'Nueva' : 'Nuevo'} ${singular.toLocaleLowerCase('es-AR')}`;
}

function isDefined<T>(value: T | null): value is T {
  return value !== null;
}

export function resolveHomeQuickActions({ nextAppointment, profile, role }: ResolveHomeQuickActionsOptions): HomeQuickActionDefinition[] {
  const terminology = getMobileTerminology(profile);
  const canOpenAgenda = canAccessPermission(role, 'appointments');
  const canOpenQuickSale = canAccessPermission(role, 'sales');
  const canOpenCustomers = canAccessPermission(role, 'customers');
  const canOpenSummary = canAccessPermission(role, 'dashboard');
  const recommended = resolveMobileQuickActions(profile, {
    agenda: canOpenAgenda,
    quickSale: canOpenQuickSale,
  });
  const agenda = recommended.find((action) => action.id === 'agenda');
  const quickSale = recommended.find((action) => action.id === 'quick-sale');

  if (role === 'BARBERO') {
    return [
      ...(agenda ? [{
        id: 'agenda',
        label: `Mi ${terminology.agendaLabel.toLocaleLowerCase('es-AR')}`,
        description: `Ver ${terminology.appointmentPlural.toLocaleLowerCase('es-AR')} del día`,
        icon: 'calendar',
        tone: 'primary',
        family: 'agenda',
        accessibilityLabel: `Abrir mi ${terminology.agendaLabel.toLocaleLowerCase('es-AR')}`,
      } satisfies HomeQuickActionDefinition] : []),
      ...(agenda && nextAppointment ? [{
        id: 'next-appointment',
        label: `Próxim${terminology.appointmentSingular.toLocaleLowerCase('es-AR').endsWith('a') ? 'a' : 'o'} ${terminology.appointmentSingular.toLocaleLowerCase('es-AR')}`,
        description: `${nextAppointment.time} · ${nextAppointment.customerName}`,
        icon: 'clock',
        tone: 'primary',
        family: 'agenda',
        accessibilityLabel: `Abrir ${terminology.appointmentSingular.toLocaleLowerCase('es-AR')} de las ${nextAppointment.time}`,
      } satisfies HomeQuickActionDefinition] : []),
    ];
  }

  const agendaAction = agenda ? {
    id: 'agenda',
    label: agenda.label,
    description: agenda.subtitle,
    icon: 'calendar',
    tone: role === 'CAJERO' ? 'neutral' : 'primary',
    family: 'agenda',
    accessibilityLabel: `${agenda.label}. ${agenda.subtitle}`,
  } satisfies HomeQuickActionDefinition : null;

  const quickSaleAction = quickSale ? {
    id: 'quick-sale',
    label: quickSale.label,
    description: quickSale.subtitle,
    icon: 'receipt',
    tone: 'primary',
    family: 'commerce',
    accessibilityLabel: `${quickSale.label}. ${quickSale.subtitle}`,
  } satisfies HomeQuickActionDefinition : null;

  const summaryAction = canOpenSummary ? {
    id: 'summary',
    label: role === 'CAJERO' ? terminology.cashSingular : 'Resumen',
    description: role === 'CAJERO' ? 'Actividad y caja del día' : 'Actividad y resultados',
    icon: 'chart',
    tone: role === 'CAJERO' || role === 'STOCK' ? 'primary' : 'neutral',
    family: 'summary',
    accessibilityLabel: `Abrir ${role === 'CAJERO' ? terminology.cashSingular.toLocaleLowerCase('es-AR') : 'resumen'}`,
  } satisfies HomeQuickActionDefinition : null;

  if (role === 'CAJERO') {
    return [quickSaleAction, summaryAction, agendaAction].filter(isDefined);
  }

  if (role === 'STOCK') {
    return summaryAction ? [summaryAction] : [];
  }

  const canManageOperation = role === 'OWNER' || role === 'ADMIN';
  const createAppointmentAction = canManageOperation && agenda ? {
    id: 'create-appointment',
    label: genderedNewLabel(terminology.appointmentSingular),
    description: `Alta guiada de ${terminology.appointmentSingular.toLocaleLowerCase('es-AR')}`,
    icon: 'calendar',
    tone: quickSale ? 'neutral' : 'primary',
    family: 'agenda',
    accessibilityLabel: `Crear ${terminology.appointmentSingular.toLocaleLowerCase('es-AR')}`,
  } satisfies HomeQuickActionDefinition : null;

  const customersAction = canOpenCustomers ? {
    id: 'customers',
    label: terminology.customerPlural,
    description: `Ver y buscar ${terminology.customerPlural.toLocaleLowerCase('es-AR')}`,
    icon: 'user',
    tone: 'neutral',
    family: 'customers',
    accessibilityLabel: `Abrir ${terminology.customerPlural.toLocaleLowerCase('es-AR')}`,
  } satisfies HomeQuickActionDefinition : null;

  return [agendaAction, quickSaleAction, createAppointmentAction, customersAction, summaryAction]
    .filter(isDefined);
}