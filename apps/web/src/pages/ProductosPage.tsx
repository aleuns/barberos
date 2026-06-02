import { FormEvent, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { useNotifications } from '../lib/notifications';
import { DataGrid, type DataGridColumn, type DataGridFilterDefinition, type DataGridRowAction, type DataGridSortState, type DataGridToolbarAction } from '../shared/components/DataGrid';
import { FieldMessage } from '../shared/components/FieldMessage';
import { FormSection } from '../shared/components/FormSection';
import { FormSteps } from '../shared/components/FormSteps';

type Provider = {
  id: string;
  nombre: string;
};

type Product = {
  id: string;
  nombre: string;
  marca?: string | null;
  categoria: string;
  tipoInventario: string;
  proveedorPrincipal?: Provider | null;
  precioCompra: number;
  precioVenta: number;
  stockActual: number;
  stockMinimo: number;
  stockMaximo?: number | null;
  permiteVenta: boolean;
  controlaStock: boolean;
  activo: boolean;
};

type ProductForm = {
  id?: string;
  nombre: string;
  marca: string;
  descripcion: string;
  categoria: string;
  tipoInventario: string;
  proveedorPrincipalId: string;
  codigoInterno: string;
  codigoBarras: string;
  unidadMedida: string;
  precioCompra: string;
  precioVenta: string;
  stockInicial: string;
  stockMinimo: string;
  stockMaximo: string;
  ubicacion: string;
  fechaVencimiento: string;
  activo: boolean;
  permiteVenta: boolean;
  controlaStock: boolean;
  esConsumoInterno: boolean;
  observaciones: string;
};

type ProductStepId = 'basic' | 'pricing' | 'stock' | 'extra';

type ProductFormErrors = Partial<Record<'nombre' | 'categoria' | 'precioCompra' | 'precioVenta' | 'stockInicial' | 'stockMinimo' | 'stockMaximo', string>>;

const emptyForm: ProductForm = {
  nombre: '',
  marca: '',
  descripcion: '',
  categoria: '',
  tipoInventario: 'RETAIL',
  proveedorPrincipalId: '',
  codigoInterno: '',
  codigoBarras: '',
  unidadMedida: 'UNIDAD',
  precioCompra: '0',
  precioVenta: '0',
  stockInicial: '0',
  stockMinimo: '0',
  stockMaximo: '',
  ubicacion: '',
  fechaVencimiento: '',
  activo: true,
  permiteVenta: true,
  controlaStock: true,
  esConsumoInterno: false,
  observaciones: '',
};

const productFormSteps: Array<{
  id: ProductStepId;
  label: string;
  shortLabel: string;
  title: string;
  description: string;
}> = [
  {
    id: 'basic',
    label: 'Basico',
    shortLabel: '1',
    title: 'Datos basicos',
    description: 'Identifica el producto para venderlo o controlar stock.',
  },
  {
    id: 'pricing',
    label: 'Precios',
    shortLabel: '2',
    title: 'Venta y precios',
    description: 'Defini si se vende al cliente y los valores de referencia.',
  },
  {
    id: 'stock',
    label: 'Stock',
    shortLabel: '3',
    title: 'Stock',
    description: 'Controla las unidades disponibles y los avisos de reposicion.',
  },
  {
    id: 'extra',
    label: 'Extra',
    shortLabel: '4',
    title: 'Informacion adicional',
    description: 'Completa datos operativos si los necesitas.',
  },
];

const suggestedCategories = ['Tinturas', 'Shampoo', 'Acondicionadores', 'Ceras', 'Tratamientos', 'Insumos', 'Herramientas'];

function currency(value: number) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(value);
}

function parseNonNegativeNumber(value: string) {
  if (!value.trim()) {
    return null;
  }

  const parsed = Number(value);
  if (Number.isNaN(parsed) || parsed < 0) {
    return null;
  }

  return parsed;
}

