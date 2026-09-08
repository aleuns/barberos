# Evolución hacia TurnoGestor

Este directorio es la fuente de verdad para la evolución hacia TurnoGestor: una plataforma configurable por áreas y especialidades, comercializada mediante verticales.

## Propósito

La documentación debe permitir que Alejandro y cualquier agente puedan responder sin depender del historial de conversaciones:

- qué producto se está construyendo;
- qué está confirmado en el código;
- hacia dónde se dirige la arquitectura;
- cuál es la fase activa;
- qué decisiones ya fueron tomadas;
- qué debe actualizarse al modificar código;
- cuál es el próximo paso verificable.

## Modelo de producto

- **TurnoGestor**: plataforma, cuenta, suscripción y núcleo tecnológico compartido.
- **TurnoSalón**: vertical comercial inicial para peluquerías, barberías, estética y bienestar.
- **TurnoConsulta**: vertical posterior para profesionales y centros de consulta.
- **Barberos.Fashion / BarberOS**: marca y dominio de origen. El dominio público se migra mediante redirección a TurnoSalón; los identificadores técnicos internos se conservan en esta fase.

La estrategia objetivo es un solo núcleo, no aplicaciones y backends independientes por vertical.

## Orden de lectura para agentes

Antes de modificar código relacionado con esta evolución:

1. Leer este índice.
2. Leer [01-visión-producto-y-negocio.md](./01-vision-producto-y-negocio.md).
3. Leer [02-estado-actual-confirmado.md](./02-estado-actual-confirmado.md).
4. Leer [10-estado-y-proximo-paso.md](./10-estado-y-proximo-paso.md).
5. Leer el documento de arquitectura, diseño o línea de trabajo que corresponda.
6. Verificar el código antes de asumir que la documentación continúa vigente.
7. Aplicar las reglas de [11-mantenimiento-documental-para-agentes.md](./11-mantenimiento-documental-para-agentes.md).
8. Para cualquier pantalla web o mobile, aplicar [12-politica-ui-no-paginas-chorizo.md](./12-politica-ui-no-paginas-chorizo.md).
9. Antes de tocar logos, paletas, landing, mobile o Tailwind, leer [AGENTES-brand-themes-colores.md](./AGENTES-brand-themes-colores.md).

## Documentos

| Documento | Función | Frecuencia esperada |
|---|---|---|
| 01-vision-producto-y-negocio.md | Dirección de producto y límites estratégicos | Baja |
| 02-estado-actual-confirmado.md | Estado comprobado en el repositorio | Después de relevamientos o cambios estructurales |
| 03-arquitectura-objetivo.md | Arquitectura funcional objetivo | Cuando cambia una decisión estructural |
| 04-sistema-de-diseno.md | Principios y contrato de interfaz | Durante la construcción del sistema de diseño |
| 05-roadmap-de-migracion.md | Secuencia de fases | Al cerrar o reordenar fases |
| 06-plan-de-ejecucion-pendiente.md | Backlog secuenciado y dependencias entre líneas | Al integrar una línea o cambiar las próximas tres acciones |
| 10-estado-y-proximo-paso.md | Checkpoint operativo | En cada cambio material |
| 11-mantenimiento-documental-para-agentes.md | Forma obligatoria de mantener viva esta documentación | Sólo cuando cambia la gobernanza |
| 12-politica-ui-no-paginas-chorizo.md | Contrato obligatorio de composición responsive y progressive disclosure | Antes de crear o modificar pantallas web/mobile |
| AGENTES-brand-themes-colores.md | Brand, themes y colores de las verticales | Antes de tocar logos, paletas, landing, mobile o Tailwind |
| decisiones/ | Decisiones duraderas; ADR-004 define presets y ADR-005 navegación/contexto mobile | Una entrada por decisión relevante |
| lineas-de-trabajo/ | Alcance y seguimiento; Línea 19 documenta el canal WhatsApp y la decisión pendiente Meta/WAHA | Durante cada iniciativa |
| relevamientos/ | Diagnósticos técnicos fechados y sus límites de evidencia | Al cerrar un relevamiento material |

## Estados admitidos

- PROPUESTA: todavía requiere decisión.
- RELEVAMIENTO: se está comprobando el estado.
- LISTA: alcance acordado y listo para implementar.
- EN_CURSO: existen cambios activos.
- BLOQUEADA: no puede continuar; debe explicar el bloqueo.
- VALIDACION: implementación terminada, pendiente de pruebas o revisión.
- COMPLETADA: cumple criterios y tiene evidencias.
- PAUSADA: se decidió detenerla sin descartarla.

## Fuente de verdad

- El código y las migraciones determinan lo implementado.
- Esta documentación explica intención, estado, decisiones y secuencia.
- Los documentos históricos no prevalecen sobre el código actual.
- Los mensajes de conversación y prompts no son fuente de verdad permanente.
- Si un cambio local de Alejandro todavía no fue subido, debe declararse como **no verificado** hasta que esté disponible en el repositorio.
