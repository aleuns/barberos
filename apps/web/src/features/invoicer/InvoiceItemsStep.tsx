import type { ReactNode } from 'react';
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
  onCreateProduct?: () => void;
  disabled?: boolean;
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(value);
}

function resetDraftForType(tipoItem: DraftItemState['tipoItem']): Partial<DraftItemState> {
  return {
    tipoItem,
    servicioId: '',
    productoId: '',
    descripcion: '',
    cantidad: 1,
    precioUnitario: 0,
    descuento: 0,
    subtotal: 0,
  };
}

function FieldLabel({ htmlFor, label, helper, children }: { htmlFor: string; label: string; helper?: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="block space-y-2 text-sm text-stone-700">
      <span className="block font-medium text-stone-800">{label}</span>
      {children}
      {helper ? <span className="block text-xs leading-5 text-stone-500">{helper}</span> : null}
    </label>
  );
}

export function InvoiceItemsStep({ draftItem, items, services, products, canUseInventoryProducts, editingIndex, onChangeDraft, onSubmitDraft, onEditItem, onRemoveItem, onCreateProduct, disabled = false }: InvoiceItemsStepProps) {
  const selectedProduct = draftItem.productoId ? products.find((item) => item.id === draftItem.productoId) ?? null : null;
  const subtotalPreview = Math.max(draftItem.cantidad * draftItem.precioUnitario - draftItem.descuento, 0);

  return (
    <div className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm">
      <div>
        <p className="text-sm uppercase tracking-[0.18em] text-copper">Paso 2</p>
        <h2 className="font-display text-3xl text-ink">Items</h2>
        <p className="mt-2 text-sm text-stone-600">Elegí el tipo de ítem, completá cantidades y revisá el subtotal antes de sumarlo a la venta.</p>
      </div>

      <div className="mt-5 rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
        <p className="font-semibold text-ink">{editingIndex !== null ? 'Editar item' : 'Agregar item'}</p>
        <div className="mt-4 grid gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.16em] text-copper">Tipo de ítem</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {([
                { id: 'SERVICIO', label: 'Servicio' },
                { id: 'PRODUCTO', label: 'Producto' },
                { id: 'MANUAL', label: 'Manual' },
              ] as Array<{ id: DraftItemState['tipoItem']; label: string }>).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  disabled={disabled}
                  className={`rounded-2xl border px-4 py-3 text-sm font-semibold transition disabled:opacity-50 ${draftItem.tipoItem === option.id ? 'border-copper bg-copper/10 text-ink' : 'border-stone-200 bg-white text-stone-600'}`}
                  onClick={() => onChangeDraft(resetDraftForType(option.id))}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {draftItem.tipoItem === 'SERVICIO' ? (
            <div className="grid gap-4">
              <FieldLabel htmlFor="invoice-item-service" label="Servicio">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <select
                    id="invoice-item-service"
                    disabled={disabled}
                    className="min-w-0 flex-1 rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100"
                    value={draftItem.servicioId}
                    onChange={(event) => {
                      const service = services.find((item) => item.id === event.target.value);
                      onChangeDraft({ servicioId: event.target.value, descripcion: service?.nombre || '', precioUnitario: service?.precio || 0 });
                    }}
                  >
                    <option value="">Seleccioná un servicio</option>
                    {services.map((service) => <option key={service.id} value={service.id}>{service.nombre} · {formatCurrency(service.precio)}</option>)}
                  </select>
                  <button type="button" disabled className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-400 disabled:opacity-70">
                    + Nuevo
                  </button>
                </div>
              </FieldLabel>

              <FieldLabel htmlFor="invoice-item-service-description" label="Descripción">
                <input
                  id="invoice-item-service-description"
                  disabled={disabled}
                  className="w-full rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100"
                  placeholder="Ej: Coloración premium"
                  value={draftItem.descripcion}
                  onChange={(event) => onChangeDraft({ descripcion: event.target.value })}
                />
              </FieldLabel>
            </div>
          ) : null}

          {draftItem.tipoItem === 'PRODUCTO' ? (
            <div className="grid gap-4">
              <FieldLabel
                htmlFor="invoice-item-product"
                label="Producto"
                helper={canUseInventoryProducts ? 'Elegí un producto vendible del inventario o crealo desde Productos.' : 'Tu plan actual no usa inventario avanzado. Usá Manual para cargar un concepto libre.'}
              >
                <div className="flex flex-col gap-2 sm:flex-row">
                  <select
                    id="invoice-item-product"
                    disabled={disabled || !canUseInventoryProducts}
                    className="min-w-0 flex-1 rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100"
                    value={draftItem.productoId}
                    onChange={(event) => {
                      const product = products.find((item) => item.id === event.target.value);
                      onChangeDraft({ productoId: event.target.value, descripcion: product?.nombre || '', precioUnitario: product?.precioVenta || 0 });
                    }}
                  >
                    <option value="">Seleccioná un producto</option>
                    {products.map((product) => <option key={product.id} value={product.id}>{product.nombre} · Stock {product.stockActual}</option>)}
                  </select>
                  <button
                    type="button"
                    disabled={disabled}
                    className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:opacity-50"
                    onClick={onCreateProduct}
                  >
                    + Nuevo
                  </button>
                </div>
              </FieldLabel>

              <FieldLabel htmlFor="invoice-item-product-description" label="Descripción">
                <input
                  id="invoice-item-product-description"
                  disabled={disabled}
                  className="w-full rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100"
                  placeholder="Ej: Shampoo reparador 500 ml"
                  value={draftItem.descripcion}
                  onChange={(event) => onChangeDraft({ descripcion: event.target.value })}
                />
              </FieldLabel>

              {selectedProduct ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                  Stock disponible: <span className="font-semibold">{selectedProduct.stockActual} unidades</span>
                </div>
              ) : null}
            </div>
          ) : null}

          {draftItem.tipoItem === 'MANUAL' ? (
            <FieldLabel htmlFor="invoice-item-manual-description" label="Concepto / Descripción" helper="Usalo para ventas manuales o ajustes simples sin servicio ni producto asociado.">
              <input
                id="invoice-item-manual-description"
                disabled={disabled}
                className="w-full rounded-2xl border border-stone-300 px-4 py-3 disabled:bg-stone-100"
                placeholder="Ej: Combo promo, adicional, ajuste manual"
                value={draftItem.descripcion}
                onChange={(event) => onChangeDraft({ descripcion: event.target.value })}
              />
            </FieldLabel>
          ) : null}

          <div className="grid gap-4 md:grid-cols-3">
            <FieldLabel htmlFor="invoice-item-quantity" label="Cantidad" helper="Se registra en unidades.">
              <div className="flex items-center overflow-hidden rounded-2xl border border-stone-300 bg-white">
                <input
                  id="invoice-item-quantity"
                  disabled={disabled}
                  type="number"
                  min={1}
                  className="w-full px-4 py-3 disabled:bg-stone-100"
                  value={draftItem.cantidad}
                  onChange={(event) => onChangeDraft({ cantidad: Number(event.target.value) || 1 })}
                />
                <span className="border-l border-stone-200 bg-stone-50 px-4 py-3 text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">unidades</span>
              </div>
            </FieldLabel>

            <FieldLabel htmlFor="invoice-item-unit-price" label="Precio unitario">
              <div className="flex items-center overflow-hidden rounded-2xl border border-stone-300 bg-white">
                <span className="border-r border-stone-200 bg-stone-50 px-4 py-3 text-sm font-semibold text-stone-600">$</span>
                <input
                  id="invoice-item-unit-price"
                  disabled={disabled}
                  type="number"
                  min={0}
                  className="w-full px-4 py-3 disabled:bg-stone-100"
                  value={draftItem.precioUnitario}
                  onChange={(event) => onChangeDraft({ precioUnitario: Number(event.target.value) || 0 })}
                />
              </div>
            </FieldLabel>

            <FieldLabel htmlFor="invoice-item-discount" label="Descuento">
              <div className="flex items-center overflow-hidden rounded-2xl border border-stone-300 bg-white">
                <span className="border-r border-stone-200 bg-stone-50 px-4 py-3 text-sm font-semibold text-stone-600">$</span>
                <input
                  id="invoice-item-discount"
                  disabled={disabled}
                  type="number"
                  min={0}
                  className="w-full px-4 py-3 disabled:bg-stone-100"
                  value={draftItem.descuento}
                  onChange={(event) => onChangeDraft({ descuento: Number(event.target.value) || 0 })}
                />
              </div>
            </FieldLabel>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3">
            <p className="text-xs uppercase tracking-[0.16em] text-copper">Subtotal</p>
            <p className="mt-2 text-lg font-semibold text-ink">{formatCurrency(subtotalPreview)}</p>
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