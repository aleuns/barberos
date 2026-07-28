import type { SaleRecord } from '@barberos/api-client';
import { getMedioPagoLabel } from '@barberos/shared';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { buildSaleObservation, collectSale, createOrGetSaleFromAppointment, fetchSaleDetail, getTodaySalesDate, manualPaymentOptions, resolveSaleDisplayCustomer, resolveSaleDisplayProfessional, resolveSaleDisplayService, type ManualPaymentOption } from '../api/salesApi';
import { humanizeApiError } from '../api/humanizeApiError';
import { useAuth } from '../auth/AuthProvider';
import { getMobileTerminology } from '../lib/mobileTerminology';
import type { RootStackParamList } from '../navigation/types';
import { colors, radii, spacing } from '../theme/tokens';
import { BFButton } from '../ui/BFButton';
import { BFCard } from '../ui/BFCard';
import { BFChip } from '../ui/BFChip';
import { BFErrorState } from '../ui/BFErrorState';
import { BFHeader } from '../ui/BFHeader';
import { BFInlineNotice } from '../ui/BFInlineNotice';
import { BFKeyboardAwareScrollView } from '../ui/BFKeyboardAwareScrollView';
import { BFLoadingState } from '../ui/BFLoadingState';
import { BFMoneyInput } from '../ui/BFMoneyInput';
import { BFPaymentMethodCard } from '../ui/BFPaymentMethodCard';
import { BFSectionTitle } from '../ui/BFSectionTitle';
import { BFStatusBadge } from '../ui/BFStatusBadge';
import { BFSuccessState } from '../ui/BFSuccessState';

type Props = NativeStackScreenProps<RootStackParamList, 'AppointmentCharge'>;

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(value);
}

function formatAppointmentDate(value: string) {
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  }).format(new Date(value));
}

