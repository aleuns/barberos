import type { PublicSpecialtyDetail } from '../data/specialties';

type LandingSeoOptions = {
  title: string;
  description: string;
  canonical?: string | null;
  siteName?: string | null;
  image?: string | null;
};

function getOrCreateMeta(selector: string, attribute: 'name' | 'property', value: string) {
  let meta = document.head.querySelector<HTMLMetaElement>(selector);
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute(attribute, value);
    document.head.appendChild(meta);
  }
  return meta;
}

function getOrCreateCanonicalLink() {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  return link;
}

export function setLandingSeoMetadata(options: LandingSeoOptions) {
  document.title = options.title;
  getOrCreateMeta('meta[name="description"]', 'name', 'description').content = options.description;
  getOrCreateMeta('meta[property="og:title"]', 'property', 'og:title').content = options.title;
  getOrCreateMeta('meta[property="og:description"]', 'property', 'og:description').content = options.description;
  getOrCreateMeta('meta[name="twitter:title"]', 'name', 'twitter:title').content = options.title;
  getOrCreateMeta('meta[name="twitter:description"]', 'name', 'twitter:description').content = options.description;

  if (options.siteName) {
    getOrCreateMeta('meta[property="og:site_name"]', 'property', 'og:site_name').content = options.siteName;
  }

  if (options.image) {
    getOrCreateMeta('meta[property="og:image"]', 'property', 'og:image').content = options.image;
    getOrCreateMeta('meta[name="twitter:image"]', 'name', 'twitter:image').content = options.image;
  }

  if (options.canonical) {
    getOrCreateCanonicalLink().href = options.canonical;
    getOrCreateMeta('meta[property="og:url"]', 'property', 'og:url').content = options.canonical;
  }
}

export function clearSpecialtyJsonLd() {
  document.head.querySelector('[data-specialty-faq-json-ld]')?.remove();
}

export function setSpecialtyFaqJsonLd(specialty: Pick<PublicSpecialtyDetail, 'faq'>) {
  clearSpecialtyJsonLd();

  if (specialty.faq.length === 0) {
    return;
  }

  const script = document.createElement('script');
  script.type = 'application/ld+json';
  script.dataset.specialtyFaqJsonLd = 'true';
  script.textContent = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: specialty.faq.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  });
  document.head.appendChild(script);
}
