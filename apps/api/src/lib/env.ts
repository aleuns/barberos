import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'node:path';

function parseWebOrigins(value?: string) {
  if (!value) {
    return [];
  }

  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

const cwd = process.cwd();
const envCandidates = [
  path.resolve(cwd, '.env'),
  path.resolve(cwd, 'apps/api/.env'),
  path.resolve(cwd, '../../.env'),
  path.resolve(__dirname, '../../.env'),
  path.resolve(__dirname, '../../../../.env'),
];

for (const envPath of envCandidates) {
  dotenv.config({ path: envPath, override: false });
}

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(8),
  PORT: z.coerce.number().default(4000),
  WEB_ORIGIN: z.string().url(),
  WEB_ORIGINS: z.string().optional(),
  API_PUBLIC_URL: z.string().url().optional(),
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().optional(),
  SMTP_SECURE: z.union([z.literal('true'), z.literal('false')]).optional(),
  SMTP_USER: z.string().min(1).optional(),
  SMTP_PASS: z.string().min(1).optional(),
  SMTP_FROM: z.string().min(1).optional(),
  EMAIL_VERIFICATION_URL: z.string().url().optional(),
  PLAN_INITIAL_MONTHLY: z.string().optional(),
  PLAN_INITIAL_ANNUAL: z.string().optional(),
  PLAN_PROFESSIONAL_MONTHLY: z.string().optional(),
  PLAN_PROFESSIONAL_ANNUAL: z.string().optional(),
  PLAN_MULTI_BRANCH_MONTHLY: z.string().optional(),
  PLAN_MULTI_BRANCH_ANNUAL: z.string().optional(),
  MERCADOPAGO_ENV: z.enum(['sandbox', 'production']).optional(),
  MERCADOPAGO_ACCESS_TOKEN: z.string().min(1).optional(),
  MERCADOPAGO_PUBLIC_KEY: z.string().min(1).optional(),
  MERCADOPAGO_SELLER_USER_ID: z.string().min(1).optional(),
  MERCADOPAGO_SUCCESS_URL: z.string().url().optional(),
  MERCADOPAGO_PENDING_URL: z.string().url().optional(),
  MERCADOPAGO_FAILURE_URL: z.string().url().optional(),
  MERCADOPAGO_WEBHOOK_URL: z.string().url().optional(),
  MERCADOPAGO_PROFESSIONAL_PRICE: z.string().optional(),
  MERCADOPAGO_MULTI_BRANCH_PRICE: z.string().optional(),
  MERCADO_PAGO_ACCESS_TOKEN: z.string().min(1).optional(),
  MERCADO_PAGO_PROFESSIONAL_PRICE: z.string().optional(),
  MERCADO_PAGO_MULTI_BRANCH_PRICE: z.string().optional(),
});

const parsedEnv = envSchema.parse(process.env);

const webOrigins = parsedEnv.WEB_ORIGINS
  ? z.array(z.string().url()).parse(parseWebOrigins(parsedEnv.WEB_ORIGINS))
  : [parsedEnv.WEB_ORIGIN];

export const env = {
  ...parsedEnv,
  MERCADOPAGO_ENV: parsedEnv.MERCADOPAGO_ENV ?? 'sandbox',
  MERCADOPAGO_ACCESS_TOKEN: parsedEnv.MERCADOPAGO_ACCESS_TOKEN ?? parsedEnv.MERCADO_PAGO_ACCESS_TOKEN,
  MERCADOPAGO_PUBLIC_KEY: parsedEnv.MERCADOPAGO_PUBLIC_KEY,
  MERCADOPAGO_SUCCESS_URL: parsedEnv.MERCADOPAGO_SUCCESS_URL ?? `${parsedEnv.WEB_ORIGIN}/payment/success`,
  MERCADOPAGO_PENDING_URL: parsedEnv.MERCADOPAGO_PENDING_URL ?? `${parsedEnv.WEB_ORIGIN}/payment/pending`,
  MERCADOPAGO_FAILURE_URL: parsedEnv.MERCADOPAGO_FAILURE_URL ?? `${parsedEnv.WEB_ORIGIN}/payment/failure`,
  MERCADOPAGO_WEBHOOK_URL: parsedEnv.MERCADOPAGO_WEBHOOK_URL ?? (parsedEnv.API_PUBLIC_URL ? `${parsedEnv.API_PUBLIC_URL}/api/payments/mercado-pago/webhook` : undefined),
  MERCADOPAGO_PROFESSIONAL_PRICE: parsedEnv.MERCADOPAGO_PROFESSIONAL_PRICE ?? parsedEnv.MERCADO_PAGO_PROFESSIONAL_PRICE ?? parsedEnv.PLAN_PROFESSIONAL_MONTHLY,
  MERCADOPAGO_MULTI_BRANCH_PRICE: parsedEnv.MERCADOPAGO_MULTI_BRANCH_PRICE ?? parsedEnv.MERCADO_PAGO_MULTI_BRANCH_PRICE ?? parsedEnv.PLAN_MULTI_BRANCH_MONTHLY,
  WEB_ORIGINS_LIST: webOrigins,
  SMTP_PORT: parsedEnv.SMTP_PORT ?? 587,
  SMTP_SECURE: parsedEnv.SMTP_SECURE === 'true',
  EMAIL_VERIFICATION_URL: parsedEnv.EMAIL_VERIFICATION_URL ?? `${parsedEnv.WEB_ORIGIN}/verify-email`,
};
