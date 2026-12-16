-- =============================================================================
-- TroopHub RLS Policies, Triggers & Transactional Functions
-- =============================================================================

-- 1. Generic updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'users',
    'inventory_categories',
    'inventory_items',
    'inventory_item_units',
    'outings',
    'outing_inventory',
    'borrowing_requests',
    'borrowing_records',
    'damage_reports',
    'wishlist_items',
    'wishlist_commitments',
    'purchase_submissions',
    'google_drive_connections',
    'google_drive_sources',
    'knowledge_documents',
    'chat_sessions',
    'whatsapp_connections',
    'scheduled_jobs'
  ]
  LOOP
    EXECUTE format(
      'DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;
       CREATE TRIGGER trg_%I_updated_at
       BEFORE UPDATE ON public.%I
       FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl, tbl, tbl, tbl
    );
  END LOOP;
END $$;

-- 2. Auth user provisioning trigger (Google Sign-In -> public.users)
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_count INT;
  v_invite RECORD;
  v_role_id UUID;
  v_status TEXT := 'pending';
  v_role_name TEXT := 'parent';
BEGIN
  SELECT COUNT(*) INTO v_user_count FROM public.users;

  IF v_user_count = 0 THEN
    -- First user in the system becomes active Super Admin
    v_status := 'active';
    v_role_name := 'super_admin';
  ELSE
    -- Check if there is a pending invitation for this email
    SELECT * INTO v_invite
    FROM public.user_invitations
    WHERE LOWER(email) = LOWER(NEW.email)
      AND status = 'pending'
      AND expires_at > NOW()
    ORDER BY created_at DESC
    LIMIT 1;

    IF FOUND THEN
      v_status := 'active';
      v_role_name := v_invite.role_name;
      UPDATE public.user_invitations
      SET status = 'accepted'
      WHERE id = v_invite.id;
    END IF;
  END IF;

  INSERT INTO public.users (id, email, full_name, avatar_url, status, approved_at)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'avatar_url',
    v_status,
    CASE WHEN v_status = 'active' THEN NOW() ELSE NULL END
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.users.avatar_url);

  SELECT id INTO v_role_id FROM public.roles WHERE name = v_role_name LIMIT 1;
  IF v_role_id IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role_id)
    VALUES (NEW.id, v_role_id)
    ON CONFLICT (user_id, role_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- 3. RBAC Helper Functions
CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid() AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_roles()
RETURNS TEXT[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    ARRAY(
      SELECT r.name
      FROM public.user_roles ur
      JOIN public.roles r ON r.id = ur.role_id
      JOIN public.users u ON u.id = ur.user_id
      WHERE ur.user_id = auth.uid() AND u.status = 'active'
    ),
    ARRAY[]::TEXT[]
  );
$$;

CREATE OR REPLACE FUNCTION public.has_any_role(required_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_roles() && required_roles;
$$;

-- 4. Vector Search Function with Permission Filtering
CREATE OR REPLACE FUNCTION public.match_knowledge_chunks(
  query_embedding vector(1536),
  match_count INT DEFAULT 8,
  user_roles TEXT[] DEFAULT ARRAY['parent']::TEXT[]
)
RETURNS TABLE (
  id UUID,
  document_id UUID,
  title TEXT,
  url TEXT,
  source_type TEXT,
  content TEXT,
  metadata JSONB,
  similarity FLOAT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    kc.id,
    kc.document_id,
    kd.title,
    kd.url,
    kd.source_type,
    kc.content,
    kc.metadata,
    1 - (kc.embedding <=> query_embedding) AS similarity
  FROM public.knowledge_chunks kc
  JOIN public.knowledge_documents kd ON kd.id = kc.document_id
  WHERE kc.allowed_roles && user_roles
  ORDER BY kc.embedding <=> query_embedding
  LIMIT match_count;
$$;

-- 5. Transactional Equipment Availability & Overlap Prevention
CREATE OR REPLACE FUNCTION public.check_equipment_availability(
  p_item_id UUID,
  p_unit_id UUID DEFAULT NULL,
  p_start_date DATE DEFAULT CURRENT_DATE,
  p_end_date DATE DEFAULT CURRENT_DATE,
  p_exclude_outing_id UUID DEFAULT NULL,
  p_exclude_borrowing_id UUID DEFAULT NULL
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item RECORD;
  v_unit RECORD;
  v_reserved_outings INT := 0;
  v_reserved_borrows INT := 0;
BEGIN
  SELECT * INTO v_item FROM public.inventory_items WHERE id = p_item_id FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inventory item not found';
  END IF;

  IF p_unit_id IS NOT NULL THEN
    SELECT * INTO v_unit
    FROM public.inventory_item_units
    WHERE id = p_unit_id AND item_id = p_item_id
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Inventory unit not found';
    END IF;

    IF v_unit.status IN ('maintenance', 'retired', 'lost', 'checked_out') THEN
      RETURN 0;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.outing_inventory oi
      JOIN public.outings o ON o.id = oi.outing_id
      WHERE oi.unit_id = p_unit_id
        AND oi.status IN ('assigned', 'checked_out')
        AND o.status IN ('planned', 'active')
        AND (p_exclude_outing_id IS NULL OR o.id <> p_exclude_outing_id)
        AND daterange(o.start_date, o.end_date, '[]') && daterange(p_start_date, p_end_date, '[]')
    ) THEN
      RETURN 0;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.borrowing_records br
      WHERE br.unit_id = p_unit_id
        AND br.status IN ('active', 'overdue')
        AND (p_exclude_borrowing_id IS NULL OR br.id <> p_exclude_borrowing_id)
        AND daterange(br.checkout_date, br.expected_return_date, '[]') && daterange(p_start_date, p_end_date, '[]')
    ) THEN
      RETURN 0;
    END IF;

    RETURN 1;
  END IF;

  -- Quantity-based availability across overlapping outings and active borrowings
  SELECT COALESCE(SUM(oi.assigned_quantity - oi.returned_quantity), 0)
  INTO v_reserved_outings
  FROM public.outing_inventory oi
  JOIN public.outings o ON o.id = oi.outing_id
  WHERE oi.item_id = p_item_id
    AND oi.unit_id IS NULL
    AND oi.status IN ('assigned', 'checked_out', 'partial_return')
    AND o.status IN ('planned', 'active')
    AND (p_exclude_outing_id IS NULL OR o.id <> p_exclude_outing_id)
    AND daterange(o.start_date, o.end_date, '[]') && daterange(p_start_date, p_end_date, '[]');

  SELECT COALESCE(SUM(br.quantity), 0)
  INTO v_reserved_borrows
  FROM public.borrowing_records br
  WHERE br.item_id = p_item_id
    AND br.unit_id IS NULL
    AND br.direction = 'troop_to_user'
    AND br.status IN ('active', 'overdue')
    AND (p_exclude_borrowing_id IS NULL OR br.id <> p_exclude_borrowing_id)
    AND daterange(br.checkout_date, br.expected_return_date, '[]') && daterange(p_start_date, p_end_date, '[]');

  RETURN GREATEST(0, v_item.quantity_owned - v_reserved_outings - v_reserved_borrows);
END;
$$;

-- 6. Transactional Outing Equipment Assignment
CREATE OR REPLACE FUNCTION public.assign_outing_equipment(
  p_outing_id UUID,
  p_item_id UUID,
  p_unit_id UUID DEFAULT NULL,
  p_quantity INT DEFAULT 1,
  p_actor_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_outing RECORD;
  v_avail INT;
  v_id UUID;
BEGIN
  SELECT * INTO v_outing FROM public.outings WHERE id = p_outing_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Outing not found';
  END IF;

  -- Lock item row to prevent race conditions
  PERFORM 1 FROM public.inventory_items WHERE id = p_item_id FOR UPDATE;

  v_avail := public.check_equipment_availability(
    p_item_id, p_unit_id, v_outing.start_date, v_outing.end_date, p_outing_id, NULL
  );

  IF v_avail < p_quantity THEN
    RAISE EXCEPTION 'Insufficient equipment available (requested %, available %)', p_quantity, v_avail;
  END IF;

  INSERT INTO public.outing_inventory (
    outing_id, item_id, unit_id, required_quantity, assigned_quantity, status
  )
  VALUES (
    p_outing_id, p_item_id, p_unit_id, p_quantity, p_quantity, 'assigned'
  )
  RETURNING id INTO v_id;

  IF p_unit_id IS NOT NULL THEN
    UPDATE public.inventory_item_units SET status = 'reserved' WHERE id = p_unit_id;
  END IF;

  INSERT INTO public.inventory_transactions (
    item_id, unit_id, transaction_type, quantity_delta, reference_type, reference_id, performed_by, notes
  ) VALUES (
    p_item_id, p_unit_id, 'outing_assign', 0, 'outing', p_outing_id, p_actor_id, 'Assigned to outing ' || v_outing.name
  );

  RETURN v_id;
END;
$$;

-- 7. Transactional Outing Equipment Checkout & Return
CREATE OR REPLACE FUNCTION public.checkout_outing_equipment(
  p_outing_inventory_id UUID,
  p_actor_id UUID,
  p_responsible_user_id UUID DEFAULT NULL,
  p_condition TEXT DEFAULT 'good'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_oi RECORD;
BEGIN
  SELECT * INTO v_oi FROM public.outing_inventory WHERE id = p_outing_inventory_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Outing inventory record not found';
  END IF;

  PERFORM 1 FROM public.inventory_items WHERE id = v_oi.item_id FOR UPDATE;

  UPDATE public.outing_inventory
  SET
    checked_out_quantity = assigned_quantity,
    checked_out_by = p_actor_id,
    responsible_user_id = COALESCE(p_responsible_user_id, responsible_user_id, p_actor_id),
    checked_out_at = NOW(),
    checkout_condition = p_condition,
    status = 'checked_out'
  WHERE id = p_outing_inventory_id;

  UPDATE public.inventory_items
  SET available_quantity = GREATEST(0, available_quantity - v_oi.assigned_quantity)
  WHERE id = v_oi.item_id;

  IF v_oi.unit_id IS NOT NULL THEN
    UPDATE public.inventory_item_units
    SET status = 'checked_out', condition = p_condition
    WHERE id = v_oi.unit_id;
  END IF;

  INSERT INTO public.inventory_transactions (
    item_id, unit_id, transaction_type, quantity_delta, reference_type, reference_id, performed_by, notes
  ) VALUES (
    v_oi.item_id, v_oi.unit_id, 'outing_checkout', -v_oi.assigned_quantity, 'outing', v_oi.outing_id, p_actor_id, 'Outing checkout'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.return_outing_equipment(
  p_outing_inventory_id UUID,
  p_actor_id UUID,
  p_returned_qty INT,
  p_damaged_qty INT DEFAULT 0,
  p_missing_qty INT DEFAULT 0,
  p_condition TEXT DEFAULT 'good',
  p_notes TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_oi RECORD;
  v_status TEXT;
BEGIN
  SELECT * INTO v_oi FROM public.outing_inventory WHERE id = p_outing_inventory_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Outing inventory record not found';
  END IF;

  PERFORM 1 FROM public.inventory_items WHERE id = v_oi.item_id FOR UPDATE;

  IF (p_returned_qty + p_missing_qty) > v_oi.checked_out_quantity THEN
    RAISE EXCEPTION 'Returned + missing quantity exceeds checked out quantity';
  END IF;

  v_status := CASE
    WHEN (p_returned_qty + p_missing_qty) >= v_oi.checked_out_quantity THEN 'returned'
    ELSE 'partial_return'
  END;

  UPDATE public.outing_inventory
  SET
    returned_quantity = p_returned_qty,
    damaged_quantity = p_damaged_qty,
    missing_quantity = p_missing_qty,
    return_condition = p_condition,
    returned_at = NOW(),
    status = v_status,
    notes = COALESCE(p_notes, notes)
  WHERE id = p_outing_inventory_id;

  -- Return usable items to main inventory; reduce owned count if missing
  UPDATE public.inventory_items
  SET
    available_quantity = LEAST(quantity_owned - p_missing_qty, available_quantity + p_returned_qty),
    quantity_owned = GREATEST(0, quantity_owned - p_missing_qty),
    condition = CASE WHEN p_damaged_qty > 0 THEN 'needs_repair' ELSE condition END
  WHERE id = v_oi.item_id;

  IF v_oi.unit_id IS NOT NULL THEN
    UPDATE public.inventory_item_units
    SET
      status = CASE
        WHEN p_missing_qty > 0 THEN 'lost'
        WHEN p_damaged_qty > 0 THEN 'maintenance'
        ELSE 'available'
      END,
      condition = p_condition
    WHERE id = v_oi.unit_id;
  END IF;

  INSERT INTO public.inventory_transactions (
    item_id, unit_id, transaction_type, quantity_delta, reference_type, reference_id, performed_by, notes
  ) VALUES (
    v_oi.item_id, v_oi.unit_id, 'outing_return', p_returned_qty, 'outing', v_oi.outing_id, p_actor_id, p_notes
  );

  IF p_damaged_qty > 0 OR p_missing_qty > 0 THEN
    INSERT INTO public.damage_reports (
      item_id, unit_id, outing_id, reported_by, report_type, severity, description
    ) VALUES (
      v_oi.item_id,
      v_oi.unit_id,
      v_oi.outing_id,
      p_actor_id,
      CASE WHEN p_missing_qty > 0 THEN 'lost' ELSE 'damage' END,
      'moderate',
      COALESCE(p_notes, 'Reported during outing equipment return')
    );
  END IF;
END;
$$;

-- 8. Transactional Borrowing Checkout & Return
CREATE OR REPLACE FUNCTION public.checkout_borrowing_request(
  p_request_id UUID,
  p_actor_id UUID,
  p_condition TEXT DEFAULT 'good'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req RECORD;
  v_user RECORD;
  v_avail INT;
  v_record_id UUID;
BEGIN
  SELECT * INTO v_req FROM public.borrowing_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Borrowing request not found';
  END IF;

  IF v_req.status NOT IN ('pending', 'approved') THEN
    RAISE EXCEPTION 'Borrowing request cannot be checked out from status %', v_req.status;
  END IF;

  SELECT * INTO v_user FROM public.users WHERE id = v_req.requester_id;
  PERFORM 1 FROM public.inventory_items WHERE id = v_req.item_id FOR UPDATE;

  IF v_req.direction = 'troop_to_user' THEN
    v_avail := public.check_equipment_availability(
      v_req.item_id, v_req.unit_id, v_req.checkout_date, v_req.expected_return_date, NULL, NULL
    );
    IF v_avail < v_req.quantity THEN
      RAISE EXCEPTION 'Insufficient equipment available (requested %, available %)', v_req.quantity, v_avail;
    END IF;
  END IF;

  UPDATE public.borrowing_requests
  SET status = 'checked_out', reviewed_by = COALESCE(reviewed_by, p_actor_id), reviewed_at = COALESCE(reviewed_at, NOW())
  WHERE id = p_request_id;

  INSERT INTO public.borrowing_records (
    request_id, borrower_id, borrower_name, direction, lender_name, item_id, unit_id,
    quantity, checkout_date, expected_return_date, checkout_condition, status, checked_out_by
  ) VALUES (
    v_req.id, v_req.requester_id, COALESCE(v_user.full_name, 'Troop Member'), v_req.direction,
    v_req.lender_name, v_req.item_id, v_req.unit_id, v_req.quantity,
    v_req.checkout_date, v_req.expected_return_date, p_condition, 'active', p_actor_id
  )
  RETURNING id INTO v_record_id;

  IF v_req.direction = 'troop_to_user' THEN
    UPDATE public.inventory_items
    SET available_quantity = GREATEST(0, available_quantity - v_req.quantity)
    WHERE id = v_req.item_id;

    IF v_req.unit_id IS NOT NULL THEN
      UPDATE public.inventory_item_units SET status = 'checked_out' WHERE id = v_req.unit_id;
    END IF;
  END IF;

  INSERT INTO public.inventory_transactions (
    item_id, unit_id, transaction_type, quantity_delta, reference_type, reference_id, performed_by, notes
  ) VALUES (
    v_req.item_id,
    v_req.unit_id,
    'borrow_checkout',
    CASE WHEN v_req.direction = 'troop_to_user' THEN -v_req.quantity ELSE v_req.quantity END,
    'borrowing_record',
    v_record_id,
    p_actor_id,
    'Equipment borrowed'
  );

  RETURN v_record_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.return_borrowing_record(
  p_record_id UUID,
  p_actor_id UUID,
  p_condition TEXT DEFAULT 'good',
  p_notes TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rec RECORD;
  v_new_status TEXT;
BEGIN
  SELECT * INTO v_rec FROM public.borrowing_records WHERE id = p_record_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Borrowing record not found';
  END IF;

  IF v_rec.status = 'returned' THEN
    RAISE EXCEPTION 'Borrowing record already returned';
  END IF;

  PERFORM 1 FROM public.inventory_items WHERE id = v_rec.item_id FOR UPDATE;

  v_new_status := CASE
    WHEN p_condition IN ('damaged', 'needs_repair') THEN 'damaged'
    ELSE 'returned'
  END;

  UPDATE public.borrowing_records
  SET
    actual_return_date = CURRENT_DATE,
    return_condition = p_condition,
    status = v_new_status,
    returned_to = p_actor_id,
    notes = COALESCE(p_notes, notes)
  WHERE id = p_record_id;

  IF v_rec.direction = 'troop_to_user' THEN
    UPDATE public.inventory_items
    SET available_quantity = LEAST(quantity_owned, available_quantity + v_rec.quantity)
    WHERE id = v_rec.item_id;

    IF v_rec.unit_id IS NOT NULL THEN
      UPDATE public.inventory_item_units
      SET
        status = CASE WHEN p_condition IN ('damaged', 'needs_repair') THEN 'maintenance' ELSE 'available' END,
        condition = p_condition
      WHERE id = v_rec.unit_id;
    END IF;
  END IF;

  INSERT INTO public.inventory_transactions (
    item_id, unit_id, transaction_type, quantity_delta, reference_type, reference_id, performed_by, notes
  ) VALUES (
    v_rec.item_id,
    v_rec.unit_id,
    'borrow_return',
    CASE WHEN v_rec.direction = 'troop_to_user' THEN v_rec.quantity ELSE -v_rec.quantity END,
    'borrowing_record',
    p_record_id,
    p_actor_id,
    p_notes
  );
END;
$$;

-- 9. Transactional Purchase Approval & Inventory Conversion
CREATE OR REPLACE FUNCTION public.approve_purchase_and_convert(
  p_submission_id UUID,
  p_reviewer_id UUID,
  p_convert_to_inventory BOOLEAN DEFAULT TRUE,
  p_category_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sub RECORD;
  v_inv_id UUID;
  v_cat_id UUID;
BEGIN
  SELECT * INTO v_sub FROM public.purchase_submissions WHERE id = p_submission_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase submission not found';
  END IF;

  IF v_sub.status NOT IN ('pending') THEN
    RAISE EXCEPTION 'Purchase submission already processed';
  END IF;

  IF p_convert_to_inventory THEN
    SELECT COALESCE(p_category_id, wi.category_id) INTO v_cat_id
    FROM public.wishlist_items wi WHERE wi.id = v_sub.wishlist_item_id;

    INSERT INTO public.inventory_items (
      name, category_id, quantity_owned, available_quantity, condition,
      purchase_date, purchase_price, vendor, owner_type, notes, created_by
    ) VALUES (
      v_sub.item_name,
      v_cat_id,
      v_sub.quantity,
      v_sub.quantity,
      'new',
      v_sub.purchase_date,
      v_sub.purchase_amount,
      v_sub.vendor,
      'troop',
      'Converted from parent purchase submission #' || v_sub.id,
      p_reviewer_id
    )
    RETURNING id INTO v_inv_id;

    INSERT INTO public.inventory_transactions (
      item_id, transaction_type, quantity_delta, reference_type, reference_id, performed_by, notes
    ) VALUES (
      v_inv_id, 'purchase', v_sub.quantity, 'purchase_submission', v_sub.id, p_reviewer_id, 'Approved parent purchase'
    );
  END IF;

  UPDATE public.purchase_submissions
  SET
    status = CASE WHEN p_convert_to_inventory THEN 'converted' ELSE 'approved' END,
    reviewed_by = p_reviewer_id,
    reviewed_at = NOW(),
    converted_inventory_item_id = v_inv_id
  WHERE id = p_submission_id;

  IF v_sub.wishlist_item_id IS NOT NULL THEN
    UPDATE public.wishlist_items
    SET
      quantity_purchased = quantity_purchased + v_sub.quantity,
      quantity_received = quantity_received + v_sub.quantity,
      status = CASE
        WHEN (quantity_received + v_sub.quantity) >= quantity_needed THEN 'received'
        WHEN (quantity_purchased + v_sub.quantity) >= quantity_needed THEN 'purchased'
        ELSE 'partially_funded'
      END
    WHERE id = v_sub.wishlist_item_id;
  END IF;

  RETURN v_inv_id;
END;
$$;

-- =============================================================================
-- 10. ENABLE ROW LEVEL SECURITY (RLS) & DEFINE POLICIES
-- =============================================================================

ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_item_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outing_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outing_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.borrowing_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.borrowing_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.damage_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlist_commitments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.google_drive_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.google_drive_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.google_drive_sync_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chatbot_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Roles & Permissions readable by any authenticated user
CREATE POLICY "roles_select" ON public.roles FOR SELECT TO authenticated USING (true);
CREATE POLICY "permissions_select" ON public.permissions FOR SELECT TO authenticated USING (true);
CREATE POLICY "role_permissions_select" ON public.role_permissions FOR SELECT TO authenticated USING (true);

-- Users: self read/update, admins read/manage all
CREATE POLICY "users_select" ON public.users FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_active_user());
CREATE POLICY "users_update_self" ON public.users FOR UPDATE TO authenticated
  USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE POLICY "users_admin_all" ON public.users FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin']));

CREATE POLICY "user_roles_select" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_active_user());
CREATE POLICY "user_roles_admin" ON public.user_roles FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin']));

CREATE POLICY "invitations_admin" ON public.user_invitations FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin']));

-- Inventory: active users can view; leaders/quartermasters/admins can manage
CREATE POLICY "inv_cat_select" ON public.inventory_categories FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY "inv_cat_manage" ON public.inventory_categories FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'quartermaster']));

CREATE POLICY "inv_items_select" ON public.inventory_items FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY "inv_items_manage" ON public.inventory_items FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'quartermaster']));

CREATE POLICY "inv_units_select" ON public.inventory_item_units FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY "inv_units_manage" ON public.inventory_item_units FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'quartermaster']));

