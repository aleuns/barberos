import { useQuery } from '@tanstack/react-query';
import { fetchHomeToday } from '../api/homeApi';
import { useAuth } from '../auth/AuthProvider';

export function useHomeToday() {
  const { status, contextSelectionRequired } = useAuth();

  return useQuery({
    queryKey: ['home-today'],
    queryFn: fetchHomeToday,
    enabled: status === 'signed-in' && !contextSelectionRequired,
    staleTime: 30_000,
  });
}