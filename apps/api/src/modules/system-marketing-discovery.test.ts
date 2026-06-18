import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDiscoveryQueries } from '../services/marketing-discovery-query.service';

test('buildDiscoveryQueries arma queries fijas por ciudad y provincia', async () => {
  const items = await buildDiscoveryQueries({
    cityName: 'Bahia Blanca',
    provinceName: 'Buenos Aires',
  });

  assert.ok(items.length > 0);
  assert.equal(items[0]?.textQuery.includes('Bahia Blanca Buenos Aires'), true);
  assert.equal(items.some((item) => item.businessType === 'BARBERSHOP'), true);
  assert.equal(items.some((item) => item.term === 'peluqueria'), true);
});