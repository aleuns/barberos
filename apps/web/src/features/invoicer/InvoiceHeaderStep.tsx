import type { Barbero, Cliente, TurnoDraftSummary, VentaFormState } from './types';
import { getOriginLabel } from './utils';

type InvoiceHeaderStepProps = {
  form: VentaFormState;
  clientes: Cliente[];
  barberos: Barbero[];
  turnoSummary: TurnoDraftSummary | null;
  onChange: (patch: Partial<VentaFormState>) => void;
  disabled?: boolean;
};

export function InvoiceHeaderStep({ form, clientes, barberos, turnoSummary, onChange, disabled = false }: InvoiceHeaderStepProps) {
  return (
    <div className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm">
      <div>
        <p className="text-sm uppercase tracking-[0.18em] text-copper">Paso 1</p>
        <h2 className="font-display text-3xl text-ink">Encabezado</h2>
        <p className="mt-2 text-sm text-stone-600">Definí quién compra, quién atiende y el contexto general de la operación.</p>
      </div>

      {!turnoSummary && !form.clienteId ? (
        <div className="mt-5 rounded-[1.5rem] border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Seleccioná un cliente para continuar con la venta.
        </div>
      ) : null}

      {turnoSummary ? (
        <div className="mt-5 rounded-[1.75rem] border border-copper/30 bg-copper/5 p-5">
          <p className="text-sm uppercase tracking-[0.18em] text-copper">Pedido preparado desde turno</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <p className="text-sm text-stone-700"><span className="font-semibold text-ink">Cliente:</span> {turnoSummary.clienteNombre || 'Sin cliente'}</p>
            <p className="text-sm text-stone-700"><span className="font-semibold text-ink">Barbero:</span> {turnoSummary.barberoNombre || 'Sin barbero'}</p>
            <p className="text-sm text-stone-700"><span className="font-semibold text-ink">Servicio base:</span> {turnoSummary.servicioNombre || 'Sin servicio base'}</p>
            <p className="text-sm text-stone-700"><span className="font-semibold text-ink">Turno:</span> {new Date(`${form.fecha}T00:00:00`).toLocaleDateString()} {turnoSummary.horaInicio ? `· ${turnoSummary.horaInicio}` : ''}{turnoSummary.horaFin ? ` a ${turnoSummary.horaFin}` : ''}</p>
            <p className="text-sm text-stone-700 md:col-span-2"><span className="font-semibold text-ink">turnoId:</span> {turnoSummary.id}</p>
          </div>
        </div>
      ) : null}

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <label className="text-sm text-stone-700">
          <span className="mb-2 block">Cliente</span>
          <select disabled={disabled} className="w-full rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100" value={form.clienteId} onChange={(event) => onChange({ clienteId: event.target.value })}>
            <option value="">Seleccioná un cliente</option>
            {clientes.map((cliente) => <option key={cliente.id} value={cliente.id}>{cliente.nombre} {cliente.apellido}</option>)}
          </select>
        </label>

        <label className="text-sm text-stone-700">
          <span className="mb-2 block">Barbero</span>
          <select disabled={disabled} className="w-full rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100" value={form.barberoId} onChange={(event) => onChange({ barberoId: event.target.value })}>
            <option value="">Seleccioná un barbero</option>
            {barberos.map((barbero) => <option key={barbero.id} value={barbero.id}>{barbero.nombre} {barbero.apellido}</option>)}
          </select>
        </label>

        <label className="text-sm text-stone-700">
          <span className="mb-2 block">Fecha</span>
          <input disabled={disabled} type="date" className="w-full rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100" value={form.fecha} onChange={(event) => onChange({ fecha: event.target.value })} />
        </label>

        <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Origen de la venta</p>
          <p className="mt-2 font-semibold text-ink">{getOriginLabel(turnoSummary)}</p>
          <p className="mt-1 text-stone-600">{turnoSummary ? 'Preventa pendiente preparada desde agenda.' : 'Venta iniciada manualmente desde el facturador.'}</p>
        </div>

        <label className="text-sm text-stone-700 md:col-span-2">
          <span className="mb-2 block">Observaciones</span>
          <textarea disabled={disabled} className="min-h-28 w-full rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100" value={form.observacion} onChange={(event) => onChange({ observacion: event.target.value })} placeholder="Notas internas de la venta o indicaciones para el cobro" />
        </label>
      </div>
    </div>
  );
}