import { useQuery } from '@tanstack/react-query';
import { fetchSummary } from '../api/summaryApi';
import { useAuth } from '../auth/AuthProvider';

export function useSummary() {
  const { contextSelectionRequired, status } = useAuth();

  return useQuery({
    queryKey: ['mobile-summary'],
    queryFn: fetchSummary,
    enabled: status === 'signed-in' && !contextSelectionRequired,
    staleTime: 30_000,
  });
}