export function AppointmentChargeScreen({ navigation, route }: Props) {
  const { appointmentId } = route.params;
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const terminology = getMobileTerminology(session?.account?.productProfile);
  const [selectedOptionId, setSelectedOptionId] = useState<ManualPaymentOption['id']>('cash');
  const [amountText, setAmountText] = useState('');
  const [referenceText, setReferenceText] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [successSale, setSuccessSale] = useState<SaleRecord | null>(null);

  const saleDraftQuery = useQuery({
    queryKey: ['sales.turnoDraft', appointmentId],
    queryFn: () => createOrGetSaleFromAppointment(appointmentId),
    staleTime: 0,
  });

  const saleId = saleDraftQuery.data?.id;
  const saleDetailQuery = useQuery({
    queryKey: ['sales.detail', saleId],
    queryFn: () => fetchSaleDetail(saleId as string),
    enabled: Boolean(saleId),
    initialData: saleDraftQuery.data,
  });

  const sale = saleDetailQuery.data ?? saleDraftQuery.data ?? successSale;
  const selectedOption = manualPaymentOptions.find((option) => option.id === selectedOptionId) ?? manualPaymentOptions[0];

  const suggestedAmount = useMemo(() => {
    if (!sale) {
      return 0;
    }

    return sale.saldoPendiente > 0 ? sale.saldoPendiente : sale.total;
  }, [sale]);

  const chargeMutation = useMutation({
    mutationFn: async () => {
      if (!sale) {
        throw new Error('La operación todavía no está lista para cobrar.');
      }

      const amount = Number(amountText.trim() || suggestedAmount);
      if (!Number.isInteger(amount) || amount <= 0) {
        throw new Error('Ingresá un importe válido para registrar el cobro.');
      }

      return collectSale(sale.id, {
        fecha: getTodaySalesDate(),
        medioPago: selectedOption.medioPago,
        monto: amount,
        observacion: buildSaleObservation(selectedOption, referenceText),
      });
    },
    onSuccess: async (updatedSale) => {
      setActionError(null);
      setSuccessSale(updatedSale);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['appointments.detail', appointmentId] }),
        queryClient.invalidateQueries({ queryKey: ['appointments.today'] }),
        queryClient.invalidateQueries({ queryKey: ['home-today'] }),
        queryClient.invalidateQueries({ queryKey: ['sales.turnoDraft', appointmentId] }),
        queryClient.invalidateQueries({ queryKey: ['sales.detail', updatedSale.id] }),
      ]);
    },
    onError: (error) => {
      setActionError(humanizeApiError(error, { fallback: `No pudimos registrar el cobro de ${terminology.appointmentSingular.toLowerCase()}.` }));
    },
  });

  const isCharged = Boolean(sale && sale.saldoPendiente === 0 && (sale.estado === 'COBRADA' || successSale));

  const refresh = async () => {
    await saleDraftQuery.refetch();
    if (saleId) {
      await saleDetailQuery.refetch();
    }
  };

  if (successSale) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <BFKeyboardAwareScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <BFHeader
            eyebrow="Cobro confirmado"
            title="Cobro registrado"
            subtitle={`${terminology.saleSingular} y el estado de cobro ya fueron actualizados.`}
          />

          <BFSuccessState
            eyebrow="Cobro aplicado"
            title="Cobro registrado"
            description={`${terminology.saleSingular} y el estado de cobro ya fueron actualizados.`}
          >
            <Text style={styles.customer}>{resolveSaleDisplayCustomer(successSale)}</Text>
            <Text style={styles.primaryMeta}>{resolveSaleDisplayService(successSale)} · {formatCurrency(successSale.total)}</Text>
            <View style={styles.badges}>
              <BFStatusBadge status={successSale.estado} />
              <BFStatusBadge status={successSale.turno?.estadoCobro ?? 'COBRADO'} label="Cobro cobrado" />
            </View>
            <View style={styles.actionsColumn}>
              <BFButton label={`Volver a ${terminology.appointmentSingular.toLowerCase()}`} onPress={() => navigation.pop()} />
              <BFButton label="Ir a Home Hoy" onPress={() => navigation.navigate('MainTabs')} variant="ghost" />
            </View>
          </BFSuccessState>
        </BFKeyboardAwareScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <BFKeyboardAwareScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={saleDraftQuery.isRefetching || saleDetailQuery.isRefetching} onRefresh={() => void refresh()} />}
        showsVerticalScrollIndicator={false}
      >
        <BFHeader
          eyebrow={`Cobrar ${terminology.appointmentSingular.toLowerCase()}`}
          title="Cobro manual"
          subtitle={`Se reutiliza el circuito actual de ${terminology.appointmentSingular.toLowerCase()} a ${terminology.saleSingular.toLowerCase()} y cobro.`}
          action={<BFButton label="Volver" onPress={() => navigation.goBack()} variant="ghost" />}
        />

        {saleDraftQuery.isLoading ? (
          <BFLoadingState
            title="Preparando cobro"
            description={`Estamos preparando el registro de ${terminology.saleSingular.toLowerCase()} para ${terminology.appointmentSingular.toLowerCase()}.`}
          />
        ) : saleDraftQuery.isError ? (
          <BFErrorState
            title="No pudimos preparar el cobro"
            description={humanizeApiError(saleDraftQuery.error, { fallback: `No se pudo crear o recuperar ${terminology.saleSingular.toLowerCase()} de ${terminology.appointmentSingular.toLowerCase()}.` })}
            actionLabel="Reintentar"
            onAction={() => void saleDraftQuery.refetch()}
          />
        ) : sale ? (
          <>
            <BFCard>
              <Text style={styles.customer}>{resolveSaleDisplayCustomer(sale)}</Text>
              <Text style={styles.primaryMeta}>{resolveSaleDisplayService(sale)}</Text>
              <Text style={styles.secondaryMeta}>{resolveSaleDisplayProfessional(sale)}</Text>
              {sale.turno ? <Text style={styles.secondaryMeta}>{formatAppointmentDate(sale.turno.fecha)} · {sale.turno.horaInicio} - {sale.turno.horaFin}</Text> : null}
              <View style={styles.badges}>
                <BFStatusBadge status={sale.estado} />
                <BFChip label={`Saldo ${formatCurrency(sale.saldoPendiente)}`} tone="muted" />
              </View>
            </BFCard>

            <BFCard>
              <BFSectionTitle title={`Resumen de ${terminology.saleSingular.toLowerCase()}`} subtitle="El backend devuelve la operación completa y el cobro la confirma automáticamente si estaba en borrador." />
              <View style={styles.infoGrid}>
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Estado actual</Text>
                  <Text style={styles.infoValue}>{sale.estado}</Text>
                </View>
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Total sugerido</Text>
                  <Text style={styles.infoValue}>{formatCurrency(sale.total)}</Text>
                </View>
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Saldo pendiente</Text>
                  <Text style={styles.infoValue}>{formatCurrency(sale.saldoPendiente)}</Text>
                </View>
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Cobros registrados</Text>
                  <Text style={styles.infoValue}>{sale.cobros.length ? `${sale.cobros.length} cobro(s)` : 'Sin cobros todavía'}</Text>
                </View>
              </View>
            </BFCard>

            {actionError ? <BFErrorState title="Cobro no registrado" description={actionError} /> : null}

            {isCharged ? (
              <BFCard>
                <BFSectionTitle title="Cobro completado" subtitle={`${terminology.appointmentSingular} ya quedó sin saldo pendiente.`} />
                <BFButton label={`Volver a ${terminology.appointmentSingular.toLowerCase()}`} onPress={() => navigation.goBack()} />
              </BFCard>
            ) : (
              <>
                <BFCard>
                  <BFSectionTitle title="Elegí el medio de pago" subtitle="Cada opción viaja al backend con su valor real, sin mapeos temporales." />
                  <View style={styles.optionList}>
                    {manualPaymentOptions.map((option) => (
                      <BFPaymentMethodCard
                        key={option.id}
                        label={option.label}
                        hint={getMedioPagoLabel(option.medioPago)}
                        selected={selectedOptionId === option.id}
                        onPress={() => setSelectedOptionId(option.id)}
                      />
                    ))}
                  </View>
                  {selectedOption.medioPago === 'CUENTA_CORRIENTE' ? (
                    <BFInlineNotice tone="info" description={`Cuenta corriente registra el cobro comercial, pero no genera movimiento inmediato de ${terminology.cashSingular.toLowerCase()}.`} />
                  ) : null}
                </BFCard>

                <BFCard>
                  <BFSectionTitle title="Importe y referencia" subtitle="Por defecto usamos saldo pendiente. El monto sigue editable porque el backend soporta cobros parciales." />
                  <View style={styles.fieldGroup}>
                    <BFMoneyInput
                      label="Monto"
                      onChangeText={setAmountText}
                      placeholder={String(suggestedAmount)}
                      value={amountText}
                    />
                  </View>
                  <View style={styles.fieldGroup}>
                    <Text style={styles.infoLabel}>Referencia o nota</Text>
                    <TextInput
                      onChangeText={setReferenceText}
                      placeholder={selectedOption.referencePlaceholder ?? 'Referencia opcional'}
                      placeholderTextColor={colors.muted}
                      style={[styles.input, styles.textArea]}
                      value={referenceText}
                      multiline
                    />
                  </View>
                  <Text style={styles.helper}>Observación final: {buildSaleObservation(selectedOption, referenceText) ?? 'sin observación adicional'}</Text>
                </BFCard>

                <BFCard>
                  <View style={styles.actionsColumn}>
                    <BFButton label="Confirmar cobro" onPress={() => chargeMutation.mutate()} loading={chargeMutation.isPending} />
                    <BFButton label="Refrescar operación" onPress={() => void refresh()} variant="secondary" loading={saleDraftQuery.isRefetching || saleDetailQuery.isRefetching} />
                  </View>
                </BFCard>
              </>
            )}
          </>
        ) : null}
      </BFKeyboardAwareScrollView>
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
  customer: {
    color: colors.ink,
    fontSize: 28,
    fontWeight: '800',
  },
  primaryMeta: {
    color: colors.accent,
    fontSize: 16,
    fontWeight: '700',
  },
  secondaryMeta: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 22,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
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
  optionList: {
    gap: spacing.sm,
  },
  fieldGroup: {
    gap: spacing.xs,
  },
  input: {
    minHeight: 52,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.ink,
    fontSize: 16,
  },
  textArea: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
  helper: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
  },
  actionsColumn: {
    gap: spacing.sm,
  },
});
