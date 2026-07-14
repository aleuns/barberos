import type { SpecialtyFaqItem } from './types';

type SpecialtyFaqEditorProps = {
  items: SpecialtyFaqItem[];
  onChange: (items: SpecialtyFaqItem[]) => void;
};

export function SpecialtyFaqEditor({ items, onChange }: SpecialtyFaqEditorProps) {
  function updateItem(index: number, patch: Partial<SpecialtyFaqItem>) {
    onChange(items.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)));
  }

  function addItem() {
    onChange([...items, { question: '', answer: '', order: String(items.length + 1) }]);
  }

  function removeItem(index: number) {
    onChange(items.filter((_, itemIndex) => itemIndex !== index));
  }

  return (
    <div className="grid gap-3">
      {items.map((item, index) => (
        <div key={`${index}-${item.order}`} className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
          <div className="grid gap-3 md:grid-cols-[100px_1fr]">
            <label className="grid gap-1 text-sm text-stone-700">
              <span>Orden</span>
              <input
                value={item.order}
                onChange={(event) => updateItem(index, { order: event.target.value })}
                className="rounded-2xl border border-stone-300 bg-white px-3 py-2"
                inputMode="numeric"
              />
            </label>
            <div className="grid gap-3">
              <label className="grid gap-1 text-sm text-stone-700">
                <span>Pregunta</span>
                <input
                  value={item.question}
                  onChange={(event) => updateItem(index, { question: event.target.value })}
                  className="rounded-2xl border border-stone-300 bg-white px-3 py-2"
                />
              </label>
              <label className="grid gap-1 text-sm text-stone-700">
                <span>Respuesta</span>
                <textarea
                  value={item.answer}
                  onChange={(event) => updateItem(index, { answer: event.target.value })}
                  rows={3}
                  className="rounded-2xl border border-stone-300 bg-white px-3 py-2"
                />
              </label>
            </div>
          </div>
          <div className="mt-3 flex justify-end">
            <button type="button" onClick={() => removeItem(index)} className="rounded-2xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700">
              Quitar FAQ
            </button>
          </div>
        </div>
      ))}

      <button type="button" onClick={addItem} className="rounded-2xl border border-dashed border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">
        Agregar FAQ
      </button>
    </div>
  );
}