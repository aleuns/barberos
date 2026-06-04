// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountUsersPage } from './AccountUsersPage';

const { getMock, postMock, patchMock, deleteMock, clipboardWriteTextMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  postMock: vi.fn(),
  patchMock: vi.fn(),
  deleteMock: vi.fn(),
  clipboardWriteTextMock: vi.fn(),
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
    effectiveRole: 'ADMIN',
    user: { platformRole: 'USER' },
  }),
}));

vi.mock('../shared/i18n/i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key,
  }),
}));

const baseUser = {
  id: 'membership-1',
  userId: 'usuario-1',
  name: 'Lucia Martinez',
  nombre: 'Lucia',
  apellido: 'Martinez',
  email: 'lucia@example.com',
  role: 'BARBERO',
  active: true,
  platformRole: 'USER',
  createdAt: '2026-05-27T12:00:00.000Z',
  updatedAt: '2026-05-27T12:00:00.000Z',
  lastLoginAt: '2026-05-27T13:00:00.000Z',
  barberProfile: null,
  professionalAccess: {
    barberProfile: { id: 'barber-1', name: 'Norma LadelRosi' },
    accessStatus: 'PENDING_INVITATION',
    pendingInvitation: {
      id: 'invite-1',
      email: 'lucia@example.com',
      status: 'PENDING',
      expiresAt: '2026-06-07T13:00:00.000Z',
      lastSentAt: '2026-06-04T10:00:00.000Z',
      createdAt: '2026-06-04T10:00:00.000Z',
    },
    invitationEmail: 'lucia@example.com',
  },
} as const;

const ownerUser = {
  ...baseUser,
  id: 'membership-2',
  userId: 'usuario-2',
  name: 'Owner Uno',
  nombre: 'Owner',
  apellido: 'Uno',
  email: 'owner@example.com',
  role: 'OWNER',
  professionalAccess: null,
};

const barbers = [{
  id: 'barber-1',
  nombre: 'Norma',
  apellido: 'LadelRosi',
  email: 'norma@example.com',
  activo: true,
  accessStatus: 'PENDING_INVITATION',
  pendingInvitation: {
    id: 'invite-1',
    email: 'lucia@example.com',
    status: 'PENDING',
    expiresAt: '2026-06-07T13:00:00.000Z',
    lastSentAt: '2026-06-04T10:00:00.000Z',
    createdAt: '2026-06-04T10:00:00.000Z',
  },
}];

function setupDefaultGetHandlers() {
  getMock.mockImplementation(async (url: string) => {
    if (url === '/account/users') {
      return { data: { items: [baseUser, ownerUser] } };
    }

    if (url === '/account/users/membership-1') {
      return { data: baseUser };
    }

    if (url === '/account/users/membership-2') {
      return { data: ownerUser };
    }

    if (url === '/barberos') {
      return { data: barbers };
    }

    throw new Error(`Unexpected GET ${url}`);
  });
}

describe('AccountUsersPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();
    patchMock.mockReset();
    deleteMock.mockReset();
    clipboardWriteTextMock.mockReset();
    Object.assign(navigator, {
      clipboard: {
        writeText: clipboardWriteTextMock,
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza la grilla compacta y usa Editar en la fila', async () => {
    setupDefaultGetHandlers();

    render(
      <MemoryRouter initialEntries={['/app/usuarios']}>
        <AccountUsersPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Lucia Martinez')).not.toBeNull());
    expect(screen.getAllByText('Editar').length).toBeGreaterThan(0);
    expect(screen.queryByText('Ver detalle')).toBeNull();
  });

  it('abre un editor contextual en lugar del panel lateral permanente', async () => {
    setupDefaultGetHandlers();

    render(
      <MemoryRouter initialEntries={['/app/usuarios']}>
        <AccountUsersPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Lucia Martinez')).not.toBeNull());
    fireEvent.click(screen.getAllByText('Editar')[0]);

    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Editar usuario' })).not.toBeNull());
    expect(screen.queryByText('Detalle')).toBeNull();
    expect(screen.queryByText('Invitación')).not.toBeNull();
  });

  it('oculta la opción Owner cuando el actor es Admin', async () => {
    setupDefaultGetHandlers();

    render(
      <MemoryRouter initialEntries={['/app/usuarios']}>
        <AccountUsersPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Lucia Martinez')).not.toBeNull());
    fireEvent.click(screen.getAllByText('Editar')[0]);

    const roleSelect = await screen.findByLabelText('Rol');
    expect((roleSelect as HTMLSelectElement).value).toBe('BARBERO');

    const optionValues = Array.from((roleSelect as HTMLSelectElement).options).map((option) => option.value);
    expect(optionValues).not.toContain('OWNER');
    expect(optionValues).toContain('ADMIN');
  });

  it('usa el email actualizado al reenviar invitaciones desde el editor', async () => {
    setupDefaultGetHandlers();
    postMock.mockResolvedValue({ data: { invitationUrl: 'https://example.com/invite?flow=professional-invitation' } });

    render(
      <MemoryRouter initialEntries={['/app/usuarios']}>
        <AccountUsersPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Lucia Martinez')).not.toBeNull());
    fireEvent.click(screen.getAllByText('Editar')[0]);

    const emailInput = await screen.findByDisplayValue('lucia@example.com');
    fireEvent.change(emailInput, { target: { value: 'nuevo@example.com' } });
    fireEvent.click(screen.getByText('Reenviar invitación'));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/barberos/barber-1/invitations/resend', { email: 'nuevo@example.com' }));
  });
});