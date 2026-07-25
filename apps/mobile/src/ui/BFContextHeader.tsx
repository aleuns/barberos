import { Pressable, StyleSheet, Text, View } from 'react-native';
import { touchTargets } from '@barberos/ui-foundation';
import { radii, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFIcon } from './BFIcon';

type BFContextHeaderProps = {
  eyebrow: string;
  title: string;
  contextLabel: string;
  canChangeContext: boolean;
  unreadCount: number;
  onContextPress: () => void;
  onNotificationsPress: () => void;
};

export function BFContextHeader({
  canChangeContext,
  contextLabel,
  eyebrow,
  onContextPress,
  onNotificationsPress,
  title,
  unreadCount,
}: BFContextHeaderProps) {
  const { theme } = useBFTheme();
  const colors = theme.colors;
  const visibleCount = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <View style={styles.root}>
      <View style={styles.copy}>
        <Text style={[styles.eyebrow, { color: colors.primary }]}>{eyebrow}</Text>
        <Text numberOfLines={2} style={[styles.title, { color: colors.text }]}>{title}</Text>
        <Pressable
          accessibilityLabel={`Contexto actual: ${contextLabel}${canChangeContext ? '. Cambiar Sucursal' : ''}`}
          accessibilityRole="button"
          disabled={!canChangeContext}
          onPress={onContextPress}
          style={({ pressed }) => [
            styles.context,
            { backgroundColor: colors.surfaceStrong, borderColor: colors.border },
            pressed ? styles.pressed : null,
          ]}
        >
          <BFIcon color={colors.primary} name="location" size={18} />
          <Text numberOfLines={1} style={[styles.contextLabel, { color: colors.text }]}>{contextLabel}</Text>
          {canChangeContext ? <BFIcon color={colors.textMuted} name="chevron-down" size={18} /> : null}
        </Pressable>
      </View>
      <Pressable
        accessibilityLabel={`${unreadCount} notificaciones sin leer`}
        accessibilityRole="button"
        onPress={onNotificationsPress}
        style={({ pressed }) => [
          styles.notification,
          { backgroundColor: colors.surfaceStrong, borderColor: colors.border },
          pressed ? styles.pressed : null,
        ]}
      >
        <BFIcon name="bell" />
        {unreadCount > 0 ? (
          <View style={[styles.badge, { backgroundColor: colors.danger }]}>
            <Text style={[styles.badgeText, { color: colors.onPrimary }]}>{visibleCount}</Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
  },
  copy: {
    flex: 1,
    gap: spacing.xs,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  title: {
    fontSize: 28,
    fontWeight: '900',
    lineHeight: 33,
  },
  context: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: radii.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.xs,
    maxWidth: '100%',
    minHeight: touchTargets.minimum,
    paddingHorizontal: spacing.md,
  },
  contextLabel: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '700',
  },
  notification: {
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    height: touchTargets.comfortable,
    justifyContent: 'center',
    width: touchTargets.comfortable,
  },
  badge: {
    alignItems: 'center',
    borderRadius: radii.pill,
    justifyContent: 'center',
    minHeight: 20,
    minWidth: 20,
    paddingHorizontal: 5,
    position: 'absolute',
    right: -5,
    top: -5,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '900',
  },
  pressed: {
    opacity: 0.74,
  },
});
