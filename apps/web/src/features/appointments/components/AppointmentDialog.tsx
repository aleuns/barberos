import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { BarberAvatar } from '../../barbers/components/BarberAvatar';
import { api } from '../../../lib/api';
import { humanizeApiError } from '../../../lib/humanizeApiError';
import { useNotifications } from '../../../lib/notifications';
import { FieldMessage } from '../../../shared/components/FieldMessage';
import { SelectWithCreateAction } from '../../../shared/components/SelectWithCreateAction';
import { isAppointmentOverlapError, type AppointmentOverlapError, type AppointmentRecord, type AppointmentSaveNotification, type AppointmentSaveResponse, type BarberRecord, type ClienteRecord, type SaveTurnoOptions, type ServicioRecord } from '../hooks/useAppointmentsBoard';
import { minutesToTime, parseTimeToMinutes } from '../utils/timeSlots';

type AppointmentDialogProps = {
  open: boolean;
  turno?: AppointmentRecord | null;
  preset?: { fecha: string; horaInicio: string; horaFin: string; barberoId: string } | null;
  clientes: ClienteRecord[];
  servicios: ServicioRecord[];
  barberos: BarberRecord[];
  onClose: () => void;
  onSave: (payload: Record<string, unknown>, options?: SaveTurnoOptions) => Promise<AppointmentSaveResponse>;
  onMarkAtendido: (turnoId: string) => Promise<void>;
  onOpenFacturador: (turnoId: string) => void;
  onChangeEstado: (turnoId: string, payload: Record<string, unknown>) => Promise<void>;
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

type QuickClienteFormState = {
  nombre: string;
  apellido: string;
  telefono: string;
  email: string;
};

type QuickServicioFormState = {
  nombre: string;
  categoria: string;
  duracionMinutos: string;
  precio: string;
};

const emptyQuickClienteForm: QuickClienteFormState = {
  nombre: '',
  apellido: '',
  telefono: '',
  email: '',
};

const emptyQuickServicioForm: QuickServicioFormState = {
  nombre: '',
  categoria: '',
  duracionMinutos: '30',
  precio: '0',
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

export function AppointmentDialog({ open, turno, preset, clientes, servicios, barberos, onClose, onSave, onMarkAtendido, onOpenFacturador, onChangeEstado }: AppointmentDialogProps) {
  const { pushToast } = useNotifications();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [overlapWarning, setOverlapWarning] = useState<AppointmentOverlapError | null>(null);
  const [customerFollowUp, setCustomerFollowUp] = useState<AppointmentSaveNotification | null>(null);
  const [quickClienteOpen, setQuickClienteOpen] = useState(false);
  const [quickServicioOpen, setQuickServicioOpen] = useState(false);
  const [quickClienteForm, setQuickClienteForm] = useState<QuickClienteFormState>(emptyQuickClienteForm);
  const [quickServicioForm, setQuickServicioForm] = useState<QuickServicioFormState>(emptyQuickServicioForm);
  const [quickClienteError, setQuickClienteError] = useState<string | null>(null);
  const [quickServicioError, setQuickServicioError] = useState<string | null>(null);
  const [selectorErrors, setSelectorErrors] = useState<SelectorErrors>({ clienteId: null, servicioId: null });
  const [quickClienteSubmitting, setQuickClienteSubmitting] = useState(false);
  const [quickServicioSubmitting, setQuickServicioSubmitting] = useState(false);
  const [inlineClientes, setInlineClientes] = useState<ClienteRecord[]>([]);
  const [inlineServicios, setInlineServicios] = useState<ServicioRecord[]>([]);

  useEffect(() => {
    if (!open) return;

    setFormError(null);
    setOverlapWarning(null);
    setCustomerFollowUp(null);
    setQuickClienteOpen(false);
    setQuickServicioOpen(false);
    setQuickClienteForm(emptyQuickClienteForm);
    setQuickServicioForm(emptyQuickServicioForm);
    setQuickClienteError(null);
    setQuickServicioError(null);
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
    });
  }, [open, preset, turno]);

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

      if (selectedBarber.serviceIds.includes(item.id)) {
        return true;
      }

      return turno?.barbero.id === selectedBarber.id && turno.servicio.id === item.id;
    });
  }, [availableCatalogServices, form.servicioId, inlineServicios, selectedBarber, turno]);
  const selectedService = useMemo(() => availableCatalogServices.find((item) => item.id === form.servicioId) ?? null, [availableCatalogServices, form.servicioId]);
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

  async function handleQuickClienteSubmit(event: FormEvent) {
    event.preventDefault();
    if (quickClienteSubmitting) {
      return;
    }

    if (!quickClienteForm.nombre.trim()) {
      setQuickClienteError('Ingresá al menos el nombre del cliente.');
      return;
    }

    if (!quickClienteForm.apellido.trim()) {
      setQuickClienteError('Ingresá el apellido para crear el cliente rápido.');
      return;
    }

    if (!quickClienteForm.telefono.trim()) {
      setQuickClienteError('Ingresá un teléfono para crear el cliente rápido.');
      return;
    }

    setQuickClienteSubmitting(true);
    setQuickClienteError(null);
    try {
      const response = await api.post<ClienteRecord>('/clientes', {
        nombre: quickClienteForm.nombre.trim(),
        apellido: quickClienteForm.apellido.trim(),
        telefono: quickClienteForm.telefono.trim(),
        email: quickClienteForm.email.trim(),
      });
      const createdCliente = response.data;
      setInlineClientes((current) => [createdCliente, ...current.filter((item) => item.id !== createdCliente.id)]);
      setForm((current) => ({ ...current, clienteId: createdCliente.id }));
      setSelectorErrors((current) => ({ ...current, clienteId: null }));
      setQuickClienteForm(emptyQuickClienteForm);
      setQuickClienteOpen(false);
      pushToast({
        severity: 'success',
        title: 'Cliente creado',
        message: `${createdCliente.nombre} ${createdCliente.apellido} quedó seleccionado para el turno.`,
      });
    } catch (error) {
      const message = humanizeApiError(error, { fallback: 'No pudimos crear el cliente. Revisá los datos e intentá nuevamente.' });
      setQuickClienteError(message);
      pushToast({ severity: 'error', title: 'No se pudo crear el cliente', message });
    } finally {
      setQuickClienteSubmitting(false);
    }
  }

  async function handleQuickServicioSubmit(event: FormEvent) {
    event.preventDefault();
    if (quickServicioSubmitting) {
      return;
    }

    if (!quickServicioForm.nombre.trim()) {
      setQuickServicioError('Ingresá el nombre del servicio.');
      return;
    }

    if (!quickServicioForm.categoria.trim()) {
      setQuickServicioError('Ingresá una categoría para el servicio.');
      return;
    }

    setQuickServicioSubmitting(true);
    setQuickServicioError(null);
    try {
      const response = await api.post<ServicioRecord>('/servicios', {
        nombre: quickServicioForm.nombre.trim(),
        categoria: quickServicioForm.categoria.trim(),
        duracionMinutos: Number(quickServicioForm.duracionMinutos),
        precio: Number(quickServicioForm.precio),
      });
      const createdServicio = response.data;
      setInlineServicios((current) => [createdServicio, ...current.filter((item) => item.id !== createdServicio.id)]);
      applyServiceSelection(createdServicio.id, createdServicio);
      setQuickServicioForm(emptyQuickServicioForm);
      setQuickServicioOpen(false);
      pushToast({
        severity: 'success',
        title: 'Servicio creado',
        message: `${createdServicio.nombre} quedó seleccionado y actualizó la duración del turno.`,
      });
    } catch (error) {
      const message = humanizeApiError(error, { fallback: 'No pudimos crear el servicio. Revisá los datos e intentá nuevamente.' });
      setQuickServicioError(message);
      pushToast({ severity: 'error', title: 'No se pudo crear el servicio', message });
    } finally {
      setQuickServicioSubmitting(false);
    }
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
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/45 p-3 sm:p-4">
      <div className="flex min-h-full items-start justify-center sm:items-center">
        <div className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-4xl flex-col overflow-hidden rounded-[2rem] bg-white shadow-2xl sm:max-h-[calc(100dvh-2rem)]">
          <div className="shrink-0 border-b border-stone-200 px-6 py-4">
          <p className="text-sm uppercase tracking-[0.18em] text-copper">{turno ? 'Editar turno' : 'Nuevo turno'}</p>
          <h2 className="font-display text-3xl text-ink">{turno ? 'Detalle operativo del turno' : 'Crear turno desde la agenda'}</h2>
          </div>
          <div className="grid gap-6 overflow-y-auto p-6 lg:grid-cols-[1.3fr,0.9fr]">
            <div className="space-y-5">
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
              <p className="mb-3 text-sm font-medium text-stone-700">Barbero</p>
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

            <div className="grid gap-4 sm:grid-cols-2">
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
                  onCreate={() => {
                    setQuickClienteOpen((current) => !current);
                    setQuickClienteError(null);
                  }}
                  createLabel="+ Nuevo"
                  createAriaLabel="Crear cliente"
                  selectId="appointment-cliente"
                  required
                  helperText={availableClientes.length === 0 ? null : 'Seleccioná un cliente para guardar el turno.'}
                  emptyText={availableClientes.length === 0 ? 'Sin clientes todavía. Creá uno para agendar este turno.' : null}
                  errorText={selectorErrors.clienteId}
                />
                {quickClienteOpen ? (
                  <form className="space-y-3 rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4" onSubmit={(event) => void handleQuickClienteSubmit(event)}>
                    <p className="text-sm font-semibold text-ink">Nuevo cliente</p>
                    {quickClienteError ? <FieldMessage tone="error">{quickClienteError}</FieldMessage> : <FieldMessage tone="muted">Completá los datos mínimos y el cliente quedará seleccionado automáticamente.</FieldMessage>}
                    <label className="block text-sm text-stone-700"><span className="mb-2 block">Nombre</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={quickClienteForm.nombre} onChange={(event) => setQuickClienteForm((current) => ({ ...current, nombre: event.target.value }))} /></label>
                    <label className="block text-sm text-stone-700"><span className="mb-2 block">Apellido</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={quickClienteForm.apellido} onChange={(event) => setQuickClienteForm((current) => ({ ...current, apellido: event.target.value }))} /></label>
                    <label className="block text-sm text-stone-700"><span className="mb-2 block">Teléfono</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={quickClienteForm.telefono} onChange={(event) => setQuickClienteForm((current) => ({ ...current, telefono: event.target.value }))} /></label>
                    <label className="block text-sm text-stone-700"><span className="mb-2 block">Email</span><input type="email" className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={quickClienteForm.email} onChange={(event) => setQuickClienteForm((current) => ({ ...current, email: event.target.value }))} /></label>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={() => setQuickClienteOpen(false)} disabled={quickClienteSubmitting}>Cancelar</button>
                      <button type="submit" className="rounded-2xl bg-ink px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={quickClienteSubmitting}>{quickClienteSubmitting ? 'Guardando...' : 'Guardar cliente'}</button>
                    </div>
                  </form>
                ) : null}
              </div>
              <div className="space-y-3">
                <SelectWithCreateAction
                  label="Servicio"
                  value={form.servicioId}
                  onChange={(value) => applyServiceSelection(value)}
                  options={servicioOptions}
                  placeholder="Seleccioná un servicio"
                  onCreate={() => {
                    setQuickServicioOpen((current) => !current);
                    setQuickServicioError(null);
                  }}
                  createLabel="+ Nuevo"
                  createAriaLabel="Crear servicio"
                  disabled={!selectedBarber}
                  selectId="appointment-servicio"
                  required
                  helperText={!selectedBarber
                    ? 'Elegí un barbero para seleccionar un servicio. Si hace falta, podés crear uno nuevo.'
                    : availableServices.length > 0
                      ? 'Seleccioná un servicio para calcular la duración.'
                      : availableCatalogServices.length === 0
                        ? null
                        : 'Este barbero todavía no tiene servicios habilitados.'}
                  emptyText={availableCatalogServices.length === 0 ? 'Sin servicios todavía. Creá uno para usarlo en este turno.' : null}
                  errorText={selectorErrors.servicioId}
                />
                {quickServicioOpen ? (
                  <form className="space-y-3 rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4" onSubmit={(event) => void handleQuickServicioSubmit(event)}>
                    <p className="text-sm font-semibold text-ink">Nuevo servicio</p>
                    {quickServicioError ? <FieldMessage tone="error">{quickServicioError}</FieldMessage> : <FieldMessage tone="muted">Al guardarlo se selecciona automáticamente y ajusta la duración del turno.</FieldMessage>}
                    <label className="block text-sm text-stone-700"><span className="mb-2 block">Nombre</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={quickServicioForm.nombre} onChange={(event) => setQuickServicioForm((current) => ({ ...current, nombre: event.target.value }))} /></label>
                    <label className="block text-sm text-stone-700"><span className="mb-2 block">Categoría</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={quickServicioForm.categoria} onChange={(event) => setQuickServicioForm((current) => ({ ...current, categoria: event.target.value }))} /></label>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-sm text-stone-700"><span className="mb-2 block">Duración (min)</span><input type="number" min={15} step={15} className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={quickServicioForm.duracionMinutos} onChange={(event) => setQuickServicioForm((current) => ({ ...current, duracionMinutos: event.target.value }))} /></label>
                      <label className="block text-sm text-stone-700"><span className="mb-2 block">Precio</span><input type="number" min={0} className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={quickServicioForm.precio} onChange={(event) => setQuickServicioForm((current) => ({ ...current, precio: event.target.value }))} /></label>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={() => setQuickServicioOpen(false)} disabled={quickServicioSubmitting}>Cancelar</button>
                      <button type="submit" className="rounded-2xl bg-ink px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={quickServicioSubmitting}>{quickServicioSubmitting ? 'Guardando...' : 'Guardar servicio'}</button>
                    </div>
                  </form>
                ) : null}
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
                {turno?.cliente.telefono ? <p>Teléfono cliente: <span className="font-semibold text-ink">{turno.cliente.telefono}</span></p> : null}
              </div>
              <label className="block text-sm text-stone-700"><span className="mb-2 block">Precio final</span><input type="number" min={0} className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.precioFinal} onChange={(event) => setForm((current) => ({ ...current, precioFinal: event.target.value }))} /></label>
              <label className="block text-sm text-stone-700"><span className="mb-2 block">Medio de pago</span><select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.medioPago} onChange={(event) => setForm((current) => ({ ...current, medioPago: event.target.value }))}>{['EFECTIVO', 'TRANSFERENCIA', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'MERCADO_PAGO', 'OTRO'].map((medio) => <option key={medio} value={medio}>{medio}</option>)}</select></label>
              <div className="flex flex-wrap gap-2 pt-2">
                <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={onClose}>Cancelar</button>
                <button type="button" className={`rounded-2xl px-4 py-3 text-sm font-semibold text-white disabled:opacity-60 ${turno ? 'bg-amber-500 hover:bg-amber-600' : 'bg-ink'}`} onClick={() => void handleSave()} disabled={submitting || !form.barberoId || !form.fecha}>{submitting ? 'Guardando...' : turno ? 'Guardar cambios' : 'Guardar'}</button>
                {turno && turno.estadoAtencion !== 'ATENDIDO' ? <button type="button" className="rounded-2xl bg-amber-500 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" onClick={() => void handleMarkAtendido()} disabled={submitting}>Marcar atendido</button> : null}
                {turno ? <button type="button" className="rounded-2xl bg-copper px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" onClick={() => { onOpenFacturador(turno.id); onClose(); }} disabled={submitting || turno.estadoAtencion !== 'ATENDIDO'}>Abrir facturador</button> : null}
                {turno ? <button type="button" className="rounded-2xl border border-red-200 px-4 py-3 text-sm font-semibold text-red-600 disabled:opacity-60" onClick={() => void handleCancelTurno()} disabled={submitting}>Cancelar turno</button> : null}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}