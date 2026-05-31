// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountUsersPage } from './AccountUsersPage';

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

vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    activeBarberiaId: 'barberia-1',
  }),
}));

vi.mock('../shared/i18n/i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key,
  }),
}));

describe('AccountUsersPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();
    patchMock.mockReset();
    deleteMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza el estado vacío cuando no hay usuarios', async () => {
    getMock.mockImplementation(async (url: string) => {
      if (url === '/account/users') {
        return { data: { items: [] } };
      }

      if (url === '/barberos') {
        return { data: [] };
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    render(
      <MemoryRouter initialEntries={['/app/usuarios']}>
        <AccountUsersPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/account/users'));
    expect(screen.queryByText('Todavía no cargaste usuarios para esta cuenta.')).not.toBeNull();
  });

  it('muestra el estado del vínculo con barbero en el listado', async () => {
    getMock.mockImplementation(async (url: string) => {
      if (url === '/account/users') {
        return {
          data: {
            items: [{
              id: 'membership-1',
              userId: 'usuario-1',
              name: 'Lucia Martinez',
              email: 'lucia@example.com',
              role: 'BARBERO',
              active: true,
              platformRole: 'USER',
              createdAt: '2026-05-27T12:00:00.000Z',
              updatedAt: '2026-05-27T12:00:00.000Z',
              lastLoginAt: '2026-05-27T13:00:00.000Z',
              barberProfile: null,
            }, {
              id: 'membership-2',
              userId: 'usuario-2',
              name: 'Carlos Lopez',
              email: 'carlos@example.com',
              role: 'BARBERO',
              active: true,
              platformRole: 'USER',
              createdAt: '2026-05-27T12:00:00.000Z',
              updatedAt: '2026-05-27T12:00:00.000Z',
              lastLoginAt: '2026-05-27T13:00:00.000Z',
              barberProfile: { id: 'barber-2', name: 'Carlos Rossi' },
            }, {
              id: 'membership-3',
              userId: 'usuario-3',
              name: 'Owner Uno',
              email: 'owner@example.com',
              role: 'OWNER',
              active: true,
              platformRole: 'USER',
              createdAt: '2026-05-27T12:00:00.000Z',
              updatedAt: '2026-05-27T12:00:00.000Z',
              lastLoginAt: null,
              barberProfile: null,
            }],
          },
        };
      }

      if (url === '/barberos') {
        return { data: [] };
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    render(
      <MemoryRouter initialEntries={['/app/usuarios']}>
        <AccountUsersPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Lucia Martinez')).not.toBeNull());
    expect(screen.queryByText('Sin vincular')).not.toBeNull();
    expect(screen.queryByText('Carlos Rossi')).not.toBeNull();
    expect(screen.queryByText('No aplica')).not.toBeNull();
  });

  it('muestra acciones de vínculo sólo para usuarios con rol BARBERO', async () => {
    const barberUser = {
      id: 'membership-1',
      userId: 'usuario-1',
      name: 'Lucia Martinez',
      email: 'lucia@example.com',
      role: 'BARBERO',
      active: true,
      platformRole: 'USER',
      createdAt: '2026-05-27T12:00:00.000Z',
      updatedAt: '2026-05-27T12:00:00.000Z',
      lastLoginAt: '2026-05-27T13:00:00.000Z',
      barberProfile: null,
    };
    const ownerUser = {
      id: 'membership-2',
      userId: 'usuario-2',
      name: 'Owner Uno',
      email: 'owner@example.com',
      role: 'OWNER',
      active: true,
      platformRole: 'USER',
      createdAt: '2026-05-27T12:00:00.000Z',
      updatedAt: '2026-05-27T12:00:00.000Z',
      lastLoginAt: null,
      barberProfile: null,
    };

    getMock.mockImplementation(async (url: string) => {
      if (url === '/account/users') {
        return { data: { items: [barberUser, ownerUser] } };
      }

      if (url === '/barberos') {
        return { data: [{ id: 'barber-1', nombre: 'Lucia', apellido: 'Martinez', activo: true }] };
      }

      if (url === '/account/users/membership-1') {
        return { data: barberUser };
      }

      if (url === '/account/users/membership-2') {
        return { data: ownerUser };
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    render(
      <MemoryRouter initialEntries={['/app/usuarios']}>
        <AccountUsersPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Lucia Martinez')).not.toBeNull());

    fireEvent.click(screen.getAllByText('Ver detalle')[0]);
    await waitFor(() => expect(screen.queryByText('Vínculo con barbero')).not.toBeNull());
    expect(screen.queryByText('Guardar vínculo')).not.toBeNull();

    fireEvent.click(screen.getAllByText('Ver detalle')[1]);
    await waitFor(() => expect(screen.queryByText('Owner Uno')).not.toBeNull());
    expect(screen.queryByText('Vínculo con barbero')).toBeNull();
  });

  it('desvincular usa el endpoint correcto', async () => {
    let currentUser: {
      id: string;
      userId: string;
      name: string;
      email: string;
      role: string;
      active: boolean;
      platformRole: string;
      createdAt: string;
      updatedAt: string;
      lastLoginAt: string | null;
      barberProfile: { id: string; name: string } | null;
    } = {
      id: 'membership-1',
      userId: 'usuario-1',
      name: 'Lucia Martinez',
      email: 'lucia@example.com',
      role: 'BARBERO',
      active: true,
      platformRole: 'USER',
      createdAt: '2026-05-27T12:00:00.000Z',
      updatedAt: '2026-05-27T12:00:00.000Z',
      lastLoginAt: '2026-05-27T13:00:00.000Z',
      barberProfile: { id: 'barber-1', name: 'Lucia Barber' },
    };

    getMock.mockImplementation(async (url: string) => {
      if (url === '/account/users') {
        return { data: { items: [currentUser] } };
      }

      if (url === '/barberos') {
        return { data: [{ id: 'barber-1', nombre: 'Lucia', apellido: 'Barber', activo: true }] };
      }

      if (url === '/account/users/membership-1') {
        return { data: currentUser };
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    deleteMock.mockImplementation(async (url: string) => {
      expect(url).toBe('/account/users/membership-1/link-barber');
      currentUser = { ...currentUser, barberProfile: null };
      return { data: { item: currentUser } };
    });

    render(
      <MemoryRouter initialEntries={['/app/usuarios']}>
        <AccountUsersPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Lucia Martinez')).not.toBeNull());

    fireEvent.click(screen.getByText('Ver detalle'));
    await waitFor(() => expect(screen.queryByText('Desvincular')).not.toBeNull());

    fireEvent.click(screen.getByText('Desvincular'));

    await waitFor(() => expect(deleteMock).toHaveBeenCalledWith('/account/users/membership-1/link-barber'));
  });

  it('carga y muestra el listado de usuarios', async () => {
    getMock.mockImplementation(async (url: string) => {
      if (url === '/account/users') {
        return {
          data: {
            items: [{
          id: 'membership-1',
          userId: 'usuario-1',
          name: 'Lucia Martinez',
          email: 'lucia@example.com',
          role: 'ADMIN',
          active: true,
          platformRole: 'USER',
          createdAt: '2026-05-27T12:00:00.000Z',
          updatedAt: '2026-05-27T12:00:00.000Z',
          lastLoginAt: '2026-05-27T13:00:00.000Z',
              barberProfile: null,
            }],
          },
        };
      }

      if (url === '/barberos') {
        return { data: [] };
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    render(
      <MemoryRouter initialEntries={['/app/usuarios']}>
        <AccountUsersPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Lucia Martinez')).not.toBeNull());
    expect(screen.queryByText('lucia@example.com')).not.toBeNull();
    expect(screen.queryByText('Usuarios de la cuenta')).not.toBeNull();
  });
});