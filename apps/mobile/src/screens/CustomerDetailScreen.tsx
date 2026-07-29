import type { CustomerUpdateInput } from '@barberos/api-client';
import type { DisclosureSectionState } from '@barberos/ui-foundation';
import { isValidWhatsappPhone } from '@barberos/shared';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BFKeyboardAwareScrollView } from '../ui/BFKeyboardAwareScrollView';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchCustomerDetail, updateCustomer } from '../api/customersApi';
import { humanizeApiError } from '../api/humanizeApiError';
import { resolveCustomerDisplayName } from '../api/lookupsApi';
import { useAuth } from '../auth/AuthProvider';
import { useNotificationSummary } from '../hooks/useNotificationSummary';
import { getMobileTerminology } from '../lib/mobileTerminology';
import type { ClientsStackParamList } from '../navigation/types';
import { radii, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFBottomSheet } from '../ui/BFBottomSheet';
import { BFButton } from '../ui/BFButton';
import { BFCard } from '../ui/BFCard';
import { BFDisclosureSection } from '../ui/BFDisclosureSection';
import { BFIcon } from '../ui/BFIcon';
import { BFOperationalHeader } from '../ui/BFOperationalHeader';
import { BFSelectionCard } from '../ui/BFSelectionCard';
import { BFTextInput } from '../ui/BFTextInput';
import { BFViewState } from '../ui/BFViewState';

type Props = NativeStackScreenProps<ClientsStackParamList, 'CustomerDetail'>;
type SectionId = 'contact' | 'preferences' | 'notes';
type FormState = {
  nombre: string;
  apellido: string;
  telefono: string;
  email: string;
  fechaNacimiento: string;
  observaciones: string;
  preferredChannel: 'WHATSAPP' | 'EMAIL' | 'SMS' | null;
  acceptsTransactionalNotifications: boolean;
  acceptsMarketingNotifications: boolean;
};

const emptyForm: FormState = {
  nombre: '',
  apellido: '',
  telefono: '',
  email: '',
  fechaNacimiento: '',
  observaciones: '',
  preferredChannel: null,
  acceptsTransactionalNotifications: true,
  acceptsMarketingNotifications: false,
};

