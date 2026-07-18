# Estado y próximo paso

Última actualización: 2026-07-18

Estado general: **FUNDACIÓN DE DOMINIOS EN VALIDACIÓN**

Rama: `agent/domain-vertical-foundation`

Base: `main@9f9b10c86726bd249d584dbd5643d6764123258f`

## Objetivo actual

Publicar TurnoGestor, TurnoSalón y TurnoConsulta como tres entradas comerciales coherentes sobre una sola aplicación y una sola API.

## Completado en esta rama

- registro central y tipado de sitios públicos;
- marca, propuesta y SEO dinámicos por hostname;
- filtrado público de áreas y especialidades;
- canonical y sitemap por vertical;
- textos comerciales neutralizados;
- testimonios y cifras sin evidencia removidos;
- política y términos reidentificados como TurnoGestor;
- ADR-002 y línea de trabajo 02 documentados.

## Verificación

- registro de sitios: 5/5 pruebas;
- landing y especialidades: 7/7 pruebas;
- build shared: correcto;
- build landing: correcto;
- revisión de referencias visibles a la marca anterior: sin deuda comercial, salvo el nombre heredado del archivo de imagen social.

## Falta para completar

1. Ejecutar build y pruebas focalizadas de API con el repositorio completo.
2. Revisar el diff consolidado y fusionar a `main`.
3. Desplegar y verificar los tres dominios y sus sitemaps.
4. Confirmar la redirección de Barberos.Fashion a TurnoSalón.
5. Crear activos sociales propios por dominio.
6. Obtener revisión jurídica antes de captar cuentas reales.

## Próximo paso después del despliegue

Retomar la Fase 1: inventario de componentes, iconos, tokens, pantallas y deuda responsive para definir la primera biblioteca compartida y migrar el Home móvil.

## Decisiones vigentes

- TurnoGestor es el núcleo y catálogo general.
- TurnoSalón y TurnoConsulta son verticales comerciales, no forks.
- No se renombran identificadores técnicos legacy en esta fase.
- No hay cuentas activas; se prioriza una migración rápida del modelo comercial.
- Toda nueva vertical debe agregarse al registro compartido y cubrirse con pruebas.

## Regla de actualización

Todo cambio material debe dejar este archivo respondiendo: qué cambió, qué se verificó, qué falta y cuál es el próximo paso.
