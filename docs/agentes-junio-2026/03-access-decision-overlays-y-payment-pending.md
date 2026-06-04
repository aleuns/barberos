# AccessDecision, overlays y bug de redirección a payment/pending

## Fecha de trabajo

2 y 3 de junio de 2026.

## Síntoma observado

Después de editar `LANDING_30` y configurarlo con 30 días, se probó un alta pública y el usuario terminó en:

```text
/payment/pending
```

La pantalla mostraba:

```text
Pago pendiente
Plan: Trial 60 días
Estado actual: PENDING_PAYMENT
Total a pagar: $0 ARS
Forma de pago: Mercado Pago
```

Eso no era correcto si existía un overlay activo por `LANDING30`.

## Diagnóstico

Se detectó un bug en el frontend.

El backend podía devolver:

```text
accessDecision.canAccessDashboard = true
```

pero el componente de protección de rutas volvía a mirar:

```text
account.subscription.status = PENDING_PAYMENT
```

y redirigía igualmente a `/payment/pending`.

## Regla correcta

Si existe `accessDecision`, debe ser la fuente de verdad para decidir el acceso.

```text
accessDecision permitido > estado real PENDING_PAYMENT para navegación operativa
```

Esto es especialmente importante cuando hay overlays.

## Modelo esperado

Una cuenta puede tener:

```text
Suscripción real: PENDING_PAYMENT
Plan real: INITIAL / Trial 60 días
Overlay activo: LANDING30
Plan efectivo: Professional
Acceso permitido: Sí
Hasta: fecha + 30 días
```

La suscripción real y el acceso efectivo son conceptos separados.

## Fix realizado por Copilot

Se corrigió el gate de frontend en `App.tsx` para que `Protected()` respete `accessDecision.canAccessDashboard === true` por encima de `subscription.status`.

También se agregó una regresión en `App.test.tsx` para cubrir:

```text
sesión autenticada
suscripción real PENDING_PAYMENT
accessDecision permitido por overlay
resultado: no redirige a /payment/pending
```

## Validación reportada

- `npm exec vitest run src/App.test.tsx`: 30/30 OK.
- `npm run build -w @barberos/web`: OK.

## Sobre la pantalla payment/pending

La pantalla de pago pendiente y la grilla de Cuentas muestran el plan real / suscripción real.

Eso puede seguir diciendo:

```text
Trial 60 días
PENDING_PAYMENT
```

aunque el acceso efectivo sea Professional por overlay.

No alcanza con esa grilla para verificar el overlay.

Para verificar acceso efectivo se debe mirar:

- detalle seguro de cuenta;
- `accessDecision` calculado;
- `BenefitAssignment`;
- `AccountAccessOverlay`;
- Beneficios > Asignaciones.

## Reglas para agentes

- No modificar `AccountSubscription` como workaround.
- No activar manualmente la cuenta para simular beneficio.
- No tocar pagos.
- No tocar Mercado Pago.
- No tocar Rebill.
- No tocar provider selection.
- El overlay debe ser respetado por `accessDecision` y por el frontend.

## Tests esperados

Backend:

- `buildAccessDecision` permite acceso si hay overlay activo válido.
- Bloqueo administrativo de cuenta prevalece sobre overlay.
- Overlay vencido no permite acceso.
- Overlay revocado no permite acceso.

Frontend:

- `Protected()` usa `accessDecision` como fuente de verdad.
- Con overlay activo y suscripción `PENDING_PAYMENT`, no redirige a payment pending.
- Sin overlay y suscripción `PENDING_PAYMENT`, sí redirige a payment pending.

## UI futura sugerida

En Superadmin > Cuentas, agregar badge de acceso efectivo:

```text
Beneficio activo: LANDING30 · Professional hasta DD/MM/YYYY
```

Esto evitará confundir plan real con plan efectivo.

