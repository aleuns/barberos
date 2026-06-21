import { buildMarketingLandingPath } from '@barberos/shared';
import { ArrowLeft, Copy, Eye, Filter, Pause, Pencil, Play, Search } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { buildMarketingSiteUrl } from '../lib/marketingSite';
import { MobileEditActionBar } from '../shared/components/mobile/MobileEditActionBar';
import { useIsMobileLayout } from '../shared/hooks/useIsMobileLayout';
import { useMobileOperationalChrome } from '../shared/mobile/MobileOperationalChromeContext';
import { SystemBreadcrumb, SystemPageHeader, formatDateTime } from './SystemShared';

type CampaignStatus = 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'ARCHIVED';
type ProspectStatus = 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'CONVERTED' | 'DISCARDED';
type ProspectSource = 'MANUAL' | 'PUBLIC_CONTACT' | 'IMPORT' | 'GOOGLE_PLACES' | 'OTHER';
type CityDiscoveryStatus = 'NOT_DISCOVERED' | 'DISCOVERY_RUNNING' | 'IMPORTED' | 'FAILED';
type CityOutreachStatus = 'NOT_STARTED' | 'READY' | 'CONTACTING' | 'PAUSED' | 'EXHAUSTED';
type DiscoveryRunMode = 'INITIAL' | 'FORCED_REFRESH' | 'CRON';
type DiscoveryRunStatus = 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';
type Section = 'prospects' | 'campaigns' | 'cities' | 'templates' | 'outreach';
type ProspectStatusFilter = 'ALL' | ProspectStatus;
type CampaignStatusFilter = 'ALL' | CampaignStatus;
type ProspectRegisteredFilter = 'ALL' | 'YES' | 'NO';
type ProspectSourceFilter = 'ALL' | ProspectSource;
type ProspectHasContactFilter = 'ALL' | 'YES' | 'NO';

type BenefitCodeOption = {
  id: string;
  code: string;
  template: {
    id: string;
    name: string;
    effectivePlan?: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH' | null;
  };
};

type MarketingCampaign = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: CampaignStatus;
  channel: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  landingPath: string | null;
  sharePath: string | null;
  startsAt: string | null;
  endsAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  defaultBenefitCode: BenefitCodeOption | null;
  counts: {
    prospects: number;
    attributions: number;
  };
};

type MarketingProspect = {
  id: string;
  fullName: string;
  businessName: string | null;
  businessType: string | null;
  phone?: string | null;
  instagram: string | null;
  website: string | null;
  facebookUrl: string | null;
  tiktokUrl: string | null;
  city: string | null;
  province: string | null;
  country: string | null;
  whatsapp: string | null;
  email: string | null;
  hasContact?: boolean;
  geoCity?: {
    id: string;
    name: string;
    province: {
      id: string;
      name: string;
    };
  } | null;
  sourceUrl: string | null;
  presentation: string | null;
  notes: string | null;
  source: ProspectSource;
  status: ProspectStatus;
  campaignId: string | null;
  campaign: {
    id: string;
    code: string;
    name: string;
    status: string;
  } | null;
  convertedAccount: {
    id: string;
    businessName: string;
  } | null;
  contactedAt: string | null;
  qualifiedAt: string | null;
  convertedAt: string | null;
  discardedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type MarketingDiscoveryRun = {
  id: string;
  source: 'GOOGLE_PLACES';
  mode: DiscoveryRunMode;
  status: DiscoveryRunStatus;
  startedAt: string | null;
  finishedAt: string | null;
  forcedReason: string | null;
  totalResults: number;
  prospectsCreated: number;
  prospectsQueued: number;
  duplicatesSkipped: number;
  noContactSkipped: number;
  errorsCount: number;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  city: {
    id: string;
    name: string;
    province: {
      id: string;
      name: string;
      slug: string;
    };
  };
  campaign: {
    id: string;
    code: string;
    name: string;
    status: string;
  } | null;
};

type MarketingOutreachQueueItem = {
  id: string;
  queueItemId: string;
  prospectId: string;
  businessName: string;
  city: string | null;
  province: string | null;
  channel: 'WHATSAPP' | 'PHONE' | 'INSTAGRAM' | 'EMAIL';
  status: 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED' | 'SKIPPED' | 'CANCELLED';
  contactValue: string;
  queuedAt: string;
  processingAt: string | null;
  sentAt: string | null;
  failedAt: string | null;
  cancelledAt: string | null;
  errorMessage: string | null;
  campaignCode: string | null;
  benefitCode: string | null;
  shareLink: string;
  renderedMessage: string;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  cityRecord: {
    id: string;
    name: string;
    province: {
      id: string;
      name: string;
      slug: string;
    };
  };
  prospect: {
    id: string;
    fullName: string;
    businessName: string | null;
    source: ProspectSource;
    status: ProspectStatus;
    whatsapp: string | null;
    phone: string | null;
    instagram: string | null;
    email: string | null;
  };
  campaign: {
    id: string;
    code: string;
    name: string;
    status: string;
  } | null;
  template: {
    id: string;
    name: string;
    body: string;
  };
};

type MarketingMessageTemplate = {
  id: string;
  code: string;
  name: string;
  channel: 'WHATSAPP' | 'PHONE' | 'INSTAGRAM' | 'EMAIL';
  active: boolean;
  isDefault: boolean;
  subjectTemplate: string | null;
  bodyTemplate: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

type MarketingAttribution = {
  id: string;
  rawCampaignCode: string | null;
  rawReferralCode: string | null;
  rawBenefitCode: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  createdAt: string;
  campaign: {
    id: string;
    code: string;
    name: string;
    status: string;
  } | null;
  referralCode: {
    id: string;
    code: string;
  } | null;
  benefitCode: {
    id: string;
    code: string;
    template: {
      id: string;
      name: string;
      effectivePlan?: string | null;
    };
  } | null;
  prospect: {
    id: string;
    fullName: string;
    status: string;
  } | null;
  account: {
    id: string;
    businessName: string;
    owner: {
      email: string;
    };
  };
};

type GeoProvince = {
  id: string;
  countryCode: string;
  code: string | null;
  name: string;
  slug: string;
  georefId: string | null;
  createdAt: string;
  updatedAt: string;
  counts: {
    cities: number;
  };
};

type GeoCity = {
  id: string;
  countryCode: string;
  name: string;
  slug: string;
  georefId: string | null;
  indecCode: string | null;
  population: number | null;
  populationYear: number | null;
  populationSource: string | null;
  eligibleForLaunch: boolean;
  marketTier: 'MICRO' | 'SMALL' | 'MEDIUM' | 'LARGE' | 'STRATEGIC';
  latitude: number | null;
  longitude: number | null;
  discoveryStatus: CityDiscoveryStatus;
  discoveredAt: string | null;
  discoveryForcedAt: string | null;
  discoveryRunCount: number;
  outreachStatus: CityOutreachStatus;
  outreachStartedAt: string | null;
  outreachExhaustedAt: string | null;
  createdAt: string;
  updatedAt: string;
  province: {
    id: string;
    name: string;
    slug: string;
    code: string | null;
    countryCode: string;
  };
};

type ArgentinaGeoImportSummary = {
  dryRun: boolean;
  minPopulation: number;
  resetOperationalStatuses: boolean;
  provincesDiscovered: number;
  provincesCreated: number;
  provincesUpdated: number;
  citiesDiscovered: number;
  citiesCreated: number;
  citiesUpdated: number;
  citiesSkippedMissingProvince: number;
  catalogMatched: number;
  catalogAmbiguous: number;
  catalogMissing: number;
  populationMatched: number;
  populationAmbiguous: number;
  populationMissing: number;
  eligibleCities: number;
};

type ArgentinaGeoImportSampleCity = {
  province: string;
  city: string;
  georefId: string | null;
  indecCode: string | null;
  population: number | null;
  eligibleForLaunch: boolean;
  marketTier: GeoCity['marketTier'];
  existing: boolean;
};

type ArgentinaGeoImportResult = {
  summary: ArgentinaGeoImportSummary;
  sampleCities: ArgentinaGeoImportSampleCity[];
};

type CampaignForm = {
  code: string;
  name: string;
  description: string;
  status: CampaignStatus;
  channel: string;
  utmSource: string;
  utmMedium: string;
  landingPath: string;
  defaultBenefitCodeId: string;
  startsAt: string;
  endsAt: string;
  notes: string;
};

type ProspectForm = {
  fullName: string;
  businessName: string;
  businessType: string;
  instagram: string;
  website: string;
  facebookUrl: string;
  tiktokUrl: string;
  city: string;
  province: string;
  country: string;
  whatsapp: string;
  email: string;
  presentation: string;
  notes: string;
  source: ProspectSource;
  status: ProspectStatus;
  campaignId: string;
};

type TemplateForm = {
  code: string;
  name: string;
  channel: MarketingMessageTemplate['channel'];
  active: boolean;
  isDefault: boolean;
  subjectTemplate: string;
  bodyTemplate: string;
  notes: string;
};

const NEW_RECORD_ID = '__new__';

const emptyCampaignForm: CampaignForm = {
  code: '',
  name: '',
  description: '',
  status: 'DRAFT',
  channel: '',
  utmSource: '',
  utmMedium: '',
  landingPath: '',
  defaultBenefitCodeId: '',
  startsAt: '',
  endsAt: '',
  notes: '',
};

const emptyProspectForm: ProspectForm = {
  fullName: '',
  businessName: '',
  businessType: '',
  instagram: '',
  website: '',
  facebookUrl: '',
  tiktokUrl: '',
  city: '',
  province: '',
  country: '',
  whatsapp: '',
  email: '',
  presentation: '',
  notes: '',
  source: 'MANUAL',
  status: 'NEW',
  campaignId: '',
};

const emptyTemplateForm: TemplateForm = {
  code: '',
  name: '',
  channel: 'WHATSAPP',
  active: true,
  isDefault: false,
  subjectTemplate: '',
  bodyTemplate: 'Hola {{businessName}}, te comparto {{shareLink}}',
  notes: '',
};

function statusTone(status: string) {
  switch (status) {
    case 'ACTIVE':
    case 'CONVERTED':
    case 'QUALIFIED':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case 'PAUSED':
    case 'CONTACTED':
      return 'border-amber-200 bg-amber-50 text-amber-700';
    case 'ARCHIVED':
    case 'DISCARDED':
      return 'border-stone-300 bg-stone-100 text-stone-700';
    default:
      return 'border-stone-200 bg-white text-stone-700';
  }
}

function filterChipClass(active: boolean) {
  return active
    ? 'rounded-full border border-stone-900 bg-stone-900 px-3 py-2 text-xs font-semibold text-white'
    : 'rounded-full border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700';
}

function sectionButtonClass(active: boolean) {
  return active
    ? 'rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white'
    : 'rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700';
}

function prospectStatusLabel(status: ProspectStatus) {
  switch (status) {
    case 'NEW':
      return 'Nuevo';
    case 'CONTACTED':
      return 'Contactado';
    case 'QUALIFIED':
      return 'Interesado';
    case 'CONVERTED':
      return 'Registrado';
    case 'DISCARDED':
      return 'Descartado';
    default:
      return status;
  }
}

function campaignStatusLabel(status: CampaignStatus) {
  switch (status) {
    case 'DRAFT':
      return 'Draft';
    case 'ACTIVE':
      return 'Activa';
    case 'PAUSED':
      return 'Pausada';
    case 'ARCHIVED':
      return 'Archivada';
    default:
      return status;
  }
}

function cityDiscoveryStatusLabel(status: CityDiscoveryStatus) {
  switch (status) {
    case 'NOT_DISCOVERED':
      return 'No corrida';
    case 'DISCOVERY_RUNNING':
      return 'Corriendo';
    case 'IMPORTED':
      return 'Importada';
    case 'FAILED':
      return 'Falló';
    default:
      return status;
  }
}

function cityOutreachStatusLabel(status: CityOutreachStatus) {
  switch (status) {
    case 'NOT_STARTED':
      return 'No iniciado';
    case 'READY':
      return 'Lista';
    case 'CONTACTING':
      return 'Contactando';
    case 'PAUSED':
      return 'Pausado';
    case 'EXHAUSTED':
      return 'Agotado';
    default:
      return status;
  }
}

function outreachQueueStatusLabel(status: MarketingOutreachQueueItem['status']) {
  switch (status) {
    case 'PENDING':
      return 'Pendiente';
    case 'PROCESSING':
      return 'En proceso';
    case 'SENT':
      return 'Enviado';
    case 'FAILED':
      return 'Fallido';
    case 'SKIPPED':
      return 'Omitido';
    case 'CANCELLED':
      return 'Cancelado';
    default:
      return status;
  }
}

function outreachQueueChannelLabel(channel: MarketingOutreachQueueItem['channel']) {
  switch (channel) {
    case 'WHATSAPP':
      return 'WhatsApp';
    case 'PHONE':
      return 'Teléfono';
    case 'INSTAGRAM':
      return 'Instagram';
    case 'EMAIL':
      return 'Email';
    default:
      return channel;
  }
}

function normalizeInstagramLabel(value?: string | null) {
  const trimmed = value?.trim();
  if (!trimmed) {
    return 'Sin Instagram';
  }

  return trimmed
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '@')
    .replace(/\/$/, '');
}

function normalizeExternalHref(value?: string | null, kind: 'generic' | 'instagram' = 'generic') {
  const trimmed = value?.trim();
  if (!trimmed) {
    return null;
  }

  const candidate = kind === 'instagram' && trimmed.startsWith('@')
    ? `https://www.instagram.com/${trimmed.slice(1)}`
    : /^https?:\/\//i.test(trimmed)
      ? trimmed
      : kind === 'generic'
        ? `https://${trimmed}`
        : trimmed;

  try {
    const url = new URL(candidate);
    if (!['http:', 'https:'].includes(url.protocol)) {
      return null;
    }

    return url.toString();
  } catch {
    return null;
  }
}

function renderExternalLink(value: string | null | undefined, label: string, kind: 'generic' | 'instagram' = 'generic') {
  const href = normalizeExternalHref(value, kind);
  if (!href) {
    return label;
  }

  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className="underline decoration-stone-300 underline-offset-2 hover:text-ink">
      {label}
    </a>
  );
}

function toDateTimeLocalValue(value?: string | null) {
  if (!value) {
    return '';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60_000);
  return local.toISOString().slice(0, 16);
}

