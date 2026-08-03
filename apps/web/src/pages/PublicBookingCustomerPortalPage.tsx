import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, resolveAssetUrl } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';

type PortalStatus =
  | 'PENDIENTE'
  | 'CONFIRMADO'
  | 'EN_ATENCION'
  | 'ATENDIDO'
  | 'CANCELADO'
  | 'NO_ASISTIO';

type PortalResponse = {
  brand: {
    businessName: string;
    logoUrl?: string | null;
    primaryColor?: string | null;
    subtitle?: string | null;
    publicSlug?: string | null;
    publicAddress?: string | null;
  };
  booking: {
    turnoId: string;
    status: PortalStatus;
    customer: {
      name: string;
      phone: string;
      email?: string | null;
    };
    branch: {
      id: string;
      name: string;
    };
    service: {
      id: string;
      name: string;
      durationMinutes: number;
      price: number;
    };
    professional?: {
      id: string;
      displayName: string;
    } | null;
    requestedSlot: {
      startsAt: string;
      endsAt: string;
      formatted: string;
    };
    approvedTurno?: {
      id: string;
      date: string;
      dateLabel: string;
      horaInicio: string;
      horaFin: string;
      estado: string;
      estadoAtencion: string;
      estadoCobro: string;
    } | null;
    customerActions: {
      confirmedAt?: string | null;
      changeRequestedAt?: string | null;
      changeRequestMessage?: string | null;
      changeRequestedDatePreference?: string | null;
      changeRequestedTimePreference?: string | null;
      cancelledAt?: string | null;
    };
  };
  contact: {
    businessName: string;
    replyToEmail?: string | null;
    publicPhone?: string | null;
    publicAddress?: string | null;
    replyToLabel?: string | null;
    whatsappPhone?: string | null;
    whatsappUrl?: string | null;
    emailUrl?: string | null;
  };
  actions: {
    canConfirm: boolean;
    canRequestChange: boolean;
    canCancel: boolean;
    confirmLabel: string;
    cancelLabel: string;
    changeMode?: 'REQUEST_CHANGE' | 'CANCEL_AND_REBOOK';
    rebookLabel?: string | null;
    rebookPath?: string | null;
    portalActionUnavailableReason?: string | null;
  };
};

function statusLabel(status: PortalStatus) {
  switch (status) {
    case 'PENDIENTE':
      return 'Pendiente';
    case 'CONFIRMADO':
      return 'Confirmado';
    case 'EN_ATENCION':
      return 'En atención';
    case 'ATENDIDO':
      return 'Atendido';
    case 'NO_ASISTIO':
      return 'No asistió';
    case 'CANCELADO':
      return 'Cancelada';
    default:
      return status;
  }
}

function statusClass(status: PortalStatus) {
  switch (status) {
    case 'PENDIENTE':
      return 'border-amber-200 bg-amber-50 text-amber-900';
    case 'CONFIRMADO':
      return 'border-emerald-200 bg-emerald-50 text-emerald-900';
    case 'EN_ATENCION':
      return 'border-sky-200 bg-sky-50 text-sky-900';
    case 'ATENDIDO':
      return 'border-emerald-200 bg-emerald-50 text-emerald-900';
    case 'NO_ASISTIO':
      return 'border-red-200 bg-red-50 text-red-900';
    case 'CANCELADO':
      return 'border-stone-200 bg-stone-100 text-stone-700';
    default:
      return 'border-stone-200 bg-stone-100 text-stone-700';
  }
}

function formatPortalDate(value: string, fallback?: string | null) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return fallback?.split(',')[0]?.trim() ?? fallback ?? '';
  }

  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}

function formatPortalTime(value: string, fallback?: string | null) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    const fallbackTime = fallback?.split(',')[1]?.trim();
    return fallbackTime ?? '';
  }

  return new Intl.DateTimeFormat('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  }).format(parsed);
}

