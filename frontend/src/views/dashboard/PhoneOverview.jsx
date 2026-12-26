// PhoneOverview.jsx — telefon bosh sahifasining yangi ko'rinishi (26.12 eskizi, Selo uslubi):
// tepada katta — bugungi tushum; ostida kichik — oylik tushum (reja %) va kassadagi jami pul;
// keyin oy tushumi grafigi (yo'nalishlar bo'yicha) va menejerlar (bosilsa 8 haftalik grafik).
// Raqamlar haqiqiy ma'lumotdan: to'lovlar (activePayments), oylik reja (settings.salesPlans), kassa (computeKassa).
import { useMemo, useState } from "react";
import { ArrowDownLeft, ChevronDown, ChevronRight } from "lucide-react";
import { THEME } from "../../theme.js";
import { fmt, localDateStr } from "../../lib/format.js";
import { activePayments } from "../../lib/finance.js";
import { LINES, LINE_META, lineColor, lineOfOrder } from "../../lib/lines.js";
import { Av, Spark, avColor, mln } from "./Widgets2.jsx";

const UZ_M = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const prevDay = (s) => { const d = new Date(`${s}T12:00:00`); d.setDate(d.getDate() - 1); return localDateStr(d); };
const pct = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
export const HERO_BG = () => (THEME.isDark ? "linear-gradient(155deg,#1B4FB8,#11347F 55%,#0A2058)" : "linear-gradient(155deg,#2464DB,#1648AE 55%,#0F327F)");
export const heroStyle = () => ({ position: "relative", overflow: "hidden", borderRadius: 24, padding: "18px 18px 16px", color: "#fff", background: `radial-gradient(120% 90% at 100% 0%, rgba(255,255,255,.16), transparent 55%), ${HERO_BG()}`, boxShadow: THEME.isDark ? "0 14px 30px rgba(0,0,0,.4)" : "0 14px 30px rgba(31,95,214,.28)" });

// Oy kunlari bo'yicha tushum (har yo'nalish alohida) — grafik uchun
export function monthDaily(orders, today) {
  const ym = today.slice(0, 7), n = Number(today.slice(8, 10));
  const days = Array.from({ length: n }, () => Object.fromEntries(LINES.map((l) => [l, 0])));
  for (const o of orders || []) {
    if (!o || o.deletedAt) continue;
    const l = lineOfOrder(o);
    for (const p of activePayments(o)) { const d = String(p.date || ""); if (d.slice(0, 7) === ym) { const i = Number(d.slice(8, 10)) - 1; if (i >= 0 && i < n) days[i][l] += Number(p.amount) || 0; } }
  }
  return days;
}

function RevChart({ days, lines }) {
  const W = 330, H = 150, L = 34, B = 128, T = 10;
  const tot = days.map((d) => lines.reduce((s, l) => s + d[l], 0));
  const top = Math.max(1, ...tot);
  const stepM = top > 20e6 ? 10e6 : top > 8e6 ? 4e6 : top > 4e6 ? 2e6 : top > 2e6 ? 1e6 : 5e5;
  const max = Math.ceil(top / stepM) * stepM;
  const ticks = []; for (let v = 0; v <= max + 1; v += stepM) ticks.push(v);
  const bw = (W - L) / Math.max(days.length, 7);
  const lab = (v) => (v === 0 ? "0" : v >= 1e6 ? `${String(Math.round(v / 1e5) / 10).replace(".", ",")} mln` : `${Math.round(v / 1e3)} ming`);
  const xs = [0, 7, 14, 21, days.length - 1].filter((i, k, a) => i < days.length && a.indexOf(i) === k && (i === days.length - 1 || days.length - 1 - i >= 3));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="Oy tushumi kunlar bo'yicha" style={{ display: "block" }}>
      {ticks.map((v) => { const y = B - (v / max) * (B - T); return <g key={v}><line x1={L} x2={W} y1={y} y2={y} stroke={THEME.border} /><text x={L - 6} y={y + 3.5} textAnchor="end" fontSize="10" fill={THEME.dim}>{lab(v)}</text></g>; })}
      {days.map((d, i) => {
        const x = L + i * bw + Math.min(2, bw * 0.15), w = Math.max(2, bw - Math.min(4, bw * 0.3));
        if (!tot[i]) return <rect key={i} x={x} y={B - 2} width={w} height={2} rx={1} fill={THEME.chip} />;
        let y = B;
        return <g key={i}>{lines.map((l) => { const h = (d[l] / max) * (B - T); if (!h) return null; y -= h; return <rect key={l} x={x} y={y} width={w} height={h} rx={2.5} fill={lineColor(l, THEME.isDark)}><title>{`${i + 1}-kun · ${LINE_META[l].name}: ${fmt(d[l])}`}</title></rect>; })}</g>;
      })}
      {xs.map((i) => <text key={i} x={L + i * bw + bw / 2} y={B + 15} textAnchor="middle" fontSize="10" fill={THEME.dim}>{i + 1}</text>)}
    </svg>
  );
}

