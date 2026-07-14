type SpecialtyContentEditorProps = {
  painPoints: string;
  adaptedFeatures: string;
  exampleServices: string;
  serviceCategories: string;
  onChange: (patch: Partial<Pick<SpecialtyContentEditorProps, 'painPoints' | 'adaptedFeatures' | 'exampleServices' | 'serviceCategories'>>) => void;
};

function TextareaBlock({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="grid gap-1 text-sm text-stone-700">
      <span>{label}</span>
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={4}
        className="rounded-2xl border border-stone-300 bg-white px-3 py-2"
      />
      <span className="text-xs text-stone-500">Una línea por ítem.</span>
    </label>
  );
}

export function SpecialtyContentEditor({ painPoints, adaptedFeatures, exampleServices, serviceCategories, onChange }: SpecialtyContentEditorProps) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <TextareaBlock label="Pain points" value={painPoints} onChange={(value) => onChange({ painPoints: value })} />
      <TextareaBlock label="Features adaptadas" value={adaptedFeatures} onChange={(value) => onChange({ adaptedFeatures: value })} />
      <TextareaBlock label="Servicios ejemplo" value={exampleServices} onChange={(value) => onChange({ exampleServices: value })} />
      <TextareaBlock label="Categorías de servicio" value={serviceCategories} onChange={(value) => onChange({ serviceCategories: value })} />
    </div>
  );
}