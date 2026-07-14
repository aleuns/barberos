import type { PublicSpecialtyArea } from '../../data/specialties';

type SpecialtyAreaTabsProps = {
  areas: PublicSpecialtyArea[];
  activeAreaSlug: string;
  onChange: (slug: string) => void;
};

export function SpecialtyAreaTabs({ areas, activeAreaSlug, onChange }: SpecialtyAreaTabsProps) {
  return (
    <div className="flex min-w-max gap-2 overflow-x-auto pb-2">
      {areas.map((area) => (
        <button
          key={area.id}
          type="button"
          onClick={() => onChange(area.slug)}
          className={activeAreaSlug === area.slug
            ? 'rounded-full bg-gold px-4 py-2 text-sm font-semibold text-obsidian'
            : 'rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-mist transition hover:border-gold/40 hover:text-ivory'}
        >
          {area.name}
        </button>
      ))}
    </div>
  );
}