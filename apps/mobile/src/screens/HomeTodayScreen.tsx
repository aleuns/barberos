import { userRoleSchema } from '@barberos/shared';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { resolveAppointmentCustomerName } from '../api/appointmentsApi';
import { BFButton } from '../ui/BFButton';
import { BFChip } from '../ui/BFChip';
import { BFEmptyState } from '../ui/BFEmptyState';
import { BFInlineNotice } from '../ui/BFInlineNotice';
import { BFOperationalHeader } from '../ui/BFOperationalHeader';
import { BFQuickActionRail } from '../ui/BFQuickActionRail';
import { BFScreen } from '../ui/BFScreen';
import { BFTurnCard } from '../ui/BFTurnCard';
import { useAuth } from '../auth/AuthProvider';
import { useHomeToday } from '../hooks/useHomeToday';
import { resolveHomeQuickActions, type HomeQuickActionId } from '../lib/homeQuickActions';
import { getMobileTerminology } from '../lib/mobileTerminology';
import type { MainTabParamList, RootStackParamList } from '../navigation/types';
import { colors, spacing } from '../theme/tokens';

type HomeNavigation = BottomTabNavigationProp<MainTabParamList, 'HomeToday'>;

function assertNeverAction(actionId: never): never {
  throw new Error(`Acción rápida de Home sin destino: ${String(actionId)}`);
}

function openQuickAction(actionId: HomeQuickActionId, navigation: HomeNavigation, nextAppointmentId?: string) {
  switch (actionId) {
    case 'agenda':
      navigation.navigate('AgendaFlow', { screen: 'Agenda' });
      return;
    case 'quick-sale':
      navigation.getParent<NativeStackNavigationProp<RootStackParamList>>()?.navigate('QuickSale');
      return;
    case 'create-appointment':
      navigation.navigate('AgendaFlow', { screen: 'AppointmentFlow', params: { mode: 'create' } });
      return;
    case 'customers':
      navigation.navigate('ClientsFlow', { screen: 'Clients' });
      return;
    case 'summary':
      navigation.navigate('Summary');
      return;
    case 'next-appointment':
      if (nextAppointmentId) {
        navigation.navigate('AgendaFlow', { screen: 'AppointmentDetail', params: { appointmentId: nextAppointmentId } });
      }
      return;
    default:
      return assertNeverAction(actionId);
  }
}

function formatDateLabel(value: string | undefined) {
  if (!value) return 'Hoy';
  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: 'short',
  }).format(new Date(`${value}T12:00:00`));
}

export function HomeTodayScreen() {
  const { session } = useAuth();
  const homeQuery = useHomeToday();
  const navigation = useNavigation<HomeNavigation>();

  const activeBarberia = useMemo(
    () => session?.barberias.find((item) => item.id === session.activeBarberiaId) ?? null,
    [session],
  );

  const appointmentRequestCount = homeQuery.data?.notifications?.byArea.appointmentRequests ?? 0;
  const activeRoleResult = userRoleSchema.safeParse(activeBarberia?.rol);
  const activeRole = activeRoleResult.success ? activeRoleResult.data : null;
  const productProfile = session?.account?.productProfile;
  const terminology = getMobileTerminology(productProfile);
  const appointments = homeQuery.data?.turnos ?? [];
  const nextAppointment = appointments[0] ?? null;
  const appointmentCountLabel = appointments.length === 1
    ? terminology.appointmentSingular.toLowerCase()
    : terminology.appointmentPlural.toLowerCase();
  const todaySummary = appointments.length > 0
    ? `Hoy · ${appointments.length} ${appointmentCountLabel}${nextAppointment ? ` · Siguiente ${nextAppointment.horaInicio}` : ''}`
    : `Hoy · Sin ${terminology.appointmentPlural.toLowerCase()}`;

  const quickActions = useMemo(() => {
    const definitions = resolveHomeQuickActions({
      nextAppointment: nextAppointment ? {
        customerName: resolveAppointmentCustomerName(nextAppointment),
        time: nextAppointment.horaInicio,
      } : null,
      profile: productProfile,
      role: activeRole,
    });

    return definitions.map((action) => ({
      ...action,
      onPress: () => openQuickAction(action.id, navigation, nextAppointment?.id),
    }));
  }, [activeRole, navigation, nextAppointment, productProfile]);

  return (
    <BFScreen>
      <BFOperationalHeader
        eyebrow="Inicio"
        notifications={homeQuery.data?.notifications}
        title={`Hola, ${session?.user.nombre ?? 'equipo'}`}
      />

      <View style={styles.chipsRow}>
        <BFChip label={activeBarberia?.rol ? `Rol ${String(activeBarberia.rol)}` : 'Operativo'} tone="accent" />
        <BFChip label={formatDateLabel(homeQuery.data?.requestedDate)} tone="muted" />
      </View>

      <BFChip label={todaySummary} />

      <View style={styles.quickActionsSection}>
        <Text style={styles.sectionTitle}>Accesos rápidos</Text>
        <Text style={styles.sectionDescription}>Lo esencial para tu jornada.</Text>
        <BFQuickActionRail actions={quickActions} layout="grid" />
      </View>

      {appointmentRequestCount > 0 ? (
        <BFInlineNotice
          tone="warning"
          title={terminology.bookingRequestPlural}
          description={`${appointmentRequestCount} ${appointmentRequestCount === 1 ? 'requiere' : 'requieren'} revisión.`}
        />
      ) : null}

      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>Agenda de {terminology.appointmentPlural.toLowerCase()}</Text>
      </View>

      {homeQuery.isLoading ? (
        <BFEmptyState
          title="Cargando operación del día"
          description={`Estamos trayendo ${terminology.agendaLabel.toLowerCase()}, notificaciones y ${terminology.cashSingular.toLowerCase()} con los endpoints actuales.`}
        />
      ) : homeQuery.isError ? (
        <BFEmptyState
          title="No pudimos cargar Home Hoy"
          description={homeQuery.error instanceof Error ? homeQuery.error.message : 'Revisá la conectividad o la API configurada.'}
        />
      ) : homeQuery.data && homeQuery.data.turnos.length > 0 ? (
        <View style={styles.appointmentList}>
          {homeQuery.data.turnos.slice(0, 3).map((turno) => (
            <BFTurnCard
              key={turno.id}
              appointment={turno}
              onPress={() => navigation.navigate('AgendaFlow', {
                screen: 'AppointmentDetail',
                params: { appointmentId: turno.id },
              })}
            />
          ))}
        </View>
      ) : (
        <BFEmptyState
          title={`No hay ${terminology.appointmentPlural.toLowerCase()} para hoy`}
          description="La próxima actividad aparecerá aquí."
        />
      )}

      <View style={styles.refreshRow}>
        <BFButton label="Actualizar Home" onPress={() => void homeQuery.refetch()} variant="secondary" loading={homeQuery.isRefetching} />
      </View>
    </BFScreen>
  );
}

const styles = StyleSheet.create({
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '800',
  },
  sectionDescription: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  quickActionsSection: {
    gap: spacing.sm,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  appointmentList: {
    gap: spacing.md,
  },
  refreshRow: {
    marginTop: spacing.sm,
  },
});
