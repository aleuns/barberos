# Roadmap de migración

Estado: **PROPUESTA VIGENTE**

El roadmap es progresivo. Sólo la fase activa se descompone en tareas técnicas detalladas.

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

## Fase 0.6 — Reproducibilidad de producción

Estado: **EN_CURSO**

Bloqueo para completarla: el servidor utiliza `docker-compose.prod.yml`, Dockerfiles, `.dockerignore` y Nginx internos que todavía no están versionados. Hasta recuperarlos y validarlos, producción no puede reconstruirse de forma confirmada desde un clon limpio.

- endurecer ignores de secretos y backups;
- documentar recuperación segura desde el servidor;
- documentar el flujo de deploy y sus bloqueos;
- automatizar smoke tests públicos no destructivos;
- recuperar únicamente los archivos productivos permitidos;
- validar Compose, Dockerfiles, Nginx y políticas de cache;
- demostrar reconstrucción desde un clon limpio.

Resultado esperado: infraestructura reproducible sin secretos ni dependencia de archivos excluidos del servidor.

## Fase 1 — Relevamiento de interfaz

Estado: **PRÓXIMA**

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

- tokens semánticos;
- iconografía funcional;
- primitivas críticas;
- overlays;
- estados;
- catálogo visual;
- reglas responsive.

Resultado: base suficiente para construir un nuevo flujo sin componentes locales.

## Fase 3 — Shell e Inicio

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

## Fase 4 — Agenda y turno

- agenda móvil;
- filtros;
- detalle;
- ActionSheet;
- alta guiada;
- reprogramación;
- cancelación;
- solicitudes públicas.

Resultado: flujo operativo principal consistente.

## Fase 5 — Clientes y profesionales

- listas;
- búsqueda;
- detalle en lectura;
- edición por secciones;
- historial;
- acciones contextuales.

## Fase 6 — Áreas, especialidades y onboarding

Estado: **INICIADA EN PARALELO POR DEPENDENCIA ESTRUCTURAL**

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

Este primer slice no habilita todavía terminología adaptativa, presets, formularios, módulos ni cambios de onboarding.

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
- migración progresiva de Barberos.Fashion.

## Fase 10 — Piloto TurnoConsulta

- especialidad piloto;
- sesiones recurrentes;
- registros;
- privacidad;
- facturación;
- validación con usuarios reales.

## Criterios para reordenar

Una fase puede adelantarse si desbloquea venta, corrige riesgo crítico, reduce soporte o habilita varias fases posteriores. Toda reordenación debe actualizar este documento y el checkpoint.
