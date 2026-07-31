import type { PublicSpecialty } from '@barberos/api-client';
import { isValidWhatsappPhone, resolveBrandForProductProfile } from '@barberos/shared';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { humanizeApiError } from '../api/humanizeApiError';
import { mobileApi } from '../api/mobileApi';
import { useAuth } from '../auth/AuthProvider';
import {
  minimumSpecialtyFallback,
  prioritizeSpecialtyAreas,
  resolveAcquisitionSiteId,
} from '../lib/onboardingSpecialties';
import type { RootStackParamList } from '../navigation/types';
import { radii, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFButton } from '../ui/BFButton';
import { BFChip } from '../ui/BFChip';
import { BFInlineNotice } from '../ui/BFInlineNotice';
import { MobileBrandLogo } from '../ui/MobileBrandLogo';
import { BFScreen } from '../ui/BFScreen';

type Props = NativeStackScreenProps<RootStackParamList, 'Register'>;
type Step = 'specialty' | 'personal' | 'business';

type RegistrationDraft = {
  nombre: string;
  apellido: string;
  email: string;
  telefono: string;
  password: string;
  businessName: string;
};

const emptyDraft: RegistrationDraft = {
  nombre: '',
  apellido: '',
  email: '',
  telefono: '',
  password: '',
  businessName: '',
};

function FormField({
  autoCapitalize = 'sentences',
  keyboardType = 'default',
  label,
  onChangeText,
  placeholder,
  secureTextEntry = false,
  value,
}: {
  autoCapitalize?: 'none' | 'sentences' | 'words';
  keyboardType?: 'default' | 'email-address' | 'phone-pad';
  label: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  secureTextEntry?: boolean;
  value: string;
}) {
  const { theme } = useBFTheme();
  const colors = theme.colors;

  return (
    <View style={styles.fieldGroup}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <TextInput
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        keyboardType={keyboardType}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        secureTextEntry={secureTextEntry}
        style={[styles.input, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]}
        value={value}
      />
    </View>
  );
}

