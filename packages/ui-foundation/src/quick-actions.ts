import type { IconName } from './icons';

export type QuickActionTone = 'primary' | 'neutral';

export type QuickAction<Id extends string = string> = Readonly<{
  id: Id;
  label: string;
  description?: string;
  icon: IconName;
  tone?: QuickActionTone;
  accessibilityLabel?: string;
}>;

export function defineQuickActions<const Actions extends readonly QuickAction[]>(actions: Actions): Actions {
  const ids = new Set<string>();

  for (const action of actions) {
    if (ids.has(action.id)) {
      throw new Error(`QuickAction id duplicado: ${action.id}`);
    }
    ids.add(action.id);
  }

  return actions;
}
