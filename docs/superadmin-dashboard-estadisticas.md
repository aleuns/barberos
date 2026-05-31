# Dashboard Superadmin y estadisticas

Esta nota documenta la separacion conceptual y tecnica del area nueva de Dashboard Superadmin. No describe un modulo operativo extra: describe la superficie analitica y de monitoreo que convive con los modulos operativos existentes.

## Separacion conceptual

- Dashboard = estadisticas, monitoreo y control
- Cuentas = gestion operativa
- Referidos = gestion operativa
- Configuraciones = administracion tecnica y comercial
- Configuraciones > Planes = precios, limites, features y modulos

Dashboard no reemplaza a los modulos operativos. Los complementa con vistas agregadas y navegacion profunda.

## Criterio de UI para grillas operativas

Para nuevas pantallas operativas de Superadmin mantener este patron:

- la grilla debe priorizar ancho util y renglones compactos
- el detalle no debe ocupar una columna fija si puede abrirse bajo demanda
- usar side sheet o drawer de detalle desde acciones como `Ver detalle`
- si una accion puede resolverse dentro del contexto Superadmin, no desviar a onboarding ni a flujos operativos por impersonacion

## Menu Superadmin actual

Menu visible actual:

- Dashboard
- Cuentas
- Referidos
- Notificaciones
- Configuraciones

Reglas vigentes:

- no recrear menu `Sistema`
- no crear menu `Pagos`
- no crear menu `Mercado Pago`
- no mover `Planes` fuera de `Configuraciones`

## Subpantallas dentro de Dashboard

Las subpantallas actuales del Dashboard son:

- Resumen ejecutivo
- Ventas SaaS
- Suscripciones
- Cuentas
- Performance de barberias
- Referidos
- Riesgos

## 1. Dashboard > Resumen ejecutivo

Funcion:

Vista general de salud del SaaS.

Indicadores actuales:

- MRR estimado
- cobrado del mes
- cuentas activas
- cuentas pagas
- cuentas morosas
- altas del mes
- bajas o cancelaciones del mes
- pagos pendientes
- pagos fallidos
- errores ultimas 24 hs

Uso recomendado:

- seguir salud general del negocio
- detectar tensiones entre crecimiento, morosidad y fallas tecnicas
- abrir Seguridad si falta completar 2FA de la cuenta Superadmin

## 2. Dashboard > Ventas SaaS

Funcion:

Ingresos, cobros y evolucion comercial.

Indicadores actuales:

- ingresos por mes
- cobrado
- pendiente
- fallido
- desglose por plan
- serie agregada de cobros aprobados por plan

Nota operativa:

- no existe menu `Pagos`
- esta es la vista de cobros SaaS
- si hay multiples monedas en la ventana analizada, la UI usa una moneda principal de visualizacion y avisa que hay mezcla

## 3. Dashboard > Suscripciones

Funcion:

Control de estados de abonos y movimientos comerciales.

Estados del dominio que deben considerarse:

- `TRIAL`
- `PENDING_PAYMENT`
- `PENDING_ACTIVATION`
- `ACTIVE`
- `GRACE_PERIOD`
- `PAST_DUE`
- `PAYMENT_FAILED`
- `SUSPENDED`
- `CANCELLED`

Movimientos que se monitorean:

- upgrades
- downgrades
- cancelaciones
- reactivaciones

Capacidad adicional:

- acepta query params para navegacion profunda
- puede abrir la cuenta operativa asociada cuando llega `accountId`

## 4. Dashboard > Riesgos

Funcion:

Centro accionable de problemas comerciales y tecnicos.

Incluye:

- cuentas morosas
- `payment failed`
- `grace period`
- `past due`
- `suspended`
- backups vencidos o fallidos
- variables criticas o configuracion incompleta
- errores tecnicos
- webhooks no procesados
- links internos hacia cuentas, suscripciones, backups, auditoria tecnica y variables de entorno

Objetivo:

- centralizar una cola accionable de incidentes sin exponer datos sensibles de clientes finales

## 5. Dashboard > Performance de barberias

