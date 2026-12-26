"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CATEGORIES, CABLE_PROVIDERS, DISCOS, EXAMS, NETWORKS, NIGERIAN_BANKS,
  detectNetwork, networkById,
  type Category, type Plan,
} from "@/lib/catalog";
import { formatNgn, SITE_NAME, DEFAULT_HOME_BANNERS, type HomeBanner } from "@/lib/site";
import { NIN_SLIP_OPTIONS, type NinSlipType } from "@/lib/id-slip";
import NinSlipPreview from "@/components/NinSlipPreview";
import { supabaseBrowser } from "@/lib/supabase";
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import type { WalletTx } from "@/lib/types";
import {
  IconSmartphone, IconSignal, IconBolt, IconTv, IconCap, IconWallet, IconList, IconGrid,
  IconHome, IconUser, IconCopy, IconCheckCircle, IconArrowLeft, IconChevronRight,
  IconPlusCircle, IconSearch, IconEye, IconEyeOff, IconBell, IconHeadset, IconScanQr, IconShield, IconSend, IconLock, IconKey, IconBank, IconChat, IconHelp, IconFileText, IconCode, IconLogout, IconRefresh, IconReceipt, IconGift, IconCheck, IconChevronLeft, IconChevronDown, IconContact, IconX, IconFilter, IconFingerprint, IconMoreVertical,
} from "@/components/icons";
import { VerificationBadge, badgeLevelFor, effectiveVerificationStatus } from "@/components/VerificationBadge";
import { DashboardSkeleton, LoadingRow, PlanSkeleton, Spinner } from "@/components/Loading";
import ErrorPopup from "@/components/ErrorPopup";

interface Health { vtpassLive: boolean; paystackLive: boolean; supabaseConfigured: boolean; }
type View = "home" | "buy" | "wallet" | "history" | "more" | "services" | "betting" | "notifications";
type ProfSheet = "details" | "kyc" | "password" | "pin" | "payout" | "support" | "api" | "idverify" | "biometric";

const BET_PLATFORMS = [
  { id: "bet9ja", label: "Bet9ja", logo: "/betting/bet9ja.png" },
  { id: "sportybet", label: "SportyBet", logo: "/betting/sportybet.png" },
  { id: "betking", label: "BetKing", logo: "/betting/betking.png" },
  { id: "1xbet", label: "1xBet", logo: "/betting/1xbet.png" },
  { id: "merrybet", label: "MerryBet", logo: "/betting/merrybet.png" },
  { id: "naijabet", label: "NaijaBet", logo: "/betting/naijabet.png" },
  { id: "betway", label: "BetWay", logo: "/betting/betway.png" },
  { id: "livescorebet", label: "LiveScoreBet", logo: "/betting/livescorebet.png" },
  { id: "bangbet", label: "BangBet", logo: "/betting/bangbet.png" },
];

interface KycRecord {
  legal_name: string; dob: string; id_type: string; id_number?: string;
  id_last4: string; status: "pending" | "verified" | "rejected";
  review_note?: string | null; created_at: string; updated_at?: string;
}
interface PayoutAccountRec {
  id: string; bank_code: string; bank_name: string; account_number: string;
  account_name: string; is_default: boolean; created_at: string;
}
interface ApiKeyRec {
  id: string; name: string; prefix: string; scopes: string[];
  lastUsedAt: string | null; expiresAt: string | null; revokedAt: string | null; createdAt: string;
}
interface SupportTicketRec {
  id: string; category: string; subject: string; message: string;
  status: string; admin_reply?: string | null; created_at: string;
}

