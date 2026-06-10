// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppointmentDialog } from './AppointmentDialog';
import type { AppointmentRecord } from '../hooks/useAppointmentsBoard';

const { pushToastMock, mobileLayoutState } = vi.hoisted(() => ({
  pushToastMock: vi.fn(),
  mobileLayoutState: { value: false },
}));

vi.mock('../../../lib/notifications', () => ({
  useNotifications: () => ({
    pushToast: (...args: unknown[]) => pushToastMock(...args),
  }),
}));

vi.mock('../../barbers/components/BarberAvatar', () => ({
  BarberAvatar: () => <div data-testid="barber-avatar" />,
}));

vi.mock('../../../shared/components/FieldMessage', () => ({
  FieldMessage: () => null,
}));

vi.mock('../../../shared/components/SelectWithCreateAction', () => ({
  SelectWithCreateAction: ({
    label,
    value,
    onChange,
    options,
    selectId,
    onCreate,
    createAriaLabel,
  }: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    options: Array<{ value: string; label: string }>;
    selectId: string;
    onCreate?: () => void;
    createAriaLabel?: string;
  }) => (
    <div>
      <label htmlFor={selectId}>
        {label}
        <select id={selectId} aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">Seleccionar</option>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      {onCreate ? <button type="button" onClick={onCreate} aria-label={createAriaLabel}>{createAriaLabel}</button> : null}
    </div>
  ),
}));

vi.mock('../../../shared/hooks/useIsMobileLayout', () => ({
  useIsMobileLayout: () => mobileLayoutState.value,
}));

const turnoFixture: AppointmentRecord = {
  id: 'turno_1',
  fecha: '2026-06-01T09:00:00.000Z',
  horaInicio: '09:00',
  horaFin: '09:30',
  estado: 'CONFIRMADO',
  estadoAtencion: 'PENDIENTE',
  precioEstimado: 20000,
  precioFinal: 22000,
  observaciones: 'Cliente frecuente',
  cliente: {
    id: 'cliente_1',
    nombre: 'Josefina',
    apellido: 'Moreno Bolo',
    telefono: '2914239603',
    email: null,
  },
  barbero: {
    id: 'barbero_1',
    nombre: 'Loreley',
    apellido: 'Bolo',
    telefono: '2914239604',
    email: null,
    fotoUrl: null,
    colorCalendario: '#000000',
    porcentajeComision: 50,
    serviceIds: [],
    availability: [],
  },
  servicio: {
    id: 'servicio_1',
    nombre: 'Corte y lavado',
    precio: 22000,
    duracionMinutos: 30,
  },
  movimientoCaja: null,
};

