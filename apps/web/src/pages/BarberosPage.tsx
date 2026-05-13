import { ResourcePage } from '../components/ResourcePage';

export function BarberosPage() {
  return (
    <ResourcePage
      title="Barberos"
      endpoint="/barberos"
      fields={[
        { name: 'nombre', label: 'Nombre' },
        { name: 'apellido', label: 'Apellido' },
        { name: 'telefono', label: 'Teléfono' },
        { name: 'email', label: 'Email' },
        { name: 'porcentajeComision', label: 'Comisión', type: 'number' },
      ]}
    />
  );
}
