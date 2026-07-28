import { useAuth } from '../auth/AuthProvider';
import { BFButton } from '../ui/BFButton';
import { BFScreen } from '../ui/BFScreen';
import { BFViewState } from '../ui/BFViewState';

export function AccessBlockedScreen() {
  const { logout, session } = useAuth();
  const status = session?.accessDecision?.status ?? 'PENDING';

  return (
    <BFScreen>
      <BFViewState
        kind="error"
        title="La cuenta todavía no puede operar"
        description={`Estado: ${status}. Ingresá desde la web para revisar la habilitación de la cuenta antes de continuar en mobile.`}
      />
      <BFButton label="Cerrar sesión" onPress={() => void logout()} variant="secondary" />
    </BFScreen>
  );
}