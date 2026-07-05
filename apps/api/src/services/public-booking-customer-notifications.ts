type PublicBookingCustomerEmailInput = {
  subject: string;
  title: string;
  intro: string;
  businessName: string;
  logoUrl?: string | null;
  primaryColor?: string | null;
  publicPhone?: string | null;
  publicEmail?: string | null;
  publicAddress?: string | null;
  serviceName: string;
  professionalName?: string | null;
  branchName: string;
  dateLabel: string;
  timeLabel: string;
  statusLabel: string;
  portalUrl?: string | null;
  replyToEmail?: string | null;
};

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function normalizeColor(value: string | null | undefined) {
  const candidate = value?.trim() ?? '';
  return /^#[0-9a-fA-F]{6}$/.test(candidate) ? candidate : '#9a5a2b';
}

export function buildPublicBookingCustomerEmail(input: PublicBookingCustomerEmailInput) {
  const primaryColor = normalizeColor(input.primaryColor);
  const textLines = [
    `${input.title} - ${input.businessName}`,
    '',
    input.intro,
    '',
    `Servicio: ${input.serviceName}`,
    `Profesional: ${input.professionalName ?? 'A confirmar'}`,
    `Sucursal: ${input.branchName}`,
    `Fecha: ${input.dateLabel}`,
    `Horario: ${input.timeLabel}`,
    `Estado actual: ${input.statusLabel}`,
  ];

  if (input.portalUrl) {
    textLines.push('', `Ver mi reserva: ${input.portalUrl}`);
  }

  if (input.replyToEmail) {
    textLines.push('', `Si necesitás responder, podés contactarte con el salón en ${input.replyToEmail}.`);
  }

  textLines.push('', 'Barberos.Fashion sólo facilita la gestión online.');

  const html = `
    <div style="margin:0;padding:24px;background:#f6f1e8;font-family:Arial,sans-serif;color:#1f1a17;">
      <div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #eadfce;border-radius:24px;overflow:hidden;box-shadow:0 12px 30px rgba(39,27,18,0.08);">
        <div style="padding:24px 28px;background:${escapeHtml(primaryColor)};color:#ffffff;">
          <div style="display:flex;align-items:center;gap:16px;">
            ${input.logoUrl ? `<img src="${escapeHtml(input.logoUrl)}" alt="${escapeHtml(input.businessName)}" style="width:56px;height:56px;border-radius:16px;object-fit:cover;border:1px solid rgba(255,255,255,0.25);" />` : ''}
            <div>
              <div style="font-size:13px;letter-spacing:0.18em;text-transform:uppercase;opacity:0.9;">Gestión de tu reserva</div>
              <div style="margin-top:6px;font-size:28px;font-weight:700;line-height:1.2;">${escapeHtml(input.businessName)}</div>
              ${input.publicAddress ? `<div style="margin-top:6px;font-size:13px;opacity:0.9;">${escapeHtml(input.publicAddress)}</div>` : ''}
              ${input.publicPhone ? `<div style="margin-top:2px;font-size:13px;opacity:0.9;">${escapeHtml(input.publicPhone)}</div>` : ''}
            </div>
          </div>
        </div>
        <div style="padding:28px;">
          <h1 style="margin:0 0 12px;font-size:28px;line-height:1.2;color:#1f1a17;">${escapeHtml(input.title)}</h1>
          <p style="margin:0 0 24px;font-size:15px;line-height:1.7;color:#5b5148;">${escapeHtml(input.intro)}</p>
          <div style="border:1px solid #eadfce;border-radius:20px;background:#faf7f2;padding:20px 22px;">
            <div style="font-size:13px;letter-spacing:0.14em;text-transform:uppercase;color:#8a7e72;">Estado de la reserva</div>
            <div style="margin-top:16px;font-size:15px;line-height:1.8;color:#332a24;">
              <div><strong>Servicio:</strong> ${escapeHtml(input.serviceName)}</div>
              <div><strong>Profesional:</strong> ${escapeHtml(input.professionalName ?? 'A confirmar')}</div>
              <div><strong>Sucursal:</strong> ${escapeHtml(input.branchName)}</div>
              <div><strong>Fecha:</strong> ${escapeHtml(input.dateLabel)}</div>
              <div><strong>Horario:</strong> ${escapeHtml(input.timeLabel)}</div>
              <div><strong>Estado actual:</strong> ${escapeHtml(input.statusLabel)}</div>
            </div>
          </div>
          ${input.portalUrl ? `<div style="margin-top:24px;"><a href="${escapeHtml(input.portalUrl)}" style="display:inline-block;padding:14px 22px;border-radius:16px;background:${escapeHtml(primaryColor)};color:#ffffff;font-weight:700;text-decoration:none;">Ver mi reserva</a></div>` : ''}
          <div style="margin-top:28px;font-size:14px;line-height:1.7;color:#6a6057;">
            <div>Si necesitás responder, podés contactarte con el salón${input.replyToEmail ? ` en ${escapeHtml(input.replyToEmail)}` : ''}.</div>
            <div style="margin-top:10px;">Barberos.Fashion sólo facilita la gestión online.</div>
          </div>
        </div>
      </div>
    </div>
  `;

  return {
    subject: input.subject,
    text: textLines.join('\n'),
    html,
  };
}