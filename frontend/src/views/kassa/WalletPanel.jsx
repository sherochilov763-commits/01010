// WalletPanel.jsx — Kassalar tepasi (eskiz 166): yo'nalish (UVIX / ONYX) → hamyon (Naqd · Karta · Bank) →
// oy (‹ Dekabr ›) → oy hisobi «O'tgan oydan + Kirim − Chiqim ± O'tkazma = Qoldiq» va tekshiruv qatori →
// Kalendar yoki Ro'yxat (kunlar bo'yicha harakatlar). Naqd — «Sanash», Karta — CardXabar bilan solishtirish.
import { useEffect, useMemo, useState } from "react";
import { ArrowDownLeft, ArrowRightLeft, ArrowUpRight, Calculator, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, CreditCard, Landmark, List, Plus, Wallet } from "lucide-react";
import { Button, Card, Field, Modal, getInputStyle } from "../../components/ui.jsx";
import { LINE_META } from "../../lib/lines.js";
import { lastCount } from "../../lib/kassa.js";
import { fmt, money, todayStr, uid } from "../../lib/format.js";
import { fetchCardTx } from "../../storage.js";
import { monthBalance } from "../card/CardView.jsx";
import { THEME } from "../../theme.js";

const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const WD = ["Du", "Se", "Cho", "Pa", "Ju", "Sha", "Ya"];
const SHORT = { UVIXPRINT: "UVIX", UVONYX: "ONYX" };
const WALLETS = [["naqd", "Naqd", Wallet], ["karta", "Karta", CreditCard], ["bank", "Bank", Landmark]];
// Karta ••8313 (CardXabar) qaysi yo'nalishniki — hozircha UVIX
export const CARD_LINE = "UVIXPRINT";
const sgn = (v) => (v < 0 ? "−" : "") + fmt(Math.abs(Math.round(v)));
const signed = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(Math.abs(Math.round(v)));
const addMonth = (m, d) => { const [y, mo] = m.split("-").map(Number); const x = new Date(y, mo - 1 + d, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`; };
const prevDay = (d) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() - 1); return x.toISOString().slice(0, 10); };
const dayLabel = (d) => { const t = todayStr(); if (d === t) return "Bugun"; if (d === prevDay(t)) return "Kecha"; const [, m, dd] = d.split("-").map(Number); return `${dd}-${MONTHS[m - 1].toLowerCase()}`; };
const pill = (bg, c) => ({ fontSize: 11.5, fontWeight: 600, padding: "3px 8px", borderRadius: 7, display: "inline-flex", alignItems: "center", gap: 4, background: bg, color: c, whiteSpace: "nowrap", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis" });

export function WalletPanel({ lines, rep, kassa, moves, transfers, month, setMonth, isAdmin, canCount, canTransfer, onCount, onTransfer, onExpense, onIncome, today: tday, wide = false, fixed = null, top = null, orders = [], onPayOrder = null, onKirim = null, onFx = null, onUsdCount = null, children }) {
  const [usdCnt, setUsdCnt] = useState(null); // 213: Naqd $ sanash — sanalgan $
  const [fx, setFx] = useState(null); // 213: dollarni almashtirish — { usd, uzs }
  // 171: «Pul» → Hamyonlar: hamyon tepadagi qatordan tanlanadi (fixed = { line, type }), bu yerda tanlov yo'q
  const [wLineSel, setWLine] = useState(lines[0]);
  const wLine = fixed?.line || wLineSel;
  useEffect(() => { if (!lines.includes(wLineSel)) setWLine(lines[0]); }, [lines.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const [wSel, setW] = useState("naqd");
  const w = fixed?.type || wSel;
  const [view, setView] = useState(() => { try { return localStorage.getItem("uvix:kassaView") || "list"; } catch { return "list"; } });
  useEffect(() => { try { localStorage.setItem("uvix:kassaView", view); } catch { /* ignore */ } }, [view]);
  const [selDay, setSelDay] = useState("");
  useEffect(() => setSelDay(""), [month, wLine, w]);
  const [addOpen, setAddOpen] = useState(false);

  // Karta: CardXabar xabarlari (faqat rahbar) — oy bo'yicha solishtirish
  const [cardItems, setCardItems] = useState(null);
  useEffect(() => { if (isAdmin) fetchCardTx().then((d) => setCardItems(d?.items || [])).catch(() => setCardItems([])); }, [isAdmin]);
  const cardCheck = useMemo(() => {
    if (!cardItems || !cardItems.length) return null;
    const [y, m] = month.split("-").map(Number);
    return monthBalance(cardItems, new Date(y, m - 1, 1), new Date(y, m, 1));
  }, [cardItems, month]);

  const today = todayStr();
  const r = rep.rows[wLine][w];
  const tr = r.tin - r.tout;
  const calc = r.open + r.in - r.out + tr;
  const cnt = lastCount(transfers, wLine, today);
  const [y, mo] = month.split("-").map(Number);
  const isCurMonth = month === today.slice(0, 7);

  // Shu hamyon harakatlari (eskidan yangiga qoldiq bilan)
  const list = useMemo(() => {
    const mine = moves.filter((m) => (m.line === wLine && m.type === w) || (m.kind === "transfer" && m.toLine === wLine && m.toType === w));
    let bal = r.open;
    return [...mine].reverse().map((m) => {
      const delta = m.kind === "in" ? m.amount : m.kind === "out" ? -m.amount : m.line === wLine && m.type === w ? -m.amount : m.amount;
      bal += delta; return { ...m, delta, bal };
    }).reverse();
  }, [moves, wLine, w, r.open]);
  const byDay = useMemo(() => { const g = new Map(); for (const m of list) { if (!g.has(m.date)) g.set(m.date, { in: 0, out: 0, items: [] }); const x = g.get(m.date); if (m.delta > 0) x.in += m.delta; else x.out -= m.delta; x.items.push(m); } return g; }, [list]);
  const shown = selDay ? list.filter((m) => m.date === selDay) : list;
  const groups = []; for (const m of shown) { const last = groups[groups.length - 1]; if (last && last.d === m.date) last.items.push(m); else groups.push({ d: m.date, items: [m] }); }

  const status = (l, t) => {
    if (t === "naqd") { const c = lastCount(transfers, l, today); return c ? <span data-counted="1" style={pill(THEME.greenBg, THEME.greenText)}><CheckCircle2 size={12} /> bugun sanalgan{c.diff ? ` · farq ${signed(c.diff)}` : ""}</span> : <span data-counted="0" style={pill(THEME.amberBg, THEME.amber)}>bugun sanalmagan</span>; }
    if (t === "karta" && l === CARD_LINE && cardCheck) return cardCheck.diff === 0 ? <span data-card-ok="1" style={pill(THEME.greenBg, THEME.greenText)}><CheckCircle2 size={12} /> CardXabar bilan mos</span> : <span data-card-ok="0" style={pill(THEME.amberBg, THEME.amber)}>CardXabar farqi {signed(cardCheck.diff)}</span>;
    return <span style={pill(THEME.chip, THEME.muted)}>{t === "bank" ? "qo'lda" : "ilova hisobi"}</span>;
  };
  const seg = (on, onClick, children, extra = {}) => (
    <button type="button" onClick={onClick} aria-pressed={on} {...extra}
      style={{ border: 0, borderRadius: 8, padding: "6px 12px", display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", background: on ? THEME.card : "transparent", color: on ? THEME.text : THEME.muted, boxShadow: on ? THEME.shadowSm : "none" }}>{children}</button>
  );

  // Kalendar to'ri (Dushanbadan)
  const first = new Date(y, mo - 1, 1), days = new Date(y, mo, 0).getDate(), lead = (first.getDay() + 6) % 7;
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  while (cells.length % 7) cells.push(null);

  // 170: «Bugungi naqd» — ertalabki qoldiq, bugungi yozuvlar (bot / ilova, kim), kutilgan summa va sanash
  const todayEl = tday ? (() => {
    const open = tday.rep.rows[wLine].naqd.open;
    const tl = tday.moves.filter((m) => (m.line === wLine && m.type === "naqd") || (m.kind === "transfer" && m.toLine === wLine && m.toType === "naqd"))
      .map((m) => ({ ...m, delta: m.kind === "in" ? m.amount : m.kind === "out" ? -m.amount : m.line === wLine && m.type === "naqd" ? -m.amount : m.amount }));
    const exp = open + tl.reduce((s2, m) => s2 + m.delta, 0);
    const tm = (iso) => { if (!iso) return ""; const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
    return (
      <Card data-testid="today-cash" style={{ padding: 0, overflow: "hidden", border: `1.5px solid ${THEME.blue}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 14px", borderBottom: `1px solid ${THEME.border}` }}>
          <Wallet size={15} /><b style={{ fontSize: 14 }}>Bugungi naqd · {SHORT[wLine] || LINE_META[wLine].name}</b>
          <span style={{ marginLeft: "auto", fontSize: 12, color: THEME.muted }}>{dayLabel(today)}</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, padding: "12px 14px" }}>
          <div><div style={{ fontSize: 12, color: THEME.muted }}>Ertalab</div><b style={{ fontVariantNumeric: "tabular-nums" }}>{sgn(open)}</b></div>
          <div><div style={{ fontSize: 12, color: THEME.muted }}>Kassada bo'lishi kerak</div><b data-testid="today-expected" style={{ fontSize: 18, fontVariantNumeric: "tabular-nums" }}>{sgn(exp)}</b></div>
        </div>
        {tl.length === 0 && <div style={{ padding: "10px 14px", borderTop: `1px solid ${THEME.border}`, fontSize: 13, color: THEME.muted }}>Bugun naqd harakat yo'q</div>}
        <div style={{ maxHeight: wide ? 360 : "none", overflowY: "auto" }} className="uvix-scroll">
          {tl.map((m, i) => (
            <div key={i} data-today-move style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 14px", borderTop: `1px solid ${THEME.border}` }}>
              <span style={{ fontSize: 12, color: THEME.muted, width: 38, flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{tm(m.at)}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.title || "O'tkazma"}</div>
                <div style={{ fontSize: 11.5, color: THEME.muted, display: "flex", gap: 6, alignItems: "center" }}>
                  <span data-via={m.via} style={{ fontSize: 10.5, fontWeight: 700, padding: "0 6px", borderRadius: 5, background: m.via === "bot" ? THEME.blueBg : THEME.chip, color: m.via === "bot" ? THEME.blueText : THEME.muted }}>{m.via || "ilova"}</span>{m.who}
                </div>
              </span>
              <b style={{ color: m.delta > 0 ? THEME.greenText : THEME.rose, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{signed(m.delta)}</b>
            </div>
          ))}
        </div>
        <div style={{ padding: "12px 14px", borderTop: `1px solid ${THEME.border}`, display: "flex", flexDirection: "column", gap: 8 }}>
          <div data-testid="today-status" style={{ fontSize: 12.5, color: cnt ? (cnt.diff ? THEME.amber : THEME.greenText) : THEME.amber }}>
            {cnt ? `✓ Sanaldi: ${fmt(cnt.counted)}${cnt.diff ? ` · farq ${signed(cnt.diff)}` : " · mos"} · ${cnt.createdBy || ""}${cnt.via === "bot" ? " (bot)" : ""}` : "🌙 Bugun hali sanalmagan — kechqurun bot ham so'raydi"}
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            {canCount && <Button onClick={() => onCount(wLine)} data-testid="today-count" style={{ flex: 1, justifyContent: "center" }}><Calculator size={14} /> Sanash</Button>}
            <Button variant="ghost" onClick={() => { setW("naqd"); setAddOpen(true); }} data-testid="today-add"><Plus size={14} /> Kirim / chiqim</Button>
          </div>
          <div style={{ fontSize: 11.5, color: THEME.muted, lineHeight: 1.5 }}>Botga ham yozsa bo'ladi: <b style={{ color: THEME.text }}>+1 200 000 Aziz</b> yoki <b style={{ color: THEME.text }}>−45 000 taksi</b></div>
        </div>
      </Card>
    );
  })() : null;

  return (
    <div data-testid="wallet-panel" style={wide && (!fixed || w === "naqd") ? { display: "grid", gridTemplateColumns: "minmax(0, 1.65fr) minmax(310px, 1fr)", gap: 16, alignItems: "start" } : { display: "flex", flexDirection: "column", gap: 12 }}>
    <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
      {top}
      {!fixed && lines.length > 1 && (
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 12.5, color: THEME.muted }}>Naqd · Karta · Bank — kompaniya puli bitta joyda</span>
          <div role="tablist" aria-label="Yo'nalish" data-testid="wallet-line" style={{ marginLeft: "auto", display: "inline-flex", background: THEME.chip, borderRadius: 10, padding: 3 }}>
            {lines.map((l) => seg(wLine === l, () => setWLine(l), SHORT[l] || LINE_META[l].name, { key: l, "data-l": l, role: "tab" }))}
          </div>
        </div>
      )}

      {!fixed && <div data-testid="cash-count" style={{ display: "grid", gridTemplateColumns: wide ? "repeat(3, minmax(0, 1fr))" : "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
        {WALLETS.map(([t, label, I]) => {
          const on = w === t;
          return (
            <button key={t} type="button" onClick={() => setW(t)} data-wallet={t} data-cash-line={t === "naqd" ? wLine : undefined} aria-pressed={on}
              style={{ textAlign: "left", fontFamily: "inherit", color: THEME.text, cursor: "pointer", background: THEME.card, border: `1px solid ${on ? THEME.blue : THEME.border}`, boxShadow: on ? `0 0 0 1px ${THEME.blue}` : THEME.shadowSm, borderRadius: 16, padding: "12px 14px", minWidth: 0 }}>
              <div style={{ fontSize: 12.5, color: THEME.muted, display: "flex", alignItems: "center", gap: 6 }}><I size={13} /> {label}{t === "karta" && wLine === CARD_LINE && cardItems?.length ? ` ••${cardItems.find((x) => x.card)?.card || ""}` : ""}</div>
              <div data-wallet-bal style={{ fontSize: wide ? 18 : 20, fontWeight: 700, fontVariantNumeric: "tabular-nums", margin: "3px 0 6px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: kassa[wLine][t].bal < 0 ? THEME.rose : THEME.text }}>{wide ? sgn(kassa[wLine][t].bal) : money(kassa[wLine][t].bal)}</div>
              {status(wLine, t)}
            </button>
          );
        })}
      </div>}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {w === "naqd" && canCount && <Button onClick={() => onCount(wLine)} data-testid={`cash-count-${wLine}`}><Calculator size={14} /> Sanash</Button>}
        {canTransfer && <Button variant="ghost" onClick={onTransfer} data-testid="wallet-transfer"><ArrowRightLeft size={14} /> O'tkazma</Button>}
        {onKirim && <Button onClick={() => onKirim(wLine, w)} data-testid="wallet-kirim"><Plus size={14} /> Kirim</Button>}
        <Button variant="ghost" onClick={() => setAddOpen(true)} data-testid="wallet-add"><Plus size={14} /> {onKirim ? "Chiqim / boshqa" : "Kirim / chiqim"}</Button>
      </div>
      {w === "naqd" && kassa[wLine]?.usd && (kassa[wLine].usd.in > 0 || kassa[wLine].usd.bal !== 0) && (
        <div data-testid="wallet-usd" style={{ border: `1px solid ${THEME.border}`, borderRadius: 12, padding: "10px 14px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span style={{ fontSize: 12.5, color: THEME.muted }}>Naqd $ · {SHORT[wLine] || wLine}</span>
          <b style={{ fontSize: 18, fontVariantNumeric: "tabular-nums" }}>${String(kassa[wLine].usd.bal).replace(".", ",")}</b>
          <span style={{ flex: 1 }} />
          {onUsdCount && !fx && usdCnt == null && <Button variant="ghost" onClick={() => setUsdCnt("")} data-testid="usd-count"><Calculator size={14} /> Sanash</Button>}
          {usdCnt != null && <span style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <input autoFocus value={usdCnt} onChange={(e) => setUsdCnt(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="sanalgan $" inputMode="decimal" data-testid="usd-count-val" style={{ ...getInputStyle(), width: 110, height: 34, minHeight: 34, textAlign: "right" }} />
            {usdCnt !== "" && (() => { const c = Math.round((Number(String(usdCnt).replace(",", ".")) || 0) * 100) / 100, dd = Math.round((c - kassa[wLine].usd.bal) * 100) / 100; return <span style={{ fontSize: 12.5, color: dd ? THEME.rose : THEME.green }}>{dd ? `farq ${dd > 0 ? "+" : "−"}$${String(Math.abs(dd)).replace(".", ",")}` : "mos"}</span>; })()}
            <Button data-testid="usd-count-save" onClick={async () => { const c = Math.round((Number(String(usdCnt).replace(",", ".")) || 0) * 100) / 100; if (!(c >= 0) || usdCnt === "") return; await onUsdCount({ line: wLine, counted: c, expected: kassa[wLine].usd.bal }); setUsdCnt(null); }}>Saqlash</Button>
            <Button variant="ghost" onClick={() => setUsdCnt(null)}>✕</Button>
          </span>}
          {onFx && !fx && kassa[wLine].usd.bal > 0 && <Button variant="ghost" onClick={() => setFx({ usd: "", uzs: "" })} data-testid="usd-fx">Almashtirish → so'm</Button>}
          {fx && <span style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <input value={fx.usd} onChange={(e) => setFx({ ...fx, usd: e.target.value.replace(/[^\d.,]/g, "") })} placeholder="$" inputMode="decimal" data-testid="usd-fx-usd" style={{ ...getInputStyle(), width: 90, height: 34, minHeight: 34, textAlign: "right" }} />
            <span style={{ color: THEME.dim }}>→</span>
            <input value={fx.uzs} onChange={(e) => { const x = e.target.value.replace(/\D/g, ""); setFx({ ...fx, uzs: x ? fmt(Number(x)) : "" }); }} placeholder="olingan so'm" inputMode="numeric" data-testid="usd-fx-uzs" style={{ ...getInputStyle(), width: 140, height: 34, minHeight: 34, textAlign: "right" }} />
            <Button data-testid="usd-fx-save" onClick={async () => { const u = Math.round((Number(String(fx.usd).replace(",", ".")) || 0) * 100) / 100, z = Number(String(fx.uzs).replace(/\D/g, "")) || 0; if (!(u > 0 && z > 0) || u > kassa[wLine].usd.bal) return; await onFx({ line: wLine, usd: u, amount: z }); setFx(null); }}>Saqlash</Button>
            <Button variant="ghost" onClick={() => setFx(null)}>✕</Button>
          </span>}
        </div>
      )}
      {!wide && (!fixed || w === "naqd") && todayEl}

      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <button type="button" onClick={() => setMonth(addMonth(month, -1))} aria-label="Oldingi oy" data-testid="w-prev" style={navBtn()}><ChevronLeft size={16} /></button>
        <b data-testid="w-month" style={{ fontSize: 15.5, minWidth: 120, textAlign: "center" }}>{MONTHS[mo - 1]} {y}</b>
        <button type="button" onClick={() => setMonth(addMonth(month, 1))} aria-label="Keyingi oy" data-testid="w-next" disabled={isCurMonth} style={{ ...navBtn(), opacity: isCurMonth ? 0.4 : 1 }}><ChevronRight size={16} /></button>
        <div role="tablist" aria-label="Ko'rinish" data-testid="w-view" style={{ marginLeft: "auto", display: "inline-flex", background: THEME.chip, borderRadius: 10, padding: 3 }}>
          {seg(view === "cal", () => setView("cal"), <><CalendarDays size={14} /> Kalendar</>, { "data-v": "cal", role: "tab" })}
          {seg(view === "list", () => setView("list"), <><List size={14} /> Ro'yxat</>, { "data-v": "list", role: "tab" })}
        </div>
      </div>

      <Card data-testid="w-balance" style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(${wide ? 105 : 140}px, 1fr))` }}>
          {[["O'tgan oydan", sgn(r.open), THEME.text, "open"], ["+ Kirim", r.in ? "+" + fmt(r.in) : "0", r.in ? THEME.greenText : THEME.text, "in"], ["− Chiqim", r.out ? "−" + fmt(r.out) : "0", r.out ? THEME.rose : THEME.text, "out"], ...(tr ? [["± O'tkazma", signed(tr), tr > 0 ? THEME.greenText : THEME.rose, "tr"]] : []), ["= Qoldiq", wide ? sgn(r.close) : money(r.close), r.close < 0 ? THEME.rose : THEME.text, "close"]].map(([l, v, c, k], i) => (
            <div key={k} data-w={k} style={{ padding: "11px 14px", borderLeft: i ? `1px solid ${THEME.border}` : 0, minWidth: 0 }}>
              <div style={{ fontSize: 11.5, color: THEME.muted }}>{l}</div>
              <div style={{ fontSize: wide ? 15.5 : 17, fontWeight: 700, color: c, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{v}</div>
            </div>
          ))}
        </div>
      </Card>
      <div data-testid="w-check" data-ok={calc === r.close ? "1" : "0"} style={{ borderRadius: 12, padding: "9px 13px", fontSize: 13, background: calc === r.close ? THEME.greenBg : THEME.amberBg, color: calc === r.close ? THEME.greenText : THEME.amber, fontVariantNumeric: "tabular-nums" }}>
        ✓ {sgn(r.open)} + {fmt(r.in)} − {fmt(r.out)}{tr ? ` ${tr > 0 ? "+" : "−"} ${fmt(Math.abs(tr))}` : ""} = {sgn(calc)}
        {w === "naqd" && isCurMonth ? (cnt ? ` · bugun sanab tasdiqlangan${cnt.diff ? ` (farq ${signed(cnt.diff)})` : ""}` : " · bugun hali sanalmagan") : ""}
        {w === "karta" && wLine === CARD_LINE && cardCheck ? (cardCheck.diff === 0 ? " · CardXabar bilan mos" : ` · CardXabar farqi ${signed(cardCheck.diff)}`) : ""}
      </div>

      {view === "cal" && (
        <Card data-testid="w-calendar" style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}>
            {WD.map((d) => <div key={d} style={{ padding: "7px 0", textAlign: "center", fontSize: 11.5, color: THEME.muted, borderBottom: `1px solid ${THEME.border}` }}>{d}</div>)}
            {cells.map((d, i) => {
              const x = d && byDay.get(d), sel = d && d === selDay;
              return (
                <button key={i} type="button" disabled={!d} onClick={() => d && setSelDay(sel ? "" : d)} data-day={d || undefined}
                  style={{ minHeight: 64, padding: "6px 7px", textAlign: "left", verticalAlign: "top", fontFamily: "inherit", border: 0, borderRight: (i % 7) < 6 ? `1px solid ${THEME.border}` : 0, borderBottom: `1px solid ${THEME.border}`, background: sel ? (THEME.blueBg) : "transparent", outline: sel ? `2px solid ${THEME.blue}` : 0, outlineOffset: -2, cursor: d ? "pointer" : "default", color: THEME.text, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                  {d && <span style={{ fontSize: 12.5, fontWeight: d === today ? 800 : 600, color: d === today ? THEME.blue : THEME.text }}>{Number(d.slice(8))}</span>}
                  {x && x.in > 0 && <span style={{ fontSize: 11, color: THEME.greenText, fontVariantNumeric: "tabular-nums", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>+{fmt(x.in)}</span>}
                  {x && x.out > 0 && <span style={{ fontSize: 11, color: THEME.rose, fontVariantNumeric: "tabular-nums", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>−{fmt(x.out)}</span>}
                </button>
              );
            })}
          </div>
        </Card>
      )}

      <Card data-testid="w-list" style={{ padding: 0, overflow: "hidden" }}>
        {selDay && <div style={{ display: "flex", alignItems: "center", padding: "8px 14px", fontSize: 12.5, borderBottom: `1px solid ${THEME.border}` }}><b>{dayLabel(selDay)}</b><button type="button" onClick={() => setSelDay("")} style={{ marginLeft: "auto", border: 0, background: "none", color: THEME.muted, fontFamily: "inherit", cursor: "pointer", fontSize: 12.5 }}>Butun oy ✕</button></div>}
        {groups.length === 0 ? <div style={{ padding: 18, textAlign: "center", color: THEME.muted, fontSize: 13 }}>{selDay ? "Bu kunda harakat yo'q" : "Bu oyda harakat yo'q"}</div> : groups.slice(0, 40).map((g) => (
          <div key={g.d} data-w-day={g.d}>
            <div style={{ padding: "7px 14px", fontSize: 12, fontWeight: 700, color: THEME.muted, background: THEME.isDark ? "rgba(255,255,255,.03)" : "#FAFAFB", borderTop: `1px solid ${THEME.border}` }}>{dayLabel(g.d)}</div>
            {g.items.map((m, i) => (
              <div key={i} data-w-move style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 14px", borderTop: `1px solid ${THEME.border}` }}>
                <span style={{ width: 30, height: 30, borderRadius: 9, display: "grid", placeItems: "center", flexShrink: 0, background: m.delta > 0 ? THEME.greenBg : THEME.roseBg, color: m.delta > 0 ? THEME.greenText : THEME.rose }}>{m.delta > 0 ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.title || (m.kind === "transfer" ? "O'tkazma" : "")}</div>
                  {m.who && <div style={{ fontSize: 11.5, color: THEME.muted }}>{m.who}</div>}
                </span>
                <span style={{ textAlign: "right" }}>
                  <b style={{ color: m.delta > 0 ? THEME.greenText : THEME.rose, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{signed(m.delta)}</b>
                  <div style={{ fontSize: 11, color: THEME.muted, fontVariantNumeric: "tabular-nums" }}>{sgn(m.bal)}</div>
                </span>
              </div>
            ))}
          </div>
        ))}
      </Card>

      {children}
    </div>
      {wide && <div style={{ position: "sticky", top: 12, minWidth: 0 }}>{(!fixed || w === "naqd") ? todayEl : null}</div>}
      {addOpen && <AddModal line={wLine} wallet={w} canIncome={canTransfer} orders={orders} onPayOrder={onPayOrder ? async (x) => { await onPayOrder({ ...x, line: wLine, type: w }); setAddOpen(false); } : null} onClose={() => setAddOpen(false)}
        onExpense={() => { setAddOpen(false); onExpense({ paymentType: w, line: wLine }); }}
        onIncome={async (rec) => { await onIncome(rec); setAddOpen(false); }} />}
    </div>
  );
}
const navBtn = () => ({ width: 32, height: 32, borderRadius: 9, border: `1px solid ${THEME.border}`, background: THEME.card, color: THEME.text, display: "grid", placeItems: "center", cursor: "pointer" });

// «+ Kirim / chiqim»: chiqim — rasxod formasi (shu hamyon bilan); kirim — buyurtmasiz kirim («Boshqa kirim»)
function AddModal({ line, wallet, canIncome, orders = [], onPayOrder, onClose, onExpense, onIncome }) {
  const [mode, setMode] = useState("out");
  const [orderId, setOrderId] = useState(""); // 174: buyurtma to'lovi — Pul'dan (fakt)
  const lineOrders = (orders || []).filter((o) => !o.deletedAt && (o.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT") === line).slice(0, 300);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const n = Number(String(amount).replace(/\D/g, "")) || 0;
  const label = `${SHORT[line] || LINE_META[line].name} · ${wallet === "naqd" ? "Naqd" : wallet === "karta" ? "Karta" : "Bank"}`;
  return (
    <Modal title={`Kirim / chiqim · ${label}`} onClose={onClose} width={420}>
      <div data-testid="wallet-add-modal" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "inline-flex", background: THEME.chip, borderRadius: 10, padding: 3, alignSelf: "flex-start" }}>
          {[["out", "− Chiqim"], ["in", "+ Kirim"]].map(([k, l]) => (
            <button key={k} type="button" data-mode={k} onClick={() => setMode(k)} style={{ border: 0, borderRadius: 8, padding: "6px 14px", fontFamily: "inherit", fontWeight: 600, fontSize: 13, cursor: "pointer", background: mode === k ? THEME.card : "transparent", color: mode === k ? THEME.text : THEME.muted }}>{l}</button>
          ))}
        </div>
        {mode === "out" ? <>
          <div style={{ fontSize: 13, color: THEME.muted, lineHeight: 1.5 }}>Rasxod formasi ochiladi — to'lov turi va yo'nalish ({label}) tayyor turadi.</div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}><Button variant="ghost" onClick={onClose}>Bekor qilish</Button><Button onClick={onExpense} data-testid="wallet-add-expense">Rasxod formasini ochish</Button></div>
        </> : <>
          <div style={{ fontSize: 12.5, color: THEME.muted, lineHeight: 1.5 }}>{onPayOrder ? "Buyurtma to'lovi — buyurtmani tanlang (fakt bo'lib yoziladi). Buyurtmasiz bo'lsa — «Boshqa kirim»." : "Buyurtma to'lovini buyurtmaning o'zidan kiriting. Bu yerda — buyurtmasiz kirim («Boshqa kirim»)."}</div>
          {canIncome && onPayOrder && <Field label="Buyurtma"><select value={orderId} onChange={(e) => setOrderId(e.target.value)} style={getInputStyle()} data-testid="wallet-income-order">
            <option value="">— Boshqa kirim (buyurtmasiz)</option>{lineOrders.map((o) => <option key={o.id} value={o.id}>{o.orderNumber} · {o.customer}</option>)}
          </select></Field>}
          {canIncome ? <>
            <Field label="Summa"><input autoFocus value={amount} onChange={(e) => { const x = e.target.value.replace(/\D/g, ""); setAmount(x ? fmt(Number(x)) : ""); }} inputMode="numeric" style={{ ...getInputStyle(), fontSize: 17, fontWeight: 700, textAlign: "right" }} data-testid="wallet-income-amount" /></Field>
            <Field label="Izoh"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="masalan: qaytarilgan avans" style={getInputStyle()} data-testid="wallet-income-note" /></Field>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
              <Button disabled={!n || busy} data-testid="wallet-income-save" onClick={async () => { setBusy(true); try { const o = orderId && lineOrders.find((x) => x.id === orderId); if (o) { await onPayOrder({ order: o, amount: n, note: note.trim() }); return; } await onIncome({ id: uid(), kind: "income", date: todayStr(), to: { line, type: wallet }, amount: n, note: note.trim() || "Boshqa kirim", via: "app", createdAt: new Date().toISOString() }); } finally { setBusy(false); } }}>Saqlash</Button>
            </div>
          </> : <div style={{ fontSize: 13, color: THEME.amber }}>Buyurtmasiz kirimni rahbar yoki «O'tkazma» huquqi borlar kiritadi.</div>}
        </>}
      </div>
    </Modal>
  );
}
