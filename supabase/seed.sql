-- =============================================================================
-- TroopHub Seed Data
-- =============================================================================

-- 1. Roles
INSERT INTO public.roles (name, display_name, description, hierarchy_level) VALUES
  ('super_admin', 'Super Admin', 'Full system access, role management, integrations, and security settings', 100),
  ('troop_admin', 'Troop Admin', 'Manage troop users, inventory, outings, wishlist, Drive, WhatsApp, and reports', 90),
  ('scoutmaster', 'Scoutmaster', 'Manage outings, approve borrowing, view reports, and oversee troop operations', 80),
  ('quartermaster', 'Quartermaster', 'Full inventory, outing equipment checkout/return, borrowing, and wishlist fulfillment', 70),
  ('committee_member', 'Committee Member', 'View reports, manage donations, outings, and troop knowledge', 60),
  ('parent', 'Parent', 'View troop info, request equipment borrowing, commit to wishlist purchases, upload receipts', 30),
  ('scout', 'Scout', 'View outings, checklists, available equipment, and use TroopHub Assistant', 20)
ON CONFLICT (name) DO NOTHING;

-- 2. Permissions
INSERT INTO public.permissions (code, module, description) VALUES
  ('admin.users.manage', 'administration', 'Invite, approve, suspend, and assign roles to users'),
  ('admin.audit.view', 'administration', 'View system audit logs'),
  ('admin.chatbot.manage', 'administration', 'Customize TroopHub Assistant settings'),
  ('inventory.view', 'inventory', 'View troop inventory and categories'),
  ('inventory.manage', 'inventory', 'Create, edit, retire inventory items and categories'),
  ('outings.view', 'outings', 'View outings and equipment checklists'),
  ('outings.manage', 'outings', 'Create outings and manage outing equipment checkout/return'),
  ('borrowing.request', 'borrowing', 'Submit equipment borrowing requests'),
  ('borrowing.manage', 'borrowing', 'Approve, reject, checkout, and return borrowed equipment'),
  ('wishlist.view', 'wishlist', 'View troop wishlist'),
  ('wishlist.manage', 'wishlist', 'Create and edit wishlist items'),
  ('wishlist.commit', 'wishlist', 'Commit to purchasing wishlist items and upload receipts'),
  ('purchases.review', 'purchases', 'Approve/reject parent purchases and convert to inventory'),
  ('donations.manage', 'donations', 'Record and view monetary and equipment donations'),
  ('gdrive.manage', 'google_drive', 'Connect Google Drive and configure folder sync'),
  ('whatsapp.manage', 'whatsapp', 'Configure WhatsApp Business integration and AI summaries'),
  ('whatsapp.view', 'whatsapp', 'View WhatsApp summaries'),
  ('reports.view', 'reports', 'View and export troop reports'),
  ('assistant.chat', 'assistant', 'Use TroopHub Assistant AI chatbot')
ON CONFLICT (code) DO NOTHING;

-- Map permissions to roles
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.name IN ('super_admin', 'troop_admin')
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'inventory.view', 'inventory.manage', 'outings.view', 'outings.manage',
  'borrowing.request', 'borrowing.manage', 'wishlist.view', 'wishlist.manage',
  'wishlist.commit', 'reports.view', 'whatsapp.view', 'whatsapp.manage', 'assistant.chat'
)
WHERE r.name = 'scoutmaster'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'inventory.view', 'inventory.manage', 'outings.view', 'outings.manage',
  'borrowing.request', 'borrowing.manage', 'wishlist.view', 'wishlist.manage',
  'purchases.review', 'reports.view', 'assistant.chat'
)
WHERE r.name = 'quartermaster'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'inventory.view', 'outings.view', 'outings.manage', 'wishlist.view', 'wishlist.manage',
  'wishlist.commit', 'purchases.review', 'donations.manage', 'reports.view', 'whatsapp.view', 'assistant.chat'
)
WHERE r.name = 'committee_member'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'inventory.view', 'outings.view', 'borrowing.request', 'wishlist.view',
  'wishlist.commit', 'whatsapp.view', 'assistant.chat'
)
WHERE r.name = 'parent'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'inventory.view', 'outings.view', 'borrowing.request', 'wishlist.view', 'assistant.chat'
)
WHERE r.name = 'scout'
ON CONFLICT DO NOTHING;

