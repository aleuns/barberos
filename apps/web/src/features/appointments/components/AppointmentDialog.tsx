import { useEffect, useMemo, useState } from 'react';
import { BarberAvatar } from '../../barbers/components/BarberAvatar';
import { useNotifications } from '../../../lib/notifications';
import { FieldMessage } from '../../../shared/components/FieldMessage';
import { SelectWithCreateAction } from '../../../shared/components/SelectWithCreateAction';
import { MobileEditActionBar } from '../../../shared/components/mobile/MobileEditActionBar';
import { useIsMobileLayout } from '../../../shared/hooks/useIsMobileLayout';
import { isAppointmentOverlapError, type AppointmentOverlapError, type AppointmentRecord, type AppointmentSaveNotification, type AppointmentSaveResponse, type BarberRecord, type ClienteRecord, type SaveTurnoOptions, type ServicioRecord } from '../hooks/useAppointmentsBoard';
import { minutesToTime, parseTimeToMinutes } from '../utils/timeSlots';

type AppointmentDialogProps = {
  open: boolean;
  turno?: AppointmentRecord | null;
  preset?: { fecha: string; horaInicio: string; horaFin: string; barberoId: string } | null;
  initialClienteId?: string | null;
  initialServicioId?: string | null;
  clientes: ClienteRecord[];
  servicios: ServicioRecord[];
  barberos: BarberRecord[];
  onClose: () => void;
  onSave: (payload: Record<string, unknown>, options?: SaveTurnoOptions) => Promise<AppointmentSaveResponse>;
  onMarkAtendido: (turnoId: string) => Promise<void>;
  onOpenFacturador: (turnoId: string) => void;
  onChangeEstado: (turnoId: string, payload: Record<string, unknown>) => Promise<void>;
  onCreateCliente?: (context: { fecha: string; horaInicio: string; horaFin: string; barberoId: string; servicioId: string }) => void;
  onCreateServicio?: (context: { fecha: string; horaInicio: string; horaFin: string; barberoId: string; clienteId: string }) => void;
  professionalSingular?: string;
};

type FormState = {
  clienteId: string;
  servicioId: string;
  barberoId: string;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  estado: string;
  observaciones: string;
  precioFinal: string;
  medioPago: string;
};

type SelectorErrors = {
  clienteId: string | null;
  servicioId: string | null;
};

const emptyForm: FormState = {
  clienteId: '',
  servicioId: '',
  barberoId: '',
  fecha: '',
  horaInicio: '08:00',
  horaFin: '08:30',
  estado: 'PENDIENTE',
  observaciones: '',
  precioFinal: '',
  medioPago: 'EFECTIVO',
};

function mergeById<T extends { id: string }>(...collections: T[][]) {
  const merged = new Map<string, T>();
  for (const collection of collections) {
    for (const item of collection) {
      merged.set(item.id, item);
    }
  }

  return Array.from(merged.values());
}

