# Despliegue 2FA

## Alcance

Este cambio agrega:

- segundo factor por app Authenticator (TOTP)
- segundo factor por email
- códigos de recuperación
- dispositivos confiables por 30 días
- gestión desde `Configuración > Seguridad`

## Prerrequisitos

Definir y verificar antes del deploy:

- `JWT_SECRET`
- `WEB_ORIGIN`
- `WEB_ORIGINS` si aplica más de un origen
- `SYSTEM_SECRET_ENCRYPTION_KEY`
- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_SECURE`
- `SMTP_USER`
- `SMTP_PASS`
- `SMTP_FROM`

Notas:

- Sin `SYSTEM_SECRET_ENCRYPTION_KEY`, TOTP no debe habilitarse en producción.
- Sin SMTP operativo, el método `EMAIL` no sirve como segundo factor.
- Para Superadmin se recomienda TOTP como factor principal y email solo como fallback.

## Despliegue

1. Hacer backup de la base de datos.
2. Confirmar que el árbol de trabajo a desplegar incluye la migración `20260524013000_add_two_factor_auth`.
3. Publicar variables de entorno nuevas en el runtime productivo.
4. Aplicar migraciones Prisma.
5. Desplegar API y web con la misma versión de código.
6. Reiniciar contenedores o servicios.
7. Verificar login normal sin 2FA en un usuario no migrado.
8. Activar TOTP en un usuario de prueba.
9. Verificar login con TOTP.
10. Verificar login con dispositivo confiable.
11. Verificar revocación de dispositivo confiable.
12. Verificar activación por email solo si SMTP ya está validado.

## Comandos orientativos

Aplicar migraciones:

```bash
npm run prisma:generate -w @barberos/api
npx prisma migrate deploy --schema apps/api/prisma/schema.prisma
```

Builds mínimos previos:

```bash
npm run build -w @barberos/shared
npm run build -w @barberos/api
npm run build -w @barberos/web
npm run build -w @barberos/landing
```

Tests focalizados sugeridos:

```bash
env -u NODE_OPTIONS npm run test:file -w @barberos/api -- src/modules/auth.two-factor.test.ts
```

## Validación post deploy

Checklist mínima:

- `GET /health` responde `200`
- login tradicional sigue funcionando para usuarios sin 2FA activado
- `Configuración > Seguridad` carga sin errores
- activar TOTP devuelve secreto y confirma con código válido
- login de usuario con TOTP devuelve desafío 2FA
- verificación correcta devuelve sesión válida
- marcar `recordar este equipo` evita nuevo desafío en el siguiente login
- revocar dispositivo vuelve a exigir 2FA
- regenerar recovery codes invalida los anteriores
- auditoría técnica registra activaciones, verificaciones y revocaciones

## Rollback

Este cambio es aditivo en base de datos.

Rollback recomendado:

1. Volver a desplegar la versión anterior de API y web.
2. No borrar tablas ni columnas nuevas en una reversión rápida.
3. Si la versión anterior no conoce estas tablas, puede convivir con ellas porque son aditivas.
4. Si el problema es de operación y no de código, desactivar 2FA solo para usuarios afectados desde base de datos o desde una versión administrativa corregida.

SQL de mitigación rápida para un usuario puntual:

```sql
UPDATE "Usuario"
SET
  "twoFactorEnabled" = false,
  "twoFactorMethod" = NULL,
  "twoFactorSecretCiphertext" = NULL,
  "twoFactorRecoveryCodesJson" = NULL,
  "twoFactorEnabledAt" = NULL
WHERE email = 'admin@barberos.fashion';

UPDATE "TrustedDevice"
SET "revokedAt" = NOW()
WHERE "userId" = (
  SELECT id FROM "Usuario" WHERE email = 'admin@barberos.fashion'
) AND "revokedAt" IS NULL;
```

## Política recomendada

- habilitar primero en staging
- probar con una cuenta Owner y una Superadmin
- hacer obligatorio TOTP para Superadmin en una fase posterior, no en el mismo deploy inicial
- dejar email como fallback operativo, no como factor principal para cuentas críticas
