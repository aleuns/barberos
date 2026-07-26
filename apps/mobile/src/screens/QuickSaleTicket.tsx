import { getMedioPagoLabel } from '@barberos/shared';
import type { IconName } from '@barberos/ui-foundation';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { manualPaymentOptions } from '../api/salesApi';
import { resolveBarberDisplayName, resolveCustomerDisplayName, resolveServicePriceLabel } from '../api/lookupsApi';
import { radii, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFBottomSheet } from '../ui/BFBottomSheet';
import { BFButton } from '../ui/BFButton';
import { BFCard } from '../ui/BFCard';
import { BFErrorState } from '../ui/BFErrorState';
import { BFIcon } from '../ui/BFIcon';
import { BFInlineNotice } from '../ui/BFInlineNotice';
import { BFLoadingState } from '../ui/BFLoadingState';
import { BFMoneyInput } from '../ui/BFMoneyInput';
import { BFPaymentMethodCard } from '../ui/BFPaymentMethodCard';
import { BFSelectionCard } from '../ui/BFSelectionCard';
import { BFTextInput } from '../ui/BFTextInput';
import type { useQuickSaleDraft } from './useQuickSaleDraft';

type Draft = ReturnType<typeof useQuickSaleDraft>;

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(value);
}

type SlotRowProps = {
  icon: IconName;
  label: string;
  value: string;
  complete: boolean;
  onPress: () => void;
  optional?: boolean;
};

