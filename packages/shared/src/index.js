"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_BANNER_PHRASE_LENGTH = exports.servicioSchema = exports.barberoSchema = exports.clienteSchema = exports.updateSucursalSchema = exports.createSucursalSchema = exports.updateBarberiaSchema = exports.createBarberiaSchema = exports.reactivateAccountSubscriptionSchema = exports.cancelAccountSubscriptionSchema = exports.changeAccountPlanSchema = exports.createMercadoPagoPreferenceSchema = exports.createMercadoPagoSubscriptionSchema = exports.registerSchema = exports.RESERVED_PUBLIC_SUBDOMAINS = exports.revokeTrustedDeviceSchema = exports.twoFactorTotpSetupConfirmSchema = exports.twoFactorVerifySchema = exports.loginSchema = exports.conteoInventarioEstadoSchema = exports.movimientoCuentaProveedorTipoSchema = exports.movimientoCuentaClienteTipoSchema = exports.compraEstadoSchema = exports.movimientoInventarioOrigenSchema = exports.movimientoInventarioTipoSchema = exports.unidadMedidaSchema = exports.productoTipoInventarioSchema = exports.movimientoEstadoSchema = exports.medioPagoSchema = exports.movimientoCategoriaSchema = exports.movimientoTipoSchema = exports.itemTipoSchema = exports.ventaEstadoSchema = exports.cobroEstadoSchema = exports.atencionEstadoSchema = exports.turnoEstadoSchema = exports.paidPlanIdSchema = exports.planPriceBillingCycleSchema = exports.billingCycleSchema = exports.accountPlanChangeStatusSchema = exports.paymentProviderSchema = exports.subscriptionStatusSchema = exports.mercadoPagoCountrySchema = exports.countryCodeSchema = exports.accountFeatureSchema = exports.accountPlanSchema = exports.appPermissionSchema = exports.twoFactorMethodSchema = exports.platformRoleSchema = exports.userRoleSchema = void 0;
exports.defaultPlanPriceCatalog = exports.accountPlanFeatures = exports.accountPlanLimits = exports.appModules = exports.rolePermissions = exports.trustedDeviceHeaderName = exports.conteoInventarioSchema = exports.conteoInventarioDetalleSchema = exports.pagoProveedorSchema = exports.compraSchema = exports.compraDetalleSchema = exports.cobroClienteSchema = exports.ventaPatchSchema = exports.ventaSchema = exports.ventaItemSchema = exports.ajusteInventarioSchema = exports.movimientoCajaSchema = exports.turnoPatchSchema = exports.turnoSchema = exports.productoPatchSchema = exports.productoSchema = exports.proveedorSchema = exports.professionalAvailabilityAssignmentSchema = exports.professionalAvailabilityRangeSchema = exports.professionalServiceAssignmentSchema = exports.publicWhatsappLeadCreateSchema = exports.publicBookingRequestCreateSchema = exports.publicBookingConfirmationSchema = exports.publicBookingHoldCreateSchema = exports.publicBookingAvailabilityQuerySchema = exports.publicBookingSettingsSchema = exports.appointmentSettingsSchema = exports.landingConfigSchema = exports.landingGalleryItemSchema = exports.landingSlugSchema = exports.preferredContactChannelSchema = exports.clienteSourceSchema = exports.publicBookingLeadStatusSchema = exports.publicBookingHoldStatusSchema = exports.publicBookingRequestStatusSchema = exports.publicBookingBranchModeSchema = exports.appointmentOverlapPolicySchema = exports.publicBookingModeSchema = void 0;
exports.formatLocalDateInputValue = formatLocalDateInputValue;
exports.formatUtcDateInputValue = formatUtcDateInputValue;
exports.formatUtcTimeInputValue = formatUtcTimeInputValue;
exports.buildUtcDateTimeValue = buildUtcDateTimeValue;
exports.normalizeReferralCode = normalizeReferralCode;
exports.resolveRegisterPlanParam = resolveRegisterPlanParam;
exports.buildRegisterPlanParam = buildRegisterPlanParam;
exports.buildRegisterPath = buildRegisterPath;
exports.buildReferralInvitationPath = buildReferralInvitationPath;
exports.buildReferralPlanSelectionPath = buildReferralPlanSelectionPath;
exports.resolveRegisterEntry = resolveRegisterEntry;
exports.normalizeCountryCode = normalizeCountryCode;
exports.isReservedPublicSubdomain = isReservedPublicSubdomain;
exports.validateLandingSlug = validateLandingSlug;
exports.resolveLandingSlugFromHost = resolveLandingSlugFromHost;
exports.buildPublicLandingUrl = buildPublicLandingUrl;
exports.normalizeWhatsappPhone = normalizeWhatsappPhone;
exports.buildWhatsappBookingMessage = buildWhatsappBookingMessage;
exports.buildWhatsappBookingUrl = buildWhatsappBookingUrl;
exports.canAccessPermission = canAccessPermission;
exports.hasAccountFeature = hasAccountFeature;
exports.canUseFeature = canUseFeature;
exports.getAccountPlanLimit = getAccountPlanLimit;
exports.accountPlanRequiresPayment = accountPlanRequiresPayment;
exports.resolvePlanPriceCatalog = resolvePlanPriceCatalog;
exports.readPlanPriceCatalogFromEnv = readPlanPriceCatalogFromEnv;
exports.getPlanCyclePrice = getPlanCyclePrice;
exports.getPlanMonthlyEquivalentPrice = getPlanMonthlyEquivalentPrice;
exports.getPlanAnnualSavingsPercentage = getPlanAnnualSavingsPercentage;
exports.subscriptionAllowsDashboardAccess = subscriptionAllowsDashboardAccess;
exports.supportsMercadoPagoCountry = supportsMercadoPagoCountry;
exports.planIdToAccountPlan = planIdToAccountPlan;
exports.accountPlanToPaidPlanId = accountPlanToPaidPlanId;
exports.getAccountPlanTier = getAccountPlanTier;
exports.compareAccountPlanTier = compareAccountPlanTier;
const zod_1 = require("zod");
__exportStar(require("./notifications"), exports);
const optionalNullableString = zod_1.z.string().optional().nullable();
function normalizeToken(value) {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase();
}
function formatLocalDateInputValue(value) {
    const date = value instanceof Date ? value : new Date(value);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}
