import type { AppointmentRecord } from '@barberos/api-client';
import type { AppointmentCardVariant } from '@barberos/ui-foundation';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { resolveAppointmentCustomerName } from '../api/appointmentsApi';
import { radii, shadows, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFIcon } from './BFIcon';
import { BFStatusBadge } from './BFStatusBadge';

type BFAppointmentCardProps = {
  appointment: AppointmentRecord;
  onPress: () => void;
  showBranch: boolean;
  variant?: AppointmentCardVariant;
};

export function BFAppointmentCard({
  appointment,
  onPress,
  showBranch,
  variant = 'compact',
}: BFAppointmentCardProps) {
  const { theme } = useBFTheme();
  const colors = theme.colors;

  return (
    <Pressable
      accessibilityLabel={`${appointment.horaInicio}. ${resolveAppointmentCustomerName(appointment)}. ${appointment.servicio.nombre}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.surfaceStrong,
          borderColor: colors.border,
          paddingVertical: variant === 'compact' ? spacing.md : spacing.lg,
        },
        pressed ? styles.pressed : null,
      ]}
    >
      <View style={[styles.time, { borderRightColor: colors.border }]}>
        <Text style={[styles.timeText, { color: colors.primary }]}>{appointment.horaInicio}</Text>
        <Text style={[styles.endTime, { color: colors.textMuted }]}>{appointment.horaFin}</Text>
      </View>
      <View style={styles.summary}>
        <View style={styles.summaryTop}>
          <Text numberOfLines={1} style={[styles.customer, { color: colors.text }]}>
            {resolveAppointmentCustomerName(appointment)}
          </Text>
          <BFStatusBadge status={appointment.estado} />
        </View>
        <Text numberOfLines={1} style={[styles.service, { color: colors.textMuted }]}>
          {appointment.servicio.nombre} · {appointment.barbero.nombre} {appointment.barbero.apellido}
        </Text>
        {showBranch ? (
          <View style={styles.branch}>
            <BFIcon color={colors.textMuted} name="location" size={15} />
            <Text numberOfLines={1} style={[styles.branchText, { color: colors.textMuted }]}>
              {appointment.sucursal?.nombre ?? 'Sucursal'}
            </Text>
          </View>
        ) : null}
      </View>
      <BFIcon color={colors.textMuted} name="chevron-right" size={20} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    borderRadius: radii.lg,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    ...shadows.card,
  },
  pressed: {
    opacity: 0.76,
    transform: [{ scale: 0.99 }],
  },
  time: {
    alignSelf: 'stretch',
    borderRightWidth: 1,
    justifyContent: 'center',
    paddingRight: spacing.md,
  },
  timeText: {
    fontSize: 20,
    fontWeight: '900',
  },
  endTime: {
    fontSize: 12,
    fontWeight: '600',
  },
  summary: {
    flex: 1,
    gap: 4,
    minWidth: 0,
  },
  summaryTop: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  customer: {
    flex: 1,
    fontSize: 16,
    fontWeight: '800',
  },
  service: {
    fontSize: 13,
    lineHeight: 18,
  },
  branch: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 3,
  },
  branchText: {
    flex: 1,
    fontSize: 12,
  },
});
