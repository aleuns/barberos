import type { QuickAction } from '@barberos/ui-foundation';
import { touchTargets } from '@barberos/ui-foundation';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing } from '../theme/tokens';
import { BFIcon } from './BFIcon';

export type BFQuickActionItem = QuickAction & {
  onPress: () => void;
};

type BFQuickActionRailProps = {
  actions: readonly BFQuickActionItem[];
};

export function BFQuickActionRail({ actions }: BFQuickActionRailProps) {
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
            action.tone === 'primary' ? styles.actionPrimary : styles.actionNeutral,
            pressed ? styles.actionPressed : null,
          ]}
        >
          <View style={[styles.iconFrame, action.tone === 'primary' ? styles.iconFramePrimary : styles.iconFrameNeutral]}>
            <BFIcon name={action.icon} color={action.tone === 'primary' ? colors.accent : colors.ink} />
          </View>
          <Text style={styles.label}>{action.label}</Text>
          {action.description ? <Text style={styles.description}>{action.description}</Text> : null}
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
  actionPrimary: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  actionNeutral: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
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
  iconFramePrimary: {
    backgroundColor: colors.surfaceStrong,
  },
  iconFrameNeutral: {
    backgroundColor: colors.background,
  },
  label: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '800',
  },
  description: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
  },
});
