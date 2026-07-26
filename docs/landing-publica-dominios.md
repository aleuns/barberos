# Landing pública: dominios, fallback y despliegue

## Estado de vigencia

Los dominios comerciales reales ya están confirmados y existen:

- `TurnoGestor.com` es el dominio madre.
- `TurnoSalon.com` es la vertical comercial de salón, peluquería, barbería, estética y belleza.
- `TurnoConsulta.com` es la vertical comercial de consultas profesionales, salud, rehabilitación y servicios con agenda consultiva.
- `Barberos.Fashion` queda como dominio legado, entrada histórica y redirect o vertical secundaria.

Este documento no redefine esa decisión. Su alcance es la compatibilidad de landings públicas por cuenta sobre `barberos.fashion` mientras el dominio legado siga activo.

## Objetivo

Documentar cómo debe funcionar la landing pública por cuenta, qué se relevó en producción el 2026-05-20 y qué configuración de infraestructura hace falta para que convivan, dentro del carril legado de `barberos.fashion`:

- la URL pública principal por subdominio;
- el fallback histórico por ruta;
- la resolución correcta del slug de cuenta.

## Comportamiento esperado

La landing pública de una cuenta debe poder abrirse de estas dos maneras:

- URL principal: `https://{slug}.barberos.fashion/`
- URL fallback: `https://barberos.fashion/landing/{slug}`

Ejemplo para la cuenta demo:

- principal: `https://barberiademo.barberos.fashion/`
- fallback: `https://barberos.fashion/landing/barberiademo`

La URL principal por subdominio es la que debe mostrarse en Configuración cuando la aplicación corre fuera de localhost.

## Base técnica en el código

La resolución actual está repartida así:

- `apps/web/src/App.tsx` mantiene registrada la ruta `/landing/:publicSlug`.
- `apps/web/src/pages/PublicLandingPage.tsx` toma el slug desde la ruta o, si no existe, desde `window.location.hostname`.
- `packages/shared/src/index.ts` expone `buildPublicLandingUrl()` para construir la URL pública.
- `apps/web/src/lib/publicLanding.ts` expone `shouldUseSubdomainLandingPreview()` para decidir si la previsualización debe usar subdominio o fallback local.

Esto implica que el frontend soporta ambos accesos:

- por ruta: `/landing/:publicSlug`
- por host: `{slug}.barberos.fashion`

## Relevamiento confirmado el 2026-05-20

### 1. Fallback por ruta en el dominio raíz

Se verificó que `https://barberos.fashion/landing/barberiademo` responde:

- `200 OK`
- `Content-Type: text/html`
- entrada de SPA con `<div id="root"></div>`
- assets con fingerprint, por ejemplo `index-DJYbWDSb.js`

También se verificó que una ruta inventada dentro de `/landing/...` devuelve el mismo `index.html`, lo que confirma fallback de SPA en el dominio raíz.

Conclusión: hoy el fallback por ruta está operativo desde infraestructura.

### 2. Subdominio por cuenta

Se verificó que `https://barberiademo.barberos.fashion/` no resolvía desde el entorno de diagnóstico.

Hallazgo confirmado:

- `curl` falla por `Could not resolve host`
- `getent hosts barberiademo.barberos.fashion` no devuelve IP

Conclusión: el problema actual del subdominio no está en React ni en la generación de la URL. El bloqueo está en DNS y/o en el frente reverse proxy/TLS asociado a subdominios wildcard.

## Diagnóstico operativo histórico

El relevamiento que sigue describe el estado observado el 2026-05-20 sobre el dominio legado. Debe leerse como diagnóstico histórico de compatibilidad, no como definición actual de los dominios comerciales madre o verticales.

Si `https://barberos.fashion/landing/{slug}` funciona pero `https://{slug}.barberos.fashion/` no funciona, el problema más probable es uno de estos:

1. No existe un registro DNS wildcard `*.barberos.fashion`.
2. Existe el DNS, pero el reverse proxy no tiene `server_name` para subdominios.
3. Existe DNS y Nginx, pero el certificado TLS no cubre `*.barberos.fashion`.
4. El subdominio entra a otro frontend distinto del que contiene `PublicLandingPage`.

El cuarto punto es importante: la landing pública por cuenta vive hoy en `apps/web`, no en `apps/landing`.

Por lo tanto:

- `barberos.fashion/landing/{slug}` debe terminar en el frontend `web`;
- `{slug}.barberos.fashion` también debe terminar en el frontend `web`.

## Configuración requerida en producción

### DNS

Hace falta una de estas dos estrategias:

- un registro wildcard `A` para `*.barberos.fashion` apuntando al mismo host público que resuelve `barberos.fashion`;
- o un wildcard `CNAME` hacia el host canónico que expone el reverse proxy.

Ejemplo conceptual:

