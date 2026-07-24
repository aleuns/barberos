import type { BarberSummary, CustomerCreateInput, CustomerSummary, SaleCreateInput, SaleRecord, ServiceSummary } from '@barberos/api-client';
import { getMedioPagoLabel } from '@barberos/shared';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeferredValue, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { humanizeApiError } from '../api/humanizeApiError';
import { createQuickCustomer, listBarbers, listServices, resolveBarberDisplayName, resolveCustomerDisplayName, resolveServicePriceLabel, searchCustomers } from '../api/lookupsApi';
import { buildSaleObservation, collectSale, createQuickSale, fetchSaleDetail, getTodaySalesDate, manualPaymentOptions } from '../api/salesApi';
import type { RootStackParamList } from '../navigation/types';
import { colors, radii, spacing } from '../theme/tokens';
import { BFButton } from '../ui/BFButton';
import { BFCard } from '../ui/BFCard';
import { BFChip } from '../ui/BFChip';
import { BFErrorState } from '../ui/BFErrorState';
import { BFHeader } from '../ui/BFHeader';
import { BFInlineNotice } from '../ui/BFInlineNotice';
import { BFLoadingState } from '../ui/BFLoadingState';
import { BFMoneyInput } from '../ui/BFMoneyInput';
import { BFPaymentMethodCard } from '../ui/BFPaymentMethodCard';
import { BFScreen } from '../ui/BFScreen';
import { BFSectionTitle } from '../ui/BFSectionTitle';
import { BFStatusBadge } from '../ui/BFStatusBadge';
import { BFSuccessState } from '../ui/BFSuccessState';
import { BFTextInput } from '../ui/BFTextInput';

type Props = NativeStackScreenProps<RootStackParamList, 'QuickSale'>;
type CustomerMode = 'existing' | 'create';

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(value);
}

function resolveActiveRole(sessionRole: string | undefined) {
  return sessionRole ?? 'OPERATIVO';
}

function buildQuickSaleInput(input: {
  customerId: string;
  barber: BarberSummary;
  service: ServiceSummary;
}): SaleCreateInput {
  return {
    clienteId: input.customerId,
    barberoId: input.barber.id,
    fecha: getTodaySalesDate(),
    estado: 'BORRADOR',
    subtotal: input.service.precio,
    descuentoTotal: 0,
    total: input.service.precio,
    saldoPendiente: input.service.precio,
    observacion: null,
    items: [
      {
        tipoItem: 'SERVICIO',
        servicioId: input.service.id,
        productoId: null,
        barberoId: input.barber.id,
        descripcion: input.service.nombre,
        cantidad: 1,
        precioUnitario: input.service.precio,
        descuento: 0,
        subtotal: input.service.precio,
      },
    ],
  };
}

function getSuccessCustomerLabel(input: { sale: SaleRecord; selectedCustomer: CustomerSummary | null }) {
  if (input.sale.cliente) {
    return `${input.sale.cliente.nombre} ${input.sale.cliente.apellido}`.trim();
  }

  if (input.selectedCustomer) {
    return resolveCustomerDisplayName(input.selectedCustomer);
  }

  return 'Cliente asociado';
}

function resolveSuccessCopy(medioPago: string) {
  if (medioPago === 'CUENTA_CORRIENTE') {
    return {
      subtitle: 'La venta quedó registrada con el circuito oficial y el saldo se imputó a cuenta corriente sin movimiento inmediato de caja.',
      description: 'La venta simple sin turno ya quedó registrada y asociada a la cuenta corriente del cliente con el flujo oficial.',
    };
  }

  return {
    subtitle: 'La caja y el documento comercial ya quedaron actualizados por el backend actual.',
    description: 'La venta simple sin turno ya quedó cobrada con el circuito oficial de ventas y caja.',
  };
}

