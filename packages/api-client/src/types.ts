import type {
  AccountPlan,
  ClienteInput,
  CreateBarberiaInput,
  RegisterInput,
  ResolvedProductProfile,
  TurnoInput,
  TurnoPatchInput,
  TwoFactorMethod,
  UserRole,
  VentaManualInput,
} from '@barberos/shared';

export type SessionMode = 'OPERATIONAL' | 'PLATFORM_SUPERADMIN' | 'SUPERADMIN_IMPERSONATION';

export type SessionUser = {
  id: string;
  nombre: string;
  apellido: string;
  email: string;
  platformRole?: 'USER' | 'SUPERADMIN';
  emailVerified?: boolean;
  emailVerifiedAt?: string | null;
  twoFactorEnabled?: boolean;
  twoFactorMethod?: TwoFactorMethod | null;
  recoveryCodesRemaining?: number;
};

export type BarberiaMembership = {
  id: string;
  nombre: string;
  rol: UserRole | string;
  activa: boolean;
};

export type SucursalSummary = {
  id: string;
  nombre: string;
  activa: boolean;
};

export type AccountSummary = {
  id: string;
  plan: AccountPlan;
  realPlan?: AccountPlan | null;
  effectivePlan?: AccountPlan | null;
  effectiveFeatures?: string[];
  businessName: string;
  phone: string | null;
  countryCode: string;
  slug: string;
  productProfile?: ResolvedProductProfile;
  accessReason?: string | null;
};

export type AccessDecisionSummary = {
  canAccessDashboard: boolean;
  status: string;
  reason: string;
  redirectTo: '/app' | '/payment/pending' | '/payment/suspended' | '/payment/cancelled';
};

export type ImpersonationSummary = {
  active: boolean;
  targetAccountId: string;
  targetBarberiaId: string;
  targetOwnerUserId: string;
  targetBusinessName?: string | null;
  sourceBarberiaId?: string | null;
  sourceSucursalId?: string | null;
};

export type SessionPayload = {
  token: string;
  user: SessionUser;
  barberias: BarberiaMembership[];
  activeBarberiaId: string | null;
  sucursales: SucursalSummary[];
  activeSucursalId: string | null;
  allSucursales?: boolean;
  securitySetupRequired?: boolean;
  localSuperadminTwoFactorBypassEnabled?: boolean;
  impersonation?: ImpersonationSummary | null;
  account: AccountSummary | null;
  accessDecision: AccessDecisionSummary | null;
  trustedDeviceToken?: string | null;
};

export type CurrentUserPayload = Omit<SessionPayload, 'token' | 'trustedDeviceToken'>;

export type RegisterPayload = RegisterInput;

export type CreateInitialBarberiaPayload = Pick<CreateBarberiaInput, 'nombre' | 'telefono' | 'email' | 'pais'>;

export type CreateInitialBarberiaResponse = {
  barberia: { id: string; nombre: string };
  token: string;
  activeBarberiaId: string;
  activeSucursalId: string;
};

export type PublicSpecialty = {
  id: string;
  areaId: string;
  slug: string;
  name: string;
  pluralName: string | null;
  summary: string | null;
  displayOrder: number;
};

export type PublicSpecialtyArea = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  displayOrder: number;
  specialties: PublicSpecialty[];
};

export type PublicSpecialtyAreasResponse = {
  items: PublicSpecialtyArea[];
};

export type SelectBarberiaResponse = {
  token: string;
  activeBarberiaId: string;
  activeSucursalId: string | null;
};

export type SelectSucursalResponse = {
  token: string;
  activeBarberiaId: string;
  activeSucursalId: string | null;
  allSucursales?: boolean;
};

export type AppointmentStatus = 'PENDIENTE' | 'CONFIRMADO' | 'EN_ATENCION' | 'ATENDIDO' | 'CANCELADO' | 'NO_ASISTIO' | 'BLOQUEADO';

export type AppointmentAttentionStatus = 'PENDIENTE' | 'EN_ATENCION' | 'ATENDIDO' | 'CANCELADO' | 'NO_ASISTIO';

export type AppointmentPaymentStatus = 'PENDIENTE' | 'COBRADO' | 'NO_APLICA';

export type AppointmentParty = {
  id?: string;
  nombre: string;
  apellido: string;
  telefono?: string | null;
  email?: string | null;
};

export type AppointmentService = {
  id?: string;
  nombre: string;
  precio?: number | null;
};

export type AppointmentBranch = {
  id: string;
  nombre: string;
};

