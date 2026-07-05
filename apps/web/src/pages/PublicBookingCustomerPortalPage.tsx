import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, resolveAssetUrl } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';

type PortalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED';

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
    requestId: string;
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
    case 'PENDING':
      return 'Pendiente';
    case 'APPROVED':
      return 'Aprobada';
    case 'REJECTED':
      return 'Rechazada';
    case 'CANCELLED':
      return 'Cancelada';
    case 'EXPIRED':
      return 'Expirada';
    default:
      return status;
  }
}

function statusClass(status: PortalStatus) {
  switch (status) {
    case 'PENDING':
      return 'border-amber-200 bg-amber-50 text-amber-900';
    case 'APPROVED':
      return 'border-emerald-200 bg-emerald-50 text-emerald-900';
    case 'REJECTED':
      return 'border-red-200 bg-red-50 text-red-900';
    case 'CANCELLED':
      return 'border-stone-200 bg-stone-100 text-stone-700';
    case 'EXPIRED':
      return 'border-slate-200 bg-slate-100 text-slate-700';
    default:
      return 'border-stone-200 bg-stone-100 text-stone-700';
  }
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
      if (action === 'confirm') {
        setSuccessMessage('Avisamos al salón que este horario te sirve.');
      } else if (action === 'cancel') {
        setSuccessMessage(response.data.booking.approvedTurno?.estado === 'CANCELADO'
          ? 'Tu turno fue cancelado.'
          : response.data.booking.status === 'CANCELLED'
            ? 'La solicitud quedó cancelada.'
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
    } catch (actionError) {
      setError(humanizeApiError(actionError, { fallback: 'No pudimos procesar esta acción pública.' }));
    } finally {
      setProcessingAction(null);
    }
  }

  if (loading) {
    return <div className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_top,_#f4efe4,_#f8f5ee_42%,_#fdfcf9)] px-6 text-stone-500">Cargando tu solicitud...</div>;
  }

  const brandLogoUrl = portal?.brand.logoUrl
    ? (resolveAssetUrl(portal.brand.logoUrl) ?? undefined)
    : undefined;

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,_#f4efe4,_#f8f5ee_42%,_#fdfcf9)] px-4 py-10 text-ink sm:px-6">
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <section className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-xl sm:p-8">
          <div className="flex flex-wrap items-center gap-4">
            {brandLogoUrl ? <img src={brandLogoUrl} alt={portal?.brand.businessName} className="h-14 w-14 rounded-2xl object-cover ring-1 ring-stone-200" /> : null}
            <div>
              <p className="text-sm uppercase tracking-[0.28em]" style={{ color: accentColor }}>Gestión de tu reserva</p>
              <p className="mt-1 text-sm text-stone-500">{portal?.brand.businessName ?? 'Tu reserva'}{portal?.brand.publicAddress ? ` · ${portal.brand.publicAddress}` : ''}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <h1 className="font-display text-4xl">{portal?.brand.businessName ?? portal?.contact.businessName ?? 'Tu solicitud de turno'}</h1>
            {portal ? <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${statusClass(portal.booking.status)}`}>{statusLabel(portal.booking.status)}</span> : null}
          </div>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-stone-600">
            Desde acá podés revisar el estado de tu solicitud o turno con {portal?.brand.businessName ?? 'el salón'}. No hace falta iniciar sesión y este enlace funciona aunque la conversación con Brisa ya no esté activa.
          </p>
          {portal?.brand.subtitle ? <p className="mt-2 max-w-2xl text-sm leading-7 text-stone-500">{portal.brand.subtitle}</p> : null}

          {error ? <div className="mt-6 rounded-3xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-900">{error}</div> : null}
          {successMessage ? <div className="mt-6 rounded-3xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-900">{successMessage}</div> : null}
        </section>

        {portal ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
            <section className="space-y-6 rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-stone-500">Estado de la reserva</p>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div className="rounded-3xl border border-stone-200 bg-stone-50 px-4 py-4">
                    <p className="text-xs uppercase tracking-[0.16em] text-stone-500">Datos del cliente</p>
                    <p className="mt-2 font-semibold text-ink">{portal.booking.customer.name}</p>
                    <p className="mt-1 text-sm text-stone-500">{portal.booking.customer.phone}</p>
                    {portal.booking.customer.email ? <p className="text-sm text-stone-500">{portal.booking.customer.email}</p> : null}
                  </div>
                  <div className="rounded-3xl border border-stone-200 bg-stone-50 px-4 py-4">
                    <p className="text-xs uppercase tracking-[0.16em] text-stone-500">Profesional y sucursal</p>
                    <p className="mt-2 font-semibold text-ink">{portal.booking.branch.name}</p>
                    <p className="mt-1 text-sm text-stone-500">{portal.booking.professional?.displayName ?? 'Profesional a confirmar'}</p>
                  </div>
                </div>
              </div>

              <div className="rounded-3xl border border-stone-200 bg-stone-50 px-5 py-5">
                <p className="text-xs uppercase tracking-[0.16em] text-stone-500">Servicio, fecha y horario</p>
                <p className="mt-3 text-2xl font-semibold text-ink">{portal.booking.requestedSlot.formatted}</p>
                <p className="mt-2 text-sm text-stone-600">{portal.booking.service.name} · {portal.booking.service.durationMinutes} min · ${portal.booking.service.price.toLocaleString('es-AR')}</p>
                {portal.booking.approvedTurno ? (
                  <p className="mt-3 text-sm text-stone-600">Turno interno aprobado: {portal.booking.approvedTurno.dateLabel} de {portal.booking.approvedTurno.horaInicio} a {portal.booking.approvedTurno.horaFin}.</p>
                ) : null}
              </div>

              <div className="rounded-3xl border border-stone-200 bg-white px-5 py-5">
                <p className="text-xs uppercase tracking-[0.16em] text-stone-500">Acciones realizadas</p>
                <div className="mt-3 space-y-2 text-sm text-stone-600">
                  <p>{portal.booking.customerActions.confirmedAt ? 'Confirmaste que el horario te sirve.' : 'Todavía no confirmaste este horario.'}</p>
                  <p>{portal.actions.changeMode === 'CANCEL_AND_REBOOK'
                    ? (portal.booking.customerActions.cancelledAt
                      ? 'Este cambio se resolvió cancelando el turno para que puedas reservar uno nuevo.'
                      : 'Si necesitás otro horario, primero vas a cancelar este turno y después podrás reservar uno nuevo desde la página del salón.')
                    : (portal.booking.customerActions.changeRequestedAt
                      ? 'Ya registramos un pedido de cambio desde este portal.'
                      : 'Todavía no pediste reprogramación.')}</p>
                  <p>{portal.booking.customerActions.cancelledAt ? (portal.booking.approvedTurno?.estado === 'CANCELADO' ? 'Este turno ya quedó cancelado.' : 'Ya registramos una cancelación.') : 'No registramos cancelaciones todavía.'}</p>
                </div>
              </div>
            </section>

            <section className="space-y-6 rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
              <div className="rounded-3xl border border-stone-200 bg-stone-50 px-5 py-5">
                <p className="text-xs uppercase tracking-[0.16em] text-stone-500">Acciones disponibles y contacto del salón</p>
                <div className="mt-3 space-y-2 text-sm text-stone-600">
                  {portal.contact.publicAddress ? <p>Dirección: <span className="font-semibold text-ink">{portal.contact.publicAddress}</span></p> : null}
                  {portal.contact.publicPhone ? <p>Teléfono: <span className="font-semibold text-ink">{portal.contact.publicPhone}</span></p> : null}
                  {portal.contact.replyToEmail ? <p>Email: <span className="font-semibold text-ink">{portal.contact.replyToEmail}</span></p> : <p>El salón no configuró un email público de respuesta.</p>}
                  {portal.contact.whatsappPhone ? <p>WhatsApp: <span className="font-semibold text-ink">{portal.contact.whatsappPhone}</span></p> : <p>No hay WhatsApp público configurado.</p>}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {portal.contact.whatsappUrl ? <a href={portal.contact.whatsappUrl} target="_blank" rel="noreferrer" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">Escribir por WhatsApp</a> : null}
                  {portal.contact.emailUrl ? <a href={portal.contact.emailUrl} className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">Escribir por email</a> : null}
                </div>
              </div>

              <div className="space-y-3">
                <button type="button" className="w-full rounded-2xl px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" style={{ backgroundColor: accentColor }} onClick={() => void runAction('confirm')} disabled={!portal.actions.canConfirm || processingAction !== null}>
                  {processingAction === 'confirm' ? 'Confirmando...' : portal.actions.confirmLabel}
                </button>

                {portal.actions.changeMode === 'CANCEL_AND_REBOOK' ? (
                  <div className="rounded-3xl border border-stone-200 bg-stone-50 px-4 py-4">
                    <p className="text-sm font-semibold text-ink">Necesito cambiar el turno</p>
                    <p className="mt-1 text-xs text-stone-500">Para elegir otro horario, primero se cancelará este turno y después podrás hacer una nueva reserva desde la página del salón.</p>
                    {portal.actions.portalActionUnavailableReason ? (
                      <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-3 text-xs text-amber-900">
                        {portal.actions.portalActionUnavailableReason}
                      </div>
                    ) : null}
                    <label className="mt-3 flex items-start gap-3 rounded-2xl border border-stone-200 bg-white px-3 py-3 text-sm text-stone-700">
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
                      className="mt-3 w-full rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:opacity-60"
                      onClick={() => void runAction('request-change')}
                      disabled={!portal.actions.canRequestChange || processingAction !== null || !confirmCancelAndRebook}
                    >
                      {processingAction === 'request-change' ? 'Procesando...' : 'Cancelar turno y seguir con una nueva reserva'}
                    </button>
                    {portal.booking.customerActions.cancelledAt && portal.actions.rebookPath ? (
                      <Link to={portal.actions.rebookPath} className="mt-3 inline-flex w-full items-center justify-center rounded-2xl px-4 py-3 text-sm font-semibold text-white" style={{ backgroundColor: accentColor }}>
                        {portal.actions.rebookLabel ?? 'Reservar nuevo turno'}
                      </Link>
                    ) : null}
                  </div>
                ) : (
                  <div className="rounded-3xl border border-stone-200 bg-stone-50 px-4 py-4">
                    <p className="text-sm font-semibold text-ink">Pedir cambio</p>
                    <p className="mt-1 text-xs text-stone-500">Contanos qué necesitás mover y, si querés, dejá una nueva preferencia de fecha u horario.</p>
                    <textarea className="mt-3 min-h-24 w-full rounded-2xl border border-stone-300 bg-white px-3 py-2.5 text-sm" value={changeMessage} onChange={(event) => setChangeMessage(event.target.value)} placeholder="Necesito moverlo al viernes por la tarde" />
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <input type="date" className="w-full rounded-2xl border border-stone-300 bg-white px-3 py-2.5 text-sm" value={requestedDate} onChange={(event) => setRequestedDate(event.target.value)} />
                      <input type="time" className="w-full rounded-2xl border border-stone-300 bg-white px-3 py-2.5 text-sm" value={requestedTime} onChange={(event) => setRequestedTime(event.target.value)} />
                    </div>
                    <button type="button" className="mt-3 w-full rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:opacity-60" onClick={() => void runAction('request-change')} disabled={!portal.actions.canRequestChange || processingAction !== null || changeMessage.trim().length < 3}>
                      {processingAction === 'request-change' ? 'Enviando...' : 'Solicitar reprogramación'}
                    </button>
                  </div>
                )}

                <button type="button" className="w-full rounded-2xl border border-red-200 px-4 py-3 text-sm font-semibold text-red-700 disabled:opacity-60" onClick={() => void runAction('cancel')} disabled={!portal.actions.canCancel || processingAction !== null}>
                  {processingAction === 'cancel' ? 'Procesando...' : portal.actions.cancelLabel}
                </button>
              </div>
            </section>
          </div>
        ) : null}

        {portal ? (
          <footer className="rounded-[2rem] border border-stone-200 bg-white px-6 py-5 text-sm text-stone-500 shadow-sm">
            <p className="font-semibold text-ink">{portal.brand.businessName}</p>
            <p className="mt-1">{portal.contact.publicAddress ?? portal.brand.publicAddress ?? 'Gestión online de reservas y solicitudes.'}</p>
            <p className="mt-2">Powered by Barberos.Fashion</p>
          </footer>
        ) : null}
      </div>
    </div>
  );
}