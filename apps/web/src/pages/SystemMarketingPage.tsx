import { buildRegisterPath } from '@barberos/shared';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Copy, Eye, Filter, Pause, Pencil, Play, Search } from 'lucide-react';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { buildMarketingSiteUrl } from '../lib/marketingSite';
import { MobileEditActionBar } from '../shared/components/mobile/MobileEditActionBar';
import { useIsMobileLayout } from '../shared/hooks/useIsMobileLayout';
import { useMobileOperationalChrome } from '../shared/mobile/MobileOperationalChromeContext';
import { SystemBreadcrumb, SystemPageHeader, formatDateTime } from './SystemShared';

type Section = 'prospects' | 'campaigns';
type ProspectStatusFilter = 'ALL' | MarketingProspect['status'];
type CampaignStatusFilter = 'ALL' | MarketingCampaign['status'];
type ProspectRegisteredFilter = 'ALL' | 'YES' | 'NO';

const NEW_RECORD_ID = '__new__';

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
  status: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'ARCHIVED';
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
  instagram: string | null;
  city: string | null;
  whatsapp: string | null;
  email: string | null;
  notes: string | null;
  source: 'MANUAL' | 'PUBLIC_CONTACT' | 'IMPORT' | 'OTHER';
  status: 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'CONVERTED' | 'DISCARDED';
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

type CampaignForm = {
  code: string;
  name: string;
  description: string;
  status: MarketingCampaign['status'];
  channel: string;
  utmSource: string;
  utmMedium: string;
  landingPath: string;
  defaultBenefitCodeId: string;
  notes: string;
};

type ProspectForm = {
  fullName: string;
  businessName: string;
  instagram: string;
  city: string;
  whatsapp: string;
  email: string;
  notes: string;
  source: MarketingProspect['source'];
  status: MarketingProspect['status'];
  campaignId: string;
};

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
  notes: '',
};

