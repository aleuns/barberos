import { BarberAvatar } from '../../barbers/components/BarberAvatar';
import type { BarberRecord } from '../hooks/useAppointmentsBoard';

type BarberColumnHeaderProps = {
  barbero: BarberRecord;
};

export function BarberColumnHeader({ barbero }: BarberColumnHeaderProps) {
  return (
    <div className="flex min-h-24 items-center gap-3 border-l border-stone-200 bg-white px-4 py-4">
      <BarberAvatar nombre={barbero.nombre} apellido={barbero.apellido} fotoUrl={barbero.fotoUrl} />
      <div className="min-w-0">
        <p className="font-semibold text-ink">{barbero.nombre} {barbero.apellido}</p>
        <p className="text-xs text-stone-500">{barbero.telefono}</p>
      </div>
    </div>
  );
}