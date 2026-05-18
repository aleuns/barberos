import type { VentaItem } from './types';

type InvoiceItemsTableProps = {
  items: VentaItem[];
  onEdit: (index: number) => void;
  onRemove: (index: number) => void;
  disabled?: boolean;
};

export function InvoiceItemsTable({ items, onEdit, onRemove, disabled = false }: InvoiceItemsTableProps) {
  return (
    <div className="overflow-x-auto rounded-[1.5rem] border border-stone-200">
      <table className="min-w-full text-left text-sm">
        <thead className="bg-stone-50 text-stone-600">
          <tr>
            <th className="px-4 py-3 font-medium">Item</th>
            <th className="px-4 py-3 font-medium">Tipo</th>
            <th className="px-4 py-3 font-medium">Cantidad</th>
            <th className="px-4 py-3 font-medium">Precio unitario</th>
            <th className="px-4 py-3 font-medium">Subtotal</th>
            <th className="px-4 py-3 font-medium">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={`${item.descripcion}-${index}`} className="border-t border-stone-100 align-top text-stone-700">
              <td className="px-4 py-3">
                <p className="font-medium text-ink">{item.descripcion}</p>
                {item.descuento ? <p className="mt-1 text-xs text-stone-500">Descuento: $ {item.descuento}</p> : null}
              </td>
              <td className="px-4 py-3">{item.tipoItem}</td>
              <td className="px-4 py-3">{item.cantidad}</td>
              <td className="px-4 py-3">$ {item.precioUnitario}</td>
              <td className="px-4 py-3 font-semibold text-ink">$ {item.subtotal}</td>
              <td className="px-4 py-3">
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={disabled} className="rounded-full border border-stone-300 px-3 py-1 text-xs font-semibold text-stone-700 disabled:opacity-50" onClick={() => onEdit(index)}>
                    Editar
                  </button>
                  <button type="button" disabled={disabled} className="rounded-full border border-red-200 px-3 py-1 text-xs font-semibold text-red-600 disabled:opacity-50" onClick={() => onRemove(index)}>
                    Quitar
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}