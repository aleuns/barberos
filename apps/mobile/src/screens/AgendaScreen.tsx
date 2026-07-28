import type { AppointmentRecord } from '@barberos/api-client';
import { defineQuickActions } from '@barberos/ui-foundation';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getTodayAppointmentsDate } from '../api/appointmentsApi';
import { humanizeApiError } from '../api/humanizeApiError';
import { useAuth } from '../auth/AuthProvider';
import { formatAgendaDate, useAgendaDateRange } from '../hooks/useAgendaDateRange';
import { useNotificationSummary } from '../hooks/useNotificationSummary';
import { getMobileTerminology } from '../lib/mobileTerminology';
import type { AgendaStackParamList } from '../navigation/types';
import { spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFAppointmentCard } from '../ui/BFAppointmentCard';
import { BFDateRail } from '../ui/BFDateRail';
import { BFOperationalHeader } from '../ui/BFOperationalHeader';
import { BFQuickActionRail } from '../ui/BFQuickActionRail';
import { BFViewState } from '../ui/BFViewState';

type Props = NativeStackScreenProps<AgendaStackParamList, 'Agenda'>;

function groupAppointmentsByHour(appointments: AppointmentRecord[]) {
  const groups = new Map<string, AppointmentRecord[]>();

  appointments.forEach((appointment) => {
    const key = `${appointment.horaInicio.slice(0, 2)} hs`;
    groups.set(key, [...(groups.get(key) ?? []), appointment]);
  });

  return Array.from(groups.entries()).map(([hour, items]) => ({ hour, items }));
}

export function AgendaScreen({ navigation }: Props) {
  const { session } = useAuth();
  const { theme } = useBFTheme();
  const today = getTodayAppointmentsDate();
  const [selectedDate, setSelectedDate] = useState(today);
  const dateRange = useAgendaDateRange(selectedDate);
  const appointmentsQuery = dateRange.selectedQuery;
  const notificationsQuery = useNotificationSummary();
  const terminology = getMobileTerminology(session?.account?.productProfile);
  const groupedAppointments = useMemo(
    () => groupAppointmentsByHour(appointmentsQuery.data ?? []),
    [appointmentsQuery.data],
  );
  const nextAppointment = appointmentsQuery.data?.[0] ?? null;
  const actions = defineQuickActions([
    {
      id: 'new',
      label: `Crear ${terminology.appointmentSingular.toLowerCase()}`,
      description: 'Alta guiada y compacta',
      icon: 'calendar',
      tone: 'primary',
      accessibilityLabel: `Crear ${terminology.appointmentSingular.toLowerCase()}`,
    },
    {
      id: 'refresh',
      label: 'Actualizar',
      description: 'Traer cambios del día',
      icon: 'refresh',
      tone: 'primary',
      accessibilityLabel: `Actualizar ${terminology.agendaLabel.toLowerCase()} del día`,
    },
    ...(nextAppointment
      ? [{
          id: 'next',
          label: `Siguiente ${terminology.appointmentSingular.toLowerCase()}`,
          description: `${nextAppointment.horaInicio} · ${nextAppointment.servicio.nombre}`,
          icon: 'clock',
          tone: 'neutral',
          accessibilityLabel: `Abrir próxima ${terminology.appointmentSingular.toLowerCase()}`,
        }] as const
      : []),
  ] as const);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safeArea, { backgroundColor: theme.colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={(
          <RefreshControl
            refreshing={appointmentsQuery.isRefetching}
            tintColor={theme.colors.primary}
            onRefresh={() => void appointmentsQuery.refetch()}
          />
        )}
        showsVerticalScrollIndicator={false}
      >
        <BFOperationalHeader
          eyebrow={selectedDate === today ? `${terminology.agendaLabel} de hoy` : `${terminology.agendaLabel} · ${formatAgendaDate(selectedDate)}`}
          notifications={notificationsQuery.data}
          title={appointmentsQuery.isError
            ? `${terminology.agendaLabel} no disponible`
            : appointmentsQuery.data
            ? `${appointmentsQuery.data.length} ${appointmentsQuery.data.length === 1 ? terminology.appointmentSingular.toLowerCase() : terminology.appointmentPlural.toLowerCase()}`
            : 'Tu día, de un vistazo'}
        />

        <BFDateRail items={dateRange.items} onSelect={setSelectedDate} selectedId={selectedDate} />

        <BFQuickActionRail
          actions={actions.map((action) => ({
            ...action,
            onPress: () => {
              if (action.id === 'new') {
                navigation.navigate('AppointmentFlow', { mode: 'create' });
              } else if (action.id === 'refresh') {
                void appointmentsQuery.refetch();
              } else if (nextAppointment) {
                navigation.navigate('AppointmentDetail', { appointmentId: nextAppointment.id });
              }
            },
          }))}
        />

        {appointmentsQuery.isLoading ? (
          <BFViewState
            description={`Estamos ordenando ${terminology.appointmentPlural.toLowerCase()} del contexto activo.`}
            kind="loading"
            title={`Cargando ${terminology.agendaLabel.toLowerCase()}`}
          />
        ) : appointmentsQuery.isError ? (
          <BFViewState
            actionLabel="Reintentar"
            description={humanizeApiError(appointmentsQuery.error, { fallback: 'Revisá tu conexión o el contexto activo.' })}
            kind="error"
            onAction={() => void appointmentsQuery.refetch()}
            title={`No pudimos cargar ${terminology.agendaLabel.toLowerCase()}`}
          />
        ) : groupedAppointments.length > 0 ? (
          <View style={styles.groups}>
            {groupedAppointments.map((group) => (
              <View key={group.hour} style={styles.group}>
                <Text style={[styles.groupTitle, { color: theme.colors.primary }]}>{group.hour}</Text>
                <View style={styles.groupList}>
                  {group.items.map((appointment) => (
                    <BFAppointmentCard
                      key={appointment.id}
                      appointment={appointment}
                      onPress={() => navigation.navigate('AppointmentDetail', { appointmentId: appointment.id })}
                      showBranch={session?.activeSucursalId === null}
                    />
                  ))}
                </View>
              </View>
            ))}
          </View>
        ) : (
          <BFViewState
            actionLabel="Actualizar"
            description={`Cuando entren ${terminology.appointmentPlural.toLowerCase()}, se mostrarán aquí por horario.`}
            kind="empty"
            onAction={() => void appointmentsQuery.refetch()}
            title={selectedDate === today ? `No hay ${terminology.appointmentPlural.toLowerCase()} para hoy` : `No hay ${terminology.appointmentPlural.toLowerCase()} el ${formatAgendaDate(selectedDate)}`}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  content: {
    gap: spacing.lg,
    paddingBottom: spacing.xxl,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
  },
  groups: {
    gap: spacing.lg,
  },
  group: {
    gap: spacing.sm,
  },
  groupTitle: {
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  groupList: {
    gap: spacing.sm,
  },
});
