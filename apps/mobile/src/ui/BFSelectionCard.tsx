import type { IconName, SelectionOptionState } from '@barberos/ui-foundation';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radii, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFIcon } from './BFIcon';

type BFSelectionCardProps = {
  title: string;
  subtitle?: string;
  state?: SelectionOptionState;
  icon?: IconName;
  onPress: () => void;
  accessibilityLabel?: string;
};

export function BFSelectionCard({
  accessibilityLabel,
  icon,
  onPress,
  state = 'idle',
  subtitle,
  title,
}: BFSelectionCardProps) {
  const { theme } = useBFTheme();
  const colors = theme.colors;
  const selected = state === 'selected';
  const disabled = state === 'disabled';

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.root,
        {
          backgroundColor: selected ? colors.primarySoft : colors.surfaceStrong,
          borderColor: selected ? colors.primary : colors.border,
        },
        disabled ? styles.disabled : null,
        pressed ? styles.pressed : null,
      ]}
    >
      {icon ? (
        <View style={[styles.iconBox, { backgroundColor: colors.background }]}>
          <BFIcon color={selected ? colors.primary : colors.textMuted} name={icon} size={20} />
        </View>
      ) : null}
      <View style={styles.copy}>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        {subtitle ? <Text style={[styles.subtitle, { color: colors.textMuted }]}>{subtitle}</Text> : null}
      </View>
      {selected ? <BFIcon color={colors.primary} name="check" size={22} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    minHeight: 62,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  iconBox: {
    alignItems: 'center',
    borderRadius: radii.sm,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  copy: {
    flex: 1,
    gap: 3,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 21,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  disabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.72,
  },
});
