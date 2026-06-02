// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VentasPage } from './VentasPage';

const { apiGetMock, apiPostMock, apiPatchMock, authState, viewportState } = vi.hoisted(() => ({
  apiGetMock: vi.fn(),
  apiPostMock: vi.fn(),
  apiPatchMock: vi.fn(),
  authState: {
    account: { plan: 'PROFESSIONAL' },
    barberias: [{ id: 'barberia_1', rol: 'OWNER', activa: true }],
    activeBarberiaId: 'barberia_1',
    sucursales: [{ id: 'sucursal_1', nombre: 'Sucursal Centro', activa: true }],
    activeSucursalId: 'sucursal_1',
    user: { platformRole: 'USER' },
    allSucursales: false,
    isPlatformSuperadmin: false,
  },
  viewportState: {
    isMobile: false,
  },
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => apiGetMock(...args),
    post: (...args: unknown[]) => apiPostMock(...args),
    patch: (...args: unknown[]) => apiPatchMock(...args),
  },
}));

vi.mock('../lib/auth', () => ({
  useAuth: () => authState,
}));

vi.mock('../lib/accountPlan', () => ({
  accountHasFeature: () => true,
}));

vi.mock('../lib/insights', () => ({
  resolveInsightsRole: () => 'OWNER',
}));

vi.mock('../components/DismissibleErrorNotice', () => ({
  DismissibleErrorNotice: ({ error }: { error: { message: string } }) => <div>{error.message}</div>,
}));

vi.mock('../features/invoicer/utils', () => ({
  calculatePaidTotal: (payments: Array<{ monto: number }>) => payments.reduce((total, payment) => total + payment.monto, 0),
  calculatePaymentState: (subtotal: number, payments: Array<{ monto: number }>) => {
    const paid = payments.reduce((total, payment) => total + payment.monto, 0);
    return {
      paid,
      pending: Math.max(subtotal - paid, 0),
      change: Math.max(paid - subtotal, 0),
    };
  },
  calculateSubtotal: (items: Array<{ subtotal: number }>) => items.reduce((total, item) => total + item.subtotal, 0),
  createEmptyDraftItem: () => ({ tipoItem: 'SERVICIO', servicioId: '', productoId: '', barberoId: '', descripcion: '', cantidad: 1, precioUnitario: 0, descuento: 0, subtotal: 0 }),
  createEmptyPaymentDraft: () => ({ fecha: '2026-06-01', medioPago: 'EFECTIVO', monto: 0, referencia: '' }),
  createEmptyVentaForm: () => ({ id: null, clienteId: '', turnoId: '', barberoId: '', fecha: '2026-06-01', observacion: '' }),
  createPaymentEntry: (draft: { fecha: string; medioPago: string; monto: number; referencia: string }) => ({ id: `payment-${draft.monto}`, ...draft }),
  hydrateVentaState: (venta: any) => ({
    form: { id: venta.id, clienteId: venta.cliente?.id ?? 'cliente_1', turnoId: venta.turnoId ?? '', barberoId: venta.barbero?.id ?? 'barbero_1', fecha: '2026-06-01', observacion: venta.observacion ?? '' },
    items: venta.items ?? [],
    draftItem: { tipoItem: 'SERVICIO', servicioId: '', productoId: '', barberoId: '', descripcion: '', cantidad: 1, precioUnitario: 0, descuento: 0, subtotal: 0 },
    persistedPayments: venta.cobros ?? [],
    turnoSummary: venta.turnoId ? { turnoId: venta.turnoId } : null,
  }),
  invoiceSteps: [{ id: 'header' }, { id: 'items' }, { id: 'payments' }],
  validateHeader: () => null,
  validateItems: () => null,
  validatePayments: () => null,
}));

vi.mock('../features/invoicer/InvoiceStepper', () => ({
  InvoiceStepper: ({ activeStep }: { activeStep: string }) => <div>Stepper desktop {activeStep}</div>,
}));

vi.mock('../features/invoicer/InvoiceHeaderStep', () => ({
  InvoiceHeaderStep: () => <section><h3>Paso Encabezado</h3></section>,
}));

vi.mock('../features/invoicer/InvoicePaymentsStep', () => ({
  InvoicePaymentsStep: () => <section><h3>Paso Cobros</h3></section>,
}));

