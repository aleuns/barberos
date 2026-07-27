# Línea 13 — Venta rápida mobile como ticket

Estado: **VALIDACION**

Base de implementación local: `main@6e27ff1`

Última actualización: 2026-07-26

## Condición del relevamiento

La implementación está presente únicamente como cambios locales no commiteados sobre `main`. No debe considerarse integrada ni confirmada en `origin/main` hasta su revisión y publicación explícita.

La implementación debe vivir en un PR independiente. No corresponde reabrir ni modificar el PR #25, ni mezclar esta iniciativa con cambios de backend, pagos o infraestructura.

## Objetivo

Convertir Venta rápida en una operación guiada de mostrador, compacta y editable, en lugar de un formulario largo. La pantalla principal debe presentar un ticket con total, estado de los datos obligatorios y próxima acción; las listas y formularios breves deben abrirse bajo demanda.

V1 conserva el alcance funcional actual: una venta, un servicio, un cliente, un profesional, una Sucursal concreta, un medio de pago y cobro. El cambio propuesto es de composición y divulgación progresiva, no de reglas comerciales.

## Diagnóstico actual

`QuickSaleScreen` concentra actualmente:

- estado completo del borrador;
- consultas de clientes, profesionales, servicios y venta;
- creación rápida de cliente;
- creación y cobro de la venta;
- validaciones previas;
- renderizado de todas las selecciones;
- monto, referencia y medio de pago;
- estados de carga, error y éxito.

La pantalla mezcla orquestación, estado de dominio y presentación. El scroll expone decisiones que todavía no son relevantes y obliga a recorrer secciones largas incluso cuando sólo falta cambiar un dato.

## Actual vs propuesto

| Aspecto | Actual | Propuesto |
|---|---|---|
| Composición | Secciones completas en un único scroll | Ticket compacto con slots editables |
| Cliente | Búsqueda y alta expandidas en la pantalla | Selector y alta rápida bajo demanda |
| Servicio | Lista completa visible | Selector con frecuentes, categorías y búsqueda |
| Profesional | Lista completa visible | Selector filtrado por compatibilidad |
| Pago | Todos los medios y campos visibles | Selector; referencia sólo cuando corresponde |
| Total | Resumen intermedio dentro del scroll | Total prioritario en la cabecera del ticket |
| Validación | Errores distribuidos al enviar | Slots faltantes visibles y próxima acción recomendada |
| Acción principal | Botón al final del contenido | Footer fijo con `Cobrar` |
| Éxito | Reemplazo completo dentro del mismo componente | Estado compacto de resultado, sin ampliar el formulario |

## Composición propuesta

### Header compacto

- título `Venta rápida`;
- Sucursal concreta visible;
- acción secundaria `Cancelar`;
- sin texto explicativo extenso.

Si el contexto es `Todas las sucursales`, el ticket permanece consultable pero no puede cobrar ni crear un cliente. La próxima acción debe ser elegir una Sucursal concreta desde el patrón de contexto vigente.

### Resumen del ticket

Primera superficie visible:

- total actual;
- cantidad de ítems, inicialmente uno;
- slots completos y faltantes;
- estado `Incompleto`, `Listo para cobrar`, `Procesando` o `Cobrado`.

El resumen no debe duplicar formularios. Debe responder rápidamente cuánto se cobrará y qué falta.

### Checklist editable

La pantalla principal muestra filas compactas para:

1. Cliente.
2. Servicio.
3. Profesional.
4. Medio de pago.
5. Monto.
6. Referencia, sólo cuando el medio la necesita.

Cada fila tiene un estado semántico: faltante, completo, inválido o bloqueado. Tocar una fila abre su selector; completar un selector vuelve al ticket y recomienda el siguiente slot incompleto. El usuario puede cambiar cualquier slot sin recorrer un wizard rígido.

### Acciones rápidas