function QuickSaleSlotRow({ complete, icon, label, onPress, optional = false, value }: SlotRowProps) {
  const { theme } = useBFTheme();
  const colors = theme.colors;

  return (
    <Pressable
      accessibilityLabel={`${label}: ${value}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.slot,
        { backgroundColor: colors.background, borderColor: colors.border },
        pressed ? styles.pressed : null,
      ]}
    >
      <View style={[styles.slotIcon, { backgroundColor: complete ? colors.successSoft : colors.warningSoft }]}> 
        <BFIcon color={complete ? colors.success : colors.warning} name={icon} size={20} />
      </View>
      <View style={styles.slotCopy}>
        <Text style={[styles.slotLabel, { color: colors.textMuted }]}>{label}{optional ? ' · opcional' : ''}</Text>
        <Text numberOfLines={1} style={[styles.slotValue, { color: colors.text }]}>{value}</Text>
      </View>
      {complete ? <BFIcon color={colors.success} name="check" size={20} /> : <BFIcon color={colors.textMuted} name="chevron-right" size={20} />}
    </Pressable>
  );
}

export function QuickSaleTicketCard({ draft }: { draft: Draft }) {
  const { theme } = useBFTheme();
  const colors = theme.colors;
  const amount = Number.isInteger(draft.effectiveAmount) && draft.effectiveAmount > 0 ? draft.effectiveAmount : draft.previewTotal;
  const status = !draft.activeSucursal
    ? 'Elegí una Sucursal para operar'
    : draft.ticketReady
      ? 'Listo para cobrar'
      : `Falta: ${draft.missingSlots.join(' · ')}`;

  return (
    <BFCard>
      <View style={styles.ticketHeader}>
        <View style={styles.ticketCopy}>
          <Text style={[styles.ticketEyebrow, { color: colors.textMuted }]}>TOTAL DEL TICKET</Text>
          <Text style={[styles.total, { color: colors.text }]}>{formatCurrency(amount)}</Text>
          <Text style={[styles.ticketMeta, { color: draft.ticketReady ? colors.success : colors.warning }]}>{status}</Text>
        </View>
        <View style={[styles.ticketCount, { backgroundColor: colors.primarySoft }]}> 
          <Text style={[styles.ticketCountValue, { color: colors.primary }]}>{draft.selectedService ? '1' : '0'}</Text>
          <Text style={[styles.ticketCountLabel, { color: colors.textMuted }]}>ítem</Text>
        </View>
      </View>

      <View style={styles.slots}>
        <QuickSaleSlotRow
          complete={Boolean(draft.selectedCustomer)}
          icon="user"
          label="Cliente"
          onPress={() => draft.setActiveSheet('customer')}
          value={draft.selectedCustomer ? resolveCustomerDisplayName(draft.selectedCustomer) : 'Elegir cliente'}
        />
        <QuickSaleSlotRow
          complete={Boolean(draft.selectedService)}
          icon="receipt"
          label="Servicio"
          onPress={() => draft.setActiveSheet('service')}
          value={draft.selectedService ? `${draft.selectedService.nombre} · ${resolveServicePriceLabel(draft.selectedService)}` : 'Elegir servicio'}
        />
        <QuickSaleSlotRow
          complete={Boolean(draft.selectedBarber) && draft.selectedBarberSupportsService}
          icon="user"
          label="Profesional"
          onPress={() => draft.setActiveSheet('professional')}
          value={draft.selectedBarber ? resolveBarberDisplayName(draft.selectedBarber) : 'Elegir profesional'}
        />
        <QuickSaleSlotRow
          complete={Boolean(draft.selectedPayment)}
          icon="receipt"
          label="Medio de pago"
          onPress={() => draft.setActiveSheet('payment')}
          value={draft.selectedPayment?.label ?? 'Elegir medio'}
        />
        <QuickSaleSlotRow
          complete={Number.isInteger(draft.effectiveAmount) && draft.effectiveAmount > 0}
          icon="receipt"
          label="Monto"
          onPress={() => draft.setActiveSheet('payment')}
          value={amount > 0 ? formatCurrency(amount) : 'Definir monto'}
        />
        {draft.selectedPayment?.referencePlaceholder ? (
          <QuickSaleSlotRow
            complete={true}
            icon="receipt"
            label="Referencia"
            onPress={() => draft.setActiveSheet('payment')}
            optional
            value={draft.referenceText.trim() || 'Sin referencia'}
          />
        ) : null}
      </View>
    </BFCard>
  );
}

export function QuickSaleSheets({ draft }: { draft: Draft }) {
  return (
    <>
      <BFBottomSheet
        description="Buscá por nombre, teléfono o email."
        onClose={() => draft.setActiveSheet(null)}
        title="Elegir cliente"
        visible={draft.activeSheet === 'customer'}
      >
        <ScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
          <BFTextInput
            autoCapitalize="none"
            label="Buscar cliente"
            onChangeText={draft.setCustomerSearch}
            placeholder="Escribí al menos 2 caracteres"
            value={draft.customerSearch}
          />
          {draft.canCreateCustomer ? (
            <BFButton
              disabled={!draft.activeSucursal}
              label="Crear cliente rápido"
              onPress={() => {
                draft.setCustomerError(null);
                draft.setActiveSheet('quick-customer');
              }}
              variant="secondary"
            />
          ) : null}
          {!draft.activeSucursal ? <BFInlineNotice tone="warning" description="Elegí una Sucursal concreta para crear clientes." /> : null}
          {draft.deferredCustomerSearch.length < 2 ? (
            <BFInlineNotice description="La búsqueda se activa al escribir 2 caracteres." />
          ) : draft.customerQuery.isLoading ? (
            <BFLoadingState title="Buscando clientes" description="Consultamos los clientes del contexto activo." />
          ) : draft.customerQuery.isError ? (
            <BFErrorState title="No pudimos buscar" description="Reintentá la búsqueda de clientes." actionLabel="Reintentar" onAction={() => void draft.customerQuery.refetch()} />
          ) : draft.customerQuery.data?.length ? (
            draft.customerQuery.data.slice(0, 8).map((customer) => (
              <BFSelectionCard
                key={customer.id}
                icon="user"
                onPress={() => draft.chooseCustomer(customer)}
                state={draft.selectedCustomer?.id === customer.id ? 'selected' : 'idle'}
                subtitle={customer.telefono ?? customer.email ?? customer.sucursal?.nombre ?? 'Cliente activo'}
                title={resolveCustomerDisplayName(customer)}
              />
            ))
          ) : (
            <BFInlineNotice tone="warning" description="No encontramos clientes con esa búsqueda." />
          )}
        </ScrollView>
      </BFBottomSheet>

      <BFBottomSheet
        description="Datos mínimos para asociar la venta."
        onClose={() => draft.setActiveSheet(null)}
        title="Crear cliente"
        visible={draft.activeSheet === 'quick-customer'}
      >
        <ScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
          {draft.customerError ? <BFErrorState title="No pudimos crear el cliente" description={draft.customerError} /> : null}
          <BFTextInput label="Nombre" value={draft.quickCustomerForm.nombre} onChangeText={(value) => draft.setQuickCustomerForm((current) => ({ ...current, nombre: value }))} />
          <BFTextInput label="Apellido" value={draft.quickCustomerForm.apellido} onChangeText={(value) => draft.setQuickCustomerForm((current) => ({ ...current, apellido: value }))} />
          <BFTextInput keyboardType="phone-pad" label="Teléfono" value={draft.quickCustomerForm.telefono} onChangeText={(value) => draft.setQuickCustomerForm((current) => ({ ...current, telefono: value }))} />
          <BFTextInput autoCapitalize="none" keyboardType="email-address" label="Email" value={draft.quickCustomerForm.email} onChangeText={(value) => draft.setQuickCustomerForm((current) => ({ ...current, email: value }))} />
          <BFTextInput label="Observación" multiline value={draft.quickCustomerForm.observaciones} onChangeText={(value) => draft.setQuickCustomerForm((current) => ({ ...current, observaciones: value }))} />
          <BFButton label="Guardar cliente" loading={draft.createCustomerMutation.isPending} onPress={() => void draft.submitQuickCustomer()} />
          <BFButton label="Volver a buscar" onPress={() => draft.setActiveSheet('customer')} variant="ghost" />
        </ScrollView>
      </BFBottomSheet>

      <BFBottomSheet
        description="V1 admite un servicio por ticket."
        onClose={() => draft.setActiveSheet(null)}
        title="Elegir servicio"
        visible={draft.activeSheet === 'service'}
      >
        <ScrollView contentContainerStyle={styles.sheetContent}>
          {draft.servicesQuery.data?.map((service) => (
            <BFSelectionCard
              key={service.id}
              icon="receipt"
              onPress={() => draft.chooseService(service)}
              state={draft.selectedService?.id === service.id ? 'selected' : 'idle'}
              subtitle={`${service.categoria} · ${resolveServicePriceLabel(service)}`}
              title={service.nombre}
            />
          ))}
        </ScrollView>
      </BFBottomSheet>

      <BFBottomSheet
        description={draft.selectedService ? `Compatibles con ${draft.selectedService.nombre}.` : 'Elegí quién realiza el servicio.'}
        onClose={() => draft.setActiveSheet(null)}
        title="Elegir profesional"
        visible={draft.activeSheet === 'professional'}
      >
        <ScrollView contentContainerStyle={styles.sheetContent}>
          {!draft.selectedService ? <BFInlineNotice tone="warning" description="Podés elegir profesional ahora y confirmar compatibilidad al seleccionar el servicio." /> : null}
          {draft.barbersQuery.data?.map((barber) => {
            const incompatible = Boolean(draft.selectedService && barber.serviceIds?.length && !barber.serviceIds.includes(draft.selectedService.id));
            return (
              <BFSelectionCard
                key={barber.id}
                icon="user"
                onPress={() => draft.chooseBarber(barber)}
                state={incompatible ? 'disabled' : draft.selectedBarber?.id === barber.id ? 'selected' : 'idle'}
                subtitle={incompatible ? 'No realiza el servicio elegido' : barber.publicRole ?? barber.email ?? 'Profesional activo'}
                title={resolveBarberDisplayName(barber)}
              />
            );
          })}
        </ScrollView>
      </BFBottomSheet>

      <BFBottomSheet
        description="Elegí cómo se cobra y ajustá el importe si hace falta."
        onClose={() => draft.setActiveSheet(null)}
        title="Pago"
        visible={draft.activeSheet === 'payment'}
      >
        <ScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
          {manualPaymentOptions.map((option) => (
            <BFPaymentMethodCard
              key={option.id}
              hint={getMedioPagoLabel(option.medioPago)}
              label={option.label}
              onPress={() => draft.choosePayment(option.id)}
              selected={draft.selectedPayment?.id === option.id}
            />
          ))}
          <BFMoneyInput
            helper={draft.previewTotal ? `Total sugerido: ${formatCurrency(draft.previewTotal)}.` : 'Elegí un servicio para sugerir el total.'}
            label="Monto"
            onChangeText={draft.setAmountText}
            placeholder={draft.previewTotal ? String(draft.previewTotal) : '0'}
            value={draft.amountText}
          />
          {draft.selectedPayment?.referencePlaceholder ? (
            <BFTextInput
              autoCapitalize="none"
              label="Referencia opcional"
              onChangeText={draft.setReferenceText}
              placeholder={draft.selectedPayment.referencePlaceholder}
              value={draft.referenceText}
            />
          ) : null}
          {draft.selectedPayment?.medioPago === 'CUENTA_CORRIENTE' ? (
            <BFInlineNotice tone="info" description="Cuenta corriente no genera movimiento inmediato de caja." />
          ) : null}
          <BFButton label="Aplicar pago" onPress={() => draft.setActiveSheet(null)} />
        </ScrollView>
      </BFBottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  ticketHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
  },
  ticketCopy: {
    flex: 1,
    gap: spacing.xs,
  },
  ticketEyebrow: {
    fontSize: 12,
    fontWeight: '800',
  },
  total: {
    fontSize: 38,
    fontWeight: '900',
  },
  ticketMeta: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
  },
  ticketCount: {
    alignItems: 'center',
    borderRadius: radii.md,
    minWidth: 58,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  ticketCountValue: {
    fontSize: 20,
    fontWeight: '900',
  },
  ticketCountLabel: {
    fontSize: 12,
  },
  slots: {
    gap: spacing.xs,
  },
  slot: {
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    minHeight: 62,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  slotIcon: {
    alignItems: 'center',
    borderRadius: radii.sm,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  slotCopy: {
    flex: 1,
    gap: 2,
  },
  slotLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  slotValue: {
    fontSize: 15,
    fontWeight: '800',
  },
  sheetContent: {
    gap: spacing.sm,
    paddingBottom: spacing.lg,
  },
  pressed: {
    opacity: 0.72,
  },
});
