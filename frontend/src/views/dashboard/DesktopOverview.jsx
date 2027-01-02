// DesktopOverview.jsx — kompyuter Dashboard'ining yangi tepasi (26.12 eskizi «Yangi», tasdiqlangan):
// chapda kelgan pul (bugungi tushum katta, oy va reja, kassa kichik), o'ngda doim ko'rinadigan qarz va chiqim (qizil),
// ostida to'rtta kichik raqam — bosilsa ro'yxat ochiladi (Dashboard'ning o'zida ro'yxat yo'q).
import { useEffect, useMemo, useState } from "react";
import { ArrowDownLeft, ChevronRight } from "lucide-react";
import { Modal } from "../../components/ui.jsx";
import { THEME } from "../../theme.js";
import { fmt, localDateStr } from "../../lib/format.js";
import { activePayments } from "../../lib/finance.js";
import { fetchCardTx } from "../../storage.js";
import { mln } from "./Widgets2.jsx";
import { heroStyle } from "./PhoneOverview.jsx";

const UZ_M = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const prevDay = (s) => { const d = new Date(`${s}T12:00:00`); d.setDate(d.getDate() - 1); return localDateStr(d); };
const addDays = (s, n) => { const d = new Date(`${s}T12:00:00`); d.setDate(d.getDate() + n); return localDateStr(d); };
export const DEFAULT_DUE_DAYS = 4;
// Buyurtma muddati: qo'lda belgilangan (buyurtma, pechat yoki dizayn vazifasidagi muddat),
// bo'lmasa birinchi fakt to'lovdan (to'lov bo'lmasa buyurtma sanasidan) N kun (standart 4)
const isDay = (v) => /^\d{4}-\d{2}-\d{2}/.test(String(v || ""));
export function orderDue(o, days = DEFAULT_DUE_DAYS) {
  days = Number(days) > 0 ? Number(days) : DEFAULT_DUE_DAYS;
  const set = [o?.dueDate, o?.print?.deadline, o?.design?.deadline].find(isDay);
  if (set) return String(set).slice(0, 10);
  const ps = activePayments(o).filter((p) => p.date);
  const fact = ps.filter((p) => p.fact).map((p) => String(p.date).slice(0, 10)).sort();
  const any = ps.map((p) => String(p.date).slice(0, 10)).sort();
  const start = fact[0] || any[0] || String(o?.date || "").slice(0, 10);
  if (!start) return "";
  const d = addDays(start, days);
  return new Date(`${d}T12:00:00`).getDay() === 0 ? addDays(d, 1) : d; // yakshanba — dushanba (server bilan bir xil)
}