Los servicios frecuentes pueden aparecer como chips o tarjetas compactas bajo el ticket cuando exista evidencia real para ordenarlos. No se deben inventar favoritos ni categorías nuevas en V1; inicialmente pueden derivarse de la lista existente o quedar fuera del primer PR.

### Footer fijo

El footer reutiliza la jerarquía de acción vigente:

- `Continuar` o la próxima acción cuando falten slots;
- `Cobrar` cuando el ticket sea válido;
- estado cargando durante creación/cobro;
- deshabilitado con causa visible, no silenciosa.

## Selectores bajo demanda

No se deben apilar BottomSheets. Para pasar de búsqueda a alta rápida se cierra el selector actual y se abre el formulario correspondiente, conservando el borrador del ticket.

### CustomerPickerSheet

- buscador;
- resultados compactos;
- clientes recientes sólo si existe una fuente real;
- selección actual;
- acción `Crear cliente` para roles autorizados.

### QuickCustomerSheet

- nombre, apellido, teléfono y email;
- observación opcional;
- aviso de Sucursal concreta;
- guardado y retorno al ticket con el cliente seleccionado.

Es un formulario breve. No incorpora preferencias avanzadas, historial ni cuenta corriente.

### ServicePickerSheet

- precio visible;
- buscador;
- categorías derivadas de datos existentes;
- frecuentes sólo cuando puedan calcularse sin reglas inventadas;
- selección de un servicio en V1.

### ProfessionalPickerSheet

- profesional sugerido sólo si hay una regla comprobable;
- profesionales compatibles con el servicio elegido;
- estado deshabilitado o explicación para incompatibles;
- cambio libre antes de cobrar.

### PaymentMethodSheet

- medios manuales del contrato actual;
- explicación breve de cuenta corriente cuando corresponda;
- referencia mostrada únicamente si el medio seleccionado la admite o requiere;
- monto predeterminado al total del ticket.

V1 presenta cobro total como camino principal. No diseña una experiencia avanzada de cobros parciales, aunque el backend conserve capacidades existentes.

## Componentes propuestos

| Pieza | Responsabilidad |
|---|---|
| `QuickSaleScreen` | Shell, navegación entre superficies y conexión con el hook |
| `QuickSaleTicketCard` | Total, estado general y resumen del ítem |
| `QuickSaleSlotList` | Checklist editable de slots |
| `QuickSaleSlotRow` | Estado y acción de una entidad |
| `CustomerPickerSheet` | Buscar y seleccionar cliente |
| `QuickCustomerSheet` | Alta mínima de cliente |
| `ServicePickerSheet` | Buscar y seleccionar servicio |
| `ProfessionalPickerSheet` | Seleccionar profesional compatible |
| `PaymentMethodSheet` | Medio, monto y referencia condicional |
| `QuickSaleStickyFooter` | Próxima acción y cobro final |
| `QuickSaleSuccess` | Resultado compacto y reinicio del flujo |
| `useQuickSaleDraft` | Estado derivado, validaciones UI y orquestación de mutaciones |

Los nombres son propuestos. Antes de crear componentes nuevos, el PR debe comprobar qué puede componerse con `BFBottomSheet`, `BFSelectionCard`, `BFActionBar`, `BFViewState` y demás primitivas existentes.

## Estado de `useQuickSaleDraft`

El hook debería concentrar:

- Sucursal activa;
- cliente seleccionado;
- ítems del ticket, inicialmente un servicio;
- profesional seleccionado;
- medio de pago;
- monto;
- referencia;
- venta pendiente creada por la operación;
- estado de procesamiento y resultado;
- slot activo;
- slots completos, faltantes y bloqueados;
- próxima acción recomendada.

También debería exponer comandos de intención, por ejemplo seleccionar, cambiar, limpiar, crear cliente, cobrar y reiniciar. Los componentes no deberían reconstruir reglas de validez por separado.

No debe convertirse en una segunda capa de negocio. La API continúa siendo fuente de verdad para permisos, tenancy, límites del plan, compatibilidad final, creación de venta, cobro, caja y cuenta corriente.

