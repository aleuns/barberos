import type { BarberSummary, CustomerCreateInput, CustomerSummary, SaleCreateInput, SaleRecord, ServiceSummary } from '@barberos/api-client';
import { isValidWhatsappPhone } from '@barberos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { humanizeApiError } from '../api/humanizeApiError';
import { createQuickCustomer, listBarbers, listServices, resolveCustomerDisplayName, searchCustomers } from '../api/lookupsApi';
import { buildSaleObservation, collectSale, createQuickSale, getTodaySalesDate, manualPaymentOptions } from '../api/salesApi';
import { useAuth } from '../auth/AuthProvider';
import { getMobileTerminology } from '../lib/mobileTerminology';

export type QuickSaleSheet = 'customer' | 'quick-customer' | 'service' | 'professional' | 'payment' | null;

export type QuickCustomerForm = {
  nombre: string;
  apellido: string;
  telefono: string;
  email: string;
  observaciones: string;
};

const emptyCustomerForm: QuickCustomerForm = {
  nombre: '',
  apellido: '',
  telefono: '',
  email: '',
  observaciones: '',
};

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
    items: [{
      tipoItem: 'SERVICIO',
      servicioId: input.service.id,
      productoId: null,
      barberoId: input.barber.id,
      descripcion: input.service.nombre,
      cantidad: 1,
      precioUnitario: input.service.precio,
      descuento: 0,
      subtotal: input.service.precio,
    }],
  };
}

