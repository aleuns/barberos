// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SelectWithCreateAction } from './SelectWithCreateAction';

afterEach(() => {
  cleanup();
});

describe('SelectWithCreateAction', () => {
  it('renders label, placeholder and the create button', () => {
    render(
      <SelectWithCreateAction
        label="Cliente"
        value=""
        options={[]}
        placeholder="Seleccioná un cliente"
        onChange={vi.fn()}
        onCreate={vi.fn()}
        createAriaLabel="Crear cliente"
        selectId="cliente-select"
      />,
    );

    expect(screen.getByText('Cliente')).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Seleccioná un cliente' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Crear cliente' }).textContent).toBe('+ Nuevo');
  });

  it('fires onCreate and onChange', () => {
    const onCreate = vi.fn();
    const onChange = vi.fn();

    render(
      <SelectWithCreateAction
        label="Servicio"
        value=""
        options={[{ value: 'servicio-1', label: 'Corte clásico' }]}
        placeholder="Seleccioná un servicio"
        onChange={onChange}
        onCreate={onCreate}
        createAriaLabel="Crear servicio"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Crear servicio' }));
    fireEvent.change(screen.getByLabelText('Servicio'), { target: { value: 'servicio-1' } });

    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('servicio-1');
  });

  it('shows helper, empty and error messages with aria-describedby', () => {
    const { rerender } = render(
      <SelectWithCreateAction
        label="Cliente"
        value=""
        options={[]}
        placeholder="Seleccioná un cliente"
        onChange={vi.fn()}
        onCreate={vi.fn()}
        createAriaLabel="Crear cliente"
        selectId="cliente-select"
        helperText="Seleccioná un cliente para guardar el turno."
      />,
    );

    const select = screen.getByLabelText('Cliente');
    expect(screen.getByText('Seleccioná un cliente para guardar el turno.')).toBeTruthy();
    expect(select.getAttribute('aria-describedby')).toBe('cliente-select-message');

    rerender(
      <SelectWithCreateAction
        label="Cliente"
        value=""
        options={[]}
        placeholder="Seleccioná un cliente"
        onChange={vi.fn()}
        onCreate={vi.fn()}
        createAriaLabel="Crear cliente"
        selectId="cliente-select"
        emptyText="Sin clientes todavía. Creá uno para agendar este turno."
      />,
    );

    expect(screen.getByText('Sin clientes todavía. Creá uno para agendar este turno.')).toBeTruthy();

    rerender(
      <SelectWithCreateAction
        label="Cliente"
        value=""
        options={[]}
        placeholder="Seleccioná un cliente"
        onChange={vi.fn()}
        onCreate={vi.fn()}
        createAriaLabel="Crear cliente"
        selectId="cliente-select"
        errorText="Seleccioná un cliente."
      />,
    );

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('Seleccioná un cliente.')).toBeTruthy();
  });

  it('can hide the create button when no creation action is available', () => {
    render(
      <SelectWithCreateAction
        label="Servicio"
        value=""
        options={[]}
        placeholder="Seleccioná un servicio"
        onChange={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button')).toBeNull();
  });
});