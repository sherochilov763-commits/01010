// GlassWidgets.jsx — 143c-eskiz: muzli shisha Dashboard bloklari.
//  • LineRings     — yo'nalishlar ulushi uch qavatli halqada (markazda jami tushum)
//  • MonthBars     — so'nggi 12 (yoki 6) oy tushumi: kapsula ustunlar, joriy oy yorqin
//  • PayGauge      — to'lov yig'ilishi: davrdagi buyurtmalarning necha foizi qarzsiz yopilgan (yarim doira)
//  • ActiveOrder   — eng so'nggi faol buyurtma va uning bosqich chizig'i
// Hammasi oddiy mavzularda ham ishlaydi; shisha rejimida ko'rinishi 143c bilan bir xil bo'ladi.
import { useEffect, useMemo, useState } from "react";
import { fetchTelegramChats } from "../../storage.js";
import { Card } from "../../components/ui.jsx";
import { THEME, withAlpha } from "../../theme.js";
import { orderDebt } from "../../lib/finance.js";
import { stagesFor, prodLabel } from "../../lib/production.js";
import { LINE_META } from "../../lib/lines.js";
import { mln } from "./Widgets2.jsx";

const box = { padding: "18px 20px", height: "100%", boxSizing: "border-box", display: "flex", flexDirection: "column", minWidth: 0 };
const H = ({ title, sub, right }) => (
  <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 15, fontWeight: 500, letterSpacing: -0.1 }}>{title}</div>
      {sub && <div style={{ fontSize: 12, color: THEME.muted, marginTop: 3 }}>{sub}</div>}
    </div>
    {right && <div style={{ marginLeft: "auto" }}>{right}</div>}
  </div>
);
const glass = () => THEME.mode === "glass";
const ringColors = () => [THEME.violet, mixSoft(THEME.violet), THEME.isDark ? "#5E8DB8" : "#94A3B8"];
function mixSoft(c) { return glass() ? "#E8F3FF" : withAlpha(c, 0.55); }

