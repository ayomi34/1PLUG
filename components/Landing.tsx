"use client";

// Landing page modelled on the EndowPay layout (hero, partner strip,
// success banner, feature cards, future section, agent/API card, trust
// card, testimonials carousel, dark footer) — recoloured OnePlug green
// with OnePlug copy and imagery in the same slots.

import { useEffect, useState } from "react";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";
import {
  IconArrowRight, IconChevronDown,
  IconWallet, IconLock, IconShield, IconList, IconGift, IconCheckCircle,
} from "@/components/icons";

const SERVICE_LINKS = [
  { label: "Buy Airtime", href: "/dashboard?service=airtime" },
  { label: "Buy Data", href: "/dashboard?service=data" },
  { label: "Cable TV", href: "/dashboard?service=cable" },
  { label: "Electricity", href: "/dashboard?service=electricity" },
  { label: "Exam PINs", href: "/dashboard?service=exam" },
];

function Logo({ light = false }: { light?: boolean }) {
  return (
    <a className="ep-logo" href="/">
      <img src={light ? "/branding/logo-white.png" : "/branding/logo-green.png"} alt="OnePlug" style={{ height: 30, width: "auto", display: "block" }} />
    </a>
  );
}

function MarkLines({ className = "" }: { className?: string }) {
  return (
    <svg className={`ep-marklines ${className}`} viewBox="0 0 1440 560" preserveAspectRatio="none" aria-hidden="true">
      <path d="M-40 470 C240 300 190 560 430 430 S760 180 980 300" />
      <path d="M-60 560 C260 380 240 620 520 490 S900 260 1160 380" />
      <path d="M1480 90 C1220 240 1260 30 1010 150 S690 330 470 220" />
      <path d="M1500 180 C1240 320 1280 110 1040 230" />
      <path d="M120 620 C340 470 300 660 520 540" />
    </svg>
  );
}

function PlaneDoodle() {
  return (
    <svg className="ep-plane" viewBox="0 0 170 120" aria-hidden="true">
      <path d="M6 104 C44 76 70 62 96 52" fill="none" strokeWidth="2.5" strokeDasharray="1 7" strokeLinecap="round" />
      <path d="M100 50 L164 10 L120 104 L96 66 L58 92 Z" />
      <path d="M96 66 L164 10" fill="none" stroke="#0aa868" strokeWidth="2" />
    </svg>
  );
}

function Plexus() {
  const pts: [number, number][] = [
    [640, 40], [560, 110], [700, 130], [470, 190], [610, 210], [740, 230],
    [520, 290], [660, 320], [760, 350], [580, 400], [700, 450], [500, 470],
  ];
  const links: [number, number][] = [
    [0, 1], [0, 2], [1, 3], [1, 4], [2, 4], [2, 5], [3, 6], [4, 6], [4, 7],
    [5, 7], [5, 8], [6, 9], [7, 9], [7, 10], [8, 10], [9, 11], [10, 11], [3, 4], [6, 7],
  ];
  return (
    <svg className="ep-plexus" viewBox="0 0 820 560" aria-hidden="true">
      {links.map(([a, b], i) => (
        <line key={i} x1={pts[a][0]} y1={pts[a][1]} x2={pts[b][0]} y2={pts[b][1]} />
      ))}
      {pts.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 5 : 3.5} />
      ))}
    </svg>
  );
}

function EpHeader() {
  const [open, setOpen] = useState(false);
  return (
    <header className="ep-header">
      <div className="ep-header-inner">
        <Logo />
        <nav className="ep-nav" aria-label="Main">
          <div className="ep-dropdown">
            <button type="button" className="ep-nav-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
              Personal <IconChevronDown size={16} />
            </button>
            {open && (
              <div className="ep-menu">
                {SERVICE_LINKS.map((s) => (
                  <a key={s.label} href={s.href} onClick={() => setOpen(false)}>{s.label}</a>
                ))}
              </div>
            )}
          </div>
          <a href="#trust">Company</a>
        </nav>
        <div className="ep-header-actions">
          <a className="ep-login" href="/login">Login</a>
          <a className="ep-btn-primary" href="/register">Get Started</a>
        </div>
      </div>
    </header>
  );
}


