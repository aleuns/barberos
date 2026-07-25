import type { BadgeTone } from '@barberos/ui-foundation';
import { StyleSheet, Text, View } from 'react-native';
import { radii, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';

type BFStatusBadgeProps = {
  status: string;
  label?: string;
};

const statusMap: Record<string, { tone: BadgeTone; label: string }> = {
  PENDIENTE: { tone: 'warning', label: 'Pendiente' },
  CONFIRMADO: { tone: 'info', label: 'Confirmado' },
  EN_ATENCION: { tone: 'info', label: 'En atención' },
  ATENDIDO: { tone: 'success', label: 'Atendido' },
  COBRADO: { tone: 'success', label: 'Cobrado' },
  NO_APLICA: { tone: 'neutral', label: 'No aplica' },
  COBRADA: { tone: 'success', label: 'Cobrada' },
  COBRADA_PARCIAL: { tone: 'warning', label: 'Cobro parcial' },
  CANCELADO: { tone: 'danger', label: 'Cancelado' },
  NO_ASISTIO: { tone: 'danger', label: 'No asistió' },
  BLOQUEADO: { tone: 'neutral', label: 'Bloqueado' },
  REJECTED: { tone: 'danger', label: 'Rechazada' },
  APPROVED: { tone: 'success', label: 'Aprobada' },
};

export function BFStatusBadge({ status, label }: BFStatusBadgeProps) {
  const { theme } = useBFTheme();
  const colors = theme.colors;
  const definition = statusMap[status] ?? { tone: 'neutral' as const, label: status };
  const tone = {
    neutral: { background: colors.background, text: colors.textMuted },
    info: { background: colors.infoSoft, text: colors.info },
    success: { background: colors.successSoft, text: colors.success },
    warning: { background: colors.warningSoft, text: colors.warning },
    danger: { background: colors.dangerSoft, text: colors.danger },
  }[definition.tone];

  return (
    <View style={[styles.base, { backgroundColor: tone.background }]}>
      <Text numberOfLines={1} style={[styles.label, { color: tone.text }]}>{label ?? definition.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignSelf: 'flex-start',
    borderRadius: radii.pill,
    maxWidth: 124,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
  },
});
