import { z } from 'zod';

const envSchema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  WA_AUTH_ENC_KEY: z.string().min(32),
  OTP_HMAC_SECRET: z.string().min(16),
  GATEWAY_ID: z.string().min(1).default('gw-main-1'),
  MAX_SESSIONS: z.coerce.number().int().min(1).max(100).default(10),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'silent']).default('warn'),
  WA_PLATFORM_SESSION_ENABLED: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  WA_KILL_SWITCH: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  HEALTH_PORT: z.coerce.number().int().min(0).max(65535).default(0),
});

export type GatewayConfig = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): GatewayConfig {
  return envSchema.parse(env);
}

