// @vitest-environment jsdom

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FieldMessage } from './FieldMessage';

describe('FieldMessage', () => {
  it('renders muted helper copy', () => {
    render(<FieldMessage tone="muted">Seleccioná un cliente para guardar el turno.</FieldMessage>);

    expect(screen.getByText('Seleccioná un cliente para guardar el turno.')).toBeTruthy();
  });

  it('renders error messages as alerts', () => {
    render(<FieldMessage tone="error">Seleccioná un cliente.</FieldMessage>);

    expect(screen.getByRole('alert')).toBeTruthy();
  });
});
