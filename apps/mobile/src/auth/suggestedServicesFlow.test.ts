import assert from 'node:assert/strict';
import test from 'node:test';
import {
  initialSuggestedServicesFlowState,
  suggestedServicesFlowReducer,
} from './suggestedServicesFlow';

test('un error conserva el paso y reintentar limpia el mensaje', () => {
  const submitting = suggestedServicesFlowReducer(initialSuggestedServicesFlowState, { type: 'APPLY' });
  const failed = suggestedServicesFlowReducer(submitting, { type: 'APPLY_FAILED', error: 'Falla controlada' });
  assert.deepEqual(failed, { status: 'error', error: 'Falla controlada' });
  assert.deepEqual(suggestedServicesFlowReducer(failed, { type: 'APPLY' }), { status: 'submitting', error: null });
});

test('aplicar u omitir completan el paso sin error', () => {
  assert.deepEqual(
    suggestedServicesFlowReducer({ status: 'submitting', error: null }, { type: 'APPLY_SUCCEEDED' }),
    { status: 'completed', error: null },
  );
  assert.deepEqual(
    suggestedServicesFlowReducer({ status: 'error', error: 'Error' }, { type: 'SKIP' }),
    { status: 'completed', error: null },
  );
});