export type LandingGalleryJsonItem = {
  imageUrl: string;
  title: string | null;
  subtitle: string | null;
};

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseGalleryItems(value: unknown): LandingGalleryJsonItem[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter(isRecord)
    .map((item) => {
      const imageUrl = isNonEmptyString(item.imageUrl) ? item.imageUrl.trim() : null;
      if (!imageUrl) {
        return null;
      }

      const title = typeof item.title === 'string' ? item.title.trim() || null : null;
      const subtitle = typeof item.subtitle === 'string' ? item.subtitle.trim() || null : null;

      return {
        imageUrl,
        title,
        subtitle,
      } satisfies LandingGalleryJsonItem;
    })
    .filter((item): item is LandingGalleryJsonItem => item !== null);
}