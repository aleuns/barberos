import type { ViewStateKind } from '@barberos/ui-foundation';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFButton } from './BFButton';
import { BFCard } from './BFCard';
import { BFIcon } from './BFIcon';

type BFViewStateProps = {
  kind: ViewStateKind;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function BFViewState({
  actionLabel,
  description,
  kind,
  onAction,
  title,
}: BFViewStateProps) {
  const { theme } = useBFTheme();
  const colors = theme.colors;

  return (
    <BFCard>
      <View style={styles.iconRow}>
        {kind === 'loading'
          ? <ActivityIndicator color={colors.primary} size="small" />
          : (
            <BFIcon
              color={kind === 'error' ? colors.danger : kind === 'confirmation' ? colors.success : colors.primary}
              name={kind === 'error' ? 'close' : kind === 'confirmation' ? 'check' : 'calendar'}
              size={26}
            />
          )}
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.description, { color: colors.textMuted }]}>{description}</Text>
      {actionLabel && onAction ? <BFButton label={actionLabel} onPress={onAction} variant="secondary" /> : null}
    </BFCard>
  );
}

const styles = StyleSheet.create({
  iconRow: {
    minHeight: 28,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  description: {
    fontSize: 14,
    lineHeight: 21,
    marginTop: -spacing.xs,
  },
});
