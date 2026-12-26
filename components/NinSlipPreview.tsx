// Small sample previews of the downloadable NIN slips, shown inline in the
// ID Verify page so customers can recognize the format for each slip type.
// Layouts match the provider-generated slips exactly (classic NIMC table
// for Regular, digital card for Standard/Premium white & green). All data
// is placeholder ("SAMPLE" watermark) — purchased PDFs carry the verified
// record and photo.
import type { NinSlipType } from "@/lib/id-slip";

function FakeQr({ size = 42 }: { size?: number }) {
  const n = 14;
  const cells: boolean[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const finder = (cx: number, cy: number) => Math.abs(x - cx) <= 2 && Math.abs(y - cy) <= 2;
      let v: boolean;
      if (finder(2, 2) || finder(n - 3, 2) || finder(2, n - 3)) {
        const d = Math.max(Math.abs(x - (finder(2, 2) ? 2 : finder(n - 3, 2) ? n - 3 : 2)), Math.abs(y - (finder(2, 2) ? 2 : finder(n - 3, 2) ? n - 3 : 2)));
        v = d !== 1;
      } else {
        v = ((x * 31 + y * 17 + x * y * 7) % 5) < 2;
      }
      cells.push(v);
    }
  }
  return (
    <svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} style={{ display: "block", background: "#fff", flexShrink: 0 }} aria-hidden>
      {cells.map((v, i) => (v ? <rect key={i} x={i % n} y={Math.floor(i / n)} width={1} height={1} fill="#111" /> : null))}
    </svg>
  );
}

function Silhouette({ w = 48, h = 61 }: { w?: number; h?: number }) {
  return (
    <svg width={w} height={h} viewBox="0 0 58 74" style={{ display: "block", flexShrink: 0, borderRadius: 3 }} aria-hidden>
      <rect width={58} height={74} fill="#c9ced3" />
      <circle cx={29} cy={26} r={11} fill="#8f979f" />
      <path d="M6 74c2-16 12-24 23-24s21 8 23 24z" fill="#8f979f" />
    </svg>
  );
}

function Watermark({ color = "rgba(0,0,0,0.10)" }: { color?: string }) {
  return (
    <div aria-hidden style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none", userSelect: "none", zIndex: 3 }}>
      <span style={{ transform: "rotate(-18deg)", fontSize: 20, fontWeight: 800, letterSpacing: 4, color }}>SAMPLE</span>
    </div>
  );
}

function RegularPreview() {
  const th: React.CSSProperties = { border: "1px solid #222", padding: "2px 4px", fontSize: 7.5, lineHeight: 1.3, verticalAlign: "middle" };
  const label: React.CSSProperties = { ...th, fontWeight: 700 };
  return (
    <div style={{ position: "relative", background: "#faf6ec", border: "1.5px solid #1c1c1c", padding: "6px 8px", overflow: "hidden" }}>
      <Watermark />
      <div style={{ display: "flex", alignItems: "flex-start", gap: 6 }}>
        <div style={{ width: 24, height: 24, border: "1.5px solid #009E49", borderRadius: 5, display: "flex", alignItems: "center", justifyContent: "center", color: "#009E49", fontWeight: 800, fontSize: 8, flexShrink: 0 }}>NG</div>
        <div style={{ flex: 1, textAlign: "center" }}>
          <div style={{ fontFamily: "Georgia, serif", fontWeight: 700, fontSize: 11, color: "#111", lineHeight: 1.15 }}>National Identity Management System</div>
          <div style={{ fontFamily: "Georgia, serif", fontWeight: 700, fontSize: 8.5, color: "#111" }}>Federal Republic of Nigeria</div>
          <div style={{ fontWeight: 700, fontSize: 7.5, color: "#111" }}>National Identification Number Slip (NINS)</div>
        </div>
        <div style={{ color: "#009E49", fontStyle: "italic", fontWeight: 800, fontSize: 13, flexShrink: 0 }}>Nimc</div>
      </div>
      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 5, background: "rgba(255,255,255,0.55)" }}>
        <tbody>
          <tr>
            <td style={label}>Tracking ID:</td><td style={th}></td>
            <td style={label}>Surname:</td><td style={th}>SAMPLE</td>
            <td style={{ ...th, fontWeight: 700 }} rowSpan={3}>Address:<br />12 SAMPLE STREET,<br />SAMPLE CITY</td>
            <td style={{ ...th, width: 54 }} rowSpan={4}><Silhouette w={48} h={61} /></td>
          </tr>
          <tr>
            <td style={label}>NIN:</td><td style={th}>0000 000 0000</td>
            <td style={label}>First Name:</td><td style={th}>YOUR</td>
          </tr>
          <tr><td style={th} colSpan={2}></td><td style={label}>Middle Name:</td><td style={th}>NAME</td></tr>
          <tr><td style={th} colSpan={2}></td><td style={label}>Gender:</td><td style={th}>—</td><td style={th}></td></tr>
        </tbody>
      </table>
      <div style={{ fontSize: 6.5, lineHeight: 1.35, padding: "3px 2px", borderBottom: "1px solid #222" }}>
        <b>Note:</b> The National Identification Number (NIN) is your identity. It is confidential and may only be released for legitimate transactions. You will be notified when your National Identity Card is ready.
      </div>
      <div style={{ marginTop: 3, fontSize: 6.5, textAlign: "center", lineHeight: 1.45 }}>
        <div>✉ helpdesk@nimc.gov.ng &nbsp;·&nbsp; 🌐 www.nimc.gov.ng &nbsp;·&nbsp; ☎ 0700-CALL-NIMC</div>
        <div><b>National Identity Management Commission</b>, Abuja, Nigeria</div>
      </div>
    </div>
  );
}

