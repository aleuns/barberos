# Android Play Release

Estado: **BLOQUEADA** — la configuración de package/scheme/versionCode está confirmada en `main` (`9c9aef9`), pero la publicación sigue bloqueada por la firma release (upload keystore y Play App Signing).

Última actualización: 2026-08-22

## Decisión aprobada

- Package Android nuevo: `com.turnogestor.app`.
- Package Android legacy: `fashion.barberos.mobile`.
- Marca visible: TurnoGestor.
- `versionCode` inicial para el package nuevo: `1`.
- `versionName` inicial: `0.7.0`.
- Scheme Expo: `turnogestor`.

No hay cuentas activas ni deep links distribuidos que requieran compatibilidad con `barberos-mobile`, por lo que el scheme legacy se reemplazó antes de la publicación.

El `slug` Expo sigue siendo `barberos-mobile`. Por ello, la regeneración nativa incluye el scheme de desarrollo `exp+barberos-mobile`; no es el scheme público de la aplicación. El cambio de slug queda fuera de esta migración porque modifica la identidad del proyecto Expo y debe evaluarse por separado.

## Fuente reproducible

`apps/mobile/android/` está ignorado por Git. La fuente versionada del package y del versionado Android es `apps/mobile/app.json`.

Antes de generar artefactos se debe recrear el proyecto nativo local:

```bash
cd apps/mobile
npx expo prebuild --clean --platform android
```

La salida debe declarar `com.turnogestor.app` como `applicationId` y `namespace`, y las clases Kotlin deben quedar bajo `android/app/src/main/java/com/turnogestor/app/`.

## Firma y AAB

La configuración nativa generada actual usa `debug.keystore` para la variante `release`. No es publicable en Google Play.

Antes de subir un AAB se requiere:

1. Crear un upload keystore real.
2. Guardarlo fuera del repositorio y mantener un backup controlado.
3. Definir el alias y cargar contraseñas sólo como secretos del entorno de build.
4. Configurar la variante release para usar ese upload key, nunca `debug.keystore`.
5. Activar Play App Signing en Play Console.

No se deben commitear keystores, aliases con secretos, passwords ni archivos de propiedades de firma.

Una vez configurada la firma release, el AAB se genera con:

```bash
npm run android:prod:aab -w @barberos/mobile
```

El artefacto esperado es `apps/mobile/android/app/build/outputs/bundle/release/app-release.aab`.

## Validación local realizada

- `npm run typecheck:mobile` finalizó correctamente.
- `npx expo prebuild --clean --platform android` regeneró Android correctamente.
- El Android regenerado declara `com.turnogestor.app` como `namespace`, `applicationId` y package Kotlin; declara `turnogestor` como scheme público.
- El intento de `bundleRelease` fue interrumpido durante la compilación local y no constituye una validación de AAB. Debe repetirse después de configurar la firma release real.

## Riesgo de package legacy

Si `fashion.barberos.mobile` nunca fue publicado en Google Play, `com.turnogestor.app` puede abrirse como la primera ficha sin migración de usuarios.

Si el package legacy fue publicado, `com.turnogestor.app` será una aplicación nueva: no puede actualizar instalaciones ni conservar automáticamente la ficha, reseñas o distribución del package anterior.

## Próximos pasos

1. Confirmar disponibilidad de `com.turnogestor.app` en Play Console.
2. Crear y custodiar el upload keystore fuera del repositorio.
3. Configurar firma release desde secretos del entorno de build.
4. Generar y verificar un AAB firmado con el upload key.
5. Crear la ficha de Internal Testing, completar privacidad y Data safety, y subir el AAB.
6. Incrementar `versionCode` en cada entrega posterior.