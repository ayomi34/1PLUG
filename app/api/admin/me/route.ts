// GET /api/admin/me — is the logged-in user an admin? (drives the
// "Admin Panel" row visibility in the dashboard Profile tab)
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/supabase";
import { isAdminEmail } from "@/lib/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ isAdmin: false });
  return NextResponse.json({ isAdmin: isAdminEmail(user.email), email: user.email || null });
}
