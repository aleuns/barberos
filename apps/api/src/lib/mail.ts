import { sendSmtpMail } from '../services/smtp-config.service';

type MailInput = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  from?: string;
  replyTo?: string;
};

let mailSender: typeof sendSmtpMail = sendSmtpMail;

export async function sendMail(input: MailInput) {
  return mailSender(input);
}

export function setMailSenderForTests(sender: typeof sendSmtpMail | null) {
  mailSender = sender ?? sendSmtpMail;
}