## Validaciones

| Validación UI previa | Validación que conserva el backend |
|---|---|
| Hay Sucursal concreta antes de mutar | Tenant y pertenencia de la Sucursal |
| Cliente, servicio, profesional y pago seleccionados | Existencia, actividad y pertenencia de cada entidad |
| Campos mínimos y formato básico de email | Schema compartido y límites del plan |
| Profesional compatible según datos cargados | Compatibilidad y autorización final |
| Monto entero y positivo | Saldo, estado de venta y reglas de cobro |
| Referencia visible según medio | Efectos reales del medio de pago |
| Acción bloqueada durante una mutación | Transacción, stock, caja y cuenta corriente |

Los mensajes del backend deben seguir mostrándose mediante `humanizeApiError`. La UI no debe transformar un rechazo real en éxito ni duplicar reglas monetarias.

## Flujo V1

```mermaid
flowchart TD
    A["Abrir Venta rápida"] --> B{"¿Sucursal concreta?"}
    B -- No --> C["Elegir Sucursal"]
    C --> D["Ticket vacío"]
    B -- Sí --> D
    D --> E["Elegir o crear cliente"]
    E --> F["Elegir servicio"]
    F --> G["Confirmar profesional compatible"]
    G --> H["Elegir medio de pago"]
    H --> I["Revisar total y referencia condicional"]
    I --> J{"¿Ticket válido?"}
    J -- No --> D
    J -- Sí --> K["Cobrar"]
    K --> L["Éxito compacto"]
```

El orden es recomendado, no obligatorio. Después de completar un slot, el ticket vuelve a ser la superficie principal y cualquier fila sigue editable hasta iniciar el cobro.

## Evolución prevista

El modelo debe usar `items` desde el diseño, aunque V1 muestre un solo servicio. Esto permite ampliar sin reemplazar el shell:

- productos como otro tipo de ítem;
- múltiples ítems y cantidades;
- descuentos como ajuste visible del ticket;
- cuenta corriente con estado y explicación propios;
- venta desde turno con slots precargados y bloqueos explícitos;
- cobros combinados mediante una composición posterior del selector de pago.

Preparar no significa implementar. V1 no agrega estructuras paralelas, endpoints ni reglas anticipadas.

## Alcance por fase

| Fase | Alcance |
|---|---|
| V1 | Ticket compacto, un servicio, cliente existente o alta mínima, profesional, medio de pago, total, referencia condicional, Sucursal concreta, cobro y éxito |
| V1.1 | Servicios frecuentes con evidencia, categorías, mejor sugerencia de profesional, recientes reales y pulido de accesibilidad/teclado |
| Fuera de alcance | Productos, múltiples ítems, descuentos, fiscalización, cobros combinados, parciales avanzados, historial, cuenta corriente avanzada y edición detallada del documento |

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Convertir el hook en lógica comercial paralela | Mantener reglas finales y efectos en API |
| BottomSheets demasiado largos o apilados | Una tarea breve por sheet y transición sin stacking |
| Perder el borrador al cambiar de selector | Estado único en `useQuickSaleDraft` |
| Crear demasiados componentes locales | Reutilizar primitivas BF antes de agregar contratos |
| Ocultar errores relevantes por compactar | Estado por slot más error global de operación |
| Romper accesibilidad con footer y teclado | Probar teclado, lector, foco y safe areas en Android |
| Anticipar múltiples ítems con complejidad innecesaria | Modelo conceptual extensible, implementación V1 de un ítem |
| Mezclar refactor visual con cambios monetarios | PR mobile aislado, sin API, Prisma ni pagos |

## Criterios del próximo PR

