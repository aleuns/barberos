-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('OWNER', 'ADMIN', 'BARBERO', 'CAJERO', 'LECTOR');

-- CreateEnum
CREATE TYPE "PlatformRole" AS ENUM ('USER', 'SUPERADMIN');

-- CreateEnum
CREATE TYPE "SystemStatus" AS ENUM ('OK', 'WARNING', 'CRITICAL');

-- CreateEnum
CREATE TYPE "AlertSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "SystemAlertStatus" AS ENUM ('ACTIVE', 'RESOLVED');

-- CreateEnum
CREATE TYPE "BackupRunStatus" AS ENUM ('SUCCESS', 'FAILED', 'RUNNING');

-- CreateEnum
CREATE TYPE "AccountPlan" AS ENUM ('INITIAL', 'PROFESSIONAL', 'MULTI_BRANCH');

-- CreateEnum
CREATE TYPE "AccountSubscriptionStatus" AS ENUM ('TRIAL', 'PENDING_PAYMENT', 'PENDING_ACTIVATION', 'ACTIVE', 'PAST_DUE', 'GRACE_PERIOD', 'PAYMENT_FAILED', 'SUSPENDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PaymentProvider" AS ENUM ('MERCADO_PAGO', 'MANUAL');

-- CreateEnum
CREATE TYPE "TurnoEstado" AS ENUM ('PENDIENTE', 'CONFIRMADO', 'EN_ATENCION', 'ATENDIDO', 'CANCELADO', 'NO_ASISTIO', 'BLOQUEADO');

-- CreateEnum
CREATE TYPE "AtencionEstado" AS ENUM ('PENDIENTE', 'EN_ATENCION', 'ATENDIDO', 'CANCELADO', 'NO_ASISTIO');

-- CreateEnum
CREATE TYPE "CobroEstado" AS ENUM ('PENDIENTE', 'COBRADO', 'NO_APLICA');

-- CreateEnum
CREATE TYPE "VentaEstado" AS ENUM ('BORRADOR', 'CONFIRMADA', 'COBRADA', 'COBRADA_PARCIAL', 'ANULADA');

-- CreateEnum
CREATE TYPE "ItemTipo" AS ENUM ('SERVICIO', 'PRODUCTO', 'AJUSTE', 'DESCUENTO');

-- CreateEnum
CREATE TYPE "MovimientoTipo" AS ENUM ('INGRESO', 'EGRESO');

-- CreateEnum
CREATE TYPE "MovimientoCategoria" AS ENUM ('SERVICIO', 'PRODUCTO', 'SUELDO', 'ALQUILER', 'INSUMOS', 'COMISION', 'RETIRO', 'COBRO_CLIENTE', 'PAGO_PROVEEDOR', 'AJUSTE', 'OTRO');

-- CreateEnum
CREATE TYPE "MedioPago" AS ENUM ('EFECTIVO', 'POSTNET', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA', 'MERCADO_PAGO', 'CUENTA_CORRIENTE', 'OTRO');

-- CreateEnum
CREATE TYPE "MovimientoEstado" AS ENUM ('CONFIRMADO', 'PENDIENTE', 'ANULADO');

-- CreateEnum
CREATE TYPE "ProductoTipoInventario" AS ENUM ('RETAIL', 'CONSUMO_INTERNO', 'HERRAMIENTA_EQUIPO', 'SUMINISTRO');

-- CreateEnum
CREATE TYPE "UnidadMedida" AS ENUM ('UNIDAD', 'ML', 'LITRO', 'GRAMO', 'KG', 'PAQUETE', 'CAJA');

-- CreateEnum
CREATE TYPE "MovimientoInventarioTipo" AS ENUM ('ENTRADA', 'SALIDA', 'AJUSTE_POSITIVO', 'AJUSTE_NEGATIVO', 'CONTEO_FISICO', 'DEVOLUCION_CLIENTE', 'DEVOLUCION_PROVEEDOR');

-- CreateEnum
CREATE TYPE "MovimientoInventarioOrigen" AS ENUM ('COMPRA', 'VENTA', 'AJUSTE_MANUAL', 'CONTEO', 'MIGRACION_INICIAL', 'DEVOLUCION');

-- CreateEnum
CREATE TYPE "CompraEstado" AS ENUM ('BORRADOR', 'CONFIRMADA', 'ANULADA');

-- CreateEnum
CREATE TYPE "MovimientoCuentaClienteTipo" AS ENUM ('VENTA_A_CREDITO', 'COBRO', 'AJUSTE_DEBE', 'AJUSTE_HABER', 'ANULACION');

-- CreateEnum
CREATE TYPE "MovimientoCuentaProveedorTipo" AS ENUM ('COMPRA_A_CREDITO', 'PAGO', 'AJUSTE_DEBE', 'AJUSTE_HABER', 'ANULACION');

-- CreateEnum
CREATE TYPE "ConteoInventarioEstado" AS ENUM ('BORRADOR', 'CONFIRMADO', 'ANULADO');

-- CreateTable
CREATE TABLE "Usuario" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "apellido" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "platformRole" "PlatformRole" NOT NULL DEFAULT 'USER',
    "emailVerifiedAt" TIMESTAMP(3),
    "emailVerificationHash" TEXT,
    "emailVerificationSentAt" TIMESTAMP(3),
    "emailVerificationExpiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Usuario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cuenta" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "plan" "AccountPlan" NOT NULL DEFAULT 'INITIAL',
    "businessName" TEXT NOT NULL,
    "phone" TEXT,
    "countryCode" TEXT NOT NULL DEFAULT 'AR',
    "slug" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Cuenta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountSubscription" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "plan" "AccountPlan" NOT NULL,
    "countryCode" TEXT NOT NULL,
    "status" "AccountSubscriptionStatus" NOT NULL DEFAULT 'TRIAL',
    "provider" "PaymentProvider",
    "externalReference" TEXT NOT NULL,
    "providerReferenceId" TEXT,
    "providerPaymentId" TEXT,
    "checkoutUrl" TEXT,
    "lastProviderStatus" TEXT,
    "activatedAt" TIMESTAMP(3),
    "nextBillingAt" TIMESTAMP(3),
    "gracePeriodEndsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccountSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountBranding" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "businessName" TEXT,
    "logoUrl" TEXT,
    "primaryColor" TEXT,
    "loginBackgroundUrl" TEXT,
    "welcomeText" TEXT,
    "publicBookingSlug" TEXT,
    "instagramUrl" TEXT,
    "whatsappNumber" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccountBranding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Barberia" (
    "id" TEXT NOT NULL,
    "cuentaId" TEXT,
    "nombre" TEXT NOT NULL,
    "razonSocial" TEXT,
    "cuit" TEXT,
    "telefono" TEXT,
    "email" TEXT,
    "direccion" TEXT,
    "ciudad" TEXT,
    "provincia" TEXT,
    "pais" TEXT NOT NULL DEFAULT 'Argentina',
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Barberia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sucursal" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "direccion" TEXT,
    "telefono" TEXT,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Sucursal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsuarioBarberia" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "rol" "UserRole" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UsuarioBarberia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cliente" (
    "id" TEXT NOT NULL,
    "cuentaId" TEXT,
    "barberiaId" TEXT NOT NULL,
    "sucursalId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "apellido" TEXT NOT NULL,
    "telefono" TEXT NOT NULL,
    "email" TEXT,
    "fechaNacimiento" TEXT,
    "observaciones" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "saldoCuentaCorriente" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Cliente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Barbero" (
    "id" TEXT NOT NULL,
    "cuentaId" TEXT,
    "barberiaId" TEXT NOT NULL,
    "sucursalId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "apellido" TEXT NOT NULL,
    "telefono" TEXT NOT NULL,
    "email" TEXT,
    "fotoUrl" TEXT,
    "fotoMimeType" TEXT,
    "fotoUpdatedAt" TIMESTAMP(3),
    "colorCalendario" TEXT NOT NULL DEFAULT '#a95d2d',
    "porcentajeComision" INTEGER NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "observaciones" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Barbero_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Servicio" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "categoria" TEXT NOT NULL,
    "duracionMinutos" INTEGER NOT NULL,
    "precio" INTEGER NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "descripcion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Servicio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Proveedor" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "cuit" TEXT,
    "condicionIva" TEXT,
    "telefono" TEXT,
    "email" TEXT,
    "direccion" TEXT,
    "contacto" TEXT,
    "observaciones" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "saldoCuentaCorriente" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Proveedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Producto" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "marca" TEXT,
    "descripcion" TEXT,
    "categoria" TEXT NOT NULL,
    "tipoInventario" "ProductoTipoInventario" NOT NULL DEFAULT 'RETAIL',
    "proveedorPrincipalId" TEXT,
    "codigoInterno" TEXT,
    "codigoBarras" TEXT,
    "unidadMedida" "UnidadMedida" NOT NULL DEFAULT 'UNIDAD',
    "costo" INTEGER NOT NULL DEFAULT 0,
    "precioVenta" INTEGER NOT NULL,
    "stockActual" INTEGER NOT NULL DEFAULT 0,
    "stockMinimo" INTEGER NOT NULL DEFAULT 0,
    "stockMaximo" INTEGER,
    "ubicacion" TEXT,
    "fechaVencimiento" TIMESTAMP(3),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "permiteVenta" BOOLEAN NOT NULL DEFAULT true,
    "controlaStock" BOOLEAN NOT NULL DEFAULT true,
    "esConsumoInterno" BOOLEAN NOT NULL DEFAULT false,
    "observaciones" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Producto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Turno" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "sucursalId" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "barberoId" TEXT NOT NULL,
    "servicioId" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL,
    "horaInicio" TEXT NOT NULL,
    "horaFin" TEXT NOT NULL,
    "estado" "TurnoEstado" NOT NULL DEFAULT 'PENDIENTE',
    "estadoAtencion" "AtencionEstado" NOT NULL DEFAULT 'PENDIENTE',
    "estadoCobro" "CobroEstado" NOT NULL DEFAULT 'PENDIENTE',
    "precioEstimado" INTEGER NOT NULL DEFAULT 0,
    "precioFinal" INTEGER,
    "observaciones" TEXT,
    "movimientoCajaId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Turno_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Compra" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "proveedorId" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL,
    "numeroComprobante" TEXT,
    "tipoComprobante" TEXT,
    "estado" "CompraEstado" NOT NULL DEFAULT 'BORRADOR',
    "subtotal" INTEGER NOT NULL DEFAULT 0,
    "descuentoTotal" INTEGER NOT NULL DEFAULT 0,
    "impuestosTotal" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER NOT NULL DEFAULT 0,
    "saldoPendiente" INTEGER NOT NULL DEFAULT 0,
    "observacion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Compra_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompraDetalle" (
    "id" TEXT NOT NULL,
    "compraId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "costoUnitario" INTEGER NOT NULL,
    "descuento" INTEGER NOT NULL DEFAULT 0,
    "subtotal" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompraDetalle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Venta" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "sucursalId" TEXT NOT NULL,
    "clienteId" TEXT,
    "turnoId" TEXT,
    "barberoId" TEXT,
    "fecha" TIMESTAMP(3) NOT NULL,
    "estado" "VentaEstado" NOT NULL DEFAULT 'BORRADOR',
    "subtotal" INTEGER NOT NULL DEFAULT 0,
    "descuentoTotal" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER NOT NULL DEFAULT 0,
    "saldoPendiente" INTEGER NOT NULL DEFAULT 0,
    "medioPago" "MedioPago",
    "observaciones" TEXT,
    "stockDescontado" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Venta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VentaItem" (
    "id" TEXT NOT NULL,
    "ventaId" TEXT NOT NULL,
    "tipoItem" "ItemTipo" NOT NULL,
    "servicioId" TEXT,
    "productoId" TEXT,
    "barberoId" TEXT,
    "descripcion" TEXT NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "precioUnitario" INTEGER NOT NULL,
    "descuento" INTEGER NOT NULL DEFAULT 0,
    "subtotal" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VentaItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CobroCliente" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "clienteId" TEXT,
    "ventaId" TEXT,
    "fecha" TIMESTAMP(3) NOT NULL,
    "medioPago" "MedioPago" NOT NULL,
    "monto" INTEGER NOT NULL,
    "observacion" TEXT,
    "movimientoCajaId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CobroCliente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PagoProveedor" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "proveedorId" TEXT NOT NULL,
    "compraId" TEXT,
    "fecha" TIMESTAMP(3) NOT NULL,
    "medioPago" "MedioPago" NOT NULL,
    "monto" INTEGER NOT NULL,
    "observacion" TEXT,
    "movimientoCajaId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PagoProveedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MovimientoInventario" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "tipoMovimiento" "MovimientoInventarioTipo" NOT NULL,
    "origen" "MovimientoInventarioOrigen" NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "stockAnterior" INTEGER NOT NULL,
    "stockNuevo" INTEGER NOT NULL,
    "costoUnitario" INTEGER,
    "precioUnitario" INTEGER,
    "referenciaTipo" TEXT,
    "referenciaId" TEXT,
    "observacion" TEXT,
    "usuarioId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MovimientoInventario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MovimientoCuentaCliente" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "cobroId" TEXT,
    "ventaId" TEXT,
    "tipo" "MovimientoCuentaClienteTipo" NOT NULL,
    "referenciaTipo" TEXT,
    "referenciaId" TEXT,
    "fecha" TIMESTAMP(3) NOT NULL,
    "debe" INTEGER NOT NULL DEFAULT 0,
    "haber" INTEGER NOT NULL DEFAULT 0,
    "saldo" INTEGER NOT NULL DEFAULT 0,
    "observacion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MovimientoCuentaCliente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MovimientoCuentaProveedor" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "proveedorId" TEXT NOT NULL,
    "compraId" TEXT,
    "pagoId" TEXT,
    "tipo" "MovimientoCuentaProveedorTipo" NOT NULL,
    "referenciaTipo" TEXT,
    "referenciaId" TEXT,
    "fecha" TIMESTAMP(3) NOT NULL,
    "debe" INTEGER NOT NULL DEFAULT 0,
    "haber" INTEGER NOT NULL DEFAULT 0,
    "saldo" INTEGER NOT NULL DEFAULT 0,
    "observacion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MovimientoCuentaProveedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConteoInventario" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "usuarioId" TEXT,
    "fecha" TIMESTAMP(3) NOT NULL,
    "estado" "ConteoInventarioEstado" NOT NULL DEFAULT 'BORRADOR',
    "observacion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConteoInventario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConteoInventarioDetalle" (
    "id" TEXT NOT NULL,
    "conteoInventarioId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "stockSistema" INTEGER NOT NULL,
    "stockContado" INTEGER NOT NULL,
    "diferencia" INTEGER NOT NULL,
    "observacion" TEXT,

    CONSTRAINT "ConteoInventarioDetalle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MovimientoCaja" (
    "id" TEXT NOT NULL,
    "barberiaId" TEXT NOT NULL,
    "sucursalId" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL,
    "tipo" "MovimientoTipo" NOT NULL,
    "categoria" "MovimientoCategoria" NOT NULL,
    "descripcion" TEXT NOT NULL,
    "clienteId" TEXT,
    "barberoId" TEXT,
    "servicioId" TEXT,
    "productoId" TEXT,
    "turnoId" TEXT,
    "ventaId" TEXT,
    "importe" INTEGER NOT NULL,
    "medioPago" "MedioPago" NOT NULL,
    "estado" "MovimientoEstado" NOT NULL DEFAULT 'CONFIRMADO',
    "observaciones" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MovimientoCaja_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemHealthCheck" (
    "id" TEXT NOT NULL,
    "component" TEXT NOT NULL,
    "status" "SystemStatus" NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "latencyMs" INTEGER,
    "message" TEXT,
    "metadataJson" JSONB,

    CONSTRAINT "SystemHealthCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemAlert" (
    "id" TEXT NOT NULL,
    "severity" "AlertSeverity" NOT NULL,
    "component" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" "SystemAlertStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "metadataJson" JSONB,

    CONSTRAINT "SystemAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BackupRun" (
    "id" TEXT NOT NULL,
    "status" "BackupRunStatus" NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "sizeBytes" BIGINT,
    "destination" TEXT,
    "errorMessage" TEXT,
    "checksum" TEXT,
    "restoreTestedAt" TIMESTAMP(3),
    "metadataJson" JSONB,

    CONSTRAINT "BackupRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TechnicalAuditLog" (
    "id" TEXT NOT NULL,
    "actorUserId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metadataJson" JSONB,

    CONSTRAINT "TechnicalAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeedBatch" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "createdBy" TEXT,
    "metadataJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SeedBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeedBatchEntity" (
    "id" TEXT NOT NULL,
    "seedBatchId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SeedBatchEntity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Usuario_email_key" ON "Usuario"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Cuenta_ownerId_key" ON "Cuenta"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "Cuenta_slug_key" ON "Cuenta"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "AccountSubscription_accountId_key" ON "AccountSubscription"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "AccountSubscription_externalReference_key" ON "AccountSubscription"("externalReference");

-- CreateIndex
CREATE INDEX "AccountSubscription_status_idx" ON "AccountSubscription"("status");

-- CreateIndex
CREATE INDEX "AccountSubscription_provider_idx" ON "AccountSubscription"("provider");

-- CreateIndex
CREATE INDEX "AccountSubscription_nextBillingAt_idx" ON "AccountSubscription"("nextBillingAt");

-- CreateIndex
CREATE INDEX "AccountSubscription_gracePeriodEndsAt_idx" ON "AccountSubscription"("gracePeriodEndsAt");

-- CreateIndex
CREATE UNIQUE INDEX "AccountBranding_accountId_key" ON "AccountBranding"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "AccountBranding_publicBookingSlug_key" ON "AccountBranding"("publicBookingSlug");

-- CreateIndex
CREATE INDEX "Barberia_cuentaId_idx" ON "Barberia"("cuentaId");

-- CreateIndex
CREATE INDEX "Sucursal_barberiaId_idx" ON "Sucursal"("barberiaId");

-- CreateIndex
CREATE INDEX "UsuarioBarberia_barberiaId_idx" ON "UsuarioBarberia"("barberiaId");

-- CreateIndex
CREATE UNIQUE INDEX "UsuarioBarberia_usuarioId_barberiaId_key" ON "UsuarioBarberia"("usuarioId", "barberiaId");

-- CreateIndex
CREATE INDEX "Cliente_cuentaId_idx" ON "Cliente"("cuentaId");

-- CreateIndex
CREATE INDEX "Cliente_barberiaId_activo_idx" ON "Cliente"("barberiaId", "activo");

-- CreateIndex
CREATE INDEX "Cliente_sucursalId_idx" ON "Cliente"("sucursalId");

-- CreateIndex
CREATE INDEX "Barbero_cuentaId_idx" ON "Barbero"("cuentaId");

-- CreateIndex
CREATE INDEX "Barbero_barberiaId_activo_idx" ON "Barbero"("barberiaId", "activo");

-- CreateIndex
CREATE INDEX "Barbero_sucursalId_idx" ON "Barbero"("sucursalId");

-- CreateIndex
CREATE INDEX "Servicio_barberiaId_activo_idx" ON "Servicio"("barberiaId", "activo");

-- CreateIndex
CREATE INDEX "Proveedor_barberiaId_activo_idx" ON "Proveedor"("barberiaId", "activo");

-- CreateIndex
CREATE INDEX "Proveedor_nombre_idx" ON "Proveedor"("nombre");

-- CreateIndex
CREATE INDEX "Producto_barberiaId_activo_idx" ON "Producto"("barberiaId", "activo");

-- CreateIndex
CREATE INDEX "Producto_proveedorPrincipalId_idx" ON "Producto"("proveedorPrincipalId");

-- CreateIndex
CREATE INDEX "Producto_categoria_idx" ON "Producto"("categoria");

-- CreateIndex
CREATE UNIQUE INDEX "Turno_movimientoCajaId_key" ON "Turno"("movimientoCajaId");

-- CreateIndex
CREATE INDEX "Turno_barberiaId_fecha_idx" ON "Turno"("barberiaId", "fecha");

-- CreateIndex
CREATE INDEX "Turno_barberoId_fecha_idx" ON "Turno"("barberoId", "fecha");

-- CreateIndex
CREATE INDEX "Compra_barberiaId_fecha_idx" ON "Compra"("barberiaId", "fecha");

-- CreateIndex
CREATE INDEX "Compra_proveedorId_idx" ON "Compra"("proveedorId");

-- CreateIndex
CREATE INDEX "Compra_estado_idx" ON "Compra"("estado");

-- CreateIndex
CREATE INDEX "CompraDetalle_compraId_idx" ON "CompraDetalle"("compraId");

-- CreateIndex
CREATE INDEX "CompraDetalle_productoId_idx" ON "CompraDetalle"("productoId");

-- CreateIndex
CREATE UNIQUE INDEX "Venta_turnoId_key" ON "Venta"("turnoId");

-- CreateIndex
CREATE INDEX "Venta_barberiaId_fecha_idx" ON "Venta"("barberiaId", "fecha");

-- CreateIndex
CREATE INDEX "Venta_clienteId_idx" ON "Venta"("clienteId");

-- CreateIndex
CREATE INDEX "Venta_estado_idx" ON "Venta"("estado");

-- CreateIndex
CREATE INDEX "VentaItem_ventaId_idx" ON "VentaItem"("ventaId");

-- CreateIndex
CREATE UNIQUE INDEX "CobroCliente_movimientoCajaId_key" ON "CobroCliente"("movimientoCajaId");

-- CreateIndex
CREATE INDEX "CobroCliente_barberiaId_fecha_idx" ON "CobroCliente"("barberiaId", "fecha");

-- CreateIndex
CREATE INDEX "CobroCliente_clienteId_idx" ON "CobroCliente"("clienteId");

-- CreateIndex
CREATE INDEX "CobroCliente_ventaId_idx" ON "CobroCliente"("ventaId");

-- CreateIndex
CREATE UNIQUE INDEX "PagoProveedor_movimientoCajaId_key" ON "PagoProveedor"("movimientoCajaId");

-- CreateIndex
CREATE INDEX "PagoProveedor_barberiaId_fecha_idx" ON "PagoProveedor"("barberiaId", "fecha");

-- CreateIndex
CREATE INDEX "PagoProveedor_proveedorId_idx" ON "PagoProveedor"("proveedorId");

-- CreateIndex
CREATE INDEX "PagoProveedor_compraId_idx" ON "PagoProveedor"("compraId");

-- CreateIndex
CREATE INDEX "MovimientoInventario_barberiaId_createdAt_idx" ON "MovimientoInventario"("barberiaId", "createdAt");

-- CreateIndex
CREATE INDEX "MovimientoInventario_productoId_createdAt_idx" ON "MovimientoInventario"("productoId", "createdAt");

-- CreateIndex
CREATE INDEX "MovimientoInventario_referenciaTipo_referenciaId_idx" ON "MovimientoInventario"("referenciaTipo", "referenciaId");

-- CreateIndex
CREATE INDEX "MovimientoCuentaCliente_barberiaId_fecha_idx" ON "MovimientoCuentaCliente"("barberiaId", "fecha");

-- CreateIndex
CREATE INDEX "MovimientoCuentaCliente_clienteId_fecha_idx" ON "MovimientoCuentaCliente"("clienteId", "fecha");

-- CreateIndex
CREATE INDEX "MovimientoCuentaProveedor_barberiaId_fecha_idx" ON "MovimientoCuentaProveedor"("barberiaId", "fecha");

-- CreateIndex
CREATE INDEX "MovimientoCuentaProveedor_proveedorId_fecha_idx" ON "MovimientoCuentaProveedor"("proveedorId", "fecha");

-- CreateIndex
CREATE INDEX "ConteoInventario_barberiaId_fecha_idx" ON "ConteoInventario"("barberiaId", "fecha");

-- CreateIndex
CREATE INDEX "ConteoInventario_estado_idx" ON "ConteoInventario"("estado");

-- CreateIndex
CREATE INDEX "ConteoInventarioDetalle_conteoInventarioId_idx" ON "ConteoInventarioDetalle"("conteoInventarioId");

-- CreateIndex
CREATE INDEX "ConteoInventarioDetalle_productoId_idx" ON "ConteoInventarioDetalle"("productoId");

-- CreateIndex
CREATE INDEX "MovimientoCaja_barberiaId_fecha_idx" ON "MovimientoCaja"("barberiaId", "fecha");

-- CreateIndex
CREATE INDEX "MovimientoCaja_estado_idx" ON "MovimientoCaja"("estado");

-- CreateIndex
CREATE INDEX "MovimientoCaja_ventaId_idx" ON "MovimientoCaja"("ventaId");

-- CreateIndex
CREATE INDEX "MovimientoCaja_turnoId_idx" ON "MovimientoCaja"("turnoId");

-- CreateIndex
CREATE INDEX "SystemHealthCheck_component_checkedAt_idx" ON "SystemHealthCheck"("component", "checkedAt");

-- CreateIndex
CREATE INDEX "SystemHealthCheck_status_idx" ON "SystemHealthCheck"("status");

-- CreateIndex
CREATE INDEX "SystemAlert_status_severity_idx" ON "SystemAlert"("status", "severity");

-- CreateIndex
CREATE INDEX "SystemAlert_component_createdAt_idx" ON "SystemAlert"("component", "createdAt");

-- CreateIndex
CREATE INDEX "BackupRun_status_startedAt_idx" ON "BackupRun"("status", "startedAt");

-- CreateIndex
CREATE INDEX "TechnicalAuditLog_action_createdAt_idx" ON "TechnicalAuditLog"("action", "createdAt");

-- CreateIndex
CREATE INDEX "TechnicalAuditLog_entityType_entityId_idx" ON "TechnicalAuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "TechnicalAuditLog_actorUserId_createdAt_idx" ON "TechnicalAuditLog"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "SeedBatch_origin_environment_createdAt_idx" ON "SeedBatch"("origin", "environment", "createdAt");

-- CreateIndex
CREATE INDEX "SeedBatchEntity_entityType_entityId_idx" ON "SeedBatchEntity"("entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "SeedBatchEntity_seedBatchId_entityType_entityId_key" ON "SeedBatchEntity"("seedBatchId", "entityType", "entityId");

-- AddForeignKey
ALTER TABLE "Cuenta" ADD CONSTRAINT "Cuenta_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountSubscription" ADD CONSTRAINT "AccountSubscription_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Cuenta"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountBranding" ADD CONSTRAINT "AccountBranding_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Cuenta"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Barberia" ADD CONSTRAINT "Barberia_cuentaId_fkey" FOREIGN KEY ("cuentaId") REFERENCES "Cuenta"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sucursal" ADD CONSTRAINT "Sucursal_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsuarioBarberia" ADD CONSTRAINT "UsuarioBarberia_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsuarioBarberia" ADD CONSTRAINT "UsuarioBarberia_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cliente" ADD CONSTRAINT "Cliente_cuentaId_fkey" FOREIGN KEY ("cuentaId") REFERENCES "Cuenta"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cliente" ADD CONSTRAINT "Cliente_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cliente" ADD CONSTRAINT "Cliente_sucursalId_fkey" FOREIGN KEY ("sucursalId") REFERENCES "Sucursal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Barbero" ADD CONSTRAINT "Barbero_cuentaId_fkey" FOREIGN KEY ("cuentaId") REFERENCES "Cuenta"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Barbero" ADD CONSTRAINT "Barbero_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Barbero" ADD CONSTRAINT "Barbero_sucursalId_fkey" FOREIGN KEY ("sucursalId") REFERENCES "Sucursal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Servicio" ADD CONSTRAINT "Servicio_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Proveedor" ADD CONSTRAINT "Proveedor_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Producto" ADD CONSTRAINT "Producto_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Producto" ADD CONSTRAINT "Producto_proveedorPrincipalId_fkey" FOREIGN KEY ("proveedorPrincipalId") REFERENCES "Proveedor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turno" ADD CONSTRAINT "Turno_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turno" ADD CONSTRAINT "Turno_sucursalId_fkey" FOREIGN KEY ("sucursalId") REFERENCES "Sucursal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turno" ADD CONSTRAINT "Turno_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Cliente"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turno" ADD CONSTRAINT "Turno_barberoId_fkey" FOREIGN KEY ("barberoId") REFERENCES "Barbero"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turno" ADD CONSTRAINT "Turno_servicioId_fkey" FOREIGN KEY ("servicioId") REFERENCES "Servicio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turno" ADD CONSTRAINT "Turno_movimientoCajaId_fkey" FOREIGN KEY ("movimientoCajaId") REFERENCES "MovimientoCaja"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Compra" ADD CONSTRAINT "Compra_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Compra" ADD CONSTRAINT "Compra_proveedorId_fkey" FOREIGN KEY ("proveedorId") REFERENCES "Proveedor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompraDetalle" ADD CONSTRAINT "CompraDetalle_compraId_fkey" FOREIGN KEY ("compraId") REFERENCES "Compra"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompraDetalle" ADD CONSTRAINT "CompraDetalle_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Venta" ADD CONSTRAINT "Venta_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Venta" ADD CONSTRAINT "Venta_sucursalId_fkey" FOREIGN KEY ("sucursalId") REFERENCES "Sucursal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Venta" ADD CONSTRAINT "Venta_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Venta" ADD CONSTRAINT "Venta_turnoId_fkey" FOREIGN KEY ("turnoId") REFERENCES "Turno"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Venta" ADD CONSTRAINT "Venta_barberoId_fkey" FOREIGN KEY ("barberoId") REFERENCES "Barbero"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VentaItem" ADD CONSTRAINT "VentaItem_ventaId_fkey" FOREIGN KEY ("ventaId") REFERENCES "Venta"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VentaItem" ADD CONSTRAINT "VentaItem_servicioId_fkey" FOREIGN KEY ("servicioId") REFERENCES "Servicio"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VentaItem" ADD CONSTRAINT "VentaItem_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CobroCliente" ADD CONSTRAINT "CobroCliente_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CobroCliente" ADD CONSTRAINT "CobroCliente_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CobroCliente" ADD CONSTRAINT "CobroCliente_ventaId_fkey" FOREIGN KEY ("ventaId") REFERENCES "Venta"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CobroCliente" ADD CONSTRAINT "CobroCliente_movimientoCajaId_fkey" FOREIGN KEY ("movimientoCajaId") REFERENCES "MovimientoCaja"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PagoProveedor" ADD CONSTRAINT "PagoProveedor_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PagoProveedor" ADD CONSTRAINT "PagoProveedor_proveedorId_fkey" FOREIGN KEY ("proveedorId") REFERENCES "Proveedor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PagoProveedor" ADD CONSTRAINT "PagoProveedor_compraId_fkey" FOREIGN KEY ("compraId") REFERENCES "Compra"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PagoProveedor" ADD CONSTRAINT "PagoProveedor_movimientoCajaId_fkey" FOREIGN KEY ("movimientoCajaId") REFERENCES "MovimientoCaja"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoInventario" ADD CONSTRAINT "MovimientoInventario_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoInventario" ADD CONSTRAINT "MovimientoInventario_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoInventario" ADD CONSTRAINT "MovimientoInventario_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCuentaCliente" ADD CONSTRAINT "MovimientoCuentaCliente_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCuentaCliente" ADD CONSTRAINT "MovimientoCuentaCliente_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Cliente"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCuentaCliente" ADD CONSTRAINT "MovimientoCuentaCliente_cobroId_fkey" FOREIGN KEY ("cobroId") REFERENCES "CobroCliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCuentaCliente" ADD CONSTRAINT "MovimientoCuentaCliente_ventaId_fkey" FOREIGN KEY ("ventaId") REFERENCES "Venta"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCuentaProveedor" ADD CONSTRAINT "MovimientoCuentaProveedor_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCuentaProveedor" ADD CONSTRAINT "MovimientoCuentaProveedor_proveedorId_fkey" FOREIGN KEY ("proveedorId") REFERENCES "Proveedor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCuentaProveedor" ADD CONSTRAINT "MovimientoCuentaProveedor_compraId_fkey" FOREIGN KEY ("compraId") REFERENCES "Compra"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCuentaProveedor" ADD CONSTRAINT "MovimientoCuentaProveedor_pagoId_fkey" FOREIGN KEY ("pagoId") REFERENCES "PagoProveedor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConteoInventario" ADD CONSTRAINT "ConteoInventario_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConteoInventario" ADD CONSTRAINT "ConteoInventario_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConteoInventarioDetalle" ADD CONSTRAINT "ConteoInventarioDetalle_conteoInventarioId_fkey" FOREIGN KEY ("conteoInventarioId") REFERENCES "ConteoInventario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConteoInventarioDetalle" ADD CONSTRAINT "ConteoInventarioDetalle_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCaja" ADD CONSTRAINT "MovimientoCaja_barberiaId_fkey" FOREIGN KEY ("barberiaId") REFERENCES "Barberia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCaja" ADD CONSTRAINT "MovimientoCaja_sucursalId_fkey" FOREIGN KEY ("sucursalId") REFERENCES "Sucursal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCaja" ADD CONSTRAINT "MovimientoCaja_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCaja" ADD CONSTRAINT "MovimientoCaja_barberoId_fkey" FOREIGN KEY ("barberoId") REFERENCES "Barbero"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCaja" ADD CONSTRAINT "MovimientoCaja_servicioId_fkey" FOREIGN KEY ("servicioId") REFERENCES "Servicio"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCaja" ADD CONSTRAINT "MovimientoCaja_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TechnicalAuditLog" ADD CONSTRAINT "TechnicalAuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeedBatchEntity" ADD CONSTRAINT "SeedBatchEntity_seedBatchId_fkey" FOREIGN KEY ("seedBatchId") REFERENCES "SeedBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
