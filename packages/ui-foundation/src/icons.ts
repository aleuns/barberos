export const iconNames = ['calendar', 'receipt'] as const;

export type IconName = (typeof iconNames)[number];

export function isIconName(value: string): value is IconName {
  return iconNames.includes(value as IconName);
}
