import type { PublicSpecialtyDetail } from '../data/specialties';

type LandingSeoOptions = {
  title: string;
  description: string;
  canonical?: string | null;
};

function getOrCreateMetaDescription() {
  let meta = document.head.querySelector('meta[name="description"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'description');
    document.head.appendChild(meta);
  }
  return meta;
}

function getOrCreateCanonicalLink() {
  let link = document.head.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  return link;
}

export function setLandingSeoMetadata(options: LandingSeoOptions) {
  document.title = options.title;
  getOrCreateMetaDescription().setAttribute('content', options.description);

  if (options.canonical) {
    getOrCreateCanonicalLink().setAttribute('href', options.canonical);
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