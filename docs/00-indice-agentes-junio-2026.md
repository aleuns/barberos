# BARBEROS.FASHION — Documentación para agentes — 1, 2 y 3 de junio de 2026

## Propósito

Este paquete resume las decisiones funcionales, cambios implementados y próximos criterios de desarrollo tratados durante el 1, 2 y 3 de junio de 2026 para el proyecto **BARBERIAS / Barber Manager / Barberos.Fashion / BarberOS Fashion**.

El objetivo es dejar documentación útil para agentes de desarrollo, Copilot, QA y futuras tareas focalizadas.

## Documentos incluidos

1. `01-beneficios-landing30-trial-professional.md`
   - Cambio conceptual del alta pública.
   - `LANDING30` como `BenefitCode` de plataforma.
   - Trial público Professional por 30 días.
   - Separación entre plan real, plan efectivo y overlay.

2. `02-superadmin-beneficios-templates-codigos-asignaciones.md`
   - Edición de `BenefitTemplate`.
   - Uso de `BenefitCode`.
   - Pantallas Templates, Códigos y Asignaciones.
   - Revocación, desactivación y copia de links.

3. `03-access-decision-overlays-y-payment-pending.md`
   - Bug detectado en frontend.
   - `Protected()` debía respetar `accessDecision` como fuente de verdad.
   - Diferencia entre suscripción real `PENDING_PAYMENT` y acceso efectivo por overlay.

4. `04-superadmin-cuentas-desactivar-soft-delete.md`
   - Necesidad de limpieza operativa de cuentas que probaron y no pagaron.
   - Flujo de desactivación, soft delete y restauración.
   - Futura purga física con preview y backup.

5. `05-comunicacion-public-booking-cliente.md`
   - Flujo de solicitudes públicas de turno.
   - Reenvío email con `Reply-To` del salón.
   - Portal seguro del cliente.
   - Confirmar, solicitar cambio o cancelar sin login.

6. `06-validaciones-focales-y-comandos.md`
   - Política de validación eficiente.
   - Tests focales por módulo.
   - Builds por workspace afectado.
   - Reglas para pedir logs y exit codes a Copilot.

## Reglas generales consolidadas

- No tocar pagos, Mercado Pago, Rebill ni provider selection salvo pedido explícito.
- No usar `prisma db push` en producción.
- Para producción usar migraciones versionadas y `prisma migrate deploy`.
- Mantener la separación:
  - `ReferralCode` atribuye.
  - `BenefitCode` beneficia.
  - `BenefitTemplate` define qué se otorga.
  - `BenefitAssignment` registra el beneficio aplicado.
  - `AccountAccessOverlay` representa el efecto técnico de acceso.
- Diseñar UI mobile-first.
- No agrandar slices de trabajo sin necesidad.
- Priorizar validaciones focales antes de builds o suites amplias.

