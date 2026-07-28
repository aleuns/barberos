import type { IconName } from './icons';

export type QuickActionTone = 'primary' | 'neutral';

export type QuickActionFamily =
  | 'agenda'
  | 'commerce'
  | 'customers'
  | 'summary'
  | 'services'
  | 'team'
  | 'alerts'
  | 'settings';

export const quickActionPalettes: Record<QuickActionFamily, Readonly<{ background: string; foreground: string }>> = {
  agenda: { background: '#dcefeb', foreground: '#176b5a' },
  commerce: { background: '#f8e6d2', foreground: '#965019' },
  customers: { background: '#dcebf5', foreground: '#28658f' },
  summary: { background: '#e0efe2', foreground: '#347247' },
  services: { background: '#ece5f5', foreground: '#66508a' },
  team: { background: '#e1eaf5', foreground: '#3e638b' },
  alerts: { background: '#f8e8c9', foreground: '#8a5a16' },
  settings: { background: '#eee9e1', foreground: '#655d52' },
};

export type QuickAction<Id extends string = string> = Readonly<{
  id: Id;
  label: string;
  description?: string;
  icon: IconName;
  tone?: QuickActionTone;
  family?: QuickActionFamily;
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
