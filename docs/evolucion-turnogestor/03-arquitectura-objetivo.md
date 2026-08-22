# Arquitectura objetivo

Estado: **PROPUESTA VIGENTE**

## Decisión principal

TurnoGestor será un núcleo único configurado por marca, vertical, área y especialidad. TurnoSalón y TurnoConsulta no deben convertirse en forks del producto.

## Topología comercial confirmada

| Entrada | Responsabilidad |
|---|---|
| turnogestor.com | plataforma general y catálogo completo |
| turnosalon.com | adquisición para estética, bienestar, peluquería y barbería |
| turnoconsulta.com | adquisición para salud, salud mental, rehabilitación y consulta profesional |
| barberos.fashion | compatibilidad de dominio mediante redirección a TurnoSalón |

La identidad pública se resuelve desde un registro compartido. Landing y API son únicas; cada sitio filtra catálogo, metadata, canonical y sitemap. Ver ADR-002.

## Capas conceptuales

1. Plataforma: identidad, autenticación, seguridad, cuenta, suscripción y operación global.
2. Tenant: cuenta y frontera operativa compatible con barberiaId mientras dure la transición.
3. Contexto: sucursal, profesional y rol activos.
4. Núcleo: personas, servicios, agenda, reservas, ventas, cobros, comunicaciones y reportes.
5. Configuración vertical: marca, dominio, módulos, terminología, navegación y acciones frecuentes.
6. Configuración por especialidad: presets, recursos, formularios, automatizaciones y contenido SEO.
7. Experiencia: sistema de diseño, iconos y patrones coherentes en cada plataforma.

## Arquitectura de experiencia

- compartir tokens, semántica, iconografía, contratos y patrones;
- no asumir que un componente React DOM puede reutilizarse sin adaptación en React Native;
- permitir implementaciones por plataforma cuando sean necesarias;
- evitar que cada pantalla decida colores, espaciado, overlays o estados;
- construir páginas mediante patrones compartidos, no mediante estilos locales.

## Arquitectura actual vs objetivo — reservas públicas

Objetivo: la reserva pública es un `Turno`, no una entidad intermedia de solicitud.

Estado confirmado en `main`: `PublicBookingRequest` fue eliminado. La landing y los asistentes (WhatsApp y Brisa) crean `Turno` con `source: PUBLIC_LANDING`; el portal de cliente se enlaza por `PublicBookingAccessToken.turnoId`. `PublicBookingHold` persiste sólo como bloqueo técnico temporal del modo auto. La confirmación o cancelación operativa vive en Agenda.

## Arquitectura actual vs objetivo — comunicaciones

Objetivo: el dominio de negocio (turnos, reservas, auth, invitaciones) no debe conocer a un proveedor de mensajería. Debe hablar con un servicio interno detrás de una interfaz de provider, de modo que `WHATSAPP`, `EMAIL`, `IN_APP` o `SMS` sean intercambiables.

Estado confirmado en `main`: existe un registry de providers en `apps/api/src/services/communication-providers.service.ts` (`CommunicationChannelProvider` con `sendTextMessage`). El envío de WhatsApp se resuelve por canal (`WhatsAppChannel.provider`, hoy `"META_CLOUD"`); la ingesta entrante normaliza a un tipo interno `IncomingWhatsAppEvent` en `conversation-engine.service.ts`. Persisten acoplamientos a Meta en el envelope de envío, el handshake del webhook y el Embedded Signup.

La evaluación de un provider alternativo (WAHA) es una decisión pendiente, no una arquitectura vigente. Detalle en [Línea 19](./lineas-de-trabajo/19-canal-whatsapp-y-provider.md).

## Configuración de cuenta

### Primer contrato persistente

La primera porción de este contrato se implementa sin duplicar el catálogo SEO ni convertir los parámetros comerciales en configuración implícita:

- `Cuenta.primarySpecialtyId` referencia opcionalmente una `Specialty` activa;
- el registro sólo vincula la especialidad cuando el `specialtySlug` recibido identifica una especialidad activa dentro de un área activa;
- `MarketingAttribution.specialtySlug` conserva el valor comercial original de las altas válidas;
- `MarketingAttribution.acquisitionSiteId` registra si la adquisición llegó desde TurnoGestor, TurnoSalón o TurnoConsulta;
- la sesión expone un `productProfile` resuelto con especialidad y área, o `null` para una cuenta general;
- un registro sin especialidad no adivina una configuración ni toma la primera opción del catálogo;
- un slug desconocido, una especialidad inactiva o un área inactiva rechazan el alta con `422` y rollback completo.

La atribución responde **de dónde vino la cuenta**. `primarySpecialtyId` responde **cómo se configura el producto**. Son datos relacionados, pero no intercambiables.

La elección de especialidad debería poder determinar progresivamente:

- terminología visible;
- servicios iniciales;
- duraciones;
- recursos;
- módulos principales;
- acciones rápidas;
- plantillas;
- automatizaciones;
- demo;
- contenido público.

La especialidad no debe crear bifurcaciones distribuidas por el código. Debe resolverse desde un contrato central.

El contrato inicial y sus límites están detallados en [Línea 03 — Especialidad como configuración de cuenta](lineas-de-trabajo/03-especialidad-configuracion-cuenta.md).

### Terminología y navegación resueltas

`ResolvedProductProfile` agrega terminología y preferencias de navegación sobre la identidad de especialidad:

- persona atendida;
- profesional;
- reserva;
- prestación;
- módulos primarios;
- acciones rápidas.

La prioridad de módulos se expresa con `AppPermission`, pero no reemplaza `rolePermissions`. El perfil adapta la experiencia y el rol autoriza la operación, según [ADR-003](decisiones/ADR-003-perfil-no-reemplaza-permisos.md).

## Evolución de dominio

Conceptos objetivo:

- Persona atendida: cliente o paciente según configuración.
- Profesional: generalización visible del barbero.
- Servicio: prestación reservable.
- Recurso: sillón, gabinete, consultorio, camilla, equipo o sala.
- Turno: reserva de tiempo, profesional y recursos.
- Registro de atención: evidencia estructurada posterior a un turno.
- Plantilla: definición reutilizable del registro.
- Automatización: reacción configurable a eventos del ciclo de atención.

## Compatibilidad

- barberiaId mantiene su función técnica hasta una migración planificada.
- Las rutas y contratos existentes no se renombran por motivos puramente cosméticos.
- La neutralización comienza en modelos de presentación y contratos nuevos.
- Toda migración estructural futura necesita ADR, compatibilidad y plan de datos.

## Dependencias

El constructor de formularios depende de un sistema de diseño suficiente para no crear una segunda interfaz incoherente. El lanzamiento de TurnoConsulta depende además de permisos, privacidad, auditoría y registros de atención.
