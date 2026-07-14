import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { SpecialtyAreaForm } from '../features/system-specialties/SpecialtyAreaForm';
import { SpecialtyAreasTable } from '../features/system-specialties/SpecialtyAreasTable';
import { SpecialtyForm } from '../features/system-specialties/SpecialtyForm';
import { SpecialtiesTable } from '../features/system-specialties/SpecialtiesTable';
import type { SpecialtyAreaFormValues, SpecialtyAreaItem, SpecialtyFaqItem, SpecialtyFilters, SpecialtyFormValues, SpecialtyItem } from '../features/system-specialties/types';
import { SystemPageHeader, SystemSectionNav } from './SystemShared';

type AreaEditorState =
  | { mode: 'create'; item: null }
  | { mode: 'edit'; item: SpecialtyAreaItem };

type SpecialtyEditorState =
  | { mode: 'create'; item: null }
  | { mode: 'edit'; item: SpecialtyItem }
  | { mode: 'duplicate'; item: SpecialtyItem };

function createAreaFormValues(item?: SpecialtyAreaItem | null): SpecialtyAreaFormValues {
  return {
    name: item?.name ?? '',
    slug: item?.slug ?? '',
    description: item?.description ?? '',
    status: item?.status ?? 'ACTIVE',
    displayOrder: item ? String(item.displayOrder) : '0',
  };
}

