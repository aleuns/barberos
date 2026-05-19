import { useI18n } from '../shared/i18n/i18n';

type BrandLogoProps = {
  subtitle?: string;
  compact?: boolean;
  collapsed?: boolean;
};

export function BrandLogo({ subtitle = 'Gestion online para owners, sucursales y barberos', compact = false, collapsed = false }: BrandLogoProps) {
  const { t } = useI18n();
  const productName = t('app.brand');
  const resolvedSubtitle = subtitle === 'Gestion online para owners, sucursales y barberos' ? t('app.subtitle') : subtitle;
  const [brandPrimary, brandSecondary] = productName.split('.');

  return (
    <div className={`flex items-center gap-3 ${collapsed ? '' : 'pr-12'}`}>
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/20 bg-black text-white shadow-[0_12px_30px_rgba(0,0,0,0.35)]">
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="6.5" cy="7" r="2.2" />
          <circle cx="6.5" cy="17" r="2.2" />
          <path d="M8.3 8.6 18 3.8" />
          <path d="M8.3 15.4 18 20.2" />
          <path d="M8.1 8.5 14.2 14" />
          <path d="M8.1 15.5 14.2 10" />
        </svg>
      </span>
      {!collapsed ? (
        <span className="max-w-[132px]">
          <span className={`block font-display text-white ${compact ? 'text-[1.8rem] leading-[0.9]' : 'text-[2.05rem] leading-[0.88]'}`}>{brandPrimary}</span>
          <span className={`block font-display text-white/90 ${compact ? 'text-[1.15rem] leading-[0.92]' : 'text-[1.3rem] leading-[0.92]'}`}>.{brandSecondary ?? ''}</span>
          <span className="mt-1.5 block text-[10px] uppercase tracking-[0.34em] text-white/58">{resolvedSubtitle}</span>
        </span>
      ) : null}
    </div>
  );
}