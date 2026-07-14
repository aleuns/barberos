import { z } from 'zod';
export * from './notifications';
export declare const DEFAULT_BUSINESS_TIME_ZONE = "America/Argentina/Buenos_Aires";
export declare function getLocalDateString(value?: Date | string | number, timeZone?: string): string;
export declare function getLocalTimeMinutes(value?: Date | string | number, timeZone?: string): number;
export declare function getBusinessNowForNaiveTimestamp(value?: Date | string | number, timeZone?: string): Date;
export declare function formatLocalDateInputValue(value: Date | string | number): string;
export declare function formatLocalDateInputValueForTimezone(value: Date | string | number, timeZone?: string): string;
export declare function formatUtcDateInputValue(value: Date | string | number): string;
export declare function formatUtcTimeInputValue(value: Date | string | number): string;
export declare function formatLocalTimeInputValueForTimezone(value: Date | string | number, timeZone?: string): string;
export declare function formatNaiveDateInputValue(value: Date | string | number): string;
export declare function formatNaiveTimeInputValue(value: Date | string | number): string;
export declare function buildNaiveDateStartValue(date: string): Date;
export declare function buildUtcDateTimeValue(date: string, time: string, timeZone?: string): string;
export declare function buildUtcDateTime(date: string, time: string, timeZone?: string): Date;
export declare function resolveBookingTimezone(account?: {
    timeZone?: string | null;
    timezone?: string | null;
    countryCode?: string | null;
} | null, barberia?: {
    timeZone?: string | null;
    timezone?: string | null;
    countryCode?: string | null;
    pais?: string | null;
} | null, sucursal?: {
    timeZone?: string | null;
    timezone?: string | null;
    countryCode?: string | null;
} | null, landingConfig?: {
    timeZone?: string | null;
    timezone?: string | null;
} | null): string;
export declare function normalizeCustomerEmail(value: string | null | undefined): string | null;
export declare function normalizeReferralCode(value: string): string;
export declare function normalizeBenefitCode(value: string): string;
export declare function normalizeMarketingCampaignCode(value: string): string;
export declare function resolveRegisterPlanParam(value?: string | null): z.infer<typeof accountPlanSchema> | null;
export declare function buildRegisterPlanParam(plan: z.infer<typeof accountPlanSchema>): "inicial" | "pro" | "multi";
export declare function buildRegisterPath(options: {
    plan: z.infer<typeof accountPlanSchema>;
    referralCode?: string | null;
    benefitCode?: string | null;
    campaignCode?: string | null;
    prospectId?: string | null;
    utmSource?: string | null;
    utmMedium?: string | null;
    utmCampaign?: string | null;
    utmContent?: string | null;
    utmTerm?: string | null;
    fbclid?: string | null;
}): string;
export declare function buildMarketingLandingPath(options: {
    landingPath?: string | null;
    benefitCode?: string | null;
    campaignCode?: string | null;
    prospectId?: string | null;
    utmSource?: string | null;
    utmMedium?: string | null;
    utmCampaign?: string | null;
    utmContent?: string | null;
    utmTerm?: string | null;
    fbclid?: string | null;
}): string;
export declare function buildReferralInvitationPath(referralCode?: string | null): string;
export declare function buildReferralPlanSelectionPath(referralCode?: string | null): string;
export declare function resolveRegisterEntry(search: string | URLSearchParams): {
    plan: "INITIAL" | "PROFESSIONAL" | "MULTI_BRANCH" | null;
    referralCode: string;
    benefitCode: string;
    campaignCode: string;
    prospectId: string;
    utmSource: string;
    utmMedium: string;
    utmCampaign: string;
    utmContent: string;
    utmTerm: string;
    fbclid: string;
    redirectTo: null;
};
type MetaPixelTrackOptions = {
    eventId?: string;
    custom?: boolean;
    debug?: boolean;
    dedupeKey?: string;
};
type MetaPixelPageViewOptions = {
    path?: string;
    search?: string;
    debug?: boolean;
    eventId?: string;
};
type MetaPixelInitOptions = {
    debug?: boolean;
};
type MetaPixelFunction = ((...args: unknown[]) => void) & {
    callMethod?: (...args: unknown[]) => void;
    loaded?: boolean;
    push?: (...args: unknown[]) => number;
    queue?: unknown[][];
    version?: string;
};
declare global {
    interface Window {
        fbq?: MetaPixelFunction;
        _fbq?: MetaPixelFunction;
        __barberosMetaPixelState?: {
            initializedPixelIds: Set<string>;
            seenEventKeys: Set<string>;
            lastPageViewKey: string | null;
        };
    }
}
export declare function createMetaEventId(name: string): string;
export declare function initMetaPixel(pixelId: string, options?: MetaPixelInitOptions): boolean;
export declare function trackMetaEvent(name: string, params?: Record<string, unknown>, options?: MetaPixelTrackOptions): string | null;
export declare function trackMetaPageView(options?: MetaPixelPageViewOptions): string | null;
export declare const DEFAULT_BILLING_COUNTRY: "AR";
export declare const DEFAULT_BILLING_CURRENCY: "ARS";
export declare const billingCountryCatalog: {
    readonly AR: {
        readonly label: "Argentina";
        readonly currency: "ARS";
        readonly defaultProvider: "MERCADO_PAGO";
        readonly availableProviders: readonly ["MERCADO_PAGO", "REBILL", "MANUAL"];
        readonly activeInWeb: true;
    };
    readonly UY: {
        readonly label: "Uruguay";
        readonly currency: "UYU";
        readonly defaultProvider: "MERCADO_PAGO";
        readonly availableProviders: readonly ["MERCADO_PAGO", "REBILL", "MANUAL"];
        readonly activeInWeb: false;
    };
    readonly BR: {
        readonly label: "Brasil";
        readonly currency: "BRL";
        readonly defaultProvider: "REBILL";
        readonly availableProviders: readonly ["REBILL", "MANUAL"];
        readonly activeInWeb: false;
    };
    readonly CL: {
        readonly label: "Chile";
        readonly currency: "CLP";
        readonly defaultProvider: "REBILL";
        readonly availableProviders: readonly ["MERCADO_PAGO", "REBILL", "MANUAL"];
        readonly activeInWeb: false;
    };
    readonly CO: {
        readonly label: "Colombia";
        readonly currency: "COP";
        readonly defaultProvider: "REBILL";
        readonly availableProviders: readonly ["REBILL", "MANUAL"];
        readonly activeInWeb: false;
    };
    readonly MX: {
        readonly label: "México";
        readonly currency: "MXN";
        readonly defaultProvider: "REBILL";
        readonly availableProviders: readonly ["REBILL", "MANUAL"];
        readonly activeInWeb: false;
    };
    readonly PE: {
        readonly label: "Perú";
        readonly currency: "PEN";
        readonly defaultProvider: "REBILL";
        readonly availableProviders: readonly ["REBILL", "MANUAL"];
        readonly activeInWeb: false;
    };
};
export type BillingCountryCode = keyof typeof billingCountryCatalog;
export declare const defaultSaasPaymentProviderPolicy: {
    readonly AR: "MERCADO_PAGO";
    readonly UY: "MERCADO_PAGO";
    readonly BR: "REBILL";
    readonly CL: "REBILL";
    readonly CO: "REBILL";
    readonly MX: "REBILL";
    readonly PE: "REBILL";
};
export declare function getBillingCountryConfig(countryCode?: string | null): {
    readonly label: "Argentina";
    readonly currency: "ARS";
    readonly defaultProvider: "MERCADO_PAGO";
    readonly availableProviders: readonly ["MERCADO_PAGO", "REBILL", "MANUAL"];
    readonly activeInWeb: true;
} | {
    readonly label: "Uruguay";
    readonly currency: "UYU";
    readonly defaultProvider: "MERCADO_PAGO";
    readonly availableProviders: readonly ["MERCADO_PAGO", "REBILL", "MANUAL"];
    readonly activeInWeb: false;
} | {
    readonly label: "Brasil";
    readonly currency: "BRL";
    readonly defaultProvider: "REBILL";
    readonly availableProviders: readonly ["REBILL", "MANUAL"];
    readonly activeInWeb: false;
} | {
    readonly label: "Chile";
    readonly currency: "CLP";
    readonly defaultProvider: "REBILL";
    readonly availableProviders: readonly ["MERCADO_PAGO", "REBILL", "MANUAL"];
    readonly activeInWeb: false;
} | {
    readonly label: "Colombia";
    readonly currency: "COP";
    readonly defaultProvider: "REBILL";
    readonly availableProviders: readonly ["REBILL", "MANUAL"];
    readonly activeInWeb: false;
} | {
    readonly label: "México";
    readonly currency: "MXN";
    readonly defaultProvider: "REBILL";
    readonly availableProviders: readonly ["REBILL", "MANUAL"];
    readonly activeInWeb: false;
} | {
    readonly label: "Perú";
    readonly currency: "PEN";
    readonly defaultProvider: "REBILL";
    readonly availableProviders: readonly ["REBILL", "MANUAL"];
    readonly activeInWeb: false;
};
export declare function getBillingCurrencyForCountry(countryCode?: string | null): "ARS" | "UYU" | "BRL" | "CLP" | "COP" | "MXN" | "PEN";
export declare function getDefaultSaasPaymentProviderForCountry(countryCode?: string | null): "MERCADO_PAGO" | "REBILL";
export declare function isBillingCountryActiveInWeb(countryCode?: string | null): boolean;
export declare function listBillingCountryOptions(): {
    value: "AR" | "UY" | "BR" | "CL" | "CO" | "MX" | "PE";
    label: "Argentina" | "Uruguay" | "Brasil" | "Chile" | "Colombia" | "México" | "Perú";
    currency: "ARS" | "UYU" | "BRL" | "CLP" | "COP" | "MXN" | "PEN";
    activeInWeb: boolean;
}[];
export declare function normalizeCountryCode(input?: string | null): BillingCountryCode | string;
export declare const userRoleSchema: z.ZodEnum<["OWNER", "ADMIN", "BARBERO", "CAJERO", "STOCK"]>;
export declare const platformRoleSchema: z.ZodEnum<["USER", "SUPERADMIN"]>;
export declare const twoFactorMethodSchema: z.ZodEnum<["TOTP", "EMAIL"]>;
export declare const appPermissionSchema: z.ZodEnum<["dashboard", "appointments", "barbers", "sales", "services", "inventory", "cash", "customers", "purchases", "suppliers", "reports", "settings"]>;
export declare const accountPlanSchema: z.ZodEnum<["INITIAL", "PROFESSIONAL", "MULTI_BRANCH"]>;
export declare const systemAccountRealPlanTargetSchema: z.ZodEnum<["INITIAL", "LANDING30", "PROFESSIONAL", "MULTI", "MULTI_BRANCH"]>;
export declare const accountFeatureSchema: z.ZodEnum<["ADVANCED_INVENTORY", "PURCHASING", "CUSTOM_BRANDING", "PUBLIC_BOOKING", "MULTI_BRANCH", "ACCOUNT_LANDING", "PROFESSIONAL_SERVICE_ASSIGNMENT", "MULTI_BRANCH_LANDING"]>;
export declare const countryCodeSchema: z.ZodEffects<z.ZodString, string, string>;
export declare const mercadoPagoCountrySchema: z.ZodEnum<["AR", "UY", "CL"]>;
export declare const subscriptionStatusSchema: z.ZodEnum<["TRIAL", "PENDING_PAYMENT", "PENDING_ACTIVATION", "ACTIVE", "PAUSED", "PAST_DUE", "GRACE_PERIOD", "PAYMENT_FAILED", "SUSPENDED", "CANCELLED"]>;
export declare const paymentProviderSchema: z.ZodEnum<["MERCADO_PAGO", "REBILL", "MANUAL"]>;
export declare const paymentScopeSchema: z.ZodEnum<["PLATFORM_SAAS", "ACCOUNT_CUSTOMER_PAYMENTS"]>;
export declare const accountPlanChangeStatusSchema: z.ZodEnum<["NONE", "UPGRADE_PENDING", "DOWNGRADE_SCHEDULED", "PAUSE_SCHEDULED", "CANCELLATION_SCHEDULED", "CANCELLED", "REACTIVATION_PENDING"]>;
export declare const billingCycleSchema: z.ZodEnum<["monthly"]>;
export declare const planPriceBillingCycleSchema: z.ZodEnum<["monthly", "annual"]>;
export declare const systemAccountPlanChangeModeSchema: z.ZodEnum<["CHANGE_NOW", "DOWNGRADE_AT_PERIOD_END", "MANUAL_NO_CHARGE"]>;
export declare const paidPlanIdSchema: z.ZodEnum<["professional_monthly", "multi_branch_monthly"]>;
export declare const INITIAL_TRIAL_DAYS = 60;
export declare const DEFAULT_REFERRAL_FREE_DAYS = 60;
export declare const referralPromotionTypeSchema: z.ZodEnum<["FREE_DAYS"]>;
export declare const accountAddonCodeSchema: z.ZodEnum<["EXTRA_BARBERS", "EXTRA_BRANCHES", "AI_RECEPTIONIST", "PREMIUM_SUPPORT", "CUSTOM_DOMAIN"]>;
export declare const accountAddonStatusSchema: z.ZodEnum<["ACTIVE", "SCHEDULED", "CANCELLED", "EXPIRED"]>;
export declare const turnoEstadoSchema: z.ZodEnum<["PENDIENTE", "CONFIRMADO", "EN_ATENCION", "ATENDIDO", "CANCELADO", "NO_ASISTIO", "BLOQUEADO"]>;
export declare const atencionEstadoSchema: z.ZodEnum<["PENDIENTE", "EN_ATENCION", "ATENDIDO", "CANCELADO", "NO_ASISTIO"]>;
export declare const cobroEstadoSchema: z.ZodEnum<["PENDIENTE", "COBRADO", "NO_APLICA"]>;
export declare const ventaEstadoSchema: z.ZodEnum<["BORRADOR", "CONFIRMADA", "COBRADA", "COBRADA_PARCIAL", "ANULADA"]>;
export declare const itemTipoSchema: z.ZodEnum<["SERVICIO", "PRODUCTO", "AJUSTE", "DESCUENTO"]>;
export declare const movimientoTipoSchema: z.ZodEnum<["INGRESO", "EGRESO"]>;
export declare const movimientoCategoriaSchema: z.ZodEnum<["SERVICIO", "PRODUCTO", "SUELDO", "ALQUILER", "INSUMOS", "COMISION", "RETIRO", "COBRO_CLIENTE", "PAGO_PROVEEDOR", "AJUSTE", "OTRO"]>;
export declare const medioPagoSchema: z.ZodEnum<["EFECTIVO", "POSTNET", "TARJETA_DEBITO", "TARJETA_CREDITO", "TRANSFERENCIA", "MERCADO_PAGO", "CUENTA_CORRIENTE", "OTRO"]>;
export declare const movimientoEstadoSchema: z.ZodEnum<["CONFIRMADO", "PENDIENTE", "ANULADO"]>;
export declare const productoTipoInventarioSchema: z.ZodEnum<["RETAIL", "CONSUMO_INTERNO", "HERRAMIENTA_EQUIPO", "SUMINISTRO"]>;
export declare const unidadMedidaSchema: z.ZodEnum<["UNIDAD", "ML", "LITRO", "GRAMO", "KG", "PAQUETE", "CAJA"]>;
export declare const movimientoInventarioTipoSchema: z.ZodEnum<["ENTRADA", "SALIDA", "AJUSTE_POSITIVO", "AJUSTE_NEGATIVO", "CONTEO_FISICO", "DEVOLUCION_CLIENTE", "DEVOLUCION_PROVEEDOR"]>;
export declare const movimientoInventarioOrigenSchema: z.ZodEnum<["COMPRA", "VENTA", "AJUSTE_MANUAL", "CONTEO", "MIGRACION_INICIAL", "DEVOLUCION"]>;
export declare const compraEstadoSchema: z.ZodEnum<["BORRADOR", "CONFIRMADA", "ANULADA"]>;
export declare const movimientoCuentaClienteTipoSchema: z.ZodEnum<["VENTA_A_CREDITO", "COBRO", "AJUSTE_DEBE", "AJUSTE_HABER", "ANULACION"]>;
export declare const movimientoCuentaProveedorTipoSchema: z.ZodEnum<["COMPRA_A_CREDITO", "PAGO", "AJUSTE_DEBE", "AJUSTE_HABER", "ANULACION"]>;
export declare const conteoInventarioEstadoSchema: z.ZodEnum<["BORRADOR", "CONFIRMADO", "ANULADO"]>;
export declare const loginSchema: z.ZodObject<{
    email: z.ZodString;
    password: z.ZodString;
}, "strip", z.ZodTypeAny, {
    email: string;
    password: string;
}, {
    email: string;
    password: string;
}>;
export declare const twoFactorVerifySchema: z.ZodObject<{
    challengeId: z.ZodString;
    code: z.ZodString;
    trustDevice: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
    deviceLabel: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    code: string;
    challengeId: string;
    trustDevice: boolean;
    deviceLabel?: string | null | undefined;
}, {
    code: string;
    challengeId: string;
    trustDevice?: boolean | undefined;
    deviceLabel?: string | null | undefined;
}>;
export declare const twoFactorTotpSetupConfirmSchema: z.ZodObject<{
    challengeId: z.ZodString;
    code: z.ZodString;
}, "strip", z.ZodTypeAny, {
    code: string;
    challengeId: string;
}, {
    code: string;
    challengeId: string;
}>;
export declare const revokeTrustedDeviceSchema: z.ZodObject<{
    deviceId: z.ZodString;
}, "strip", z.ZodTypeAny, {
    deviceId: string;
}, {
    deviceId: string;
}>;
export declare const RESERVED_PUBLIC_SUBDOMAINS: readonly ["www", "api", "app", "admin", "login", "checkout", "static", "cdn", "status", "docs", "help", "soporte", "dev", "test", "staging", "sandbox", "barberos", "landing"];
export type LandingSlugValidationResult = {
    ok: true;
    slug: string;
} | {
    ok: false;
    message: string;
};
export declare function isReservedPublicSubdomain(slug: string): boolean;
export declare function validateLandingSlug(slug: string): LandingSlugValidationResult;
export declare function resolveLandingSlugFromHost(hostname: string, options?: {
    baseDomain?: string;
}): string | null;
export declare function buildPublicLandingUrl(slug: string, options?: {
    baseDomain?: string;
    localOrigin?: string | null;
    useSubdomain?: boolean;
    pathPrefix?: string;
}): string | null;
export declare const registerSchema: z.ZodObject<{
    nombre: z.ZodString;
    apellido: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    email: z.ZodString;
    telefono: z.ZodString;
    businessName: z.ZodString;
    countryCode: z.ZodDefault<z.ZodEffects<z.ZodString, string, string>>;
    plan: z.ZodEffects<z.ZodString, "INITIAL" | "PROFESSIONAL" | "MULTI_BRANCH", string>;
    password: z.ZodString;
    referralCode: z.ZodOptional<z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodUndefined]>, string | undefined, string | undefined>>;
    benefitCode: z.ZodOptional<z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodUndefined]>, string | undefined, string | undefined>>;
    campaignCode: z.ZodOptional<z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodUndefined]>, string | undefined, string | undefined>>;
    prospectId: z.ZodOptional<z.ZodString>;
    utmSource: z.ZodOptional<z.ZodString>;
    utmMedium: z.ZodOptional<z.ZodString>;
    utmCampaign: z.ZodOptional<z.ZodString>;
    utmContent: z.ZodOptional<z.ZodString>;
    utmTerm: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    email: string;
    plan: "INITIAL" | "PROFESSIONAL" | "MULTI_BRANCH";
    password: string;
    nombre: string;
    apellido: string;
    telefono: string;
    businessName: string;
    countryCode: string;
    referralCode?: string | undefined;
    benefitCode?: string | undefined;
    campaignCode?: string | undefined;
    prospectId?: string | undefined;
    utmSource?: string | undefined;
    utmMedium?: string | undefined;
    utmCampaign?: string | undefined;
    utmContent?: string | undefined;
    utmTerm?: string | undefined;
}, {
    email: string;
    plan: string;
    password: string;
    nombre: string;
    telefono: string;
    businessName: string;
    apellido?: string | undefined;
    countryCode?: string | undefined;
    referralCode?: string | undefined;
    benefitCode?: string | undefined;
    campaignCode?: string | undefined;
    prospectId?: string | undefined;
    utmSource?: string | undefined;
    utmMedium?: string | undefined;
    utmCampaign?: string | undefined;
    utmContent?: string | undefined;
    utmTerm?: string | undefined;
}>;
export declare const createMercadoPagoSubscriptionSchema: z.ZodObject<{
    accountId: z.ZodString;
    planId: z.ZodEnum<["professional_monthly", "multi_branch_monthly"]>;
    billingCycle: z.ZodEnum<["monthly"]>;
    deviceSessionId: z.ZodOptional<z.ZodString>;
    country: z.ZodEffects<z.ZodString, string, string>;
}, "strip", z.ZodTypeAny, {
    accountId: string;
    planId: "professional_monthly" | "multi_branch_monthly";
    billingCycle: "monthly";
    country: string;
    deviceSessionId?: string | undefined;
}, {
    accountId: string;
    planId: "professional_monthly" | "multi_branch_monthly";
    billingCycle: "monthly";
    country: string;
    deviceSessionId?: string | undefined;
}>;
export declare const createMercadoPagoPreferenceSchema: z.ZodObject<{
    accountId: z.ZodString;
    planId: z.ZodEnum<["professional_monthly", "multi_branch_monthly"]>;
    billingCycle: z.ZodEnum<["monthly"]>;
    deviceSessionId: z.ZodOptional<z.ZodString>;
    country: z.ZodEffects<z.ZodString, string, string>;
}, "strip", z.ZodTypeAny, {
    accountId: string;
    planId: "professional_monthly" | "multi_branch_monthly";
    billingCycle: "monthly";
    country: string;
    deviceSessionId?: string | undefined;
}, {
    accountId: string;
    planId: "professional_monthly" | "multi_branch_monthly";
    billingCycle: "monthly";
    country: string;
    deviceSessionId?: string | undefined;
}>;
export declare const changeAccountPlanSchema: z.ZodObject<{
    accountId: z.ZodString;
    targetPlan: z.ZodEnum<["INITIAL", "PROFESSIONAL", "MULTI_BRANCH"]>;
    billingCycle: z.ZodDefault<z.ZodEnum<["monthly"]>>;
    country: z.ZodEffects<z.ZodString, string, string>;
}, "strip", z.ZodTypeAny, {
    accountId: string;
    billingCycle: "monthly";
    country: string;
    targetPlan: "INITIAL" | "PROFESSIONAL" | "MULTI_BRANCH";
}, {
    accountId: string;
    country: string;
    targetPlan: "INITIAL" | "PROFESSIONAL" | "MULTI_BRANCH";
    billingCycle?: "monthly" | undefined;
}>;
export declare function normalizeSystemAccountRealPlanTarget(targetPlan: z.infer<typeof systemAccountRealPlanTargetSchema>): z.infer<typeof accountPlanSchema>;
export declare const systemAccountRealPlanChangeSchema: z.ZodObject<{
    targetPlan: z.ZodEffects<z.ZodEnum<["INITIAL", "LANDING30", "PROFESSIONAL", "MULTI", "MULTI_BRANCH"]>, "INITIAL" | "PROFESSIONAL" | "MULTI_BRANCH", "INITIAL" | "PROFESSIONAL" | "MULTI_BRANCH" | "LANDING30" | "MULTI">;
    mode: z.ZodEnum<["CHANGE_NOW", "DOWNGRADE_AT_PERIOD_END", "MANUAL_NO_CHARGE"]>;
    reason: z.ZodString;
    revokeActiveOverlay: z.ZodDefault<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    mode: "CHANGE_NOW" | "DOWNGRADE_AT_PERIOD_END" | "MANUAL_NO_CHARGE";
    targetPlan: "INITIAL" | "PROFESSIONAL" | "MULTI_BRANCH";
    reason: string;
    revokeActiveOverlay: boolean;
}, {
    mode: "CHANGE_NOW" | "DOWNGRADE_AT_PERIOD_END" | "MANUAL_NO_CHARGE";
    targetPlan: "INITIAL" | "PROFESSIONAL" | "MULTI_BRANCH" | "LANDING30" | "MULTI";
    reason: string;
    revokeActiveOverlay?: boolean | undefined;
}>;
export declare const cancelAccountSubscriptionSchema: z.ZodObject<{
    accountId: z.ZodString;
    mode: z.ZodOptional<z.ZodDefault<z.ZodEnum<["now", "period_end"]>>>;
}, "strip", z.ZodTypeAny, {
    accountId: string;
    mode?: "now" | "period_end" | undefined;
}, {
    accountId: string;
    mode?: "now" | "period_end" | undefined;
}>;
export declare const reactivateAccountSubscriptionSchema: z.ZodObject<{
    accountId: z.ZodString;
}, "strip", z.ZodTypeAny, {
    accountId: string;
}, {
    accountId: string;
}>;
export declare const createBarberiaSchema: z.ZodObject<{
    nombre: z.ZodString;
    razonSocial: z.ZodOptional<z.ZodString>;
    cuit: z.ZodOptional<z.ZodString>;
    telefono: z.ZodOptional<z.ZodString>;
    email: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
    direccion: z.ZodOptional<z.ZodString>;
    ciudad: z.ZodOptional<z.ZodString>;
    provincia: z.ZodOptional<z.ZodString>;
    pais: z.ZodDefault<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    nombre: string;
    pais: string;
    email?: string | undefined;
    telefono?: string | undefined;
    razonSocial?: string | undefined;
    cuit?: string | undefined;
    direccion?: string | undefined;
    ciudad?: string | undefined;
    provincia?: string | undefined;
}, {
    nombre: string;
    email?: string | undefined;
    telefono?: string | undefined;
    razonSocial?: string | undefined;
    cuit?: string | undefined;
    direccion?: string | undefined;
    ciudad?: string | undefined;
    provincia?: string | undefined;
    pais?: string | undefined;
}>;
export declare const updateBarberiaSchema: z.ZodObject<{
    nombre: z.ZodString;
    razonSocial: z.ZodOptional<z.ZodString>;
    cuit: z.ZodOptional<z.ZodString>;
    telefono: z.ZodOptional<z.ZodString>;
    email: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
    direccion: z.ZodOptional<z.ZodString>;
    ciudad: z.ZodOptional<z.ZodString>;
    provincia: z.ZodOptional<z.ZodString>;
    pais: z.ZodDefault<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    nombre: string;
    pais: string;
    email?: string | undefined;
    telefono?: string | undefined;
    razonSocial?: string | undefined;
    cuit?: string | undefined;
    direccion?: string | undefined;
    ciudad?: string | undefined;
    provincia?: string | undefined;
}, {
    nombre: string;
    email?: string | undefined;
    telefono?: string | undefined;
    razonSocial?: string | undefined;
    cuit?: string | undefined;
    direccion?: string | undefined;
    ciudad?: string | undefined;
    provincia?: string | undefined;
    pais?: string | undefined;
}>;
export declare const createSucursalSchema: z.ZodObject<{
    nombre: z.ZodString;
    telefono: z.ZodOptional<z.ZodString>;
    direccion: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    nombre: string;
    telefono?: string | undefined;
    direccion?: string | undefined;
}, {
    nombre: string;
    telefono?: string | undefined;
    direccion?: string | undefined;
}>;
export declare const updateSucursalSchema: z.ZodObject<{
    nombre: z.ZodString;
    telefono: z.ZodOptional<z.ZodString>;
    direccion: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    nombre: string;
    telefono?: string | undefined;
    direccion?: string | undefined;
}, {
    nombre: string;
    telefono?: string | undefined;
    direccion?: string | undefined;
}>;
export declare const clienteSchema: z.ZodObject<{
    nombre: z.ZodString;
    apellido: z.ZodString;
    telefono: z.ZodString;
    email: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
    fechaNacimiento: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    observaciones: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    source: z.ZodDefault<z.ZodOptional<z.ZodEnum<["ADMIN", "PUBLIC_LANDING", "WHATSAPP", "IMPORT"]>>>;
    acceptsTransactionalNotifications: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
    acceptsMarketingNotifications: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
    preferredChannel: z.ZodNullable<z.ZodOptional<z.ZodEnum<["WHATSAPP", "EMAIL", "SMS"]>>>;
}, "strip", z.ZodTypeAny, {
    source: "ADMIN" | "PUBLIC_LANDING" | "WHATSAPP" | "IMPORT";
    nombre: string;
    apellido: string;
    telefono: string;
    acceptsTransactionalNotifications: boolean;
    acceptsMarketingNotifications: boolean;
    email?: string | undefined;
    fechaNacimiento?: string | null | undefined;
    observaciones?: string | null | undefined;
    preferredChannel?: "EMAIL" | "WHATSAPP" | "SMS" | null | undefined;
}, {
    nombre: string;
    apellido: string;
    telefono: string;
    email?: string | undefined;
    source?: "ADMIN" | "PUBLIC_LANDING" | "WHATSAPP" | "IMPORT" | undefined;
    fechaNacimiento?: string | null | undefined;
    observaciones?: string | null | undefined;
    acceptsTransactionalNotifications?: boolean | undefined;
    acceptsMarketingNotifications?: boolean | undefined;
    preferredChannel?: "EMAIL" | "WHATSAPP" | "SMS" | null | undefined;
}>;
export declare const barberoSchema: z.ZodObject<{
    nombre: z.ZodString;
    apellido: z.ZodString;
    telefono: z.ZodString;
    email: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
    accessEmail: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
    createUserAccess: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
    sendActivationEmail: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
    fotoUrl: z.ZodUnion<[z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>, z.ZodNull]>;
    fotoMimeType: z.ZodNullable<z.ZodOptional<z.ZodEnum<["image/jpeg", "image/png", "image/webp"]>>>;
    colorCalendario: z.ZodDefault<z.ZodString>;
    porcentajeComision: z.ZodDefault<z.ZodNumber>;
    activeForPublicBooking: z.ZodDefault<z.ZodBoolean>;
    acceptsPublicBookings: z.ZodDefault<z.ZodBoolean>;
    publicCanChoose: z.ZodDefault<z.ZodBoolean>;
    maxSimultaneousAppointments: z.ZodDefault<z.ZodNumber>;
    publicRole: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    bioShort: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    observaciones: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    nombre: string;
    apellido: string;
    telefono: string;
    createUserAccess: boolean;
    sendActivationEmail: boolean;
    colorCalendario: string;
    porcentajeComision: number;
    activeForPublicBooking: boolean;
    acceptsPublicBookings: boolean;
    publicCanChoose: boolean;
    maxSimultaneousAppointments: number;
    email?: string | undefined;
    observaciones?: string | null | undefined;
    accessEmail?: string | undefined;
    fotoUrl?: string | null | undefined;
    fotoMimeType?: "image/jpeg" | "image/png" | "image/webp" | null | undefined;
    publicRole?: string | null | undefined;
    bioShort?: string | null | undefined;
}, {
    nombre: string;
    apellido: string;
    telefono: string;
    email?: string | undefined;
    observaciones?: string | null | undefined;
    accessEmail?: string | undefined;
    createUserAccess?: boolean | undefined;
    sendActivationEmail?: boolean | undefined;
    fotoUrl?: string | null | undefined;
    fotoMimeType?: "image/jpeg" | "image/png" | "image/webp" | null | undefined;
    colorCalendario?: string | undefined;
    porcentajeComision?: number | undefined;
    activeForPublicBooking?: boolean | undefined;
    acceptsPublicBookings?: boolean | undefined;
    publicCanChoose?: boolean | undefined;
    maxSimultaneousAppointments?: number | undefined;
    publicRole?: string | null | undefined;
    bioShort?: string | null | undefined;
}>;
export declare const servicioSchema: z.ZodObject<{
    nombre: z.ZodString;
    categoria: z.ZodString;
    duracionMinutos: z.ZodNumber;
    precio: z.ZodNumber;
    descripcion: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    isPublicVisible: z.ZodDefault<z.ZodBoolean>;
    isPublicBookable: z.ZodDefault<z.ZodBoolean>;
    bufferAfterMinutes: z.ZodDefault<z.ZodNumber>;
    requiresApproval: z.ZodDefault<z.ZodBoolean>;
    showPricePublicly: z.ZodDefault<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    nombre: string;
    categoria: string;
    duracionMinutos: number;
    precio: number;
    isPublicVisible: boolean;
    isPublicBookable: boolean;
    bufferAfterMinutes: number;
    requiresApproval: boolean;
    showPricePublicly: boolean;
    descripcion?: string | null | undefined;
}, {
    nombre: string;
    categoria: string;
    duracionMinutos: number;
    precio: number;
    descripcion?: string | null | undefined;
    isPublicVisible?: boolean | undefined;
    isPublicBookable?: boolean | undefined;
    bufferAfterMinutes?: number | undefined;
    requiresApproval?: boolean | undefined;
    showPricePublicly?: boolean | undefined;
}>;
export declare const MAX_BANNER_PHRASE_LENGTH = 90;
export declare const publicBookingModeSchema: z.ZodEnum<["WHATSAPP", "CALENDAR_REQUEST", "CALENDAR_AUTO"]>;
export declare const appointmentOverlapPolicySchema: z.ZodEnum<["BLOCK", "WARN", "ALLOW"]>;
export declare const publicBookingBranchModeSchema: z.ZodEnum<["CHOOSE_BRANCH", "DEFAULT_BRANCH", "AUTO_BY_AVAILABILITY"]>;
export declare const publicBookingRequestStatusSchema: z.ZodEnum<["WAITING_WHATSAPP_CONFIRMATION", "PENDING", "APPROVED", "REJECTED", "CANCELLED", "EXPIRED"]>;
export declare const publicBookingHoldStatusSchema: z.ZodEnum<["ACTIVE", "CONFIRMED", "EXPIRED", "CANCELLED"]>;
export declare const publicBookingLeadStatusSchema: z.ZodEnum<["NEW", "CONTACTED", "CONVERTED", "DISCARDED"]>;
export declare const publicBookingWhatsappDestinationSchema: z.ZodEnum<["BUSINESS", "ASSISTED"]>;
export declare const clienteSourceSchema: z.ZodEnum<["ADMIN", "PUBLIC_LANDING", "WHATSAPP", "IMPORT"]>;
export declare const preferredContactChannelSchema: z.ZodEnum<["WHATSAPP", "EMAIL", "SMS"]>;
export declare function normalizeInternationalPhone(value: string | null | undefined): string | null;
export declare function isValidInternationalPhone(value: string | null | undefined): boolean;
export declare function normalizeArgentinaCustomerPhone(value: string | null | undefined): string | null;
export declare function toWhatsappDigits(phoneE164: string | null | undefined): string | null;
export declare function normalizeWhatsappPhone(value: string | null | undefined): string | null;
type WhatsappBookingMessageParams = {
    customerName?: string | null;
    professionalName: string;
    serviceNames: string[];
    totalDurationMinutes: number;
    totalEstimatedPrice: number;
    branchName?: string | null;
    branchAddress?: string | null;
    branchPhone?: string | null;
    dateLabel?: string | null;
    timeLabel?: string | null;
    publicRef?: string | null;
};
type WhatsappBookingHandoffMessageParams = {
    businessName: string;
    branchName?: string | null;
    serviceNames: string[];
    professionalName?: string | null;
    dateLabel: string;
    timeLabel: string;
    publicRef: string;
};
export declare function buildWhatsappBookingMessage(params: WhatsappBookingMessageParams): string;
export declare function buildWhatsappBookingHandoffMessage(params: WhatsappBookingHandoffMessageParams): string;
export declare function buildWhatsappBookingUrl(phone: string, message: string): string | null;
export declare const landingSlugSchema: z.ZodEffects<z.ZodEffects<z.ZodString, string, string>, string, string>;
export declare const landingGalleryItemSchema: z.ZodObject<{
    imageUrl: z.ZodNullable<z.ZodUnion<[z.ZodOptional<z.ZodEffects<z.ZodString, string, string>>, z.ZodLiteral<"">]>>;
    title: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    subtitle: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    title?: string | null | undefined;
    imageUrl?: string | null | undefined;
    subtitle?: string | null | undefined;
}, {
    title?: string | null | undefined;
    imageUrl?: string | null | undefined;
    subtitle?: string | null | undefined;
}>;
export declare const conversationChannelSchema: z.ZodEnum<["WHATSAPP_CLOUD", "LANDING_ASSISTANT", "CUSTOMER_PORTAL", "CUSTOMER_APP", "EMAIL"]>;
export type ConversationChannel = z.infer<typeof conversationChannelSchema>;
export declare const conversationModeSchema: z.ZodEnum<["BOT_ACTIVE", "WAITING_USER", "HANDOFF_REQUESTED", "HUMAN_ACTIVE", "RESOLVED", "ERROR_RECOVERABLE"]>;
export type ConversationMode = z.infer<typeof conversationModeSchema>;
export declare const messageSenderTypeSchema: z.ZodEnum<["CUSTOMER", "BOT", "STAFF", "SYSTEM"]>;
export type MessageSenderType = z.infer<typeof messageSenderTypeSchema>;
export declare const landingAssistantVisualStateSchema: z.ZodEnum<["GREETING", "RESTING", "WAITING", "ALERT", "RESPONDING", "SCARED", "PROBLEM", "SUCCESS"]>;
export type LandingAssistantVisualState = z.infer<typeof landingAssistantVisualStateSchema>;
export declare const landingAssistantAssetMapSchema: z.ZodObject<{
    GREETING: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
    RESTING: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
    WAITING: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
    ALERT: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
    RESPONDING: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
    SCARED: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
    PROBLEM: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
    SUCCESS: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
}, "strip", z.ZodTypeAny, {
    GREETING: string | null;
    RESTING: string | null;
    WAITING: string | null;
    ALERT: string | null;
    RESPONDING: string | null;
    SCARED: string | null;
    PROBLEM: string | null;
    SUCCESS: string | null;
}, {
    GREETING?: string | null | undefined;
    RESTING?: string | null | undefined;
    WAITING?: string | null | undefined;
    ALERT?: string | null | undefined;
    RESPONDING?: string | null | undefined;
    SCARED?: string | null | undefined;
    PROBLEM?: string | null | undefined;
    SUCCESS?: string | null | undefined;
}>;
export declare const landingAssistantPlatformConfigSchema: z.ZodObject<{
    assistantEnabledGlobally: z.ZodDefault<z.ZodBoolean>;
    assistantName: z.ZodDefault<z.ZodString>;
    welcomeMessage: z.ZodDefault<z.ZodString>;
    collapsedTooltip: z.ZodDefault<z.ZodString>;
    defaultPrimaryOptions: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
    handoffEnabledByDefault: z.ZodDefault<z.ZodBoolean>;
    askPhoneBeforeHandoff: z.ZodDefault<z.ZodBoolean>;
    accentColor: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    assets: z.ZodDefault<z.ZodObject<{
        GREETING: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
        RESTING: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
        WAITING: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
        ALERT: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
        RESPONDING: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
        SCARED: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
        PROBLEM: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
        SUCCESS: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
    }, "strip", z.ZodTypeAny, {
        GREETING: string | null;
        RESTING: string | null;
        WAITING: string | null;
        ALERT: string | null;
        RESPONDING: string | null;
        SCARED: string | null;
        PROBLEM: string | null;
        SUCCESS: string | null;
    }, {
        GREETING?: string | null | undefined;
        RESTING?: string | null | undefined;
        WAITING?: string | null | undefined;
        ALERT?: string | null | undefined;
        RESPONDING?: string | null | undefined;
        SCARED?: string | null | undefined;
        PROBLEM?: string | null | undefined;
        SUCCESS?: string | null | undefined;
    }>>;
}, "strip", z.ZodTypeAny, {
    assistantEnabledGlobally: boolean;
    assistantName: string;
    welcomeMessage: string;
    collapsedTooltip: string;
    defaultPrimaryOptions: string[];
    handoffEnabledByDefault: boolean;
    askPhoneBeforeHandoff: boolean;
    assets: {
        GREETING: string | null;
        RESTING: string | null;
        WAITING: string | null;
        ALERT: string | null;
        RESPONDING: string | null;
        SCARED: string | null;
        PROBLEM: string | null;
        SUCCESS: string | null;
    };
    accentColor?: string | null | undefined;
}, {
    assistantEnabledGlobally?: boolean | undefined;
    assistantName?: string | undefined;
    welcomeMessage?: string | undefined;
    collapsedTooltip?: string | undefined;
    defaultPrimaryOptions?: string[] | undefined;
    handoffEnabledByDefault?: boolean | undefined;
    askPhoneBeforeHandoff?: boolean | undefined;
    accentColor?: string | null | undefined;
    assets?: {
        GREETING?: string | null | undefined;
        RESTING?: string | null | undefined;
        WAITING?: string | null | undefined;
        ALERT?: string | null | undefined;
        RESPONDING?: string | null | undefined;
        SCARED?: string | null | undefined;
        PROBLEM?: string | null | undefined;
        SUCCESS?: string | null | undefined;
    } | undefined;
}>;
export type LandingAssistantPlatformConfig = z.infer<typeof landingAssistantPlatformConfigSchema>;
export declare const landingAssistantPublicConfigSchema: z.ZodObject<{
    enabled: z.ZodDefault<z.ZodBoolean>;
    assistantName: z.ZodDefault<z.ZodString>;
    welcomeMessage: z.ZodDefault<z.ZodString>;
    collapsedHelpText: z.ZodDefault<z.ZodString>;
    handoffEnabled: z.ZodDefault<z.ZodBoolean>;
    askPhoneBeforeHandoff: z.ZodDefault<z.ZodBoolean>;
    defaultPrimaryOptions: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
    accentColor: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    assets: z.ZodDefault<z.ZodObject<{
        GREETING: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
        RESTING: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
        WAITING: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
        ALERT: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
        RESPONDING: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
        SCARED: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
        PROBLEM: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
        SUCCESS: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
    }, "strip", z.ZodTypeAny, {
        GREETING: string | null;
        RESTING: string | null;
        WAITING: string | null;
        ALERT: string | null;
        RESPONDING: string | null;
        SCARED: string | null;
        PROBLEM: string | null;
        SUCCESS: string | null;
    }, {
        GREETING?: string | null | undefined;
        RESTING?: string | null | undefined;
        WAITING?: string | null | undefined;
        ALERT?: string | null | undefined;
        RESPONDING?: string | null | undefined;
        SCARED?: string | null | undefined;
        PROBLEM?: string | null | undefined;
        SUCCESS?: string | null | undefined;
    }>>;
}, "strip", z.ZodTypeAny, {
    assistantName: string;
    welcomeMessage: string;
    defaultPrimaryOptions: string[];
    askPhoneBeforeHandoff: boolean;
    assets: {
        GREETING: string | null;
        RESTING: string | null;
        WAITING: string | null;
        ALERT: string | null;
        RESPONDING: string | null;
        SCARED: string | null;
        PROBLEM: string | null;
        SUCCESS: string | null;
    };
    enabled: boolean;
    collapsedHelpText: string;
    handoffEnabled: boolean;
    accentColor?: string | null | undefined;
}, {
    assistantName?: string | undefined;
    welcomeMessage?: string | undefined;
    defaultPrimaryOptions?: string[] | undefined;
    askPhoneBeforeHandoff?: boolean | undefined;
    accentColor?: string | null | undefined;
    assets?: {
        GREETING?: string | null | undefined;
        RESTING?: string | null | undefined;
        WAITING?: string | null | undefined;
        ALERT?: string | null | undefined;
        RESPONDING?: string | null | undefined;
        SCARED?: string | null | undefined;
        PROBLEM?: string | null | undefined;
        SUCCESS?: string | null | undefined;
    } | undefined;
    enabled?: boolean | undefined;
    collapsedHelpText?: string | undefined;
    handoffEnabled?: boolean | undefined;
}>;
export type LandingAssistantPublicConfig = z.infer<typeof landingAssistantPublicConfigSchema>;
export declare const landingConfigSchema: z.ZodEffects<z.ZodObject<{
    landingEnabled: z.ZodBoolean;
    bookingEnabled: z.ZodDefault<z.ZodBoolean>;
    bookingMode: z.ZodDefault<z.ZodEnum<["WHATSAPP", "CALENDAR_REQUEST", "CALENDAR_AUTO"]>>;
    bookingConfirmationMode: z.ZodDefault<z.ZodEnum<["CALENDAR_REQUEST", "CALENDAR_AUTO"]>>;
    bookingWhatsappDestination: z.ZodDefault<z.ZodEnum<["BUSINESS", "ASSISTED"]>>;
    bookingWhatsapp: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    bookingWhatsappText: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    whatsappAssistantEnabled: z.ZodDefault<z.ZodBoolean>;
    landingAssistantEnabled: z.ZodDefault<z.ZodBoolean>;
    showAboutSection: z.ZodDefault<z.ZodBoolean>;
    showPrices: z.ZodDefault<z.ZodBoolean>;
    showBarbers: z.ZodDefault<z.ZodBoolean>;
    showServices: z.ZodDefault<z.ZodBoolean>;
    showGallery: z.ZodDefault<z.ZodBoolean>;
    showAddress: z.ZodDefault<z.ZodBoolean>;
    showBookingButton: z.ZodDefault<z.ZodBoolean>;
    showWhatsappButton: z.ZodDefault<z.ZodBoolean>;
    landingSlug: z.ZodEffects<z.ZodEffects<z.ZodString, string, string>, string, string>;
    landingTitle: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    landingSubtitle: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    landingBannerImageUrl: z.ZodNullable<z.ZodUnion<[z.ZodOptional<z.ZodEffects<z.ZodString, string, string>>, z.ZodLiteral<"">]>>;
    landingBannerPhrase: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    landingAboutEyebrow: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    landingAboutTitle: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    landingAboutText: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    landingAboutMarca: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    landingAboutEquipo: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    landingAboutTurnos: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    landingPrimaryColor: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    landingWhatsapp: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    landingInstagram: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
    landingFacebook: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
    landingTiktok: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
    landingWebsite: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
    landingEmail: z.ZodEffects<z.ZodUnion<[z.ZodString, z.ZodNull, z.ZodUndefined]>, string | null, string | null | undefined>;
    landingPhone: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    landingAddress: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    landingCity: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    landingProvince: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    galleryItems: z.ZodDefault<z.ZodArray<z.ZodObject<{
        imageUrl: z.ZodNullable<z.ZodUnion<[z.ZodOptional<z.ZodEffects<z.ZodString, string, string>>, z.ZodLiteral<"">]>>;
        title: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        subtitle: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    }, "strip", z.ZodTypeAny, {
        title?: string | null | undefined;
        imageUrl?: string | null | undefined;
        subtitle?: string | null | undefined;
    }, {
        title?: string | null | undefined;
        imageUrl?: string | null | undefined;
        subtitle?: string | null | undefined;
    }>, "many">>;
}, "strip", z.ZodTypeAny, {
    landingEnabled: boolean;
    bookingEnabled: boolean;
    bookingMode: "WHATSAPP" | "CALENDAR_REQUEST" | "CALENDAR_AUTO";
    bookingConfirmationMode: "CALENDAR_REQUEST" | "CALENDAR_AUTO";
    bookingWhatsappDestination: "BUSINESS" | "ASSISTED";
    whatsappAssistantEnabled: boolean;
    landingAssistantEnabled: boolean;
    showAboutSection: boolean;
    showPrices: boolean;
    showBarbers: boolean;
    showServices: boolean;
    showGallery: boolean;
    showAddress: boolean;
    showBookingButton: boolean;
    showWhatsappButton: boolean;
    landingSlug: string;
    landingInstagram: string | null;
    landingFacebook: string | null;
    landingTiktok: string | null;
    landingWebsite: string | null;
    landingEmail: string | null;
    galleryItems: {
        title?: string | null | undefined;
        imageUrl?: string | null | undefined;
        subtitle?: string | null | undefined;
    }[];
    bookingWhatsapp?: string | null | undefined;
    bookingWhatsappText?: string | null | undefined;
    landingTitle?: string | null | undefined;
    landingSubtitle?: string | null | undefined;
    landingBannerImageUrl?: string | null | undefined;
    landingBannerPhrase?: string | null | undefined;
    landingAboutEyebrow?: string | null | undefined;
    landingAboutTitle?: string | null | undefined;
    landingAboutText?: string | null | undefined;
    landingAboutMarca?: string | null | undefined;
    landingAboutEquipo?: string | null | undefined;
    landingAboutTurnos?: string | null | undefined;
    landingPrimaryColor?: string | null | undefined;
    landingWhatsapp?: string | null | undefined;
    landingPhone?: string | null | undefined;
    landingAddress?: string | null | undefined;
    landingCity?: string | null | undefined;
    landingProvince?: string | null | undefined;
}, {
    landingEnabled: boolean;
    landingSlug: string;
    bookingEnabled?: boolean | undefined;
    bookingMode?: "WHATSAPP" | "CALENDAR_REQUEST" | "CALENDAR_AUTO" | undefined;
    bookingConfirmationMode?: "CALENDAR_REQUEST" | "CALENDAR_AUTO" | undefined;
    bookingWhatsappDestination?: "BUSINESS" | "ASSISTED" | undefined;
    bookingWhatsapp?: string | null | undefined;
    bookingWhatsappText?: string | null | undefined;
    whatsappAssistantEnabled?: boolean | undefined;
    landingAssistantEnabled?: boolean | undefined;
    showAboutSection?: boolean | undefined;
    showPrices?: boolean | undefined;
    showBarbers?: boolean | undefined;
    showServices?: boolean | undefined;
    showGallery?: boolean | undefined;
    showAddress?: boolean | undefined;
    showBookingButton?: boolean | undefined;
    showWhatsappButton?: boolean | undefined;
    landingTitle?: string | null | undefined;
    landingSubtitle?: string | null | undefined;
    landingBannerImageUrl?: string | null | undefined;
    landingBannerPhrase?: string | null | undefined;
    landingAboutEyebrow?: string | null | undefined;
    landingAboutTitle?: string | null | undefined;
    landingAboutText?: string | null | undefined;
    landingAboutMarca?: string | null | undefined;
    landingAboutEquipo?: string | null | undefined;
    landingAboutTurnos?: string | null | undefined;
    landingPrimaryColor?: string | null | undefined;
    landingWhatsapp?: string | null | undefined;
    landingInstagram?: string | null | undefined;
    landingFacebook?: string | null | undefined;
    landingTiktok?: string | null | undefined;
    landingWebsite?: string | null | undefined;
    landingEmail?: string | null | undefined;
    landingPhone?: string | null | undefined;
    landingAddress?: string | null | undefined;
    landingCity?: string | null | undefined;
    landingProvince?: string | null | undefined;
    galleryItems?: {
        title?: string | null | undefined;
        imageUrl?: string | null | undefined;
        subtitle?: string | null | undefined;
    }[] | undefined;
}>, {
    landingEnabled: boolean;
    bookingEnabled: boolean;
    bookingMode: "WHATSAPP" | "CALENDAR_REQUEST" | "CALENDAR_AUTO";
    bookingConfirmationMode: "CALENDAR_REQUEST" | "CALENDAR_AUTO";
    bookingWhatsappDestination: "BUSINESS" | "ASSISTED";
    whatsappAssistantEnabled: boolean;
    landingAssistantEnabled: boolean;
    showAboutSection: boolean;
    showPrices: boolean;
    showBarbers: boolean;
    showServices: boolean;
    showGallery: boolean;
    showAddress: boolean;
    showBookingButton: boolean;
    showWhatsappButton: boolean;
    landingSlug: string;
    landingInstagram: string | null;
    landingFacebook: string | null;
    landingTiktok: string | null;
    landingWebsite: string | null;
    landingEmail: string | null;
    galleryItems: {
        title?: string | null | undefined;
        imageUrl?: string | null | undefined;
        subtitle?: string | null | undefined;
    }[];
    bookingWhatsapp?: string | null | undefined;
    bookingWhatsappText?: string | null | undefined;
    landingTitle?: string | null | undefined;
    landingSubtitle?: string | null | undefined;
    landingBannerImageUrl?: string | null | undefined;
    landingBannerPhrase?: string | null | undefined;
    landingAboutEyebrow?: string | null | undefined;
    landingAboutTitle?: string | null | undefined;
    landingAboutText?: string | null | undefined;
    landingAboutMarca?: string | null | undefined;
    landingAboutEquipo?: string | null | undefined;
    landingAboutTurnos?: string | null | undefined;
    landingPrimaryColor?: string | null | undefined;
    landingWhatsapp?: string | null | undefined;
    landingPhone?: string | null | undefined;
    landingAddress?: string | null | undefined;
    landingCity?: string | null | undefined;
    landingProvince?: string | null | undefined;
}, {
    landingEnabled: boolean;
    landingSlug: string;
    bookingEnabled?: boolean | undefined;
    bookingMode?: "WHATSAPP" | "CALENDAR_REQUEST" | "CALENDAR_AUTO" | undefined;
    bookingConfirmationMode?: "CALENDAR_REQUEST" | "CALENDAR_AUTO" | undefined;
    bookingWhatsappDestination?: "BUSINESS" | "ASSISTED" | undefined;
    bookingWhatsapp?: string | null | undefined;
    bookingWhatsappText?: string | null | undefined;
    whatsappAssistantEnabled?: boolean | undefined;
    landingAssistantEnabled?: boolean | undefined;
    showAboutSection?: boolean | undefined;
    showPrices?: boolean | undefined;
    showBarbers?: boolean | undefined;
    showServices?: boolean | undefined;
    showGallery?: boolean | undefined;
    showAddress?: boolean | undefined;
    showBookingButton?: boolean | undefined;
    showWhatsappButton?: boolean | undefined;
    landingTitle?: string | null | undefined;
    landingSubtitle?: string | null | undefined;
    landingBannerImageUrl?: string | null | undefined;
    landingBannerPhrase?: string | null | undefined;
    landingAboutEyebrow?: string | null | undefined;
    landingAboutTitle?: string | null | undefined;
    landingAboutText?: string | null | undefined;
    landingAboutMarca?: string | null | undefined;
    landingAboutEquipo?: string | null | undefined;
    landingAboutTurnos?: string | null | undefined;
    landingPrimaryColor?: string | null | undefined;
    landingWhatsapp?: string | null | undefined;
    landingInstagram?: string | null | undefined;
    landingFacebook?: string | null | undefined;
    landingTiktok?: string | null | undefined;
    landingWebsite?: string | null | undefined;
    landingEmail?: string | null | undefined;
    landingPhone?: string | null | undefined;
    landingAddress?: string | null | undefined;
    landingCity?: string | null | undefined;
    landingProvince?: string | null | undefined;
    galleryItems?: {
        title?: string | null | undefined;
        imageUrl?: string | null | undefined;
        subtitle?: string | null | undefined;
    }[] | undefined;
}>;
export declare const appointmentSettingsSchema: z.ZodObject<{
    appointmentOverlapPolicy: z.ZodDefault<z.ZodEnum<["BLOCK", "WARN", "ALLOW"]>>;
    appointmentGridIntervalMinutes: z.ZodDefault<z.ZodUnion<[z.ZodLiteral<15>, z.ZodLiteral<30>]>>;
    appointmentDefaultStatus: z.ZodDefault<z.ZodEnum<["PENDIENTE", "CONFIRMADO", "EN_ATENCION", "ATENDIDO", "CANCELADO", "NO_ASISTIO", "BLOQUEADO"]>>;
    createDraftSaleFromAppointment: z.ZodDefault<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    appointmentOverlapPolicy: "BLOCK" | "WARN" | "ALLOW";
    appointmentGridIntervalMinutes: 15 | 30;
    appointmentDefaultStatus: "PENDIENTE" | "CONFIRMADO" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO" | "BLOQUEADO";
    createDraftSaleFromAppointment: boolean;
}, {
    appointmentOverlapPolicy?: "BLOCK" | "WARN" | "ALLOW" | undefined;
    appointmentGridIntervalMinutes?: 15 | 30 | undefined;
    appointmentDefaultStatus?: "PENDIENTE" | "CONFIRMADO" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO" | "BLOQUEADO" | undefined;
    createDraftSaleFromAppointment?: boolean | undefined;
}>;
export declare const publicBookingSettingsSchema: z.ZodObject<{
    publicBookingHoldMinutes: z.ZodDefault<z.ZodNumber>;
    publicBookingDefaultAppointmentStatus: z.ZodDefault<z.ZodEnum<["PENDIENTE", "CONFIRMADO", "EN_ATENCION", "ATENDIDO", "CANCELADO", "NO_ASISTIO", "BLOQUEADO"]>>;
    publicBookingCreateDraftSale: z.ZodDefault<z.ZodBoolean>;
    publicBookingAllowChooseBranch: z.ZodDefault<z.ZodBoolean>;
    publicBookingAllowChooseBarber: z.ZodDefault<z.ZodBoolean>;
    publicBookingAllowAnyBarber: z.ZodDefault<z.ZodBoolean>;
    publicBookingBranchMode: z.ZodDefault<z.ZodEnum<["CHOOSE_BRANCH", "DEFAULT_BRANCH", "AUTO_BY_AVAILABILITY"]>>;
    defaultSucursalId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    publicBookingRequirePhone: z.ZodDefault<z.ZodBoolean>;
    publicBookingRequireEmail: z.ZodDefault<z.ZodBoolean>;
    publicBookingRequireTransactionalConsent: z.ZodDefault<z.ZodBoolean>;
    publicBookingAskMarketingConsent: z.ZodDefault<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    publicBookingHoldMinutes: number;
    publicBookingDefaultAppointmentStatus: "PENDIENTE" | "CONFIRMADO" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO" | "BLOQUEADO";
    publicBookingCreateDraftSale: boolean;
    publicBookingAllowChooseBranch: boolean;
    publicBookingAllowChooseBarber: boolean;
    publicBookingAllowAnyBarber: boolean;
    publicBookingBranchMode: "CHOOSE_BRANCH" | "DEFAULT_BRANCH" | "AUTO_BY_AVAILABILITY";
    publicBookingRequirePhone: boolean;
    publicBookingRequireEmail: boolean;
    publicBookingRequireTransactionalConsent: boolean;
    publicBookingAskMarketingConsent: boolean;
    defaultSucursalId?: string | null | undefined;
}, {
    publicBookingHoldMinutes?: number | undefined;
    publicBookingDefaultAppointmentStatus?: "PENDIENTE" | "CONFIRMADO" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO" | "BLOQUEADO" | undefined;
    publicBookingCreateDraftSale?: boolean | undefined;
    publicBookingAllowChooseBranch?: boolean | undefined;
    publicBookingAllowChooseBarber?: boolean | undefined;
    publicBookingAllowAnyBarber?: boolean | undefined;
    publicBookingBranchMode?: "CHOOSE_BRANCH" | "DEFAULT_BRANCH" | "AUTO_BY_AVAILABILITY" | undefined;
    defaultSucursalId?: string | null | undefined;
    publicBookingRequirePhone?: boolean | undefined;
    publicBookingRequireEmail?: boolean | undefined;
    publicBookingRequireTransactionalConsent?: boolean | undefined;
    publicBookingAskMarketingConsent?: boolean | undefined;
}>;
export declare const publicBookingAvailabilityQuerySchema: z.ZodEffects<z.ZodEffects<z.ZodObject<{
    sucursalId: z.ZodOptional<z.ZodString>;
    barberId: z.ZodOptional<z.ZodString>;
    date: z.ZodString;
    anyBarber: z.ZodEffects<z.ZodOptional<z.ZodUnion<[z.ZodLiteral<"true">, z.ZodLiteral<"false">, z.ZodBoolean]>>, boolean, boolean | "true" | "false" | undefined>;
} & {
    serviceId: z.ZodOptional<z.ZodString>;
    serviceIds: z.ZodEffects<z.ZodOptional<z.ZodArray<z.ZodString, "many">>, string[] | undefined, unknown>;
}, "strip", z.ZodTypeAny, {
    date: string;
    anyBarber: boolean;
    serviceId?: string | undefined;
    serviceIds?: string[] | undefined;
    sucursalId?: string | undefined;
    barberId?: string | undefined;
}, {
    date: string;
    serviceId?: string | undefined;
    serviceIds?: unknown;
    sucursalId?: string | undefined;
    barberId?: string | undefined;
    anyBarber?: boolean | "true" | "false" | undefined;
}>, {
    date: string;
    anyBarber: boolean;
    serviceId?: string | undefined;
    serviceIds?: string[] | undefined;
    sucursalId?: string | undefined;
    barberId?: string | undefined;
} & {
    serviceId: unknown;
    serviceIds: unknown[];
}, {
    date: string;
    serviceId?: string | undefined;
    serviceIds?: unknown;
    sucursalId?: string | undefined;
    barberId?: string | undefined;
    anyBarber?: boolean | "true" | "false" | undefined;
}>, {
    date: string;
    anyBarber: boolean;
    serviceId?: string | undefined;
    serviceIds?: string[] | undefined;
    sucursalId?: string | undefined;
    barberId?: string | undefined;
} & {
    serviceId: unknown;
    serviceIds: unknown[];
}, {
    date: string;
    serviceId?: string | undefined;
    serviceIds?: unknown;
    sucursalId?: string | undefined;
    barberId?: string | undefined;
    anyBarber?: boolean | "true" | "false" | undefined;
}>;
export declare const publicBookingHoldCreateSchema: z.ZodEffects<z.ZodEffects<z.ZodObject<{
    sucursalId: z.ZodString;
    barberId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    startsAt: z.ZodString;
    customerName: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    customerPhone: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    anyBarber: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
} & {
    serviceId: z.ZodOptional<z.ZodString>;
    serviceIds: z.ZodEffects<z.ZodOptional<z.ZodArray<z.ZodString, "many">>, string[] | undefined, unknown>;
}, "strip", z.ZodTypeAny, {
    sucursalId: string;
    anyBarber: boolean;
    startsAt: string;
    serviceId?: string | undefined;
    serviceIds?: string[] | undefined;
    barberId?: string | null | undefined;
    customerName?: string | null | undefined;
    customerPhone?: string | null | undefined;
}, {
    sucursalId: string;
    startsAt: string;
    serviceId?: string | undefined;
    serviceIds?: unknown;
    barberId?: string | null | undefined;
    anyBarber?: boolean | undefined;
    customerName?: string | null | undefined;
    customerPhone?: string | null | undefined;
}>, {
    sucursalId: string;
    anyBarber: boolean;
    startsAt: string;
    serviceId?: string | undefined;
    serviceIds?: string[] | undefined;
    barberId?: string | null | undefined;
    customerName?: string | null | undefined;
    customerPhone?: string | null | undefined;
} & {
    serviceId: unknown;
    serviceIds: unknown[];
}, {
    sucursalId: string;
    startsAt: string;
    serviceId?: string | undefined;
    serviceIds?: unknown;
    barberId?: string | null | undefined;
    anyBarber?: boolean | undefined;
    customerName?: string | null | undefined;
    customerPhone?: string | null | undefined;
}>, {
    sucursalId: string;
    anyBarber: boolean;
    startsAt: string;
    serviceId?: string | undefined;
    serviceIds?: string[] | undefined;
    barberId?: string | null | undefined;
    customerName?: string | null | undefined;
    customerPhone?: string | null | undefined;
} & {
    serviceId: unknown;
    serviceIds: unknown[];
}, {
    sucursalId: string;
    startsAt: string;
    serviceId?: string | undefined;
    serviceIds?: unknown;
    barberId?: string | null | undefined;
    anyBarber?: boolean | undefined;
    customerName?: string | null | undefined;
    customerPhone?: string | null | undefined;
}>;
export declare const publicBookingConfirmationSchema: z.ZodEffects<z.ZodEffects<z.ZodObject<{
    holdId: z.ZodString;
    customerName: z.ZodString;
    customerPhone: z.ZodString;
    customerEmail: z.ZodNullable<z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>>;
    acceptsTransactionalNotifications: z.ZodBoolean;
    acceptsMarketingNotifications: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
    preferredChannel: z.ZodNullable<z.ZodOptional<z.ZodEnum<["WHATSAPP", "EMAIL", "SMS"]>>>;
} & {
    serviceId: z.ZodOptional<z.ZodString>;
    serviceIds: z.ZodEffects<z.ZodOptional<z.ZodArray<z.ZodString, "many">>, string[] | undefined, unknown>;
}, "strip", z.ZodTypeAny, {
    acceptsTransactionalNotifications: boolean;
    acceptsMarketingNotifications: boolean;
    customerName: string;
    customerPhone: string;
    holdId: string;
    preferredChannel?: "EMAIL" | "WHATSAPP" | "SMS" | null | undefined;
    serviceId?: string | undefined;
    serviceIds?: string[] | undefined;
    customerEmail?: string | null | undefined;
}, {
    acceptsTransactionalNotifications: boolean;
    customerName: string;
    customerPhone: string;
    holdId: string;
    acceptsMarketingNotifications?: boolean | undefined;
    preferredChannel?: "EMAIL" | "WHATSAPP" | "SMS" | null | undefined;
    serviceId?: string | undefined;
    serviceIds?: unknown;
    customerEmail?: string | null | undefined;
}>, {
    acceptsTransactionalNotifications: boolean;
    acceptsMarketingNotifications: boolean;
    customerName: string;
    customerPhone: string;
    holdId: string;
    preferredChannel?: "EMAIL" | "WHATSAPP" | "SMS" | null | undefined;
    serviceId?: string | undefined;
    serviceIds?: string[] | undefined;
    customerEmail?: string | null | undefined;
} & {
    serviceId: unknown;
    serviceIds: unknown[];
}, {
    acceptsTransactionalNotifications: boolean;
    customerName: string;
    customerPhone: string;
    holdId: string;
    acceptsMarketingNotifications?: boolean | undefined;
    preferredChannel?: "EMAIL" | "WHATSAPP" | "SMS" | null | undefined;
    serviceId?: string | undefined;
    serviceIds?: unknown;
    customerEmail?: string | null | undefined;
}>, {
    acceptsTransactionalNotifications: boolean;
    acceptsMarketingNotifications: boolean;
    customerName: string;
    customerPhone: string;
    holdId: string;
    preferredChannel?: "EMAIL" | "WHATSAPP" | "SMS" | null | undefined;
    serviceId?: string | undefined;
    serviceIds?: string[] | undefined;
    customerEmail?: string | null | undefined;
} & {
    serviceId: unknown;
    serviceIds: unknown[];
}, {
    acceptsTransactionalNotifications: boolean;
    customerName: string;
    customerPhone: string;
    holdId: string;
    acceptsMarketingNotifications?: boolean | undefined;
    preferredChannel?: "EMAIL" | "WHATSAPP" | "SMS" | null | undefined;
    serviceId?: string | undefined;
    serviceIds?: unknown;
    customerEmail?: string | null | undefined;
}>;
export declare const publicBookingRequestCreateSchema: z.ZodEffects<z.ZodEffects<z.ZodObject<{
    sucursalId: z.ZodString;
    barberId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    requestedStartsAt: z.ZodString;
    customerName: z.ZodString;
    customerPhone: z.ZodString;
    customerEmail: z.ZodNullable<z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>>;
    message: z.ZodNullable<z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>>;
    acceptsTransactionalNotifications: z.ZodBoolean;
    acceptsMarketingNotifications: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
    preferredChannel: z.ZodNullable<z.ZodOptional<z.ZodEnum<["WHATSAPP", "EMAIL", "SMS"]>>>;
    anyBarber: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
} & {
    serviceId: z.ZodOptional<z.ZodString>;
    serviceIds: z.ZodEffects<z.ZodOptional<z.ZodArray<z.ZodString, "many">>, string[] | undefined, unknown>;
}, "strip", z.ZodTypeAny, {
    acceptsTransactionalNotifications: boolean;
    acceptsMarketingNotifications: boolean;
    sucursalId: string;
    anyBarber: boolean;
    customerName: string;
    customerPhone: string;
    requestedStartsAt: string;
    message?: string | null | undefined;
    preferredChannel?: "EMAIL" | "WHATSAPP" | "SMS" | null | undefined;
    serviceId?: string | undefined;
    serviceIds?: string[] | undefined;
    barberId?: string | null | undefined;
    customerEmail?: string | null | undefined;
}, {
    acceptsTransactionalNotifications: boolean;
    sucursalId: string;
    customerName: string;
    customerPhone: string;
    requestedStartsAt: string;
    message?: string | null | undefined;
    acceptsMarketingNotifications?: boolean | undefined;
    preferredChannel?: "EMAIL" | "WHATSAPP" | "SMS" | null | undefined;
    serviceId?: string | undefined;
    serviceIds?: unknown;
    barberId?: string | null | undefined;
    anyBarber?: boolean | undefined;
    customerEmail?: string | null | undefined;
}>, {
    acceptsTransactionalNotifications: boolean;
    acceptsMarketingNotifications: boolean;
    sucursalId: string;
    anyBarber: boolean;
    customerName: string;
    customerPhone: string;
    requestedStartsAt: string;
    message?: string | null | undefined;
    preferredChannel?: "EMAIL" | "WHATSAPP" | "SMS" | null | undefined;
    serviceId?: string | undefined;
    serviceIds?: string[] | undefined;
    barberId?: string | null | undefined;
    customerEmail?: string | null | undefined;
} & {
    serviceId: unknown;
    serviceIds: unknown[];
}, {
    acceptsTransactionalNotifications: boolean;
    sucursalId: string;
    customerName: string;
    customerPhone: string;
    requestedStartsAt: string;
    message?: string | null | undefined;
    acceptsMarketingNotifications?: boolean | undefined;
    preferredChannel?: "EMAIL" | "WHATSAPP" | "SMS" | null | undefined;
    serviceId?: string | undefined;
    serviceIds?: unknown;
    barberId?: string | null | undefined;
    anyBarber?: boolean | undefined;
    customerEmail?: string | null | undefined;
}>, {
    acceptsTransactionalNotifications: boolean;
    acceptsMarketingNotifications: boolean;
    sucursalId: string;
    anyBarber: boolean;
    customerName: string;
    customerPhone: string;
    requestedStartsAt: string;
    message?: string | null | undefined;
    preferredChannel?: "EMAIL" | "WHATSAPP" | "SMS" | null | undefined;
    serviceId?: string | undefined;
    serviceIds?: string[] | undefined;
    barberId?: string | null | undefined;
    customerEmail?: string | null | undefined;
} & {
    serviceId: unknown;
    serviceIds: unknown[];
}, {
    acceptsTransactionalNotifications: boolean;
    sucursalId: string;
    customerName: string;
    customerPhone: string;
    requestedStartsAt: string;
    message?: string | null | undefined;
    acceptsMarketingNotifications?: boolean | undefined;
    preferredChannel?: "EMAIL" | "WHATSAPP" | "SMS" | null | undefined;
    serviceId?: string | undefined;
    serviceIds?: unknown;
    barberId?: string | null | undefined;
    anyBarber?: boolean | undefined;
    customerEmail?: string | null | undefined;
}>;
export declare const publicWhatsappLeadCreateSchema: z.ZodEffects<z.ZodObject<{
    serviceId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    serviceIds: z.ZodOptional<z.ZodNullable<z.ZodEffects<z.ZodOptional<z.ZodArray<z.ZodString, "many">>, string[] | undefined, unknown>>>;
    sucursalId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    barberId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    requestedStartsAt: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    customerName: z.ZodNullable<z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>>;
    customerPhone: z.ZodNullable<z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>>;
    customerEmail: z.ZodNullable<z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>>;
    message: z.ZodString;
}, "strip", z.ZodTypeAny, {
    message: string;
    serviceId?: string | null | undefined;
    serviceIds?: string[] | null | undefined;
    sucursalId?: string | null | undefined;
    barberId?: string | null | undefined;
    customerName?: string | null | undefined;
    customerPhone?: string | null | undefined;
    customerEmail?: string | null | undefined;
    requestedStartsAt?: string | null | undefined;
}, {
    message: string;
    serviceId?: string | null | undefined;
    serviceIds?: unknown;
    sucursalId?: string | null | undefined;
    barberId?: string | null | undefined;
    customerName?: string | null | undefined;
    customerPhone?: string | null | undefined;
    customerEmail?: string | null | undefined;
    requestedStartsAt?: string | null | undefined;
}>, {
    serviceIds: string[];
    message: string;
    serviceId?: string | null | undefined;
    sucursalId?: string | null | undefined;
    barberId?: string | null | undefined;
    customerName?: string | null | undefined;
    customerPhone?: string | null | undefined;
    customerEmail?: string | null | undefined;
    requestedStartsAt?: string | null | undefined;
}, {
    message: string;
    serviceId?: string | null | undefined;
    serviceIds?: unknown;
    sucursalId?: string | null | undefined;
    barberId?: string | null | undefined;
    customerName?: string | null | undefined;
    customerPhone?: string | null | undefined;
    customerEmail?: string | null | undefined;
    requestedStartsAt?: string | null | undefined;
}>;
export declare const professionalServiceAssignmentSchema: z.ZodObject<{
    professionalId: z.ZodString;
    serviceIds: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
}, "strip", z.ZodTypeAny, {
    serviceIds: string[];
    professionalId: string;
}, {
    professionalId: string;
    serviceIds?: string[] | undefined;
}>;
export declare const professionalAvailabilityRangeSchema: z.ZodObject<{
    dayOfWeek: z.ZodNumber;
    startTime: z.ZodString;
    endTime: z.ZodString;
}, "strip", z.ZodTypeAny, {
    dayOfWeek: number;
    startTime: string;
    endTime: string;
}, {
    dayOfWeek: number;
    startTime: string;
    endTime: string;
}>;
export declare const professionalAvailabilityAssignmentSchema: z.ZodObject<{
    professionalId: z.ZodString;
    availability: z.ZodDefault<z.ZodArray<z.ZodObject<{
        dayOfWeek: z.ZodNumber;
        startTime: z.ZodString;
        endTime: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        dayOfWeek: number;
        startTime: string;
        endTime: string;
    }, {
        dayOfWeek: number;
        startTime: string;
        endTime: string;
    }>, "many">>;
}, "strip", z.ZodTypeAny, {
    professionalId: string;
    availability: {
        dayOfWeek: number;
        startTime: string;
        endTime: string;
    }[];
}, {
    professionalId: string;
    availability?: {
        dayOfWeek: number;
        startTime: string;
        endTime: string;
    }[] | undefined;
}>;
export declare const proveedorSchema: z.ZodObject<{
    nombre: z.ZodString;
    cuit: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
    condicionIva: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
    telefono: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
    email: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
    direccion: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
    contacto: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
    observaciones: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    activo: z.ZodDefault<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    nombre: string;
    activo: boolean;
    email?: string | undefined;
    telefono?: string | undefined;
    cuit?: string | undefined;
    direccion?: string | undefined;
    observaciones?: string | null | undefined;
    condicionIva?: string | undefined;
    contacto?: string | undefined;
}, {
    nombre: string;
    email?: string | undefined;
    telefono?: string | undefined;
    cuit?: string | undefined;
    direccion?: string | undefined;
    observaciones?: string | null | undefined;
    condicionIva?: string | undefined;
    contacto?: string | undefined;
    activo?: boolean | undefined;
}>;
export declare const productoSchema: z.ZodEffects<z.ZodObject<{
    nombre: z.ZodString;
    marca: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
    descripcion: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
    categoria: z.ZodString;
    tipoInventario: z.ZodDefault<z.ZodEnum<["RETAIL", "CONSUMO_INTERNO", "HERRAMIENTA_EQUIPO", "SUMINISTRO"]>>;
    proveedorPrincipalId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    codigoInterno: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
    codigoBarras: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
    unidadMedida: z.ZodDefault<z.ZodEnum<["UNIDAD", "ML", "LITRO", "GRAMO", "KG", "PAQUETE", "CAJA"]>>;
    precioCompra: z.ZodNumber;
    precioVenta: z.ZodNumber;
    stockInicial: z.ZodDefault<z.ZodNumber>;
    stockMinimo: z.ZodNumber;
    stockMaximo: z.ZodNullable<z.ZodOptional<z.ZodNumber>>;
    ubicacion: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
    fechaVencimiento: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    activo: z.ZodDefault<z.ZodBoolean>;
    permiteVenta: z.ZodDefault<z.ZodBoolean>;
    controlaStock: z.ZodDefault<z.ZodBoolean>;
    esConsumoInterno: z.ZodDefault<z.ZodBoolean>;
    observaciones: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    nombre: string;
    categoria: string;
    activo: boolean;
    tipoInventario: "RETAIL" | "CONSUMO_INTERNO" | "HERRAMIENTA_EQUIPO" | "SUMINISTRO";
    unidadMedida: "UNIDAD" | "ML" | "LITRO" | "GRAMO" | "KG" | "PAQUETE" | "CAJA";
    precioCompra: number;
    precioVenta: number;
    stockInicial: number;
    stockMinimo: number;
    permiteVenta: boolean;
    controlaStock: boolean;
    esConsumoInterno: boolean;
    observaciones?: string | null | undefined;
    descripcion?: string | undefined;
    marca?: string | undefined;
    proveedorPrincipalId?: string | null | undefined;
    codigoInterno?: string | undefined;
    codigoBarras?: string | undefined;
    stockMaximo?: number | null | undefined;
    ubicacion?: string | undefined;
    fechaVencimiento?: string | null | undefined;
}, {
    nombre: string;
    categoria: string;
    precioCompra: number;
    precioVenta: number;
    stockMinimo: number;
    observaciones?: string | null | undefined;
    descripcion?: string | undefined;
    activo?: boolean | undefined;
    marca?: string | undefined;
    tipoInventario?: "RETAIL" | "CONSUMO_INTERNO" | "HERRAMIENTA_EQUIPO" | "SUMINISTRO" | undefined;
    proveedorPrincipalId?: string | null | undefined;
    codigoInterno?: string | undefined;
    codigoBarras?: string | undefined;
    unidadMedida?: "UNIDAD" | "ML" | "LITRO" | "GRAMO" | "KG" | "PAQUETE" | "CAJA" | undefined;
    stockInicial?: number | undefined;
    stockMaximo?: number | null | undefined;
    ubicacion?: string | undefined;
    fechaVencimiento?: string | null | undefined;
    permiteVenta?: boolean | undefined;
    controlaStock?: boolean | undefined;
    esConsumoInterno?: boolean | undefined;
}>, {
    nombre: string;
    categoria: string;
    activo: boolean;
    tipoInventario: "RETAIL" | "CONSUMO_INTERNO" | "HERRAMIENTA_EQUIPO" | "SUMINISTRO";
    unidadMedida: "UNIDAD" | "ML" | "LITRO" | "GRAMO" | "KG" | "PAQUETE" | "CAJA";
    precioCompra: number;
    precioVenta: number;
    stockInicial: number;
    stockMinimo: number;
    permiteVenta: boolean;
    controlaStock: boolean;
    esConsumoInterno: boolean;
    observaciones?: string | null | undefined;
    descripcion?: string | undefined;
    marca?: string | undefined;
    proveedorPrincipalId?: string | null | undefined;
    codigoInterno?: string | undefined;
    codigoBarras?: string | undefined;
    stockMaximo?: number | null | undefined;
    ubicacion?: string | undefined;
    fechaVencimiento?: string | null | undefined;
}, {
    nombre: string;
    categoria: string;
    precioCompra: number;
    precioVenta: number;
    stockMinimo: number;
    observaciones?: string | null | undefined;
    descripcion?: string | undefined;
    activo?: boolean | undefined;
    marca?: string | undefined;
    tipoInventario?: "RETAIL" | "CONSUMO_INTERNO" | "HERRAMIENTA_EQUIPO" | "SUMINISTRO" | undefined;
    proveedorPrincipalId?: string | null | undefined;
    codigoInterno?: string | undefined;
    codigoBarras?: string | undefined;
    unidadMedida?: "UNIDAD" | "ML" | "LITRO" | "GRAMO" | "KG" | "PAQUETE" | "CAJA" | undefined;
    stockInicial?: number | undefined;
    stockMaximo?: number | null | undefined;
    ubicacion?: string | undefined;
    fechaVencimiento?: string | null | undefined;
    permiteVenta?: boolean | undefined;
    controlaStock?: boolean | undefined;
    esConsumoInterno?: boolean | undefined;
}>;
export declare const productoPatchSchema: z.ZodObject<Omit<{
    nombre: z.ZodOptional<z.ZodString>;
    marca: z.ZodOptional<z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>>;
    descripcion: z.ZodOptional<z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>>;
    categoria: z.ZodOptional<z.ZodString>;
    tipoInventario: z.ZodOptional<z.ZodDefault<z.ZodEnum<["RETAIL", "CONSUMO_INTERNO", "HERRAMIENTA_EQUIPO", "SUMINISTRO"]>>>;
    proveedorPrincipalId: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    codigoInterno: z.ZodOptional<z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>>;
    codigoBarras: z.ZodOptional<z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>>;
    unidadMedida: z.ZodOptional<z.ZodDefault<z.ZodEnum<["UNIDAD", "ML", "LITRO", "GRAMO", "KG", "PAQUETE", "CAJA"]>>>;
    precioCompra: z.ZodOptional<z.ZodNumber>;
    precioVenta: z.ZodOptional<z.ZodNumber>;
    stockInicial: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
    stockMinimo: z.ZodOptional<z.ZodNumber>;
    stockMaximo: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodNumber>>>;
    ubicacion: z.ZodOptional<z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>>;
    fechaVencimiento: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    activo: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    permiteVenta: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    controlaStock: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    esConsumoInterno: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    observaciones: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
}, "stockInicial">, "strip", z.ZodTypeAny, {
    nombre?: string | undefined;
    observaciones?: string | null | undefined;
    categoria?: string | undefined;
    descripcion?: string | undefined;
    activo?: boolean | undefined;
    marca?: string | undefined;
    tipoInventario?: "RETAIL" | "CONSUMO_INTERNO" | "HERRAMIENTA_EQUIPO" | "SUMINISTRO" | undefined;
    proveedorPrincipalId?: string | null | undefined;
    codigoInterno?: string | undefined;
    codigoBarras?: string | undefined;
    unidadMedida?: "UNIDAD" | "ML" | "LITRO" | "GRAMO" | "KG" | "PAQUETE" | "CAJA" | undefined;
    precioCompra?: number | undefined;
    precioVenta?: number | undefined;
    stockMinimo?: number | undefined;
    stockMaximo?: number | null | undefined;
    ubicacion?: string | undefined;
    fechaVencimiento?: string | null | undefined;
    permiteVenta?: boolean | undefined;
    controlaStock?: boolean | undefined;
    esConsumoInterno?: boolean | undefined;
}, {
    nombre?: string | undefined;
    observaciones?: string | null | undefined;
    categoria?: string | undefined;
    descripcion?: string | undefined;
    activo?: boolean | undefined;
    marca?: string | undefined;
    tipoInventario?: "RETAIL" | "CONSUMO_INTERNO" | "HERRAMIENTA_EQUIPO" | "SUMINISTRO" | undefined;
    proveedorPrincipalId?: string | null | undefined;
    codigoInterno?: string | undefined;
    codigoBarras?: string | undefined;
    unidadMedida?: "UNIDAD" | "ML" | "LITRO" | "GRAMO" | "KG" | "PAQUETE" | "CAJA" | undefined;
    precioCompra?: number | undefined;
    precioVenta?: number | undefined;
    stockMinimo?: number | undefined;
    stockMaximo?: number | null | undefined;
    ubicacion?: string | undefined;
    fechaVencimiento?: string | null | undefined;
    permiteVenta?: boolean | undefined;
    controlaStock?: boolean | undefined;
    esConsumoInterno?: boolean | undefined;
}>;
export declare const turnoSchema: z.ZodEffects<z.ZodObject<{
    clienteId: z.ZodString;
    barberoId: z.ZodString;
    servicioId: z.ZodString;
    fecha: z.ZodString;
    horaInicio: z.ZodString;
    horaFin: z.ZodString;
    estado: z.ZodDefault<z.ZodEnum<["PENDIENTE", "CONFIRMADO", "EN_ATENCION", "ATENDIDO", "CANCELADO", "NO_ASISTIO", "BLOQUEADO"]>>;
    estadoAtencion: z.ZodDefault<z.ZodEnum<["PENDIENTE", "EN_ATENCION", "ATENDIDO", "CANCELADO", "NO_ASISTIO"]>>;
    estadoCobro: z.ZodDefault<z.ZodEnum<["PENDIENTE", "COBRADO", "NO_APLICA"]>>;
    precioEstimado: z.ZodDefault<z.ZodNumber>;
    precioFinal: z.ZodOptional<z.ZodNumber>;
    observaciones: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    clienteId: string;
    barberoId: string;
    servicioId: string;
    fecha: string;
    horaInicio: string;
    horaFin: string;
    estado: "PENDIENTE" | "CONFIRMADO" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO" | "BLOQUEADO";
    estadoAtencion: "PENDIENTE" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO";
    estadoCobro: "PENDIENTE" | "COBRADO" | "NO_APLICA";
    precioEstimado: number;
    observaciones?: string | null | undefined;
    precioFinal?: number | undefined;
}, {
    clienteId: string;
    barberoId: string;
    servicioId: string;
    fecha: string;
    horaInicio: string;
    horaFin: string;
    observaciones?: string | null | undefined;
    estado?: "PENDIENTE" | "CONFIRMADO" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO" | "BLOQUEADO" | undefined;
    estadoAtencion?: "PENDIENTE" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO" | undefined;
    estadoCobro?: "PENDIENTE" | "COBRADO" | "NO_APLICA" | undefined;
    precioEstimado?: number | undefined;
    precioFinal?: number | undefined;
}>, {
    clienteId: string;
    barberoId: string;
    servicioId: string;
    fecha: string;
    horaInicio: string;
    horaFin: string;
    estado: "PENDIENTE" | "CONFIRMADO" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO" | "BLOQUEADO";
    estadoAtencion: "PENDIENTE" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO";
    estadoCobro: "PENDIENTE" | "COBRADO" | "NO_APLICA";
    precioEstimado: number;
    observaciones?: string | null | undefined;
    precioFinal?: number | undefined;
}, {
    clienteId: string;
    barberoId: string;
    servicioId: string;
    fecha: string;
    horaInicio: string;
    horaFin: string;
    observaciones?: string | null | undefined;
    estado?: "PENDIENTE" | "CONFIRMADO" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO" | "BLOQUEADO" | undefined;
    estadoAtencion?: "PENDIENTE" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO" | undefined;
    estadoCobro?: "PENDIENTE" | "COBRADO" | "NO_APLICA" | undefined;
    precioEstimado?: number | undefined;
    precioFinal?: number | undefined;
}>;
export declare const turnoPatchSchema: z.ZodEffects<z.ZodObject<{
    clienteId: z.ZodOptional<z.ZodString>;
    barberoId: z.ZodOptional<z.ZodString>;
    servicioId: z.ZodOptional<z.ZodString>;
    fecha: z.ZodOptional<z.ZodString>;
    horaInicio: z.ZodOptional<z.ZodString>;
    horaFin: z.ZodOptional<z.ZodString>;
    estado: z.ZodOptional<z.ZodDefault<z.ZodEnum<["PENDIENTE", "CONFIRMADO", "EN_ATENCION", "ATENDIDO", "CANCELADO", "NO_ASISTIO", "BLOQUEADO"]>>>;
    estadoAtencion: z.ZodOptional<z.ZodDefault<z.ZodEnum<["PENDIENTE", "EN_ATENCION", "ATENDIDO", "CANCELADO", "NO_ASISTIO"]>>>;
    estadoCobro: z.ZodOptional<z.ZodDefault<z.ZodEnum<["PENDIENTE", "COBRADO", "NO_APLICA"]>>>;
    precioEstimado: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
    precioFinal: z.ZodOptional<z.ZodOptional<z.ZodNumber>>;
    observaciones: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
}, "strip", z.ZodTypeAny, {
    observaciones?: string | null | undefined;
    clienteId?: string | undefined;
    barberoId?: string | undefined;
    servicioId?: string | undefined;
    fecha?: string | undefined;
    horaInicio?: string | undefined;
    horaFin?: string | undefined;
    estado?: "PENDIENTE" | "CONFIRMADO" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO" | "BLOQUEADO" | undefined;
    estadoAtencion?: "PENDIENTE" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO" | undefined;
    estadoCobro?: "PENDIENTE" | "COBRADO" | "NO_APLICA" | undefined;
    precioEstimado?: number | undefined;
    precioFinal?: number | undefined;
}, {
    observaciones?: string | null | undefined;
    clienteId?: string | undefined;
    barberoId?: string | undefined;
    servicioId?: string | undefined;
    fecha?: string | undefined;
    horaInicio?: string | undefined;
    horaFin?: string | undefined;
    estado?: "PENDIENTE" | "CONFIRMADO" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO" | "BLOQUEADO" | undefined;
    estadoAtencion?: "PENDIENTE" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO" | undefined;
    estadoCobro?: "PENDIENTE" | "COBRADO" | "NO_APLICA" | undefined;
    precioEstimado?: number | undefined;
    precioFinal?: number | undefined;
}>, {
    observaciones?: string | null | undefined;
    clienteId?: string | undefined;
    barberoId?: string | undefined;
    servicioId?: string | undefined;
    fecha?: string | undefined;
    horaInicio?: string | undefined;
    horaFin?: string | undefined;
    estado?: "PENDIENTE" | "CONFIRMADO" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO" | "BLOQUEADO" | undefined;
    estadoAtencion?: "PENDIENTE" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO" | undefined;
    estadoCobro?: "PENDIENTE" | "COBRADO" | "NO_APLICA" | undefined;
    precioEstimado?: number | undefined;
    precioFinal?: number | undefined;
}, {
    observaciones?: string | null | undefined;
    clienteId?: string | undefined;
    barberoId?: string | undefined;
    servicioId?: string | undefined;
    fecha?: string | undefined;
    horaInicio?: string | undefined;
    horaFin?: string | undefined;
    estado?: "PENDIENTE" | "CONFIRMADO" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO" | "BLOQUEADO" | undefined;
    estadoAtencion?: "PENDIENTE" | "EN_ATENCION" | "ATENDIDO" | "CANCELADO" | "NO_ASISTIO" | undefined;
    estadoCobro?: "PENDIENTE" | "COBRADO" | "NO_APLICA" | undefined;
    precioEstimado?: number | undefined;
    precioFinal?: number | undefined;
}>;
export declare const movimientoCajaSchema: z.ZodObject<{
    fecha: z.ZodString;
    tipo: z.ZodEnum<["INGRESO", "EGRESO"]>;
    categoria: z.ZodEnum<["SERVICIO", "PRODUCTO", "SUELDO", "ALQUILER", "INSUMOS", "COMISION", "RETIRO", "COBRO_CLIENTE", "PAGO_PROVEEDOR", "AJUSTE", "OTRO"]>;
    descripcion: z.ZodString;
    clienteId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    barberoId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    servicioId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    productoId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    turnoId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    ventaId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    importe: z.ZodNumber;
    medioPago: z.ZodEnum<["EFECTIVO", "POSTNET", "TARJETA_DEBITO", "TARJETA_CREDITO", "TRANSFERENCIA", "MERCADO_PAGO", "CUENTA_CORRIENTE", "OTRO"]>;
    estado: z.ZodDefault<z.ZodEnum<["CONFIRMADO", "PENDIENTE", "ANULADO"]>>;
    observaciones: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    categoria: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "SUELDO" | "ALQUILER" | "INSUMOS" | "COMISION" | "RETIRO" | "COBRO_CLIENTE" | "PAGO_PROVEEDOR" | "OTRO";
    descripcion: string;
    fecha: string;
    estado: "PENDIENTE" | "CONFIRMADO" | "ANULADO";
    tipo: "INGRESO" | "EGRESO";
    importe: number;
    medioPago: "MERCADO_PAGO" | "OTRO" | "EFECTIVO" | "POSTNET" | "TARJETA_DEBITO" | "TARJETA_CREDITO" | "TRANSFERENCIA" | "CUENTA_CORRIENTE";
    observaciones?: string | null | undefined;
    clienteId?: string | null | undefined;
    barberoId?: string | null | undefined;
    servicioId?: string | null | undefined;
    productoId?: string | null | undefined;
    turnoId?: string | null | undefined;
    ventaId?: string | null | undefined;
}, {
    categoria: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "SUELDO" | "ALQUILER" | "INSUMOS" | "COMISION" | "RETIRO" | "COBRO_CLIENTE" | "PAGO_PROVEEDOR" | "OTRO";
    descripcion: string;
    fecha: string;
    tipo: "INGRESO" | "EGRESO";
    importe: number;
    medioPago: "MERCADO_PAGO" | "OTRO" | "EFECTIVO" | "POSTNET" | "TARJETA_DEBITO" | "TARJETA_CREDITO" | "TRANSFERENCIA" | "CUENTA_CORRIENTE";
    observaciones?: string | null | undefined;
    clienteId?: string | null | undefined;
    barberoId?: string | null | undefined;
    servicioId?: string | null | undefined;
    estado?: "PENDIENTE" | "CONFIRMADO" | "ANULADO" | undefined;
    productoId?: string | null | undefined;
    turnoId?: string | null | undefined;
    ventaId?: string | null | undefined;
}>;
export declare const ajusteInventarioSchema: z.ZodObject<{
    productoId: z.ZodString;
    cantidad: z.ZodNumber;
    tipoMovimiento: z.ZodEnum<["AJUSTE_POSITIVO", "AJUSTE_NEGATIVO"]>;
    observacion: z.ZodString;
    costoUnitario: z.ZodOptional<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    productoId: string;
    cantidad: number;
    tipoMovimiento: "AJUSTE_POSITIVO" | "AJUSTE_NEGATIVO";
    observacion: string;
    costoUnitario?: number | undefined;
}, {
    productoId: string;
    cantidad: number;
    tipoMovimiento: "AJUSTE_POSITIVO" | "AJUSTE_NEGATIVO";
    observacion: string;
    costoUnitario?: number | undefined;
}>;
export declare const ventaItemSchema: z.ZodEffects<z.ZodObject<{
    tipoItem: z.ZodEnum<["SERVICIO", "PRODUCTO", "AJUSTE", "DESCUENTO"]>;
    servicioId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    productoId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    barberoId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    descripcion: z.ZodString;
    cantidad: z.ZodNumber;
    precioUnitario: z.ZodNumber;
    descuento: z.ZodDefault<z.ZodNumber>;
    subtotal: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    descripcion: string;
    cantidad: number;
    tipoItem: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "DESCUENTO";
    precioUnitario: number;
    descuento: number;
    subtotal: number;
    barberoId?: string | null | undefined;
    servicioId?: string | null | undefined;
    productoId?: string | null | undefined;
}, {
    descripcion: string;
    cantidad: number;
    tipoItem: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "DESCUENTO";
    precioUnitario: number;
    subtotal: number;
    barberoId?: string | null | undefined;
    servicioId?: string | null | undefined;
    productoId?: string | null | undefined;
    descuento?: number | undefined;
}>, {
    descripcion: string;
    cantidad: number;
    tipoItem: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "DESCUENTO";
    precioUnitario: number;
    descuento: number;
    subtotal: number;
    barberoId?: string | null | undefined;
    servicioId?: string | null | undefined;
    productoId?: string | null | undefined;
}, {
    descripcion: string;
    cantidad: number;
    tipoItem: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "DESCUENTO";
    precioUnitario: number;
    subtotal: number;
    barberoId?: string | null | undefined;
    servicioId?: string | null | undefined;
    productoId?: string | null | undefined;
    descuento?: number | undefined;
}>;
export declare const ventaSchema: z.ZodEffects<z.ZodObject<{
    clienteId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    turnoId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    barberoId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    fecha: z.ZodString;
    estado: z.ZodDefault<z.ZodEnum<["BORRADOR", "CONFIRMADA", "COBRADA", "COBRADA_PARCIAL", "ANULADA"]>>;
    subtotal: z.ZodNumber;
    descuentoTotal: z.ZodDefault<z.ZodNumber>;
    total: z.ZodNumber;
    saldoPendiente: z.ZodDefault<z.ZodNumber>;
    observacion: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    items: z.ZodArray<z.ZodEffects<z.ZodObject<{
        tipoItem: z.ZodEnum<["SERVICIO", "PRODUCTO", "AJUSTE", "DESCUENTO"]>;
        servicioId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        productoId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        barberoId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        descripcion: z.ZodString;
        cantidad: z.ZodNumber;
        precioUnitario: z.ZodNumber;
        descuento: z.ZodDefault<z.ZodNumber>;
        subtotal: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        descripcion: string;
        cantidad: number;
        tipoItem: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "DESCUENTO";
        precioUnitario: number;
        descuento: number;
        subtotal: number;
        barberoId?: string | null | undefined;
        servicioId?: string | null | undefined;
        productoId?: string | null | undefined;
    }, {
        descripcion: string;
        cantidad: number;
        tipoItem: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "DESCUENTO";
        precioUnitario: number;
        subtotal: number;
        barberoId?: string | null | undefined;
        servicioId?: string | null | undefined;
        productoId?: string | null | undefined;
        descuento?: number | undefined;
    }>, {
        descripcion: string;
        cantidad: number;
        tipoItem: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "DESCUENTO";
        precioUnitario: number;
        descuento: number;
        subtotal: number;
        barberoId?: string | null | undefined;
        servicioId?: string | null | undefined;
        productoId?: string | null | undefined;
    }, {
        descripcion: string;
        cantidad: number;
        tipoItem: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "DESCUENTO";
        precioUnitario: number;
        subtotal: number;
        barberoId?: string | null | undefined;
        servicioId?: string | null | undefined;
        productoId?: string | null | undefined;
        descuento?: number | undefined;
    }>, "many">;
}, "strip", z.ZodTypeAny, {
    total: number;
    fecha: string;
    estado: "BORRADOR" | "CONFIRMADA" | "COBRADA" | "COBRADA_PARCIAL" | "ANULADA";
    subtotal: number;
    descuentoTotal: number;
    saldoPendiente: number;
    items: {
        descripcion: string;
        cantidad: number;
        tipoItem: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "DESCUENTO";
        precioUnitario: number;
        descuento: number;
        subtotal: number;
        barberoId?: string | null | undefined;
        servicioId?: string | null | undefined;
        productoId?: string | null | undefined;
    }[];
    clienteId?: string | null | undefined;
    barberoId?: string | null | undefined;
    turnoId?: string | null | undefined;
    observacion?: string | null | undefined;
}, {
    total: number;
    fecha: string;
    subtotal: number;
    items: {
        descripcion: string;
        cantidad: number;
        tipoItem: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "DESCUENTO";
        precioUnitario: number;
        subtotal: number;
        barberoId?: string | null | undefined;
        servicioId?: string | null | undefined;
        productoId?: string | null | undefined;
        descuento?: number | undefined;
    }[];
    clienteId?: string | null | undefined;
    barberoId?: string | null | undefined;
    estado?: "BORRADOR" | "CONFIRMADA" | "COBRADA" | "COBRADA_PARCIAL" | "ANULADA" | undefined;
    turnoId?: string | null | undefined;
    observacion?: string | null | undefined;
    descuentoTotal?: number | undefined;
    saldoPendiente?: number | undefined;
}>, {
    total: number;
    fecha: string;
    estado: "BORRADOR" | "CONFIRMADA" | "COBRADA" | "COBRADA_PARCIAL" | "ANULADA";
    subtotal: number;
    descuentoTotal: number;
    saldoPendiente: number;
    items: {
        descripcion: string;
        cantidad: number;
        tipoItem: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "DESCUENTO";
        precioUnitario: number;
        descuento: number;
        subtotal: number;
        barberoId?: string | null | undefined;
        servicioId?: string | null | undefined;
        productoId?: string | null | undefined;
    }[];
    clienteId?: string | null | undefined;
    barberoId?: string | null | undefined;
    turnoId?: string | null | undefined;
    observacion?: string | null | undefined;
}, {
    total: number;
    fecha: string;
    subtotal: number;
    items: {
        descripcion: string;
        cantidad: number;
        tipoItem: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "DESCUENTO";
        precioUnitario: number;
        subtotal: number;
        barberoId?: string | null | undefined;
        servicioId?: string | null | undefined;
        productoId?: string | null | undefined;
        descuento?: number | undefined;
    }[];
    clienteId?: string | null | undefined;
    barberoId?: string | null | undefined;
    estado?: "BORRADOR" | "CONFIRMADA" | "COBRADA" | "COBRADA_PARCIAL" | "ANULADA" | undefined;
    turnoId?: string | null | undefined;
    observacion?: string | null | undefined;
    descuentoTotal?: number | undefined;
    saldoPendiente?: number | undefined;
}>;
export declare const ventaPatchSchema: z.ZodObject<{
    clienteId: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    turnoId: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    barberoId: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    fecha: z.ZodOptional<z.ZodString>;
    estado: z.ZodOptional<z.ZodDefault<z.ZodEnum<["BORRADOR", "CONFIRMADA", "COBRADA", "COBRADA_PARCIAL", "ANULADA"]>>>;
    subtotal: z.ZodOptional<z.ZodNumber>;
    descuentoTotal: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
    total: z.ZodOptional<z.ZodNumber>;
    saldoPendiente: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
    observacion: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    items: z.ZodOptional<z.ZodArray<z.ZodEffects<z.ZodObject<{
        tipoItem: z.ZodEnum<["SERVICIO", "PRODUCTO", "AJUSTE", "DESCUENTO"]>;
        servicioId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        productoId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        barberoId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        descripcion: z.ZodString;
        cantidad: z.ZodNumber;
        precioUnitario: z.ZodNumber;
        descuento: z.ZodDefault<z.ZodNumber>;
        subtotal: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        descripcion: string;
        cantidad: number;
        tipoItem: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "DESCUENTO";
        precioUnitario: number;
        descuento: number;
        subtotal: number;
        barberoId?: string | null | undefined;
        servicioId?: string | null | undefined;
        productoId?: string | null | undefined;
    }, {
        descripcion: string;
        cantidad: number;
        tipoItem: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "DESCUENTO";
        precioUnitario: number;
        subtotal: number;
        barberoId?: string | null | undefined;
        servicioId?: string | null | undefined;
        productoId?: string | null | undefined;
        descuento?: number | undefined;
    }>, {
        descripcion: string;
        cantidad: number;
        tipoItem: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "DESCUENTO";
        precioUnitario: number;
        descuento: number;
        subtotal: number;
        barberoId?: string | null | undefined;
        servicioId?: string | null | undefined;
        productoId?: string | null | undefined;
    }, {
        descripcion: string;
        cantidad: number;
        tipoItem: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "DESCUENTO";
        precioUnitario: number;
        subtotal: number;
        barberoId?: string | null | undefined;
        servicioId?: string | null | undefined;
        productoId?: string | null | undefined;
        descuento?: number | undefined;
    }>, "many">>;
}, "strip", z.ZodTypeAny, {
    total?: number | undefined;
    clienteId?: string | null | undefined;
    barberoId?: string | null | undefined;
    fecha?: string | undefined;
    estado?: "BORRADOR" | "CONFIRMADA" | "COBRADA" | "COBRADA_PARCIAL" | "ANULADA" | undefined;
    turnoId?: string | null | undefined;
    observacion?: string | null | undefined;
    subtotal?: number | undefined;
    descuentoTotal?: number | undefined;
    saldoPendiente?: number | undefined;
    items?: {
        descripcion: string;
        cantidad: number;
        tipoItem: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "DESCUENTO";
        precioUnitario: number;
        descuento: number;
        subtotal: number;
        barberoId?: string | null | undefined;
        servicioId?: string | null | undefined;
        productoId?: string | null | undefined;
    }[] | undefined;
}, {
    total?: number | undefined;
    clienteId?: string | null | undefined;
    barberoId?: string | null | undefined;
    fecha?: string | undefined;
    estado?: "BORRADOR" | "CONFIRMADA" | "COBRADA" | "COBRADA_PARCIAL" | "ANULADA" | undefined;
    turnoId?: string | null | undefined;
    observacion?: string | null | undefined;
    subtotal?: number | undefined;
    descuentoTotal?: number | undefined;
    saldoPendiente?: number | undefined;
    items?: {
        descripcion: string;
        cantidad: number;
        tipoItem: "SERVICIO" | "PRODUCTO" | "AJUSTE" | "DESCUENTO";
        precioUnitario: number;
        subtotal: number;
        barberoId?: string | null | undefined;
        servicioId?: string | null | undefined;
        productoId?: string | null | undefined;
        descuento?: number | undefined;
    }[] | undefined;
}>;
export declare const cobroClienteSchema: z.ZodObject<{
    fecha: z.ZodString;
    medioPago: z.ZodEnum<["EFECTIVO", "POSTNET", "TARJETA_DEBITO", "TARJETA_CREDITO", "TRANSFERENCIA", "MERCADO_PAGO", "CUENTA_CORRIENTE", "OTRO"]>;
    monto: z.ZodNumber;
    observacion: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    fecha: string;
    medioPago: "MERCADO_PAGO" | "OTRO" | "EFECTIVO" | "POSTNET" | "TARJETA_DEBITO" | "TARJETA_CREDITO" | "TRANSFERENCIA" | "CUENTA_CORRIENTE";
    monto: number;
    observacion?: string | null | undefined;
}, {
    fecha: string;
    medioPago: "MERCADO_PAGO" | "OTRO" | "EFECTIVO" | "POSTNET" | "TARJETA_DEBITO" | "TARJETA_CREDITO" | "TRANSFERENCIA" | "CUENTA_CORRIENTE";
    monto: number;
    observacion?: string | null | undefined;
}>;
export declare const compraDetalleSchema: z.ZodObject<{
    productoId: z.ZodString;
    descripcion: z.ZodString;
    cantidad: z.ZodNumber;
    costoUnitario: z.ZodNumber;
    descuento: z.ZodDefault<z.ZodNumber>;
    subtotal: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    descripcion: string;
    productoId: string;
    cantidad: number;
    costoUnitario: number;
    descuento: number;
    subtotal: number;
}, {
    descripcion: string;
    productoId: string;
    cantidad: number;
    costoUnitario: number;
    subtotal: number;
    descuento?: number | undefined;
}>;
export declare const compraSchema: z.ZodObject<{
    proveedorId: z.ZodString;
    fecha: z.ZodString;
    numeroComprobante: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
    tipoComprobante: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
    estado: z.ZodDefault<z.ZodEnum<["BORRADOR", "CONFIRMADA", "ANULADA"]>>;
    subtotal: z.ZodNumber;
    descuentoTotal: z.ZodDefault<z.ZodNumber>;
    impuestosTotal: z.ZodDefault<z.ZodNumber>;
    total: z.ZodNumber;
    saldoPendiente: z.ZodDefault<z.ZodNumber>;
    observacion: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    detalles: z.ZodArray<z.ZodObject<{
        productoId: z.ZodString;
        descripcion: z.ZodString;
        cantidad: z.ZodNumber;
        costoUnitario: z.ZodNumber;
        descuento: z.ZodDefault<z.ZodNumber>;
        subtotal: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        descripcion: string;
        productoId: string;
        cantidad: number;
        costoUnitario: number;
        descuento: number;
        subtotal: number;
    }, {
        descripcion: string;
        productoId: string;
        cantidad: number;
        costoUnitario: number;
        subtotal: number;
        descuento?: number | undefined;
    }>, "many">;
}, "strip", z.ZodTypeAny, {
    total: number;
    fecha: string;
    estado: "BORRADOR" | "CONFIRMADA" | "ANULADA";
    subtotal: number;
    descuentoTotal: number;
    saldoPendiente: number;
    proveedorId: string;
    impuestosTotal: number;
    detalles: {
        descripcion: string;
        productoId: string;
        cantidad: number;
        costoUnitario: number;
        descuento: number;
        subtotal: number;
    }[];
    observacion?: string | null | undefined;
    numeroComprobante?: string | undefined;
    tipoComprobante?: string | undefined;
}, {
    total: number;
    fecha: string;
    subtotal: number;
    proveedorId: string;
    detalles: {
        descripcion: string;
        productoId: string;
        cantidad: number;
        costoUnitario: number;
        subtotal: number;
        descuento?: number | undefined;
    }[];
    estado?: "BORRADOR" | "CONFIRMADA" | "ANULADA" | undefined;
    observacion?: string | null | undefined;
    descuentoTotal?: number | undefined;
    saldoPendiente?: number | undefined;
    numeroComprobante?: string | undefined;
    tipoComprobante?: string | undefined;
    impuestosTotal?: number | undefined;
}>;
export declare const pagoProveedorSchema: z.ZodObject<{
    fecha: z.ZodString;
    medioPago: z.ZodEnum<["EFECTIVO", "POSTNET", "TARJETA_DEBITO", "TARJETA_CREDITO", "TRANSFERENCIA", "MERCADO_PAGO", "CUENTA_CORRIENTE", "OTRO"]>;
    monto: z.ZodNumber;
    observacion: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    compraId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    fecha: string;
    medioPago: "MERCADO_PAGO" | "OTRO" | "EFECTIVO" | "POSTNET" | "TARJETA_DEBITO" | "TARJETA_CREDITO" | "TRANSFERENCIA" | "CUENTA_CORRIENTE";
    monto: number;
    observacion?: string | null | undefined;
    compraId?: string | null | undefined;
}, {
    fecha: string;
    medioPago: "MERCADO_PAGO" | "OTRO" | "EFECTIVO" | "POSTNET" | "TARJETA_DEBITO" | "TARJETA_CREDITO" | "TRANSFERENCIA" | "CUENTA_CORRIENTE";
    monto: number;
    observacion?: string | null | undefined;
    compraId?: string | null | undefined;
}>;
export declare const conteoInventarioDetalleSchema: z.ZodObject<{
    productoId: z.ZodString;
    stockSistema: z.ZodNumber;
    stockContado: z.ZodNumber;
    diferencia: z.ZodNumber;
    observacion: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    productoId: string;
    stockSistema: number;
    stockContado: number;
    diferencia: number;
    observacion?: string | null | undefined;
}, {
    productoId: string;
    stockSistema: number;
    stockContado: number;
    diferencia: number;
    observacion?: string | null | undefined;
}>;
export declare const conteoInventarioSchema: z.ZodObject<{
    fecha: z.ZodString;
    estado: z.ZodDefault<z.ZodEnum<["BORRADOR", "CONFIRMADO", "ANULADO"]>>;
    observacion: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    detalles: z.ZodArray<z.ZodObject<{
        productoId: z.ZodString;
        stockSistema: z.ZodNumber;
        stockContado: z.ZodNumber;
        diferencia: z.ZodNumber;
        observacion: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    }, "strip", z.ZodTypeAny, {
        productoId: string;
        stockSistema: number;
        stockContado: number;
        diferencia: number;
        observacion?: string | null | undefined;
    }, {
        productoId: string;
        stockSistema: number;
        stockContado: number;
        diferencia: number;
        observacion?: string | null | undefined;
    }>, "many">;
}, "strip", z.ZodTypeAny, {
    fecha: string;
    estado: "CONFIRMADO" | "BORRADOR" | "ANULADO";
    detalles: {
        productoId: string;
        stockSistema: number;
        stockContado: number;
        diferencia: number;
        observacion?: string | null | undefined;
    }[];
    observacion?: string | null | undefined;
}, {
    fecha: string;
    detalles: {
        productoId: string;
        stockSistema: number;
        stockContado: number;
        diferencia: number;
        observacion?: string | null | undefined;
    }[];
    estado?: "CONFIRMADO" | "BORRADOR" | "ANULADO" | undefined;
    observacion?: string | null | undefined;
}>;
export type UserRole = z.infer<typeof userRoleSchema>;
export type AppPermission = z.infer<typeof appPermissionSchema>;
export type AccountPlan = z.infer<typeof accountPlanSchema>;
export type AccountFeature = z.infer<typeof accountFeatureSchema>;
export type CountryCode = z.infer<typeof countryCodeSchema>;
export type MercadoPagoCountry = z.infer<typeof mercadoPagoCountrySchema>;
export type SubscriptionStatus = z.infer<typeof subscriptionStatusSchema>;
export type PaymentProvider = z.infer<typeof paymentProviderSchema>;
export type PaymentScope = z.infer<typeof paymentScopeSchema>;
export type AccountPlanChangeStatus = z.infer<typeof accountPlanChangeStatusSchema>;
export type BillingCycle = z.infer<typeof billingCycleSchema>;
export type PaidPlanId = z.infer<typeof paidPlanIdSchema>;
export type ReferralPromotionType = z.infer<typeof referralPromotionTypeSchema>;
export type AccountAddonCode = z.infer<typeof accountAddonCodeSchema>;
export type AccountAddonStatus = z.infer<typeof accountAddonStatusSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type CreateMercadoPagoSubscriptionInput = z.infer<typeof createMercadoPagoSubscriptionSchema>;
export type CreateMercadoPagoPreferenceInput = z.infer<typeof createMercadoPagoPreferenceSchema>;
export type ChangeAccountPlanInput = z.infer<typeof changeAccountPlanSchema>;
export type CancelAccountSubscriptionInput = z.infer<typeof cancelAccountSubscriptionSchema>;
export type ReactivateAccountSubscriptionInput = z.infer<typeof reactivateAccountSubscriptionSchema>;
export type CreateBarberiaInput = z.infer<typeof createBarberiaSchema>;
export type UpdateBarberiaInput = z.infer<typeof updateBarberiaSchema>;
export type CreateSucursalInput = z.infer<typeof createSucursalSchema>;
export type UpdateSucursalInput = z.infer<typeof updateSucursalSchema>;
export type ClienteInput = z.infer<typeof clienteSchema>;
export type BarberoInput = z.infer<typeof barberoSchema>;
export type ServicioInput = z.infer<typeof servicioSchema>;
export type ProveedorInput = z.infer<typeof proveedorSchema>;
export type ProductoInput = z.infer<typeof productoSchema>;
export type ProductoPatchInput = z.infer<typeof productoPatchSchema>;
export type TurnoInput = z.infer<typeof turnoSchema>;
export type MovimientoCajaInput = z.infer<typeof movimientoCajaSchema>;
export type AjusteInventarioInput = z.infer<typeof ajusteInventarioSchema>;
export type VentaInput = z.infer<typeof ventaSchema>;
export type CobroClienteInput = z.infer<typeof cobroClienteSchema>;
export type CompraInput = z.infer<typeof compraSchema>;
export type PagoProveedorInput = z.infer<typeof pagoProveedorSchema>;
export type ConteoInventarioInput = z.infer<typeof conteoInventarioSchema>;
export type TwoFactorMethod = z.infer<typeof twoFactorMethodSchema>;
export declare const trustedDeviceHeaderName = "x-trusted-device-token";
export type JwtPayload = {
    sub: string;
    email: string;
    barberiaId?: string;
    sucursalId?: string | null;
    allSucursales?: boolean;
    securitySetupRequired?: boolean;
    impersonation?: {
        active: boolean;
        targetAccountId: string;
        targetBarberiaId: string;
        targetOwnerUserId: string;
        targetBusinessName?: string | null;
        sourceBarberiaId?: string | null;
        sourceSucursalId?: string | null;
    } | null;
    platformRole?: z.infer<typeof platformRoleSchema>;
};
export declare const rolePermissions: Record<UserRole, AppPermission[]>;
export declare function canAccessPermission(role: UserRole | null | undefined, permission: AppPermission): boolean;
export declare const appModules: readonly [{
    readonly key: "dashboard";
    readonly label: "Dashboard";
    readonly path: "/app/dashboard";
}, {
    readonly key: "turnos";
    readonly label: "Turnos";
    readonly path: "/app/turnos";
}, {
    readonly key: "clientes";
    readonly label: "Clientes";
    readonly path: "/app/clientes";
}, {
    readonly key: "barberos";
    readonly label: "Barberos";
    readonly path: "/app/barberos";
}, {
    readonly key: "servicios";
    readonly label: "Servicios";
    readonly path: "/app/servicios";
}, {
    readonly key: "inventario";
    readonly label: "Inventario";
    readonly path: "/app/productos";
}, {
    readonly key: "proveedores";
    readonly label: "Proveedores";
    readonly path: "/app/proveedores";
}, {
    readonly key: "compras";
    readonly label: "Compras";
    readonly path: "/app/compras";
}, {
    readonly key: "ventas";
    readonly label: "Ventas";
    readonly path: "/app/ventas";
}, {
    readonly key: "caja-diaria";
    readonly label: "Caja diaria";
    readonly path: "/app/caja-diaria";
}, {
    readonly key: "caja-mensual";
    readonly label: "Caja mensual";
    readonly path: "/app/caja-mensual";
}, {
    readonly key: "reportes";
    readonly label: "Reportes";
    readonly path: "/app/reportes";
}, {
    readonly key: "configuracion";
    readonly label: "Configuración";
    readonly path: "/app/configuracion";
}];
export declare const accountPlanLimits: Record<AccountPlan, {
    branches: number;
    barbers: number;
    clients: number | null;
}>;
export declare const accountPlanFeatures: Record<AccountPlan, AccountFeature[]>;
export declare const accountAddonCatalog: Record<AccountAddonCode, {
    quantityStep: number;
    limitIncrements: Partial<Record<'branches' | 'barbers', number>>;
    unlocks: Array<'AI_RECEPTIONIST' | 'PREMIUM_SUPPORT' | 'CUSTOM_DOMAIN'>;
}>;
export declare function hasAccountFeature(plan: AccountPlan, feature: AccountFeature): boolean;
export declare function canUseFeature(plan: AccountPlan, feature: AccountFeature): boolean;
export declare function getAccountPlanLimit(plan: AccountPlan, key: keyof (typeof accountPlanLimits)[AccountPlan]): number | null;
export declare function accountPlanRequiresPayment(plan: AccountPlan): plan is "PROFESSIONAL" | "MULTI_BRANCH";
export type PlanPriceBillingCycle = z.infer<typeof planPriceBillingCycleSchema>;
export declare const defaultPlanPriceCatalog: {
    INITIAL: {
        monthly: number;
        annual: number;
    };
    PROFESSIONAL: {
        monthly: number;
        annual: number;
    };
    MULTI_BRANCH: {
        monthly: number;
        annual: number;
    };
};
export type PlanPriceCatalog = typeof defaultPlanPriceCatalog;
export declare function resolvePlanPriceCatalog(overrides?: Partial<Record<AccountPlan, Partial<Record<PlanPriceBillingCycle, string | number | undefined>>>>): PlanPriceCatalog;
export declare function readPlanPriceCatalogFromEnv(source: Record<string, string | number | undefined>, prefix?: string): {
    INITIAL: {
        monthly: number;
        annual: number;
    };
    PROFESSIONAL: {
        monthly: number;
        annual: number;
    };
    MULTI_BRANCH: {
        monthly: number;
        annual: number;
    };
};
export declare function getPlanCyclePrice(catalog: PlanPriceCatalog, plan: AccountPlan, cycle: PlanPriceBillingCycle): number;
export declare function getPlanMonthlyEquivalentPrice(catalog: PlanPriceCatalog, plan: AccountPlan, cycle: PlanPriceBillingCycle): number;
export declare function getPlanAnnualSavingsPercentage(catalog: PlanPriceCatalog, plan: AccountPlan): number;
export declare function subscriptionAllowsDashboardAccess(status: SubscriptionStatus): status is "TRIAL" | "ACTIVE" | "GRACE_PERIOD";
export declare function supportsMercadoPagoCountry(countryCode: string): boolean;
export declare function planIdToAccountPlan(planId: PaidPlanId): AccountPlan;
export declare function accountPlanToPaidPlanId(plan: AccountPlan): PaidPlanId | null;
export declare function getAccountPlanTier(plan: AccountPlan): 1 | 2 | 0;
export declare function compareAccountPlanTier(left: AccountPlan, right: AccountPlan): number;
