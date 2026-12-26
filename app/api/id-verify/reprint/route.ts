// POST /api/id-verify/reprint — look up a completed NIN slip purchase so
// the customer can re-download / reprint it later.
// Body: { reference, idNumber? }
// Access: either the logged-in owner of the purchase, or anyone presenting
// the reference PLUS the NIN used at purchase (verified against a stored
// sha256 hash — the NIN itself is never stored). Returns a fresh signed
// download URL for the archived PDF when available, else the provider's
// official slip URL, else the verified record for client-side printing.
import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { supabaseAdmin, getUserFromRequest } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NOT_FOUND = "No completed slip found with those details. Please check your reference and NIN and try again.";

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const reference = String(body.reference || "").trim().toUpperCase();
  if (!/^PLUG-NINSLIP-[A-Z0-9]+-[A-Z0-9]+$/.test(reference)) {
    return NextResponse.json({ error: "Enter the reference number from your purchase (it starts with PLUG-NINSLIP-)." }, { status: 400 });
  }

  const admin = supabaseAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Slip lookups are unavailable right now. Please try again later." }, { status: 503 });
  }

  try {
    const { data: tx, error } = await admin
      .from("wallet_transactions")
      .select("reference, user_id, amount, created_at, recipient, provider_response")
      .eq("reference", reference)
      .eq("category", "nin-slip")
      .eq("status", "completed")
      .maybeSingle();
    if (error || !tx) {
      return NextResponse.json({ error: NOT_FOUND }, { status: 404 });
    }

    const pr: any = tx.provider_response || {};
    let user: any = null;
    try { user = await getUserFromRequest(req); } catch { user = null; }
    const isOwner = !!user && tx.user_id === user.id;

    if (!isOwner) {
      const idNumber = String(body.idNumber || "").replace(/\D/g, "");
      if (!/^\d{11}$/.test(idNumber)) {
        return NextResponse.json({ error: "Enter the 11-digit NIN used for the purchase." }, { status: 400 });
      }
      let ok = false;
      if (typeof pr.lookupHash === "string" && pr.lookupHash) {
        const h = createHash("sha256").update(`${reference}:${idNumber}`).digest("hex");
        const a = Buffer.from(h);
        const b = Buffer.from(pr.lookupHash);
        ok = a.length === b.length && timingSafeEqual(a, b);
      } else {
        // Legacy purchases (before lookup hashing): fall back to last-4 match.
        const last4 = String(tx.recipient || "").replace(/\D/g, "").slice(-4);
        ok = !!last4 && idNumber.slice(-4) === last4;
      }
      if (!ok) {
        return NextResponse.json({ error: NOT_FOUND }, { status: 404 });
      }
    }

    let downloadUrl: string | null = null;
    if (pr.slipPath) {
      const { data } = await admin.storage.from("nin-slips").createSignedUrl(pr.slipPath, 3600);
      downloadUrl = data?.signedUrl || null;
    }

    return NextResponse.json({
      ok: true,
      reference: tx.reference,
      amount: Number(tx.amount || 0),
      createdAt: tx.created_at,
      slipType: pr.slipType || null,
      slipLabel: pr.slipLabel || null,
      provider: pr.provider || null,
      fileName: pr.pdfFileName || `${reference}.pdf`,
      downloadUrl,
      slipUrl: pr.slipUrl || null,
      record: pr.record || null,
    });
  } catch (e) {
    console.error("[nin-slip reprint] failed:", e);
    return NextResponse.json({ error: "Could not load your slip right now. Please try again." }, { status: 500 });
  }
}
