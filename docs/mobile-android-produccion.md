# Mobile Android contra producción

> Para la preparación de Google Play, package `com.turnogestor.app`, firma y AAB, consultar [mobile-android-play-release.md](./evolucion-turnogestor/mobile-android-play-release.md). El flujo de esta guía se conserva para QA interno y uso contra producción.

## Objetivo

Ejecutar o instalar la app Android apuntando explícitamente a la API productiva de TurnoGestor sin cambiar el flujo local por defecto.

## URL de API

- Variable usada por mobile: `EXPO_PUBLIC_API_URL`.
- Producción: `https://api.turnogestor.com/api`.
- Fallback local: `http://127.0.0.1:4000/api`.

La URL productiva vive en scripts y configuración de entorno, no en la lógica del cliente HTTP.

## Dev client contra API productiva

Para iniciar Metro sin abrir un dispositivo automáticamente:

```bash
npm run start:prod-api -w @barberos/mobile
```

Para configurar `adb reverse` de Metro y abrir Android:

```bash
npm run android:prod-api -w @barberos/mobile
```

Este perfil sólo cambia la API consumida. El bundle continúa servido por Metro local. No levanta ni modifica servidores productivos.

Si hay más de un dispositivo en `adb` o uno figura `unauthorized`, se recomienda iniciar Metro con `start:prod-api` y abrir el dev client en el dispositivo autorizado de forma explícita.

## QA permitido

- usar únicamente una cuenta productiva de prueba previamente autorizada;
- validar en modo lectura Home, Agenda, Clientes, Detalle de cliente y Detalle de turno;
- comprobar en el log del gateway o DevTools que las solicitudes usan `https://api.turnogestor.com/api`;
- no usar usuarios `seed.*`: pertenecen a entornos locales/demo y no son credenciales productivas;
- no crear turnos, clientes, ventas o cobros sin autorización expresa;
- no probar Venta rápida contra producción sin una cuenta y Sucursal de prueba identificadas.

La comprobación básica, sin autenticación ni escritura, es:

```bash
curl -i https://api.turnogestor.com/health
curl -i https://api.turnogestor.com/api/auth/me
```

El resultado esperado es `200` para health y `401` para `/api/auth/me` sin token.

## Volver a API local

Detener Metro y ejecutar el comando habitual:

```bash
npm run start -w @barberos/mobile
```

O, para abrir Android con reverse hacia API y Metro locales:

```bash
npm run android -w @barberos/mobile
```

Estos comandos no definen `EXPO_PUBLIC_API_URL`; `resolveApiBaseUrl()` conserva el fallback `http://127.0.0.1:4000/api`.

## Build release contra producción

Desde la raiz del repo:

```bash
npm run android:mobile:prod
```

- compila variante `release` de Android;
- Usa `NODE_ENV=production`.
- toma la URL desde `apps/mobile/.env.production`, que debe ser `https://api.turnogestor.com/api`;
- si hay un dispositivo Android conectado por USB, intenta instalar la build en ese dispositivo.

Para generar solo el APK release sin instalar:

```bash
npm run android:mobile:prod:apk
```

Para el AAB de Play, luego de regenerar Android con Expo y configurar una firma release real:

```bash
npx expo prebuild --clean --platform android
npm run android:prod:aab -w @barberos/mobile
```

APK esperado:

- `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`

## Notas

- La build `release` actual usa el `debug.keystore` configurado en `apps/mobile/android/app/build.gradle`.
- Eso sirve para instalar y probar en un teléfono físico fuera de Play Store.
- No es una configuración final para publicación en tienda.
- El package versionado para la próxima ficha Android es `com.turnogestor.app`; el legacy `fashion.barberos.mobile` sólo figura en el último release QA histórico.
- El flujo local de emulador sigue usando `adb reverse` y `http://127.0.0.1:4000/api` como fallback de desarrollo.

## Canal de distribución definido

### Canal actual: QA interno por APK

Mientras la variante release continúe firmada con `debug.keystore`, el APK se distribuye sólo por instalación directa a dispositivos autorizados del equipo. No debe publicarse, compartirse como descarga pública ni presentarse como build de tienda.

Cada entrega interna debe registrar:

- commit de origen;
- `versionName` y `versionCode`;
- SHA-256 del APK;
- URL de API embebida;
- dispositivo y resultado del smoke;
- certificado firmante.

### Canal oficial: Google Play Internal Testing

El primer canal oficial será Google Play Internal Testing. Después de validarlo allí, se podrá promover el mismo artefacto a Closed Testing y posteriormente a producción.

Antes de subir a Play Console se requiere:

1. configurar Play App Signing y una upload key release fuera del repositorio;
2. retirar `debug.keystore` de la variante release;
3. incrementar `versionCode` en cada entrega;
4. generar un Android App Bundle (`.aab`) firmado;
5. completar ficha, política de privacidad, Data safety y acceso para revisión;
6. validar actualización sobre una instalación anterior y smoke contra producción.

No se usará el APK firmado con debug como canal para clientes. Tampoco se adopta distribución por mensajería o enlaces públicos como mecanismo oficial de actualización.

## Último release QA

Validación local del 2026-07-28 sobre `main@65fc855`:

- APK: `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`;
- package: `fashion.barberos.mobile`;
- versión: `0.7.0` (`versionCode 1`);
- API: `https://api.turnogestor.com/api`;
- SHA-256: `7ab2fc1b3b9d3099cc110cd7162857a5c791d1470fb9c49f39c0484db46c6fb7`;
- firma: Android Debug, APK Signature Scheme v2;
- instalación: Samsung S24 `SM-S928B`, correcta;
- smoke sólo lectura: Home, Agenda, Clientes y Resumen, sin crash ni mutaciones.
