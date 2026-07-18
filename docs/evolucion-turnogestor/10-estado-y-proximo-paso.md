# Estado y próximo paso

Última actualización: 2026-07-18

Estado general: **DOMINIOS INTEGRADOS; VALIDACIÓN DE DESPLIEGUE PENDIENTE**

Rama: `main`

Integración: PR #3, commit `d046784d4f05bcc1abc805b47da5f3b4401d8d6b`

## Objetivo alcanzado

TurnoGestor, TurnoSalón y TurnoConsulta ya están implementados como tres entradas comerciales sobre una sola landing y una sola API.

## Integrado en main

- registro central y tipado de sitios públicos;
- marca, propuesta y SEO dinámicos por hostname;
- filtrado público de áreas y especialidades;
- canonical y sitemap por vertical;
- textos comerciales y contactos neutralizados;
- testimonios y cifras sin evidencia removidos;
- política y términos reidentificados como TurnoGestor;
- ADR-002, arquitectura y roadmap actualizados;
- configuración Nginx de producción versionada.

## Verificación ejecutada

- registro de sitios: 5/5 pruebas;
- landing y especialidades: 7/7 pruebas;
- build shared: correcto;
- build landing: correcto;
- revisión focalizada de API: correcta;
- PR fusionado sin divergencia ni conflictos.

## Falta para completar la línea

1. En el checkout completo, ejecutar build y pruebas focalizadas de API.
2. Desplegar `main`.
3. Verificar en vivo marca, catálogo y navegación de los tres dominios.
4. Verificar `/sitemap.xml` y `/robots.txt` por dominio.
5. Confirmar la redirección de Barberos.Fashion a TurnoSalón.
6. Crear activos sociales propios por dominio.
7. Obtener revisión jurídica antes de captar cuentas reales.

## Próximo paso de producto

Después de la validación del despliegue, retomar la Fase 1: inventario de componentes, iconos, tokens, pantallas y deuda responsive para definir la primera biblioteca compartida y migrar el Home móvil.

## Decisiones vigentes

- TurnoGestor es el núcleo y catálogo general.
- TurnoSalón y TurnoConsulta son verticales comerciales, no forks.
- No se renombran identificadores técnicos legacy en esta fase.
- No hay cuentas activas; se prioriza una migración rápida del modelo comercial.
- Toda nueva vertical debe agregarse al registro compartido y cubrirse con pruebas.

## Regla de actualización

Todo cambio material debe dejar este archivo respondiendo: qué cambió, qué se verificó, qué falta y cuál es el próximo paso.