- `QuickSaleScreen` queda como shell y no contiene listas completas ni formularios expandidos;
- el ticket permite revisar y cambiar cada slot;
- cada selector contempla carga, vacío, error, selección y deshabilitado;
- la creación rápida exige Sucursal concreta antes de llamar a API;
- el footer permanece accesible con teclado abierto y safe area;
- no cambia contratos de API, Prisma, pagos, caja ni permisos;
- no agrega productos, descuentos ni múltiples ítems;
- typecheck mobile y pruebas focales correctos;
- QA en 360, 390 y 430 dp;
- QA en los tres temas y roles Owner/Barbero/restringido aplicables;
- smoke físico en S24 para cliente existente, alta rápida, cobro y error recuperable;
- capturas y resultado quedan registrados en esta línea.

## Validación de esta propuesta

- lectura del código actual de `QuickSaleScreen`;
- contraste con `04-sistema-de-diseno.md`;
- contraste con ADR-005 de navegación y contexto mobile;
- sin cambios funcionales, API, Prisma, pagos o infraestructura.

## Implementación local en validación

Archivos del slice:

- `apps/mobile/src/screens/QuickSaleScreen.tsx`: shell compacto, estado de éxito y barra de acción fija;
- `apps/mobile/src/screens/QuickSaleTicket.tsx`: ticket, slots editables y selectores mediante BottomSheet;
- `apps/mobile/src/screens/useQuickSaleDraft.ts`: estado derivado, consultas, validaciones y orquestación de las mutations existentes.

La pantalla principal ya no renderiza listas ni formularios completos. Cliente, alta rápida, servicio, profesional y pago se abren bajo demanda; monto y referencia viven en el selector de pago y la referencia sólo aparece para medios que exponen `referencePlaceholder`.

Validación ejecutada:

- `npm run typecheck:mobile`: correcto;
- diagnóstico del editor en los tres archivos: sin errores;
- `git diff --check`: correcto antes de la actualización documental;
- API local healthy y Metro iniciado;
- smoke Android reanudado en un cold boot: APK debug construido e instalado, Metro completó 1392 módulos y la app cargó correctamente hasta Login;
- selector de contexto validado en Venta rápida: `Todas las sucursales` cambió a `Casa Matriz Recoleta`, eliminó el bloqueo de mutación y actualizó los slots pendientes;
- S24 `RFCX40AR84V`: autorizado; APK release con API de producción construido, instalado y abierto sin crash fatal.

### Corrección local de teclado Android

Se agregó `softwareKeyboardLayoutMode: "resize"` y el patrón reusable `BFKeyboardAwareScrollView`. `BFScreen` lo adopta para login y pantallas scrollables; Venta rápida lo usa en su shell; `BFBottomSheet` reduce su altura con el teclado y conserva el scroll interno. El mismo patrón se extendió a búsqueda y detalle de Clientes, alta/reprogramación y cobro de turno, sin modificar lógica de negocio.

Smoke físico en Samsung S24:

- teclado Samsung visible desde `y=1625`;
- búsqueda de cliente enfocada en `y=783–991`;
- nombre en `y=783–991`, teléfono en `y=735–943`, email en `y=1072–1280` y observación en `y=719–1103`;
- `Guardar cliente` accesible por scroll en `y=1143–1351`;
- monto en `y=894–1102`, referencia en `y=829–1037` y `Aplicar pago` en `y=1077–1285`;
- cierre de teclado y sheet restauró Venta rápida;
- 390 y 430 dp sin bounds fuera del viewport;
- `npm run typecheck:mobile`, build APK release y `git diff --check`: correctos.

No se pulsaron Guardar cliente, Aplicar pago ni Cobrar. No se creó cliente, venta o cobro y no hubo cambios en API, Prisma, pagos o infraestructura.

Pendiente real:

- revisar el diff completo;
- completar sólo con autorización explícita el recorrido que crea cliente, venta y cobro;
- no hacer commit, push ni deploy sin autorización explícita.

## Próximo paso

Revisar el diff local. El criterio de teclado y safe area ya está validado en S24; cualquier smoke transaccional posterior requiere autorización explícita. Este trabajo permanece sin commit, push ni deploy.