import { useDeferredValue, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchCustomers } from '../api/customersApi';
import { humanizeApiError } from '../api/humanizeApiError';
import { resolveCustomerDisplayName } from '../api/lookupsApi';
import { useAuth } from '../auth/AuthProvider';
import { useNotificationSummary } from '../hooks/useNotificationSummary';
import { getMobileTerminology } from '../lib/mobileTerminology';
import type { ClientsStackParamList } from '../navigation/types';
import { spacing } from '../theme/tokens';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFOperationalHeader } from '../ui/BFOperationalHeader';
import { BFSelectionCard } from '../ui/BFSelectionCard';
import { BFTextInput } from '../ui/BFTextInput';
import { BFKeyboardAwareScrollView } from '../ui/BFKeyboardAwareScrollView';
import { BFViewState } from '../ui/BFViewState';

type Props = NativeStackScreenProps<ClientsStackParamList, 'Clients'>;

export function ClientsScreen({ navigation }: Props) {
  const { session } = useAuth();
  const { theme } = useBFTheme();
  const notifications = useNotificationSummary();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const terminology = getMobileTerminology(session?.account?.productProfile);
  const customersQuery = useQuery({
    queryKey: ['customers.list', deferredSearch.trim(), session?.activeBarberiaId],
    queryFn: () => fetchCustomers(deferredSearch),
    staleTime: 30_000,
  });

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safeArea, { backgroundColor: theme.colors.background }]}>
      <BFKeyboardAwareScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={customersQuery.isRefetching} onRefresh={() => void customersQuery.refetch()} tintColor={theme.colors.primary} />}
        keyboardShouldPersistTaps="handled"
      >
        <BFOperationalHeader
          eyebrow={terminology.customerPlural}
          notifications={notifications.data}
          title={customersQuery.data ? `${customersQuery.data.length} ${customersQuery.data.length === 1 ? terminology.customerSingular.toLowerCase() : terminology.customerPlural.toLowerCase()}` : 'Buscar y consultar'}
        />
        <BFTextInput
          label={`Buscar ${terminology.customerSingular.toLowerCase()}`}
          onChangeText={setSearch}
          placeholder="Nombre, teléfono o email"
          value={search}
        />
        {customersQuery.isLoading ? (
          <BFViewState kind="loading" title={`Cargando ${terminology.customerPlural.toLowerCase()}`} description="Traemos la lista del contexto activo." />
        ) : customersQuery.isError ? (
          <BFViewState
            actionLabel="Reintentar"
            description={humanizeApiError(customersQuery.error, { fallback: `No pudimos cargar ${terminology.customerPlural.toLowerCase()}.` })}
            kind="error"
            onAction={() => void customersQuery.refetch()}
            title="No pudimos cargar la lista"
          />
        ) : customersQuery.data?.length ? (
          <View style={styles.list}>
            {customersQuery.data.map((customer) => (
              <BFSelectionCard
                key={customer.id}
                icon="user"
                onPress={() => navigation.navigate('CustomerDetail', { customerId: customer.id })}
                subtitle={customer.telefono ?? customer.email ?? customer.sucursal?.nombre ?? 'Sin contacto principal'}
                title={resolveCustomerDisplayName(customer)}
              />
            ))}
          </View>
        ) : (
          <BFViewState
            description={search.trim() ? 'Probá con otro nombre, teléfono o email.' : `Todavía no hay ${terminology.customerPlural.toLowerCase()} activos.`}
            kind="empty"
            title="Sin resultados"
          />
        )}
      </BFKeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { gap: spacing.lg, paddingBottom: spacing.xxl, paddingHorizontal: spacing.md, paddingTop: spacing.md },
  list: { gap: spacing.sm },
});
