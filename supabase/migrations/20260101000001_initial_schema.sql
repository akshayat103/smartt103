-- =============================================================================
-- TroopHub Initial Database Schema
-- PostgreSQL + pgvector + Supabase Auth integration
-- =============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- =============================================================================
-- 1. ROLES, PERMISSIONS & USERS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE CHECK (
    name IN (
      'super_admin',
      'troop_admin',
      'scoutmaster',
      'quartermaster',
      'committee_member',
      'parent',
      'scout'
    )
  ),
  display_name TEXT NOT NULL,
  description TEXT,
  hierarchy_level INT NOT NULL DEFAULT 10,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  module TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  avatar_url TEXT,
  phone TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'suspended')),
  invited_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  dashboard_preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  notification_preferences JSONB NOT NULL DEFAULT '{"in_app": true, "email": true, "whatsapp": false}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS public.user_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  role_name TEXT NOT NULL,
  invited_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '14 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 2. TROOP INVENTORY MANAGEMENT
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.inventory_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  parent_id UUID REFERENCES public.inventory_categories(id) ON DELETE SET NULL,
  is_custom BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INT NOT NULL DEFAULT 0,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.inventory_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  category_id UUID REFERENCES public.inventory_categories(id) ON DELETE SET NULL,
  brand TEXT,
  model TEXT,
  tracking_mode TEXT NOT NULL DEFAULT 'quantity' CHECK (tracking_mode IN ('quantity', 'individual')),
  quantity_owned INT NOT NULL DEFAULT 1 CHECK (quantity_owned >= 0),
  available_quantity INT NOT NULL DEFAULT 1 CHECK (available_quantity >= 0),
  condition TEXT NOT NULL DEFAULT 'good' CHECK (
    condition IN ('new', 'good', 'fair', 'needs_repair', 'damaged', 'retired')
  ),
  serial_number TEXT,
  purchase_date DATE,
  purchase_price NUMERIC(10, 2) CHECK (purchase_price >= 0),
  vendor TEXT,
  warranty_info TEXT,
  storage_location TEXT,
  photo_urls TEXT[] NOT NULL DEFAULT '{}',
  receipt_urls TEXT[] NOT NULL DEFAULT '{}',
  owner_type TEXT NOT NULL DEFAULT 'troop' CHECK (owner_type IN ('troop', 'individual')),
  owner_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  owner_name TEXT,
  notes TEXT,
  last_inspected_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_available_lte_owned CHECK (available_quantity <= quantity_owned)
);

CREATE TABLE IF NOT EXISTS public.inventory_item_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  unit_label TEXT NOT NULL,
  serial_number TEXT,
  condition TEXT NOT NULL DEFAULT 'good' CHECK (
    condition IN ('new', 'good', 'fair', 'needs_repair', 'damaged', 'retired')
  ),
  status TEXT NOT NULL DEFAULT 'available' CHECK (
    status IN ('available', 'reserved', 'checked_out', 'maintenance', 'retired', 'lost')
  ),
  storage_location TEXT,
  notes TEXT,
  last_inspected_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (item_id, unit_label)
);

