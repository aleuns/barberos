import assert from 'node:assert/strict';
import test from 'node:test';
import { getMedioPagoLabel, medioPagoImpactsCash, medioPagoUiOrder } from './index';

test('labels de medios nuevos quedan humanizados', () => {
  assert.equal(getMedioPagoLabel('QR_MERCADO_PAGO'), 'QR Mercado Pago');
  assert.equal(getMedioPagoLabel('CUENTA_DNI'), 'Cuenta DNI');
  assert.equal(getMedioPagoLabel('POS_EXTERNO'), 'POS externo');
});

test('orden UI incluye los medios nuevos en la secuencia esperada', () => {
  assert.deepEqual(medioPagoUiOrder, [
    'EFECTIVO',
    'TRANSFERENCIA',
    'QR_MERCADO_PAGO',
    'MERCADO_PAGO',
    'CUENTA_DNI',
    'TARJETA_DEBITO',
    'TARJETA_CREDITO',
    'POS_EXTERNO',
    'CUENTA_CORRIENTE',
    'OTRO',
  ]);
});

test('impacto en caja inmediata distingue correctamente cuenta corriente del resto', () => {
  assert.equal(medioPagoImpactsCash('QR_MERCADO_PAGO'), true);
  assert.equal(medioPagoImpactsCash('CUENTA_DNI'), true);
  assert.equal(medioPagoImpactsCash('POS_EXTERNO'), true);
  assert.equal(medioPagoImpactsCash('CUENTA_CORRIENTE'), false);
});