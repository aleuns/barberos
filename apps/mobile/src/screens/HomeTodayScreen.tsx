import { defineQuickActions } from '@barberos/ui-foundation';
import { canAccessPermission, userRoleSchema } from '@barberos/shared';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { resolveAppointmentCustomerName } from '../api/appointmentsApi';
import { BFButton } from '../ui/BFButton';
import { BFCard } from '../ui/BFCard';
import { BFChip } from '../ui/BFChip';
import { BFEmptyState } from '../ui/BFEmptyState';
import { BFInlineNotice } from '../ui/BFInlineNotice';
import { BFOperationalHeader } from '../ui/BFOperationalHeader';
import { BFQuickActionRail } from '../ui/BFQuickActionRail';
import { BFScreen } from '../ui/BFScreen';
import { BFTurnCard } from '../ui/BFTurnCard';
import { useAuth } from '../auth/AuthProvider';
import { useHomeToday } from '../hooks/useHomeToday';
import { getMobileTerminology, resolveMobileQuickActions } from '../lib/mobileTerminology';
import type { MainTabParamList, RootStackParamList } from '../navigation/types';
import { colors, spacing } from '../theme/tokens';

type HomeQuickActionId = 'agenda' | 'quick-sale';
type HomeNavigation = BottomTabNavigationProp<MainTabParamList, 'HomeToday'>;

function assertNeverAction(actionId: never): never {
  throw new Error(`Acción rápida de Home sin destino: ${String(actionId)}`);
}

function openQuickAction(actionId: HomeQuickActionId, navigation: HomeNavigation) {
  switch (actionId) {
    case 'agenda':
      navigation.navigate('AgendaFlow', { screen: 'Agenda' });
      return;
    case 'quick-sale':
      navigation.getParent<NativeStackNavigationProp<RootStackParamList>>()?.navigate('QuickSale');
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
  const canOpenAgenda = canAccessPermission(activeRole, 'appointments');
  const canOpenQuickSale = canAccessPermission(activeRole, 'sales');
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
    const definitions = defineQuickActions(resolveMobileQuickActions(productProfile, {
      agenda: canOpenAgenda,
      quickSale: canOpenQuickSale,
    }).map((action) => ({
      id: action.id,
      label: action.label,
      description: action.subtitle,
      icon: action.id === 'agenda' ? 'calendar' as const : 'receipt' as const,
      tone: action.id === 'agenda' ? 'primary' as const : 'neutral' as const,
      accessibilityLabel: `${action.label}. ${action.subtitle}`,
    })));

    return definitions.map((action) => ({
      ...action,
      onPress: () => openQuickAction(action.id, navigation),
    }));
  }, [canOpenAgenda, canOpenQuickSale, navigation, productProfile]);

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

      <BFCard>
        <Text style={styles.sectionTitle}>Accesos rápidos</Text>
        <Text style={styles.sectionDescription}>Acciones frecuentes disponibles para tu rol actual.</Text>
        <BFQuickActionRail actions={quickActions} />
      </BFCard>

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
    fontSize: 20,
    fontWeight: '800',
  },
  sectionDescription: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 22,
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