const newRef = (cat: string) =>
  `PLUG-${cat.toUpperCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

const CAT_COLOR: Record<string, string> = {
  airtime: "#a183e0", data: "#2f9df4", cable: "#ff5c7a",
  electricity: "#ffa902", exam: "#12b981", wallet: "#14b8a6", payme: "#0e9f6e", betting: "#db2777",
};
type PlanTab = "hot" | "sme" | "night" | "daily" | "weekly" | "monthly";
const PLAN_TABS: { id: PlanTab; label: string }[] = [
  { id: "hot", label: "HOT" },
  { id: "sme", label: "SME" },
  { id: "night", label: "Extra Night" },
  { id: "daily", label: "Daily" },
  { id: "weekly", label: "Weekly" },
  { id: "monthly", label: "Monthly" },
];
const catIcon = (cat: string, size = 19) => {
  switch (cat) {
    case "airtime": return <IconSmartphone size={size} />;
    case "data": return <IconSignal size={size} />;
    case "cable": return <IconTv size={size} />;
    case "electricity": return <IconBolt size={size} />;
    case "exam": return <IconCap size={size} />;
    case "payme": return <IconScanQr size={size} />;
    case "betting": return <IconGift size={size} />;
    default: return <IconWallet size={size} />;
  }
};
function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-NG", { day: "numeric", month: "short" });
}
function planSize(name: string): { value: string; unit: string } {
  const m = name.match(/([\d.]+)\s*(GB|MB)/i);
  if (!m) return { value: "Data", unit: "" };
  return { value: m[1], unit: m[2].toUpperCase() };
}
function planValidity(name: string): string {
  const low = name.toLowerCase();
  const months = low.match(/(\d+)\s*-?\s*months?/);
  if (months) return months[1] === "1" ? "1 Month" : `${months[1]} Months`;
  if (low.includes("monthly")) return "30 Days";
  const days = low.match(/(\d+)\s*days?/);
  if (days) return days[1] === "1" ? "1 Day" : `${days[1]} Days`;
  const hrs = low.match(/(\d+)\s*(?:hrs?|hours?)/);
  if (hrs) {
    const h = Number(hrs[1]);
    if (h >= 24) { const d = Math.round(h / 24); return d === 1 ? "1 Day" : `${d} Days`; }
    return h === 1 ? "1 Hour" : `${h} Hours`;
  }
  return "";
}
function isSmePlan(plan: { name: string; code: string }): boolean {
  return /sme/i.test(`${plan.name} ${plan.code}`);
}
function planBucket(plan: { name: string; code: string }): PlanTab | null {
  const low = `${plan.name} ${plan.code}`.toLowerCase();
  if (low.includes("night")) return "night";
  const months = low.match(/(\d+)\s*-?\s*months?/);
  if (months) return "monthly";
  if (low.includes("monthly")) return "monthly";
  let days: number | null = null;
  const d = low.match(/(\d+)\s*-?\s*days?/);
  if (d) days = Number(d[1]);
  else {
    const h = low.match(/(\d+)\s*(?:hrs?|hours?)/);
    if (h) days = Number(h[1]) / 24;
  }
  if (days === null) return null;
  if (days <= 1) return "daily";
  if (days >= 6 && days <= 8) return "weekly";
  if (days >= 28) return "monthly";
  return null;
}

export default function DashboardPage() {
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>("home");
  const [userId, setUserId] = useState("");
  const [userName, setUserName] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [userAvatar, setUserAvatar] = useState("");
  const [siteInfo, setSiteInfo] = useState<any>(null);
  useEffect(() => {
    fetch("/api/public/site").then((r) => r.json()).then(setSiteInfo).catch(() => {});
  }, []);
  const tileVisible = (id: string) => {
    const s = siteInfo?.services;
    if (!s) return true;
    if (s.enabled === false) return false;
    if (id === "nin-slip") return s.id_slip?.enabled !== false;
    return s[id]?.enabled !== false;
  };
  const [health, setHealth] = useState<Health>({ vtpassLive: false, paystackLive: false, supabaseConfigured: false });

  const [balance, setBalance] = useState(0);
  const [showBalance, setShowBalance] = useState(true);
  const [notifFilter, setNotifFilter] = useState<"all" | "services" | "activities">("all");
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [headMenuOpen, setHeadMenuOpen] = useState(false);
  const [showRecentTx, setShowRecentTx] = useState(true);
  const [homeSlide, setHomeSlide] = useState(0);
  const [homeSlidePaused, setHomeSlidePaused] = useState(false);
  useEffect(() => {
    if (!userId) return;
    try { setShowRecentTx(localStorage.getItem(`1plug-recent-tx:${userId}`) !== "off"); } catch { /* ignore */ }
  }, [userId]);
  // Android status bar mocks the header/section colour: solid white for the
  // dashboard header (Home and other views), grey on the notifications page.
  useEffect(() => {
    const color = view === "notifications" ? "#f6f7f6" : "#ffffff";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
  }, [view]);
  useEffect(() => {
    if (view !== "home") setHomeSlidePaused(false);
  }, [view]);
  useEffect(() => {
    if (view !== "home" || homeSlidePaused) return;
    const raw = siteInfo?.homeBanners;
    const n = Array.isArray(raw) && raw.length ? raw.length : DEFAULT_HOME_BANNERS.length;
    if (n <= 1) return;
    const id = window.setInterval(() => setHomeSlide((s) => (s + 1) % n), 4500);
    return () => window.clearInterval(id);
  }, [view, homeSlidePaused, siteInfo]);
  useEffect(() => () => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#0a3d2c");
  }, []);
  const [txs, setTxs] = useState<WalletTx[]>([]);
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyStatus, setHistoryStatus] = useState<"all" | WalletTx["status"]>("all");
  const [historyMenuOpen, setHistoryMenuOpen] = useState(false);
  const [tab, setTab] = useState<Category>("airtime");

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [balancePopup, setBalancePopup] = useState<{ message: string; ts: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [plansLoading, setPlansLoading] = useState(false);
  const plansInFlight = useRef(0);
  const [receipt, setReceipt] = useState<WalletTx | null>(null);
  // QR scanner (header scan button): live camera via BarcodeDetector with
  // image-upload + paste fallbacks; results route to copy/link/airtime.
  const [showScan, setShowScan] = useState(false);
  const [scanMode, setScanMode] = useState<"scan" | "mine">("scan");
  const [scanNonce, setScanNonce] = useState(0);
  const [scanText, setScanText] = useState("");
  const [scanResult, setScanResult] = useState("");
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanLive, setScanLive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scanStreamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const stopScan = useCallback(() => {
    if (scanTimerRef.current) { window.clearInterval(scanTimerRef.current); scanTimerRef.current = null; }
    scanStreamRef.current?.getTracks().forEach((t) => t.stop());
    scanStreamRef.current = null;
    setScanLive(false);
  }, []);
  const handleScanValue = useCallback((raw: string) => {
    const text = raw.trim();
    if (!text) return;
    setScanResult(text);
    stopScan();
  }, [stopScan]);
  useEffect(() => {
    if (!showScan || scanMode !== "scan") return;
    let cancelled = false;
    (async () => {
      const BD = (window as any).BarcodeDetector;
      if (!BD || !navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) setScanError("Live camera scanning isn't supported in this browser — upload a QR image or paste the code below.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        scanStreamRef.current = stream;
        const video = videoRef.current;
        if (video) { video.srcObject = stream; await video.play().catch(() => {}); }
        const detector = new BD({ formats: ["qr_code"] });
        setScanLive(true);
        scanTimerRef.current = window.setInterval(async () => {
          const v = videoRef.current;
          if (!v || v.readyState < 2) return;
          try {
            const codes = await detector.detect(v);
            if (codes?.length && codes[0].rawValue) handleScanValue(String(codes[0].rawValue));
          } catch { /* keep scanning */ }
        }, 350);
      } catch {
        if (!cancelled) setScanError("Camera unavailable — upload a QR image or paste the code below.");
      }
    })();
    return () => { cancelled = true; stopScan(); };
  }, [showScan, scanNonce, scanMode, handleScanValue, stopScan]);
  async function scanImageFile(file: File) {
    setScanError(null);
    const BD = (window as any).BarcodeDetector;
    if (!BD) { setScanError("QR image scanning isn't supported in this browser — paste the code below."); return; }
    try {
      const detector = new BD({ formats: ["qr_code"] });
      const bitmap = await createImageBitmap(file);
      const codes = await detector.detect(bitmap);
      (bitmap as any).close?.();
      if (codes?.length && codes[0].rawValue) handleScanValue(String(codes[0].rawValue));
      else setScanError("No QR code found in that image — try a clearer photo.");
    } catch {
      setScanError("Couldn't read that image — try a clearer photo.");
    }
  }
  async function openPayMeForm(code: string) {
    setPayCode(code);
    setPayeeName("");
    setPayError(null);
    setPayDone(null);
    setPayAmount("");
    setPayPin("");
    try {
      const r = await fetch(`/api/public/payee?code=${encodeURIComponent(code)}`);
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok) setPayeeName(d.name || "");
      else setPayError(d.error || "We couldn't find a OnePlug user with that code.");
    } catch {
      setPayError("Couldn't verify that code. Check your connection and try again.");
    }
  }
  async function submitPayMe() {
    const amount = Math.round(Number(payAmount) * 100) / 100;
    if (!payCode) return;
    if (!Number.isFinite(amount) || amount < 50) { setPayError("Enter an amount of ₦50 or more."); return; }
    if (!/^\d{4}$/.test(payPin)) { setPayError("Enter your 4-digit transaction PIN."); return; }
    setPayBusy(true); setPayError(null);
    try {
      const sb = supabaseBrowser();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (sb) {
        const { data: sess } = await sb.auth.getSession();
        if (sess.session?.access_token) headers.Authorization = `Bearer ${sess.session.access_token}`;
      }
      const res = await fetch("/api/payme/transfer", {
        method: "POST",
        headers,
        body: JSON.stringify({
          code: payCode,
          amount,
          pin: payPin,
          reference: `PLUG-PAYME-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || "Payment failed. Please try again.");
      setPayDone(`Sent ${formatNgn(amount)} to ${data.payee?.name || payeeName || payCode}`);
      setPayPin("");
      void refresh();
    } catch (e: any) {
      setPayError(e?.message || "Payment failed. Please try again.");
    } finally {
      setPayBusy(false);
    }
  }
  useEffect(() => {
    if (!showScan || scanMode !== "mine") return;
    const code = userId ? (userId.replace(/\D/g, "") + "00000000").slice(0, 8) : "";
    if (!code) return;
    let alive = true;
    (async () => {
      try {
        const mod: any = await import("qrcode");
        const qr = mod?.default?.toDataURL ? mod.default : mod;
        const dataUrl = await qr.toDataURL(`${window.location.origin}/pay/${code}`, {
          width: 560,
          margin: 2,
          color: { dark: "#0a3524", light: "#ffffff" },
        });
        if (alive) setMyQr(dataUrl);
      } catch {
        if (alive) setMyQr("");
      }
    })();
    return () => { alive = false; };
  }, [showScan, scanMode, userId]);

  const scanTrimmed = scanResult.trim();
  const scanUrl = /^https?:\/\//i.test(scanTrimmed) ? scanTrimmed : "";
  const scanRefCode = scanTrimmed.match(/ref=([A-Za-z0-9]{4,})/i)?.[1] || (/^\d{8}$/.test(scanTrimmed) ? scanTrimmed : "");
  const scanPhoneDigits = scanTrimmed.replace(/[\s-]/g, "");
  const scanIsPhone = /^(?:\+234|234|0)[789][01]\d{8}$/.test(scanPhoneDigits);
  const scanPayCode = scanTrimmed.match(/\/pay\/(\d{8})/i)?.[1] || scanRefCode || "";
  // PayMe: the scanner's second purpose — pay a OnePlug user by code/QR, and
  // show my own PayMe QR for others to pay me. (scanMode state is declared
  // with the other scanner state above the camera effect.)
  const [myQr, setMyQr] = useState("");
  const [payCode, setPayCode] = useState("");
  const [payeeName, setPayeeName] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payPin, setPayPin] = useState("");
  const [payBusy, setPayBusy] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [payDone, setPayDone] = useState<string | null>(null);
  const [userPhone, setUserPhone] = useState("");
  const [userUsername, setUserUsername] = useState("");
  const [userAddress, setUserAddress] = useState("");
  const [profSheet, setProfSheet] = useState<ProfSheet | null>(null);
  const [profCurrentPw, setProfCurrentPw] = useState("");
  const [profNewPw, setProfNewPw] = useState("");
  const [profConfirmPw, setProfConfirmPw] = useState("");
  const [profShowCurrent, setProfShowCurrent] = useState(false);
  const [profShowPw, setProfShowPw] = useState(false);
  const [profShowConfirm, setProfShowConfirm] = useState(false);
  const [editName, setEditName] = useState("");
  const [editUsername, setEditUsername] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [profBusy, setProfBusy] = useState(false);
  const [profError, setProfError] = useState<string | null>(null);
  const [profNotice, setProfNotice] = useState<string | null>(null);

  // KYC verification (submission + status)
  const [kycLoading, setKycLoading] = useState(false);
  const [kycBusy, setKycBusy] = useState(false);
  const [kycRecord, setKycRecord] = useState<KycRecord | null>(null);
  const [kycStatus, setKycStatus] = useState("");
  const [vfyStatus, setVfyStatus] = useState<string>("");
  const [vfyLevel, setVfyLevel] = useState<string>("");
  const [vfyVerifiedAt, setVfyVerifiedAt] = useState<string | null>(null);
  const [kycLegalName, setKycLegalName] = useState("");
  const [kycDob, setKycDob] = useState("");
  const [kycIdType, setKycIdType] = useState<"bvn" | "nin">("bvn");
  const [kycIdNumber, setKycIdNumber] = useState("");
  const [kycError, setKycError] = useState<string | null>(null);
  const [kycNotice, setKycNotice] = useState<string | null>(null);
  const [kycConsent, setKycConsent] = useState(false);
  // NIN slip purchase (ID Verify)
  // By-phone verification disabled (owner decision): the provider charges
  // its phone lookup fee even on failure, so only By-NIN is offered.
  const [ninMethod] = useState<"nin" | "pnv">("nin");
  const [ninSlip, setNinSlip] = useState<string>("regular");
  const [slipPriceMap, setSlipPriceMap] = useState<Record<string, number>>({});
  const slipPriceOf = (v: string) => slipPriceMap[v] ?? NIN_SLIP_OPTIONS.find((o) => o.value === v)?.price ?? 0;
  useEffect(() => {
    fetch("/api/id-verify/prices")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        const m: Record<string, number> = {};
        for (const x of d.slipPrices || []) m[x.value] = Number(x.sellPriceNgn);
        setSlipPriceMap(m);
      })
      .catch(() => {});
  }, []);
  const [ninIdNumber, setNinIdNumber] = useState("");
  const [ninConsent, setNinConsent] = useState(false);
  const [ninBusy, setNinBusy] = useState(false);
  const [ninError, setNinError] = useState<string | null>(null);
  const [ninResult, setNinResult] = useState<any>(null);

  // Transaction PIN
  const [pinLoading, setPinLoading] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinHas, setPinHas] = useState<boolean | null>(null);
  const [pinLocked, setPinLocked] = useState(false);
  const [pinCurrent, setPinCurrent] = useState("");
  const [pinNew, setPinNew] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinNotice, setPinNotice] = useState<string | null>(null);
  // Transaction PIN prompt (required before every purchase)
  const [pinPrompt, setPinPrompt] = useState<null | { payload: Record<string, any>; category: Category; description: string; recipient: string; serviceLabel: string; amountLabel?: string }>(null);
  const [pinMode, setPinMode] = useState<"enter" | "create" | "confirm-create">("enter");
  const [pinEntry, setPinEntry] = useState("");
  const [pinCreateFirst, setPinCreateFirst] = useState("");
  const [pinPadError, setPinPadError] = useState<string | null>(null);
  const [pinPadBusy, setPinPadBusy] = useState(false);
  const [bioCreds, setBioCreds] = useState<{ id: string; label: string; createdAt: string; lastUsedAt: string | null }[]>([]);
  const [bioLoaded, setBioLoaded] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const [webAuthnOk, setWebAuthnOk] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);
  useEffect(() => { try { setWebAuthnOk(browserSupportsWebAuthn()); } catch { setWebAuthnOk(false); } }, []);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const fn = () => setIsDesktop(mq.matches);
    fn();
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, []);
  const [pinShake, setPinShake] = useState(false);

  // Payout accounts
  const [payoutAccounts, setPayoutAccounts] = useState<PayoutAccountRec[]>([]);
  const [payoutLoading, setPayoutLoading] = useState(false);
  const [payoutBusy, setPayoutBusy] = useState(false);
  const [payoutEditId, setPayoutEditId] = useState<string | null>(null);
  const [payoutBankCode, setPayoutBankCode] = useState(NIGERIAN_BANKS[0]?.code || "044");
  const [payoutAccountNumber, setPayoutAccountNumber] = useState("");
  const [payoutAccountName, setPayoutAccountName] = useState("");
  const [payoutIsDefault, setPayoutIsDefault] = useState(false);
  const [payoutError, setPayoutError] = useState<string | null>(null);
  const [payoutNotice, setPayoutNotice] = useState<string | null>(null);

  // Support tickets
  const [supportTickets, setSupportTickets] = useState<SupportTicketRec[]>([]);
  const [supportLoading, setSupportLoading] = useState(false);
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportCategory, setSupportCategory] = useState("General");
  const [supportSubject, setSupportSubject] = useState("");
  const [supportMessage, setSupportMessage] = useState("");
  const [supportError, setSupportError] = useState<string | null>(null);
  const [supportNotice, setSupportNotice] = useState<string | null>(null);

  // Developer API keys
  const [apiKeys, setApiKeys] = useState<ApiKeyRec[]>([]);
  const [apiLoading, setApiLoading] = useState(false);
  const [apiBusy, setApiBusy] = useState(false);
  const [apiKeyName, setApiKeyName] = useState("");
  const [createdApiKey, setCreatedApiKey] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [apiNotice, setApiNotice] = useState<string | null>(null);

  const [copied, setCopied] = useState(false);

  // airtime / data
  const [networkId, setNetworkId] = useState("mtn");
  const [phone, setPhone] = useState("");
  const [airtimeAmount, setAirtimeAmount] = useState("100");
  const [dataPlans, setDataPlans] = useState<Plan[]>([]);
  const [planCode, setPlanCode] = useState("");

  // cable
  const [cableId, setCableId] = useState("dstv");
  const [iuc, setIuc] = useState("");
  const [cablePhone, setCablePhone] = useState("");
  const [betPlatform, setBetPlatform] = useState("bet9ja");
  const [betAccountId, setBetAccountId] = useState("");
  const [betAmount, setBetAmount] = useState("500");
  const betPlatformData = BET_PLATFORMS.find((p) => p.id === betPlatform) || BET_PLATFORMS[0];
  const [cablePlans, setCablePlans] = useState<Plan[]>([]);
  const [cablePlanCode, setCablePlanCode] = useState("");
  const [cableCustomer, setCableCustomer] = useState("");

  // electricity
  const [discoId, setDiscoId] = useState("ibedc");
  const [meter, setMeter] = useState("");
  const [meterType, setMeterType] = useState<"prepaid" | "postpaid">("prepaid");
  const [elecPhone, setElecPhone] = useState("");
  const [elecAmount, setElecAmount] = useState("1000");
  const [meterCustomer, setMeterCustomer] = useState("");

  // exam
  const [examId, setExamId] = useState("waec");
  const [examRef, setExamRef] = useState("");
  const [examPhone, setExamPhone] = useState("");
  const [examPlans, setExamPlans] = useState<Plan[]>([]);
  const [examPlanCode, setExamPlanCode] = useState("");
  const [examPlansSource, setExamPlansSource] = useState<"live" | "catalogue" | "">("");
  const [jambCandidate, setJambCandidate] = useState("");
  const [jambVerifiedFor, setJambVerifiedFor] = useState("");

  // funding
  const [fundAmount, setFundAmount] = useState("1000");
  const [palmPay, setPalmPay] = useState<{ configured: boolean; kycVerified: boolean; account: any | null } | null>(null);
  const [dva, setDva] = useState<any | null>(null);
  const [dvaBusy, setDvaBusy] = useState(false);
  const [dvaCopied, setDvaCopied] = useState(false);
  const [dvaNotice, setDvaNotice] = useState<string | null>(null);
  const [palmBusy, setPalmBusy] = useState(false);
  const [palmNotice, setPalmNotice] = useState<string | null>(null);
  const [palmCopied, setPalmCopied] = useState(false);

  // buy template state
  const [netMenuOpen, setNetMenuOpen] = useState(false);
  const [planTab, setPlanTab] = useState<PlanTab>("hot");
  const [planView, setPlanView] = useState<"grid" | "list">("grid");
  const phoneRef = useRef<HTMLInputElement>(null);

  const cableProvider = CABLE_PROVIDERS.find((c) => c.id === cableId) || CABLE_PROVIDERS[0];
  const disco = DISCOS.find((d) => d.id === discoId) || DISCOS[0];
  const exam = EXAMS.find((e) => e.id === examId) || EXAMS[0];
  const selectedDataPlan = dataPlans.find((p) => p.code === planCode);
  const selectedExamPlan = examPlans.find((p) => p.code === examPlanCode) || examPlans[0];
  const jambCode = examRef.trim().replace(/\s+/g, "");
  const airtimeValid = Number(airtimeAmount || 0) >= 50;
  // SME plans also appear in their validity tab (Daily/Weekly/Monthly/...),
  // so Monthly SME data is visible under Monthly as well as under SME.
  const filteredDataPlans = dataPlans.filter((p) =>
    planTab === "hot" ? true : planTab === "sme" ? isSmePlan(p) : planBucket(p) === planTab
  );
  const selectedCablePlan = cablePlans.find((p) => p.code === cablePlanCode);
  const activeCategory = CATEGORIES.find((c) => c.id === tab) || CATEGORIES[0];
  const initial = (userName.trim().charAt(0) || "N").toUpperCase();
  const badgeLevel = badgeLevelFor(vfyStatus, vfyLevel, kycStatus);
  const effVStatus = effectiveVerificationStatus(vfyStatus, kycStatus);

  // Display ID: exactly 8 digits, derived deterministically from the
  // account UUID (digits only) so it is short and stable per user.
  const shortUserId = userId ? (userId.replace(/\D/g, "") + "00000000").slice(0, 8) : "";
  const navActive = { home: view === "home", wallet: view === "wallet", history: view === "history", profile: view === "more" };
  const filteredTxs = txs.filter((t) => {
    if (historyStatus !== "all" && t.status !== historyStatus) return false;
    const q = historyQuery.trim().toLowerCase();
    if (!q) return true;
    return (t.description + " " + t.reference + " " + (t.recipient || "") + " " + (t.serviceLabel || "")).toLowerCase().includes(q);
  });
  const hasHistoryFilters = historyStatus !== "all" || historyQuery.trim() !== "";
  const historyStatusOptions: { id: "all" | WalletTx["status"]; label: string }[] = [
    { id: "all", label: "All" },
    { id: "completed", label: "Completed" },
    { id: "pending", label: "Pending" },
    { id: "failed", label: "Failed" },
  ];
  const pendingCount = txs.filter((t) => t.status === "pending").length;
  const supportWhatsApp = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "").replace(/\D/g, "");
  const supportCommunity = process.env.NEXT_PUBLIC_SUPPORT_COMMUNITY_URL || "";
  const payoutBank = NIGERIAN_BANKS.find((b) => b.code === payoutBankCode) || NIGERIAN_BANKS[0];

  const authHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const sb = supabaseBrowser();
    if (!sb) return {};
    let { data } = await sb.auth.getSession();
    let session = data.session;
    // Supabase access tokens last ~1 hour. If the token is missing or about
    // to expire, refresh it proactively instead of letting the server
    // reject the purchase with a 401 ("You must be logged in…").
    const expiresAt = session?.expires_at ? session.expires_at * 1000 : 0;
    if (!session || !expiresAt || expiresAt - Date.now() < 120_000) {
      const refreshed = await sb.auth.refreshSession().catch(() => null);
      if (refreshed?.data?.session) session = refreshed.data.session;
    }
    const token = session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const refreshLive = useCallback(async (uid: string) => {
    const sb = supabaseBrowser();
    if (!sb) return;
    const [{ data: wallet }, { data: rows }, { data: kycRow }, { data: vfyRow }] = await Promise.all([
      sb.from("wallets").select("balance").eq("user_id", uid).maybeSingle(),
      sb.from("wallet_transactions").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(100),
      sb.from("kyc_verifications").select("status").eq("user_id", uid).maybeSingle(),
      sb.from("profiles").select("verification_status,verification_level,verified_at").eq("id", uid).maybeSingle(),
    ]);
    setBalance(Number(wallet?.balance ?? 0));
    setKycStatus(kycRow?.status || "");
    setVfyStatus(vfyRow?.verification_status || "");
    setVfyLevel(vfyRow?.verification_level || "");
    setVfyVerifiedAt(vfyRow?.verified_at || null);
    setTxs(
      (rows || []).map((r: any) => ({
        id: r.id,
        reference: r.reference,
        category: (r.category || "wallet") as WalletTx["category"],
        description: r.description || "Transaction",
        amount: Number(r.amount),
        kind: r.kind,
        status: r.status,
        recipient: r.recipient || "",
        token: r.category === "exam" ? undefined : r.token || undefined,
        pin: r.category === "exam" ? r.token || undefined : undefined,
        createdAt: r.created_at,
      }))
    );
  }, []);

  const refresh = useCallback(async () => {
    await refreshLive(userId);
  }, [userId, refreshLive]);

  const fetchPlans = useCallback(async (serviceID: string, apply: (plans: Plan[], source: string) => void) => {
    plansInFlight.current += 1; setPlansLoading(true);
    try {
      const res = await fetch(`/api/vtpass/variations?serviceID=${encodeURIComponent(serviceID)}`);
      const data = await res.json();
      if (Array.isArray(data.variations) && data.variations.length) {
        apply(data.variations, data.source || "");
        return;
      }
      throw new Error("empty");
    } catch {
      apply([], "");
    } finally {
      plansInFlight.current = Math.max(0, plansInFlight.current - 1);
      if (plansInFlight.current === 0) setPlansLoading(false);
    }
  }, []);

  const goView = (v: View) => { setView(v); setHistoryMenuOpen(false); setHeadMenuOpen(false); };
  const goBuy = (cat: Category) => { setTab(cat); setView("buy"); };

  useEffect(() => { if (ready) window.scrollTo({ top: 0 }); }, [view, ready]);

  // ---- init ---------------------------------------------------------------
  useEffect(() => {
    (async () => {
      try {
        const h = await fetch("/api/health", { headers: await authHeaders() }).then((r) => r.json()).catch(() => null);
        if (h) setHealth({ vtpassLive: !!h.vtpassLive, paystackLive: !!h.paystackLive, supabaseConfigured: !!h.supabaseConfigured });
      } catch { /* ignore */ }

      const params = new URLSearchParams(window.location.search);
      const svc = params.get("service") as Category | null;
      if (svc && CATEGORIES.some((c) => c.id === svc)) { setTab(svc); setView("buy"); }
      else if (window.location.hash === "#fund") setView("wallet");
      else if (window.location.hash === "#history") setView("history");

      const sb = supabaseBrowser();
      if (sb) {
        // Zombie-tab guard: if the session dies while this dashboard is
        // open (refresh token rotated by a sign-in in another tab/device,
        // or auto-refresh fails), Supabase clears it locally. Without this
        // the UI keeps showing a logged-in dashboard whose purchases all
        // fail with "no token". Bounce to login the moment that happens.
        sb.auth.onAuthStateChange((_event, session) => {
          if (!session) window.location.href = "/login";
        });
        const { data } = await sb.auth.getSession();
        const user = data.session?.user;
        if (!user) { window.location.href = "/login"; return; }
        setUserId(user.id);
        setUserEmail(user.email || "");
        setUserPhone(String(user.user_metadata?.phone || ""));
        setUserUsername(String(user.user_metadata?.username || ""));
        setUserAddress(String(user.user_metadata?.address || ""));
        setUserAvatar(String(user.user_metadata?.avatar_url || user.user_metadata?.picture || ""));
        const { data: profile } = await sb.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
        setUserName(profile?.full_name || String(user.user_metadata?.full_name || "") || user.email || "there");
        await refreshLive(user.id);

        if (params.get("funded") === "1" && params.get("reference")) {
          const reference = params.get("reference") as string;
          // Paystack sometimes needs a few seconds before verify reports the
          // payment, and the webhook may land just after this call. Retry
          // briefly, then refresh again so balance + history are current.
          let fundedMsg = "";
          let fundedErr = "";
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              const headers = await authHeaders();
              const res = await fetch("/api/paystack/verify", {
                method: "POST", headers: { "Content-Type": "application/json", ...headers },
                body: JSON.stringify({ reference }),
              });
              const data = await res.json().catch(() => ({}));
              if (data.success) { fundedMsg = `Wallet funded successfully — ${formatNgn(Number(data.amountNaira || 0))} added.`; fundedErr = ""; break; }
              if (res.status === 503) { fundedMsg = data.error || "Payment confirmed — your wallet credit is being processed and will appear automatically within moments."; fundedErr = ""; break; }
              fundedErr = data.error || "We could not confirm that payment yet.";
            } catch { fundedErr = "Could not verify the payment just yet."; }
            if (attempt < 2) await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
          }
          if (fundedMsg) setNotice(fundedMsg);
          else setError(`${fundedErr} If you were charged, your wallet will still be credited automatically — please check your balance and history in a few moments.`);
          await refreshLive(user.id);
          setTimeout(() => { void refreshLive(user.id); }, 3000);
          window.history.replaceState({}, "", "/dashboard");
        }
      } else {
        window.location.href = "/login"; return;
      }
      setReady(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- plan loading ---------------------------------------------------------
  useEffect(() => {
    if (!ready) return;
    fetchPlans(networkById(networkId).dataServiceId, (plans) => {
      const list = plans;
      setDataPlans(list);
      setPlanCode((prev) => (list.some((p) => p.code === prev) ? prev : list[0]?.code || ""));
    });
  }, [ready, networkId, fetchPlans]);

  useEffect(() => {
    if (!ready) return;
    fetchPlans(cableProvider.serviceId, (plans) => {
      const list = plans;
      setCablePlans(list);
      setCablePlanCode((prev) => (list.some((p) => p.code === prev) ? prev : list[0]?.code || ""));
    });
    setCableCustomer("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, cableId, fetchPlans]);

  useEffect(() => {
    if (!ready) return;
    setExamPlans([]);
    setExamPlanCode("");
    setExamPlansSource("");
    fetchPlans(exam.serviceId, (plans, source) => {
      if (source === "live") {
        setExamPlans(plans);
        setExamPlanCode(plans[0]?.code || "");
        setExamPlansSource("live");
      } else {
        // No live VTPass variation for this exam body right now — sell nothing
        // at a made-up catalogue price; the form shows "unavailable".
        setExamPlans([]);
        setExamPlanCode("");
        setExamPlansSource("catalogue");
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, examId, fetchPlans]);

  useEffect(() => { setPlanTab("hot"); }, [networkId]);
  useEffect(() => {
    if (!balancePopup) return;
    const t = setTimeout(() => setBalancePopup(null), 4000);
    return () => clearTimeout(t);
  }, [balancePopup]);

  // ---- helpers ---------------------------------------------------------------
  function flashError(msg: string) { setError(msg); setNotice(null); window.scrollTo({ top: 0, behavior: "smooth" }); }
  function flashNotice(msg: string) { setNotice(msg); setError(null); }
  function showBalancePopup() {
    setError(null); setNotice(null);
    setBalancePopup({ message: `Insufficient wallet balance (${formatNgn(balance)}). Fund your wallet and try again.`, ts: Date.now() });
  }

  function onPhoneChange(v: string, setter: (s: string) => void, setNet?: (s: string) => void) {
    setter(v);
    if (setNet) { const d = detectNetwork(v); if (d) setNet(d); }
  }

  async function copyInvite() {
    const link = `${window.location.origin}/register?ref=${shortUserId}`;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      flashError(`Copy your invite link: ${link}`);
    }
  }

  async function buyNow(payload: Record<string, any>, category: Category, description: string, recipient: string, serviceLabel: string, pinCode: string, webauthn?: any): Promise<{ ok: boolean; pinError?: string; pinCode?: string }> {
    setError(null); setNotice(null);
    const reference = newRef(category);
    setBusy(category);
    try {
      const postPurchase = async () => {
        const headers = await authHeaders();
        // No token at all (session died in this tab — e.g. refresh token
        // rotated by a newer sign-in elsewhere): fail loudly into the
        // session-expired path below instead of a doomed server round-trip.
        if (!headers.Authorization) throw new Error("You must be logged in to make a purchase");
        return fetch("/api/vtpass/pay", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...headers },
          body: JSON.stringify({ ...payload, category, description, reference, ...(webauthn ? { webauthn: { credential: webauthn } } : { pin: pinCode }) }),
        });
      };
      let res = await postPurchase();
      if (res.status === 401) {
        // Token rejected (expired/rotated): force a refresh and retry ONCE
        // with the same reference — the server 401s before any debit, so
        // this can never double-charge.
        const sb = supabaseBrowser();
        if (sb) await sb.auth.refreshSession().catch(() => null);
        res = await postPurchase();
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.code === "PIN_INCORRECT" || data.code === "PIN_LOCKED" || data.code === "PIN_NOT_SET" || data.code === "PIN_REQUIRED" || data.code === "BIOMETRIC_FAILED" || data.code === "BIOMETRIC_NOT_SET") {
          return { ok: false, pinError: data.error || "Incorrect PIN. Please try again.", pinCode: data.code };
        }
        throw new Error(data.error || "Purchase failed. Please try again.");
      }

      const tx: WalletTx = {
        id: reference,
        reference: data.reference || reference,
        category,
        description,
        amount: Number(data.chargedAmount || 0),
        kind: "purchase",
        status: data.status,
        recipient,
        serviceLabel,
        token: data.token,
        pin: data.pin,
        serial: data.serial,
        createdAt: new Date().toISOString(),
      };

      await refreshLive(userId);

      if (tx.status === "failed") {
        flashError(`${description} failed — wallet refunded automatically. (${data.message || "provider error"})`);
      } else {
        setReceipt(tx);
        setCopied(false);
        flashNotice(tx.status === "pending" ? "Purchase is processing — we’ll confirm delivery shortly. Check history to requery." : "Purchase delivered successfully.");
      }
      return { ok: true };
    } catch (e: any) {
      const msg = String(e?.message || "");
      if (msg.includes("Insufficient wallet balance")) showBalancePopup();
      else if (msg.includes("logged in")) {
        // Session truly expired (refresh failed too): send the user to
        // log in again instead of leaving them on a dead dashboard.
        flashError("Session expired. Please log in again.");
        setTimeout(async () => {
          const sb = supabaseBrowser();
          if (sb) await sb.auth.signOut().catch(() => {});
          window.location.href = "/login";
        }, 1800);
      }
      else flashError(msg || "Purchase failed. Please try again.");
    } finally {
      setBusy(null);
    }
    return { ok: false };
  }

  // Every purchase goes through the transaction-PIN pad first.
  async function buy(payload: Record<string, any>, category: Category, description: string, recipient: string, serviceLabel: string) {
    setPinPadError(null);
    setPinEntry("");
    setPinCreateFirst("");
    setPinShake(false);
    let has = pinHas;
    if (has === null) {
      try {
        const headers = await authHeaders();
        const r = await fetch("/api/profile/pin", { headers });
        const d = await r.json().catch(() => ({}));
        has = !!d.hasPin;
        setPinHas(has);
      } catch {}
    }
    if (!bioLoaded) void loadBioCreds();
    setPinMode(has ? "enter" : "create");
    setPinPrompt({
      payload, category, description, recipient, serviceLabel,
      amountLabel: payload.amount ? formatNgn(Number(payload.amount)) : undefined,
    });
  }

  function closePinPrompt() {
    setPinPrompt(null);
    setPinEntry("");
    setPinCreateFirst("");
    setPinPadError(null);
    setPinPadBusy(false);
  }

  function pinFail(msg: string) {
    setPinPadError(msg);
    setPinEntry("");
    setPinShake(true);
    setTimeout(() => setPinShake(false), 450);
  }

  async function loadBioCreds() {
    try {
      const headers = await authHeaders();
      const r = await fetch("/api/webauthn/credentials", { headers });
      const d = await r.json().catch(() => ({}));
      if (r.ok && Array.isArray(d.credentials)) setBioCreds(d.credentials);
    } catch {}
    setBioLoaded(true);
  }

  async function enableBiometrics() {
    if (bioBusy) return;
    setBioBusy(true);
    try {
      const headers = await authHeaders();
      const r = await fetch("/api/webauthn/register/options", {
        method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: "{}",
      });
      const opts = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(opts.error || "Could not start biometric setup.");
      const reg = await startRegistration({ optionsJSON: opts });
      const ua = navigator.userAgent;
      const label = /android/i.test(ua) ? "Android device" : /iphone|ipad/i.test(ua) ? "iPhone / iPad" : /windows/i.test(ua) ? "Windows device" : /macintosh/i.test(ua) ? "Mac device" : "This device";
      const v = await fetch("/api/webauthn/register/verify", {
        method: "POST", headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ credential: reg, label }),
      });
      const vd = await v.json().catch(() => ({}));
      if (!v.ok) throw new Error(vd.error || "Could not enable biometrics.");
      flashNotice("Biometrics enabled on this device.");
      await loadBioCreds();
    } catch (e: any) {
      if (e?.name === "AbortError" || /cancel/i.test(String(e?.message || ""))) flashError("Biometric setup cancelled.");
      else flashError(e?.message || "Could not enable biometrics.");
    } finally { setBioBusy(false); }
  }

  async function removeBiometric(id: string) {
    if (bioBusy) return;
    setBioBusy(true);
    try {
      const headers = await authHeaders();
      const r = await fetch(`/api/webauthn/credentials?id=${encodeURIComponent(id)}`, { method: "DELETE", headers });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Could not remove this device.");
      flashNotice("Biometric device removed.");
      await loadBioCreds();
    } catch (e: any) {
      flashError(e?.message || "Could not remove this device.");
    } finally { setBioBusy(false); }
  }

  async function useBiometrics() {
    if (!pinPrompt || pinPadBusy) return;
    setPinPadBusy(true);
    setPinPadError(null);
    try {
      const headers = await authHeaders();
      const r = await fetch("/api/webauthn/tx/options", {
        method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: "{}",
      });
      const opts = await r.json().catch(() => ({}));
      if (!r.ok) { pinFail(opts.error || "Biometrics not available. Please use your PIN."); return; }
      const assertion = await startAuthentication({ optionsJSON: opts });
      const { payload, category, description, recipient, serviceLabel } = pinPrompt;
      const res = await buyNow(payload, category, description, recipient, serviceLabel, "", assertion);
      if (res.ok) closePinPrompt();
      else if (res.pinError) pinFail(res.pinError);
      else closePinPrompt();
    } catch (e: any) {
      if (e?.name === "AbortError" || /cancel/i.test(String(e?.message || ""))) {
        setPinPadError("Biometric confirmation cancelled. Enter your PIN or try biometrics again.");
      } else {
        pinFail("Biometric confirmation failed. Please try again or use your PIN.");
      }
    } finally { setPinPadBusy(false); }
  }

  function pressPinKey(k: string) {
    if (pinPadBusy) return;
    setPinPadError(null);
    if (k === "back") setPinEntry((v) => v.slice(0, -1));
    else setPinEntry((v) => (v.length < 4 ? v + k : v));
  }

  async function submitPinPad() {
    if (!pinPrompt || pinEntry.length !== 4 || pinPadBusy) return;
    if (pinMode === "create") {
      setPinCreateFirst(pinEntry);
      setPinEntry("");
      setPinMode("confirm-create");
      setPinPadError(null);
      return;
    }
    setPinPadBusy(true);
    setPinPadError(null);
    try {
      if (pinMode === "confirm-create") {
        if (pinEntry !== pinCreateFirst) { pinFail("PINs do not match. Please try again."); return; }
        const headers = await authHeaders();
        const r = await fetch("/api/profile/pin", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...headers },
          body: JSON.stringify({ action: "set", newPin: pinEntry }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok && !String(d.error || "").includes("already set")) {
          pinFail(d.error || "Could not set your PIN. Please try again.");
          return;
        }
        setPinHas(true);
      }
      const { payload, category, description, recipient, serviceLabel } = pinPrompt;
      const res = await buyNow(payload, category, description, recipient, serviceLabel, pinEntry);
      if (res.ok) closePinPrompt();
      else if (res.pinError) {
        if (res.pinCode === "PIN_NOT_SET" && pinMode === "enter") {
          setPinMode("create");
          setPinCreateFirst("");
          setPinEntry("");
          setPinPadError("Create a transaction PIN to continue.");
        } else pinFail(res.pinError);
      } else closePinPrompt();
    } catch {
      pinFail("Something went wrong. Please try again.");
    } finally {
      setPinPadBusy(false);
    }
  }

  useEffect(() => {
    if (!pinPrompt) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key >= "0" && e.key <= "9") pressPinKey(e.key);
      else if (e.key === "Backspace") pressPinKey("back");
      else if (e.key === "Enter") void submitPinPad();
      else if (e.key === "Escape") closePinPrompt();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pinPrompt, pinEntry, pinMode, pinPadBusy, pinCreateFirst]);

  function checkBalance(amount: number): boolean {
    if (!amount || amount < 50) { flashError("Enter an amount of at least ₦50."); return false; }
    if (amount > balance) {
      showBalancePopup();
      return false;
    }
    return true;
  }

  async function verify(serviceID: string, billersCode: string, setter: (s: string) => void, type?: string) {
    setError(null);
    if (!billersCode.trim()) { flashError("Enter number, then tap Verify."); return false; }
    setBusy("verify");
    try {
      const res = await fetch("/api/vtpass/verify", {
        method: "POST", headers: { "Content-Type": "application/json", ...(await authHeaders()) },
        body: JSON.stringify({ serviceID, billersCode: billersCode.trim(), type }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || data.error || "Verification failed — check the number and try again.");
      // Unverified fallback (provider has no validate endpoint): proceed
      // silently with the tick only — no customer-facing explanation banner.
      setter(data.customerName || "Verified");
      if (!data.unverified) flashNotice(`Verified: ${data.customerName || "customer found"}`);
      return true;
    } catch (e: any) {
      setter("");
      flashError(e?.message || "Verification failed.");
      return false;
    } finally { setBusy(null); }
  }

  async function verifyJamb() {
    const code = jambCode;
    if (!code) { flashError("Enter your JAMB Profile Code first, then tap “Verify Profile Code”."); return; }
    if (!selectedExamPlan) { flashError("JAMB PIN options are still loading — try again in a moment."); return; }
    const variation = selectedExamPlan.code;
    const ok = await verify("jamb", code, setJambCandidate, variation);
    if (ok) setJambVerifiedFor(`${code}|${variation}`);
    else setJambVerifiedFor("");
  }

  async function fundWallet() {
    setError(null); setNotice(null);
    const amount = Number(fundAmount);
    if (!amount || amount < 100) { flashError("Minimum wallet funding is ₦100."); return; }
    setBusy("fund");
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/paystack/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ amount, email: userEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not start payment.");

      if (data.authorization_url) window.location.href = data.authorization_url;
      else throw new Error("Payment link was not returned. Please try again.");
    } catch (e: any) {
      flashError(e?.message || "Funding failed. Please try again.");
    } finally { setBusy(null); }
  }

  async function loadPalmPay() {
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/palmpay/virtual-account", { headers });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setPalmPay({ configured: !!data.configured, kycVerified: !!data.kycVerified, account: data.account || null });
    } catch { /* card stays in loading state */ }
  }

  async function createPalmPayAccount() {
    setPalmBusy(true);
    setPalmNotice(null);
    setPalmCopied(false);
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/palmpay/virtual-account", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.code === "kyc_required") setPalmPay((p) => (p ? { ...p, kycVerified: false } : p));
        throw new Error(data.error || "Could not create your PalmPay account. Please try again.");
      }
      setPalmPay((p) => ({ configured: true, kycVerified: true, account: data.account || null }));
      flashNotice("Your PalmPay account number is ready — transfer to it anytime to fund your wallet.");
    } catch (e: any) {
      setPalmNotice(e?.message || "Could not create your PalmPay account. Please try again.");
    } finally {
      setPalmBusy(false);
    }
  }

  async function loadDva() {
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/paystack/virtual-account", { headers });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setDva(data);
    } catch { /* card stays hidden until next wallet visit */ }
  }

  async function createDvaAccount() {
    setDvaBusy(true);
    setDvaNotice(null);
    setDvaCopied(false);
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/paystack/virtual-account", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not generate your dedicated account. Please try again.");
      setDva((d: any) => ({ ...(d || {}), configured: true, account: data.account || null }));
      flashNotice("Your dedicated bank account is ready — transfer to it anytime to fund your wallet.");
    } catch (e: any) {
      setDvaNotice(e?.message || "Could not generate your dedicated account. Please try again.");
    } finally {
      setDvaBusy(false);
    }
  }

  async function requeryDva() {
    setDvaBusy(true);
    setDvaNotice(null);
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/paystack/virtual-account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ action: "requery" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not check for pending transfers.");
      flashNotice(data.message || "Checking for pending transfers — confirmed deposits will appear in your history shortly.");
      loadDva();
    } catch (e: any) {
      setDvaNotice(e?.message || "Could not check for pending transfers. Please try again.");
    } finally {
      setDvaBusy(false);
    }
  }

  useEffect(() => {
    if (view === "wallet") { loadPalmPay(); loadDva(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  async function requery(tx: WalletTx): Promise<string> {
    setBusy("requery-" + tx.reference);
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/vtpass/requery", {
        method: "POST", headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ request_id: tx.reference }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Requery failed.");
      await refresh();
      flashNotice(`Transaction ${tx.reference} status: ${data.status}`);
      return data.status as string;
    } catch (e: any) { flashError(e?.message || "Requery failed."); return tx.status; }
    finally { setBusy(null); }
  }

  function toggleRecentTx(next: boolean) {
    setShowRecentTx(next);
    if (userId) {
      try { localStorage.setItem(`1plug-recent-tx:${userId}`, next ? "on" : "off"); } catch { /* ignore */ }
    }
  }

  function openScan() {
    setScanResult("");
    setScanError(null);
    setScanText("");
    setScanNonce((n) => n + 1);
    setScanMode("scan");
    setPayCode("");
    setPayDone(null);
    setPayError(null);
    setMyQr("");
    setShowScan(true);
  }

  function openProfSheet(k: ProfSheet) {
    setProfSheet(k);
    setProfError(null);
    setProfNotice(null);
    setProfCurrentPw("");
    setProfNewPw("");
    setProfConfirmPw("");
    setProfShowCurrent(false);
    setProfShowPw(false);
    setProfShowConfirm(false);
    setEditName(userName);
    setEditUsername(userUsername);
    setEditPhone(userPhone);
    setEditAddress(userAddress);
    setKycError(null);
    setKycNotice(null);
    setPinCurrent("");
    setPinNew("");
    setPinConfirm("");
    setPinError(null);
    setPinNotice(null);
    setPayoutEditId(null);
    setPayoutBankCode(NIGERIAN_BANKS[0]?.code || "044");
    setPayoutAccountNumber("");
    setPayoutAccountName("");
    setPayoutIsDefault(false);
    setPayoutError(null);
    setPayoutNotice(null);
    setSupportError(null);
    setSupportNotice(null);
    setApiError(null);
    setApiNotice(null);
    setCreatedApiKey(null);
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setProfError(null);
    setProfNotice(null);
    if (!profCurrentPw) { setProfError("Enter your current password to continue."); return; }
    if (profNewPw.length < 8) { setProfError("Password must be at least 8 characters (e.g. musa1234)."); return; }
    if (profNewPw !== profConfirmPw) { setProfError("Passwords do not match."); return; }
    if (profNewPw === profCurrentPw) { setProfError("New password must be different from your current password."); return; }
    setProfBusy(true);
    try {
      const sb = supabaseBrowser();
      if (!sb) throw new Error("Accounts are not configured on this site yet.");
      // Security check: verify the current password by signing in again
      // before allowing a change.
      const { error: reauthError } = await sb.auth.signInWithPassword({ email: userEmail, password: profCurrentPw });
      if (reauthError) { setProfError("Your current password is incorrect."); return; }
      const { error } = await sb.auth.updateUser({ password: profNewPw });
      if (error) throw error;
      setProfNotice("Password updated successfully.");
      setProfCurrentPw("");
      setProfNewPw("");
      setProfConfirmPw("");
    } catch (err: any) {
      setProfError(err?.message || "Could not update your password. Please try again.");
    } finally {
      setProfBusy(false);
    }
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfError(null);
    setProfNotice(null);
    const name = editName.trim();
    const username = editUsername.trim().toLowerCase();
    const phone = editPhone.trim();
    const address = editAddress.trim();
    if (name.length < 2) { setProfError("Please enter your full name."); return; }
    if (username && !/^[a-z0-9_.-]{3,20}$/.test(username)) { setProfError("Username must be 3–20 characters: letters, numbers, _ . or -"); return; }
    if (phone && !/^[+0-9][0-9\s-]{6,18}$/.test(phone)) { setProfError("Please enter a valid phone number."); return; }
    setProfBusy(true);
    try {
      const sb = supabaseBrowser();
      if (!sb || !userId) throw new Error("Accounts are not configured on this site yet.");
      // profiles rows are created at registration; RLS allows owners to
      // update their own row (insert is blocked), so update first and only
      // try inserting if no row exists yet.
      const { data: updatedRows, error: profileError } = await sb.from("profiles").update({ full_name: name, phone }).eq("id", userId).select("id");
      if (profileError) throw profileError;
      if (!updatedRows || updatedRows.length === 0) {
        await sb.from("profiles").insert({ id: userId, full_name: name, phone, email: userEmail });
      }
      const { error: metaError } = await sb.auth.updateUser({ data: { full_name: name, username, phone, address } });
      if (metaError) throw metaError;
      setUserName(name);
      setUserUsername(username);
      setUserPhone(phone);
      setUserAddress(address);
      setProfNotice("Profile updated successfully.");
    } catch (err: any) {
      setProfError(err?.message || "Could not save your profile. Please try again.");
    } finally {
      setProfBusy(false);
    }
  }


  async function loadKyc() {
    const sb = supabaseBrowser();
    if (!sb || !userId) return;
    setKycLoading(true);
    setKycError(null);
    try {
      const { data, error } = await sb.from("kyc_verifications").select("*").eq("user_id", userId).maybeSingle();
      if (error) throw error;
      const rec = (data as KycRecord | null) || null;
      setKycRecord(rec);
      setKycStatus(rec?.status || "");
      setKycLegalName(rec?.legal_name || userName || "");
      setKycDob(rec?.dob ? String(rec.dob).slice(0, 10) : "");
      setKycIdType(rec?.id_type === "nin" ? "nin" : "bvn");
      setKycIdNumber("");
    } catch (e: any) {
      setKycError(e?.message || "Could not load your KYC status.");
    } finally {
      setKycLoading(false);
    }
  }

  async function loadPayouts() {
    const sb = supabaseBrowser();
    if (!sb || !userId) return;
    setPayoutLoading(true);
    setPayoutError(null);
    try {
      const { data, error } = await sb
        .from("payout_accounts")
        .select("*")
        .eq("user_id", userId)
        .order("is_default", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      setPayoutAccounts((data || []) as PayoutAccountRec[]);
    } catch (e: any) {
      setPayoutError(e?.message || "Could not load your payout accounts.");
    } finally {
      setPayoutLoading(false);
    }
  }

  async function loadSupportTickets() {
    const sb = supabaseBrowser();
    if (!sb || !userId) return;
    setSupportLoading(true);
    setSupportError(null);
    try {
      const { data, error } = await sb
        .from("support_tickets")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) throw error;
      setSupportTickets((data || []) as SupportTicketRec[]);
    } catch (e: any) {
      setSupportError(e?.message || "Could not load your support tickets.");
    } finally {
      setSupportLoading(false);
    }
  }

  // Referral: attach referrer (8-digit ID) once, from signup metadata / stored ref.
  useEffect(() => {
    if (!userId) return;
    const flag = `1plug-ref-attached:${userId}`;
    try { if (localStorage.getItem(flag)) return; } catch {}
    (async () => {
      let code = "";
      try { code = localStorage.getItem("1plug_ref") || ""; } catch {}
      if (!code) {
        const sb = supabaseBrowser();
        if (sb) {
          const { data } = await sb.auth.getSession();
          code = String(data.session?.user?.user_metadata?.referrer || "");
        }
      }
      if (!code) return;
      try {
        const headers = await authHeaders();
        await fetch("/api/referral/attach", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...headers },
          body: JSON.stringify({ code }),
        });
        try {
          localStorage.setItem(flag, "1");
          localStorage.removeItem("1plug_ref");
        } catch {}
      } catch {}
    })();
  }, [userId]);

  async function loadPinStatus() {
    setPinLoading(true);
    setPinError(null);
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/profile/pin", { headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not load PIN status.");
      setPinHas(!!data.hasPin);
      setPinLocked(!!data.locked);
    } catch (e: any) {
      setPinError(e?.message || "Could not load PIN status.");
    } finally {
      setPinLoading(false);
    }
  }

  async function loadApiKeys() {
    setApiLoading(true);
    setApiError(null);
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/developer/keys", { headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not load API keys.");
      setApiKeys((data.keys || []) as ApiKeyRec[]);
    } catch (e: any) {
      setApiError(e?.message || "Could not load API keys.");
    } finally {
      setApiLoading(false);
    }
  }

  useEffect(() => {
    if (!profSheet || !userId) return;
    if (profSheet === "kyc") void loadKyc();
    else if (profSheet === "pin") void loadPinStatus();
    else if (profSheet === "payout") void loadPayouts();
    else if (profSheet === "support") void loadSupportTickets();
    else if (profSheet === "api") void loadApiKeys();
    // loaders read the latest state at open time; re-run only when the sheet/user changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profSheet, userId]);

  async function submitKyc(e: React.FormEvent) {
    e.preventDefault();
    setKycError(null);
    setKycNotice(null);
    if (!userId) { setKycError("Accounts are not configured on this site yet."); return; }
    if (kycRecord?.status === "verified") { setKycError("Your KYC is already verified."); return; }
    if (kycLegalName.trim().length < 3) { setKycError("Enter your full legal name (as on your BVN/NIN)."); return; }
    if (!kycDob) { setKycError("Enter your date of birth."); return; }
    const dobDate = new Date(`${kycDob}T00:00:00`);
    if (Number.isNaN(dobDate.getTime()) || dobDate.getTime() > Date.now()) { setKycError("Enter a valid date of birth."); return; }
    const typed = kycIdNumber.replace(/\D/g, "");
    const chosen = typed || String(kycRecord?.id_number || "").replace(/\D/g, "");
    if (!/^\d{11}$/.test(chosen)) { setKycError(`Enter a valid 11-digit ${kycIdType === "bvn" ? "BVN" : "NIN"}.`); return; }
    if (!kycConsent) { setKycError("Please tick the consent box so we can verify your BVN/NIN."); return; }
    setKycBusy(true);
    try {
      // Server-side MZ Telecoms check (the MZ key never reaches the browser).
      // Outcomes: auto-verified, sent to manual review, or number not found.
      const headers = await authHeaders();
      const res = await fetch("/api/kyc/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          legalName: kycLegalName.trim(),
          dob: kycDob,
          idType: kycIdType,
          idNumber: chosen,
          consent: kycConsent,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not verify your KYC. Please try again.");
      setKycIdNumber("");
      setKycConsent(false);
      setKycNotice(data.message || "KYC submitted successfully.");
      void loadKyc();
    } catch (err: any) {
      setKycError(err?.message || "Could not verify your KYC. Please try again.");
    } finally {
      setKycBusy(false);
    }
  }

  // Opens a print-ready OnePlug NIN slip generated from the verified record
  // (works with any provider; browser print dialog offers "Save as PDF").
  async function printNinSlip() {
    const r = ninResult;
    if (!r) return;
    const esc = (v: any) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const rec = r.record || {};
    const rows: [string, any][] = [
      ["Surname", rec.lastName], ["First Name", rec.firstName], ["Middle Name", rec.middleName],
      ["Gender", rec.gender], ["Date of Birth", rec.dob], ["Phone", rec.phone],
      ["Address", rec.address], ["State", rec.state], ["LGA", rec.lga],
    ];
    const idLabel = r.method === "pnv" ? "Phone Number Used" : "NIN";
    const extra: [string, any][] = [
      [idLabel, r.idNumber], ["Slip Type", r.slipLabel], ["Reference", r.reference],
      ["Transaction ID", r.transId], ["Generated", new Date().toLocaleString("en-NG")],
    ];
    const rowHtml = (label: string, v: any) =>
      `<tr><td style="padding:7px 12px;border:1px solid #e5e9e4;color:#5b6b60;font-size:13px;width:170px;background:#f7faf8">${esc(label)}</td><td style="padding:7px 12px;border:1px solid #e5e9e4;font-size:13px;color:#12261c;font-weight:600">${esc(v)}</td></tr>`;
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>OnePlug NIN Slip — ${esc(r.reference || "")}</title>
<style>@page{margin:14mm}body{font-family:Inter,-apple-system,'Segoe UI',Roboto,sans-serif;margin:0;color:#12261c}.card{max-width:680px;margin:0 auto;border:1.5px solid #dce5dc;border-radius:14px;overflow:hidden}.head{padding:22px 26px 14px;display:flex;align-items:center;justify-content:space-between;border-bottom:3px solid #009E49}h1{font-size:19px;margin:14px 0 2px}.sub{color:#5b6b60;font-size:13px;margin:0 0 14px}table{border-collapse:collapse;width:100%}.foot{padding:12px 26px 20px;color:#5b6b60;font-size:11.5px;line-height:1.6}</style></head>
<body><div class="card">
<div class="head"><img src="__LOGO_URL__" alt="OnePlug" style="height:38px;width:auto"><span style="background:#e6f5ec;color:#067a3d;font-size:12px;font-weight:700;padding:5px 12px;border-radius:999px">VERIFIED</span></div>
<div style="padding:4px 26px 0"><h1>National Identification Number Slip</h1><p class="sub">${esc(r.slipLabel || "NIN verification")} — generated from the verified NIMC record for the number entered at purchase.</p>
<table>${rows.filter(([, v]) => v).map(([k, v]) => rowHtml(k, v)).join("")}${extra.filter(([, v]) => v).map(([k, v]) => rowHtml(k, v)).join("")}</table></div>
<div class="foot">This is a computer-generated copy of the verified NIN record, issued by OnePlug after a successful verification payment. Please keep it safe and do not share your NIN publicly. Generated ${esc(new Date().toLocaleString("en-NG"))}.</div>
</div><script>var done=false;function doPrint(){if(done)return;done=true;setTimeout(function(){window.print()},60)}var im=document.querySelector('img');if(im&&!im.complete){im.addEventListener('load',doPrint);im.addEventListener('error',doPrint);setTimeout(doPrint,1800)}else{doPrint()}<\/script></body></html>`;
    const w = window.open("", "_blank");
    if (!w) return;
    let logoUrl = `${window.location.origin}/branding/logo-green.png`;
    try {
      const blob = await (await fetch("/branding/logo-green.png")).blob();
      logoUrl = URL.createObjectURL(blob);
    } catch { /* fall back to the direct URL */ }
    w.document.write(html.replace("__LOGO_URL__", logoUrl));
    w.document.close();
  }

  // Downloads the provider-generated PDF slip (ninslip.com) directly.
  function downloadNinSlipPdf() {
    const r = ninResult;
    if (!r?.pdfBase64) return;
    try {
      const bin = atob(String(r.pdfBase64).replace(/\s/g, ""));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = String(r.pdfFileName || "OnePlug-NIN-Slip.pdf").replace(/[^\w.\-]+/g, "-");
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      void printNinSlip();
    }
  }

  // Preferred slip download: provider PDF when available, otherwise the
  // printable OnePlug slip generated from the verified record.
  function downloadSlip() {
    if (ninResult?.pdfBase64) downloadNinSlipPdf();
    else void printNinSlip();
  }

  async function submitNinSlip(e: React.FormEvent) {
    e.preventDefault();
    setNinError(null);
    setNinResult(null);
    if (!userId) { setNinError("Accounts are not configured on this site yet."); return; }
    const digits = ninIdNumber.replace(/\D/g, "");
    if (ninMethod === "nin" && !/^\d{11}$/.test(digits)) { setNinError("Enter a valid 11-digit NIN."); return; }
    if (ninMethod === "pnv" && !/^0[789][01]\d{8}$/.test(digits)) { setNinError("Enter a valid phone number linked to the NIN."); return; }
    if (!ninConsent) { setNinError("Please acknowledge the consent below to verify this NIN."); return; }
    const opt = NIN_SLIP_OPTIONS.find((o) => o.value === ninSlip);
    const slipPrice = slipPriceOf(ninSlip);
    if (balance < slipPrice) {
      setNinError(`Insufficient wallet balance (${formatNgn(balance)}). ${opt?.label} is ${formatNgn(slipPrice)} — fund your wallet and try again.`);
      return;
    }
    setNinBusy(true);
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/id-verify/nin-slip", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ method: ninMethod, slipType: ninSlip, idNumber: digits, consent: ninConsent }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "NIN verification failed. Please try again.");
      setNinResult({ ...data, idNumber: digits });
      setNinIdNumber("");
      setNinConsent(false);
    } catch (err: any) {
      setNinError(err?.message || "NIN verification failed. Please try again.");
    } finally {
      setNinBusy(false);
      if (userId) void refreshLive(userId);
    }
  }

  async function submitPin(e: React.FormEvent) {
    e.preventDefault();
    setPinError(null);
    setPinNotice(null);
    if (pinLocked) { setPinError("PIN locked. Try again in a few minutes."); return; }
    if (!/^\d{4}$/.test(pinNew)) { setPinError("Your transaction PIN must be exactly 4 digits."); return; }
    if (pinNew !== pinConfirm) { setPinError("New PINs do not match."); return; }
    if (pinHas && !/^\d{4}$/.test(pinCurrent)) { setPinError("Enter your current 4-digit PIN."); return; }
    setPinBusy(true);
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/profile/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(pinHas ? { action: "change", currentPin: pinCurrent, newPin: pinNew } : { action: "set", newPin: pinNew }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not update your PIN.");
      const wasSet = !!pinHas;
      setPinHas(true);
      setPinLocked(false);
      setPinCurrent("");
      setPinNew("");
      setPinConfirm("");
      setPinNotice(wasSet ? "Transaction PIN updated successfully." : "Transaction PIN created successfully.");
    } catch (err: any) {
      setPinError(err?.message || "Could not update your PIN. Please try again.");
    } finally {
      setPinBusy(false);
    }
  }

  function resetPayoutForm() {
    setPayoutEditId(null);
    setPayoutBankCode(NIGERIAN_BANKS[0]?.code || "044");
    setPayoutAccountNumber("");
    setPayoutAccountName("");
    setPayoutIsDefault(false);
  }

  function editPayout(acc: PayoutAccountRec) {
    setPayoutEditId(acc.id);
    setPayoutBankCode(acc.bank_code);
    setPayoutAccountNumber(acc.account_number);
    setPayoutAccountName(acc.account_name);
    setPayoutIsDefault(acc.is_default);
    setPayoutError(null);
    setPayoutNotice(null);
  }

  async function submitPayout(e: React.FormEvent) {
    e.preventDefault();
    setPayoutError(null);
    setPayoutNotice(null);
    const sb = supabaseBrowser();
    if (!sb || !userId) { setPayoutError("Accounts are not configured on this site yet."); return; }
    if (!payoutBank) { setPayoutError("Please select a bank."); return; }
    const acct = payoutAccountNumber.replace(/\D/g, "");
    if (!/^\d{10}$/.test(acct)) { setPayoutError("Enter a valid 10-digit account number."); return; }
    if (payoutAccountName.trim().length < 3) { setPayoutError("Enter the account name on the bank account."); return; }
    setPayoutBusy(true);
    try {
      if (payoutIsDefault) {
        const { error: clearErr } = await sb.from("payout_accounts").update({ is_default: false }).eq("user_id", userId);
        if (clearErr) throw clearErr;
      }
      const payload = {
        bank_code: payoutBank.code,
        bank_name: payoutBank.name,
        account_number: acct,
        account_name: payoutAccountName.trim(),
        is_default: payoutIsDefault,
        updated_at: new Date().toISOString(),
      };
      let opError: any = null;
      if (payoutEditId) {
        const r = await sb.from("payout_accounts").update(payload).eq("id", payoutEditId).eq("user_id", userId);
        opError = r.error;
      } else {
        const r = await sb.from("payout_accounts").insert({ user_id: userId, ...payload });
        opError = r.error;
      }
      if (opError) throw opError;
      resetPayoutForm();
      await loadPayouts();
      setPayoutNotice("Payout account saved.");
    } catch (err: any) {
      setPayoutError(err?.message || "Could not save your payout account.");
    } finally {
      setPayoutBusy(false);
    }
  }

  async function setDefaultPayout(acc: PayoutAccountRec) {
    const sb = supabaseBrowser();
    if (!sb || !userId || payoutBusy) return;
    setPayoutBusy(true);
    setPayoutError(null);
    setPayoutNotice(null);
    try {
      const { error: clearErr } = await sb.from("payout_accounts").update({ is_default: false }).eq("user_id", userId);
      if (clearErr) throw clearErr;
      const { error } = await sb.from("payout_accounts").update({ is_default: true }).eq("id", acc.id).eq("user_id", userId);
      if (error) throw error;
      await loadPayouts();
      setPayoutNotice("Default payout account updated.");
    } catch (err: any) {
      setPayoutError(err?.message || "Could not update your default payout account.");
    } finally {
      setPayoutBusy(false);
    }
  }

  async function deletePayoutAccount(acc: PayoutAccountRec) {
    const sb = supabaseBrowser();
    if (!sb || !userId || payoutBusy) return;
    setPayoutBusy(true);
    setPayoutError(null);
    setPayoutNotice(null);
    try {
      const { error } = await sb.from("payout_accounts").delete().eq("id", acc.id).eq("user_id", userId);
      if (error) throw error;
      const remaining = payoutAccounts.filter((a) => a.id !== acc.id);
      if (acc.is_default && remaining[0]) {
        await sb.from("payout_accounts").update({ is_default: true }).eq("id", remaining[0].id).eq("user_id", userId);
      }
      if (payoutEditId === acc.id) resetPayoutForm();
      await loadPayouts();
      setPayoutNotice("Payout account removed.");
    } catch (err: any) {
      setPayoutError(err?.message || "Could not remove that payout account.");
    } finally {
      setPayoutBusy(false);
    }
  }

  async function submitSupport(e: React.FormEvent) {
    e.preventDefault();
    setSupportError(null);
    setSupportNotice(null);
    const sb = supabaseBrowser();
    if (!sb || !userId) { setSupportError("Accounts are not configured on this site yet."); return; }
    if (supportSubject.trim().length < 4) { setSupportError("Please enter a short subject (at least 4 characters)."); return; }
    if (supportMessage.trim().length < 10) { setSupportError("Please describe your issue in at least 10 characters."); return; }
    setSupportBusy(true);
    try {
      const { data, error } = await sb
        .from("support_tickets")
        .insert({
          user_id: userId,
          category: supportCategory,
          subject: supportSubject.trim(),
          message: supportMessage.trim(),
          status: "open",
        })
        .select()
        .single();
      if (error) throw error;
      setSupportTickets((prev) => [data as SupportTicketRec, ...prev].slice(0, 10));
      setSupportSubject("");
      setSupportMessage("");
      setSupportNotice("Message sent. Our support team will reply on this ticket.");
    } catch (err: any) {
      setSupportError(err?.message || "Could not send your message. Please try again.");
    } finally {
      setSupportBusy(false);
    }
  }

  async function createApiKey(e: React.FormEvent) {
    e.preventDefault();
    setApiError(null);
    setApiNotice(null);
    setApiBusy(true);
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/developer/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ name: apiKeyName.trim() || "My API key" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not create an API key.");
      setCreatedApiKey(String(data.key || ""));
      setApiKeyName("");
      await loadApiKeys();
      setApiNotice("API key created. Copy it now — it will not be shown again.");
    } catch (err: any) {
      setApiError(err?.message || "Could not create an API key.");
    } finally {
      setApiBusy(false);
    }
  }

  async function revokeApiKey(id: string) {
    if (apiBusy) return;
    setApiBusy(true);
    setApiError(null);
    setApiNotice(null);
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/developer/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ action: "revoke", id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not revoke that API key.");
      await loadApiKeys();
      setApiNotice("API key revoked.");
    } catch (err: any) {
      setApiError(err?.message || "Could not revoke that API key.");
    } finally {
      setApiBusy(false);
    }
  }

  async function copyCreatedApiKey() {
    if (!createdApiKey) return;
    try {
      await navigator.clipboard.writeText(createdApiKey);
      setApiNotice("API key copied.");
    } catch {
      setApiError("Copy failed. Long-press the API key above to copy it manually.");
    }
  }

  async function logout() {
    const sb = supabaseBrowser();
    if (sb) await sb.auth.signOut();
    window.location.href = "/login";
  }

  // ---- shared fragments ------------------------------------------------------
  const alerts = (
    <>
      {notice && <div className="alert success">{notice}</div>}
    </>
  );

  // Every error message (main flow + profile sheets) shows as a popup.
  const popupError = error || kycError || pinError || payoutError || apiError || supportError || profError;
  const closePopupError = () => { setError(null); setKycError(null); setPinError(null); setPayoutError(null); setApiError(null); setSupportError(null); setProfError(null); };

const balanceText = showBalance ? formatNgn(balance) : "****";
  const earnedToday = txs
    .filter((tx) => (tx.kind === "refund" || tx.kind === "payme_in") && tx.status === "completed" && new Date(tx.createdAt).toDateString() === new Date().toDateString())
    .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
  const latestTx = txs[0];
  const homeBanners: HomeBanner[] = (() => {
    const raw = siteInfo?.homeBanners;
    if (Array.isArray(raw)) {
      const clean = raw.filter((b: any) => b && typeof b.imageUrl === "string" && b.imageUrl.trim());
      if (clean.length) return clean as HomeBanner[];
    }
    return DEFAULT_HOME_BANNERS;
  })();
  const slideIdx = Math.min(homeSlide, Math.max(homeBanners.length - 1, 0));
  const bannerAction = (link: HomeBanner["link"]) => {
    if (link === "wallet") { setView("wallet"); return; }
    if (link) goBuy(link as Category);
  };
  const homeSlides = homeBanners.map((b, i) => ({
    id: `banner-${i}`,
    title: b.title || "OnePlug promo",
    image: b.imageUrl,
    link: b.link,
  }));
  const walletCard = (withActions: boolean) => (
    <>
      <div className={`wallet-card${withActions ? " wc-home" : ""}`}>
        <div className="wc-top">
          <div>
            <div className="wc-label">
              <IconShield size={19} /> Available
              <button type="button" className="wc-eye" onClick={() => setShowBalance((v) => !v)} aria-label={showBalance ? "Hide balance" : "Show balance"}>
                {showBalance ? <IconEyeOff size={17} /> : <IconEye size={17} />}
              </button>
            </div>
            <button type="button" className="wc-balance wc-balance-btn" onClick={() => setShowBalance((v) => !v)} aria-label="Toggle balance visibility">
              {balanceText} <IconChevronRight size={19} />
            </button>
            <div className="wc-earned">Earned Today&nbsp; {showBalance ? formatNgn(earnedToday) : "****"}</div>
          </div>
          {withActions && (
            <button type="button" className="wc-add" onClick={() => goView("wallet")}>
              <span aria-hidden style={{ fontSize: "1.05rem", lineHeight: 1 }}>+</span> Add Money
            </button>
          )}
        </div>
      </div>
      {withActions && showRecentTx && latestTx && (
        <div className="wc-strip">
          <span className="wc-strip-txt">
            <span style={{ color: "#0aa573", display: "inline-flex", flexShrink: 0 }}><IconCheckCircle size={20} /></span>
            <span className="wc-strip-desc">{latestTx.description}</span>
            <span className="wc-strip-amt">{(latestTx.kind === "deposit" || latestTx.kind === "payme_in" || latestTx.kind === "refund") ? "+" : "−"}{formatNgn(latestTx.amount)}</span>
          </span>
          <button type="button" className="wc-strip-link" onClick={() => goView("history")}>
            Transactions <IconChevronRight size={15} />
          </button>
        </div>
      )}
    </>
  );

  const txRow = (tx: WalletTx) => (
    <div className="tx-item" key={tx.id + tx.reference} onClick={() => { setReceipt(tx); setCopied(false); }} style={{ cursor: "pointer" }}>
      <div className="tx-ava" style={{ background: CAT_COLOR[tx.category] || "#5b7a89" }}>{catIcon(tx.category, 19)}</div>
      <div className="tx-main">
        <div className="tx-title">{tx.description}</div>
        <div className="tx-sub">{formatNgn(tx.amount)}{tx.recipient ? ` for ${tx.recipient}` : ""}</div>
        <div className="tx-time">{timeAgo(tx.createdAt)}{tx.token || tx.pin ? ` · ${tx.pin ? "PIN available" : "Token available"}` : ""}</div>
        {tx.status === "pending" && (
          <button
            type="button" className="btn ghost sm"
            style={{ marginTop: 8 }}
            disabled={busy === "requery-" + tx.reference}
            onClick={async (e) => { e.stopPropagation(); const s = await requery(tx); setReceipt((p) => (p && p.reference === tx.reference ? { ...p, status: s as WalletTx["status"] } : p)); }}
          >
            {busy === "requery-" + tx.reference ? <><Spinner size={14} /> Rechecking</> : <><IconRefresh size={14} /> Recheck status</>}
          </button>
        )}
      </div>
      <div className="tx-side">
        <div className="tx-amt">{(tx.kind === "deposit" || tx.kind === "payme_in") ? "+" : "−"}{formatNgn(tx.amount)}</div>
        <span className={`tx-status st-${tx.status}`}>{tx.status.charAt(0).toUpperCase() + tx.status.slice(1)}</span>
        <span className="tx-time"><IconChevronRight size={14} /></span>
      </div>
    </div>
  );

  const buyHead = (title: string, sub?: string, sticky = false) => {
    const menuItems: { label: string; action: () => void }[] = !sticky ? []
      : title === "Wallet" ? [
          { label: "Scan QR code", action: () => openScan() },
          { label: "Transaction history", action: () => goView("history") },
        ]
      : title === "Transactions" ? [
          { label: "Clear filters", action: () => { setHistoryQuery(""); setHistoryStatus("all"); } },
          { label: "Notifications", action: () => goView("notifications") },
          { label: "My wallet", action: () => goView("wallet") },
        ]
      : title === "Profile" ? [
          { label: "Edit profile", action: () => openProfSheet("details") },
          { label: "Change PIN", action: () => openProfSheet("pin") },
          { label: "Contact support", action: () => openProfSheet("support") },
        ]
      : [];
    return (
      <div className={`buy-head${sticky ? " sticky-head" : ""}`}>
        <button type="button" className="back-btn" onClick={() => goView("home")} aria-label="Back home">
          {sticky ? <IconChevronLeft size={19} /> : <IconArrowLeft size={16} />}
        </button>
        <div className="buy-head-main">
          <h1>{title}</h1>
          {sub ? <div className="sub">{sub}</div> : null}
        </div>
        {sticky && menuItems.length > 0 && (
          <>
            <button
              type="button"
              className="buy-head-more"
              aria-label="More options"
              aria-haspopup="menu"
              aria-expanded={headMenuOpen}
              onClick={() => setHeadMenuOpen((o) => !o)}
            >
              <IconMoreVertical size={20} />
            </button>
            {headMenuOpen && (
              <>
                <div className="buy-head-backdrop" aria-hidden="true" onClick={() => setHeadMenuOpen(false)} />
                <div className="buy-head-menu" role="menu">
                  {menuItems.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      role="menuitem"
                      onClick={() => { setHeadMenuOpen(false); item.action(); }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </div>
    );
  };

  const phoneBar = (
    <div className="tpl-phonebar">
      <button type="button" className="tpl-net" onClick={() => setNetMenuOpen((o) => !o)} aria-label="Choose network">
        <img src={networkById(networkId).logo} alt={networkById(networkId).label} className="tpl-net-logo" style={{ width: 42, height: 42 }} />
        <IconChevronDown size={16} />
      </button>
      {netMenuOpen && (
        <div className="tpl-netmenu">
          {NETWORKS.map((n) => (
            <button type="button" key={n.id} onClick={() => { setNetworkId(n.id); setNetMenuOpen(false); }}>
              <img src={n.logo} alt={n.label} className="tpl-net-logo" style={{ width: 28, height: 28 }} />
              {n.label}
              {n.id === networkId && <span style={{ marginLeft: "auto", color: "var(--green-700)", display: "inline-flex" }}><IconCheck size={15} /></span>}
            </button>
          ))}
        </div>
      )}
      <span className="tpl-divider" />
      <input ref={phoneRef} className="tpl-phone" value={phone} onChange={(e) => onPhoneChange(e.target.value, setPhone, setNetworkId)} placeholder="Phone number" inputMode="tel" aria-label="Phone number" />
      <button type="button" className="tpl-contact" onClick={() => phoneRef.current?.focus()} aria-label="Phone contacts"><IconContact size={20} /></button>
    </div>
  );

  const profSheetShell = (title: string, body: React.ReactNode) => (
    <div className="modal-overlay" onClick={() => setProfSheet(null)}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxHeight: "82vh", overflowY: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <h2 style={{ fontSize: "1.12rem" }}>{title}</h2>
          <button type="button" className="btn ghost sm" onClick={() => setProfSheet(null)}>Close</button>
        </div>
        {body}
      </div>
    </div>
  );

const greetingName = (() => {
    const fromEmail = (userEmail.split("@")[0] || "").split(/[^a-zA-Z0-9]+/).filter(Boolean)[0] || "";
    const fromName = userName && !userName.includes("@") ? userName.trim().split(/\s+/)[0] : "";
    const raw = fromName || fromEmail || "there";
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  })();

  if (!ready) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="app-page">
      <div className="app-col">
        {view === "home" && (
        <div className="appbar">
          <button type="button" className="app-user" onClick={() => goView("more")} aria-label="Your profile">
            <span className="app-avatar-wrap">
              {userAvatar ? (
                <img className="app-avatar-img" src={userAvatar} alt="" referrerPolicy="no-referrer" />
              ) : (
                <span className="app-avatar" aria-hidden>{initial}</span>
              )}
              {badgeLevel && <VerificationBadge level={badgeLevel} size={20} overlay />}
            </span>
            <span className="app-hi">Hi, {greetingName}</span>
          </button>
          <nav className="app-nav">
            <button type="button" className={navActive.home ? "active" : ""} onClick={() => goView("home")}><IconHome size={17} /> Home</button>
            <button type="button" className={navActive.wallet ? "active" : ""} onClick={() => goView("wallet")}><IconWallet size={17} /> Wallet</button>
            <button type="button" className={navActive.history ? "active" : ""} onClick={() => goView("history")}><IconList size={17} /> History</button>
            <button type="button" className={navActive.profile ? "active" : ""} onClick={() => goView("more")}><IconUser size={17} /> Profile</button>
          </nav>
          <div className="appbar-actions">
            <button type="button" className="notif-btn" onClick={() => openProfSheet("support")} aria-label="Help and support">
              <IconHeadset size={20} />
              <span className="help-badge">HELP</span>
            </button>
            <button type="button" className="notif-btn" onClick={openScan} aria-label="Scan QR code">
              <IconScanQr size={20} />
            </button>
            <button type="button" className="notif-btn" onClick={() => goView("notifications")} aria-label="Notifications">
              <IconBell size={20} />
              {pendingCount > 0 && <span className="notif-badge">{pendingCount}</span>}
            </button>
          </div>
        </div>
        )}

        {view === "home" && (
          <>
{walletCard(true)}

            {siteInfo?.website?.announcement?.enabled && siteInfo.website.announcement.text && (
              <div className="site-announce">{siteInfo.website.announcement.text}</div>
            )}
            {siteInfo?.platform?.maintenanceMode && (
              <div className="site-announce warn">{siteInfo.platform.maintenanceMessage}</div>
            )}
            {alerts}

            <div className="section-head"><h3>Quick Actions</h3></div>
            <div className="qa-grid">
              {CATEGORIES.filter((c) => tileVisible(c.id)).map((c) => (
                <button type="button" className="qa-tile" key={c.id} onClick={() => goBuy(c.id)}>
                  <div className="qa-icon" style={{ background: CAT_COLOR[c.id] }}>{catIcon(c.id, 20)}</div>
                  <span>{c.label}</span>
                </button>
              ))}
              {tileVisible("nin-slip") && (
              <button type="button" className="qa-tile" onClick={() => { setNinError(null); setNinResult(null); setProfSheet("idverify"); }}>
                <div className="qa-icon" style={{ background: "#0e7490" }}><IconShield size={20} /></div>
                <span>ID Verify</span>
              </button>
              )}
              <button type="button" className="qa-tile" onClick={() => goView("betting")}>
                <div className="qa-icon" style={{ background: "#db2777" }}><IconGift size={20} /></div>
                <span>Betting</span>
              </button>
              <button type="button" className="qa-tile" onClick={() => goView("services")}>
                <div className="qa-icon" style={{ background: "#334155" }}><IconGrid size={20} /></div>
                <span>More</span>
              </button>
            </div>

            <div className="promo-card">
              <div>
                <h4 style={{ display: "flex", alignItems: "center", gap: 8 }}><IconGift size={18} /> Refer &amp; earn</h4>
                <p>Share your invite link.</p>
              </div>
              <button type="button" className="btn sm" style={{ background: "#fff", color: "#0a3524", flexShrink: 0 }} onClick={copyInvite}>
                <IconCopy size={15} /> Copy link
              </button>
            </div>

            <section
              className="home-slides"
              aria-roledescription="carousel"
              aria-label="OnePlug highlights"
              onPointerEnter={() => setHomeSlidePaused(true)}
              onPointerLeave={() => setHomeSlidePaused(false)}
              onFocus={() => setHomeSlidePaused(true)}
              onBlur={() => setHomeSlidePaused(false)}
            >
              <div className="home-slides-track" style={{ transform: `translateX(-${slideIdx * 100}%)` }}>
                {homeSlides.map((slide, index) => (
                  <article
                    key={slide.id}
                    className="home-slide home-slide-banner"
                    aria-hidden={index !== slideIdx}
                    aria-roledescription="slide"
                    aria-label={`${index + 1} of ${homeSlides.length}: ${slide.title}`}
                  >
                    {slide.link ? (
                      <button
                        type="button"
                        className="home-slide-banner-btn"
                        onClick={() => bannerAction(slide.link)}
                        tabIndex={index === slideIdx ? 0 : -1}
                        aria-label={slide.title}
                      >
                        <img className="home-slide-banner-img" src={slide.image} alt={slide.title} loading={index === 0 ? "eager" : "lazy"} draggable={false} />
                      </button>
                    ) : (
                      <img className="home-slide-banner-img" src={slide.image} alt={slide.title} loading={index === 0 ? "eager" : "lazy"} draggable={false} />
                    )}
                  </article>
                ))}
              </div>
              <div className="home-slide-dots" aria-label="Choose banner">
                {homeSlides.map((slide, index) => (
                  <button
                    key={slide.id}
                    type="button"
                    className={index === slideIdx ? "on" : ""}
                    onClick={() => setHomeSlide(index)}
                    aria-label={`Show: ${slide.title}`}
                    aria-current={index === slideIdx ? "true" : undefined}
                  />
                ))}
              </div>
            </section>
          </>
        )}

        {view === "buy" && (
          <div className="buy-bleed">
            <div className="tpl-inner">
              <div className="tpl-head">
                <button type="button" className="tpl-back" onClick={() => goView("home")} aria-label="Back home"><IconChevronLeft size={26} /></button>
                <div className="tpl-title">{tab === "data" ? "Mobile Data" : activeCategory.label}</div>
                <button type="button" className="tpl-history" onClick={() => goView("history")}>History</button>
              </div>

              {alerts}

              {(tab === "airtime" || tab === "data") && phoneBar}

              <div className="tpl-card">
                {tab === "airtime" && (
                  <form onSubmit={(e) => { e.preventDefault(); if (!phone || phone.replace(/\D/g, "").length < 10) { flashError("Enter a valid phone number."); return; } const amt = Number(airtimeAmount); if (!checkBalance(amt)) return; const n = networkById(networkId); buy({ serviceID: n.airtimeServiceId, phone, amount: amt }, "airtime", `Airtime — ${n.label} ${formatNgn(amt)} to ${phone}`, phone, n.label); }}>
                    <h3 className="tpl-card-title">Top up</h3>
                    <div className="amt-grid">
                      {[50, 100, 200, 500, 1000, 2000].map((a) => (
                        <button type="button" key={a} className={`amt-tile${Number(airtimeAmount) === a ? " selected" : ""}`} onClick={() => setAirtimeAmount(String(a))}>{formatNgn(a)}</button>
                      ))}
                    </div>
                    <div className="pay-row">
                      <label className="pay-amount"><span>₦</span><input type="number" min={50} inputMode="numeric" value={airtimeAmount} onChange={(e) => setAirtimeAmount(e.target.value)} placeholder="50 - 500,000" aria-label="Amount in naira" /></label>
                      <button type="submit" className={`pay-btn${airtimeValid ? " ready" : ""}`} disabled={busy === "airtime" || !airtimeValid}>{busy === "airtime" ? <><Spinner size={16} />Processing</> : "Pay"}</button>
                    </div>
                    <p className="hint" style={{ marginTop: 12 }}>Paid from your wallet · Balance: <b>{formatNgn(balance)}</b></p>
                  </form>
                )}

                {tab === "data" && (
                  <form onSubmit={(e) => { e.preventDefault(); if (!selectedDataPlan) { flashError("Select a data plan first."); return; } if (!phone || phone.replace(/\D/g, "").length < 10) { flashError("Enter a valid phone number."); return; } if (!checkBalance(selectedDataPlan.amount)) return; const n = networkById(networkId); buy({ serviceID: n.dataServiceId, phone, amount: selectedDataPlan.amount, variation_code: selectedDataPlan.code }, "data", `Data — ${selectedDataPlan.name} to ${phone}`, phone, n.label); }}>
                    <div className="tpl-sec-head">
                      <h3>Data Plans</h3>
                      <div className="view-toggle">
                        <button type="button" aria-label="Grid view" className={planView === "grid" ? "active" : ""} onClick={() => setPlanView("grid")}><IconGrid size={19} /></button>
                        <button type="button" aria-label="List view" className={planView === "list" ? "active" : ""} onClick={() => setPlanView("list")}><IconList size={19} /></button>
                      </div>
                    </div>
                    <div className="plan-tabs">
                      {PLAN_TABS.map((t) => (
                        <button type="button" key={t.id} className={`plan-tab${planTab === t.id ? " active" : ""}`} onClick={() => setPlanTab(t.id)}>{t.label}</button>
                      ))}
                    </div>
                    {filteredDataPlans.length === 0 ? (
                      plansLoading && !dataPlans.length ? <PlanSkeleton /> : <p className="muted small" style={{ marginTop: 14 }}>{dataPlans.length ? "No plans here. Try HOT." : "Plans unavailable. Try again shortly."}</p>
                    ) : planView === "grid" ? (
                      <div className="plan-grid">
                        {filteredDataPlans.map((pl) => { const sz = planSize(pl.name); return (
                          <button type="button" key={pl.code} className={`plan-card${pl.code === planCode ? " selected" : ""}`} onClick={() => setPlanCode(pl.code)}>
                            <div><span className="sz">{sz.value}</span><span className="unit">{sz.unit}</span></div>
                            <div className="val">{planValidity(pl.name) || pl.name}</div>
                            {isSmePlan(pl) && <div><span className="sme-badge">SME</span></div>}
                            <div className="price">{formatNgn(pl.amount)}</div>
                          </button> ); })}
                      </div>
                    ) : (
                      <div className="plan-list">
                        {filteredDataPlans.map((pl) => { const sz = planSize(pl.name); return (
                          <button type="button" key={pl.code} className={`plan-row${pl.code === planCode ? " selected" : ""}`} onClick={() => setPlanCode(pl.code)}>
                            <span style={{ fontWeight: 500, minWidth: 0 }}>{sz.value}{sz.unit} <span style={{ fontWeight: 400, color: "#6b7f75", fontSize: ".82rem" }}>{planValidity(pl.name) || pl.name}</span></span>
                            {isSmePlan(pl) && <span className="sme-badge">SME</span>}
                            <span style={{ fontWeight: 500, flexShrink: 0 }}>{formatNgn(pl.amount)}</span>
                          </button> ); })}
                      </div>
                    )}
                    {plansLoading && dataPlans.length > 0 && <LoadingRow compact label="Updating plans" />}
                    <div className="summary-row total" style={{ marginTop: 16 }}><span>Total</span><span>{selectedDataPlan ? formatNgn(selectedDataPlan.amount) : "—"}</span></div>
                    <button className="btn block" disabled={busy === "data" || !selectedDataPlan} style={{ marginTop: 12 }}>{busy === "data" ? <><Spinner size={16} /> Processing…</> : "Buy Data"}</button>
                  </form>
                )}

                {tab === "cable" && (
                  <form onSubmit={(e) => { e.preventDefault(); if (!cableCustomer) { flashError("Verify IUC first."); return; } if (!selectedCablePlan) { flashError("Select a subscription plan."); return; } if (!checkBalance(selectedCablePlan.amount)) return; buy({ serviceID: cableProvider.serviceId, phone: cablePhone, amount: selectedCablePlan.amount, variation_code: selectedCablePlan.code, billersCode: iuc.trim() }, "cable", `${cableProvider.label} — ${selectedCablePlan.name} for ${iuc.trim()}`, iuc.trim(), cableProvider.label); }}>
                    <h3 className="tpl-card-title" style={{ marginBottom: 14 }}>{cableProvider.label} Subscription</h3>
                    <div className="field">
                      <label>Provider</label>
                      <div className="prov-row">
                        {CABLE_PROVIDERS.map((c) => (
                          <button type="button" key={c.id} className={`prov-chip${c.id === cableId ? " selected" : ""}`} onClick={() => { if (c.id !== cableId) setCableCustomer(""); setCableId(c.id); }} aria-label={c.label}>
                            <img src={c.logo} alt={c.label} className="prov-logo" />
                            <span>{c.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="field">
                      <label>IUC / Smart Card Number</label>
                      <div className="verify-row">
                        <input className="input" required value={iuc} onChange={(e) => { setIuc(e.target.value); setCableCustomer(""); }} placeholder="e.g. 1234567890" inputMode="numeric" />
                        <button type="button" className="btn ghost" disabled={busy === "verify"} onClick={() => verify(cableProvider.serviceId, iuc, setCableCustomer)}>{busy === "verify" ? <><Spinner size={15} /> Checking</> : "Verify IUC"}</button>
                      </div>
                      {cableCustomer && <div className="verified-note" style={{ display: "flex", alignItems: "center", gap: 6 }}><IconCheck size={15} /> {cableCustomer}</div>}
                    </div>
                    <div className="field">
                      <label>Plan</label>
                      {cablePlans.length ? (
                        <div className="plan-list" style={{ marginTop: 2 }}>
                          {cablePlans.map((pl) => (
                            <button type="button" key={pl.code} className={`plan-row${pl.code === cablePlanCode ? " selected" : ""}`} onClick={() => setCablePlanCode(pl.code)}>
                              <span style={{ fontWeight: 400, minWidth: 0, overflowWrap: "anywhere" }}>{pl.name}</span>
                              <span style={{ fontWeight: 500, flexShrink: 0 }}>{formatNgn(pl.amount)}</span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        plansLoading ? <PlanSkeleton /> : <p className="muted small">Plans unavailable. Try again shortly.</p>
                      )}
                    </div>
                    <div className="field">
                      <label>Phone Number (receipt)</label>
                      <input className="input" required value={cablePhone} onChange={(e) => setCablePhone(e.target.value)} placeholder="0803…" inputMode="tel" />
                    </div>
                    {plansLoading && cablePlans.length > 0 && <LoadingRow compact label="Updating plans" />}
                    <div className="summary-row total"><span>Total</span><span>{selectedCablePlan ? formatNgn(selectedCablePlan.amount) : "—"}</span></div>
                    <button className="btn block" disabled={busy === "cable"} style={{ marginTop: 12 }}>{busy === "cable" ? <><Spinner size={16} /> Processing…</> : `Renew ${cableProvider.label}`}</button>
                  </form>
                )}

                {tab === "electricity" && (
                  <form onSubmit={(e) => { e.preventDefault(); if (!meterCustomer) { flashError("Verify meter first."); return; } const amt = Number(elecAmount); if (!checkBalance(amt)) return; buy({ serviceID: disco.serviceId, phone: elecPhone, amount: amt, billersCode: meter.trim(), meterType }, "electricity", `Electricity — ${disco.label.split(" — ")[0]} ${meterType} meter ${meter.trim()}`, meter.trim(), disco.label); }}>
                    <h3 className="tpl-card-title" style={{ marginBottom: 14 }}>Electricity Payment</h3>
                    <div className="field">
                      <label>Distribution Company (DISCO)</label>
                      <select className="input" value={discoId} onChange={(e) => { setDiscoId(e.target.value); setMeterCustomer(""); }}>
                        {DISCOS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                      </select>
                      {discoId === "ibedc" && <div className="hint">IBEDC serves Ibadan &amp; Oyo State.</div>}
                    </div>
                    <div className="grid2">
                      <div className="field">
                        <label>Meter Number</label>
                        <input className="input" required value={meter} onChange={(e) => { setMeter(e.target.value); setMeterCustomer(""); }} placeholder="11 digits" inputMode="numeric" />
                      </div>
                      <div className="field">
                        <label>Meter Type</label>
                        <select className="input" value={meterType} onChange={(e) => { setMeterType(e.target.value as "prepaid" | "postpaid"); setMeterCustomer(""); }}>
                          <option value="prepaid">Prepaid (token)</option>
                          <option value="postpaid">Postpaid (bill payment)</option>
                        </select>
                      </div>
                    </div>
                    <button type="button" className="btn ghost sm" disabled={busy === "verify"} onClick={() => verify(disco.serviceId, meter, setMeterCustomer, meterType)} style={{ marginBottom: 12 }}>
                      {busy === "verify" ? <><Spinner size={15} /> Verifying</> : "Verify Meter"}
                    </button>
                    {meterCustomer && <div className="small" style={{ color: "var(--green-700)", fontWeight: 500, marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}><IconCheck size={15} /> {meterCustomer}</div>}
                    <div className="field" style={{ marginBottom: 0 }}>
                      <label>Amount (₦)</label>
                      <input className="input" required type="number" min={100} value={elecAmount} onChange={(e) => setElecAmount(e.target.value)} />
                    </div>
                    <div className="amt-grid" style={{ marginTop: 12 }}>
                      {[500, 1000, 2000, 5000, 10000, 20000].map((a) => (
                        <button type="button" key={a} className={`amt-tile${Number(elecAmount) === a ? " selected" : ""}`} onClick={() => setElecAmount(String(a))}>{formatNgn(a)}</button>
                      ))}
                    </div>
                    <div className="field">
                      <label>Phone Number (token receipt)</label>
                      <input className="input" required value={elecPhone} onChange={(e) => setElecPhone(e.target.value)} placeholder="0803…" inputMode="tel" />
                    </div>
                    <div className="summary-row total"><span>Total</span><span>{formatNgn(Number(elecAmount || 0))}</span></div>
                    <button className="btn block" disabled={busy === "electricity"} style={{ marginTop: 12 }}>{busy === "electricity" ? <><Spinner size={16} /> Processing…</> : meterType === "prepaid" ? "Buy Electricity Token" : "Pay Electricity Bill"}</button>
                  </form>
                )}

                {tab === "exam" && (
                  <form onSubmit={(e) => { e.preventDefault(); if (!selectedExamPlan) { flashError(`${exam.label} is not available from VTPass right now.`); return; } if (examId === "jamb" && jambVerifiedFor !== `${jambCode}|${selectedExamPlan.code}`) { flashError("Verify JAMB profile code first."); return; } if (!checkBalance(selectedExamPlan.amount)) return; buy({ serviceID: exam.serviceId, phone: examId === "jamb" ? examPhone : examRef.trim(), amount: selectedExamPlan.amount, variation_code: selectedExamPlan.code, billersCode: examId === "jamb" ? jambCode : examRef.trim() }, "exam", `Exam PIN — ${exam.label} (${examRef.trim()})`, examRef.trim(), exam.label); }}>
                    <h3 className="tpl-card-title" style={{ marginBottom: 14 }}>Buy Exam PIN</h3>
                    <div className="field">
                      <label>Exam Body</label>
                      <select className="input" value={examId} onChange={(e) => setExamId(e.target.value)}>
                        {EXAMS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                      </select>
                      <div className="hint">{exam.hint}</div>
                    </div>
                    {examPlansSource === "live" && selectedExamPlan ? (
                      examPlans.length > 1 ? (
                        <div className="field">
                          <label>{exam.label} PIN Type</label>
                          <select className="input" value={selectedExamPlan.code} onChange={(e) => { setExamPlanCode(e.target.value); setJambCandidate(""); setJambVerifiedFor(""); }}>
                            {examPlans.map((p) => <option key={p.code} value={p.code}>{p.name} — {formatNgn(p.amount)}</option>)}
                          </select>
                        </div>
                      ) : (
                        <div className="summary-row"><span>Selected PIN</span><span>{selectedExamPlan.name} — {formatNgn(selectedExamPlan.amount)}</span></div>
                      )
                    ) : examPlansSource === "catalogue" ? (
                      <div className="alert error">{exam.label} is not available from VTPass right now. Please choose WAEC or JAMB.</div>
                    ) : (
                      <LoadingRow label={`Loading ${exam.label} PIN options`} />
                    )}
                    <div className="field">
                      <label>{examId === "jamb" ? "JAMB Profile ID" : "Phone Number to deliver PIN to"}</label>
                      <input className="input" required value={examRef} onChange={(e) => { const v = e.target.value; setExamRef(v); if (jambVerifiedFor.split("|")[0] !== v.trim()) { setJambCandidate(""); setJambVerifiedFor(""); } }} placeholder={examId === "jamb" ? "e.g. 1234567890AB" : "0803…"} />
                      {examId === "jamb" && (
                        <div style={{ marginTop: 10 }}>
                          <button type="button" className="btn ghost" disabled={busy === "verify" || !examRef.trim() || !selectedExamPlan} onClick={verifyJamb}>{busy === "verify" ? <><Spinner size={15} /> Verifying</> : "Verify Profile Code"}</button>
                          {jambCandidate && jambVerifiedFor.startsWith(`${jambCode}|`) ? (
                            <div className="verified-note" style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10 }}><IconCheck size={15} /> Candidate: {jambCandidate}</div>
                          ) : (
                            <p className="hint" style={{ marginTop: 8 }}>Tap “Verify Profile Code” first.</p>
                          )}
                        </div>
                      )}
                    </div>
                    {examId === "jamb" && (
                      <div className="field">
                        <label>Phone Number</label>
                        <input className="input" required value={examPhone} onChange={(e) => setExamPhone(e.target.value)} placeholder="0803…" inputMode="tel" />
                      </div>
                    )}
                    <div className="summary-row total"><span>Total</span><span>{selectedExamPlan ? formatNgn(selectedExamPlan.amount) : "Unavailable"}</span></div>
                    <button className="btn block" disabled={busy === "exam" || !selectedExamPlan} style={{ marginTop: 12 }}>{busy === "exam" ? <><Spinner size={16} /> Processing…</> : `Buy ${exam.label} PIN`}</button>
                  </form>
                )}
              </div>
            </div>
          </div>
        )}

        {view === "wallet" && (
          <>
            {buyHead("Wallet", undefined, true)}
            {walletCard(false)}
            {alerts}
            <div style={{ height: 16 }} />
            {palmPay && (palmPay.configured || palmPay.account?.accountNumber) && (
              <>
                <div className="sheet-card" style={{ maxWidth: 680, margin: "0 auto" }}>
                  <h3 style={{ fontSize: "1.05rem", marginBottom: 6 }}>My PalmPay Account</h3>
                  {palmPay.account?.accountNumber ? (
                    <>
                      <div className="summary-row"><span>Bank</span><span>PalmPay</span></div>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, margin: "10px 0" }}>
                        <div>
                          <div className="small muted">Account number</div>
                          <div style={{ fontSize: "1.15rem", fontWeight: 600, letterSpacing: "0.04em" }}>{palmPay.account.accountNumber}</div>
                        </div>
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={async () => {
                            try { await navigator.clipboard.writeText(palmPay.account.accountNumber); setPalmCopied(true); setTimeout(() => setPalmCopied(false), 2000); } catch { setPalmNotice("Copy failed — long-press the number to copy it."); }
                          }}
                        >
                          <IconCopy size={14} /> {palmCopied ? "Copied" : "Copy"}
                        </button>
                      </div>
                      {palmPay.account.accountName && <div className="summary-row"><span>Account name</span><span>{palmPay.account.accountName}</span></div>}
                      <div className="summary-row"><span>Status</span><span>{palmPay.account.status || "Enabled"}</span></div>
                    </>
                  ) : !palmPay.kycVerified ? (
                    <button type="button" className="btn block" onClick={() => openProfSheet("kyc")}>Verify KYC</button>
                  ) : (
                    <button type="button" className="btn block" disabled={palmBusy} onClick={createPalmPayAccount}>
                      {palmBusy ? <><Spinner size={16} /> Creating…</> : "Create my PalmPay account"}
                    </button>
                  )}
                  {palmNotice && <div className="small" style={{ color: "#b42318", marginTop: 10 }}>{palmNotice}</div>}
                </div>
                <div style={{ height: 14 }} />
              </>
            )}
            {dva && ((dva.configured && dva.gatewayEnabled) || dva.account?.accountNumber) && (
              <>
                <div className="sheet-card" style={{ maxWidth: 680, margin: "0 auto" }}>
                  <h3 style={{ fontSize: "1.05rem", marginBottom: 6 }}>Bank Transfer – Dedicated Account</h3>
                  {dva.account?.accountNumber ? (
                    <>
                      <div className="summary-row"><span>Bank</span><span>{dva.account.bankName || "Paystack"}</span></div>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, margin: "10px 0" }}>
                        <div>
                          <div className="small muted">Account number</div>
                          <div style={{ fontSize: "1.15rem", fontWeight: 600, letterSpacing: "0.04em" }}>{dva.account.accountNumber}</div>
                        </div>
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={async () => {
                            try { await navigator.clipboard.writeText(dva.account.accountNumber); setDvaCopied(true); setTimeout(() => setDvaCopied(false), 2000); } catch { setDvaNotice("Copy failed — long-press the number to copy it."); }
                          }}
                        >
                          <IconCopy size={14} /> {dvaCopied ? "Copied" : "Copy"}
                        </button>
                      </div>
                      {dva.account.accountName && <div className="summary-row"><span>Account name</span><span>{dva.account.accountName}</span></div>}
                      <div className="summary-row"><span>Status</span><span>{dva.account.status === "active" ? "Enabled" : dva.account.status}</span></div>
                      <p className="small muted" style={{ marginTop: 10 }}>
                        Transfer any amount (minimum {formatNgn(Number(dva.limits?.minFundingNgn || 100))}{Number(dva.limits?.maxFundingNgn || 0) > 0 ? `, maximum ${formatNgn(Number(dva.limits.maxFundingNgn))}` : ""}) to this account from any bank app. Your wallet is credited automatically once the transfer is confirmed — usually within a few minutes.
                      </p>
                      {dva.recent?.length > 0 && (
                        <div style={{ marginTop: 12 }}>
                          <div className="small muted" style={{ marginBottom: 6 }}>Recent funding</div>
                          {dva.recent.map((t: any) => (
                            <div className="summary-row" key={t.id}>
                              <span>{new Date(t.paidAt || t.createdAt).toLocaleString("en-NG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                              <span>{formatNgn(Number(t.amount))} · {t.status === "completed" ? "Successful" : t.status === "failed" ? "Failed" : "Pending"}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      <button type="button" className="btn ghost block" style={{ marginTop: 12 }} disabled={dvaBusy} onClick={requeryDva}>
                        {dvaBusy ? <><Spinner size={16} /> Checking…</> : "Check for pending transfers"}
                      </button>
                    </>
                  ) : (
                    <>
                      <p className="small muted" style={{ marginBottom: 12 }}>
                        Generate your permanent bank account number. Transfer to it from any bank app and your wallet is credited automatically. Minimum {formatNgn(Number(dva.limits?.minFundingNgn || 100))}{Number(dva.limits?.maxFundingNgn || 0) > 0 ? `, maximum ${formatNgn(Number(dva.limits.maxFundingNgn))}` : ""}.
                      </p>
                      <button type="button" className="btn block" disabled={dvaBusy} onClick={createDvaAccount}>
                        {dvaBusy ? <><Spinner size={16} /> Generating…</> : "Generate Account"}
                      </button>
                    </>
                  )}
                  {dvaNotice && <div className="small" style={{ color: "#b42318", marginTop: 10 }}>{dvaNotice}</div>}
                </div>
                <div style={{ height: 14 }} />
              </>
            )}
            <div className="sheet-card" style={{ maxWidth: 680, margin: "0 auto" }}>
              <h3 style={{ fontSize: "1.05rem", marginBottom: 6 }}>Fund Wallet</h3>
              
              <div className="method-row selected">
                <div className="method-ico"><img src="/logos/paystack.png" alt="Paystack" style={{ width: 38, height: 38, objectFit: "contain", display: "block" }} /></div>
                <div className="method-main">
                  <b>Paystack</b>
                  <span>Min ₦100 · Instant</span>
                </div>
                <span style={{ color: "var(--green-700)", display: "inline-flex" }}><IconCheck size={18} /></span>
              </div>
              <div className="field" style={{ marginTop: 14 }}>
                <label>Amount (₦)</label>
                <input className="input" type="number" min={100} value={fundAmount} onChange={(e) => setFundAmount(e.target.value)} />
              </div>
              <div className="quick-amounts">{[100, 500, 1000, 2000, 5000, 10000].map((a) => <button type="button" key={a} onClick={() => setFundAmount(String(a))}>₦{a.toLocaleString()}</button>)}</div>
              <button className="btn block" disabled={busy === "fund"} onClick={fundWallet}>
                {busy === "fund" ? <><Spinner size={16} /> Processing…</> : "Fund with Paystack"}
              </button>
                          </div>
            <div style={{ height: 14 }} />
            <button type="button" className="list-row" onClick={openScan}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}><IconScanQr size={17} /> Scan QR code</span><span className="v">PayMe ›</span>
            </button>
            <div style={{ height: 14 }} />
            <button type="button" className="list-row" onClick={() => goView("history")}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}><IconReceipt size={17} /> Transaction history</span><span className="v">{txs.length} record{txs.length === 1 ? "" : "s"} ›</span>
            </button>
          </>
        )}

        {view === "history" && (
          <>
            {buyHead("Transactions", hasHistoryFilters ? `${filteredTxs.length} of ${txs.length} record${txs.length === 1 ? "" : "s"}` : `${txs.length} record${txs.length === 1 ? "" : "s"}`, true)}
            {alerts}
            <div style={{ display: "flex", gap: 9, marginBottom: 14, maxWidth: 1200, marginLeft: "auto", marginRight: "auto" }}>
              <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
                <span style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "#7d99a5", display: "inline-flex" }}><IconSearch size={16} /></span>
                <input className="input" style={{ paddingLeft: 42 }} placeholder="Search by service, reference or number…" value={historyQuery} onChange={(e) => setHistoryQuery(e.target.value)} />
              </div>
              <div className="tx-filter-wrap">
                <button type="button" className={`tx-filter-btn${historyStatus !== "all" ? " active" : ""}`} aria-label="Filter by status" aria-haspopup="menu" aria-expanded={historyMenuOpen} onClick={() => setHistoryMenuOpen((o) => !o)}>
                  <IconFilter size={18} />
                  {historyStatus !== "all" && <span className="tx-filter-dot" />}
                </button>
                {historyMenuOpen && (
                  <>
                    <div className="tx-filter-backdrop" onClick={() => setHistoryMenuOpen(false)} />
                    <div className="tx-filter-menu" role="menu" aria-label="Filter by status">
                      {historyStatusOptions.map((o) => (
                        <button key={o.id} type="button" role="menuitemradio" aria-checked={historyStatus === o.id} className={`tx-filter-opt${historyStatus === o.id ? " active" : ""}`} onClick={() => { setHistoryStatus(o.id); setHistoryMenuOpen(false); }}>
                          <span>{o.label}</span>
                          {historyStatus === o.id && <IconCheck size={15} />}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
            <div className="tx-list" style={{ maxWidth: 1200 }}>
              {filteredTxs.length === 0 ? (
                <div className="empty">{txs.length === 0 ? "No transactions yet." : "No transactions found."}</div>
              ) : (
                filteredTxs.map(txRow)
              )}
            </div>
          </>
        )}

        {view === "notifications" && (
          <div className="notif-page">
            <div className="notif-head">
              <button type="button" className="notif-back" onClick={() => goView("home")} aria-label="Back home">
                <IconChevronLeft size={23} />
              </button>
              <h1 className="notif-title">Notifications</h1>
              <button type="button" className="notif-back" onClick={() => setNotifMenuOpen((o) => !o)} aria-label="More options" aria-haspopup="menu" aria-expanded={notifMenuOpen}>
                <IconMoreVertical size={21} />
              </button>
              {notifMenuOpen && (
                <div className="notif-menu" role="menu">
                  <button type="button" onClick={() => { setNotifMenuOpen(false); goView("history"); }}>Transaction history</button>
                  <button type="button" onClick={() => { setNotifMenuOpen(false); goView("wallet"); }}>My wallet</button>
                </div>
              )}
            </div>

            <div className="notif-filters" role="tablist" aria-label="Notification types">
              {([["all", "Transactions"], ["services", "Services"], ["activities", "Activities"]] as const).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={notifFilter === k}
                  className={`notif-pill${notifFilter === k ? " active" : ""}`}
                  onClick={() => setNotifFilter(k)}
                >
                  {label}
                </button>
              ))}
            </div>

            {(() => {
              const items = txs.filter((t) =>
                notifFilter === "all" ? true : notifFilter === "services" ? t.kind === "purchase" : t.kind !== "purchase",
              );
              if (items.length === 0) {
                return (
                  <div className="notif-empty">
                    <span className="notif-empty-ico"><IconBell size={26} /></span>
                    <h2>{txs.length === 0 ? "No notifications yet" : "Nothing here yet"}</h2>
                    <p>{txs.length === 0 ? "Purchases, funding and refunds will appear here." : "No notifications in this category yet."}</p>
                  </div>
                );
              }
              const fmtTime = (iso: string) => {
                const d = new Date(iso);
                const now = new Date();
                const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
                const time = d.toLocaleTimeString("en-GB", { hour12: false });
                if (d.getTime() >= startToday) return `Today ${time}`;
                if (d.getTime() >= startToday - 86400000) return `Yesterday ${time}`;
                const day = d.getDate();
                const suffix = day % 10 === 1 && day !== 11 ? "st" : day % 10 === 2 && day !== 12 ? "nd" : day % 10 === 3 && day !== 13 ? "rd" : "th";
                return `${d.toLocaleString("en-US", { month: "short" })} ${day}${suffix}, ${time}`;
              };
              const notifTitle = (t: WalletTx) => {
                if (t.kind === "deposit") return "Wallet Funding";
                if (t.kind === "payme_in") return "PayMe Received";
                if (t.kind === "payme_out") return "PayMe Sent";
                if (t.kind === "refund") return "Refund Received";
                const byCat: Record<string, string> = {
                  airtime: "Airtime Purchase", data: "Data Purchase", cable: "Cable Subscription",
                  electricity: "Electricity Purchase", exam: "Exam PIN Purchase", wallet: "Wallet Purchase",
                };
                return byCat[t.category] || "Purchase";
              };
              const notifIcon = (t: WalletTx) => {
                if (t.kind === "deposit") return { color: "#14b8a6", icon: <IconWallet size={18} /> };
                if (t.kind === "payme_in") return { color: "#0e9f6e", icon: <IconScanQr size={18} /> };
                if (t.kind === "payme_out") return { color: "#6941c6", icon: <IconSend size={18} /> };
                if (t.kind === "refund") return { color: "#067647", icon: <IconRefresh size={18} /> };
                return { color: CAT_COLOR[t.category] || "#5b7a89", icon: catIcon(t.category, 18) };
              };
              return items.map((tx) => {
                const nic = notifIcon(tx);
                const statusWord = tx.status.charAt(0).toUpperCase() + tx.status.slice(1);
                const body = `${tx.description} · ${formatNgn(tx.amount)}${tx.recipient ? ` for ${tx.recipient}` : ""} · ${statusWord}${tx.pin ? " · PIN in receipt" : tx.token ? " · Token in receipt" : ""}`;
                return (
                  <button
                    key={tx.id + tx.reference}
                    type="button"
                    className="notif-card"
                    onClick={() => { setReceipt(tx); setCopied(false); }}
                  >
                    <div className="notif-card-top">
                      <span className="notif-ico" style={{ border: `1.5px solid ${nic.color}`, color: nic.color }}>
                        {nic.icon}
                        {tx.status === "pending" && <span className="notif-dot" />}
                      </span>
                      <h3>{notifTitle(tx)}</h3>
                    </div>
                    <p>{body}</p>
                    {tx.status === "pending" && (
                      <span
                        role="button"
                        tabIndex={0}
                        className="btn ghost sm notif-recheck"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const st = await requery(tx);
                          setReceipt((prev) => (prev && prev.reference === tx.reference ? { ...prev, status: st as WalletTx["status"] } : prev));
                        }}
                        onKeyDown={(e) => { if (e.key === "Enter") e.stopPropagation(); }}
                      >
                        <IconRefresh size={14} /> Recheck status
                      </span>
                    )}
                    <div className="notif-card-foot">
                      <span>{fmtTime(tx.createdAt)}</span>
                      <span className="notif-view">View <IconChevronRight size={14} /></span>
                    </div>
                  </button>
                );
              });
            })()}
          </div>
        )}

        {view === "betting" && (
          <>
            {buyHead("Betting", "Fund your betting wallet")}
            {alerts}
            <div className="tpl-card">
              <form onSubmit={(e) => { e.preventDefault(); flashError("Betting funding is unavailable right now. Please try again later."); }}>
                <h3 className="tpl-card-title" style={{ marginBottom: 14 }}>Fund Betting Wallet</h3>
                <div className="field">
                  <label>Platform</label>
                  <div className="prov-row">
                    {BET_PLATFORMS.map((p) => (
                      <button type="button" key={p.id} className={`prov-chip${p.id === betPlatform ? " selected" : ""}`} onClick={() => setBetPlatform(p.id)} aria-label={p.label}>
                        <img src={p.logo} alt={p.label} className="bet-logo" />
                        <span>{p.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="field">
                  <label>{betPlatformData.label} Account ID</label>
                  <input className="input" value={betAccountId} onChange={(e) => setBetAccountId(e.target.value)} placeholder="e.g. 12345678" inputMode="numeric" />
                  <div className="hint">Your {betPlatformData.label} User ID — find it in the {betPlatformData.label} app under Profile / Wallet.</div>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Amount (₦)</label>
                  <input className="input" type="number" min={100} value={betAmount} onChange={(e) => setBetAmount(e.target.value)} placeholder="100" inputMode="numeric" />
                </div>
                <div className="amt-grid">
                  {[100, 500, 1000, 2000, 5000, 10000].map((n) => (
                    <button type="button" key={n} className={`amt-tile${betAmount === String(n) ? " selected" : ""}`} onClick={() => setBetAmount(String(n))}>{formatNgn(n)}</button>
                  ))}
                </div>
                <div className="summary-row total"><span>Amount</span><span>{betAmount && Number(betAmount) > 0 ? formatNgn(Number(betAmount)) : "—"}</span></div>
                <button className="btn block" style={{ marginTop: 12 }}>Fund Wallet</button>
              </form>
            </div>
          </>
        )}

        {view === "services" && (
          <>
            {buyHead("All Services", "Every OnePlug service in one place")}
            {alerts}
            <div className="qa-grid svc-grid">
              {CATEGORIES.filter((c) => tileVisible(c.id)).map((c) => (
                <button type="button" className="qa-tile" key={c.id} onClick={() => goBuy(c.id)}>
                  <div className="qa-icon" style={{ background: CAT_COLOR[c.id] }}>{catIcon(c.id, 22)}</div>
                  <span>{c.label}</span>
                </button>
              ))}
              <button type="button" className="qa-tile" onClick={() => { setNinError(null); setNinResult(null); setProfSheet("idverify"); }}>
                <div className="qa-icon" style={{ background: "#0e7490" }}><IconShield size={22} /></div>
                <span>ID Verify</span>
              </button>
              <button type="button" className="qa-tile" onClick={() => goView("betting")}>
                <div className="qa-icon" style={{ background: "#db2777" }}><IconGift size={22} /></div>
                <span>Betting</span>
              </button>
              <button type="button" className="qa-tile" onClick={copyInvite}>
                <div className="qa-icon" style={{ background: "#f59e0b" }}><IconCopy size={22} /></div>
                <span>Refer & Earn</span>
              </button>
            </div>
          </>
        )}

        {view === "more" && (
          <>
            {buyHead("Profile", undefined, true)}
            {alerts}
            <div className="profile-hero">
              <span className="profile-hero-ava-wrap">
                <span className="profile-hero-ava">{initial}</span>
                {badgeLevel && <VerificationBadge level={badgeLevel} size={21} overlay />}
              </span>
              <div className="profile-hero-main">
                <div className="profile-hero-name">{userName}</div>
                <div className="profile-hero-email">{userEmail}</div>
              </div>
              <span className={`profile-status ${effVStatus === "verified" || effVStatus === "pending" || effVStatus === "rejected" || effVStatus === "suspended" ? effVStatus : ""}`}>
                {effVStatus === "verified" ? "Verified" : effVStatus === "pending" ? "Pending" : effVStatus === "rejected" ? "Rejected" : effVStatus === "suspended" ? "Suspended" : "Not verified"}
              </span>
            </div>


            <div className="prof-sec">Account</div>
            <div className="prof-group">
              <button type="button" className="prof-row" onClick={() => openProfSheet("details")}>
                <span className="prof-ico" style={{ background: "#e9f7f0", color: "#0a7a4d" }}><IconUser size={19} /></span>
                <span className="prof-main"><b>Profile</b></span>
                <span className="prof-chev"><IconChevronRight size={17} /></span>
              </button>
              <button type="button" className="prof-row" onClick={() => openProfSheet("kyc")}>
                <span className="prof-ico" style={{ background: "#fdf3e3", color: "#b45309" }}><IconShield size={19} /></span>
                <span className="prof-main"><b>KYC</b></span>
                <span className="prof-chev"><IconChevronRight size={17} /></span>
              </button>
              <button type="button" className="prof-row" onClick={() => openProfSheet("password")}>
                <span className="prof-ico" style={{ background: "#e8f1fe", color: "#1d4ed8" }}><IconLock size={19} /></span>
                <span className="prof-main"><b>Change Password</b></span>
                <span className="prof-chev"><IconChevronRight size={17} /></span>
              </button>
              <button type="button" className="prof-row" onClick={() => openProfSheet("pin")}>
                <span className="prof-ico" style={{ background: "#f1eafd", color: "#6d28d9" }}><IconKey size={19} /></span>
                <span className="prof-main"><b>Change PIN</b></span>
                <span className="prof-chev"><IconChevronRight size={17} /></span>
              </button>
              {!isDesktop && (
              <button type="button" className="prof-row" onClick={() => { setProfSheet("biometric"); void loadBioCreds(); }}>
                <span className="prof-ico" style={{ background: "#e7f8f0", color: "#0e9f6e" }}><IconFingerprint size={19} /></span>
                <span className="prof-main"><b>Biometrics</b><span>{!webAuthnOk ? "Not supported on this device" : bioCreds.length ? `Enabled · ${bioCreds.length} device${bioCreds.length > 1 ? "s" : ""} registered` : "Fingerprint / Face ID sign-in & payments"}</span></span>
                <span className="prof-chev"><IconChevronRight size={17} /></span>
              </button>
              )}
              <button type="button" className="prof-row" onClick={() => openProfSheet("payout")}>
                <span className="prof-ico" style={{ background: "#e6f7f4", color: "#0f766e" }}><IconBank size={19} /></span>
                <span className="prof-main"><b>Payout Account</b></span>
                <span className="prof-chev"><IconChevronRight size={17} /></span>
              </button>
              <div className="prof-row pref-row">
                <span className="prof-ico" style={{ background: "#e9f7f0", color: "#0a7a4d" }}><IconReceipt size={19} /></span>
                <span className="prof-main"><b>Recent transaction</b><span>Show the latest transaction under your wallet card</span></span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={showRecentTx}
                  aria-label="Recent transaction"
                  className={`pref-switch${showRecentTx ? " on" : ""}`}
                  onClick={() => toggleRecentTx(!showRecentTx)}
                >
                  <span aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="prof-sec">Support</div>
            <div className="prof-group">
              <button type="button" className="prof-row" onClick={() => openProfSheet("support")}>
                <span className="prof-ico" style={{ background: "#e6f7f4", color: "#0f766e" }}><IconChat size={19} /></span>
                <span className="prof-main"><b>Contact Support</b></span>
                <span className="prof-chev"><IconChevronRight size={17} /></span>
              </button>
              <a className="prof-row" href="/faq" style={{ textDecoration: "none" }}>
                <span className="prof-ico" style={{ background: "#eef3f0", color: "#435359" }}><IconHelp size={19} /></span>
                <span className="prof-main"><b>FAQs</b></span>
                <span className="prof-chev"><IconChevronRight size={17} /></span>
              </a>
              <a className="prof-row" href="/terms" target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>
                <span className="prof-ico" style={{ background: "#eef2f7", color: "#475569" }}><IconFileText size={19} /></span>
                <span className="prof-main"><b>Terms &amp; Conditions</b></span>
                <span className="prof-chev"><IconChevronRight size={17} /></span>
              </a>
            </div>

            <div className="prof-sec">Developer</div>
            <div className="prof-group">
              <button type="button" className="prof-row" onClick={() => openProfSheet("api")}>
                <span className="prof-ico" style={{ background: "#eef2ff", color: "#3730a3" }}><IconCode size={19} /></span>
                <span className="prof-main"><b>API Keys</b></span>
                <span className="prof-chev"><IconChevronRight size={17} /></span>
              </button>
            </div>

            <button type="button" className="prof-logout" onClick={logout}><IconLogout size={17} /> Logout</button>
          </>
        )}
      </div>

      {/* bottom tab bar — MZ style */}
      <nav className="tabbar">
        <button type="button" className={navActive.home ? "active" : ""} onClick={() => goView("home")}><IconHome size={19} />Home</button>
        <button type="button" className={navActive.wallet ? "active" : ""} onClick={() => goView("wallet")}><IconWallet size={19} />Wallet</button>
        <button type="button" className={navActive.history ? "active" : ""} onClick={() => goView("history")}><IconList size={19} />History</button>
        <button type="button" className={navActive.profile ? "active" : ""} onClick={() => goView("more")}><IconUser size={19} />Profile</button>
      </nav>

      {/* profile action sheets */}
      {profSheet === "details" && profSheetShell("Profile", (
        <>
          {profError && <div className="alert error">{profError}</div>}
          {profNotice && <div className="alert success">{profNotice}</div>}
          <div className="summary-row"><span>Email</span><span>{userEmail}</span></div>
          <div className="summary-row"><span>Account ID</span><span style={{ fontFamily: "monospace", fontSize: ".85rem", letterSpacing: ".08em" }}>{shortUserId || "—"}</span></div>
          <div className="summary-row"><span>Wallet balance</span><span>{formatNgn(balance)}</span></div>
          <div className="summary-row">
            <span>Verification</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              {badgeLevel && <VerificationBadge level={badgeLevel} size={18} tooltip={false} />}
              {badgeLevel ? "Verified" : effVStatus === "pending" ? "Pending review" : effVStatus === "rejected" ? "Rejected" : effVStatus === "suspended" ? "Suspended" : "Not verified"}
            </span>
          </div>
          {effVStatus === "verified" && vfyVerifiedAt && (
            <div className="summary-row"><span>Verified on</span><span>{new Date(vfyVerifiedAt).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}</span></div>
          )}
          <form onSubmit={saveProfile} style={{ marginTop: 14 }}>
            <div className="field">
              <label>Full name</label>
              <input className="input" required value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Your full name" autoComplete="name" />
            </div>
            <div className="field">
              <label>Username</label>
              <input className="input" value={editUsername} onChange={(e) => setEditUsername(e.target.value)} placeholder="e.g. musa_123" autoComplete="username" />
              <div className="hint">3–20 characters: letters, numbers, _ . or -</div>
            </div>
            <div className="field">
              <label>Phone number</label>
              <input className="input" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} placeholder="0803 000 0000" inputMode="tel" autoComplete="tel" />
            </div>
            <div className="field">
              <label>Address</label>
              <input className="input" value={editAddress} onChange={(e) => setEditAddress(e.target.value)} placeholder="Your address (optional)" autoComplete="street-address" />
            </div>
            <button className="btn block" disabled={profBusy}>{profBusy ? <><Spinner size={16} /> Saving…</> : "Save Profile"}</button>
          </form>
        </>
      ))}
      {profSheet === "kyc" && profSheetShell("KYC", (
        <>
          {kycError && <div className="alert error">{kycError}</div>}
          {kycNotice && <div className="alert success">{kycNotice}</div>}
          {kycLoading ? (
            <LoadingRow label="Loading your KYC status" />
          ) : (
            <>
              <div className="summary-row"><span>Status</span><span>{kycRecord ? (kycRecord.status === "verified" ? "Verified" : kycRecord.status === "rejected" ? "Rejected" : "Pending review") : "Not submitted"}</span></div>
              {kycRecord && (
                <>
                  <div className="summary-row"><span>ID</span><span>{kycRecord.id_type.toUpperCase()} •••{kycRecord.id_last4}</span></div>
                  <div className="summary-row"><span>Name</span><span>{kycRecord.legal_name}</span></div>
                  {kycRecord.review_note && <div className="summary-row"><span>Review note</span><span>{kycRecord.review_note}</span></div>}
                </>
              )}
              {kycRecord?.status !== "verified" && (
                <form onSubmit={submitKyc} style={{ marginTop: 12 }}>
                  {kycRecord?.status === "rejected" ? <p className="muted small" style={{ marginBottom: 10 }}>Rejected. Fix the details and resubmit.</p> : kycRecord ? <p className="muted small" style={{ marginBottom: 10 }}>Pending review.</p> : null}
                  <div className="field">
                    <label>Full name</label>
                    <input className="input" required value={kycLegalName} onChange={(e) => setKycLegalName(e.target.value)} placeholder="As on your BVN/NIN" autoComplete="name" />
                  </div>
                  <div className="field">
                    <label>Date of Birth</label>
                    <input className="input" required type="date" value={kycDob} onChange={(e) => setKycDob(e.target.value)} />
                  </div>
                  <div className="field">
                    <label>ID type</label>
                    <select className="input" value={kycIdType} onChange={(e) => setKycIdType(e.target.value === "nin" ? "nin" : "bvn")}>
                      <option value="bvn">BVN</option>
                      <option value="nin">NIN</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>{kycIdType === "bvn" ? "BVN" : "NIN"}</label>
                    <input className="input" required={!kycRecord} inputMode="numeric" maxLength={11} value={kycIdNumber} onChange={(e) => setKycIdNumber(e.target.value.replace(/\D/g, ""))} placeholder={kycRecord ? `Leave blank to keep •••${kycRecord.id_last4}` : "Enter 11-digit number"} />
                    <div className="hint">11 digits · Last 4 shown</div>
                  </div>
                  <div className="field">
                    <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontWeight: 400, lineHeight: 1.5 }}>
                      <input type="checkbox" checked={kycConsent} onChange={(e) => setKycConsent(e.target.checked)} style={{ marginTop: 3 }} />
                      <span>I consent to OnePlug verifying my {kycIdType === "bvn" ? "BVN" : "NIN"}.</span>
                    </label>
                  </div>
                  <button className="btn block" disabled={kycBusy}>{kycBusy ? <><Spinner size={16} /> Verifying…</> : kycRecord ? "Resubmit" : "Verify"}</button>
                </form>
              )}
            </>
          )}
        </>
      ))}
      {profSheet === "idverify" && profSheetShell("Verify NIN", (
        <>
          {ninError && <div className="alert error">{ninError}</div>}
          {ninResult ? (
            <div>
              <div className="alert success">NIN verified successfully — {ninResult.slipLabel} · {formatNgn(Number(ninResult.amount || 0))}.</div>
              {ninResult.record && (
                <>
                  {([["Surname", ninResult.record.lastName], ["First Name", ninResult.record.firstName], ["Middle Name", ninResult.record.middleName], ["Full Name", ninResult.record.fullName], ["Gender", ninResult.record.gender], ["Date of Birth", ninResult.record.dob], ["Phone", ninResult.record.phone], ["Address", ninResult.record.address], ["State", ninResult.record.state], ["LGA", ninResult.record.lga]] as [string, any][]).filter(([, v]) => v).map(([k, v]) => (
                    <div className="summary-row" key={k}><span>{k}</span><span>{String(v)}</span></div>
                  ))}
                </>
              )}
              <div className="summary-row"><span>Reference</span><span style={{ fontSize: ".72rem" }}>{ninResult.reference}</span></div>
              {ninResult.transId && <div className="summary-row"><span>Transaction ID</span><span style={{ fontSize: ".72rem" }}>{ninResult.transId}</span></div>}
              {(ninResult.record || ninResult.pdfBase64) && (
                <button type="button" className="btn block" style={{ marginTop: 12 }} onClick={downloadSlip}>{ninResult.pdfBase64 ? "Download slip (PDF)" : "Download slip"}</button>
              )}
              {ninResult.slipUrl && (
                <a className="btn block" href={ninResult.slipUrl} target="_blank" rel="noreferrer" style={{ marginTop: 12 }}>View official slip</a>
              )}
              <p className="muted small" style={{ marginTop: 10, lineHeight: 1.6 }}>
                Keep your reference — you can re-download or reprint this slip anytime on the{" "}
                <a href="/reprint" target="_blank" rel="noreferrer" style={{ color: "#009E49", fontWeight: 700 }}>Reprint page</a>.
              </p>
              <button type="button" className="btn ghost block" style={{ marginTop: 10 }} onClick={() => setNinResult(null)}>Verify another</button>
            </div>
          ) : (
            <form onSubmit={submitNinSlip}>
              <p className="muted small" style={{ lineHeight: 1.65, marginBottom: 10 }}>
                Failed verification is refunded automatically.
              </p>
              <div className="field">
                <label>Slip Type</label>
                <select className="input" value={ninSlip} onChange={(e) => setNinSlip(e.target.value)}>
                  {NIN_SLIP_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label} — {formatNgn(slipPriceOf(o.value))}</option>
                  ))}
                </select>
                <div className="hint">{NIN_SLIP_OPTIONS.find((o) => o.value === ninSlip)?.blurb}</div>
              </div>
              <div style={{ margin: "2px 0 14px" }}>
                <NinSlipPreview type={ninSlip as NinSlipType} />
                <div className="hint" style={{ marginTop: 6 }}>
                  Sample {NIN_SLIP_OPTIONS.find((o) => o.value === ninSlip)?.label} — your downloaded slip will show your verified photo & details. You can reprint it anytime later.
                </div>
              </div>
              <div className="field">
                <label>{ninMethod === "nin" ? "NIN" : "Phone Number"}</label>
                <input className="input" required inputMode="numeric" maxLength={11} value={ninIdNumber} onChange={(e) => setNinIdNumber(e.target.value.replace(/\D/g, ""))} placeholder={ninMethod === "nin" ? "Enter 11-digit NIN" : "Enter phone number linked to NIN"} />
                <div className="hint">11 digits.</div>
              </div>
              <div className="field">
                <label>Amount</label>
                <input className="input" readOnly value={formatNgn(slipPriceOf(ninSlip))} />
              </div>
              <div className="field">
                <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontWeight: 400, lineHeight: 1.5 }}>
                  <input type="checkbox" checked={ninConsent} onChange={(e) => setNinConsent(e.target.checked)} style={{ marginTop: 3 }} />
                  <span>I have the data subject&rsquo;s consent.</span>
                </label>
              </div>
              <button className="btn block" disabled={ninBusy}>{ninBusy ? <><Spinner size={16} /> Verifying…</> : "VERIFY"}</button>
            </form>
          )}
        </>
      ))}
      {profSheet === "biometric" && profSheetShell("Biometrics", (
        <>
          <p className="small muted" style={{ marginBottom: 12 }}>Use your fingerprint or Face ID to sign in without a password, and to authorize transactions instead of typing your PIN. Your PIN remains as a fallback.</p>
          {!webAuthnOk ? (
            <div className="alert error">Biometrics aren't supported in this browser or on this device. You can still sign in with your password and authorize payments with your PIN.</div>
          ) : (
            <>
              {bioCreds.length > 0 && (
                <div className="bio-list">
                  {bioCreds.map((c) => (
                    <div className="bio-row" key={c.id}>
                      <span className="prof-ico" style={{ background: "#e7f8f0", color: "#0e9f6e" }}><IconFingerprint size={18} /></span>
                      <span className="bio-main"><b>{c.label}</b><small>Added {new Date(c.createdAt).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}{c.lastUsedAt ? ` · Last used ${new Date(c.lastUsedAt).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}` : ""}</small></span>
                      <button type="button" className="btn ghost sm" disabled={bioBusy} onClick={() => void removeBiometric(c.id)}>Remove</button>
                    </div>
                  ))}
                </div>
              )}
              <button type="button" className="btn block" disabled={bioBusy} onClick={() => void enableBiometrics()} style={{ marginTop: 12 }}>
                {bioBusy ? <><Spinner size={16} /> Waiting for your fingerprint…</> : bioCreds.length ? "Add another device" : "Enable biometrics"}
              </button>
            </>
          )}
        </>
      ))}
      {profSheet === "pin" && profSheetShell("Change PIN", (
        <>
          {pinError && <div className="alert error">{pinError}</div>}
          {pinNotice && <div className="alert success">{pinNotice}</div>}
          {pinLoading ? (
            <LoadingRow label="Loading PIN status" />
          ) : pinLocked ? (
            <div style={{ textAlign: "center", padding: "8px 4px 2px" }}>
              <div style={{ color: "#b6c4bc", display: "flex", justifyContent: "center", marginBottom: 10 }}><IconLock size={38} /></div>
              <p className="muted small" style={{ lineHeight: 1.65 }}>PIN locked. Try again in a few minutes.</p>
              <button type="button" className="btn ghost block" style={{ marginTop: 14 }} onClick={() => setProfSheet(null)}>Got it</button>
            </div>
          ) : (
            <form onSubmit={submitPin}>
              <p className="muted small" style={{ lineHeight: 1.65, marginBottom: 12 }}>
                {pinHas ? "Enter current PIN, then a new 4-digit PIN." : "4-digit PIN for purchases."}
              </p>
              {pinHas && (
                <div className="field">
                  <label>Current PIN</label>
                  <input className="input" required inputMode="numeric" maxLength={4} type="password" value={pinCurrent} onChange={(e) => setPinCurrent(e.target.value.replace(/\D/g, ""))} placeholder="Current 4-digit PIN" autoComplete="current-password" />
                </div>
              )}
              <div className="field">
                <label>{pinHas ? "New PIN" : "Create PIN"}</label>
                <input className="input" required inputMode="numeric" maxLength={4} type="password" value={pinNew} onChange={(e) => setPinNew(e.target.value.replace(/\D/g, ""))} placeholder="4-digit PIN" autoComplete="new-password" />
                <div className="hint">4 digits. Don’t share it.</div>
              </div>
              <div className="field">
                <label>Confirm PIN</label>
                <input className="input" required inputMode="numeric" maxLength={4} type="password" value={pinConfirm} onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ""))} placeholder="Confirm 4-digit PIN" autoComplete="new-password" />
              </div>
              <button className="btn block" disabled={pinBusy}>{pinBusy ? <><Spinner size={16} /> Saving…</> : pinHas ? "Update PIN" : "Create PIN"}</button>
            </form>
          )}
        </>
      ))}
      {profSheet === "payout" && profSheetShell("Payout Account", (
        <>
          {payoutError && <div className="alert error">{payoutError}</div>}
          {payoutNotice && <div className="alert success">{payoutNotice}</div>}
          {payoutLoading ? (
            <LoadingRow label="Loading saved bank accounts" />
          ) : payoutAccounts.length === 0 ? (
            <p className="muted small" style={{ marginBottom: 12 }}>No payout account saved.</p>
          ) : (
            <div>
              {payoutAccounts.map((acc) => (
                <div key={acc.id} className="list-row" style={{ alignItems: "flex-start" }}>
                  <span style={{ minWidth: 0 }}>
                    <b style={{ display: "block" }}>{acc.bank_name}</b>
                    <span className="small muted">{acc.account_number} · {acc.account_name}{acc.is_default ? " · Default" : ""}</span>
                  </span>
                  <span style={{ display: "flex", gap: 6, flexShrink: 0, flexWrap: "wrap" }}>
                    {!acc.is_default && <button type="button" className="btn ghost sm" onClick={() => setDefaultPayout(acc)}>Default</button>}
                    <button type="button" className="btn ghost sm" onClick={() => editPayout(acc)}>Edit</button>
                    <button type="button" className="btn ghost sm" onClick={() => deletePayoutAccount(acc)}>Delete</button>
                  </span>
                </div>
              ))}
            </div>
          )}
          <form onSubmit={submitPayout} style={{ marginTop: 14 }}>
            <h3 style={{ fontSize: "1rem", marginBottom: 8 }}>{payoutEditId ? "Edit payout account" : "Add payout account"}</h3>
            <div className="field">
              <label>Bank</label>
              <select className="input" value={payoutBankCode} onChange={(e) => setPayoutBankCode(e.target.value)}>
                {NIGERIAN_BANKS.map((b) => (
                  <option key={b.code} value={b.code}>{b.name}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Account Number</label>
              <input className="input" required inputMode="numeric" maxLength={10} value={payoutAccountNumber} onChange={(e) => setPayoutAccountNumber(e.target.value.replace(/\D/g, ""))} placeholder="10-digit account number" />
            </div>
            <div className="field">
              <label>Account Name</label>
              <input className="input" required value={payoutAccountName} onChange={(e) => setPayoutAccountName(e.target.value)} placeholder="Name on the bank account" />
            </div>
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: ".9rem", margin: "4px 0 12px" }}>
              <input type="checkbox" checked={payoutIsDefault} onChange={(e) => setPayoutIsDefault(e.target.checked)} /> Set as default payout account
            </label>
            <button className="btn block" disabled={payoutBusy}>{payoutBusy ? <><Spinner size={16} /> Saving…</> : payoutEditId ? "Save Changes" : "Save Payout Account"}</button>
            {payoutEditId && (
              <button type="button" className="btn ghost block" style={{ marginTop: 8 }} onClick={resetPayoutForm}>Cancel Edit</button>
            )}
          </form>
        </>
      ))}
            {profSheet === "api" && profSheetShell("Developer — API Keys", (
        <div className="dev">
          <p className="dev-intro">Connect your own app or server to OnePlug with a personal API key. Your key can spend from your wallet — treat it like a password and keep it server-side only.</p>
          {apiError && <div className="alert error">{apiError}</div>}
          {apiNotice && <div className="alert success">{apiNotice}</div>}
          {createdApiKey && (
            <div className="dev-reveal">
              <div className="dev-reveal-title"><IconCheckCircle size={18} /> Your new API key is ready</div>
              <div className="dev-keybox">
                <code>{createdApiKey}</code>
                <button type="button" className="btn sm" onClick={copyCreatedApiKey}>Copy</button>
              </div>
              <p className="small muted" style={{ marginTop: 8 }}>Shown once — save it now in a safe place.</p>
            </div>
          )}
          <form onSubmit={createApiKey} className="dev-create">
            <div className="field" style={{ flex: 1, marginBottom: 0 }}>
              <label>New key name</label>
              <input className="input" value={apiKeyName} onChange={(e) => setApiKeyName(e.target.value)} placeholder="e.g. My Website Backend" />
            </div>
            <button type="submit" className="btn" disabled={apiBusy}>{apiBusy ? <><Spinner size={16} /> Creating…</> : "Create key"}</button>
          </form>
          <div className="dev-section-title">Your keys</div>
          {apiLoading ? (
            <LoadingRow label="Loading API keys" />
          ) : apiKeys.length === 0 ? (
            <div className="dev-empty">
              <span className="dev-empty-ico"><IconKey size={34} /></span>
              <p>No API keys yet.<br />Create your first key above to get started.</p>
            </div>
          ) : (
            apiKeys.map((k) => (
              <div key={k.id} className="dev-key">
                <span className="dev-key-ico"><IconKey size={18} /></span>
                <div className="dev-key-main">
                  <div className="dev-key-name">{k.name} <span className={"dev-pill " + (k.revokedAt ? "off" : "on")}>{k.revokedAt ? "Revoked" : "Active"}</span></div>
                  <div className="dev-key-meta"><code>{k.prefix}••••••••</code> · Created {new Date(k.createdAt).toLocaleDateString("en-NG")}{k.lastUsedAt ? ` · Last used ${new Date(k.lastUsedAt).toLocaleDateString("en-NG")}` : " · Not used yet"}</div>
                </div>
                {!k.revokedAt && <button type="button" className="btn ghost sm dev-revoke" onClick={() => revokeApiKey(k.id)}>Revoke</button>}
              </div>
            ))
          )}
          <div className="dev-quick">
            <div className="dev-section-title">Quick start</div>
            <p className="small">Base URL: <code>{typeof window !== "undefined" ? window.location.origin : ""}/api/v1</code>. Send your key on every request as the <code>x-api-key</code> header.</p>
            <pre className="dev-code">{`curl ${typeof window !== "undefined" ? window.location.origin : ""}/api/v1/wallet \
  -H "x-api-key: YOUR_KEY"`}</pre>
            <button type="button" className="btn sm" onClick={() => { try { navigator.clipboard?.writeText(`curl ${window.location.origin}/api/v1/wallet \
  -H "x-api-key: YOUR_KEY"`); } catch {} }}>Copy example</button>
          </div>
        </div>
      ))}
      {profSheet === "password" && profSheetShell("Change Password", (
        <form onSubmit={changePassword}>
          {profError && <div className="alert error">{profError}</div>}
          {profNotice && <div className="alert success">{profNotice}</div>}
          <div className="field">
            <label>Current Password</label>
            <div className="pw-wrap">
              <input className="input" required type={profShowCurrent ? "text" : "password"} value={profCurrentPw} onChange={(e) => setProfCurrentPw(e.target.value)} placeholder="Enter your current password" autoComplete="current-password" />
              <button type="button" className="pw-eye" onClick={() => setProfShowCurrent((v) => !v)} aria-label="Show or hide password">{profShowCurrent ? <IconEyeOff size={19} /> : <IconEye size={19} />}</button>
            </div>
          </div>
          <div className="field">
            <label>New Password</label>
            <div className="pw-wrap">
              <input className="input" required minLength={8} type={profShowPw ? "text" : "password"} value={profNewPw} onChange={(e) => setProfNewPw(e.target.value)} placeholder="Enter new password" autoComplete="new-password" />
              <button type="button" className="pw-eye" onClick={() => setProfShowPw((v) => !v)} aria-label="Show or hide password">{profShowPw ? <IconEyeOff size={19} /> : <IconEye size={19} />}</button>
            </div>
          </div>
          <div className="field">
            <label>Confirm New Password</label>
            <div className="pw-wrap">
              <input className="input" required minLength={8} type={profShowConfirm ? "text" : "password"} value={profConfirmPw} onChange={(e) => setProfConfirmPw(e.target.value)} placeholder="Confirm new password" autoComplete="new-password" />
              <button type="button" className="pw-eye" onClick={() => setProfShowConfirm((v) => !v)} aria-label="Show or hide password">{profShowConfirm ? <IconEyeOff size={19} /> : <IconEye size={19} />}</button>
            </div>
            <div className="hint">Minimum 8 characters (e.g. musa1234)</div>
          </div>
          <button className="btn block" disabled={profBusy}>{profBusy ? <><Spinner size={16} /> Updating…</> : "Update Password"}</button>
        </form>
      ))}
      {profSheet === "support" && profSheetShell("Support", (
        <>
          {supportError && <div className="alert error">{supportError}</div>}
          {supportNotice && <div className="alert success">{supportNotice}</div>}
          {supportWhatsApp ? (
            <a className="list-row" href={`https://wa.me/${supportWhatsApp}`} target="_blank" rel="noreferrer">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}><IconChat size={17} /> WhatsApp</span><span className="v">Chat ›</span>
            </a>
          ) : (
            <div className="list-row" style={{ opacity: 0.6 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}><IconChat size={17} /> WhatsApp</span><span className="v">Not set up yet</span>
            </div>
          )}
          {supportCommunity ? (
            <a className="list-row" href={supportCommunity} target="_blank" rel="noreferrer">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}><IconChat size={17} /> Community</span><span className="v">Open ›</span>
            </a>
          ) : (
            <div className="list-row" style={{ opacity: 0.6 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}><IconChat size={17} /> Community</span><span className="v">Not set up yet</span>
            </div>
          )}
          <form onSubmit={submitSupport} style={{ marginTop: 14 }}>
            <div className="field">
              <label>Category</label>
              <select className="input" value={supportCategory} onChange={(e) => setSupportCategory(e.target.value)}>
                <option>General</option>
                <option>Funding</option>
                <option>Purchase Issue</option>
                <option>Account</option>
                <option>Other</option>
              </select>
            </div>
            <div className="field">
              <label>Subject</label>
              <input className="input" required value={supportSubject} onChange={(e) => setSupportSubject(e.target.value)} placeholder="e.g. Data purchase pending" />
            </div>
            <div className="field">
              <label>Message</label>
              <textarea className="input" required rows={4} value={supportMessage} onChange={(e) => setSupportMessage(e.target.value)} placeholder="Describe the issue you need help with…" style={{ height: "auto", paddingTop: 12, resize: "vertical" }} />
            </div>
            <button className="btn block" disabled={supportBusy}>{supportBusy ? <><Spinner size={16} /> Sending…</> : "Send Message"}</button>
          </form>
          <div style={{ marginTop: 16 }}>
            <div style={{ fontWeight: 500, marginBottom: 8 }}>Your recent tickets</div>
            {supportLoading ? (
              <LoadingRow label="Loading tickets" />
            ) : supportTickets.length === 0 ? (
              <p className="muted small">No support tickets yet.</p>
            ) : (
              supportTickets.map((t) => (
                <div key={t.id} className="list-row" style={{ alignItems: "flex-start" }}>
                  <span style={{ minWidth: 0 }}>
                    <b style={{ display: "block" }}>{t.subject}</b>
                    <span className="small muted">{t.category} · {new Date(t.created_at).toLocaleString("en-NG")}</span>
                    {t.admin_reply && <span className="small" style={{ display: "block", marginTop: 4 }}><b>Support reply:</b> {t.admin_reply}</span>}
                  </span>
                  <span className={"badge " + (t.status === "responded" ? "completed" : t.status === "closed" ? "failed" : "pending")}>{t.status === "open" ? "Open" : t.status === "responded" ? "Responded" : "Closed"}</span>
                </div>
              ))
            )}
          </div>
        </>
      ))}

      {pinPrompt && (
        <div className="modal-overlay" onClick={() => !pinPadBusy && closePinPrompt()}>
          <div className="modal pinpad-modal" onClick={(e) => e.stopPropagation()}>
            <div className="pinpad-head">
              <h2>{pinMode === "enter" ? "Confirm transaction PIN" : pinMode === "create" ? "Create transaction PIN" : "Confirm your new PIN"}</h2>
              <button type="button" className="btn ghost sm" onClick={closePinPrompt} disabled={pinPadBusy}>Cancel</button>
            </div>
            <p className="pinpad-sub">{pinMode === "enter" ? "Enter your 4-digit PIN to authorize this transaction." : pinMode === "create" ? "Choose a 4-digit PIN for your purchases." : "Re-enter the same PIN to confirm."}</p>
            <p className="pinpad-desc">{pinPrompt.description}</p>
            {pinPrompt.amountLabel && <div className="pinpad-amt">{pinPrompt.amountLabel}</div>}
            <div className={`pin-boxes${pinShake ? " shake" : ""}`}>
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className={pinEntry.length > i ? "filled" : ""}>{pinEntry.length > i ? "•" : ""}</span>
              ))}
            </div>
            {pinPadError && <div className="alert error">{pinPadError}</div>}
            <div className="pin-keys">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"].map((k, i) => (
                <button type="button" key={i} onClick={() => pressPinKey(k)} disabled={k === "" || pinPadBusy} aria-label={k === "back" ? "Delete" : k || undefined}>
                  {k === "back" ? "⌫" : k}
                </button>
              ))}
            </div>
            <button type="button" className="btn block" disabled={pinEntry.length !== 4 || pinPadBusy} onClick={() => void submitPinPad()}>
              {pinPadBusy ? <><Spinner size={16} /> Please wait…</> : pinMode === "enter" ? `Confirm and Pay${pinPrompt.amountLabel ? ` ${pinPrompt.amountLabel}` : ""}` : pinMode === "create" ? "Continue" : `Set PIN & Pay${pinPrompt.amountLabel ? ` ${pinPrompt.amountLabel}` : ""}`}
            </button>
            {webAuthnOk && !isDesktop && bioCreds.length > 0 && (
              <>
                <div className="pinpad-or"><span>or</span></div>
                <button type="button" className="btn ghost block pinpad-bio" disabled={pinPadBusy} onClick={() => void useBiometrics()}>
                  <IconFingerprint size={20} /> Use biometrics
                </button>
              </>
            )}
            <p className="small muted" style={{ textAlign: "center", marginTop: 10 }}>Your PIN authorizes this payment. Never share it with anyone.</p>
          </div>
        </div>
      )}

      {/* QR scanner sheet — two purposes: Scan (camera + fallbacks) and PayMe (pay a user / show my QR) */}
      {showScan && (
        <div className="modal-overlay" onClick={() => setShowScan(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <h2 style={{ fontSize: "1.15rem" }}>{scanMode === "mine" ? "My PayMe QR" : "Scan QR code"}</h2>
              <button type="button" className="btn ghost sm" onClick={() => setShowScan(false)}>Close</button>
            </div>
            <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
              <button type="button" className={scanMode === "scan" ? "btn sm" : "btn ghost sm"} style={{ flex: 1, justifyContent: "center" }} onClick={() => setScanMode("scan")}>Scan</button>
              <button type="button" className={scanMode === "mine" ? "btn sm" : "btn ghost sm"} style={{ flex: 1, justifyContent: "center" }} onClick={() => setScanMode("mine")}>My PayMe QR</button>
            </div>
            {scanMode === "mine" ? (
              <div style={{ textAlign: "center" }}>
                {myQr ? (
                  <img src={myQr} alt="My PayMe QR code" style={{ width: "min(260px, 82%)", borderRadius: 12, border: "1px solid var(--line)" }} />
                ) : (
                  <p className="muted small">Preparing your QR code…</p>
                )}
                <p className="muted small" style={{ marginTop: 10 }}>Anyone with OnePlug can scan this to pay your wallet instantly.</p>
                <p style={{ fontSize: "1.3rem", fontWeight: 700, letterSpacing: "0.14em", margin: "8px 0 2px" }}>{shortUserId}</p>
                <p className="muted small" style={{ margin: 0 }}>Your PayMe code</p>
                <div style={{ display: "flex", justifyContent: "center", marginTop: 14 }}>
                  <button type="button" className="btn ghost sm" onClick={async () => { try { await navigator.clipboard.writeText(`${window.location.origin}/pay/${shortUserId}`); flashNotice("PayMe link copied"); } catch { flashError("Copy failed — long-press the code above to copy it."); } }}>Copy PayMe link</button>
                </div>
              </div>
            ) : payCode ? (
              <div>
                <div style={{ textAlign: "center", marginBottom: 12 }}>
                  <div style={{ display: "flex", justifyContent: "center", marginBottom: 8 }}><IconScanQr size={34} /></div>
                  <p className="muted small" style={{ margin: 0 }}>PayMe payment</p>
                  <p style={{ fontSize: "1.15rem", fontWeight: 700, margin: "2px 0 0" }}>{payeeName ? `Pay ${payeeName}` : "Verifying recipient…"}</p>
                  <p className="muted small" style={{ margin: "2px 0 0", fontFamily: "monospace", letterSpacing: "0.12em" }}>{payCode}</p>
                </div>
                {payDone ? (
                  <div style={{ textAlign: "center" }}>
                    <div className="alert success">{payDone}</div>
                    <button type="button" className="btn block" onClick={() => setShowScan(false)}>Done</button>
                  </div>
                ) : (
                  <>
                    {payError && <div className="alert error">{payError}</div>}
                    <label style={{ display: "block", fontSize: ".85rem", fontWeight: 600, margin: "8px 0 6px" }} htmlFor="payme-amount">Amount (₦)</label>
                    <input id="payme-amount" className="input" inputMode="decimal" placeholder="e.g. 500" value={payAmount} onChange={(e) => setPayAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
                    <label style={{ display: "block", fontSize: ".85rem", fontWeight: 600, margin: "12px 0 6px" }} htmlFor="payme-pin">Your transaction PIN</label>
                    <input id="payme-pin" className="input" type="password" inputMode="numeric" maxLength={4} placeholder="4-digit PIN" value={payPin} onChange={(e) => setPayPin(e.target.value.replace(/\D/g, ""))} onKeyDown={(e) => { if (e.key === "Enter") void submitPayMe(); }} />
                    <button type="button" className="btn block" disabled={payBusy || !payeeName} onClick={() => void submitPayMe()} style={{ marginTop: 14 }}>{payBusy ? "Sending…" : "Send payment"}</button>
                    <button type="button" className="btn ghost block" onClick={() => { setPayCode(""); setPayError(null); setPayDone(null); setScanResult(""); }} style={{ marginTop: 8 }}>Back</button>
                    <p className="small muted" style={{ textAlign: "center", marginTop: 10 }}>Payments are instant and can't be reversed. Double-check the name and amount.</p>
                  </>
                )}
              </div>
            ) : scanResult ? (
              <div style={{ textAlign: "center" }}>
                <div style={{ display: "flex", justifyContent: "center", marginBottom: 10 }}><IconScanQr size={36} /></div>
                {scanRefCode ? (
                  <>
                    <p className="muted small">OnePlug code detected</p>
                    <p style={{ fontSize: "1.3rem", fontWeight: 700, letterSpacing: "0.08em" }}>{scanRefCode}</p>
                  </>
                ) : scanIsPhone ? (
                  <>
                    <p className="muted small">Phone number detected</p>
                    <p style={{ fontSize: "1.15rem", fontWeight: 700 }}>{scanPhoneDigits}</p>
                  </>
                ) : (
                  <>
                    <p className="muted small">Scanned</p>
                    <p style={{ wordBreak: "break-all", fontWeight: 600 }}>{scanResult}</p>
                  </>
                )}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center", marginTop: 14 }}>
                  {scanPayCode && <button type="button" className="btn sm" onClick={() => void openPayMeForm(scanPayCode)}>Pay this user</button>}
                  <button type="button" className="btn ghost sm" onClick={async () => { try { await navigator.clipboard.writeText(scanRefCode || scanResult); flashNotice("Copied"); } catch { flashError("Copy failed — long-press the text to copy it."); } }}>Copy</button>
                  {scanUrl && !scanPayCode && <button type="button" className="btn sm" onClick={() => window.open(scanUrl, "_blank", "noopener")}>Open link</button>}
                  {scanIsPhone && <button type="button" className="btn sm" onClick={() => { setPhone(scanPhoneDigits); setShowScan(false); goBuy("airtime"); }}>Buy airtime for this number</button>}
                  <button type="button" className="btn ghost sm" onClick={() => { setScanResult(""); setPayCode(""); setScanNonce((n) => n + 1); }}>Scan again</button>
                </div>
              </div>
            ) : (
              <>
                <div style={{ position: "relative", borderRadius: 14, overflow: "hidden", background: "#0a3524", aspectRatio: "4/3" }}>
                  <video ref={videoRef} autoPlay muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                  {!scanLive && (
                    <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "#fff", padding: 16, textAlign: "center" }}>
                      <span className="small">Point the camera at a PayMe or referral QR code…</span>
                    </div>
                  )}
                </div>
                {scanError && <p className="muted small" style={{ marginTop: 10 }}>{scanError}</p>}
                <div style={{ marginTop: 12 }}>
                  <label className="btn ghost sm" style={{ cursor: "pointer", display: "inline-flex" }}>
                    Upload QR image
                    <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void scanImageFile(f); e.target.value = ""; }} />
                  </label>
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                  <input className="input" placeholder="Paste PayMe/referral code or link" value={scanText} onChange={(e) => setScanText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && scanText.trim()) handleScanValue(scanText); }} />
                  <button type="button" className="btn sm" disabled={!scanText.trim()} onClick={() => handleScanValue(scanText)}>Use</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* insufficient-balance popup — pops up, displays, then auto-closes */}
      {popupError && <ErrorPopup message={popupError} onClose={closePopupError} />}

      {balancePopup && (
        <div className="popup-overlay" onClick={() => setBalancePopup(null)}>
          <div key={balancePopup.ts} className="balance-popup" role="alertdialog" aria-label={balancePopup.message} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="balance-popup-close" aria-label="Close" onClick={() => setBalancePopup(null)}><IconX size={16} /></button>
            <div className="balance-popup-icon"><IconWallet size={26} /></div>
            <p className="balance-popup-msg">{balancePopup.message}</p>
            <button type="button" className="btn block" onClick={() => { setBalancePopup(null); goView("wallet"); }}>Fund Wallet</button>
            <div className="balance-popup-bar"><span /></div>
          </div>
        </div>
      )}

      {/* receipt / transaction detail bottom sheet */}
      {receipt && (
        <div className="modal-overlay" onClick={() => setReceipt(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ textAlign: "center", color: receipt.status === "completed" ? "var(--green-600)" : receipt.status === "pending" ? "var(--amber)" : "var(--danger)", display: "flex", justifyContent: "center" }}>
              <IconCheckCircle size={38} />
            </div>
            <h2 style={{ textAlign: "center", margin: "8px 0 4px", fontSize: "1.25rem" }}>
              {receipt.status === "completed" ? "Delivered successfully" : receipt.status === "pending" ? "Processing…" : "Transaction failed"}
            </h2>
            <p className="muted small" style={{ textAlign: "center" }}>{receipt.description}</p>
            <div style={{ marginTop: 12 }}>
              <div className="summary-row"><span>Amount</span><span>{formatNgn(receipt.amount)}</span></div>
              <div className="summary-row"><span>Reference</span><span style={{ fontFamily: "monospace", fontSize: ".8rem" }}>{receipt.reference}</span></div>
              <div className="summary-row"><span>Status</span><span className={`badge ${receipt.status}`}>{receipt.status.charAt(0).toUpperCase() + receipt.status.slice(1)}</span></div>
              <div className="summary-row"><span>Date</span><span>{new Date(receipt.createdAt).toLocaleString("en-NG")}</span></div>
            </div>
            {(receipt.token || receipt.pin) && receipt.status === "completed" && (
              <>
                <div className="token-box">{receipt.pin || receipt.token}</div>
                <p className="small muted" style={{ textAlign: "center" }}>
                  {receipt.pin ? <>Your exam PIN{receipt.serial ? ` · Serial: ${receipt.serial}` : ""}. Save it now.</> : "Your prepaid electricity token. Save it now."}
                </p>
              </>
            )}
            <div style={{ display: "flex", gap: 10, marginTop: 18, flexWrap: "wrap" }}>
              {(receipt.token || receipt.pin) && receipt.status === "completed" && (
                <button className="btn ghost" style={{ flex: 1 }} onClick={async () => { try { await navigator.clipboard.writeText(receipt.pin || receipt.token || ""); setCopied(true); } catch { setCopied(false); } }}>
                  {copied ? "Copied" : "Copy token / PIN"}
                </button>
              )}
              {receipt.status === "pending" && (
                <button
                  className="btn ghost" style={{ flex: 1 }}
                  disabled={busy === "requery-" + receipt.reference}
                  onClick={async () => { const s = await requery(receipt); setReceipt((p) => (p ? { ...p, status: s as WalletTx["status"] } : p)); }}
                >
                  {busy === "requery-" + receipt.reference ? <><Spinner size={14} /> Rechecking</> : <><IconRefresh size={15} /> Recheck status</>}
                </button>
              )}
              <button className="btn" style={{ flex: 1 }} onClick={() => setReceipt(null)}>Done</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
