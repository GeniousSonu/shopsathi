import { z } from 'zod';
import { STOCK_MOVEMENT_REASONS } from './syncMapper.js';

export const StockMovementReasonSchema = z.enum(STOCK_MOVEMENT_REASONS);

export const SyncProductSchema = z.object({
  id: z.string().uuid(),
  business_id: z.string().uuid(),
  category_id: z.string().uuid().nullable().optional(),
  name: z.string().min(1),
  brand: z.string().default(''),
  image_path: z.string().nullable().optional(),
  quick_sell: z.boolean().default(false),
  active: z.boolean().default(true),
  created_at: z.string(),
  updated_at: z.string(),
});

export const SyncVariantSchema = z.object({
  id: z.string().uuid(),
  product_id: z.string().uuid(),
  business_id: z.string().uuid(),
  sku: z.string().min(1),
  barcode: z.string().min(1),
  attributes: z.record(z.unknown()).default({}),
  mrp_paise: z.number().int().nonnegative(),
  price_paise: z.number().int().nonnegative(),
  min_price_paise: z.number().int().nonnegative().default(0),
  cost_paise: z.number().int().nonnegative().default(0),
  reorder_level: z.number().int().nonnegative().default(5),
  active: z.boolean().default(true),
  created_at: z.string(),
  updated_at: z.string(),
});

export const SyncStockMovementSchema = z.object({
  id: z.string().uuid(),
  business_id: z.string().uuid(),
  variant_id: z.string().uuid(),
  qty_delta: z.number().int(),
  reason: StockMovementReasonSchema,
  ref_id: z.string().uuid().nullable().optional(),
  note: z.string().default(''),
  created_by: z.string().uuid(),
  device_id: z.string().uuid().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

