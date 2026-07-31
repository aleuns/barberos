import { resolveBrandForProductProfile, type BrandIdentity, type ProductProfileBrandInput } from '@barberos/shared';
import { useI18n } from '../shared/i18n/i18n';

type BrandLogoProps = {
  subtitle?: string;
  compact?: boolean;
  collapsed?: boolean;
  productProfile?: ProductProfileBrandInput | null;
};

export function BrandLogo({ subtitle = 'Gestion online', compact = false, collapsed = false, productProfile }: BrandLogoProps) {
  const { t } = useI18n();
  const resolvedSubtitle = subtitle === 'Gestion online' ? t('app.subtitle') : subtitle;
  const brand: BrandIdentity = resolveBrandForProductProfile(productProfile);
  const brandName = brand.name;
  const internalPanel = t('app.internalPanel');
  const logoSize = compact ? 'h-12 w-12' : 'h-14 w-14';

  return (
    <div className={`flex items-center ${compact ? 'gap-3' : 'gap-4'} ${collapsed ? '' : compact ? '' : 'pr-12'}`}>
      <span className={`flex ${logoSize} shrink-0 items-center justify-center`}>
        <img
          src={brand.icon}
          alt={brandName}
          className="h-full w-full object-contain drop-shadow-[0_12px_30px_rgba(0,0,0,0.35)]"
        />
      </span>
      {!collapsed ? (
        <span className={compact ? 'max-w-[170px]' : 'max-w-[190px]'}>
          <span className={`block font-display text-white ${compact ? 'text-[1.55rem] leading-[0.9]' : 'text-[2.1rem] leading-[0.9]'}`}>{brandName}</span>
          <span className={`block text-[#dbc38d] ${compact ? 'text-[0.9rem] tracking-[0.2em]' : 'text-[0.98rem] tracking-[0.22em]'}`}>{internalPanel}</span>
          <span className="mt-1.5 block text-[10px] uppercase tracking-[0.34em] text-white/58">{resolvedSubtitle}</span>
        </span>
      ) : null}
    </div>
  );
}