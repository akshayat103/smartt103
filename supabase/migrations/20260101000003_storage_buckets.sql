-- =============================================================================
-- TroopHub Supabase Storage Buckets & Policies
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('inventory-photos', 'inventory-photos', FALSE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('receipts', 'receipts', FALSE, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('outing-attachments', 'outing-attachments', FALSE, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/plain'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "auth_read_storage" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id IN ('inventory-photos', 'receipts', 'outing-attachments') AND public.is_active_user());

CREATE POLICY "auth_upload_storage" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('inventory-photos', 'receipts', 'outing-attachments') AND public.is_active_user());

CREATE POLICY "admin_delete_storage" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id IN ('inventory-photos', 'receipts', 'outing-attachments')
    AND public.has_any_role(ARRAY['super_admin', 'troop_admin', 'quartermaster'])
  );
