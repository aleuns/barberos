# Lanzamiento Argentina-only

En esta etapa Barberos.fashion se ofrece comercialmente solo para Argentina.

- Pais operativo: Argentina / `AR`.
- Moneda operativa: `ARS`.
- Provider SaaS default: Mercado Pago.
- Monto minimo para planes pagos enviados a Mercado Pago: `ARS 15`.
- `payer_email` obligatorio.
- `back_url` real de retorno Mercado Pago: `/payment/mercadopago/return`.
- Rebill queda preservado como provider tecnico y experimental para pruebas y futura expansion.
- Otros paises pueden seguir modelados en la matriz, pero no activos comercialmente en la web.
- No eliminar selectores ni abstracciones multi-pais o multi-provider.
- No hardcodear Argentina de forma irreversible fuera de helpers y configuracion centralizada.
- No prometer multi-pais en la UI comercial hasta que realmente se habilite.

## Checklist antes de produccion

- planes en `ARS`
- importes `>= 15`
- Mercado Pago configurado
- `payer_email` disponible
- `back_url` valida
- `notification_url` publica
- tests de Rebill en verde
- Dashboard > Ventas SaaS visible
- Dashboard > Suscripciones visible