function toIsoDateTimeOrNull(value: string) {
  if (!value.trim()) {
    return null;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.toISOString();
}

function normalizeMarketingUtmMedium(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed.toLowerCase() : null;
}

function renderMarketingTemplatePreview(value: string) {
  return value.replace(/{{\s*businessName\s*}}/g, 'Barberia Demo')
    .replace(/{{\s*city\s*}}/g, 'Bahia Blanca')
    .replace(/{{\s*province\s*}}/g, 'Buenos Aires')
    .replace(/{{\s*campaignName\s*}}/g, 'Launch')
    .replace(/{{\s*benefitCode\s*}}/g, 'PROMO60')
    .replace(/{{\s*shareLink\s*}}/g, 'https://barberos.fashion/landing/barberias?code=PROMO60');
}

function DetailShell({
  eyebrow,
  title,
  description,
  onBack,
  children,
}: {
  eyebrow: string;
  title: string;
  description?: string | null;
  onBack: () => void;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[1.75rem] border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">{eyebrow}</p>
          <h2 className="mt-2 font-display text-2xl text-ink">{title}</h2>
          {description ? <p className="mt-2 max-w-2xl text-sm text-stone-600">{description}</p> : null}
        </div>
        <button type="button" onClick={onBack} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50">
          <ArrowLeft size={16} /> Volver a la lista
        </button>
      </div>
      <div className="mt-5 space-y-5">{children}</div>
    </section>
  );
}

export function SystemMarketingPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const isMobileLayout = useIsMobileLayout();
  const [section, setSection] = useState<Section>('prospects');
  const [campaigns, setCampaigns] = useState<MarketingCampaign[]>([]);
  const [prospects, setProspects] = useState<MarketingProspect[]>([]);
  const [attributions, setAttributions] = useState<MarketingAttribution[]>([]);
  const [discoveryRuns, setDiscoveryRuns] = useState<MarketingDiscoveryRun[]>([]);
  const [outreachQueueItems, setOutreachQueueItems] = useState<MarketingOutreachQueueItem[]>([]);
  const [messageTemplates, setMessageTemplates] = useState<MarketingMessageTemplate[]>([]);
  const [provinces, setProvinces] = useState<GeoProvince[]>([]);
  const [cities, setCities] = useState<GeoCity[]>([]);
  const [benefitCodes, setBenefitCodes] = useState<BenefitCodeOption[]>([]);
  const [campaignForm, setCampaignForm] = useState<CampaignForm>(emptyCampaignForm);
  const [prospectForm, setProspectForm] = useState<ProspectForm>(emptyProspectForm);
  const [templateForm, setTemplateForm] = useState<TemplateForm>(emptyTemplateForm);
  const [campaignSearch, setCampaignSearch] = useState('');
  const [prospectSearch, setProspectSearch] = useState('');
  const [citySearch, setCitySearch] = useState('');
  const [templateSearch, setTemplateSearch] = useState('');
  const [outreachQueueSearch, setOutreachQueueSearch] = useState('');
  const [prospectStatusFilter, setProspectStatusFilter] = useState<ProspectStatusFilter>('ALL');
  const [prospectCampaignFilter, setProspectCampaignFilter] = useState<string>('ALL');
  const [prospectRegisteredFilter, setProspectRegisteredFilter] = useState<ProspectRegisteredFilter>('ALL');
  const [prospectSourceFilter, setProspectSourceFilter] = useState<ProspectSourceFilter>('ALL');
  const [prospectProvinceFilter, setProspectProvinceFilter] = useState<string>('ALL');
  const [prospectBusinessTypeFilter, setProspectBusinessTypeFilter] = useState<string>('ALL');
  const [prospectHasContactFilter, setProspectHasContactFilter] = useState<ProspectHasContactFilter>('ALL');
  const [cityProvinceFilter, setCityProvinceFilter] = useState<string>('ALL');
  const [cityDiscoveryFilter, setCityDiscoveryFilter] = useState<'ALL' | CityDiscoveryStatus>('ALL');
  const [cityEligibleFilter, setCityEligibleFilter] = useState<'ALL' | 'YES' | 'NO'>('ALL');
  const [outreachQueueCityFilter, setOutreachQueueCityFilter] = useState<string>('ALL');
  const [outreachQueueCampaignFilter, setOutreachQueueCampaignFilter] = useState<string>('ALL');
  const [outreachQueueChannelFilter, setOutreachQueueChannelFilter] = useState<'ALL' | MarketingOutreachQueueItem['channel']>('ALL');
  const [outreachQueueStatusFilter, setOutreachQueueStatusFilter] = useState<'ALL' | MarketingOutreachQueueItem['status']>('ALL');
  const [selectedDiscoveryTemplateIdsByChannel, setSelectedDiscoveryTemplateIdsByChannel] = useState<Partial<Record<MarketingMessageTemplate['channel'], string>>>({});
  const [draftProspectStatusFilter, setDraftProspectStatusFilter] = useState<ProspectStatusFilter>('ALL');
  const [draftProspectCampaignFilter, setDraftProspectCampaignFilter] = useState<string>('ALL');
  const [draftProspectRegisteredFilter, setDraftProspectRegisteredFilter] = useState<ProspectRegisteredFilter>('ALL');
  const [draftProspectSourceFilter, setDraftProspectSourceFilter] = useState<ProspectSourceFilter>('ALL');
  const [draftProspectProvinceFilter, setDraftProspectProvinceFilter] = useState<string>('ALL');
  const [draftProspectBusinessTypeFilter, setDraftProspectBusinessTypeFilter] = useState<string>('ALL');
  const [draftProspectHasContactFilter, setDraftProspectHasContactFilter] = useState<ProspectHasContactFilter>('ALL');
  const [campaignStatusFilter, setCampaignStatusFilter] = useState<CampaignStatusFilter>('ALL');
  const [draftCampaignStatusFilter, setDraftCampaignStatusFilter] = useState<CampaignStatusFilter>('ALL');
  const [prospectFiltersOpen, setProspectFiltersOpen] = useState(false);
  const [campaignFiltersOpen, setCampaignFiltersOpen] = useState(false);
  const [selectedProspectId, setSelectedProspectId] = useState<string | null>(null);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [editingProspectId, setEditingProspectId] = useState<string | null>(null);
  const [editingCampaignId, setEditingCampaignId] = useState<string | null>(null);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [previewTemplateId, setPreviewTemplateId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingCampaign, setSavingCampaign] = useState(false);
  const [savingProspect, setSavingProspect] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [runningCityId, setRunningCityId] = useState<string | null>(null);
  const [updatingOutreachQueueItemId, setUpdatingOutreachQueueItemId] = useState<string | null>(null);
  const [updatingProspectId, setUpdatingProspectId] = useState<string | null>(null);
  const [updatingCampaignId, setUpdatingCampaignId] = useState<string | null>(null);
  const [copiedCampaignId, setCopiedCampaignId] = useState<string | null>(null);
  const [copiedProspectId, setCopiedProspectId] = useState<string | null>(null);
  const [copiedOutreachLinkItemId, setCopiedOutreachLinkItemId] = useState<string | null>(null);
  const [copiedOutreachMessageItemId, setCopiedOutreachMessageItemId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [geoImportPreview, setGeoImportPreview] = useState<ArgentinaGeoImportResult | null>(null);
  const [geoImportMinPopulation, setGeoImportMinPopulation] = useState('10000');
  const [geoImportResetOperationalStatuses, setGeoImportResetOperationalStatuses] = useState(false);
  const [geoImportRunningPhase, setGeoImportRunningPhase] = useState<'dry-run' | 'import' | null>(null);
  const isGeoImporterView = location.pathname === '/app/sistema/marketing/importador-geografico';

  function clearFeedback() {
    setError(null);
    setSavedMessage(null);
  }

  function mergeRecordById<T extends { id: string; createdAt: string }>(items: T[], record: T) {
    return [record, ...items.filter((item) => item.id !== record.id)]
      .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());
  }

  async function loadData() {
    setLoading(true);
    try {
      const [{ data: campaignsData }, { data: prospectsData }, { data: attributionsData }, { data: benefitsData }, { data: provincesData }, { data: citiesData }, { data: discoveryRunsData }, { data: outreachQueueData }, { data: messageTemplatesData }] = await Promise.all([
        api.get<{ items: MarketingCampaign[] }>('/system/marketing/campaigns'),
        api.get<{ items: MarketingProspect[] }>('/system/marketing/prospects'),
        api.get<{ items: MarketingAttribution[] }>('/system/marketing/attributions'),
        api.get<{ items: BenefitCodeOption[] }>('/system/benefits/codes'),
        api.get<{ items: GeoProvince[] }>('/system/marketing/geo/provinces'),
        api.get<{ items: GeoCity[] }>('/system/marketing/geo/cities'),
        api.get<{ items: MarketingDiscoveryRun[] }>('/system/marketing/discovery-runs'),
        api.get<{ items: MarketingOutreachQueueItem[] }>('/system/marketing/outreach-queue/rendered'),
        api.get<{ items: MarketingMessageTemplate[] }>('/system/marketing/message-templates'),
      ]);

      setCampaigns(campaignsData.items);
      setProspects(prospectsData.items);
      setAttributions(attributionsData.items);
      setBenefitCodes(benefitsData.items);
      setProvinces(provincesData.items);
      setCities(citiesData.items);
      setDiscoveryRuns(discoveryRunsData.items);
      setOutreachQueueItems(outreachQueueData.items);
      setMessageTemplates(messageTemplatesData.items);
      setError(null);
    } catch (loadError) {
      setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar Marketing.' }));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    if (isGeoImporterView) {
      setSection('cities');
    }
  }, [isGeoImporterView]);

  useEffect(() => {
    if (!prospectFiltersOpen) {
      setDraftProspectStatusFilter(prospectStatusFilter);
      setDraftProspectCampaignFilter(prospectCampaignFilter);
      setDraftProspectRegisteredFilter(prospectRegisteredFilter);
      setDraftProspectSourceFilter(prospectSourceFilter);
      setDraftProspectProvinceFilter(prospectProvinceFilter);
      setDraftProspectBusinessTypeFilter(prospectBusinessTypeFilter);
      setDraftProspectHasContactFilter(prospectHasContactFilter);
    }
  }, [prospectBusinessTypeFilter, prospectCampaignFilter, prospectFiltersOpen, prospectHasContactFilter, prospectProvinceFilter, prospectRegisteredFilter, prospectSourceFilter, prospectStatusFilter]);

  useEffect(() => {
    if (!campaignFiltersOpen) {
      setDraftCampaignStatusFilter(campaignStatusFilter);
    }
  }, [campaignFiltersOpen, campaignStatusFilter]);

  const campaignOptions = useMemo(
    () => campaigns.map((campaign) => ({ value: campaign.id, label: `${campaign.code} · ${campaign.name}` })),
    [campaigns],
  );

  const campaignsById = useMemo(() => new Map(campaigns.map((campaign) => [campaign.id, campaign])), [campaigns]);
  const messageTemplatesByChannel = useMemo(() => {
    const map = new Map<MarketingMessageTemplate['channel'], MarketingMessageTemplate[]>();
    for (const template of messageTemplates.filter((item) => item.active)) {
      const current = map.get(template.channel) ?? [];
      current.push(template);
      map.set(template.channel, current);
    }
    return map;
  }, [messageTemplates]);
  const prospectProvinceOptions = useMemo(() => Array.from(new Set(prospects.map((prospect) => prospect.province?.trim()).filter(Boolean) as string[])).sort((left, right) => left.localeCompare(right)), [prospects]);
  const prospectBusinessTypeOptions = useMemo(() => Array.from(new Set(prospects.map((prospect) => prospect.businessType?.trim()).filter(Boolean) as string[])).sort((left, right) => left.localeCompare(right)), [prospects]);
  const latestDiscoveryRunByCityId = useMemo(() => {
    const map = new Map<string, MarketingDiscoveryRun>();
    for (const run of discoveryRuns) {
      if (!map.has(run.city.id)) {
        map.set(run.city.id, run);
      }
    }
    return map;
  }, [discoveryRuns]);
  const outreachQueueItemsByCityId = useMemo(() => {
    const map = new Map<string, MarketingOutreachQueueItem[]>();

    for (const item of outreachQueueItems) {
      const current = map.get(item.cityRecord.id) ?? [];
      if (current.length < 5) {
        current.push(item);
        map.set(item.cityRecord.id, current);
      }
    }

    return map;
  }, [outreachQueueItems]);
  const filteredOutreachQueueItems = useMemo(() => {
    const search = outreachQueueSearch.trim().toLowerCase();

    return outreachQueueItems.filter((item) => {
      const matchesSearch = !search || [item.businessName, item.city, item.province, item.campaignCode].some((value) => value?.toLowerCase().includes(search));
      const matchesCity = outreachQueueCityFilter === 'ALL' || item.cityRecord.id === outreachQueueCityFilter;
      const matchesCampaign = outreachQueueCampaignFilter === 'ALL' || item.campaign?.id === outreachQueueCampaignFilter;
      const matchesChannel = outreachQueueChannelFilter === 'ALL' || item.channel === outreachQueueChannelFilter;
      const matchesStatus = outreachQueueStatusFilter === 'ALL' || item.status === outreachQueueStatusFilter;
      return matchesSearch && matchesCity && matchesCampaign && matchesChannel && matchesStatus;
    });
  }, [outreachQueueCampaignFilter, outreachQueueChannelFilter, outreachQueueCityFilter, outreachQueueItems, outreachQueueSearch, outreachQueueStatusFilter]);
  const filteredMessageTemplates = useMemo(() => {
    const search = templateSearch.trim().toLowerCase();
    return messageTemplates.filter((template) => !search || [template.code, template.name, template.channel].some((value) => value.toLowerCase().includes(search)));
  }, [messageTemplates, templateSearch]);

  const selectedProspect = useMemo(
    () => (selectedProspectId ? prospects.find((prospect) => prospect.id === selectedProspectId) ?? null : null),
    [prospects, selectedProspectId],
  );

  const selectedCampaign = useMemo(
    () => (selectedCampaignId ? campaigns.find((campaign) => campaign.id === selectedCampaignId) ?? null : null),
    [campaigns, selectedCampaignId],
  );

  const selectedProspectAttribution = useMemo(
    () => (selectedProspectId ? attributions.find((item) => item.prospect?.id === selectedProspectId) ?? null : null),
    [attributions, selectedProspectId],
  );

  function resolveProspectRegistered(prospect: MarketingProspect) {
    if (prospect.convertedAccount) {
      return true;
    }

    return attributions.some((attribution) => attribution.prospect?.id === prospect.id);
  }

  function resolveProspectLastContact(prospect: MarketingProspect) {
    return prospect.convertedAt
      || prospect.qualifiedAt
      || prospect.contactedAt
      || prospect.discardedAt
      || prospect.updatedAt
      || prospect.createdAt;
  }

  function buildCampaignShareUrl(campaign: MarketingCampaign) {
    return buildMarketingSiteUrl(campaign.sharePath || `/?campaign=${campaign.code}`);
  }

  function buildProspectSharePath(prospect: MarketingProspect) {
    const campaign = prospect.campaignId ? campaignsById.get(prospect.campaignId) ?? null : null;

    if (campaign) {
      return buildMarketingLandingPath({
        landingPath: campaign.landingPath,
        benefitCode: campaign.defaultBenefitCode?.code ?? undefined,
        campaignCode: campaign.code,
        prospectId: prospect.id,
        utmSource: campaign.utmSource ?? undefined,
        utmMedium: normalizeMarketingUtmMedium(campaign.utmMedium) ?? undefined,
        utmCampaign: campaign.code,
      });
    }

    return buildMarketingLandingPath({ prospectId: prospect.id });
  }

  function buildProspectShareUrl(prospect: MarketingProspect) {
    return buildMarketingSiteUrl(buildProspectSharePath(prospect));
  }

  function openProspectDetail(prospectId: string) {
    clearFeedback();
    setEditingProspectId(null);
    setSelectedProspectId(prospectId);
  }

  function openCampaignDetail(campaignId: string) {
    clearFeedback();
    setEditingCampaignId(null);
    setSelectedCampaignId(campaignId);
  }

  function openCityProspects(city: GeoCity) {
    clearFeedback();
    setProspectSearch(city.name);
    setSection('prospects');
  }

  async function handleRunCityDiscovery(city: GeoCity, force: boolean, createOutreachQueue: boolean) {
    setRunningCityId(city.id);
    setError(null);
    setSavedMessage(null);

    try {
      const reason = force
        ? window.prompt('Motivo de la corrida forzada', 'Buscar nuevos negocios luego de prueba inicial')?.trim() || ''
        : '';

      if (force && !reason) {
        setError('La corrida forzada requiere un motivo.');
        return;
      }

      await api.post(`/system/marketing/discovery/cities/${city.id}/run`, {
        force,
        reason: force ? reason : undefined,
        createOutreachQueue,
        messageTemplateIdsByChannel: createOutreachQueue ? selectedDiscoveryTemplateIdsByChannel : undefined,
      });

      await loadData();
      setSavedMessage(createOutreachQueue
        ? `Discovery manual lanzado para ${city.name} y la cola de outreach quedó preparada.`
        : `Discovery manual lanzado para ${city.name}.`);
    } catch (runError) {
      setError(humanizeApiError(runError, { fallback: 'No pudimos correr el discovery de la ciudad.' }));
    } finally {
      setRunningCityId((current) => (current === city.id ? null : current));
    }
  }

  async function handleGeoImportArgentina(dryRun: boolean) {
    const minPopulation = Number.parseInt(geoImportMinPopulation.trim(), 10);

    if (!Number.isFinite(minPopulation) || minPopulation < 0) {
      setError('Indicá una población mínima válida para la importación geográfica.');
      return;
    }

    setGeoImportRunningPhase(dryRun ? 'dry-run' : 'import');
    setError(null);
    setSavedMessage(null);

    try {
      const { data } = await api.post<ArgentinaGeoImportResult>('/system/marketing/geo/import-argentina', {
        dryRun,
        minPopulation,
        resetOperationalStatuses: geoImportResetOperationalStatuses,
        sampleSize: 12,
      });

      setGeoImportPreview(data);

      if (dryRun) {
        setSavedMessage(`Dry run listo. Ciudades relevadas: ${data.summary.citiesDiscovered}. Con población confiable: ${data.summary.populationMatched}.`);
        return;
      }

      await loadData();
      setSavedMessage(`Importación Argentina finalizada. Provincias creadas: ${data.summary.provincesCreated}. Ciudades creadas: ${data.summary.citiesCreated}.`);
    } catch (importError) {
      setError(humanizeApiError(importError, { fallback: dryRun ? 'No pudimos ejecutar el dry run geográfico.' : 'No pudimos importar la base geográfica de Argentina.' }));
    } finally {
      setGeoImportRunningPhase(null);
    }
  }

  async function handleConfirmGeoImportArgentina() {
    const accepted = window.confirm('Se va a ejecutar la importación real de localidades Argentina. Esto actualizará provincias y ciudades existentes.');
    if (!accepted) {
      return;
    }

    await handleGeoImportArgentina(false);
  }

  function openGeoImporterView() {
    clearFeedback();
    void navigate('/app/sistema/marketing/importador-geografico');
  }

  function closeGeoImporterView() {
    clearFeedback();
    void navigate('/app/sistema/marketing');
  }

  function openOutreachSection() {
    clearFeedback();
    setSection('outreach');
    if (isGeoImporterView) {
      void navigate('/app/sistema/marketing');
    }
  }

  async function handleUpdateOutreachQueueItemStatus(item: MarketingOutreachQueueItem, status: MarketingOutreachQueueItem['status'], presetErrorMessage?: string | null) {
    setUpdatingOutreachQueueItemId(item.id);
    setError(null);
    setSavedMessage(null);

    try {
      const errorMessage = presetErrorMessage !== undefined
        ? presetErrorMessage
        : status === 'FAILED' || status === 'SKIPPED' || status === 'CANCELLED'
          ? window.prompt('Motivo opcional para el cambio de estado', item.errorMessage || '')?.trim() || ''
          : '';

      await api.patch(`/system/marketing/outreach-queue/${item.id}/status`, {
        status,
        errorMessage: errorMessage || null,
      });

      await loadData();
      setSavedMessage(`Outreach actualizado para ${item.prospect.businessName || item.prospect.fullName}.`);
    } catch (updateError) {
      setError(humanizeApiError(updateError, { fallback: 'No pudimos actualizar el item de outreach.' }));
    } finally {
      setUpdatingOutreachQueueItemId((current) => (current === item.id ? null : current));
    }
  }

  async function handleCopyOutreachLink(item: MarketingOutreachQueueItem) {
    await navigator.clipboard.writeText(item.shareLink);
    setCopiedOutreachLinkItemId(item.id);
    window.setTimeout(() => setCopiedOutreachLinkItemId((current) => (current === item.id ? null : current)), 1200);
  }

  async function handleCopyOutreachMessage(item: MarketingOutreachQueueItem) {
    await navigator.clipboard.writeText(item.renderedMessage);
    setCopiedOutreachMessageItemId(item.id);
    window.setTimeout(() => setCopiedOutreachMessageItemId((current) => (current === item.id ? null : current)), 1200);
  }

  async function handleMarkOutreachManualRequired(item: MarketingOutreachQueueItem) {
    await handleUpdateOutreachQueueItemStatus(item, 'SKIPPED', 'MANUAL_REQUIRED');
  }

  async function handleMarkOutreachDoNotContact(item: MarketingOutreachQueueItem) {
    await handleUpdateOutreachQueueItemStatus(item, 'CANCELLED', 'DO_NOT_CONTACT');
  }

  function startCreateProspect() {
    clearFeedback();
    setSection('prospects');
    setSelectedProspectId(null);
    setEditingProspectId(NEW_RECORD_ID);
    setProspectForm(emptyProspectForm);
  }

  function startEditProspect(prospect: MarketingProspect) {
    clearFeedback();
    setSection('prospects');
    setSelectedProspectId(null);
    setEditingProspectId(prospect.id);
    setProspectForm({
      fullName: prospect.fullName,
      businessName: prospect.businessName || '',
      businessType: prospect.businessType || '',
      instagram: prospect.instagram || '',
      website: prospect.website || '',
      facebookUrl: prospect.facebookUrl || '',
      tiktokUrl: prospect.tiktokUrl || '',
      city: prospect.city || '',
      province: prospect.province || '',
      country: prospect.country || '',
      whatsapp: prospect.whatsapp || '',
      email: prospect.email || '',
      presentation: prospect.presentation || '',
      notes: prospect.notes || '',
      source: prospect.source,
      status: prospect.status,
      campaignId: prospect.campaignId || '',
    });
  }

  function closeProspectEditor() {
    clearFeedback();
    setEditingProspectId(null);
    setProspectForm(emptyProspectForm);
  }

  function startCreateCampaign() {
    clearFeedback();
    setSection('campaigns');
    setSelectedCampaignId(null);
    setEditingCampaignId(NEW_RECORD_ID);
    setCampaignForm(emptyCampaignForm);
  }

  function startEditCampaign(campaign: MarketingCampaign) {
    clearFeedback();
    setSection('campaigns');
    setSelectedCampaignId(null);
    setEditingCampaignId(campaign.id);
    setCampaignForm({
      code: campaign.code,
      name: campaign.name,
      description: campaign.description || '',
      status: campaign.status,
      channel: campaign.channel || '',
      utmSource: campaign.utmSource || '',
      utmMedium: campaign.utmMedium || '',
      landingPath: campaign.landingPath || '',
      defaultBenefitCodeId: campaign.defaultBenefitCode?.id || '',
      startsAt: toDateTimeLocalValue(campaign.startsAt),
      endsAt: toDateTimeLocalValue(campaign.endsAt),
      notes: campaign.notes || '',
    });
  }

  function closeCampaignEditor() {
    clearFeedback();
    setEditingCampaignId(null);
    setCampaignForm(emptyCampaignForm);
  }

  function startCreateTemplate() {
    clearFeedback();
    setSection('templates');
    setEditingTemplateId(NEW_RECORD_ID);
    setPreviewTemplateId(null);
    setTemplateForm(emptyTemplateForm);
  }

  function startEditTemplate(template: MarketingMessageTemplate) {
    clearFeedback();
    setSection('templates');
    setEditingTemplateId(template.id);
    setPreviewTemplateId(null);
    setTemplateForm({
      code: template.code,
      name: template.name,
      channel: template.channel,
      active: template.active,
      isDefault: template.isDefault,
      subjectTemplate: template.subjectTemplate || '',
      bodyTemplate: template.bodyTemplate,
      notes: template.notes || '',
    });
  }

  function closeTemplateEditor() {
    clearFeedback();
    setEditingTemplateId(null);
    setTemplateForm(emptyTemplateForm);
  }

  async function submitTemplateForm() {
    setSavingTemplate(true);
    setError(null);
    setSavedMessage(null);

    try {
      const payload = {
        code: templateForm.code,
        name: templateForm.name,
        channel: templateForm.channel,
        active: templateForm.active,
        isDefault: templateForm.isDefault,
        subjectTemplate: templateForm.subjectTemplate || null,
        bodyTemplate: templateForm.bodyTemplate,
        notes: templateForm.notes || null,
      };

      if (editingTemplateId && editingTemplateId !== NEW_RECORD_ID) {
        await api.patch(`/system/marketing/message-templates/${editingTemplateId}`, payload);
        closeTemplateEditor();
        await loadData();
      } else {
        const { data: created } = await api.post<MarketingMessageTemplate>('/system/marketing/message-templates', payload);
        setMessageTemplates((current) => mergeRecordById(current, created));
        setEditingTemplateId(null);
        setTemplateForm(emptyTemplateForm);
        setPreviewTemplateId(created.id);
        setSavedMessage('Template guardado correctamente.');
      }
    } catch (submitError) {
      setError(humanizeApiError(submitError, { fallback: editingTemplateId === NEW_RECORD_ID ? 'No pudimos crear el template.' : 'No pudimos actualizar el template.' }));
    } finally {
      setSavingTemplate(false);
    }
  }

  async function handleToggleTemplateActive(template: MarketingMessageTemplate) {
    setError(null);
    setSavedMessage(null);

    try {
      await api.patch(`/system/marketing/message-templates/${template.id}`, { active: !template.active });
      await loadData();
    } catch (updateError) {
      setError(humanizeApiError(updateError, { fallback: 'No pudimos actualizar el estado del template.' }));
    }
  }

  async function handleSetTemplateDefault(template: MarketingMessageTemplate) {
    if (template.isDefault) {
      return;
    }

    setError(null);
    setSavedMessage(null);

    try {
      await api.patch(`/system/marketing/message-templates/${template.id}`, { isDefault: true, active: true });
      await loadData();
    } catch (updateError) {
      setError(humanizeApiError(updateError, { fallback: 'No pudimos marcar el template como default.' }));
    }
  }

  async function handleSaveTemplateDefaults() {
    setError(null);
    setSavedMessage(null);

    try {
      for (const channel of outreachChannelOptions) {
        const targetId = templateDefaultsDraft[channel] || null;
        const currentId = defaultTemplateByChannel.get(channel)?.id || null;

        if (!targetId || targetId === currentId) {
          continue;
        }

        await api.patch(`/system/marketing/message-templates/${targetId}`, { isDefault: true, active: true });
      }

      await loadData();
      setSavedMessage('Defaults por canal guardados correctamente.');
    } catch (updateError) {
      setError(humanizeApiError(updateError, { fallback: 'No pudimos guardar los defaults por canal.' }));
    }
  }

  function handleDiscoveryTemplateSelection(channel: MarketingMessageTemplate['channel'], templateId: string) {
    setSelectedDiscoveryTemplateIdsByChannel((current) => {
      if (!templateId) {
        const next = { ...current };
        delete next[channel];
        return next;
      }

      return {
        ...current,
        [channel]: templateId,
      };
    });
  }

  async function handleCopyCampaignLink(campaign: MarketingCampaign) {
    await navigator.clipboard.writeText(buildCampaignShareUrl(campaign));
    setCopiedCampaignId(campaign.id);
    window.setTimeout(() => setCopiedCampaignId((current) => (current === campaign.id ? null : current)), 1200);
  }

  async function handleCopyProspectLink(prospect: MarketingProspect) {
    await navigator.clipboard.writeText(buildProspectShareUrl(prospect));
    setCopiedProspectId(prospect.id);
    window.setTimeout(() => setCopiedProspectId((current) => (current === prospect.id ? null : current)), 1200);
  }

  async function submitProspectForm() {
    setSavingProspect(true);
    setError(null);
    setSavedMessage(null);

    try {
      const payload = {
        fullName: prospectForm.fullName.trim(),
        businessName: prospectForm.businessName || null,
        businessType: prospectForm.businessType || null,
        instagram: prospectForm.instagram || null,
        website: prospectForm.website || null,
        facebookUrl: prospectForm.facebookUrl || null,
        tiktokUrl: prospectForm.tiktokUrl || null,
        city: prospectForm.city || null,
        province: prospectForm.province || null,
        country: prospectForm.country || null,
        whatsapp: prospectForm.whatsapp || null,
        email: prospectForm.email || null,
        presentation: prospectForm.presentation || null,
        notes: prospectForm.notes || null,
        source: prospectForm.source,
        status: prospectForm.status,
        campaignId: prospectForm.campaignId || null,
      };

      if (editingProspectId && editingProspectId !== NEW_RECORD_ID) {
        await api.patch(`/system/marketing/prospects/${editingProspectId}`, payload);
        closeProspectEditor();
        await loadData();
      } else {
        const { data: created } = await api.post<MarketingProspect>('/system/marketing/prospects', payload);
        setProspects((current) => mergeRecordById(current, created));
        setEditingProspectId(null);
        setProspectForm(emptyProspectForm);
        setSelectedProspectId(created.id);
        setError(null);
        setSavedMessage('Prospecto guardado correctamente.');
      }
    } catch (submitError) {
      setError(humanizeApiError(submitError, { fallback: editingProspectId === NEW_RECORD_ID ? 'No pudimos crear el prospecto.' : 'No pudimos actualizar el prospecto.' }));
    } finally {
      setSavingProspect(false);
    }
  }

  async function submitCampaignForm() {
    setSavingCampaign(true);
    setError(null);
    setSavedMessage(null);

    try {
      const payload = {
        code: campaignForm.code,
        name: campaignForm.name,
        description: campaignForm.description || null,
        status: campaignForm.status,
        channel: campaignForm.channel || null,
        utmSource: campaignForm.utmSource || null,
        utmMedium: normalizeMarketingUtmMedium(campaignForm.utmMedium),
        landingPath: campaignForm.landingPath || null,
        defaultBenefitCodeId: campaignForm.defaultBenefitCodeId || null,
        startsAt: toIsoDateTimeOrNull(campaignForm.startsAt),
        endsAt: toIsoDateTimeOrNull(campaignForm.endsAt),
        notes: campaignForm.notes || null,
      };

      if (editingCampaignId && editingCampaignId !== NEW_RECORD_ID) {
        await api.patch(`/system/marketing/campaigns/${editingCampaignId}`, payload);
        closeCampaignEditor();
        await loadData();
      } else {
        const { data: created } = await api.post<MarketingCampaign>('/system/marketing/campaigns', payload);
        setCampaigns((current) => mergeRecordById(current, created));
        setEditingCampaignId(null);
        setCampaignForm(emptyCampaignForm);
        setSelectedCampaignId(created.id);
        setError(null);
        setSavedMessage('Campaña guardada correctamente.');
      }
    } catch (submitError) {
      setError(humanizeApiError(submitError, { fallback: editingCampaignId === NEW_RECORD_ID ? 'No pudimos crear la campaña.' : 'No pudimos actualizar la campaña.' }));
    } finally {
      setSavingCampaign(false);
    }
  }

  async function handleProspectStatusChange(prospect: MarketingProspect, status: ProspectStatus) {
    if (status === prospect.status) {
      return;
    }

    setUpdatingProspectId(prospect.id);
    setError(null);

    try {
      await api.patch(`/system/marketing/prospects/${prospect.id}`, { status });
      await loadData();
    } catch (updateError) {
      setError(humanizeApiError(updateError, { fallback: 'No pudimos actualizar el estado del prospecto.' }));
    } finally {
      setUpdatingProspectId(null);
    }
  }

  async function handleCampaignStatusChange(campaign: MarketingCampaign, status: CampaignStatus) {
    if (status === campaign.status) {
      return;
    }

    setUpdatingCampaignId(campaign.id);
    setError(null);

    try {
      await api.patch(`/system/marketing/campaigns/${campaign.id}`, { status });
      await loadData();
    } catch (updateError) {
      setError(humanizeApiError(updateError, { fallback: 'No pudimos actualizar el estado de la campaña.' }));
    } finally {
      setUpdatingCampaignId(null);
    }
  }

  const filteredProspects = useMemo(() => {
    const search = prospectSearch.trim().toLowerCase();

    return prospects.filter((prospect) => {
      const registered = resolveProspectRegistered(prospect);
      const matchesSearch = !search || [prospect.businessName, prospect.instagram, prospect.city, prospect.fullName, prospect.province, prospect.businessType].some((value) => value?.toLowerCase().includes(search));
      const matchesStatus = prospectStatusFilter === 'ALL' || prospect.status === prospectStatusFilter;
      const matchesCampaign = prospectCampaignFilter === 'ALL' || prospect.campaignId === prospectCampaignFilter;
      const matchesSource = prospectSourceFilter === 'ALL' || prospect.source === prospectSourceFilter;
      const matchesProvince = prospectProvinceFilter === 'ALL' || prospect.province === prospectProvinceFilter;
      const matchesBusinessType = prospectBusinessTypeFilter === 'ALL' || prospect.businessType === prospectBusinessTypeFilter;
      const matchesHasContact = prospectHasContactFilter === 'ALL'
        || (prospectHasContactFilter === 'YES' && Boolean(prospect.hasContact))
        || (prospectHasContactFilter === 'NO' && !prospect.hasContact);
      const matchesRegistered = prospectRegisteredFilter === 'ALL'
        || (prospectRegisteredFilter === 'YES' && registered)
        || (prospectRegisteredFilter === 'NO' && !registered);

      return matchesSearch && matchesStatus && matchesCampaign && matchesSource && matchesProvince && matchesBusinessType && matchesHasContact && matchesRegistered;
    });
  }, [attributions, prospectBusinessTypeFilter, prospectCampaignFilter, prospectHasContactFilter, prospectProvinceFilter, prospectRegisteredFilter, prospectSearch, prospectSourceFilter, prospectStatusFilter, prospects]);

  const filteredCampaigns = useMemo(() => {
    const search = campaignSearch.trim().toLowerCase();

    return campaigns.filter((campaign) => {
      const matchesSearch = !search || [campaign.name, campaign.code].some((value) => value.toLowerCase().includes(search));
      const matchesStatus = campaignStatusFilter === 'ALL' || campaign.status === campaignStatusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [campaignSearch, campaignStatusFilter, campaigns]);

  const filteredCities = useMemo(() => {
    const search = citySearch.trim().toLowerCase();

    return cities.filter((city) => {
      const matchesSearch = !search || [city.name, city.province.name, city.slug].some((value) => value.toLowerCase().includes(search));
      const matchesProvince = cityProvinceFilter === 'ALL' || city.province.id === cityProvinceFilter;
      const matchesDiscovery = cityDiscoveryFilter === 'ALL' || city.discoveryStatus === cityDiscoveryFilter;
      const matchesEligible = cityEligibleFilter === 'ALL'
        || (cityEligibleFilter === 'YES' && city.eligibleForLaunch)
        || (cityEligibleFilter === 'NO' && !city.eligibleForLaunch);

      return matchesSearch && matchesProvince && matchesDiscovery && matchesEligible;
    });
  }, [cities, cityDiscoveryFilter, cityEligibleFilter, cityProvinceFilter, citySearch]);

  const citySummary = useMemo(() => ({
    eligible: cities.filter((city) => city.eligibleForLaunch).length,
    withoutPopulation: cities.filter((city) => city.population == null).length,
    processed: cities.filter((city) => city.discoveryRunCount > 0 || city.discoveryStatus !== 'NOT_DISCOVERED' || city.outreachStatus !== 'NOT_STARTED').length,
    pendingDiscovery: cities.filter((city) => city.discoveryStatus === 'NOT_DISCOVERED').length,
    contacting: cities.filter((city) => city.outreachStatus === 'READY' || city.outreachStatus === 'CONTACTING').length,
    exhausted: cities.filter((city) => city.outreachStatus === 'EXHAUSTED').length,
  }), [cities]);

  const filteredCitiesWithPopulation = useMemo(() => {
    const minimumPopulation = Number.parseInt(geoImportMinPopulation.trim(), 10);
    const hasMinimumPopulation = Number.isFinite(minimumPopulation) && minimumPopulation > 0;

    return filteredCities.filter((city) => !hasMinimumPopulation || (city.population ?? 0) >= minimumPopulation);
  }, [filteredCities, geoImportMinPopulation]);

  const outreachChannelOptions = useMemo(() => ['WHATSAPP', 'PHONE', 'INSTAGRAM', 'EMAIL'] as const, []);
  const defaultTemplateByChannel = useMemo(() => {
    const map = new Map<MarketingMessageTemplate['channel'], MarketingMessageTemplate>();
    for (const template of messageTemplates) {
      if (template.isDefault) {
        map.set(template.channel, template);
      }
    }
    return map;
  }, [messageTemplates]);
  const [templateDefaultsDraft, setTemplateDefaultsDraft] = useState<Partial<Record<MarketingMessageTemplate['channel'], string>>>({});

  useEffect(() => {
    setTemplateDefaultsDraft({
      WHATSAPP: defaultTemplateByChannel.get('WHATSAPP')?.id || '',
      PHONE: defaultTemplateByChannel.get('PHONE')?.id || '',
      INSTAGRAM: defaultTemplateByChannel.get('INSTAGRAM')?.id || '',
      EMAIL: defaultTemplateByChannel.get('EMAIL')?.id || '',
    });
  }, [defaultTemplateByChannel]);

  const templateDefaultsDirty = useMemo(() => (
    (templateDefaultsDraft.WHATSAPP || '') !== (defaultTemplateByChannel.get('WHATSAPP')?.id || '')
    || (templateDefaultsDraft.PHONE || '') !== (defaultTemplateByChannel.get('PHONE')?.id || '')
    || (templateDefaultsDraft.INSTAGRAM || '') !== (defaultTemplateByChannel.get('INSTAGRAM')?.id || '')
    || (templateDefaultsDraft.EMAIL || '') !== (defaultTemplateByChannel.get('EMAIL')?.id || '')
  ), [defaultTemplateByChannel, templateDefaultsDraft]);

  const selectedCampaignProspects = useMemo(
    () => (selectedCampaign ? prospects.filter((prospect) => prospect.campaignId === selectedCampaign.id) : []),
    [prospects, selectedCampaign],
  );

  const prospectFiltersActiveCount = Number(prospectStatusFilter !== 'ALL') + Number(prospectCampaignFilter !== 'ALL') + Number(prospectRegisteredFilter !== 'ALL') + Number(prospectSourceFilter !== 'ALL') + Number(prospectProvinceFilter !== 'ALL') + Number(prospectBusinessTypeFilter !== 'ALL') + Number(prospectHasContactFilter !== 'ALL');
  const campaignFiltersActiveCount = Number(campaignStatusFilter !== 'ALL');
  const prospectListMode = !selectedProspectId && !editingProspectId;
  const campaignListMode = !selectedCampaignId && !editingCampaignId;

  useMobileOperationalChrome(
    useMemo(() => {
      if (!isMobileLayout) {
        return null;
      }

      const listMode = section === 'prospects' ? prospectListMode : section === 'campaigns' ? campaignListMode : section === 'templates' ? !editingTemplateId : true;
      const filtersOpen = section === 'prospects' ? prospectFiltersOpen : section === 'campaigns' ? campaignFiltersOpen : false;
      const activeCount = section === 'prospects' ? prospectFiltersActiveCount : section === 'campaigns' ? campaignFiltersActiveCount : 0;

      const prospectFiltersContent = (
        <div className="space-y-4">
          <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Estado</p>
            <p className="mt-2 text-sm text-stone-600">Responde: a quién escribí y en qué estado está el contacto.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {(['ALL', 'NEW', 'CONTACTED', 'QUALIFIED', 'CONVERTED', 'DISCARDED'] as const).map((option) => (
                <button key={option} type="button" className={filterChipClass(draftProspectStatusFilter === option)} onClick={() => setDraftProspectStatusFilter(option)}>
                  {option === 'ALL' ? 'Todos' : prospectStatusLabel(option)}
                </button>
              ))}
            </div>
          </div>

          <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Campaña</span>
            <span className="mt-2 block text-sm text-stone-600">Responde: desde qué campaña salió el link.</span>
            <select className="mt-3 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none" value={draftProspectCampaignFilter} onChange={(event) => setDraftProspectCampaignFilter(event.target.value)}>
              <option value="ALL">Todas las campañas</option>
              {campaignOptions.map((campaign) => (
                <option key={campaign.value} value={campaign.value}>{campaign.label}</option>
              ))}
            </select>
          </label>

          <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Origen</span>
            <select className="mt-3 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none" value={draftProspectSourceFilter} onChange={(event) => setDraftProspectSourceFilter(event.target.value as ProspectSourceFilter)}>
              <option value="ALL">Todos los orígenes</option>
              <option value="MANUAL">Manual</option>
              <option value="PUBLIC_CONTACT">Contacto público</option>
              <option value="IMPORT">Importado</option>
              <option value="GOOGLE_PLACES">Google Places</option>
              <option value="OTHER">Otro</option>
            </select>
          </label>

          <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Provincia</span>
            <select className="mt-3 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none" value={draftProspectProvinceFilter} onChange={(event) => setDraftProspectProvinceFilter(event.target.value)}>
              <option value="ALL">Todas las provincias</option>
              {prospectProvinceOptions.map((province) => (
                <option key={province} value={province}>{province}</option>
              ))}
            </select>
          </label>

          <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Tipo</span>
            <select className="mt-3 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none" value={draftProspectBusinessTypeFilter} onChange={(event) => setDraftProspectBusinessTypeFilter(event.target.value)}>
              <option value="ALL">Todos los tipos</option>
              {prospectBusinessTypeOptions.map((businessType) => (
                <option key={businessType} value={businessType}>{businessType}</option>
              ))}
            </select>
          </label>

          <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Contacto</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {(['ALL', 'YES', 'NO'] as const).map((option) => (
                <button key={option} type="button" className={filterChipClass(draftProspectHasContactFilter === option)} onClick={() => setDraftProspectHasContactFilter(option)}>
                  {option === 'ALL' ? 'Todos' : option === 'YES' ? 'Con contacto' : 'Sin contacto'}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Registrado</p>
            <p className="mt-2 text-sm text-stone-600">Responde: quién terminó convirtiendo en registro.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {(['ALL', 'YES', 'NO'] as const).map((option) => (
                <button key={option} type="button" className={filterChipClass(draftProspectRegisteredFilter === option)} onClick={() => setDraftProspectRegisteredFilter(option)}>
                  {option === 'ALL' ? 'Todos' : option === 'YES' ? 'Sí' : 'No'}
                </button>
              ))}
            </div>
          </div>
        </div>
      );

      const campaignFiltersContent = (
        <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Estado</p>
          <p className="mt-2 text-sm text-stone-600">Responde: qué campañas siguen activas, pausadas o en draft.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(['ALL', 'DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED'] as const).map((option) => (
              <button key={option} type="button" className={filterChipClass(draftCampaignStatusFilter === option)} onClick={() => setDraftCampaignStatusFilter(option)}>
                {option === 'ALL' ? 'Todas' : campaignStatusLabel(option)}
              </button>
            ))}
          </div>
        </div>
      );

      return {
        title: section === 'prospects'
          ? editingProspectId
            ? (editingProspectId === NEW_RECORD_ID ? 'Nuevo prospecto' : 'Editar prospecto')
            : selectedProspectId
              ? 'Detalle prospecto'
              : 'Prospectos'
          : section === 'campaigns'
            ? editingCampaignId
              ? (editingCampaignId === NEW_RECORD_ID ? 'Nueva campaña' : 'Editar campaña')
              : selectedCampaignId
                ? 'Detalle campaña'
                : 'Campañas'
            : section === 'outreach'
              ? 'Outreach'
            : section === 'templates'
              ? editingTemplateId
                ? (editingTemplateId === NEW_RECORD_ID ? 'Nuevo template' : 'Editar template')
                : 'Templates'
              : 'Ciudades',
        actions: listMode && section !== 'cities' && section !== 'outreach' ? (
          <>
            {section !== 'templates' ? (
              <button type="button" className="rounded-2xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-700" onClick={() => {
                if (section === 'prospects') {
                  setProspectFiltersOpen(true);
                } else {
                  setCampaignFiltersOpen(true);
                }
              }}>
                Filtros{activeCount ? ` (${activeCount})` : ''}
              </button>
            ) : null}
            <button type="button" className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white" onClick={() => {
              if (section === 'prospects') {
                startCreateProspect();
              } else if (section === 'campaigns') {
                startCreateCampaign();
              } else if (section === 'templates') {
                startCreateTemplate();
              } else {
                startCreateCampaign();
              }
            }}>
              {section === 'prospects' ? 'Nuevo prospecto' : section === 'campaigns' ? 'Nueva campaña' : 'Nuevo template'}
            </button>
          </>
        ) : undefined,
        filtersSheet: !listMode || section === 'cities' || section === 'templates' || section === 'outreach' ? null : {
          open: filtersOpen,
          title: section === 'prospects' ? 'Filtros de prospectos' : 'Filtros de campañas',
          description: section === 'prospects'
            ? 'Ahora podés acotar discovery por origen, provincia, tipo y disponibilidad de contacto además del estado comercial.'
            : 'Campañas mantiene una lista simple: nombre, código, estado y beneficio asociado.',
          content: section === 'prospects' ? prospectFiltersContent : campaignFiltersContent,
          activeCount,
          onApply: () => {
            if (section === 'prospects') {
              setProspectStatusFilter(draftProspectStatusFilter);
              setProspectCampaignFilter(draftProspectCampaignFilter);
              setProspectRegisteredFilter(draftProspectRegisteredFilter);
              setProspectSourceFilter(draftProspectSourceFilter);
              setProspectProvinceFilter(draftProspectProvinceFilter);
              setProspectBusinessTypeFilter(draftProspectBusinessTypeFilter);
              setProspectHasContactFilter(draftProspectHasContactFilter);
              setProspectFiltersOpen(false);
            } else {
              setCampaignStatusFilter(draftCampaignStatusFilter);
              setCampaignFiltersOpen(false);
            }
          },
          onClear: () => {
            if (section === 'prospects') {
              setDraftProspectStatusFilter('ALL');
              setDraftProspectCampaignFilter('ALL');
              setDraftProspectRegisteredFilter('ALL');
              setDraftProspectSourceFilter('ALL');
              setDraftProspectProvinceFilter('ALL');
              setDraftProspectBusinessTypeFilter('ALL');
              setDraftProspectHasContactFilter('ALL');
            } else {
              setDraftCampaignStatusFilter('ALL');
            }
          },
          onClose: () => {
            if (section === 'prospects') {
              setDraftProspectStatusFilter(prospectStatusFilter);
              setDraftProspectCampaignFilter(prospectCampaignFilter);
              setDraftProspectRegisteredFilter(prospectRegisteredFilter);
              setDraftProspectSourceFilter(prospectSourceFilter);
              setDraftProspectProvinceFilter(prospectProvinceFilter);
              setDraftProspectBusinessTypeFilter(prospectBusinessTypeFilter);
              setDraftProspectHasContactFilter(prospectHasContactFilter);
              setProspectFiltersOpen(false);
            } else {
              setDraftCampaignStatusFilter(campaignStatusFilter);
              setCampaignFiltersOpen(false);
            }
          },
          clearDisabled: section === 'prospects'
            ? draftProspectStatusFilter === 'ALL' && draftProspectCampaignFilter === 'ALL' && draftProspectRegisteredFilter === 'ALL' && draftProspectSourceFilter === 'ALL' && draftProspectProvinceFilter === 'ALL' && draftProspectBusinessTypeFilter === 'ALL' && draftProspectHasContactFilter === 'ALL'
            : draftCampaignStatusFilter === 'ALL',
        },
      };
    }, [campaignFiltersActiveCount, campaignFiltersOpen, campaignListMode, campaignOptions, campaignStatusFilter, draftCampaignStatusFilter, draftProspectBusinessTypeFilter, draftProspectCampaignFilter, draftProspectHasContactFilter, draftProspectProvinceFilter, draftProspectRegisteredFilter, draftProspectSourceFilter, draftProspectStatusFilter, editingCampaignId, editingProspectId, editingTemplateId, isMobileLayout, prospectBusinessTypeOptions, prospectCampaignFilter, prospectFiltersActiveCount, prospectFiltersOpen, prospectHasContactFilter, prospectListMode, prospectProvinceFilter, prospectProvinceOptions, prospectRegisteredFilter, prospectSourceFilter, prospectStatusFilter, section, selectedCampaignId, selectedProspectId]),
  );

  if (loading) {
    return <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500">Cargando Marketing...</div>;
  }

  return (
    <div className="space-y-5">
      <SystemBreadcrumb items={isGeoImporterView ? ['Superadmin', 'Operación', 'Marketing', 'Importador geográfico'] : ['Superadmin', 'Operación', 'Marketing']} />
      <SystemPageHeader title={isGeoImporterView ? 'Importador geográfico' : 'Marketing'} description={isGeoImporterView ? 'Herramienta administrativa separada para importar localidades sin mezclar la operación diaria de ciudades, templates y outreach.' : 'Vista operativa mobile-first para saber rápido a quién se escribió, con qué campaña, qué beneficio se compartió y quién terminó registrándose.'} />

      {savedMessage ? <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{savedMessage}</div> : null}
      {error ? <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

      {!isGeoImporterView ? (
      <section className="rounded-[1.75rem] border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap gap-3">
          <button type="button" className={sectionButtonClass(section === 'prospects')} onClick={() => {
            clearFeedback();
            setSection('prospects');
          }}>Prospectos</button>
          <button type="button" className={sectionButtonClass(section === 'campaigns')} onClick={() => {
            clearFeedback();
            setSection('campaigns');
          }}>Campañas</button>
          <button type="button" className={sectionButtonClass(section === 'cities')} onClick={() => {
            clearFeedback();
            setSection('cities');
          }}>Ciudades</button>
          <button type="button" className={sectionButtonClass(section === 'templates')} onClick={() => {
            clearFeedback();
            setSection('templates');
          }}>Templates</button>
          <button type="button" className={sectionButtonClass(section === 'outreach')} onClick={() => {
            openOutreachSection();
          }}>Outreach</button>
        </div>
      </section>
      ) : null}

        {isGeoImporterView ? (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-[1.5rem] border border-stone-200 bg-white px-4 py-4 shadow-sm">
              <div>
                <h2 className="font-display text-2xl text-ink">Importador geográfico</h2>
                <p className="mt-1 text-sm text-stone-600">Carga localidades de Argentina y actualiza la base geográfica existente. La elegibilidad se trabaja después desde Ciudades.</p>
              </div>
              <button type="button" onClick={closeGeoImporterView} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 transition hover:bg-stone-50"><ArrowLeft size={14} /> Volver a Ciudades</button>
            </div>

            <section className="rounded-[1.5rem] border border-stone-200 bg-white p-4 shadow-sm">
              <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-600">Provincias relevadas: <span className="font-semibold text-ink">{geoImportPreview?.summary.provincesDiscovered ?? provinces.length}</span></div>
                <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-600">Localidades relevadas: <span className="font-semibold text-ink">{geoImportPreview?.summary.citiesDiscovered ?? cities.length}</span></div>
                <label className="flex items-center gap-3 rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-3 text-sm font-medium text-stone-700 xl:col-span-1">
                  <input type="checkbox" checked={geoImportResetOperationalStatuses} onChange={(event) => setGeoImportResetOperationalStatuses(event.target.checked)} /> Resetear estados operativos
                </label>
                <div className="flex flex-wrap gap-3 xl:justify-end">
                  <button type="button" disabled={geoImportRunningPhase !== null} onClick={() => void handleGeoImportArgentina(true)} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 transition hover:bg-stone-50 disabled:opacity-60"><Play size={14} /> {geoImportRunningPhase === 'dry-run' ? 'Ejecutando preview...' : 'Preview importación'}</button>
                  <button type="button" disabled={geoImportRunningPhase !== null || geoImportPreview == null} onClick={() => void handleConfirmGeoImportArgentina()} className="inline-flex items-center gap-2 rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{geoImportRunningPhase === 'import' ? 'Importando...' : 'Importar localidades Argentina'}</button>
                </div>
              </div>

              {geoImportPreview ? (
                <details className="mt-4 rounded-[1.25rem] border border-stone-200 bg-stone-50 p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-ink">Detalle técnico del preview</summary>
                  <div className="mt-4 space-y-4 text-sm text-stone-600">
                    <div className="grid gap-3 lg:grid-cols-4">
                      <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3">Catálogo con match: <span className="font-semibold text-ink">{geoImportPreview.summary.catalogMatched}</span></div>
                      <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3">Catálogo ambiguo: <span className="font-semibold text-ink">{geoImportPreview.summary.catalogAmbiguous}</span></div>
                      <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3">Población matched: <span className="font-semibold text-ink">{geoImportPreview.summary.populationMatched}</span></div>
                      <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3">Población faltante/ambigua: <span className="font-semibold text-ink">{geoImportPreview.summary.populationMissing + geoImportPreview.summary.populationAmbiguous}</span></div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="min-w-full border-separate border-spacing-0 text-left text-xs text-stone-600">
                        <thead>
                          <tr>
                            <th className="border-b border-stone-200 px-3 py-3 font-semibold text-stone-500">Provincia</th>
                            <th className="border-b border-stone-200 px-3 py-3 font-semibold text-stone-500">Localidad</th>
                            <th className="border-b border-stone-200 px-3 py-3 font-semibold text-stone-500">INDEC</th>
                            <th className="border-b border-stone-200 px-3 py-3 font-semibold text-stone-500">Población</th>
                            <th className="border-b border-stone-200 px-3 py-3 font-semibold text-stone-500">Tier</th>
                            <th className="border-b border-stone-200 px-3 py-3 font-semibold text-stone-500">Escritura</th>
                          </tr>
                        </thead>
                        <tbody>
                          {geoImportPreview.sampleCities.map((item) => (
                            <tr key={`${item.province}-${item.city}-${item.indecCode || item.georefId || 'sin-codigo'}`}>
                              <td className="border-b border-stone-100 px-3 py-3">{item.province}</td>
                              <td className="border-b border-stone-100 px-3 py-3">{item.city}</td>
                              <td className="border-b border-stone-100 px-3 py-3">{item.indecCode || 'Sin match'}</td>
                              <td className="border-b border-stone-100 px-3 py-3">{item.population != null ? item.population.toLocaleString('es-AR') : 'Sin población'}</td>
                              <td className="border-b border-stone-100 px-3 py-3">{item.marketTier}</td>
                              <td className="border-b border-stone-100 px-3 py-3">{item.existing ? 'Actualiza' : 'Crea'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </details>
              ) : null}
            </section>
          </div>
        ) : section === 'prospects' ? (
          <div className="mt-4 space-y-4">
            {prospectListMode ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-4">
                  <div>
                    <h2 className="font-display text-2xl text-ink">Prospectos</h2>
                    <p className="mt-1 text-sm text-stone-600">Lista operativa para saber a quién se escribió, desde qué campaña y quién terminó registrándose.</p>
                  </div>
                  {!isMobileLayout ? <button type="button" onClick={startCreateProspect} className="rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white">Nuevo prospecto</button> : null}
                </div>

                <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
                  <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500"><Search size={14} /> Buscar</span>
                  <input type="search" value={prospectSearch} onChange={(event) => setProspectSearch(event.target.value)} className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none" placeholder="Nombre comercial, Instagram o ciudad" />
                </label>

                {!isMobileLayout ? (
                  <div className="hidden rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4 lg:block">
                    <div className="grid gap-3 lg:grid-cols-3 xl:grid-cols-4">
                      <label className="text-sm text-stone-700">
                        <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Estado</span>
                        <select className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3" value={prospectStatusFilter} onChange={(event) => setProspectStatusFilter(event.target.value as ProspectStatusFilter)}>
                          <option value="ALL">Todos</option>
                          <option value="NEW">Nuevo</option>
                          <option value="CONTACTED">Contactado</option>
                          <option value="QUALIFIED">Interesado</option>
                          <option value="CONVERTED">Registrado</option>
                          <option value="DISCARDED">Descartado</option>
                        </select>
                      </label>
                      <label className="text-sm text-stone-700">
                        <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Campaña</span>
                        <select className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3" value={prospectCampaignFilter} onChange={(event) => setProspectCampaignFilter(event.target.value)}>
                          <option value="ALL">Todas</option>
                          {campaignOptions.map((campaign) => (
                            <option key={campaign.value} value={campaign.value}>{campaign.label}</option>
                          ))}
                        </select>
                      </label>
                      <label className="text-sm text-stone-700">
                        <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Registrado</span>
                        <select className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3" value={prospectRegisteredFilter} onChange={(event) => setProspectRegisteredFilter(event.target.value as ProspectRegisteredFilter)}>
                          <option value="ALL">Todos</option>
                          <option value="YES">Sí</option>
                          <option value="NO">No</option>
                        </select>
                      </label>
                      <label className="text-sm text-stone-700">
                        <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Origen</span>
                        <select className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3" value={prospectSourceFilter} onChange={(event) => setProspectSourceFilter(event.target.value as ProspectSourceFilter)}>
                          <option value="ALL">Todos</option>
                          <option value="MANUAL">Manual</option>
                          <option value="PUBLIC_CONTACT">Contacto público</option>
                          <option value="IMPORT">Importado</option>
                          <option value="GOOGLE_PLACES">Google Places</option>
                          <option value="OTHER">Otro</option>
                        </select>
                      </label>
                      <label className="text-sm text-stone-700">
                        <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Provincia</span>
                        <select className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3" value={prospectProvinceFilter} onChange={(event) => setProspectProvinceFilter(event.target.value)}>
                          <option value="ALL">Todas</option>
                          {prospectProvinceOptions.map((province) => (
                            <option key={province} value={province}>{province}</option>
                          ))}
                        </select>
                      </label>
                      <label className="text-sm text-stone-700">
                        <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Tipo</span>
                        <select className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3" value={prospectBusinessTypeFilter} onChange={(event) => setProspectBusinessTypeFilter(event.target.value)}>
                          <option value="ALL">Todos</option>
                          {prospectBusinessTypeOptions.map((businessType) => (
                            <option key={businessType} value={businessType}>{businessType}</option>
                          ))}
                        </select>
                      </label>
                      <label className="text-sm text-stone-700">
                        <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Contacto</span>
                        <select className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3" value={prospectHasContactFilter} onChange={(event) => setProspectHasContactFilter(event.target.value as ProspectHasContactFilter)}>
                          <option value="ALL">Todos</option>
                          <option value="YES">Con contacto</option>
                          <option value="NO">Sin contacto</option>
                        </select>
                      </label>
                    </div>
                  </div>
                ) : null}

                <div className="space-y-3">
                  {filteredProspects.map((prospect) => {
                    const registered = resolveProspectRegistered(prospect);
                    return (
                      <article key={prospect.id} className="rounded-[1.5rem] border border-stone-200 bg-white p-4 shadow-sm transition hover:border-stone-300">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-base font-semibold text-ink">{prospect.businessName || prospect.fullName}</p>
                              <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${statusTone(prospect.status)}`}>{prospectStatusLabel(prospect.status)}</span>
                              <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${registered ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-stone-200 bg-stone-50 text-stone-700'}`}>{registered ? 'Registrado' : 'Sin registro'}</span>
                            </div>
                            <p className="mt-2 text-sm text-stone-600">Campaña: {prospect.campaign ? `${prospect.campaign.code} · ${prospect.campaign.name}` : 'Sin campaña asociada'}</p>
                            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-stone-500">
                              <span>Tipo: {prospect.businessType || 'Sin tipo'}</span>
                              <span>Source: {prospect.source}</span>
                              <span>Contacto: {prospect.hasContact ? 'Sí' : 'No'}</span>
                              <span>Instagram: {renderExternalLink(prospect.instagram, normalizeInstagramLabel(prospect.instagram), 'instagram')}</span>
                              <span>Web: {renderExternalLink(prospect.website, prospect.website?.trim() || 'Sin web')}</span>
                              <span>Ciudad: {prospect.city || 'Sin ciudad'}</span>
                              <span>Último contacto: {formatDateTime(resolveProspectLastContact(prospect))}</span>
                            </div>
                          </div>
                        </div>
                        <div className="mt-4 flex flex-wrap gap-2">
                          <button type="button" onClick={() => startEditProspect(prospect)} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"><Pencil size={12} /> Editar</button>
                          <select className="rounded-2xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700" value={prospect.status} disabled={updatingProspectId === prospect.id} onChange={(event) => void handleProspectStatusChange(prospect, event.target.value as ProspectStatus)}>
                            <option value="NEW">Nuevo</option>
                            <option value="CONTACTED">Contactado</option>
                            <option value="QUALIFIED">Interesado</option>
                            <option value="CONVERTED">Registrado</option>
                            <option value="DISCARDED">Descartado</option>
                          </select>
                          <button type="button" onClick={() => void handleCopyProspectLink(prospect)} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"><Copy size={12} /> Copiar link</button>
                          <button type="button" onClick={() => openProspectDetail(prospect.id)} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"><Eye size={12} /> Ver detalle</button>
                        </div>
                        {copiedProspectId === prospect.id ? <p className="mt-2 text-xs text-emerald-700">Link copiado.</p> : null}
                      </article>
                    );
                  })}
                  {filteredProspects.length === 0 ? <div className="rounded-[1.5rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-500">No hay prospectos para los filtros actuales.</div> : null}
                </div>
              </>
            ) : editingProspectId ? (
              <DetailShell eyebrow="Prospecto" title={editingProspectId === NEW_RECORD_ID ? 'Nuevo prospecto' : 'Editar prospecto'} description="Lead operativo mínimo para saber a quién se escribió, qué link recibió y si terminó registrándose." onBack={closeProspectEditor}>
                <form onSubmit={(event) => { event.preventDefault(); void submitProspectForm(); }} className={`space-y-4 ${isMobileLayout ? 'pb-[calc(env(safe-area-inset-bottom,0px)+6.5rem)]' : ''}`}>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Contacto / responsable</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.fullName} onChange={(event) => setProspectForm((current) => ({ ...current, fullName: event.target.value }))} /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Nombre comercial</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.businessName} onChange={(event) => setProspectForm((current) => ({ ...current, businessName: event.target.value }))} /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Tipo de negocio</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.businessType} onChange={(event) => setProspectForm((current) => ({ ...current, businessType: event.target.value }))} placeholder="Barbería, salón, estudio..." /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Instagram</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.instagram} onChange={(event) => setProspectForm((current) => ({ ...current, instagram: event.target.value }))} placeholder="@barberia o https://instagram.com/..." /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Web</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.website} onChange={(event) => setProspectForm((current) => ({ ...current, website: event.target.value }))} placeholder="https://..." /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Facebook</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.facebookUrl} onChange={(event) => setProspectForm((current) => ({ ...current, facebookUrl: event.target.value }))} placeholder="https://facebook.com/..." /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">TikTok</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.tiktokUrl} onChange={(event) => setProspectForm((current) => ({ ...current, tiktokUrl: event.target.value }))} placeholder="https://tiktok.com/@..." /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">WhatsApp</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.whatsapp} onChange={(event) => setProspectForm((current) => ({ ...current, whatsapp: event.target.value }))} /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Email</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.email} onChange={(event) => setProspectForm((current) => ({ ...current, email: event.target.value }))} /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Ciudad</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.city} onChange={(event) => setProspectForm((current) => ({ ...current, city: event.target.value }))} /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Provincia</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.province} onChange={(event) => setProspectForm((current) => ({ ...current, province: event.target.value }))} /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">País</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.country} onChange={(event) => setProspectForm((current) => ({ ...current, country: event.target.value }))} /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Estado</span><select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.status} onChange={(event) => setProspectForm((current) => ({ ...current, status: event.target.value as ProspectStatus }))}><option value="NEW">Nuevo</option><option value="CONTACTED">Contactado</option><option value="QUALIFIED">Interesado</option><option value="CONVERTED">Registrado</option><option value="DISCARDED">Descartado</option></select></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Origen</span><select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.source} onChange={(event) => setProspectForm((current) => ({ ...current, source: event.target.value as ProspectSource }))}><option value="MANUAL">Manual</option><option value="PUBLIC_CONTACT">Contacto público</option><option value="IMPORT">Importado</option><option value="GOOGLE_PLACES">Google Places</option><option value="OTHER">Otro</option></select></label>
                    <label className="sm:col-span-2 text-sm text-stone-700"><span className="mb-2 block">Campaña</span><select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.campaignId} onChange={(event) => setProspectForm((current) => ({ ...current, campaignId: event.target.value }))}><option value="">Sin campaña</option>{campaignOptions.map((campaign) => <option key={campaign.value} value={campaign.value}>{campaign.label}</option>)}</select></label>
                    <label className="sm:col-span-2 text-sm text-stone-700"><span className="mb-2 block">Presentación</span><textarea className="min-h-28 w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.presentation} onChange={(event) => setProspectForm((current) => ({ ...current, presentation: event.target.value }))} /></label>
                    <label className="sm:col-span-2 text-sm text-stone-700"><span className="mb-2 block">Observaciones</span><textarea className="min-h-28 w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.notes} onChange={(event) => setProspectForm((current) => ({ ...current, notes: event.target.value }))} /></label>
                  </div>
                  {!isMobileLayout ? (
                    <div className="flex flex-wrap gap-3">
                      <button type="button" onClick={closeProspectEditor} className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">Cancelar</button>
                      <button type="submit" disabled={savingProspect || !prospectForm.fullName.trim() || !prospectForm.businessName.trim()} className="rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{savingProspect ? 'Guardando...' : editingProspectId === NEW_RECORD_ID ? 'Crear prospecto' : 'Guardar cambios'}</button>
                    </div>
                  ) : null}
                </form>
                {isMobileLayout ? <MobileEditActionBar secondaryLabel="Cancelar" primaryLabel={editingProspectId === NEW_RECORD_ID ? 'Crear' : 'Guardar'} onSecondary={closeProspectEditor} onPrimary={() => void submitProspectForm()} primaryDisabled={!prospectForm.fullName.trim() || !prospectForm.businessName.trim() || savingProspect} loading={savingProspect} fixedBottom /> : null}
              </DetailShell>
            ) : selectedProspect ? (
              <DetailShell eyebrow="Prospecto" title={selectedProspect.businessName || selectedProspect.fullName} description={`Campaña ${selectedProspect.campaign ? `${selectedProspect.campaign.code} · ${selectedProspect.campaign.name}` : 'sin campaña'} · ${resolveProspectRegistered(selectedProspect) ? 'registrado' : 'sin registro'}`} onBack={() => setSelectedProspectId(null)}>
                <div className="flex flex-wrap gap-2">
                  <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusTone(selectedProspect.status)}`}>{prospectStatusLabel(selectedProspect.status)}</span>
                  <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${resolveProspectRegistered(selectedProspect) ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-stone-200 bg-stone-50 text-stone-700'}`}>{resolveProspectRegistered(selectedProspect) ? 'Registrado' : 'Sin registro'}</span>
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">Resumen</p>
                    <div className="mt-3 space-y-2 text-sm text-stone-700">
                      <p><span className="font-semibold text-ink">Contacto:</span> {selectedProspect.fullName}</p>
                      <p><span className="font-semibold text-ink">Instagram:</span> {renderExternalLink(selectedProspect.instagram, normalizeInstagramLabel(selectedProspect.instagram), 'instagram')}</p>
                      <p><span className="font-semibold text-ink">Web:</span> {renderExternalLink(selectedProspect.website, selectedProspect.website?.trim() || 'Sin web')}</p>
                      <p><span className="font-semibold text-ink">Facebook:</span> {renderExternalLink(selectedProspect.facebookUrl, selectedProspect.facebookUrl?.trim() || 'Sin Facebook')}</p>
                      <p><span className="font-semibold text-ink">TikTok:</span> {renderExternalLink(selectedProspect.tiktokUrl, selectedProspect.tiktokUrl?.trim() || 'Sin TikTok')}</p>
                      <p><span className="font-semibold text-ink">Ficha origen:</span> {renderExternalLink(selectedProspect.sourceUrl, selectedProspect.sourceUrl?.trim() || 'Sin fuente')}</p>
                      <p><span className="font-semibold text-ink">Ciudad:</span> {selectedProspect.city || 'Sin ciudad'}</p>
                      <p><span className="font-semibold text-ink">Último contacto:</span> {formatDateTime(resolveProspectLastContact(selectedProspect))}</p>
                    </div>
                  </div>
                  <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">Conversión</p>
                    <div className="mt-3 space-y-2 text-sm text-stone-700">
                      <p><span className="font-semibold text-ink">Cuenta:</span> {selectedProspect.convertedAccount?.businessName || selectedProspectAttribution?.account.businessName || 'Todavía no vinculada'}</p>
                      <p><span className="font-semibold text-ink">BenefitCode:</span> {selectedProspectAttribution?.benefitCode?.code || selectedProspectAttribution?.rawBenefitCode || 'Sin BenefitCode'}</p>
                      <p><span className="font-semibold text-ink">Canal:</span> {selectedProspectAttribution?.utmSource || 'sin utm_source'} · {selectedProspectAttribution?.utmMedium || 'sin utm_medium'}</p>
                      <p><span className="font-semibold text-ink">Campaña:</span> {selectedProspectAttribution?.campaign?.code || selectedProspectAttribution?.rawCampaignCode || selectedProspect.campaign?.code || 'Sin campaña'}</p>
                    </div>
                  </div>
                </div>
                <div className="rounded-[1.5rem] border border-stone-200 bg-white p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">Link compartido</p>
                  <p className="mt-3 break-all text-sm text-stone-700">{buildProspectShareUrl(selectedProspect)}</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" onClick={() => startEditProspect(selectedProspect)} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700"><Pencil size={14} /> Editar</button>
                    <button type="button" onClick={() => void handleCopyProspectLink(selectedProspect)} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700"><Copy size={14} /> Copiar link</button>
                    <select className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700" value={selectedProspect.status} disabled={updatingProspectId === selectedProspect.id} onChange={(event) => void handleProspectStatusChange(selectedProspect, event.target.value as ProspectStatus)}>
                      <option value="NEW">Nuevo</option>
                      <option value="CONTACTED">Contactado</option>
                      <option value="QUALIFIED">Interesado</option>
                      <option value="CONVERTED">Registrado</option>
                      <option value="DISCARDED">Descartado</option>
                    </select>
                  </div>
                  {copiedProspectId === selectedProspect.id ? <p className="mt-2 text-xs text-emerald-700">Link copiado.</p> : null}
                </div>
                <div className="rounded-[1.5rem] border border-stone-200 bg-white p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">Presentación</p>
                  <p className="mt-3 whitespace-pre-wrap text-sm text-stone-700">{selectedProspect.presentation?.trim() || 'Sin presentación cargada.'}</p>
                </div>
              </DetailShell>
            ) : null}
          </div>
        ) : section === 'cities' ? (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-4">
              <div>
                <h2 className="font-display text-2xl text-ink">Ciudades</h2>
                <p className="mt-1 text-sm text-stone-600">Localidades importadas y su estado territorial para discovery y outreach.</p>
              </div>
              <div className="flex flex-wrap gap-3">
                <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-600">Provincias: <span className="font-semibold text-ink">{provinces.length}</span></div>
                <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-600">Localidades: <span className="font-semibold text-ink">{cities.length}</span></div>
                <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-600">Elegibles: <span className="font-semibold text-ink">{citySummary.eligible}</span></div>
                <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-600">Pendientes discovery: <span className="font-semibold text-ink">{citySummary.pendingDiscovery}</span></div>
                <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-600">En contacto: <span className="font-semibold text-ink">{citySummary.contacting}</span></div>
                <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-600">Agotadas: <span className="font-semibold text-ink">{citySummary.exhausted}</span></div>
              </div>
              <button type="button" onClick={openGeoImporterView} className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700 transition hover:bg-stone-50">Ir al importador geográfico</button>
            </div>

            <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
              <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500"><Search size={14} /> Buscar</span>
              <input type="search" value={citySearch} onChange={(event) => setCitySearch(event.target.value)} className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none" placeholder="Ciudad, provincia o slug" />
            </label>

            <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
              <div className="grid gap-3 lg:grid-cols-4">
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Provincia</span>
                  <select className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3" value={cityProvinceFilter} onChange={(event) => setCityProvinceFilter(event.target.value)}>
                    <option value="ALL">Todas</option>
                    {provinces.map((province) => (
                      <option key={province.id} value={province.id}>{province.name}</option>
                    ))}
                  </select>
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Discovery</span>
                  <select className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3" value={cityDiscoveryFilter} onChange={(event) => setCityDiscoveryFilter(event.target.value as 'ALL' | CityDiscoveryStatus)}>
                    <option value="ALL">Todos</option>
                    <option value="NOT_DISCOVERED">No corrida</option>
                    <option value="DISCOVERY_RUNNING">Corriendo</option>
                    <option value="IMPORTED">Importada</option>
                    <option value="FAILED">Falló</option>
                  </select>
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Elegible</span>
                  <select className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3" value={cityEligibleFilter} onChange={(event) => setCityEligibleFilter(event.target.value as 'ALL' | 'YES' | 'NO')}>
                    <option value="ALL">Todas</option>
                    <option value="YES">Sí</option>
                    <option value="NO">No</option>
                  </select>
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Población mínima</span>
                  <input type="number" min={0} step={1000} value={geoImportMinPopulation} onChange={(event) => setGeoImportMinPopulation(event.target.value)} className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none" />
                </label>
              </div>
            </div>

            <div className="space-y-3">
              {filteredCitiesWithPopulation.map((city) => {
                const latestRun = latestDiscoveryRunByCityId.get(city.id) ?? null;
                const cityQueueItems = outreachQueueItemsByCityId.get(city.id) ?? [];

                return (
                  <div key={city.id} className="overflow-x-auto rounded-[1.5rem] border border-stone-200 bg-white shadow-sm">
                    <table className="min-w-full border-separate border-spacing-0 text-left text-xs text-stone-600">
                      <tbody>
                        <tr className="align-top">
                          <td className="border-b border-stone-100 px-3 py-3 font-semibold text-ink">{city.province.name}</td>
                          <td className="border-b border-stone-100 px-3 py-3">
                            <div className="font-semibold text-ink">{city.name}</div>
                            <div className="mt-1 text-[11px] text-stone-500">Tier {city.marketTier}</div>
                          </td>
                          <td className="border-b border-stone-100 px-3 py-3">{city.population != null ? city.population.toLocaleString('es-AR') : 'Sin población'}</td>
                          <td className="border-b border-stone-100 px-3 py-3">{city.eligibleForLaunch ? 'Sí' : 'No'}</td>
                          <td className="border-b border-stone-100 px-3 py-3">{cityDiscoveryStatusLabel(city.discoveryStatus)}</td>
                          <td className="border-b border-stone-100 px-3 py-3">{cityOutreachStatusLabel(city.outreachStatus)}</td>
                          <td className="border-b border-stone-100 px-3 py-3">
                            <div className="flex flex-wrap gap-2">
                              <button type="button" disabled={runningCityId === city.id} onClick={() => void handleRunCityDiscovery(city, false, true)} className="rounded-2xl border border-stone-300 px-3 py-2 font-semibold text-stone-700 transition hover:bg-stone-50 disabled:opacity-60">Discovery + cola</button>
                              <button type="button" disabled={runningCityId === city.id} onClick={() => void handleRunCityDiscovery(city, true, false)} className="rounded-2xl border border-stone-300 px-3 py-2 font-semibold text-stone-700 transition hover:bg-stone-50 disabled:opacity-60">Forzar discovery</button>
                              <button type="button" onClick={() => openCityProspects(city)} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-3 py-2 font-semibold text-stone-700 transition hover:bg-stone-50"><Eye size={12} /> Ver prospectos</button>
                              <button type="button" onClick={openOutreachSection} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-3 py-2 font-semibold text-stone-700 transition hover:bg-stone-50"><Eye size={12} /> Ver outreach</button>
                            </div>
                            {latestRun ? <p className="mt-2 text-[11px] text-stone-500">Último discovery: {formatDateTime(latestRun.createdAt)} · Prospectos: {latestRun.prospectsCreated} · Encolados: {latestRun.prospectsQueued}</p> : null}
                            {cityQueueItems.length > 0 ? <p className="mt-2 text-[11px] text-stone-500">Items de outreach recientes: {cityQueueItems.length}</p> : null}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                );
              })}
              {filteredCitiesWithPopulation.length === 0 ? <div className="rounded-[1.5rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-500">No hay ciudades para los filtros actuales.</div> : null}
            </div>
          </div>
        ) : section === 'outreach' ? (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-4">
              <div>
                <h2 className="font-display text-2xl text-ink">Outreach</h2>
                <p className="mt-1 text-sm text-stone-600">Cola renderizada para ejecutar contactos manuales sin duplicar lógica de mensaje ni share link.</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-600">
                Items: <span className="font-semibold text-ink">{filteredOutreachQueueItems.length}</span>
              </div>
            </div>

            <section className="rounded-[1.5rem] border border-stone-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-xl text-ink">Templates para nuevas colas</h3>
                  <p className="mt-1 text-sm text-stone-600">Selección opcional por canal para las acciones Discovery + cola y Forzar + cola.</p>
                </div>
                <button type="button" onClick={() => setSelectedDiscoveryTemplateIdsByChannel({})} className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50">Limpiar selección</button>
              </div>

              <div className="mt-4 grid gap-3 lg:grid-cols-4">
                {outreachChannelOptions.map((channel) => {
                  const templates = messageTemplatesByChannel.get(channel) ?? [];
                  return (
                    <label key={channel} className="text-sm text-stone-700">
                      <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">{outreachQueueChannelLabel(channel)}</span>
                      <select className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3" value={selectedDiscoveryTemplateIdsByChannel[channel] || ''} onChange={(event) => handleDiscoveryTemplateSelection(channel, event.target.value)}>
                        <option value="">Default activo</option>
                        {templates.map((template) => (
                          <option key={template.id} value={template.id}>{template.code} · {template.name}</option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
            </section>

            <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
              <div className="grid gap-3 lg:grid-cols-5">
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Ciudad</span>
                  <select className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3" value={outreachQueueCityFilter} onChange={(event) => setOutreachQueueCityFilter(event.target.value)}>
                    <option value="ALL">Todas</option>
                    {cities.map((city) => (
                      <option key={city.id} value={city.id}>{city.name} · {city.province.name}</option>
                    ))}
                  </select>
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Campaña</span>
                  <select className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3" value={outreachQueueCampaignFilter} onChange={(event) => setOutreachQueueCampaignFilter(event.target.value)}>
                    <option value="ALL">Todas</option>
                    {campaignOptions.map((campaign) => (
                      <option key={campaign.value} value={campaign.value}>{campaign.label}</option>
                    ))}
                  </select>
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Canal</span>
                  <select className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3" value={outreachQueueChannelFilter} onChange={(event) => setOutreachQueueChannelFilter(event.target.value as 'ALL' | MarketingOutreachQueueItem['channel'])}>
                    <option value="ALL">Todos</option>
                    <option value="WHATSAPP">WhatsApp</option>
                    <option value="PHONE">Teléfono</option>
                    <option value="INSTAGRAM">Instagram</option>
                    <option value="EMAIL">Email</option>
                  </select>
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Estado</span>
                  <select className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3" value={outreachQueueStatusFilter} onChange={(event) => setOutreachQueueStatusFilter(event.target.value as 'ALL' | MarketingOutreachQueueItem['status'])}>
                    <option value="ALL">Todos</option>
                    <option value="PENDING">Pendiente</option>
                    <option value="PROCESSING">En proceso</option>
                    <option value="SENT">Enviado</option>
                    <option value="FAILED">Fallido</option>
                    <option value="SKIPPED">Manual required</option>
                    <option value="CANCELLED">No contactar</option>
                  </select>
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Negocio</span>
                  <input type="search" value={outreachQueueSearch} onChange={(event) => setOutreachQueueSearch(event.target.value)} className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none" placeholder="Buscar negocio" />
                </label>
              </div>
            </div>

            <div className="overflow-x-auto rounded-[1.5rem] border border-stone-200 bg-white shadow-sm">
              <table className="min-w-full border-separate border-spacing-0 text-left text-xs text-stone-600">
                <thead>
                  <tr>
                    <th className="border-b border-stone-200 px-3 py-3 font-semibold text-stone-500">Negocio</th>
                    <th className="border-b border-stone-200 px-3 py-3 font-semibold text-stone-500">Ciudad</th>
                    <th className="border-b border-stone-200 px-3 py-3 font-semibold text-stone-500">Campaña</th>
                    <th className="border-b border-stone-200 px-3 py-3 font-semibold text-stone-500">Canal</th>
                    <th className="border-b border-stone-200 px-3 py-3 font-semibold text-stone-500">Estado</th>
                    <th className="border-b border-stone-200 px-3 py-3 font-semibold text-stone-500">Intentos</th>
                    <th className="border-b border-stone-200 px-3 py-3 font-semibold text-stone-500">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOutreachQueueItems.map((item) => (
                    <tr key={item.id} className="align-top">
                      <td className="border-b border-stone-100 px-3 py-3">
                        <div className="font-semibold text-ink">{item.businessName}</div>
                        <div className="mt-1 text-[11px] text-stone-500">{item.contactValue}</div>
                      </td>
                      <td className="border-b border-stone-100 px-3 py-3">{item.city || item.cityRecord.name} · {item.province || item.cityRecord.province.name}</td>
                      <td className="border-b border-stone-100 px-3 py-3">{item.campaignCode || 'Sin campaña'}</td>
                      <td className="border-b border-stone-100 px-3 py-3">{outreachQueueChannelLabel(item.channel)}</td>
                      <td className="border-b border-stone-100 px-3 py-3">
                        <span className={`inline-flex rounded-full border px-2 py-1 text-[10px] font-semibold ${statusTone(item.status === 'SENT' ? 'CONVERTED' : item.status === 'PROCESSING' ? 'CONTACTED' : item.status === 'FAILED' || item.status === 'CANCELLED' ? 'DISCARDED' : 'NEW')}`}>{outreachQueueStatusLabel(item.status)}</span>
                      </td>
                      <td className="border-b border-stone-100 px-3 py-3">s/d</td>
                      <td className="border-b border-stone-100 px-3 py-3">
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => void handleCopyOutreachLink(item)} className="inline-flex items-center gap-1 rounded-2xl border border-stone-300 px-3 py-2 font-semibold text-stone-700 transition hover:bg-stone-50"><Copy size={12} /> Copiar link</button>
                          <button type="button" onClick={() => void handleCopyOutreachMessage(item)} className="inline-flex items-center gap-1 rounded-2xl border border-stone-300 px-3 py-2 font-semibold text-stone-700 transition hover:bg-stone-50"><Copy size={12} /> Copiar mensaje</button>
                          <button type="button" disabled={updatingOutreachQueueItemId === item.id} onClick={() => void handleUpdateOutreachQueueItemStatus(item, 'SENT')} className="rounded-2xl border border-stone-300 px-3 py-2 font-semibold text-stone-700 transition hover:bg-stone-50">Marcar enviado</button>
                          <button type="button" disabled={updatingOutreachQueueItemId === item.id} onClick={() => void handleUpdateOutreachQueueItemStatus(item, 'FAILED')} className="rounded-2xl border border-stone-300 px-3 py-2 font-semibold text-stone-700 transition hover:bg-stone-50">Marcar fallido</button>
                          <button type="button" disabled={updatingOutreachQueueItemId === item.id} onClick={() => void handleMarkOutreachManualRequired(item)} className="rounded-2xl border border-stone-300 px-3 py-2 font-semibold text-stone-700 transition hover:bg-stone-50">Manual required</button>
                          <button type="button" disabled={updatingOutreachQueueItemId === item.id} onClick={() => void handleMarkOutreachDoNotContact(item)} className="rounded-2xl border border-stone-300 px-3 py-2 font-semibold text-stone-700 transition hover:bg-stone-50">No contactar</button>
                        </div>
                        {copiedOutreachLinkItemId === item.id ? <p className="mt-2 text-[11px] text-emerald-700">Link copiado.</p> : null}
                        {copiedOutreachMessageItemId === item.id ? <p className="mt-2 text-[11px] text-emerald-700">Mensaje copiado.</p> : null}
                        <p className="mt-2 line-clamp-2 max-w-[36rem] text-[11px] text-stone-500">{item.renderedMessage}</p>
                        {item.errorMessage ? <p className="mt-2 text-[11px] text-rose-700">{item.errorMessage}</p> : null}
                      </td>
                    </tr>
                  ))}
                  {filteredOutreachQueueItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-sm text-stone-500">No hay items de outreach para los filtros actuales.</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        ) : section === 'templates' ? (
          <div className="mt-4 space-y-4">
            {editingTemplateId ? (
              <DetailShell eyebrow="Template" title={editingTemplateId === NEW_RECORD_ID ? 'Nuevo template' : 'Editar template'} description="Mensajes mínimos por canal para outreach manual desde discovery." onBack={closeTemplateEditor}>
                <form onSubmit={(event) => { event.preventDefault(); void submitTemplateForm(); }} className={`space-y-4 ${isMobileLayout ? 'pb-[calc(env(safe-area-inset-bottom,0px)+6.5rem)]' : ''}`}>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Código</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={templateForm.code} onChange={(event) => setTemplateForm((current) => ({ ...current, code: event.target.value }))} /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Nombre</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={templateForm.name} onChange={(event) => setTemplateForm((current) => ({ ...current, name: event.target.value }))} /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Canal</span><select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={templateForm.channel} onChange={(event) => setTemplateForm((current) => ({ ...current, channel: event.target.value as MarketingMessageTemplate['channel'] }))}><option value="WHATSAPP">WhatsApp</option><option value="PHONE">Teléfono</option><option value="INSTAGRAM">Instagram</option><option value="EMAIL">Email</option></select></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Asunto</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={templateForm.subjectTemplate} onChange={(event) => setTemplateForm((current) => ({ ...current, subjectTemplate: event.target.value }))} placeholder="Opcional para email" /></label>
                    <label className="flex items-center gap-3 rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-3 text-sm font-medium text-stone-700"><input type="checkbox" checked={templateForm.active} onChange={(event) => setTemplateForm((current) => ({ ...current, active: event.target.checked }))} /> Activo</label>
                    <label className="flex items-center gap-3 rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-3 text-sm font-medium text-stone-700"><input type="checkbox" checked={templateForm.isDefault} onChange={(event) => setTemplateForm((current) => ({ ...current, isDefault: event.target.checked }))} /> Default del canal</label>
                    <label className="sm:col-span-2 text-sm text-stone-700"><span className="mb-2 block">Mensaje</span><textarea className="min-h-32 w-full rounded-2xl border border-stone-300 px-4 py-3" value={templateForm.bodyTemplate} onChange={(event) => setTemplateForm((current) => ({ ...current, bodyTemplate: event.target.value }))} /></label>
                    <label className="sm:col-span-2 text-sm text-stone-700"><span className="mb-2 block">Notas</span><textarea className="min-h-24 w-full rounded-2xl border border-stone-300 px-4 py-3" value={templateForm.notes} onChange={(event) => setTemplateForm((current) => ({ ...current, notes: event.target.value }))} /></label>
                  </div>

                  <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">Preview</p>
                    {templateForm.subjectTemplate.trim() ? <p className="mt-3 text-sm text-stone-700"><span className="font-semibold text-ink">Asunto:</span> {renderMarketingTemplatePreview(templateForm.subjectTemplate)}</p> : null}
                    <p className="mt-3 whitespace-pre-wrap text-sm text-stone-700">{renderMarketingTemplatePreview(templateForm.bodyTemplate)}</p>
                  </div>

                  {!isMobileLayout ? (
                    <div className="flex flex-wrap gap-3">
                      <button type="button" onClick={closeTemplateEditor} className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">Cancelar</button>
                      <button type="submit" disabled={savingTemplate || !templateForm.code.trim() || !templateForm.name.trim() || !templateForm.bodyTemplate.trim()} className="rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{savingTemplate ? 'Guardando...' : editingTemplateId === NEW_RECORD_ID ? 'Crear template' : 'Guardar cambios'}</button>
                    </div>
                  ) : null}
                </form>
                {isMobileLayout ? <MobileEditActionBar secondaryLabel="Cancelar" primaryLabel={editingTemplateId === NEW_RECORD_ID ? 'Crear' : 'Guardar'} onSecondary={closeTemplateEditor} onPrimary={() => void submitTemplateForm()} primaryDisabled={!templateForm.code.trim() || !templateForm.name.trim() || !templateForm.bodyTemplate.trim() || savingTemplate} loading={savingTemplate} fixedBottom /> : null}
              </DetailShell>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-4">
                  <div>
                    <h2 className="font-display text-2xl text-ink">Templates</h2>
                    <p className="mt-1 text-sm text-stone-600">Mensajes por canal y defaults operativos para la cola manual.</p>
                  </div>
                  {!isMobileLayout ? <button type="button" onClick={startCreateTemplate} className="rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white">Nuevo template</button> : null}
                </div>

                <section className="rounded-[1.5rem] border border-stone-200 bg-white p-4 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-xl text-ink">Defaults por canal</h3>
                      <p className="mt-1 text-sm text-stone-600">Definí qué template activo usar por defecto cuando se genera una cola nueva.</p>
                    </div>
                    <button type="button" disabled={!templateDefaultsDirty} onClick={() => void handleSaveTemplateDefaults()} className="rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">Guardar defaults</button>
                  </div>

                  <div className="mt-4 grid gap-3 lg:grid-cols-4">
                    {outreachChannelOptions.map((channel) => {
                      const templates = messageTemplatesByChannel.get(channel) ?? [];
                      return (
                        <label key={channel} className="text-sm text-stone-700">
                          <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">{outreachQueueChannelLabel(channel)}</span>
                          <select className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3" value={templateDefaultsDraft[channel] || ''} onChange={(event) => setTemplateDefaultsDraft((current) => ({ ...current, [channel]: event.target.value }))}>
                            <option value="">Sin default</option>
                            {templates.map((template) => (
                              <option key={template.id} value={template.id}>{template.code} · {template.name}</option>
                            ))}
                          </select>
                        </label>
                      );
                    })}
                  </div>
                </section>

                <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
                  <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500"><Search size={14} /> Buscar</span>
                  <input type="search" value={templateSearch} onChange={(event) => setTemplateSearch(event.target.value)} className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none" placeholder="Código, nombre o canal" />
                </label>

                <div className="overflow-x-auto rounded-[1.5rem] border border-stone-200 bg-white shadow-sm">
                  <table className="min-w-full border-separate border-spacing-0 text-left text-xs text-stone-600">
                    <thead>
                      <tr>
                        <th className="border-b border-stone-200 px-3 py-3 font-semibold text-stone-500">Código</th>
                        <th className="border-b border-stone-200 px-3 py-3 font-semibold text-stone-500">Canal</th>
                        <th className="border-b border-stone-200 px-3 py-3 font-semibold text-stone-500">Estado</th>
                        <th className="border-b border-stone-200 px-3 py-3 font-semibold text-stone-500">Mensaje</th>
                        <th className="border-b border-stone-200 px-3 py-3 font-semibold text-stone-500">Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredMessageTemplates.map((template) => (
                        <tr key={template.id} className="align-top">
                          <td className="border-b border-stone-100 px-3 py-3">
                            <div className="font-semibold text-ink">{template.code}</div>
                            <div className="mt-1 text-[11px] text-stone-500">{template.name}</div>
                          </td>
                          <td className="border-b border-stone-100 px-3 py-3">{outreachQueueChannelLabel(template.channel)}</td>
                          <td className="border-b border-stone-100 px-3 py-3">
                            <div className="flex flex-wrap gap-2">
                              <span className={`inline-flex rounded-full border px-2 py-1 text-[10px] font-semibold ${template.active ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-stone-200 bg-stone-50 text-stone-700'}`}>{template.active ? 'Activo' : 'Inactivo'}</span>
                              {template.isDefault ? <span className="inline-flex rounded-full border border-copper/30 bg-copper/10 px-2 py-1 text-[10px] font-semibold text-copper">Default</span> : null}
                            </div>
                          </td>
                          <td className="border-b border-stone-100 px-3 py-3">
                            <p className="line-clamp-2 max-w-[32rem] text-[11px] text-stone-600">{template.bodyTemplate}</p>
                          </td>
                          <td className="border-b border-stone-100 px-3 py-3">
                            <div className="flex flex-wrap gap-2">
                              <button type="button" onClick={() => startEditTemplate(template)} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-3 py-2 font-semibold text-stone-700 transition hover:bg-stone-50"><Pencil size={12} /> Editar</button>
                              <button type="button" onClick={() => setPreviewTemplateId((current) => current === template.id ? null : template.id)} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-3 py-2 font-semibold text-stone-700 transition hover:bg-stone-50"><Eye size={12} /> Preview</button>
                              <button type="button" onClick={() => void handleToggleTemplateActive(template)} className="rounded-2xl border border-stone-300 px-3 py-2 font-semibold text-stone-700 transition hover:bg-stone-50">{template.active ? 'Desactivar' : 'Activar'}</button>
                            </div>
                            {previewTemplateId === template.id ? (
                              <div className="mt-3 rounded-2xl border border-stone-200 bg-stone-50 p-3 text-[11px] text-stone-700">
                                {template.subjectTemplate ? <p><span className="font-semibold text-ink">Asunto:</span> {renderMarketingTemplatePreview(template.subjectTemplate)}</p> : null}
                                <p className="mt-2 whitespace-pre-wrap">{renderMarketingTemplatePreview(template.bodyTemplate)}</p>
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                      {filteredMessageTemplates.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-6 text-sm text-stone-500">No hay templates para los filtros actuales.</td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {campaignListMode ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-4">
                  <div>
                    <h2 className="font-display text-2xl text-ink">Campañas</h2>
                    <p className="mt-1 text-sm text-stone-600">Lista simple para crear, activar y compartir campañas sin abrir una grilla compleja.</p>
                  </div>
                  {!isMobileLayout ? <button type="button" onClick={startCreateCampaign} className="rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white">Nueva campaña</button> : null}
                </div>

                <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
                  <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500"><Search size={14} /> Buscar</span>
                  <input type="search" value={campaignSearch} onChange={(event) => setCampaignSearch(event.target.value)} className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none" placeholder="Nombre o código" />
                </label>

                {!isMobileLayout ? (
                  <div className="hidden rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4 lg:block">
                    <label className="text-sm text-stone-700">
                      <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Estado</span>
                      <select className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3" value={campaignStatusFilter} onChange={(event) => setCampaignStatusFilter(event.target.value as CampaignStatusFilter)}>
                        <option value="ALL">Todas</option>
                        <option value="DRAFT">Draft</option>
                        <option value="ACTIVE">Activa</option>
                        <option value="PAUSED">Pausada</option>
                        <option value="ARCHIVED">Archivada</option>
                      </select>
                    </label>
                  </div>
                ) : null}

                <div className="space-y-3">
                  {filteredCampaigns.map((campaign) => (
                    <article key={campaign.id} className="rounded-[1.5rem] border border-stone-200 bg-white p-4 shadow-sm transition hover:border-stone-300">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-base font-semibold text-ink">{campaign.name}</p>
                            <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${statusTone(campaign.status)}`}>{campaignStatusLabel(campaign.status)}</span>
                          </div>
                          <p className="mt-2 text-sm text-stone-600">Código: {campaign.code}</p>
                          <p className="mt-1 text-sm text-stone-600">BenefitCode: {campaign.defaultBenefitCode ? `${campaign.defaultBenefitCode.code} · ${campaign.defaultBenefitCode.template.name}` : 'Sin BenefitCode asociado'}</p>
                        </div>
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button type="button" onClick={() => startEditCampaign(campaign)} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"><Pencil size={12} /> Editar</button>
                        <button type="button" onClick={() => void handleCopyCampaignLink(campaign)} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"><Copy size={12} /> Copiar link</button>
                        {campaign.status !== 'ACTIVE' ? (
                          <button type="button" onClick={() => void handleCampaignStatusChange(campaign, 'ACTIVE')} disabled={updatingCampaignId === campaign.id} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"><Play size={12} /> Activar</button>
                        ) : (
                          <button type="button" onClick={() => void handleCampaignStatusChange(campaign, 'PAUSED')} disabled={updatingCampaignId === campaign.id} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"><Pause size={12} /> Pausar</button>
                        )}
                        <button type="button" onClick={() => openCampaignDetail(campaign.id)} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"><Eye size={12} /> Ver detalle</button>
                      </div>
                      {copiedCampaignId === campaign.id ? <p className="mt-2 text-xs text-emerald-700">Link copiado.</p> : null}
                    </article>
                  ))}
                  {filteredCampaigns.length === 0 ? <div className="rounded-[1.5rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-500">No hay campañas para los filtros actuales.</div> : null}
                </div>
              </>
            ) : editingCampaignId ? (
              <DetailShell eyebrow="Campaña" title={editingCampaignId === NEW_RECORD_ID ? 'Nueva campaña' : 'Editar campaña'} description="Lista simple para operar campañas sin convertir Marketing en un dashboard dentro de la lista." onBack={closeCampaignEditor}>
                <form onSubmit={(event) => { event.preventDefault(); void submitCampaignForm(); }} className={`space-y-4 ${isMobileLayout ? 'pb-[calc(env(safe-area-inset-bottom,0px)+6.5rem)]' : ''}`}>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Código</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.code} onChange={(event) => setCampaignForm((current) => ({ ...current, code: event.target.value.toUpperCase() }))} /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Nombre</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.name} onChange={(event) => setCampaignForm((current) => ({ ...current, name: event.target.value }))} /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Estado</span><select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.status} onChange={(event) => setCampaignForm((current) => ({ ...current, status: event.target.value as CampaignStatus }))}><option value="DRAFT">Draft</option><option value="ACTIVE">Activa</option><option value="PAUSED">Pausada</option><option value="ARCHIVED">Archivada</option></select></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Canal</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.channel} onChange={(event) => setCampaignForm((current) => ({ ...current, channel: event.target.value }))} /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">UTM source</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.utmSource} onChange={(event) => setCampaignForm((current) => ({ ...current, utmSource: event.target.value }))} /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">UTM medium</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.utmMedium} onChange={(event) => setCampaignForm((current) => ({ ...current, utmMedium: event.target.value.toLowerCase() }))} /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Fecha inicio</span><input type="datetime-local" className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.startsAt} onChange={(event) => setCampaignForm((current) => ({ ...current, startsAt: event.target.value }))} /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Fecha fin</span><input type="datetime-local" className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.endsAt} onChange={(event) => setCampaignForm((current) => ({ ...current, endsAt: event.target.value }))} /></label>
                    <label className="sm:col-span-2 text-sm text-stone-700"><span className="mb-2 block">BenefitCode asociado</span><select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.defaultBenefitCodeId} onChange={(event) => setCampaignForm((current) => ({ ...current, defaultBenefitCodeId: event.target.value }))}><option value="">Sin BenefitCode</option>{benefitCodes.map((benefitCode) => <option key={benefitCode.id} value={benefitCode.id}>{benefitCode.code} · {benefitCode.template.name}</option>)}</select></label>
                    <label className="sm:col-span-2 text-sm text-stone-700"><span className="mb-2 block">Landing path</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.landingPath} onChange={(event) => setCampaignForm((current) => ({ ...current, landingPath: event.target.value }))} /></label>
                    <label className="sm:col-span-2 text-sm text-stone-700"><span className="mb-2 block">Descripción</span><textarea className="min-h-24 w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.description} onChange={(event) => setCampaignForm((current) => ({ ...current, description: event.target.value }))} /></label>
                    <label className="sm:col-span-2 text-sm text-stone-700"><span className="mb-2 block">Notas</span><textarea className="min-h-24 w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.notes} onChange={(event) => setCampaignForm((current) => ({ ...current, notes: event.target.value }))} /></label>
                  </div>
                  {!isMobileLayout ? (
                    <div className="flex flex-wrap gap-3">
                      <button type="button" onClick={closeCampaignEditor} className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">Cancelar</button>
                      <button type="submit" disabled={savingCampaign || !campaignForm.code.trim() || !campaignForm.name.trim()} className="rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{savingCampaign ? 'Guardando...' : editingCampaignId === NEW_RECORD_ID ? 'Crear campaña' : 'Guardar cambios'}</button>
                    </div>
                  ) : null}
                </form>
                {isMobileLayout ? <MobileEditActionBar secondaryLabel="Cancelar" primaryLabel={editingCampaignId === NEW_RECORD_ID ? 'Crear' : 'Guardar'} onSecondary={closeCampaignEditor} onPrimary={() => void submitCampaignForm()} primaryDisabled={!campaignForm.code.trim() || !campaignForm.name.trim() || savingCampaign} loading={savingCampaign} fixedBottom /> : null}
              </DetailShell>
            ) : selectedCampaign ? (
              <DetailShell eyebrow="Campaña" title={selectedCampaign.name} description={`${selectedCampaign.code} · ${campaignStatusLabel(selectedCampaign.status)} · ${selectedCampaign.defaultBenefitCode ? selectedCampaign.defaultBenefitCode.code : 'sin BenefitCode'}`} onBack={() => setSelectedCampaignId(null)}>
                <div className="flex flex-wrap gap-2">
                  <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusTone(selectedCampaign.status)}`}>{campaignStatusLabel(selectedCampaign.status)}</span>
                  {selectedCampaign.defaultBenefitCode ? <span className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-semibold text-stone-700">{selectedCampaign.defaultBenefitCode.code}</span> : null}
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">Configuración</p>
                    <div className="mt-3 space-y-2 text-sm text-stone-700">
                      <p><span className="font-semibold text-ink">Código:</span> {selectedCampaign.code}</p>
                      <p><span className="font-semibold text-ink">Canal:</span> {selectedCampaign.channel || 'Sin canal'}</p>
                      <p><span className="font-semibold text-ink">UTM:</span> {selectedCampaign.utmSource || 'sin utm_source'} · {selectedCampaign.utmMedium || 'sin utm_medium'} · {selectedCampaign.code}</p>
                      <p><span className="font-semibold text-ink">BenefitCode:</span> {selectedCampaign.defaultBenefitCode ? `${selectedCampaign.defaultBenefitCode.code} · ${selectedCampaign.defaultBenefitCode.template.name}` : 'Sin BenefitCode asociado'}</p>
                    </div>
                  </div>
                  <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">Share link</p>
                    <p className="mt-3 break-all text-sm text-stone-700">{buildCampaignShareUrl(selectedCampaign)}</p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button type="button" onClick={() => startEditCampaign(selectedCampaign)} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700"><Pencil size={14} /> Editar</button>
                      <button type="button" onClick={() => void handleCopyCampaignLink(selectedCampaign)} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700"><Copy size={14} /> Copiar link</button>
                      {selectedCampaign.status !== 'ACTIVE' ? (
                        <button type="button" onClick={() => void handleCampaignStatusChange(selectedCampaign, 'ACTIVE')} disabled={updatingCampaignId === selectedCampaign.id} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700"><Play size={14} /> Activar</button>
                      ) : (
                        <button type="button" onClick={() => void handleCampaignStatusChange(selectedCampaign, 'PAUSED')} disabled={updatingCampaignId === selectedCampaign.id} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700"><Pause size={14} /> Pausar</button>
                      )}
                    </div>
                    {copiedCampaignId === selectedCampaign.id ? <p className="mt-2 text-xs text-emerald-700">Link copiado.</p> : null}
                  </div>
                </div>
                <div className="rounded-[1.5rem] border border-stone-200 bg-white p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">Prospectos asociados</p>
                  <div className="mt-4 space-y-3">
                    {selectedCampaignProspects.map((prospect) => (
                      <div key={prospect.id} className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="font-semibold text-ink">{prospect.businessName || prospect.fullName}</p>
                            <p className="mt-1 text-xs text-stone-500">{normalizeInstagramLabel(prospect.instagram)} · {prospect.city || 'Sin ciudad'}</p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusTone(prospect.status)}`}>{prospectStatusLabel(prospect.status)}</span>
                            <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${resolveProspectRegistered(prospect) ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-stone-200 bg-stone-50 text-stone-700'}`}>{resolveProspectRegistered(prospect) ? 'Registrado' : 'Sin registro'}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                    {selectedCampaignProspects.length === 0 ? <p className="text-sm text-stone-500">Todavía no hay prospectos asociados a esta campaña.</p> : null}
                  </div>
                </div>
              </DetailShell>
            ) : null}
          </div>
        )}

      <section className="rounded-[1.75rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-4 text-sm text-stone-600 shadow-sm">
        <div className="flex items-start gap-3">
          <Filter size={18} className="mt-0.5 text-stone-500" />
          <div>
            <p className="font-semibold text-stone-800">Filtros mínimos del primer slice</p>
            <p className="mt-1">Sólo quedaron Estado, Campaña y Registrado porque responden las preguntas de negocio del arranque: a quién escribimos, desde qué campaña salió el link y quién terminó registrándose.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
