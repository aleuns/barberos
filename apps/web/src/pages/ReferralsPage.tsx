import { useEffect, useMemo, useState } from 'react';
import { Copy, Gift, MessageCircle, Users } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { buildMarketingSiteUrl } from '../lib/marketingSite';

type ReferralSummary = {
  code: string;
  active: boolean;
  promotionType: 'FREE_DAYS';
  freeDays: number;
  createdAt: string;
  invitationPath: string;
  metrics: {
    totalRegistered: number;
    totalActive: number;
    pendingActivation: number;
    points: number;
    rewardPointsAccumulated: number;
    rewardPointsPending: number;
    rewardPointsSettled: number;
  };
  receivedReferral: {
    referrerBusinessName: string;
    code: string;
    promotionType: 'FREE_DAYS';
    freeDays: number;
    status: string;
    awardedPlan: string | null;
    registeredAt: string;
    activatedAt: string | null;
    awardedPoints: number;
    pointsAwardedAt: string | null;
  } | null;
};

type ReferralItem = {
  id: string;
  status: string;
  initialPlan: string | null;
  awardedPlan: string | null;
  code: string;
  promotionType: 'FREE_DAYS';
  freeDays: number;
  codeActive: boolean;
  codeCreatedAt: string;
  referrerAwardedPoints: number;
  referredAwardedPoints: number;
  registeredAt: string;
  activatedAt: string | null;
  referrerPointsAwardedAt: string | null;
  referredPointsAwardedAt: string | null;
  referredAccount: {
    id: string;
    businessName: string;
    slug: string;
    createdAt: string;
  };
};

function formatDate(value?: string | null) {
  if (!value) {
    return 'Sin datos';
  }

  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value));
}

function formatStatus(status: string) {
  switch (status) {
    case 'PENDING':
      return 'Pendiente de activación';
    case 'ACTIVE':
      return 'Activo';
    case 'POINTS_AWARDED':
      return 'Convertido y acreditado';
    case 'CANCELLED':
      return 'Cancelado';
    case 'REJECTED':
      return 'Rechazado';
    default:
      return status;
  }
}

