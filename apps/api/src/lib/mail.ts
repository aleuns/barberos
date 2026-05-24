import { sendSmtpMail } from '../services/smtp-config.service';

type MailInput = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

export async function sendMail(input: MailInput) {
  await sendSmtpMail(input);
}