function validateProductForm(form: ProductForm): ProductFormErrors {
  const errors: ProductFormErrors = {};

  if (!form.nombre.trim()) {
    errors.nombre = 'Ingresa el nombre del producto.';
  }

  if (!form.categoria.trim()) {
    errors.categoria = 'Selecciona o escribi una categoria simple para ubicar el producto.';
  }

  if (parseNonNegativeNumber(form.precioVenta) === null) {
    errors.precioVenta = 'Ingresa un precio de venta valido.';
  }

  if (parseNonNegativeNumber(form.precioCompra) === null) {
    errors.precioCompra = 'Ingresa un costo de compra valido.';
  }

  if (parseNonNegativeNumber(form.stockInicial) === null) {
    errors.stockInicial = 'Ingresa una cantidad valida para el stock actual.';
  }

  if (parseNonNegativeNumber(form.stockMinimo) === null) {
    errors.stockMinimo = 'Ingresa una cantidad valida para el stock minimo.';
  }

  if (form.stockMaximo.trim() && parseNonNegativeNumber(form.stockMaximo) === null) {
    errors.stockMaximo = 'Ingresa una cantidad valida para el stock maximo.';
  }

  const parsedMin = parseNonNegativeNumber(form.stockMinimo);
  const parsedMax = parseNonNegativeNumber(form.stockMaximo);
  if (parsedMin !== null && parsedMax !== null && parsedMax < parsedMin) {
    errors.stockMaximo = 'El stock maximo no puede ser menor al minimo.';
  }

  return errors;
}

function getStepFieldKeys(stepId: ProductStepId): Array<keyof ProductFormErrors> {
  switch (stepId) {
    case 'basic':
      return ['nombre', 'categoria'];
    case 'pricing':
      return ['precioVenta', 'precioCompra'];
    case 'stock':
      return ['stockInicial', 'stockMinimo', 'stockMaximo'];
    case 'extra':
    default:
      return [];
  }
}

function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(() => (typeof window === 'undefined' ? false : window.innerWidth >= 1024));

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    function handleResize() {
      setIsDesktop(window.innerWidth >= 1024);
    }

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return isDesktop;
}

function FieldShell({
  label,
  htmlFor,
  helperText,
  errorText,
  required = false,
  className = '',
  children,
}: {
  label: string;
  htmlFor: string;
  helperText?: string;
  errorText?: string | null;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`space-y-2 ${className}`.trim()}>
      <label htmlFor={htmlFor} className="block text-sm text-stone-700">
        <span className="mb-2 block font-medium text-stone-800">{label}{required ? ' *' : ''}</span>
        {children}
      </label>
      {errorText ? <FieldMessage tone="error">{errorText}</FieldMessage> : helperText ? <FieldMessage>{helperText}</FieldMessage> : null}
    </div>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  placeholder,
  helperText,
  errorText,
  required = false,
  disabled = false,
  type = 'text',
  className = '',
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  helperText?: string;
  errorText?: string | null;
  required?: boolean;
  disabled?: boolean;
  type?: 'text' | 'date';
  className?: string;
}) {
  return (
    <FieldShell label={label} htmlFor={id} helperText={helperText} errorText={errorText} required={required} className={className}>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink placeholder:text-stone-400 disabled:cursor-not-allowed disabled:bg-stone-100"
      />
    </FieldShell>
  );
}

function SelectField({
  id,
  label,
  value,
  onChange,
  options,
  helperText,
  errorText,
  required = false,
  className = '',
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  helperText?: string;
  errorText?: string | null;
  required?: boolean;
  className?: string;
}) {
  return (
    <FieldShell label={label} htmlFor={id} helperText={helperText} errorText={errorText} required={required} className={className}>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </FieldShell>
  );
}

function CurrencyField({
  id,
  label,
  value,
  onChange,
  helperText,
  errorText,
  className = '',
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  helperText?: string;
  errorText?: string | null;
  className?: string;
}) {
  return (
    <FieldShell label={label} htmlFor={id} helperText={helperText} errorText={errorText} className={className}>
      <div className="flex items-center overflow-hidden rounded-2xl border border-stone-300 bg-white">
        <span className="border-r border-stone-200 bg-stone-50 px-4 py-3 text-sm font-semibold text-stone-600">$</span>
        <input
          id={id}
          type="number"
          min={0}
          step="0.01"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="w-full bg-transparent px-4 py-3 text-sm text-ink"
        />
      </div>
    </FieldShell>
  );
}

function NumberWithUnitField({
  id,
  label,
  value,
  onChange,
  unit,
  helperText,
  errorText,
  disabled = false,
  className = '',
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  unit: string;
  helperText?: string;
  errorText?: string | null;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <FieldShell label={label} htmlFor={id} helperText={helperText} errorText={errorText} className={className}>
      <div className="flex items-center overflow-hidden rounded-2xl border border-stone-300 bg-white">
        <input
          id={id}
          type="number"
          min={0}
          step="1"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          className="w-full bg-transparent px-4 py-3 text-sm text-ink disabled:cursor-not-allowed disabled:bg-stone-100"
        />
        <span className="border-l border-stone-200 bg-stone-50 px-4 py-3 text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">{unit}</span>
      </div>
    </FieldShell>
  );
}