export function AppointmentDialog({ open, turno, preset, initialClienteId = null, initialServicioId = null, clientes, servicios, barberos, onClose, onSave, onMarkAtendido, onOpenFacturador, onChangeEstado, onCreateCliente, onCreateServicio, professionalSingular = 'Barbero' }: AppointmentDialogProps) {
  const { pushToast } = useNotifications();
  const isMobileLayout = useIsMobileLayout();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [overlapWarning, setOverlapWarning] = useState<AppointmentOverlapError | null>(null);
  const [customerFollowUp, setCustomerFollowUp] = useState<AppointmentSaveNotification | null>(null);
  const [selectorErrors, setSelectorErrors] = useState<SelectorErrors>({ clienteId: null, servicioId: null });
  const [inlineClientes, setInlineClientes] = useState<ClienteRecord[]>([]);
  const [inlineServicios, setInlineServicios] = useState<ServicioRecord[]>([]);

  useEffect(() => {
    if (!open) return;

    setFormError(null);
    setOverlapWarning(null);
    setCustomerFollowUp(null);
    setSelectorErrors({ clienteId: null, servicioId: null });
    setInlineClientes([]);
    setInlineServicios([]);

    if (turno) {
      setForm({
        clienteId: turno.cliente.id,
        servicioId: turno.servicio.id,
        barberoId: turno.barbero.id,
        fecha: turno.fecha.slice(0, 10),
        horaInicio: turno.horaInicio,
        horaFin: turno.horaFin,
        estado: turno.estado,
        observaciones: turno.observaciones || '',
        precioFinal: turno.precioFinal ? String(turno.precioFinal) : '',
        medioPago: turno.movimientoCaja?.medioPago || 'EFECTIVO',
      });
      return;
    }

    setForm({
      ...emptyForm,
      fecha: preset?.fecha || '',
      horaInicio: preset?.horaInicio || '08:00',
      horaFin: preset?.horaFin || '08:30',
      barberoId: preset?.barberoId || '',
      clienteId: initialClienteId ?? '',
      servicioId: initialServicioId ?? '',
    });
  }, [initialClienteId, initialServicioId, open, preset, turno]);

  const mergedClientes = useMemo(() => {
    const baseClientes = turno
      ? clientes.some((item) => item.id === turno.cliente.id)
        ? clientes
        : [turno.cliente, ...clientes]
      : clientes;

    return mergeById(...[inlineClientes, baseClientes]);
  }, [clientes, inlineClientes, turno]);
  const availableClientes = useMemo(() => {
    return mergedClientes;
  }, [mergedClientes]);
  const mergedCatalogServices = useMemo(() => {
    const baseServices = turno
      ? servicios.some((item) => item.id === turno.servicio.id)
        ? servicios
        : [turno.servicio, ...servicios]
      : servicios;

    return mergeById(...[inlineServicios, baseServices]);
  }, [inlineServicios, servicios, turno]);
  const availableCatalogServices = useMemo(() => {
    return mergedCatalogServices;
  }, [mergedCatalogServices]);
  const selectedBarber = useMemo(() => {
    const matchedBarber = barberos.find((item) => item.id === form.barberoId);
    if (matchedBarber) {
      return matchedBarber;
    }

    if (turno?.barbero.id === form.barberoId) {
      return turno.barbero;
    }

    return null;
  }, [barberos, form.barberoId, turno]);
  const availableServices = useMemo(() => {
    if (!selectedBarber) {
      return turno?.servicio.id === form.servicioId ? [turno.servicio] : [] as ServicioRecord[];
    }

    return availableCatalogServices.filter((item) => {
      if (inlineServicios.some((service) => service.id === item.id)) {
        return true;
      }

      if (initialServicioId === item.id && form.servicioId === item.id) {
        return true;
      }

      if (selectedBarber.serviceIds.includes(item.id)) {
        return true;
      }

      return turno?.barbero.id === selectedBarber.id && turno.servicio.id === item.id;
    });
  }, [availableCatalogServices, form.servicioId, initialServicioId, inlineServicios, selectedBarber, turno]);
  const selectedService = useMemo(() => availableCatalogServices.find((item) => item.id === form.servicioId) ?? null, [availableCatalogServices, form.servicioId]);
  const publicRequestCustomerName = turno?.publicBookingRequest?.customerName?.trim() || null;
  const linkedCustomerName = turno?.linkedCustomerName?.trim() || null;
  const duration = Math.max(parseTimeToMinutes(form.horaFin) - parseTimeToMinutes(form.horaInicio), 0);
  const clienteOptions = useMemo(() => availableClientes.map((cliente) => ({ value: cliente.id, label: `${cliente.nombre} ${cliente.apellido}` })), [availableClientes]);
  const servicioOptions = useMemo(() => availableServices.map((servicio) => ({ value: servicio.id, label: servicio.nombre })), [availableServices]);

  useEffect(() => {
    setFormError(null);
    setOverlapWarning(null);
  }, [form]);

  useEffect(() => {
    if (!form.servicioId) {
      return;
    }

    if (turno?.servicio.id === form.servicioId) {
      return;
    }

    if (selectedBarber && !availableServices.some((service) => service.id === form.servicioId)) {
      setForm((current) => ({ ...current, servicioId: '' }));
    }
  }, [availableServices, form.servicioId, selectedBarber, turno]);

  useEffect(() => {
    if (!open || turno || !initialClienteId) {
      return;
    }

    if (availableClientes.some((item) => item.id === initialClienteId)) {
      setForm((current) => current.clienteId === initialClienteId ? current : { ...current, clienteId: initialClienteId });
      setSelectorErrors((current) => ({ ...current, clienteId: null }));
    }
  }, [availableClientes, initialClienteId, open, turno]);

  useEffect(() => {
    if (!open || turno || !initialServicioId) {
      return;
    }

    if (availableCatalogServices.some((item) => item.id === initialServicioId) && form.servicioId !== initialServicioId) {
      applyServiceSelection(initialServicioId);
    }
  }, [availableCatalogServices, form.servicioId, initialServicioId, open, turno]);

  if (!open) {
    return null;
  }

  function applyServiceSelection(serviceId: string, serviceOverride?: ServicioRecord | null) {
    const service = serviceOverride ?? availableCatalogServices.find((item) => item.id === serviceId) ?? null;
    setSelectorErrors((current) => ({ ...current, servicioId: null }));
    setForm((current) => ({
      ...current,
      servicioId: serviceId,
      horaFin: service ? minutesToTime(parseTimeToMinutes(current.horaInicio) + service.duracionMinutos) : current.horaFin,
    }));
  }

  async function handleSave(forceOverlap = false) {
    if (submitting) {
      return;
    }

    const nextSelectorErrors: SelectorErrors = {
      clienteId: form.clienteId ? null : 'Seleccioná un cliente.',
      servicioId: form.servicioId ? null : 'Seleccioná un servicio.',
    };
    if (nextSelectorErrors.clienteId || nextSelectorErrors.servicioId) {
      setSelectorErrors(nextSelectorErrors);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const savedTurno = await onSave({
        clienteId: form.clienteId,
        servicioId: form.servicioId,
        barberoId: form.barberoId,
        fecha: form.fecha,
        horaInicio: form.horaInicio,
        horaFin: form.horaFin,
        estado: form.estado,
        observaciones: form.observaciones || null,
        precioEstimado: selectedService?.precio ?? 0,
        precioFinal: form.precioFinal ? Number(form.precioFinal) : undefined,
      }, { turnoId: turno?.id, forceOverlap });

      if (turno && savedTurno.notification) {
        pushToast({ severity: 'success', title: 'Turno guardado', message: 'Los cambios del turno se guardaron correctamente.' });
        setCustomerFollowUp(savedTurno.notification);
        setOverlapWarning(null);
        return;
      }

      pushToast({
        severity: 'success',
        title: turno ? 'Turno guardado' : 'Turno creado',
        message: turno ? 'Los cambios del turno se guardaron correctamente.' : 'El turno se guardó correctamente.',
      });
      onClose();
    } catch (error) {
      if (isAppointmentOverlapError(error)) {
        if (error.canForce) {
          setOverlapWarning(error);
        } else {
          setFormError(error.message);
        }
      } else {
        const message = error instanceof Error ? error.message : 'No se pudo guardar el turno. Revisá los datos e intentá nuevamente.';
        setFormError(message);
        pushToast({ severity: 'error', title: 'Error al guardar turno', message });
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMarkAtendido() {
    if (!turno) return;
    setSubmitting(true);
    try {
      await onMarkAtendido(turno.id);
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelTurno() {
    if (!turno) return;
    setSubmitting(true);
    try {
      await onChangeEstado(turno.id, { estado: 'CANCELADO' });
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={isMobileLayout ? 'fixed inset-x-0 bottom-0 top-[var(--mobile-header-height,0px)] z-[58] bg-white lg:hidden' : 'fixed inset-0 z-50 overflow-y-auto bg-black/45 p-3 sm:p-4'}>
      <div className={isMobileLayout ? 'flex h-full flex-col' : 'flex min-h-full items-start justify-center sm:items-center'}>
        <div className={isMobileLayout ? 'flex h-full w-full flex-col overflow-hidden bg-white' : 'flex max-h-[calc(100dvh-1.5rem)] w-full max-w-4xl flex-col overflow-hidden rounded-[2rem] bg-white shadow-2xl sm:max-h-[calc(100dvh-2rem)]'}>
          {isMobileLayout ? null : (
            <div className="shrink-0 border-b border-stone-200 px-6 py-4">
              <p className="text-sm uppercase tracking-[0.18em] text-copper">{turno ? 'Editar turno' : 'Nuevo turno'}</p>
              <h2 className="font-display text-3xl text-ink">{turno ? 'Detalle operativo del turno' : 'Crear turno desde la agenda'}</h2>
            </div>
          )}
          <div className={isMobileLayout ? 'grid flex-1 gap-6 overflow-y-auto px-4 py-4 pb-[calc(env(safe-area-inset-bottom,0px)+7.5rem)] lg:grid-cols-[1.3fr,0.9fr]' : 'grid gap-6 overflow-y-auto p-6 lg:grid-cols-[1.3fr,0.9fr]' }>
            <div className="space-y-5">
            {isMobileLayout ? (
              <div className="space-y-1 border-b border-stone-200 pb-4">
                <p className="text-sm uppercase tracking-[0.18em] text-copper">{turno ? 'Editar turno' : 'Nuevo turno'}</p>
                <h2 className="font-display text-3xl text-ink">{turno ? 'Detalle operativo del turno' : 'Crear turno desde la agenda'}</h2>
                <p className="text-sm text-stone-500">{turno ? 'Actualizá los datos del turno sin perder el contexto.' : 'Creá un turno nuevo desde la agenda activa.'}</p>
              </div>
            ) : null}
            {customerFollowUp ? (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-4 text-sm text-amber-950">
                <p className="font-semibold">Falta avisarle al cliente sobre la modificación</p>
                <p className="mt-1 text-xs text-amber-900/80">Se guardó el turno. Ahora podés enviar el aviso por WhatsApp o correo con los datos actualizados.</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {customerFollowUp.whatsappUrl ? (
                    <a
                      href={customerFollowUp.whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-2xl bg-emerald-600 px-4 py-2 font-semibold text-white transition hover:bg-emerald-700"
                    >
                      Avisar por WhatsApp
                    </a>
                  ) : null}
                  {customerFollowUp.emailUrl ? (
                    <a
                      href={customerFollowUp.emailUrl}
                      className="rounded-2xl bg-copper px-4 py-2 font-semibold text-white transition hover:opacity-90"
                    >
                      Avisar por correo
                    </a>
                  ) : null}
                  <button
                    type="button"
                    className="rounded-2xl border border-amber-300 px-4 py-2 font-semibold text-amber-900"
                    onClick={() => {
                      setCustomerFollowUp(null);
                      onClose();
                    }}
                  >
                    Ya lo avisé
                  </button>
                </div>
                {!customerFollowUp.whatsappUrl && !customerFollowUp.emailUrl ? (
                  <p className="mt-3 text-xs text-amber-900/80">No hay WhatsApp ni email disponible para este cliente.</p>
                ) : null}
              </div>
            ) : null}
            {formError ? <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{formError}</div> : null}
            {overlapWarning ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-900">
                <p className="font-semibold">{overlapWarning.message}</p>
                {overlapWarning.conflictingAppointments.length ? (
                  <div className="mt-3 space-y-2">
                    {overlapWarning.conflictingAppointments.map((conflict) => (
                      <div key={conflict.id} className="rounded-xl border border-amber-200 bg-white/80 px-3 py-2 text-xs text-amber-900">
                        <span className="font-semibold">{conflict.horaInicio} - {conflict.horaFin}</span>
                        <span> · {conflict.servicio}</span>
                        <span> · {conflict.estado}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" className="rounded-2xl border border-amber-300 px-4 py-2 font-semibold text-amber-900" onClick={() => setOverlapWarning(null)} disabled={submitting}>Volver a revisar</button>
                  <button type="button" className="rounded-2xl bg-amber-500 px-4 py-2 font-semibold text-white disabled:opacity-60" onClick={() => void handleSave(true)} disabled={submitting}>Guardar igual</button>
                </div>
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm text-stone-700"><span className="mb-2 block">Fecha</span><input type="date" className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.fecha} onChange={(event) => setForm((current) => ({ ...current, fecha: event.target.value }))} /></label>
              <label className="text-sm text-stone-700"><span className="mb-2 block">Estado</span><select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.estado} onChange={(event) => setForm((current) => ({ ...current, estado: event.target.value }))}>{['PENDIENTE', 'CONFIRMADO', 'EN_ATENCION', 'ATENDIDO', 'CANCELADO', 'NO_ASISTIO', 'BLOQUEADO'].map((estado) => <option key={estado} value={estado}>{estado}</option>)}</select></label>
              <label className="text-sm text-stone-700"><span className="mb-2 block">Hora desde</span><input type="time" step={900} className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.horaInicio} onChange={(event) => setForm((current) => ({ ...current, horaInicio: event.target.value }))} /></label>
              <label className="text-sm text-stone-700"><span className="mb-2 block">Hora hasta</span><input type="time" step={900} className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.horaFin} onChange={(event) => setForm((current) => ({ ...current, horaFin: event.target.value }))} /></label>
            </div>

            <div>
              <p className="mb-3 text-sm font-medium text-stone-700">{professionalSingular}</p>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {barberos.map((barbero) => {
                  const selected = form.barberoId === barbero.id;
                  return (
                    <button key={barbero.id} type="button" className={`flex items-center gap-3 rounded-[1.5rem] border px-4 py-3 text-left ${selected ? 'border-copper bg-copper/10' : 'border-stone-200 bg-stone-50'}`} onClick={() => setForm((current) => ({ ...current, barberoId: barbero.id }))}>
                      <BarberAvatar nombre={barbero.nombre} apellido={barbero.apellido} fotoUrl={barbero.fotoUrl} size="sm" />
                      <span className="text-sm font-medium text-ink">{barbero.nombre} {barbero.apellido}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-4">
              <div className="space-y-3">
                <SelectWithCreateAction
                  label="Cliente"
                  value={form.clienteId}
                  onChange={(value) => {
                    setSelectorErrors((current) => ({ ...current, clienteId: null }));
                    setForm((current) => ({ ...current, clienteId: value }));
                  }}
                  options={clienteOptions}
                  placeholder="Seleccioná un cliente"
                  onCreate={onCreateCliente ? () => onCreateCliente({ fecha: form.fecha, horaInicio: form.horaInicio, horaFin: form.horaFin, barberoId: form.barberoId, servicioId: form.servicioId }) : undefined}
                  createLabel="+ Nuevo"
                  createAriaLabel={onCreateCliente ? 'Crear cliente' : undefined}
                  selectId="appointment-cliente"
                  required
                  helperText={availableClientes.length === 0 ? null : 'Seleccioná un cliente para guardar el turno.'}
                  emptyText={availableClientes.length === 0 ? 'Sin clientes todavía. Creá uno para agendar este turno.' : null}
                  errorText={selectorErrors.clienteId}
                />
              </div>

              <div className="space-y-3">
                <SelectWithCreateAction
                  label="Servicio"
                  value={form.servicioId}
                  onChange={(value) => applyServiceSelection(value)}
                  options={servicioOptions}
                  placeholder="Seleccioná un servicio"
                  onCreate={onCreateServicio ? () => onCreateServicio({ fecha: form.fecha, horaInicio: form.horaInicio, horaFin: form.horaFin, barberoId: form.barberoId, clienteId: form.clienteId }) : undefined}
                  createLabel="+ Nuevo"
                  createAriaLabel={onCreateServicio ? 'Crear servicio' : undefined}
                  disabled={!selectedBarber}
                  selectId="appointment-servicio"
                  required
                  helperText={!selectedBarber
                    ? `Elegí un ${professionalSingular.toLocaleLowerCase('es-AR')} para seleccionar un servicio. Si hace falta, podés crear uno nuevo.`
                    : availableServices.length > 0
                      ? 'Seleccioná un servicio para calcular la duración.'
                      : availableCatalogServices.length === 0
                        ? null
                        : `Este ${professionalSingular.toLocaleLowerCase('es-AR')} todavía no tiene servicios habilitados.`}
                  emptyText={availableCatalogServices.length === 0 ? 'Sin servicios todavía. Creá uno para usarlo en este turno.' : null}
                  errorText={selectorErrors.servicioId}
                />
              </div>
            </div>
            <label className="block text-sm text-stone-700"><span className="mb-2 block">Observación</span><textarea className="min-h-28 w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.observaciones} onChange={(event) => setForm((current) => ({ ...current, observaciones: event.target.value }))} /></label>
            </div>

            <div className="space-y-4 rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
              <div><p className="text-sm uppercase tracking-[0.18em] text-copper">Resumen</p><h3 className="font-display text-2xl text-ink">Detalle operativo</h3></div>
              <div className="space-y-2 text-sm text-stone-600">
                <p>Duración calculada: <span className="font-semibold text-ink">{duration} min</span></p>
                <p>Precio sugerido: <span className="font-semibold text-ink">$ {selectedService?.precio ?? turno?.precioEstimado ?? 0}</span></p>
                {turno?.movimientoCaja ? <p>Movimiento de caja: <span className="font-semibold text-ink">{turno.movimientoCaja.id}</span></p> : <p>Movimiento de caja: <span className="font-semibold text-ink">Sin generar</span></p>}
                {publicRequestCustomerName ? <p>Cliente de la solicitud: <span className="font-semibold text-ink">{publicRequestCustomerName}</span></p> : null}
                {linkedCustomerName ? <p>Cliente vinculado: <span className="font-semibold text-ink">{linkedCustomerName}</span></p> : null}
                {turno?.cliente.telefono ? <p>Teléfono cliente: <span className="font-semibold text-ink">{turno.cliente.telefono}</span></p> : null}
              </div>
              <label className="block text-sm text-stone-700"><span className="mb-2 block">Precio final</span><input type="number" min={0} className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.precioFinal} onChange={(event) => setForm((current) => ({ ...current, precioFinal: event.target.value }))} /></label>
              <label className="block text-sm text-stone-700"><span className="mb-2 block">Medio de pago</span><select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.medioPago} onChange={(event) => setForm((current) => ({ ...current, medioPago: event.target.value }))}>{['EFECTIVO', 'TRANSFERENCIA', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'MERCADO_PAGO', 'OTRO'].map((medio) => <option key={medio} value={medio}>{medio}</option>)}</select></label>
              <div className="flex flex-wrap gap-2 pt-2">
                {!isMobileLayout ? <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={onClose}>Cancelar</button> : null}
                {!isMobileLayout ? <button type="button" className={`rounded-2xl px-4 py-3 text-sm font-semibold text-white disabled:opacity-60 ${turno ? 'bg-amber-500 hover:bg-amber-600' : 'bg-ink'}`} onClick={() => void handleSave()} disabled={submitting || !form.barberoId || !form.fecha}>{submitting ? 'Guardando...' : turno ? 'Guardar cambios' : 'Guardar'}</button> : null}
                {turno && turno.estadoAtencion !== 'ATENDIDO' ? <button type="button" className="rounded-2xl bg-amber-500 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" onClick={() => void handleMarkAtendido()} disabled={submitting}>Marcar atendido</button> : null}
                {turno ? <button type="button" className="rounded-2xl bg-copper px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" onClick={() => { onOpenFacturador(turno.id); onClose(); }} disabled={submitting || turno.estadoAtencion !== 'ATENDIDO'}>Abrir facturador</button> : null}
                {turno ? <button type="button" className="rounded-2xl border border-red-200 px-4 py-3 text-sm font-semibold text-red-600 disabled:opacity-60" onClick={() => void handleCancelTurno()} disabled={submitting}>Cancelar turno</button> : null}
              </div>
            </div>
          </div>
          {isMobileLayout ? (
            <MobileEditActionBar
              secondaryLabel="Cancelar"
              primaryLabel="Aceptar"
              onSecondary={onClose}
              onPrimary={() => void handleSave()}
              primaryDisabled={!form.barberoId || !form.fecha || submitting}
              loading={submitting}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}