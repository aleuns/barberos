const assert = require('node:assert/strict');
const test = require('node:test');
const { defineQuickActions, getTheme, iconNames, themes, touchTargets } = require('../dist');

test('expone los tres temas comerciales con los mismos colores semanticos', () => {
  const semanticKeys = Object.keys(themes.turnogestor.colors).sort();

  assert.deepEqual(Object.keys(themes.turnosalon.colors).sort(), semanticKeys);
  assert.deepEqual(Object.keys(themes.turnoconsulta.colors).sort(), semanticKeys);
  assert.equal(getTheme('turnosalon').name, 'turnosalon');
});

test('mantiene targets tactiles accesibles', () => {
  assert.ok(touchTargets.minimum >= 44);
  assert.ok(touchTargets.comfortable >= touchTargets.minimum);
});

test('el contrato de acciones conserva iconos validos y rechaza ids duplicados', () => {
  const actions = defineQuickActions([
    { id: 'agenda', label: 'Agenda', icon: 'calendar' },
    { id: 'sale', label: 'Nueva venta', icon: 'receipt' },
  ]);

  assert.equal(actions.length, 2);
  assert.ok(iconNames.includes(actions[0].icon));
  assert.throws(() => defineQuickActions([
    { id: 'same', label: 'Uno', icon: 'calendar' },
    { id: 'same', label: 'Dos', icon: 'receipt' },
  ]), /duplicado/);
});
