import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateUploadFile } from "@/lib/validation";

const ALLOWED_BUCKETS = new Set([
  "inventory-photos",
  "receipts",
  "outing-attachments",
]);

export async function GET(request: Request) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const bucket = searchParams.get("bucket") || "";
  const path = searchParams.get("path") || "";

  if (!ALLOWED_BUCKETS.has(bucket) || !path) {
    return NextResponse.json({ error: "Invalid bucket or path" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin.storage
    .from(bucket)
    .createSignedUrl(path, 3600);

  if (error || !data?.signedUrl) {
    return NextResponse.json(
      { error: error?.message ?? "File not found" },
      { status: 404 }
    );
  }

  return NextResponse.redirect(data.signedUrl);
}

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const formData = await request.formData();
  const file = formData.get("file") as File | null;
  const bucket = String(formData.get("bucket") || "receipts");

  if (!ALLOWED_BUCKETS.has(bucket)) {
    return NextResponse.json({ error: "Invalid storage bucket" }, { status: 400 });
  }

  if (!file) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }

  const check = validateUploadFile({
    type: file.type,
    size: file.size,
    name: file.name,
  });

  if (!check.valid) {
    return NextResponse.json({ error: check.error }, { status: 400 });
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const storagePath = `${auth.ctx.user.id}/${Date.now()}-${safeName}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const admin = createAdminClient();
  const { error } = await admin.storage
    .from(bucket)
    .upload(storagePath, buffer, {
      contentType: file.type,
      upsert: false,
    });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(
    {
      bucket,
      storage_path: storagePath,
      file_name: file.name,
      mime_type: file.type,
      file_size: file.size,
    },
    { status: 201 }
  );
}