export function DesktopOverview({ orders, today, cashNow, canCash, plans, debtNow, debtors, debtOld, expTotal, expParts, isAdmin, noMoney, attn, onAttn, stageOf, dueDays, onIncome, onDebt, onExpense, onCash, onOpenOrder, onBind }) {
  const [list, setList] = useState(null);
  const [cardOpen, setCardOpen] = useState(null);
  useEffect(() => { if (isAdmin) fetchCardTx().then((d) => setCardOpen((d?.items || []).filter((t) => t.dir === "in" && !t.old && !t.personal && !t.orderId && !t.txId))).catch(() => setCardOpen([])); }, [isAdmin]);
  const S = useMemo(() => {
    const yd = prevDay(today), ym = today.slice(0, 7);
    let t = 0, y = 0, m = 0;
    for (const o of orders || []) { if (!o || o.deletedAt) continue; for (const p of activePayments(o)) { const d = String(p.date || ""), a = Number(p.amount) || 0; if (d === today) t += a; else if (d === yd) y += a; if (d.slice(0, 7) === ym) m += a; } }
    return { t, y, m };
  }, [orders, today]);
  const st = stageOf || ((o) => o.prodStage);
  const late = useMemo(() => (orders || []).filter((o) => o && !o.deletedAt && st(o) && !["ready", "delivered", "install"].includes(st(o))).map((o) => ({ o, due: orderDue(o, dueDays) })).filter((x) => x.due && x.due < today).sort((a, b) => a.due.localeCompare(b.due)), [orders, today, st, dueDays]);
  const waitN = (attn || []).filter((it) => it.key !== "nomoney").reduce((s, it) => s + (it.count || 1), 0);
  const planSum = Object.values(plans || {}).reduce((s, v) => s + (Number(v) || 0), 0);
  const planPct = planSum > 0 ? Math.round((S.m / planSum) * 100) : null;
  const d = S.y > 0 ? Math.round(((S.t - S.y) / S.y) * 100) : null;
  const month = UZ_M[Number(today.slice(5, 7)) - 1];
  const tiles = [
    ...(isAdmin ? [{ id: "unlinked", n: cardOpen ? cardOpen.length : "…", t: "Bog'lanmagan to'lovlar", c: THEME.amber, i: "₸" }] : []),
    ...(isAdmin ? [{ id: "nopay", n: (noMoney || []).length, t: "To'lovsiz ishlar", c: THEME.violet, i: "∅" }] : []),
    { id: "late", n: late.length, t: "Kechikayotgan ishlar", c: THEME.rose, i: "!" },
    { id: "wait", n: waitN, t: "Sizni kutayotgan ishlar", c: THEME.blue, i: "◷" },
  ];
  const redCard = (testid, label, value, sub, onClick) => (
    <button type="button" data-testid={testid} onClick={onClick}
      style={{ flex: 1, textAlign: "left", fontFamily: "inherit", cursor: "pointer", borderRadius: 18, padding: "12px 14px", border: `1px solid ${THEME.isDark ? "#4A2422" : "#F3C9C4"}`, background: THEME.isDark ? "#241615" : "#FFF8F7", color: THEME.text }}>
      <span style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: THEME.muted }}>{label}<ChevronRight size={14} /></span>
      <span style={{ display: "block", fontSize: 22, fontWeight: 800, color: THEME.rose, letterSpacing: -0.4, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{value}</span>
      {sub && <span style={{ display: "block", fontSize: 11.5, color: THEME.muted }}>{sub}</span>}
    </button>
  );
  // Ro'yxat oynasi yopilgach (u «orqaga» yozuvini olib tashlaydi) keyingi oyna ochiladi — aks holda u ham darrov yopilib qoladi
  const after = (fn) => { setList(null); setTimeout(fn, 300); };
  const row = (key, title, sub, act, onClick, attn) => (
    <button key={key} type="button" data-attn={attn} data-desk-row={key} onClick={onClick} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "11px 2px", border: 0, borderTop: `1px solid ${THEME.border}`, background: "none", color: THEME.text, fontFamily: "inherit", textAlign: "left", cursor: "pointer" }}>
      <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 13.5 }}>{title}</b><small style={{ fontSize: 12, color: THEME.muted }}>{sub}</small></span>
      <span style={{ fontSize: 12.5, fontWeight: 700, color: THEME.blue, whiteSpace: "nowrap" }}>{act} ›</span>
    </button>
  );
  const lists = {
    unlinked: ["Bog'lanmagan to'lovlar", (cardOpen || []).slice(0, 30).map((t) => row(t.id, `${t.card ? `Karta •• ${t.card}` : "Karta"} · +${fmt(t.amount || 0)}`, `${t.at ? new Date(t.at).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : ""}${t.text ? ` · ${String(t.text).slice(0, 40)}` : ""}`, "Bog'lash", () => after(() => onBind?.())))],
    nopay: ["To'lovsiz ishlar", (noMoney || []).slice(0, 30).map((o) => row(o.id, `${o.orderNumber || ""} · ${o.customer || ""}`, `${o.date || ""} · ${fmt(o.agreementUzs || 0)} so'm`, "Ochish", () => after(() => onOpenOrder?.(o))))],
    late: ["Kechikayotgan ishlar", late.slice(0, 30).map(({ o, due }) => row(o.id, `${o.orderNumber || ""} · ${o.customer || ""}`, `Muddat ${due.split("-").reverse().join(".")} edi${o.manager ? ` · ${o.manager}` : ""}`, "Ochish", () => after(() => onOpenOrder?.(o))))],
    wait: ["Sizni kutayotgan ishlar", (attn || []).filter((it) => it.key !== "nomoney").map((it) => row(it.key, it.title, it.sub, it.action || "Ko'rish", () => after(() => onAttn?.(it)), it.key))],
  };
  return (
    <div data-testid="desk-overview" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 260px", gap: 12 }}>
        <div style={{ ...heroStyle(), display: "grid", gridTemplateColumns: "1.3fr 1fr 1fr", gap: 24, alignItems: "end", padding: "20px 24px" }}>
          <button type="button" onClick={onIncome} data-testid="desk-today" style={{ border: 0, background: "none", color: "#fff", textAlign: "left", fontFamily: "inherit", cursor: "pointer", padding: 0 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, opacity: 0.82 }}><ArrowDownLeft size={14} />Bugungi tushum</span>
            <span style={{ display: "block", fontSize: 40, fontWeight: 800, letterSpacing: -1.2, lineHeight: 1.05, marginTop: 4, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{fmt(S.t)}<small style={{ fontSize: 16, fontWeight: 600, opacity: 0.75, letterSpacing: 0, marginLeft: 6 }}>so'm</small></span>
            <span style={{ display: "block", fontSize: 12.5, opacity: 0.85, marginTop: 2 }}>kecha {S.y ? mln(S.y) : "0"}{d != null ? <> · <b style={{ color: d >= 0 ? "#B8F5CB" : "#FFC2BD" }}>{d >= 0 ? "+" : "−"}{Math.abs(d)}%</b></> : null}</span>
          </button>
          <div style={{ borderLeft: "1px solid rgba(255,255,255,.18)", paddingLeft: 22 }}>
            <div style={{ fontSize: 13, opacity: 0.82 }}>{cap(month)} tushumi</div>
            <b data-testid="desk-month" style={{ display: "block", fontSize: 24, letterSpacing: -0.5, marginTop: 3, fontVariantNumeric: "tabular-nums" }}>{mln(S.m)}</b>
            {planPct != null && <><span style={{ display: "block", height: 6, borderRadius: 4, background: "rgba(255,255,255,.2)", overflow: "hidden", marginTop: 8 }}><i style={{ display: "block", height: "100%", width: `${Math.min(100, planPct)}%`, borderRadius: 4, background: "#B8F5CB" }} /></span>
              <span style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, opacity: 0.75, marginTop: 4 }}><span>reja {mln(planSum)}</span><span>{planPct}%</span></span></>}
          </div>
          {canCash ? (
            <button type="button" onClick={onCash} style={{ borderLeft: "1px solid rgba(255,255,255,.18)", paddingLeft: 22, border: 0, borderLeftStyle: "solid", background: "none", color: "#fff", textAlign: "left", fontFamily: "inherit", cursor: "pointer" }}>
              <div style={{ fontSize: 13, opacity: 0.82 }}>Kassada jami</div>
              <b data-testid="desk-cash" style={{ display: "block", fontSize: 20, letterSpacing: -0.5, marginTop: 3, fontVariantNumeric: "tabular-nums", color: cashNow < 0 ? "#FFC2BD" : "#fff" }}>{mln(cashNow)}</b>
              <div style={{ fontSize: 11.5, opacity: 0.75, marginTop: 8 }}>hozir</div>
            </button>
          ) : <div />}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {redCard("desk-debt", `Qarzdorlik · ${debtors} mijoz`, fmt(debtNow), debtOld > 0 ? `30 kundan oshgani: ${mln(debtOld)}` : null, onDebt)}
          {expTotal != null && redCard("desk-exp", "Chiqim · tanlangan davr", expTotal ? `−${fmt(expTotal)}` : "0", (expParts || []).slice(0, 2).map((p) => `${p.name} ${expTotal ? Math.round((p.value / expTotal) * 100) : 0}%`).join(" · ") || null, onExpense)}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))`, gap: 12 }}>
        {tiles.map((t) => (
          <button key={t.id} type="button" data-desk-tile={t.id} onClick={() => setList(t.id)}
            style={{ display: "flex", alignItems: "center", gap: 11, padding: "11px 13px", borderRadius: 16, border: `1px solid ${THEME.border}`, background: THEME.card, color: THEME.text, fontFamily: "inherit", textAlign: "left", cursor: "pointer" }}>
            <span style={{ width: 34, height: 34, borderRadius: 11, display: "grid", placeItems: "center", fontWeight: 800, flexShrink: 0, color: t.c, background: `color-mix(in srgb, ${t.c} 14%, transparent)` }}>{t.i}</span>
            <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 20, letterSpacing: -0.4, lineHeight: 1.1, fontVariantNumeric: "tabular-nums" }}>{t.n}</b><small style={{ fontSize: 12, color: THEME.muted }}>{t.t}</small></span>
            <ChevronRight size={16} color={THEME.dim} />
          </button>
        ))}
      </div>
      {list && (
        <Modal title={lists[list][0]} onClose={() => setList(null)} width={520}>
          <div data-testid={`desk-list-${list}`}>
            {lists[list][1].length ? lists[list][1] : <div style={{ padding: "18px 0", color: THEME.muted, fontSize: 13.5 }}>Hozircha yo'q</div>}
          </div>
        </Modal>
      )}
    </div>
  );
}