export default function Landing() {
  const supportWhatsApp = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "").replace(/\D/g, "");

  // Admin-published website content (Website Management → Publish).
  const [site, setSite] = useState<any>(null);
  useEffect(() => {
    fetch("/api/public/site").then((r) => r.json()).then(setSite).catch(() => {});
  }, []);
  const W = site?.website;
  const show = (k: string) => W?.homeSections?.[k] !== false;

  return (
    <div className="ep-page">
      <EpHeader />
      {W?.announcement?.enabled && W.announcement.text && (
        <div className="ep-announce">{W.announcement.text}</div>
      )}

      {/* ---------- hero ---------- */}
      <section className="ep-hero">
        <div className="ep-hero-inner">
          <div className="ep-hero-copy">
            <h1>
              {(W?.heroTitle || "Recharge made\neasy for\neveryone.").split("\n").map((l: string, i: number, a: string[]) => (
                <span key={i}>{l}{i < a.length - 1 && <br />}</span>
              ))}
            </h1>
            <p>{W?.heroSubtitle || "Airtime, data and bills. Delivered in seconds."}</p>
            <a className="ep-btn-primary ep-btn-lg" style={W?.brandColor ? { background: W.brandColor } : undefined} href="/register">{W?.heroButton || "Get Started"}</a>
          </div>
          <div className="ep-hero-media">
            <img src="/landing/hero-friends.webp" alt="Friends using OnePlug on a phone" />
            <div className="ep-hero-notif">
              <span className="ep-hero-notif-ico"><IconCheckCircle size={20} /></span>
              <div>
                <b>Payment delivered</b>
                <small>₦1,000 MTN airtime delivered to 0803…</small>
              </div>
            </div>
          </div>
        </div>
      </section>

      {W?.promo?.enabled && W.promo.imageUrl && (
        <section className="ep-promo">
          <a href={W.promo.linkUrl || "#"}><img src={W.promo.imageUrl} alt="OnePlug promotion" /></a>
        </section>
      )}

      {/* ---------- partners ---------- */}
      <section className="ep-trusted">
        <p>Powered by trusted providers</p>
        <div className="ep-partners">
          <span className="ep-partner">vtpass</span>
          <span className="ep-partner">Paystack</span>
          <span className="ep-partner">supabase</span>
          <span className="ep-partner">Vercel</span>
        </div>
      </section>

      {/* ---------- success banner ---------- */}
      <section className="ep-success">
        <MarkLines />
        <div className="ep-success-inner">
          <div className="ep-mark-big" aria-hidden="true">N</div>
          <h2>Delivered in seconds, every time.</h2>
          <span className="ep-success-div" aria-hidden="true" />
          <p>Fast delivery on every purchase. Failed orders refunded automatically.</p>
        </div>
      </section>

      {/* ---------- feature cards ---------- */}
      <section className="ep-features" id="services">
        {show("airtimeData") && (
        <article className="ep-card">
          <PlaneDoodle />
          <div className="ep-card-copy">
            <span className="ep-kicker">Airtime &amp; Data</span>
            <h2>Top up any network, instantly.</h2>
            <p>All networks, including SME plans.</p>
            <a className="ep-btn-outline" href="/dashboard?service=airtime">
              Buy airtime <span className="ep-btn-arrow"><IconArrowRight size={14} /></span>
            </a>
          </div>
          <div className="ep-card-media">
            <img src="/landing/pin-phone-v2.jpg" alt="Buying MTN airtime on OnePlug" />
          </div>
        </article>
        )}

        {show("bills") && (
        <article className="ep-card ep-card-flip">
          <div className="ep-card-media">
            <img src="/landing/bills-phone-v2.jpg" alt="Phone with airtime, data, cable and electricity services" />
          </div>
          <div className="ep-card-copy">
            <span className="ep-kicker">Bills</span>
            <h2>Every service you pay for, one app.</h2>
                        <a className="ep-btn-outline" href="/dashboard">
              Pay a bill now <span className="ep-btn-arrow"><IconArrowRight size={14} /></span>
            </a>
          </div>
        </article>
        )}

        {show("wallet") && (
        <article className="ep-card">
          <div className="ep-card-copy">
            <span className="ep-kicker">Wallet</span>
            <h2>Fund once, pay everything.</h2>
            <p>From ₦100 via Paystack.</p>
            <a className="ep-btn-outline" href="/dashboard">
              Fund your wallet <span className="ep-btn-arrow"><IconArrowRight size={14} /></span>
            </a>
          </div>
          <div className="ep-card-media">
            <div className="ep-collage" aria-hidden="true">
              <div className="ep-coin">₦</div>
              <div className="ep-mini-card ep-mini-a">
                <div className="ep-mini-head"><span>Wallet balance</span><b>₦25,000.00</b></div>
                <div className="ep-mini-row"><span>MTN Data · 10GB</span><em>Delivered</em></div>
                <div className="ep-mini-row"><span>GOtv Jolli</span><em>Delivered</em></div>
                <div className="ep-mini-row"><span>IKEDC Token</span><em>Delivered</em></div>
              </div>
              <div className="ep-mini-card ep-mini-b">
                <b>Payment successful</b>
                <div className="ep-mini-row"><span>MTN 10GB · 30 days</span><em>₦3,500</em></div>
                <div className="ep-mini-token">Token: 4821-3390-7745</div>
                <span className="ep-mini-btn">Done</span>
              </div>
              <div className="ep-gift"><IconGift size={30} /></div>
            </div>
          </div>
        </article>
        )}

        {show("pin") && (
        <article className="ep-card ep-card-flip">
          <div className="ep-card-media">
            <img src="/landing/pin-illustration.jpg" alt="Illustration of entering a transaction PIN on OnePlug" />
          </div>
          <div className="ep-card-copy">
            <span className="ep-kicker">Transaction PIN</span>
            <h2>Extra protection on every payment.</h2>
            <p>4-digit PIN. Change it anytime in Profile.</p>
            <a className="ep-btn-outline" href="/register">
              Create account <span className="ep-btn-arrow"><IconArrowRight size={14} /></span>
            </a>
          </div>
        </article>
        )}
      </section>

      {/* ---------- future (dark) ---------- */}
      {show("future") && (
      <section className="ep-future" id="future">
        <Plexus />
        <div className="ep-future-inner">
          <div className="ep-future-head">
            <h2>Why OnePlug</h2>
                        <a className="ep-btn-primary ep-btn-lg" href="/register">Create an account</a>
          </div>
          <hr className="ep-future-rule" />
          <div className="ep-future-grid">
            <div className="ep-future-card">
              <div className="ep-future-ui" aria-hidden="true">
                <div className="ep-chat me">Buy me ₦1,000 MTN airtime</div>
                <div className="ep-chat them">Delivered — ₦1,000 airtime sent to 0803… ✓</div>
              </div>
              <h3>Delivered in seconds</h3>
            </div>
            <div className="ep-future-card">
              <div className="ep-future-ui" aria-hidden="true">
                <div className="ep-receipt-row"><span>MTN Data · 5GB</span><b>₦1,600</b></div>
                <div className="ep-receipt-row"><span>Status</span><em>Completed</em></div>
                <div className="ep-receipt-row"><span>Ref</span><b>PLUG-DATA-…</b></div>
              </div>
              <h3>Clear receipts</h3>
            </div>
            <div className="ep-future-card">
              <div className="ep-future-ui ep-future-ui-row" aria-hidden="true">
                <div className="ep-donut"><span>Data</span></div>
                <div className="ep-legend">
                  <div><i style={{ background: "#12a86b" }} />Data</div>
                  <div><i style={{ background: "#43534a" }} />Airtime</div>
                  <div><i style={{ background: "#2b352f" }} />Cable</div>
                  <div><i style={{ background: "#1d2521" }} />Electricity</div>
                </div>
              </div>
              <h3>Know where it goes</h3>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* ---------- API / agent card ---------- */}
      {show("api") && (
      <section className="ep-agentwrap">
        <article className="ep-card ep-card-flip">
          <div className="ep-card-media">
            <img className="ep-agent-img" src="/landing/agent-v2.jpg" alt="A OnePlug agent processing payments on the go" />
          </div>
          <div className="ep-card-copy">
            <span className="ep-kicker">API Access</span>
            <h2>Wallet API for agents.</h2>
            <p>API key from your profile. Check balance from your own app.</p>
            <a className="ep-btn-primary" href="/register">Get API access</a>
          </div>
        </article>
      </section>
      )}

      {/* ---------- trust ---------- */}
      {show("trust") && (
      <section className="ep-trustwrap" id="trust">
        <article className="ep-card">
          <div className="ep-card-copy">
            <h2>Built on trust.<br />Backed by security.</h2>
            <p>Every debit recorded. Failed deliveries refunded. PIN hashed securely.</p>
            <div className="ep-badges">
              <div className="ep-badge"><span className="ep-badge-ico"><IconLock size={22} /></span><b>SSL Secured</b><small>Encrypted connection</small></div>
              <div className="ep-badge"><span className="ep-badge-ico"><IconShield size={22} /></span><b>Auto-refund</b><small>On failed delivery</small></div>
            </div>
          </div>
          <div className="ep-card-media">
            <img className="ep-shield-img" src="/landing/shield-v2.jpg" alt="Glossy dark shield with a bright green checkmark" />
          </div>
        </article>
      </section>
      )}

      {/* ---------- footer ---------- */}
      <footer className="ep-footer">
        <div className="ep-footer-inner">
          <div className="ep-footer-cta">
            <h2>Start recharging in seconds.</h2>
            <div className="ep-footer-ctabtns">
              <a className="ep-btn-primary" href="/register">Create free account</a>
              <a className="ep-btn-outline-light" href="/login">Log in</a>
            </div>
          </div>
          <hr className="ep-footer-rule" />
          <div className="ep-footer-cols">
            <div>
              <h3>Contact Us</h3>
              <a href="/faq">Help Centre &amp; FAQs</a>
              {supportWhatsApp && <a href={`https://wa.me/${supportWhatsApp}`} target="_blank" rel="noreferrer">WhatsApp support</a>}
              <a href="/faq">Chat with support</a>
            </div>
            <div>
              <h3>For Individuals</h3>
              {SERVICE_LINKS.map((s) => <a key={s.label} href={s.href}>{s.label}</a>)}
            </div>
            <div>
              <h3>Company</h3>
              <a href="/register">Create account</a>
              <a href="#future">Why OnePlug</a>
              <a href="#trust">Security</a>
              <a href="/dashboard">Dashboard</a>
            </div>
            <div>
              <h3>Support</h3>
              <a href="/faq">FAQs</a>
              <a href="/faq">Help Centre</a>
              <a href="/dashboard">My wallet</a>
            </div>
            <div>
              <h3>Legal</h3>
              <a href="/privacy">Privacy Policy</a>
              <a href="/terms">Terms of Service</a>
            </div>
          </div>
          <hr className="ep-footer-rule" />
          <div className="ep-footer-bottom">
            <div className="ep-footer-brand">
              <Logo light />
              <p><em>{SITE_TAGLINE}</em></p>
            </div>
            <p className="ep-footer-legal">Airtime · Data · Cable · Electricity · Exam PINs. © {new Date().getFullYear()} {SITE_NAME}.</p>
          </div>
        </div>
        <div className="ep-footer-mark" aria-hidden="true">OnePlug</div>
      </footer>
    </div>
  );
}
