// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { LandingAssistantPlatformConfig } from '@barberos/shared';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemLandingAssistantPage } from './SystemLandingAssistantPage';

const { getMock, putMock, postMock, deleteMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  putMock: vi.fn(),
  postMock: vi.fn(),
  deleteMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    put: (...args: unknown[]) => putMock(...args),
    post: (...args: unknown[]) => postMock(...args),
    delete: (...args: unknown[]) => deleteMock(...args),
  },
  resolveAssetUrl: (value: string | null | undefined) => value ?? null,
}));

function buildConfig(overrides?: Partial<LandingAssistantPlatformConfig>): LandingAssistantPlatformConfig {
  return {
    assistantEnabledGlobally: true,
    assistantName: 'Brisa',
    welcomeMessage: 'Hola. Soy la asistente global de BarberOS.',
    collapsedTooltip: '¿Necesitás ayuda?',
    defaultPrimaryOptions: [
      'Reservar turno',
      'Ver servicios y precios',
      'Cambiar o cancelar turno',
      'Consultar horarios',
      'Hablar con el salón',
    ],
    handoffEnabledByDefault: true,
    askPhoneBeforeHandoff: true,
    accentColor: '#9a5a2b',
    assets: {
      GREETING: 'https://cdn.example.com/greeting.gif',
      RESTING: 'https://cdn.example.com/resting.gif',
      WAITING: null,
      ALERT: null,
      RESPONDING: null,
      SCARED: null,
      PROBLEM: null,
      SUCCESS: null,
    },
    ...overrides,
  };
}

describe('SystemLandingAssistantPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    putMock.mockReset();
    postMock.mockReset();
    deleteMock.mockReset();
    getMock.mockResolvedValue({ data: { config: buildConfig() } });
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza la pantalla y carga la configuración global inicial', async () => {
    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/asistente-landing']}>
        <SystemLandingAssistantPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/landing-assistant'));
    expect(screen.getByRole('heading', { name: 'Asistente de landing' })).toBeTruthy();
    expect(screen.getByDisplayValue('Brisa')).toBeTruthy();
    expect(screen.getByDisplayValue('¿Necesitás ayuda?')).toBeTruthy();
    expect(screen.getByDisplayValue('Hola. Soy la asistente global de BarberOS.')).toBeTruthy();

    const navigation = screen.getByRole('navigation', { name: 'Navegación de Configuraciones' });
    const labels = within(navigation).getAllByRole('link').map((item) => item.textContent);
    expect(labels).toEqual([
      'Planes',
      'Especialidades',
      'Presets de servicios',
      'Providers SaaS',
      'Motor de Mensajería',
      'Sesiones de WhatsApp',
      'Asistente de landing',
      'Variables de entorno',
      'Backups',
      'Auditoría técnica',
      'Versiones',
      'Seguridad',
      'Alertas técnicas',
    ]);
  });

  it('muestra previews cuando hay URLs configuradas', async () => {
    render(
      <MemoryRouter>
        <SystemLandingAssistantPage />
      </MemoryRouter>,
    );

    expect(await screen.findByAltText('Neutral / Saludo')).toBeTruthy();
    expect(screen.getByAltText('Reposo')).toBeTruthy();
  });

  it('muestra botón Subir por estado y actualiza el preview al subir un archivo', async () => {
    postMock.mockResolvedValue({
      data: {
        imageUrl: '/uploads/system/landing-assistant/GREETING-uploaded.gif',
      },
    });

    render(
      <MemoryRouter>
        <SystemLandingAssistantPage />
      </MemoryRouter>,
    );

    const input = await screen.findByLabelText('Subir asset Neutral / Saludo');
    const file = new File(['gif89a'], 'greeting.gif', { type: 'image/gif' });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(postMock).toHaveBeenCalledWith(
      '/system/landing-assistant/assets/GREETING',
      expect.any(FormData),
      { headers: { 'Content-Type': 'multipart/form-data' } },
    ));

    expect(await screen.findByText('Asset GREETING actualizado.')).toBeTruthy();
    expect(screen.getByText('URL actual: /uploads/system/landing-assistant/GREETING-uploaded.gif')).toBeTruthy();
  });

  it('al quitar un asset vuelve al fallback', async () => {
    deleteMock.mockResolvedValue({ data: { ok: true } });

    render(
      <MemoryRouter>
        <SystemLandingAssistantPage />
      </MemoryRouter>,
    );

    const removeButton = (await screen.findAllByRole('button', { name: 'Quitar' }))[0];
    fireEvent.click(removeButton);

    await waitFor(() => expect(deleteMock).toHaveBeenCalledWith('/system/landing-assistant/assets/GREETING'));
    expect(await screen.findByText('Asset GREETING quitado. La landing usará el fallback visual.')).toBeTruthy();
    expect(screen.getAllByText(/Fallback/i).length).toBeGreaterThan(0);
  });

  it('permite editar y guardar la configuración global', async () => {
    putMock.mockImplementation((_url: string, payload: LandingAssistantPlatformConfig) => Promise.resolve({ data: { config: payload } }));

    render(
      <MemoryRouter>
        <SystemLandingAssistantPage />
      </MemoryRouter>,
    );

    const assistantName = await screen.findByDisplayValue('Brisa');
    fireEvent.change(assistantName, { target: { value: 'Nora' } });
    fireEvent.change(screen.getByDisplayValue('¿Necesitás ayuda?'), { target: { value: 'Abrí el asistente' } });
    fireEvent.change(screen.getByDisplayValue('Hola. Soy la asistente global de BarberOS.'), { target: { value: 'Hola. Soy Nora. ¿Cómo te ayudo?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(putMock).toHaveBeenCalledWith('/system/landing-assistant', expect.objectContaining({
      assistantName: 'Nora',
      collapsedTooltip: 'Abrí el asistente',
      welcomeMessage: 'Hola. Soy Nora. ¿Cómo te ayudo?',
    })));
    expect(await screen.findByText('Configuración global del Asistente de landing guardada.')).toBeTruthy();
  });

  it('no bloquea el guardado si faltan GIFs', async () => {
    getMock.mockResolvedValue({
      data: {
        config: buildConfig({
          assets: {
            GREETING: null,
            RESTING: null,
            WAITING: null,
            ALERT: null,
            RESPONDING: null,
            SCARED: null,
            PROBLEM: null,
            SUCCESS: null,
          },
        }),
      },
    });
    putMock.mockImplementation((_url: string, payload: LandingAssistantPlatformConfig) => Promise.resolve({ data: { config: payload } }));

    render(
      <MemoryRouter>
        <SystemLandingAssistantPage />
      </MemoryRouter>,
    );

    const assistantName = await screen.findByDisplayValue('Brisa');
    fireEvent.change(assistantName, { target: { value: 'Brisa Global' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(putMock).toHaveBeenCalledTimes(1));
    expect(screen.getAllByText(/Sin GIF/i).length).toBeGreaterThan(0);
  });

  it('permite editar las opciones iniciales del bot y enviarlas como lista', async () => {
    putMock.mockImplementation((_url: string, payload: LandingAssistantPlatformConfig) => Promise.resolve({ data: { config: payload } }));

    render(
      <MemoryRouter>
        <SystemLandingAssistantPage />
      </MemoryRouter>,
    );

    const optionInput = await screen.findByDisplayValue('Reservar turno');
    fireEvent.change(optionInput, { target: { value: 'Reservar ahora' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(putMock).toHaveBeenCalledWith('/system/landing-assistant', expect.objectContaining({
      defaultPrimaryOptions: expect.arrayContaining(['Reservar ahora']),
    })));
  });
});
