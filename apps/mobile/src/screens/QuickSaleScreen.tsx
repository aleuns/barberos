import { getMedioPagoLabel } from '@barberos/shared';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StyleSheet, Text, View } from 'react-native';
import type { RootStackParamList } from '../navigation/types';
import { spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFActionBar } from '../ui/BFActionBar';
import { BFButton } from '../ui/BFButton';
import { BFChip } from '../ui/BFChip';
import { BFErrorState } from '../ui/BFErrorState';
import { BFHeader } from '../ui/BFHeader';
import { BFInlineNotice } from '../ui/BFInlineNotice';
import { BFKeyboardAwareScrollView } from '../ui/BFKeyboardAwareScrollView';
import { BFLoadingState } from '../ui/BFLoadingState';
import { BFOperationalHeader } from '../ui/BFOperationalHeader';
import { BFScreen } from '../ui/BFScreen';
import { BFStatusBadge } from '../ui/BFStatusBadge';
import { BFSuccessState } from '../ui/BFSuccessState';
import { QuickSaleSheets, QuickSaleTicketCard } from './QuickSaleTicket';
import { useQuickSaleDraft } from './useQuickSaleDraft';

type Props = NativeStackScreenProps<RootStackParamList, 'QuickSale'>;

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(value);
}

export function QuickSaleScreen({ navigation }: Props) {
  const draft = useQuickSaleDraft();
  const { theme } = useBFTheme();
  const processing = draft.createSaleMutation.isPending || draft.collectSaleMutation.isPending;
  const quickActionLabel = draft.terminology.quickActionLabel('quick-sale');
  const quickActionSubtitle = draft.terminology.quickActionSubtitle('quick-sale');

  if (draft.successSale) {
    const customerName = draft.successSale.cliente
      ? `${draft.successSale.cliente.nombre} ${draft.successSale.cliente.apellido}`.trim()
      : draft.selectedCustomer
        ? `${draft.selectedCustomer.nombre} ${draft.selectedCustomer.apellido}`.trim()
        : 'Registro asociado';

    return (
      <BFScreen>
        <BFHeader eyebrow={quickActionLabel} title="Cobro registrado" subtitle={`El ticket y ${draft.terminology.cashSingular.toLowerCase()} quedaron actualizados.`} />
        <BFSuccessState eyebrow="Operación lista" title="Cobro registrado" description="La operación quedó completada.">
          <Text style={[styles.successName, { color: theme.colors.text }]}>{customerName}</Text>
          <Text style={[styles.successMeta, { color: theme.colors.primary }]}>
            {draft.selectedService?.nombre ?? draft.terminology.serviceSingular} · {formatCurrency(draft.successSale.total)}
          </Text>
          <View style={styles.badges}>
            <BFStatusBadge status={draft.successSale.estado} />
            <BFChip
              label={getMedioPagoLabel(draft.successSale.cobros[draft.successSale.cobros.length - 1]?.medioPago ?? draft.selectedPayment?.medioPago ?? 'EFECTIVO')}
              tone="accent"
            />
          </View>
          <View style={styles.actions}>
            <BFButton label="Ir a Home Hoy" onPress={() => navigation.navigate('MainTabs')} />
            <BFButton label={quickActionLabel} onPress={draft.resetFlow} variant="secondary" />
          </View>
        </BFSuccessState>
      </BFScreen>
    );
  }

  if (draft.barbersQuery.isLoading || draft.servicesQuery.isLoading) {
    return (
      <BFScreen>
        <BFHeader eyebrow={quickActionLabel} title={draft.terminology.saleSingular} subtitle={quickActionSubtitle} />
        <BFLoadingState title="Preparando operación" description={`Cargamos ${draft.terminology.professionalPlural.toLowerCase()} y ${draft.terminology.servicePlural.toLowerCase()} disponibles.`} />
      </BFScreen>
    );
  }

  if (draft.barbersQuery.isError || draft.servicesQuery.isError) {
    return (
      <BFScreen>
        <BFHeader eyebrow={quickActionLabel} title={draft.terminology.saleSingular} subtitle="No pudimos preparar el ticket." />
        <BFErrorState
          actionLabel="Reintentar"
          description={`No pudimos cargar ${draft.terminology.professionalPlural.toLowerCase()} o ${draft.terminology.servicePlural.toLowerCase()}.`}
          onAction={() => {
            void draft.barbersQuery.refetch();
            void draft.servicesQuery.refetch();
          }}
          title="Faltan datos para continuar"
        />
      </BFScreen>
    );
  }

  const primaryAction = !draft.activeSucursal
    ? {
        id: 'quick-sale-branch',
        label: 'Elegí una Sucursal',
        accessibilityLabel: 'Elegí una Sucursal desde el encabezado',
        icon: 'location' as const,
        hierarchy: 'primary' as const,
        disabled: true,
        onPress: () => undefined,
      }
    : draft.ticketReady
      ? {
          id: 'quick-sale-collect',
          label: 'Cobrar',
          accessibilityLabel: quickActionLabel,
          icon: 'receipt' as const,
          hierarchy: 'primary' as const,
          loading: processing,
          onPress: () => void draft.submitQuickSale(),
        }
      : {
          id: 'quick-sale-next',
          label: `Completar ${draft.missingSlots[0]?.toLowerCase() ?? 'ticket'}`,
          accessibilityLabel: `Completar ${draft.missingSlots[0] ?? 'ticket'}`,
          icon: 'chevron-right' as const,
          hierarchy: 'primary' as const,
          onPress: () => draft.setActiveSheet(draft.nextSheet),
        };

  return (
    <BFScreen scrollable={false}>
      <BFOperationalHeader eyebrow={quickActionLabel} title={draft.terminology.saleSingular} />

      <BFKeyboardAwareScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {!draft.activeSucursal ? (
          <BFInlineNotice tone="warning" title="Falta una Sucursal concreta" description="Cambiá el contexto desde el encabezado antes de crear o cobrar." />
        ) : null}
        {draft.activeRole === 'BARBERO' ? (
          <BFInlineNotice tone="warning" description={`El backend validará el alcance operativo de ${draft.terminology.professionalSingular.toLowerCase()} al cobrar.`} />
        ) : null}
        {draft.actionError ? <BFErrorState title="Operación no registrada" description={draft.actionError} /> : null}
        <QuickSaleTicketCard draft={draft} />
      </BFKeyboardAwareScrollView>

      <BFActionBar
        actions={[
          {
            id: 'quick-sale-cancel',
            label: 'Cancelar',
            accessibilityLabel: `Cancelar ${draft.terminology.saleSingular.toLowerCase()}`,
            icon: 'close',
            hierarchy: 'secondary',
            onPress: () => navigation.goBack(),
          },
          primaryAction,
        ]}
      />
      <QuickSaleSheets draft={draft} />
    </BFScreen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.md,
    paddingBottom: spacing.lg,
  },
  successName: {
    fontSize: 22,
    fontWeight: '800',
  },
  successMeta: {
    fontSize: 16,
    fontWeight: '700',
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  actions: {
    gap: spacing.sm,
  },
});
