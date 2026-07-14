import { StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';
import { colors, radii, spacing } from '../theme/tokens';

type BFTextInputProps = TextInputProps & {
  label: string;
  helper?: string;
};

export function BFTextInput({ label, helper, multiline, style, ...inputProps }: BFTextInputProps) {
  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        multiline={multiline}
        placeholderTextColor={colors.muted}
        style={[styles.input, multiline ? styles.multiline : null, style]}
        {...inputProps}
      />
      {helper ? <Text style={styles.helper}>{helper}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: spacing.xs,
  },
  label: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  input: {
    minHeight: 52,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.ink,
    fontSize: 16,
  },
  multiline: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
  helper: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
  },
});