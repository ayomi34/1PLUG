import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, CalendarRange, LifeBuoy, ShieldCheck } from "lucide-react";
import { SITE_NAME } from "@/lib/site";

export type LegalSection = { title: string; body: string };

const UPDATED = "21 December 2026";

function slugify(title: string, fallback: number) {
  const s = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
  return s || `section-${fallback + 1}`;
}

export default function LegalPage({
  title,
  intro,
  eyebrow,
  icon,
  sections,
  otherHref,
  otherLabel,
  chips,
}: {
  title: string;
  intro: string;
  eyebrow: string;
  icon: ReactNode;
  sections: LegalSection[];
  otherHref: string;
  otherLabel: string;
  chips: string[];
}) {
  const titled = sections.filter((s) => s.title.trim());
  const year = new Date().getFullYear();

  return (
    <main className="legal">


      <section className="legal-hero-band">
        <div className="wrap">
          <div className="legal-hero">
            <span className="legal-hero-ring" aria-hidden />
            <span className="legal-hero-ring sm" aria-hidden />
            <span className="legal-eyebrow">{icon}{eyebrow}</span>
            <h1>{title}</h1>
            <p>{intro}</p>
            <div className="legal-chips">
              <span className="legal-chip"><CalendarRange size={13} aria-hidden /> Last updated {UPDATED}</span>
              {chips.map((c) => (
                <span className="legal-chip" key={c}><ShieldCheck size={13} aria-hidden /> {c}</span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className="wrap legal-layout">
        <aside className="legal-aside">
          {titled.length > 1 && (
            <nav className="legal-toc" aria-label="On this page">
              <p className="legal-toc-title">On this page</p>
              <div className="legal-toc-list">
                {titled.map((s, i) => (
                  <a key={s.title} href={`#${slugify(s.title, i)}`}>
                    <span>{String(i + 1).padStart(2, "0")}</span>
                    {s.title}
                  </a>
                ))}
              </div>
            </nav>
          )}
          <div className="legal-help">
            <span className="legal-help-ico"><LifeBuoy size={18} aria-hidden /></span>
            <h2>Questions?</h2>
            <p>Message us through support in your signed-in account and we will help.</p>
            <Link href="/dashboard" className="legal-help-btn">
              Go to support <ArrowRight size={14} aria-hidden />
            </Link>
          </div>
        </aside>

        <article className="legal-article">
          {sections.map((s, i) => (
            <section
              className="legal-card"
              id={s.title.trim() ? slugify(s.title, i) : undefined}
              key={`${s.title}-${i}`}
            >
              {s.title.trim() && (
                <div className="legal-card-head">
                  <span className="legal-num" aria-hidden>{String(i + 1).padStart(2, "0")}</span>
                  <h2>{s.title}</h2>
                </div>
              )}
              {s.body.split(/\n{2,}/).filter(Boolean).map((para, pi) => (
                <p key={pi}>{para}</p>
              ))}
            </section>
          ))}
        </article>
      </div>

      <footer className="legal-foot">
        <div className="wrap legal-foot-in">
          <p>© {year} {SITE_NAME}. All rights reserved.</p>
          <nav aria-label="Footer">
            <Link href="/terms">Terms of Service</Link>
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/faq">FAQ</Link>
            <Link href="/">Home</Link>
          </nav>
        </div>
      </footer>
    </main>
  );
}