Funcion:

Uso real de la plataforma por cuenta.

Metricas disponibles:

- turnos
- ventas
- monto operativo
- reservas publicas
- clientes nuevos
- usuarios activos
- barberos activos
- ultimo acceso aproximado por senal operativa
- riesgo sugerido

Filtros y control:

- busqueda por cuenta
- plan
- estado de suscripcion
- riesgo
- rango de fechas
- ordenamiento por columnas

Notas:

- la vista es comparativa por cuenta
- no expone datos sensibles de clientes finales
- tiene links hacia `Cuentas` operativo y `Dashboard > Suscripciones`

## 6. Dashboard > Cuentas

Funcion:

Vista analitica de cuentas, separada del modulo operativo `Cuentas`.

Metricas disponibles:

- cuentas por plan
- cuentas por estado de suscripcion
- cuentas nuevas
- cuentas activas
- cuentas sin actividad reciente
- cuentas con riesgo alto
- altas por mes
- bajas o cancelaciones por mes

Navegacion cruzada:

- links hacia Performance mediante query params
- links hacia Suscripciones mediante query params
- soporte de `accountId`, `from`, `to`, `plan` y `status` para preservar contexto

## 7. Dashboard > Referidos

Funcion:

Vista analitica del programa de referidos, separada del modulo operativo `Referidos`.

Metricas disponibles:

- referentes activos
- invitados registrados
- invitados convertidos
- conversion
- puntos acumulados
- recompensas
- monto generado
- ranking de referentes
- conversiones por mes
- distribucion por plan

Navegacion cruzada:

- links profundos hacia el modulo operativo `Referidos`
- query params soportados: `referrerId`, `status`, `from`, `to`

## Cuentas y Referidos: analitico vs operativo

Regla importante:

- `Cuentas` operativo y `Dashboard > Cuentas` no son lo mismo
- `Referidos` operativo y `Dashboard > Referidos` no son lo mismo

Los modulos operativos resuelven gestion y auditoria puntual. El Dashboard resuelve analitica agregada, monitoreo y deteccion temprana.

## Configuraciones y su alcance

`Configuraciones` agrupa administracion tecnica y comercial:

- Planes
- Providers SaaS
- Variables de entorno
- Backups
- Auditoria tecnica
- Versiones
- Seguridad
- Alertas tecnicas

Regla de producto:

- Dashboard muestra metricas
- Configuraciones administra variables, planes, backups, auditoria, versiones, seguridad y alertas tecnicas

## Seccion tecnica: endpoints actuales

Endpoints analiticos actuales:

- `GET /api/platform/dashboard/summary`
- `GET /api/platform/revenue/monthly`
- `GET /api/platform/subscriptions/summary`
- `GET /api/platform/risks/summary`
- `GET /api/platform/barbershops/performance`
- `GET /api/platform/accounts/summary`
- `GET /api/platform/referrals/summary`

Reglas tecnicas:

- todos son `Superadmin-only`
- `Owner` normal no debe acceder
- deben devolver agregados por cuenta, plan, estado, riesgo o periodo
- no deben exponer datos sensibles de clientes finales
- se usan para vistas analiticas y navegacion profunda, no para reemplazar modulos operativos

Parametros relevantes actuales:

- `GET /api/platform/revenue/monthly` acepta `months`
- `GET /api/platform/barbershops/performance` acepta `from` y `to`
- `GET /api/platform/referrals/summary` acepta `from` y `to`

## Reglas de producto que no deben romperse

- no recrear menu `Sistema`
- no crear menu `Pagos`
- no crear menu `Mercado Pago`
- no mover `Planes` fuera de `Configuraciones`
- Dashboard muestra metricas y monitoreo
- Configuraciones administra variables, planes, backups, auditoria, versiones, seguridad y alertas tecnicas
- `Cuentas` operativo y `Dashboard > Cuentas` no son lo mismo
- `Referidos` operativo y `Dashboard > Referidos` no son lo mismo
- Rebill no se elimina aunque Argentina use Mercado Pago por defecto