describe('AppointmentDialog', () => {
  beforeEach(() => {
    pushToastMock.mockReset();
    mobileLayoutState.value = false;
  });

  afterEach(() => {
    cleanup();
  });

  it('mantiene visibles el cliente y el servicio asignados al editar aunque las listas estén vacías', () => {
    render(
      <AppointmentDialog
        open
        turno={turnoFixture}
        preset={null}
        clientes={[]}
        servicios={[]}
        barberos={[]}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onMarkAtendido={vi.fn()}
        onOpenFacturador={vi.fn()}
        onChangeEstado={vi.fn()}
        onCreateCliente={vi.fn()}
        onCreateServicio={vi.fn()}
      />,
    );

    expect((screen.getByLabelText('Cliente') as HTMLSelectElement).value).toBe('cliente_1');
    expect((screen.getByLabelText('Servicio') as HTMLSelectElement).value).toBe('servicio_1');
    expect(screen.getByRole('option', { name: 'Josefina Moreno Bolo' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Corte y lavado' })).toBeTruthy();
  });

  it('usa callbacks de navegacion para crear cliente y servicio sin mostrar formularios inline', () => {
    const onCreateCliente = vi.fn();
    const onCreateServicio = vi.fn();

    render(
      <AppointmentDialog
        open
        turno={null}
        preset={{ fecha: '2026-06-02', horaInicio: '09:00', horaFin: '09:30', barberoId: 'barbero_1' }}
        initialClienteId="cliente_1"
        initialServicioId="servicio_1"
        clientes={[turnoFixture.cliente]}
        servicios={[turnoFixture.servicio]}
        barberos={[{ ...turnoFixture.barbero, serviceIds: ['servicio_1'] }]}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onMarkAtendido={vi.fn()}
        onOpenFacturador={vi.fn()}
        onChangeEstado={vi.fn()}
        onCreateCliente={onCreateCliente}
        onCreateServicio={onCreateServicio}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Guardar cliente' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Guardar servicio' })).toBeNull();
    expect(screen.queryByText('Crear cliente rápido')).toBeNull();
    expect(screen.queryByText('Crear servicio rápido')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Crear cliente' }));
    expect(onCreateCliente).toHaveBeenCalledWith({
      fecha: '2026-06-02',
      horaInicio: '09:00',
      horaFin: '09:30',
      barberoId: 'barbero_1',
      servicioId: 'servicio_1',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Crear servicio' }));
    expect(onCreateServicio).toHaveBeenCalledWith({
      fecha: '2026-06-02',
      horaInicio: '09:00',
      horaFin: '09:30',
      barberoId: 'barbero_1',
      clienteId: 'cliente_1',
    });
  });

  it('preselecciona cliente y servicio devueltos al reabrir el modal y recalcula la duracion', async () => {
    render(
      <AppointmentDialog
        open
        turno={null}
        preset={{ fecha: '2026-06-02', horaInicio: '09:00', horaFin: '09:30', barberoId: 'barbero_1' }}
        initialClienteId="cliente_2"
        initialServicioId="servicio_2"
        clientes={[
          turnoFixture.cliente,
          {
            id: 'cliente_2',
            nombre: 'Ana',
            apellido: 'Gomez',
            telefono: '2914001122',
            email: 'ana@example.com',
          },
        ]}
        servicios={[
          turnoFixture.servicio,
          {
            id: 'servicio_2',
            nombre: 'Corte premium',
            precio: 30000,
            duracionMinutos: 60,
          },
        ]}
        barberos={[{ ...turnoFixture.barbero, serviceIds: [] }]}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onMarkAtendido={vi.fn()}
        onOpenFacturador={vi.fn()}
        onChangeEstado={vi.fn()}
        onCreateCliente={vi.fn()}
        onCreateServicio={vi.fn()}
      />,
    );

    await waitFor(() => expect((screen.getByLabelText('Cliente') as HTMLSelectElement).value).toBe('cliente_2'));
    await waitFor(() => expect((screen.getByLabelText('Servicio') as HTMLSelectElement).value).toBe('servicio_2'));
    expect((screen.getByLabelText('Hora desde') as HTMLInputElement).value).toBe('09:00');
    expect((screen.getByLabelText('Hora hasta') as HTMLInputElement).value).toBe('10:00');
    expect(screen.getByText('$ 30000')).toBeTruthy();
  });

  it('muestra errores inline si intenta guardar sin cliente y sin servicio', async () => {
    const onSave = vi.fn();

    render(
      <AppointmentDialog
        open
        turno={null}
        preset={{ fecha: '2026-06-02', horaInicio: '11:00', horaFin: '11:30', barberoId: 'barbero_1' }}
        clientes={[]}
        servicios={[]}
        barberos={[{ ...turnoFixture.barbero, serviceIds: [] }]}
        onClose={vi.fn()}
        onSave={onSave}
        onMarkAtendido={vi.fn()}
        onOpenFacturador={vi.fn()}
        onChangeEstado={vi.fn()}
        onCreateCliente={vi.fn()}
        onCreateServicio={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(onSave).not.toHaveBeenCalled();
  });

  it('en mobile mantiene Cancelar y Aceptar visibles y usa la logica existente de guardado', async () => {
    mobileLayoutState.value = true;
    const onClose = vi.fn();
    const onSave = vi.fn().mockResolvedValue({ id: 'turno-1' });

    render(
      <AppointmentDialog
        open
        turno={null}
        preset={{ fecha: '2026-06-10', horaInicio: '10:00', horaFin: '10:30', barberoId: 'barbero-1' }}
        initialClienteId="cliente-1"
        initialServicioId="servicio-1"
        clientes={[{ id: 'cliente-1', nombre: 'Ana', apellido: 'Suarez', telefono: null, email: null } as never]}
        servicios={[{ id: 'servicio-1', nombre: 'Corte', duracionMinutos: 30, precio: 15000 } as never]}
        barberos={[{ id: 'barbero-1', nombre: 'Jose', apellido: 'Moreno', fotoUrl: null, serviceIds: ['servicio-1'] } as never]}
        onClose={onClose}
        onSave={onSave}
        onMarkAtendido={vi.fn()}
        onOpenFacturador={vi.fn()}
        onChangeEstado={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Aceptar' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
