import { z } from 'zod';

export const SUPPORTED_LANGUAGES = ['en', 'hi', 'bn', 'or'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const SupportedLanguageSchema = z.enum(SUPPORTED_LANGUAGES);

/**
 * Validates Indian mobile numbers (10 digits starting with 6-9, optional +91/0 prefix)
 * and normalizes to +91XXXXXXXXXX.
 */
export const IndianPhoneSchema = z
  .string()
  .trim()
  .transform((val) => val.replace(/[\s-]/g, ''))
  .transform((val) => {
    if (val.startsWith('+91')) return val.slice(3);
    if (val.startsWith('91') && val.length === 12) return val.slice(2);
    if (val.startsWith('0') && val.length === 11) return val.slice(1);
    return val;
  })
  .refine((val) => /^[6-9]\d{9}$/.test(val), {
    message: 'Enter a valid 10-digit Indian mobile number',
  })
  .transform((val) => `+91${val}`);

export const CoinRulesSchema = z.object({
  coinName: z.string().min(1).max(30).default('Coins'),
  earnAmountPaise: z.number().int().positive(),
  earnCoins: z.number().int().nonnegative(),
  coinValuePaise: z.number().int().positive(),
  maxRedeemCoins: z.number().int().nonnegative(),
  expiryMonths: z.number().int().positive().nullable().default(null),
});

