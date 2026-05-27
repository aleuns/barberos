import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { env } from './env';
import { sendMail } from './mail';
import { prisma } from './prisma';

type SetupReason = 'activation' | 'reset';

function createSetupToken() {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

  return { rawToken, tokenHash };
}

function buildTemporaryPassword() {
  return crypto.randomBytes(24).toString('hex');
}

function buildSetupUrl(rawToken: string, reason: SetupReason) {
  const setupUrl = new URL(env.EMAIL_VERIFICATION_URL);
  setupUrl.searchParams.set('token', rawToken);
  setupUrl.searchParams.set('flow', 'setup');
  setupUrl.searchParams.set('reason', reason);
  return setupUrl.toString();
}

export async function issueUserAccessSetupEmail(input: {
  userId: string;
  email: string;
  nombre: string;
  reason: SetupReason;
  invalidatePassword?: boolean;
}) {
  const { rawToken, tokenHash } = createSetupToken();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24);
  const temporaryPasswordHash = input.invalidatePassword
    ? await bcrypt.hash(buildTemporaryPassword(), 10)
    : undefined;

  await prisma.usuario.update({
    where: { id: input.userId },
    data: {
      passwordHash: temporaryPasswordHash,
      emailVerificationHash: tokenHash,
      emailVerificationSentAt: new Date(),
      emailVerificationExpiresAt: expiresAt,
    },
  });

  const setupUrl = buildSetupUrl(rawToken, input.reason);
  const subject = input.reason === 'reset'
    ? 'Restablece tu acceso en Barberia Manager'
    : 'Activa tu acceso en Barberia Manager';
  const intro = input.reason === 'reset'
    ? 'Necesitamos que definas una nueva contrasena para recuperar tu acceso.'
    : 'Tu cuenta ya fue creada. Ahora necesitas validar el correo y definir tu contrasena para ingresar.';

  await sendMail({
    to: input.email,
    subject,
    text: [
      `Hola ${input.nombre},`,
      '',
      intro,
      `Abri este enlace: ${setupUrl}`,
      '',
      'Si no reconoces esta accion, podes ignorar este mensaje.',
    ].join('\n'),
    html: `<p>Hola ${input.nombre},</p><p>${intro}</p><p><a href="${setupUrl}">Completar acceso</a></p><p>Si no reconoces esta accion, podes ignorar este mensaje.</p>`,
  });

  return {
    sentAt: new Date().toISOString(),
    expiresAt: expiresAt.toISOString(),
  };
}