import { StyleSheet, Text, View } from 'react-native';
import { radii, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';

type BFChipProps = {
  label: string;
  tone?: 'default' | 'accent' | 'muted';
};

export function BFChip({ label, tone = 'default' }: BFChipProps) {
  const { theme } = useBFTheme();
  const colors = theme.colors;

  return (
    <View
      style={[
        styles.base,
        tone === 'accent'
          ? { backgroundColor: colors.primary }
          : tone === 'muted'
            ? { backgroundColor: colors.primarySoft }
            : { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 },
      ]}
    >
      <Text style={[styles.label, { color: tone === 'accent' ? colors.onPrimary : colors.text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignSelf: 'flex-start',
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
});