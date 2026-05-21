DataGrid es la base reusable para tablas ABM del sistema.

Objetivo:
- centralizar toolbar, búsqueda, acciones por fila, estados vacíos, sort y paginación
- permitir adopción incremental sin reescribir pantallas completas
- dejar preparada la migración futura de Caja, Compras, Clientes, Proveedores, Inventario y cuentas corrientes

Alcance actual:
- sort por columna desde la grilla
- búsqueda global
- filtros declarativos simples (`select` y `boolean`) desde la grilla
- compatibilidad con `filtersSlot` para casos más específicos por pantalla
- acciones configurables por fila
- paginación frontend
- responsive desktop/mobile

TODO técnico:
- soporte server-side para search, filters, sort y pagination
- exportación/imprimir
- selección múltiple y acciones bulk