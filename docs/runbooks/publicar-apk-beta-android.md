# Publicar APK Beta Android

Estado: **OPERATIVO TRAS DESPLIEGUE DE INFRAESTRUCTURA**

## Objetivo

Publicar una APK beta de TurnoGestor para clientes piloto desde `https://turnogestor.com/apps/`. Este canal es temporal y controlado; Google Play sigue siendo el canal de distribución pública definitivo.

La APK no forma parte de Git, del contexto Docker ni de la imagen de landing. El gateway la sirve desde el directorio persistente del host `/srv/turnogestor/android`, montado como sólo lectura dentro del contenedor.

## Requisitos previos

- La infraestructura `/apps/` está desplegada y validada con `404` para archivos inexistentes.
- La APK fue construida con una clave release o beta interna específica, nunca con `debug.keystore`.
- El package es `com.turnogestor.app`.
- El `versionName` y `versionCode` corresponden a la entrega.
- La APK fue instalada y verificada en un teléfono piloto autorizado.
- No hay APKs, keystores, passwords, `key.properties` ni secretos en Git.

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
apk_name="turnogestor-android-0.7.0-vc1.apk"
sha256sum "$apk_name" > "$apk_name.sha256"
```

El archivo `.sha256` conserva el mismo nombre de APK, por lo que permite validar la descarga localmente sin editarlo.

## Subir y publicar atómicamente

Primero validar localmente el checksum y subir ambos archivos con nombres temporales. Reemplazar `SERVER` por el host de producción autorizado:

```bash
apk_name="turnogestor-android-0.7.0-vc1.apk"
sha256sum -c "$apk_name.sha256"

scp "$apk_name" "ubuntu@SERVER:/srv/turnogestor/android/$apk_name.tmp"
scp "$apk_name.sha256" "ubuntu@SERVER:/srv/turnogestor/android/$apk_name.sha256.tmp"

ssh ubuntu@SERVER "
  set -Eeuo pipefail
  cd /srv/turnogestor/android
  sha256sum -c $apk_name.sha256.tmp
  mv $apk_name.tmp $apk_name
  mv $apk_name.sha256.tmp $apk_name.sha256
"
```

No reemplazar una versión ya publicada. Cada APK beta debe usar un nombre que incluya su versión y version code.

## Validar rutas antes de publicar artefactos

Después de desplegar la infraestructura y antes de subir una APK, ambos comandos deben devolver `404`, no HTML con `200`:

```bash
curl -I https://turnogestor.com/apps/no-existe.apk
curl -I https://turnogestor.com/apps/no-existe.sha256
```

## Validar la versión publicada

```bash
curl -I https://turnogestor.com/apps/turnogestor-android-0.7.0-vc1.apk
curl -I https://turnogestor.com/apps/turnogestor-android-0.7.0-vc1.sha256
curl -L https://turnogestor.com/apps/turnogestor-android-0.7.0-vc1.sha256
```

Descargar y verificar el checksum fuera del repositorio:

```bash
mkdir -p /tmp/turnogestor-apk-check
cd /tmp/turnogestor-apk-check
curl -fL -O https://turnogestor.com/apps/turnogestor-android-0.7.0-vc1.apk
curl -fL -O https://turnogestor.com/apps/turnogestor-android-0.7.0-vc1.sha256
sha256sum -c turnogestor-android-0.7.0-vc1.sha256
```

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