-- 3. Inventory Categories & Subcategories
WITH parent_cats AS (
  INSERT INTO public.inventory_categories (name, slug, description, sort_order) VALUES
    ('Camping equipment', 'camping-equipment', 'Tents, sleeping gear, tarps, and camp lighting', 1),
    ('Cooking equipment', 'cooking-equipment', 'Stoves, fuel, cookware, water filters, and coolers', 2),
    ('Patrol equipment', 'patrol-equipment', 'Patrol boxes, dining flies, dishwashing, and food storage', 3),
    ('Hiking and backpacking', 'hiking-and-backpacking', 'Backpacks, poles, compasses, and first-aid kits', 4),
    ('Troop equipment', 'troop-equipment', 'Flags, ropes, tools, safety gear, and storage bins', 5)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
  RETURNING id, slug
)
INSERT INTO public.inventory_categories (name, slug, parent_id, sort_order)
SELECT sub.name, sub.slug, p.id, sub.ord
FROM (VALUES
  ('camping-equipment', 'Tents', 'tents', 1),
  ('camping-equipment', 'Tent footprints', 'tent-footprints', 2),
  ('camping-equipment', 'Sleeping bags', 'sleeping-bags', 3),
  ('camping-equipment', 'Sleeping pads', 'sleeping-pads', 4),
  ('camping-equipment', 'Tarps', 'tarps', 5),
  ('camping-equipment', 'Camping chairs', 'camping-chairs', 6),
  ('camping-equipment', 'Lanterns', 'lanterns', 7),
  ('camping-equipment', 'Headlamps', 'headlamps', 8),
  ('cooking-equipment', 'Backpacking stoves', 'backpacking-stoves', 1),
  ('cooking-equipment', 'Propane stoves', 'propane-stoves', 2),
  ('cooking-equipment', 'Jetboils', 'jetboils', 3),
  ('cooking-equipment', 'Fuel canisters', 'fuel-canisters', 4),
  ('cooking-equipment', 'Cooking pots', 'cooking-pots', 5),
  ('cooking-equipment', 'Pans', 'pans', 6),
  ('cooking-equipment', 'Utensils', 'utensils', 7),
  ('cooking-equipment', 'Water filters', 'water-filters', 8),
  ('cooking-equipment', 'Water containers', 'water-containers', 9),
  ('cooking-equipment', 'Coolers', 'coolers', 10),
  ('patrol-equipment', 'Patrol boxes', 'patrol-boxes', 1),
  ('patrol-equipment', 'Cooking kits', 'cooking-kits', 2),
  ('patrol-equipment', 'Dining flies', 'dining-flies', 3),
  ('patrol-equipment', 'Dishwashing equipment', 'dishwashing-equipment', 4),
  ('patrol-equipment', 'Food storage containers', 'food-storage-containers', 5),
  ('hiking-and-backpacking', 'Backpacks', 'backpacks', 1),
  ('hiking-and-backpacking', 'Trekking poles', 'trekking-poles', 2),
  ('hiking-and-backpacking', 'Compasses', 'compasses', 3),
  ('hiking-and-backpacking', 'First-aid kits', 'first-aid-kits', 4),
  ('hiking-and-backpacking', 'Water purification equipment', 'water-purification-equipment', 5),
  ('troop-equipment', 'Flags', 'flags', 1),
  ('troop-equipment', 'Flagpoles', 'flagpoles', 2),
  ('troop-equipment', 'Paracord', 'paracord', 3),
  ('troop-equipment', 'Ropes', 'ropes', 4),
  ('troop-equipment', 'Tools', 'tools', 5),
  ('troop-equipment', 'Safety equipment', 'safety-equipment', 6),
  ('troop-equipment', 'Storage bins', 'storage-bins', 7)
) AS sub(parent_slug, name, slug, ord)
JOIN parent_cats p ON p.slug = sub.parent_slug
ON CONFLICT (slug) DO NOTHING;

-- 4. Default Chatbot Config
INSERT INTO public.chatbot_config (assistant_name, answer_style)
SELECT 'TroopHub Assistant', 'concise'
WHERE NOT EXISTS (SELECT 1 FROM public.chatbot_config);

-- 5. Default Scheduled Jobs
INSERT INTO public.scheduled_jobs (job_name, job_type, schedule_cron, is_enabled) VALUES
  ('Daily Overdue Equipment Reminders', 'overdue_reminders', '0 14 * * *', TRUE),
  ('Google Drive Knowledge Sync', 'google_drive_sync', '0 */6 * * *', TRUE),
  ('WhatsApp AI Summary Dispatch', 'whatsapp_summary', '0 * * * *', TRUE)
ON CONFLICT (job_name) DO NOTHING;

