// GET /api/admin/me — is the logged-in user an admin, and with what role?
// (drives the "Admin Panel" row visibility + panel permission hints)
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/supabase";
import { resolveAdmin } from "@/lib/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ isAdmin: false });
  const acct = await resolveAdmin(user.email);
  return NextResponse.json({
    isAdmin: !!acct,
    email: user.email || null,
    role: acct?.role ?? null,
  });
}
