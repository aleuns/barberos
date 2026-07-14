import type { AppointmentStatus } from '@barberos/api-client';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { humanizeApiError } from '../api/humanizeApiError';
import { markAppointmentAsAttended, resolveAppointmentCustomerName, resolveAppointmentPrice, updateAppointmentStatus } from '../api/appointmentsApi';
import { useAuth } from '../auth/AuthProvider';
import { useAppointmentDetail } from '../hooks/useAppointmentDetail';
import type { RootStackParamList } from '../navigation/types';
import { colors, spacing } from '../theme/tokens';
import { BFActionRow } from '../ui/BFActionRow';
import { BFButton } from '../ui/BFButton';
import { BFCard } from '../ui/BFCard';
import { BFChip } from '../ui/BFChip';
import { BFErrorState } from '../ui/BFErrorState';
import { BFHeader } from '../ui/BFHeader';
import { BFLoadingState } from '../ui/BFLoadingState';
import { BFSectionTitle } from '../ui/BFSectionTitle';
import { BFStatusBadge } from '../ui/BFStatusBadge';

type Props = NativeStackScreenProps<RootStackParamList, 'AppointmentDetail'>;

function formatAppointmentDate(value: string) {
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  }).format(new Date(value));
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(value);
}

function resolveStatusActions(status: AppointmentStatus) {
  if (status === 'PENDIENTE') {
    return ['CONFIRMADO', 'CANCELADO'] as AppointmentStatus[];
  }

  if (status === 'CONFIRMADO') {
    return ['EN_ATENCION', 'NO_ASISTIO', 'CANCELADO'] as AppointmentStatus[];
  }

  if (status === 'EN_ATENCION') {
    return ['CANCELADO'] as AppointmentStatus[];
  }

  return [];
}

function statusActionLabel(status: AppointmentStatus) {
  if (status === 'CONFIRMADO') {
    return 'Confirmar';
  }

  if (status === 'EN_ATENCION') {
    return 'Pasar a atención';
  }

  if (status === 'NO_ASISTIO') {
    return 'Marcar no asistió';
  }

  if (status === 'CANCELADO') {
    return 'Cancelar';
  }

  return status;
}