const card = () => ({ background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 20, padding: 14 });

export function PhoneOverview({ orders, today, cashNow, canCash, line, plans, managers, onIncome, onCash, onManagers }) {
  const [openM, setOpenM] = useState(null);
  const S = useMemo(() => {
    const yd = prevDay(today), ym = today.slice(0, 7);
    let t = 0, y = 0, m = 0;
    for (const o of orders || []) {
      if (!o || o.deletedAt) continue;
      for (const p of activePayments(o)) { const d = String(p.date || ""), a = Number(p.amount) || 0; if (d === today) t += a; else if (d === yd) y += a; if (d.slice(0, 7) === ym) m += a; }
    }
    return { t, y, m };
  }, [orders, today]);
  const days = useMemo(() => monthDaily(orders, today), [orders, today]);
  const lines = line === "all" ? LINES : [line];
  const planSum = Object.values(plans || {}).reduce((s, v) => s + (Number(v) || 0), 0);
  const planPct = planSum > 0 ? Math.round((S.m / planSum) * 100) : null;
  const d = pct(S.t, S.y);
  const month = UZ_M[Number(today.slice(5, 7)) - 1];
  const rows = (managers?.rows || []).filter((r) => r.m > 0).slice(0, 3);
  return (
    <div data-testid="phone-overview" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <button type="button" data-testid="ph-hero" onClick={onIncome} style={{ ...heroStyle(), border: 0, textAlign: "left", fontFamily: "inherit", cursor: "pointer", width: "100%" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, opacity: 0.82 }}><ArrowDownLeft size={14} />Bugungi tushum</span>
        <span data-testid="ph-today" style={{ display: "block", fontSize: "clamp(30px, 9.4vw, 36px)", fontWeight: 800, letterSpacing: -1, lineHeight: 1.1, margin: "4px 0 2px", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{fmt(S.t)}<small style={{ fontSize: 15, fontWeight: 600, opacity: 0.75, letterSpacing: 0, marginLeft: 5 }}>so'm</small></span>
        <span style={{ display: "block", fontSize: 12, opacity: 0.85 }}>kecha {S.y ? mln(S.y) : "0"}{d != null ? <> · <b style={{ color: d >= 0 ? "#B8F5CB" : "#FFC2BD" }}>{d >= 0 ? "+" : "−"}{Math.abs(d)}%</b></> : null}</span>
        <span style={{ display: "block", marginTop: 14, paddingTop: 12, borderTop: "1px solid rgba(255,255,255,.18)" }}>
          <span style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, fontSize: 12.5 }}><span style={{ opacity: 0.82 }}>{cap(month)} tushumi</span><b data-testid="ph-month" style={{ fontSize: 14.5, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{mln(S.m)}</b></span>
          {planPct != null && <>
            <span style={{ display: "block", height: 6, borderRadius: 4, background: "rgba(255,255,255,.2)", overflow: "hidden", marginTop: 6 }}><i style={{ display: "block", height: "100%", width: `${Math.min(100, planPct)}%`, borderRadius: 4, background: "#B8F5CB" }} /></span>
            <span style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginTop: 4, opacity: 0.75 }}><span>oylik reja {mln(planSum)}</span><span data-testid="ph-plan">{planPct}%</span></span>
          </>}
          {canCash && <span role="link" onClick={(e) => { e.stopPropagation(); onCash?.(); }} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, fontSize: 12.5, marginTop: 9 }}><span style={{ opacity: 0.82 }}>Kassada jami pul</span><b data-testid="ph-cash" style={{ fontSize: 14.5, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", color: cashNow < 0 ? "#FFC2BD" : "#fff" }}>{mln(cashNow)}</b></span>}
        </span>
      </button>

      <div style={card()} data-testid="ph-rev">
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <b style={{ fontSize: 15, flex: 1 }}>Tushum · {month}</b>
          {lines.length > 1 && <span style={{ display: "flex", gap: 10, fontSize: 11.5, color: THEME.muted }}>{lines.map((l) => <span key={l} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><i style={{ width: 8, height: 8, borderRadius: "50%", background: lineColor(l, THEME.isDark) }} />{l === "UVIXPRINT" ? "UVIX" : "ONYX"}</span>)}</span>}
        </div>
        <RevChart days={days} lines={lines} />
      </div>

      {rows.length > 0 && (
        <div style={card()} data-testid="ph-managers">
          <div style={{ display: "flex", alignItems: "center", marginBottom: 4 }}>
            <b style={{ fontSize: 15, flex: 1 }}>Menejerlar</b>
            <button type="button" onClick={onManagers} data-testid="ph-managers-all" style={{ border: 0, background: "none", color: THEME.blue, fontWeight: 700, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit", padding: 6 }}>Hammasi ›</button>
          </div>
          {rows.map((r, i) => {
            const plan = Number(plans?.[r.name]) || 0, p = plan > 0 ? Math.round((r.m / plan) * 100) : null, on = openM === r.name;
            return (
              <div key={r.name} data-ph-mgr={r.name} style={{ borderTop: i ? `1px solid ${THEME.border}` : 0 }}>
                <button type="button" onClick={() => setOpenM(on ? null : r.name)} aria-expanded={on}
                  style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "10px 0", border: 0, background: "none", color: THEME.text, fontFamily: "inherit", textAlign: "left", cursor: "pointer" }}>
                  <Av name={r.name} size={36} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <b style={{ display: "block", fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.name}</b>
                    <span style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 5 }}>
                      <span style={{ flex: 1, height: 5, borderRadius: 3, background: THEME.chip, overflow: "hidden" }}>{p != null && <i style={{ display: "block", height: "100%", width: `${Math.min(100, p)}%`, borderRadius: 3, background: avColor(r.name) }} />}</span>
                      <small style={{ fontSize: 11, color: THEME.muted, whiteSpace: "nowrap" }}>{p != null ? `${p}% reja` : "reja yo'q"}</small>
                    </span>
                  </span>
                  <span style={{ textAlign: "right" }}><b style={{ fontSize: 15, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{mln(r.m)}</b><small style={{ display: "block", fontSize: 10.5, color: THEME.muted }}>{month}</small></span>
                  {on ? <ChevronDown size={15} color={THEME.dim} /> : <ChevronRight size={15} color={THEME.dim} />}
                </button>
                {on && (
                  <div data-testid="ph-mgr-detail" style={{ background: THEME.chip, borderRadius: 14, padding: "10px 10px 6px", marginBottom: 8 }}>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, fontSize: 11, color: THEME.muted, marginBottom: 6 }}>
                      {[["Bugun", r.d], ["Hafta", r.w], ["O'tgan oy", r.prevM]].map(([l, v]) => <div key={l}>{l}<b style={{ display: "block", fontSize: 13, color: THEME.text, fontVariantNumeric: "tabular-nums" }}>{v ? mln(v) : "—"}</b></div>)}
                    </div>
                    <div style={{ fontSize: 11, color: THEME.muted }}>8 hafta</div>
                    <Spark values={r.weeks} color={avColor(r.name)} w={300} h={56} fluid />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
