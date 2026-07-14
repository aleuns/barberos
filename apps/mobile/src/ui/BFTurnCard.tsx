import type { AppointmentRecord } from '@barberos/api-client';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { resolveAppointmentCustomerName, resolveAppointmentPrice } from '../api/appointmentsApi';
import { colors, radii, shadows, spacing } from '../theme/tokens';
import { BFStatusBadge } from './BFStatusBadge';

type BFTurnCardProps = {
  appointment: AppointmentRecord;
  onPress?: () => void;
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(value);
}

export function BFTurnCard({ appointment, onPress }: BFTurnCardProps) {
  const content = (
    <>
      <View style={styles.header}>
        <View style={styles.timeBlock}>
          <Text style={styles.time}>{appointment.horaInicio}</Text>
          <Text style={styles.timeRange}>{appointment.horaFin ? `${appointment.horaInicio} - ${appointment.horaFin}` : appointment.horaInicio}</Text>
        </View>
        <BFStatusBadge status={appointment.estado} />
      </View>

      <Text style={styles.customer}>{resolveAppointmentCustomerName(appointment)}</Text>
      <Text style={styles.meta}>{appointment.servicio.nombre} · {appointment.barbero.nombre} {appointment.barbero.apellido}</Text>

      <View style={styles.badges}>
        <BFStatusBadge label={`Atención ${appointment.estadoAtencion.toLowerCase().replace('_', ' ')}`} status={appointment.estadoAtencion} />
        <BFStatusBadge label={`Cobro ${appointment.estadoCobro.toLowerCase().replace('_', ' ')}`} status={appointment.estadoCobro} />
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>{appointment.sucursal?.nombre ?? 'Sucursal activa'}</Text>
        <Text style={styles.footerText}>{resolveAppointmentPrice(appointment) !== null ? formatCurrency(resolveAppointmentPrice(appointment) as number) : 'Precio a confirmar'}</Text>
      </View>
    </>
  );

  if (!onPress) {
    return <View style={styles.card}>{content}</View>;
  }

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed ? styles.pressed : null]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surfaceStrong,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
    ...shadows.card,
  },
  pressed: {
    transform: [{ scale: 0.99 }],
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  timeBlock: {
    gap: 2,
  },
  time: {
    color: colors.accent,
    fontSize: 24,
    fontWeight: '800',
  },
  timeRange: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  customer: {
    color: colors.ink,
    fontSize: 19,
    fontWeight: '800',
  },
  meta: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  footerText: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '700',
  },
});