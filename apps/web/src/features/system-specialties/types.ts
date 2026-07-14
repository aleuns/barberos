export type SpecialtyStatus = 'ACTIVE' | 'INACTIVE';

export type SpecialtyAreaItem = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  status: SpecialtyStatus;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
  specialtiesCount: number;
};

export type SpecialtyAreaFormValues = {
  name: string;
  slug: string;
  description: string;
  status: SpecialtyStatus;
  displayOrder: string;
};

export type SpecialtyItem = {
  id: string;
  slug: string;
  name: string;
  pluralName: string | null;
  aliasesJson: unknown;
  status: SpecialtyStatus;
  displayOrder: number;
  recommendedPlan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH' | null;
  benefitCode: string;
  campaignCode: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  heroTitle: string | null;
  heroSubtitle: string | null;
  positioning: string | null;
  painPointsJson: unknown;
  adaptedFeaturesJson: unknown;
  exampleServicesJson: unknown;
  serviceCategoriesJson: unknown;
  faqJson: unknown;
  canonicalPath: string | null;
  sitemapPriority: number | null;
  sitemapChangefreq: string | null;
  primaryCtaLabel: string | null;
  secondaryCtaLabel: string | null;
  createdAt: string;
  updatedAt: string;
  contentComplete: boolean;
  incompleteFields: string[];
  area: {
    id: string;
    slug: string;
    name: string;
    status: SpecialtyStatus;
    displayOrder: number;
  };
};

export type SpecialtyFaqItem = {
  question: string;
  answer: string;
  order: string;
};

export type SpecialtyFormValues = {
  areaId: string;
  name: string;
  pluralName: string;
  slug: string;
  aliases: string;
  status: SpecialtyStatus;
  displayOrder: string;
  seoTitle: string;
  seoDescription: string;
  canonicalPath: string;
  sitemapPriority: string;
  sitemapChangefreq: string;
  heroTitle: string;
  heroSubtitle: string;
  positioning: string;
  painPoints: string;
  adaptedFeatures: string;
  exampleServices: string;
  serviceCategories: string;
  faqItems: SpecialtyFaqItem[];
  recommendedPlan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
  benefitCode: string;
  campaignCode: string;
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
};

export type SpecialtyFilters = {
  areaId: string;
  status: '' | SpecialtyStatus;
  search: string;
  incompleteOnly: boolean;
};