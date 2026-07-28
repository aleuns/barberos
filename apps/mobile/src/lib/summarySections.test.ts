import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveSummarySectionVisibility } from './summarySections';

test('Owner y Admin ven todas las secciones operativas', () => {
  const expected = { activity: true, sales: true, cash: true, stock: true };
  assert.deepEqual(resolveSummarySectionVisibility('OWNER'), expected);
  assert.deepEqual(resolveSummarySectionVisibility('ADMIN'), expected);
});

test('Barbero ve actividad y ventas sin caja ni stock', () => {
  assert.deepEqual(resolveSummarySectionVisibility('BARBERO'), {
    activity: true,
    sales: true,
    cash: false,
    stock: false,
  });
});

test('Cajero ve actividad, ventas y caja', () => {
  assert.deepEqual(resolveSummarySectionVisibility('CAJERO'), {
    activity: true,
    sales: true,
    cash: true,
    stock: false,
  });
});

test('Stock ve únicamente inventario', () => {
  assert.deepEqual(resolveSummarySectionVisibility('STOCK'), {
    activity: false,
    sales: false,
    cash: false,
    stock: true,
  });
});