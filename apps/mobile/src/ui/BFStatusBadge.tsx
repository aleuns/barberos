import { StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing } from '../theme/tokens';

type BFStatusBadgeProps = {
  status: string;
  label?: string;
};

const statusToneMap: Record<string, { backgroundColor: string; color: string; label: string }> = {
  PENDIENTE: { backgroundColor: colors.warningSoft, color: colors.warning, label: 'Pendiente' },
  CONFIRMADO: { backgroundColor: colors.infoSoft, color: colors.info, label: 'Confirmado' },
  EN_ATENCION: { backgroundColor: colors.infoSoft, color: colors.info, label: 'En atención' },
  ATENDIDO: { backgroundColor: colors.successSoft, color: colors.success, label: 'Atendido' },
  COBRADO: { backgroundColor: colors.successSoft, color: colors.success, label: 'Cobrado' },
  NO_APLICA: { backgroundColor: colors.surface, color: colors.muted, label: 'No aplica' },
  COBRADA: { backgroundColor: colors.successSoft, color: colors.success, label: 'Cobrada' },
  COBRADA_PARCIAL: { backgroundColor: colors.warningSoft, color: colors.warning, label: 'Cobro parcial' },
  CANCELADO: { backgroundColor: colors.dangerSoft, color: colors.danger, label: 'Cancelado' },
  NO_ASISTIO: { backgroundColor: colors.dangerSoft, color: colors.danger, label: 'No asistió' },
  BLOQUEADO: { backgroundColor: colors.surface, color: colors.ink, label: 'Bloqueado' },
  REJECTED: { backgroundColor: colors.dangerSoft, color: colors.danger, label: 'Rechazada' },
  APPROVED: { backgroundColor: colors.successSoft, color: colors.success, label: 'Aprobada' },
};

export function BFStatusBadge({ status, label }: BFStatusBadgeProps) {
  const tone = statusToneMap[status] ?? {
    backgroundColor: colors.surface,
    color: colors.ink,
    label: status,
  };

  return (
    <View style={[styles.base, { backgroundColor: tone.backgroundColor }]}> 
      <Text style={[styles.label, { color: tone.color }]}>{label ?? tone.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignSelf: 'flex-start',
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  label: {
    fontSize: 12,
    fontWeight: '800',
  },
});