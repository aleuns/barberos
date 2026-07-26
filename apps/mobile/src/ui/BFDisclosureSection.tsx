import type { DisclosureSectionState, IconName } from '@barberos/ui-foundation';
import type { PropsWithChildren } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radii, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFIcon } from './BFIcon';

type Props = PropsWithChildren<{
  title: string;
  summary: string;
  icon: IconName;
  state: DisclosureSectionState;
  onPress: () => void;
}>;

export function BFDisclosureSection({ children, icon, onPress, state, summary, title }: Props) {
  const { theme } = useBFTheme();
  const expanded = state !== 'collapsed';

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.surfaceStrong, borderColor: theme.colors.border }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={onPress} style={styles.header}>
        <View style={[styles.icon, { backgroundColor: theme.colors.primarySoft }]}>
          <BFIcon color={theme.colors.primary} name={icon} size={20} />
        </View>
        <View style={styles.copy}>
          <Text style={[styles.title, { color: theme.colors.text }]}>{title}</Text>
          <Text numberOfLines={expanded ? 2 : 1} style={[styles.summary, { color: theme.colors.textMuted }]}>{summary}</Text>
        </View>
        <View style={{ transform: [{ rotate: expanded ? '90deg' : '0deg' }] }}>
          <BFIcon color={theme.colors.textMuted} name="chevron-right" size={20} />
        </View>
      </Pressable>
      {expanded ? <View style={[styles.content, { borderTopColor: theme.colors.border }]}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { borderRadius: radii.md, borderWidth: 1, overflow: 'hidden' },
  header: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, minHeight: 68, padding: spacing.md },
  icon: { alignItems: 'center', borderRadius: radii.sm, height: 40, justifyContent: 'center', width: 40 },
  copy: { flex: 1, gap: 3 },
  title: { fontSize: 16, fontWeight: '900' },
  summary: { fontSize: 13, lineHeight: 18 },
  content: { borderTopWidth: 1, gap: spacing.md, padding: spacing.md },
});
