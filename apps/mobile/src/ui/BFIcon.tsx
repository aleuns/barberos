import { Ionicons } from '@expo/vector-icons';
import type { IconName } from '@barberos/ui-foundation';
import type { ComponentProps } from 'react';
import { useBFTheme } from '../theme/BFThemeProvider';

type BFIconProps = {
  name: IconName;
  size?: number;
  color?: string;
};

type IoniconName = ComponentProps<typeof Ionicons>['name'];

const iconMap: Record<IconName, IoniconName> = {
  home: 'home-outline',
  chart: 'bar-chart-outline',
  calendar: 'calendar-outline',
  receipt: 'receipt-outline',
  bell: 'notifications-outline',
  'chevron-down': 'chevron-down',
  'chevron-right': 'chevron-forward',
  clock: 'time-outline',
  location: 'location-outline',
  user: 'person-outline',
  more: 'ellipsis-horizontal',
  refresh: 'refresh',
  check: 'checkmark-circle-outline',
  close: 'close',
};

export function BFIcon({ name, size = 24, color }: BFIconProps) {
  const { theme } = useBFTheme();

  return (
    <Ionicons
      accessibilityElementsHidden
      color={color ?? theme.colors.text}
      importantForAccessibility="no-hide-descendants"
      name={iconMap[name]}
      size={size}
    />
  );
}
