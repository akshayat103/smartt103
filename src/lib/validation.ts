import { z } from "zod";

export const conditionEnum = z.enum([
  "new",
  "good",
  "fair",
  "needs_repair",
  "damaged",
  "retired",
]);

export const roleNameEnum = z.enum([
  "super_admin",
  "troop_admin",
  "scoutmaster",
  "quartermaster",
  "committee_member",
  "scout_leader",
  "parent",
  "scout",
]);

export const inventoryItemSchema = z.object({
  name: z.string().min(2).max(160),
  description: z.string().max(2000).optional().nullable(),
  category_id: z.string().uuid().optional().nullable(),
  brand: z.string().max(120).optional().nullable(),
  model: z.string().max(120).optional().nullable(),
  tracking_mode: z.enum(["quantity", "individual"]).default("quantity"),
  quantity_owned: z.number().int().min(0).max(10000),
  available_quantity: z.number().int().min(0).max(10000).optional(),
  condition: conditionEnum.default("good"),
  serial_number: z.string().max(120).optional().nullable(),
  purchase_date: z.string().optional().nullable(),
  purchase_price: z.number().min(0).max(1000000).optional().nullable(),
  vendor: z.string().max(160).optional().nullable(),
  warranty_info: z.string().max(500).optional().nullable(),
  storage_location: z.string().max(200).optional().nullable(),
  photo_urls: z.array(z.string()).optional(),
  owner_type: z.enum(["troop", "individual"]).default("troop"),
  owner_name: z.string().max(160).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

export const outingSchema = z.object({
  name: z.string().min(2).max(180),
  outing_type: z
    .enum(["campout", "hike", "backpacking", "service_project", "meeting", "other"])
    .default("campout"),
  description: z.string().max(3000).optional().nullable(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  location: z.string().max(240).optional().nullable(),
  patrol_count: z.number().int().min(0).max(100).default(1),
  expected_attendance: z.number().int().min(0).max(1000).default(0),
  notes: z.string().max(3000).optional().nullable(),
});

export const borrowingRequestSchema = z.object({
  item_id: z.string().uuid(),
  unit_id: z.string().uuid().optional().nullable(),
  quantity: z.number().int().min(1).max(500).default(1),
  direction: z.enum(["troop_to_user", "user_to_troop"]).default("troop_to_user"),
  lender_name: z.string().max(160).optional().nullable(),
  checkout_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expected_return_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  purpose: z.string().max(1000).optional().nullable(),
});

export const wishlistItemSchema = z.object({
  item_name: z.string().min(2).max(180),
  description: z.string().max(2000).optional().nullable(),
  category_id: z.string().uuid().optional().nullable(),
  quantity_needed: z.number().int().min(1).max(1000).default(1),
  estimated_price: z.number().min(0).max(100000).optional().nullable(),
  product_url: z.string().url().optional().nullable().or(z.literal("")),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
});

export const purchaseSubmissionSchema = z.object({
  wishlist_item_id: z.string().uuid().optional().nullable(),
  commitment_id: z.string().uuid().optional().nullable(),
  item_name: z.string().min(2).max(180),
  quantity: z.number().int().min(1).max(500),
  purchase_amount: z.number().min(0).max(100000),
  purchase_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  vendor: z.string().max(160).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

export const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

export function validateUploadFile(file: {
  type: string;
  size: number;
  name: string;
}): { valid: boolean; error?: string } {
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(file.type)) {
    return {
      valid: false,
      error: `Unsupported file type: ${file.type}. Allowed: JPEG, PNG, WebP, PDF.`,
    };
  }
  if (file.size <= 0 || file.size > MAX_UPLOAD_SIZE_BYTES) {
    return {
      valid: false,
      error: `File size must be between 1 byte and 10 MB.`,
    };
  }
  return { valid: true };
}
