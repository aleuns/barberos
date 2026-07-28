import type { AppointmentStatus } from '@barberos/api-client';
import { canAccessPermission, userRoleSchema } from '@barberos/shared';
import { defineOperationalActions } from '@barberos/ui-foundation';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { humanizeApiError } from '../api/humanizeApiError';
import {
  markAppointmentAsAttended,
  resolveAppointmentCustomerName,
  resolveAppointmentPrice,
  updateAppointmentStatus,
} from '../api/appointmentsApi';
import { useAuth } from '../auth/AuthProvider';
import { useAppointmentDetail } from '../hooks/useAppointmentDetail';
import { getMobileTerminology, type MobileTerminology } from '../lib/mobileTerminology';
import type { AgendaStackParamList } from '../navigation/types';
import { radii, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFActionBar } from '../ui/BFActionBar';
import { BFBottomSheet } from '../ui/BFBottomSheet';
import { BFButton } from '../ui/BFButton';
import { BFCard } from '../ui/BFCard';
import { BFIcon } from '../ui/BFIcon';
import { BFStatusBadge } from '../ui/BFStatusBadge';
import { BFViewState } from '../ui/BFViewState';

type Props = NativeStackScreenProps<AgendaStackParamList, 'AppointmentDetail'>;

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
  if (status === 'PENDIENTE') return ['CONFIRMADO', 'CANCELADO'] as const;
  if (status === 'CONFIRMADO') return ['EN_ATENCION', 'NO_ASISTIO', 'CANCELADO'] as const;
  if (status === 'EN_ATENCION') return ['CANCELADO'] as const;
  return [] as const;
}

function statusActionLabel(status: AppointmentStatus, terminology: MobileTerminology) {
  const labels: Partial<Record<AppointmentStatus, string>> = {
    CONFIRMADO: `Confirmar ${terminology.appointmentSingular.toLowerCase()}`,
    EN_ATENCION: 'Iniciar atención',
    NO_ASISTIO: 'Marcar inasistencia',
    CANCELADO: `Cancelar ${terminology.appointmentSingular.toLowerCase()}`,
  };
  return labels[status] ?? status;
}

