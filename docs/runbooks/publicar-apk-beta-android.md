# Publicar APK Beta Android

Estado: **OPERATIVO PARA PILOTOS**

## Objetivo

Publicar una APK beta de TurnoGestor para clientes piloto desde `https://turnogestor.com/apps/`. La distribución directa sirve para pilotos, QA en teléfonos reales y entregas controladas; no reemplaza Google Play, que sigue siendo el canal recomendado para clientes finales.

La APK no forma parte de Git, del contexto Docker ni de la imagen de landing. El gateway la sirve desde el directorio persistente del host `/srv/turnogestor/android`, montado como sólo lectura dentro del contenedor.

## Base ya preparada

Esta configuración se realiza una sola vez y ya está disponible para la beta Android:

- infraestructura `/apps/` en `gateway`, con `404` real para archivos inexistentes;
- mount read-only desde `/srv/turnogestor/android`;
- keystore beta externo, fuera del repositorio;
- package Android `com.turnogestor.app`;
- scheme público `turnogestor`.

## Checklist por versión

Cada entrega requiere, en este orden:

1. Incrementar `versionCode` y ajustar `versionName` si corresponde.
2. Generar una APK `release` firmada con una clave beta o upload no-debug.
3. Verificar firma, package y versión antes de subir.
4. Instalar y verificar la APK en un teléfono piloto autorizado.
5. Generar el checksum SHA-256.
6. Subir `.apk.tmp` y `.sha256.tmp`.
7. Mover ambos archivos atómicamente a sus nombres finales.
8. Verificar HTTP `200`, content type y checksum descargado.
9. Habilitar o actualizar `/beta/android` sólo cuando los dos artefactos estén disponibles.

No hay que reemplazar archivos ya publicados: cada entrega usa un nombre nuevo e inmutable.

## Convención de nombres

```text
turnogestor-android-<versionName>-vc<versionCode>.apk
turnogestor-android-<versionName>-vc<versionCode>.sha256
```

Ejemplo para `versionName` `0.7.0` y `versionCode` `1`:

```text
turnogestor-android-0.7.0-vc1.apk
turnogestor-android-0.7.0-vc1.sha256
```

## Preparar el directorio del servidor

Ejecutar una vez en el servidor de producción:

```bash
sudo mkdir -p /srv/turnogestor/android
sudo chown "$USER":"$USER" /srv/turnogestor/android
chmod 755 /srv/turnogestor/android
```

El directorio se monta de forma read-only en `gateway`. No copiar artefactos dentro del repositorio ni dentro de un contenedor.

## Generar checksum

Usar un nombre versionado e inmutable. El ejemplo siguiente corresponde a `versionName` `0.7.0` y `versionCode` `1`:

```bash
APK_NAME="turnogestor-android-0.7.0-vc1.apk"
SHA_NAME="turnogestor-android-0.7.0-vc1.sha256"
sha256sum "$APK_NAME" > "$SHA_NAME"
```

El archivo `.sha256` conserva el mismo nombre de APK, por lo que permite validar la descarga localmente sin editarlo.

## Validar firma antes de subir

Ejecutar sobre el archivo local final. Debe mostrar `Verifies`, `Verified using v2 scheme: true` y un certificado distinto de `CN=Android Debug`:

```bash
apksigner verify --verbose --print-certs "$APK_NAME"
```

El checklist falla si aparece `CN=Android Debug`.

## Validar package y versión antes de subir

```bash
AAPT="/home/alejandro/Android/Sdk/build-tools/34.0.0/aapt"
"$AAPT" dump badging "$APK_NAME" | grep -E "package:|versionCode|versionName"
```

Para la primera beta se espera:

```text
package: name='com.turnogestor.app'
versionCode='1'
versionName='0.7.0'
```

## Subir y publicar atómicamente

El servidor de producción es Lightsail `barber-manager-prod`, Ubuntu 24.04, región Virginia `us-east-1a`. El usuario SSH es `ubuntu`; la IP pública estática es `32.196.234.113`.

Primero validar localmente el checksum y subir ambos archivos con nombres temporales:

```bash
VERSION_NAME="0.7.0"
VERSION_CODE="1"
APK_NAME="turnogestor-android-${VERSION_NAME}-vc${VERSION_CODE}.apk"
SHA_NAME="turnogestor-android-${VERSION_NAME}-vc${VERSION_CODE}.sha256"
SERVER="ubuntu@32.196.234.113"
KEY="$HOME/.ssh/barberos-lightsail.pem"
LOCAL_RELEASE_DIR="$HOME/.local/share/turnogestor-android/releases"
REMOTE_DIR="/srv/turnogestor/android"

sha256sum -c "$LOCAL_RELEASE_DIR/$SHA_NAME"

scp -i "$KEY" "$LOCAL_RELEASE_DIR/$APK_NAME" "$SERVER:$REMOTE_DIR/$APK_NAME.tmp"
scp -i "$KEY" "$LOCAL_RELEASE_DIR/$SHA_NAME" "$SERVER:$REMOTE_DIR/$SHA_NAME.tmp"

ssh -i "$KEY" "$SERVER" "
  cd '$REMOTE_DIR' &&
  mv '$APK_NAME.tmp' '$APK_NAME' &&
  mv '$SHA_NAME.tmp' '$SHA_NAME' &&
  chmod 644 '$APK_NAME' '$SHA_NAME' &&
  ls -lh '$APK_NAME' '$SHA_NAME'
"
```

