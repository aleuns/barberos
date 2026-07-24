import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveProductProfile } from './product-profile.service';

test('resolveProductProfile devuelve un perfil general sin especialidad', () => {
  assert.deepEqual(resolveProductProfile({ primarySpecialty: null }), {
    specialty: null,
  });
  assert.deepEqual(resolveProductProfile({}), {
    specialty: null,
  });
});

test('resolveProductProfile proyecta especialidad y área al contrato compartido', () => {
  assert.deepEqual(resolveProductProfile({
    primarySpecialty: {
      id: 'specialty-1',
      slug: 'psicologia',
      name: 'Psicología',
      area: {
        id: 'area-1',
        slug: 'salud-mental',
        name: 'Salud mental',
      },
    },
  }), {
    specialty: {
      id: 'specialty-1',
      slug: 'psicologia',
      name: 'Psicología',
      area: {
        id: 'area-1',
        slug: 'salud-mental',
        name: 'Salud mental',
      },
    },
  });
});