export function AppointmentDetailScreen({ navigation, route }: Props) {
  const { appointmentId } = route.params;
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const appointmentQuery = useAppointmentDetail(appointmentId);
  const [actionError, setActionError] = useState<string | null>(null);

  const activeRole = useMemo(
    () => session?.barberias.find((item) => item.id === session.activeBarberiaId)?.rol ?? null,
    [session],
  );

  const statusMutation = useMutation({
    mutationFn: (nextStatus: AppointmentStatus) => updateAppointmentStatus(appointmentId, { estado: nextStatus }),
    onSuccess: async () => {
      setActionError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['appointments.today'] }),
        queryClient.invalidateQueries({ queryKey: ['appointments.detail', appointmentId] }),
        queryClient.invalidateQueries({ queryKey: ['home-today'] }),
      ]);
    },
    onError: (error) => {
      setActionError(humanizeApiError(error, { fallback: 'No pudimos actualizar el estado del turno.' }));
    },
  });

  const attendedMutation = useMutation({
    mutationFn: () => markAppointmentAsAttended(appointmentId),
    onSuccess: async () => {
      setActionError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['appointments.today'] }),
        queryClient.invalidateQueries({ queryKey: ['appointments.detail', appointmentId] }),
        queryClient.invalidateQueries({ queryKey: ['home-today'] }),
      ]);
    },
    onError: (error) => {
      setActionError(humanizeApiError(error, { fallback: 'No pudimos marcar el turno como atendido.' }));
    },
  });

  const appointment = appointmentQuery.data;
  const statusActions = appointment ? resolveStatusActions(appointment.estado) : [];
  const canOperate = ['OWNER', 'ADMIN', 'CAJERO', 'BARBERO'].includes(String(activeRole));
  const canChargeAppointment = appointment
    ? canOperate
      && appointment.estado !== 'CANCELADO'
      && appointment.estado !== 'NO_ASISTIO'
      && appointment.estado !== 'BLOQUEADO'
      && appointment.estadoCobro !== 'COBRADO'
    : false;
  const canMarkAsAttended = appointment
    ? canOperate
      && appointment.estado !== 'ATENDIDO'
      && appointment.estado !== 'CANCELADO'
      && appointment.estado !== 'NO_ASISTIO'
      && appointment.estado !== 'BLOQUEADO'
    : false;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={appointmentQuery.isRefetching} onRefresh={() => void appointmentQuery.refetch()} />}
        showsVerticalScrollIndicator={false}
      >
        <BFHeader
          eyebrow="Detalle de turno"
          title="Operación del turno"
          subtitle="Consultá datos principales y ejecutá acciones simples sin salir del flujo actual del backend."
          action={<BFButton label="Agenda" onPress={() => navigation.navigate('Agenda')} variant="ghost" />}
        />

        {appointmentQuery.isLoading ? (
          <BFLoadingState
            title="Cargando turno"
            description="Estamos trayendo el detalle completo del turno seleccionado."
          />
        ) : appointmentQuery.isError ? (
          <BFErrorState
            title="No pudimos cargar el turno"
            description={humanizeApiError(appointmentQuery.error, { fallback: 'Revisá conectividad o permisos e intentá nuevamente.' })}
            actionLabel="Volver a agenda"
            onAction={() => navigation.navigate('Agenda')}
          />
        ) : appointment ? (
          <>
            <View style={styles.badges}>
              <BFStatusBadge status={appointment.estado} />
              <BFStatusBadge status={appointment.estadoAtencion} label={`Atención ${appointment.estadoAtencion.toLowerCase().replace('_', ' ')}`} />
              <BFStatusBadge status={appointment.estadoCobro} label={`Cobro ${appointment.estadoCobro.toLowerCase().replace('_', ' ')}`} />
            </View>

            <BFCard>
              <Text style={styles.customer}>{resolveAppointmentCustomerName(appointment)}</Text>
              <Text style={styles.primaryMeta}>{formatAppointmentDate(appointment.fecha)} · {appointment.horaInicio} - {appointment.horaFin}</Text>
              <Text style={styles.secondaryMeta}>{appointment.servicio.nombre} · {appointment.barbero.nombre} {appointment.barbero.apellido}</Text>
              <View style={styles.infoGrid}>
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Sucursal</Text>
                  <Text style={styles.infoValue}>{appointment.sucursal?.nombre ?? 'Sucursal activa'}</Text>
                </View>
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Precio</Text>
                  <Text style={styles.infoValue}>{resolveAppointmentPrice(appointment) !== null ? formatCurrency(resolveAppointmentPrice(appointment) as number) : 'A confirmar'}</Text>
                </View>
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Cliente vinculado</Text>
                  <Text style={styles.infoValue}>{appointment.linkedCustomerName ?? resolveAppointmentCustomerName(appointment)}</Text>
                </View>
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Observaciones</Text>
                  <Text style={styles.infoValue}>{appointment.observaciones?.trim() || 'Sin observaciones'}</Text>
                </View>
              </View>
            </BFCard>

            <BFSectionTitle
              title="Acciones operativas"
              subtitle="El backend sigue siendo la fuente de verdad; mobile sólo dispara acciones ya existentes."
              aside={<BFChip label={`Rol ${String(activeRole ?? 'operativo')}`} tone="muted" />}
            />

            {actionError ? (
              <BFErrorState title="Acción no completada" description={actionError} />
            ) : null}

            {canOperate ? (
              <BFCard>
                <BFActionRow>
                  {statusActions.map((status) => (
                    <BFButton
                      key={status}
                      label={statusActionLabel(status)}
                      onPress={() => statusMutation.mutate(status)}
                      variant={status === 'CANCELADO' ? 'ghost' : 'secondary'}
                      loading={statusMutation.isPending && statusMutation.variables === status}
                    />
                  ))}
                  {canMarkAsAttended ? (
                    <BFButton
                      label="Marcar atendido"
                      onPress={() => attendedMutation.mutate()}
                      loading={attendedMutation.isPending}
                    />
                  ) : null}
                  {canChargeAppointment ? (
                    <BFButton
                      label="Cobrar turno"
                      onPress={() => navigation.navigate('AppointmentCharge', { appointmentId })}
                    />
                  ) : null}
                  <BFButton label="Refrescar detalle" onPress={() => void appointmentQuery.refetch()} variant="ghost" loading={appointmentQuery.isRefetching} />
                </BFActionRow>
              </BFCard>
            ) : (
              <BFErrorState
                title="Sin acciones disponibles"
                description="Tu rol actual no tiene una acción operativa simple habilitada para este turno en el slice mobile actual."
              />
            )}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  customer: {
    color: colors.ink,
    fontSize: 28,
    fontWeight: '800',
  },
  primaryMeta: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryMeta: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 22,
  },
  infoGrid: {
    gap: spacing.md,
  },
  infoItem: {
    gap: spacing.xs,
  },
  infoLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  infoValue: {
    color: colors.ink,
    fontSize: 16,
    lineHeight: 22,
  },
});