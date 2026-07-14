import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { BFCard } from './BFCard';
import { colors, spacing } from '../theme/tokens';

type BFLoadingStateProps = {
  title: string;
  description: string;
};

export function BFLoadingState({ title, description }: BFLoadingStateProps) {
  return (
    <BFCard>
      <View style={styles.row}>
        <ActivityIndicator color={colors.ink} />
        <View style={styles.copy}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.description}>{description}</Text>
        </View>
      </View>
    </BFCard>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  copy: {
    flex: 1,
    gap: spacing.xs,
  },
  title: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '800',
  },
  description: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
  },
});