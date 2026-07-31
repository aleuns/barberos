# Sistema de diseño

Estado: **ADOPCION PROGRESIVA**

## Objetivo

Crear una experiencia mobile-first, gráfica y operativa inspirada en principios de aplicaciones como PedidosYa y banca móvil:

- contexto visible;
- resumen antes que detalle;
- acciones frecuentes al alcance;
- rails con propósito;
- navegación estable;
- formularios bajo demanda;
- divulgación progresiva;
- estados claros.

La referencia es el principio de interacción, no una copia visual de otra marca.

## Hechos implementados

`packages/ui-foundation` es la fuente compartida para contratos sin renderizado. PR #5 aportó la fundación y Home como primer consumidor; no completó la biblioteca visual.

Contiene:

- `tokens.ts`: espaciado, radios, tipografía, movimiento, capas y targets táctiles;
- `themes.ts`: colores semánticos y temas comerciales;
- `icons.ts`: nombres semánticos de icono;
- `quick-actions.ts`: contrato de acciones rápidas;
- `operational-patterns.ts`: badges, estados de vista, jerarquía de acciones, selector de contexto, tarjeta de turno y destinos inferiores;
- tests de contrato y contraste.

El target táctil mínimo compartido es 48 px.

React Native consume el código fuente del paquete mediante el campo `react-native` y la condición `exports["."].react-native`, ambos dirigidos a `src/index.ts`. Metro no depende de que exista `dist` en un clon limpio. Los consumidores no nativos conservan `main`, `types` y las exportaciones compiladas en `dist`; los scripts raíz construyen el paquete antes del typecheck mobile.

## Temas y contraste

Existen tres temas:

- `turnogestor`;
- `turnosalon`;
- `turnoconsulta`.

Todos exponen las mismas claves semánticas: fondo, superficies, texto, borde, primario, `onPrimary`, `primarySoft`, acento y estados de éxito, advertencia, peligro e información. TurnoSalón agrega un segundo acento coral para identidad, sin convertirlo en color funcional.

`BrandTheme` y `resolveBrandTheme(productProfile)` en `packages/shared` son la clasificación común para identidad, web y landing. TurnoGestor usa petróleo `#073B46` y champagne; TurnoSalón usa `#0A5963`, champagne y coral; TurnoConsulta usa `#5CA69D` con texto `#102A32` y petróleo profundo como acento. El resolver clasifica veterinaria como TurnoConsulta de forma consistente con mobile.

Los pares de acción primaria verificados cumplen 4.5:1: TurnoGestor 12.19:1, TurnoSalón 8.01:1 y TurnoConsulta 5.29:1. Un acento oscuro no se usa como texto sobre superficie petróleo: la landing comercial cuenta con énfasis legible específico para ese contexto.

Mobile consume los temas mediante `BFThemeProvider`; Login, Registro y `BFChip` ya no dependen del alias estático TurnoSalón. Web usa `BrandThemeScope` sólo en Login, Registro, selector de especialidad y Onboarding. El panel operativo y Superadmin mantienen su paleta legacy hasta una migración por componentes compartidos.

## Normas vigentes

### Iconos

1. El nombre semántico vive en `packages/ui-foundation/src/icons.ts`.
2. Cada plataforma mantiene un único adaptador exhaustivo.
3. Las pantallas consumen ese adaptador.
4. No se agregan SVG, emoji o glifos ad hoc dentro de pantallas.
5. Agregar un `IconName` obliga a implementar todos los adaptadores; el chequeo `never` evita fallbacks silenciosos.

El adaptador mobile es `apps/mobile/src/ui/BFIcon.tsx`. El catálogo cubre navegación, Agenda, contexto, notificaciones, estados y acciones mediante nombres semánticos implementados de forma exhaustiva sobre Ionicons.

### QuickActionRail

El primer patrón implementado es `apps/mobile/src/ui/BFQuickActionRail.tsx`.