```dns
barberos.fashion.      A      <IP_PUBLICA>
*.barberos.fashion.    A      <IP_PUBLICA>
app.barberos.fashion.  A      <IP_PUBLICA>
api.barberos.fashion.  A      <IP_PUBLICA>
```

Si `app` y `api` usan hosts distintos, conservar sus registros explícitos y no confiar solo en el wildcard.

### Checklist concreta para el proveedor DNS

Usar esta secuencia, en este orden:

1. Confirmar cuál es la IP pública o el hostname canónico que hoy atiende `barberos.fashion`.
2. Crear o verificar el registro del apex `barberos.fashion`.
3. Crear el wildcard `*.barberos.fashion` apuntando al mismo destino del apex o al balanceador frontal.
4. Mantener registros explícitos para `app.barberos.fashion` y `api.barberos.fashion` si tienen handling propio.
5. Esperar propagación y validar con resolución DNS antes de tocar frontend.

Checklist operativa:

- `barberos.fashion` debe resolver al frontend público.
- `*.barberos.fashion` debe resolver al mismo reverse proxy que sirve la landing pública.
- `app.barberos.fashion` debe seguir resolviendo al panel interno si usa un bloque dedicado.
- `api.barberos.fashion` debe seguir resolviendo al backend/API.
- no usar el wildcard como reemplazo implícito de `app` y `api` si esos hosts tienen políticas distintas.

Errores frecuentes en el proveedor DNS:

- crear solo `barberos.fashion` y olvidar `*.barberos.fashion`;
- crear el wildcard apuntando a otro servidor que no tiene el bundle `web`;
- dejar `app` o `api` dependiendo del wildcard cuando necesitan ruteo propio;
- probar HTTPS antes de que el wildcard resuelva realmente.

### TLS

El certificado HTTPS debe cubrir al menos:

- `barberos.fashion`
- `*.barberos.fashion`

Si no existe certificado wildcard, el navegador va a fallar aunque el DNS ya resuelva.

### Nginx o reverse proxy

El reverse proxy debe aceptar tanto el dominio raíz como los subdominios públicos de cuenta y servir el mismo bundle SPA que contiene `PublicLandingPage`.

Ejemplo mínimo conceptual:

```nginx
server {
    listen 443 ssl http2;
    server_name barberos.fashion *.barberos.fashion;

    ssl_certificate     /etc/letsencrypt/live/barberos.fashion/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/barberos.fashion/privkey.pem;

    root /var/www/barber-web/dist;
    index index.html;

    location /assets/ {
        try_files $uri =404;
        access_log off;
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    location / {
        try_files $uri /index.html;
    }
}
```

Si `app.barberos.fashion` usa otro frontend o un flujo distinto, conviene dejarlo en un bloque separado más específico para evitar mezclar panel interno con la landing pública.

### Bloque Nginx recomendado para producción

