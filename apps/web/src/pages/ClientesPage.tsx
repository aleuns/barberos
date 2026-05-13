import { ResourcePage } from '../components/ResourcePage';

export function ClientesPage() {
  return (
    <ResourcePage
      title="Clientes"
      endpoint="/clientes"
      fields={[
        { name: 'nombre', label: 'Nombre' },
        { name: 'apellido', label: 'Apellido' },
        { name: 'telefono', label: 'Teléfono' },
        { name: 'email', label: 'Email' },
      ]}
    />
  );
}
