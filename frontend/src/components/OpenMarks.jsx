// OpenMarks.jsx — 215: kalendar katagidagi belgilar (↙ N — bog'lanmagan kirim, ↗ N — rasxodga yozilmagan) va tepadagi ikki katak.
import { THEME } from "../theme.js";
import { fmt } from "../lib/format.js";

const IN = () => ({ bg: THEME.greenBg, fg: THEME.greenText });
const OUT = () => ({ bg: THEME.roseBg, fg: THEME.rose });

export function DayMarks({ x, show = "both" }) {
  if (!x) return null;
  const pill = (n, c, arrow, old, k) => (
    <span key={k} data-open-mark={k} data-old={old ? "1" : undefined} title={k === "in" ? `${n} ta kirim buyurtmaga bog'lanmagan${old ? " · 3 kundan oshgan" : ""}` : `${n} ta chiqim rasxodga yozilmagan${old ? " · 3 kundan oshgan" : ""}`}
      style={{ display: "inline-flex", alignItems: "center", borderRadius: 7, padding: "0 5px", fontSize: 10.5, fontWeight: 800, lineHeight: "16px", background: c.bg, color: c.fg, boxShadow: old ? `inset 0 0 0 1.5px ${c.fg}` : "none" }}>{arrow}{n}</span>
  );
  const a = [];
  if (x.in && show !== "out") a.push(pill(x.in, IN(), "↙", x.inOld, "in"));
  if (x.out && show !== "in") a.push(pill(x.out, OUT(), "↗", x.outOld, "out"));
  if (!a.length) return null;
  return <span style={{ display: "flex", gap: 3, flexWrap: "wrap", marginTop: 3 }}>{a}</span>;
}

// Kun toza — ✓ (o'tgan kunlar uchun, harakat bo'lgan bo'lsa)
export function DayClean() {
  return <span data-open-clean="" title="Kun toza — hammasi bog'langan/yozilgan" style={{ marginLeft: "auto", width: 15, height: 15, borderRadius: 8, display: "inline-grid", placeItems: "center", fontSize: 9, fontWeight: 900, background: THEME.greenBg, color: THEME.greenText, flexShrink: 0 }}>✓</span>;
}

// Tepadagi katak(lar): bosilsa — kalendar faqat shu turdagi kunlarni yoritadi
export function OpenSummary({ t, only, setOnly, show = "both" }) {
  const box = (k, n, sum, label, c, oldest) => {
    const on = only === k;
    return (
      <button key={k} type="button" data-open-sum={k} aria-pressed={on} onClick={() => setOnly(on ? "" : k)}
        style={{ display: "inline-flex", alignItems: "center", gap: 8, border: `1px solid ${on ? c.fg : THEME.border}`, background: on ? c.bg : THEME.card, color: THEME.text, borderRadius: 12, padding: "6px 11px", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5 }}>
        <b style={{ color: c.fg, fontSize: 14 }}>{k === "in" ? "↙" : "↗"} {n}</b>
        <span>{label}<span style={{ color: THEME.muted }}> · {fmt(sum)}{oldest ? ` · eng eskisi ${Number(oldest.slice(8))}.${oldest.slice(5, 7)}` : ""}</span></span>
      </button>
    );
  };
  const a = [];
  if (show !== "out" && t.in) a.push(box("in", t.in, t.inSum, "bog'lanmagan kirim", IN(), t.inOldest));
  if (show !== "in" && t.out) a.push(box("out", t.out, t.outSum, "rasxodga yozilmagan", OUT(), t.outOldest));
  if (!a.length) return <span data-open-sum="clean" style={{ fontSize: 12.5, color: THEME.greenText, fontWeight: 600 }}>✓ Bu oyda hammasi {show === "out" ? "rasxodga yozilgan" : show === "in" ? "bog'langan" : "bog'langan va yozilgan"}</span>;
  return <span style={{ display: "inline-flex", gap: 8, flexWrap: "wrap" }}>{a}</span>;
}