export function QuickSaleScreen({ navigation }: Props) {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const activeBarberia = session?.barberias.find((item) => item.id === session.activeBarberiaId) ?? null;
  const activeSucursal = session?.sucursales.find((item) => item.id === session.activeSucursalId) ?? null;
  const activeRole = resolveActiveRole(typeof activeBarberia?.rol === 'string' ? activeBarberia.rol : undefined);

  const [customerMode, setCustomerMode] = useState<CustomerMode>('existing');
  const [customerSearch, setCustomerSearch] = useState('');
  const deferredCustomerSearch = useDeferredValue(customerSearch.trim());
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerSummary | null>(null);
  const [selectedBarber, setSelectedBarber] = useState<BarberSummary | null>(null);
  const [selectedService, setSelectedService] = useState<ServiceSummary | null>(null);
  const [selectedPaymentId, setSelectedPaymentId] = useState(manualPaymentOptions[0]?.id ?? 'cash');
  const [amountText, setAmountText] = useState('');
  const [referenceText, setReferenceText] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [customerError, setCustomerError] = useState<string | null>(null);
  const [successSale, setSuccessSale] = useState<SaleRecord | null>(null);
  const [pendingSaleId, setPendingSaleId] = useState<string | null>(null);
  const [quickCustomerForm, setQuickCustomerForm] = useState({
    nombre: '',
    apellido: '',
    telefono: '',
    email: '',
    observaciones: '',
  });

  const selectedPayment = manualPaymentOptions.find((option) => option.id === selectedPaymentId) ?? manualPaymentOptions[0];
  const successPaymentMethod = successSale?.cobros[successSale.cobros.length - 1]?.medioPago ?? selectedPayment.medioPago;
  const successCopy = resolveSuccessCopy(successPaymentMethod);
  const previewTotal = selectedService?.precio ?? 0;
  const effectiveSaleId = successSale?.id ?? pendingSaleId;
  const canCreateCustomer = activeRole === 'OWNER' || activeRole === 'ADMIN';
  const normalizedCustomerSearch = customerSearch.trim().toLocaleLowerCase();
  const normalizedSelectedCustomerLabel = selectedCustomer ? resolveCustomerDisplayName(selectedCustomer).trim().toLocaleLowerCase() : '';
  const shouldShowCustomerLookupFeedback = !(selectedCustomer && (normalizedCustomerSearch.length === 0 || normalizedCustomerSearch === normalizedSelectedCustomerLabel));

  const customerQuery = useQuery({
    queryKey: ['customers.search', deferredCustomerSearch],
    queryFn: () => searchCustomers(deferredCustomerSearch),
    enabled: customerMode === 'existing' && deferredCustomerSearch.length >= 2,
    staleTime: 30_000,
  });

  const barbersQuery = useQuery({
    queryKey: ['barbers.list'],
    queryFn: listBarbers,
    staleTime: 60_000,
  });

  const servicesQuery = useQuery({
    queryKey: ['services.list'],
    queryFn: listServices,
    staleTime: 60_000,
  });

  const saleDetailQuery = useQuery({
    queryKey: ['sales.detail', effectiveSaleId],
    queryFn: () => fetchSaleDetail(effectiveSaleId as string),
    enabled: Boolean(effectiveSaleId) && !successSale,
  });

  const createSaleMutation = useMutation({
    mutationKey: ['sales.quick.create'],
    mutationFn: async (input: SaleCreateInput) => createQuickSale(input),
  });

  const createCustomerMutation = useMutation({
    mutationKey: ['customers.create'],
    mutationFn: async (input: CustomerCreateInput) => createQuickCustomer(input),
    onSuccess: (createdCustomer) => {
      setCustomerError(null);
      setSelectedCustomer(createdCustomer);
      setCustomerMode('existing');
      setCustomerSearch(resolveCustomerDisplayName(createdCustomer));
      setPendingSaleId(null);
    },
    onError: (error) => {
      setCustomerError(humanizeApiError(error, { fallback: 'No pudimos crear el cliente rápido.' }));
    },
  });

  const collectSaleMutation = useMutation({
    mutationKey: ['sales.addPayment'],
    mutationFn: async (input: { saleId: string; amount: number; reference: string }) => collectSale(input.saleId, {
      fecha: getTodaySalesDate(),
      medioPago: selectedPayment.medioPago,
      monto: input.amount,
      observacion: buildSaleObservation(selectedPayment, input.reference),
    }),
    onSuccess: async (updatedSale) => {
      setActionError(null);
      setSuccessSale(updatedSale);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['home-today'] }),
        queryClient.invalidateQueries({ queryKey: ['sales.detail', updatedSale.id] }),
        queryClient.invalidateQueries({ queryKey: ['sales.list'] }),
      ]);
    },
    onError: (error) => {
      setActionError(humanizeApiError(error, { fallback: 'No pudimos registrar el cobro de la venta.' }));
    },
  });

  const selectedBarberSupportsService = useMemo(() => {
    if (!selectedBarber || !selectedService) {
      return true;
    }

    if (!selectedBarber.serviceIds || selectedBarber.serviceIds.length === 0) {
      return true;
    }

    return selectedBarber.serviceIds.includes(selectedService.id);
  }, [selectedBarber, selectedService]);

  function resetFlow() {
    setCustomerMode('existing');
    setCustomerSearch('');
    setSelectedCustomer(null);
    setSelectedBarber(null);
    setSelectedService(null);
    setSelectedPaymentId(manualPaymentOptions[0]?.id ?? 'cash');
    setAmountText('');
    setReferenceText('');
    setActionError(null);
    setCustomerError(null);
    setSuccessSale(null);
    setPendingSaleId(null);
    setQuickCustomerForm({
      nombre: '',
      apellido: '',
      telefono: '',
      email: '',
      observaciones: '',
    });
  }

  function clearPendingSaleDraft() {
    setPendingSaleId(null);
  }

  function selectCustomerMode(nextMode: CustomerMode) {
    setCustomerMode(nextMode);
    setActionError(null);
    setCustomerError(null);
    clearPendingSaleDraft();

    if (nextMode === 'create') {
      setSelectedCustomer(null);
      setCustomerSearch('');
    }
  }

  async function submitQuickCustomer() {
    if (!canCreateCustomer) {
      setCustomerError('Tu rol actual no puede crear clientes desde esta pantalla.');
      return;
    }

    if (!quickCustomerForm.nombre.trim() || !quickCustomerForm.apellido.trim() || !quickCustomerForm.telefono.trim() || !quickCustomerForm.email.trim()) {
      setCustomerError('Completá nombre, apellido, teléfono y email para crear el cliente.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(quickCustomerForm.email.trim())) {
      setCustomerError('Ingresá un email válido para crear el cliente.');
      return;
    }

    try {
      setCustomerError(null);
      const input: CustomerCreateInput = {
        nombre: quickCustomerForm.nombre.trim(),
        apellido: quickCustomerForm.apellido.trim(),
        telefono: quickCustomerForm.telefono.trim(),
        email: quickCustomerForm.email.trim(),
        observaciones: quickCustomerForm.observaciones.trim() || null,
        fechaNacimiento: null,
        source: 'ADMIN',
        acceptsTransactionalNotifications: true,
        acceptsMarketingNotifications: false,
        preferredChannel: null,
      };

      await createCustomerMutation.mutateAsync(input);
    } catch (error) {
      setCustomerError(humanizeApiError(error, { fallback: 'No pudimos crear el cliente rápido.' }));
    }
  }

  async function submitQuickSale() {
    if (!selectedCustomer) {
      setActionError('Seleccioná un cliente para registrar la venta.');
      return;
    }

    if (customerMode === 'create' && !selectedCustomer) {
      setActionError('Primero guardá el cliente rápido para continuar con la venta.');
      return;
    }

    if (!selectedBarber) {
      setActionError('Seleccioná un profesional para continuar.');
      return;
    }

    if (!selectedService) {
      setActionError('Seleccioná un servicio para calcular la venta.');
      return;
    }

    if (!selectedPayment) {
      setActionError('Elegí un medio de pago real para registrar el cobro.');
      return;
    }

    if (!selectedBarberSupportsService) {
      setActionError('El profesional seleccionado no tiene ese servicio dentro de su alcance actual.');
      return;
    }

    if (!activeSucursal?.id) {
      setActionError('Falta una sucursal activa para registrar la venta.');
      return;
    }

    const amount = Number(amountText.trim() || previewTotal);
    if (!Number.isInteger(amount) || amount <= 0) {
      setActionError('Ingresá un importe válido para cobrar la venta.');
      return;
    }

    try {
      setActionError(null);

      let saleId = pendingSaleId;
      if (!saleId) {
        const createdSale = await createSaleMutation.mutateAsync(buildQuickSaleInput({
          customerId: selectedCustomer.id,
          barber: selectedBarber,
          service: selectedService,
        }));
        saleId = createdSale.id;
        setPendingSaleId(createdSale.id);
      }

      await collectSaleMutation.mutateAsync({
        saleId,
        amount,
        reference: referenceText,
      });
    } catch (error) {
      setActionError(humanizeApiError(error, { fallback: 'No pudimos completar la venta rápida.' }));
    }
  }

  if (successSale) {
    return (
      <BFScreen>
        <BFHeader
          eyebrow="Venta rápida"
          title="Venta cobrada"
          subtitle={successCopy.subtitle}
        />

        <BFSuccessState
          eyebrow="Operación lista"
          title="Mostrador resuelto"
          description={successCopy.description}
        >
          <Text style={styles.successName}>{getSuccessCustomerLabel({ sale: successSale, selectedCustomer })}</Text>
          <Text style={styles.successMeta}>{selectedService?.nombre ?? 'Servicio'} · {formatCurrency(successSale.total)}</Text>
          <View style={styles.badges}>
            <BFStatusBadge status={successSale.estado} />
            <BFChip label={getMedioPagoLabel(successSale.cobros[successSale.cobros.length - 1]?.medioPago ?? selectedPayment.medioPago)} tone="accent" />
          </View>
          <View style={styles.actionsColumn}>
            <BFButton label="Ir a Home Hoy" onPress={() => navigation.navigate('HomeToday')} />
            <BFButton label="Nueva venta" onPress={resetFlow} variant="secondary" />
          </View>
        </BFSuccessState>
      </BFScreen>
    );
  }

  if (barbersQuery.isLoading || servicesQuery.isLoading) {
    return (
      <BFScreen>
        <BFHeader
          eyebrow="Nueva venta"
          title="Venta rápida"
          subtitle="Estamos cargando los catálogos mínimos para vender sin turno desde el celular."
          action={<BFButton label="Volver" onPress={() => navigation.goBack()} variant="ghost" />}
        />
        <BFLoadingState title="Preparando venta rápida" description="Traemos clientes, profesionales y servicios del backend actual." />
      </BFScreen>
    );
  }

  if (barbersQuery.isError || servicesQuery.isError) {
    return (
      <BFScreen>
        <BFHeader
          eyebrow="Nueva venta"
          title="Venta rápida"
          subtitle="No pudimos completar los lookups mínimos para este slice."
          action={<BFButton label="Volver" onPress={() => navigation.goBack()} variant="ghost" />}
        />
        <BFErrorState
          title="Faltan datos para vender"
          description={humanizeApiError(barbersQuery.error ?? servicesQuery.error, { fallback: 'No pudimos cargar profesionales o servicios.' })}
          actionLabel="Reintentar"
          onAction={() => {
            void barbersQuery.refetch();
            void servicesQuery.refetch();
          }}
        />
      </BFScreen>
    );
  }

  return (
    <BFScreen>
      <BFHeader
        eyebrow="Nueva venta"
        title="Venta rápida"
        subtitle={activeSucursal ? `Sucursal activa: ${activeSucursal.nombre}` : 'Necesitás una sucursal activa para cobrar.'}
        action={<BFButton label="Volver" onPress={() => navigation.goBack()} variant="ghost" />}
      />

      {activeRole === 'BARBERO' ? (
        <BFInlineNotice
          tone="warning"
          title="Alcance del rol BARBERO"
          description="Podés intentar cobrar desde tu scope, pero el backend sigue validando que la venta quede vinculada a tu perfil operativo."
        />
      ) : null}

      {actionError ? <BFErrorState title="Venta no registrada" description={actionError} /> : null}

      <BFCard>
        <BFSectionTitle title="Cliente" subtitle="Toda venta rápida debe quedar asociada a un cliente real existente o creado en el momento." />

        <View style={styles.modeRow}>
          <Pressable
            accessibilityRole="button"
            onPress={() => selectCustomerMode('existing')}
            style={({ pressed }) => [styles.modeChip, customerMode === 'existing' ? styles.modeChipSelected : null, pressed ? styles.selectionTilePressed : null]}
          >
            <Text style={styles.modeChipLabel}>Buscar cliente</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={!canCreateCustomer}
            onPress={() => selectCustomerMode('create')}
            style={({ pressed }) => [styles.modeChip, customerMode === 'create' ? styles.modeChipSelected : null, !canCreateCustomer ? styles.modeChipDisabled : null, pressed && canCreateCustomer ? styles.selectionTilePressed : null]}
          >
            <Text style={styles.modeChipLabel}>Crear cliente</Text>
          </Pressable>
        </View>

        {customerError ? <BFErrorState title="Cliente no disponible" description={customerError} /> : null}

        {customerMode === 'existing' ? (
          <>
            {selectedCustomer ? (
              <View style={styles.selectedSummary}>
                <Text style={styles.selectedName}>{resolveCustomerDisplayName(selectedCustomer)}</Text>
                <Text style={styles.selectedMeta}>{selectedCustomer.telefono ?? selectedCustomer.email ?? 'Sin dato de contacto principal'}</Text>
              </View>
            ) : (
              <BFInlineNotice description="Elegí un cliente existente o creá uno nuevo antes de cobrar la venta." />
            )}

            <BFTextInput
              label="Buscar cliente"
              value={customerSearch}
              onChangeText={(value) => {
                setCustomerSearch(value);
                setActionError(null);
                clearPendingSaleDraft();
              }}
              placeholder="Buscá por nombre, teléfono o email"
            />

            {!shouldShowCustomerLookupFeedback ? null : deferredCustomerSearch.length === 0 ? (
              <BFInlineNotice tone="warning" description="Escribí al menos 2 caracteres para buscar clientes existentes." />
            ) : deferredCustomerSearch.length < 2 ? (
              <BFInlineNotice tone="warning" description="Escribí al menos 2 caracteres para activar la búsqueda." />
            ) : customerQuery.isLoading ? (
              <BFLoadingState title="Buscando clientes" description="Consultamos el endpoint real de clientes para este contexto." />
            ) : customerQuery.isError ? (
              <BFErrorState
                title="No pudimos buscar clientes"
                description={humanizeApiError(customerQuery.error, { fallback: 'La búsqueda de clientes no respondió como esperábamos.' })}
                actionLabel="Reintentar"
                onAction={() => void customerQuery.refetch()}
              />
            ) : customerQuery.data?.length ? (
              <View style={styles.optionList}>
                {customerQuery.data.slice(0, 8).map((customer) => (
                  <Pressable
                    key={customer.id}
                    accessibilityRole="button"
                    onPress={() => {
                      setSelectedCustomer(customer);
                      setActionError(null);
                      clearPendingSaleDraft();
                    }}
                    style={({ pressed }) => [styles.selectionTile, selectedCustomer?.id === customer.id ? styles.selectionTileSelected : null, pressed ? styles.selectionTilePressed : null]}
                  >
                    <Text style={styles.selectionTitle}>{resolveCustomerDisplayName(customer)}</Text>
                    <Text style={styles.selectionHint}>{customer.telefono ?? customer.email ?? customer.sucursal?.nombre ?? 'Cliente activo'}</Text>
                  </Pressable>
                ))}
              </View>
            ) : (
              <BFInlineNotice tone="warning" description="No encontramos clientes para esa búsqueda. Creá uno rápido si tu rol lo permite." />
            )}
          </>
        ) : null}

        {customerMode === 'create' ? (
          <>
            {!canCreateCustomer ? (
              <BFInlineNotice tone="warning" description="Tu rol actual no puede crear clientes. Buscá un cliente existente para continuar." />
            ) : (
              <>
                <BFInlineNotice
                  tone="warning"
                  title="Datos mínimos obligatorios"
                  description="La alta rápida exige nombre, apellido, teléfono y email válidos. La venta no se registra sin ese cliente real."
                />
                <BFTextInput
                  label="Nombre"
                  value={quickCustomerForm.nombre}
                  onChangeText={(value) => {
                    setQuickCustomerForm((current) => ({ ...current, nombre: value }));
                    clearPendingSaleDraft();
                  }}
                  placeholder="Nombre"
                />
                <BFTextInput
                  label="Apellido"
                  value={quickCustomerForm.apellido}
                  onChangeText={(value) => {
                    setQuickCustomerForm((current) => ({ ...current, apellido: value }));
                    clearPendingSaleDraft();
                  }}
                  placeholder="Apellido"
                  helper="Obligatorio para crear el cliente."
                />
                <BFTextInput
                  label="Teléfono"
                  value={quickCustomerForm.telefono}
                  onChangeText={(value) => {
                    setQuickCustomerForm((current) => ({ ...current, telefono: value }));
                    clearPendingSaleDraft();
                  }}
                  placeholder="Teléfono"
                  helper="Obligatorio para crear el cliente."
                  keyboardType="phone-pad"
                />
                <BFTextInput
                  label="Email"
                  value={quickCustomerForm.email}
                  onChangeText={(value) => {
                    setQuickCustomerForm((current) => ({ ...current, email: value }));
                    clearPendingSaleDraft();
                  }}
                  placeholder="Email"
                  helper="Obligatorio para crear el cliente."
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
                <BFTextInput
                  label="Observación"
                  value={quickCustomerForm.observaciones}
                  onChangeText={(value) => {
                    setQuickCustomerForm((current) => ({ ...current, observaciones: value }));
                    clearPendingSaleDraft();
                  }}
                  placeholder="Observación opcional"
                  multiline
                />
                <BFButton label="Guardar cliente rápido" onPress={() => void submitQuickCustomer()} variant="secondary" loading={createCustomerMutation.isPending} />
              </>
            )}
          </>
        ) : null}
      </BFCard>

      <BFCard>
        <BFSectionTitle title="Profesional" subtitle="Elegí el barbero o profesional que atenderá esta venta de mostrador." />
        {selectedBarber ? (
          <View style={styles.selectedSummary}>
            <Text style={styles.selectedName}>{resolveBarberDisplayName(selectedBarber)}</Text>
            <Text style={styles.selectedMeta}>{selectedBarber.publicRole ?? selectedBarber.email ?? 'Profesional activo'}</Text>
          </View>
        ) : null}
        <View style={styles.optionList}>
          {barbersQuery.data?.map((barber) => (
            <Pressable
              key={barber.id}
              accessibilityRole="button"
              onPress={() => {
                setSelectedBarber(barber);
                setActionError(null);
                clearPendingSaleDraft();
              }}
              style={({ pressed }) => [styles.selectionTile, selectedBarber?.id === barber.id ? styles.selectionTileSelected : null, pressed ? styles.selectionTilePressed : null]}
            >
              <Text style={styles.selectionTitle}>{resolveBarberDisplayName(barber)}</Text>
              <Text style={styles.selectionHint}>{barber.publicRole ?? barber.email ?? 'Profesional activo'}</Text>
            </Pressable>
          ))}
        </View>
      </BFCard>

      <BFCard>
        <BFSectionTitle title="Servicio" subtitle="Mantenemos este primer slice acotado a un servicio por venta rápida." />
        {selectedService ? (
          <View style={styles.selectedSummary}>
            <Text style={styles.selectedName}>{selectedService.nombre}</Text>
            <Text style={styles.selectedMeta}>{selectedService.categoria} · {resolveServicePriceLabel(selectedService)}</Text>
          </View>
        ) : null}
        <View style={styles.optionList}>
          {servicesQuery.data?.map((service) => {
            const disabledByBarber = Boolean(selectedBarber?.serviceIds?.length)
              && !selectedBarber?.serviceIds?.includes(service.id);

            return (
              <Pressable
                key={service.id}
                accessibilityRole="button"
                onPress={() => {
                  setSelectedService(service);
                  setActionError(null);
                  clearPendingSaleDraft();
                }}
                style={({ pressed }) => [
                  styles.selectionTile,
                  selectedService?.id === service.id ? styles.selectionTileSelected : null,
                  disabledByBarber ? styles.selectionTileDisabled : null,
                  pressed ? styles.selectionTilePressed : null,
                ]}
              >
                <Text style={styles.selectionTitle}>{service.nombre}</Text>
                <Text style={styles.selectionHint}>{service.categoria} · {resolveServicePriceLabel(service)}</Text>
              </Pressable>
            );
          })}
        </View>
      </BFCard>

      <BFCard>
        <BFSectionTitle title="Resumen" subtitle="El precio visible es un preview; el backend sigue siendo la fuente de verdad del documento comercial." />
        <Text style={styles.totalValue}>{formatCurrency(previewTotal)}</Text>
        <Text style={styles.totalHint}>{selectedService ? `${selectedService.nombre} · 1 servicio` : 'Elegí un servicio para calcular el total.'}</Text>
      </BFCard>

      <BFCard>
        <BFSectionTitle title="Medio de pago" subtitle="Usamos los medios reales del contrato actual, sin mapeos temporales." />
        <View style={styles.optionList}>
          {manualPaymentOptions.map((option) => (
            <BFPaymentMethodCard
              key={option.id}
              label={option.label}
              hint={getMedioPagoLabel(option.medioPago)}
              selected={selectedPaymentId === option.id}
              onPress={() => setSelectedPaymentId(option.id)}
            />
          ))}
        </View>
        {selectedPayment.medioPago === 'CUENTA_CORRIENTE' ? (
          <BFInlineNotice tone="info" description="Cuenta corriente registra el cobro comercial, pero no genera movimiento inmediato de caja." />
        ) : null}
      </BFCard>

      <BFCard>
        <BFSectionTitle title="Cobro" subtitle="El monto queda editable porque el backend ya soporta cobros parciales sin circuito paralelo." />
        <View style={styles.fieldGroup}>
          <BFMoneyInput
            label="Monto"
            value={amountText}
            onChangeText={setAmountText}
            placeholder={previewTotal ? String(previewTotal) : '0'}
            helper={previewTotal ? `Si lo dejás vacío, usamos ${formatCurrency(previewTotal)}.` : 'Elegí un servicio para sugerir un total.'}
          />
        </View>
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Referencia opcional</Text>
          <BFTextInput
            label="Referencia opcional"
            value={referenceText}
            onChangeText={setReferenceText}
            placeholder={selectedPayment.referencePlaceholder ?? 'Referencia opcional'}
            multiline
          />
        </View>
      </BFCard>

      <BFCard>
        <View style={styles.actionsColumn}>
          <BFButton
            label="Cobrar venta"
            onPress={() => void submitQuickSale()}
            loading={createSaleMutation.isPending || collectSaleMutation.isPending}
          />
          <BFButton label="Volver a Home Hoy" onPress={() => navigation.navigate('HomeToday')} variant="ghost" />
        </View>
      </BFCard>
    </BFScreen>
  );
}

