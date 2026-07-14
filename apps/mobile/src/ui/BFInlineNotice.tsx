import { StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing } from '../theme/tokens';

type BFInlineNoticeProps = {
  tone?: 'info' | 'warning' | 'success' | 'danger';
  title?: string;
  description: string;
};

export function BFInlineNotice({ tone = 'info', title, description }: BFInlineNoticeProps) {
  return (
    <View style={[styles.base, tone === 'info' && styles.info, tone === 'warning' && styles.warning, tone === 'success' && styles.success, tone === 'danger' && styles.danger]}>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      <Text style={styles.description}>{description}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.xs,
  },
  info: {
    backgroundColor: colors.infoSoft,
    borderColor: colors.info,
  },
  warning: {
    backgroundColor: colors.warningSoft,
    borderColor: colors.warning,
  },
  success: {
    backgroundColor: colors.successSoft,
    borderColor: colors.success,
  },
  danger: {
    backgroundColor: colors.dangerSoft,
    borderColor: colors.danger,
  },
  title: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  description: {
    color: colors.ink,
    fontSize: 14,
    lineHeight: 20,
  },
});