Los artefactos permanecen fuera del repositorio. La operación no requiere deploy porque `gateway` consume ese directorio mediante un mount persistente de sólo lectura.

## Validar rutas antes de publicar artefactos

Después de desplegar la infraestructura y antes de subir una APK, ambos comandos deben devolver `404`, no HTML con `200`:

```bash
curl -I https://turnogestor.com/apps/no-existe.apk
curl -I https://turnogestor.com/apps/no-existe.sha256
```

## Validar la versión publicada

```bash
VERSION_NAME="0.7.0"
VERSION_CODE="1"
APK_NAME="turnogestor-android-${VERSION_NAME}-vc${VERSION_CODE}.apk"
SHA_NAME="turnogestor-android-${VERSION_NAME}-vc${VERSION_CODE}.sha256"

curl -I "https://turnogestor.com/apps/$APK_NAME"
curl -I "https://turnogestor.com/apps/$SHA_NAME"
curl -L "https://turnogestor.com/apps/$SHA_NAME"
```

Se espera `HTTP/2 200`, `content-type: application/vnd.android.package-archive` para la APK y `content-type: text/plain` para el checksum.

## Validar checksum descargado

```bash
VERSION_NAME="0.7.0"
VERSION_CODE="1"
APK_NAME="turnogestor-android-${VERSION_NAME}-vc${VERSION_CODE}.apk"
SHA_NAME="turnogestor-android-${VERSION_NAME}-vc${VERSION_CODE}.sha256"

cd /tmp
rm -f "$APK_NAME" "$SHA_NAME"
curl -fL -o "$APK_NAME" "https://turnogestor.com/apps/$APK_NAME"
curl -fL -o "$SHA_NAME" "https://turnogestor.com/apps/$SHA_NAME"
sha256sum -c "$SHA_NAME"
```

Se espera `turnogestor-android-0.7.0-vc1.apk: OK`.

## Regresión de sitios públicos

```bash
curl -I https://turnogestor.com
curl -I https://turnogestor.com/planes
curl -I https://turnosalon.com
curl -I https://turnoconsulta.com
```

También ejecutar el smoke público definido por el despliegue:

```bash
bash scripts/smoke-public-domains.sh
```

## Habilitar el CTA beta

Habilitar el botón de `/beta/android` únicamente después de que la APK y su `.sha256` respondan correctamente y el checksum descargado sea válido. La página debe seguir recomendando instalar sólo desde `turnogestor.com` y aclarar que Google Play será el canal estable.

## Datos sensibles

- No documentar ni compartir passwords.
- No subir ni commitear `.jks`, `.keystore`, `.env`, `key.properties`, APK ni AAB.
- El keystore vive fuera del repositorio y las variables de firma se manejan localmente.
- La key SSH identifica el acceso al servidor; no debe copiarse ni incluirse en comandos con su contenido.

## Primera publicación beta registrada

Fecha: `2026-07-31`.

- Artefacto: `turnogestor-android-0.7.0-vc1.apk`.
- SHA-256: `000a84888cbf29c329deccbc576962904444a1f40281d136727e21f9922e1636`.
- APK: `https://turnogestor.com/apps/turnogestor-android-0.7.0-vc1.apk`.
- Checksum: `https://turnogestor.com/apps/turnogestor-android-0.7.0-vc1.sha256`.
- HTTP: APK `200` con `application/vnd.android.package-archive` y `82985157` bytes; checksum `200` con `text/plain`.
- Firma: certificado de Alejandro Moreno, RSA 4096, APK Signature Scheme v2 válido y sin `CN=Android Debug`.
- Package: `com.turnogestor.app`.
- Versión: `0.7.0`, `versionCode 1`.

## Resumen rápido

```bash
VERSION_NAME="0.7.0"
VERSION_CODE="1"
APK_NAME="turnogestor-android-${VERSION_NAME}-vc${VERSION_CODE}.apk"
SHA_NAME="turnogestor-android-${VERSION_NAME}-vc${VERSION_CODE}.sha256"
SERVER="ubuntu@32.196.234.113"
KEY="$HOME/.ssh/barberos-lightsail.pem"
LOCAL_RELEASE_DIR="$HOME/.local/share/turnogestor-android/releases"
REMOTE_DIR="/srv/turnogestor/android"

scp -i "$KEY" "$LOCAL_RELEASE_DIR/$APK_NAME" "$SERVER:$REMOTE_DIR/$APK_NAME.tmp"
scp -i "$KEY" "$LOCAL_RELEASE_DIR/$SHA_NAME" "$SERVER:$REMOTE_DIR/$SHA_NAME.tmp"

ssh -i "$KEY" "$SERVER" "
  cd '$REMOTE_DIR' &&
  mv '$APK_NAME.tmp' '$APK_NAME' &&
  mv '$SHA_NAME.tmp' '$SHA_NAME' &&
  chmod 644 '$APK_NAME' '$SHA_NAME' &&
  ls -lh '$APK_NAME' '$SHA_NAME'
"

curl -I "https://turnogestor.com/apps/$APK_NAME"
curl -I "https://turnogestor.com/apps/$SHA_NAME"
curl -L "https://turnogestor.com/apps/$SHA_NAME"
```