import { BFKeyboardAwareScrollView } from '../ui/BFKeyboardAwareScrollView';
import type {
  AppointmentRecord,
  BarberSummary,
  CustomerSummary,
  ServiceSummary,
} from '@barberos/api-client';
import { defineGuidedFlowSteps, defineOperationalActions } from '@barberos/ui-foundation';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { humanizeApiError } from '../api/humanizeApiError';
import {
  createAppointment,
  fetchAppointmentDetail,
  fetchAppointmentsForDate,
  updateAppointment,
} from '../api/appointmentsApi';
import {
  listBarbers,
  listServices,
  resolveBarberDisplayName,
  resolveCustomerDisplayName,
  resolveServicePriceLabel,
  searchCustomers,
} from '../api/lookupsApi';
import { useAuth } from '../auth/AuthProvider';
import { useNotificationSummary } from '../hooks/useNotificationSummary';
import { getMobileTerminology, type MobileTerminology } from '../lib/mobileTerminology';
import {
  buildAvailableAppointmentSlots,
  resolveAppointmentBlockDuration,
  type AppointmentSlot as Slot,
} from '../lib/appointmentSlots';
import type { AgendaStackParamList } from '../navigation/types';
import { radii, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFActionBar } from '../ui/BFActionBar';
import { BFCard } from '../ui/BFCard';
import { BFIcon } from '../ui/BFIcon';
import { BFOperationalHeader } from '../ui/BFOperationalHeader';
import { BFSelectionCard } from '../ui/BFSelectionCard';
import { BFStepProgress } from '../ui/BFStepProgress';
import { BFTextInput } from '../ui/BFTextInput';
import { BFViewState } from '../ui/BFViewState';

type Props = NativeStackScreenProps<AgendaStackParamList, 'AppointmentFlow'>;
type CreateStep = 'customer' | 'service' | 'professional' | 'schedule' | 'confirm';
type RescheduleStep = 'schedule' | 'confirm';
type FlowStep = CreateStep | RescheduleStep;

function dateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildDateOptions() {
  const start = new Date();
  start.setHours(12, 0, 0, 0);

  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return dateInputValue(date);
  });
}

function formatDateLabel(value: string) {
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  }).format(new Date(`${value}T12:00:00`));
}

function stepTitle(step: FlowStep, terminology: MobileTerminology) {
  const labels: Record<FlowStep, string> = {
    customer: `Elegí ${terminology.customerSingular.toLowerCase()}`,
    service: `Elegí ${terminology.serviceSingular.toLowerCase()}`,
    professional: `Elegí ${terminology.professionalSingular.toLowerCase()}`,
    schedule: 'Elegí fecha y horario',
    confirm: 'Revisá antes de guardar',
  };
  return labels[step];
}

function stepLabel(step: FlowStep, terminology: MobileTerminology) {
  const labels: Record<FlowStep, string> = {
    customer: terminology.customerSingular,
    service: terminology.serviceSingular,
    professional: terminology.professionalSingular,
    schedule: 'Horario',
    confirm: 'Confirmar',
  };
  return labels[step];
}

