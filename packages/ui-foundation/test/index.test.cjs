const assert = require('node:assert/strict');
const test = require('node:test');
const {
  defineGuidedFlowSteps,
  defineOperationalActions,
  defineQuickActions,
  disclosureSectionStates,
  getTheme,
  iconNames,
  resolveThemeNameForArea,
  themes,
  touchTargets,
} = require('../dist');

function relativeLuminance(hexColor) {
  const channels = hexColor
    .slice(1)
    .match(/.{2}/g)
    .map((value) => Number.parseInt(value, 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));

  return (0.2126 * channels[0]) + (0.7152 * channels[1]) + (0.0722 * channels[2]);
}

function contrastRatio(firstColor, secondColor) {
  const first = relativeLuminance(firstColor);
  const second = relativeLuminance(secondColor);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

test('expone los tres temas comerciales con los mismos colores semanticos', () => {
  const semanticKeys = Object.keys(themes.turnogestor.colors).sort();

  assert.deepEqual(Object.keys(themes.turnosalon.colors).sort(), semanticKeys);
  assert.deepEqual(Object.keys(themes.turnoconsulta.colors).sort(), semanticKeys);
  assert.equal(getTheme('turnosalon').name, 'turnosalon');
});

test('mantiene targets tactiles accesibles', () => {
  assert.ok(touchTargets.minimum >= 48);
  assert.ok(touchTargets.comfortable >= touchTargets.minimum);
});

test('mantiene contraste AA en combinaciones semanticas de texto', () => {
  for (const theme of Object.values(themes)) {
    assert.ok(
      contrastRatio(theme.colors.primary, theme.colors.onPrimary) >= 4.5,
      `${theme.name}: primary/onPrimary debe cumplir WCAG AA`,
    );
    assert.ok(
      contrastRatio(theme.colors.primary, theme.colors.primarySoft) >= 4.5,
      `${theme.name}: primary/primarySoft debe cumplir WCAG AA`,
    );
    assert.ok(
      contrastRatio(theme.colors.text, theme.colors.background) >= 4.5,
      `${theme.name}: text/background debe cumplir WCAG AA`,
    );
  }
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

test('resuelve los tres temas desde el área sin acoplar renderizado', () => {
  assert.equal(resolveThemeNameForArea(null), 'turnogestor');
  assert.equal(resolveThemeNameForArea('estetica-y-bienestar'), 'turnosalon');
  assert.equal(resolveThemeNameForArea('salud-mental'), 'turnoconsulta');
});

test('la jerarquía operativa admite una sola acción primaria', () => {
  assert.equal(defineOperationalActions([
    { id: 'attend', label: 'Marcar atendido', icon: 'check', hierarchy: 'primary' },
    { id: 'more', label: 'Más acciones', icon: 'more', hierarchy: 'secondary' },
  ]).length, 2);
  assert.throws(() => defineOperationalActions([
    { id: 'one', label: 'Uno', icon: 'check', hierarchy: 'primary' },
    { id: 'two', label: 'Dos', icon: 'check', hierarchy: 'primary' },
  ]), /más de una acción primaria/);
});

test('el flujo guiado exige ids únicos y un único paso actual', () => {
  assert.equal(defineGuidedFlowSteps([
    { id: 'customer', label: 'Cliente', status: 'completed' },
    { id: 'schedule', label: 'Horario', status: 'current' },
    { id: 'confirm', label: 'Confirmar', status: 'upcoming' },
  ]).length, 3);
  assert.throws(() => defineGuidedFlowSteps([
    { id: 'same', label: 'Uno', status: 'current' },
    { id: 'same', label: 'Dos', status: 'upcoming' },
  ]), /duplicado/);
  assert.throws(() => defineGuidedFlowSteps([
    { id: 'one', label: 'Uno', status: 'current' },
    { id: 'two', label: 'Dos', status: 'current' },
  ]), /exactamente un paso actual/);
});

test('expone estados compartidos para disclosure progresivo', () => {
  assert.deepEqual(disclosureSectionStates, ['collapsed', 'expanded', 'editing']);
});