function resolveSummaryCopy(portal: PortalResponse) {
  if (portal.booking.status === 'PENDIENTE') {
    return {
      title: 'Turno pendiente de aprobación',
      message: 'El salón revisará tu reserva desde la agenda.',
    };
  }

  if (portal.booking.status === 'CONFIRMADO') {
    if (portal.actions.canConfirm && !portal.booking.customerActions.confirmedAt) {
      return {
        title: 'Turno actualizado',
        message: 'Revisá el nuevo día y horario.',
      };
    }

    return {
      title: 'Turno confirmado',
      message: 'Te esperamos en el horario indicado.',
    };
  }

  if (portal.booking.status === 'EN_ATENCION') {
    return {
      title: 'Turno en atención',
      message: 'Tu turno ya está siendo atendido.',
    };
  }

  if (portal.booking.status === 'ATENDIDO') {
    return {
      title: 'Turno atendido',
      message: 'Este turno ya fue completado.',
    };
  }

  if (portal.booking.status === 'NO_ASISTIO') {
    return {
      title: 'Reserva no confirmada',
      message: 'El salón no pudo confirmar esta reserva.',
    };
  }

  if (portal.booking.status === 'CANCELADO') {
    return {
      title: 'Reserva cancelada',
      message: 'Esta reserva ya no está activa.',
    };
  }

  return {
    title: 'Reserva no disponible',
    message: 'Este enlace ya no está activo.',
  };
}

