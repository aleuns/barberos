import { useI18n } from '../shared/i18n/i18n';

type BrandLogoProps = {
  subtitle?: string;
  compact?: boolean;
  collapsed?: boolean;
};

export function BrandLogo({ subtitle = 'Gestion online', compact = false, collapsed = false }: BrandLogoProps) {
  const { t } = useI18n();
  const resolvedSubtitle = subtitle === 'Gestion online' ? t('app.subtitle') : subtitle;
  const brandName = t('app.brand');
  const internalPanel = t('app.internalPanel');
  //const logoSize = compact ? 'h-[4.125rem] w-[4.125rem]' : 'h-[4.5rem] w-[4.5rem]';
  const logoSize = compact ? 'h-[4.95rem] w-[4.95rem]' : 'h-[5.4rem] w-[5.4rem]';

  return (
    <div className={`flex items-center gap-4 ${collapsed ? '' : 'pr-12'}`}>
      <span className={`flex ${logoSize} shrink-0 items-center justify-center`}>
        <img
          src="/Logo257.png?v=20260520"
          alt={brandName}
          className="h-full w-full object-contain drop-shadow-[0_12px_30px_rgba(0,0,0,0.35)]"
        />
      </span>
      {!collapsed ? (
        <span className="max-w-[190px]">
          <span className={`block font-display text-white ${compact ? 'text-[1.8rem] leading-[0.9]' : 'text-[2.1rem] leading-[0.9]'}`}>{brandName}</span>
          <span className={`block text-[#dbc38d] ${compact ? 'text-[0.9rem] tracking-[0.2em]' : 'text-[0.98rem] tracking-[0.22em]'}`}>{internalPanel}</span>
          <span className="mt-1.5 block text-[10px] uppercase tracking-[0.34em] text-white/58">{resolvedSubtitle}</span>
        </span>
      ) : null}
    </div>
  );
}