Reglas del rail horizontal:

- scroll horizontal manual;
- icono y verbo visibles;
- descripción breve;
- target táctil mínimo de 48 px;
- etiqueta accesible;
- sin autoplay;
- sin acciones placeholder;
- permisos resueltos con la política compartida antes de renderizar;
- acciones recomendadas por `productProfile.navigation.quickActions` antes de aplicar permisos;
- handlers exhaustivos por identificador de acción.

`HomeTodayScreen` es el primer consumidor. Muestra Agenda y, cuando `canAccessPermission(role, 'sales')` lo permite, Nueva venta. Agenda reutiliza el rail para actualizar y abrir el próximo turno.

Home B agrega la variante `grid` sin reemplazar el rail de Agenda. El grid usa dos columnas sin scroll horizontal, jerarquía primaria/secundaria, iconos de distinto tamaño y subtítulos limitados a dos líneas. Las familias semánticas `agenda`, `commerce`, `customers`, `summary`, `services`, `team`, `alerts` y `settings` aportan fondos suaves y foreground de contraste; borde, icono, título y tamaño mantienen la diferenciación cuando el color no se percibe.

Las acciones recomendadas por ProductProfile son primarias. Home puede sumar como secundarias rutas mobile ya implementadas, como alta de turno o consulta, Clientes/Pacientes y Resumen, siempre filtradas por permiso y rol. No se muestran Servicios/Prestaciones mientras no exista una ruta mobile real.

El perfil no autoriza acciones. Cada consumidor intersecta recomendación y permiso de rol; un rol restringido no recibe Agenda ni su acción rápida.

La ampliación local de ProductProfile mantiene los identificadores de `quickActions` y agrega `quickActionLabels` como copy resuelto por perfil. `apps/mobile/src/lib/mobileTerminology.ts` entrega label y subtitle al rail e intersecta recomendación, permiso y ruta implementada. `BFQuickActionRail` y el contrato de UI foundation no requieren conocer verticales ni cambiar su API genérica.

La Tanda Mobile Home A separa operación e indicadores. Inicio conserva contexto, síntesis del día, acciones rápidas, hasta tres próximas atenciones y alertas condicionales; el tab estable `Resumen` concentra actividad, ventas o cobros, caja y stock en filas compactas de dos columnas. El tab requiere `dashboard` y cada sección vuelve a filtrar por su permiso de dominio. Esta composición reutiliza cards y consultas mobile existentes; no introduce un componente compartido sin segundo consumidor.

### Patrones operativos

Los patrones incorporados por la Línea 09 tienen consumidores reales:

- `BFContextHeader` y `BFOperationalHeader`: Home y Agenda;
- `BFAppointmentCard`: Agenda;
- `BFActionBar`: Detalle del turno;
- `BFBottomSheet`: contexto, notificaciones, acciones secundarias y confirmación;
- `BFViewState`: carga, vacío, error y éxito;
- bottom tabs: Inicio, Agenda, Clientes o Pacientes y Resumen, además de sus stacks de detalle.

Los contratos compartidos definen propiedades, estados, variantes y jerarquía. React Native implementa su propio JSX. Web debe crear implementaciones adaptadas al mismo contrato cuando exista un slice que las consuma.

La Línea 11 agrega patrones con consumidor real:

- `GuidedFlowStep`, `GuidedFlowStepStatus` y `defineGuidedFlowSteps()` en UI foundation;
- `SelectionOptionState` para opciones elegibles;
- `BFStepProgress` y `BFSelectionCard` como renderizado React Native;
- `AppointmentFlowScreen` como composición de alta y reprogramación;
- barra fija reutilizada para avanzar, retroceder y confirmar.

El patrón divide decisiones en pasos, conserva un resumen final y exige una Sucursal concreta sólo al mutar. Las duraciones se presentan como dato del servicio, pero la reserva se redondea al bloque operativo de 15 minutos que acepta Agenda.