function ToggleCard({
  checked,
  onChange,
  label,
  description,
  className = '',
}: {
  checked: boolean;
  onChange: (nextValue: boolean) => void;
  label: string;
  description: string;
  className?: string;
}) {
  return (
    <label className={`flex items-start gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-3 ${className}`.trim()}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 h-4 w-4 rounded border-stone-300 text-copper"
      />
      <span>
        <span className="block text-sm font-semibold text-ink">{label}</span>
        <span className="mt-1 block text-sm leading-5 text-stone-600">{description}</span>
      </span>
    </label>
  );
}

export function ProductosPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { pushToast } = useNotifications();
  const isDesktop = useIsDesktop();
  const [products, setProducts] = useState<Product[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [form, setForm] = useState<ProductForm>(emptyForm);
  const [filters, setFilters] = useState(() => ({
    search: searchParams.get('search') ?? '',
    tipoInventario: searchParams.get('tipoInventario') ?? '',
    proveedorId: searchParams.get('proveedorId') ?? '',
    stockBajo: searchParams.get('stockBajo') === 'true',
  }));
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<ProductFormErrors>({});
  const [productSort, setProductSort] = useState<DataGridSortState>({ columnId: 'nombre', direction: 'asc' });
  const [productPage, setProductPage] = useState(1);
  const [productPageSize, setProductPageSize] = useState(10);
  const [formVisible, setFormVisible] = useState(false);
  const [activeStep, setActiveStep] = useState<ProductStepId>('basic');

  function buildProductParams(nextFilters: typeof filters, options?: { productId?: string | null }) {
    const params = new URLSearchParams();
    if (nextFilters.search.trim()) {
      params.set('search', nextFilters.search.trim());
    }
    if (nextFilters.tipoInventario) {
      params.set('tipoInventario', nextFilters.tipoInventario);
    }
    if (nextFilters.proveedorId) {
      params.set('proveedorId', nextFilters.proveedorId);
    }
    if (nextFilters.stockBajo) {
      params.set('stockBajo', 'true');
    }
    if (options?.productId) {
      params.set('productoId', options.productId);
    }
    return params;
  }

  function updateFilters(updater: (current: typeof filters) => typeof filters) {
    setFilters((current) => {
      const next = updater(current);
      const productId = searchParams.get('productoId');
      setSearchParams(buildProductParams(next, { productId }), { replace: true });
      return next;
    });
  }

  function updateField<K extends keyof ProductForm>(field: K, value: ProductForm[K]) {
    setForm((current) => ({ ...current, [field]: value }));
    setFormErrors((current) => ({ ...current, [field]: undefined }));
  }

  function resetFormState(nextForm: ProductForm = emptyForm) {
    setForm(nextForm);
    setFormErrors({});
    setActiveStep('basic');
  }

  const lowStockCount = useMemo(
    () => products.filter((product) => product.controlaStock && product.stockActual <= product.stockMinimo).length,
    [products],
  );
  const sortedProducts = useMemo(() => {
    const sorted = [...products];
    sorted.sort((left, right) => {
      if (!productSort) {
        return 0;
      }
      const factor = productSort.direction === 'asc' ? 1 : -1;
      if (productSort.columnId === 'nombre') {
        return left.nombre.localeCompare(right.nombre) * factor;
      }
      if (productSort.columnId === 'stock') {
        return (left.stockActual - right.stockActual) * factor;
      }
      if (productSort.columnId === 'venta') {
        return (left.precioVenta - right.precioVenta) * factor;
      }
      return 0;
    });
    return sorted;
  }, [productSort, products]);
  const paginatedProducts = useMemo(() => {
    const startIndex = (productPage - 1) * productPageSize;
    return sortedProducts.slice(startIndex, startIndex + productPageSize);
  }, [productPage, productPageSize, sortedProducts]);
  const categoryOptions = useMemo(() => {
    const values = new Set<string>();
    suggestedCategories.forEach((category) => values.add(category));
    products.forEach((product) => {
      if (product.categoria.trim()) {
        values.add(product.categoria.trim());
      }
    });
    if (form.categoria.trim()) {
      values.add(form.categoria.trim());
    }

    return Array.from(values).sort((left, right) => left.localeCompare(right)).map((category) => ({ value: category, label: category }));
  }, [form.categoria, products]);
  const marginEstimate = useMemo(() => {
    const sale = parseNonNegativeNumber(form.precioVenta);
    const cost = parseNonNegativeNumber(form.precioCompra);
    if (sale === null || cost === null || sale <= 0) {
      return null;
    }

    const amount = sale - cost;
    const percent = (amount / sale) * 100;
    return { amount, percent };
  }, [form.precioCompra, form.precioVenta]);
  const productColumns = useMemo<DataGridColumn<Product>[]>(() => [
    {
      id: 'nombre',
      header: 'Producto',
      sortable: true,
      render: (product) => (
        <div>
          <div className="font-semibold text-ink">{product.nombre}</div>
          <div className="text-xs text-stone-500">{product.marca || 'Sin marca'} · {product.categoria}</div>
        </div>
      ),
    },
    { id: 'tipo', header: 'Tipo', render: (product) => product.tipoInventario, hiddenOnMobile: true, width: '160px' },
    { id: 'proveedor', header: 'Proveedor', render: (product) => product.proveedorPrincipal?.nombre || 'Sin proveedor', hiddenOnMobile: true },
    {
      id: 'stock',
      header: 'Stock',
      sortable: true,
      render: (product) => {
        const lowStock = product.controlaStock && product.stockActual <= product.stockMinimo;
        return <span className={`rounded-full px-3 py-1 text-xs font-semibold ${lowStock ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>{product.stockActual} / min {product.stockMinimo}</span>;
      },
      width: '170px',
    },
    { id: 'compra', header: 'Compra', align: 'right', render: (product) => currency(product.precioCompra), width: '130px', hiddenOnMobile: true },
    { id: 'venta', header: 'Venta', sortable: true, align: 'right', render: (product) => currency(product.precioVenta), width: '130px' },
  ], []);
  const productActions = useMemo<DataGridRowAction<Product>[]>(() => [
    { id: 'editar', label: 'Editar', onClick: (product) => { setFormVisible(true); editProduct(product); }, variant: 'primary' },
    {
      id: 'inventario',
      label: 'Inventario',
      onClick: (product) => navigate(`/app/inventario?${buildProductParams(filters, { productId: product.id }).toString()}`),
      variant: 'secondary',
    },
    { id: 'desactivar', label: 'Desactivar', onClick: (product) => void deactivateProduct(product.id), variant: 'danger' },
  ], [filters, navigate]);
  const productToolbarActions = useMemo<DataGridToolbarAction[]>(() => [
    {
      id: 'nuevo-producto',
      label: 'Nuevo producto',
      onClick: () => {
        resetFormState(emptyForm);
        setFormVisible(true);
      },
      variant: 'primary',
    },
  ], []);
  const productGridFilters = useMemo<DataGridFilterDefinition[]>(() => [
    {
      id: 'tipoInventario',
      label: 'Tipo',
      type: 'select',
      value: filters.tipoInventario,
      onChange: (value) => updateFilters((current) => ({ ...current, tipoInventario: String(value) })),
      options: [
        { value: '', label: 'Todos los tipos' },
        { value: 'RETAIL', label: 'Retail' },
        { value: 'CONSUMO_INTERNO', label: 'Consumo interno' },
        { value: 'HERRAMIENTA_EQUIPO', label: 'Herramienta / equipo' },
        { value: 'SUMINISTRO', label: 'Suministro' },
      ],
    },
    {
      id: 'proveedorId',
      label: 'Proveedor',
      type: 'select',
      value: filters.proveedorId,
      onChange: (value) => updateFilters((current) => ({ ...current, proveedorId: String(value) })),
      options: [
        { value: '', label: 'Todos los proveedores' },
        ...providers.map((provider) => ({ value: provider.id, label: provider.nombre })),
      ],
    },
    {
      id: 'stockBajo',
      label: 'Solo stock bajo',
      type: 'boolean',
      value: filters.stockBajo,
      onChange: (value) => updateFilters((current) => ({ ...current, stockBajo: Boolean(value) })),
    },
  ], [filters.proveedorId, filters.stockBajo, filters.tipoInventario, providers]);

  async function load() {
    setLoading(true);
    try {
      setError(null);
      const [productsRes, providersRes] = await Promise.all([
        api.get('/productos', {
          params: {
            search: filters.search || undefined,
            tipoInventario: filters.tipoInventario || undefined,
            proveedorId: filters.proveedorId || undefined,
            stockBajo: filters.stockBajo || undefined,
          },
        }),
        api.get('/proveedores'),
      ]);

      setProducts(productsRes.data);
      setProviders(providersRes.data);
    } catch (loadError) {
      setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar los productos.' }));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [filters.search, filters.tipoInventario, filters.proveedorId, filters.stockBajo]);

  useEffect(() => {
    setProductPage(1);
  }, [filters.proveedorId, filters.search, filters.stockBajo, filters.tipoInventario, productPageSize]);

  function editProduct(product: Product) {
    resetFormState({
      id: product.id,
      nombre: product.nombre,
      marca: product.marca || '',
      descripcion: '',
      categoria: product.categoria,
      tipoInventario: product.tipoInventario,
      proveedorPrincipalId: product.proveedorPrincipal?.id || '',
      codigoInterno: '',
      codigoBarras: '',
      unidadMedida: 'UNIDAD',
      precioCompra: String(product.precioCompra),
      precioVenta: String(product.precioVenta),
      stockInicial: '0',
      stockMinimo: String(product.stockMinimo),
      stockMaximo: product.stockMaximo ? String(product.stockMaximo) : '',
      ubicacion: '',
      fechaVencimiento: '',
      activo: product.activo,
      permiteVenta: product.permiteVenta,
      controlaStock: product.controlaStock,
      esConsumoInterno: product.tipoInventario === 'CONSUMO_INTERNO',
      observaciones: '',
    });
  }

  function closeForm() {
    resetFormState(emptyForm);
    setFormVisible(false);
    setSearchParams(buildProductParams(filters), { replace: true });
  }

  function validateStep(stepId: ProductStepId) {
    const errors = validateProductForm(form);
    const stepFields = new Set(getStepFieldKeys(stepId));
    const stepErrors = Object.fromEntries(Object.entries(errors).filter(([key]) => stepFields.has(key as keyof ProductFormErrors))) as ProductFormErrors;

    if (Object.keys(stepErrors).length > 0) {
      setFormErrors((current) => ({ ...current, ...stepErrors }));
      return false;
    }

    return true;
  }

  function goToNextStep() {
    if (!validateStep(activeStep)) {
      return;
    }

    const currentIndex = productFormSteps.findIndex((step) => step.id === activeStep);
    const nextStep = productFormSteps[currentIndex + 1];
    if (nextStep) {
      setActiveStep(nextStep.id);
    }
  }

  function goToPreviousStep() {
    const currentIndex = productFormSteps.findIndex((step) => step.id === activeStep);
    const previousStep = productFormSteps[currentIndex - 1];
    if (previousStep) {
      setActiveStep(previousStep.id);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    const nextErrors = validateProductForm(form);
    if (Object.keys(nextErrors).length > 0) {
      setFormErrors(nextErrors);
      const firstInvalidStep = productFormSteps.find((step) => getStepFieldKeys(step.id).some((field) => nextErrors[field]));
      if (firstInvalidStep) {
        setActiveStep(firstInvalidStep.id);
      }
      return;
    }

    setSubmitting(true);

    const payload = {
      nombre: form.nombre,
      marca: form.marca || null,
      descripcion: form.descripcion || null,
      categoria: form.categoria,
      tipoInventario: form.tipoInventario,
      proveedorPrincipalId: form.proveedorPrincipalId || null,
      codigoInterno: form.codigoInterno || null,
      codigoBarras: form.codigoBarras || null,
      unidadMedida: form.unidadMedida,
      precioCompra: Number(form.precioCompra || 0),
      precioVenta: Number(form.precioVenta || 0),
      stockInicial: Number(form.stockInicial || 0),
      stockMinimo: Number(form.stockMinimo || 0),
      stockMaximo: form.stockMaximo ? Number(form.stockMaximo) : null,
      ubicacion: form.ubicacion || null,
      fechaVencimiento: form.fechaVencimiento || null,
      activo: form.activo,
      permiteVenta: form.permiteVenta,
      controlaStock: form.controlaStock,
      esConsumoInterno: form.esConsumoInterno,
      observaciones: form.observaciones || null,
    };

    try {
      if (form.id) {
        await api.patch(`/productos/${form.id}`, payload);
      } else {
        await api.post('/productos', payload);
      }

      pushToast({
        severity: 'success',
        title: form.id ? 'Producto actualizado' : 'Producto creado',
        message: `${form.nombre} quedo guardado en productos.`,
      });
      closeForm();
      await load();
    } catch (submitError) {
      const message = humanizeApiError(submitError, { fallback: 'No pudimos guardar el producto. Revisa los datos e intenta nuevamente.' });
      pushToast({ severity: 'error', title: 'No se pudo guardar el producto', message });
    } finally {
      setSubmitting(false);
    }
  }

  async function deactivateProduct(id: string) {
    try {
      setError(null);
      await api.delete(`/productos/${id}`);
      if (form.id === id) {
        closeForm();
      }
      await load();
    } catch (deleteError) {
      setError(humanizeApiError(deleteError, { fallback: 'No pudimos desactivar el producto.' }));
    }
  }

  useEffect(() => {
    const productId = searchParams.get('productoId');
    if (!productId) {
      return;
    }

    const matched = products.find((product) => product.id === productId);
    if (matched) {
      editProduct(matched);
      setFormVisible(true);
    }
  }, [products, searchParams]);

  const basicSection = (
    <FormSection title="Datos basicos" description="Identifica el producto para venderlo o controlar stock.">
      <div className="grid gap-4 lg:grid-cols-2">
        <TextField
          id="product-name"
          label="Nombre"
          value={form.nombre}
          onChange={(value) => updateField('nombre', value)}
          placeholder="Ej: Shampoo hidratante 500ml"
          helperText="Es el nombre con el que lo vas a encontrar al vender o reponer."
          errorText={formErrors.nombre}
          required
          className="lg:col-span-2"
        />
        <TextField
          id="product-brand"
          label="Marca"
          value={form.marca}
          onChange={(value) => updateField('marca', value)}
          placeholder="Ej: L'Oreal, Wella, Wahl"
          helperText="Opcional. Ayuda a diferenciar variantes parecidas."
        />
        <SelectField
          id="product-provider"
          label="Proveedor principal"
          value={form.proveedorPrincipalId}
          onChange={(value) => updateField('proveedorPrincipalId', value)}
          options={[
            { value: '', label: 'Selecciona proveedor' },
            ...providers.map((provider) => ({ value: provider.id, label: provider.nombre })),
          ]}
          helperText="Opcional. Util para compras y reposicion rapida."
        />
        <FieldShell
          label="Categoria"
          htmlFor="product-category"
          helperText="Usa categorias simples como Tinturas, Shampoo, Ceras o Insumos."
          errorText={formErrors.categoria}
          required
          className="lg:col-span-2"
        >
          <div className="flex min-w-0 items-stretch gap-2">
            <input
              id="product-category"
              list="product-categories"
              value={form.categoria}
              onChange={(event) => updateField('categoria', event.target.value)}
              placeholder="Selecciona categoria"
              className="min-w-0 flex-1 rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink"
            />
            <button
              type="button"
              disabled
              className="shrink-0 rounded-2xl border border-copper/20 bg-copper/10 px-3 py-3 text-sm font-semibold text-copper/60"
            >
              + Nuevo
            </button>
          </div>
          <datalist id="product-categories">
            {categoryOptions.map((option) => <option key={option.value} value={option.value} />)}
          </datalist>
        </FieldShell>
        <div className="lg:col-span-2">
          <FieldMessage>Visualmente queda listo para ProductCategory, pero en este slice sigue guardando texto simple.</FieldMessage>
        </div>
        <SelectField
          id="product-type"
          label="Tipo de producto"
          value={form.tipoInventario}
          onChange={(value) => updateField('tipoInventario', value)}
          options={[
            { value: 'RETAIL', label: 'Retail' },
            { value: 'CONSUMO_INTERNO', label: 'Consumo interno' },
            { value: 'HERRAMIENTA_EQUIPO', label: 'Herramienta / equipo' },
            { value: 'SUMINISTRO', label: 'Suministro' },
          ]}
          helperText="Define como se organiza dentro del inventario actual."
        />
        <TextField
          id="product-unit"
          label="Unidad"
          value={form.unidadMedida}
          onChange={(value) => updateField('unidadMedida', value)}
          placeholder="Ej: unidad, ml, gr"
          helperText="Se usa para interpretar cantidades y reposicion."
        />
      </div>
    </FormSection>
  );

  const pricingSection = (
    <FormSection title="Venta y precios" description="Defini si se vende al cliente y los valores de referencia.">
      <div className="space-y-4">
        <ToggleCard
          checked={form.permiteVenta}
          onChange={(checked) => updateField('permiteVenta', checked)}
          label="Permite venta al cliente"
          description="Activa esta opcion si el producto se ofrece en mostrador o dentro de una venta."
        />
        <div className="grid gap-4 lg:grid-cols-2">
          <CurrencyField
            id="product-sale-price"
            label="Precio de venta"
            value={form.precioVenta}
            onChange={(value) => updateField('precioVenta', value)}
            helperText="Precio al que vendes este producto."
            errorText={formErrors.precioVenta}
          />
          <CurrencyField
            id="product-cost-price"
            label="Costo de compra"
            value={form.precioCompra}
            onChange={(value) => updateField('precioCompra', value)}
            helperText="Costo aproximado para calcular margen o controlar compras."
            errorText={formErrors.precioCompra}
          />
        </div>
        {marginEstimate ? (
          <div className="rounded-2xl border border-copper/20 bg-copper/10 px-4 py-3">
            <p className="text-xs uppercase tracking-[0.16em] text-copper">Margen estimado</p>
            <p className="mt-2 text-lg font-semibold text-ink">{currency(marginEstimate.amount)} · {marginEstimate.percent.toFixed(0)}%</p>
            <FieldMessage className="mt-1">Solo informativo. No cambia ninguna regla del backend.</FieldMessage>
          </div>
        ) : null}
      </div>
    </FormSection>
  );

  const stockSection = (
    <FormSection title="Stock" description="Controla las unidades disponibles y los avisos de reposicion.">
      <div className="space-y-4">
        <ToggleCard
          checked={form.controlaStock}
          onChange={(checked) => updateField('controlaStock', checked)}
          label="Controla stock"
          description={form.controlaStock ? 'Este producto participa del inventario y de sus alertas.' : 'Este producto no descuenta inventario.'}
        />
        <div className="grid gap-4 lg:grid-cols-3">
          <NumberWithUnitField
            id="product-stock-current"
            label="Stock actual"
            value={form.stockInicial}
            onChange={(value) => updateField('stockInicial', value)}
            unit="unidades"
            helperText={form.id ? 'El stock actual se ajusta desde inventario. Aca solo se muestra como referencia inicial.' : 'Cantidad disponible hoy.'}
            errorText={formErrors.stockInicial}
            disabled={!form.controlaStock || Boolean(form.id)}
          />
          <NumberWithUnitField
            id="product-stock-min"
            label="Stock minimo"
            value={form.stockMinimo}
            onChange={(value) => updateField('stockMinimo', value)}
            unit="unidades"
            helperText="Te avisamos cuando el stock llegue a este valor."
            errorText={formErrors.stockMinimo}
            disabled={!form.controlaStock}
          />
          <NumberWithUnitField
            id="product-stock-max"
            label="Stock maximo"
            value={form.stockMaximo}
            onChange={(value) => updateField('stockMaximo', value)}
            unit="unidades"
            helperText="Opcional. Util para planificar compras."
            errorText={formErrors.stockMaximo}
            disabled={!form.controlaStock}
          />
        </div>
        {!form.controlaStock ? <FieldMessage tone="warning">Este producto no descuenta inventario.</FieldMessage> : null}
      </div>
    </FormSection>
  );

  const extraSection = (
    <FormSection title="Informacion adicional" description="Completa datos operativos si los necesitas.">
      <div className="grid gap-4 lg:grid-cols-2">
        <TextField
          id="product-location"
          label="Ubicacion"
          value={form.ubicacion}
          onChange={(value) => updateField('ubicacion', value)}
          placeholder="Ej: vitrina, deposito, estante 2"
          helperText="Opcional. Sirve para encontrarlo mas rapido en el local."
        />
        <TextField
          id="product-expiration"
          label="Vencimiento"
          value={form.fechaVencimiento}
          onChange={(value) => updateField('fechaVencimiento', value)}
          helperText="Opcional. Util si necesitas una referencia operativa."
          type="date"
        />
        <ToggleCard
          checked={form.esConsumoInterno}
          onChange={(checked) => updateField('esConsumoInterno', checked)}
          label="Es consumo interno"
          description="Se usa dentro del local y no se vende al cliente."
        />
        <ToggleCard
          checked={form.activo}
          onChange={(checked) => updateField('activo', checked)}
          label="Activo"
          description="El producto aparece disponible en el sistema."
        />
        <div className="lg:col-span-2 space-y-2">
          <label htmlFor="product-notes" className="block text-sm text-stone-700">
            <span className="mb-2 block font-medium text-stone-800">Observaciones</span>
            <textarea
              id="product-notes"
              value={form.observaciones}
              onChange={(event) => updateField('observaciones', event.target.value)}
              placeholder="Notas internas sobre presentacion, uso o reposicion."
              className="min-h-28 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink placeholder:text-stone-400"
            />
          </label>
          <FieldMessage>Usalo para dejar referencias utiles al equipo sin tocar precios ni stock.</FieldMessage>
        </div>
      </div>
    </FormSection>
  );

  const visibleSections = productFormSteps.filter((step) => isDesktop || step.id === activeStep).map((step) => {
    if (step.id === 'basic') {
      return <div key={step.id}>{basicSection}</div>;
    }
    if (step.id === 'pricing') {
      return <div key={step.id}>{pricingSection}</div>;
    }
    if (step.id === 'stock') {
      return <div key={step.id}>{stockSection}</div>;
    }
    return <div key={step.id}>{extraSection}</div>;
  });

  const isLastStep = activeStep === 'extra';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Inventario</p>
          <h1 className="font-display text-4xl text-ink">Productos</h1>
          <p className="mt-2 text-sm text-stone-600">{products.length} productos activos · {lowStockCount} con stock bajo en el inventario operativo</p>
        </div>
      </div>

      {error ? <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}

      {formVisible ? (
        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-copper">Formulario de producto</p>
              <h2 className="mt-2 font-display text-3xl text-ink">{form.id ? 'Editar producto' : 'Nuevo producto'}</h2>
              <p className="mt-2 text-sm leading-6 text-stone-600">
                {isDesktop
                  ? 'Organizamos la carga por bloques para que precios, stock y opciones se entiendan mejor.'
                  : `${productFormSteps.find((step) => step.id === activeStep)?.description}`}
              </p>
            </div>
            <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={closeForm}>
              Volver a productos
            </button>
          </div>

          <div className="lg:hidden">
            <FormSteps
              steps={productFormSteps.map((step) => ({ id: step.id, label: step.label, shortLabel: step.shortLabel }))}
              currentStep={activeStep}
              onSelectStep={(stepId) => setActiveStep(stepId as ProductStepId)}
            />
          </div>

          <div className="space-y-4">{visibleSections}</div>

          <div className="flex flex-col gap-3 border-t border-stone-200 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-2">
              {!isDesktop && activeStep !== 'basic' ? (
                <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={goToPreviousStep}>
                  Atras
                </button>
              ) : null}
              <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={closeForm}>
                Cancelar
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {!isDesktop && !isLastStep ? (
                <button type="button" className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white" onClick={goToNextStep}>
                  Siguiente
                </button>
              ) : null}
              {(isDesktop || isLastStep) ? (
                <button className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60" disabled={submitting}>
                  {form.id ? 'Guardar cambios' : 'Crear producto'}
                </button>
              ) : null}
            </div>
          </div>
        </form>
      ) : (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-display text-2xl text-ink">Padron de productos</h2>
              <p className="mt-1 text-sm text-stone-500">El stock y los movimientos operativos viven ahora en la vista de inventario.</p>
            </div>
            {loading ? <span className="text-sm text-stone-500">Cargando...</span> : null}
          </div>
          <DataGrid
            rows={paginatedProducts}
            columns={productColumns}
            getRowId={(product) => product.id}
            loading={loading}
            emptyTitle="No hay productos para mostrar."
            emptyDescription="Proba registrando productos o cambiando los filtros actuales."
            noResultsTitle="No encontramos productos con esos filtros."
            noResultsDescription="Proba ajustando la busqueda, el tipo o el proveedor seleccionado."
            searchValue={filters.search}
            searchPlaceholder="Buscar por nombre, marca o categoria"
            onSearchChange={(value) => updateFilters((current) => ({ ...current, search: value }))}
            filters={productGridFilters}
            toolbarActions={productToolbarActions}
            rowActions={productActions}
            sort={productSort}
            onSortChange={setProductSort}
            pagination={{
              page: productPage,
              pageSize: productPageSize,
              total: sortedProducts.length,
              pageSizeOptions: [10, 25, 50],
              onPageChange: setProductPage,
              onPageSizeChange: setProductPageSize,
            }}
            hasActiveFilters={Boolean(filters.search.trim()) || Boolean(filters.tipoInventario) || Boolean(filters.proveedorId) || filters.stockBajo}
            mobileCardTitle={(product) => product.nombre}
            mobileCardDescription={(product) => `${product.tipoInventario} · ${currency(product.precioVenta)}`}
          />
        </div>
      )}
    </div>
  );
}
