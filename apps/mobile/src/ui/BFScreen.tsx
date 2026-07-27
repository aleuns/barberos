import type { PropsWithChildren } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StyleSheet, View } from 'react-native';
import { colors, spacing } from '../theme/tokens';
import { BFKeyboardAwareScrollView } from './BFKeyboardAwareScrollView';

type BFScreenProps = PropsWithChildren<{
  scrollable?: boolean;
}>

export function BFScreen({ children, scrollable = true }: BFScreenProps) {
  const content = scrollable
    ? (
        <BFKeyboardAwareScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {children}
        </BFKeyboardAwareScrollView>
      )
    : <View style={styles.content}>{children}</View>;

  return <SafeAreaView style={styles.safeArea}>{content}</SafeAreaView>;
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  content: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
});