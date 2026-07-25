import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { radii, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';

type BFButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost';
  disabled?: boolean;
  loading?: boolean;
};

export function BFButton({ label, onPress, variant = 'primary', disabled = false, loading = false }: BFButtonProps) {
  const { theme } = useBFTheme();
  const colors = theme.colors;
  const primary = variant === 'primary';

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: primary
            ? colors.primary
            : variant === 'secondary'
              ? colors.primarySoft
              : 'transparent',
          borderColor: primary ? colors.primary : colors.border,
          borderWidth: variant === 'ghost' ? 1 : 0,
        },
        pressed && !disabled && !loading ? styles.pressed : null,
        (disabled || loading) ? styles.disabled : null,
      ]}
    >
      {loading
        ? <ActivityIndicator color={primary ? colors.onPrimary : colors.text} />
        : <Text style={[styles.label, { color: primary ? colors.onPrimary : colors.text }]}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    borderRadius: radii.md,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: spacing.lg,
  },
  disabled: {
    opacity: 0.55,
  },
  pressed: {
    transform: [{ scale: 0.985 }],
  },
  label: {
    fontSize: 16,
    fontWeight: '700',
  },
});