CREATE TABLE IF NOT EXISTS public.inventory_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  unit_id UUID REFERENCES public.inventory_item_units(id) ON DELETE SET NULL,
  transaction_type TEXT NOT NULL CHECK (
    transaction_type IN (
      'initial_stock',
      'purchase',
      'donation',
      'outing_assign',
      'outing_checkout',
      'outing_return',
      'borrow_checkout',
      'borrow_return',
      'damage',
      'loss',
      'repair',
      'adjustment',
      'retire'
    )
  ),
  quantity_delta INT NOT NULL DEFAULT 0,
  reference_type TEXT,
  reference_id UUID,
  performed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 3. OUTINGS & CAMP MANAGEMENT
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.outings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  outing_type TEXT NOT NULL DEFAULT 'campout' CHECK (
    outing_type IN ('campout', 'hike', 'backpacking', 'service_project', 'meeting', 'other')
  ),
  description TEXT,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  location TEXT,
  organizer_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  patrol_count INT NOT NULL DEFAULT 1 CHECK (patrol_count >= 0),
  expected_attendance INT NOT NULL DEFAULT 0 CHECK (expected_attendance >= 0),
  notes TEXT,
  attachment_urls TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'planned' CHECK (
    status IN ('planned', 'active', 'completed', 'cancelled')
  ),
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_outing_dates CHECK (end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS public.outing_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  outing_id UUID NOT NULL REFERENCES public.outings(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  participant_name TEXT NOT NULL,
  participant_type TEXT NOT NULL DEFAULT 'scout' CHECK (participant_type IN ('scout', 'adult')),
  patrol_name TEXT,
  role TEXT,
  rsvp_status TEXT NOT NULL DEFAULT 'confirmed' CHECK (rsvp_status IN ('invited', 'confirmed', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.outing_inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  outing_id UUID NOT NULL REFERENCES public.outings(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  unit_id UUID REFERENCES public.inventory_item_units(id) ON DELETE SET NULL,
  required_quantity INT NOT NULL DEFAULT 1 CHECK (required_quantity > 0),
  assigned_quantity INT NOT NULL DEFAULT 0 CHECK (assigned_quantity >= 0),
  checked_out_quantity INT NOT NULL DEFAULT 0 CHECK (checked_out_quantity >= 0),
  returned_quantity INT NOT NULL DEFAULT 0 CHECK (returned_quantity >= 0),
  damaged_quantity INT NOT NULL DEFAULT 0 CHECK (damaged_quantity >= 0),
  missing_quantity INT NOT NULL DEFAULT 0 CHECK (missing_quantity >= 0),
  responsible_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  checked_out_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  checked_out_at TIMESTAMPTZ,
  returned_at TIMESTAMPTZ,
  checkout_condition TEXT CHECK (checkout_condition IN ('new', 'good', 'fair', 'needs_repair', 'damaged', 'retired')),
  return_condition TEXT CHECK (return_condition IN ('new', 'good', 'fair', 'needs_repair', 'damaged', 'retired')),
  status TEXT NOT NULL DEFAULT 'planned' CHECK (
    status IN ('planned', 'assigned', 'checked_out', 'partial_return', 'returned')
  ),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 4. EQUIPMENT BORROWING, LENDING, INSPECTIONS & DAMAGE REPORTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.borrowing_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  unit_id UUID REFERENCES public.inventory_item_units(id) ON DELETE SET NULL,
  quantity INT NOT NULL DEFAULT 1 CHECK (quantity > 0),
  direction TEXT NOT NULL DEFAULT 'troop_to_user' CHECK (direction IN ('troop_to_user', 'user_to_troop')),
  lender_name TEXT,
  checkout_date DATE NOT NULL,
  expected_return_date DATE NOT NULL,
  purpose TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'approved', 'rejected', 'cancelled', 'checked_out')
  ),
  reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_borrow_req_dates CHECK (expected_return_date >= checkout_date)
);

CREATE TABLE IF NOT EXISTS public.borrowing_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID REFERENCES public.borrowing_requests(id) ON DELETE SET NULL,
  borrower_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  borrower_name TEXT NOT NULL,
  direction TEXT NOT NULL DEFAULT 'troop_to_user' CHECK (direction IN ('troop_to_user', 'user_to_troop')),
  lender_name TEXT,
  item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  unit_id UUID REFERENCES public.inventory_item_units(id) ON DELETE SET NULL,
  quantity INT NOT NULL DEFAULT 1 CHECK (quantity > 0),
  checkout_date DATE NOT NULL,
  expected_return_date DATE NOT NULL,
  actual_return_date DATE,
  checkout_condition TEXT NOT NULL DEFAULT 'good' CHECK (
    checkout_condition IN ('new', 'good', 'fair', 'needs_repair', 'damaged', 'retired')
  ),
  return_condition TEXT CHECK (
    return_condition IN ('new', 'good', 'fair', 'needs_repair', 'damaged', 'retired')
  ),
  status TEXT NOT NULL DEFAULT 'active' CHECK (
    status IN ('active', 'returned', 'overdue', 'lost', 'damaged')
  ),
  late_reminder_sent_at TIMESTAMPTZ,
  checked_out_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  returned_to UUID REFERENCES public.users(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.equipment_inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  unit_id UUID REFERENCES public.inventory_item_units(id) ON DELETE SET NULL,
  inspector_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  inspected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  condition_before TEXT,
  condition_after TEXT NOT NULL CHECK (
    condition_after IN ('new', 'good', 'fair', 'needs_repair', 'damaged', 'retired')
  ),
  passed BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.damage_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  unit_id UUID REFERENCES public.inventory_item_units(id) ON DELETE SET NULL,
  outing_id UUID REFERENCES public.outings(id) ON DELETE SET NULL,
  borrowing_record_id UUID REFERENCES public.borrowing_records(id) ON DELETE SET NULL,
  reported_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  report_type TEXT NOT NULL DEFAULT 'damage' CHECK (report_type IN ('damage', 'lost')),
  severity TEXT NOT NULL DEFAULT 'moderate' CHECK (severity IN ('minor', 'moderate', 'major', 'total_loss')),
  description TEXT NOT NULL,
  photo_urls TEXT[] NOT NULL DEFAULT '{}',
  estimated_repair_cost NUMERIC(10, 2),
  resolution_status TEXT NOT NULL DEFAULT 'open' CHECK (
    resolution_status IN ('open', 'in_repair', 'resolved', 'written_off')
  ),
  resolved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 5. WISHLIST, PARENT PURCHASES & DONATIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.wishlist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_name TEXT NOT NULL,
  description TEXT,
  category_id UUID REFERENCES public.inventory_categories(id) ON DELETE SET NULL,
  quantity_needed INT NOT NULL DEFAULT 1 CHECK (quantity_needed > 0),
  quantity_committed INT NOT NULL DEFAULT 0 CHECK (quantity_committed >= 0),
  quantity_purchased INT NOT NULL DEFAULT 0 CHECK (quantity_purchased >= 0),
  quantity_received INT NOT NULL DEFAULT 0 CHECK (quantity_received >= 0),
  estimated_price NUMERIC(10, 2) CHECK (estimated_price >= 0),
  product_url TEXT,
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  requested_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  date_requested DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'needed' CHECK (
    status IN ('needed', 'partially_funded', 'purchased', 'received', 'cancelled')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.wishlist_commitments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wishlist_item_id UUID NOT NULL REFERENCES public.wishlist_items(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  quantity_committed INT NOT NULL DEFAULT 1 CHECK (quantity_committed > 0),
  status TEXT NOT NULL DEFAULT 'committed' CHECK (status IN ('committed', 'purchased', 'cancelled')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.purchase_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wishlist_item_id UUID REFERENCES public.wishlist_items(id) ON DELETE SET NULL,
  commitment_id UUID REFERENCES public.wishlist_commitments(id) ON DELETE SET NULL,
  submitted_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  quantity INT NOT NULL DEFAULT 1 CHECK (quantity > 0),
  purchase_amount NUMERIC(10, 2) NOT NULL CHECK (purchase_amount >= 0),
  purchase_date DATE NOT NULL,
  vendor TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'approved', 'rejected', 'converted')
  ),
  reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  converted_inventory_item_id UUID REFERENCES public.inventory_items(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.purchase_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_submission_id UUID NOT NULL REFERENCES public.purchase_submissions(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size INT NOT NULL CHECK (file_size > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.donations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  donor_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  donor_name TEXT NOT NULL,
  donor_email TEXT,
  donation_type TEXT NOT NULL DEFAULT 'monetary' CHECK (donation_type IN ('monetary', 'equipment')),
  amount NUMERIC(10, 2) CHECK (amount >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  item_description TEXT,
  donation_date DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_method TEXT,
  receipt_url TEXT,
  notes TEXT,
  recorded_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 6. GOOGLE DRIVE INTEGRATION & KNOWLEDGE BASE (RAG + PGVECTOR)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.google_drive_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  google_email TEXT NOT NULL,
  encrypted_refresh_token TEXT NOT NULL,
  scopes TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'disconnected', 'error')),
  last_sync_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, google_email)
);

CREATE TABLE IF NOT EXISTS public.google_drive_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id UUID NOT NULL REFERENCES public.google_drive_connections(id) ON DELETE CASCADE,
  drive_file_id TEXT NOT NULL,
  name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('folder', 'document', 'spreadsheet', 'file')),
  parent_drive_id TEXT,
  web_view_link TEXT,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  allowed_roles TEXT[] NOT NULL DEFAULT ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'quartermaster', 'committee_member', 'parent', 'scout'],
  drive_modified_time TIMESTAMPTZ,
  last_synced_at TIMESTAMPTZ,
  sync_status TEXT NOT NULL DEFAULT 'pending' CHECK (sync_status IN ('pending', 'synced', 'error', 'deleted')),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (connection_id, drive_file_id)
);

CREATE TABLE IF NOT EXISTS public.google_drive_sync_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id UUID NOT NULL REFERENCES public.google_drive_connections(id) ON DELETE CASCADE,
  trigger_type TEXT NOT NULL DEFAULT 'manual' CHECK (trigger_type IN ('manual', 'scheduled')),
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'partial', 'failed')),
  files_scanned INT NOT NULL DEFAULT 0,
  files_updated INT NOT NULL DEFAULT 0,
  files_deleted INT NOT NULL DEFAULT 0,
  error_message TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.knowledge_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type TEXT NOT NULL CHECK (
    source_type IN ('google_drive', 'inventory', 'outing', 'wishlist', 'borrowing', 'manual')
  ),
  external_id TEXT NOT NULL,
  drive_source_id UUID REFERENCES public.google_drive_sources(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  url TEXT,
  mime_type TEXT,
  content_hash TEXT NOT NULL,
  raw_content TEXT,
  allowed_roles TEXT[] NOT NULL DEFAULT ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'quartermaster', 'committee_member', 'parent', 'scout'],
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_indexed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (source_type, external_id)
);

