# BARBEROS.FASHION — Documentación para agentes — junio de 2026

## Propósito

Este paquete resume decisiones funcionales, cambios implementados y criterios operativos relevantes para agentes de desarrollo, QA y tareas focalizadas de junio de 2026 en Barber Manager / BarberOS Fashion.

El objetivo es dejar una base breve, navegable y accionable para futuras intervenciones sin reabrir exploraciones amplias del código.

## Documentos incluidos

1. `01-adquisicion-beneficios-campanas-y-landing30.md`
   - Estado actual de `LANDING30`, beneficios, overlays y `effectivePlan`.
   - Relación entre referidos, `BenefitCode`, atribución y alta pública.
   - Brechas actuales de campañas, UTM y prospectos.
   - Modelo futuro propuesto de marketing y adquisición.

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
   - Sección específica para notificaciones y eventos app/Superadmin.

7. `07-mapa-eventos-notificaciones-app-y-superadmin.md`
   - Mapa consolidado de eventos, notificaciones, alertas y toasts implementados o previstos.
   - Separación entre plano operativo/barbería y plano plataforma/Superadmin.
   - Reglas de destinatarios, privacidad, badge, toast, navegación y deduplicación.
   - Criterios para futuros eventos sin crear sistemas paralelos.

8. `08-politica-mobile-operativa.md`
   - Política mobile operativa global a partir del piloto de Turnos.
   - Jerarquía fija entre navegación, contexto, acciones, contenido y edición.
   - Componentes base reutilizables para mobile.
   - Z-index recomendados, reglas por tipo de pantalla y orden de migración.
   - Prioridad de expansión según uso operativo real y navegación visible.

9. `09-marketing-campaigns-atribucion.md`
   - Primer slice implementado de `MarketingCampaign` y `MarketingProspect`.
   - Atribución mínima persistida en register con `campaign`, `ref`, `code` y `utm_*`.
   - Rutas y UI mínimas de Superadmin para operar marketing sin tocar pagos ni overlays.

10. `10-relevamiento-conversation-engine-devops-y-agentes.md`
   - Estado real del `Conversation Engine` implementado en código.
   - Evaluación de reutilización para Bot DevOps interno y agentes tipo Qwen/Copilot.
   - Brechas de modelos, endpoints, UI y tests.
   - Roadmap seguro para bitácoras, prompts, runner aislado y futuras aprobaciones.

11. `11-whatsapp-account-notificaciones-portal-y-reservas-conversacionales.md`
   - Separación PLATFORM / ACCOUNT.
   - Capa ya implementada: canal ACCOUNT, eventos transaccionales y portal seguro.
   - Conclusión de relevamiento: no duplicar base ya hecha.
   - Próximo slice: inbound conversacional del WhatsApp ACCOUNT para reservas guiadas.
   - Criterios y límites para no mezclar reservas conversacionales con PLATFORM.

12. `12-landing-assistant-recepcionista-digital.md`
   - Asistente de landing / recepcionista digital.
   - Configuración global Superadmin.
   - Toggle Owner.
   - Widget público.
   - Handoff a Conversaciones.
   - `CALENDAR_REQUEST`, `CALENDAR_AUTO` y `WHATSAPP`.
   - Métricas en Dashboard y Reportes.
   - Reglas de UI compacta y mobile-first.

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
- Para pantallas operativas mobile, mantener la jerarquía global documentada en `08-politica-mobile-operativa.md` antes de introducir variaciones locales.
- No agrandar slices de trabajo sin necesidad.
- Priorizar validaciones focales antes de builds o suites amplias.
- No crear sistemas paralelos de notificaciones cuando ya exista `AppNotification`.
- Mantener separados los eventos tenant (`barberiaId` requerido) de los eventos plataforma (`barberiaId = null`).
- Tratar la política mobile operativa como regla global de sistema, no como mejoras sueltas por pantalla.