function formatUtcDateInputValue(value) {
    const date = value instanceof Date ? value : new Date(value);
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}
function formatUtcTimeInputValue(value) {
    const date = value instanceof Date ? value : new Date(value);
    const hours = String(date.getUTCHours()).padStart(2, '0');
    const minutes = String(date.getUTCMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
}
function buildUtcDateTimeValue(date, time) {
    return `${date}T${time}:00.000Z`;
}
function normalizeReferralCode(value) {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
}
function resolveRegisterPlanParam(value) {
    if (!value) {
        return null;
    }
    const normalized = normalizeToken(value).replace(/\s+/g, '_');
    switch (normalized) {
        case 'inicial':
        case 'initial':
        case 'initial_plan':
            return 'INITIAL';
        case 'pro':
        case 'professional':
        case 'professional_monthly':
        case 'professional_annual':
            return 'PROFESSIONAL';
        case 'multi':
        case 'multi_branch':
        case 'multi_branch_monthly':
        case 'multi_branch_annual':
            return 'MULTI_BRANCH';
        default:
            return null;
    }
}
function buildRegisterPlanParam(plan) {
    switch (plan) {
        case 'INITIAL':
            return 'inicial';
        case 'PROFESSIONAL':
            return 'pro';
        case 'MULTI_BRANCH':
            return 'multi';
        default:
            return 'pro';
    }
}
function buildRegisterPath(options) {
    const params = new URLSearchParams();
    params.set('plan', buildRegisterPlanParam(options.plan));
    const referralCode = normalizeReferralCode(options.referralCode ?? '');
    if (referralCode) {
        params.set('ref', referralCode);
    }
    return `/register?${params.toString()}`;
}
function buildReferralInvitationPath(referralCode) {
    const normalizedCode = normalizeReferralCode(referralCode ?? '');
    if (!normalizedCode) {
        return '/';
    }
    const params = new URLSearchParams({ ref: normalizedCode });
    return `/?${params.toString()}`;
}
function buildReferralPlanSelectionPath(referralCode) {
    return `${buildReferralInvitationPath(referralCode)}#planes`;
}
function resolveRegisterEntry(search) {
    const params = typeof search === 'string'
        ? new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
        : search;
    const referralCode = normalizeReferralCode(params.get('ref') ?? '');
    const plan = resolveRegisterPlanParam(params.get('plan'));
    return {
        plan,
        referralCode,
        redirectTo: plan ? null : buildReferralPlanSelectionPath(referralCode),
    };
}
const countryCodeAliases = {
    ar: 'AR',
    argentina: 'AR',
    uy: 'UY',
    uruguay: 'UY',
    cl: 'CL',
    chile: 'CL',
};
function normalizeCountryCode(input) {
    if (!input) {
        return 'AR';
    }
    const trimmed = input.trim();
    const normalized = normalizeToken(trimmed).replace(/\s+/g, '');
    const aliased = countryCodeAliases[normalized];
    if (aliased) {
        return aliased;
    }
    return trimmed.toUpperCase();
}
exports.userRoleSchema = zod_1.z.enum(['OWNER', 'ADMIN', 'BARBERO', 'CAJERO', 'STOCK']);
exports.platformRoleSchema = zod_1.z.enum(['USER', 'SUPERADMIN']);
exports.twoFactorMethodSchema = zod_1.z.enum(['TOTP', 'EMAIL']);
exports.appPermissionSchema = zod_1.z.enum([
    'dashboard',
    'appointments',
    'barbers',
    'sales',
    'services',
    'inventory',
    'cash',
    'customers',
    'purchases',
    'suppliers',
    'reports',
    'settings',
]);
exports.accountPlanSchema = zod_1.z.enum(['INITIAL', 'PROFESSIONAL', 'MULTI_BRANCH']);
exports.accountFeatureSchema = zod_1.z.enum(['ADVANCED_INVENTORY', 'PURCHASING', 'CUSTOM_BRANDING', 'PUBLIC_BOOKING', 'MULTI_BRANCH', 'ACCOUNT_LANDING', 'PROFESSIONAL_SERVICE_ASSIGNMENT', 'MULTI_BRANCH_LANDING']);
exports.countryCodeSchema = zod_1.z.string().trim().min(2).max(2).transform((value) => value.toUpperCase());
exports.mercadoPagoCountrySchema = zod_1.z.enum(['AR', 'UY', 'CL']);
exports.subscriptionStatusSchema = zod_1.z.enum(['TRIAL', 'PENDING_PAYMENT', 'PENDING_ACTIVATION', 'ACTIVE', 'PAST_DUE', 'GRACE_PERIOD', 'PAYMENT_FAILED', 'SUSPENDED', 'CANCELLED']);
exports.paymentProviderSchema = zod_1.z.enum(['MERCADO_PAGO', 'MANUAL']);
exports.accountPlanChangeStatusSchema = zod_1.z.enum(['NONE', 'UPGRADE_PENDING', 'DOWNGRADE_SCHEDULED', 'CANCELLATION_SCHEDULED', 'CANCELLED', 'REACTIVATION_PENDING']);
exports.billingCycleSchema = zod_1.z.enum(['monthly']);
exports.planPriceBillingCycleSchema = zod_1.z.enum(['monthly', 'annual']);
exports.paidPlanIdSchema = zod_1.z.enum(['professional_monthly', 'multi_branch_monthly']);
exports.turnoEstadoSchema = zod_1.z.enum(['PENDIENTE', 'CONFIRMADO', 'EN_ATENCION', 'ATENDIDO', 'CANCELADO', 'NO_ASISTIO', 'BLOQUEADO']);
exports.atencionEstadoSchema = zod_1.z.enum(['PENDIENTE', 'EN_ATENCION', 'ATENDIDO', 'CANCELADO', 'NO_ASISTIO']);
exports.cobroEstadoSchema = zod_1.z.enum(['PENDIENTE', 'COBRADO', 'NO_APLICA']);
exports.ventaEstadoSchema = zod_1.z.enum(['BORRADOR', 'CONFIRMADA', 'COBRADA', 'COBRADA_PARCIAL', 'ANULADA']);
exports.itemTipoSchema = zod_1.z.enum(['SERVICIO', 'PRODUCTO', 'AJUSTE', 'DESCUENTO']);
exports.movimientoTipoSchema = zod_1.z.enum(['INGRESO', 'EGRESO']);
exports.movimientoCategoriaSchema = zod_1.z.enum([
    'SERVICIO',
    'PRODUCTO',
    'SUELDO',
    'ALQUILER',
    'INSUMOS',
    'COMISION',
    'RETIRO',
    'COBRO_CLIENTE',
    'PAGO_PROVEEDOR',
    'AJUSTE',
    'OTRO',
]);
exports.medioPagoSchema = zod_1.z.enum([
    'EFECTIVO',
    'POSTNET',
    'TARJETA_DEBITO',
    'TARJETA_CREDITO',
    'TRANSFERENCIA',
    'MERCADO_PAGO',
    'CUENTA_CORRIENTE',
    'OTRO',
]);
exports.movimientoEstadoSchema = zod_1.z.enum(['CONFIRMADO', 'PENDIENTE', 'ANULADO']);
exports.productoTipoInventarioSchema = zod_1.z.enum(['RETAIL', 'CONSUMO_INTERNO', 'HERRAMIENTA_EQUIPO', 'SUMINISTRO']);
exports.unidadMedidaSchema = zod_1.z.enum(['UNIDAD', 'ML', 'LITRO', 'GRAMO', 'KG', 'PAQUETE', 'CAJA']);
exports.movimientoInventarioTipoSchema = zod_1.z.enum([
    'ENTRADA',
    'SALIDA',
    'AJUSTE_POSITIVO',
    'AJUSTE_NEGATIVO',
    'CONTEO_FISICO',
    'DEVOLUCION_CLIENTE',
    'DEVOLUCION_PROVEEDOR',
]);
exports.movimientoInventarioOrigenSchema = zod_1.z.enum(['COMPRA', 'VENTA', 'AJUSTE_MANUAL', 'CONTEO', 'MIGRACION_INICIAL', 'DEVOLUCION']);
exports.compraEstadoSchema = zod_1.z.enum(['BORRADOR', 'CONFIRMADA', 'ANULADA']);
exports.movimientoCuentaClienteTipoSchema = zod_1.z.enum(['VENTA_A_CREDITO', 'COBRO', 'AJUSTE_DEBE', 'AJUSTE_HABER', 'ANULACION']);
exports.movimientoCuentaProveedorTipoSchema = zod_1.z.enum(['COMPRA_A_CREDITO', 'PAGO', 'AJUSTE_DEBE', 'AJUSTE_HABER', 'ANULACION']);
exports.conteoInventarioEstadoSchema = zod_1.z.enum(['BORRADOR', 'CONFIRMADO', 'ANULADO']);
exports.loginSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string().min(6),
});
exports.twoFactorVerifySchema = zod_1.z.object({
    challengeId: zod_1.z.string().cuid(),
    code: zod_1.z.string().trim().min(4).max(32),
    trustDevice: zod_1.z.boolean().optional().default(false),
    deviceLabel: zod_1.z.string().trim().max(80).optional().nullable(),
});
exports.twoFactorTotpSetupConfirmSchema = zod_1.z.object({
    challengeId: zod_1.z.string().cuid(),
    code: zod_1.z.string().trim().min(6).max(12),
});
exports.revokeTrustedDeviceSchema = zod_1.z.object({
    deviceId: zod_1.z.string().cuid(),
});
const registerPlanAliases = {
    inicial: 'INITIAL',
    initial: 'INITIAL',
    pro: 'PROFESSIONAL',
    professional: 'PROFESSIONAL',
    professional_monthly: 'PROFESSIONAL',
    professional_annual: 'PROFESSIONAL',
    multi: 'MULTI_BRANCH',
    multi_branch: 'MULTI_BRANCH',
    multi_branch_monthly: 'MULTI_BRANCH',
    multi_branch_annual: 'MULTI_BRANCH',
    initial_plan: 'INITIAL',
};
const registerCountryAliases = {
    ...countryCodeAliases,
    mx: 'MX',
    mexico: 'MX',
    co: 'CO',
    colombia: 'CO',
    es: 'ES',
    espana: 'ES',
    us: 'US',
    estadosunidos: 'US',
    estados_unidos: 'US',
    unitedstates: 'US',
};
exports.RESERVED_PUBLIC_SUBDOMAINS = [
    'www',
    'api',
    'app',
    'admin',
    'login',
    'checkout',
    'static',
    'cdn',
    'status',
    'docs',
    'help',
    'soporte',
    'dev',
    'test',
    'staging',
    'sandbox',
    'barberos',
    'landing',
];
const reservedPublicSubdomainSet = new Set(exports.RESERVED_PUBLIC_SUBDOMAINS);
const landingSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const reservedLandingSlugMessage = 'Ese nombre está reservado para la plataforma. Probá con el nombre de tu barbería.';
const invalidLandingSlugMessage = 'El slug solo puede tener letras minúsculas, números y guiones.';
const internalUploadPathPattern = /^\/uploads\/[a-zA-Z0-9/_-]+\.(jpg|jpeg|png|webp)$/i;
const optionalAssetReferenceSchema = zod_1.z.string().trim().superRefine((value, context) => {
    if (!value) {
        return;
    }
    if (internalUploadPathPattern.test(value)) {
        return;
    }
    const parsed = zod_1.z.string().url().safeParse(value);
    if (!parsed.success) {
        context.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            message: 'Invalid url',
        });
    }
}).optional().or(zod_1.z.literal('')).nullable();
function normalizeLandingSlugCandidate(slug) {
    return slug.trim().toLowerCase();
}
function normalizeHostname(hostname) {
    return hostname.trim().toLowerCase().replace(/:\d+$/, '');
}
function isLocalHostname(hostname) {
    return hostname === 'localhost' || hostname === '127.0.0.1';
}
function isReservedPublicSubdomain(slug) {
    const normalized = normalizeLandingSlugCandidate(slug);
    return normalized.length > 0 && reservedPublicSubdomainSet.has(normalized);
}
function validateLandingSlug(slug) {
    const normalized = normalizeLandingSlugCandidate(slug);
    if (!normalized) {
        return { ok: false, message: 'El slug es obligatorio.' };
    }
    if (normalized.length < 3 || normalized.length > 50) {
        return { ok: false, message: 'El slug debe tener entre 3 y 50 caracteres.' };
    }
    if (!landingSlugPattern.test(normalized)) {
        return { ok: false, message: invalidLandingSlugMessage };
    }
    if (isReservedPublicSubdomain(normalized)) {
        return { ok: false, message: reservedLandingSlugMessage };
    }
    return { ok: true, slug: normalized };
}
function resolveLandingSlugFromHost(hostname, options) {
    const normalizedHost = normalizeHostname(hostname);
    const baseDomain = normalizeHostname(options?.baseDomain ?? 'barberos.fashion');
    if (!normalizedHost || isLocalHostname(normalizedHost) || normalizedHost === baseDomain) {
        return null;
    }
    const suffix = `.${baseDomain}`;
    if (!normalizedHost.endsWith(suffix)) {
        return null;
    }
    const candidate = normalizedHost.slice(0, -suffix.length);
    if (!candidate || candidate.includes('.')) {
        return null;
    }
    const validation = validateLandingSlug(candidate);
    return validation.ok ? validation.slug : null;
}
function buildPublicLandingUrl(slug, options) {
    const validation = validateLandingSlug(slug);
    if (!validation.ok) {
        return null;
    }
    if (options?.useSubdomain) {
        const baseDomain = normalizeHostname(options.baseDomain ?? 'barberos.fashion');
        return `https://${validation.slug}.${baseDomain}`;
    }
    const pathPrefix = `/${(options?.pathPrefix ?? 'landing').replace(/^\/+|\/+$/g, '')}`;
    const localOrigin = options?.localOrigin?.trim().replace(/\/+$/, '') || null;
    return localOrigin ? `${localOrigin}${pathPrefix}/${validation.slug}` : `${pathPrefix}/${validation.slug}`;
}
const registerPlanSchema = zod_1.z.string().trim().transform((value, context) => {
    const normalized = normalizeToken(value).replace(/\s+/g, '_');
    const mappedPlan = registerPlanAliases[normalized];
    if (mappedPlan) {
        return mappedPlan;
    }
    const upperValue = value.toUpperCase();
    const parsedAccountPlan = exports.accountPlanSchema.safeParse(upperValue);
    if (parsedAccountPlan.success) {
        return parsedAccountPlan.data;
    }
    context.addIssue({
        code: zod_1.z.ZodIssueCode.custom,
        message: 'El plan seleccionado no es válido.',
    });
    return zod_1.z.NEVER;
});
const registerCountryCodeSchema = zod_1.z.string().trim().transform((value, context) => {
    const normalized = normalizeToken(value).replace(/\s+/g, '');
    const aliasValue = registerCountryAliases[normalized];
    const candidate = aliasValue ?? normalizeCountryCode(value);
    if (candidate) {
        const parsedCountryCode = exports.countryCodeSchema.safeParse(candidate);
        if (parsedCountryCode.success) {
            return parsedCountryCode.data;
        }
    }
    context.addIssue({
        code: zod_1.z.ZodIssueCode.custom,
        message: 'El país seleccionado no es válido.',
    });
    return zod_1.z.NEVER;
});
exports.registerSchema = zod_1.z.object({
    nombre: zod_1.z.string().trim().min(2, 'Falta completar el nombre.'),
    apellido: zod_1.z.string().trim().min(2, 'Falta completar el apellido.').optional().default('Owner'),
    email: zod_1.z.string().email(),
    telefono: zod_1.z.string().trim().min(6, 'Falta completar el teléfono.'),
    businessName: zod_1.z.string().trim().min(2, 'Falta completar el nombre comercial.'),
    countryCode: registerCountryCodeSchema.default('AR'),
    plan: registerPlanSchema,
    password: zod_1.z.string().min(6, 'La contraseña debe tener al menos 6 caracteres.'),
    referralCode: zod_1.z.union([zod_1.z.string(), zod_1.z.undefined()]).transform((value) => {
        const normalized = normalizeReferralCode(value ?? '');
        return normalized.length > 0 ? normalized : undefined;
    }).optional(),
});
exports.createMercadoPagoSubscriptionSchema = zod_1.z.object({
    accountId: zod_1.z.string().min(1),
    planId: exports.paidPlanIdSchema,
    billingCycle: exports.billingCycleSchema,
    country: zod_1.z.string().trim().transform((value, context) => {
        const normalized = normalizeCountryCode(value);
        const parsedCountry = exports.mercadoPagoCountrySchema.safeParse(normalized);
        if (parsedCountry.success) {
            return parsedCountry.data;
        }
        context.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            message: 'El país seleccionado no es válido.',
        });
        return zod_1.z.NEVER;
    }),
});
exports.createMercadoPagoPreferenceSchema = exports.createMercadoPagoSubscriptionSchema;
exports.changeAccountPlanSchema = zod_1.z.object({
    accountId: zod_1.z.string().min(1),
    targetPlan: exports.accountPlanSchema,
    billingCycle: exports.billingCycleSchema.default('monthly'),
    country: zod_1.z.string().trim().transform((value, context) => {
        const normalized = normalizeCountryCode(value);
        const parsedCountry = exports.countryCodeSchema.safeParse(normalized);
        if (parsedCountry.success) {
            return parsedCountry.data;
        }
        context.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            message: 'El país seleccionado no es válido.',
        });
        return zod_1.z.NEVER;
    }),
});
exports.cancelAccountSubscriptionSchema = zod_1.z.object({
    accountId: zod_1.z.string().min(1),
});
exports.reactivateAccountSubscriptionSchema = zod_1.z.object({
    accountId: zod_1.z.string().min(1),
});
exports.createBarberiaSchema = zod_1.z.object({
    nombre: zod_1.z.string().min(2),
    razonSocial: zod_1.z.string().optional(),
    cuit: zod_1.z.string().optional(),
    telefono: zod_1.z.string().optional(),
    email: zod_1.z.string().email().optional().or(zod_1.z.literal('')),
    direccion: zod_1.z.string().optional(),
    ciudad: zod_1.z.string().optional(),
    provincia: zod_1.z.string().optional(),
    pais: zod_1.z.string().min(2).default('Argentina'),
});
exports.updateBarberiaSchema = exports.createBarberiaSchema;
exports.createSucursalSchema = zod_1.z.object({
    nombre: zod_1.z.string().min(2),
    telefono: zod_1.z.string().optional(),
    direccion: zod_1.z.string().optional(),
});
exports.updateSucursalSchema = exports.createSucursalSchema;
exports.clienteSchema = zod_1.z.object({
    nombre: zod_1.z.string().min(2),
    apellido: zod_1.z.string().min(2),
    telefono: zod_1.z.string().min(6),
    email: zod_1.z.string().email().optional().or(zod_1.z.literal('')),
    fechaNacimiento: optionalNullableString,
    observaciones: optionalNullableString,
    source: zod_1.z.enum(['ADMIN', 'PUBLIC_LANDING', 'WHATSAPP', 'IMPORT']).optional().default('ADMIN'),
    acceptsTransactionalNotifications: zod_1.z.boolean().optional().default(true),
    acceptsMarketingNotifications: zod_1.z.boolean().optional().default(false),
    preferredChannel: zod_1.z.enum(['WHATSAPP', 'EMAIL', 'SMS']).optional().nullable(),
});
exports.barberoSchema = zod_1.z.object({
    nombre: zod_1.z.string().min(2),
    apellido: zod_1.z.string().min(2),
    telefono: zod_1.z.string().min(6),
    email: zod_1.z.string().email().optional().or(zod_1.z.literal('')),
    fotoUrl: zod_1.z.string().url().optional().or(zod_1.z.literal('')).or(zod_1.z.null()),
    fotoMimeType: zod_1.z.enum(['image/jpeg', 'image/png', 'image/webp']).optional().nullable(),
    colorCalendario: zod_1.z.string().default('#a95d2d'),
    porcentajeComision: zod_1.z.number().min(0).max(100).default(0),
    activeForPublicBooking: zod_1.z.boolean().default(true),
    acceptsPublicBookings: zod_1.z.boolean().default(true),
    publicCanChoose: zod_1.z.boolean().default(true),
    maxSimultaneousAppointments: zod_1.z.number().int().positive().default(1),
    publicRole: optionalNullableString,
    bioShort: zod_1.z.string().trim().max(240).optional().nullable(),
    observaciones: optionalNullableString,
});
exports.servicioSchema = zod_1.z.object({
    nombre: zod_1.z.string().min(2),
    categoria: zod_1.z.string().min(2),
    duracionMinutos: zod_1.z.number().int().positive(),
    precio: zod_1.z.number().int().nonnegative(),
    descripcion: optionalNullableString,
    isPublicVisible: zod_1.z.boolean().default(true),
    isPublicBookable: zod_1.z.boolean().default(true),
    bufferAfterMinutes: zod_1.z.number().int().nonnegative().default(0),
    requiresApproval: zod_1.z.boolean().default(false),
    showPricePublicly: zod_1.z.boolean().default(true),
});
exports.MAX_BANNER_PHRASE_LENGTH = 90;
exports.publicBookingModeSchema = zod_1.z.enum(['WHATSAPP', 'CALENDAR_REQUEST', 'CALENDAR_AUTO']);
exports.appointmentOverlapPolicySchema = zod_1.z.enum(['BLOCK', 'WARN', 'ALLOW']);
exports.publicBookingBranchModeSchema = zod_1.z.enum(['CHOOSE_BRANCH', 'DEFAULT_BRANCH', 'AUTO_BY_AVAILABILITY']);
exports.publicBookingRequestStatusSchema = zod_1.z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED']);
exports.publicBookingHoldStatusSchema = zod_1.z.enum(['ACTIVE', 'CONFIRMED', 'EXPIRED', 'CANCELLED']);
exports.publicBookingLeadStatusSchema = zod_1.z.enum(['NEW', 'CONTACTED', 'CONVERTED', 'DISCARDED']);
exports.clienteSourceSchema = zod_1.z.enum(['ADMIN', 'PUBLIC_LANDING', 'WHATSAPP', 'IMPORT']);
exports.preferredContactChannelSchema = zod_1.z.enum(['WHATSAPP', 'EMAIL', 'SMS']);
function normalizeWhatsappPhone(value) {
    const normalized = (value ?? '').replace(/\D+/g, '');
    if (normalized.length < 8 || normalized.length > 15) {
        return null;
    }
    return normalized;
}
function buildWhatsappBookingMessage(params) {
    const lines = [
        'Hola, quiero coordinar una reserva desde la landing.',
        params.customerName?.trim() ? `Cliente: ${params.customerName.trim()}` : null,
        `Profesional: ${params.professionalName}`,
        `Servicios: ${params.serviceNames.join(', ')}`,
        `Duracion estimada: ${params.totalDurationMinutes} min`,
        `Total estimado: $${params.totalEstimatedPrice}`,
        params.branchName ? `Sucursal: ${params.branchName}` : null,
        params.branchAddress ? `Direccion: ${params.branchAddress}` : null,
        params.branchPhone ? `Telefono sucursal: ${params.branchPhone}` : null,
    ].filter((line) => Boolean(line));
    return lines.join('\n');
}
function buildWhatsappBookingUrl(phone, message) {
    const normalizedPhone = normalizeWhatsappPhone(phone);
    if (!normalizedPhone) {
        return null;
    }
    return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
}
exports.landingSlugSchema = zod_1.z.string().trim().min(3).max(50).superRefine((value, context) => {
    const validation = validateLandingSlug(value);
    if (!validation.ok) {
        context.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            message: validation.message,
        });
    }
}).transform((value) => normalizeLandingSlugCandidate(value));
exports.landingGalleryItemSchema = zod_1.z.object({
    imageUrl: optionalAssetReferenceSchema,
    title: zod_1.z.string().trim().max(80).optional().nullable(),
    subtitle: zod_1.z.string().trim().max(180).optional().nullable(),
});
exports.landingConfigSchema = zod_1.z.object({
    landingEnabled: zod_1.z.boolean(),
    bookingEnabled: zod_1.z.boolean().default(false),
    bookingMode: exports.publicBookingModeSchema.default('WHATSAPP'),
    bookingWhatsapp: zod_1.z.string().trim().max(40).optional().nullable(),
    bookingWhatsappText: zod_1.z.string().trim().max(500).optional().nullable(),
    showAboutSection: zod_1.z.boolean().default(true),
    showPrices: zod_1.z.boolean().default(true),
    showBarbers: zod_1.z.boolean().default(true),
    showServices: zod_1.z.boolean().default(true),
    showGallery: zod_1.z.boolean().default(true),
    showAddress: zod_1.z.boolean().default(true),
    showBookingButton: zod_1.z.boolean().default(true),
    showWhatsappButton: zod_1.z.boolean().default(true),
    landingSlug: exports.landingSlugSchema,
    landingTitle: zod_1.z.string().trim().max(120).optional().nullable(),
    landingSubtitle: zod_1.z.string().trim().max(180).optional().nullable(),
    landingBannerImageUrl: optionalAssetReferenceSchema,
    landingBannerPhrase: zod_1.z.string().trim().max(exports.MAX_BANNER_PHRASE_LENGTH).optional().nullable(),
    landingAboutEyebrow: zod_1.z.string().trim().max(80).optional().nullable(),
    landingAboutTitle: zod_1.z.string().trim().max(160).optional().nullable(),
    landingAboutText: zod_1.z.string().trim().max(2000).optional().nullable(),
    landingAboutMarca: zod_1.z.string().trim().max(160).optional().nullable(),
    landingAboutEquipo: zod_1.z.string().trim().max(160).optional().nullable(),
    landingAboutTurnos: zod_1.z.string().trim().max(160).optional().nullable(),
    landingPrimaryColor: zod_1.z.string().trim().max(20).optional().nullable(),
    landingWhatsapp: zod_1.z.string().trim().max(40).optional().nullable(),
    landingInstagram: zod_1.z.string().trim().url().optional().or(zod_1.z.literal('')).nullable(),
    landingFacebook: zod_1.z.string().trim().url().optional().or(zod_1.z.literal('')).nullable(),
    landingTiktok: zod_1.z.string().trim().url().optional().or(zod_1.z.literal('')).nullable(),
    landingWebsite: zod_1.z.string().trim().url().optional().or(zod_1.z.literal('')).nullable(),
    landingEmail: zod_1.z.string().trim().email().optional().or(zod_1.z.literal('')).nullable(),
    landingPhone: zod_1.z.string().trim().max(40).optional().nullable(),
    landingAddress: zod_1.z.string().trim().max(160).optional().nullable(),
    landingCity: zod_1.z.string().trim().max(80).optional().nullable(),
    landingProvince: zod_1.z.string().trim().max(80).optional().nullable(),
    galleryItems: zod_1.z.array(exports.landingGalleryItemSchema).max(3).default([]),
}).superRefine((value, context) => {
    if (value.bookingEnabled && value.bookingMode === 'WHATSAPP' && !normalizeWhatsappPhone(value.bookingWhatsapp)) {
        context.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            path: ['bookingWhatsapp'],
            message: 'Ingresá un WhatsApp válido en formato internacional para usar reservas por WhatsApp.',
        });
    }
});
exports.appointmentSettingsSchema = zod_1.z.object({
    appointmentOverlapPolicy: exports.appointmentOverlapPolicySchema.default('BLOCK'),
    appointmentGridIntervalMinutes: zod_1.z.union([zod_1.z.literal(15), zod_1.z.literal(30)]).default(15),
    appointmentDefaultStatus: exports.turnoEstadoSchema.default('PENDIENTE'),
    createDraftSaleFromAppointment: zod_1.z.boolean().default(false),
});
exports.publicBookingSettingsSchema = zod_1.z.object({
    publicBookingHoldMinutes: zod_1.z.number().int().min(5).max(30).default(10),
    publicBookingDefaultAppointmentStatus: exports.turnoEstadoSchema.default('PENDIENTE'),
    publicBookingCreateDraftSale: zod_1.z.boolean().default(false),
    publicBookingAllowChooseBranch: zod_1.z.boolean().default(true),
    publicBookingAllowChooseBarber: zod_1.z.boolean().default(true),
    publicBookingAllowAnyBarber: zod_1.z.boolean().default(false),
    publicBookingBranchMode: exports.publicBookingBranchModeSchema.default('CHOOSE_BRANCH'),
    defaultSucursalId: zod_1.z.string().cuid().optional().nullable(),
    publicBookingRequirePhone: zod_1.z.boolean().default(true),
    publicBookingRequireEmail: zod_1.z.boolean().default(false),
    publicBookingRequireTransactionalConsent: zod_1.z.boolean().default(true),
    publicBookingAskMarketingConsent: zod_1.z.boolean().default(true),
});
const publicBookingSelectedServiceIdsSchema = zod_1.z.preprocess((value) => {
    if (Array.isArray(value)) {
        return value
            .flatMap((entry) => (typeof entry === 'string' ? entry.split(',') : []))
            .map((entry) => entry.trim())
            .filter(Boolean);
    }
    if (typeof value === 'string') {
        return value.split(',').map((entry) => entry.trim()).filter(Boolean);
    }
    return value;
}, zod_1.z.array(zod_1.z.string().cuid()).min(1).optional());
function withPublicBookingServiceSelection(shape, options) {
    return zod_1.z.object({
        ...shape,
        serviceId: zod_1.z.string().cuid().optional(),
        serviceIds: publicBookingSelectedServiceIdsSchema,
    }).transform((value) => {
        const serviceIds = value.serviceIds && value.serviceIds.length > 0
            ? Array.from(new Set(value.serviceIds))
            : value.serviceId
                ? [value.serviceId]
                : [];
        return {
            ...value,
            serviceId: value.serviceId ?? serviceIds[0],
            serviceIds,
        };
    }).superRefine((value, context) => {
        if (options?.required !== false && (!value.serviceId || value.serviceIds.length === 0)) {
            context.addIssue({
                code: zod_1.z.ZodIssueCode.custom,
                message: 'Debes elegir al menos un servicio.',
                path: ['serviceId'],
            });
        }
    });
}
exports.publicBookingAvailabilityQuerySchema = withPublicBookingServiceSelection({
    sucursalId: zod_1.z.string().cuid().optional(),
    barberId: zod_1.z.string().cuid().optional(),
    date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    anyBarber: zod_1.z.union([zod_1.z.literal('true'), zod_1.z.literal('false'), zod_1.z.boolean()]).optional().transform((value) => value === true || value === 'true'),
});
exports.publicBookingHoldCreateSchema = withPublicBookingServiceSelection({
    sucursalId: zod_1.z.string().cuid(),
    barberId: zod_1.z.string().cuid().optional().nullable(),
    startsAt: zod_1.z.string().datetime(),
    customerName: zod_1.z.string().trim().min(2).optional().nullable(),
    customerPhone: zod_1.z.string().trim().min(6).optional().nullable(),
    anyBarber: zod_1.z.boolean().optional().default(false),
});
exports.publicBookingConfirmationSchema = withPublicBookingServiceSelection({
    holdId: zod_1.z.string().cuid(),
    customerName: zod_1.z.string().trim().min(2),
    customerPhone: zod_1.z.string().trim().min(6),
    customerEmail: zod_1.z.string().trim().email().optional().or(zod_1.z.literal('')).nullable(),
    acceptsTransactionalNotifications: zod_1.z.boolean(),
    acceptsMarketingNotifications: zod_1.z.boolean().optional().default(false),
    preferredChannel: exports.preferredContactChannelSchema.optional().nullable(),
}, { required: false });
exports.publicBookingRequestCreateSchema = withPublicBookingServiceSelection({
    sucursalId: zod_1.z.string().cuid(),
    barberId: zod_1.z.string().cuid().optional().nullable(),
    requestedStartsAt: zod_1.z.string().datetime(),
    customerName: zod_1.z.string().trim().min(2),
    customerPhone: zod_1.z.string().trim().min(6),
    customerEmail: zod_1.z.string().trim().email().optional().or(zod_1.z.literal('')).nullable(),
    message: zod_1.z.string().trim().max(500).optional().or(zod_1.z.literal('')).nullable(),
    acceptsTransactionalNotifications: zod_1.z.boolean(),
    acceptsMarketingNotifications: zod_1.z.boolean().optional().default(false),
    preferredChannel: exports.preferredContactChannelSchema.optional().nullable(),
    anyBarber: zod_1.z.boolean().optional().default(false),
});
exports.publicWhatsappLeadCreateSchema = zod_1.z.object({
    serviceId: zod_1.z.string().cuid().optional().nullable(),
    serviceIds: publicBookingSelectedServiceIdsSchema.nullable().optional(),
    sucursalId: zod_1.z.string().cuid().optional().nullable(),
    barberId: zod_1.z.string().cuid().optional().nullable(),
    requestedStartsAt: zod_1.z.string().datetime().optional().nullable(),
    customerName: zod_1.z.string().trim().min(2).optional().or(zod_1.z.literal('')).nullable(),
    customerPhone: zod_1.z.string().trim().min(6).optional().or(zod_1.z.literal('')).nullable(),
    customerEmail: zod_1.z.string().trim().email().optional().or(zod_1.z.literal('')).nullable(),
    message: zod_1.z.string().trim().min(2).max(1000),
}).transform((value) => ({
    ...value,
    serviceIds: value.serviceIds && value.serviceIds.length > 0
        ? Array.from(new Set(value.serviceIds))
        : value.serviceId
            ? [value.serviceId]
            : [],
}));
exports.professionalServiceAssignmentSchema = zod_1.z.object({
    professionalId: zod_1.z.string().min(1),
    serviceIds: zod_1.z.array(zod_1.z.string().min(1)).default([]),
});
exports.professionalAvailabilityRangeSchema = zod_1.z.object({
    dayOfWeek: zod_1.z.number().int().min(0).max(6),
    startTime: zod_1.z.string().regex(/^\d{2}:\d{2}$/),
    endTime: zod_1.z.string().regex(/^\d{2}:\d{2}$/),
});
exports.professionalAvailabilityAssignmentSchema = zod_1.z.object({
    professionalId: zod_1.z.string().min(1),
    availability: zod_1.z.array(exports.professionalAvailabilityRangeSchema).default([]),
});
exports.proveedorSchema = zod_1.z.object({
    nombre: zod_1.z.string().min(2),
    cuit: zod_1.z.string().optional().or(zod_1.z.literal('')),
    condicionIva: zod_1.z.string().optional().or(zod_1.z.literal('')),
    telefono: zod_1.z.string().optional().or(zod_1.z.literal('')),
    email: zod_1.z.string().email().optional().or(zod_1.z.literal('')),
    direccion: zod_1.z.string().optional().or(zod_1.z.literal('')),
    contacto: zod_1.z.string().optional().or(zod_1.z.literal('')),
    observaciones: optionalNullableString,
    activo: zod_1.z.boolean().default(true),
});
const productoBaseSchema = zod_1.z.object({
    nombre: zod_1.z.string().min(2),
    marca: zod_1.z.string().optional().or(zod_1.z.literal('')),
    descripcion: zod_1.z.string().optional().or(zod_1.z.literal('')),
    categoria: zod_1.z.string().min(2),
    tipoInventario: exports.productoTipoInventarioSchema.default('RETAIL'),
    proveedorPrincipalId: zod_1.z.string().cuid().optional().nullable(),
    codigoInterno: zod_1.z.string().optional().or(zod_1.z.literal('')),
    codigoBarras: zod_1.z.string().optional().or(zod_1.z.literal('')),
    unidadMedida: exports.unidadMedidaSchema.default('UNIDAD'),
    precioCompra: zod_1.z.number().int().nonnegative(),
    precioVenta: zod_1.z.number().int().nonnegative(),
    stockInicial: zod_1.z.number().int().nonnegative().default(0),
    stockMinimo: zod_1.z.number().int().nonnegative(),
    stockMaximo: zod_1.z.number().int().nonnegative().optional().nullable(),
    ubicacion: zod_1.z.string().optional().or(zod_1.z.literal('')),
    fechaVencimiento: zod_1.z.string().optional().nullable(),
    activo: zod_1.z.boolean().default(true),
    permiteVenta: zod_1.z.boolean().default(true),
    controlaStock: zod_1.z.boolean().default(true),
    esConsumoInterno: zod_1.z.boolean().default(false),
    observaciones: optionalNullableString,
});
exports.productoSchema = productoBaseSchema.superRefine((value, context) => {
    if (value.stockMaximo !== null && value.stockMaximo !== undefined && value.stockMaximo < value.stockMinimo) {
        context.addIssue({ code: zod_1.z.ZodIssueCode.custom, path: ['stockMaximo'], message: 'El stock máximo no puede ser menor al stock mínimo' });
    }
    if (value.permiteVenta && value.precioVenta < 0) {
        context.addIssue({ code: zod_1.z.ZodIssueCode.custom, path: ['precioVenta'], message: 'El precio de venta debe ser mayor o igual a cero' });
    }
});
exports.productoPatchSchema = productoBaseSchema.partial().omit({ stockInicial: true });
const turnoBaseSchema = zod_1.z.object({
    clienteId: zod_1.z.string().cuid(),
    barberoId: zod_1.z.string().cuid(),
    servicioId: zod_1.z.string().cuid(),
    fecha: zod_1.z.string().min(10),
    horaInicio: zod_1.z.string().min(5),
    horaFin: zod_1.z.string().min(5),
    estado: exports.turnoEstadoSchema.default('PENDIENTE'),
    estadoAtencion: exports.atencionEstadoSchema.default('PENDIENTE'),
    estadoCobro: exports.cobroEstadoSchema.default('PENDIENTE'),
    precioEstimado: zod_1.z.number().int().nonnegative().default(0),
    precioFinal: zod_1.z.number().int().nonnegative().optional(),
    observaciones: optionalNullableString,
});
exports.turnoSchema = turnoBaseSchema.refine((value) => value.horaFin > value.horaInicio, {
    message: 'La hora de fin debe ser mayor a la hora de inicio',
    path: ['horaFin'],
});
exports.turnoPatchSchema = turnoBaseSchema.partial().refine((value) => !value.horaInicio || !value.horaFin || value.horaFin > value.horaInicio, {
    message: 'La hora de fin debe ser mayor a la hora de inicio',
    path: ['horaFin'],
});
exports.movimientoCajaSchema = zod_1.z.object({
    fecha: zod_1.z.string().min(10),
    tipo: exports.movimientoTipoSchema,
    categoria: exports.movimientoCategoriaSchema,
    descripcion: zod_1.z.string().min(2),
    clienteId: zod_1.z.string().cuid().optional().nullable(),
    barberoId: zod_1.z.string().cuid().optional().nullable(),
    servicioId: zod_1.z.string().cuid().optional().nullable(),
    productoId: zod_1.z.string().cuid().optional().nullable(),
    turnoId: zod_1.z.string().cuid().optional().nullable(),
    ventaId: zod_1.z.string().cuid().optional().nullable(),
    importe: zod_1.z.number().int().positive(),
    medioPago: exports.medioPagoSchema,
    estado: exports.movimientoEstadoSchema.default('CONFIRMADO'),
    observaciones: optionalNullableString,
});
exports.ajusteInventarioSchema = zod_1.z.object({
    productoId: zod_1.z.string().cuid(),
    cantidad: zod_1.z.number().int().positive(),
    tipoMovimiento: zod_1.z.enum(['AJUSTE_POSITIVO', 'AJUSTE_NEGATIVO']),
    observacion: zod_1.z.string().min(3),
    costoUnitario: zod_1.z.number().int().nonnegative().optional(),
});
exports.ventaItemSchema = zod_1.z.object({
    tipoItem: exports.itemTipoSchema,
    servicioId: zod_1.z.string().cuid().optional().nullable(),
    productoId: zod_1.z.string().cuid().optional().nullable(),
    barberoId: zod_1.z.string().cuid().optional().nullable(),
    descripcion: zod_1.z.string().min(2),
    cantidad: zod_1.z.number().int().positive(),
    precioUnitario: zod_1.z.number().int(),
    descuento: zod_1.z.number().int().nonnegative().default(0),
    subtotal: zod_1.z.number().int(),
}).superRefine((value, context) => {
    if (value.tipoItem === 'SERVICIO' && !value.servicioId) {
        context.addIssue({ code: zod_1.z.ZodIssueCode.custom, path: ['servicioId'], message: 'El servicio es obligatorio para items de servicio' });
    }
});
const ventaBaseSchema = zod_1.z.object({
    clienteId: zod_1.z.string().cuid().optional().nullable(),
    turnoId: zod_1.z.string().cuid().optional().nullable(),
    barberoId: zod_1.z.string().cuid().optional().nullable(),
    fecha: zod_1.z.string().min(10),
    estado: exports.ventaEstadoSchema.default('BORRADOR'),
    subtotal: zod_1.z.number().int().nonnegative(),
    descuentoTotal: zod_1.z.number().int().nonnegative().default(0),
    total: zod_1.z.number().int().nonnegative(),
    saldoPendiente: zod_1.z.number().int().nonnegative().default(0),
    observacion: optionalNullableString,
    items: zod_1.z.array(exports.ventaItemSchema).min(1),
});
exports.ventaSchema = ventaBaseSchema.superRefine((value, context) => {
    if (value.total < 0) {
        context.addIssue({ code: zod_1.z.ZodIssueCode.custom, path: ['total'], message: 'El total no puede ser negativo' });
    }
});
exports.ventaPatchSchema = ventaBaseSchema.partial();
exports.cobroClienteSchema = zod_1.z.object({
    fecha: zod_1.z.string().min(10),
    medioPago: exports.medioPagoSchema,
    monto: zod_1.z.number().int().positive(),
    observacion: optionalNullableString,
});
exports.compraDetalleSchema = zod_1.z.object({
    productoId: zod_1.z.string().cuid(),
    descripcion: zod_1.z.string().min(2),
    cantidad: zod_1.z.number().int().positive(),
    costoUnitario: zod_1.z.number().int().nonnegative(),
    descuento: zod_1.z.number().int().nonnegative().default(0),
    subtotal: zod_1.z.number().int().nonnegative(),
});
exports.compraSchema = zod_1.z.object({
    proveedorId: zod_1.z.string().cuid(),
    fecha: zod_1.z.string().min(10),
    numeroComprobante: zod_1.z.string().optional().or(zod_1.z.literal('')),
    tipoComprobante: zod_1.z.string().optional().or(zod_1.z.literal('')),
    estado: exports.compraEstadoSchema.default('BORRADOR'),
    subtotal: zod_1.z.number().int().nonnegative(),
    descuentoTotal: zod_1.z.number().int().nonnegative().default(0),
    impuestosTotal: zod_1.z.number().int().nonnegative().default(0),
    total: zod_1.z.number().int().nonnegative(),
    saldoPendiente: zod_1.z.number().int().nonnegative().default(0),
    observacion: optionalNullableString,
    detalles: zod_1.z.array(exports.compraDetalleSchema).min(1),
});
exports.pagoProveedorSchema = zod_1.z.object({
    fecha: zod_1.z.string().min(10),
    medioPago: exports.medioPagoSchema,
    monto: zod_1.z.number().int().positive(),
    observacion: optionalNullableString,
    compraId: zod_1.z.string().cuid().optional().nullable(),
});
exports.conteoInventarioDetalleSchema = zod_1.z.object({
    productoId: zod_1.z.string().cuid(),
    stockSistema: zod_1.z.number().int().nonnegative(),
    stockContado: zod_1.z.number().int().nonnegative(),
    diferencia: zod_1.z.number().int(),
    observacion: optionalNullableString,
});
exports.conteoInventarioSchema = zod_1.z.object({
    fecha: zod_1.z.string().min(10),
    estado: exports.conteoInventarioEstadoSchema.default('BORRADOR'),
    observacion: optionalNullableString,
    detalles: zod_1.z.array(exports.conteoInventarioDetalleSchema).min(1),
});
exports.trustedDeviceHeaderName = 'x-trusted-device-token';
exports.rolePermissions = {
    OWNER: ['dashboard', 'appointments', 'barbers', 'sales', 'services', 'inventory', 'cash', 'customers', 'purchases', 'suppliers', 'reports', 'settings'],
    ADMIN: ['dashboard', 'appointments', 'barbers', 'sales', 'services', 'inventory', 'cash', 'customers', 'purchases', 'suppliers', 'reports', 'settings'],
    BARBERO: ['dashboard', 'appointments', 'sales', 'reports'],
    CAJERO: ['dashboard', 'appointments', 'sales', 'cash', 'reports'],
    STOCK: ['dashboard', 'inventory', 'purchases', 'suppliers', 'reports'],
};
function canAccessPermission(role, permission) {
    if (!role) {
        return false;
    }
    return exports.rolePermissions[role].includes(permission);
}
exports.appModules = [
    { key: 'dashboard', label: 'Dashboard', path: '/app/dashboard' },
    { key: 'turnos', label: 'Turnos', path: '/app/turnos' },
    { key: 'clientes', label: 'Clientes', path: '/app/clientes' },
    { key: 'barberos', label: 'Barberos', path: '/app/barberos' },
    { key: 'servicios', label: 'Servicios', path: '/app/servicios' },
    { key: 'inventario', label: 'Inventario', path: '/app/productos' },
    { key: 'proveedores', label: 'Proveedores', path: '/app/proveedores' },
    { key: 'compras', label: 'Compras', path: '/app/compras' },
    { key: 'ventas', label: 'Ventas', path: '/app/ventas' },
    { key: 'caja-diaria', label: 'Caja diaria', path: '/app/caja-diaria' },
    { key: 'caja-mensual', label: 'Caja mensual', path: '/app/caja-mensual' },
    { key: 'reportes', label: 'Reportes', path: '/app/reportes' },
    { key: 'configuracion', label: 'Configuración', path: '/app/configuracion' },
];
exports.accountPlanLimits = {
    INITIAL: {
        branches: 1,
        barbers: 1,
        clients: 100,
    },
    PROFESSIONAL: {
        branches: 1,
        barbers: 5,
        clients: null,
    },
    MULTI_BRANCH: {
        branches: 5,
        barbers: 25,
        clients: null,
    },
};
exports.accountPlanFeatures = {
    INITIAL: [],
    PROFESSIONAL: ['ADVANCED_INVENTORY', 'PURCHASING', 'CUSTOM_BRANDING', 'PUBLIC_BOOKING', 'ACCOUNT_LANDING', 'PROFESSIONAL_SERVICE_ASSIGNMENT'],
    MULTI_BRANCH: ['ADVANCED_INVENTORY', 'PURCHASING', 'CUSTOM_BRANDING', 'PUBLIC_BOOKING', 'MULTI_BRANCH', 'ACCOUNT_LANDING', 'PROFESSIONAL_SERVICE_ASSIGNMENT', 'MULTI_BRANCH_LANDING'],
};
function hasAccountFeature(plan, feature) {
    return exports.accountPlanFeatures[plan].includes(feature);
}
function canUseFeature(plan, feature) {
    return hasAccountFeature(plan, feature);
}
function getAccountPlanLimit(plan, key) {
    return exports.accountPlanLimits[plan][key];
}
function accountPlanRequiresPayment(plan) {
    return plan !== 'INITIAL';
}
exports.defaultPlanPriceCatalog = {
    INITIAL: {
        monthly: 0,
        annual: 0,
    },
    PROFESSIONAL: {
        monthly: 40000,
        annual: 400000,
    },
    MULTI_BRANCH: {
        monthly: 60000,
        annual: 600000,
    },
};
function parsePlanPriceValue(value) {
    if (value === undefined || value === '') {
        return undefined;
    }
    const parsed = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}