vi.mock('../features/invoicer/InvoiceSummaryPanel', () => ({
  InvoiceSummaryPanel: ({ customerName, barberName, proceedLabel, onBack, onProceed, onSaveDraft, backActionLabel }: any) => (
    <section>
      <h3>Summary panel</h3>
      <div>Cliente: {customerName}</div>
      <div>Barbero: {barberName}</div>
      <button type="button" onClick={onBack}>{backActionLabel ?? 'Atrás'}</button>
      <button type="button" onClick={onSaveDraft}>Guardar borrador</button>
      <button type="button" onClick={onProceed}>{proceedLabel}</button>
    </section>
  ),
}));

vi.mock('../shared/components/DataGrid', () => ({
  DataGrid: ({ rows, emptyTitle, emptyDescription, toolbarActions, rowActions }: {
    rows: any[];
    emptyTitle: string;
    emptyDescription: string;
    toolbarActions?: Array<{ id: string; label: string; onClick: () => void }>;
    rowActions?: Array<{ id: string; label: string; onClick: (row: any) => void }>;
  }) => (
    <div>
      <div>{emptyTitle}</div>
      <div>{emptyDescription}</div>
      <div>Rows: {rows.length}</div>
      {toolbarActions?.map((action) => (
        <button key={action.id} type="button" onClick={action.onClick}>
          {action.label}
        </button>
      ))}
      {rows.map((row) => (
        <article key={row.id}>
          <div>{row.cliente?.nombre ?? row.id}</div>
          {rowActions?.map((action) => (
            <button key={`${row.id}-${action.id}`} type="button" onClick={() => action.onClick(row)}>
              {action.label}
            </button>
          ))}
        </article>
      ))}
    </div>
  ),
}));

