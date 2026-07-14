import { Pressable, StyleSheet, Text } from 'react-native';
import { colors, radii, spacing } from '../theme/tokens';

type BFPaymentMethodCardProps = {
  label: string;
  hint?: string;
  selected?: boolean;
  onPress: () => void;
};

export function BFPaymentMethodCard({ label, hint, selected = false, onPress }: BFPaymentMethodCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        selected ? styles.selected : null,
        pressed ? styles.pressed : null,
      ]}
    >
      <Text style={styles.title}>{label}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: spacing.md,
    gap: spacing.xs,
  },
  selected: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  pressed: {
    transform: [{ scale: 0.99 }],
  },
  title: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '800',
  },
  hint: {
    color: colors.muted,
    fontSize: 13,
  },
});