CREATE POLICY "inv_tx_select" ON public.inventory_transactions FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY "inv_tx_insert" ON public.inventory_transactions FOR INSERT TO authenticated
  WITH CHECK (public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'quartermaster']));

-- Outings: active users view; leaders/quartermasters/admins manage
CREATE POLICY "outings_select" ON public.outings FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY "outings_manage" ON public.outings FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'quartermaster', 'committee_member']));

CREATE POLICY "outing_part_select" ON public.outing_participants FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY "outing_part_manage" ON public.outing_participants FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'quartermaster', 'committee_member']));

CREATE POLICY "outing_inv_select" ON public.outing_inventory FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY "outing_inv_manage" ON public.outing_inventory FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'quartermaster']));

-- Borrowing: users can create requests & view own; quartermaster/admins manage all
CREATE POLICY "borrow_req_select" ON public.borrowing_requests FOR SELECT TO authenticated
  USING (requester_id = auth.uid() OR public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'quartermaster']));
CREATE POLICY "borrow_req_insert" ON public.borrowing_requests FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user() AND requester_id = auth.uid());
CREATE POLICY "borrow_req_manage" ON public.borrowing_requests FOR UPDATE TO authenticated
  USING (requester_id = auth.uid() OR public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'quartermaster']));