export function useQuickSaleDraft() {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const activeBarberia = session?.barberias.find((item) => item.id === session.activeBarberiaId) ?? null;
  const activeSucursal = session?.sucursales.find((item) => item.id === session.activeSucursalId) ?? null;
  const activeRole = typeof activeBarberia?.rol === 'string' ? activeBarberia.rol : 'OPERATIVO';
  const canCreateCustomer = activeRole === 'OWNER' || activeRole === 'ADMIN';
  const terminology = getMobileTerminology(session?.account?.productProfile);

  const [activeSheet, setActiveSheet] = useState<QuickSaleSheet>(null);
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
  const [quickCustomerForm, setQuickCustomerForm] = useState<QuickCustomerForm>(emptyCustomerForm);

  const selectedPayment = manualPaymentOptions.find((option) => option.id === selectedPaymentId) ?? manualPaymentOptions[0];
  const previewTotal = selectedService?.precio ?? 0;
  const effectiveAmount = Number(amountText.trim() || previewTotal);
  const selectedBarberSupportsService = !selectedBarber
    || !selectedService
    || !selectedBarber.serviceIds?.length
    || selectedBarber.serviceIds.includes(selectedService.id);
  const missingSlots = [
    !selectedCustomer ? terminology.customerSingular : null,
    !selectedService ? terminology.serviceSingular : null,
    !selectedBarber ? terminology.professionalSingular : null,
    !selectedPayment ? 'Pago' : null,
    !Number.isInteger(effectiveAmount) || effectiveAmount <= 0 ? 'Monto' : null,
  ].filter((slot): slot is string => Boolean(slot));
  const ticketReady = Boolean(activeSucursal && missingSlots.length === 0 && selectedBarberSupportsService);
  const nextSheet: Exclude<QuickSaleSheet, null> = !selectedCustomer
    ? 'customer'
    : !selectedService
      ? 'service'
      : !selectedBarber
        ? 'professional'
        : 'payment';

  const customerQuery = useQuery({
    queryKey: ['customers.search', deferredCustomerSearch, session?.activeBarberiaId],
    queryFn: () => searchCustomers(deferredCustomerSearch),
    enabled: activeSheet === 'customer' && deferredCustomerSearch.length >= 2,
    staleTime: 30_000,
  });

  const barbersQuery = useQuery({
    queryKey: ['barbers.list', session?.activeSucursalId],
    queryFn: listBarbers,
    staleTime: 60_000,
  });

  const servicesQuery = useQuery({
    queryKey: ['services.list', session?.activeSucursalId],
    queryFn: listServices,
    staleTime: 60_000,
  });

  const createSaleMutation = useMutation({
    mutationKey: ['sales.quick.create'],
    mutationFn: (input: SaleCreateInput) => createQuickSale(input),
  });

  const createCustomerMutation = useMutation({
    mutationKey: ['customers.create'],
    mutationFn: (input: CustomerCreateInput) => createQuickCustomer(input),
    onSuccess: (createdCustomer) => {
      setSelectedCustomer(createdCustomer);
      setCustomerSearch(resolveCustomerDisplayName(createdCustomer));
      setCustomerError(null);
      setPendingSaleId(null);
      setActiveSheet(null);
    },
    onError: (error) => {
      setCustomerError(humanizeApiError(error, { fallback: `No pudimos crear ${terminology.customerSingular.toLowerCase()}.` }));
    },
  });

  const collectSaleMutation = useMutation({
    mutationKey: ['sales.addPayment'],
    mutationFn: (input: { saleId: string; amount: number; reference: string }) => {
      if (!selectedPayment) {
        throw new Error('Elegí un medio de pago.');
      }
      return collectSale(input.saleId, {
        fecha: getTodaySalesDate(),
        medioPago: selectedPayment.medioPago,
        monto: input.amount,
        observacion: buildSaleObservation(selectedPayment, input.reference),
      });
    },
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
      setActionError(humanizeApiError(error, { fallback: `No pudimos registrar ${terminology.saleSingular.toLowerCase()}.` }));
    },
  });

  function clearPendingSaleDraft() {
    setPendingSaleId(null);
    setActionError(null);
  }

  function chooseCustomer(customer: CustomerSummary) {
    setSelectedCustomer(customer);
    setCustomerSearch(resolveCustomerDisplayName(customer));
    clearPendingSaleDraft();
    setActiveSheet(null);
  }

  function chooseService(service: ServiceSummary) {
    setSelectedService(service);
    if (selectedBarber?.serviceIds?.length && !selectedBarber.serviceIds.includes(service.id)) {
      setSelectedBarber(null);
    }
    setAmountText('');
    clearPendingSaleDraft();
    setActiveSheet(null);
  }

  function chooseBarber(barber: BarberSummary) {
    setSelectedBarber(barber);
    clearPendingSaleDraft();
    setActiveSheet(null);
  }

  function choosePayment(paymentId: string) {
    setSelectedPaymentId(paymentId as typeof selectedPaymentId);
    setReferenceText('');
  }

  async function submitQuickCustomer() {
    if (!canCreateCustomer) {
      setCustomerError(`Tu rol actual no puede crear ${terminology.customerPlural.toLowerCase()} desde esta pantalla.`);
      return;
    }
    if (!activeSucursal) {
      setCustomerError(`Elegí una sucursal concreta antes de crear ${terminology.customerSingular.toLowerCase()}.`);
      return;
    }
    if (!quickCustomerForm.nombre.trim() || !quickCustomerForm.apellido.trim() || !isValidWhatsappPhone(quickCustomerForm.telefono) || !quickCustomerForm.email.trim()) {
      setCustomerError('Completá nombre, apellido, teléfono y email.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(quickCustomerForm.email.trim())) {
      setCustomerError('Ingresá un email válido.');
      return;
    }

    setCustomerError(null);
    await createCustomerMutation.mutateAsync({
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
    }).catch(() => undefined);
  }

  async function submitQuickSale() {
    if (!activeSucursal) {
      setActionError('Elegí una sucursal concreta para cobrar.');
      return;
    }
    if (!selectedCustomer || !selectedService || !selectedBarber || !selectedPayment) {
      setActionError(`Completá los datos pendientes: ${missingSlots.join(', ')}.`);
      return;
    }
    if (!selectedBarberSupportsService) {
      setActionError(`La selección de ${terminology.professionalSingular.toLowerCase()} no ofrece ${terminology.serviceSingular.toLowerCase()}.`);
      return;
    }
    if (!Number.isInteger(effectiveAmount) || effectiveAmount <= 0) {
      setActionError('Ingresá un importe válido para cobrar.');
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
      await collectSaleMutation.mutateAsync({ saleId, amount: effectiveAmount, reference: referenceText });
    } catch (error) {
      setActionError(humanizeApiError(error, { fallback: `No pudimos completar ${terminology.saleSingular.toLowerCase()}.` }));
    }
  }

  function resetFlow() {
    setActiveSheet(null);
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
    setQuickCustomerForm(emptyCustomerForm);
  }

  return {
    activeRole,
    activeSheet,
    activeSucursal,
    actionError,
    amountText,
    barbersQuery,
    canCreateCustomer,
    chooseBarber,
    chooseCustomer,
    choosePayment,
    chooseService,
    collectSaleMutation,
    createCustomerMutation,
    createSaleMutation,
    customerError,
    customerQuery,
    customerSearch,
    deferredCustomerSearch,
    effectiveAmount,
    missingSlots,
    nextSheet,
    previewTotal,
    quickCustomerForm,
    referenceText,
    resetFlow,
    selectedBarber,
    selectedBarberSupportsService,
    selectedCustomer,
    selectedPayment,
    selectedService,
    servicesQuery,
    setActiveSheet,
    setAmountText,
    setCustomerError,
    setCustomerSearch,
    setQuickCustomerForm,
    setReferenceText,
    submitQuickCustomer,
    submitQuickSale,
    successSale,
    ticketReady,
    terminology,
  };
}
