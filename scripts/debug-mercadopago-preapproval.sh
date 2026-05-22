#!/usr/bin/env bash

set -euo pipefail

: "${MERCADOPAGO_ACCESS_TOKEN:?Missing MERCADOPAGO_ACCESS_TOKEN}"
: "${MERCADOPAGO_BACK_URL:?Missing MERCADOPAGO_BACK_URL}"

reason="${MP_REASON:-Plan Profesional - Debug Manual}"
external_reference="${MP_EXTERNAL_REFERENCE:-debug_manual_$(date +%s)}"
payer_email="${MP_PAYER_EMAIL:-test_user@example.com}"
notification_url="${MERCADOPAGO_NOTIFICATION_URL:-${MERCADOPAGO_WEBHOOK_URL:-}}"

payload=$(cat <<JSON
{
  "reason": "${reason}",
  "external_reference": "${external_reference}",
  "payer_email": "${payer_email}",
  "back_url": "${MERCADOPAGO_BACK_URL}",
  "status": "pending",
  "auto_recurring": {
    "frequency": 1,
    "frequency_type": "months",
    "transaction_amount": ${MP_TRANSACTION_AMOUNT:-40000},
    "currency_id": "${MP_CURRENCY_ID:-ARS}"
  }$(if [[ -n "${notification_url}" ]]; then printf ',
  "notification_url": "%s"' "${notification_url}"; fi)
}
JSON
)

printf 'Payload:\n%s\n' "$payload"

curl --silent --show-error --location \
  --request POST 'https://api.mercadopago.com/preapproval' \
  --header "Authorization: Bearer ${MERCADOPAGO_ACCESS_TOKEN}" \
  --header 'Content-Type: application/json' \
  --data "$payload"