La Línea 12 incorpora `DisclosureSectionState` (`collapsed`, `expanded`, `editing`) como contrato compartido. React Native lo consume mediante `BFDisclosureSection` en el detalle de Cliente; la lista reutiliza `BFSelectionCard`, y cada edición breve vive en `BFBottomSheet`. Contacto, preferencias y observaciones se editan por separado. Web conserva su propio JSX para cuando exista un consumidor real.

La Línea 14 incorpora localmente `BFDateRail` como patrón React Native con consumidor real en Agenda. Cada opción mantiene dos renglones: fecha abreviada y métrica breve. El componente no conoce turnos ni roles; Agenda usa cantidad de turnos y un futuro consumidor de cliente deberá usar disponibilidad (`disp.`), sin exponer ocupación interna. El contrato permanece en mobile hasta que exista un segundo consumidor o una implementación web real.

La corrección mobile de teclado incorpora `BFKeyboardAwareScrollView` como contenedor React Native para pantallas con inputs. Android usa `adjustResize`; iOS aplica `KeyboardAvoidingView`; el scroll conserva taps y permite cerrar el teclado al arrastrar. `BFScreen` lo adopta por defecto y `BFBottomSheet` reduce explícitamente su altura dentro del `Modal`, conserva scroll interno y respeta el inset inferior. Las acciones de formularios permanecen dentro del flujo desplazable o del viewport redimensionado, sin posiciones absolutas.

Mobile Onboarding A incorpora una composición wizard con consumidor real en `RegisterScreen`. Divide especialidad, identidad y negocio en tres decisiones; muestra un resumen antes de crear la cuenta y reutiliza `BFScreen` para el teclado. La recuperación de cuenta incompleta y el acceso bloqueado viven en rutas dedicadas, no debajo del formulario ni dentro de un modal. Crear cuenta, Continuar configuración y Cerrar sesión permanecen dentro del flujo desplazable.

Mobile Onboarding B agrega `SuggestedServicesScreen` como ruta completa antes de Home, sin bottom navigation. La propuesta agrupa filas compactas por categoría, muestra duración y estado de precio, y mantiene Aplicar/Omitir al final del flujo seguro. Error conserva la misma pantalla con reintento y omisión; no abre formulario, modal ni edición inline.

### Principios obligatorios

1. Una intención principal por pantalla.
2. Lectura antes que edición.
3. Resumen antes que detalle.
4. Acciones expresadas como verbos.
5. Máximo cinco destinos persistentes en navegación móvil.
6. Acciones frecuentes visibles; secundarias en ActionSheet.
7. BottomSheet para tareas breves, no para formularios extensos.
8. Barra de acción fija en altas y ediciones.
9. No colocar formularios largos en modales pequeños.
10. Toda pantalla contempla carga, vacío, error, deshabilitado y éxito.
11. Validar como mínimo 360, 390 y 430 px en móvil.
12. Los colores de marca no quedan codificados dentro de componentes reutilizables.
13. No compartir JSX entre web y React Native; compartir semántica y contratos.
14. No crear componentes sin un consumidor real.
15. No construir páginas chorizo: lista, detalle y edición deben separarse mediante progressive disclosure.
16. El `body` o layout principal no puede tener overflow horizontal.
17. En desktop, las entidades administrativas deben preferir master-detail; en mobile, cards o listas compactas.
18. SEO, FAQ, JSON-LD, metadata y configuración avanzada no pertenecen a la lista principal y deben permanecer bajo demanda.
19. Toda pantalla web responsive debe validarse como mínimo en desktop, 430 px y 390 px.

El contrato completo de composición, declaración previa y criterio de cierre vive en [12-politica-ui-no-paginas-chorizo.md](./12-politica-ui-no-paginas-chorizo.md) y es obligatorio para web y mobile.

## Capas y estado

