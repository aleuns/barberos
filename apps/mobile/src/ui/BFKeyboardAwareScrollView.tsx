import type { ComponentProps } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from 'react-native';

type BFKeyboardAwareScrollViewProps = ComponentProps<typeof ScrollView>;

export function BFKeyboardAwareScrollView({
  contentContainerStyle,
  keyboardDismissMode = 'on-drag',
  keyboardShouldPersistTaps = 'handled',
  ...scrollViewProps
}: BFKeyboardAwareScrollViewProps) {
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.container}
    >
      <ScrollView
        {...scrollViewProps}
        contentContainerStyle={contentContainerStyle}
        keyboardDismissMode={keyboardDismissMode}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
  },
});