# Roadmap de migración

Estado: **PROPUESTA VIGENTE**

Última actualización: 2026-08-22

El roadmap es progresivo. El detalle operativo y las dependencias actuales viven en [06-plan-de-ejecucion-pendiente.md](./06-plan-de-ejecucion-pendiente.md).

## Fase 0 — Fundación documental

Estado: **COMPLETADA**

- índice;
- visión;
- estado confirmado;
- arquitectura objetivo;
- sistema de diseño;
- roadmap;
- checkpoint;
- reglas para agentes;
- primera línea de trabajo.

## Fase 0.5 — Fundación de dominios y verticales

Estado: **COMPLETADA**

- registro central de sitios públicos;
- propuesta y marca por hostname;
- catálogo de especialidades filtrado por vertical;
- canonical y sitemap por dominio;
- redirección de Barberos.Fashion a TurnoSalón;
- documentación y pruebas de regresión.

Resultado: tres entradas comerciales sobre un solo producto, desplegadas y verificadas en vivo.

Dominios confirmados de esa fundación: `turnogestor.com` como dominio madre, `turnosalon.com` y `turnoconsulta.com` como verticales, y `barberos.fashion` como legado.

## Fase 0.6 — Reproducibilidad de producción

Estado: **COMPLETADA**

La infraestructura necesaria quedó versionada mediante PR #8. Un clon limpio de `main@d39c5f6` validó Compose, builds, Nginx, Prisma CLI y cache.

Producción quedó alineada con `main@39010a2`: backup verificado, migración aplicada, API healthy, smoke público 14/14 y smoke autenticado correcto. La renovación TLS fue migrada a `webroot` y validada para ambos certificados.

- endurecer ignores de secretos y backups;
- documentar recuperación segura desde el servidor;
- documentar el flujo de deploy y sus bloqueos;
- automatizar smoke tests públicos no destructivos;
- recuperar únicamente los archivos productivos permitidos;
- validar Compose, Dockerfiles, Nginx y políticas de cache;
- demostrar reconstrucción desde un clon limpio.

Resultado esperado: infraestructura reproducible sin secretos ni dependencia de archivos excluidos del servidor.

## Fase 1 — Relevamiento de interfaz

Estado: **EN_CURSO**

- inventario de web y móvil;
- tokens y estilos;
- iconos;
- patrones duplicados;
- pantallas de mayor frecuencia;
- deuda mobile;
- candidatos compartibles;
- mapa de dependencias.

Resultado: diagnóstico verificable y alcance de la biblioteca inicial.

## Fase 2 — Fundamentos de diseño

Estado: **EN_CURSO**

- tokens semánticos;
- iconografía funcional;
- primitivas críticas;
- overlays;
- estados;
- catálogo visual;
- reglas responsive.

Resultado: base suficiente para construir un nuevo flujo sin componentes locales.

El primer paquete de fundamentos y su consumidor Home fueron fusionados mediante PR #5. Quedan normalización progresiva, adopción web y QA Android real; no se requiere terminar toda la biblioteca antes de crear el siguiente consumidor.

## Fase 3 — Shell e Inicio

Estado: **EN_CURSO**

- cabecera;
- contexto de cuenta y sucursal;
- notificaciones;
- navegación inferior;
- tarjeta de hoy;
- acciones rápidas;
- pendientes;
- métricas;
- personalización por rol.

Resultado: primera pantalla patrón de la nueva experiencia.

Home ya consume acciones rápidas y permisos compartidos. La Línea 09 incorpora cabecera de contexto, campanita, navegación inferior y personalización de Agenda por permiso. Métricas y personalización completa por rol continúan pendientes.

## Fase 4 — Agenda y turno

Estado: **EN_CURSO**

- agenda móvil;
- filtros;
- detalle;
- ActionSheet;
- alta guiada;
- reprogramación;
- cancelación;
- reservas públicas (como Turnos `PENDIENTE` con `source: PUBLIC_LANDING`; la entidad `PublicBookingRequest` fue eliminada).

Resultado: flujo operativo principal consistente.

La Línea 09 implementa Agenda del día, tarjeta compacta, Detalle, acciones operativas, BottomSheet, confirmación y estados de vista. La Línea 11 agrega alta y reprogramación guiada con horarios derivados de disponibilidad y ocupaciones reales. Filtros quedan para slices posteriores; las reservas públicas ya no usan solicitudes, sino Turnos pendientes confirmables o cancelables desde Agenda.

## Fase 5 — Clientes y profesionales

Estado: **EN_CURSO**

- listas;
- búsqueda;
- detalle en lectura;
- edición por secciones;
- historial;
- acciones contextuales.

La Línea 12 implementa el primer slice de Clientes: lista/búsqueda, detalle en lectura y edición progresiva de contacto, preferencias y observaciones. Historial y acciones contextuales quedan para una línea posterior.

## Fase 6 — Áreas, especialidades y onboarding

Estado: **EN_CURSO**

Primer slice:

- vínculo opcional entre cuenta y especialidad activa;
- separación entre atribución comercial y configuración real;
- origen de adquisición por sitio público;
- perfil de producto resuelto en sesión;
- compatibilidad para registros generales sin especialidad.

- contrato central de configuración;
- terminología;
- presets;
- módulos visibles;
- acciones rápidas;
- demo adaptada;
- atribución completa.

La implementación SEO ya existente debe preservarse y conectarse con la configuración real.

Los slices posteriores ya habilitaron terminología, módulos recomendados, catálogo de presets y aplicación idempotente. Formularios y cambios de onboarding continúan pendientes.

La secuencia acordada es: especialidad de cuenta, contrato compartido de perfil, terminología/módulos/presets, política de cambio y onboarding. Cada slice debe conservar una línea de PR revisable.

## Fase 7 — Registro de atención

- entidad genérica;
- vínculo con turno, persona y profesional;
- permisos;
- adjuntos;
- auditoría;
- presentación por vertical.

## Fase 8 — Formularios configurables

- plantillas;
- secciones;
- campos básicos;
- orden;
- validaciones;
- respuestas;
- vista previa;
- clonación.

El drag and drop visual no es requisito de la primera versión.

## Fase 9 — TurnoSalón

- presets prioritarios;
- recursos;
- historial de servicios;
- fotos;
- señas;
- vertical comercial;
- consolidación del ingreso legado de Barberos.Fashion dentro de TurnoSalón.

## Fase 10 — Piloto TurnoConsulta

- especialidad piloto;
- sesiones recurrentes;
- registros;
- privacidad;
- facturación;
- validación con usuarios reales.

## Criterios para reordenar

Una fase puede adelantarse si desbloquea venta, corrige riesgo crítico, reduce soporte o habilita varias fases posteriores. Toda reordenación debe actualizar este documento y el checkpoint.
