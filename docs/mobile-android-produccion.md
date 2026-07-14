# Mobile Android contra produccion

## Objetivo

Instalar la app Android de BarberOS en un telefono fisico apuntando al backend AWS de produccion.

## URL de API

- `EXPO_PUBLIC_API_URL=https://api.barberos.fashion/api`

## Comandos

Desde la raiz del repo:

```bash
npm run android:mobile:prod
```

- Compila variante `release` de Android.
- Usa `NODE_ENV=production`.
- Toma la URL desde `apps/mobile/.env.production`.
- Si hay un dispositivo Android conectado por USB, intenta instalar la build en ese dispositivo.

Para generar solo el APK release sin instalar:

```bash
npm run android:mobile:prod:apk
```

APK esperado:

- `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`

## Notas

- La build `release` actual usa el `debug.keystore` configurado en `apps/mobile/android/app/build.gradle`.
- Eso sirve para instalar y probar en un telefono fisico fuera de Play Store.
- No es una configuracion final para publicacion en tienda.
- El flujo local de emulador sigue usando `adb reverse` y `http://127.0.0.1:4000/api` como fallback de desarrollo.