CREATE POLICY "borrow_rec_select" ON public.borrowing_records FOR SELECT TO authenticated
  USING (borrower_id = auth.uid() OR public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'quartermaster', 'committee_member']));
CREATE POLICY "borrow_rec_manage" ON public.borrowing_records FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'quartermaster']));

CREATE POLICY "inspections_select" ON public.equipment_inspections FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY "inspections_manage" ON public.equipment_inspections FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'quartermaster']));

CREATE POLICY "damage_select" ON public.damage_reports FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY "damage_insert" ON public.damage_reports FOR INSERT TO authenticated WITH CHECK (public.is_active_user());
CREATE POLICY "damage_manage" ON public.damage_reports FOR UPDATE TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'quartermaster']));

-- Wishlist, Purchases & Donations
CREATE POLICY "wishlist_select" ON public.wishlist_items FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY "wishlist_manage" ON public.wishlist_items FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'quartermaster', 'committee_member']));

CREATE POLICY "commitments_select" ON public.wishlist_commitments FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY "commitments_own" ON public.wishlist_commitments FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.has_any_role(ARRAY['super_admin', 'troop_admin', 'quartermaster']));

CREATE POLICY "purchases_select" ON public.purchase_submissions FOR SELECT TO authenticated
  USING (submitted_by = auth.uid() OR public.has_any_role(ARRAY['super_admin', 'troop_admin', 'quartermaster', 'committee_member']));
