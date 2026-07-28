// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SpecialtyStartPage } from './SpecialtyStartPage';

const areas = [
  {
    id: 'area-salon',
    slug: 'estetica-y-bienestar',
    name: 'Belleza y bienestar',
    description: 'Servicios de salón',
    displayOrder: 10,
    specialties: [
      { id: 'depilacion', areaId: 'area-salon', slug: 'depilacion-con-cera', name: 'Depilación con cera', pluralName: null, summary: 'Servicios por zona', displayOrder: 10 },
      { id: 'barberia', areaId: 'area-salon', slug: 'barberia', name: 'Barbería', pluralName: null, summary: null, displayOrder: 20 },
    ],
  },
  {
    id: 'area-salud',
    slug: 'salud',
    name: 'Salud',
    description: 'Consultas profesionales',
    displayOrder: 20,
    specialties: [{ id: 'psicologia', areaId: 'area-salud', slug: 'psicologia', name: 'Psicología', pluralName: null, summary: null, displayOrder: 10 }],
  },
];

vi.mock('../lib/api', () => ({
  api: {
    get: vi.fn(() => Promise.resolve({ data: { items: areas } })),
  },
}));

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

afterEach(cleanup);

describe('SpecialtyStartPage', () => {
  it('confirma una especialidad que llega desde una landing específica y permite cambiarla', async () => {
    render(
      <MemoryRouter initialEntries={['/register/specialty?plan=pro&site=salon&specialty=depilacion-con-cera']}>
        <SpecialtyStartPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Vas a configurar Depilación con cera')).toBeTruthy();
    expect(screen.getAllByText('Salón · Depilación con cera')).not.toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar especialidad' }));
    expect(await screen.findByRole('button', { name: /Barbería/ })).toBeTruthy();
  });

  it('site=salon limita el catálogo y conserva area y specialty al continuar', async () => {
    render(
      <MemoryRouter initialEntries={['/register/specialty?plan=pro&site=salon']}>
        <SpecialtyStartPage />
        <LocationProbe />
      </MemoryRouter>,
    );

    expect(screen.getByText('Elegí tu especialidad de salón')).toBeTruthy();
    await screen.findByRole('button', { name: /Depilación con cera/ });
    expect(screen.queryByText('Salud')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Depilación con cera/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(screen.getByTestId('location').textContent).toContain('/register?');
    expect(screen.getByTestId('location').textContent).toContain('area=estetica-y-bienestar');
    expect(screen.getByTestId('location').textContent).toContain('specialty=depilacion-con-cera');
    expect(screen.getByTestId('location').textContent).toContain('site=salon');
  });
});
