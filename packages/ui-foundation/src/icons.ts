export const iconNames = [
  'home',
  'chart',
  'calendar',
  'receipt',
  'bell',
  'chevron-down',
  'chevron-right',
  'clock',
  'location',
  'user',
  'more',
  'refresh',
  'check',
  'close',
] as const;

export type IconName = (typeof iconNames)[number];

export function isIconName(value: string): value is IconName {
  return iconNames.includes(value as IconName);
}
