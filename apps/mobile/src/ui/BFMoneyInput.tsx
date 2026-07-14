import { StyleSheet, Text, TextInput, type KeyboardTypeOptions } from 'react-native';
import { colors, radii, spacing } from '../theme/tokens';

type BFMoneyInputProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  helper?: string;
  keyboardType?: KeyboardTypeOptions;
};

export function BFMoneyInput({
  label,
  value,
  onChangeText,
  placeholder,
  helper,
  keyboardType = 'number-pad',
}: BFMoneyInputProps) {
  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        keyboardType={keyboardType}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={styles.input}
        value={value}
      />
      {helper ? <Text style={styles.helper}>{helper}</Text> : null}
    </>
  );
}

const styles = StyleSheet.create({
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
    color: colors.ink,
    fontSize: 18,
    fontWeight: '700',
  },
  helper: {
    color: colors.muted,
    fontSize: 13,
  },
});