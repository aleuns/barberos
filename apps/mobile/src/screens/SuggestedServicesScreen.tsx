import { useMemo, useReducer } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { humanizeApiError } from '../api/humanizeApiError';
import { useAuth } from '../auth/AuthProvider';
import { getSuggestedServicesCopy } from '../auth/suggestedServices';
import {
  initialSuggestedServicesFlowState,
  suggestedServicesFlowReducer,
} from '../auth/suggestedServicesFlow';
import { spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFButton } from '../ui/BFButton';
import { BFCard } from '../ui/BFCard';
import { BFInlineNotice } from '../ui/BFInlineNotice';
import { BFScreen } from '../ui/BFScreen';

export function SuggestedServicesScreen() {
  const { applySuggestedServices, session, skipSuggestedServices, suggestedServicesPreset } = useAuth();
  const { theme } = useBFTheme();
  const [flow, dispatch] = useReducer(suggestedServicesFlowReducer, initialSuggestedServicesFlowState);
  const submitting = flow.status === 'submitting';
  const copy = session ? getSuggestedServicesCopy(session) : null;
  const categories = useMemo(() => {
    const grouped = new Map<string, NonNullable<typeof suggestedServicesPreset>['services']>();
    for (const service of suggestedServicesPreset?.services ?? []) {
      const category = service.category ?? copy?.fallbackCategory ?? 'Servicios';
      grouped.set(category, [...(grouped.get(category) ?? []), service]);
    }
    return [...grouped.entries()];
  }, [copy?.fallbackCategory, suggestedServicesPreset]);

  async function apply() {
    try {
      dispatch({ type: 'APPLY' });
      await applySuggestedServices();
      dispatch({ type: 'APPLY_SUCCEEDED' });
    } catch (applyError) {
      dispatch({
        type: 'APPLY_FAILED',
        error: humanizeApiError(applyError, { fallback: `No pudimos agregar ${copy?.fallbackCategory.toLocaleLowerCase('es-AR') ?? 'las sugerencias'}.` }),
      });
    }
  }

  async function skip() {
    await skipSuggestedServices();
    dispatch({ type: 'SKIP' });
  }

  if (!session || !suggestedServicesPreset || !copy) {
    return null;
  }

  return (
    <BFScreen>
      <View style={styles.header}>
        <Text style={[styles.eyebrow, { color: theme.colors.primary }]}>ÚLTIMO PASO</Text>
        <Text style={[styles.title, { color: theme.colors.text }]}>{copy.title}</Text>
        <Text style={[styles.subtitle, { color: theme.colors.textMuted }]}>{copy.subtitle}</Text>
      </View>

      {flow.error ? (
        <BFInlineNotice
          description="Podés reintentar o continuar sin agregar sugerencias. Tu cuenta sigue operativa."
          title={flow.error}
          tone="danger"
        />
      ) : null}

      <View style={styles.categories}>
        {categories.map(([category, services]) => (
          <View key={category} style={styles.category}>
            <Text style={[styles.categoryTitle, { color: theme.colors.textMuted }]}>{category}</Text>
            <BFCard>
              {services.map((service, index) => (
                <View
                  key={service.key}
                  style={[
                    styles.serviceRow,
                    index > 0 ? { borderTopColor: theme.colors.border, borderTopWidth: 1 } : null,
                  ]}
                >
                  <Text style={[styles.serviceName, { color: theme.colors.text }]}>{service.name}</Text>
                  <Text style={[styles.serviceMeta, { color: theme.colors.textMuted }]}>
                    {service.durationMinutes} min · Sin precio
                  </Text>
                </View>
              ))}
            </BFCard>
          </View>
        ))}
      </View>

      <View style={styles.actions}>
        <BFButton label={copy.applyLabel} loading={submitting} onPress={() => void apply()} />
        <BFButton disabled={submitting} label="Omitir por ahora" onPress={() => void skip()} variant="ghost" />
      </View>
    </BFScreen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.sm },
  eyebrow: { fontSize: 12, fontWeight: '800' },
  title: { fontSize: 30, fontWeight: '800' },
  subtitle: { fontSize: 16, lineHeight: 23 },
  categories: { gap: spacing.lg },
  category: { gap: spacing.sm },
  categoryTitle: { fontSize: 13, fontWeight: '800', textTransform: 'uppercase' },
  serviceRow: { gap: spacing.xs, paddingVertical: spacing.sm },
  serviceName: { fontSize: 16, fontWeight: '800' },
  serviceMeta: { fontSize: 13 },
  actions: { gap: spacing.sm, paddingBottom: spacing.md },
});