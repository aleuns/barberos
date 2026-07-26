# Mobile Android contra producción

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

APK esperado:

- `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`

## Notas

- La build `release` actual usa el `debug.keystore` configurado en `apps/mobile/android/app/build.gradle`.
- Eso sirve para instalar y probar en un teléfono físico fuera de Play Store.
- No es una configuración final para publicación en tienda.
- El flujo local de emulador sigue usando `adb reverse` y `http://127.0.0.1:4000/api` como fallback de desarrollo.
