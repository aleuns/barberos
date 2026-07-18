# Backups nocturnos

## Política actual

- Frecuencia: diaria.
- Horario sugerido: `03:00 AM`.
- Tipo: full backup PostgreSQL.
- Formato: `.sql.gz`.
- Destino local: `/home/ubuntu/backups/barber-manager`.
- Retención local por defecto: `14` días.
- Mínimo a conservar: `3` backups aunque la retención indique borrar.
- Restore automático desde UI: no permitido.

Esta fase usa `pg_dump` completo porque la base todavía es chica o mediana y el objetivo es una operación simple, auditable y fácil de restaurar.

## Variables de entorno

Ver [.env.example](../.env.example).

Variables principales:

```env
BACKUP_DIR=/home/ubuntu/backups/barber-manager
BACKUP_ALLOWED_ROOT=/home/ubuntu/backups
BACKUP_SCHEDULE_ENABLED=true
BACKUP_SCHEDULE_CRON=0 3 * * *
BACKUP_SCHEDULE_TIME=03:00
BACKUP_SCHEDULE_TIMEZONE=America/Argentina/Buenos_Aires
BACKUP_EXPECTED_INTERVAL_HOURS=24
BACKUP_WARNING_AFTER_HOURS=30
BACKUP_ERROR_AFTER_HOURS=48
BACKUP_RESTORE_TEST_WARNING_DAYS=30
BACKUP_RETENTION_DAYS=14
BACKUP_MIN_KEEP=3
BACKUP_DATABASE_NAME=barberia_manager
BACKUP_DATABASE_USER=barberia
BACKUP_MANUAL_RUN_ENABLED=false
BACKUP_CRON_ENABLED=true
BACKUP_CRON_INSTALLED=true
BACKUP_DOCKER_COMPOSE_FILE=/home/ubuntu/apps/barber-manager/docker-compose.prod.yml
BACKUP_ENV_FILE=/home/ubuntu/apps/barber-manager/.env.production
BACKUP_POSTGRES_SERVICE=postgres
```

## Programación y semáforo

Variables operativas:

- `BACKUP_SCHEDULE_ENABLED`: habilita la política esperada de backup nocturno.
- `BACKUP_SCHEDULE_CRON`: expresión declarativa esperada.
- `BACKUP_SCHEDULE_TIME`: hora visible en UI.
- `BACKUP_SCHEDULE_TIMEZONE`: timezone usada para calcular próxima y última ejecución esperada.
- `BACKUP_WARNING_AFTER_HOURS`: umbral amarillo.
- `BACKUP_ERROR_AFTER_HOURS`: umbral rojo.
- `BACKUP_CRON_INSTALLED`: declaración operativa de si el cron ya quedó instalado.

La UI no intenta leer `crontab` automáticamente. En esta etapa muestra la política esperada y la evidencia real. Si `BACKUP_CRON_INSTALLED=false`, se interpreta como cron no instalado. Si no pudiera verificarse, la UI lo muestra como no verificado.

Semáforo:

- Verde: backups al día y dentro del margen configurado.
- Amarillo: carpeta vacía, backup viejo, restore pendiente, cron no instalado o política incompleta.
- Rojo: carpeta inaccesible, último backup exitoso vencido o última ejecución fallida sin éxito posterior.

Ejemplo de producción:

```env
BACKUP_DIR=/home/ubuntu/backups/barber-manager
BACKUP_ALLOWED_ROOT=/home/ubuntu/backups
BACKUP_SCHEDULE_ENABLED=true
BACKUP_SCHEDULE_CRON=0 3 * * *
BACKUP_SCHEDULE_TIME=03:00
BACKUP_SCHEDULE_TIMEZONE=America/Argentina/Buenos_Aires
BACKUP_EXPECTED_INTERVAL_HOURS=24
BACKUP_WARNING_AFTER_HOURS=30
BACKUP_ERROR_AFTER_HOURS=48
BACKUP_RETENTION_DAYS=14
BACKUP_MIN_KEEP=3
BACKUP_CRON_INSTALLED=true
```

## Script operativo

Script principal:

- [scripts/backup-postgres.sh](../scripts/backup-postgres.sh)

Responsabilidades:

- exige que `BACKUP_DIR` sea descendiente canónico de `BACKUP_ALLOWED_ROOT`;
- crea `BACKUP_DIR` si no existe;
- genera archivos `backup-YYYYMMDD-HHMMSS.sql.gz`;
- ejecuta `pg_dump` vía `docker compose exec -T`;
- comprime con `gzip`;
- valida existencia, tamaño mayor a cero e integridad gzip;
- calcula `sha256`;
- aplica retención segura;
- registra `BackupRun` cuando el entorno lo permite.

