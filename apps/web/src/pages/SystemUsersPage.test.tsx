// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemUsersPage } from './SystemUsersPage';

const { getMock, patchMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  patchMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    patch: (...args: unknown[]) => patchMock(...args),
  },
}));

describe('SystemUsersPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    patchMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza la tabla de usuarios globales', async () => {
    getMock.mockImplementation(async (url: string) => {
      if (url === '/system/users?page=1&pageSize=25') {
        return {
          data: {
            items: [{
              id: 'user-1',
              name: 'Lucia Martinez',
              email: 'lucia@example.com',
              platformRole: 'USER',
              active: true,
              membershipsCount: 2,
              memberships: [{
                id: 'membership-1',
                barberiaId: 'barberia-1',
                barberiaName: 'Atlas Barber Club',
                accountId: 'account-1',
                accountPlan: 'PROFESSIONAL',
                role: 'ADMIN',
                active: true,
                barberProfile: null,
              }],
              createdAt: '2026-05-27T12:00:00.000Z',
              updatedAt: '2026-05-27T12:00:00.000Z',
              lastLoginAt: null,
            }],
            page: 1,
            pageSize: 25,
            total: 1,
            summary: {
              totalUsers: 1,
              activeUsers: 1,
              superadmins: 0,
              multiAccountUsers: 0,
              linkedBarbers: 0,
            },
          },
        };
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    render(
      <MemoryRouter initialEntries={['/app/sistema/usuarios']}>
        <SystemUsersPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Usuarios de la plataforma' })).not.toBeNull());
    expect(screen.queryByText('Lucia Martinez')).not.toBeNull();
    expect(screen.queryByText('lucia@example.com')).not.toBeNull();
    expect(screen.queryByText('Consultá usuarios, cuentas asociadas y roles operativos en toda la plataforma.')).not.toBeNull();
    expect(screen.queryByText('Detalle del usuario')).toBeNull();
  });

  it('el filtro de búsqueda llama la API con query', async () => {
    getMock.mockImplementation(async (url: string) => {
      if (url === '/system/users?page=1&pageSize=25') {
        return {
          data: {
            items: [],
            page: 1,
            pageSize: 25,
            total: 0,
            summary: {
              totalUsers: 0,
              activeUsers: 0,
              superadmins: 0,
              multiAccountUsers: 0,
              linkedBarbers: 0,
            },
          },
        };
      }

      if (url === '/system/users?page=1&pageSize=25&q=Lucia') {
        return {
          data: {
            items: [],
            page: 1,
            pageSize: 25,
            total: 0,
            summary: {
              totalUsers: 0,
              activeUsers: 0,
              superadmins: 0,
              multiAccountUsers: 0,
              linkedBarbers: 0,
            },
          },
        };
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    render(
      <MemoryRouter initialEntries={['/app/sistema/usuarios']}>
        <SystemUsersPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/users?page=1&pageSize=25'));

    fireEvent.change(screen.getByPlaceholderText('Nombre o email'), { target: { value: 'Lucia' } });

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/users?page=1&pageSize=25&q=Lucia'));
  });

  it('ver detalle muestra memberships', async () => {
    getMock.mockImplementation(async (url: string) => {
      if (url === '/system/users?page=1&pageSize=25') {
        return {
          data: {
            items: [{
              id: 'user-1',
              name: 'Lucia Martinez',
              email: 'lucia@example.com',
              platformRole: 'USER',
              active: true,
              membershipsCount: 1,
              memberships: [{
                id: 'membership-1',
                barberiaId: 'barberia-1',
                barberiaName: 'Atlas Barber Club',
                accountId: 'account-1',
                accountPlan: 'PROFESSIONAL',
                role: 'BARBERO',
                active: true,
                barberProfile: { id: 'barber-1', name: 'Lucia Barber' },
              }],
              createdAt: '2026-05-27T12:00:00.000Z',
              updatedAt: '2026-05-27T12:00:00.000Z',
              lastLoginAt: null,
            }],
            page: 1,
            pageSize: 25,
            total: 1,
            summary: {
              totalUsers: 1,
              activeUsers: 1,
              superadmins: 0,
              multiAccountUsers: 0,
              linkedBarbers: 1,
            },
          },
        };
      }

      if (url === '/system/users/user-1') {
        return {
          data: {
            id: 'user-1',
            name: 'Lucia Martinez',
            email: 'lucia@example.com',
            platformRole: 'USER',
            active: true,
            memberships: [{
              id: 'membership-1',
              barberiaId: 'barberia-1',
              barberiaName: 'Atlas Barber Club',
              accountId: 'account-1',
              accountPlan: 'PROFESSIONAL',
              role: 'BARBERO',
              active: true,
              barberProfile: { id: 'barber-1', name: 'Lucia Barber' },
            }],
            createdAt: '2026-05-27T12:00:00.000Z',
            updatedAt: '2026-05-27T12:00:00.000Z',
            lastLoginAt: '2026-05-27T13:00:00.000Z',
          },
        };
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    render(
      <MemoryRouter initialEntries={['/app/sistema/usuarios']}>
        <SystemUsersPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Lucia Martinez')).not.toBeNull());

    fireEvent.click(screen.getByText('Ver detalle'));

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/users/user-1'));
    expect(screen.queryByText('Atlas Barber Club')).not.toBeNull();
    expect(screen.queryByText('Lucia Barber')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Cerrar detalle' })).not.toBeNull();
  });

  it('permite cambiar el estado del usuario desde el detalle', async () => {
    getMock.mockImplementation(async (url: string) => {
      if (url === '/system/users?page=1&pageSize=25') {
        return {
          data: {
            items: [{
              id: 'user-1',
              name: 'Lucia Martinez',
              email: 'lucia@example.com',
              platformRole: 'USER',
              active: true,
              membershipsCount: 1,
              memberships: [{
                id: 'membership-1',
                barberiaId: 'barberia-1',
                barberiaName: 'Atlas Barber Club',
                accountId: 'account-1',
                accountPlan: 'PROFESSIONAL',
                role: 'BARBERO',
                active: true,
                barberProfile: { id: 'barber-1', name: 'Lucia Barber' },
              }],
              createdAt: '2026-05-27T12:00:00.000Z',
              updatedAt: '2026-05-27T12:00:00.000Z',
              lastLoginAt: null,
            }],
            page: 1,
            pageSize: 25,
            total: 1,
            summary: {
              totalUsers: 1,
              activeUsers: 1,
              superadmins: 0,
              multiAccountUsers: 0,
              linkedBarbers: 1,
            },
          },
        };
      }

      if (url === '/system/users/user-1') {
        return {
          data: {
            id: 'user-1',
            name: 'Lucia Martinez',
            email: 'lucia@example.com',
            platformRole: 'USER',
            active: true,
            memberships: [{
              id: 'membership-1',
              barberiaId: 'barberia-1',
              barberiaName: 'Atlas Barber Club',
              accountId: 'account-1',
              accountPlan: 'PROFESSIONAL',
              role: 'BARBERO',
              active: true,
              barberProfile: { id: 'barber-1', name: 'Lucia Barber' },
            }],
            createdAt: '2026-05-27T12:00:00.000Z',
            updatedAt: '2026-05-27T12:00:00.000Z',
            lastLoginAt: '2026-05-27T13:00:00.000Z',
          },
        };
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    patchMock.mockResolvedValue({
      data: {
        id: 'user-1',
        name: 'Lucia Martinez',
        email: 'lucia@example.com',
        platformRole: 'USER',
        active: false,
        memberships: [{
          id: 'membership-1',
          barberiaId: 'barberia-1',
          barberiaName: 'Atlas Barber Club',
          accountId: 'account-1',
          accountPlan: 'PROFESSIONAL',
          role: 'BARBERO',
          active: true,
          barberProfile: { id: 'barber-1', name: 'Lucia Barber' },
        }],
        createdAt: '2026-05-27T12:00:00.000Z',
        updatedAt: '2026-05-27T14:00:00.000Z',
        lastLoginAt: '2026-05-27T13:00:00.000Z',
      },
    });

    render(
      <MemoryRouter initialEntries={['/app/sistema/usuarios']}>
        <SystemUsersPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('Lucia Martinez')).not.toBeNull());

    fireEvent.click(screen.getByText('Ver detalle'));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Desactivar usuario' })).not.toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Desactivar usuario' }));

    await waitFor(() => expect(patchMock).toHaveBeenCalledWith('/system/users/user-1/status', { active: false }));
    expect(screen.queryAllByText('Inactivo').length).toBeGreaterThan(0);
  });

  it('renderiza el estado vacío', async () => {
    getMock.mockResolvedValue({
      data: {
        items: [],
        page: 1,
        pageSize: 25,
        total: 0,
        summary: {
          totalUsers: 0,
          activeUsers: 0,
          superadmins: 0,
          multiAccountUsers: 0,
          linkedBarbers: 0,
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/app/sistema/usuarios']}>
        <SystemUsersPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.queryByText('No encontramos usuarios con los filtros actuales.')).not.toBeNull());
  });
});