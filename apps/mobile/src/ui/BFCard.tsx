import type { PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';
import { radii, shadows, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';

export function BFCard({ children }: PropsWithChildren) {
  const { theme } = useBFTheme();

  return (
    <View style={[
      styles.card,
      {
        backgroundColor: theme.colors.surfaceStrong,
        borderColor: theme.colors.border,
      },
    ]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.lg,
    borderWidth: 1,
    gap: spacing.md,
    padding: spacing.lg,
    ...shadows.card,
  },
});
