import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'node:path';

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
});

export const env = envSchema.parse(process.env);
