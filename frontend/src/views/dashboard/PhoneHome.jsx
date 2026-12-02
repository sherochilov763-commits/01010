// PhoneHome.jsx — 155-eskiz, 2-variant: telefon bosh sahifasi (muzli shisha rejimida).
// Tepada 4 raqam; ostida almashtirgich: «Qilish kerak» (Diqqat bandlari + yangi lidlar) | «Ishda» (faol buyurtmalar).
// 157: shisha rejimida ikki bo'lim orasida barmoq bilan sudrab o'tiladi (SwipeTabs, prujina harakati).
// Eski to'liq hisobot «Batafsil hisobot» ichida — hech narsa yo'qolmaydi.
import { useMemo, useState } from "react";
import { THEME, withAlpha } from "../../theme.js";
import { CountUp } from "../../components/Ambient.jsx";
import { prodLabel } from "../../lib/production.js";
import { mln } from "./Widgets2.jsx";
import { GlassLayer } from "../../components/LiquidGlass.jsx";
import { SwipeTabs } from "../../components/SwipeTabs.jsx";

const TONE = () => ({ green: "#7FF0B5", amber: "#FFC266", violet: "#C9A6FF", blue: THEME.violet, rose: "#FF8A7A" });
const ICON = { ready: "✓", debt: "!", design: "✎", queue: "＋", custmsg: "✉", leads: "●" };
const STAGE_C = { new: "#B8C2CC", design: "#C9A6FF", printing: "#8FD0FF", ready: "#7FF0B5" };

