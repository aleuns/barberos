// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProveedoresPage } from './ProveedoresPage';

const { getMock, postMock, patchMock, deleteMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
  patchMock: vi.fn(),
  deleteMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    post: (...args: unknown[]) => postMock(...args),
    patch: (...args: unknown[]) => patchMock(...args),
    delete: (...args: unknown[]) => deleteMock(...args),
  },
}));

describe('ProveedoresPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();
    patchMock.mockReset();
    deleteMock.mockReset();

    getMock.mockImplementation((url: string) => {
      if (url === '/proveedores') {
        return Promise.resolve({ data: [] });
      }

      return Promise.resolve({ data: { movimientos: [] } });
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('crea un proveedor con opcionales vacios sin enviar null en strings no nullable', async () => {
    postMock.mockResolvedValue({ data: {} });

    render(
      <MemoryRouter initialEntries={['/app/proveedores']}>
        <ProveedoresPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo proveedor' }));

    fireEvent.change(screen.getByPlaceholderText('Nombre'), { target: { value: 'WELLA Sahampoo' } });
    fireEvent.change(screen.getByPlaceholderText('CUIT'), { target: { value: '22222222222' } });
    fireEvent.change(screen.getByPlaceholderText('Teléfono'), { target: { value: '0291155044843' } });
    fireEvent.change(screen.getByPlaceholderText('Email'), { target: { value: 'aleuns@gmail.com' } });
    fireEvent.change(screen.getByPlaceholderText('Dirección'), { target: { value: 'Villarino 95' } });
    fireEvent.change(screen.getByPlaceholderText('Contacto'), { target: { value: 'Ale Moreno' } });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar proveedor' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/proveedores', {
      nombre: 'WELLA Sahampoo',
      cuit: '22222222222',
      condicionIva: '',
      telefono: '0291155044843',
      email: 'aleuns@gmail.com',
      direccion: 'Villarino 95',
      contacto: 'Ale Moreno',
      observaciones: null,
      activo: true,
    }));
  });
});