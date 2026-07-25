# ADR-005 — Navegación y contexto operativo mobile

Estado: **ACEPTADA**

Fecha: 2026-07-25

## Contexto

La aplicación mobile obligaba a pasar por una pantalla de selección de contexto antes de entrar a la operación. Agenda y Detalle tampoco conservaban una navegación inferior estable. Ese comportamiento contradice la dirección mobile-first: entrar a trabajar, mantener visible la Sucursal y pedir decisiones sólo cuando aportan valor.

## Decisión

1. El login entra directamente a Home.
2. Un Owner con varias sucursales y sin selección previa usa “Todas las sucursales”.
3. El contexto se muestra y cambia desde el encabezado.
4. Una cuenta con una sola Sucursal no presenta una elección redundante.
5. Inicio y Agenda viven en navegación inferior persistente.
6. Detalle permanece dentro del stack de Agenda para conservar esa navegación.
7. Acciones frecuentes quedan visibles; acciones secundarias usan BottomSheet o ActionSheet y las sensibles exigen confirmación.
8. El perfil puede elegir tema y recomendar módulos, pero los permisos compartidos siguen autorizando la navegación y las acciones.

## Consecuencias

- la selección de contexto deja de ser un gate de entrada;
- cada consulta continúa enviando el contexto tenant ya resuelto;
- la vista consolidada es de lectura operativa y muestra la Sucursal en cada tarjeta;
- web puede implementar la misma semántica con componentes propios;
- no se comparte JSX entre React DOM y React Native;
- altas y ediciones futuras deben preservar la navegación y aplicar divulgación progresiva.

## No decidido aquí

- permisos nuevos;
- edición del catálogo de sucursales;
- navegación completa de clientes, ventas u otros módulos;
- formularios clínicos;
- pagos o cambios al facturador existente.
