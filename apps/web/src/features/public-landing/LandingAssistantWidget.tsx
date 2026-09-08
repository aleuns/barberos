import { useEffect, useMemo, useRef, useState } from 'react';
import { MessageCircleMore, Send, X } from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import { useIsMobileLayout } from '../../shared/hooks/useIsMobileLayout';

type LandingAssistantVisualState = 'GREETING' | 'RESTING' | 'WAITING' | 'ALERT' | 'RESPONDING' | 'SCARED' | 'PROBLEM' | 'SUCCESS';

type LandingAssistantConfig = {
  enabled: boolean;
  assistantName: string;
  welcomeMessage: string;
  collapsedHelpText: string;
  handoffEnabled: boolean;
  askPhoneBeforeHandoff: boolean;
  defaultPrimaryOptions: string[];
  accentColor?: string | null;
  assets: Record<LandingAssistantVisualState, string | null>;
};

type AssistantQuickAction = {
  id: string;
  label: string;
  actionGroup?: 'primary' | 'secondary';
  actionKind?: 'professional' | 'navigation' | 'handoff' | 'generic';
};

type AssistantMessage = {
  id: string;
  direction: 'INBOUND' | 'OUTBOUND';
  senderType: 'CUSTOMER' | 'BOT' | 'STAFF' | 'SYSTEM';
  textBody: string | null;
  visualState: LandingAssistantVisualState;
  quickActions: AssistantQuickAction[];
  createdAt: string;
};

type AssistantConversation = {
  id: string;
  channel: 'LANDING_ASSISTANT';
  mode: 'BOT_ACTIVE' | 'WAITING_USER' | 'HANDOFF_REQUESTED' | 'HUMAN_ACTIVE' | 'RESOLVED' | 'ERROR_RECOVERABLE';
  visitorDisplayName: string;
  visitorPhone: string | null;
  sessionToken: string;
  assistantName: string;
  welcomeMessage: string;
  collapsedHelpText: string;
  accentColor: string | null;
  visualAssets: Record<LandingAssistantVisualState, string | null>;
  metadata?: {
    visitorName?: string | null;
    visitorPhone?: string | null;
    state?: 'IDLE' | 'AWAITING_NAME' | 'AWAITING_PHONE' | 'HANDED_OFF';
    lastIntent?: string | null;
    bookingPath?: string | null;
    booking?: {
      step?: string;
      branchId?: string | null;
      serviceId?: string | null;
      barberId?: string | null;
      anyBarber?: boolean;
      requestedDate?: string | null;
      selectedStartsAt?: string | null;
    } | null;
  };
};

type AssistantConversationResponse = {
  conversation: AssistantConversation;
  messages: AssistantMessage[];
};

type StoredLandingAssistantSession = {
  sessionId: string;
  conversationId: string;
  sessionToken: string;
};

type VisualStateDescriptor = {
  toneClass: string;
  ringClass: string;
  bubbleClass: string;
  label: string;
};

const storagePrefix = 'landing-assistant-session';
const inactivityWarningAfterMs = 4 * 60 * 1000;
const inactivityCloseGraceMs = 30 * 1000;

const sessionWarningMessage = 'Por seguridad y para mantener ordenado el chat, voy a cerrar esta sesión en unos segundos. Si querés seguir, escribime o tocá una opción.';
const sessionClosedMessage = 'Sesión finalizada por inactividad. Abrí Brisa cuando quieras y empezamos de nuevo.';
const autoScrollBottomThresholdPx = 96;

function isNearScrollBottom(element: HTMLElement) {
  return element.scrollHeight - element.scrollTop - element.clientHeight <= autoScrollBottomThresholdPx;
}

