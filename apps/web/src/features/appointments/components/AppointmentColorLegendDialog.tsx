import { appointmentLegendItems } from '../utils/appointmentStatusStyles';

type AppointmentColorLegendDialogProps = {
  open: boolean;
  onClose: () => void;
};

export function AppointmentColorLegendDialog({ open, onClose }: AppointmentColorLegendDialogProps) {
  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl rounded-[2rem] bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm uppercase tracking-[0.18em] text-copper">Referencias</p>
            <h2 className="font-display text-3xl text-ink">Colores de la agenda</h2>
          </div>
          <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={onClose}>
            Cerrar
          </button>
        </div>
        <div className="mt-6 grid gap-3 md:grid-cols-2">
          {appointmentLegendItems.map((item) => (
            <div key={item.key} className={`rounded-[1.5rem] border px-4 py-4 ${item.cardClassName}`}>
              <div className="flex items-center gap-3">
                <span className={`h-3 w-3 rounded-full ${item.dotClassName}`} />
                <p className="font-semibold">{item.label}</p>
              </div>
              <p className="mt-2 text-sm opacity-85">{item.description}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}