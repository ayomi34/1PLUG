// POST /api/admin/banners — upload a home-page banner image to the
// `banners` Supabase Storage bucket and return its public URL.
// Admin-only (IP gate inside requireAdmin), JPEG/PNG/WEBP, max 3 MB.
import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { writeAudit } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 3 * 1024 * 1024;
const TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  if (auth.role !== "super_admin" && auth.role !== "admin") {
    return NextResponse.json({ error: "Only admins can upload banners." }, { status: 403 });
  }

  let file: File | null = null;
  try {
    const form = await req.formData();
    const f = form.get("file");
    if (f instanceof File) file = f;
  } catch { /* fall through */ }
  if (!file) return NextResponse.json({ error: "No image file was provided." }, { status: 400 });

  const ext = TYPES[file.type];
  if (!ext) return NextResponse.json({ error: "Please upload a JPG, PNG or WEBP image." }, { status: 400 });
  if (file.size === 0) return NextResponse.json({ error: "That file is empty." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "Image is too large — please keep it under 3 MB." }, { status: 400 });

  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Storage is not configured." }, { status: 503 });

  const path = `home/${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
  const buf = Buffer.from(await file.arrayBuffer());
  const { error } = await admin.storage.from("banners").upload(path, buf, {
    contentType: file.type,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) {
    return NextResponse.json({ error: `Upload failed: ${error.message}` }, { status: 502 });
  }

  const { data } = admin.storage.from("banners").getPublicUrl(path);
  await writeAudit(auth.email, auth.role, "banners.upload", path, { size: file.size });
  return NextResponse.json({ ok: true, url: data.publicUrl, path });
}
