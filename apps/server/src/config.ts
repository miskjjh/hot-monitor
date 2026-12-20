import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

const currentFilePath = fileURLToPath(import.meta.url);
const currentDir = path.dirname(currentFilePath);
const serverEnvPath = path.resolve(currentDir, '../.env');

loadEnv({ path: serverEnvPath });

const booleanFromEnv = z
  .union([z.boolean(), z.string()])
  .transform((value) => {
    if (typeof value === 'boolean') {
      return value;
    }

    return value.trim().toLowerCase() === 'true';
  });


const envSchema = z.object({
  PORT: z.coerce.number().default(8787),
  APP_URL: z.string().default('http://localhost:5173'),
  DB_PATH: z.string().default('apps/server/data/hot-monitor.db'),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_MODEL: z.string().default('deepseek/deepseek-v3.2'),
  OPENROUTER_REFERER: z.string().default('http://localhost:5173'),
  OPENROUTER_TITLE: z.string().default('Hot Monitor'),
  TWITTERAPI_IO_KEY: z.string().optional(),
  X_SEARCH_ORIGIN: z.string().trim().optional(),
  X_SEARCH_KEY: z.string().trim().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().optional(),
  SMTP_SECURE: booleanFromEnv.optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  NOTIFY_EMAIL_TO: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:alerts@example.com'),
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  SCAN_INTERVAL_MINUTES: z.coerce.number().default(15),
});

export const env = envSchema.parse(process.env);

export function twitterSource() {
  const { X_SEARCH_ORIGIN: origin, X_SEARCH_KEY: key } = env;
  if (!origin && !key) {
    return env.TWITTERAPI_IO_KEY
      ? { endpoint: 'https://api.twitterapi.io/v1/twitter/tweet/advanced_search', key: env.TWITTERAPI_IO_KEY, legacy: true }
      : null;
  }
  if (!origin || !key || !URL.canParse(origin)) return null;
  const url = new URL(origin);
  if (url.protocol !== 'https:' || url.href !== url.origin + '/') return null;
  return { endpoint: url.origin + '/twitter/tweet/advanced_search', key, legacy: false };
}

export const hasSmtpConfig = Boolean(
  env.SMTP_HOST && env.SMTP_PORT && env.SMTP_USER && env.SMTP_PASS && env.SMTP_FROM,
);

export const hasWebPushConfig = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