CREATE POLICY "purchases_insert" ON public.purchase_submissions FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user() AND submitted_by = auth.uid());
CREATE POLICY "purchases_manage" ON public.purchase_submissions FOR UPDATE TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin', 'quartermaster']));

CREATE POLICY "receipts_select" ON public.purchase_receipts FOR SELECT TO authenticated
  USING (public.is_active_user());
CREATE POLICY "receipts_insert" ON public.purchase_receipts FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user());

CREATE POLICY "donations_select" ON public.donations FOR SELECT TO authenticated
  USING (donor_user_id = auth.uid() OR public.has_any_role(ARRAY['super_admin', 'troop_admin', 'committee_member', 'quartermaster']));
CREATE POLICY "donations_manage" ON public.donations FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin', 'committee_member']));

-- Google Drive & Knowledge Base
CREATE POLICY "gdrive_conn_admin" ON public.google_drive_connections FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.has_any_role(ARRAY['super_admin', 'troop_admin']));
CREATE POLICY "gdrive_src_admin" ON public.google_drive_sources FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'committee_member']));
CREATE POLICY "gdrive_jobs_admin" ON public.google_drive_sync_jobs FOR SELECT TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'committee_member']));

CREATE POLICY "knowledge_docs_select" ON public.knowledge_documents FOR SELECT TO authenticated
  USING (allowed_roles && public.current_user_roles());