export function CustomerDetailScreen({ navigation, route }: Props) {
  const { customerId } = route.params;
  const { session } = useAuth();
  const { theme } = useBFTheme();
  const colors = theme.colors;
  const notifications = useNotificationSummary();
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState<SectionId>('contact');
  const [editing, setEditing] = useState<SectionId | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const terminology = getMobileTerminology(session?.account?.productProfile);
  const detailQuery = useQuery({
    queryKey: ['customers.detail', customerId],
    queryFn: () => fetchCustomerDetail(customerId),
  });

  useEffect(() => {
    const customer = detailQuery.data;
    if (!customer) return;
    setForm({
      nombre: customer.nombre,
      apellido: customer.apellido,
      telefono: customer.telefono ?? '',
      email: customer.email ?? '',
      fechaNacimiento: customer.fechaNacimiento?.slice(0, 10) ?? '',
      observaciones: customer.observaciones ?? '',
      preferredChannel: customer.preferredChannel ?? null,
      acceptsTransactionalNotifications: customer.acceptsTransactionalNotifications ?? true,
      acceptsMarketingNotifications: customer.acceptsMarketingNotifications ?? false,
    });
  }, [detailQuery.data]);

  useEffect(() => {
    if (session?.activeSucursalId) {
      setFormError(null);
    }
  }, [session?.activeSucursalId]);

  const saveMutation = useMutation({
    mutationFn: (input: CustomerUpdateInput) => updateCustomer(customerId, input),
    onSuccess: async () => {
      setEditing(null);
      setFormError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['customers.detail', customerId] }),
        queryClient.invalidateQueries({ queryKey: ['customers.list'] }),
        queryClient.invalidateQueries({ queryKey: ['customers.search'] }),
      ]);
    },
  });

  function sectionState(section: SectionId): DisclosureSectionState {
    return editing === section ? 'editing' : expanded === section ? 'expanded' : 'collapsed';
  }

  function openEditor(section: SectionId) {
    if (!session?.activeSucursalId) {
      setFormError(`Elegí una Sucursal concreta desde el encabezado para editar este ${terminology.customerSingular.toLowerCase()}.`);
      return;
    }
    setFormError(null);
    saveMutation.reset();
    setEditing(section);
  }

  function submit() {
    if (!form.nombre.trim() || !form.apellido.trim() || !isValidWhatsappPhone(form.telefono)) {
      setFormError('Completá nombre, apellido y un teléfono válido.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setFormError('Ingresá un email válido.');
      return;
    }
    setFormError(null);
    saveMutation.mutate({
      nombre: form.nombre.trim(),
      apellido: form.apellido.trim(),
      telefono: form.telefono.trim(),
      email: form.email.trim(),
      fechaNacimiento: form.fechaNacimiento.trim() || null,
      observaciones: form.observaciones.trim() || null,
      source: detailQuery.data?.source ?? 'ADMIN',
      preferredChannel: form.preferredChannel,
      acceptsTransactionalNotifications: form.acceptsTransactionalNotifications,
      acceptsMarketingNotifications: form.acceptsMarketingNotifications,
    });
  }

  const customer = detailQuery.data;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <BFKeyboardAwareScrollView contentContainerStyle={styles.content}>
        <Pressable accessibilityLabel="Volver" accessibilityRole="button" onPress={() => navigation.goBack()} style={[styles.back, { borderColor: colors.border }]}>
          <View style={{ transform: [{ rotate: '180deg' }] }}>
            <BFIcon color={colors.text} name="chevron-right" size={20} />
          </View>
          <Text style={[styles.backLabel, { color: colors.text }]}>Volver</Text>
        </Pressable>
        <BFOperationalHeader eyebrow={`Detalle de ${terminology.customerSingular.toLowerCase()}`} notifications={notifications.data} title={customer ? resolveCustomerDisplayName(customer) : `Cargando ${terminology.customerSingular.toLowerCase()}`} />

        {detailQuery.isLoading ? (
          <BFViewState kind="loading" title="Cargando detalle" description="Primero mostramos el resumen y después los datos editables." />
        ) : detailQuery.isError || !customer ? (
          <BFViewState
            actionLabel="Reintentar"
            description={humanizeApiError(detailQuery.error, { fallback: `No pudimos cargar el ${terminology.customerSingular.toLowerCase()}.` })}
            kind="error"
            onAction={() => void detailQuery.refetch()}
            title="Detalle no disponible"
          />
        ) : (
          <>
            <BFCard>
              <Text style={[styles.heroName, { color: colors.text }]}>{resolveCustomerDisplayName(customer)}</Text>
              <Text style={[styles.heroMeta, { color: colors.textMuted }]}>{customer.telefono ?? 'Sin teléfono'} · {customer.email ?? 'Sin email'}</Text>
              {session?.activeSucursalId === null ? (
                <Text style={[styles.contextHint, { color: colors.warning }]}>Vista consolidada de lectura. Elegí una Sucursal para editar.</Text>
              ) : null}
            </BFCard>
            {formError && !editing ? <BFViewState kind="error" title="Falta contexto operativo" description={formError} /> : null}

            <View style={styles.sections}>
              <BFDisclosureSection
                icon="user"
                onPress={() => setExpanded(expanded === 'contact' ? 'notes' : 'contact')}
                state={sectionState('contact')}
                summary={`${customer.telefono ?? 'Sin teléfono'} · ${customer.email ?? 'Sin email'}`}
                title="Contacto"
              >
                <InfoRow label="Nombre" value={resolveCustomerDisplayName(customer)} />
                <InfoRow label="Teléfono" value={customer.telefono ?? 'Sin dato'} />
                <InfoRow label="Email" value={customer.email ?? 'Sin dato'} />
                <BFButton label="Editar contacto" onPress={() => openEditor('contact')} variant="secondary" />
              </BFDisclosureSection>

              <BFDisclosureSection
                icon="bell"
                onPress={() => setExpanded(expanded === 'preferences' ? 'contact' : 'preferences')}
                state={sectionState('preferences')}
                summary={customer.preferredChannel ? `Canal: ${customer.preferredChannel}` : 'Sin canal preferido'}
                title="Preferencias"
              >
                <InfoRow label="Nacimiento" value={customer.fechaNacimiento?.slice(0, 10) ?? 'Sin dato'} />
                <InfoRow label="Canal preferido" value={customer.preferredChannel ?? 'Sin preferencia'} />
                <InfoRow label="Comunicaciones" value={customer.acceptsMarketingNotifications ? 'Operativas y marketing' : 'Sólo operativas'} />
                <BFButton label="Editar preferencias" onPress={() => openEditor('preferences')} variant="secondary" />
              </BFDisclosureSection>

              <BFDisclosureSection
                icon="receipt"
                onPress={() => setExpanded(expanded === 'notes' ? 'contact' : 'notes')}
                state={sectionState('notes')}
                summary={customer.observaciones ?? 'Sin observaciones'}
                title="Observaciones"
              >
                <Text style={[styles.notes, { color: colors.text }]}>{customer.observaciones ?? 'No hay observaciones cargadas.'}</Text>
                <BFButton label="Editar observaciones" onPress={() => openEditor('notes')} variant="secondary" />
              </BFDisclosureSection>
            </View>
          </>
        )}
      </BFKeyboardAwareScrollView>

      <BFBottomSheet
        description="Guardamos sólo al confirmar. Los demás datos permanecen sin cambios."
        onClose={() => { setEditing(null); setFormError(null); saveMutation.reset(); }}
        title={editing === 'contact' ? 'Editar contacto' : editing === 'preferences' ? 'Editar preferencias' : 'Editar observaciones'}
        visible={editing !== null}
      >
        <BFKeyboardAwareScrollView contentContainerStyle={styles.editor}>
          {editing === 'contact' ? (
            <>
              <BFTextInput label="Nombre" value={form.nombre} onChangeText={(value) => setForm((current) => ({ ...current, nombre: value }))} />
              <BFTextInput label="Apellido" value={form.apellido} onChangeText={(value) => setForm((current) => ({ ...current, apellido: value }))} />
              <BFTextInput keyboardType="phone-pad" label="Teléfono" value={form.telefono} onChangeText={(value) => setForm((current) => ({ ...current, telefono: value }))} />
              <BFTextInput autoCapitalize="none" keyboardType="email-address" label="Email" value={form.email} onChangeText={(value) => setForm((current) => ({ ...current, email: value }))} />
            </>
          ) : editing === 'preferences' ? (
            <>
              <BFTextInput label="Fecha de nacimiento" placeholder="AAAA-MM-DD" value={form.fechaNacimiento} onChangeText={(value) => setForm((current) => ({ ...current, fechaNacimiento: value }))} />
              <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>Canal preferido</Text>
              {(['WHATSAPP', 'EMAIL', 'SMS'] as const).map((channel) => (
                <BFSelectionCard key={channel} title={channel} state={form.preferredChannel === channel ? 'selected' : 'idle'} onPress={() => setForm((current) => ({ ...current, preferredChannel: channel }))} />
              ))}
              <ToggleRow label="Notificaciones operativas" value={form.acceptsTransactionalNotifications} onPress={() => setForm((current) => ({ ...current, acceptsTransactionalNotifications: !current.acceptsTransactionalNotifications }))} />
              <ToggleRow label="Comunicaciones de marketing" value={form.acceptsMarketingNotifications} onPress={() => setForm((current) => ({ ...current, acceptsMarketingNotifications: !current.acceptsMarketingNotifications }))} />
            </>
          ) : (
            <BFTextInput label="Observaciones" multiline value={form.observaciones} onChangeText={(value) => setForm((current) => ({ ...current, observaciones: value }))} />
          )}
          {formError ? <Text style={[styles.error, { color: colors.danger }]}>{formError}</Text> : null}
          {saveMutation.isError ? <Text style={[styles.error, { color: colors.danger }]}>{humanizeApiError(saveMutation.error, { fallback: 'No pudimos guardar los cambios.' })}</Text> : null}
          <BFButton label="Guardar cambios" loading={saveMutation.isPending} onPress={submit} />
        </BFKeyboardAwareScrollView>
      </BFBottomSheet>
    </SafeAreaView>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  const { theme } = useBFTheme();
  return <View style={styles.infoRow}><Text style={[styles.fieldLabel, { color: theme.colors.textMuted }]}>{label}</Text><Text style={[styles.infoValue, { color: theme.colors.text }]}>{value}</Text></View>;
}

