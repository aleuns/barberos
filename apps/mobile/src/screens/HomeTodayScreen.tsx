import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { resolveAppointmentCustomerName } from '../api/appointmentsApi';
import { BFButton } from '../ui/BFButton';
import { BFCard } from '../ui/BFCard';
import { BFChip } from '../ui/BFChip';
import { BFEmptyState } from '../ui/BFEmptyState';
import { BFHeader } from '../ui/BFHeader';
import { BFMetricCard } from '../ui/BFMetricCard';
import { BFScreen } from '../ui/BFScreen';
import { BFTurnCard } from '../ui/BFTurnCard';
import { useAuth } from '../auth/AuthProvider';
import { useHomeToday } from '../hooks/useHomeToday';
import type { RootStackParamList } from '../navigation/types';
import { colors, spacing } from '../theme/tokens';

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(value);
}

export function HomeTodayScreen() {
  const { logout, session } = useAuth();
  const homeQuery = useHomeToday();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const activeBarberia = useMemo(
    () => session?.barberias.find((item) => item.id === session.activeBarberiaId) ?? null,
    [session],
  );

  const activeSucursal = useMemo(
    () => session?.sucursales.find((item) => item.id === session.activeSucursalId) ?? null,
    [session],
  );

  const appointmentRequestCount = homeQuery.data?.notifications?.byArea.appointmentRequests ?? 0;
  const unreadTotal = homeQuery.data?.notifications?.total ?? 0;
  const activeRole = typeof activeBarberia?.rol === 'string' ? activeBarberia.rol : null;
  const canOpenQuickSale = activeRole === 'OWNER' || activeRole === 'ADMIN' || activeRole === 'CAJERO' || activeRole === 'BARBERO';

  return (
    <BFScreen>
      <BFHeader
        eyebrow="Home Hoy"
        title={`Hola, ${session?.user.nombre ?? 'equipo'}`}
        subtitle={activeSucursal ? `${activeBarberia?.nombre ?? 'Barbería'} · ${activeSucursal.nombre}` : activeBarberia?.nombre ?? 'Barbería activa'}
        action={<BFButton label="Salir" onPress={() => void logout()} variant="ghost" />}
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
        <View style={styles.quickActions}>
          {[
            { label: 'Agenda', enabled: true, onPress: () => navigation.navigate('Agenda'), hint: 'Abrir turnos del día' },
            { label: 'Nueva venta', enabled: canOpenQuickSale, onPress: () => navigation.navigate('QuickSale'), hint: canOpenQuickSale ? 'Cobrar sin turno' : 'Rol no incluido' },
            { label: 'Solicitudes', enabled: false, onPress: undefined, hint: 'Próximo slice' },
            { label: 'Caja', enabled: false, onPress: undefined, hint: 'Próximo slice' },
          ].map((item) => (
            <Pressable
              key={item.label}
              disabled={!item.enabled}
              onPress={item.onPress}
              style={({ pressed }) => [styles.quickActionTile, pressed && item.enabled ? styles.quickActionPressed : null, !item.enabled ? styles.quickActionDisabled : null]}
            >
              <Text style={styles.quickActionTitle}>{item.label}</Text>
              <Text style={styles.quickActionHint}>{item.hint}</Text>
            </Pressable>
          ))}
        </View>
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
              onPress={() => navigation.navigate('AppointmentDetail', { appointmentId: turno.id })}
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
  quickActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  quickActionTile: {
    minWidth: '47%',
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: spacing.md,
    gap: spacing.xs,
  },
  quickActionPressed: {
    transform: [{ scale: 0.99 }],
  },
  quickActionDisabled: {
    opacity: 0.7,
  },
  quickActionTitle: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '800',
  },
  quickActionHint: {
    color: colors.muted,
    fontSize: 13,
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