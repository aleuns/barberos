import { ResourcePage } from '../components/ResourcePage';

export function ProductosPage() {
  return (
    <ResourcePage
      title="Productos"
      endpoint="/productos"
      fields={[
        { name: 'nombre', label: 'Nombre' },
        { name: 'categoria', label: 'Categoría' },
        { name: 'precioVenta', label: 'Precio venta', type: 'number' },
        { name: 'costo', label: 'Costo', type: 'number' },
        { name: 'stockActual', label: 'Stock', type: 'number' },
        { name: 'stockMinimo', label: 'Stock mínimo', type: 'number' },
      ]}
    />
  );
}
