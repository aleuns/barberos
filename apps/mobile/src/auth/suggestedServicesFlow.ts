export type SuggestedServicesFlowState = {
  status: 'idle' | 'submitting' | 'error' | 'completed';
  error: string | null;
};

export type SuggestedServicesFlowAction =
  | { type: 'APPLY' }
  | { type: 'APPLY_FAILED'; error: string }
  | { type: 'APPLY_SUCCEEDED' }
  | { type: 'SKIP' };

export const initialSuggestedServicesFlowState: SuggestedServicesFlowState = {
  status: 'idle',
  error: null,
};

export function suggestedServicesFlowReducer(
  state: SuggestedServicesFlowState,
  action: SuggestedServicesFlowAction,
): SuggestedServicesFlowState {
  switch (action.type) {
    case 'APPLY':
      return { status: 'submitting', error: null };
    case 'APPLY_FAILED':
      return { status: 'error', error: action.error };
    case 'APPLY_SUCCEEDED':
    case 'SKIP':
      return { status: 'completed', error: null };
    default:
      return state;
  }
}