-- Migration 007: Mark all currently checked-out / active borrowed gear as returned in good condition

UPDATE public.borrowing_records
SET
  status = 'returned',
  return_condition = 'good',
  actual_return_date = COALESCE(actual_return_date, CURRENT_DATE)
WHERE status IN ('active', 'overdue');

UPDATE public.outing_inventory
SET
  status = 'returned',
  return_condition = 'good',
  returned_quantity = GREATEST(returned_quantity, checked_out_quantity)
WHERE status = 'checked_out';

UPDATE public.inventory_item_units
SET
  status = 'available',
  condition = 'good'
WHERE status = 'checked_out';

UPDATE public.inventory_items
SET
  available_quantity = quantity_owned
WHERE is_archived = FALSE;