const styles = StyleSheet.create({
  selectedSummary: {
    gap: spacing.xs,
  },
  selectedName: {
    color: colors.ink,
    fontSize: 22,
    fontWeight: '800',
  },
  selectedMeta: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  searchInput: {
    minHeight: 52,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    color: colors.ink,
    fontSize: 16,
  },
  optionList: {
    gap: spacing.sm,
  },
  modeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  modeChip: {
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  modeChipSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  modeChipDisabled: {
    opacity: 0.45,
  },
  modeChipLabel: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '800',
  },
  selectionTile: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: spacing.md,
    gap: spacing.xs,
  },
  selectionTileSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  selectionTileDisabled: {
    opacity: 0.45,
  },
  selectionTilePressed: {
    transform: [{ scale: 0.99 }],
  },
  selectionTitle: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '800',
  },
  selectionHint: {
    color: colors.muted,
    fontSize: 13,
  },
  totalValue: {
    color: colors.ink,
    fontSize: 42,
    fontWeight: '900',
  },
  totalHint: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 22,
  },
  fieldGroup: {
    gap: spacing.xs,
  },
  fieldLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  referenceInput: {
    minHeight: 88,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  successName: {
    color: colors.ink,
    fontSize: 22,
    fontWeight: '800',
  },
  successMeta: {
    color: colors.accent,
    fontSize: 16,
    fontWeight: '700',
  },
  actionsColumn: {
    gap: spacing.sm,
  },
});