function asStringList(value: unknown) {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

function parseFaq(value: unknown): SpecialtyFaqItem[] {
  if (!Array.isArray(value)) {
    return [{ question: '', answer: '', order: '1' }];
  }

  const rows = value
    .map((entry) => {
      if (!entry || typeof entry !== 'object') {
        return null;
      }

      const record = entry as Record<string, unknown>;
      return {
        question: typeof record.question === 'string' ? record.question : '',
        answer: typeof record.answer === 'string' ? record.answer : '',
        order: typeof record.order === 'number' ? String(record.order) : typeof record.order === 'string' ? record.order : '',
      };
    })
    .filter((entry): entry is SpecialtyFaqItem => entry !== null);

  return rows.length > 0 ? rows : [{ question: '', answer: '', order: '1' }];
}

function createSpecialtyFormValues(item?: SpecialtyItem | null): SpecialtyFormValues {
  return {
    areaId: item?.area.id ?? '',
    name: item?.name ?? '',
    pluralName: item?.pluralName ?? '',
    slug: item?.slug ?? '',
    aliases: asStringList(item?.aliasesJson).join(', '),
    status: item?.status ?? 'ACTIVE',
    displayOrder: item ? String(item.displayOrder) : '0',
    seoTitle: item?.seoTitle ?? '',
    seoDescription: item?.seoDescription ?? '',
    canonicalPath: item?.canonicalPath ?? '',
    sitemapPriority: item?.sitemapPriority == null ? '' : String(item.sitemapPriority),
    sitemapChangefreq: item?.sitemapChangefreq ?? '',
    heroTitle: item?.heroTitle ?? '',
    heroSubtitle: item?.heroSubtitle ?? '',
    positioning: item?.positioning ?? '',
    painPoints: asStringList(item?.painPointsJson).join('\n'),
    adaptedFeatures: asStringList(item?.adaptedFeaturesJson).join('\n'),
    exampleServices: asStringList(item?.exampleServicesJson).join('\n'),
    serviceCategories: asStringList(item?.serviceCategoriesJson).join('\n'),
    faqItems: parseFaq(item?.faqJson),
    recommendedPlan: item?.recommendedPlan ?? 'PROFESSIONAL',
    benefitCode: item?.benefitCode ?? 'LANDING30',
    campaignCode: item?.campaignCode ?? '',
    primaryCtaLabel: item?.primaryCtaLabel ?? '',
    secondaryCtaLabel: item?.secondaryCtaLabel ?? '',
  };
}

function parseDisplayOrder(value: string) {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : 0;
}

function parseOptionalNumber(value: string) {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseLineList(value: string) {
  return value.split('\n').map((entry) => entry.trim()).filter(Boolean);
}

function parseAliases(value: string) {
  return value.split(',').map((entry) => entry.trim()).filter(Boolean);
}

function buildSpecialtyPayload(values: SpecialtyFormValues) {
  return {
    areaId: values.areaId,
    name: values.name.trim(),
    pluralName: values.pluralName.trim() || null,
    slug: values.slug.trim(),
    aliasesJson: parseAliases(values.aliases),
    status: values.status,
    displayOrder: parseDisplayOrder(values.displayOrder),
    seoTitle: values.seoTitle.trim() || null,
    seoDescription: values.seoDescription.trim() || null,
    canonicalPath: values.canonicalPath.trim() || null,
    sitemapPriority: parseOptionalNumber(values.sitemapPriority),
    sitemapChangefreq: values.sitemapChangefreq.trim() || null,
    heroTitle: values.heroTitle.trim() || null,
    heroSubtitle: values.heroSubtitle.trim() || null,
    positioning: values.positioning.trim() || null,
    painPointsJson: parseLineList(values.painPoints),
    adaptedFeaturesJson: parseLineList(values.adaptedFeatures),
    exampleServicesJson: parseLineList(values.exampleServices),
    serviceCategoriesJson: parseLineList(values.serviceCategories),
    faqJson: values.faqItems
      .map((item) => ({
        question: item.question.trim(),
        answer: item.answer.trim(),
        order: parseDisplayOrder(item.order),
      }))
      .filter((item) => item.question && item.answer),
    recommendedPlan: values.recommendedPlan,
    benefitCode: values.benefitCode.trim() || null,
    campaignCode: values.campaignCode.trim() || null,
    primaryCtaLabel: values.primaryCtaLabel.trim() || null,
    secondaryCtaLabel: values.secondaryCtaLabel.trim() || null,
  };
}

export function SystemSpecialtiesPage() {
  const [areas, setAreas] = useState<SpecialtyAreaItem[]>([]);
  const [specialties, setSpecialties] = useState<SpecialtyItem[]>([]);
  const [filters, setFilters] = useState<SpecialtyFilters>({ areaId: '', status: '', search: '', incompleteOnly: false });
  const [loadingAreas, setLoadingAreas] = useState(true);
  const [loadingSpecialties, setLoadingSpecialties] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [areaEditor, setAreaEditor] = useState<AreaEditorState | null>(null);
  const [areaForm, setAreaForm] = useState<SpecialtyAreaFormValues>(createAreaFormValues());
  const [areaErrors, setAreaErrors] = useState<Partial<Record<keyof SpecialtyAreaFormValues, string>>>({});
  const [savingArea, setSavingArea] = useState(false);
  const [specialtyEditor, setSpecialtyEditor] = useState<SpecialtyEditorState | null>(null);
  const [specialtyForm, setSpecialtyForm] = useState<SpecialtyFormValues>(createSpecialtyFormValues());
  const [specialtyErrors, setSpecialtyErrors] = useState<Partial<Record<keyof SpecialtyFormValues, string>>>({});
  const [savingSpecialty, setSavingSpecialty] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);

  const previewItem = useMemo(() => specialties.find((item) => item.id === previewId) ?? null, [previewId, specialties]);

  async function loadAreas() {
    setLoadingAreas(true);
    try {
      const { data } = await api.get<{ items: SpecialtyAreaItem[] }>('/system/specialty-areas');
      setAreas(data.items);
    } catch (error) {
      setLoadError(humanizeApiError(error, { fallback: 'No pudimos cargar las áreas.' }));
    } finally {
      setLoadingAreas(false);
    }
  }

  async function loadSpecialties(currentFilters: SpecialtyFilters) {
    setLoadingSpecialties(true);
    try {
      const { data } = await api.get<{ items: SpecialtyItem[] }>('/system/specialties', {
        params: {
          areaId: currentFilters.areaId || undefined,
          status: currentFilters.status || undefined,
          search: currentFilters.search || undefined,
          incomplete: currentFilters.incompleteOnly || undefined,
        },
      });
      setSpecialties(data.items);
    } catch (error) {
      setLoadError(humanizeApiError(error, { fallback: 'No pudimos cargar las especialidades.' }));
    } finally {
      setLoadingSpecialties(false);
    }
  }

  useEffect(() => {
    void loadAreas();
  }, []);

  useEffect(() => {
    void loadSpecialties(filters);
  }, [filters]);

  function validateArea(values: SpecialtyAreaFormValues) {
    const nextErrors: Partial<Record<keyof SpecialtyAreaFormValues, string>> = {};
    if (!values.name.trim()) nextErrors.name = 'El nombre es obligatorio.';
    if (!values.slug.trim()) nextErrors.slug = 'El slug es obligatorio.';
    return nextErrors;
  }

  function validateSpecialty(values: SpecialtyFormValues) {
    const nextErrors: Partial<Record<keyof SpecialtyFormValues, string>> = {};
    if (!values.areaId) nextErrors.areaId = 'El área es obligatoria.';
    if (!values.name.trim()) nextErrors.name = 'El nombre es obligatorio.';
    if (!values.slug.trim()) nextErrors.slug = 'El slug es obligatorio.';
    return nextErrors;
  }

  function openAreaCreate() {
    setAreaEditor({ mode: 'create', item: null });
    setAreaForm(createAreaFormValues());
    setAreaErrors({});
  }

  function openAreaEdit(item: SpecialtyAreaItem) {
    setAreaEditor({ mode: 'edit', item });
    setAreaForm(createAreaFormValues(item));
    setAreaErrors({});
  }

  async function saveArea() {
    const nextErrors = validateArea(areaForm);
    setAreaErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !areaEditor) {
      return;
    }

    try {
      setSavingArea(true);
      setStatusMessage(null);
      if (areaEditor.mode === 'create') {
        await api.post('/system/specialty-areas', {
          name: areaForm.name.trim(),
          slug: areaForm.slug.trim(),
          description: areaForm.description.trim() || null,
          status: areaForm.status,
          displayOrder: parseDisplayOrder(areaForm.displayOrder),
        });
      } else {
        await api.patch(`/system/specialty-areas/${areaEditor.item.id}`, {
          name: areaForm.name.trim(),
          slug: areaForm.slug.trim(),
          description: areaForm.description.trim() || null,
          status: areaForm.status,
          displayOrder: parseDisplayOrder(areaForm.displayOrder),
        });
      }
      setStatusMessage(areaEditor.mode === 'create' ? 'Área creada.' : 'Área actualizada.');
      setAreaEditor(null);
      await loadAreas();
    } catch (error) {
      setStatusMessage(humanizeApiError(error, { fallback: 'No pudimos guardar el área.' }));
    } finally {
      setSavingArea(false);
    }
  }

  async function toggleAreaStatus(item: SpecialtyAreaItem) {
    try {
      setStatusMessage(null);
      await api.patch(`/system/specialty-areas/${item.id}`, {
        status: item.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
      });
      await loadAreas();
      setStatusMessage(`Área ${item.status === 'ACTIVE' ? 'desactivada' : 'activada'}.`);
    } catch (error) {
      setStatusMessage(humanizeApiError(error, { fallback: 'No pudimos actualizar el estado del área.' }));
    }
  }

  function openSpecialtyCreate() {
    setSpecialtyEditor({ mode: 'create', item: null });
    setSpecialtyForm(createSpecialtyFormValues());
    setSpecialtyErrors({});
  }

  function openSpecialtyEdit(item: SpecialtyItem) {
    setSpecialtyEditor({ mode: 'edit', item });
    setSpecialtyForm(createSpecialtyFormValues(item));
    setSpecialtyErrors({});
  }

  function openSpecialtyDuplicate(item: SpecialtyItem) {
    setSpecialtyEditor({ mode: 'duplicate', item });
    setSpecialtyForm({
      ...createSpecialtyFormValues(item),
      slug: `${item.slug}-copia`,
      name: `${item.name} copia`,
    });
    setSpecialtyErrors({});
  }

  async function saveSpecialty() {
    const nextErrors = validateSpecialty(specialtyForm);
    setSpecialtyErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !specialtyEditor) {
      return;
    }

    try {
      setSavingSpecialty(true);
      setStatusMessage(null);
      const payload = buildSpecialtyPayload(specialtyForm);

      if (specialtyEditor.mode === 'edit') {
        await api.patch(`/system/specialties/${specialtyEditor.item.id}`, payload);
      } else {
        await api.post('/system/specialties', payload);
      }

      setStatusMessage(specialtyEditor.mode === 'edit' ? 'Especialidad actualizada.' : 'Especialidad guardada.');
      setSpecialtyEditor(null);
      await loadSpecialties(filters);
      await loadAreas();
    } catch (error) {
      setStatusMessage(humanizeApiError(error, { fallback: 'No pudimos guardar la especialidad.' }));
    } finally {
      setSavingSpecialty(false);
    }
  }

  async function toggleSpecialtyStatus(item: SpecialtyItem) {
    try {
      setStatusMessage(null);
      await api.patch(`/system/specialties/${item.id}`, {
        areaId: item.area.id,
        status: item.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
      });
      await loadSpecialties(filters);
      setStatusMessage(`Especialidad ${item.status === 'ACTIVE' ? 'desactivada' : 'activada'}.`);
    } catch (error) {
      setStatusMessage(humanizeApiError(error, { fallback: 'No pudimos actualizar el estado de la especialidad.' }));
    }
  }

  async function copyFutureUrl(item: SpecialtyItem) {
    const path = item.canonicalPath ?? `/especialidades/${item.slug}`;
    try {
      await navigator.clipboard.writeText(path);
      setStatusMessage(`URL de especialidad copiada: ${path}`);
    } catch {
      setStatusMessage(`No pudimos copiar la URL de especialidad. Usá manualmente ${path}.`);
    }
  }

  return (
    <div className="grid gap-6">
      <SystemPageHeader title="Especialidades" description="ABM Superadmin de áreas y especialidades para preparar landings SEO/comerciales personalizadas, sin tocar todavía la landing pública." />
      <SystemSectionNav section="configuration" />

      <section className="rounded-[2rem] border border-stone-200 bg-white p-5 shadow-sm">
        <div className="grid gap-2">
          <p className="text-sm font-semibold text-ink">Modelo de dos niveles</p>
          <p className="text-sm text-stone-600">Área = agrupador comercial y filtro. Especialidad = futura landing SEO personalizada. Las áreas no tienen landing propia en esta fase.</p>
        </div>
      </section>

      {statusMessage ? <div className="rounded-2xl border border-stone-300 bg-stone-50 px-4 py-3 text-sm text-stone-700">{statusMessage}</div> : null}
      {loadError ? <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">{loadError}</div> : null}

      {areaEditor ? (
        <SpecialtyAreaForm
          mode={areaEditor.mode}
          values={areaForm}
          errors={areaErrors}
          saving={savingArea}
          onChange={(patch) => setAreaForm((current) => ({ ...current, ...patch }))}
          onCancel={() => setAreaEditor(null)}
          onSubmit={() => void saveArea()}
        />
      ) : null}

      <SpecialtyAreasTable
        items={areas}
        onCreate={openAreaCreate}
        onEdit={openAreaEdit}
        onToggleStatus={(item) => void toggleAreaStatus(item)}
        onViewSpecialties={(item) => setFilters((current) => ({ ...current, areaId: item.id }))}
      />

      {specialtyEditor ? (
        <SpecialtyForm
          mode={specialtyEditor.mode}
          values={specialtyForm}
          errors={specialtyErrors}
          areas={areas}
          saving={savingSpecialty}
          onChange={(patch) => setSpecialtyForm((current) => ({ ...current, ...patch }))}
          onCancel={() => setSpecialtyEditor(null)}
          onSubmit={() => void saveSpecialty()}
        />
      ) : null}

      <SpecialtiesTable
        items={specialties}
        areas={areas}
        filters={filters}
        onFiltersChange={(patch) => setFilters((current) => ({ ...current, ...patch }))}
        onCreate={openSpecialtyCreate}
        onEdit={openSpecialtyEdit}
        onDuplicate={openSpecialtyDuplicate}
        onToggleStatus={(item) => void toggleSpecialtyStatus(item)}
        onPreview={(item) => setPreviewId(item.id)}
        onCopyFutureUrl={(item) => void copyFutureUrl(item)}
      />

      <section className="rounded-[2rem] border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-copper">Vista previa interna</p>
            <h2 className="text-2xl font-semibold text-ink">{previewItem?.name ?? 'Seleccioná una especialidad'}</h2>
          </div>
          {previewItem ? <span className="rounded-full border border-stone-300 bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-700">{previewItem.status}</span> : null}
        </div>

        {previewItem ? (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="rounded-3xl border border-stone-200 bg-stone-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">SEO</p>
              <p className="mt-2 font-semibold text-ink">{previewItem.seoTitle ?? 'Sin SEO title'}</p>
              <p className="mt-2 text-sm text-stone-600">{previewItem.seoDescription ?? 'Sin SEO description'}</p>
              <p className="mt-3 text-xs text-stone-500">Canonical: {previewItem.canonicalPath ?? `/especialidades/${previewItem.slug}`}</p>
            </div>
            <div className="rounded-3xl border border-stone-200 bg-stone-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Hero</p>
              <p className="mt-2 font-semibold text-ink">{previewItem.heroTitle ?? 'Sin hero title'}</p>
              <p className="mt-2 text-sm text-stone-600">{previewItem.heroSubtitle ?? 'Sin hero subtitle'}</p>
              <p className="mt-3 text-sm text-stone-600">{previewItem.positioning ?? 'Sin posicionamiento definido.'}</p>
            </div>
          </div>
        ) : (
          <p className="mt-4 text-sm text-stone-600">Usá “Vista previa” en cualquier fila para revisar rápido el contenido comercial sin publicar nada todavía.</p>
        )}
      </section>

      {(loadingAreas || loadingSpecialties) ? <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-500">Cargando especialidades...</div> : null}
    </div>
  );
}