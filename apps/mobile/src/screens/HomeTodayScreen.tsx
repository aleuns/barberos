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
import { BFMetricCard } from '../ui/BFMetricCard';
import { BFOperationalHeader } from '../ui/BFOperationalHeader';
import { BFQuickActionRail } from '../ui/BFQuickActionRail';
import { BFScreen } from '../ui/BFScreen';
import { BFTurnCard } from '../ui/BFTurnCard';
import { useAuth } from '../auth/AuthProvider';
import { useHomeToday } from '../hooks/useHomeToday';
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

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(value);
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
  const unreadTotal = homeQuery.data?.notifications?.total ?? 0;
  const activeRoleResult = userRoleSchema.safeParse(activeBarberia?.rol);
  const activeRole = activeRoleResult.success ? activeRoleResult.data : null;
  const canOpenAgenda = canAccessPermission(activeRole, 'appointments');
  const canOpenQuickSale = canAccessPermission(activeRole, 'sales');

  const quickActions = useMemo(() => {
    const definitions = defineQuickActions([
      ...(canOpenAgenda
        ? [{
            id: 'agenda',
            label: 'Agenda',
            description: 'Abrir turnos del día',
            icon: 'calendar',
            tone: 'primary',
            accessibilityLabel: 'Abrir agenda de turnos del día',
          }] as const
        : []),
      ...(canOpenQuickSale
        ? [{
            id: 'quick-sale',
            label: 'Nueva venta',
            description: 'Cobrar sin turno',
            icon: 'receipt',
            tone: 'neutral',
            accessibilityLabel: 'Crear una nueva venta sin turno',
          }] as const
        : []),
    ] as const);

    return definitions.map((action) => ({
      ...action,
      onPress: () => openQuickAction(action.id, navigation),
    }));
  }, [canOpenAgenda, canOpenQuickSale, navigation]);

  return (
    <BFScreen>
      <BFOperationalHeader
        eyebrow="Inicio"
        notifications={homeQuery.data?.notifications}
        title={`Hola, ${session?.user.nombre ?? 'equipo'}`}
      />

      <View style={styles.chipsRow}>
        <BFChip label={activeBarberia?.rol ? `Rol ${String(activeBarberia.rol)}` : 'Operativo'} tone="accent" />
        <BFChip label={homeQuery.data?.requestedDate ?? 'Hoy'} tone="muted" />
      </View>

      <View style={styles.metricsGrid}>
        <BFMetricCard label="Turnos de hoy" value={String(homeQuery.data?.turnos.length ?? 0)} helper="Agenda actual" />
        <BFMetricCard label="Pendientes" value={String(appointmentRequestCount)} helper="Solicitudes / alertas" />
      </View>

      {homeQuery.data?.cashSummary ? (
        <View style={styles.metricsGrid}>
          <BFMetricCard label="Ingresos" value={formatCurrency(homeQuery.data.cashSummary.totalIngresos)} />
          <BFMetricCard label="Saldo" value={formatCurrency(homeQuery.data.cashSummary.saldo)} helper="Caja diaria" />
        </View>
      ) : (
        <BFCard>
          <Text style={styles.sectionTitle}>Caja del día</Text>
          <Text style={styles.sectionDescription}>
            {homeQuery.data?.cashErrorCode === 403
              ? 'Tu rol actual no expone el resumen de caja en este slice.'
              : 'Todavía no cargamos caja en tiempo real para este contexto o la respuesta vino sin datos.'}
          </Text>
        </BFCard>
      )}

      <BFCard>
        <Text style={styles.sectionTitle}>Accesos rápidos</Text>
        <Text style={styles.sectionDescription}>Acciones frecuentes disponibles para tu rol actual.</Text>
        <BFQuickActionRail actions={quickActions} />
      </BFCard>

      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>Turnos de hoy</Text>
        <BFChip label={`${unreadTotal} notificaciones`} tone="muted" />
      </View>

      {homeQuery.isLoading ? (
        <BFEmptyState
          title="Cargando operación del día"
          description="Estamos trayendo agenda, notificaciones y caja con los endpoints actuales."
        />
      ) : homeQuery.isError ? (
        <BFEmptyState
          title="No pudimos cargar Home Hoy"
          description={homeQuery.error instanceof Error ? homeQuery.error.message : 'Revisá la conectividad o la API configurada.'}
        />
      ) : homeQuery.data && homeQuery.data.turnos.length > 0 ? (
        <View style={styles.appointmentList}>
          {homeQuery.data.turnos.slice(0, 6).map((turno) => (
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
          title="No hay turnos para hoy"
          description="La base de Home Hoy ya está lista para conectarse a agenda completa en el próximo slice."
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
  metricsGrid: {
    gap: spacing.md,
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