CREATE TABLE IF NOT EXISTS public.knowledge_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES public.knowledge_documents(id) ON DELETE CASCADE,
  chunk_index INT NOT NULL,
  content TEXT NOT NULL,
  token_count INT NOT NULL DEFAULT 0,
  embedding vector(1536) NOT NULL,
  allowed_roles TEXT[] NOT NULL DEFAULT ARRAY['super_admin', 'troop_admin', 'scoutmaster', 'quartermaster', 'committee_member', 'parent', 'scout'],
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (document_id, chunk_index)
);

CREATE TABLE IF NOT EXISTS public.chatbot_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assistant_name TEXT NOT NULL DEFAULT 'TroopHub Assistant',
  system_instructions TEXT NOT NULL DEFAULT 'You are TroopHub Assistant, a helpful Scouting troop assistant. Answer questions accurately using only the provided troop knowledge base and live troop records. Always cite your sources. If the information is not available, state clearly that you do not have that information.',
  answer_style TEXT NOT NULL DEFAULT 'concise' CHECK (answer_style IN ('concise', 'detailed', 'friendly')),
  enabled_sources TEXT[] NOT NULL DEFAULT ARRAY['google_drive', 'inventory', 'outing', 'wishlist', 'borrowing'],
  allowed_topics TEXT[] NOT NULL DEFAULT ARRAY['inventory', 'outings', 'borrowing', 'wishlist', 'handbook', 'meetings', 'policies'],
  faqs JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.chat_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'New Conversation',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.chat_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  citations JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 7. WHATSAPP BUSINESS CLOUD API INTEGRATION
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.whatsapp_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  waba_id TEXT NOT NULL UNIQUE,
  phone_number_id TEXT NOT NULL,
  display_phone_number TEXT,
  business_name TEXT,
  status TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'disconnected', 'error')),
  webhook_verified_at TIMESTAMPTZ,
  summary_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  summary_frequency TEXT NOT NULL DEFAULT 'daily' CHECK (summary_frequency IN ('daily', 'weekly')),
  summary_time TEXT NOT NULL DEFAULT '19:00',
  summary_timezone TEXT NOT NULL DEFAULT 'America/Los_Angeles',
  summary_recipient TEXT,
  summary_format TEXT NOT NULL DEFAULT 'structured' CHECK (summary_format IN ('concise', 'structured', 'detailed')),
  last_summary_sent_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id UUID REFERENCES public.whatsapp_connections(id) ON DELETE SET NULL,
  wa_message_id TEXT NOT NULL UNIQUE,
  direction TEXT NOT NULL DEFAULT 'inbound' CHECK (direction IN ('inbound', 'outbound')),
  sender_phone TEXT NOT NULL,
  sender_name TEXT,
  recipient_phone TEXT,
  conversation_id TEXT,
  message_type TEXT NOT NULL DEFAULT 'text',
  body TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'received' CHECK (
    delivery_status IN ('received', 'sent', 'delivered', 'read', 'failed')
  ),
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  message_timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id UUID REFERENCES public.whatsapp_connections(id) ON DELETE SET NULL,
  summary_type TEXT NOT NULL CHECK (summary_type IN ('daily', 'weekly')),
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('on_demand', 'scheduled')),
  period_start TIMESTAMPTZ NOT NULL,
  period_end TIMESTAMPTZ NOT NULL,
  message_count INT NOT NULL DEFAULT 0,
  summary_text TEXT NOT NULL,
  highlights JSONB NOT NULL DEFAULT '{}'::jsonb,
  delivery_status TEXT NOT NULL DEFAULT 'generated' CHECK (
    delivery_status IN ('generated', 'sent', 'failed')
  ),
  recipient_phone TEXT,
  delivery_error TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 8. SCHEDULED JOBS, NOTIFICATIONS & AUDIT LOGS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.scheduled_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_name TEXT NOT NULL UNIQUE,
  job_type TEXT NOT NULL CHECK (job_type IN ('overdue_reminders', 'google_drive_sync', 'whatsapp_summary')),
  schedule_cron TEXT NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  last_run_at TIMESTAMPTZ,
  last_status TEXT CHECK (last_status IN ('success', 'partial', 'failed')),
  last_result JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link TEXT,
  channel TEXT NOT NULL DEFAULT 'in_app' CHECK (channel IN ('in_app', 'email', 'whatsapp')),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  old_values JSONB,
  new_values JSONB,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 9. INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_users_status ON public.users(status);
CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_inventory_items_category ON public.inventory_items(category_id);
CREATE INDEX IF NOT EXISTS idx_inventory_items_condition ON public.inventory_items(condition);
CREATE INDEX IF NOT EXISTS idx_inventory_units_item_status ON public.inventory_item_units(item_id, status);
CREATE INDEX IF NOT EXISTS idx_inventory_tx_item ON public.inventory_transactions(item_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_outings_dates ON public.outings(start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_outing_inv_outing ON public.outing_inventory(outing_id);
CREATE INDEX IF NOT EXISTS idx_outing_inv_item ON public.outing_inventory(item_id);
CREATE INDEX IF NOT EXISTS idx_borrow_req_status ON public.borrowing_requests(status);
CREATE INDEX IF NOT EXISTS idx_borrow_rec_status ON public.borrowing_records(status, expected_return_date);
CREATE INDEX IF NOT EXISTS idx_borrow_rec_item ON public.borrowing_records(item_id);
CREATE INDEX IF NOT EXISTS idx_wishlist_status ON public.wishlist_items(status, priority);
CREATE INDEX IF NOT EXISTS idx_purchase_sub_status ON public.purchase_submissions(status);
CREATE INDEX IF NOT EXISTS idx_knowledge_docs_source ON public.knowledge_documents(source_type, external_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_doc ON public.knowledge_chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_embedding ON public.knowledge_chunks
  USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON public.chat_messages(session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_wa_messages_ts ON public.whatsapp_messages(message_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);
