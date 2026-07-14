import type { PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radii, shadows, spacing } from '../theme/tokens';

export function BFCard({ children }: PropsWithChildren) {
  return <View style={styles.card}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surfaceStrong,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.card,
  },
});