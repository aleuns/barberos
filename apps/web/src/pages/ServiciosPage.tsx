import { ResourcePage } from '../components/ResourcePage';

export function ServiciosPage() {
  return (
    <ResourcePage
      title="Servicios"
      endpoint="/servicios"
      turnosCreatedEntityQueryKey="createdServiceId"
      fields={[
        { name: 'nombre', label: 'Nombre' },
        { name: 'categoria', label: 'Categoría' },
        { name: 'duracionMinutos', label: 'Duración', type: 'number' },
        { name: 'precio', label: 'Precio', type: 'number' },
      ]}
    />
  );
}