CREATE POLICY "knowledge_chunks_select" ON public.knowledge_chunks FOR SELECT TO authenticated
  USING (allowed_roles && public.current_user_roles());

CREATE POLICY "chatbot_cfg_select" ON public.chatbot_config FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY "chatbot_cfg_manage" ON public.chatbot_config FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin']));

CREATE POLICY "chat_sessions_own" ON public.chat_sessions FOR ALL TO authenticated USING (user_id = auth.uid());
CREATE POLICY "chat_messages_own" ON public.chat_messages FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.chat_sessions cs WHERE cs.id = session_id AND cs.user_id = auth.uid()));

-- WhatsApp
CREATE POLICY "wa_conn_admin" ON public.whatsapp_connections FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster']));
CREATE POLICY "wa_msg_admin" ON public.whatsapp_messages FOR SELECT TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'committee_member']));
CREATE POLICY "wa_sum_select" ON public.whatsapp_summaries FOR SELECT TO authenticated
  USING (public.is_active_user());
CREATE POLICY "wa_sum_manage" ON public.whatsapp_summaries FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin', 'scoutmaster']));

-- Scheduled jobs, notifications, audit logs
CREATE POLICY "sched_jobs_admin" ON public.scheduled_jobs FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin']));
CREATE POLICY "notifications_own" ON public.notifications FOR ALL TO authenticated
  USING (user_id = auth.uid());
CREATE POLICY "audit_logs_admin" ON public.audit_logs FOR SELECT TO authenticated
  USING (public.has_any_role(ARRAY['super_admin', 'troop_admin']));
