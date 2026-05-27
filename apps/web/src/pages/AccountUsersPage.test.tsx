// @vitest-environment jsdom

import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountUsersPage } from './AccountUsersPage';

const { getMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    post: vi.fn(),
    patch: vi.fn(),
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
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza el estado vacío cuando no hay usuarios', async () => {
    getMock.mockResolvedValue({ data: [] });

    render(
      <MemoryRouter initialEntries={['/app/usuarios']}>
        <AccountUsersPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/account/users'));
    expect(screen.queryByText('Todavía no cargaste usuarios para esta cuenta.')).not.toBeNull();
  });

  it('carga y muestra el listado de usuarios', async () => {
    getMock.mockResolvedValue({
      data: [{
        id: 'usuario-1',
        membershipId: 'membership-1',
        nombre: 'Lucia',
        apellido: 'Martinez',
        email: 'lucia@example.com',
        rol: 'ADMIN',
        activo: true,
        usuarioActivo: true,
        platformRole: 'USER',
        createdAt: '2026-05-27T12:00:00.000Z',
        updatedAt: '2026-05-27T12:00:00.000Z',
        userCreatedAt: '2026-05-27T12:00:00.000Z',
        userUpdatedAt: '2026-05-27T12:00:00.000Z',
        lastAccessAt: '2026-05-27T13:00:00.000Z',
      }],
    });

    render(
      <MemoryRouter initialEntries={['/app/usuarios']}>
        <AccountUsersPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Lucia Martinez')).not.toBeNull());
    expect(screen.queryByText('lucia@example.com')).not.toBeNull();
    expect(screen.queryByText('Usuarios')).not.toBeNull();
  });
});