/* ---------- Yo'nalishlar halqasi ---------- */
export function LineRings({ orders, period, paymentsIn }) {
  const parts = useMemo(() => {
    const s = {};
    for (const p of paymentsIn(orders, period)) { const l = p.order.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT"; s[l] = (s[l] || 0) + (p.amount || 0); }
    return Object.entries(s).sort((a, b) => b[1] - a[1]);
  }, [orders, period, paymentsIn]);
  const total = parts.reduce((a, [, v]) => a + v, 0);
  const cols = ringColors();
  const R = [52, 41, 30];
  return (
    <Card className="uvix-dash-card" data-testid="dash-linerings" style={box}>
      <H title="Yo'nalishlar" sub="Tushum ulushi" />
      <div style={{ display: "flex", alignItems: "center", gap: 20, marginTop: 14, flexWrap: "wrap" }}>
        <svg width="124" height="124" viewBox="0 0 120 120" role="img" aria-label="Yo'nalishlar ulushi">
          <g fill="none" strokeLinecap="round" transform="rotate(-90 60 60)">
            {R.map((r, i) => {
              const L = 2 * Math.PI * r, v = parts[i] ? parts[i][1] / (total || 1) : 0;
              return (
                <g key={r}>
                  <circle cx="60" cy="60" r={r} stroke={THEME.isDark ? "rgba(255,255,255,.08)" : THEME.chip} strokeWidth="5" />
                  {v > 0 && <circle cx="60" cy="60" r={r} stroke={cols[i]} strokeWidth="5" strokeDasharray={L} strokeDashoffset={L * (1 - v)} style={{ transition: "stroke-dashoffset 1.2s cubic-bezier(.2,.8,.2,1)" }} />}
                </g>
              );
            })}
          </g>
          <text x="60" y="63" textAnchor="middle" fill={THEME.text} fontSize="19" fontWeight={glass() ? 300 : 600} fontFamily="inherit">{(Math.round(total / 1e5) / 10).toLocaleString("ru-RU")}</text>
          <text x="60" y="76" textAnchor="middle" fill={THEME.muted} fontSize="8" fontFamily="inherit">mln so'm</text>
        </svg>
        <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
          {parts.length === 0 && <span style={{ fontSize: 13, color: THEME.muted }}>Bu davrda tushum yo'q</span>}
          {parts.map(([l, v], i) => (
            <div key={l} style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, color: THEME.muted, display: "flex", alignItems: "center", gap: 6 }}><i style={{ width: 7, height: 7, borderRadius: "50%", background: cols[i] }} />{LINE_META[l]?.name || l}</div>
              <div style={{ fontSize: 22, fontWeight: glass() ? 300 : 600, letterSpacing: -0.6, fontVariantNumeric: "tabular-nums" }}>{Math.round((v / (total || 1)) * 100)}%</div>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

/* ---------- 12 oylik kapsula grafik ---------- */
const UZ_MS = ["Yan", "Fev", "Mar", "Apr", "May", "Iyn", "Iyl", "Avg", "Sen", "Okt", "Noy", "Dek"];
export function MonthBars({ orders, paymentsIn, todayKey }) {
  const [n, setN] = useState(12);
  const [hover, setHover] = useState(null);
  const months = useMemo(() => {
    const [y, m] = todayKey.split("-").map(Number);
    const out = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(y, m - 1 - i, 1), e = new Date(y, m - i, 0);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      out.push({ key, label: UZ_MS[d.getMonth()], from: `${key}-01`, to: `${key}-${String(e.getDate()).padStart(2, "0")}`, value: 0 });
    }
    const r = { from: out[0].from, to: out[out.length - 1].to };
    for (const p of paymentsIn(orders, r)) { const k = String(p.date).slice(0, 7); const b = out.find((x) => x.key === k); if (b) b.value += p.amount || 0; }
    return out;
  }, [orders, paymentsIn, todayKey]);
  const shown = months.slice(12 - n);
  const max = Math.max(1, ...shown.map((x) => x.value)) * 1.08;
  const g = glass();
  const chip = (t, on, click) => (
    <button type="button" onClick={click} style={{ padding: "5px 12px", borderRadius: 999, border: `1px solid ${THEME.border}`, background: on ? (g ? "#D7EEFF" : THEME.violetSoft) : "transparent", color: on ? (g ? "#10202E" : THEME.violet) : THEME.muted, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>{t}</button>
  );
  const h = hover != null ? shown[hover] : null;
  return (
    <Card className="uvix-dash-card" data-testid="dash-monthbars" style={box}>
      <H title="Oylik tushum" sub={h ? `${h.label}: ${mln(h.value)} so'm` : `So'nggi ${n} oy, mln so'm`} right={<div style={{ display: "flex", gap: 6 }}>{chip("6 oy", n === 6, () => setN(6))}{chip("12 oy", n === 12, () => setN(12))}</div>} />
      <div style={{ flex: 1, minHeight: 150, display: "flex", alignItems: "flex-end", gap: n === 6 ? 18 : 10, marginTop: 14 }} onMouseLeave={() => setHover(null)}>
        {shown.map((x, i) => {
          const last = i === shown.length - 1;
          const c = last ? THEME.violet : g ? "#FFFFFF" : THEME.isDark ? "#8A8A93" : "#C9CBD2";
          return (
            <div key={x.key} onMouseEnter={() => setHover(i)} title={`${x.label}: ${mln(x.value)}`} style={{ flex: 1, height: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: 7, justifyContent: "flex-end", cursor: "default", minWidth: 0 }}>
              <div style={{ width: "100%", maxWidth: 24, flex: 1, display: "flex", alignItems: "flex-end", borderRadius: 999, background: g ? "rgba(255,255,255,.05)" : "transparent" }}>
                <div className="uvix-capsule" style={{ width: "100%", height: `${Math.max(x.value ? 4 : 0, (x.value / max) * 100)}%`, borderRadius: 999, background: `linear-gradient(180deg, ${withAlpha(c, last ? 1 : 0.9)}, ${withAlpha(c, 0.18)})`, boxShadow: last ? `0 0 20px ${withAlpha(THEME.violet, 0.5)}` : "none", opacity: hover == null || hover === i ? 1 : 0.5, transition: "height .8s cubic-bezier(.2,.8,.2,1), opacity .2s" }} />
              </div>
              <span style={{ fontSize: 10.5, color: THEME.muted }}>{x.label}</span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/* ---------- To'lov yig'ilishi ---------- */
export function PayGauge({ orders, period }) {
  const { pct, done, all } = useMemo(() => {
    const L = (orders || []).filter((o) => o && !o.deletedAt && (o.agreementUzs || 0) > 0 && String(o.date || "").slice(0, 10) >= period.from && String(o.date || "").slice(0, 10) <= period.to);
    const d = L.filter((o) => orderDebt(o) <= 0).length;
    return { pct: L.length ? Math.round((d / L.length) * 100) : 0, done: d, all: L.length };
  }, [orders, period]);
  const L = 145;
  return (
    <Card className="uvix-dash-card" data-testid="dash-paygauge" style={{ ...box, alignItems: "center", textAlign: "center" }}>
      <div style={{ alignSelf: "stretch", textAlign: "left" }}><H title="To'lov yig'ilishi" /></div>
      <svg viewBox="0 0 120 74" style={{ width: "100%", maxWidth: 190, marginTop: 10 }} role="img" aria-label={`${pct}% qarzsiz`}>
        <g fill="none" strokeLinecap="round">
          <path d="M14 66 A46 46 0 0 1 106 66" stroke={THEME.isDark ? "rgba(255,255,255,.1)" : THEME.chip} strokeWidth="9" />
          <path d="M14 66 A46 46 0 0 1 106 66" stroke={THEME.violet} strokeWidth="9" strokeDasharray={L} strokeDashoffset={L * (1 - pct / 100)} style={{ transition: "stroke-dashoffset 1.3s cubic-bezier(.2,.8,.2,1)" }} />
        </g>
        <text x="60" y="64" textAnchor="middle" fill={THEME.text} fontSize="24" fontWeight={glass() ? 300 : 600} fontFamily="inherit">{pct}%</text>
      </svg>
      <div style={{ fontSize: 12, color: THEME.muted, marginTop: 4 }}>qarzsiz yopilgan buyurtmalar · {done} / {all}</div>
    </Card>
  );
}

/* ---------- Faol buyurtma ---------- */
export function ActiveOrder({ orders, stageOf, onOpen }) {
  const o = useMemo(() => {
    const act = (orders || []).filter((x) => x && !x.deletedAt && (stageOf ? stageOf(x) : x.prodStage) && (stageOf ? stageOf(x) : x.prodStage) !== "delivered");
    act.sort((a, b) => String(b.stageAt || b.updatedAt || b.date || "").localeCompare(String(a.stageAt || a.updatedAt || a.date || "")));
    return act[0] || null;
  }, [orders, stageOf]);
  if (!o) {
    return <Card className="uvix-dash-card" data-testid="dash-activeorder" style={box}><H title="Faol buyurtma" /><div style={{ fontSize: 13, color: THEME.muted, marginTop: 12 }}>Hozir ishdagi buyurtma yo'q</div></Card>;
  }
  const line = o.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT";
  const st = stageOf ? stageOf(o) : o.prodStage;
  const steps = stagesFor(line).filter((s) => s !== "delivered");
  const idx = Math.max(0, steps.indexOf(st));
  const who = o.manager || o.createdBy || "";
  const ini = who.split(/\s+/).map((x) => x[0]).join("").slice(0, 2).toUpperCase();
  return (
    <Card className="uvix-dash-card" data-testid="dash-activeorder" onClick={() => onOpen?.(o)} style={{ ...box, cursor: onOpen ? "pointer" : "default" }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 12, color: THEME.muted }}>Buyurtma {o.orderNumber}</div>
          <div style={{ fontSize: 18, fontWeight: glass() ? 400 : 600, marginTop: 4, letterSpacing: -0.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{[o.jobTitle || o.title || o.customer, prodLabel(st, line)].filter(Boolean).join(" · ")}</div>
        </div>
        {ini && <span title={who} style={{ width: 34, height: 34, borderRadius: "50%", background: THEME.isDark ? "rgba(255,255,255,.14)" : THEME.chip, display: "grid", placeItems: "center", fontSize: 12, fontWeight: 600, flexShrink: 0 }}>{ini}</span>}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: THEME.muted, marginTop: "auto", paddingTop: 14 }}>
        <span>Bosqich {idx + 1}/{steps.length}</span><span>{Math.round(((idx + 1) / steps.length) * 100)}%</span>
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
        {steps.map((s, i) => (
          <i key={s} title={prodLabel(s, line)} style={{ flex: 1, height: 22, borderRadius: 7, background: i <= idx ? `linear-gradient(90deg, ${THEME.violet}, ${withAlpha(THEME.violet, 0.45)})` : THEME.isDark ? "rgba(255,255,255,.08)" : THEME.chip }} />
        ))}
      </div>
    </Card>
  );
}

/* ---------- Telegram: so'nggi yozishmalar ---------- */
export function TgChatsCard({ onOpen }) {
  const [chats, setChats] = useState(null);
  useEffect(() => {
    let alive = true;
    const load = () => fetchTelegramChats().then((c) => alive && setChats(c.slice(0, 3))).catch(() => alive && setChats([]));
    load();
    const t = setInterval(load, 60000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  const ini = (n) => String(n || "?").split(/\s+/).map((x) => x[0]).join("").slice(0, 2).toUpperCase();
  return (
    <Card className="uvix-dash-card" data-testid="dash-tgchats" style={box}>
      <H title="Telegram" right={onOpen && <button type="button" onClick={onOpen} style={{ border: 0, background: "none", color: THEME.muted, fontSize: 12, cursor: "pointer", fontFamily: "inherit", padding: 0 }}>hammasi</button>} />
      <div style={{ marginTop: 8, display: "flex", flexDirection: "column" }}>
        {chats === null && <div style={{ fontSize: 13, color: THEME.muted, padding: "8px 0" }}>Yuklanmoqda…</div>}
        {chats && chats.length === 0 && <div style={{ fontSize: 13, color: THEME.muted, padding: "8px 0" }}>Telegram ulanmagan yoki yozishma yo'q</div>}
        {(chats || []).map((c, i) => (
          <button key={c.chatId} type="button" onClick={onOpen} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", border: 0, borderTop: i ? `1px solid ${THEME.border}` : 0, background: "none", color: THEME.text, textAlign: "left", cursor: "pointer", fontFamily: "inherit", minWidth: 0 }}>
            <span style={{ width: 34, height: 34, borderRadius: "50%", background: THEME.isDark ? "rgba(255,255,255,.14)" : THEME.chip, display: "grid", placeItems: "center", fontSize: 12, fontWeight: 600, flexShrink: 0 }}>{ini(c.name)}</span>
            <span style={{ minWidth: 0, flex: 1 }}>
              <span style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13.5, fontWeight: 500 }}>{c.name || c.username || c.phone || "Chat"}{c.unread && <i style={{ width: 7, height: 7, borderRadius: "50%", background: THEME.violet }} />}</span>
              <span style={{ display: "block", fontSize: 12, color: THEME.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.lastText || ""}</span>
            </span>
          </button>
        ))}
      </div>
    </Card>
  );
}
