import type { OperationalAction } from '@barberos/ui-foundation';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { touchTargets } from '@barberos/ui-foundation';
import { radii, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFIcon } from './BFIcon';

type ActionWithHandler = OperationalAction & {
  onPress: () => void;
  loading?: boolean;
};

type BFActionBarProps = {
  actions: readonly ActionWithHandler[];
};

export function BFActionBar({ actions }: BFActionBarProps) {
  const { theme } = useBFTheme();
  const colors = theme.colors;

  return (
    <View style={[styles.root, { backgroundColor: colors.surfaceStrong, borderColor: colors.border }]}>
      {actions.map((action) => {
        const primary = action.hierarchy === 'primary';
        const destructive = action.hierarchy === 'destructive';
        return (
          <Pressable
            key={action.id}
            accessibilityLabel={action.accessibilityLabel ?? action.label}
            accessibilityRole="button"
            disabled={action.disabled || action.loading}
            onPress={action.onPress}
            style={({ pressed }) => [
              styles.action,
              {
                backgroundColor: primary
                  ? colors.primary
                  : destructive
                    ? colors.dangerSoft
                    : colors.background,
                borderColor: primary ? colors.primary : colors.border,
              },
              (action.disabled || action.loading) ? styles.disabled : null,
              pressed ? styles.pressed : null,
            ]}
          >
            <BFIcon
              color={primary ? colors.onPrimary : destructive ? colors.danger : colors.text}
              name={action.icon}
              size={20}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                { color: primary ? colors.onPrimary : destructive ? colors.danger : colors.text },
              ]}
            >
              {action.loading ? 'Procesando…' : action.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    borderRadius: radii.lg,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.sm,
  },
  action: {
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    minHeight: touchTargets.comfortable,
    paddingHorizontal: spacing.sm,
  },
  label: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '800',
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.72,
  },
});
