# Línea 16 — Onboarding mobile mínimo

Estado: **COMPLETADA**

Base: `main@da587e8`

Onboarding A confirmado en `main@283732d`; Onboarding B confirmado en `main@65fc855`

Última actualización: 2026-08-22

## Objetivo

Permitir que una persona instale mobile, cree su cuenta, elija especialidad, configure una base sugerida de servicios o prestaciones y llegue a un Home operativo con Barbería, Sucursal Principal y membresía OWNER, sin depender del onboarding web.

## Composición

- patrón: wizard de tres pasos, ruta dedicada de sugerencias y rutas dedicadas para recuperación o acceso bloqueado;
- visible inicialmente: selección de área y especialidad; luego datos personales; finalmente nombre del negocio y resumen;
- bajo demanda: cada grupo de datos aparece sólo en su paso; el catálogo se filtra por área y usa fallback mínimo si la consulta falla; servicios o prestaciones sugeridas aparecen sólo después del bootstrap tenant;
- mobile: `BFScreen` conserva scroll keyboard-aware y el flujo fue validado en 390 y 430 px;
- acciones principales: Continuar, Crear cuenta, Agregar sugeridos, Omitir, reintento de configuración y Cerrar sesión permanecen dentro del viewport y sin scroll horizontal.

## Implementación local

`packages/api-client` expone de forma tipada los endpoints existentes:

- `GET /public/specialty-areas`;
- `POST /auth/register`;
- `POST /barberias`;
- `POST /servicios/presets/aplicar` con `presetId`, `presetVersion` y `confirmed: true`.

`apps/mobile/src/screens/RegisterScreen.tsx` implementa el wizard. Prioriza las especialidades V1 sin descartar otras especialidades activas y limita el fallback local a Barbería y Kinesiología.

`AuthProvider` persiste primero la sesión de registro, respeta `accessDecision` y, cuando la cuenta puede operar, crea la primera Barbería. El token renovado se usa para consultar `/auth/me` y persistir la sesión final.

`resolveSessionGate()` impide montar Home sin Cuenta, Barbería, Sucursal y membresía activa. El contexto Owner consolidado con `allSucursales=true` sigue siendo válido. Una interrupción entre registro y creación de Barbería abre `IncompleteSetupScreen`, donde el usuario puede reanudar o cerrar sesión. Una decisión comercial bloqueante abre `AccessBlockedScreen` antes de crear contexto operativo.

Mobile Onboarding B agrega `SuggestedServicesScreen` después del refresh operativo. Resuelve el preset desde el catálogo compartido y agrupa items por categoría, con duración y precio inicial informado como “Sin precio”. ProductProfile resuelve Servicios para salón y Prestaciones para consulta.

La pantalla no aplica automáticamente. Un marcador local ligado al `accountId` se crea sólo durante el registro mobile actual, después del bootstrap tenant. Aplicar u omitir lo elimina; login normal no lo crea y además limpia cualquier marcador anterior. Un preset vacío salta a Home. Una falla de API conserva sesión, pantalla, reintento y omisión. Una falla del storage local nunca invalida autenticación ni tenant y degrada a Home.

No existe endpoint tenant de preview o consulta de aplicaciones; el catálogo compartido es la fuente de la propuesta. `ServicePresetApplication` conserva auditoría al aplicar y el endpoint existente deduplica por origen y nombre. No se modificaron backend, Prisma ni migraciones.

## Validación

- `npm run typecheck:mobile`: correcto;
- pruebas focales de endpoints, prioridad de especialidades y session gate: 10/10;
- diagnósticos de editor en archivos tocados: sin errores;
- Barbería, 390 px: registro completo, Sucursal Principal, rol OWNER, Clientes, turnos y Nueva venta;
- Kinesiología, 430 px: falla controlada de `POST /barberias`, gate de configuración incompleta y reanudación correcta; Home con Pacientes, consultas y Agenda, sin Nueva venta;
- 390 y 430 px: `body` y raíz coinciden con el viewport, sin overflow horizontal;
- fixtures eliminadas en orden Barberías, Cuentas y Usuarios; verificación final: `account: 0`, `user: 0`, `barberias: 0`;
- API y PostgreSQL usados sólo en local; producción no fue mutada.

Validación adicional de Mobile Onboarding B:

- typecheck mobile correcto y suite focal combinada 18/18;
- Barbería, 390 px: seis servicios en Cortes, Barba, Combos y Tratamientos; segundo POST con `created: 0` y `existing: 6`;
- Kinesiología, 430 px: Prestaciones sugeridas, Consulta inicial y Control; Home con Pacientes/consultas y sin Nueva venta ni copy de Barbería;
- Omitir: Home operativo, marcador eliminado y cero servicios creados;
- error controlado: mensaje visible, sesión preservada, Reintentar y Omitir disponibles; reintento exitoso hasta Home;
- 390 y 430 px sin overflow horizontal; no hay formulario ni búsqueda en esta pantalla y no se abre teclado;
- persistencia previa al cleanup: Barbería 6 servicios, Kinesiología 2, Omitir 0 y Error/Reintento 6;
- cleanup final: cuentas 0, usuarios 0, Barberías 0, servicios 0 y aplicaciones 0.

## Criterios de aceptación

- [x] Login ofrece Crear cuenta.
- [x] La especialidad elegida se envía a registro y resuelve ProductProfile.
- [x] El alta crea Barbería, Sucursal Principal y OWNER mediante el endpoint existente.
- [x] Home se monta sólo después de persistir una sesión operativa renovada.
- [x] Una cuenta incompleta puede reanudar o cerrar sesión sin entrar a Home.
- [x] Una cuenta sin acceso al dashboard no crea silenciosamente contexto operativo.
- [x] El flujo respeta teclado y no presenta overflow en 390/430 px.
- [x] El registro mobile operativo muestra servicios o prestaciones sugeridas antes de Home.
- [x] Aplicar usa confirmación explícita y no duplica servicios al reintentar.
- [x] Omitir abre Home sin crear servicios y no vuelve a forzar el paso.
- [x] Error conserva sesión y permite reintentar u omitir.
- [x] Login de una cuenta existente no muestra sugerencias.

## Pendiente

Revisar el diff local y autorizar commit o publicación. El próximo paso de producto es Mobile V1 QA final; edición de servicios, precios, profesionales y horarios quedan fuera de esta línea.