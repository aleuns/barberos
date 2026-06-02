export type Cliente = {
  id: string;
  nombre: string;
  apellido: string;
  saldoCuentaCorriente?: number;
};

export type Barbero = {
  id: string;
  nombre: string;
  apellido: string;
};

export type Servicio = {
  id: string;
  nombre: string;
  precio: number;
};

export type Producto = {
  id: string;
  nombre: string;
  precioVenta: number;
  stockActual: number;
  permiteVenta: boolean;
};

export type VentaItem = {
  id?: string;
  tipoItem: string;
  servicioId?: string | null;
  productoId?: string | null;
  barberoId?: string | null;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  descuento: number;
  subtotal: number;
};

export type VentaCobro = {
  id: string;
  fecha: string;
  medioPago: string;
  monto: number;
};

export type Venta = {
  id: string;
  sucursalId?: string;
  clienteId?: string | null;
  turnoId?: string | null;
  barberoId?: string | null;
  fecha: string;
  estado: string;
  subtotal: number;
  descuentoTotal: number;
  total: number;
  saldoPendiente: number;
  observacion?: string | null;
  items: VentaItem[];
  cobros: VentaCobro[];
  cliente?: Cliente | null;
  barbero?: Barbero | null;
  turno?: {
    id: string;
    fecha?: string;
    horaInicio?: string | null;
    horaFin?: string | null;
    cliente?: Cliente | null;
    barbero?: Barbero | null;
    servicio?: Servicio | null;
  } | null;
};

export type TurnoDraftSummary = {
  id: string;
  fecha: string;
  horaInicio?: string | null;
  horaFin?: string | null;
  clienteNombre?: string | null;
  barberoNombre?: string | null;
  servicioNombre?: string | null;
};

export type VentaFormState = {
  id: string;
  clienteId: string;
  turnoId: string;
  barberoId: string;
  fecha: string;
  observacion: string;
};

export type DraftItemState = {
  tipoItem: 'SERVICIO' | 'PRODUCTO' | 'MANUAL';
  servicioId: string;
  productoId: string;
  barberoId: string;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  descuento: number;
  subtotal: number;
};

export type PaymentEntry = {
  id: string;
  fecha: string;
  medioPago: string;
  monto: number;
  referencia: string;
  persisted?: boolean;
};

export type PaymentDraftState = {
  fecha: string;
  medioPago: string;
  monto: string;
  referencia: string;
};

export type InvoiceStep = 'header' | 'items' | 'payments';