function setViewport(isMobile: boolean) {
  viewportState.isMobile = isMobile;
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === '(max-width: 1023px)' ? isMobile : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function createVenta(overrides: Partial<any> = {}) {
  return {
    id: 'venta_1',
    fecha: '2026-06-01T10:00:00.000Z',
    total: 15000,
    saldoPendiente: 0,
    estado: 'BORRADOR',
    observacion: null,
    turnoId: null,
    sucursalId: 'sucursal_1',
    cliente: { id: 'cliente_1', nombre: 'Ana', apellido: 'Gomez' },
    barbero: { id: 'barbero_1', nombre: 'Luis', apellido: 'Perez' },
    turno: null,
    cobros: [],
    items: [{ descripcion: 'Corte clásico', subtotal: 15000 }],
    ...overrides,
  };
}

function renderVentasPage(initialPath = '/app/ventas') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/app/ventas" element={<VentasPage />} />
        <Route path="/app/turnos" element={<div>Pantalla de turnos</div>} />
        <Route path="/app/productos" element={<div>Pantalla de productos</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('VentasPage responsive UX', () => {
  beforeEach(() => {
    setViewport(false);
    apiGetMock.mockReset();
    apiPostMock.mockReset();
    apiPatchMock.mockReset();

    apiGetMock.mockImplementation((url: string) => {
      switch (url) {
        case '/ventas':
          return Promise.resolve({ data: [] });
        case '/clientes':
          return Promise.resolve({ data: [] });
        case '/barberos':
          return Promise.resolve({ data: [] });
        case '/servicios':
          return Promise.resolve({ data: [] });
        case '/productos':
          return Promise.resolve({ data: [] });
        case '/caja/diaria':
          return Promise.resolve({ data: { movimientos: [] } });
        default:
          return Promise.resolve({ data: {} });
      }
    });
    apiPostMock.mockResolvedValue({ data: createVenta() });
    apiPatchMock.mockResolvedValue({ data: createVenta() });
  });

  afterEach(() => {
    cleanup();
  });

  it('en acceso directo a ventas muestra modo lista, CTA Registrar venta y no muestra el banner grande del facturador', async () => {
    setViewport(false);
    renderVentasPage();

    await waitFor(() => expect(apiGetMock).toHaveBeenCalledWith('/ventas', { params: { scope: 'active' } }));

    expect(screen.getByRole('heading', { name: 'Ventas registradas' })).toBeTruthy();
    expect(screen.getByText('Registrá ventas manuales o cobrá atenciones iniciadas desde Turnos.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Registrar venta' })).toBeTruthy();
    expect(screen.queryByText('Paso Encabezado')).toBeNull();
    expect(screen.queryByText('Summary panel')).toBeNull();
    expect(screen.queryByText('Cobro de servicios y productos')).toBeNull();
  });

  it('al tocar Registrar venta entra en modo facturación y oculta el historial', async () => {
    setViewport(false);
    renderVentasPage();

    await waitFor(() => expect(screen.getByRole('button', { name: 'Registrar venta' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Registrar venta' }));

    expect(screen.getByRole('heading', { name: 'Facturador' })).toBeTruthy();
    expect(screen.getByText('Stepper desktop header')).toBeTruthy();
    expect(screen.getByText('Paso Encabezado')).toBeTruthy();
    expect(screen.queryByText('Rows: 0')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Ventas registradas' })).toBeNull();
  });

  it('en mobile navega Encabezado -> Ítems -> Cobros -> Resumen, vuelve atrás y puede volver a ventas', async () => {
    setViewport(true);
    renderVentasPage();

    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Nueva venta' }).length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByRole('button', { name: 'Nueva venta' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(screen.getByRole('heading', { name: 'Paso 2: Items' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Items' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(screen.getByRole('heading', { name: 'Paso 3: Cobros' })).toBeTruthy();
    expect(screen.getByText('Paso Cobros')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(screen.getByRole('heading', { name: 'Paso 4: Resumen' })).toBeTruthy();
    expect(screen.getByText('Revisá el ticket antes de confirmar.')).toBeTruthy();
    expect(screen.getByText('Summary panel')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Confirmar venta' })).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: 'Atrás' })[0]);
    expect(screen.getByRole('heading', { name: 'Paso 3: Cobros' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Volver a ventas' }));
    expect(screen.getByRole('heading', { name: 'Ventas registradas' })).toBeTruthy();
    expect(screen.getByText('Rows: 0')).toBeTruthy();
  });

  it('si viene desde Turnos entra en modo facturación, oculta historial y muestra Cancelar facturación', async () => {
    setViewport(false);
    apiPostMock.mockImplementation((url: string) => {
      if (url === '/ventas/desde-turno/turno_1') {
        return Promise.resolve({ data: createVenta({ turnoId: 'turno_1' }) });
      }

      return Promise.resolve({ data: createVenta() });
    });

    renderVentasPage('/app/ventas?turnoId=turno_1');

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Facturador' })).toBeTruthy());
    expect(screen.getAllByRole('button', { name: 'Cancelar facturación' }).length).toBeGreaterThan(0);
    expect(screen.queryByText('Rows: 0')).toBeNull();
  });

  it('cancelar facturación desde Turnos vuelve a la pantalla de turnos sin confirmar la venta', async () => {
    setViewport(false);
    apiPostMock.mockImplementation((url: string) => {
      if (url === '/ventas/desde-turno/turno_1') {
        return Promise.resolve({ data: createVenta({ turnoId: 'turno_1' }) });
      }

      return Promise.resolve({ data: createVenta() });
    });

    renderVentasPage('/app/ventas?turnoId=turno_1');

    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Cancelar facturación' }).length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByRole('button', { name: 'Cancelar facturación' })[0]);

    expect(screen.getByText('Pantalla de turnos')).toBeTruthy();
    expect(apiPostMock).not.toHaveBeenCalledWith('/ventas/venta_1/confirmar');
  });

  it('en mobile abrir una fila entra al editor y carga la venta desde Encabezado', async () => {
    setViewport(true);
    apiGetMock.mockImplementation((url: string) => {
      switch (url) {
        case '/ventas':
          return Promise.resolve({ data: [createVenta()] });
        case '/clientes':
          return Promise.resolve({ data: [] });
        case '/barberos':
          return Promise.resolve({ data: [] });
        case '/servicios':
          return Promise.resolve({ data: [] });
        case '/productos':
          return Promise.resolve({ data: [] });
        case '/caja/diaria':
          return Promise.resolve({ data: { movimientos: [] } });
        default:
          return Promise.resolve({ data: {} });
      }
    });

    renderVentasPage();

    await waitFor(() => expect(screen.getByText('Ana')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }));

    expect(screen.getByRole('heading', { name: 'Paso 1: Encabezado' })).toBeTruthy();
    expect(screen.getByText('Paso Encabezado')).toBeTruthy();
    expect(screen.queryByText('Ana')).toBeNull();
  });

  it('si abro desde historial una venta nacida en turno, volver sale al historial y no a turnos', async () => {
    setViewport(false);
    apiGetMock.mockImplementation((url: string) => {
      switch (url) {
        case '/ventas':
          return Promise.resolve({ data: [createVenta({ turnoId: 'turno_9' })] });
        case '/clientes':
          return Promise.resolve({ data: [] });
        case '/barberos':
          return Promise.resolve({ data: [] });
        case '/servicios':
          return Promise.resolve({ data: [] });
        case '/productos':
          return Promise.resolve({ data: [] });
        case '/caja/diaria':
          return Promise.resolve({ data: { movimientos: [] } });
        default:
          return Promise.resolve({ data: {} });
      }
    });

    renderVentasPage();

    await waitFor(() => expect(screen.getByText('Ana')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }));

    expect(screen.getAllByRole('button', { name: 'Volver a ventas' }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', { name: 'Volver a ventas' })[0]);

    expect(screen.getByRole('heading', { name: 'Ventas registradas' })).toBeTruthy();
    expect(screen.queryByText('Pantalla de turnos')).toBeNull();
  });

  it('en desktop mantiene editor con resumen visible e historial accesible', async () => {
    setViewport(false);
    apiGetMock.mockImplementation((url: string) => {
      switch (url) {
        case '/ventas':
          return Promise.resolve({ data: [createVenta()] });
        case '/clientes':
          return Promise.resolve({ data: [] });
        case '/barberos':
          return Promise.resolve({ data: [] });
        case '/servicios':
          return Promise.resolve({ data: [] });
        case '/productos':
          return Promise.resolve({ data: [] });
        case '/caja/diaria':
          return Promise.resolve({ data: { movimientos: [] } });
        default:
          return Promise.resolve({ data: {} });
      }
    });

    renderVentasPage('/app/ventas?new=1');

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Facturador' })).toBeTruthy());
    expect(screen.getByText('Stepper desktop header')).toBeTruthy();
    expect(screen.getByText('Summary panel')).toBeTruthy();
    expect(screen.queryByText('Rows: 1')).toBeNull();
    expect(screen.queryByText('Paso 1: Encabezado')).toBeNull();
  });

  it('en el paso Ítems muestra Servicio, Producto y Manual con labels claros y acción + Nuevo para producto', async () => {
    setViewport(true);
    apiGetMock.mockImplementation((url: string) => {
      switch (url) {
        case '/ventas':
          return Promise.resolve({ data: [] });
        case '/clientes':
          return Promise.resolve({ data: [] });
        case '/barberos':
          return Promise.resolve({ data: [] });
        case '/servicios':
          return Promise.resolve({ data: [{ id: 'servicio_1', nombre: 'Coloracion', precio: 15000 }] });
        case '/productos':
          return Promise.resolve({ data: [{ id: 'producto_1', nombre: 'Shampoo Repair', precioVenta: 9000, stockActual: 6, permiteVenta: true }] });
        case '/caja/diaria':
          return Promise.resolve({ data: { movimientos: [] } });
        default:
          return Promise.resolve({ data: {} });
      }
    });

    renderVentasPage('/app/ventas?new=1');

    await waitFor(() => expect(screen.getByRole('button', { name: 'Siguiente' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));

    expect(screen.getByRole('button', { name: 'Servicio' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Producto' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Manual' })).toBeTruthy();
    expect(screen.queryByText('Producto de inventario (opcional)')).toBeNull();
    expect(screen.getByRole('spinbutton', { name: /Cantidad/ })).toBeTruthy();
    expect(screen.getByRole('spinbutton', { name: /Precio unitario/ })).toBeTruthy();
    expect(screen.getByText('Subtotal')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Guardar borrador' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Producto' }));
    expect(screen.getByRole('combobox', { name: /Producto/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '+ Nuevo' }));
    expect(screen.getByText('Pantalla de productos')).toBeTruthy();
  });

  it('no reintroduce texto de caja inicial obligatoria', async () => {
    setViewport(true);
    renderVentasPage();

    await waitFor(() => expect(screen.getByText('Podés empezar a vender ahora. La caja inicial se puede configurar después desde Caja.')).toBeTruthy());

    expect(screen.queryByText(/obligatoria/i)).toBeNull();
    expect(screen.queryByText(/tenés que configurar caja inicial/i)).toBeNull();
  });
});
