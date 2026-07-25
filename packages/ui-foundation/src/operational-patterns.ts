import type { IconName } from './icons';
import type { ThemeName } from './themes';

export const badgeTones = ['neutral', 'info', 'success', 'warning', 'danger'] as const;
export type BadgeTone = (typeof badgeTones)[number];

export const viewStateKinds = ['loading', 'empty', 'error', 'confirmation'] as const;
export type ViewStateKind = (typeof viewStateKinds)[number];

export const actionHierarchies = ['primary', 'secondary', 'destructive'] as const;
export type ActionHierarchy = (typeof actionHierarchies)[number];

export type OperationalAction<Id extends string = string> = Readonly<{
  id: Id;
  label: string;
  icon: IconName;
  hierarchy: ActionHierarchy;
  disabled?: boolean;
  accessibilityLabel?: string;
}>;

export type ContextSelectorOption = Readonly<{
  id: string | null;
  label: string;
  selected: boolean;
  disabled?: boolean;
}>;

export type AppointmentCardVariant = 'compact' | 'comfortable';

export const guidedFlowStepStatuses = ['upcoming', 'current', 'completed'] as const;
export type GuidedFlowStepStatus = (typeof guidedFlowStepStatuses)[number];

export type GuidedFlowStep<Id extends string = string> = Readonly<{
  id: Id;
  label: string;
  status: GuidedFlowStepStatus;
}>;

export const selectionOptionStates = ['idle', 'selected', 'disabled'] as const;
export type SelectionOptionState = (typeof selectionOptionStates)[number];

export const disclosureSectionStates = ['collapsed', 'expanded', 'editing'] as const;
export type DisclosureSectionState = (typeof disclosureSectionStates)[number];

export type BottomNavigationDestination<Id extends string = string> = Readonly<{
  id: Id;
  label: string;
  icon: IconName;
}>;

export function resolveThemeNameForArea(areaSlug?: string | null): ThemeName {
  if (areaSlug === 'estetica-y-bienestar') {
    return 'turnosalon';
  }

  if (['salud', 'salud-mental', 'rehabilitacion', 'legal', 'veterinaria'].includes(areaSlug ?? '')) {
    return 'turnoconsulta';
  }

  return 'turnogestor';
}

export function defineOperationalActions<const Actions extends readonly OperationalAction[]>(actions: Actions): Actions {
  const ids = new Set<string>();
  let primaryCount = 0;

  for (const action of actions) {
    if (ids.has(action.id)) {
      throw new Error(`OperationalAction id duplicado: ${action.id}`);
    }
    ids.add(action.id);
    if (action.hierarchy === 'primary') {
      primaryCount += 1;
    }
  }

  if (primaryCount > 1) {
    throw new Error('Un grupo operativo no puede exponer más de una acción primaria.');
  }

  return actions;
}

export function defineGuidedFlowSteps<const Steps extends readonly GuidedFlowStep[]>(steps: Steps): Steps {
  const ids = new Set<string>();
  let currentCount = 0;

  for (const step of steps) {
    if (ids.has(step.id)) {
      throw new Error(`GuidedFlowStep id duplicado: ${step.id}`);
    }
    ids.add(step.id);
    if (step.status === 'current') {
      currentCount += 1;
    }
  }

  if (steps.length > 0 && currentCount !== 1) {
    throw new Error('Un flujo guiado debe tener exactamente un paso actual.');
  }

  return steps;
}