function ToggleRow({ label, onPress, value }: { label: string; onPress: () => void; value: boolean }) {
  const { theme } = useBFTheme();
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: value }} onPress={onPress} style={[styles.toggle, { borderColor: theme.colors.border }]}>
      <Text style={[styles.infoValue, { color: theme.colors.text }]}>{label}</Text>
      <BFIcon color={value ? theme.colors.primary : theme.colors.textMuted} name={value ? 'check' : 'close'} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { gap: spacing.lg, paddingBottom: spacing.xxl, paddingHorizontal: spacing.md, paddingTop: spacing.md },
  back: { alignItems: 'center', alignSelf: 'flex-start', borderRadius: radii.md, borderWidth: 1, flexDirection: 'row', gap: spacing.xs, minHeight: 44, paddingHorizontal: spacing.sm },
  backLabel: { fontSize: 14, fontWeight: '800' },
  heroName: { fontSize: 24, fontWeight: '900' },
  heroMeta: { fontSize: 14, lineHeight: 20 },
  contextHint: { fontSize: 13, fontWeight: '800', lineHeight: 19 },
  sections: { gap: spacing.sm },
  infoRow: { gap: 3 },
  fieldLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.7, textTransform: 'uppercase' },
  infoValue: { fontSize: 15, fontWeight: '700', lineHeight: 21 },
  notes: { fontSize: 15, lineHeight: 22 },
  editor: { gap: spacing.md, paddingBottom: spacing.lg },
  toggle: { alignItems: 'center', borderRadius: radii.md, borderWidth: 1, flexDirection: 'row', justifyContent: 'space-between', minHeight: 52, paddingHorizontal: spacing.md },
  error: { fontSize: 13, fontWeight: '700', lineHeight: 19 },
});
