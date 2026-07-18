import type { IconName } from '@barberos/ui-foundation';
import { StyleSheet, View } from 'react-native';
import { colors } from '../theme/tokens';

type BFIconProps = {
  name: IconName;
  size?: number;
  color?: string;
};

function assertNeverIcon(name: never): never {
  throw new Error(`Icono BF sin implementación: ${String(name)}`);
}

export function BFIcon({ name, size = 24, color = colors.ink }: BFIconProps) {
  const strokeWidth = Math.max(1.5, size / 12);

  switch (name) {
    case 'receipt':
      return (
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={{ width: size, height: size }}
      >
        <View
          style={[
            styles.receiptFrame,
            {
              borderColor: color,
              borderWidth: strokeWidth,
              borderRadius: size * 0.1,
              height: size * 0.84,
              left: size * 0.16,
              top: size * 0.08,
              width: size * 0.68,
            },
          ]}
        />
        {[0.34, 0.5, 0.66].map((top) => (
          <View
            key={top}
            style={[
              styles.receiptLine,
              {
                backgroundColor: color,
                height: strokeWidth,
                left: size * 0.29,
                top: size * top,
                width: size * 0.42,
              },
            ]}
          />
        ))}
      </View>
      );
    case 'calendar':
      return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
    >
      <View
        style={[
          styles.calendarFrame,
          {
            borderColor: color,
            borderWidth: strokeWidth,
            borderRadius: size * 0.12,
            height: size * 0.74,
            left: size * 0.08,
            top: size * 0.18,
            width: size * 0.84,
          },
        ]}
      />
      <View style={[styles.calendarDivider, { backgroundColor: color, height: strokeWidth, left: size * 0.09, top: size * 0.4, width: size * 0.82 }]} />
      <View style={[styles.calendarPin, { backgroundColor: color, borderRadius: strokeWidth, height: size * 0.22, left: size * 0.27, top: size * 0.04, width: strokeWidth }]} />
      <View style={[styles.calendarPin, { backgroundColor: color, borderRadius: strokeWidth, height: size * 0.22, right: size * 0.27, top: size * 0.04, width: strokeWidth }]} />
    </View>
      );
    default:
      return assertNeverIcon(name);
  }
}

const styles = StyleSheet.create({
  calendarFrame: {
    position: 'absolute',
  },
  calendarDivider: {
    position: 'absolute',
  },
  calendarPin: {
    position: 'absolute',
  },
  receiptFrame: {
    position: 'absolute',
  },
  receiptLine: {
    position: 'absolute',
  },
});
