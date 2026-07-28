# Línea 16 — Onboarding mobile mínimo

Estado: **VALIDACION LOCAL**

Base: `main@da587e8`

Sin rama, commit, PR, push ni deploy

Última actualización: 2026-07-28

## Objetivo

Permitir que una persona instale mobile, cree su cuenta, elija especialidad y llegue a un Home operativo con Barbería, Sucursal Principal y membresía OWNER, sin depender del onboarding web.

## Composición

- patrón: wizard de tres pasos y rutas dedicadas para recuperación o acceso bloqueado;
- visible inicialmente: selección de área y especialidad; luego datos personales; finalmente nombre del negocio y resumen;
- bajo demanda: cada grupo de datos aparece sólo en su paso; el catálogo se filtra por área y usa fallback mínimo si la consulta falla;
- mobile: `BFScreen` conserva scroll keyboard-aware y el flujo fue validado en 390 y 430 px;
- acciones principales: Continuar, Crear cuenta, reintento de configuración y Cerrar sesión permanecen dentro del viewport y sin scroll horizontal.

## Implementación local

`packages/api-client` expone de forma tipada los endpoints existentes:

- `GET /public/specialty-areas`;
- `POST /auth/register`;
- `POST /barberias`.

`apps/mobile/src/screens/RegisterScreen.tsx` implementa el wizard. Prioriza las especialidades V1 sin descartar otras especialidades activas y limita el fallback local a Barbería y Kinesiología.

`AuthProvider` persiste primero la sesión de registro, respeta `accessDecision` y, cuando la cuenta puede operar, crea la primera Barbería. El token renovado se usa para consultar `/auth/me` y persistir la sesión final.

`resolveSessionGate()` impide montar Home sin Cuenta, Barbería, Sucursal y membresía activa. El contexto Owner consolidado con `allSucursales=true` sigue siendo válido. Una interrupción entre registro y creación de Barbería abre `IncompleteSetupScreen`, donde el usuario puede reanudar o cerrar sesión. Una decisión comercial bloqueante abre `AccessBlockedScreen` antes de crear contexto operativo.

No se modificaron backend, Prisma ni migraciones. Los presets de servicios no forman parte de esta tanda porque requieren contexto tenant y quedan para una fase posterior.

## Validación

- `npm run typecheck:mobile`: correcto;
- pruebas focales de endpoints, prioridad de especialidades y session gate: 10/10;
- diagnósticos de editor en archivos tocados: sin errores;
- Barbería, 390 px: registro completo, Sucursal Principal, rol OWNER, Clientes, turnos y Nueva venta;
- Kinesiología, 430 px: falla controlada de `POST /barberias`, gate de configuración incompleta y reanudación correcta; Home con Pacientes, consultas y Agenda, sin Nueva venta;
- 390 y 430 px: `body` y raíz coinciden con el viewport, sin overflow horizontal;
- fixtures eliminadas en orden Barberías, Cuentas y Usuarios; verificación final: `account: 0`, `user: 0`, `barberias: 0`;
- API y PostgreSQL usados sólo en local; producción no fue mutada.

## Criterios de aceptación

- [x] Login ofrece Crear cuenta.
- [x] La especialidad elegida se envía a registro y resuelve ProductProfile.
- [x] El alta crea Barbería, Sucursal Principal y OWNER mediante el endpoint existente.
- [x] Home se monta sólo después de persistir una sesión operativa renovada.
- [x] Una cuenta incompleta puede reanudar o cerrar sesión sin entrar a Home.
- [x] Una cuenta sin acceso al dashboard no crea silenciosamente contexto operativo.
- [x] El flujo respeta teclado y no presenta overflow en 390/430 px.

## Pendiente

Revisar el diff local y autorizar commit o publicación. Diseñar en una tanda separada la aplicación explícita de presets después de crear el contexto tenant.