export function AppointmentFlowScreen({ navigation, route }: Props) {
  const { appointmentId, mode } = route.params;
  const { session } = useAuth();
  const { theme } = useBFTheme();
  const colors = theme.colors;
  const queryClient = useQueryClient();
  const notificationsQuery = useNotificationSummary();
  const terminology = getMobileTerminology(session?.account?.productProfile);
  const stepIds: readonly FlowStep[] = mode === 'create'
    ? ['customer', 'service', 'professional', 'schedule', 'confirm']
    : ['schedule', 'confirm'];
  const [stepIndex, setStepIndex] = useState(0);
  const step = stepIds[stepIndex] ?? stepIds[0];
  const [customerSearch, setCustomerSearch] = useState('');
  const deferredCustomerSearch = useDeferredValue(customerSearch.trim());
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerSummary | null>(null);
  const [selectedService, setSelectedService] = useState<ServiceSummary | null>(null);
  const [selectedBarber, setSelectedBarber] = useState<BarberSummary | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [successAppointment, setSuccessAppointment] = useState<AppointmentRecord | null>(null);
  const activeSucursalId = session?.activeSucursalId ?? null;
  const dateOptions = useMemo(buildDateOptions, []);

  const appointmentQuery = useQuery({
    queryKey: ['appointments.detail', appointmentId],
    queryFn: () => fetchAppointmentDetail(appointmentId as string),
    enabled: mode === 'reschedule' && Boolean(appointmentId),
  });
  const servicesQuery = useQuery({
    queryKey: ['services.list', activeSucursalId],
    queryFn: listServices,
    enabled: Boolean(activeSucursalId),
    staleTime: 60_000,
  });
  const barbersQuery = useQuery({
    queryKey: ['barbers.list', activeSucursalId],
    queryFn: listBarbers,
    enabled: Boolean(activeSucursalId),
    staleTime: 60_000,
  });
  const customerQuery = useQuery({
    queryKey: ['customers.search', deferredCustomerSearch, activeSucursalId],
    queryFn: () => searchCustomers(deferredCustomerSearch),
    enabled: mode === 'create'
      && step === 'customer'
      && Boolean(activeSucursalId)
      && deferredCustomerSearch.length >= 2,
    staleTime: 30_000,
  });
  const dayAppointmentsQuery = useQuery({
    queryKey: ['appointments.day-slots', selectedDate, selectedBarber?.id, activeSucursalId],
    queryFn: () => fetchAppointmentsForDate(selectedDate as string, selectedBarber?.id),
    enabled: Boolean(activeSucursalId && selectedDate && selectedBarber),
  });

  useEffect(() => {
    setStepIndex(0);
    setSelectedCustomer(null);
    setSelectedService(null);
    setSelectedBarber(null);
    setSelectedDate(null);
    setSelectedSlot(null);
  }, [activeSucursalId]);

  useEffect(() => {
    if (mode !== 'reschedule' || !appointmentQuery.data || !servicesQuery.data || !barbersQuery.data) {
      return;
    }
    const appointment = appointmentQuery.data;
    setSelectedService((current) => current
      ?? servicesQuery.data.find((service) => service.id === appointment.servicio.id) ?? null);
    setSelectedBarber((current) => current
      ?? barbersQuery.data.find((barber) => barber.id === appointment.barbero.id) ?? null);
    setSelectedDate((current) => current ?? dateOptions[0] ?? appointment.fecha.slice(0, 10));
  }, [appointmentQuery.data, barbersQuery.data, dateOptions, mode, servicesQuery.data]);

  const compatibleBarbers = useMemo(() => (
    (barbersQuery.data ?? []).filter((barber) => (
      !selectedService
      || !barber.serviceIds?.length
      || barber.serviceIds.includes(selectedService.id)
    ))
  ), [barbersQuery.data, selectedService]);
  const availableSlots = useMemo(() => buildAvailableAppointmentSlots({
    barber: selectedBarber,
    service: selectedService,
    date: selectedDate,
    appointments: dayAppointmentsQuery.data ?? [],
    ignoredAppointmentId: mode === 'reschedule' ? appointmentId : undefined,
  }), [
    appointmentId,
    dayAppointmentsQuery.data,
    mode,
    selectedBarber,
    selectedDate,
    selectedService,
  ]);
  const progressSteps = defineGuidedFlowSteps(stepIds.map((id, index) => ({
    id,
    label: stepLabel(id, terminology),
    status: (index < stepIndex ? 'completed' : index === stepIndex ? 'current' : 'upcoming') as 'completed' | 'current' | 'upcoming',
  })));
  const requiredSucursalId = mode === 'reschedule'
    ? appointmentQuery.data?.sucursal?.id ?? null
    : activeSucursalId;
  const contextReady = Boolean(
    activeSucursalId
      && (mode === 'create' || !requiredSucursalId || requiredSucursalId === activeSucursalId),
  );

  const canContinue = step === 'customer'
    ? Boolean(selectedCustomer)
    : step === 'service'
      ? Boolean(selectedService)
      : step === 'professional'
        ? Boolean(selectedBarber)
        : step === 'schedule'
          ? Boolean(selectedDate && selectedSlot)
          : Boolean(
              selectedService
              && selectedBarber
              && selectedDate
              && selectedSlot
              && (mode === 'reschedule' || selectedCustomer),
            );

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!selectedService || !selectedBarber || !selectedDate || !selectedSlot) {
        throw new Error(`Faltan datos de ${terminology.appointmentSingular.toLowerCase()} para guardar.`);
      }
      if (!contextReady) {
        throw new Error(`Elegí la Sucursal de ${terminology.appointmentSingular.toLowerCase()} antes de guardar.`);
      }

      if (mode === 'reschedule') {
        if (!appointmentId) throw new Error(`No pudimos identificar ${terminology.appointmentSingular.toLowerCase()} a reprogramar.`);
        return updateAppointment(appointmentId, {
          fecha: selectedDate,
          horaInicio: selectedSlot.start,
          horaFin: selectedSlot.end,
        });
      }

      if (!selectedCustomer) throw new Error(`Seleccioná ${terminology.customerSingular.toLowerCase()} para crear ${terminology.appointmentSingular.toLowerCase()}.`);
      return createAppointment({
        clienteId: selectedCustomer.id,
        barberoId: selectedBarber.id,
        servicioId: selectedService.id,
        fecha: selectedDate,
        horaInicio: selectedSlot.start,
        horaFin: selectedSlot.end,
        estado: 'PENDIENTE',
        estadoAtencion: 'PENDIENTE',
        estadoCobro: 'PENDIENTE',
        precioEstimado: selectedService.precio,
        observaciones: null,
      });
    },
    onSuccess: async (appointment) => {
      setSuccessAppointment(appointment);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['appointments.today'] }),
        queryClient.invalidateQueries({ queryKey: ['appointments.day-slots'] }),
        queryClient.invalidateQueries({ queryKey: ['appointments.detail', appointment.id] }),
        queryClient.invalidateQueries({ queryKey: ['home-today'] }),
      ]);
    },
  });

  const actions = defineOperationalActions([
    ...(stepIndex > 0
      ? [{ id: 'back', label: 'Anterior', icon: 'chevron-right', hierarchy: 'secondary' }] as const
      : []),
    {
      id: step === 'confirm' ? 'save' : 'next',
      label: step === 'confirm'
        ? mode === 'create' ? `Crear ${terminology.appointmentSingular.toLowerCase()}` : 'Confirmar cambio'
        : 'Continuar',
      icon: step === 'confirm' ? 'check' : 'chevron-right',
      hierarchy: 'primary',
    },
  ] as const);

  if (successAppointment) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
        <View style={styles.stateContent}>
          <BFViewState
            actionLabel="Ver detalle"
            description={`${formatDateLabel(successAppointment.fecha.slice(0, 10))} · ${successAppointment.horaInicio}–${successAppointment.horaFin}`}
            kind="confirmation"
            onAction={() => navigation.replace('AppointmentDetail', { appointmentId: successAppointment.id })}
            title={mode === 'create' ? 'Creación confirmada' : 'Reprogramación confirmada'}
          />
          <Pressable accessibilityRole="button" onPress={() => navigation.navigate('Agenda')}>
            <Text style={[styles.link, { color: colors.primary }]}>Volver a {terminology.agendaLabel}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const lookupLoading = servicesQuery.isLoading || barbersQuery.isLoading || appointmentQuery.isLoading;
  const lookupError = servicesQuery.error ?? barbersQuery.error ?? appointmentQuery.error;

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <BFKeyboardAwareScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <Pressable
            accessibilityLabel="Cerrar flujo"
            accessibilityRole="button"
            onPress={() => navigation.goBack()}
            style={[styles.backButton, { backgroundColor: colors.surfaceStrong, borderColor: colors.border }]}
          >
            <BFIcon color={colors.text} name="close" size={22} />
          </Pressable>
          <Text style={[styles.topTitle, { color: colors.text }]}>
            {mode === 'create' ? `Crear ${terminology.appointmentSingular.toLowerCase()}` : `Reprogramar ${terminology.appointmentSingular.toLowerCase()}`}
          </Text>
        </View>

        <BFOperationalHeader
          eyebrow={mode === 'create' ? 'Alta guiada' : 'Cambio guiado'}
          notifications={notificationsQuery.data}
          title={contextReady ? stepTitle(step, terminology) : 'Elegí la Sucursal correcta para continuar'}
        />

        {!activeSucursalId ? (
          <BFViewState
            description={`La vista consolidada sirve para leer. Crear o mover ${terminology.appointmentSingular.toLowerCase()} requiere una Sucursal concreta; podés cambiarla desde el encabezado.`}
            kind="empty"
            title="Falta contexto operativo"
          />
        ) : !lookupLoading && mode === 'reschedule' && !contextReady ? (
          <BFViewState
            description={`${terminology.appointmentSingular} pertenece a ${appointmentQuery.data?.sucursal?.nombre ?? 'otra Sucursal'}. Cambiá el contexto desde el encabezado antes de continuar.`}
            kind="empty"
            title="La Sucursal no coincide"
          />
        ) : lookupLoading ? (
          <BFViewState
            description={`Estamos cargando ${terminology.servicePlural.toLowerCase()}, ${terminology.professionalPlural.toLowerCase()} y ${terminology.appointmentSingular.toLowerCase()} actual.`}
            kind="loading"
            title="Preparando el flujo"
          />
        ) : lookupError ? (
          <BFViewState
            actionLabel="Reintentar"
            description={humanizeApiError(lookupError, { fallback: 'No pudimos cargar los datos necesarios.' })}
            kind="error"
            onAction={() => {
              void servicesQuery.refetch();
              void barbersQuery.refetch();
              if (mode === 'reschedule') void appointmentQuery.refetch();
            }}
            title={`No pudimos preparar ${terminology.appointmentSingular.toLowerCase()}`}
          />
        ) : (
          <>
            <BFStepProgress steps={progressSteps} />

            {step === 'confirm' && saveMutation.isError ? (
              <BFViewState
                description={humanizeApiError(saveMutation.error, {
                  fallback: 'El horario pudo cambiar. Revisá la selección e intentá nuevamente.',
                })}
                kind="error"
                title="No pudimos guardar"
              />
            ) : null}

            {step === 'customer' ? (
              <BFCard>
                {selectedCustomer ? (
                  <BFSelectionCard
                    icon="user"
                    onPress={() => setSelectedCustomer(null)}
                    state="selected"
                    subtitle={selectedCustomer.telefono ?? selectedCustomer.email ?? 'Registro activo'}
                    title={resolveCustomerDisplayName(selectedCustomer)}
                  />
                ) : null}
                <BFTextInput
                  autoCapitalize="none"
                  label={`Buscar ${terminology.customerSingular.toLowerCase()}`}
                  onChangeText={(value) => {
                    setCustomerSearch(value);
                    setSelectedCustomer(null);
                  }}
                  placeholder="Nombre, teléfono o email"
                  value={customerSearch}
                />
                {deferredCustomerSearch.length < 2 ? (
                  <Text style={[styles.helper, { color: colors.textMuted }]}>
                    Escribí al menos dos caracteres. La creación de {terminology.customerPlural.toLowerCase()} queda fuera de este flujo corto.
                  </Text>
                ) : customerQuery.isLoading ? (
                  <BFViewState description="Buscando coincidencias reales." kind="loading" title={`Buscando ${terminology.customerSingular.toLowerCase()}`} />
                ) : customerQuery.isError ? (
                  <BFViewState
                    actionLabel="Reintentar"
                    description={humanizeApiError(customerQuery.error, { fallback: `No pudimos buscar ${terminology.customerPlural.toLowerCase()}.` })}
                    kind="error"
                    onAction={() => void customerQuery.refetch()}
                    title="No pudimos buscar"
                  />
                ) : customerQuery.data?.length ? (
                  <View style={styles.options}>
                    {customerQuery.data.slice(0, 8).map((customer) => (
                      <BFSelectionCard
                        key={customer.id}
                        icon="user"
                        onPress={() => setSelectedCustomer(customer)}
                        state={selectedCustomer?.id === customer.id ? 'selected' : 'idle'}
                        subtitle={customer.telefono ?? customer.email ?? 'Registro activo'}
                        title={resolveCustomerDisplayName(customer)}
                      />
                    ))}
                  </View>
                ) : (
                  <BFViewState
                    description={`Probá otra búsqueda o creá ${terminology.customerSingular.toLowerCase()} desde el módulo correspondiente.`}
                    kind="empty"
                    title="Sin coincidencias"
                  />
                )}
              </BFCard>
            ) : null}

            {step === 'service' ? (
              <View style={styles.options}>
                {(servicesQuery.data ?? []).map((service) => (
                  <BFSelectionCard
                    key={service.id}
                    icon="calendar"
                    onPress={() => {
                      setSelectedService(service);
                      setSelectedBarber(null);
                      setSelectedSlot(null);
                    }}
                    state={selectedService?.id === service.id ? 'selected' : 'idle'}
                    subtitle={`${service.duracionMinutos} min · ${resolveServicePriceLabel(service)}`}
                    title={service.nombre}
                  />
                ))}
              </View>
            ) : null}

            {step === 'professional' ? (
              compatibleBarbers.length ? (
                <View style={styles.options}>
                  {compatibleBarbers.map((barber) => (
                    <BFSelectionCard
                      key={barber.id}
                      icon="user"
                      onPress={() => {
                        setSelectedBarber(barber);
                        setSelectedSlot(null);
                      }}
                      state={selectedBarber?.id === barber.id ? 'selected' : 'idle'}
                      subtitle={barber.publicRole ?? `${terminology.professionalSingular} disponible`}
                      title={resolveBarberDisplayName(barber)}
                    />
                  ))}
                </View>
              ) : (
                <BFViewState
                  description={`Volvé y elegí otro ${terminology.serviceSingular.toLowerCase()} o revisá la configuración de ${terminology.professionalPlural.toLowerCase()}.`}
                  kind="empty"
                  title={`No hay ${terminology.professionalPlural.toLowerCase()} compatibles`}
                />
              )
            ) : null}

            {step === 'schedule' ? (
              <View style={styles.schedule}>
                {mode === 'reschedule' && appointmentQuery.data ? (
                  <BFCard>
                    <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>Horario actual</Text>
                    <Text style={[styles.summaryValue, { color: colors.text }]}>
                      {formatDateLabel(appointmentQuery.data.fecha.slice(0, 10))} · {appointmentQuery.data.horaInicio}–{appointmentQuery.data.horaFin}
                    </Text>
                  </BFCard>
                ) : null}
                <ScrollView horizontal contentContainerStyle={styles.dateRow} showsHorizontalScrollIndicator={false}>
                  {dateOptions.map((date) => (
                    <BFSelectionCard
                      key={date}
                      icon="calendar"
                      onPress={() => {
                        setSelectedDate(date);
                        setSelectedSlot(null);
                      }}
                      state={selectedDate === date ? 'selected' : 'idle'}
                      title={formatDateLabel(date)}
                    />
                  ))}
                </ScrollView>
                {!selectedDate ? (
                  <BFViewState description="Primero elegí uno de los próximos siete días." kind="empty" title="Elegí una fecha" />
                ) : dayAppointmentsQuery.isLoading ? (
                  <BFViewState description={`Descontamos ocupaciones reales de ${terminology.professionalSingular.toLowerCase()}.`} kind="loading" title="Buscando horarios" />
                ) : dayAppointmentsQuery.isError ? (
                  <BFViewState
                    actionLabel="Reintentar"
                    description={humanizeApiError(dayAppointmentsQuery.error, { fallback: `No pudimos consultar ${terminology.agendaLabel.toLowerCase()} de ${terminology.professionalSingular.toLowerCase()}.` })}
                    kind="error"
                    onAction={() => void dayAppointmentsQuery.refetch()}
                    title="No pudimos consultar ocupaciones"
                  />
                ) : availableSlots.length ? (
                  <View style={styles.slotGrid}>
                    {availableSlots.map((slot) => (
                      <Pressable
                        key={slot.start}
                        accessibilityRole="button"
                        accessibilityState={{ selected: selectedSlot?.start === slot.start }}
                        onPress={() => setSelectedSlot(slot)}
                        style={[
                          styles.slot,
                          {
                            backgroundColor: selectedSlot?.start === slot.start ? colors.primary : colors.surfaceStrong,
                            borderColor: selectedSlot?.start === slot.start ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text style={[styles.slotText, { color: selectedSlot?.start === slot.start ? colors.onPrimary : colors.text }]}>
                          {slot.start}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : (
                  <BFViewState
                    description={`No quedan bloques compatibles con la duración de ${terminology.serviceSingular.toLowerCase()} y ${terminology.agendaLabel.toLowerCase()} actual.`}
                    kind="empty"
                    title="Sin horarios libres"
                  />
                )}
                <Text style={[styles.helper, { color: colors.textMuted }]}>
                  {selectedService && resolveAppointmentBlockDuration(selectedService.duracionMinutos) !== selectedService.duracionMinutos
                    ? `${terminology.serviceSingular} dura ${selectedService.duracionMinutos} min y ${terminology.agendaLabel.toLowerCase()} reserva ${resolveAppointmentBlockDuration(selectedService.duracionMinutos)} min para respetar bloques de 15. `
                    : ''}
                  La disponibilidad se vuelve a validar al confirmar para evitar solapamientos.
                </Text>
              </View>
            ) : null}

            {step === 'confirm' ? (
              <BFCard>
                <SummaryRow
                  label={terminology.customerSingular}
                  value={mode === 'create'
                    ? selectedCustomer ? resolveCustomerDisplayName(selectedCustomer) : `Sin ${terminology.customerSingular.toLowerCase()}`
                    : appointmentQuery.data
                      ? `${appointmentQuery.data.cliente.nombre} ${appointmentQuery.data.cliente.apellido}`.trim()
                      : `${terminology.customerSingular} de ${terminology.appointmentSingular.toLowerCase()}`}
                />
                <SummaryRow label={terminology.serviceSingular} value={selectedService?.nombre ?? `Sin ${terminology.serviceSingular.toLowerCase()}`} />
                <SummaryRow label={terminology.professionalSingular} value={selectedBarber ? resolveBarberDisplayName(selectedBarber) : `Sin ${terminology.professionalSingular.toLowerCase()}`} />
                <SummaryRow label="Fecha" value={selectedDate ? formatDateLabel(selectedDate) : 'Sin fecha'} />
                <SummaryRow label="Horario" value={selectedSlot ? `${selectedSlot.start}–${selectedSlot.end}` : 'Sin horario'} />
                <SummaryRow
                  label="Sucursal"
                  value={session?.sucursales.find((branch) => branch.id === activeSucursalId)?.nombre ?? 'Sucursal activa'}
                />
                <Text style={[styles.helper, { color: colors.textMuted }]}>
                  {mode === 'create'
                    ? `Se creará pendiente, sin cobro ni movimiento de ${terminology.cashSingular.toLowerCase()}.`
                    : `${terminology.appointmentSingular} actual sólo cambia después de confirmar y validar el nuevo horario.`}
                </Text>
              </BFCard>
            ) : null}
          </>
        )}
      </BFKeyboardAwareScrollView>

      {contextReady && !lookupLoading && !lookupError ? (
        <View style={[styles.fixedBar, { backgroundColor: colors.background }]}>
          <BFActionBar
            actions={actions.map((action) => ({
              ...action,
              disabled: action.id !== 'back' && !canContinue,
              loading: action.id === 'save' && saveMutation.isPending,
              onPress: () => {
                if (action.id === 'back') {
                  saveMutation.reset();
                  setStepIndex((current) => Math.max(0, current - 1));
                  return;
                }
                if (action.id === 'save') {
                  saveMutation.mutate();
                  return;
                }
                if (canContinue) {
                  setStepIndex((current) => Math.min(stepIds.length - 1, current + 1));
                }
              },
            }))}
          />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  const { theme } = useBFTheme();
  return (
    <View style={styles.summaryRow}>
      <Text style={[styles.summaryLabel, { color: theme.colors.textMuted }]}>{label}</Text>
      <Text style={[styles.summaryValue, { color: theme.colors.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  content: {
    gap: spacing.lg,
    paddingBottom: spacing.lg,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
  },
  stateContent: {
    flex: 1,
    gap: spacing.lg,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  topBar: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
  },
  backButton: {
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    height: 48,
    justifyContent: 'center',
    width: 48,
  },
  topTitle: {
    flex: 1,
    fontSize: 21,
    fontWeight: '900',
  },
  options: {
    gap: spacing.sm,
  },
  schedule: {
    gap: spacing.md,
  },
  dateRow: {
    gap: spacing.sm,
  },
  slotGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  slot: {
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 48,
    minWidth: 72,
    paddingHorizontal: spacing.sm,
  },
  slotText: {
    fontSize: 15,
    fontWeight: '900',
  },
  helper: {
    fontSize: 13,
    lineHeight: 19,
  },
  summaryRow: {
    gap: 3,
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  summaryValue: {
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 23,
  },
  fixedBar: {
    paddingBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
  },
  link: {
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'center',
  },
});
