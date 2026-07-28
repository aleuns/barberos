import { userRoleSchema } from '@barberos/shared';
import { StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { useNotificationSummary } from '../hooks/useNotificationSummary';
import { useHomeToday } from '../hooks/useHomeToday';
import { useSummary } from '../hooks/useSummary';
import { getMobileTerminology } from '../lib/mobileTerminology';
import { resolveSummarySectionVisibility } from '../lib/summarySections';
import { spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFButton } from '../ui/BFButton';
import { BFCard } from '../ui/BFCard';
import { BFOperationalHeader } from '../ui/BFOperationalHeader';
import { BFScreen } from '../ui/BFScreen';
import { BFViewState } from '../ui/BFViewState';

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(value);
}

function SummaryMetric({ label, value }: { label: string; value: string }) {
  const { theme } = useBFTheme();

  return (
    <View style={[styles.metric, { borderColor: theme.colors.border }]}> 
      <Text style={[styles.metricValue, { color: theme.colors.text }]}>{value}</Text>
      <Text style={[styles.metricLabel, { color: theme.colors.textMuted }]}>{label}</Text>
    </View>
  );
}

function SummarySection({ children, title }: { children: React.ReactNode; title: string }) {
  const { theme } = useBFTheme();

  return (
    <BFCard>
      <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>{title}</Text>
      <View style={styles.metrics}>{children}</View>
    </BFCard>
  );
}

export function SummaryScreen() {
  const { session } = useAuth();
  const homeQuery = useHomeToday();
  const summaryQuery = useSummary();
  const notificationsQuery = useNotificationSummary();
  const terminology = getMobileTerminology(session?.account?.productProfile);
  const activeMembership = session?.barberias.find((item) => item.id === session.activeBarberiaId) ?? null;
  const roleResult = userRoleSchema.safeParse(activeMembership?.rol);
  const role = roleResult.success ? roleResult.data : null;
  const visibility = resolveSummarySectionVisibility(role);
  const todayAppointments = homeQuery.data?.turnos;
  const activityToday = todayAppointments?.length ?? summaryQuery.data?.activity.today ?? 0;
  const attendedToday = todayAppointments
    ? todayAppointments.filter((appointment) => appointment.estadoAtencion === 'ATENDIDO').length
    : summaryQuery.data?.activity.attendedToday ?? 0;

  return (
    <BFScreen>
      <BFOperationalHeader
        eyebrow="Resumen"
        notifications={notificationsQuery.data}
        title="Operación de hoy"
      />

      {summaryQuery.isLoading ? (
        <BFViewState kind="loading" title="Preparando resumen" description="Estamos reuniendo los indicadores disponibles para tu rol." />
      ) : summaryQuery.isError ? (
        <BFViewState
          actionLabel="Reintentar"
          description={summaryQuery.error instanceof Error ? summaryQuery.error.message : 'Revisá la conexión o el contexto activo.'}
          kind="error"
          onAction={() => void summaryQuery.refetch()}
          title="No pudimos cargar el resumen"
        />
      ) : summaryQuery.data ? (
        <>
          {visibility.activity ? (
            <SummarySection title="Actividad de hoy">
              <SummaryMetric label={terminology.appointmentPlural} value={String(activityToday)} />
              <SummaryMetric label="Pendientes" value={String(summaryQuery.data.activity.pending)} />
              <SummaryMetric label="Atendidos" value={String(attendedToday)} />
              <SummaryMetric label={terminology.bookingRequestPlural} value={String(notificationsQuery.data?.byArea.appointmentRequests ?? 0)} />
            </SummarySection>
          ) : null}

          {visibility.sales ? (
            <SummarySection title={terminology.salePlural}>
              <SummaryMetric label="Total de hoy" value={formatCurrency(summaryQuery.data.sales.today)} />
              <SummaryMetric label="Cobros pendientes" value={String(summaryQuery.data.sales.pendingCollections)} />
              <SummaryMetric label="Ticket promedio del mes" value={formatCurrency(summaryQuery.data.sales.averageTicket)} />
            </SummarySection>
          ) : null}

          {visibility.cash ? (
            <SummarySection title={terminology.cashSingular}>
              <SummaryMetric label="Ingresos" value={formatCurrency(summaryQuery.data.cash.income)} />
              <SummaryMetric label="Egresos" value={formatCurrency(summaryQuery.data.cash.expenses)} />
              <SummaryMetric label="Saldo diario" value={formatCurrency(summaryQuery.data.cash.balance)} />
            </SummarySection>
          ) : null}

          {visibility.stock ? (
            <SummarySection title="Stock">
              <SummaryMetric label="Stock bajo" value={String(summaryQuery.data.stock.low)} />
              <SummaryMetric label="Sin stock" value={String(summaryQuery.data.stock.out)} />
            </SummarySection>
          ) : null}
        </>
      ) : null}

      <BFButton label="Actualizar resumen" loading={summaryQuery.isRefetching} onPress={() => void summaryQuery.refetch()} variant="secondary" />
    </BFScreen>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  metrics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  metric: {
    borderTopWidth: 1,
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 72,
    paddingTop: spacing.sm,
  },
  metricValue: {
    fontSize: 22,
    fontWeight: '800',
  },
  metricLabel: {
    fontSize: 13,
    lineHeight: 18,
  },
});