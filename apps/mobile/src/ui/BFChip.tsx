import { StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing } from '../theme/tokens';

type BFChipProps = {
  label: string;
  tone?: 'default' | 'accent' | 'muted';
};

export function BFChip({ label, tone = 'default' }: BFChipProps) {
  return (
    <View style={[styles.base, tone === 'accent' ? styles.accent : tone === 'muted' ? styles.muted : styles.default]}>
      <Text style={[styles.label, tone === 'accent' ? styles.labelAccent : styles.labelDefault]}>{label}</Text>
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
  default: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  accent: {
    backgroundColor: colors.chipDark,
  },
  muted: {
    backgroundColor: colors.accentSoft,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
  labelDefault: {
    color: colors.ink,
  },
  labelAccent: {
    color: '#fff',
  },
});