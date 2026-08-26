# Tarea activa

ID: TG-7b9de7-1
Estado: DONE

## Objetivo

Buscar y reemplazar todas las apariciones del tagline viejo del dominio Turno Salon por el nuevo, sin tocar otras verticales.

## Prompt ejecutable

Contexto: repositorio monorepo 'barberia-manager-saas' con workspaces apps/* y packages/*. Identidad comercial confirmada: TurnoSalon.com es la vertical comercial para salón, peluquería, barbería, estética y belleza. El descriptor actual de esa vertical es 'Sistema online para salones, barberías y estética' y debe pasar a ser 'Sistema para salones, barberías y estética' (eliminar únicamente la palabra 'online').

Tarea: buscar en TODO el repositorio las apariciones del tagline y sus variantes de mayúsculas (por ejemplo 'Sistema Online para salones, barberías y estética') y reemplazarlas por 'Sistema para salones, barberías y estética'. Revisar apps/landing, apps/web, packages, docs/, README y cualquier metadato SEO/OG/título. Usar búsqueda case-insensitive del string completo.

Permitido: editar archivos fuente/texto/HTML/Markdown/JSON que contengan exactamente ese tagline; conservar el resto del texto, el formato y la estructura (HTML/JSX) intactos; mantener las mayúsculas del resto de la frase tal como estén.

Prohibido: modificar otras verticales (TurnoConsulta, TurnoGestor, Barberos.Fashion) o cualquier frase que no sea exactamente este tagline; reformular el tagline; alterar rutas, contratos, barberiaId, lógica de negocio o base de datos.

Validación: tras editar, ejecutar una búsqueda case-insensitive del string viejo y confirmar que devuelve 0 resultados; listar los archivos modificados con las líneas cambiadas.

## Criterios de aceptación

- Todas las apariciones case-insensitive del tagline viejo reemplazadas por el nuevo.
- Los archivos modificados conservan formato y estructura intactos.
- Ninguna otra vertical ni frase distinta fue modificada.
- Se reporta la lista de archivos modificados.
