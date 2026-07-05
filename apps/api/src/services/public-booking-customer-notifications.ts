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
  const summaryLines = [
    input.serviceName,
    input.professionalName?.trim() ? input.professionalName.trim() : null,
    input.branchName.trim(),
  ].filter((line): line is string => Boolean(line));
  const textLines = [
    input.businessName,
    '',
    input.title,
    '',
    `${input.dateLabel} · ${input.timeLabel}`,
    ...summaryLines,
  ];

  if (input.intro.trim()) {
    textLines.splice(4, 0, input.intro.trim());
  }

  if (input.statusLabel.trim()) {
    textLines.push(`Estado: ${input.statusLabel}`);
  }

  if (input.portalUrl) {
    textLines.push('', `Ver mi reserva: ${input.portalUrl}`);
  }

  if (input.replyToEmail) {
    textLines.push('', `Contacto del salón: ${input.replyToEmail}`);
  }

  textLines.push('', 'Gestión online facilitada por Barberos.Fashion.');

  const html = `
    <div style="margin:0;padding:24px;background:#f6f1e8;font-family:Arial,sans-serif;color:#1f1a17;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #eadfce;border-radius:24px;overflow:hidden;box-shadow:0 12px 30px rgba(39,27,18,0.08);">
        <div style="padding:24px 24px 18px;background:linear-gradient(180deg, ${escapeHtml(primaryColor)}12 0%, rgba(255,255,255,0) 100%);">
          <div style="display:flex;align-items:center;gap:14px;">
            ${input.logoUrl ? `<img src="${escapeHtml(input.logoUrl)}" alt="${escapeHtml(input.businessName)}" style="width:52px;height:52px;border-radius:16px;object-fit:cover;border:1px solid rgba(39,27,18,0.08);" />` : `<div style="width:52px;height:52px;border-radius:16px;background:${escapeHtml(primaryColor)};color:#ffffff;font-size:22px;font-weight:700;display:flex;align-items:center;justify-content:center;">${escapeHtml(input.businessName.charAt(0).toUpperCase() || 'B')}</div>`}
            <div>
              <div style="font-size:24px;font-weight:700;line-height:1.2;color:#1f1a17;">${escapeHtml(input.businessName)}</div>
              <div style="margin-top:4px;font-size:13px;color:#6a6057;">Gestión de reserva</div>
            </div>
          </div>
        </div>
        <div style="padding:0 24px 24px;">
          <h1 style="margin:0 0 10px;font-size:28px;line-height:1.15;color:#1f1a17;">${escapeHtml(input.title)}</h1>
          ${input.intro ? `<p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#5b5148;">${escapeHtml(input.intro)}</p>` : ''}
          <div style="border:1px solid #eadfce;border-radius:20px;background:#faf7f2;padding:20px 22px;">
            <div style="display:inline-flex;border:1px solid #d7e8db;border-radius:999px;padding:6px 12px;font-size:12px;font-weight:700;background:#edf8ef;color:#22653d;">${escapeHtml(input.statusLabel)}</div>
            <div style="margin-top:18px;font-size:28px;font-weight:700;line-height:1.05;color:#1f1a17;">${escapeHtml(input.dateLabel)}</div>
            <div style="margin-top:8px;font-size:24px;font-weight:700;line-height:1.1;color:#1f1a17;">${escapeHtml(input.timeLabel)}</div>
            <div style="margin-top:18px;font-size:15px;line-height:1.8;color:#332a24;">
              <div><strong>${escapeHtml(input.serviceName)}</strong></div>
              ${input.professionalName?.trim() ? `<div>${escapeHtml(input.professionalName.trim())}</div>` : ''}
              <div>${escapeHtml(input.branchName)}</div>
            </div>
          </div>
          ${input.portalUrl ? `<div style="margin-top:22px;"><a href="${escapeHtml(input.portalUrl)}" style="display:inline-block;padding:14px 22px;border-radius:16px;background:${escapeHtml(primaryColor)};color:#ffffff;font-weight:700;text-decoration:none;">Ver mi reserva</a></div>` : ''}
          <div style="margin-top:22px;font-size:13px;line-height:1.7;color:#6a6057;">
            ${input.replyToEmail ? `<div>Contacto del salón: ${escapeHtml(input.replyToEmail)}</div>` : ''}
            ${input.publicAddress ? `<div>${escapeHtml(input.publicAddress)}</div>` : ''}
            <div style="margin-top:${input.replyToEmail || input.publicAddress ? '10px' : '0'};">Gestión online facilitada por Barberos.Fashion</div>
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