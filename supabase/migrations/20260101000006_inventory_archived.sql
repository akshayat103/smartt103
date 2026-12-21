-- Migration 006: Add archive support to inventory_items and clear initial seeded gear/costs

ALTER TABLE public.inventory_items
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by UUID REFERENCES public.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_inventory_items_archived
  ON public.inventory_items(is_archived);

-- Archive all current gear and clear cost for a clean start
UPDATE public.inventory_items
SET
  is_archived = TRUE,
  archived_at = COALESCE(archived_at, NOW()),
  condition = 'retired',
  available_quantity = 0,
  purchase_price = NULL
WHERE is_archived = FALSE;
