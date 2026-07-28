import type { QuickAction } from '@barberos/ui-foundation';
import { quickActionPalettes, touchTargets } from '@barberos/ui-foundation';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { radii, spacing } from '../theme/tokens';
import { BFIcon } from './BFIcon';
import { useBFTheme } from '../theme/BFThemeProvider';

export type BFQuickActionItem = QuickAction & {
  onPress: () => void;
};

type BFQuickActionRailProps = {
  actions: readonly BFQuickActionItem[];
  layout?: 'grid' | 'rail';
};

function QuickActionCard({ action, layout }: { action: BFQuickActionItem; layout: 'grid' | 'rail' }) {
  const { theme } = useBFTheme();
  const themeColors = theme.colors;
  const palette = action.family ? quickActionPalettes[action.family] : null;
  const isPrimary = action.tone === 'primary';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={action.accessibilityLabel ?? `${action.label}. ${action.description ?? ''}`.trim()}
      onPress={action.onPress}
      style={({ pressed }) => [
        styles.action,
        layout === 'grid' ? styles.gridAction : styles.railAction,
        isPrimary ? styles.primaryAction : styles.secondaryAction,
        {
          backgroundColor: palette?.background ?? (isPrimary ? themeColors.primarySoft : themeColors.surface),
          borderColor: palette?.foreground ?? (isPrimary ? themeColors.primary : themeColors.border),
        },
        pressed ? styles.actionPressed : null,
      ]}
    >
      <View style={[
        styles.iconFrame,
        isPrimary ? styles.primaryIconFrame : styles.secondaryIconFrame,
        { backgroundColor: themeColors.surfaceStrong },
      ]}>
        <BFIcon
          name={action.icon}
          color={palette?.foreground ?? (isPrimary ? themeColors.primary : themeColors.text)}
          size={isPrimary ? 28 : 23}
        />
      </View>
      <Text numberOfLines={1} style={[styles.label, { color: themeColors.text }]}>{action.label}</Text>
      {action.description ? (
        <Text numberOfLines={2} style={[styles.description, { color: themeColors.textMuted }]}>
          {action.description}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function BFQuickActionRail({ actions, layout = 'rail' }: BFQuickActionRailProps) {

  if (actions.length === 0) {
    return null;
  }

  if (layout === 'grid') {
    return (
      <View style={styles.grid}>
        {actions.map((action) => <QuickActionCard key={action.id} action={action} layout="grid" />)}
      </View>
    );
  }

  return (
    <ScrollView
      horizontal
      contentContainerStyle={styles.content}
      showsHorizontalScrollIndicator={false}
    >
      {actions.map((action) => <QuickActionCard key={action.id} action={action} layout="rail" />)}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.sm,
    paddingRight: spacing.md,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  action: {
    borderWidth: 1,
    borderRadius: radii.lg,
    gap: spacing.xs,
  },
  gridAction: {
    flexBasis: '48%',
    minWidth: 0,
    padding: spacing.sm,
  },
  railAction: {
    width: 148,
    minHeight: 132,
    padding: spacing.md,
  },
  primaryAction: {
    minHeight: 116,
    borderWidth: 1.5,
  },
  secondaryAction: {
    minHeight: 104,
  },
  actionPressed: {
    transform: [{ scale: 0.98 }],
  },
  iconFrame: {
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryIconFrame: {
    width: 52,
    height: 52,
    marginBottom: spacing.xs,
  },
  secondaryIconFrame: {
    width: touchTargets.minimum,
    height: touchTargets.minimum,
  },
  label: {
    fontSize: 15,
    fontWeight: '800',
  },
  description: {
    fontSize: 12,
    lineHeight: 16,
  },
});