export function PhoneHome({ K, cashNow, canCash, periodLabel, attn, onAttn, newLeads, onLeads, orders, stageOf, onOpenOrder, onGo, children }) {
  const [tab, setTab] = useState("todo");
  const [more, setMore] = useState(false);
  const st = stageOf || ((o) => o.prodStage);
  const work = useMemo(() => {
    const order = { ready: 0, printing: 1, design: 2, new: 3 };
    return (orders || []).filter((o) => o && !o.deletedAt && st(o) && st(o) !== "delivered")
      .sort((a, b) => (order[st(a)] ?? 9) - (order[st(b)] ?? 9) || String(b.date || "").localeCompare(String(a.date || "")));
  }, [orders, st]);
  const todo = useMemo(() => {
    const L = [...(attn || [])];
    if (newLeads > 0) L.push({ key: "leads", tone: "blue", title: `${newLeads} ta yangi lid javob kutmoqda`, sub: "CRM · «Yangi lid» bosqichi", action: "Ochish" });
    return L;
  }, [attn, newLeads]);
  const tones = TONE();
  const glass = THEME.mode === "glass";
  const TABS = (
    <div role="tablist" aria-label="Bosh sahifa" style={{ display: "flex", padding: 3, borderRadius: 12, background: THEME.isDark ? "rgba(255,255,255,.06)" : THEME.chip, marginTop: 4 }}>
      {[["todo", `Qilish kerak · ${todo.length}`], ["work", `Ishda · ${work.length}`]].map(([k, l]) => (
        <button key={k} type="button" role="tab" aria-selected={tab === k} data-phtab={k} onClick={() => setTab(k)}
          style={{ flex: 1, border: 0, borderRadius: 9, padding: "8px 6px", fontSize: 12.5, fontFamily: "inherit", cursor: "pointer", whiteSpace: "nowrap",
            background: tab === k ? THEME.card : "transparent", color: tab === k ? THEME.text : THEME.muted, fontWeight: tab === k ? 600 : 500 }}>{l}</button>
      ))}
    </div>
  );
  const tile = (label, value, { color, sub, onClick, id }) => (
    <button type="button" className="uvix-card uvix-lg uvix-ph-k" data-testid={`ph-kpi-${id}`} onClick={onClick}
      style={{ textAlign: "left", padding: "12px 14px", borderRadius: 18, border: `1px solid ${THEME.border}`, background: THEME.card, color: THEME.text, cursor: "pointer", fontFamily: "inherit", minWidth: 0 }}>
      <GlassLayer />
      <span style={{ display: "block", fontSize: 11.5, color: THEME.muted }}>{label}</span>
      <span style={{ display: "block", fontSize: 25, fontWeight: 300, letterSpacing: -0.8, marginTop: 2, color: color || THEME.text, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}><CountUp value={value} /></span>
      {sub && <span style={{ display: "block", fontSize: 10.5, color: THEME.dim, marginTop: 1 }}>{sub}</span>}
    </button>
  );

  const todoEl = (
    <div data-testid="ph-todo" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {todo.length === 0 && <div className="uvix-card" style={{ padding: 18, borderRadius: 18, border: `1px solid ${THEME.border}`, background: THEME.card, textAlign: "center", color: THEME.muted, fontSize: 13.5 }}>Hammasi joyida ✓</div>}
      {todo.map((it) => {
        const c = tones[it.tone] || THEME.violet;
        return (
          <button key={it.key} type="button" data-todo={it.key} className="uvix-card uvix-lg" onClick={() => (it.key === "leads" ? onLeads() : onAttn(it))}
            style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 13px", borderRadius: 18, border: `1px solid ${THEME.border}`, background: THEME.card, color: THEME.text, textAlign: "left", cursor: "pointer", fontFamily: "inherit" }}>
            <GlassLayer />
            <span style={{ width: 34, height: 34, borderRadius: 12, background: withAlpha(c, 0.2), color: c, display: "grid", placeItems: "center", fontWeight: 700, flexShrink: 0 }}>{it.count && it.count > 1 ? it.count : ICON[it.key] || "•"}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <b style={{ display: "block", fontSize: 13.5, fontWeight: 500 }}>{it.title}</b>
              <small style={{ display: "block", fontSize: 11.5, color: THEME.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.sub}</small>
            </span>
            {it.action && <span style={{ fontSize: 11.5, padding: "5px 10px", borderRadius: 99, background: THEME.isDark ? "rgba(255,255,255,.1)" : THEME.chip, flexShrink: 0 }}>{it.action}</span>}
          </button>
        );
      })}
    </div>
  );

  const workEl = (
    <div data-testid="ph-work" className="uvix-card uvix-lg" style={{ position: "relative", borderRadius: 18, border: `1px solid ${THEME.border}`, background: THEME.card, overflow: "hidden" }}>
      <GlassLayer />
      {work.length === 0 && <div style={{ padding: 18, textAlign: "center", color: THEME.muted, fontSize: 13.5 }}>Ishda buyurtma yo'q</div>}
      {work.slice(0, 12).map((o, i) => {
        const s = st(o), line = o.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT";
        return (
          <button key={o.id} type="button" onClick={() => onOpenOrder?.(o)}
            style={{ display: "flex", width: "100%", alignItems: "center", gap: 10, padding: "11px 14px", border: 0, borderTop: i ? `1px solid ${THEME.border}` : 0, background: "none", color: THEME.text, textAlign: "left", cursor: "pointer", fontFamily: "inherit" }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: STAGE_C[s] || THEME.muted, flexShrink: 0 }} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <b style={{ display: "block", fontSize: 13.5, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.title || o.jobTitle || o.orderNumber}</b>
              <small style={{ fontSize: 11, color: THEME.dim }}>{[o.customer, o.orderNumber].filter(Boolean).join(" · ")}</small>
            </span>
            <span style={{ fontSize: 12, color: STAGE_C[s] || THEME.muted, flexShrink: 0 }}>{prodLabel(s, line)}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div data-testid="phone-home" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
        {tile("Tushum", mln(K.income), { id: "income", sub: periodLabel, onClick: () => onGo("operations", { typeFilter: "kirim" }) })}
        {tile("Qarz", mln(K.debtNow), { id: "debt", color: K.debtNow > 0 ? tones.rose : THEME.muted, sub: `${K.debtors} mijoz`, onClick: () => onGo("orders", { onlyDebt: true }) })}
        {canCash
          ? tile("Kassada", mln(cashNow), { id: "cash", color: cashNow < 0 ? tones.rose : undefined, sub: "hozir", onClick: () => onGo("kassa", {}) })
          : tile("Yangi buyurtma", mln(K.newSum), { id: "new", sub: `${K.newCount} ta`, onClick: () => onGo("orders", {}) })}
        {tile("Ishda", `${work.length} ta`, { id: "work", sub: work.filter((o) => st(o) === "ready").length ? `${work.filter((o) => st(o) === "ready").length} tasi tayyor` : "", onClick: () => setTab("work") })}
      </div>

      {glass ? (
        <div style={{ marginTop: 4 }}>
          <SwipeTabs label="Bosh sahifa" testId="ph-seg" value={tab} onChange={setTab}
            tabs={[{ value: "todo", label: `Qilish kerak · ${todo.length}` }, { value: "work", label: `Ishda · ${work.length}` }]}>
            {todoEl}
            {workEl}
          </SwipeTabs>
        </div>
      ) : (
        <>
          {TABS}
          {tab === "todo" && todoEl}
          {tab === "work" && workEl}
        </>
      )}

      <button type="button" data-testid="ph-more" onClick={() => setMore((v) => !v)} aria-expanded={more}
        style={{ alignSelf: "center", marginTop: 4, padding: "8px 16px", borderRadius: 99, border: `1px solid ${THEME.border}`, background: "transparent", color: THEME.muted, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}>
        {more ? "Batafsil hisobotni yopish ▴" : "Batafsil hisobot ▾"}
      </button>
      {more && children}
    </div>
  );
}
