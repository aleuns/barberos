import { InvoiceItemsTable } from './InvoiceItemsTable';
import type { DraftItemState, Producto, Servicio, VentaItem } from './types';

type InvoiceItemsStepProps = {
  draftItem: DraftItemState;
  items: VentaItem[];
  services: Servicio[];
  products: Producto[];
  canUseInventoryProducts: boolean;
  editingIndex: number | null;
  onChangeDraft: (patch: Partial<DraftItemState>) => void;
  onSubmitDraft: () => void;
  onEditItem: (index: number) => void;
  onRemoveItem: (index: number) => void;
  disabled?: boolean;
};

export function InvoiceItemsStep({ draftItem, items, services, products, canUseInventoryProducts, editingIndex, onChangeDraft, onSubmitDraft, onEditItem, onRemoveItem, disabled = false }: InvoiceItemsStepProps) {
  return (
    <div className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm">
      <div>
        <p className="text-sm uppercase tracking-[0.18em] text-copper">Paso 2</p>
        <h2 className="font-display text-3xl text-ink">Items</h2>
        <p className="mt-2 text-sm text-stone-600">Agregá servicios o productos y controlá el detalle en una sola tabla operativa.</p>
      </div>

      <div className="mt-5 rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
        <p className="font-semibold text-ink">{editingIndex !== null ? 'Editar item' : 'Agregar item'}</p>
        <div className="mt-4 grid gap-3">
          <select disabled={disabled} className="rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100" value={draftItem.tipoItem} onChange={(event) => onChangeDraft({ tipoItem: event.target.value as 'SERVICIO' | 'PRODUCTO', servicioId: '', productoId: '', descripcion: '', precioUnitario: 0, descuento: 0 })}>
            <option value="SERVICIO">Servicio</option>
            <option value="PRODUCTO">Producto</option>
          </select>

          {draftItem.tipoItem === 'SERVICIO' ? (
            <select disabled={disabled} className="rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100" value={draftItem.servicioId} onChange={(event) => {
              const service = services.find((item) => item.id === event.target.value);
              onChangeDraft({ servicioId: event.target.value, descripcion: service?.nombre || '', precioUnitario: service?.precio || 0 });
            }}>
              <option value="">Seleccioná un servicio</option>
              {services.map((service) => <option key={service.id} value={service.id}>{service.nombre} · $ {service.precio}</option>)}
            </select>
          ) : (
            <div className="space-y-2">
              <select disabled={disabled || !canUseInventoryProducts} className="rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100" value={draftItem.productoId} onChange={(event) => {
                const product = products.find((item) => item.id === event.target.value);
                onChangeDraft({ productoId: event.target.value, descripcion: product?.nombre || '', precioUnitario: product?.precioVenta || 0 });
              }}>
                <option value="">{canUseInventoryProducts ? 'Producto de inventario (opcional)' : 'Producto manual sin inventario'}</option>
                {products.map((product) => <option key={product.id} value={product.id}>{product.nombre} · Stock {product.stockActual}</option>)}
              </select>
              <p className="text-xs text-stone-500">
                {canUseInventoryProducts
                  ? 'Podés elegir un producto del inventario o cargar un producto manual de texto.'
                  : 'Tu plan actual no usa inventario avanzado. Cargá el producto como texto manual.'}
              </p>
            </div>
          )}

          <input disabled={disabled} className="rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100" placeholder="Descripción" value={draftItem.descripcion} onChange={(event) => onChangeDraft({ descripcion: event.target.value })} />

          <div className="grid gap-3 md:grid-cols-3">
            <input disabled={disabled} type="number" min={1} className="rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100" placeholder="Cantidad" value={draftItem.cantidad} onChange={(event) => onChangeDraft({ cantidad: Number(event.target.value) || 1 })} />
            <input disabled={disabled} type="number" min={0} className="rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100" placeholder="Precio unitario" value={draftItem.precioUnitario} onChange={(event) => onChangeDraft({ precioUnitario: Number(event.target.value) || 0 })} />
            <input disabled={disabled} type="number" min={0} className="rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100" placeholder="Descuento" value={draftItem.descuento} onChange={(event) => onChangeDraft({ descuento: Number(event.target.value) || 0 })} />
          </div>

          <div className="flex justify-end">
            <button type="button" disabled={disabled} className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white disabled:opacity-50" onClick={onSubmitDraft}>
              {editingIndex !== null ? 'Guardar item' : 'Agregar item'}
            </button>
          </div>
        </div>
      </div>

      <div className="mt-5">
        <p className="mb-3 font-semibold text-ink">Items cargados</p>
        {items.length ? <InvoiceItemsTable items={items} onEdit={onEditItem} onRemove={onRemoveItem} disabled={disabled} /> : <div className="rounded-[1.5rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-8 text-sm text-stone-500">Todavía no agregaste items a la venta.</div>}
      </div>
    </div>
  );
}