## Crear carpeta y permisos

```bash
sudo mkdir -p /home/ubuntu/backups/barber-manager
sudo chown -R ubuntu:ubuntu /home/ubuntu/backups
chmod 750 /home/ubuntu/backups
chmod 750 /home/ubuntu/backups/barber-manager
```

## Instalar cron

Editar `crontab` del usuario operativo:

```bash
crontab -e
```

Agregar:

```cron
0 3 * * * /home/ubuntu/apps/barber-manager/scripts/backup-postgres.sh >> /home/ubuntu/backups/barber-manager/backup-cron.log 2>&1
```

## Probar manualmente

La ejecución manual está deshabilitada por defecto. El script carga `.env.production`, por lo que un `export BACKUP_MANUAL_RUN_ENABLED=true` puede ser reemplazado por el valor del archivo.

Para una ejecución aprobada, habilitar temporalmente `BACKUP_MANUAL_RUN_ENABLED=true` en `.env.production`, verificarlo sin imprimir el entorno y ejecutar:

```bash
cd /home/ubuntu/apps/barber-manager

(
  set -a
  source .env.production
  set +a
  test "${BACKUP_MANUAL_RUN_ENABLED:-false}" = "true"
) || {
  echo "STOP: BACKUP_MANUAL_RUN_ENABLED no está habilitado" >&2
  exit 1
}

bash scripts/backup-postgres.sh --manual
```

Confirmar el archivo generado, su tamaño, integridad gzip y checksum. Al terminar la ventana aprobada, volver a establecer `BACKUP_MANUAL_RUN_ENABLED=false`. Para backups previos a un despliegue, seguir [el runbook de producción](./runbooks/deploy-produccion.md).

## Listar backups

```bash
ls -lh /home/ubuntu/backups/barber-manager
```

Para ver los más recientes primero:

```bash
ls -1t /home/ubuntu/backups/barber-manager/backup-*.sql.gz
```

## Restore manual en ambiente de prueba

Elegir un backup y restaurarlo en un ambiente de prueba o staging, no sobre producción directamente. Si se usa el mismo host, apuntar a una base temporal distinta de `barberia_manager` o a un contenedor aislado antes de validar el restore.

```bash
createdb -h localhost -p 5433 -U barberia barberia_manager_restore_test
gunzip -c /home/ubuntu/backups/barber-manager/backup-YYYYMMDD-HHMMSS.sql.gz | docker compose -f /home/ubuntu/apps/barber-manager/docker-compose.prod.yml --env-file /home/ubuntu/apps/barber-manager/.env.production exec -T postgres psql -U barberia barberia_manager_restore_test
```

Procedimiento recomendado:

1. Generar un backup previo adicional antes de cualquier restore.
2. Restaurar en una base temporal o staging, nunca sobre la base viva `barberia_manager`.
3. Verificar login, carga del tenant, ventas y turnos.
4. Marcar `restore probado` desde `Superadmin > Sistema > Backups` cuando corresponda.

No restaurar sobre producción sin procedimiento manual controlado y backup previo.

## Verificar desde Superadmin

En `Superadmin > Sistema > Backups` se debe ver:

- último backup exitoso;
- cantidad de backups;
- tamaño total;
- fecha y tamaño de cada archivo;
- estado;
- si el restore fue probado;
- warnings si la carpeta no existe o está vacía.

Mensajes esperados:

- `Todavía no se encontraron backups en la carpeta configurada.`
- `La carpeta de backups configurada no existe o no es accesible para la API.`

## Auditoría

Acciones técnicas usadas en esta fase:

- `BACKUP_CRON_DOCUMENTED`
- `BACKUP_LIST_VIEWED`
- `BACKUP_MANUAL_RUN_COMPLETED`
- `BACKUP_MANUAL_RUN_FAILED`
- `BACKUP_RETENTION_APPLIED`
- `BACKUP_RESTORE_MARKED_TESTED`

No se guardan passwords, secrets ni contenido de `.env.production`.

## Fase futura

Fase siguiente recomendada:

- copia remota a `S3`, `R2` o `B2`;
- retención remota `30/60/90` días;
- monitoreo de backup vencido;
- alerta si no hay backup exitoso en `24/48` horas.

Fase posterior:

- `WAL archiving`;
- `Point-in-time recovery`;
- backups incrementales reales;
- runbooks y drills periódicos de recuperación.