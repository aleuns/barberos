import { StyleSheet, Text, View } from 'react-native';
import { BFCard } from './BFCard';
import { colors, spacing } from '../theme/tokens';

type BFEmptyStateProps = {
  title: string;
  description: string;
};

export function BFEmptyState({ title, description }: BFEmptyStateProps) {
  return (
    <BFCard>
      <View style={styles.dot} />
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
    </BFCard>
  );
}

const styles = StyleSheet.create({
  dot: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.accentSoft,
  },
  title: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '800',
  },
  description: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 22,
    marginTop: spacing.xs,
  },
});