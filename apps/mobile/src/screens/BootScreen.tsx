import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors, spacing } from '../theme/tokens';

export function BootScreen() {
  return (
    <View style={styles.container}>
      <View style={styles.orb} />
      <Text style={styles.title}>BarberOS</Text>
      <Text style={styles.subtitle}>Preparando tu contexto operativo.</Text>
      <ActivityIndicator color={colors.ink} size="small" style={styles.spinner} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  orb: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.accentSoft,
    marginBottom: spacing.lg,
  },
  title: {
    color: colors.ink,
    fontSize: 32,
    fontWeight: '800',
  },
  subtitle: {
    marginTop: spacing.sm,
    color: colors.muted,
    fontSize: 15,
    textAlign: 'center',
  },
  spinner: {
    marginTop: spacing.lg,
  },
});