export function PublicBookingCustomerPortalPage() {
  const { token } = useParams();
  const [portal, setPortal] = useState<PortalResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [processingAction, setProcessingAction] = useState<'confirm' | 'request-change' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [changeMessage, setChangeMessage] = useState('');
  const [requestedDate, setRequestedDate] = useState('');
  const [requestedTime, setRequestedTime] = useState('');
  const [confirmCancelAndRebook, setConfirmCancelAndRebook] = useState(false);
  const [confirmCancellation, setConfirmCancellation] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [activeSheet, setActiveSheet] = useState<'change' | 'cancel' | null>(null);

  const accentColor = portal?.brand.primaryColor?.trim() || '#9a5a2b';

  useEffect(() => {
    if (!token) {
      setLoading(false);
      setError('El enlace público no es válido.');
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    void api.get<PortalResponse>(`/public/booking-access/${encodeURIComponent(token)}`)
      .then((response) => {
        if (cancelled) {
          return;
        }

        setPortal(response.data);
        setLoading(false);
      })
      .catch((loadError) => {
        if (cancelled) {
          return;
        }

        setPortal(null);
        setError(humanizeApiError(loadError, { fallback: 'No pudimos abrir este enlace público.' }));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  async function runAction(action: 'confirm' | 'request-change' | 'cancel') {
    if (!token) {
      return;
    }

    try {
      setProcessingAction(action);
      setError(null);
      setSuccessMessage(null);

      const response = action === 'confirm'
        ? await api.post<PortalResponse>(`/public/booking-access/${encodeURIComponent(token)}/confirm`)
        : action === 'cancel'
          ? await api.post<PortalResponse>(`/public/booking-access/${encodeURIComponent(token)}/cancel`)
          : await api.post<PortalResponse>(`/public/booking-access/${encodeURIComponent(token)}/request-change`, {
              message: changeMessage,
              requestedDate,
              requestedTime,
              confirmCancellation: portal?.actions.changeMode === 'CANCEL_AND_REBOOK' ? confirmCancelAndRebook : false,
            });

      setPortal(response.data);
      setActiveSheet(null);
      if (action === 'confirm') {
        setSuccessMessage('Avisamos al salón que este horario te sirve.');
      } else if (action === 'cancel') {
        setSuccessMessage(response.data.booking.approvedTurno?.estado === 'CANCELADO'
          ? 'Tu turno fue cancelado.'
          : response.data.booking.status === 'CANCELADO'
            ? 'La reserva quedó cancelada.'
            : 'Avisamos al salón que querés cancelar este turno.');
      } else {
        setSuccessMessage(response.data.booking.approvedTurno?.estado === 'CANCELADO'
          ? 'Tu turno fue cancelado. Para elegir un nuevo horario, hacé una nueva reserva desde la página del salón.'
          : 'Avisamos al salón que querés reprogramar.');
        setChangeMessage('');
        setRequestedDate('');
        setRequestedTime('');
        setConfirmCancelAndRebook(false);
      }
      setConfirmCancellation(false);
    } catch (actionError) {
      setError(humanizeApiError(actionError, { fallback: 'No pudimos procesar esta acción pública.' }));
    } finally {
      setProcessingAction(null);
    }
  }

  if (loading) {
    return <div className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_top,_#f4efe4,_#f8f5ee_42%,_#fdfcf9)] px-6 text-stone-500">Cargando tu reserva...</div>;
  }

  const brandLogoUrl = portal?.brand.logoUrl
    ? (resolveAssetUrl(portal.brand.logoUrl) ?? undefined)
    : undefined;

  const summaryCopy = portal ? resolveSummaryCopy(portal) : null;
  const summaryDate = portal
    ? (portal.booking.approvedTurno?.dateLabel ?? formatPortalDate(portal.booking.requestedSlot.startsAt, portal.booking.requestedSlot.formatted))
    : '';
  const summaryTime = portal
    ? (portal.booking.approvedTurno?.horaInicio ?? formatPortalTime(portal.booking.requestedSlot.startsAt, portal.booking.requestedSlot.formatted))
    : '';
  const historyItems = portal ? [
    portal.booking.customerActions.confirmedAt ? 'Confirmaste que el horario te sirve.' : null,
    portal.booking.customerActions.changeRequestedAt ? 'Ya registramos un pedido de cambio desde este portal.' : null,
    portal.booking.customerActions.cancelledAt ? 'Ya registramos una cancelación.' : null,
  ].filter((item): item is string => Boolean(item)) : [];

  const primaryActions: Array<{ key: string; kind: 'button' | 'link' | 'external'; label: string; tone: 'primary' | 'secondary' | 'danger'; onClick?: () => void; href?: string; disabled?: boolean }> = [];

  if (portal) {
    if (portal.actions.canConfirm) {
      primaryActions.push({
        key: 'confirm',
        kind: 'button',
        label: processingAction === 'confirm' ? 'Confirmando...' : portal.actions.confirmLabel,
        tone: 'primary',
        onClick: () => void runAction('confirm'),
        disabled: processingAction !== null,
      });
    }

    if (portal.actions.canRequestChange) {
      primaryActions.push({
        key: 'change',
        kind: 'button',
        label: 'Necesito cambiar el turno',
        tone: primaryActions.length === 0 ? 'primary' : 'secondary',
        onClick: () => {
          setError(null);
          setActiveSheet('change');
        },
        disabled: processingAction !== null,
      });
    }

    if (portal.contact.whatsappUrl) {
      primaryActions.push({
        key: 'whatsapp',
        kind: 'external',
        label: 'Escribir por WhatsApp',
        tone: primaryActions.length === 0 ? 'primary' : 'secondary',
        href: portal.contact.whatsappUrl,
      });
    }

    if (!portal.actions.canConfirm && portal.actions.canCancel) {
      primaryActions.push({
        key: 'cancel',
        kind: 'button',
        label: portal.actions.cancelLabel,
        tone: 'danger',
        onClick: () => {
          setError(null);
          setActiveSheet('cancel');
        },
        disabled: processingAction !== null,
      });
    }

    if (!portal.actions.canConfirm && primaryActions.length === 0 && portal.actions.rebookPath) {
      primaryActions.push({
        key: 'rebook',
        kind: 'link',
        label: portal.actions.rebookLabel ?? 'Reservar nuevo turno',
        tone: 'primary',
        href: portal.actions.rebookPath,
      });
    }
  }

  const visiblePrimaryActions = primaryActions.slice(0, 3);

  const secondaryActions: Array<{ key: string; label: string; kind: 'button' | 'link' | 'external'; href?: string; onClick?: () => void }> = [];

  if (portal) {
    if (portal.actions.canConfirm && portal.actions.canCancel) {
      secondaryActions.push({
        key: 'cancel',
        kind: 'button',
        label: portal.actions.cancelLabel,
        onClick: () => setActiveSheet('cancel'),
      });
    }

    if (portal.contact.emailUrl) {
      secondaryActions.push({
        key: 'email',
        kind: 'external',
        label: 'Escribir por email',
        href: portal.contact.emailUrl,
      });
    }

    if (portal.actions.rebookPath && !visiblePrimaryActions.some((action) => action.key === 'rebook')) {
      secondaryActions.push({
        key: 'rebook',
        kind: 'link',
        label: portal.actions.rebookLabel ?? 'Reservar nuevo turno',
        href: portal.actions.rebookPath,
      });
    }
  }

  function actionClass(tone: 'primary' | 'secondary' | 'danger') {
    if (tone === 'primary') {
      return 'text-white shadow-sm';
    }

    if (tone === 'danger') {
      return 'border border-red-200 bg-red-50 text-red-700';
    }

    return 'border border-stone-300 bg-white text-stone-700';
  }

  const brandInitial = (portal?.brand.businessName ?? portal?.contact.businessName ?? 'B').trim().charAt(0).toUpperCase();

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,_#f4efe4,_#f8f5ee_40%,_#fcfaf6)] px-4 py-6 text-ink sm:px-6 sm:py-8">
      <div className="mx-auto w-full max-w-3xl space-y-4 sm:space-y-5">
        <header className="rounded-[1.75rem] border border-stone-200/90 bg-white/90 px-4 py-4 shadow-sm backdrop-blur sm:px-5">
          <div className="flex items-center gap-3">
            {brandLogoUrl ? (
              <img src={brandLogoUrl} alt={portal?.brand.businessName} className="h-12 w-12 rounded-2xl object-cover ring-1 ring-stone-200" />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl text-lg font-semibold text-white" style={{ backgroundColor: accentColor }}>{brandInitial}</div>
            )}
            <div className="min-w-0">
              <p className="truncate font-display text-xl text-ink">{portal?.brand.businessName ?? portal?.contact.businessName ?? 'Tu reserva'}</p>
              <p className="text-sm text-stone-500">Gestión de reserva</p>
            </div>
          </div>
        </header>

        {error ? <div className="rounded-[1.5rem] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">{error}</div> : null}
        {successMessage ? <div className="rounded-[1.5rem] border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{successMessage}</div> : null}

        {portal ? (
          <>
            <section data-testid="portal-summary-card" className="overflow-hidden rounded-[2rem] border border-stone-200 bg-white shadow-lg shadow-stone-200/50">
              <div className="border-b border-stone-100 px-5 py-5 sm:px-7 sm:py-6" style={{ background: `linear-gradient(135deg, ${accentColor}14, transparent 60%)` }}>
                <div className="flex flex-wrap items-center gap-3">
                  <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${statusClass(portal.booking.status)}`}>{statusLabel(portal.booking.status)}</span>
                  {portal.brand.subtitle ? <span className="text-xs text-stone-500">{portal.brand.subtitle}</span> : null}
                </div>
                <h1 className="mt-4 font-display text-3xl leading-tight text-ink sm:text-[2.2rem]">{summaryCopy?.title}</h1>
                <p className="mt-2 text-sm leading-6 text-stone-600">{summaryCopy?.message}</p>
              </div>

              <div className="space-y-5 px-5 py-5 sm:px-7 sm:py-6">
                <div>
                  <p className="text-sm uppercase tracking-[0.18em] text-stone-500">Fecha y hora</p>
                  <p className="mt-2 text-3xl font-semibold leading-none text-ink sm:text-4xl">{summaryDate}</p>
                  <p className="mt-2 text-2xl font-semibold text-ink sm:text-3xl">{summaryTime}</p>
                </div>

                <div className="space-y-3 text-sm text-stone-700">
                  <div>
                    <p className="text-xs uppercase tracking-[0.16em] text-stone-500">Servicio</p>
                    <p className="mt-1 text-base font-semibold text-ink">{portal.booking.service.name}</p>
                  </div>
                  {portal.booking.professional?.displayName ? (
                    <div>
                      <p className="text-xs uppercase tracking-[0.16em] text-stone-500">Profesional</p>
                      <p className="mt-1">{portal.booking.professional.displayName}</p>
                    </div>
                  ) : null}
                  {portal.booking.branch.name ? (
                    <div>
                      <p className="text-xs uppercase tracking-[0.16em] text-stone-500">Sucursal</p>
                      <p className="mt-1">{portal.booking.branch.name}</p>
                    </div>
                  ) : null}
                </div>

                <div className="space-y-3">
                  <div data-testid="portal-primary-actions" className="space-y-3">
                  {visiblePrimaryActions.map((action) => {
                    const className = `flex w-full items-center justify-center rounded-2xl px-4 py-3.5 text-sm font-semibold transition disabled:opacity-60 ${actionClass(action.tone)}`;

                    if (action.kind === 'link' && action.href) {
                      return (
                        <Link key={action.key} to={action.href} className={className} style={action.tone === 'primary' ? { backgroundColor: accentColor } : undefined}>
                          {action.label}
                        </Link>
                      );
                    }

                    if (action.kind === 'external' && action.href) {
                      return (
                        <a key={action.key} href={action.href} target="_blank" rel="noreferrer" className={className} style={action.tone === 'primary' ? { backgroundColor: accentColor } : undefined}>
                          {action.label}
                        </a>
                      );
                    }

                    return (
                      <button key={action.key} type="button" className={className} style={action.tone === 'primary' ? { backgroundColor: accentColor } : undefined} onClick={action.onClick} disabled={action.disabled}>
                        {action.label}
                      </button>
                    );
                  })}
                  </div>

                  {secondaryActions.length > 0 ? (
                    <details className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-600">
                      <summary className="cursor-pointer list-none font-semibold text-ink">Otras acciones</summary>
                      <div className="mt-3 space-y-2">
                        {secondaryActions.map((action) => action.kind === 'link' && action.href ? (
                          <Link key={action.key} to={action.href} className="block text-sm font-medium text-ink underline-offset-2 hover:underline">{action.label}</Link>
                        ) : action.kind === 'external' && action.href ? (
                          <a key={action.key} href={action.href} className="block text-sm font-medium text-ink underline-offset-2 hover:underline">{action.label}</a>
                        ) : (
                          <button key={action.key} type="button" className="block text-left text-sm font-medium text-ink underline-offset-2 hover:underline" onClick={action.onClick}>{action.label}</button>
                        ))}
                      </div>
                    </details>
                  ) : null}
                </div>
              </div>
            </section>

            <section className="rounded-[1.75rem] border border-stone-200 bg-white px-4 py-4 shadow-sm sm:px-5">
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 text-left"
                aria-expanded={detailsOpen}
                onClick={() => setDetailsOpen((current) => !current)}
              >
                <span>
                  <span className="block text-sm font-semibold text-ink">Ver detalles de la reserva</span>
                  <span className="mt-1 block text-xs text-stone-500">Cliente, contacto, observaciones e historial</span>
                </span>
                <span className="text-xl text-stone-400">{detailsOpen ? '−' : '+'}</span>
              </button>

              {detailsOpen ? (
                <div className="mt-4 space-y-4 border-t border-stone-100 pt-4 text-sm text-stone-600">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <p className="text-xs uppercase tracking-[0.16em] text-stone-500">Cliente</p>
                      <p className="mt-1 font-medium text-ink">{portal.booking.customer.name}</p>
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-[0.16em] text-stone-500">Teléfono</p>
                      <p className="mt-1">{portal.booking.customer.phone}</p>
                    </div>
                    {portal.booking.customer.email ? (
                      <div>
                        <p className="text-xs uppercase tracking-[0.16em] text-stone-500">Email</p>
                        <p className="mt-1">{portal.booking.customer.email}</p>
                      </div>
                    ) : null}
                    {portal.booking.customerActions.changeRequestMessage ? (
                      <div>
                        <p className="text-xs uppercase tracking-[0.16em] text-stone-500">Observación</p>
                        <p className="mt-1">{portal.booking.customerActions.changeRequestMessage}</p>
                      </div>
                    ) : null}
                    {portal.contact.publicPhone || portal.contact.replyToEmail || portal.contact.publicAddress ? (
                      <div>
                        <p className="text-xs uppercase tracking-[0.16em] text-stone-500">Contacto del salón</p>
                        <div className="mt-1 space-y-1">
                          {portal.contact.publicPhone ? <p>{portal.contact.publicPhone}</p> : null}
                          {portal.contact.replyToEmail ? <p>{portal.contact.replyToEmail}</p> : null}
                          {portal.contact.publicAddress ? <p>{portal.contact.publicAddress}</p> : null}
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {historyItems.length > 0 ? (
                    <div>
                      <p className="text-xs uppercase tracking-[0.16em] text-stone-500">Acciones realizadas</p>
                      <ul className="mt-2 space-y-2">
                        {historyItems.map((item) => <li key={item}>{item}</li>)}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>

            <footer className="px-1 py-2 text-center text-sm text-stone-500">
              <p className="font-medium text-ink">{portal.brand.businessName}</p>
              <p className="mt-1">Gestión online facilitada por TurnoGestor</p>
            </footer>
          </>
        ) : null}

        {portal && activeSheet === 'change' ? (
          <div className="fixed inset-0 z-50 flex items-end bg-black/35 p-3 sm:items-center sm:justify-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="change-request-title">
            <div className="w-full max-w-lg rounded-[1.75rem] border border-stone-200 bg-white p-5 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 id="change-request-title" className="text-xl font-semibold text-ink">Necesito cambiar el turno</h2>
                  <p className="mt-1 text-sm text-stone-600">
                    {portal.actions.changeMode === 'CANCEL_AND_REBOOK'
                      ? 'Para elegir otro horario, primero se cancelará este turno y después podrás hacer una nueva reserva.'
                      : 'Contanos qué necesitás mover y, si querés, dejá una preferencia de fecha u horario.'}
                  </p>
                </div>
                <button type="button" className="rounded-full px-2 py-1 text-stone-400" onClick={() => setActiveSheet(null)} aria-label="Cerrar">×</button>
              </div>

              {portal.actions.portalActionUnavailableReason ? (
                <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-3 text-xs text-amber-900">{portal.actions.portalActionUnavailableReason}</div>
              ) : null}

              {portal.actions.changeMode === 'CANCEL_AND_REBOOK' ? (
                <>
                  <label className="mt-4 flex items-start gap-3 rounded-2xl border border-stone-200 bg-stone-50 px-3 py-3 text-sm text-stone-700">
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 rounded border-stone-300"
                      checked={confirmCancelAndRebook}
                      onChange={(event) => setConfirmCancelAndRebook(event.target.checked)}
                      disabled={!portal.actions.canRequestChange || processingAction !== null}
                    />
                    <span>Confirmo que quiero cancelar este turno para reservar uno nuevo.</span>
                  </label>
                  <button
                    type="button"
                    className="mt-4 w-full rounded-2xl px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
                    style={{ backgroundColor: accentColor }}
                    onClick={() => void runAction('request-change')}
                    disabled={!portal.actions.canRequestChange || processingAction !== null || !confirmCancelAndRebook}
                  >
                    {processingAction === 'request-change' ? 'Procesando...' : 'Cancelar turno y seguir con una nueva reserva'}
                  </button>
                  {portal.booking.customerActions.cancelledAt && portal.actions.rebookPath ? (
                    <Link to={portal.actions.rebookPath} className="mt-3 inline-flex w-full items-center justify-center rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">
                      {portal.actions.rebookLabel ?? 'Reservar nuevo turno'}
                    </Link>
                  ) : null}
                </>
              ) : (
                <>
                  <textarea className="mt-4 min-h-24 w-full rounded-2xl border border-stone-300 bg-white px-3 py-2.5 text-sm" value={changeMessage} onChange={(event) => setChangeMessage(event.target.value)} placeholder="Necesito moverlo al viernes por la tarde" />
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <input type="date" className="w-full rounded-2xl border border-stone-300 bg-white px-3 py-2.5 text-sm" value={requestedDate} onChange={(event) => setRequestedDate(event.target.value)} />
                    <input type="time" className="w-full rounded-2xl border border-stone-300 bg-white px-3 py-2.5 text-sm" value={requestedTime} onChange={(event) => setRequestedTime(event.target.value)} />
                  </div>
                  <button type="button" className="mt-4 w-full rounded-2xl px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" style={{ backgroundColor: accentColor }} onClick={() => void runAction('request-change')} disabled={!portal.actions.canRequestChange || processingAction !== null || changeMessage.trim().length < 3}>
                    {processingAction === 'request-change' ? 'Enviando...' : 'Solicitar reprogramación'}
                  </button>
                </>
              )}

              <button type="button" className="mt-3 w-full rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => setActiveSheet(null)}>Volver</button>
            </div>
          </div>
        ) : null}

        {portal && activeSheet === 'cancel' ? (
          <div className="fixed inset-0 z-50 flex items-end bg-black/35 p-3 sm:items-center sm:justify-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="cancel-booking-title">
            <div className="w-full max-w-lg rounded-[1.75rem] border border-stone-200 bg-white p-5 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 id="cancel-booking-title" className="text-xl font-semibold text-ink">{portal.actions.cancelLabel}</h2>
                  <p className="mt-1 text-sm text-stone-600">Esta acción avisará al salón y dejará registrado tu pedido.</p>
                </div>
                <button type="button" className="rounded-full px-2 py-1 text-stone-400" onClick={() => setActiveSheet(null)} aria-label="Cerrar">×</button>
              </div>

              <label className="mt-4 flex items-start gap-3 rounded-2xl border border-stone-200 bg-stone-50 px-3 py-3 text-sm text-stone-700">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 rounded border-stone-300"
                  checked={confirmCancellation}
                  onChange={(event) => setConfirmCancellation(event.target.checked)}
                  disabled={!portal.actions.canCancel || processingAction !== null}
                />
                <span>Confirmo que quiero cancelar este turno.</span>
              </label>

              <button type="button" className="mt-4 w-full rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 disabled:opacity-60" onClick={() => void runAction('cancel')} disabled={!portal.actions.canCancel || processingAction !== null || !confirmCancellation}>
                {processingAction === 'cancel' ? 'Procesando...' : 'Confirmar cancelación'}
              </button>
              <button type="button" className="mt-3 w-full rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => setActiveSheet(null)}>Volver</button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}