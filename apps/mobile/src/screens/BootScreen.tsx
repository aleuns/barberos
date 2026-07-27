import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { spacing } from '../theme/tokens';
import { BFIcon } from '../ui/BFIcon';

const bootSteps = [
  { icon: 'calendar', label: 'Cargando agenda...' },
  { icon: 'user', label: 'Sincronizando...' },
  { icon: 'location', label: 'Preparando tu sucursal...' },
] as const;

export function BootScreen() {
  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <View pointerEvents="none" style={[styles.backgroundBand, styles.backgroundBandTop]} />
      <View pointerEvents="none" style={[styles.backgroundBand, styles.backgroundBandBottom]} />

      <View style={styles.brand}>
        <View style={styles.brandMark}>
          <BFIcon color="#D7F0F0" name="clock" size={38} />
          <View style={styles.brandCalendar}>
            <BFIcon color="#D7F0F0" name="calendar" size={23} />
          </View>
        </View>
        <Text style={styles.brandName}>TurnoGestor</Text>
        <Text style={styles.brandSubtitle}>Gestión de turnos y operación</Text>
      </View>

      <View style={styles.content}>
        <Text style={styles.title}>Preparando tu jornada</Text>

        <View style={styles.steps}>
          {bootSteps.map((step) => (
            <View key={step.label} style={styles.step}>
              <View style={styles.stepIcon}>
                <BFIcon color="#A9C2C7" name={step.icon} size={28} />
              </View>
              <View style={styles.skeletonGroup}>
                <View style={styles.skeletonLong} />
                <View style={styles.skeletonShort} />
              </View>
              <View style={styles.stepStatus}>
                <ActivityIndicator color="#D7F0F0" size="small" />
                <Text style={styles.stepLabel}>{step.label}</Text>
              </View>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.footer}>
        <ActivityIndicator color="#D7F0F0" size="small" />
        <Text style={styles.footerText}>Cargando...</Text>
        <View style={styles.progressTrack}>
          <View style={styles.progressActive} />
          <View style={styles.progressActive} />
          <View style={styles.progressIdle} />
          <View style={styles.progressIdle} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#062A35',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xxl,
    overflow: 'hidden',
  },
  backgroundBand: {
    position: 'absolute',
    width: '150%',
    height: 180,
    backgroundColor: '#0B4650',
    opacity: 0.34,
    transform: [{ rotate: '32deg' }],
  },
  backgroundBandTop: {
    top: 40,
    left: -130,
  },
  backgroundBandBottom: {
    bottom: 80,
    right: -160,
    opacity: 0.2,
  },
  brand: {
    alignItems: 'center',
  },
  brandMark: {
    width: 68,
    height: 52,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  brandCalendar: {
    position: 'absolute',
    right: 2,
    bottom: 0,
    padding: 3,
    borderRadius: 8,
    backgroundColor: '#0B4650',
  },
  brandName: {
    color: '#FFFFFF',
    fontSize: 23,
    fontWeight: '800',
  },
  brandSubtitle: {
    marginTop: 2,
    color: '#B9CFD3',
    fontSize: 12,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 36,
    fontWeight: '500',
    lineHeight: 43,
  },
  steps: {
    marginTop: spacing.xxl,
    gap: spacing.xl,
  },
  step: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  stepIcon: {
    width: 44,
    alignItems: 'center',
  },
  skeletonGroup: {
    flex: 1,
    gap: spacing.sm,
  },
  skeletonLong: {
    width: '88%',
    height: 12,
    borderRadius: 6,
    backgroundColor: '#7FA1A7',
    opacity: 0.48,
  },
  skeletonShort: {
    width: '62%',
    height: 10,
    borderRadius: 5,
    backgroundColor: '#7FA1A7',
    opacity: 0.32,
  },
  stepStatus: {
    width: 110,
    alignItems: 'center',
    gap: spacing.xs,
  },
  stepLabel: {
    color: '#B9CFD3',
    fontSize: 12,
    textAlign: 'center',
  },
  footer: {
    alignItems: 'center',
    paddingBottom: spacing.xl,
    gap: spacing.sm,
  },
  footerText: {
    color: '#FFFFFF',
    fontSize: 16,
  },
  progressTrack: {
    width: '100%',
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  progressActive: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#D7F0F0',
  },
  progressIdle: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#54747A',
  },
});