#!/usr/bin/env bash

set -Eeuo pipefail

command -v curl >/dev/null 2>&1 || {
  echo "ERROR: curl no está disponible" >&2
  exit 2
}

timeout_seconds="${SMOKE_TIMEOUT_SECONDS:-20}"
connect_timeout_seconds="${SMOKE_CONNECT_TIMEOUT_SECONDS:-10}"
user_agent="${SMOKE_USER_AGENT:-TurnoGestorProductionSmoke/1.0}"

body_file="$(mktemp /tmp/turnogestor-smoke-body.XXXXXX)"
headers_file="$(mktemp /tmp/turnogestor-smoke-headers.XXXXXX)"

cleanup() {
  rm -f -- "$body_file" "$headers_file"
}
trap cleanup EXIT

checks=0
failures=0

pass() {
  checks=$((checks + 1))
  printf 'OK   %s\n' "$1"
}

fail() {
  checks=$((checks + 1))
  failures=$((failures + 1))
  printf 'FAIL %s\n' "$1" >&2
}

request() {
  local url="$1"

  : >"$body_file"
  : >"$headers_file"

  curl \
    --silent \
    --show-error \
    --connect-timeout "$connect_timeout_seconds" \
    --max-time "$timeout_seconds" \
    --user-agent "$user_agent" \
    --dump-header "$headers_file" \
    --output "$body_file" \
    --write-out '%{http_code}' \
    "$url"
}

# Esta comprobación usa curl y, por lo tanto, sólo observa el index.html estático.
# La identidad específica por dominio no es estable en ese HTML compartido:
# App.tsx asigna data-marketing-site y actualiza title/canonical después de ejecutar
# JavaScript. La marca y canonical main/salon/consulta deben cubrirse con un smoke
# de navegador; no se fuerzan aquí contra la metadata base de TurnoGestor.
check_html() {
  local label="$1"
  local url="$2"
  local status

  if ! status="$(request "$url")"; then
    fail "$label: error de conexión"
    return
  fi

  if [[ "$status" != "200" ]]; then
    fail "$label: HTTP $status, esperado 200"
    return
  fi

  if ! grep -Eiq '^content-type:[[:space:]]*text/html' "$headers_file"; then
    fail "$label: Content-Type no es text/html"
    return
  fi

  if ! grep -Eiq '^cache-control:.*no-cache' "$headers_file" ||
    ! grep -Eiq '^cache-control:.*no-store' "$headers_file" ||
    ! grep -Eiq '^cache-control:.*must-revalidate' "$headers_file"; then
    fail "$label: Cache-Control HTML no impide contenido obsoleto"
    return
  fi

  pass "$label"
}

check_robots() {
  local domain="$1"
  local status
  local url="https://$domain/robots.txt"
  local expected="Sitemap: https://$domain/sitemap.xml"

  if ! status="$(request "$url")"; then
    fail "$domain robots.txt: error de conexión"
    return
  fi

  if [[ "$status" != "200" ]] || ! grep -Fq "$expected" "$body_file"; then
    fail "$domain robots.txt: respuesta o Sitemap incorrectos"
    return
  fi

  pass "$domain robots.txt"
}

check_sitemap() {
  local domain="$1"
  local status
  local url="https://$domain/sitemap.xml"
  local location
  local -a locations=()

  if ! status="$(request "$url")"; then
    fail "$domain sitemap.xml: error de conexión"
    return
  fi

  if [[ "$status" != "200" ]]; then
    fail "$domain sitemap.xml: HTTP $status, esperado 200"
    return
  fi

  if ! grep -Eq '<urlset([[:space:]>])' "$body_file"; then
    fail "$domain sitemap.xml: XML incorrecto"
    return
  fi

  mapfile -t locations < <(grep -oE '<loc>[^<]+</loc>' "$body_file" | sed -E 's#</?loc>##g')
  if ((${#locations[@]} == 0)); then
    fail "$domain sitemap.xml: no contiene URLs"
    return
  fi

  for location in "${locations[@]}"; do
    if [[ "$location" != "https://$domain" && "$location" != "https://$domain/"* ]]; then
      fail "$domain sitemap.xml: URL fuera del dominio ($location)"
      return
    fi
  done

  if grep -Fq 'barberos.fashion' "$body_file"; then
    fail "$domain sitemap.xml: contiene dominio legado"
    return
  fi

  pass "$domain sitemap.xml"
}

check_health() {
  local status
  local compact_body

  if ! status="$(request 'https://api.turnogestor.com/health')"; then
    fail "API health: error de conexión"
    return
  fi

  compact_body="$(tr -d '[:space:]' <"$body_file")"
  if [[ "$status" != "200" ]] || [[ "$compact_body" != *'"ok":true'* ]]; then
    fail "API health: respuesta inesperada"
    return
  fi

  pass "API health"
}

check_redirect() {
  local label="$1"
  local source_url="$2"
  local expected_location="$3"
  local status
  local location

  if ! status="$(request "$source_url")"; then
    fail "$label: error de conexión"
    return
  fi

  location="$(tr -d '\r' <"$headers_file" | sed -n 's/^[Ll]ocation:[[:space:]]*//p' | head -n 1)"

  if [[ "$status" != "301" ]] || [[ "$location" != "$expected_location" ]]; then
    fail "$label: HTTP $status Location=$location"
    return
  fi

  pass "$label"
}

domains=(turnogestor.com turnosalon.com turnoconsulta.com)

for domain in "${domains[@]}"; do
  check_html "$domain landing" "https://$domain/"
  check_robots "$domain"
  check_sitemap "$domain"
done

check_health

legacy_path='/smoke-public-domains?source=legacy'
check_redirect \
  'Barberos.Fashion apex' \
  "https://barberos.fashion$legacy_path" \
  "https://turnosalon.com$legacy_path"
check_redirect \
  'Barberos.Fashion www' \
  "https://www.barberos.fashion$legacy_path" \
  "https://turnosalon.com$legacy_path"
check_redirect \
  'Barberos.Fashion app' \
  "https://app.barberos.fashion$legacy_path" \
  "https://app.turnogestor.com$legacy_path"
check_redirect \
  'Barberos.Fashion API' \
  "https://api.barberos.fashion$legacy_path" \
  "https://api.turnogestor.com$legacy_path"

printf '\nResultado: %d checks, %d fallas\n' "$checks" "$failures"

if ((failures > 0)); then
  exit 1
fi
