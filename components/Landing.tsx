"use client";

// Landing page modelled on the EndowPay layout (hero, partner strip,
// success banner, feature cards, future section, agent/API card, trust
// card, testimonials carousel, dark footer) — recoloured 1PLUG green
// with 1PLUG copy and imagery in the same slots.

import { useRef, useState } from "react";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";
import {
  IconArrowRight, IconChevronDown, IconChevronLeft, IconChevronRight,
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
      <img src={light ? "/branding/logo-white.png" : "/branding/logo-green.png"} alt="1PLUG" style={{ height: 30, width: "auto", display: "block" }} />
    </a>
  );
}

function Stars() {
  return (
    <div className="ep-stars" aria-label="Rated 5 out of 5">
      {[0, 1, 2, 3, 4].map((i) => (
        <svg key={i} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7-6.2-3.7L5.8 21l1.6-7L2 9.2l7.1-.6z" />
        </svg>
      ))}
    </div>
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

const TESTIMONIALS: { quote: string; name: string; role: string; initials: string; avatar?: string }[] = [
  {
    quote: "I buy my data and renew DSTV from one wallet now. Everything lands in seconds, and my history shows exactly what I paid.",
    name: "Daniel Adewale", role: "Motion Designer", initials: "DA", avatar: "/landing/avatar.jpg",
  },
  {
    quote: "Electricity tokens, airtime for the family, exam PINs for my younger sister — I sort it all in one place without stress.",
    name: "Amaka Okonkwo", role: "Product Manager", initials: "AO",
  },
  {
    quote: "I run payments for my shop customers from one balance. Receipts are clear and failed orders are refunded automatically.",
    name: "Ibrahim Musa", role: "Small Business Owner", initials: "IM",
  },
  {
    quote: "Data prices are clear before I pay, SME plans actually show under Monthly, and delivery is always fast.",
    name: "Blessing Eze", role: "Student", initials: "BE",
  },
  {
    quote: "The wallet API key was easy to set up. I check my balance from my own app without logging in every time.",
    name: "Tunde Bakare", role: "Developer", initials: "TB",
  },
];

export default function Landing() {
  const trackRef = useRef<HTMLDivElement>(null);
  const scrollTrack = (dir: 1 | -1) => {
    const el = trackRef.current;
    if (!el) return;
    const card = el.querySelector<HTMLElement>(".ep-tcard");
    const step = card ? card.offsetWidth + 20 : 340;
    el.scrollBy({ left: dir * step, behavior: "smooth" });
  };
  const supportWhatsApp = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "").replace(/\D/g, "");

  return (
    <div className="ep-page">
      <EpHeader />

      {/* ---------- hero ---------- */}
      <section className="ep-hero">
        <div className="ep-hero-inner">
          <div className="ep-hero-copy">
            <h1>Recharge made<br />easy for<br />everyone.</h1>
            <p>No stress, no confusion. Just airtime, data and bills that work the way you need them to.</p>
            <a className="ep-btn-primary ep-btn-lg" href="/register">Get Started</a>
          </div>
          <div className="ep-hero-media">
            <img src="/landing/hero-friends.jpg" alt="Friends using 1PLUG on a phone" />
            <div className="ep-hero-notif">
              <span className="ep-hero-notif-ico"><IconCheckCircle size={20} /></span>
              <div>
                <b>Payment delivered</b>
                <small>Your ₦1,000 MTN airtime was delivered to 0803… in seconds.</small>
              </div>
            </div>
          </div>
        </div>
      </section>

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
          <p>
            With {SITE_NAME}, you get fast, stress-free transactions every day. Airtime lands instantly,
            data arrives in seconds, cable and electricity tokens are delivered right away — and on the
            rare occasion something slips, your wallet is refunded automatically.
          </p>
        </div>
      </section>

      {/* ---------- feature cards ---------- */}
      <section className="ep-features" id="services">
        <article className="ep-card">
          <PlaneDoodle />
          <div className="ep-card-copy">
            <span className="ep-kicker">Airtime &amp; Data</span>
            <h2>Top up any network, instantly.</h2>
            <p>MTN, Airtel, Glo and 9mobile airtime and data bundles — including SME plans — delivered in seconds, with clear prices before you pay.</p>
            <a className="ep-btn-outline" href="/dashboard?service=airtime">
              Buy airtime <span className="ep-btn-arrow"><IconArrowRight size={14} /></span>
            </a>
          </div>
          <div className="ep-card-media">
            <img src="/landing/transfer-hands.jpg" alt="1PLUG app held in hands" />
          </div>
        </article>

        <article className="ep-card ep-card-flip">
          <div className="ep-card-media">
            <img src="/landing/bills-phone.jpg" alt="Phone with airtime, data, cable and electricity services" />
          </div>
          <div className="ep-card-copy">
            <span className="ep-kicker">Bills</span>
            <h2>Every service you pay for, one app.</h2>
            <p>Airtime, data, cable TV, electricity and exam PINs. All paid in seconds from one wallet.</p>
            <a className="ep-btn-outline" href="/dashboard">
              Pay a bill now <span className="ep-btn-arrow"><IconArrowRight size={14} /></span>
            </a>
          </div>
        </article>

        <article className="ep-card">
          <div className="ep-card-copy">
            <span className="ep-kicker">Wallet</span>
            <h2>Fund once, pay everything.</h2>
            <p>Top up your wallet from ₦100 with Paystack and settle every bill from one balance — with a clear receipt for every transaction.</p>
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

        <article className="ep-card ep-card-flip">
          <div className="ep-card-media">
            <img src="/landing/pin-phone.jpg" alt="Setting a 4-digit transaction PIN on 1PLUG" />
          </div>
          <div className="ep-card-copy">
            <span className="ep-kicker">Transaction PIN</span>
            <h2>Extra protection on every payment.</h2>
            <p>Set a 4-digit transaction PIN right after creating your account, and change it anytime from your profile.</p>
            <a className="ep-btn-outline" href="/register">
              Create account <span className="ep-btn-arrow"><IconArrowRight size={14} /></span>
            </a>
          </div>
        </article>
      </section>

      {/* ---------- future (dark) ---------- */}
      <section className="ep-future" id="future">
        <Plexus />
        <div className="ep-future-inner">
          <div className="ep-future-head">
            <h2>The future of recharge is already here.</h2>
            <p>Most VTU apps keep you waiting. {SITE_NAME} thinks faster.</p>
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
              <p>Airtime, data and tokens arrive almost instantly — no long waits, no stories.</p>
              <a href="/dashboard?service=airtime">Learn more <IconArrowRight size={15} /></a>
            </div>
            <div className="ep-future-card">
              <div className="ep-future-ui" aria-hidden="true">
                <div className="ep-receipt-row"><span>MTN Data · 5GB</span><b>₦1,600</b></div>
                <div className="ep-receipt-row"><span>Status</span><em>Completed</em></div>
                <div className="ep-receipt-row"><span>Ref</span><b>PLUG-DATA-…</b></div>
              </div>
              <h3>Clear receipts</h3>
              <p>Every purchase comes with a receipt — amount, token or PIN, and status, saved in your history.</p>
              <a href="/dashboard">Learn more <IconArrowRight size={15} /></a>
            </div>
            <div className="ep-future-card">
              <div className="ep-future-ui ep-future-ui-row" aria-hidden="true">
                <div className="ep-donut"><span>Data<br />42%</span></div>
                <div className="ep-legend">
                  <div><i style={{ background: "#12a86b" }} />Data <b>42%</b></div>
                  <div><i style={{ background: "#43534a" }} />Airtime <b>28%</b></div>
                  <div><i style={{ background: "#2b352f" }} />Cable <b>18%</b></div>
                  <div><i style={{ background: "#1d2521" }} />Electricity <b>12%</b></div>
                </div>
              </div>
              <h3>Know where it goes</h3>
              <p>See exactly where every naira goes with a full transaction history for your wallet.</p>
              <a href="/dashboard">Learn more <IconArrowRight size={15} /></a>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- API / agent card ---------- */}
      <section className="ep-agentwrap">
        <article className="ep-card ep-card-flip">
          <div className="ep-card-media">
            <img className="ep-agent-img" src="/landing/agent.jpg" alt="A 1PLUG agent processing payments on the go" />
          </div>
          <div className="ep-card-copy">
            <span className="ep-kicker">API Access</span>
            <h2>Power your shop with our wallet API.</h2>
            <p>Create a developer API key from your profile and check your wallet balance programmatically — perfect for agents, resellers and developers processing payments at scale.</p>
            <a className="ep-btn-primary" href="/register">Get API access</a>
          </div>
        </article>
      </section>

      {/* ---------- trust ---------- */}
      <section className="ep-trustwrap" id="trust">
        <article className="ep-card">
          <div className="ep-card-copy">
            <h2>Built on trust.<br />Backed by security.</h2>
            <p>Your money is protected every step of the way. Every debit is written to your ledger, failed deliveries are refunded automatically, and your transaction PIN is stored as a secure hash — so you can recharge with confidence, not caution.</p>
            <div className="ep-badges">
              <div className="ep-badge"><span className="ep-badge-ico"><IconLock size={22} /></span><b>SSL Secured</b><small>Encrypted connection</small></div>
              <div className="ep-badge"><span className="ep-badge-ico"><IconShield size={22} /></span><b>Auto-refund</b><small>On failed delivery</small></div>
            </div>
          </div>
          <div className="ep-card-media">
            <img className="ep-shield-img" src="/landing/shield.png" alt="1PLUG security shield" />
          </div>
        </article>
      </section>

      {/* ---------- testimonials ---------- */}
      <section className="ep-testimonials">
        <MarkLines className="ep-marklines-soft" />
        <h2>Spoiler alert: They love it.</h2>
        <p className="ep-testimonials-sub">Don&apos;t take our word for it. Here&apos;s what {SITE_NAME} users think.</p>
        <div className="ep-ttrack" ref={trackRef}>
          {TESTIMONIALS.map((t) => (
            <article className="ep-tcard" key={t.name}>
              <Stars />
              <p>{t.quote}</p>
              <div className="ep-tperson">
                {t.avatar ? (
                  <img src={t.avatar} alt={t.name} />
                ) : (
                  <span className="ep-tinitials">{t.initials}</span>
                )}
                <div><b>{t.name}</b><small>{t.role}</small></div>
              </div>
            </article>
          ))}
        </div>
        <div className="ep-tbuttons">
          <button type="button" className="ep-tbtn prev" onClick={() => scrollTrack(-1)} aria-label="Previous testimonial"><IconChevronLeft size={19} /></button>
          <button type="button" className="ep-tbtn next" onClick={() => scrollTrack(1)} aria-label="Next testimonial"><IconChevronRight size={19} /></button>
        </div>
      </section>

      {/* ---------- footer ---------- */}
      <footer className="ep-footer">
        <div className="ep-footer-inner">
          <div className="ep-footer-cta">
            <h2>Your recharges deserve better. Start using {SITE_NAME} today.</h2>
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
              <a href="#future">Why 1PLUG</a>
              <a href="#trust">Security</a>
              <a href="/dashboard">Dashboard</a>
              <a href="/admin/login">Admin Login</a>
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
            <p className="ep-footer-legal">
              {SITE_NAME} is a Nigerian VTU service for airtime, data, cable TV, electricity and exam PINs.
              Vending is provided through VTPass, wallet funding through Paystack, and accounts are secured on Supabase.
              © {new Date().getFullYear()} {SITE_NAME}. All Rights Reserved.
            </p>
          </div>
        </div>
        <div className="ep-footer-mark" aria-hidden="true">1PLUG</div>
      </footer>
    </div>
  );
}
