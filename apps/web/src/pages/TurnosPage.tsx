import { FormEvent, useEffect, useState } from 'react';
import { api } from '../lib/api';

export function TurnosPage() {
  const [turnos, setTurnos] = useState<any[]>([]);
  const [clientes, setClientes] = useState<any[]>([]);
  const [barberos, setBarberos] = useState<any[]>([]);
  const [servicios, setServicios] = useState<any[]>([]);
  const [form, setForm] = useState({ clienteId: '', barberoId: '', servicioId: '', fecha: '', horaInicio: '', horaFin: '' });

  async function load() {
    const [turnosRes, clientesRes, barberosRes, serviciosRes] = await Promise.all([
      api.get('/turnos'),
      api.get('/clientes'),
      api.get('/barberos'),
      api.get('/servicios'),
    ]);
    setTurnos(turnosRes.data);
    setClientes(clientesRes.data);
    setBarberos(barberosRes.data);
    setServicios(serviciosRes.data);
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const servicio = servicios.find((item) => item.id === form.servicioId);
    await api.post('/turnos', {
      ...form,
      precioEstimado: servicio?.precio || 0,
      estado: 'PENDIENTE',
    });
    setForm({ clienteId: '', barberoId: '', servicioId: '', fecha: '', horaInicio: '', horaFin: '' });
    await load();
  }

  async function markAtendido(id: string) {
    await api.put(`/turnos/${id}`, { estado: 'ATENDIDO' });
    await load();
  }

  async function generarMovimiento(id: string) {
    await api.post(`/turnos/${id}/generar-movimiento`);
    await load();
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm uppercase tracking-[0.2em] text-copper">Agenda</p>
        <h1 className="font-display text-4xl">Turnos</h1>
      </div>
      <div className="grid gap-6 xl:grid-cols-[420px,1fr]">
        <form onSubmit={handleSubmit} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl">Nuevo turno</h2>
          <div className="mt-4 space-y-3">
            <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.clienteId} onChange={(e) => setForm((c) => ({ ...c, clienteId: e.target.value }))}>
              <option value="">Cliente</option>
              {clientes.map((item) => <option key={item.id} value={item.id}>{item.nombre} {item.apellido}</option>)}
            </select>
            <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.barberoId} onChange={(e) => setForm((c) => ({ ...c, barberoId: e.target.value }))}>
              <option value="">Barbero</option>
              {barberos.map((item) => <option key={item.id} value={item.id}>{item.nombre} {item.apellido}</option>)}
            </select>
            <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.servicioId} onChange={(e) => setForm((c) => ({ ...c, servicioId: e.target.value }))}>
              <option value="">Servicio</option>
              {servicios.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}
            </select>
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" type="date" value={form.fecha} onChange={(e) => setForm((c) => ({ ...c, fecha: e.target.value }))} />
            <div className="grid grid-cols-2 gap-3">
              <input className="rounded-2xl border border-stone-300 px-4 py-3" type="time" value={form.horaInicio} onChange={(e) => setForm((c) => ({ ...c, horaInicio: e.target.value }))} />
              <input className="rounded-2xl border border-stone-300 px-4 py-3" type="time" value={form.horaFin} onChange={(e) => setForm((c) => ({ ...c, horaFin: e.target.value }))} />
            </div>
          </div>
          <button className="mt-4 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white">Crear turno</button>
        </form>
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl">Calendario operativo</h2>
          <div className="mt-4 space-y-3">
            {turnos.map((turno) => (
              <div key={turno.id} className="rounded-2xl border border-stone-200 p-4">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div>
                    <p className="font-semibold text-ink">{turno.cliente.nombre} {turno.cliente.apellido}</p>
                    <p className="text-sm text-stone-600">{turno.servicio.nombre} con {turno.barbero.nombre} {turno.barbero.apellido}</p>
                    <p className="text-sm text-stone-500">{new Date(turno.fecha).toLocaleDateString()} {turno.horaInicio} - {turno.horaFin}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-full bg-sand px-3 py-1 text-xs font-semibold text-copper">{turno.estado}</span>
                    {turno.estado !== 'ATENDIDO' ? <button className="rounded-full bg-ink px-3 py-1 text-xs text-white" onClick={() => void markAtendido(turno.id)}>Marcar atendido</button> : null}
                    {!turno.movimientoCajaId ? <button className="rounded-full bg-copper px-3 py-1 text-xs text-white" onClick={() => void generarMovimiento(turno.id)}>Generar caja</button> : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