export function RegisterScreen({ navigation }: Props) {
  const { registerAndBootstrap } = useAuth();
  const { theme } = useBFTheme();
  const colors = theme.colors;
  const [step, setStep] = useState<Step>('specialty');
  const [selectedAreaSlug, setSelectedAreaSlug] = useState<string | null>(null);
  const [selectedSpecialty, setSelectedSpecialty] = useState<PublicSpecialty | null>(null);
  const [draft, setDraft] = useState(emptyDraft);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const specialtiesQuery = useQuery({
    queryKey: ['public.specialty-areas'],
    queryFn: () => mobileApi.onboardingClient.listSpecialtyAreas(),
    staleTime: 5 * 60_000,
  });
  const areas = useMemo(
    () => prioritizeSpecialtyAreas(specialtiesQuery.data?.items?.length ? specialtiesQuery.data.items : minimumSpecialtyFallback),
    [specialtiesQuery.data?.items],
  );

  useEffect(() => {
    if (!selectedAreaSlug && areas[0]) {
      setSelectedAreaSlug(areas[0].slug);
    }
  }, [areas, selectedAreaSlug]);

  const selectedArea = areas.find((area) => area.slug === selectedAreaSlug) ?? areas[0] ?? null;
  const selectedBrand = resolveBrandForProductProfile({ specialty: selectedSpecialty });
  const stepNumber = step === 'specialty' ? 1 : step === 'personal' ? 2 : 3;

  function updateDraft(field: keyof RegistrationDraft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  function continueFromPersonal() {
    if (draft.nombre.trim().length < 2 || draft.apellido.trim().length < 2) {
      setError('Completá nombre y apellido.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())) {
      setError('Ingresá un email válido.');
      return;
    }
    if (!isValidWhatsappPhone(draft.telefono)) {
      setError('Ingresá un número de WhatsApp válido. Ejemplo: +54 9 291 123 4567.');
      return;
    }
    if (draft.password.length < 6) {
      setError('Ingresá una contraseña de al menos 6 caracteres.');
      return;
    }
    setError(null);
    setStep('business');
  }

  async function submit() {
    if (!selectedSpecialty || !selectedArea) {
      setError('Elegí una especialidad para continuar.');
      setStep('specialty');
      return;
    }
    if (draft.businessName.trim().length < 2) {
      setError('Ingresá el nombre de tu negocio o consultorio.');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);
      await registerAndBootstrap({
        nombre: draft.nombre.trim(),
        apellido: draft.apellido.trim(),
        email: draft.email.trim().toLocaleLowerCase('es-AR'),
        telefono: draft.telefono.trim(),
        businessName: draft.businessName.trim(),
        countryCode: 'AR',
        plan: 'INITIAL',
        password: draft.password,
        specialtySlug: selectedSpecialty.slug,
        acquisitionSiteId: resolveAcquisitionSiteId(selectedArea.slug),
      }, {
        nombre: draft.businessName.trim(),
        telefono: draft.telefono.trim(),
        email: draft.email.trim().toLocaleLowerCase('es-AR'),
        pais: 'Argentina',
      });
    } catch (submitError) {
      setError(humanizeApiError(submitError, { fallback: 'No pudimos completar el registro. Podés reintentar la configuración.' }));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <BFScreen>
      <View style={styles.header}>
        <MobileBrandLogo brandKey={selectedBrand.brandKey} width={step === 'specialty' ? 184 : 208} />
        <BFChip label={`Paso ${stepNumber} de 3`} tone="accent" />
        <Text style={[styles.title, { color: colors.text }]}>Crear cuenta</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          {step === 'specialty' ? 'Elegí la actividad que mejor describe tu trabajo.' : step === 'personal' ? 'Contanos quién administrará la cuenta.' : 'Dejá listo tu primer contexto operativo.'}
        </Text>
      </View>

      {step === 'specialty' ? (
        <View style={styles.section}>
          {specialtiesQuery.isError ? (
            <BFInlineNotice tone="warning" title="Catálogo reducido" description="No pudimos cargar todas las especialidades. Podés continuar con las opciones básicas o reintentar." />
          ) : null}
          <ScrollView horizontal contentContainerStyle={styles.areaRow} showsHorizontalScrollIndicator={false}>
            {areas.map((area) => (
              <Pressable
                accessibilityRole="button"
                key={area.id}
                onPress={() => {
                  setSelectedAreaSlug(area.slug);
                  setSelectedSpecialty(null);
                }}
                style={[
                  styles.areaButton,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                  selectedArea?.slug === area.slug ? { backgroundColor: colors.primarySoft, borderColor: colors.primary } : null,
                ]}
              >
                <Text style={[styles.areaLabel, { color: selectedArea?.slug === area.slug ? colors.text : colors.textMuted }]}>{area.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={styles.specialtyList}>
            {selectedArea?.specialties.map((specialty) => (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: selectedSpecialty?.slug === specialty.slug }}
                key={specialty.id}
                onPress={() => setSelectedSpecialty(specialty)}
                style={[
                  styles.specialtyOption,
                  { backgroundColor: colors.surfaceStrong, borderColor: colors.border },
                  selectedSpecialty?.slug === specialty.slug ? { backgroundColor: colors.primarySoft, borderColor: colors.primary, borderWidth: 2 } : null,
                ]}
              >
                <Text style={[styles.specialtyName, { color: colors.text }]}>{specialty.name}</Text>
                {specialty.summary ? <Text numberOfLines={2} style={[styles.specialtySummary, { color: colors.textMuted }]}>{specialty.summary}</Text> : null}
              </Pressable>
            ))}
          </View>
          {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
          <BFButton
            disabled={!selectedSpecialty}
            label="Continuar"
            onPress={() => {
              setError(null);
              setStep('personal');
            }}
          />
          {specialtiesQuery.isError ? <BFButton label="Reintentar catálogo" onPress={() => void specialtiesQuery.refetch()} variant="ghost" /> : null}
          <BFButton label="Ya tengo cuenta" onPress={() => navigation.navigate('Login')} variant="ghost" />
        </View>
      ) : step === 'personal' ? (
        <View style={styles.section}>
          <FormField label="Nombre" onChangeText={(value) => updateDraft('nombre', value)} placeholder="Tu nombre" value={draft.nombre} />
          <FormField label="Apellido" onChangeText={(value) => updateDraft('apellido', value)} placeholder="Tu apellido" value={draft.apellido} />
          <FormField autoCapitalize="none" keyboardType="email-address" label="Email" onChangeText={(value) => updateDraft('email', value)} placeholder="nombre@email.com" value={draft.email} />
          <FormField keyboardType="phone-pad" label="Teléfono" onChangeText={(value) => updateDraft('telefono', value)} placeholder="Tu teléfono" value={draft.telefono} />
          <FormField autoCapitalize="none" label="Contraseña" onChangeText={(value) => updateDraft('password', value)} placeholder="Mínimo 6 caracteres" secureTextEntry value={draft.password} />
          {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
          <BFButton label="Continuar" onPress={continueFromPersonal} />
          <BFButton label="Volver" onPress={() => setStep('specialty')} variant="ghost" />
        </View>
      ) : (
        <View style={styles.section}>
          <View style={[styles.selectionSummary, { backgroundColor: colors.surfaceStrong, borderColor: colors.border }]}>
            <Text style={[styles.selectionLabel, { color: colors.textMuted }]}>Actividad elegida</Text>
            <Text style={[styles.selectionValue, { color: colors.text }]}>{selectedSpecialty?.name}</Text>
          </View>
          <FormField label="Nombre del negocio o consultorio" onChangeText={(value) => updateDraft('businessName', value)} placeholder="Ej. Consultorio Norte" value={draft.businessName} />
          <View style={[styles.selectionSummary, { backgroundColor: colors.surfaceStrong, borderColor: colors.border }]}>
            <Text style={[styles.selectionLabel, { color: colors.textMuted }]}>País</Text>
            <Text style={[styles.selectionValue, { color: colors.text }]}>Argentina</Text>
          </View>
          <Text style={[styles.helper, { color: colors.textMuted }]}>Crearemos tu cuenta Inicial, una Sucursal Principal y tu acceso Owner.</Text>
          {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
          <BFButton label="Crear cuenta" loading={submitting} onPress={() => void submit()} />
          <BFButton disabled={submitting} label="Volver" onPress={() => setStep('personal')} variant="ghost" />
        </View>
      )}
    </BFScreen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.sm },
  title: { fontSize: 30, fontWeight: '800' },
  subtitle: { fontSize: 16, lineHeight: 23 },
  section: { gap: spacing.md },
  areaRow: { gap: spacing.sm, paddingRight: spacing.md },
  areaButton: { borderRadius: radii.md, borderWidth: 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md },
  areaLabel: { fontSize: 14, fontWeight: '700' },
  specialtyList: { gap: spacing.sm },
  specialtyOption: { borderRadius: radii.md, borderWidth: 1, gap: spacing.xs, minHeight: 56, padding: spacing.md },
  specialtyName: { fontSize: 16, fontWeight: '800' },
  specialtySummary: { fontSize: 13, lineHeight: 18 },
  fieldGroup: { gap: spacing.xs },
  label: { fontSize: 14, fontWeight: '700' },
  input: { borderRadius: radii.md, borderWidth: 1, fontSize: 16, minHeight: 52, paddingHorizontal: spacing.md },
  selectionSummary: { borderRadius: radii.md, borderWidth: 1, gap: spacing.xs, padding: spacing.md },
  selectionLabel: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  selectionValue: { fontSize: 17, fontWeight: '800' },
  helper: { fontSize: 14, lineHeight: 21 },
  error: { fontSize: 13, fontWeight: '600' },
});