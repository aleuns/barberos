import type { PropsWithChildren } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radii, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFIcon } from './BFIcon';

type BFBottomSheetProps = PropsWithChildren<{
  visible: boolean;
  title: string;
  description?: string;
  onClose: () => void;
}>;

export function BFBottomSheet({
  children,
  description,
  onClose,
  title,
  visible,
}: BFBottomSheetProps) {
  const { theme } = useBFTheme();
  const insets = useSafeAreaInsets();
  const colors = theme.colors;

  return (
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      presentationStyle="overFullScreen"
      transparent
      visible={visible}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'android' ? 'height' : 'padding'}
        style={styles.root}
      >
        <Pressable
          accessibilityLabel="Cerrar"
          accessibilityRole="button"
          onPress={onClose}
          style={styles.backdrop}
        />
        <View style={[
          styles.sheet,
          {
            backgroundColor: colors.surfaceStrong,
            borderColor: colors.border,
            paddingBottom: Math.max(spacing.xxl, insets.bottom + spacing.md),
          },
        ]}>
          <View style={styles.handleRow}>
            <View style={[styles.handle, { backgroundColor: colors.border }]} />
          </View>
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
              {description ? <Text style={[styles.description, { color: colors.textMuted }]}>{description}</Text> : null}
            </View>
            <Pressable
              accessibilityLabel="Cerrar panel"
              accessibilityRole="button"
              hitSlop={8}
              onPress={onClose}
              style={[styles.close, { backgroundColor: colors.background }]}
            >
              <BFIcon name="close" size={22} />
            </Pressable>
          </View>
          <View style={styles.content}>{children}</View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    bottom: 0,
    backgroundColor: 'rgba(22, 17, 12, 0.42)',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  sheet: {
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    borderWidth: 1,
    maxHeight: '82%',
    overflow: 'hidden',
    paddingBottom: spacing.xxl,
    paddingHorizontal: spacing.lg,
  },
  handleRow: {
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  handle: {
    borderRadius: radii.pill,
    height: 4,
    width: 42,
  },
  header: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
  },
  headerCopy: {
    flex: 1,
    gap: spacing.xs,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
  },
  description: {
    fontSize: 14,
    lineHeight: 20,
  },
  close: {
    alignItems: 'center',
    borderRadius: radii.pill,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  content: {
    flexShrink: 1,
    gap: spacing.sm,
    minHeight: 0,
    paddingTop: spacing.lg,
  },
});
