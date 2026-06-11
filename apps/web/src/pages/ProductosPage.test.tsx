// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductosPage } from './ProductosPage';

const { getMock, postMock, patchMock, deleteMock, pushToastMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
  patchMock: vi.fn(),
  deleteMock: vi.fn(),
  pushToastMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    post: (...args: unknown[]) => postMock(...args),
    patch: (...args: unknown[]) => patchMock(...args),
    delete: (...args: unknown[]) => deleteMock(...args),
  },
}));

vi.mock('../lib/notifications', () => ({
  useNotifications: () => ({
    pushToast: (...args: unknown[]) => pushToastMock(...args),
  }),
}));

function setViewport(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: width,
  });
  window.dispatchEvent(new Event('resize'));
}

function setupApi(products: Array<Record<string, unknown>> = [], providers: Array<Record<string, unknown>> = []) {
  getMock.mockImplementation((url: string) => {
    if (url === '/productos') {
      return Promise.resolve({ data: products });
    }

    if (url === '/proveedores') {
      return Promise.resolve({ data: providers });
    }

    return Promise.resolve({ data: [] });
  });
}

describe('ProductosPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();
    patchMock.mockReset();
    deleteMock.mockReset();
    pushToastMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('navega el formulario mobile por pasos con labels claros y sin campos numericos sin contexto', async () => {
    setViewport(390);
    setupApi([], [{ id: 'prov_1', nombre: 'Proveedor Uno' }]);

    render(
      <MemoryRouter initialEntries={['/app/productos']}>
        <ProductosPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo producto' }));

    expect(await screen.findByText('Datos basicos')).toBeTruthy();
    expect(screen.getByLabelText('Nombre *')).toBeTruthy();
    expect(screen.getByLabelText('Marca')).toBeTruthy();
    expect(screen.getByLabelText('Categoria *')).toBeTruthy();
    expect(screen.getByLabelText('Proveedor principal')).toBeTruthy();
    expect(screen.queryByLabelText('Precio de venta')).toBeNull();

    fireEvent.change(screen.getByLabelText('Nombre *'), { target: { value: 'Shampoo nutritivo' } });
    fireEvent.change(screen.getByLabelText('Categoria *'), { target: { value: 'Shampoo' } });

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(await screen.findByRole('heading', { name: 'Venta y precios' })).toBeTruthy();
    expect(screen.getByRole('spinbutton', { name: /Precio de venta/ })).toBeTruthy();
    expect(screen.getByRole('spinbutton', { name: /Costo de compra/ })).toBeTruthy();
    expect(screen.getAllByText('$').length).toBeGreaterThan(1);

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(await screen.findByRole('heading', { name: 'Stock' })).toBeTruthy();
    expect(screen.getByRole('spinbutton', { name: /Stock actual/ })).toBeTruthy();
    expect(screen.getByRole('spinbutton', { name: /Stock minimo/ })).toBeTruthy();
    expect(screen.getByRole('spinbutton', { name: /Stock maximo/ })).toBeTruthy();
    expect(screen.getAllByText('unidades').length).toBeGreaterThan(1);
    screen.getAllByRole('spinbutton').forEach((input) => {
      expect(input.getAttribute('id')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  expect(await screen.findByRole('heading', { name: 'Informacion adicional' })).toBeTruthy();
    expect(screen.getByLabelText('Ubicacion')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Crear producto' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Atras' }));
  expect(await screen.findByRole('heading', { name: 'Stock' })).toBeTruthy();
  });

  it('muestra en desktop las secciones claras y prepara categoria sin implementar ProductCategory', async () => {
    setViewport(1280);
    setupApi([], [{ id: 'prov_1', nombre: 'Proveedor Uno' }]);

    render(
      <MemoryRouter initialEntries={['/app/productos']}>
        <ProductosPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo producto' }));

    expect(await screen.findByRole('heading', { name: 'Datos basicos' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Venta y precios' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Stock' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Informacion adicional' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '+ Nuevo' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('Visualmente queda listo para ProductCategory, pero en este slice sigue guardando texto simple.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Crear producto' })).toBeTruthy();
  });

  it('mantiene valores existentes al editar y usa el mismo payload actual al guardar', async () => {
    setViewport(1280);
    setupApi([
      {
        id: 'prod_1',
        nombre: 'Shampoo Repair',
        marca: 'Wella',
        categoria: 'Shampoo',
        tipoInventario: 'RETAIL',
        proveedorPrincipal: { id: 'prov_1', nombre: 'Proveedor Uno' },
        precioCompra: 12000,
        precioVenta: 18000,
        stockActual: 8,
        stockMinimo: 2,
        stockMaximo: 15,
        permiteVenta: true,
        controlaStock: true,
        activo: true,
      },
    ], [{ id: 'prov_1', nombre: 'Proveedor Uno' }]);
    patchMock.mockResolvedValue({ data: {} });

    render(
      <MemoryRouter initialEntries={['/app/productos?productoId=prod_1']}>
        <ProductosPage />
      </MemoryRouter>,
    );

    expect(await screen.findByDisplayValue('Shampoo Repair')).toBeTruthy();
    expect(screen.getByDisplayValue('Wella')).toBeTruthy();
    expect(screen.getByDisplayValue('Shampoo')).toBeTruthy();
    expect(screen.getByDisplayValue('18000')).toBeTruthy();
    expect(screen.getByDisplayValue('12000')).toBeTruthy();
    expect(screen.getByDisplayValue('2')).toBeTruthy();
    expect(screen.getByDisplayValue('15')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Nombre *'), { target: { value: 'Shampoo Repair Pro' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(patchMock).toHaveBeenCalledWith('/productos/prod_1', {
      nombre: 'Shampoo Repair Pro',
      marca: 'Wella',
      descripcion: '',
      categoria: 'Shampoo',
      tipoInventario: 'RETAIL',
      proveedorPrincipalId: 'prov_1',
      codigoInterno: '',
      codigoBarras: '',
      unidadMedida: 'UNIDAD',
      precioCompra: 12000,
      precioVenta: 18000,
      stockInicial: 0,
      stockMinimo: 2,
      stockMaximo: 15,
      ubicacion: '',
      fechaVencimiento: null,
      activo: true,
      permiteVenta: true,
      controlaStock: true,
      esConsumoInterno: false,
      observaciones: null,
    }));

    expect(pushToastMock).toHaveBeenCalledWith({
      severity: 'success',
      title: 'Producto actualizado',
      message: 'Shampoo Repair Pro quedo guardado en productos.',
    });
  });

  it('crea un producto nuevo con opcionales vacios sin enviar null en strings no nullable', async () => {
    setViewport(1280);
    setupApi([], []);
    postMock.mockResolvedValue({ data: {} });

    render(
      <MemoryRouter initialEntries={['/app/productos']}>
        <ProductosPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo producto' }));

    fireEvent.change(screen.getByLabelText('Nombre *'), { target: { value: 'Shampoo Wellapon' } });
    fireEvent.change(screen.getByLabelText('Marca'), { target: { value: 'Wellapon' } });
    fireEvent.change(screen.getByLabelText('Categoria *'), { target: { value: 'Shampoo' } });

    fireEvent.click(screen.getByRole('button', { name: 'Crear producto' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/productos', {
      nombre: 'Shampoo Wellapon',
      marca: 'Wellapon',
      descripcion: '',
      categoria: 'Shampoo',
      tipoInventario: 'RETAIL',
      proveedorPrincipalId: null,
      codigoInterno: '',
      codigoBarras: '',
      unidadMedida: 'UNIDAD',
      precioCompra: 0,
      precioVenta: 0,
      stockInicial: 0,
      stockMinimo: 0,
      stockMaximo: null,
      ubicacion: '',
      fechaVencimiento: null,
      activo: true,
      permiteVenta: true,
      controlaStock: true,
      esConsumoInterno: false,
      observaciones: null,
    }));
  });
});