export function ReferralsPage() {
  const { account } = useAuth();
  const [summary, setSummary] = useState<ReferralSummary | null>(null);
  const [items, setItems] = useState<ReferralItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    void Promise.all([api.get('/me/referrals/summary'), api.get('/me/referrals')])
      .then(([summaryResponse, itemsResponse]) => {
        setSummary(summaryResponse.data);
        setItems(itemsResponse.data.items ?? []);
      })
      .finally(() => setLoading(false));
  }, []);

  const invitationLink = useMemo(() => {
    if (!summary) {
      return '';
    }

    return buildMarketingSiteUrl(summary.invitationPath);
  }, [summary]);

  async function copyText(value: string, message: string) {
    await navigator.clipboard.writeText(value);
    setFeedback(message);
    window.setTimeout(() => setFeedback(''), 1800);
  }

  const whatsappLink = useMemo(() => {
    if (!summary) {
      return '#';
    }

    const accountName = account?.businessName ?? 'BarberOS.fashion';
    const message = `Te comparto mi código de referido de ${accountName}: ${summary.code}. Registrate desde ${invitationLink} y obtené hasta ${summary.freeDays} días gratis si supera el trial base de 60 días.`;
    return `https://wa.me/?text=${encodeURIComponent(message)}`;
  }, [account?.businessName, invitationLink, summary]);

  if (loading) {
    return <div className="text-stone-500">Cargando referidos...</div>;
  }

  if (!summary) {
    return <div className="text-stone-500">No pudimos cargar tus referidos.</div>;
  }

  const cards = [
    { label: 'Referidos registrados', value: summary.metrics.totalRegistered, icon: <Users size={18} /> },
    { label: 'Conversiones pagas', value: summary.metrics.totalActive, icon: <Gift size={18} /> },
    { label: 'Saldo pendiente', value: summary.metrics.rewardPointsPending, icon: <Gift size={18} /> },
    { label: 'Saldo liquidado', value: summary.metrics.rewardPointsSettled, icon: <Gift size={18} /> },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-[2rem] border border-stone-200 bg-white p-8 shadow-sm">
        <p className="text-sm uppercase tracking-[0.24em] text-copper">Referidos</p>
        <h1 className="mt-3 font-display text-4xl text-ink">Referí cuentas y separá beneficio de recompensa</h1>
        <p className="mt-3 max-w-3xl text-sm leading-7 text-stone-600">Beneficio para invitados: {summary.freeDays} días gratis con tu código, siempre aplicando el mayor beneficio frente al trial base.</p>
        <p className="mt-2 max-w-3xl text-sm leading-7 text-stone-500">Recompensa del referente: puntos o créditos de referido. Se acreditan por evento y quedan disponibles para liquidación manual o canje futuro, sin descontar automáticamente el SaaS en esta fase.</p>

        <div className="mt-6 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <div className="rounded-3xl bg-stone-950 p-6 text-white shadow-sm">
            <p className="text-xs uppercase tracking-[0.22em] text-copper">Código propio</p>
            <p className="mt-3 font-display text-4xl">{summary.code}</p>
            <p className="mt-3 text-sm text-stone-300">{summary.active ? `Código activo para invitar nuevas barberías. Beneficio comercial: ${summary.freeDays} días gratis.` : 'Código pausado temporalmente.'}</p>
            <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-stone-200">
              <p>Vigencia: {summary.active ? 'Vigente mientras el código siga activo' : 'Inactivo'}</p>
              <p className="mt-1">Creado: {formatDate(summary.createdAt)}</p>
              <p className="mt-1">Recompensa actual del referente: {summary.metrics.rewardPointsAccumulated} puntos acumulados.</p>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" className="rounded-2xl bg-white/10 px-4 py-3 text-sm font-semibold text-white" onClick={() => copyText(summary.code, 'Código copiado.')}> <Copy className="mr-2 inline-block" size={16} /> Copiar código</button>
              <button type="button" className="rounded-2xl bg-white/10 px-4 py-3 text-sm font-semibold text-white" onClick={() => copyText(invitationLink, 'Link copiado.')}> <Copy className="mr-2 inline-block" size={16} /> Copiar link</button>
              <a className="rounded-2xl bg-copper px-4 py-3 text-sm font-semibold text-white" href={whatsappLink} target="_blank" rel="noreferrer"> <MessageCircle className="mr-2 inline-block" size={16} /> Compartir por WhatsApp</a>
            </div>
            {feedback ? <p className="mt-4 text-sm text-emerald-300">{feedback}</p> : null}
          </div>

          <div className="rounded-3xl border border-stone-200 bg-sand p-6 shadow-sm">
            <p className="text-xs uppercase tracking-[0.22em] text-stone-500">Link de invitación</p>
            <p className="mt-3 break-all text-sm font-semibold text-stone-800">{invitationLink}</p>
            {summary.receivedReferral ? (
              <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                <p className="font-semibold">Tu cuenta fue registrada con un código referido válido.</p>
                <p className="mt-2">Beneficio comercial visible: hasta {summary.receivedReferral.freeDays} días gratis si supera el trial base de 60 días.</p>
                <p className="mt-2">Referente: {summary.receivedReferral.referrerBusinessName}</p>
                <p className="mt-1">Estado: {formatStatus(summary.receivedReferral.status)}</p>
              </div>
            ) : (
              <div className="mt-6 rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-600">
                Compartí tu código y otorgá días gratis cuando una barbería se registre. Tu recompensa queda separada como puntos o créditos de referido.
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-stone-500">
              <p className="text-xs uppercase tracking-[0.18em]">{card.label}</p>
              {card.icon}
            </div>
            <p className="mt-4 font-display text-4xl text-ink">{card.value}</p>
          </div>
        ))}
      </div>

      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl text-ink">Detalle de referidos</h2>
            <p className="mt-2 text-sm text-stone-600">Seguí registros, conversiones y el saldo de recompensa del referente sin mezclarlo con el beneficio FREE_DAYS del invitado.</p>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="mt-6 rounded-3xl border border-dashed border-stone-300 bg-sand p-8 text-center text-sm text-stone-600">
            Todavía no tenés referidos registrados.
          </div>
        ) : (
          <div className="mt-6 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-left text-stone-500">
                  <th className="pb-3 pr-4 font-medium">Barbería invitada</th>
                  <th className="pb-3 pr-4 font-medium">Registro</th>
                  <th className="pb-3 pr-4 font-medium">Beneficio</th>
                  <th className="pb-3 pr-4 font-medium">Estado</th>
                  <th className="pb-3 pr-4 font-medium">Vigencia</th>
                  <th className="pb-3 font-medium">Recompensa</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className="border-b border-stone-100 align-top">
                    <td className="py-4 pr-4">
                      <p className="font-semibold text-stone-900">{item.referredAccount.businessName}</p>
                      <p className="mt-1 text-xs text-stone-500">Slug: {item.referredAccount.slug}</p>
                    </td>
                    <td className="py-4 pr-4 text-stone-700">{formatDate(item.registeredAt)}</td>
                    <td className="py-4 pr-4 text-stone-700">{item.freeDays} días gratis</td>
                    <td className="py-4 pr-4">
                      <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-700">{formatStatus(item.status)}</span>
                    </td>
                    <td className="py-4 pr-4 text-stone-700">{item.codeActive ? 'Vigente' : 'Inactivo'}</td>
                    <td className="py-4 font-semibold text-ink">{item.referrerAwardedPoints} pts</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}