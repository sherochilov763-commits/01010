// ChatPeriod.jsx — 197: chatlarni davr bo'yicha filtrlash (Chatlar bo'limi va pulni bog'lash oynasi).
// Davr: «all» | «week» | «lastweek» | «m:YYYY-MM» | «r:YYYY-MM-DD:YYYY-MM-DD». Davrda kamida bitta xabar bo'lgan chatlar.
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, X } from "lucide-react";
import { fetchActiveChats } from "../../storage.js";
import { localDateStr } from "../../lib/format.js";

const OY = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const OY3 = OY.map((m) => m.slice(0, 3).toLowerCase());
const d0 = (s) => new Date(`${s}T00:00:00`);
const plus = (s, n) => { const x = d0(s); x.setDate(x.getDate() + n); return localDateStr(x); };
const monday = (s) => { const x = d0(s); const w = (x.getDay() + 6) % 7; x.setDate(x.getDate() - w); return localDateStr(x); };
const short = (s) => `${Number(s.slice(8))}-${OY3[Number(s.slice(5, 7)) - 1]}`;

// Davr → { from, to (kiritilmagan kun), label }
export function periodRange(p, today = localDateStr(new Date())) {
  if (!p || p === "all") return null;
  if (p === "week" || p === "lastweek") { const m = monday(today), a = p === "week" ? m : plus(m, -7); return { from: a, to: plus(a, 7), label: p === "week" ? "Bu hafta" : "O'tgan hafta", hint: `${short(a)} – ${short(plus(a, 6))}` }; }
  if (p.startsWith("m:")) { const [y, m] = p.slice(2).split("-").map(Number); const a = `${y}-${String(m).padStart(2, "0")}-01`; const b = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`; return { from: a, to: b, label: `${OY[m - 1]} ${y}` }; }
  if (p.startsWith("r:")) { const [, a, b] = p.split(":"); if (!a || !b || b < a) return null; return { from: a, to: plus(b, 1), label: `${short(a)} – ${short(b)}` }; }
  return null;
}

// Tanlangan davr (eslab qolinadi) va shu davrdagi chatlar: Map(chatId → { last, n }) yoki null (davrsiz)
export function useChatPeriod(storageKey) {
  const [period, setP] = useState(() => { try { return localStorage.getItem(storageKey) || "all"; } catch { return "all"; } });
  const [active, setActive] = useState(null);
  const [err, setErr] = useState("");
  const setPeriod = (p) => { setP(p); try { if (p && p !== "all") localStorage.setItem(storageKey, p); else localStorage.removeItem(storageKey); } catch { /* */ } };
  const range = useMemo(() => periodRange(period), [period]);
  useEffect(() => {
    if (!range) { setActive(null); return undefined; }
    let alive = true;
    setActive(undefined); setErr("");
    fetchActiveChats(d0(range.from).toISOString(), d0(range.to).toISOString())
      .then((l) => { if (alive) setActive(new Map(l.map((c) => [String(c.chatId), c]))); })
      .catch((e) => { if (alive) { setActive(null); setErr(e.message); } });
    return () => { alive = false; };
  }, [range?.from, range?.to]); // eslint-disable-line react-hooks/exhaustive-deps
  return { period, setPeriod, range, active, loading: active === undefined, err, inPeriod: (id) => !range || !active || active.has(String(id)) };
}

// «📅 Dekabr 2026 ▾» tugmasi + ochiladigan ro'yxat
export function PeriodPicker({ value, onChange, count = null, palette, testid = "period" }) {
  const P = { text: "#18181B", muted: "#71717A", border: "#E4E4E7", bg: "#FFFFFF", hover: "#F4F4F5", blue: "#3B7BEA", ...(palette || {}) };
  const [open, setOpen] = useState(false);
  const [a, setA] = useState(""); const [b, setB] = useState("");
  const ref = useRef(null);
  useEffect(() => { if (!open) return undefined; const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }; document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h); }, [open]);
  const r = periodRange(value);
  const today = localDateStr(new Date());
  const months = [0, 1, 2, 3, 4, 5].map((i) => { const x = d0(`${today.slice(0, 7)}-01`); x.setMonth(x.getMonth() - i); return `m:${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`; });
  const pick = (p) => { onChange(p); setOpen(false); };
  const item = (p, label, hint) => (
    <button key={p} type="button" data-period={p} onClick={() => pick(p)} style={{ display: "flex", width: "100%", justifyContent: "space-between", gap: 8, border: 0, borderRadius: 8, padding: "7px 10px", background: value === p ? `${P.blue}26` : "transparent", color: P.text, fontFamily: "inherit", fontSize: 13, cursor: "pointer", textAlign: "left" }}>
      <span>{label}</span><span style={{ color: P.muted, fontSize: 11.5 }}>{value === p ? "✓" : hint || ""}</span>
    </button>
  );
  const sep = <div style={{ borderTop: `1px solid ${P.border}`, margin: "4px 0" }} />;
  return (
    <span ref={ref} data-testid={testid} style={{ position: "relative", display: "inline-flex", alignItems: "center", gap: 6 }}>
      <button type="button" data-testid={`${testid}-btn`} onClick={() => setOpen(!open)} aria-expanded={open}
        style={{ display: "inline-flex", alignItems: "center", gap: 5, border: `1px solid ${r ? P.blue : P.border}`, background: r ? `${P.blue}22` : "transparent", color: r ? P.text : P.muted, borderRadius: 9, padding: "4px 9px", fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>
        <CalendarDays size={13} /> {r ? r.label : "Davr"} ▾
      </button>
      {r && count != null && <span style={{ fontSize: 11.5, color: P.muted, whiteSpace: "nowrap" }} data-testid={`${testid}-count`}>{count} ta chat</span>}
      {r && <button type="button" aria-label="Davrni olib tashlash" data-testid={`${testid}-clear`} onClick={() => onChange("all")} style={{ border: 0, background: "none", color: P.muted, cursor: "pointer", padding: 0, display: "inline-flex" }}><X size={13} /></button>}
      {open && (
        <div role="menu" data-testid={`${testid}-menu`} style={{ position: "absolute", top: "100%", left: 0, marginTop: 4, zIndex: 50, width: 250, background: P.bg, border: `1px solid ${P.border}`, borderRadius: 12, padding: 5, boxShadow: "0 16px 40px rgba(0,0,0,.25)" }}>
          {item("all", "Hammasi", "davrsiz")}{sep}
          {item("week", "Bu hafta", periodRange("week").hint)}{item("lastweek", "O'tgan hafta", periodRange("lastweek").hint)}{sep}
          {months.map((m) => item(m, periodRange(m).label))}{sep}
          <div style={{ padding: "4px 10px", fontSize: 12, color: P.muted }}>Oraliq</div>
          <div style={{ display: "flex", gap: 5, padding: "0 8px 6px", alignItems: "center" }}>
            <input type="date" value={a} max={today} onChange={(e) => setA(e.target.value)} aria-label="Dan" data-testid={`${testid}-from`} style={{ flex: 1, minWidth: 0, border: `1px solid ${P.border}`, background: P.hover, color: P.text, borderRadius: 7, padding: "4px 5px", fontSize: 12, fontFamily: "inherit" }} />
            <input type="date" value={b} max={today} onChange={(e) => setB(e.target.value)} aria-label="Gacha" data-testid={`${testid}-to`} style={{ flex: 1, minWidth: 0, border: `1px solid ${P.border}`, background: P.hover, color: P.text, borderRadius: 7, padding: "4px 5px", fontSize: 12, fontFamily: "inherit" }} />
            <button type="button" data-testid={`${testid}-apply`} disabled={!a || !b || b < a} onClick={() => pick(`r:${a}:${b}`)} style={{ border: 0, borderRadius: 7, padding: "5px 8px", background: P.blue, color: "#fff", fontWeight: 700, fontSize: 12, cursor: "pointer", opacity: !a || !b || b < a ? 0.45 : 1 }}>OK</button>
          </div>
        </div>
      )}
    </span>
  );
}
