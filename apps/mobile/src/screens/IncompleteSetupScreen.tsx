import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { humanizeApiError } from '../api/humanizeApiError';
import { useAuth } from '../auth/AuthProvider';
import { colors, radii, spacing } from '../theme/tokens';
import { BFButton } from '../ui/BFButton';
import { BFScreen } from '../ui/BFScreen';
import { BFViewState } from '../ui/BFViewState';

export function IncompleteSetupScreen() {
  const { completeInitialSetup, logout, session } = useAuth();
  const [businessName, setBusinessName] = useState(session?.account?.businessName ?? '');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function continueSetup() {
    if (businessName.trim().length < 2) {
      setError('Ingresá el nombre de tu negocio o consultorio.');
      return;
    }
    try {
      setSubmitting(true);
      setError(null);
      await completeInitialSetup({
        nombre: businessName.trim(),
        telefono: session?.account?.phone ?? undefined,
        email: session?.user.email,
        pais: 'Argentina',
      });
    } catch (setupError) {
      setError(humanizeApiError(setupError, { fallback: 'No pudimos crear el contexto operativo. Intentá nuevamente.' }));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <BFScreen>
      <BFViewState kind="empty" title="Completar configuración inicial" description="Tu cuenta existe, pero todavía necesita un negocio y una Sucursal Principal antes de entrar a Home." />
      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Nombre del negocio o consultorio</Text>
        <TextInput onChangeText={setBusinessName} placeholder="Ej. Consultorio Norte" placeholderTextColor={colors.muted} style={styles.input} value={businessName} />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <BFButton label="Continuar configuración" loading={submitting} onPress={() => void continueSetup()} />
      <BFButton disabled={submitting} label="Cerrar sesión" onPress={() => void logout()} variant="ghost" />
    </BFScreen>
  );
}

const styles = StyleSheet.create({
  fieldGroup: { gap: spacing.xs },
  label: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  input: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md, borderWidth: 1, color: colors.ink, fontSize: 16, minHeight: 52, paddingHorizontal: spacing.md },
  error: { color: colors.danger, fontSize: 13, fontWeight: '600' },
});