Si el panel interno, la API y la landing pública comparten el mismo servidor frontal, esta variante deja la separación explícita:

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name barberos.fashion *.barberos.fashion app.barberos.fashion api.barberos.fashion;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name app.barberos.fashion;

    ssl_certificate     /etc/letsencrypt/live/barberos.fashion/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/barberos.fashion/privkey.pem;

    root /var/www/barber-web/dist;
    index index.html;

    location = /payment/mercadopago/return {
        proxy_pass http://web:80/payment/mercadopago/return.html;
        proxy_http_version 1.1;

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
    }

    location /assets/ {
        try_files $uri =404;
        access_log off;
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    location / {
        try_files $uri /index.html;
    }
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name barberos.fashion *.barberos.fashion;

    ssl_certificate     /etc/letsencrypt/live/barberos.fashion/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/barberos.fashion/privkey.pem;

    root /var/www/barber-web/dist;
    index index.html;

    location = /sitemap.xml {
        proxy_pass http://127.0.0.1:4000/api/public/sitemap.xml;
        proxy_http_version 1.1;

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;

        add_header Cache-Control "no-cache, no-store, must-revalidate" always;
        add_header Pragma "no-cache" always;
        add_header Expires "0" always;
    }

    location = /payment/mercadopago/return {
        proxy_pass http://web:80/payment/mercadopago/return.html;
        proxy_http_version 1.1;

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
    }

    location /assets/ {
        try_files $uri =404;
        access_log off;
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    location / {
        try_files $uri /index.html;
    }
}

Para el retorno de Mercado Pago en producción conviene dejar esta excepción explícita. Así `https://app.barberos.fashion/payment/mercadopago/return` sigue siendo la URL pública, pero Nginx obtiene `payment/mercadopago/return.html` desde `web` y lo entrega con `Content-Type: text/html` en lugar de resolverlo como un archivo sin extensión.

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name api.barberos.fashion;

    ssl_certificate     /etc/letsencrypt/live/barberos.fashion/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/barberos.fashion/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

Notas de uso:

- `app.barberos.fashion` queda explícito para que no dependa del wildcard.
- `barberos.fashion` y `*.barberos.fashion` sirven el mismo bundle `web`, que contiene la landing pública por ruta y por host.
- `https://barberos.fashion/sitemap.xml` debe proxear internamente a `GET /api/public/sitemap.xml`; no usar redirect visible ni un índice estático que apunte a `api.barberos.fashion`.
- `api.barberos.fashion` se proxea al backend Fastify.
- si el panel interno se despliega en otro host o bucket, reemplazar el bloque `app.barberos.fashion` por su destino real.

## Reglas de compatibilidad a mantener

Mientras exista soporte histórico, deben seguir siendo válidas ambas entradas:

- `https://{slug}.barberos.fashion/`
- `https://barberos.fashion/landing/{slug}`

No conviene eliminar el fallback por ruta hasta confirmar:

- propagación completa del wildcard DNS;
- certificado wildcard funcionando;
- links viejos migrados o redirigidos.

## Qué se corrigió en frontend

Se ajustó la previsualización de Configuración para no depender de `import.meta.env.DEV` como criterio de producción.

Ahora la decisión usa el hostname real del navegador:

- `localhost` y `127.0.0.1`: fallback por ruta
- cualquier host no local: subdominio

Eso evita que un bundle desplegado en un dominio público vigente siga sugiriendo `https://barberos.fashion/landing/{slug}` como URL principal de previsualización.

## Checklist de validación

Referencia: para despliegue general y validaciones de producción, complementar esta guía con `docs/relevamiento-deploy-produccion-datos-reales.md`.

### Verificación DNS

```bash
getent hosts barberiademo.barberos.fashion
```

Resultado esperado:

- devuelve una IP pública

### Verificación HTTPS

```bash
curl -I https://barberiademo.barberos.fashion/
```

Resultado esperado:

- responde `200`, `301` o `308`
- no falla por resolución de host
- no falla por certificado

### Verificación del fallback por ruta

```bash
curl -I https://barberos.fashion/landing/barberiademo
```

Resultado esperado:

- `200 OK`
- `Content-Type: text/html`

### Verificación del SPA bundle

```bash
curl -L https://barberiademo.barberos.fashion/ | head -n 20
curl -L https://barberos.fashion/landing/barberiademo | head -n 20
```

Resultado esperado:

- HTML con `<div id="root"></div>`
- assets del frontend `web`

## Decisión operativa vigente

- La URL pública preferida de una cuenta debe ser el subdominio.
- El fallback `/landing/{slug}` debe seguir funcionando por compatibilidad.
- Si el fallback funciona pero el subdominio no, revisar primero DNS y TLS antes de tocar frontend o backend.

## Checklist documental de dominios confirmados

Usar este checklist cuando una guía, runbook, smoke o configuración externa hable de migración de dominio. No reemplazar estos nombres por placeholders.

- DNS: `turnogestor.com` es el dominio madre; `turnosalon.com` y `turnoconsulta.com` son verticales activas; `barberos.fashion` queda como legado con redirects y compatibilidad histórica que corresponda.
- SSL o TLS: los certificados y SAN deben cubrir exactamente los dominios activos documentados; `barberos.fashion` se trata como legado y no redefine la topología principal.
- Nginx o reverse proxy: los hosts documentados deben separar dominio madre, verticales y legado; no describir `barberos.fashion` como dominio principal del producto.
- Variables: cualquier ejemplo de `WEB_ORIGIN`, `WEB_ORIGINS`, `VITE_API_URL`, `EMAIL_VERIFICATION_URL` o similares debe apuntar a dominios reales ya confirmados o a nombres de variables, nunca a placeholders de dominio.
- Mercado Pago: los ejemplos de `back_url`, retorno web y callbacks públicos deben referenciar el dominio vigente de app o web, sin placeholders.
- Meta y WhatsApp: la documentación de dominios verificados, webhook público y redirects debe usar hosts reales confirmados; si se menciona `barberos.fashion`, dejar explícito que es legado.
- Emails: la documentación de remitentes, links y verificación de dominio debe apuntar a dominios reales confirmados y distinguir si el enlace pertenece al dominio madre, a una vertical o al legado.
- Search Console: las propiedades, canonicals y sitemaps documentados deben existir para `turnogestor.com`, `turnosalon.com` y `turnoconsulta.com`; `barberos.fashion` se documenta como legado o redirect.
- Pixel: Meta Pixel y medición web deben documentarse sobre `turnogestor.com`, `turnosalon.com` y `turnoconsulta.com`, dejando `barberos.fashion` sólo para compatibilidad o campañas históricas si sigue vigente.
- Curl y ejemplos operativos: usar dominios reales confirmados y reservar los ejemplos con `barberos.fashion` para compatibilidad legacy explícitamente indicada.