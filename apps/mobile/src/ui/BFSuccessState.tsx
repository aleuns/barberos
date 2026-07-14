import type { PropsWithChildren } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BFCard } from './BFCard';
import { colors, spacing } from '../theme/tokens';

type BFSuccessStateProps = PropsWithChildren<{
  eyebrow?: string;
  title: string;
  description: string;
}>;

export function BFSuccessState({ eyebrow, title, description, children }: BFSuccessStateProps) {
  return (
    <BFCard>
      <View style={styles.copy}>
        {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
      </View>
      {children}
    </BFCard>
  );
}

const styles = StyleSheet.create({
  copy: {
    gap: spacing.xs,
  },
  eyebrow: {
    color: colors.success,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  title: {
    color: colors.ink,
    fontSize: 26,
    fontWeight: '800',
  },
  description: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 22,
  },
});