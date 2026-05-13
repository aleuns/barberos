import { z } from 'zod';

export const userRoleSchema = z.enum(['OWNER', 'ADMIN', 'BARBERO', 'CAJERO', 'LECTOR']);
export const turnoEstadoSchema = z.enum(['PENDIENTE', 'CONFIRMADO', 'ATENDIDO', 'CANCELADO', 'NO_ASISTIO']);
export const ventaEstadoSchema = z.enum(['CONFIRMADA', 'PENDIENTE', 'ANULADA']);
export const movimientoTipoSchema = z.enum(['INGRESO', 'EGRESO']);
export const movimientoCategoriaSchema = z.enum([
  'SERVICIO',
  'PRODUCTO',
  'SUELDO',
  'ALQUILER',
  'INSUMOS',
  'COMISION',
  'RETIRO',
  'OTRO',
]);
export const medioPagoSchema = z.enum([
  'EFECTIVO',
  'TRANSFERENCIA',
  'TARJETA_DEBITO',
  'TARJETA_CREDITO',
  'MERCADO_PAGO',
  'OTRO',
]);

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export const registerSchema = z.object({
  nombre: z.string().min(2),
  apellido: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
});

export const createBarberiaSchema = z.object({
  nombre: z.string().min(2),
  razonSocial: z.string().optional(),
  cuit: z.string().optional(),
  telefono: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  direccion: z.string().optional(),
  ciudad: z.string().optional(),
  provincia: z.string().optional(),
  pais: z.string().min(2).default('Argentina'),
});

const optionalNullableString = z.string().optional().nullable();

export const clienteSchema = z.object({
  nombre: z.string().min(2),
  apellido: z.string().min(2),
  telefono: z.string().min(6),
  email: z.string().email().optional().or(z.literal('')),
  fechaNacimiento: optionalNullableString,
  observaciones: optionalNullableString,
});

export const barberoSchema = z.object({
  nombre: z.string().min(2),
  apellido: z.string().min(2),
  telefono: z.string().min(6),
  email: z.string().email().optional().or(z.literal('')),
  colorCalendario: z.string().default('#a95d2d'),
  porcentajeComision: z.number().min(0).max(100).default(0),
  observaciones: optionalNullableString,
});

export const servicioSchema = z.object({
  nombre: z.string().min(2),
  categoria: z.string().min(2),
  duracionMinutos: z.number().int().positive(),
  precio: z.number().int().nonnegative(),
  descripcion: optionalNullableString,
});

export const productoSchema = z.object({
  nombre: z.string().min(2),
  categoria: z.string().min(2),
  precioVenta: z.number().int().nonnegative(),
  costo: z.number().int().nonnegative(),
  stockActual: z.number().int().nonnegative(),
  stockMinimo: z.number().int().nonnegative(),
  observaciones: optionalNullableString,
});

const turnoBaseSchema = z.object({
    clienteId: z.string().cuid(),
    barberoId: z.string().cuid(),
    servicioId: z.string().cuid(),
    fecha: z.string().min(10),
    horaInicio: z.string().min(5),
    horaFin: z.string().min(5),
    estado: turnoEstadoSchema.default('PENDIENTE'),
    precioEstimado: z.number().int().nonnegative().default(0),
    precioFinal: z.number().int().nonnegative().optional(),
    observaciones: optionalNullableString,
  });

export const turnoSchema = turnoBaseSchema.refine((value) => value.horaFin > value.horaInicio, {
    message: 'La hora de fin debe ser mayor a la hora de inicio',
    path: ['horaFin'],
  });

export const turnoPatchSchema = turnoBaseSchema.partial().refine(
  (value) => !value.horaInicio || !value.horaFin || value.horaFin > value.horaInicio,
  {
    message: 'La hora de fin debe ser mayor a la hora de inicio',
    path: ['horaFin'],
  },
);

export const movimientoCajaSchema = z.object({
  fecha: z.string().min(10),
  tipo: movimientoTipoSchema,
  categoria: movimientoCategoriaSchema,
  descripcion: z.string().min(2),
  clienteId: z.string().cuid().optional().nullable(),
  barberoId: z.string().cuid().optional().nullable(),
  servicioId: z.string().cuid().optional().nullable(),
  productoId: z.string().cuid().optional().nullable(),
  turnoId: z.string().cuid().optional().nullable(),
  ventaId: z.string().cuid().optional().nullable(),
  importe: z.number().int().positive(),
  medioPago: medioPagoSchema,
  estado: z.enum(['CONFIRMADO', 'PENDIENTE', 'ANULADO']).default('CONFIRMADO'),
  observaciones: optionalNullableString,
});

export const ventaItemSchema = z.object({
  tipoItem: z.enum(['SERVICIO', 'PRODUCTO']),
  servicioId: z.string().cuid().optional(),
  productoId: z.string().cuid().optional(),
  descripcion: z.string().min(2),
  cantidad: z.number().int().positive(),
  precioUnitario: z.number().int().nonnegative(),
  subtotal: z.number().int().nonnegative(),
  barberoId: z.string().cuid().optional().nullable(),
});

export const ventaSchema = z.object({
  clienteId: z.string().cuid().optional().nullable(),
  barberoId: z.string().cuid().optional().nullable(),
  fecha: z.string().min(10),
  total: z.number().int().nonnegative(),
  medioPago: medioPagoSchema,
  estado: ventaEstadoSchema.default('CONFIRMADA'),
  observaciones: optionalNullableString,
  items: z.array(ventaItemSchema).min(1),
});

export type UserRole = z.infer<typeof userRoleSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type CreateBarberiaInput = z.infer<typeof createBarberiaSchema>;
export type ClienteInput = z.infer<typeof clienteSchema>;
export type BarberoInput = z.infer<typeof barberoSchema>;
export type ServicioInput = z.infer<typeof servicioSchema>;
export type ProductoInput = z.infer<typeof productoSchema>;
export type TurnoInput = z.infer<typeof turnoSchema>;
export type MovimientoCajaInput = z.infer<typeof movimientoCajaSchema>;
export type VentaInput = z.infer<typeof ventaSchema>;

export type JwtPayload = {
  sub: string;
  email: string;
  barberiaId?: string;
};

export const appModules = [
  { key: 'dashboard', label: 'Dashboard', path: '/app/dashboard' },
  { key: 'turnos', label: 'Turnos', path: '/app/turnos' },
  { key: 'clientes', label: 'Clientes', path: '/app/clientes' },
  { key: 'barberos', label: 'Barberos', path: '/app/barberos' },
  { key: 'servicios', label: 'Servicios', path: '/app/servicios' },
  { key: 'productos', label: 'Productos', path: '/app/productos' },
  { key: 'ventas', label: 'Ventas', path: '/app/ventas' },
  { key: 'caja-diaria', label: 'Caja diaria', path: '/app/caja-diaria' },
  { key: 'caja-mensual', label: 'Caja mensual', path: '/app/caja-mensual' },
  { key: 'reportes', label: 'Reportes', path: '/app/reportes' },
  { key: 'configuracion', label: 'Configuración', path: '/app/configuracion' },
] as const;
