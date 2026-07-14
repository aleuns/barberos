import type { AppointmentRecord } from '@barberos/api-client';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { useMemo } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BFButton } from '../ui/BFButton';
import { BFChip } from '../ui/BFChip';
import { BFEmptyState } from '../ui/BFEmptyState';
import { BFErrorState } from '../ui/BFErrorState';
import { BFHeader } from '../ui/BFHeader';
import { BFLoadingState } from '../ui/BFLoadingState';
import { BFSectionTitle } from '../ui/BFSectionTitle';
import { BFTurnCard } from '../ui/BFTurnCard';
import { useAppointmentsToday } from '../hooks/useAppointmentsToday';
import type { RootStackParamList } from '../navigation/types';
import { colors, spacing } from '../theme/tokens';
import { humanizeApiError } from '../api/humanizeApiError';

function groupAppointmentsByHour(appointments: AppointmentRecord[]) {
  const groups = new Map<string, AppointmentRecord[]>();

  appointments.forEach((appointment) => {
    const key = `${appointment.horaInicio.slice(0, 2)} hs`;
    const current = groups.get(key) ?? [];
    current.push(appointment);
    groups.set(key, current);
  });

  return Array.from(groups.entries()).map(([hour, items]) => ({ hour, items }));
}

export function AgendaScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const appointmentsQuery = useAppointmentsToday();

  const groupedAppointments = useMemo(
    () => groupAppointmentsByHour(appointmentsQuery.data ?? []),
    [appointmentsQuery.data],
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={appointmentsQuery.isRefetching} onRefresh={() => void appointmentsQuery.refetch()} />}
        showsVerticalScrollIndicator={false}
      >
        <BFHeader
          eyebrow="Agenda"
          title="Turnos del día"
          subtitle="Vista mobile de la agenda diaria usando el endpoint real de turnos."
          action={<BFButton label="Home" onPress={() => navigation.navigate('HomeToday')} variant="ghost" />}
        />

        <View style={styles.chipsRow}>
          <BFChip label={appointmentsQuery.data ? `${appointmentsQuery.data.length} turnos` : 'Sin datos'} tone="accent" />
          <BFChip label="Hoy" tone="muted" />
        </View>

        <BFSectionTitle
          title="Agenda activa"
          subtitle="Tocá un turno para abrir el detalle y operar estados simples."
          aside={<BFButton label="Refrescar" onPress={() => void appointmentsQuery.refetch()} variant="secondary" loading={appointmentsQuery.isRefetching} />}
        />

        {appointmentsQuery.isLoading ? (
          <BFLoadingState
            title="Cargando agenda"
            description="Estamos trayendo los turnos del día para el contexto activo."
          />
        ) : appointmentsQuery.isError ? (
          <BFErrorState
            title="No pudimos cargar la agenda"
            description={humanizeApiError(appointmentsQuery.error, { fallback: 'Revisá tu conectividad o el contexto activo.' })}
            actionLabel="Reintentar"
            onAction={() => void appointmentsQuery.refetch()}
          />
        ) : groupedAppointments.length > 0 ? (
          <View style={styles.groups}>
            {groupedAppointments.map((group) => (
              <View key={group.hour} style={styles.group}>
                <Text style={styles.groupTitle}>{group.hour}</Text>
                <View style={styles.groupList}>
                  {group.items.map((appointment) => (
                    <BFTurnCard
                      key={appointment.id}
                      appointment={appointment}
                      onPress={() => navigation.navigate('AppointmentDetail', { appointmentId: appointment.id })}
                    />
                  ))}
                </View>
              </View>
            ))}
          </View>
        ) : (
          <BFEmptyState
            title="No hay turnos para hoy"
            description="Cuando entren nuevos turnos en el día, van a aparecer acá sin cambiar el backend actual."
          />
        )}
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
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  groups: {
    gap: spacing.lg,
  },
  group: {
    gap: spacing.sm,
  },
  groupTitle: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  groupList: {
    gap: spacing.md,
  },
});