function resolvePlanPriceCatalog(overrides) {
    return {
        INITIAL: {
            monthly: parsePlanPriceValue(overrides?.INITIAL?.monthly) ?? exports.defaultPlanPriceCatalog.INITIAL.monthly,
            annual: parsePlanPriceValue(overrides?.INITIAL?.annual) ?? exports.defaultPlanPriceCatalog.INITIAL.annual,
        },
        PROFESSIONAL: {
            monthly: parsePlanPriceValue(overrides?.PROFESSIONAL?.monthly) ?? exports.defaultPlanPriceCatalog.PROFESSIONAL.monthly,
            annual: parsePlanPriceValue(overrides?.PROFESSIONAL?.annual) ?? exports.defaultPlanPriceCatalog.PROFESSIONAL.annual,
        },
        MULTI_BRANCH: {
            monthly: parsePlanPriceValue(overrides?.MULTI_BRANCH?.monthly) ?? exports.defaultPlanPriceCatalog.MULTI_BRANCH.monthly,
            annual: parsePlanPriceValue(overrides?.MULTI_BRANCH?.annual) ?? exports.defaultPlanPriceCatalog.MULTI_BRANCH.annual,
        },
    };
}
function readPlanPriceCatalogFromEnv(source, prefix = 'PLAN') {
    return resolvePlanPriceCatalog({
        INITIAL: {
            monthly: source[`${prefix}_INITIAL_MONTHLY`],
            annual: source[`${prefix}_INITIAL_ANNUAL`],
        },
        PROFESSIONAL: {
            monthly: source[`${prefix}_PROFESSIONAL_MONTHLY`],
            annual: source[`${prefix}_PROFESSIONAL_ANNUAL`],
        },
        MULTI_BRANCH: {
            monthly: source[`${prefix}_MULTI_BRANCH_MONTHLY`],
            annual: source[`${prefix}_MULTI_BRANCH_ANNUAL`],
        },
    });
}
function getPlanCyclePrice(catalog, plan, cycle) {
    return catalog[plan][cycle];
}
function getPlanMonthlyEquivalentPrice(catalog, plan, cycle) {
    const price = getPlanCyclePrice(catalog, plan, cycle);
    if (cycle === 'annual' && price > 0) {
        return Math.round(price / 12);
    }
    return price;
}
function getPlanAnnualSavingsPercentage(catalog, plan) {
    const monthlyPrice = getPlanCyclePrice(catalog, plan, 'monthly');
    const annualPrice = getPlanCyclePrice(catalog, plan, 'annual');
    if (monthlyPrice <= 0 || annualPrice <= 0) {
        return 0;
    }
    return Math.max(0, Math.round((1 - annualPrice / (monthlyPrice * 12)) * 100));
}
function subscriptionAllowsDashboardAccess(status) {
    return status === 'TRIAL' || status === 'ACTIVE' || status === 'GRACE_PERIOD';
}
function supportsMercadoPagoCountry(countryCode) {
    return exports.mercadoPagoCountrySchema.safeParse(normalizeCountryCode(countryCode)).success;
}
function planIdToAccountPlan(planId) {
    return planId === 'professional_monthly' ? 'PROFESSIONAL' : 'MULTI_BRANCH';
}
function accountPlanToPaidPlanId(plan) {
    if (plan === 'PROFESSIONAL') {
        return 'professional_monthly';
    }
    if (plan === 'MULTI_BRANCH') {
        return 'multi_branch_monthly';
    }
    return null;
}
function getAccountPlanTier(plan) {
    switch (plan) {
        case 'INITIAL':
            return 0;
        case 'PROFESSIONAL':
            return 1;
        case 'MULTI_BRANCH':
            return 2;
        default:
            return 0;
    }
}
function compareAccountPlanTier(left, right) {
    return getAccountPlanTier(left) - getAccountPlanTier(right);
}
