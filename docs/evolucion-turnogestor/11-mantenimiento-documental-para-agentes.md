# Mantenimiento documental para agentes

Estado: **OBLIGATORIO**

Este procedimiento aplica a cualquier agente que modifique código relacionado con TurnoGestor, TurnoSalón, TurnoConsulta, áreas, especialidades, interfaz, componentes compartidos o migración desde BarberOS.

## Antes de modificar código

1. Leer el índice, la visión, el estado confirmado y el checkpoint.
2. Leer la línea de trabajo aplicable.
3. Verificar el código real y no asumir que un documento histórico sigue vigente.
4. Declarar si el trabajo parte de main, otra rama o cambios locales no subidos.
5. Confirmar alcance y fuera de alcance.
6. Marcar la línea como EN_CURSO si corresponde.
7. No crear una segunda iniciativa para el mismo objetivo sin reconciliar la existente.
8. Antes de modificar UI web o mobile, leer la política [12-politica-ui-no-paginas-chorizo.md](./12-politica-ui-no-paginas-chorizo.md) y declarar patrón, contenido visible, contenido bajo demanda, comportamiento responsive y visibilidad de acciones.

## Durante el trabajo

- No convertir la documentación en un diario de acciones.
- Registrar sólo decisiones que afecten producto, arquitectura, contratos, datos, UX o continuidad.
- Si aparece una contradicción, corregirla o documentarla.
- Si se modifica una decisión duradera, crear o actualizar un ADR.
- Si el alcance cambia, actualizar la línea de trabajo antes de continuar.
- No marcar como implementado lo que sólo fue diseñado.
- No presentar cambios locales no subidos como estado confirmado.
- No presentar trabajo ya commiteado como “local”, “pendiente de commit” o “sin commit”: si el código y las migraciones están en `main`, el checkpoint y el estado confirmado deben reflejarlo (regla simétrica).

## Al terminar

El agente debe:

1. actualizar el estado de la línea;
2. registrar archivos o módulos modificados;
3. registrar validaciones ejecutadas y resultados;
4. actualizar criterios de aceptación;
5. mover pendientes reales al backlog o a una fase posterior;
6. actualizar estado y próximo paso;
7. actualizar estado confirmado si cambió una capacidad estructural;
8. actualizar arquitectura o sistema de diseño si cambió el contrato;
9. dejar commit, rama o PR relacionados;
10. declarar deuda o riesgos introducidos.

## Cuándo actualizar cada documento

| Cambio | Documento mínimo |
|---|---|
| Tarea material completada | Línea de trabajo + checkpoint |
| Nueva capacidad estructural | Estado confirmado + checkpoint |
| Cambio de dirección de producto | Visión + ADR + roadmap |
| Cambio de arquitectura | Arquitectura objetivo + ADR |
| Nuevo patrón de interfaz | Sistema de diseño + línea + catálogo |
| Cambio de prioridad | Roadmap + checkpoint |
| Bloqueo | Línea + checkpoint |
| Cambio de áreas o especialidades | Documento de verticales cuando exista + checkpoint |

## Evidencia mínima

No usar “listo” como única evidencia. Registrar según corresponda:

- builds;
- tests;
- migraciones;
- rutas o endpoints;
- capturas o QA visual;
- resoluciones probadas;
- estados de carga, vacío y error;
- commit;
- PR;
- datos de prueba;
- limitaciones.

## Definition of Done documental

Una tarea no está COMPLETADA cuando:

- falta validar;
- el código no fue subido;
- la documentación afirma algo distinto;
- una guía de dominios sigue usando placeholders o trata la decisión de dominios vigentes como si todavía estuviera abierta;
- no se conoce el siguiente paso;
- se introdujo una decisión estructural sin ADR;
- el cambio visual no fue revisado en tamaños objetivo.

Puede quedar en VALIDACION, BLOQUEADA o PAUSADA.

## Reglas de escritura

- Párrafos cortos.
- Distinguir hecho, decisión, propuesta y pendiente.
- Usar rutas reales y nombres exactos.
- Cuando el tema sea dominios o SEO, nombrar los dominios confirmados: `turnogestor.com`, `turnosalon.com`, `turnoconsulta.com` y `barberos.fashion` como legado.
- No copiar prompts completos.
- No duplicar grandes descripciones existentes; enlazarlas.
- Evitar fechas relativas como “hoy” sin fecha absoluta.
- Conservar documentación histórica, pero rotularla si fue reemplazada.

## Revisión periódica

Al menos una vez por semana durante desarrollo activo:

- comprobar que el checkpoint coincide con el código;
- cerrar o pausar líneas abandonadas;
- revisar las próximas tres acciones;
- eliminar contradicciones;
- detectar documentación obsoleta;
- actualizar la fecha de corte.

## Regla para cambios pequeños

Un fix local no necesita modificar toda la estrategia. Sí debe actualizar documentación si cambia un comportamiento documentado, completa un criterio de aceptación, descubre una limitación o modifica el próximo paso.
