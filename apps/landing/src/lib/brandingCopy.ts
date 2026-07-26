import type { PublicMarketingSite } from '@barberos/shared';

const BRAND_PATTERNS: Array<[RegExp, string]> = [
  [/TurnoSal[oó]n Fashion/gi, 'TurnoSalón'],
  [/BarberOS(?:\.Fashion)?/gi, '__PRODUCT__'],
  [/Barberos(?:\.Fashion)?/gi, '__PRODUCT__'],
  [/Barberos Fashion/gi, '__PRODUCT__'],
];

export function sanitizeVisibleBrandCopy(value: string | null | undefined, site: Pick<PublicMarketingSite, 'productName'>) {
  if (!value) {
    return value ?? null;
  }

  return BRAND_PATTERNS.reduce((current, [pattern, replacement]) => {
    const resolvedReplacement = replacement === '__PRODUCT__' ? site.productName : replacement;
    return current.replace(pattern, resolvedReplacement);
  }, value);
}