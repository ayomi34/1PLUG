import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/supabase";
import { deleteCredential, listCredentials } from "@/lib/webauthn";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** List (GET) or revoke (DELETE ?id=) the caller's biometric devices. */
export async function GET(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user)
    return NextResponse.json({ error: "You must be logged in" }, { status: 401 });
  try {
    const rows = await listCredentials(user.id);
    return NextResponse.json({
      credentials: rows.map((r) => ({
        id: r.id,
        label: r.label || "Biometric device",
        createdAt: r.created_at,
        lastUsedAt: r.last_used_at,
        transports: r.transports ? r.transports.split(",") : [],
      })),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Could not load biometric devices." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user)
    return NextResponse.json({ error: "You must be logged in" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "Missing device id." }, { status: 400 });
  const ok = await deleteCredential(id, user.id);
  if (!ok) return NextResponse.json({ error: "Device not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