- Fundamentos: tokens, temas, iconos, QuickAction y contratos operativos implementados.
- Primitivos: componentes BF conservados mediante adaptadores; normalización completa pendiente.
- Patrones mobile con consumidor: QuickActionRail, encabezado de contexto, bottom navigation, tarjeta de turno, estados, BottomSheet, barra de acciones y disclosure por secciones.
- Patrones pendientes: MetricCardRail, EntityListItem y equivalentes web cuando exista un consumidor real.
- Composiciones de dominio: Home, Resumen, Agenda, Detalle, flujo guiado de turnos y Clientes validan la biblioteca inicial; no constituyen una biblioteca terminada para todo el producto.

## Validación registrada

- build TypeScript de `packages/ui-foundation`: correcto;
- 6 tests del paquete: correctos;
- resolución de consumidor con condición `react-native`: correcta en smoke test;
- typecheck focal estricto de tokens, icono y rail mobile: correcto;
- transpilación TSX focal de Home: correcta.
- `npm run typecheck:mobile`: correcto antes de integrar PR #5;
- Expo/Metro y recorrido hasta `HomeToday`: correctos;
- acciones Agenda y Nueva venta: navegación comprobada;
- Home: sin overflow horizontal en 360, 390 y 430 px en navegador responsive;
- Agenda y Detalle: APK debug instalado y recorrido en Android emulado;
- Agenda: 360, 390 y 430 dp, vacío, pocos y muchos turnos, error y reintento;
- Detalle: texto largo, progressive disclosure, ActionSheet/BottomSheet, confirmación y éxito;
- temas TurnoGestor, TurnoSalón y TurnoConsulta;
- Owner con una y múltiples sucursales;
- rol `STOCK` sin Agenda.
- alta y reprogramación contra API real en Android emulado;
- pasos y opciones en 360, 390 y 430 dp;
- duración nominal de 40 minutos reservada como bloque operativo de 45 minutos;
- estados de confirmación, éxito y error de backend;
- contratos UI foundation 7/7 y slots mobile 4/4.
- Clientes: lista, vacío por búsqueda, detalle y edición real en Android emulado;
- Clientes: 360, 390 y 430 dp, texto largo, tres temas y terminología Clientes/Pacientes;
- rol `STOCK` sin destino Clientes/Pacientes;
- contratos UI foundation 8/8 y Clientes API 3/3.
- onboarding mobile: wizard y rutas de recuperación en 390/430 px sin overflow horizontal; Barbería y Kinesiología contra API local; session gate y contratos de endpoints 10/10.
- onboarding mobile B: sugerencias por categoría en 390/430 px, verticalización Servicios/Prestaciones, aplicar/omitir/error-reintento y suite focal combinada 18/18.
- Agenda: rail de siete fechas con conteos reales, selección de un día con dos turnos y actualización de encabezado/lista en Android emulado; 360, 390 y 430 dp sin superposición.
- teclado Samsung en S24 físico: búsqueda y alta rápida de cliente, monto y referencia de Venta rápida con input enfocado visible, acciones accesibles por scroll y restauración del layout al cerrar;
- Venta rápida en 390 y 430 dp: bounds dentro del viewport, sin overflow horizontal; APK release y proceso Android sin crash fatal.
- ProductProfile salón en S24 físico: Home, Agenda, Clientes y rail con `Nueva venta`/`Cobrar sin turno`, sin confirmar operaciones.
- ProductProfile Kinesiología con cuenta local temporal: Home, Agenda y Pacientes en 390/430 px; `Consultas`, `Solicitudes de consulta`, `Crear consulta` y `Ver consultas del día`; sin overflow ni controles fuera del viewport.

## Pendiente para completar

- repetir alta y reprogramación en teléfono Android físico;
- extender el contrato a web sólo cuando exista un slice real que lo necesite;
- continuar normalizando BF sin presentar la biblioteca como terminada.
