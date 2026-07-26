import { ScrollView, Pressable, StyleSheet, Text } from 'react-native';
import { radii, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';

export type BFDateRailItem = {
  id: string;
  dateLabel: string;
  metricLabel: string;
  accessibilityLabel?: string;
  disabled?: boolean;
};

type BFDateRailProps = {
  items: readonly BFDateRailItem[];
  selectedId: string;
  onSelect: (id: string) => void;
};

export function BFDateRail({ items, onSelect, selectedId }: BFDateRailProps) {
  const { theme } = useBFTheme();
  const colors = theme.colors;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      horizontal
      showsHorizontalScrollIndicator={false}
    >
      {items.map((item) => {
        const selected = item.id === selectedId;
        return (
          <Pressable
            key={item.id}
            accessibilityLabel={item.accessibilityLabel ?? `${item.dateLabel}, ${item.metricLabel}`}
            accessibilityRole="button"
            accessibilityState={{ disabled: item.disabled, selected }}
            disabled={item.disabled}
            onPress={() => onSelect(item.id)}
            style={({ pressed }) => [
              styles.item,
              {
                backgroundColor: selected ? colors.primarySoft : colors.surfaceStrong,
                borderColor: selected ? colors.primary : colors.border,
              },
              item.disabled ? styles.disabled : null,
              pressed ? styles.pressed : null,
            ]}
          >
            <Text numberOfLines={1} style={[styles.date, { color: selected ? colors.primary : colors.text }]}>{item.dateLabel}</Text>
            <Text numberOfLines={1} style={[styles.metric, { color: colors.textMuted }]}>{item.metricLabel}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.xs,
    paddingHorizontal: 1,
  },
  item: {
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 60,
    paddingHorizontal: spacing.sm,
    width: 102,
  },
  date: {
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 18,
  },
  metric: {
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
  },
  disabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.72,
  },
});
