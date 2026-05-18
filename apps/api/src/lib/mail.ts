import nodemailer from 'nodemailer';
import { env } from './env';

type MailInput = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

let transporterPromise: Promise<nodemailer.Transporter> | null = null;

async function getTransporter() {
  if (!env.SMTP_HOST || !env.SMTP_FROM) {
    return null;
  }

  if (!transporterPromise) {
    transporterPromise = Promise.resolve(nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER && env.SMTP_PASS
        ? { user: env.SMTP_USER, pass: env.SMTP_PASS }
        : undefined,
    }));
  }

  return transporterPromise;
}

export async function sendMail(input: MailInput) {
  const transporter = await getTransporter();

  if (!transporter || !env.SMTP_FROM) {
    console.log(JSON.stringify({
      mailMode: 'log-only',
      to: input.to,
      subject: input.subject,
      text: input.text,
    }, null, 2));
    return;
  }

  await transporter.sendMail({
    from: env.SMTP_FROM,
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html,
  });
}