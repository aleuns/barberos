// @vitest-environment jsdom

import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { SystemSecurityPage } from './SystemSecurityPage';

describe('SystemSecurityPage', () => {
  afterEach(() => {
    cleanup();
  });

  it('redirige las políticas funcionales hacia Motor de Mensajería', () => {
    render(
      <MemoryRouter initialEntries={['/app/sistema/configuraciones/seguridad']}>
        <SystemSecurityPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Seguridad' })).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Ir a Motor de Mensajería' }).getAttribute('href')).toBe('/app/sistema/configuraciones/mensajeria');
    expect(screen.getByRole('link', { name: 'Ver Variables de entorno' }).getAttribute('href')).toBe('/app/sistema/configuraciones/variables-entorno');
  });
});