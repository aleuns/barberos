import { StyleSheet, Text, View } from 'react-native';
import { BFCard } from './BFCard';
import { colors, spacing } from '../theme/tokens';

type BFMetricCardProps = {
  label: string;
  value: string;
  helper?: string;
};

export function BFMetricCard({ label, value, helper }: BFMetricCardProps) {
  return (
    <BFCard>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
      {helper ? <Text style={styles.helper}>{helper}</Text> : null}
    </BFCard>
  );
}

const styles = StyleSheet.create({
  label: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  value: {
    color: colors.ink,
    fontSize: 28,
    fontWeight: '800',
  },
  helper: {
    marginTop: spacing.xs,
    color: colors.muted,
    fontSize: 14,
  },
});