function DigitalPreview({ premium }: { premium: boolean }) {
  const ink = premium ? "#0a5c2a" : "#222";
  const fieldLabel: React.CSSProperties = { fontSize: 6.5, color: premium ? "#2e7d46" : "#777", letterSpacing: 0.4, lineHeight: 1.2 };
  const fieldValue: React.CSSProperties = { fontSize: 10, fontWeight: 700, color: "#111", lineHeight: 1.25 };
  return (
    <div
      style={{
        position: "relative", aspectRatio: "1.586 / 1", overflow: "hidden", borderRadius: 7,
        border: premium ? "1px solid #8fce9f" : "1px solid #d5d9d5",
        background: premium
          ? "linear-gradient(120deg,#d8f2de 0%,#f4fbf5 42%,#bce6c7 78%,#e6f7eb 100%)"
          : "linear-gradient(120deg,#ffffff 0%,#f4f6f4 55%,#ffffff 100%)",
        padding: "9px 11px", display: "flex", flexDirection: "column",
      }}
    >
      <Watermark color={premium ? "rgba(0,90,40,0.12)" : "rgba(0,0,0,0.08)"} />
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <div>
          <div style={{ fontSize: 10.5, fontWeight: 800, color: ink, letterSpacing: 0.3 }}>FEDERAL REPUBLIC OF NIGERIA</div>
          <div style={{ fontSize: 7.5, fontWeight: 700, color: ink, letterSpacing: 1.2 }}>DIGITAL NIN SLIP</div>
        </div>
        <div style={{ textAlign: "center" }}>
          <FakeQr size={42} />
          <div style={{ fontSize: 8, fontWeight: 800, color: ink, marginTop: 1 }}>NGA</div>
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 6, flex: 1 }}>
        <Silhouette />
        <div style={{ flex: 1 }}>
          <div style={fieldLabel}>SURNAME/NOM</div>
          <div style={fieldValue}>SAMPLE</div>
          <div style={{ ...fieldLabel, marginTop: 3 }}>GIVEN NAMES/NOMS</div>
          <div style={fieldValue}>YOUR NAME</div>
          <div style={{ display: "flex", gap: 14, marginTop: 3 }}>
            <div>
              <div style={fieldLabel}>DATE OF BIRTH</div>
              <div style={fieldValue}>-- --- ----</div>
            </div>
            <div>
              <div style={fieldLabel}>SEX/SEXE</div>
              <div style={fieldValue}>—</div>
            </div>
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={fieldLabel}>ISSUE DATE</div>
          <div style={{ ...fieldValue, fontSize: 9 }}>-- --- ----</div>
        </div>
      </div>
      <div style={{ textAlign: "center", marginTop: 2 }}>
        <div style={{ fontSize: 7, color: premium ? "#2e7d46" : "#666" }}>National Identification Number (NIN)</div>
        <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: 3, color: "#111", lineHeight: 1.15 }}>0000 000 0000</div>
      </div>
    </div>
  );
}

function InformationPreview() {
  const row: React.CSSProperties = { display: "flex", justifyContent: "space-between", padding: "4px 2px", borderBottom: "1px solid #eef1ee", fontSize: 9.5 };
  const item = (k: string, v: string) => (
    <div style={row} key={k}><span style={{ color: "#5b6b60" }}>{k}</span><b style={{ color: "#12261c" }}>{v}</b></div>
  );
  return (
    <div style={{ position: "relative", background: "#fff", border: "1.5px solid #dce5dc", borderRadius: 8, overflow: "hidden" }}>
      <Watermark />
      <div style={{ padding: "7px 11px 4px", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "3px solid #009E49" }}>
        <span style={{ color: "#009E49", fontWeight: 800, fontSize: 13 }}>OnePlug</span>
        <span style={{ background: "#e6f5ec", color: "#067a3d", fontSize: 8, fontWeight: 700, padding: "2px 8px", borderRadius: 999 }}>INFORMATION SLIP</span>
      </div>
      <div style={{ padding: "4px 11px 7px" }}>
        {item("Surname", "SAMPLE")}
        {item("First Name", "YOUR")}
        {item("Middle Name", "NAME")}
        {item("Date of Birth", "—")}
        {item("NIN", "0000 000 0000")}
      </div>
    </div>
  );
}

export default function NinSlipPreview({ type }: { type: NinSlipType }) {
  const inner =
    type === "regular" ? <RegularPreview /> :
    type === "standard" ? <DigitalPreview premium={false} /> :
    type === "premium" ? <DigitalPreview premium /> :
    <InformationPreview />;
  return <div style={{ maxWidth: 300, margin: "0 auto", width: "100%" }}>{inner}</div>;
}
