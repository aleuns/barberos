type DayNavigatorProps = {
  date: string;
  loading: boolean;
  onDateChange: (value: string) => void;
  onToday: () => void;
  onPrevDay: () => void;
  onNextDay: () => void;
  onScrollShortUp: () => void;
  onScrollShortDown: () => void;
  onScrollHalfUp: () => void;
  onScrollHalfDown: () => void;
  onOpenLegend: () => void;
  professionalSingular?: string;
};

export function DayNavigator({ date, loading, onDateChange, onToday, onPrevDay, onNextDay, onScrollShortUp, onScrollShortDown, onScrollHalfUp, onScrollHalfDown, onOpenLegend, professionalSingular = 'Barbero' }: DayNavigatorProps) {
  const formattedDate = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${date}T00:00:00`));

  return (
    <div className="rounded-[2rem] border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Agenda diaria</p>
          <h1 className="font-display text-4xl text-ink">Turnos por {professionalSingular.toLocaleLowerCase('es-AR')}</h1>
          <p className="mt-2 text-sm capitalize text-stone-500">{formattedDate}{loading ? ' · cargando...' : ''}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={onPrevDay}>Día anterior</button>
          <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={onToday}>Hoy</button>
          <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={onNextDay}>Día siguiente</button>
          <input className="rounded-2xl border border-stone-300 px-4 py-2 text-sm" type="date" value={date} onChange={(event) => onDateChange(event.target.value)} />
          <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700" onClick={onScrollHalfUp} title="Retroceder media jornada">⇑</button>
          <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700" onClick={onScrollShortUp} title="Subir un tramo corto">↑</button>
          <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700" onClick={onScrollShortDown} title="Bajar un tramo corto">↓</button>
          <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700" onClick={onScrollHalfDown} title="Avanzar media jornada">⇓</button>
          <button type="button" className="rounded-2xl bg-stone-100 px-4 py-2 text-sm font-semibold text-stone-700" onClick={onOpenLegend}>Referencias de colores</button>
        </div>
      </div>
    </div>
  );
}