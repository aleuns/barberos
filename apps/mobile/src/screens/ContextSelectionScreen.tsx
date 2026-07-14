import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { BFButton } from '../ui/BFButton';
import { BFCard } from '../ui/BFCard';
import { BFChip } from '../ui/BFChip';
import { BFHeader } from '../ui/BFHeader';
import { BFScreen } from '../ui/BFScreen';
import { colors, radii, spacing } from '../theme/tokens';

export function ContextSelectionScreen() {
  const {
    session,
    selectBarberia,
    selectSucursal,
    confirmContextSelection,
  } = useAuth();
  const [busy, setBusy] = useState<'barberia' | 'sucursal' | null>(null);

  const selectedBarberiaId = session?.activeBarberiaId ?? null;
  const selectedSucursalId = session?.activeSucursalId ?? null;

  const selectedBarberia = useMemo(
    () => session?.barberias.find((item) => item.id === selectedBarberiaId) ?? null,
    [selectedBarberiaId, session?.barberias],
  );

  async function handleSelectBarberia(barberiaId: string) {
    if (barberiaId === selectedBarberiaId) {
      return;
    }

    try {
      setBusy('barberia');
      await selectBarberia(barberiaId);
    } finally {
      setBusy(null);
    }
  }

  async function handleSelectSucursal(sucursalId: string) {
    if (sucursalId === selectedSucursalId) {
      return;
    }

    try {
      setBusy('sucursal');
      await selectSucursal(sucursalId);
    } finally {
      setBusy(null);
    }
  }

  return (
    <BFScreen>
      <BFHeader
        eyebrow="Contexto operativo"
        title="Elegí dónde operar"
        subtitle="Este slice deja listo el cambio de barbería y sucursal usando los endpoints reales del backend." 
      />

      <BFCard>
        <Text style={styles.sectionTitle}>Barbería activa</Text>
        <View style={styles.options}>
          {session?.barberias.map((item) => (
            <Pressable
              key={item.id}
              disabled={busy !== null}
              onPress={() => void handleSelectBarberia(item.id)}
              style={[styles.option, item.id === selectedBarberiaId ? styles.optionSelected : null]}
            >
              <Text style={[styles.optionTitle, item.id === selectedBarberiaId ? styles.optionTitleSelected : null]}>{item.nombre}</Text>
              <BFChip label={String(item.rol)} tone={item.id === selectedBarberiaId ? 'accent' : 'muted'} />
            </Pressable>
          ))}
        </View>
      </BFCard>

      <BFCard>
        <Text style={styles.sectionTitle}>Sucursal activa</Text>
        <Text style={styles.sectionHint}>
          {selectedBarberia ? `Contexto actual: ${selectedBarberia.nombre}` : 'Seleccioná primero una barbería.'}
        </Text>
        <View style={styles.options}>
          {session?.sucursales.map((item) => (
            <Pressable
              key={item.id}
              disabled={busy !== null}
              onPress={() => void handleSelectSucursal(item.id)}
              style={[styles.option, item.id === selectedSucursalId ? styles.optionSelected : null]}
            >
              <Text style={[styles.optionTitle, item.id === selectedSucursalId ? styles.optionTitleSelected : null]}>{item.nombre}</Text>
            </Pressable>
          ))}
        </View>
        {busy ? <ActivityIndicator color={colors.ink} style={styles.spinner} /> : null}
      </BFCard>

      <BFButton label="Continuar a Home Hoy" onPress={confirmContextSelection} />
    </BFScreen>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '800',
  },
  sectionHint: {
    color: colors.muted,
    fontSize: 14,
  },
  options: {
    gap: spacing.sm,
  },
  option: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: spacing.md,
    gap: spacing.sm,
  },
  optionSelected: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  optionTitle: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '700',
  },
  optionTitleSelected: {
    color: colors.ink,
  },
  spinner: {
    marginTop: spacing.sm,
  },
});