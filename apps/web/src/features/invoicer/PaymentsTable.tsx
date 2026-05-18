import type { PaymentEntry } from './types';
import { paymentMethodLabel } from './utils';

type PaymentsTableProps = {
  payments: PaymentEntry[];
  onRemove: (id: string) => void;
  disabled?: boolean;
};

export function PaymentsTable({ payments, onRemove, disabled = false }: PaymentsTableProps) {
  return (
    <div className="overflow-x-auto rounded-[1.5rem] border border-stone-200">
      <table className="min-w-full text-left text-sm">
        <thead className="bg-stone-50 text-stone-600">
          <tr>
            <th className="px-4 py-3 font-medium">Fecha</th>
            <th className="px-4 py-3 font-medium">Medio</th>
            <th className="px-4 py-3 font-medium">Importe</th>
            <th className="px-4 py-3 font-medium">Referencia</th>
            <th className="px-4 py-3 font-medium">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {payments.map((payment) => (
            <tr key={payment.id} className="border-t border-stone-100 text-stone-700">
              <td className="px-4 py-3">{new Date(`${payment.fecha}T00:00:00`).toLocaleDateString()}</td>
              <td className="px-4 py-3">{paymentMethodLabel(payment.medioPago)}</td>
              <td className="px-4 py-3 font-semibold text-ink">$ {payment.monto}</td>
              <td className="px-4 py-3">{payment.referencia || 'Sin referencia'}</td>
              <td className="px-4 py-3">
                <button type="button" disabled={disabled || payment.persisted} className="rounded-full border border-red-200 px-3 py-1 text-xs font-semibold text-red-600 disabled:opacity-50" onClick={() => onRemove(payment.id)}>
                  Quitar
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}