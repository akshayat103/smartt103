-- =============================================================================
-- TroopHub Schema Optimization (#3 & #4):
-- Consolidate Outing Lending, Item History Ledger, Unit Availability Sync,
-- and Storage Photo Paths
-- =============================================================================

-- 1. Extend outing_inventory for leader requests + prevent double-booking a unit
ALTER TABLE public.outing_inventory
  ADD COLUMN IF NOT EXISTS requested_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ;

ALTER TABLE public.outing_inventory
  DROP CONSTRAINT IF EXISTS outing_inventory_status_check;

ALTER TABLE public.outing_inventory
  ADD CONSTRAINT outing_inventory_status_check CHECK (
    status IN ('planned', 'requested', 'assigned', 'checked_out', 'partial_return', 'returned', 'declined')
  );

CREATE UNIQUE INDEX IF NOT EXISTS idx_outing_inventory_active_unit
  ON public.outing_inventory (unit_id)
  WHERE unit_id IS NOT NULL AND status IN ('requested', 'assigned', 'checked_out');

-- 2. Add photo_url + outing_id to inventory_item_units & inventory_transactions
--    so gear photos, return/damage photos, and item history are linked cleanly
ALTER TABLE public.inventory_item_units
  ADD COLUMN IF NOT EXISTS photo_url TEXT;

ALTER TABLE public.inventory_transactions
  ADD COLUMN IF NOT EXISTS outing_id UUID REFERENCES public.outings(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS photo_url TEXT;

CREATE INDEX IF NOT EXISTS idx_inv_tx_unit_created
  ON public.inventory_transactions (unit_id, created_at DESC)
  WHERE unit_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_inv_tx_outing_created
  ON public.inventory_transactions (outing_id, created_at DESC)
  WHERE outing_id IS NOT NULL;

-- 3. Auto-sync inventory_items.available_quantity from inventory_item_units
--    whenever unit statuses change (only for items that use tracked units)
CREATE OR REPLACE FUNCTION public.sync_item_available_quantity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_item_id UUID;
  total_units INT;
  avail_units INT;
BEGIN
  target_item_id := COALESCE(NEW.item_id, OLD.item_id);
  IF target_item_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT
    COUNT(*)::INT,
    COUNT(*) FILTER (WHERE status = 'available')::INT
  INTO total_units, avail_units
  FROM public.inventory_item_units
  WHERE item_id = target_item_id
    AND status NOT IN ('retired', 'lost');

  IF total_units > 0 THEN
    UPDATE public.inventory_items
    SET quantity_owned = total_units,
        available_quantity = avail_units,
        updated_at = NOW()
    WHERE id = target_item_id;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_item_available_quantity ON public.inventory_item_units;
CREATE TRIGGER trg_sync_item_available_quantity
  AFTER INSERT OR UPDATE OF status OR DELETE ON public.inventory_item_units
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_item_available_quantity();
