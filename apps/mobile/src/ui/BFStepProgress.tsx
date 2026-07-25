import type { GuidedFlowStep } from '@barberos/ui-foundation';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { radii, spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFIcon } from './BFIcon';

type BFStepProgressProps = {
  steps: readonly GuidedFlowStep[];
};

export function BFStepProgress({ steps }: BFStepProgressProps) {
  const { theme } = useBFTheme();
  const colors = theme.colors;

  return (
    <ScrollView
      accessibilityLabel="Progreso del flujo"
      horizontal
      contentContainerStyle={styles.content}
      showsHorizontalScrollIndicator={false}
    >
      {steps.map((step, index) => {
        const completed = step.status === 'completed';
        const current = step.status === 'current';

        return (
          <View key={step.id} style={styles.itemRow}>
            {index > 0 ? (
              <View style={[styles.connector, { backgroundColor: completed || current ? colors.primary : colors.border }]} />
            ) : null}
            <View style={styles.item}>
              <View
                style={[
                  styles.marker,
                  {
                    backgroundColor: completed || current ? colors.primary : colors.surfaceStrong,
                    borderColor: completed || current ? colors.primary : colors.border,
                  },
                ]}
              >
                {completed ? (
                  <BFIcon color={colors.onPrimary} name="check" size={15} />
                ) : (
                  <Text style={[styles.index, { color: current ? colors.onPrimary : colors.textMuted }]}>
                    {index + 1}
                  </Text>
                )}
              </View>
              <Text
                numberOfLines={1}
                style={[styles.label, { color: current ? colors.text : colors.textMuted }]}
              >
                {step.label}
              </Text>
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    alignItems: 'flex-start',
    paddingHorizontal: spacing.xs,
  },
  itemRow: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  connector: {
    height: 2,
    marginBottom: 20,
    width: 24,
  },
  item: {
    alignItems: 'center',
    gap: 4,
    width: 72,
  },
  marker: {
    alignItems: 'center',
    borderRadius: radii.pill,
    borderWidth: 1,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  index: {
    fontSize: 12,
    fontWeight: '900',
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    maxWidth: 72,
  },
});
