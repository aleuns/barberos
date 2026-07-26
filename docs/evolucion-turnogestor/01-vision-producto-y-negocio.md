# Visión de producto y negocio

Estado: **VIGENTE**

Última revisión: 2026-07-17

## Cambio de dirección

El producto deja de presentarse exclusivamente como software para barberías, peluquerías y centros de estética. Evoluciona hacia una plataforma general de gestión para actividades organizadas alrededor de turnos, profesionales, clientes o pacientes, servicios, recursos reservables, cobros, registros posteriores a la atención, automatizaciones y presencia pública.

La generalidad no significa ofrecer una interfaz vacía. Cada cuenta debe comenzar con terminología, servicios, formularios, módulos y automatizaciones acordes con su especialidad.

## Arquitectura de marcas

### TurnoGestor

Plataforma madre e identidad del núcleo: cuenta, autenticación, suscripción, seguridad, API, backoffice, módulos compartidos y configuración por vertical y especialidad.

### TurnoSalón

Primera vertical comercial por cercanía con lo ya construido: peluquerías, barberías, manicuría, estética, depilación, masajes y otras actividades de belleza y bienestar.

Debe aprovechar agenda, profesionales, clientes, reservas, ventas, caja, stock y sucursales existentes.

### TurnoConsulta

Vertical comercial confirmada para psicología, nutrición, kinesiología, medicina, odontología y otras prácticas profesionales. Su expansión funcional debe validarse progresivamente.

Requiere registros de atención, formularios configurables y mayores garantías de privacidad, permisos y auditoría. No se deben realizar promesas clínicas o regulatorias que la implementación no pueda demostrar.

### Barberos.Fashion / BarberOS

Queda como marca y dominio legado:

- no se realizan migraciones destructivas de identificadores internos sólo por cambio de marca;
- se preservan cuentas, rutas y contratos;
- funciona como entrada histórica, redirect o vertical secundaria para barbería;
- la referencia comercial principal para salón y barbería ya es TurnoSalón.

## Principios estratégicos

1. Un solo producto técnico; varias puertas comerciales.
2. Configuración por especialidad antes que bifurcaciones de código.
3. Presets útiles antes que sistemas vacíos.
4. Mobile-first para la operación cotidiana.
5. Divulgación progresiva en lugar de páginas y formularios interminables.
6. Componentes compartidos antes que interfaces locales.
7. Construcción vertical por demanda comprobada.
8. Compatibilidad antes que renombrados destructivos.
9. Una hipótesis comercial activa por etapa.
10. El soporte necesario por cuenta forma parte del costo del producto.

## Qué se comparte

Autenticación, seguridad, tenancy, cuentas, planes, sucursales, profesionales, personas atendidas, servicios, agenda, reservas, ventas, cobros, comunicaciones, archivos, registros configurables, reportes base, diseño, iconos, telemetría y atribución.

## Qué se configura

Marca, dominio, área, especialidad, terminología, servicios precargados, recursos sugeridos, módulos visibles, acciones rápidas, plantillas, automatizaciones, SEO y límites comerciales.

## Qué no se hará en esta etapa

- aplicaciones independientes por especialidad;
- backends o bases separadas por vertical;
- renombrado masivo inmediato de barberiaId;
- bloques especializados costosos sin demanda validada;
- plan gratuito permanente antes de conocer su costo;
- reescritura total de la interfaz antes de entregar mejoras;
- iconos propietarios para convenciones universales.

## Criterio de prioridad

Una capacidad obtiene prioridad cuando desbloquea ventas o activación, fue solicitada por usuarios reales, reduce soporte, se reutiliza, mejora un flujo frecuente, aumenta valor pago o elimina deuda bloqueante.
