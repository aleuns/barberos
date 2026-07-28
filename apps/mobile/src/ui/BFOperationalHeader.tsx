import type { NotificationUnreadCountDto } from '@barberos/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { getMobileTerminology } from '../lib/mobileTerminology';
import { radii, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFBottomSheet } from './BFBottomSheet';
import { BFButton } from './BFButton';
import { BFContextHeader } from './BFContextHeader';
import { BFIcon } from './BFIcon';

type BFOperationalHeaderProps = {
  eyebrow: string;
  title: string;
  notifications?: NotificationUnreadCountDto | null;
};

export function BFOperationalHeader({
  eyebrow,
  notifications,
  title,
}: BFOperationalHeaderProps) {
  const { logout, selectSucursal, session } = useAuth();
  const queryClient = useQueryClient();
  const { theme } = useBFTheme();
  const colors = theme.colors;
  const [contextOpen, setContextOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [pendingContextId, setPendingContextId] = useState<string | null | undefined>(undefined);
  const [contextError, setContextError] = useState<string | null>(null);
  const terminology = getMobileTerminology(session?.account?.productProfile);

  const activeMembership = useMemo(
    () => session?.barberias.find((item) => item.id === session.activeBarberiaId) ?? null,
    [session],
  );
  const activeBranch = useMemo(
    () => session?.sucursales.find((item) => item.id === session.activeSucursalId) ?? null,
    [session],
  );
  const canUseAllBranches = activeMembership?.rol === 'OWNER'
    && (session?.sucursales.length ?? 0) > 1;
  const options = [
    ...(canUseAllBranches
      ? [{ id: null, label: 'Todas las sucursales', selected: session?.activeSucursalId === null }]
      : []),
    ...(session?.sucursales.map((branch) => ({
      id: branch.id,
      label: branch.nombre,
      selected: branch.id === session.activeSucursalId,
    })) ?? []),
  ];
  const contextLabel = session?.activeSucursalId === null
    ? 'Todas las sucursales'
    : activeBranch?.nombre ?? 'Sucursal activa';

  async function changeContext(branchId: string | null) {
    try {
      setContextError(null);
      setPendingContextId(branchId);
      await selectSucursal(branchId);
      await queryClient.invalidateQueries();
      setContextOpen(false);
    } catch (error) {
      setContextError(error instanceof Error ? error.message : 'No pudimos cambiar la Sucursal.');
    } finally {
      setPendingContextId(undefined);
    }
  }

  return (
    <>
      <BFContextHeader
        canChangeContext={options.length > 1}
        contextLabel={contextLabel}
        eyebrow={eyebrow}
        onContextPress={() => setContextOpen(true)}
        onNotificationsPress={() => setNotificationsOpen(true)}
        title={title}
        unreadCount={notifications?.total ?? 0}
      />

      <BFBottomSheet
        description={`${terminology.agendaLabel} y los resúmenes se actualizan al cambiar el contexto.`}
        onClose={() => setContextOpen(false)}
        title="Elegir Sucursal"
        visible={contextOpen}
      >
        {options.map((option) => (
          <Pressable
            key={option.id ?? 'all'}
            accessibilityRole="button"
            disabled={pendingContextId !== undefined}
            onPress={() => void changeContext(option.id)}
            style={[
              styles.option,
              {
                backgroundColor: option.selected ? colors.primarySoft : colors.background,
                borderColor: option.selected ? colors.primary : colors.border,
              },
            ]}
          >
            <View style={styles.optionCopy}>
              <Text numberOfLines={2} style={[styles.optionLabel, { color: colors.text }]}>{option.label}</Text>
              {option.id === null ? (
                <Text style={[styles.optionHelper, { color: colors.textMuted }]}>Vista consolidada de lectura</Text>
              ) : null}
            </View>
            {option.selected || pendingContextId === option.id ? (
              <BFIcon color={colors.primary} name="check" />
            ) : null}
          </Pressable>
        ))}
        {contextError ? <Text style={[styles.error, { color: colors.danger }]}>{contextError}</Text> : null}
      </BFBottomSheet>

      <BFBottomSheet
        description="Resumen operativo del contexto activo."
        onClose={() => setNotificationsOpen(false)}
        title="Notificaciones"
        visible={notificationsOpen}
      >
        <View style={[styles.notificationSummary, { backgroundColor: colors.background }]}>
          <View>
            <Text style={[styles.notificationValue, { color: colors.text }]}>{notifications?.total ?? 0}</Text>
            <Text style={[styles.optionHelper, { color: colors.textMuted }]}>Sin leer</Text>
          </View>
          <View>
            <Text style={[styles.notificationValue, { color: colors.text }]}>{notifications?.byArea.appointmentRequests ?? 0}</Text>
            <Text style={[styles.optionHelper, { color: colors.textMuted }]}>{terminology.bookingRequestPlural}</Text>
          </View>
        </View>
        <BFButton label="Cerrar sesión" onPress={() => void logout()} variant="ghost" />
      </BFBottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  option: {
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
    minHeight: 58,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  optionCopy: {
    flex: 1,
    gap: 2,
  },
  optionLabel: {
    fontSize: 16,
    fontWeight: '800',
  },
  optionHelper: {
    fontSize: 12,
  },
  notificationSummary: {
    borderRadius: radii.md,
    flexDirection: 'row',
    gap: spacing.xxl,
    padding: spacing.lg,
  },
  notificationValue: {
    fontSize: 28,
    fontWeight: '900',
  },
  error: {
    fontSize: 13,
    fontWeight: '700',
  },
});
