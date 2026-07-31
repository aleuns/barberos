import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { z } from 'zod';
import { useAuth } from '../auth/AuthProvider';
import { BFButton } from '../ui/BFButton';
import { BFCard } from '../ui/BFCard';
import { MobileBrandLogo } from '../ui/MobileBrandLogo';
import { BFScreen } from '../ui/BFScreen';
import { radii, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import type { RootStackParamList } from '../navigation/types';

const loginSchema = z.object({
  email: z.string().trim().email('Ingresá un email válido.'),
  password: z.string().min(6, 'Ingresá una contraseña válida.'),
});

type LoginForm = z.infer<typeof loginSchema>;

export function LoginScreen() {
  const { login } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList, 'Login'>>();
  const { theme } = useBFTheme();
  const colors = theme.colors;
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { control, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  async function onSubmit(values: LoginForm) {
    try {
      setErrorMessage(null);
      await login(values);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'No pudimos iniciar sesión.');
    }
  }

  return (
    <BFScreen>
      <View style={styles.hero}>
        <MobileBrandLogo brandKey="turnogestor" />
        <Text style={[styles.title, { color: colors.text }]}>Ingresar a TurnoGestor</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>Gestioná turnos, clientes y operación de tu negocio.</Text>
      </View>

      <BFCard>
        <View style={styles.fieldGroup}>
          <Text style={[styles.label, { color: colors.text }]}>Email</Text>
          <Controller
            control={control}
            name="email"
            render={({ field: { onBlur, onChange, value } }) => (
              <TextInput
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect={false}
                importantForAutofill="no"
                keyboardType="email-address"
                onBlur={onBlur}
                onChangeText={onChange}
                placeholder="owner@turnogestor.com"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]}
                value={value}
              />
            )}
          />
          {errors.email ? <Text style={[styles.error, { color: colors.danger }]}>{errors.email.message}</Text> : null}
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.label, { color: colors.text }]}>Contraseña</Text>
          <Controller
            control={control}
            name="password"
            render={({ field: { onBlur, onChange, value } }) => (
              <TextInput
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect={false}
                importantForAutofill="no"
                onBlur={onBlur}
                onChangeText={onChange}
                placeholder="••••••••"
                placeholderTextColor={colors.textMuted}
                secureTextEntry
                style={[styles.input, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]}
                value={value}
              />
            )}
          />
          {errors.password ? <Text style={[styles.error, { color: colors.danger }]}>{errors.password.message}</Text> : null}
        </View>

        {errorMessage ? <Text style={[styles.error, { color: colors.danger }]}>{errorMessage}</Text> : null}

        <BFButton label="Ingresar" loading={isSubmitting} onPress={handleSubmit(onSubmit)} />
        <BFButton disabled={isSubmitting} label="Crear cuenta" onPress={() => navigation.navigate('Register')} variant="ghost" />
      </BFCard>
    </BFScreen>
  );
}

const styles = StyleSheet.create({
  hero: {
    gap: spacing.sm,
    marginTop: spacing.xxl,
  },
  title: {
    fontSize: 34,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 24,
  },
  fieldGroup: {
    gap: spacing.xs,
  },
  label: {
    fontSize: 14,
    fontWeight: '700',
  },
  input: {
    minHeight: 52,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    fontSize: 16,
  },
  error: {
    fontSize: 13,
    fontWeight: '600',
  },
});