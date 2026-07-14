import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { z } from 'zod';
import { useAuth } from '../auth/AuthProvider';
import { BFButton } from '../ui/BFButton';
import { BFCard } from '../ui/BFCard';
import { BFChip } from '../ui/BFChip';
import { BFScreen } from '../ui/BFScreen';
import { colors, radii, spacing } from '../theme/tokens';

const loginSchema = z.object({
  email: z.string().trim().email('Ingresá un email válido.'),
  password: z.string().min(6, 'Ingresá una contraseña válida.'),
});

type LoginForm = z.infer<typeof loginSchema>;

export function LoginScreen() {
  const { login } = useAuth();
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
    <BFScreen scrollable={false}>
      <View style={styles.hero}>
        <BFChip label="Android foundation" tone="accent" />
        <Text style={styles.title}>BarberOS mobile</Text>
        <Text style={styles.subtitle}>Login real, sesión segura y base operativa para Home Hoy.</Text>
      </View>

      <BFCard>
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Email</Text>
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
                placeholder="owner@barberos.fashion"
                placeholderTextColor={colors.muted}
                style={styles.input}
                value={value}
              />
            )}
          />
          {errors.email ? <Text style={styles.error}>{errors.email.message}</Text> : null}
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Contraseña</Text>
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
                placeholderTextColor={colors.muted}
                secureTextEntry
                style={styles.input}
                value={value}
              />
            )}
          />
          {errors.password ? <Text style={styles.error}>{errors.password.message}</Text> : null}
        </View>

        {errorMessage ? <Text style={styles.error}>{errorMessage}</Text> : null}

        <BFButton label="Ingresar" loading={isSubmitting} onPress={handleSubmit(onSubmit)} />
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
    color: colors.ink,
    fontSize: 34,
    fontWeight: '800',
  },
  subtitle: {
    color: colors.muted,
    fontSize: 16,
    lineHeight: 24,
  },
  fieldGroup: {
    gap: spacing.xs,
  },
  label: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '700',
  },
  input: {
    minHeight: 52,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    color: colors.ink,
    fontSize: 16,
  },
  error: {
    color: colors.danger,
    fontSize: 13,
    fontWeight: '600',
  },
});