const emptyProspectForm: ProspectForm = {
  fullName: '',
  businessName: '',
  instagram: '',
  city: '',
  whatsapp: '',
  email: '',
  notes: '',
  source: 'MANUAL',
  status: 'NEW',
  campaignId: '',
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

function prospectStatusLabel(status: MarketingProspect['status']) {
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

function campaignStatusLabel(status: MarketingCampaign['status']) {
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

function normalizeInstagramLabel(value?: string | null) {
  const trimmed = value?.trim();
  if (!trimmed) {
    return 'Sin Instagram';
  }

  return trimmed
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '@')
    .replace(/\/$/, '');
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
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[1.75rem] border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">{eyebrow}</p>
          <h2 className="mt-2 font-display text-2xl text-ink">{title}</h2>
          {description ? <p className="mt-2 max-w-2xl text-sm text-stone-600">{description}</p> : null}
        import { buildRegisterPath } from '@barberos/shared';
        import { useEffect, useMemo, useState, type ReactNode } from 'react';
        import { ArrowLeft, Copy, Eye, Filter, Pause, Pencil, Play, Search } from 'lucide-react';
        import { api } from '../lib/api';
        import { humanizeApiError } from '../lib/humanizeApiError';
        import { buildMarketingSiteUrl } from '../lib/marketingSite';
        import { MobileEditActionBar } from '../shared/components/mobile/MobileEditActionBar';
        import { useIsMobileLayout } from '../shared/hooks/useIsMobileLayout';
        import { useMobileOperationalChrome } from '../shared/mobile/MobileOperationalChromeContext';
        import { SystemBreadcrumb, SystemPageHeader, formatDateTime } from './SystemShared';

        type Section = 'prospects' | 'campaigns';
        type ProspectStatusFilter = 'ALL' | MarketingProspect['status'];
        type CampaignStatusFilter = 'ALL' | MarketingCampaign['status'];
        type ProspectRegisteredFilter = 'ALL' | 'YES' | 'NO';

        const NEW_RECORD_ID = '__new__';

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
          status: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'ARCHIVED';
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
          instagram: string | null;
          city: string | null;
          whatsapp: string | null;
          email: string | null;
          notes: string | null;
          source: 'MANUAL' | 'PUBLIC_CONTACT' | 'IMPORT' | 'OTHER';
          status: 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'CONVERTED' | 'DISCARDED';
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

        type CampaignForm = {
          code: string;
          name: string;
          description: string;
          status: MarketingCampaign['status'];
          channel: string;
          utmSource: string;
          utmMedium: string;
          landingPath: string;
          defaultBenefitCodeId: string;
          notes: string;
        };

        type ProspectForm = {
          fullName: string;
          businessName: string;
          instagram: string;
          city: string;
          whatsapp: string;
          email: string;
          notes: string;
          source: MarketingProspect['source'];
          status: MarketingProspect['status'];
          campaignId: string;
        };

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
          notes: '',
        };

        const emptyProspectForm: ProspectForm = {
          fullName: '',
          businessName: '',
          instagram: '',
          city: '',
          whatsapp: '',
          email: '',
          notes: '',
          source: 'MANUAL',
          status: 'NEW',
          campaignId: '',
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

        function prospectStatusLabel(status: MarketingProspect['status']) {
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

        function campaignStatusLabel(status: MarketingCampaign['status']) {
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

        function normalizeInstagramLabel(value?: string | null) {
          const trimmed = value?.trim();
          if (!trimmed) {
            return 'Sin Instagram';
          }

          return trimmed
            .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '@')
            .replace(/\/$/, '');
        }

        function DetailShell({ eyebrow, title, description, onBack, children }: {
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
          const isMobileLayout = useIsMobileLayout();
          const [section, setSection] = useState<Section>('prospects');
          const [campaigns, setCampaigns] = useState<MarketingCampaign[]>([]);
          const [prospects, setProspects] = useState<MarketingProspect[]>([]);
          const [attributions, setAttributions] = useState<MarketingAttribution[]>([]);
          const [benefitCodes, setBenefitCodes] = useState<BenefitCodeOption[]>([]);
          const [campaignForm, setCampaignForm] = useState<CampaignForm>(emptyCampaignForm);
          const [prospectForm, setProspectForm] = useState<ProspectForm>(emptyProspectForm);
          const [campaignSearch, setCampaignSearch] = useState('');
          const [prospectSearch, setProspectSearch] = useState('');
          const [prospectStatusFilter, setProspectStatusFilter] = useState<ProspectStatusFilter>('ALL');
          const [prospectCampaignFilter, setProspectCampaignFilter] = useState<string>('ALL');
          const [prospectRegisteredFilter, setProspectRegisteredFilter] = useState<ProspectRegisteredFilter>('ALL');
          const [draftProspectStatusFilter, setDraftProspectStatusFilter] = useState<ProspectStatusFilter>('ALL');
          const [draftProspectCampaignFilter, setDraftProspectCampaignFilter] = useState<string>('ALL');
          const [draftProspectRegisteredFilter, setDraftProspectRegisteredFilter] = useState<ProspectRegisteredFilter>('ALL');
          const [campaignStatusFilter, setCampaignStatusFilter] = useState<CampaignStatusFilter>('ALL');
          const [draftCampaignStatusFilter, setDraftCampaignStatusFilter] = useState<CampaignStatusFilter>('ALL');
          const [prospectFiltersOpen, setProspectFiltersOpen] = useState(false);
          const [campaignFiltersOpen, setCampaignFiltersOpen] = useState(false);
          const [selectedProspectId, setSelectedProspectId] = useState<string | null>(null);
          const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
          const [editingProspectId, setEditingProspectId] = useState<string | null>(null);
          const [editingCampaignId, setEditingCampaignId] = useState<string | null>(null);
          const [loading, setLoading] = useState(true);
          const [savingCampaign, setSavingCampaign] = useState(false);
          const [savingProspect, setSavingProspect] = useState(false);
          const [updatingProspectId, setUpdatingProspectId] = useState<string | null>(null);
          const [updatingCampaignId, setUpdatingCampaignId] = useState<string | null>(null);
          const [copiedCampaignId, setCopiedCampaignId] = useState<string | null>(null);
          const [copiedProspectId, setCopiedProspectId] = useState<string | null>(null);
          const [error, setError] = useState<string | null>(null);

          async function loadData() {
            setLoading(true);
            try {
              const [{ data: campaignsData }, { data: prospectsData }, { data: attributionsData }, { data: benefitsData }] = await Promise.all([
                api.get<{ items: MarketingCampaign[] }>('/system/marketing/campaigns'),
                api.get<{ items: MarketingProspect[] }>('/system/marketing/prospects'),
                api.get<{ items: MarketingAttribution[] }>('/system/marketing/attributions'),
                api.get<{ items: BenefitCodeOption[] }>('/system/benefits/codes?scope=CAMPAIGN'),
              ]);

              setCampaigns(campaignsData.items);
              setProspects(prospectsData.items);
              setAttributions(attributionsData.items);
              setBenefitCodes(benefitsData.items);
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
            if (!prospectFiltersOpen) {
              setDraftProspectStatusFilter(prospectStatusFilter);
              setDraftProspectCampaignFilter(prospectCampaignFilter);
              setDraftProspectRegisteredFilter(prospectRegisteredFilter);
            }
          }, [prospectCampaignFilter, prospectFiltersOpen, prospectRegisteredFilter, prospectStatusFilter]);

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
          const selectedProspect = useMemo(
            () => selectedProspectId ? prospects.find((prospect) => prospect.id === selectedProspectId) ?? null : null,
            [prospects, selectedProspectId],
          );
          const selectedCampaign = useMemo(
            () => selectedCampaignId ? campaigns.find((campaign) => campaign.id === selectedCampaignId) ?? null : null,
            [campaigns, selectedCampaignId],
          );
          const selectedProspectAttribution = useMemo(
            () => selectedProspectId ? attributions.find((item) => item.prospect?.id === selectedProspectId) ?? null : null,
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
              return buildRegisterPath({
                plan: campaign.defaultBenefitCode?.template.effectivePlan ?? 'PROFESSIONAL',
                benefitCode: campaign.defaultBenefitCode?.code ?? undefined,
                campaignCode: campaign.code,
                prospectId: prospect.id,
                utmSource: campaign.utmSource ?? undefined,
                utmMedium: campaign.utmMedium ?? undefined,
                utmCampaign: campaign.code,
              });
            }

            return `/register?prospect=${encodeURIComponent(prospect.id)}`;
          }

          function buildProspectShareUrl(prospect: MarketingProspect) {
            return buildMarketingSiteUrl(buildProspectSharePath(prospect));
          }

          async function handleCopyCampaignLink(campaign: MarketingCampaign) {
            const shareUrl = buildCampaignShareUrl(campaign);
            await navigator.clipboard.writeText(shareUrl);
            setCopiedCampaignId(campaign.id);
            window.setTimeout(() => setCopiedCampaignId((current) => current === campaign.id ? null : current), 1200);
          }

          async function handleCopyProspectLink(prospect: MarketingProspect) {
            const shareUrl = buildProspectShareUrl(prospect);
            await navigator.clipboard.writeText(shareUrl);
            setCopiedProspectId(prospect.id);
            window.setTimeout(() => setCopiedProspectId((current) => current === prospect.id ? null : current), 1200);
          }

          function openProspectDetail(prospectId: string) {
            setEditingProspectId(null);
            setSelectedProspectId(prospectId);
          }

          function openCampaignDetail(campaignId: string) {
            setEditingCampaignId(null);
            setSelectedCampaignId(campaignId);
          }

          function startCreateProspect() {
            setSection('prospects');
            setSelectedProspectId(null);
            setEditingProspectId(NEW_RECORD_ID);
            setProspectForm(emptyProspectForm);
          }

          function startEditProspect(prospect: MarketingProspect) {
            setSection('prospects');
            setSelectedProspectId(null);
            setEditingProspectId(prospect.id);
            setProspectForm({
              fullName: prospect.fullName,
              businessName: prospect.businessName || '',
              instagram: prospect.instagram || '',
              city: prospect.city || '',
              whatsapp: prospect.whatsapp || '',
              email: prospect.email || '',
              notes: prospect.notes || '',
              source: prospect.source,
              status: prospect.status,
              campaignId: prospect.campaignId || '',
            });
          }

          function closeProspectEditor() {
            setEditingProspectId(null);
            setProspectForm(emptyProspectForm);
          }

          function startCreateCampaign() {
            setSection('campaigns');
            setSelectedCampaignId(null);
            setEditingCampaignId(NEW_RECORD_ID);
            setCampaignForm(emptyCampaignForm);
          }

          function startEditCampaign(campaign: MarketingCampaign) {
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
              notes: campaign.notes || '',
            });
          }

          function closeCampaignEditor() {
            setEditingCampaignId(null);
            setCampaignForm(emptyCampaignForm);
          }

          async function submitProspectForm() {
            setSavingProspect(true);
            setError(null);

            try {
              const payload = {
                fullName: prospectForm.fullName,
                businessName: prospectForm.businessName || null,
                instagram: prospectForm.instagram || null,
                city: prospectForm.city || null,
                whatsapp: prospectForm.whatsapp || null,
                email: prospectForm.email || null,
                notes: prospectForm.notes || null,
                source: prospectForm.source,
                status: prospectForm.status,
                campaignId: prospectForm.campaignId || null,
              };

              if (editingProspectId && editingProspectId !== NEW_RECORD_ID) {
                await api.patch(`/system/marketing/prospects/${editingProspectId}`, payload);
              } else {
                await api.post('/system/marketing/prospects', payload);
              }

              closeProspectEditor();
              await loadData();
            } catch (submitError) {
              setError(humanizeApiError(submitError, { fallback: editingProspectId === NEW_RECORD_ID ? 'No pudimos crear el prospecto.' : 'No pudimos actualizar el prospecto.' }));
            } finally {
              setSavingProspect(false);
            }
          }

          async function submitCampaignForm() {
            setSavingCampaign(true);
            setError(null);

            try {
              const payload = {
                code: campaignForm.code,
                name: campaignForm.name,
                description: campaignForm.description || null,
                status: campaignForm.status,
                channel: campaignForm.channel || null,
                utmSource: campaignForm.utmSource || null,
                utmMedium: campaignForm.utmMedium || null,
                landingPath: campaignForm.landingPath || null,
                defaultBenefitCodeId: campaignForm.defaultBenefitCodeId || null,
                notes: campaignForm.notes || null,
              };

              if (editingCampaignId && editingCampaignId !== NEW_RECORD_ID) {
                await api.patch(`/system/marketing/campaigns/${editingCampaignId}`, payload);
              } else {
                await api.post('/system/marketing/campaigns', payload);
              }

              closeCampaignEditor();
              await loadData();
            } catch (submitError) {
              setError(humanizeApiError(submitError, { fallback: editingCampaignId === NEW_RECORD_ID ? 'No pudimos crear la campaña.' : 'No pudimos actualizar la campaña.' }));
            } finally {
              setSavingCampaign(false);
            }
          }

          async function handleProspectStatusChange(prospect: MarketingProspect, status: MarketingProspect['status']) {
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

          async function handleCampaignStatusChange(campaign: MarketingCampaign, status: MarketingCampaign['status']) {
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
              const matchesSearch = !search || [
                prospect.businessName,
                prospect.instagram,
                prospect.city,
                prospect.fullName,
              ].some((value) => value?.toLowerCase().includes(search));
              const matchesStatus = prospectStatusFilter === 'ALL' || prospect.status === prospectStatusFilter;
              const matchesCampaign = prospectCampaignFilter === 'ALL' || prospect.campaignId === prospectCampaignFilter;
              const matchesRegistered = prospectRegisteredFilter === 'ALL'
                || (prospectRegisteredFilter === 'YES' && registered)
                || (prospectRegisteredFilter === 'NO' && !registered);

              return matchesSearch && matchesStatus && matchesCampaign && matchesRegistered;
            });
          }, [prospectCampaignFilter, prospectRegisteredFilter, prospectSearch, prospectStatusFilter, prospects, attributions]);

          const filteredCampaigns = useMemo(() => {
            const search = campaignSearch.trim().toLowerCase();
            return campaigns.filter((campaign) => {
              const matchesSearch = !search || [campaign.name, campaign.code].some((value) => value.toLowerCase().includes(search));
              const matchesStatus = campaignStatusFilter === 'ALL' || campaign.status === campaignStatusFilter;
              return matchesSearch && matchesStatus;
            });
          }, [campaignSearch, campaignStatusFilter, campaigns]);

          const selectedCampaignProspects = useMemo(
            () => selectedCampaign ? prospects.filter((prospect) => prospect.campaignId === selectedCampaign.id) : [],
            [prospects, selectedCampaign],
          );

          const prospectFiltersActiveCount = Number(prospectStatusFilter !== 'ALL') + Number(prospectCampaignFilter !== 'ALL') + Number(prospectRegisteredFilter !== 'ALL');
          const campaignFiltersActiveCount = Number(campaignStatusFilter !== 'ALL');
          const prospectListMode = !selectedProspectId && !editingProspectId;
          const campaignListMode = !selectedCampaignId && !editingCampaignId;

          useMobileOperationalChrome(useMemo(() => {
            if (!isMobileLayout) {
              return null;
            }

            const listMode = section === 'prospects' ? prospectListMode : campaignListMode;
            const filtersOpen = section === 'prospects' ? prospectFiltersOpen : campaignFiltersOpen;
            const activeCount = section === 'prospects' ? prospectFiltersActiveCount : campaignFiltersActiveCount;

            const filtersContent = section === 'prospects'
              ? (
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
              )
              : (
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
                : editingCampaignId
                  ? (editingCampaignId === NEW_RECORD_ID ? 'Nueva campaña' : 'Editar campaña')
                  : selectedCampaignId
                    ? 'Detalle campaña'
                    : 'Campañas',
              actions: listMode ? (
                <>
                  <button type="button" className="rounded-2xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-700" onClick={() => {
                    if (section === 'prospects') {
                      setProspectFiltersOpen(true);
                    } else {
                      setCampaignFiltersOpen(true);
                    }
                  }}>
                    Filtros{activeCount ? ` (${activeCount})` : ''}
                  </button>
                  <button type="button" className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white" onClick={() => {
                    if (section === 'prospects') {
                      startCreateProspect();
                    } else {
                      startCreateCampaign();
                    }
                  }}>
                    {section === 'prospects' ? 'Nuevo prospecto' : 'Nueva campaña'}
                  </button>
                </>
              ) : undefined,
              filtersSheet: !listMode ? null : {
                open: filtersOpen,
                title: section === 'prospects' ? 'Filtros de prospectos' : 'Filtros de campañas',
                description: section === 'prospects'
                  ? 'Sólo dejamos los tres filtros que responden las preguntas de negocio del primer slice.'
                  : 'Campañas mantiene una lista simple: nombre, código, estado y beneficio asociado.',
                content: filtersContent,
                activeCount,
                onApply: () => {
                  if (section === 'prospects') {
                    setProspectStatusFilter(draftProspectStatusFilter);
                    setProspectCampaignFilter(draftProspectCampaignFilter);
                    setProspectRegisteredFilter(draftProspectRegisteredFilter);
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
                  } else {
                    setDraftCampaignStatusFilter('ALL');
                  }
                },
                onClose: () => {
                  if (section === 'prospects') {
                    setDraftProspectStatusFilter(prospectStatusFilter);
                    setDraftProspectCampaignFilter(prospectCampaignFilter);
                    setDraftProspectRegisteredFilter(prospectRegisteredFilter);
                    setProspectFiltersOpen(false);
                  } else {
                    setDraftCampaignStatusFilter(campaignStatusFilter);
                    setCampaignFiltersOpen(false);
                  }
                },
                clearDisabled: section === 'prospects'
                  ? draftProspectStatusFilter === 'ALL' && draftProspectCampaignFilter === 'ALL' && draftProspectRegisteredFilter === 'ALL'
                  : draftCampaignStatusFilter === 'ALL',
              },
            };
          }, [campaignFiltersActiveCount, campaignFiltersOpen, campaignListMode, campaignOptions, campaignStatusFilter, draftCampaignStatusFilter, draftProspectCampaignFilter, draftProspectRegisteredFilter, draftProspectStatusFilter, editingCampaignId, editingProspectId, isMobileLayout, prospectCampaignFilter, prospectFiltersActiveCount, prospectFiltersOpen, prospectListMode, prospectRegisteredFilter, prospectStatusFilter, section, selectedCampaignId, selectedProspectId]));

          if (loading) {
            return <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500">Cargando Marketing...</div>;
          }

          return (
            <div className="space-y-5">
              <SystemBreadcrumb items={['Superadmin', 'Operación', 'Marketing']} />
              <SystemPageHeader title="Marketing" description="Vista operativa mobile-first para saber rápido a quién se escribió, con qué campaña, qué beneficio se compartió y quién terminó registrándose." />

              {error ? <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

              <section className="rounded-[1.75rem] border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
                <div className="flex flex-wrap gap-3">
                  <button type="button" className={sectionButtonClass(section === 'prospects')} onClick={() => setSection('prospects')}>
                    Prospectos
                  </button>
                  <button type="button" className={sectionButtonClass(section === 'campaigns')} onClick={() => setSection('campaigns')}>
                    Campañas
                  </button>
                </div>

                {section === 'prospects' ? (
                  <div className="mt-4 space-y-4">
                    {prospectListMode ? (
                      <>
                        <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
                          <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500"><Search size={14} /> Buscar</span>
                          <input
                            type="search"
                            value={prospectSearch}
                            onChange={(event) => setProspectSearch(event.target.value)}
                            className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none"
                            placeholder="Nombre comercial, Instagram o ciudad"
                          />
                        </label>

                        {!isMobileLayout ? (
                          <div className="hidden rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4 lg:block">
                            <div className="grid gap-3 lg:grid-cols-3">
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
                                      <span>Instagram: {normalizeInstagramLabel(prospect.instagram)}</span>
                                      <span>Ciudad: {prospect.city || 'Sin ciudad'}</span>
                                      <span>Último contacto: {formatDateTime(resolveProspectLastContact(prospect))}</span>
                                    </div>
                                  </div>
                                </div>
                                <div className="mt-4 flex flex-wrap gap-2">
                                  <button type="button" onClick={() => startEditProspect(prospect)} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50">
                                    <Pencil size={12} /> Editar
                                  </button>
                                  <select className="rounded-2xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700" value={prospect.status} disabled={updatingProspectId === prospect.id} onChange={(event) => void handleProspectStatusChange(prospect, event.target.value as MarketingProspect['status'])}>
                                    <option value="NEW">Nuevo</option>
                                    <option value="CONTACTED">Contactado</option>
                                    <option value="QUALIFIED">Interesado</option>
                                    <option value="CONVERTED">Registrado</option>
                                    <option value="DISCARDED">Descartado</option>
                                  </select>
                                  <button type="button" onClick={() => void handleCopyProspectLink(prospect)} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50">
                                    <Copy size={12} /> Copiar link
                                  </button>
                                  <button type="button" onClick={() => openProspectDetail(prospect.id)} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50">
                                    <Eye size={12} /> Ver detalle
                                  </button>
                                </div>
                                {copiedProspectId === prospect.id ? <p className="mt-2 text-xs text-emerald-700">Link copiado.</p> : null}
                              </article>
                            );
                          })}
                          {filteredProspects.length === 0 ? <div className="rounded-[1.5rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-500">No hay prospectos para los filtros actuales.</div> : null}
                        </div>
                      </>
                    ) : editingProspectId ? (
                      <DetailShell
                        eyebrow="Prospecto"
                        title={editingProspectId === NEW_RECORD_ID ? 'Nuevo prospecto' : 'Editar prospecto'}
                        description="Lead operativo mínimo para saber a quién se escribió, qué link recibió y si terminó registrándose."
                        onBack={closeProspectEditor}
                      >
                        <form onSubmit={(event) => { event.preventDefault(); void submitProspectForm(); }} className={`space-y-4 ${isMobileLayout ? 'pb-[calc(env(safe-area-inset-bottom,0px)+6.5rem)]' : ''}`}>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <label className="text-sm text-stone-700"><span className="mb-2 block">Nombre de contacto</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.fullName} onChange={(event) => setProspectForm((current) => ({ ...current, fullName: event.target.value }))} /></label>
                            <label className="text-sm text-stone-700"><span className="mb-2 block">Nombre comercial</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.businessName} onChange={(event) => setProspectForm((current) => ({ ...current, businessName: event.target.value }))} /></label>
                            <label className="text-sm text-stone-700"><span className="mb-2 block">Instagram</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.instagram} onChange={(event) => setProspectForm((current) => ({ ...current, instagram: event.target.value }))} placeholder="@barberia o https://instagram.com/..." /></label>
                            <label className="text-sm text-stone-700"><span className="mb-2 block">Ciudad</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.city} onChange={(event) => setProspectForm((current) => ({ ...current, city: event.target.value }))} /></label>
                            <label className="text-sm text-stone-700"><span className="mb-2 block">WhatsApp</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.whatsapp} onChange={(event) => setProspectForm((current) => ({ ...current, whatsapp: event.target.value }))} /></label>
                            <label className="text-sm text-stone-700"><span className="mb-2 block">Email</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.email} onChange={(event) => setProspectForm((current) => ({ ...current, email: event.target.value }))} /></label>
                            <label className="text-sm text-stone-700"><span className="mb-2 block">Estado</span><select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.status} onChange={(event) => setProspectForm((current) => ({ ...current, status: event.target.value as MarketingProspect['status'] }))}><option value="NEW">Nuevo</option><option value="CONTACTED">Contactado</option><option value="QUALIFIED">Interesado</option><option value="CONVERTED">Registrado</option><option value="DISCARDED">Descartado</option></select></label>
                            <label className="text-sm text-stone-700"><span className="mb-2 block">Origen</span><select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.source} onChange={(event) => setProspectForm((current) => ({ ...current, source: event.target.value as MarketingProspect['source'] }))}><option value="MANUAL">Manual</option><option value="PUBLIC_CONTACT">Contacto público</option><option value="IMPORT">Importado</option><option value="OTHER">Otro</option></select></label>
                            <label className="sm:col-span-2 text-sm text-stone-700"><span className="mb-2 block">Campaña</span><select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.campaignId} onChange={(event) => setProspectForm((current) => ({ ...current, campaignId: event.target.value }))}><option value="">Sin campaña</option>{campaignOptions.map((campaign) => <option key={campaign.value} value={campaign.value}>{campaign.label}</option>)}</select></label>
                            <label className="sm:col-span-2 text-sm text-stone-700"><span className="mb-2 block">Notas</span><textarea className="min-h-28 w-full rounded-2xl border border-stone-300 px-4 py-3" value={prospectForm.notes} onChange={(event) => setProspectForm((current) => ({ ...current, notes: event.target.value }))} /></label>
                          </div>
                          {!isMobileLayout ? (
                            <div className="flex flex-wrap gap-3">
                              <button type="button" onClick={closeProspectEditor} className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">Cancelar</button>
                              <button type="submit" disabled={savingProspect || !prospectForm.fullName.trim()} className="rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{savingProspect ? 'Guardando...' : editingProspectId === NEW_RECORD_ID ? 'Crear prospecto' : 'Guardar cambios'}</button>
                            </div>
                          ) : null}
                        </form>
                        {isMobileLayout ? (
                          <MobileEditActionBar secondaryLabel="Cancelar" primaryLabel={editingProspectId === NEW_RECORD_ID ? 'Crear' : 'Guardar'} onSecondary={closeProspectEditor} onPrimary={() => void submitProspectForm()} primaryDisabled={!prospectForm.fullName.trim() || savingProspect} loading={savingProspect} />
                        ) : null}
                      </DetailShell>
                    ) : selectedProspect ? (
                      <DetailShell
                        eyebrow="Prospecto"
                        title={selectedProspect.businessName || selectedProspect.fullName}
                        description={`Campaña ${selectedProspect.campaign ? `${selectedProspect.campaign.code} · ${selectedProspect.campaign.name}` : 'sin campaña'} · ${resolveProspectRegistered(selectedProspect) ? 'registrado' : 'sin registro'}`}
                        onBack={() => setSelectedProspectId(null)}
                      >
                        <div className="flex flex-wrap gap-2">
                          <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusTone(selectedProspect.status)}`}>{prospectStatusLabel(selectedProspect.status)}</span>
                          <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${resolveProspectRegistered(selectedProspect) ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-stone-200 bg-stone-50 text-stone-700'}`}>{resolveProspectRegistered(selectedProspect) ? 'Registrado' : 'Sin registro'}</span>
                        </div>

                        <div className="grid gap-4 lg:grid-cols-2">
                          <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
                            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">Resumen</p>
                            <div className="mt-3 space-y-2 text-sm text-stone-700">
                              <p><span className="font-semibold text-ink">Contacto:</span> {selectedProspect.fullName}</p>
                              <p><span className="font-semibold text-ink">Instagram:</span> {normalizeInstagramLabel(selectedProspect.instagram)}</p>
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
                            <select className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700" value={selectedProspect.status} disabled={updatingProspectId === selectedProspect.id} onChange={(event) => void handleProspectStatusChange(selectedProspect, event.target.value as MarketingProspect['status'])}>
                              <option value="NEW">Nuevo</option>
                              <option value="CONTACTED">Contactado</option>
                              <option value="QUALIFIED">Interesado</option>
                              <option value="CONVERTED">Registrado</option>
                              <option value="DISCARDED">Descartado</option>
                            </select>
                          </div>
                          {copiedProspectId === selectedProspect.id ? <p className="mt-2 text-xs text-emerald-700">Link copiado.</p> : null}
                        </div>
                      </DetailShell>
                    ) : null}
                  </div>
                ) : (
                  <div className="mt-4 space-y-4">
                    {campaignListMode ? (
                      <>
                        <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
                          <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500"><Search size={14} /> Buscar</span>
                          <input
                            type="search"
                            value={campaignSearch}
                            onChange={(event) => setCampaignSearch(event.target.value)}
                            className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none"
                            placeholder="Nombre o código"
                          />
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
                      <DetailShell
                        eyebrow="Campaña"
                        title={editingCampaignId === NEW_RECORD_ID ? 'Nueva campaña' : 'Editar campaña'}
                        description="Lista simple para operar campañas sin convertir Marketing en un dashboard dentro de la lista."
                        onBack={closeCampaignEditor}
                      >
                        <form onSubmit={(event) => { event.preventDefault(); void submitCampaignForm(); }} className={`space-y-4 ${isMobileLayout ? 'pb-[calc(env(safe-area-inset-bottom,0px)+6.5rem)]' : ''}`}>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <label className="text-sm text-stone-700"><span className="mb-2 block">Código</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.code} onChange={(event) => setCampaignForm((current) => ({ ...current, code: event.target.value.toUpperCase() }))} /></label>
                            <label className="text-sm text-stone-700"><span className="mb-2 block">Nombre</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.name} onChange={(event) => setCampaignForm((current) => ({ ...current, name: event.target.value }))} /></label>
                            <label className="text-sm text-stone-700"><span className="mb-2 block">Estado</span><select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.status} onChange={(event) => setCampaignForm((current) => ({ ...current, status: event.target.value as MarketingCampaign['status'] }))}><option value="DRAFT">Draft</option><option value="ACTIVE">Activa</option><option value="PAUSED">Pausada</option><option value="ARCHIVED">Archivada</option></select></label>
                            <label className="text-sm text-stone-700"><span className="mb-2 block">Canal</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.channel} onChange={(event) => setCampaignForm((current) => ({ ...current, channel: event.target.value }))} /></label>
                            <label className="text-sm text-stone-700"><span className="mb-2 block">UTM source</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.utmSource} onChange={(event) => setCampaignForm((current) => ({ ...current, utmSource: event.target.value }))} /></label>
                            <label className="text-sm text-stone-700"><span className="mb-2 block">UTM medium</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.utmMedium} onChange={(event) => setCampaignForm((current) => ({ ...current, utmMedium: event.target.value }))} /></label>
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
                        {isMobileLayout ? (
                          <MobileEditActionBar secondaryLabel="Cancelar" primaryLabel={editingCampaignId === NEW_RECORD_ID ? 'Crear' : 'Guardar'} onSecondary={closeCampaignEditor} onPrimary={() => void submitCampaignForm()} primaryDisabled={!campaignForm.code.trim() || !campaignForm.name.trim() || savingCampaign} loading={savingCampaign} />
                        ) : null}
                      </DetailShell>
                    ) : selectedCampaign ? (
                      <DetailShell
                        eyebrow="Campaña"
                        title={selectedCampaign.name}
                        description={`${selectedCampaign.code} · ${campaignStatusLabel(selectedCampaign.status)} · ${selectedCampaign.defaultBenefitCode ? selectedCampaign.defaultBenefitCode.code : 'sin BenefitCode'}`}
                        onBack={() => setSelectedCampaignId(null)}
                      >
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
              </section>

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
                    <label className="text-sm text-stone-700">
                      <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Estado</span>
                      <select className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3" value={campaignStatusFilter} onChange={(event) => setCampaignStatusFilter(event.target.value as CampaignStatusFilter)}>
                        <option value="ALL">Todas</option><option value="DRAFT">Draft</option><option value="ACTIVE">Activa</option><option value="PAUSED">Pausada</option><option value="ARCHIVED">Archivada</option>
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
                        {campaign.status !== 'ACTIVE' ? <button type="button" onClick={() => void handleCampaignStatusChange(campaign, 'ACTIVE')} disabled={updatingCampaignId === campaign.id} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"><Play size={12} /> Activar</button> : <button type="button" onClick={() => void handleCampaignStatusChange(campaign, 'PAUSED')} disabled={updatingCampaignId === campaign.id} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"><Pause size={12} /> Pausar</button>}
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
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Estado</span><select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.status} onChange={(event) => setCampaignForm((current) => ({ ...current, status: event.target.value as MarketingCampaign['status'] }))}><option value="DRAFT">Draft</option><option value="ACTIVE">Activa</option><option value="PAUSED">Pausada</option><option value="ARCHIVED">Archivada</option></select></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">Canal</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.channel} onChange={(event) => setCampaignForm((current) => ({ ...current, channel: event.target.value }))} /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">UTM source</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.utmSource} onChange={(event) => setCampaignForm((current) => ({ ...current, utmSource: event.target.value }))} /></label>
                    <label className="text-sm text-stone-700"><span className="mb-2 block">UTM medium</span><input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={campaignForm.utmMedium} onChange={(event) => setCampaignForm((current) => ({ ...current, utmMedium: event.target.value }))} /></label>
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
                {isMobileLayout ? <MobileEditActionBar secondaryLabel="Cancelar" primaryLabel={editingCampaignId === NEW_RECORD_ID ? 'Crear' : 'Guardar'} onSecondary={closeCampaignEditor} onPrimary={() => void submitCampaignForm()} primaryDisabled={!campaignForm.code.trim() || !campaignForm.name.trim() || savingCampaign} loading={savingCampaign} /> : null}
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
                      {selectedCampaign.status !== 'ACTIVE' ? <button type="button" onClick={() => void handleCampaignStatusChange(selectedCampaign, 'ACTIVE')} disabled={updatingCampaignId === selectedCampaign.id} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700"><Play size={14} /> Activar</button> : <button type="button" onClick={() => void handleCampaignStatusChange(selectedCampaign, 'PAUSED')} disabled={updatingCampaignId === selectedCampaign.id} className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700"><Pause size={14} /> Pausar</button>}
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
      </section>

      <section className="rounded-[1.75rem] border border-dashed border-stone-300 bg-stone-50 px-4 py-4 text-sm text-stone-600 shadow-sm">
        <div className="flex items-start gap-3">
          <Filter size={18} className="mt-0.5 text-stone-500" />
          <div>
            <p className="font-semibold text-stone-800">Filtros mínimos del primer slice</p>
            <p className="mt-1">Sólo quedaron Estado, Campaña y Registrado porque responden las preguntas de negocio de arranque: a quién escribimos, desde qué campaña salió el link y quién terminó registrándose.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
