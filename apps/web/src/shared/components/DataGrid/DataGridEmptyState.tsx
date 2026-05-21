type DataGridEmptyStateProps = {
  title: string;
  description: string;
  error?: string | null;
};

export function DataGridEmptyState({ title, description, error }: DataGridEmptyStateProps) {
  return (
    <div className="rounded-[1.75rem] border border-dashed border-stone-300 bg-stone-50 px-5 py-10 text-center">
      <h3 className="font-display text-2xl text-ink">{error ? 'No pudimos cargar la tabla.' : title}</h3>
      <p className="mx-auto mt-3 max-w-2xl text-sm leading-6 text-stone-600">{error || description}</p>
    </div>
  );
}