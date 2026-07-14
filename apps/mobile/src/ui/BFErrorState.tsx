import { StyleSheet, Text } from 'react-native';
import { BFButton } from './BFButton';
import { BFCard } from './BFCard';
import { colors, spacing } from '../theme/tokens';

type BFErrorStateProps = {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function BFErrorState({ title, description, actionLabel, onAction }: BFErrorStateProps) {
  return (
    <BFCard>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
      {actionLabel && onAction ? <BFButton label={actionLabel} onPress={onAction} variant="secondary" /> : null}
    </BFCard>
  );
}

const styles = StyleSheet.create({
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