-- 6. Sample Inventory Items (for immediate demo & testing)
DO $$
DECLARE
  v_tent_cat UUID;
  v_stove_cat UUID;
  v_fuel_cat UUID;
  v_filter_cat UUID;
  v_flag_cat UUID;
  v_patrol_cat UUID;
  v_tent_item_id UUID;
BEGIN
  SELECT id INTO v_tent_cat FROM public.inventory_categories WHERE slug = 'tents';
  SELECT id INTO v_stove_cat FROM public.inventory_categories WHERE slug = 'backpacking-stoves';
  SELECT id INTO v_fuel_cat FROM public.inventory_categories WHERE slug = 'fuel-canisters';
  SELECT id INTO v_filter_cat FROM public.inventory_categories WHERE slug = 'water-filters';
  SELECT id INTO v_flag_cat FROM public.inventory_categories WHERE slug = 'flags';
  SELECT id INTO v_patrol_cat FROM public.inventory_categories WHERE slug = 'patrol-boxes';

  IF NOT EXISTS (SELECT 1 FROM public.inventory_items WHERE name = 'REI Co-op Half Dome 2+ Tent') THEN
    INSERT INTO public.inventory_items (
      name, description, category_id, brand, model, tracking_mode,
      quantity_owned, available_quantity, condition, storage_location, owner_type
    ) VALUES (
      'REI Co-op Half Dome 2+ Tent',
      '2-person 3-season backpacking tent with rainfly and stakes',
      v_tent_cat, 'REI Co-op', 'Half Dome 2+', 'individual',
      7, 7, 'good', 'Quartermaster Shed - Rack A', 'troop'
    ) RETURNING id INTO v_tent_item_id;

    INSERT INTO public.inventory_item_units (item_id, unit_label, serial_number, condition, status, storage_location)
    SELECT v_tent_item_id, 'Tent #' || i, 'HD2P-00' || i, 'good', 'available', 'Rack A'
    FROM generate_series(1, 7) AS i;
  END IF;

  INSERT INTO public.inventory_items (
    name, description, category_id, brand, model, tracking_mode,
    quantity_owned, available_quantity, condition, storage_location, owner_type
  )
  SELECT * FROM (VALUES
    ('MSR PocketRocket 2 Stove', 'Ultralight canister backpacking stove', v_stove_cat, 'MSR', 'PocketRocket 2', 'quantity', 5, 5, 'good', 'Quartermaster Shed - Bin C2', 'troop'),
    ('Isobutane Fuel Canister 230g', 'Standard threaded backpacking fuel canister', v_fuel_cat, 'MSR', 'IsoPro 227g', 'quantity', 14, 14, 'new', 'Flammables Locker', 'troop'),
    ('Sawyer Squeeze Water Filter', 'Hollow-fiber backpacking water filtration system', v_filter_cat, 'Sawyer', 'SP129', 'quantity', 4, 4, 'good', 'Quartermaster Shed - Bin C4', 'troop'),
    ('Troop Flag & Ceremonial Pole Kit', 'US Flag, Troop Flag, stands, and carrying case', v_flag_cat, 'BSA Supply', 'Ceremonial Kit', 'quantity', 1, 1, 'good', 'Meeting Room Closet', 'troop'),
    ('Aluminum Patrol Chuck Box', 'Complete patrol kitchen box with utensils and cutting boards', v_patrol_cat, 'Custom Troop Build', 'Mk II', 'quantity', 3, 3, 'good', 'Trailer Bay 1', 'troop')
  ) AS v(name, description, category_id, brand, model, tracking_mode, quantity_owned, available_quantity, condition, storage_location, owner_type)
  WHERE NOT EXISTS (SELECT 1 FROM public.inventory_items i WHERE i.name = v.name);
END $$;

-- 7. Sample Wishlist Items
INSERT INTO public.wishlist_items (item_name, description, quantity_needed, estimated_price, priority, status)
SELECT * FROM (VALUES
  ('Jetboil Flash Cooking System', 'Fast boil stove system for high-altitude campouts', 2, 129.95, 'high', 'needed'),
  ('First Aid Kit - Wilderness Group Size', 'Adventure Medical Kits Mountain Series', 3, 64.99, 'urgent', 'needed'),
  ('10x12 Heavy Duty Dining Fly Tarp', 'Waterproof patrol dining shelter tarp', 2, 79.00, 'medium', 'needed')
) AS w(item_name, description, quantity_needed, estimated_price, priority, status)
WHERE NOT EXISTS (SELECT 1 FROM public.wishlist_items wi WHERE wi.item_name = w.item_name);
