import { resolveAuthenticatedBarberByAccess } from '../services/barber-access';

export async function resolveAuthenticatedBarber(input: {
  barberiaId: string;
  userId: string;
}) {
  return resolveAuthenticatedBarberByAccess(input);
}