export type AppointmentRecord = {
  id: string;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  estado: AppointmentStatus;
  estadoAtencion: AppointmentAttentionStatus;
  estadoCobro: AppointmentPaymentStatus;
  precioEstimado?: number | null;
  precioFinal?: number | null;
  observaciones?: string | null;
  customerDisplayName?: string | null;
  linkedCustomerName?: string | null;
  cliente: AppointmentParty;
  barbero: AppointmentParty;
  servicio: AppointmentService;
  sucursal?: AppointmentBranch | null;
  publicBookingRequest?: {
    id: string;
    customerName?: string | null;
  } | null;
};

export type AppointmentListParams = {
  fecha?: string;
  desde?: string;
  hasta?: string;
  estado?: AppointmentStatus;
  barberoId?: string;
  sucursalId?: string;
};

export type AppointmentStateUpdateInput = {
  estado?: AppointmentStatus;
  estadoAtencion?: AppointmentAttentionStatus;
  estadoCobro?: AppointmentPaymentStatus;
};

export type AppointmentCreateInput = TurnoInput;

export type AppointmentUpdateInput = TurnoPatchInput;

export type SaleStatus = 'BORRADOR' | 'CONFIRMADA' | 'COBRADA' | 'COBRADA_PARCIAL' | 'ANULADA';

export type PaymentMethod =
  | 'EFECTIVO'
  | 'TRANSFERENCIA'
  | 'MERCADO_PAGO'
  | 'QR_MERCADO_PAGO'
  | 'CUENTA_DNI'
  | 'TARJETA_DEBITO'
  | 'TARJETA_CREDITO'
  | 'POS_EXTERNO'
  | 'CUENTA_CORRIENTE'
  | 'OTRO';

export type SaleItemType = 'SERVICIO' | 'PRODUCTO' | 'AJUSTE' | 'DESCUENTO';

export type SaleItemRecord = {
  id: string;
  tipoItem: SaleItemType;
  servicioId?: string | null;
  productoId?: string | null;
  barberoId?: string | null;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  descuento: number;
  subtotal: number;
};

export type SalePaymentRecord = {
  id: string;
  fecha: string;
  medioPago: PaymentMethod;
  monto: number;
  observacion?: string | null;
};

export type SaleTurnoSummary = {
  id: string;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  estado: AppointmentStatus;
  estadoAtencion: AppointmentAttentionStatus;
  estadoCobro: AppointmentPaymentStatus;
  servicio?: AppointmentService | null;
  cliente?: AppointmentParty | null;
  barbero?: AppointmentParty | null;
};

export type SaleRecord = {
  id: string;
  clienteId?: string | null;
  turnoId?: string | null;
  barberoId?: string | null;
  fecha: string;
  estado: SaleStatus;
  subtotal: number;
  descuentoTotal: number;
  total: number;
  saldoPendiente: number;
  medioPago?: PaymentMethod | null;
  observacion?: string | null;
  items: SaleItemRecord[];
  cliente?: AppointmentParty | null;
  barbero?: AppointmentParty | null;
  cobros: SalePaymentRecord[];
  turno?: SaleTurnoSummary | null;
};

export type SalePaymentInput = {
  fecha: string;
  medioPago: PaymentMethod;
  monto: number;
  observacion?: string | null;
};

export type SaleCreateInput = VentaManualInput;

export type CustomerSearchParams = {
  search?: string;
};

export type CustomerCreateInput = ClienteInput;
export type CustomerUpdateInput = ClienteInput;

export type CustomerSummary = {
  id: string;
  nombre: string;
  apellido: string;
  telefono?: string | null;
  email?: string | null;
  saldoCuentaCorriente?: number;
  sucursal?: {
    nombre: string;
  } | null;
};

export type CustomerRecord = CustomerSummary & {
  fechaNacimiento?: string | null;
  observaciones?: string | null;
  source?: 'ADMIN' | 'PUBLIC_LANDING' | 'WHATSAPP' | 'IMPORT';
  acceptsTransactionalNotifications?: boolean;
  acceptsMarketingNotifications?: boolean;
  preferredChannel?: 'WHATSAPP' | 'EMAIL' | 'SMS' | null;
  activo?: boolean;
};

export type BarberListParams = {
  sucursalId?: string;
};

export type BarberSummary = {
  id: string;
  nombre: string;
  apellido: string;
  telefono?: string | null;
  email?: string | null;
  colorCalendario?: string | null;
  publicRole?: string | null;
  observaciones?: string | null;
  serviceIds?: string[];
  availability?: Array<{
    dayOfWeek: number;
    startTime: string;
    endTime: string;
  }>;
};

export type ServiceSummary = {
  id: string;
  nombre: string;
  categoria: string;
  duracionMinutos: number;
  precio: number;
  descripcion?: string | null;
};
