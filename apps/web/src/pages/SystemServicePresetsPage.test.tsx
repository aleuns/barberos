// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SystemServicePresetsPage } from './SystemServicePresetsPage';

const { getMock } = vi.hoisted(() => ({ getMock: vi.fn() }));

vi.mock('../lib/api', () => ({
  api: { get: (...args: unknown[]) => getMock(...args) },
}));

vi.mock('../lib/humanizeApiError', () => ({
  humanizeApiError: vi.fn(() => 'No pudimos cargar los presets de servicios.'),
}));

const items = [
  {
    specialty: { slug: 'barberia', name: 'Barbería', areaSlug: 'estetica-y-bienestar', areaName: 'Estética y bienestar' },
    preset: {
      id: 'barberia-v1',
      source: 'SPECIALTY',
      services: [
        { key: 'corte-clasico', name: 'Corte clásico', category: 'Cortes', durationMinutes: 30, price: 0 },
        { key: 'arreglo-de-barba', name: 'Arreglo de barba', category: 'Barba', durationMinutes: 30, price: 0 },
      ],
    },
  },
  {
    specialty: { slug: 'spa', name: 'Spa', areaSlug: 'estetica-y-bienestar', areaName: 'Estética y bienestar' },
    preset: {
      id: 'beauty-v1',
      source: 'AREA_FALLBACK',
      services: [{ key: 'servicio-inicial', name: 'Servicio inicial', category: 'Servicios sugeridos', durationMinutes: 60, price: 0 }],
    },
  },
];

describe('SystemServicePresetsPage', () => {
  afterEach(() => {
    cleanup();
    getMock.mockReset();
  });

  it('muestra presets por especialidad, alcance no retroactivo y detalle sin controles de edición', async () => {
    getMock.mockResolvedValue({ data: { items } });

    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/presets-servicios']}>
        <SystemServicePresetsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledWith('/system/service-presets'));
    expect(await screen.findByRole('heading', { name: 'Presets de servicios' })).toBeTruthy();
    expect(screen.getByText('Los cambios no modifican cuentas existentes ni servicios ya creados. Sólo afectan nuevas cuentas o futuras aplicaciones manuales del preset.')).toBeTruthy();
    expect(screen.getByText('Corte clásico')).toBeTruthy();
    expect(screen.getAllByText('Sin precio').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /Spa/ }));
    expect(screen.getByRole('heading', { name: 'Spa' })).toBeTruthy();
    expect(screen.getByText('Fallback del área · beauty-v1')).toBeTruthy();
    expect(screen.getByText('Vista sólo lectura: la edición requiere persistencia propia del catálogo y una migración autorizada.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Guardar|Agregar|Editar|Eliminar/ })).toBeNull();
  });
});