function readStoredSession(slug: string): StoredLandingAssistantSession | null {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    const rawValue = window.localStorage.getItem(`${storagePrefix}:${slug}`);
    if (!rawValue) {
      return null;
    }

    const parsed = JSON.parse(rawValue) as Partial<StoredLandingAssistantSession>;
    if (!parsed.sessionId || !parsed.conversationId || !parsed.sessionToken) {
      return null;
    }

    return {
      sessionId: parsed.sessionId,
      conversationId: parsed.conversationId,
      sessionToken: parsed.sessionToken,
    };
  } catch {
    return null;
  }
}

function writeStoredSession(slug: string, value: StoredLandingAssistantSession) {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.setItem(`${storagePrefix}:${slug}`, JSON.stringify(value));
}

function clearStoredSession(slug: string) {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.removeItem(`${storagePrefix}:${slug}`);
}

function createEphemeralSessionId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  return `landing-assistant-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function resolveAssetForState(
  state: LandingAssistantVisualState,
  assets: Record<LandingAssistantVisualState, string | null> | null | undefined,
) {
  if (!assets) {
    return null;
  }

  return assets[state]
    ?? assets.RESTING
    ?? assets.GREETING
    ?? null;
}

function getVisualStateDescriptor(state: LandingAssistantVisualState): VisualStateDescriptor {
  switch (state) {
    case 'WAITING':
      return {
        toneClass: 'bg-amber-50 text-amber-900 border-amber-200',
        ringClass: 'shadow-[0_0_0_4px_rgba(245,158,11,0.12)]',
        bubbleClass: 'from-amber-50 to-white',
        label: 'Esperando tu elección',
      };
    case 'RESPONDING':
      return {
        toneClass: 'bg-sky-50 text-sky-900 border-sky-200',
        ringClass: 'shadow-[0_0_0_4px_rgba(14,165,233,0.12)]',
        bubbleClass: 'from-sky-50 to-white',
        label: 'Mostrando opciones',
      };
    case 'PROBLEM':
      return {
        toneClass: 'bg-rose-50 text-rose-900 border-rose-200',
        ringClass: 'shadow-[0_0_0_4px_rgba(244,63,94,0.12)]',
        bubbleClass: 'from-rose-50 to-white',
        label: 'Necesita reintento',
      };
    case 'SCARED':
      return {
        toneClass: 'bg-orange-50 text-orange-900 border-orange-200',
        ringClass: 'shadow-[0_0_0_4px_rgba(249,115,22,0.12)]',
        bubbleClass: 'from-orange-50 to-white',
        label: 'No entendió el mensaje',
      };
    case 'SUCCESS':
      return {
        toneClass: 'bg-emerald-50 text-emerald-900 border-emerald-200',
        ringClass: 'shadow-[0_0_0_4px_rgba(16,185,129,0.12)]',
        bubbleClass: 'from-emerald-50 to-white',
        label: 'Solicitud enviada',
      };
    case 'ALERT':
      return {
        toneClass: 'bg-violet-50 text-violet-900 border-violet-200',
        ringClass: 'shadow-[0_0_0_4px_rgba(139,92,246,0.12)]',
        bubbleClass: 'from-violet-50 to-white',
        label: 'Necesita un dato',
      };
    case 'GREETING':
      return {
        toneClass: 'bg-stone-100 text-stone-800 border-stone-200',
        ringClass: 'shadow-[0_0_0_4px_rgba(120,113,108,0.08)]',
        bubbleClass: 'from-stone-100 to-white',
        label: 'Lista para ayudarte',
      };
    case 'RESTING':
    default:
      return {
        toneClass: 'bg-stone-100 text-stone-800 border-stone-200',
        ringClass: 'shadow-[0_0_0_4px_rgba(120,113,108,0.08)]',
        bubbleClass: 'from-stone-100 to-white',
        label: 'Asistente disponible',
      };
  }
}

function isCompactQuickAction(action: AssistantQuickAction) {
  return action.id.startsWith('DATE_OPTION:')
    || action.id === 'OTHER_DATE'
    || action.id === 'MORE_SLOTS'
    || action.id === 'CONTINUE_SESSION'
    || /^\d{2}:\d{2}(?:\s·\s.+)?$/u.test(action.label);
}

function resolveQuickActionClassName(action: AssistantQuickAction) {
  if (action.actionGroup === 'secondary') {
    return 'rounded-full border border-stone-200 bg-stone-50 px-3 py-2 text-[11px] font-medium text-stone-600';
  }

  if (action.actionKind === 'professional') {
    return 'rounded-full border border-stone-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-stone-800 shadow-sm';
  }

  if (isCompactQuickAction(action)) {
    return 'rounded-full border border-stone-300 bg-white px-3 py-2 text-[11px] font-semibold leading-none text-stone-700';
  }

  return 'rounded-full border border-stone-300 bg-white px-3 py-2.5 text-xs font-semibold text-stone-700';
}

export function LandingAssistantWidget({
  slug,
  assistant,
  salonName,
  openWhatsappUrl,
}: {
  slug: string;
  assistant: LandingAssistantConfig;
  salonName?: string | null;
  openWhatsappUrl?: string | null;
}) {
  const assistantSurfaceColor = '#ecebe7';
  const isMobileLayout = useIsMobileLayout();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [session, setSession] = useState<StoredLandingAssistantSession | null>(() => readStoredSession(slug));
  const [conversation, setConversation] = useState<AssistantConversation | null>(null);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [showSessionWarning, setShowSessionWarning] = useState(false);
  const [requiresFreshConversation, setRequiresFreshConversation] = useState(false);
  const [closedNotice, setClosedNotice] = useState<string | null>(null);
  const [activityTick, setActivityTick] = useState(0);
  const [viewportInset, setViewportInset] = useState(0);
  const lastKnownMessageIdRef = useRef<string | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const shouldStickToBottomRef = useRef(true);
  const forceNextScrollRef = useRef(false);

  const accentColor = assistant.accentColor || '#9a5a2b';
  const lastAssistantMessage = useMemo(
    () => [...messages].reverse().find((message) => message.senderType === 'BOT' || message.senderType === 'STAFF' || message.senderType === 'SYSTEM') ?? null,
    [messages],
  );
  const collapsedVisualState = 'RESTING';
  const widgetVisualState = open
    ? lastAssistantMessage?.visualState ?? 'GREETING'
    : collapsedVisualState;
  const widgetVisualAsset = resolveAssetForState(widgetVisualState, conversation?.visualAssets ?? assistant.assets);
  const widgetVisualDescriptor = getVisualStateDescriptor(widgetVisualState);
  const visibleQuickActions = useMemo(() => {
    if (showSessionWarning) {
      return [{ id: 'CONTINUE_SESSION', label: 'Seguir conversando' }];
    }

    if (conversation?.mode === 'HANDOFF_REQUESTED' || conversation?.mode === 'HUMAN_ACTIVE' || conversation?.mode === 'RESOLVED') {
      return [] as AssistantQuickAction[];
    }

    if (requiresFreshConversation) {
      return [] as AssistantQuickAction[];
    }

    if (conversation?.metadata?.booking) {
      return lastAssistantMessage?.quickActions ?? [];
    }

    if (lastAssistantMessage?.quickActions?.length) {
      return lastAssistantMessage.quickActions;
    }

    return assistant.defaultPrimaryOptions.map((label, index) => ({ id: `DEFAULT_${index + 1}`, label }));
  }, [assistant.defaultPrimaryOptions, conversation?.mode, lastAssistantMessage?.quickActions, requiresFreshConversation, showSessionWarning]);
  const primaryQuickActions = useMemo(
    () => visibleQuickActions.filter((action) => action.actionGroup !== 'secondary'),
    [visibleQuickActions],
  );
  const secondaryQuickActions = useMemo(
    () => visibleQuickActions.filter((action) => action.actionGroup === 'secondary'),
    [visibleQuickActions],
  );
  const hasCustomerMessages = useMemo(
    () => messages.some((message) => message.direction === 'INBOUND' || message.senderType === 'CUSTOMER'),
    [messages],
  );
  const isInitialPresentation = !requiresFreshConversation
    && !showSessionWarning
    && !closedNotice
    && !conversation?.metadata?.booking
    && !conversation?.metadata?.lastIntent
    && !hasCustomerMessages
    && messages.length <= 1;

  function markSessionActivity() {
    setShowSessionWarning(false);
    setClosedNotice(null);
    setActivityTick((current) => current + 1);
  }

  function clearConversationSession(options?: { preserveOpen?: boolean; notice?: string | null; requireRestart?: boolean }) {
    clearStoredSession(slug);
    setSession(null);
    setConversation(null);
    setMessages([]);
    setDraft('');
    setShowSessionWarning(false);
    setClosedNotice(options?.notice ?? null);
    setRequiresFreshConversation(options?.requireRestart ?? true);
    lastKnownMessageIdRef.current = null;
    if (!options?.preserveOpen) {
      setOpen(false);
    }
  }

  function scheduleScrollToLatestContent(force = false) {
    if (typeof window === 'undefined') {
      return;
    }

    window.requestAnimationFrame(() => {
      const scrollArea = scrollAreaRef.current;
      const endMarker = messagesEndRef.current;

      if (!scrollArea || !endMarker) {
        return;
      }

      if (!force && !shouldStickToBottomRef.current) {
        return;
      }

      endMarker.scrollIntoView({ block: 'end' });
      scrollArea.scrollTop = scrollArea.scrollHeight;
      shouldStickToBottomRef.current = true;
      forceNextScrollRef.current = false;
    });
  }

  async function refreshConversation(currentSession: StoredLandingAssistantSession) {
    try {
      const response = await api.get<AssistantConversationResponse>(`/public/landing/by-slug/${slug}/assistant/conversations/${currentSession.conversationId}`, {
        params: { sessionToken: currentSession.sessionToken },
      });

      const nextMessages = response.data.messages ?? [];
      const nextLastMessageId = nextMessages.at(-1)?.id ?? null;
      if (nextLastMessageId && lastKnownMessageIdRef.current && nextLastMessageId !== lastKnownMessageIdRef.current) {
        markSessionActivity();
      }
      lastKnownMessageIdRef.current = nextLastMessageId;
      setConversation(response.data.conversation);
      setMessages(nextMessages);
      return response;
    } catch (loadError) {
      const responseStatus = (loadError as { response?: { status?: number } })?.response?.status;
      if (responseStatus === 410) {
        clearConversationSession({ preserveOpen: true, notice: sessionClosedMessage, requireRestart: true });
        return null;
      }

      throw loadError;
    }
  }

  async function ensureConversation(forceFresh = false) {
    setLoading(true);
    setError(null);
    try {
      const effectiveSession = !forceFresh && session ? session : {
        sessionId: createEphemeralSessionId(),
        conversationId: '',
        sessionToken: '',
      };
      const response = await api.post<AssistantConversationResponse>(`/public/landing/by-slug/${slug}/assistant/conversations`, {
        sessionId: effectiveSession.sessionId,
      });
      const nextConversation = response.data.conversation;
      const nextSession = {
        sessionId: effectiveSession.sessionId,
        conversationId: nextConversation.id,
        sessionToken: nextConversation.sessionToken,
      } satisfies StoredLandingAssistantSession;
      writeStoredSession(slug, nextSession);
      setSession(nextSession);
      setConversation(nextConversation);
      setMessages(response.data.messages ?? []);
      lastKnownMessageIdRef.current = (response.data.messages ?? []).at(-1)?.id ?? null;
      setRequiresFreshConversation(false);
      markSessionActivity();
      return nextSession;
    } catch (loadError) {
      setError('No pudimos iniciar el asistente ahora. Intentá nuevamente en unos minutos.');
      return null;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open || !assistant.enabled) {
      return;
    }

    if (requiresFreshConversation) {
      return;
    }

    if (!session?.conversationId || !session.sessionToken) {
      void ensureConversation();
      return;
    }

    void refreshConversation(session).catch(() => {
      setError('No pudimos actualizar la conversación.');
    });
  }, [assistant.enabled, open, requiresFreshConversation, session?.conversationId, session?.sessionToken]);

  useEffect(() => {
    if (!open || !session?.conversationId || !session.sessionToken) {
      return;
    }

    if (conversation?.mode !== 'HANDOFF_REQUESTED' && conversation?.mode !== 'HUMAN_ACTIVE') {
      return;
    }

    const intervalId = window.setInterval(() => {
      void refreshConversation(session).catch(() => {
        setError('No pudimos actualizar la conversación.');
      });
    }, 5000);

    return () => window.clearInterval(intervalId);
  }, [conversation?.mode, open, session]);

  useEffect(() => {
    if (!open || !session?.conversationId || !session.sessionToken || requiresFreshConversation) {
      return;
    }

    const warningTimeout = window.setTimeout(() => {
      setShowSessionWarning(true);
    }, inactivityWarningAfterMs);

    const closeTimeout = window.setTimeout(() => {
      clearConversationSession({ preserveOpen: true, notice: sessionClosedMessage, requireRestart: true });
    }, inactivityWarningAfterMs + inactivityCloseGraceMs);

    return () => {
      window.clearTimeout(warningTimeout);
      window.clearTimeout(closeTimeout);
    };
  }, [activityTick, open, requiresFreshConversation, session?.conversationId, session?.sessionToken]);

  useEffect(() => {
    if (!open) {
      setViewportInset(0);
      return;
    }

    if (typeof window === 'undefined' || !window.visualViewport) {
      return;
    }

    const viewport = window.visualViewport;
    const updateViewportInset = () => {
      const nextInset = Math.max(0, window.innerHeight - (viewport.height + viewport.offsetTop));
      setViewportInset(nextInset);
    };

    updateViewportInset();
    viewport.addEventListener('resize', updateViewportInset);
    viewport.addEventListener('scroll', updateViewportInset);

    return () => {
      viewport.removeEventListener('resize', updateViewportInset);
      viewport.removeEventListener('scroll', updateViewportInset);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !isMobileLayout) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isMobileLayout, open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const scrollArea = scrollAreaRef.current;
    if (!scrollArea) {
      return;
    }

    if (isInitialPresentation) {
      scrollArea.scrollTop = 0;
      shouldStickToBottomRef.current = true;
      forceNextScrollRef.current = false;
      return;
    }

    scheduleScrollToLatestContent(forceNextScrollRef.current);
  }, [open, messages.length, lastAssistantMessage?.id, primaryQuickActions.length, secondaryQuickActions.length, showSessionWarning, error, loading, isInitialPresentation]);

  if (!assistant.enabled) {
    return null;
  }

  async function handleSendMessage(text: string, actionId?: string) {
    const normalizedText = text.trim();
    if (!normalizedText) {
      return;
    }

    let currentSession = session;
    if (requiresFreshConversation) {
      return;
    }

    if (!currentSession?.conversationId || !currentSession.sessionToken) {
      currentSession = await ensureConversation();
      if (!currentSession?.conversationId || !currentSession.sessionToken) {
        return;
      }
    }

    setSending(true);
    setError(null);
  forceNextScrollRef.current = true;
    markSessionActivity();
    try {
      const response = conversation?.metadata?.state === 'AWAITING_PHONE'
        ? await api.post<AssistantConversationResponse>(`/public/landing/by-slug/${slug}/assistant/conversations/${currentSession.conversationId}/handoff`, {
          sessionToken: currentSession.sessionToken,
          visitorName: conversation.metadata?.visitorName ?? null,
          visitorPhone: normalizedText,
          reason: 'Hablar con el salón',
        })
        : await api.post<AssistantConversationResponse>(`/public/landing/by-slug/${slug}/assistant/conversations/${currentSession.conversationId}/messages`, {
          sessionToken: currentSession.sessionToken,
          text: normalizedText,
          ...(actionId ? { actionId } : {}),
        });
      lastKnownMessageIdRef.current = (response.data.messages ?? []).at(-1)?.id ?? null;
      setConversation(response.data.conversation);
      setMessages(response.data.messages ?? []);
      setDraft('');
      markSessionActivity();
    } catch (sendError) {
      const responseStatus = (sendError as { response?: { status?: number } })?.response?.status;
      const responseMessage = (sendError as { response?: { data?: { message?: string } } })?.response?.data?.message;
      if (responseStatus === 410) {
        clearConversationSession({ preserveOpen: true, notice: sessionClosedMessage, requireRestart: true });
        return;
      }

      setError(responseMessage?.trim() || 'No pudimos enviar tu mensaje. Intentá nuevamente.');
    } finally {
      setSending(false);
    }
  }

  function handleQuickAction(action: { id: string; label: string }) {
    forceNextScrollRef.current = true;

    if (action.id === 'CONTINUE_SESSION') {
      void handleSendMessage('__KEEPALIVE__');
      return;
    }

    if (action.id === 'OPEN_WHATSAPP' && openWhatsappUrl) {
      window.open(openWhatsappUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    if (action.id === 'OPEN_BOOKING_PATH' && conversation?.metadata?.bookingPath) {
      window.open(conversation.metadata.bookingPath, '_blank', 'noopener,noreferrer');
      return;
    }

    void handleSendMessage(action.label, action.id);
  }

  function handleToggleOpen() {
    setOpen((current) => {
      const nextOpen = !current;
      if (nextOpen) {
        forceNextScrollRef.current = true;
      }
      if (nextOpen && requiresFreshConversation) {
        setRequiresFreshConversation(false);
        setClosedNotice(null);
      }
      return nextOpen;
    });
  }

  const isMobileSheet = open && isMobileLayout;
  const widgetRootClassName = isMobileLayout
    ? 'pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-end gap-3'
    : 'pointer-events-none fixed bottom-20 right-4 z-40 flex max-w-[calc(100vw-2rem)] flex-col items-end gap-3 sm:bottom-6 sm:right-6';
  const widgetRootStyle = isMobileSheet
    ? undefined
    : (viewportInset > 0 ? { bottom: `${viewportInset + 16}px` } : undefined);
  const mobilePanelStyle = isMobileSheet
    ? {
        height: 'min(42rem, calc(100dvh - env(safe-area-inset-top, 0px) - 0.75rem))',
        maxHeight: 'calc(100dvh - env(safe-area-inset-top, 0px) - 0.75rem)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }
    : undefined;

  return (
    <div className={widgetRootClassName} data-testid="landing-assistant-widget" data-visual-state={widgetVisualState} data-mobile-sheet={isMobileSheet ? 'true' : 'false'} style={widgetRootStyle}>
      {isMobileSheet ? <div className="pointer-events-auto fixed inset-0 z-40 bg-black/28" aria-hidden="true" /> : null}
      {open ? (
        <div
          role="dialog"
          aria-modal={isMobileSheet ? 'true' : 'false'}
          aria-label="Brisa"
          className={isMobileSheet
            ? 'pointer-events-auto fixed inset-x-0 bottom-0 z-50 flex w-full flex-col overflow-hidden rounded-t-[2rem] border border-stone-200 bg-white shadow-[0_-18px_48px_rgba(28,20,12,0.22)]'
            : 'pointer-events-auto w-[min(26rem,calc(100vw-1rem))] overflow-hidden rounded-[1.75rem] border border-stone-200 bg-white shadow-[0_24px_70px_rgba(28,20,12,0.22)] sm:w-[min(26rem,calc(100vw-1rem))]'}
          style={mobilePanelStyle}
        >
          {isMobileSheet ? <div className="mx-auto mt-2 h-1.5 w-14 shrink-0 rounded-full bg-stone-300" aria-hidden="true" /> : null}
          <div className="shrink-0 flex items-center justify-between gap-3 border-b border-stone-200 px-4 py-3 transition-colors duration-300" style={{ backgroundColor: `${accentColor}14` }}>
            <div className="flex min-w-0 items-center gap-3">
              <div
                className={`grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/90 transition-all duration-300 ${widgetVisualDescriptor.ringClass}`}
                data-testid="landing-assistant-avatar"
                data-visual-state={widgetVisualState}
                style={{ backgroundColor: assistantSurfaceColor }}
              >
                {widgetVisualAsset ? (
                  <img src={resolveAssetUrl(widgetVisualAsset) || undefined} alt={assistant.assistantName} className="h-full w-full object-contain p-1" />
                ) : (
                  <MessageCircleMore size={22} style={{ color: accentColor }} />
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">{conversation?.assistantName ?? assistant.assistantName}</p>
                <div className="flex min-w-0 items-center gap-2 text-xs text-stone-500">
                  <p className="truncate">{salonName ? `${salonName} · asistente del salón` : 'Asistente del salón'}</p>
                  <span
                    className={`hidden shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold sm:inline-flex ${widgetVisualDescriptor.toneClass}`}
                    data-testid="landing-assistant-status"
                  >
                    {widgetVisualDescriptor.label}
                  </span>
                </div>
              </div>
            </div>
            <button type="button" aria-label="Cerrar asistente de landing" className="rounded-full border border-stone-300 bg-white p-2 text-stone-600" onClick={() => setOpen(false)}>
              <X size={16} />
            </button>
          </div>

          {isInitialPresentation ? (
            <div className="shrink-0 border-b border-stone-200 bg-white px-4 py-3" data-testid="landing-assistant-initial-context">
              <p className="text-sm font-medium text-ink">{closedNotice ?? 'Hola, soy tu asistente del salón. ¿En qué te puedo ayudar?'}</p>
            </div>
          ) : null}

          <div
            ref={scrollAreaRef}
            className={isMobileSheet
              ? 'min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 pb-[calc(7rem+env(safe-area-inset-bottom,0px))]'
              : 'max-h-[55vh] min-h-[18rem] space-y-3 overflow-y-auto px-4 py-4 pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))]'}
            style={{ backgroundColor: assistantSurfaceColor }}
            data-testid="landing-assistant-scroll-area"
            onScroll={(event) => {
              shouldStickToBottomRef.current = isNearScrollBottom(event.currentTarget);
            }}
          >
            {loading && messages.length === 0 ? <p className="text-sm text-stone-500">Iniciando asistente...</p> : null}
            {!loading && messages.length === 0 && !isInitialPresentation ? (
              <div className="rounded-[1.25rem] rounded-bl-md border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700">
                <p>{closedNotice ?? assistant.welcomeMessage}</p>
              </div>
            ) : null}
            {messages.map((message) => (
              <div key={message.id} className={message.direction === 'INBOUND' ? 'flex justify-end' : 'flex justify-start'}>
                <div className={message.direction === 'INBOUND'
                  ? 'max-w-[85%] rounded-[1.25rem] rounded-br-md bg-ink px-4 py-3 text-sm text-white'
                  : 'max-w-[85%] rounded-[1.25rem] rounded-bl-md border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700'}>
                  <p>{message.textBody}</p>
                </div>
              </div>
            ))}
            {showSessionWarning ? (
              <div className="flex justify-start">
                <div className="max-w-[85%] rounded-[1.25rem] rounded-bl-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                  <p>{sessionWarningMessage}</p>
                </div>
              </div>
            ) : null}
            {error ? <p className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p> : null}

            {visibleQuickActions.length > 0 ? (
              <div className="space-y-2 border-t border-stone-200 pt-3">
              {primaryQuickActions.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {primaryQuickActions.map((action) => (
                    <button
                      key={action.id}
                      type="button"
                      className={resolveQuickActionClassName(action)}
                      onClick={() => handleQuickAction(action)}
                      disabled={sending || loading}
                      data-action-group={action.actionGroup ?? 'primary'}
                      data-action-kind={action.actionKind ?? 'generic'}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {secondaryQuickActions.length > 0 ? (
                <div className={`flex flex-wrap gap-2 ${primaryQuickActions.length > 0 ? 'mt-2.5 pt-2 border-t border-stone-100' : ''}`}>
                  {secondaryQuickActions.map((action) => (
                    <button
                      key={action.id}
                      type="button"
                      className={resolveQuickActionClassName(action)}
                      onClick={() => handleQuickAction(action)}
                      disabled={sending || loading}
                      data-action-group={action.actionGroup ?? 'primary'}
                      data-action-kind={action.actionKind ?? 'generic'}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              ) : null}
              </div>
            ) : null}

            <div ref={messagesEndRef} aria-hidden="true" className="h-px w-full" />
          </div>

          <div className="shrink-0 border-t border-stone-200 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]" style={{ backgroundColor: assistantSurfaceColor }}>
            <div className="flex items-end gap-2">
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Escribí tu mensaje..."
                className="min-h-[52px] flex-1 resize-none rounded-2xl border border-stone-300 px-4 py-3 text-sm text-ink outline-none transition focus:border-copper"
                style={{ backgroundColor: assistantSurfaceColor }}
              />
              <button
                type="button"
                disabled={sending || loading || !draft.trim() || !session?.conversationId || requiresFreshConversation}
                className="grid h-[52px] w-[52px] place-items-center rounded-2xl text-white disabled:cursor-not-allowed disabled:opacity-50"
                style={{ backgroundColor: accentColor }}
                onClick={() => void handleSendMessage(draft)}
                aria-label="Enviar mensaje al asistente"
              >
                <Send size={18} />
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {!isMobileSheet ? <div className="pointer-events-auto flex items-center gap-3">
        {assistant.collapsedHelpText ? (
          <button
            type="button"
            onClick={handleToggleOpen}
            className="hidden rounded-full border border-stone-200 bg-white px-4 py-2 text-sm font-medium text-stone-700 shadow-lg sm:block"
          >
            {assistant.collapsedHelpText}
          </button>
        ) : null}
        <button
          type="button"
          onClick={handleToggleOpen}
          className={`grid h-14 w-14 place-items-center overflow-hidden rounded-full border border-white/80 shadow-[0_18px_48px_rgba(28,20,12,0.24)] transition-all duration-300 ${widgetVisualDescriptor.ringClass}`}
          aria-label={open ? 'Minimizar asistente de landing' : 'Abrir asistente de landing'}
          data-testid="landing-assistant-toggle"
          data-visual-state={widgetVisualState}
          style={{ backgroundColor: assistantSurfaceColor }}
        >
          {widgetVisualAsset ? (
            <img src={resolveAssetUrl(widgetVisualAsset) || undefined} alt={assistant.assistantName} className="h-full w-full object-contain p-1" />
          ) : (
            <div className={`grid h-full w-full place-items-center text-white transition-all duration-300 ${widgetVisualState === 'WAITING' || widgetVisualState === 'RESPONDING' ? 'scale-[1.02]' : ''}`} style={{ backgroundColor: accentColor }}>
              <MessageCircleMore size={26} />
            </div>
          )}
        </button>
      </div> : null}
    </div>
  );
}
