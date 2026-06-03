# Beneficios — LANDING30, prueba Professional 30 días y fin del trial público de 60 días

## Fecha de trabajo

1, 2 y 3 de junio de 2026.

## Contexto

Durante las pruebas del alta pública se detectó una confusión entre:

- plan `Inicial` / `Trial 60 días`;
- botón público `Empezar gratis`;
- botón público `Probar gratis`;
- código `LANDING30`;
- template `LANDING_30`;
- suscripción real;
- acceso efectivo por overlay.

La pantalla de registro llegó a mostrar una combinación confusa:

```text
Plan seleccionado: Trial 60 días
Promo LANDING30
```

Eso no expresaba correctamente la decisión comercial buscada.

## Decisión funcional

El alta pública de prueba debe funcionar así:

```text
Probar gratis / Empezar gratis
→ registro con plan objetivo Professional
→ código comercial LANDING30
→ BenefitCode LANDING30
→ BenefitTemplate LANDING_30
→ overlay Professional por 30 días
→ acceso permitido al onboarding/app
```

El usuario que entra por la landing pública no debe quedar como usuario operativo gratis indefinido.

## Plan Inicial

El plan `Inicial` puede seguir existiendo internamente como:

- estado técnico;
- fallback;
- cuenta sin plan pago;
- cuenta vencida;
- cuenta pendiente;
- estado previo o posterior a un beneficio.

Pero no debe presentarse comercialmente como un plan gratuito eterno.

## LANDING30

`LANDING30` no es el beneficio en sí.

Es un `BenefitCode` de plataforma, administrado por Superadmin, que apunta a un `BenefitTemplate`.

```text
BenefitCode: LANDING30
Template asociado: LANDING_30
Origen: plataforma / landing pública
Uso: prueba pública Professional 30 días
```

## LANDING_30

El beneficio real lo define el template.

Configuración esperada:

```text
Nombre: Landing 30 días Free Pro
Key: LANDING_30
Plan efectivo: Professional
Duración por defecto: 30 días
Permanente: No
Activo: Sí
```

Campo clave:

```text
defaultDurationDays = 30
```

Si el template aparece como `Sin default`, el backend rechaza la aplicación del beneficio y no crea assignment ni overlay.

## Reglas de duración

La duración del beneficio sale del `BenefitTemplate`, no del `BenefitCode`.

No usar:

- vencimiento del código como duración;
- máximo de usos como duración;
- nombre `LANDING30` como fuente de verdad;
- trial base de 60 días;
- activación manual de pagos.

Para `LANDING30`:

```text
startAt = fecha de alta / aplicación
endAt = startAt + 30 días
effectivePlan = Professional
```

## Trial público

Decisión recomendada:

```text
No existe más trial público general de 60 días como adquisición principal.
La prueba pública entra por LANDING30.
LANDING30 da Professional 30 días.
Después de 30 días, si no paga, la cuenta queda bloqueada o pendiente según reglas actuales.
```

## Landing comercial

La landing no debe mostrar `Inicial / Gratis` como plan gratis eterno.

Cambio recomendado:

```text
Antes:
Inicial
Gratis
Sin costo para empezar
Botón: Empezar gratis

Después:
Probar gratis
Professional por 30 días
Sin tarjeta para empezar
Botón: Probar Professional gratis
```

La tarjeta `Professional` sigue siendo el plan pago principal.

La tarjeta `Multi Sucursal` sigue siendo el plan pago superior.

## Links esperados

Los links públicos compartibles deben entrar por la landing pública:

```text
https://barberos.fashion/?code=LANDING30
```

No deben usar como link compartible principal:

```text
https://app.barberos.fashion/register...
```

La landing debe preservar el código y llevarlo al registro con los parámetros reales.

Ejemplo real existente para referentes:

```text
https://barberos.fashion/?ref=PELITOJULI
```

## Registro esperado

La pantalla de registro debe evitar textos confusos como:

```text
Plan seleccionado: Trial 60 días
Promo LANDING30
```

Texto recomendado:

```text
Probás Professional gratis por 30 días
Promoción: LANDING30
```

O:

```text
Acceso inicial: Professional por 30 días
Luego: Professional mensual
```

## Backend esperado

Cuando llega un alta pública con `LANDING30`:

1. Recibir el código usando el parámetro real del sistema.
2. Buscar `LANDING30` como `BenefitCode` real en DB.
3. Validar que esté activo.
4. Obtener su template `LANDING_30`.
5. Validar que el template esté activo.
6. Validar `defaultDurationDays = 30` si no es permanente.
7. Crear `BenefitAssignment`.
8. Crear `AccountAccessOverlay`.
9. Devolver `accessDecision.canAccessDashboard = true` si el overlay aplica.
10. No modificar la suscripción real como workaround.

## Convivencia con referidos

- Si viene sólo `LANDING30`: aplica beneficio, no atribuye referente.
- Si viene sólo referido: atribuye referente; puede aplicar `defaultBenefitCodeId` si existe.
- Si viene referido + `LANDING30`: guardar ambas trazas.
- `ReferralCode` atribuye.
- `BenefitCode` beneficia.
- `defaultBenefitCodeId` une ambos cuando el registro llega sólo con referido.
- `freeDays` queda como fallback legacy.

## Tests esperados

Backend:

- Alta pública con `LANDING30` crea overlay Professional por 30 días.
- Alta pública con `LANDING30` no usa trial base de 60 días.
- `LANDING30` se busca en DB como `BenefitCode` real.
- `LANDING30` usa template `LANDING_30`.
- `endAt = startAt + 30 días`.
- `effectivePlan = Professional`.
- `accessDecision.canAccessDashboard = true` con overlay activo.
- Registro sin `LANDING30` conserva comportamiento vigente.

Frontend:

- Botón `Probar gratis` navega usando `LANDING30`.
- La vieja tarjeta `Inicial` no envía `plan=initial&code=LANDING30`.
- RegisterPage muestra Professional 30 días, no Trial 60 días.
- Post-registro respeta `accessDecision`.
- No redirige a `/payment/pending` si hay overlay válido.

