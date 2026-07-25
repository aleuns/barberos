import type { QuickAction } from '@barberos/ui-foundation';
import { touchTargets } from '@barberos/ui-foundation';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { radii, spacing } from '../theme/tokens';
import { BFIcon } from './BFIcon';
import { useBFTheme } from '../theme/BFThemeProvider';

export type BFQuickActionItem = QuickAction & {
  onPress: () => void;
};

type BFQuickActionRailProps = {
  actions: readonly BFQuickActionItem[];
};

export function BFQuickActionRail({ actions }: BFQuickActionRailProps) {
  const { theme } = useBFTheme();
  const themeColors = theme.colors;

  if (actions.length === 0) {
    return null;
  }

  return (
    <ScrollView
      horizontal
      contentContainerStyle={styles.content}
      showsHorizontalScrollIndicator={false}
    >
      {actions.map((action) => (
        <Pressable
          key={action.id}
          accessibilityRole="button"
          accessibilityLabel={action.accessibilityLabel ?? `${action.label}. ${action.description ?? ''}`.trim()}
          onPress={action.onPress}
          style={({ pressed }) => [
            styles.action,
            {
              backgroundColor: action.tone === 'primary' ? themeColors.primarySoft : themeColors.surface,
              borderColor: action.tone === 'primary' ? themeColors.primary : themeColors.border,
            },
            pressed ? styles.actionPressed : null,
          ]}
        >
          <View style={[
            styles.iconFrame,
            { backgroundColor: action.tone === 'primary' ? themeColors.surfaceStrong : themeColors.background },
          ]}>
            <BFIcon name={action.icon} color={action.tone === 'primary' ? themeColors.primary : themeColors.text} />
          </View>
          <Text style={[styles.label, { color: themeColors.text }]}>{action.label}</Text>
          {action.description ? <Text style={[styles.description, { color: themeColors.textMuted }]}>{action.description}</Text> : null}
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.sm,
    paddingRight: spacing.md,
  },
  action: {
    width: 148,
    minHeight: 132,
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.xs,
  },
  actionPressed: {
    transform: [{ scale: 0.98 }],
  },
  iconFrame: {
    width: touchTargets.comfortable,
    height: touchTargets.comfortable,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  label: {
    fontSize: 16,
    fontWeight: '800',
  },
  description: {
    fontSize: 13,
    lineHeight: 18,
  },
});