export function AppointmentDetailScreen({ navigation, route }: Props) {
  const { appointmentId } = route.params;
  const { session } = useAuth();
  const { theme } = useBFTheme();
  const colors = theme.colors;
  const queryClient = useQueryClient();
  const appointmentQuery = useAppointmentDetail(appointmentId);
  const terminology = getMobileTerminology(session?.account?.productProfile);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [confirmationAction, setConfirmationAction] = useState<AppointmentStatus | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const activeMembership = useMemo(
    () => session?.barberias.find((item) => item.id === session.activeBarberiaId) ?? null,
    [session],
  );
  const parsedRole = userRoleSchema.safeParse(activeMembership?.rol);
  const canOperate = canAccessPermission(parsedRole.success ? parsedRole.data : null, 'appointments');
  const appointment = appointmentQuery.data;
  const statusActions = appointment ? [...resolveStatusActions(appointment.estado)] : [];
  const canMarkAsAttended = Boolean(
    appointment
      && canOperate
      && !['ATENDIDO', 'CANCELADO', 'NO_ASISTIO', 'BLOQUEADO'].includes(appointment.estado),
  );
  const primaryStatus = canMarkAsAttended
    ? null
    : statusActions.find((status) => !['CANCELADO', 'NO_ASISTIO'].includes(status)) ?? null;
  const secondaryStatuses = statusActions.filter((status) => status !== primaryStatus);
  const canReschedule = Boolean(
    appointment
      && canOperate
      && !['CANCELADO', 'NO_ASISTIO'].includes(appointment.estado)
      && appointment.estadoAtencion !== 'ATENDIDO',
  );

  async function invalidateAppointmentQueries() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['appointments.today'] }),
      queryClient.invalidateQueries({ queryKey: ['appointments.detail', appointmentId] }),
      queryClient.invalidateQueries({ queryKey: ['home-today'] }),
    ]);
  }

  const actionMutation = useMutation({
    mutationFn: async (action: AppointmentStatus | 'ATENDIDO') => {
      if (action === 'ATENDIDO') {
        return markAppointmentAsAttended(appointmentId);
      }
      return updateAppointmentStatus(appointmentId, { estado: action });
    },
    onSuccess: async (_data, action) => {
      setActionError(null);
      setConfirmationAction(null);
      setMoreOpen(false);
      setActionSuccess(action === 'ATENDIDO' ? 'La atención quedó marcada como completada.' : `${statusActionLabel(action, terminology)}: cambio guardado.`);
      await invalidateAppointmentQueries();
    },
    onError: (error) => {
      setActionSuccess(null);
      setActionError(humanizeApiError(error, { fallback: `No pudimos actualizar ${terminology.appointmentSingular.toLowerCase()}.` }));
    },
  });

  const barActions = defineOperationalActions([
    ...(canMarkAsAttended
      ? [{
          id: 'attend',
          label: 'Marcar atendido',
          icon: 'check',
          hierarchy: 'primary',
        }] as const
      : primaryStatus
        ? [{
            id: 'primary-status',
            label: statusActionLabel(primaryStatus, terminology),
            icon: 'check',
            hierarchy: 'primary',
          }] as const
        : []),
    ...(secondaryStatuses.length > 0 || canReschedule
      ? [{
          id: 'more',
          label: 'Más acciones',
          icon: 'more',
          hierarchy: 'secondary',
        }] as const
      : []),
  ] as const);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <View style={styles.topBar}>
        <Pressable
          accessibilityLabel={`Volver a ${terminology.agendaLabel}`}
          accessibilityRole="button"
          onPress={() => navigation.goBack()}
          style={[styles.backButton, { backgroundColor: colors.surfaceStrong, borderColor: colors.border }]}
        >
          <BFIcon color={colors.text} name="chevron-right" size={22} />
        </Pressable>
        <View style={styles.topCopy}>
          <Text style={[styles.eyebrow, { color: colors.primary }]}>Detalle de {terminology.appointmentSingular.toLowerCase()}</Text>
          <Text numberOfLines={1} style={[styles.topTitle, { color: colors.text }]}>Resumen operativo</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={(
          <RefreshControl
            refreshing={appointmentQuery.isRefetching}
            tintColor={colors.primary}
            onRefresh={() => void appointmentQuery.refetch()}
          />
        )}
        showsVerticalScrollIndicator={false}
        style={styles.scroll}
      >
        {appointmentQuery.isLoading ? (
          <BFViewState
            description="Estamos trayendo la información principal."
            kind="loading"
            title={`Cargando ${terminology.appointmentSingular.toLowerCase()}`}
          />
        ) : appointmentQuery.isError ? (
          <BFViewState
            actionLabel={`Volver a ${terminology.agendaLabel}`}
            description={humanizeApiError(appointmentQuery.error, { fallback: 'Revisá conexión o permisos.' })}
            kind="error"
            onAction={() => navigation.goBack()}
            title={`No pudimos cargar ${terminology.appointmentSingular.toLowerCase()}`}
          />
        ) : appointment ? (
          <>
            {actionSuccess ? (
              <BFViewState
                description={actionSuccess}
                kind="confirmation"
                title="Acción confirmada"
              />
            ) : null}
            {actionError ? (
              <BFViewState
                description={actionError}
                kind="error"
                title="Acción no completada"
              />
            ) : null}

            <BFCard>
              <View style={styles.badges}>
                <BFStatusBadge status={appointment.estado} />
                <BFStatusBadge status={appointment.estadoAtencion} label={`Atención ${appointment.estadoAtencion.toLowerCase().replace('_', ' ')}`} />
              </View>
              <Text style={[styles.customer, { color: colors.text }]}>
                {resolveAppointmentCustomerName(appointment)}
              </Text>
              <View style={styles.primaryRow}>
                <BFIcon color={colors.primary} name="clock" size={20} />
                <Text style={[styles.primaryMeta, { color: colors.primary }]}>
                  {formatAppointmentDate(appointment.fecha)} · {appointment.horaInicio}–{appointment.horaFin}
                </Text>
              </View>
              <Text style={[styles.service, { color: colors.textMuted }]}>
                {appointment.servicio.nombre} con {appointment.barbero.nombre} {appointment.barbero.apellido}
              </Text>
            </BFCard>

            <Pressable
              accessibilityRole="button"
              onPress={() => setDetailsOpen((current) => !current)}
              style={[styles.disclosure, { backgroundColor: colors.surfaceStrong, borderColor: colors.border }]}
            >
              <Text style={[styles.disclosureLabel, { color: colors.text }]}>
                {detailsOpen ? 'Ocultar detalles' : 'Ver más detalles'}
              </Text>
              <BFIcon color={colors.textMuted} name={detailsOpen ? 'chevron-down' : 'chevron-right'} size={20} />
            </Pressable>

            {detailsOpen ? (
              <BFCard>
                <DetailRow label="Sucursal" value={appointment.sucursal?.nombre ?? 'Sucursal activa'} />
                <DetailRow
                  label="Precio"
                  value={resolveAppointmentPrice(appointment) !== null
                    ? formatCurrency(resolveAppointmentPrice(appointment) as number)
                    : 'A confirmar'}
                />
                <DetailRow label="Cobro" value={appointment.estadoCobro.toLowerCase().replace('_', ' ')} />
                <DetailRow label="Observaciones" value={appointment.observaciones?.trim() || 'Sin observaciones'} />
              </BFCard>
            ) : null}

            {!canOperate ? (
              <BFViewState
                description={`Tu rol puede consultar ${terminology.appointmentSingular.toLowerCase()}, pero no tiene acciones operativas disponibles.`}
                kind="empty"
                title="Vista de solo lectura"
              />
            ) : null}
          </>
        ) : null}
      </ScrollView>

      {appointment && canOperate && barActions.length > 0 ? (
        <View style={[styles.fixedBar, { backgroundColor: colors.background }]}>
          <BFActionBar
            actions={barActions.map((action) => ({
              ...action,
              disabled: actionMutation.isPending,
              loading: actionMutation.isPending && action.id !== 'more',
              onPress: () => {
                if (action.id === 'attend') {
                  actionMutation.mutate('ATENDIDO');
                } else if (action.id === 'primary-status' && primaryStatus) {
                  actionMutation.mutate(primaryStatus);
                } else {
                  setMoreOpen(true);
                }
              },
            }))}
          />
        </View>
      ) : null}

      <BFBottomSheet
        description="Las acciones sensibles piden confirmación antes de guardar."
        onClose={() => setMoreOpen(false)}
        title={`Acciones de ${terminology.appointmentSingular.toLowerCase()}`}
        visible={moreOpen}
      >
        {canReschedule ? (
          <BFButton
            label={`Reprogramar ${terminology.appointmentSingular.toLowerCase()}`}
            onPress={() => {
              setMoreOpen(false);
              navigation.navigate('AppointmentFlow', {
                mode: 'reschedule',
                appointmentId,
              });
            }}
            variant="secondary"
          />
        ) : null}
        {secondaryStatuses.map((status) => (
          <BFButton
            key={status}
            label={statusActionLabel(status, terminology)}
            onPress={() => {
              if (status === 'CANCELADO' || status === 'NO_ASISTIO') {
                setMoreOpen(false);
                setConfirmationAction(status);
              } else {
                actionMutation.mutate(status);
              }
            }}
            variant={status === 'CANCELADO' ? 'ghost' : 'secondary'}
          />
        ))}
      </BFBottomSheet>

      <BFBottomSheet
        description={confirmationAction ? `Vas a ejecutar: ${statusActionLabel(confirmationAction, terminology).toLowerCase()}.` : undefined}
        onClose={() => setConfirmationAction(null)}
        title="Confirmar acción"
        visible={confirmationAction !== null}
      >
        <BFButton
          label="Sí, confirmar"
          loading={actionMutation.isPending}
          onPress={() => {
            if (confirmationAction) actionMutation.mutate(confirmationAction);
          }}
        />
        <BFButton label="Volver" onPress={() => setConfirmationAction(null)} variant="ghost" />
      </BFBottomSheet>
    </SafeAreaView>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  const { theme } = useBFTheme();

  return (
    <View style={styles.detailRow}>
      <Text style={[styles.detailLabel, { color: theme.colors.textMuted }]}>{label}</Text>
      <Text selectable style={[styles.detailValue, { color: theme.colors.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  topBar: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  backButton: {
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    height: 48,
    justifyContent: 'center',
    transform: [{ rotate: '180deg' }],
    width: 48,
  },
  topCopy: {
    flex: 1,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  topTitle: {
    fontSize: 21,
    fontWeight: '900',
  },
  content: {
    gap: spacing.md,
    paddingBottom: spacing.xxl,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
  },
  scroll: {
    flex: 1,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  customer: {
    flexShrink: 1,
    fontSize: 26,
    fontWeight: '900',
    lineHeight: 32,
    width: '100%',
  },
  primaryRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
  },
  primaryMeta: {
    flex: 1,
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 20,
  },
  service: {
    fontSize: 15,
    lineHeight: 22,
  },
  disclosure: {
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingHorizontal: spacing.md,
  },
  disclosureLabel: {
    fontSize: 15,
    fontWeight: '800',
  },
  detailRow: {
    gap: spacing.xs,
  },
  detailLabel: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  detailValue: {
    fontSize: 16,
    lineHeight: 23,
  },
  fixedBar: {
    paddingBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
  },
});
