// KassaView.jsx — yo'nalishlar bo'yicha alohida kassalar (UVIXPRINT / UVONYX × naqd / karta / bank) va ichki o'tkazma.
// Rahbar hammasini ko'radi va o'tkazma qiladi; katta menejer (kassa huquqi bilan) — faqat o'z yo'nalishi kassasini.
import { useEffect, useMemo, useState } from "react";
import { ArrowDownLeft, ArrowRight, ArrowRightLeft, ArrowUpRight, ChevronDown, ChevronRight, CreditCard, FileSpreadsheet, FileText, Landmark, List, Plus, Send, Settings2, Trash2, TrendingUp, Wallet } from "lucide-react";
import { Button, Card, ConfirmDialog, EmptyState, Field, Modal, getIconBtn, getInputStyle, useIsMobile } from "../components/ui.jsx";
import { LineTag } from "../components/LineSwitcher.jsx";
import { saveTransfers, setTransfersLocal, useTransfers } from "../lib/transfers.js";
import { askMaterial, bulkMarkCardTx, deleteIncome, editIncome, fetchCardTx, fetchCashDay, fetchPaySuggest, linkCashIncome, unlinkCashIncome, markCardTx, restoreIncome, saveCashCount } from "../storage.js";
import { SverkaView } from "./pul/SverkaView.jsx";
import { BindChatModal } from "./pul/BindChatModal.jsx";
import { liveSplit, splitRest } from "../lib/cardSplit.js";
import { bindItems, cashItem } from "../lib/bindItems.js";
import { QuickEntry } from "./pul/QuickEntry.jsx";
import { AnalysisView, IncomeDeleteModal, IncomeEditModal, LinkOrderModal } from "./pul/AnalysisView.jsx";
import { TransactionForm } from "./expenses/TransactionForm.jsx";
import { RowActions } from "./pul/RowActions.jsx";
import { CardsManager } from "./pul/CardsManager.jsx";
import { WalletPanel } from "./kassa/WalletPanel.jsx";
import { ClosedCard, CloseBanner, monthName, useLateEntry, useMonthClose } from "./kassa/MonthClose.jsx";
import { IncomeOrderModal } from "./pul/IncomeOrderModal.jsx";
import { LineHeader } from "../components/LineSelector.jsx";
import { ProfitLoss } from "./dashboard/ProfitLoss.jsx";
import { monthsBetween } from "../lib/pnl.js";
import { LINE_META, LINES, lineColor, useLine } from "../lib/lines.js";
import { PAY_LABEL, PAY_TYPES, computeKassa, isTransfer, kassaMoves, kassaReport, pulStart } from "../lib/kassa.js";
import { orderRoom } from "../lib/finance.js";
import { fmt, localDateStr, money, shortDateUz, todayStr, uid } from "../lib/format.js";
import { THEME } from "../theme.js";
import { usePerms } from "../lib/perms.jsx";
import { heroStyle } from "./dashboard/PhoneOverview.jsx";

const sgn = (v) => (v < 0 ? "−" : "") + fmt(Math.abs(Math.round(v)));
const signed = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(Math.abs(Math.round(v)));
const firstOfMonth = () => todayStr().slice(0, 7);
const monthEnd = (m) => { const [y, mo] = m.split("-").map(Number); return `${m}-${String(new Date(y, mo, 0).getDate()).padStart(2, "0")}`; };
// Telefon: kichik qatordagi summalar millionda (asosiy qoldiq to'liq summada qoladi)
const mln = (v) => { const a = Math.abs(Math.round(v)); if (a < 100000) return fmt(a); const x = Math.round(a / 10000) / 100; return String(x).replace(".", ",") + " mln"; };
const ROWS = [["open", "Boshida"], ["in", "Kirim"], ["out", "Chiqim"], ["tr", "O'tkazma"], ["close", "Oxirida"]];

// Davr tanlovi (Barchasi / Oy / Oraliq) — Kassalar va eksport uchun
export function usePeriod(initial = "month") {
  const [mode, setMode] = useState(initial);
  const [month, setMonth] = useState(firstOfMonth);
  const [from, setFrom] = useState(() => `${firstOfMonth()}-01`);
  const [to, setTo] = useState(todayStr);
  const range = mode === "month" ? { from: `${month}-01`, to: monthEnd(month) } : mode === "range" ? (from <= to ? { from, to } : { from: to, to: from }) : { from: "", to: "" };
  return { mode, setMode, month, setMonth, from, setFrom, to, setTo, range };
}
export function PeriodBar({ p, testid = "period" }) {
  const seg = (v, l) => (
    <button key={v} type="button" onClick={() => p.setMode(v)} aria-pressed={p.mode === v} data-period={v}
      style={{ height: 32, padding: "0 13px", border: 0, borderRadius: 8, cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 600, background: p.mode === v ? THEME.card : "transparent", color: p.mode === v ? THEME.text : THEME.muted, boxShadow: p.mode === v ? THEME.shadowSm : "none" }}>{l}</button>
  );
  return (
    <div data-testid={testid} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <div style={{ display: "inline-flex", gap: 2, background: THEME.chip, borderRadius: 10, padding: 3 }}>{seg("all", "Barchasi")}{seg("month", "Oy")}{seg("range", "Oraliq")}</div>
      {p.mode === "month" && <input type="month" value={p.month} onChange={(e) => e.target.value && p.setMonth(e.target.value)} style={{ ...getInputStyle(), width: "auto", height: 38 }} aria-label="Oy" />}
      {p.mode === "range" && <><input type="date" value={p.from} onChange={(e) => p.setFrom(e.target.value)} style={{ ...getInputStyle(), width: "auto", height: 38 }} aria-label="Dan" /><span style={{ color: THEME.muted }}>—</span><input type="date" value={p.to} onChange={(e) => p.setTo(e.target.value)} style={{ ...getInputStyle(), width: "auto", height: 38 }} aria-label="Gacha" /></>}
    </div>
  );
}
export function ExportButtons({ onExcel, onPdf, busy }) {
  const b = (on, I, l, c, t) => (
    <button type="button" onClick={on} disabled={!!busy} data-testid={t}
      style={{ height: 36, padding: "0 13px", borderRadius: 10, border: `1px solid ${THEME.border2}`, background: THEME.card, color: c, display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13, fontFamily: "inherit", cursor: busy ? "wait" : "pointer", opacity: busy ? 0.6 : 1 }}>
      <I size={15} /> {l}
    </button>
  );
  return <>{onExcel && b(onExcel, FileSpreadsheet, busy === "xlsx" ? "…" : "Excel", THEME.isDark ? "#4ADE80" : "#107C41", "export-excel")}{onPdf && b(onPdf, FileText, busy === "pdf" ? "…" : "PDF", THEME.rose, "export-pdf")}</>;
}

// Menyu A varianti (eskiz 121): Operatsiyalar — «Harakatlar» ichida «Barcha operatsiyalar», Rasxod — «Chiqimlar» tabi.
// section: "kassa" | "operations" | "expense" (App'dagi view); opsView/expenseView — tayyor bo'lim (huquq bo'lsa)
// 171: «Pul» — Hamyonlar · Kirimlar · Rasxodlar · Kartalar (+ Foyda va zarar, Harakatlar). Karta bo'limi shu yerga ko'chdi.
// cardView(card, onData) — App beradi: CardView'ni bitta karta uchun (embedded) chizadi.
export function KassaView({ orders, transactions, isAdmin, canCash, currentUser, showToast, section = "kassa", onSection, opsView = null, onQuickExpense,
  cardView = null, categories = {}, employees = [], settings = null, onSaveTx, onUpdateTxs, onLinkCard, onConfirmPayments, onOrdersFromServer, onAddPayment, onAddSubcategory, onDeletePayment, onDeleteTxIds, leads = [], customerProfiles = [], onServerChange, onTxRefresh = null, onOpenOrder = null }) {
  const { line, split } = useLine();
  const transfers = useTransfers();
  const [kirim, setKirim] = useState(null); // 213: «Kirim» oynasi — { line, wallet }
  const [form, setForm] = useState(false);
  // 201: «＋ Kirim» / «− Rasxod» oynasi (doim ochiq «Tez rasxod» o'rniga) va oxirgi yozuvni bekor qilish (5 daqiqa)
  const [entry, setEntry] = useState(null); // { mode, line }
  const [lastEntry, setLastEntry] = useState(null);
  const [hdrMenu, setHdrMenu] = useState(false);
  const [allOpen, setAllOpen] = useState(false);
  const [del, setDel] = useState(null);
  const [tabRaw, setTabRaw] = useState(() => { try { return localStorage.getItem("uvix:pulTab") || "bal"; } catch { return "bal"; } });
  const setTab = (v) => { setTabRaw(v); try { localStorage.setItem("uvix:pulTab", v); } catch { /* */ } };
  const tab = tabRaw === "cards" && !isAdmin ? "bal" : tabRaw;
  // Kartalar (CardXabar) — hamyonlar qatori, Kirimlar («Bog'lanmagan») va Kartalar tabi uchun
  const [cardData, setCardData] = useState(null);
  const [inSub, setInSubRaw] = useState(() => { try { return localStorage.getItem("uvix:pulInSub") || "an"; } catch { return "an"; } }); // Kirimlar: «Tahlil» | «Sverka»
  const setInSub = (v) => { setInSubRaw(v); try { localStorage.setItem("uvix:pulInSub", v); } catch { /* */ } };
  const [opening, setOpening] = useState(false);
  const [bind, setBind] = useState(null); // 178: { dir, id } — chat orqali bog'lash oynasi
  useEffect(() => { if (isAdmin) fetchCardTx().then(setCardData).catch(() => {}); }, [isAdmin]);
  const [wsel, setWselRaw] = useState(() => { try { return localStorage.getItem("uvix:pulWallet") || ""; } catch { return ""; } });
  const setWsel = (v) => { setWselRaw(v); try { localStorage.setItem("uvix:pulWallet", v); } catch { /* */ } };
  const [busy, setBusy] = useState("");
  const [moveKassa, setMoveKassa] = useState("");
  const [counting, setCounting] = useState("");
  const [wMonth, setWMonth] = useState(firstOfMonth);
  const per = usePeriod("month");
  const active = useMemo(() => (transfers || []).filter((t) => !t.deletedAt), [transfers]);
  const k = useMemo(() => computeKassa(orders, transactions, active), [orders, transactions, active]);
  const rep = useMemo(() => kassaReport(orders, transactions, active, per.range), [orders, transactions, active, per.range.from, per.range.to]); // eslint-disable-line react-hooks/exhaustive-deps
  const moves = useMemo(() => kassaMoves(orders, transactions, active, per.range), [orders, transactions, active, per.range.from, per.range.to]); // eslint-disable-line react-hooks/exhaustive-deps
  const lines = line === "all" ? LINES : [line];
  const wRange = useMemo(() => ({ from: `${wMonth}-01`, to: monthEnd(wMonth) }), [wMonth]);
  const wRep = useMemo(() => kassaReport(orders, transactions, active, wRange), [orders, transactions, active, wRange]);
  const wMoves = useMemo(() => kassaMoves(orders, transactions, active, wRange), [orders, transactions, active, wRange]);
  const tDay = todayStr();
  const todayData = useMemo(() => ({ rep: kassaReport(orders, transactions, active, { from: tDay, to: tDay }), moves: kassaMoves(orders, transactions, active, { from: tDay, to: tDay }) }), [orders, transactions, active, tDay]);
  const narrowK = useIsMobile(1099);
  const phone = useIsMobile();
  const kNew = phone || THEME.mode !== "glass"; // 26.12 «Yangi» ko'rinish (shisha uslubida eskisi qoladi)
  const pnlMonths = useMemo(() => {
    if (per.mode === "month") return [per.month];
    const all = [...orders.flatMap((o) => (o.payments || []).map((p) => p.date)), ...transactions.map((t) => t.date)].filter(Boolean).sort();
    const from = per.range.from || all[0] || todayStr(), to = per.range.to || todayStr();
    return monthsBetween(from, to);
  }, [per.mode, per.month, per.range.from, per.range.to, orders, transactions]);
  async function save(next) { await saveTransfers(next); }

  // Oyni yopish: tanlangan oy (kompyuterda — tepadagi davr, pastda — hamyon oyi)
  const mc = useMonthClose({ transfers: active, raw: transfers, isAdmin, showToast, month: per.mode === "month" ? per.month : "" });
  const prevRep = useMemo(() => kassaReport(orders, transactions, active, { from: `${mc.prev}-01`, to: monthEnd(mc.prev) }), [orders, transactions, active, mc.prev]);
  const goMonth = (m) => { per.setMode("month"); per.setMonth(m); setWMonth(m); };
  const { can } = usePerms();
  const canTransfer = isAdmin || can("kassa.transfer");
  const canPnl = isAdmin || can("report.view");
  if (!isAdmin && (!canCash || !can("kassa.view"))) return <Card><EmptyState text="Kassani ko'rish uchun rahbar «Kassa qoldiqlari» huquqini berishi kerak" /></Card>;
  const recent = (transfers || []).filter((t) => isTransfer(t) && !t.deletedAt && (line === "all" || t.from?.line === line || t.to?.line === line)).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 30);
  const th = { padding: "9px 12px", fontSize: 11.5, fontWeight: 600, color: THEME.muted, textAlign: "right", whiteSpace: "nowrap" };
  const td = { padding: "10px 12px", textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
  const sumLines = (ls) => ls.reduce((a, l) => { const x = rep.lines[l]; for (const kk of Object.keys(a)) a[kk] += x[kk]; return a; }, { open: 0, in: 0, out: 0, tin: 0, tout: 0, close: 0 });
  const tot = sumLines(lines);
  const prevLeft = lines.reduce((s, l) => s + prevRep.lines[l].close, 0), isClosedView = mc.closed.length > 0;
  const prevMoved = mc.prevRecs.filter((c) => lines.includes(c.line)).reduce((s, c) => s + PAY_TYPES.reduce((a, t) => a + (Number(c.carry?.[t]) || 0), 0), 0);
  const heroLabel = isClosedView ? `${monthName(per.month)} shu pul bilan yopilgan` : mc.prevClosed && per.mode === "month" && per.month === mc.cur ? `${monthName(mc.cur)} kassasi · hozir` : "Kassadagi pul · hozir";
  const heroPrev = mc.prevClosed && per.mode === "month" && per.month === mc.cur ? (
    <button type="button" data-testid="hero-prev" onClick={() => goMonth(mc.prev)} style={{ marginTop: 9, minHeight: 36, border: 0, borderRadius: 11, padding: "6px 12px", background: "rgba(255,255,255,.16)", color: "#fff", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", fontVariantNumeric: "tabular-nums" }}>{mc.prevRecs[0]?.mode === "hand" ? `${monthName(mc.prev)} puli topshirilgan` : `${monthName(mc.prev)}da qolgan`}: {sgn(prevLeft - prevMoved)} ›</button>
  ) : null;
  const periodLabel = per.mode === "all" ? "Boshidan" : per.mode === "month" ? "Oy" : "Davr";
  const cell = (r, kk) => kk === "tr" ? r.tin - r.tout : r[kk];
  const show = (r, kk) => {
    const v = cell(r, kk);
    if (kk === "in") return <span style={{ color: v ? THEME.greenText : THEME.muted }}>{v ? "+" + fmt(v) : "—"}</span>;
    if (kk === "out") return <span style={{ color: v ? THEME.rose : THEME.muted }}>{v ? "−" + fmt(v) : "—"}</span>;
    if (kk === "tr") return <span style={{ color: v > 0 ? THEME.greenText : v < 0 ? THEME.rose : THEME.muted }}>{v ? signed(v) : "—"}</span>;
    return <span style={{ color: v < 0 ? THEME.rose : undefined }}>{sgn(v)}</span>;
  };
  const exportArgs = () => ({ rep, moves, lines, range: per.range, mode: per.mode, months: pnlMonths, orders, transactions, split, user: currentUser?.name || "" });
  async function doExport(kind) {
    setBusy(kind);
    try { const m = await import("../lib/exportPro.js"); await (kind === "xlsx" ? m.exportKassaXlsx(exportArgs()) : m.exportKassaPdf(exportArgs())); }
    catch (e) { showToast?.(e.message || "Eksportda xato"); }
    finally { setBusy(""); }
  }
  // Telefon: jadval o'rniga har kassa — qator: to'liq qoldiq o'ngda, ostida boshida · kirim · chiqim · o'tkazma (mln)
  const phoneTable = (ls, key) => (
    <div key={key} style={{ display: "flex", flexDirection: "column", gap: 10 }} data-testid="kassa-mlist">
      {ls.map((l) => (
        <Card key={l} style={{ padding: 0, overflow: "hidden" }} data-kassa={l}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "11px 14px", borderBottom: `1px solid ${THEME.border}`, fontWeight: 800, fontSize: 13.5, color: lineColor(l, THEME.isDark) }}>
            ● {LINE_META[l].name}<span data-kassa-total={l} style={{ marginLeft: "auto", fontVariantNumeric: "tabular-nums", color: rep.lines[l].close < 0 ? THEME.rose : THEME.text }}>{money(rep.lines[l].close)}</span>
          </div>
          {PAY_TYPES.map((t) => { const r = rep.rows[l][t]; const tr = r.tin - r.tout; return (
            <button key={t} type="button" data-kassa-row={`${l}:${t}`} onClick={() => { setMoveKassa(`${l}:${t}`); setTab("moves"); }}
              style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 58, padding: "9px 14px", border: 0, borderTop: `1px solid ${THEME.border}`, background: "transparent", color: THEME.text, fontFamily: "inherit", textAlign: "left", cursor: "pointer" }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontWeight: 600, fontSize: 14.5 }}>{PAY_LABEL[t]}</span>
                <span style={{ display: "block", fontSize: 12, color: THEME.muted, marginTop: 2, fontVariantNumeric: "tabular-nums" }}>
                  {mln(r.open)}{r.in ? <span style={{ color: THEME.greenText }}> +{mln(r.in)}</span> : null}{r.out ? <span style={{ color: THEME.rose }}> −{mln(r.out)}</span> : null}{tr ? <span> {tr > 0 ? "+" : "−"}{mln(tr)} o'tk.</span> : null}
                </span>
              </span>
              <b data-bal="" style={{ fontVariantNumeric: "tabular-nums", fontSize: 15, color: r.close < 0 ? THEME.rose : THEME.text, whiteSpace: "nowrap" }}>{sgn(r.close)}</b>
              <ChevronRight size={16} color={THEME.muted} style={{ flexShrink: 0 }} />
            </button>
          ); })}
        </Card>
      ))}
      {ls.length > 1 && (() => { const x = sumLines(ls); return (
        <Card data-testid="kassa-sum" style={{ padding: "11px 14px", display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ flex: 1 }}><b>Jami</b><span style={{ display: "block", fontSize: 12, color: THEME.muted, fontVariantNumeric: "tabular-nums" }}>{mln(x.open)} <span style={{ color: THEME.greenText }}>+{mln(x.in)}</span> <span style={{ color: THEME.rose }}>−{mln(x.out)}</span></span></span>
          <b style={{ fontVariantNumeric: "tabular-nums", fontSize: 16, color: x.close < 0 ? THEME.rose : THEME.text }}>{sgn(x.close)}</b>
        </Card>
      ); })()}
      <div style={{ fontSize: 12, color: THEME.muted }}>Kichik qator: boshida · kirim · chiqim · o'tkazma (mln so'm)</div>
    </div>
  );
  // Telefon: haftalik kirim-chiqim (oy tanlanganda)
  const weeksCard = () => {
    const wk = [0, 0, 0, 0].map(() => ({ in: 0, out: 0 }));
    for (const m of moves) { if (m.kind !== "in" && m.kind !== "out") continue; const d = Number(String(m.date).slice(8, 10)) || 1; wk[Math.min(3, Math.floor((d - 1) / 7))][m.kind] += m.amount; }
    const wmax = Math.max(1, ...wk.map((w) => Math.max(w.in, w.out)));
    const per0 = per.range?.from ? Number(per.range.from.slice(8, 10)) : 1;
    const showWk = per.mode === "month" && per0 === 1 && moves.length > 0;
    const endD = per.range?.to ? Number(per.range.to.slice(8, 10)) : 31;
    if (!showWk) return null;
    return (
      <Card data-testid="kassa-weeks" style={{ padding: 14, borderRadius: 20 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}><b style={{ fontSize: 15, flex: 1 }}>Kirim va chiqim · haftalar</b>
              <span style={{ fontSize: 11.5, color: THEME.muted, display: "inline-flex", gap: 10 }}><span><i style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: THEME.green }} /> Kirim</span><span><i style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: THEME.rose, opacity: 0.75 }} /> Chiqim</span></span></div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, alignItems: "end", height: 120 }}>
              {wk.map((w, i) => (
                <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, height: "100%", justifyContent: "flex-end" }}>
                  <div style={{ display: "flex", gap: 4, alignItems: "flex-end", height: 92 }}>
                    <i title={`Kirim ${fmt(w.in)}`} style={{ width: 16, height: `${(w.in / wmax) * 100}%`, minHeight: w.in ? 3 : 0, background: THEME.green, borderRadius: 5 }} />
                    <i title={`Chiqim ${fmt(w.out)}`} style={{ width: 16, height: `${(w.out / wmax) * 100}%`, minHeight: w.out ? 3 : 0, background: THEME.rose, opacity: 0.75, borderRadius: 5 }} />
                  </div>
                  <span style={{ fontSize: 10.5, color: THEME.muted, whiteSpace: "nowrap" }}>{[`1–7`, `8–14`, `15–21`, `22–${endD}`][i]}</span>
                </div>
              ))}
            </div>
          </Card>
    );
  };
  const table = (ls, key) => phone ? phoneTable(ls, key) : (
    <Card key={key} style={{ padding: 0, overflow: "hidden" }}>
      <div style={{ overflowX: "auto" }} className="uvix-scroll">
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5, minWidth: 620 }}>
          <thead><tr style={{ borderBottom: `1px solid ${THEME.border}`, background: THEME.isDark ? THEME.hover : "#FAFAFB" }}><th style={{ ...th, textAlign: "left" }}>Kassa</th>{ROWS.map(([kk, l]) => <th key={kk} style={th}>{kk === "open" ? `${periodLabel} boshida` : kk === "close" ? `${periodLabel} oxirida` : l}</th>)}</tr></thead>
          {ls.map((l) => (
            <tbody key={l} data-kassa={l}>
              <tr style={{ background: THEME.isDark ? THEME.hover : "#FAFAFB" }}><td colSpan={6} style={{ padding: "8px 12px", fontWeight: 800, fontSize: 12.5, color: lineColor(l, THEME.isDark) }}>● {LINE_META[l].name}<span data-kassa-total={l} style={{ float: "right", color: rep.lines[l].close < 0 ? THEME.rose : THEME.text }}>{money(rep.lines[l].close)}</span></td></tr>
              {PAY_TYPES.map((t) => { const r = rep.rows[l][t]; return (
                <tr key={t} data-kassa-row={`${l}:${t}`} style={{ borderBottom: `1px solid ${THEME.border}`, cursor: "pointer" }} onClick={() => { setMoveKassa(`${l}:${t}`); setTab("moves"); }} title="Harakatlarini ko'rish">
                  <td style={{ ...td, textAlign: "left", fontWeight: 600 }}>{PAY_LABEL[t]}</td>
                  {ROWS.map(([kk]) => <td key={kk} data-bal={kk === "close" ? "" : undefined} style={{ ...td, fontWeight: kk === "close" ? 700 : 500 }}>{show(r, kk)}</td>)}
                </tr>
              ); })}
            </tbody>
          ))}
          {ls.length > 1 && (() => { const x = sumLines(ls); return (
            <tbody><tr data-testid="kassa-sum" style={{ borderTop: `2px solid ${THEME.text}` }}><td style={{ ...td, textAlign: "left", fontWeight: 800 }}>Jami</td>{ROWS.map(([kk]) => <td key={kk} style={{ ...td, fontWeight: 800 }}>{show(x, kk)}</td>)}</tr></tbody>
          ); })()}
        </table>
      </div>
    </Card>
  );
  // Harakatlar: tanlangan kassa bo'yicha qoldiq bilan
  const mk = moveKassa ? moveKassa.split(":") : null;
  const visMoves = moves.filter((m) => (line === "all" || m.line === line || m.toLine === line) && (!mk || (m.line === mk[0] && m.type === mk[1]) || (m.kind === "transfer" && m.toLine === mk[0] && m.toType === mk[1])));
  const movesWithBal = (() => {
    if (!mk) return visMoves.map((m) => ({ ...m }));
    let bal = rep.rows[mk[0]][mk[1]].open;
    const asc = [...visMoves].reverse().map((m) => {
      const delta = m.kind === "in" ? m.amount : m.kind === "out" ? -m.amount : m.line === mk[0] && m.type === mk[1] ? -m.amount : m.amount;
      bal += delta; return { ...m, delta, bal };
    });
    return asc.reverse();
  })();
  const cur = section === "expense" ? "rx" : section === "operations" && opsView ? "moves" : section === "card" && isAdmin && tab !== "cards" ? "bal" : tab;
  const allOps = cur === "moves" && section === "operations" && !!opsView;
  const pick = (v) => {
    if (v === "moves" && section === "operations") return;
    if (section !== "kassa") onSection?.("kassa");
    setTab(v);
  };
  // ---- Hamyonlar qatori: kartalar (CardXabar, yashirilmagan) + Naqd / Bank har korxona ----
  const cardsCfg = cardData?.cards || {};
  const cardAll = useMemo(() => liveSplit(cardData?.items || [], orders), [cardData, orders]);
  const cardItems = cardAll.filter((t) => !t.card || !cardsCfg[t.card]?.hidden);
  const cardNums = [...new Set(cardItems.map((t) => t.card).filter(Boolean))];
  const SH = { UVIXPRINT: "UVIX", UVONYX: "ONYX" };
  const strip = [
    ...cardNums.map((c) => ({ key: `card:${c}`, kind: "card", card: c, icon: CreditCard, label: cardsCfg[c]?.name || `Karta ••${c}`, sub: cardsCfg[c]?.name ? `••${c}` : SH[cardsCfg[c]?.line] || (cardsCfg[c]?.line === "common" ? "Umumiy" : "UVIX"),
      bal: cardItems.find((t) => t.card === c && t.balance != null)?.balance ?? null, open: cardItems.filter((t) => t.card === c && !t.personal && !t.txId && !t.orderId && !t.seen).length,
      // Oldingi oy yopilgan bo'lsa: kartadagi haqiqiy pulning qanchasi shu oyda qo'shildi
      was: mc.prevClosed ? cardItems.find((t) => t.card === c && t.balance != null && localDateStr(new Date(t.at)) < `${mc.cur}-01`)?.balance ?? null : null })),
    ...lines.map((l) => ({ key: `naqd:${l}`, kind: "cash", line: l, type: "naqd", icon: Wallet, label: `Naqd ${SH[l]}`, bal: k[l].naqd.bal })),
    ...lines.map((l) => ({ key: `bank:${l}`, kind: "cash", line: l, type: "bank", icon: Landmark, label: `Bank ${SH[l]}`, bal: k[l].bank.bal })),
  ];
  const curW = strip.find((x) => x.key === (section === "card" && cardNums.length && !wsel.startsWith("card:") ? `card:${cardNums[0]}` : wsel)) || strip.find((x) => x.kind === "cash");
  const curMonth = todayStr().slice(0, 7);
  const inFlag = isAdmin ? cardItems.filter((t) => t.dir === "in" && !t.personal && ((!t.orderId && !t.txId) || splitRest(t) > 0) && localDateStr(new Date(t.at)).startsWith(curMonth)).length : 0;
  // 174: Pul — haqiqat manbai. Boshlang'ich qoldiq sanasi; fakti yo'q to'lovlar (Sverka); karta bilan tasdiqlash
  const start = pulStart(active);
  const pendN = isAdmin ? orders.reduce((s, o) => s + (o.deletedAt ? 0 : (o.payments || []).filter((p) => p && !p.deletedAt && !p.fact).length), 0) : 0;
  const mergeCard = (items) => { if (items?.length) setCardData((d) => { if (!d) return d; const m = new Map(items.filter(Boolean).map((x) => [x.id, x])); return { ...d, items: d.items.map((x) => m.get(x.id) || x) }; }); };
  const linkCards = async (list, o) => mergeCard(await onLinkCard?.(list, o));
  async function confirmCard(pairs) {
    const at = new Date().toISOString();
    mergeCard(await bulkMarkCardTx(pairs.map((x) => ({ id: x.card.id, patch: { orderId: x.orderId, paymentId: x.paymentId, label: `${x.order?.orderNumber || ""} · ${x.order?.customer || ""}`.trim(), personal: false } })))); // band bo'lsa — xato, to'lovga tegilmaydi
    onConfirmPayments?.(pairs.map((x) => ({ orderId: x.orderId, paymentId: x.paymentId, fact: { by: "card", ref: x.card.id, card: x.card.card || "", at, who: currentUser?.name || "" } })));
  }
  // 178: bog'lanmagan karta pullari (yashirilgan kartalarsiz), yangisi birinchi
  // 191: naqd «Boshqa kirim»lar ham bog'lash oynasiga (kartadagidek) — faqat kirimda
  // 198: «Boshqa kirim»ni tuzatish — tahrirlash / o'chirish / tiklash (faqat rahbar)
  const removedInc = useMemo(() => (transfers || []).filter((t) => t && t.kind === "income" && t.deletedAt && t.removed), [transfers]);
  const incomeApi = useMemo(() => {
    const run = async (p, ok) => { try { const r = await p; if (r?.transfers) setTransfersLocal(r.transfers); showToast?.(ok); return true; } catch (e) { showToast?.(e?.message || "Xatolik"); return false; } };
    return {
      edit: (id, patch, reason) => run(editIncome(id, patch, reason), "Kirim tahrirlandi — kassa qayta hisoblandi"),
      remove: (id, reason) => run(deleteIncome(id, reason), "Kirim o'chirildi — «O'chirilgan»dan tiklasa bo'ladi"),
      restore: (id) => run(restoreIncome(id), "Kirim tiklandi"),
    };
  }, [showToast]);
  // «Akkauntlar va PRN» Exceli — faqat rahbar (bog'langan va bog'lanmagan kirimlarni faqat u ko'radi)
  const accApi = isAdmin ? { ...incomeApi, accounts: async (m) => {
    showToast?.("Excel tayyorlanyapti");
    const end = `${m}-${String(new Date(Number(m.slice(0, 4)), Number(m.slice(5)), 0).getDate()).padStart(2, "0")}`;
    try { await (await import("../lib/accExcel.js")).exportAccounts({ range: [`${m}-01`, end], orders, transactions, leads, profiles: customerProfiles, file: `akkauntlar-${m}.xlsx` }); showToast?.("Excel yuklandi"); }
    catch (e) { showToast?.(e?.message || "Excel chiqmadi"); }
  } } : null;
  const cashIn = useMemo(() => active.filter((r) => r.kind === "income" && (r.to?.type || "naqd") === "naqd").map(cashItem), [active]);
  const canQuick = !!onSaveTx && (isAdmin || !!canCash);
  const onNaqdPage = cur === "bal" && curW?.kind === "cash" && curW?.type === "naqd";
  const openEntry = (mode, line) => { setHdrMenu(false); setEntry({ mode, line: line || (curW?.kind === "cash" ? curW.line : lines[0]), n: Date.now() }); };
  async function undoEntry(e) {
    if (!e || e.undone) return;
    e.undone = true;
    setLastEntry((x) => (x && x.id === e.id ? null : x));
    try {
      if (e.kind === "out") onDeleteTxIds?.([e.id]);
      else if (e.kind === "pay") onDeletePayment?.(e.orderId, e.id);
      else await save((transfers || []).map((x) => (x.id === e.id ? { ...x, deletedAt: new Date().toISOString(), deletedBy: currentUser?.name || "" } : x)));
      showToast?.("Bekor qilindi");
    } catch (er) { showToast?.(er?.message || "Bekor qilinmadi"); }
  }
  useEffect(() => {
    if (!canQuick) return undefined;
    const h = (e) => {
      if (entry || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable || document.querySelector("[role=dialog]")) return;
      const k = e.key.toLowerCase();
      if (k === "k" || k === "r") { e.preventDefault(); openEntry(k === "k" ? "in" : "out"); }
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const bindList = useMemo(() => (isAdmin ? bindItems({ cardItems, transfers: transfers || [], transactions, orders }) : []), [isAdmin, cardData, transfers, transactions, orders]); // eslint-disable-line react-hooks/exhaustive-deps
  const openCard = (dir) => [...cardItems.filter((t) => t.dir === dir && !t.personal && !t.orderId && !t.txId), ...(dir === "in" ? cashIn : [])].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  // Pul bo'limidagi HAMMA «Bog'lash» shu bitta oynani ochadi (kirim, rasxod, karta, naqd; bog'langanini o'zgartirish ham).
  // onItems — kartaning o'z sahifasi (CardView) ro'yxatini ham yangilash uchun
  const openBind = (dir, item0, day, onItems = null) => setBind({ dir, id: item0?.id || null, day: day || (item0?.at ? localDateStr(new Date(item0.at)) : null), onItems, n: Date.now() });
  const openPayBind = (orderId, paymentId) => { // buyurtma to'lovi qatoridan — o'sha pulning o'zi
    const c = cardAll.find((t) => t.dir === "in" && (t.paymentId === paymentId || (t.split || []).some((x) => x.paymentId === paymentId)));
    const r = !c && (transfers || []).find((x) => x?.kind === "income" && x.linked && (x.linked.split || [x.linked]).some((y) => y.paymentId === paymentId));
    return c ? { id: c.id } : r ? { id: `cash:${r.id}` } : null;
  };

  // 214 (P-6): bitta «qator amallari» — Hamyonlar (naqd, karta), Kirimlar, Rasxodlar, Harakatlar
  const [rowEdit, setRowEdit] = useState(null); // { kind: "inc-edit"|"inc-del"|"tx-edit"|"tx-link"|"tx-del"|"pay-del"|"tr-del", ... }
  const canTxEdit = isAdmin || !!canCash;
  // 216: mos buyurtma taklifi — bog'lanmagan kirim yoki buyurtmalar o'zgarsa qayta so'raladi
  const [suggestions, setSuggestions] = useState({});
  const openSig = isAdmin ? openCard("in").map((x) => x.id).join(",") : "";
  useEffect(() => {
    if (!openSig) { setSuggestions({}); return undefined; }
    let alive = true;
    const h = setTimeout(() => fetchPaySuggest().then((s) => { if (alive) setSuggestions(s); }).catch(() => {}), 700);
    return () => { alive = false; clearTimeout(h); };
  }, [openSig, orders]);
  // onItems — kartaning o'z sahifasi (CardView) ro'yxatini ham yangilash uchun
  async function acceptSuggest(row, s, onItems) {
    const o = orders.find((x) => x.id === s.orderId);
    if (!o) { showToast?.("Buyurtma topilmadi — sahifani yangilang"); return; }
    const put = (items) => { mergeCard(items); onItems?.(items); };
    const name = `${o.orderNumber || ""} · ${o.customer || ""}`.trim();
    try {
      if (row.kind === "income") {
        const id = row.src.id;
        const apply = (r) => { if (r.order) onServerChange?.({ orders: [r.order] }); if (r.transfers) setTransfersLocal(r.transfers); };
        apply(await linkCashIncome(id, o.id));
        showToast?.(`Bog'landi: ${name}`, async () => { try { apply(await unlinkCashIncome(id)); } catch (e) { showToast?.(e.message); } });
        return;
      }
      const c = row.card || row.src;
      const free = { orderId: null, paymentId: null, label: null };
      const mark = (paymentId) => bulkMarkCardTx([{ id: c.id, patch: { orderId: o.id, paymentId, label: name, personal: false } }]);
      const fact = { by: "card", ref: c.id, card: c.card || "", at: new Date().toISOString(), who: currentUser?.name || "" };
      const pend = s.paymentId && (o.payments || []).find((p) => p.id === s.paymentId && !p.deletedAt && !p.fact);
      if (pend) {
        put(await mark(pend.id));
        onConfirmPayments?.([{ orderId: o.id, paymentId: pend.id, fact }]); askMaterial([o.id]);
        showToast?.(`Bog'landi: ${name}`, async () => { onConfirmPayments?.([{ orderId: o.id, paymentId: pend.id, fact: null }]); put(await bulkMarkCardTx([{ id: c.id, patch: free }])); });
      } else {
        if (Math.round(Number(c.amount) || 0) > orderRoom(o)) { showToast?.("Buyurtma qarzi o'zgargan — «Boshqa» orqali bog'lang"); return; }
        const p = { id: uid(), amount: Math.round(c.amount), date: localDateStr(new Date(c.at)), paymentType: "karta", comment: `Karta${c.card ? ` ••${c.card}` : ""} · ${c.merchant || c.kind || "Karta"}`, createdBy: currentUser?.name || "", createdAt: new Date().toISOString(), fact };
        put(await mark(p.id));
        onAddPayment?.(o.id, [p]);
        showToast?.(`Bog'landi: ${name}`, async () => { onDeletePayment?.(o.id, p.id); put(await bulkMarkCardTx([{ id: c.id, patch: free }])); });
      }
    } catch (e) { showToast?.(e.message); }
  }
  const rowApi = useMemo(() => ({
    ...(isAdmin ? {
      suggestions, acceptSuggest,
      bindIncome: (rec) => openBind("in", { id: `cash:${rec.id}` }),
      payBind: (orderId, paymentId) => { const x = openPayBind(orderId, paymentId); return x ? () => openBind("in", x) : null; },
      editIncome: (rec) => setRowEdit({ kind: "inc-edit", rec }),
      delIncome: (rec) => setRowEdit({ kind: "inc-del", rec }),
      bindCard: (c, onItems) => openBind(c.dir === "out" ? "out" : "in", { id: c.id }, null, onItems),
      personal: async (c) => { try { mergeCard([await markCardTx(c.id, { personal: true })]); showToast?.("Shaxsiy deb belgilandi"); } catch (e) { showToast?.(e.message); } },
      seen: async (c) => { try { mergeCard([await markCardTx(c.id, { seen: true })]); } catch (e) { showToast?.(e.message); } },
      delPay: (orderId, paymentId) => setRowEdit({ kind: "pay-del", orderId, paymentId }),
      delTransfer: (rec) => setRowEdit({ kind: "tr-del", rec }),
    } : {}),
    ...(canTxEdit ? {
      editTx: (tx) => setRowEdit({ kind: "tx-edit", tx }),
      // Rahbar — umumiy oynada (bo'lib bog'lasa ham bo'ladi); kassir — faqat buyurtmani tanlash
      linkTx: (tx) => { if (!isAdmin) return setRowEdit({ kind: "tx-link", tx }); const x = bindList.find((y) => y.dir === "out" && ((y.txIds || []).includes(tx.id) || y.txId === tx.id)); return openBind("out", x || null, tx.date); },
      delTx: (tx) => setRowEdit({ kind: "tx-del", tx }),
    } : {}),
    ...(onOpenOrder ? { openOrder: (id) => { const o = orders.find((x) => x.id === id); if (o) onOpenOrder(o); } } : {}),
  }), [isAdmin, canTxEdit, onOpenOrder, orders, cardData, suggestions, active, bindList]); // eslint-disable-line react-hooks/exhaustive-deps
  const rowModals = rowEdit && (() => {
    const close = () => setRowEdit(null);
    const r = rowEdit;
    if (r.kind === "inc-edit") return <IncomeEditModal inc={r.rec} onClose={close} onSave={async (patch, reason) => { if (await incomeApi.edit(r.rec.id, patch, reason)) close(); }} />;
    if (r.kind === "inc-del") return <IncomeDeleteModal inc={r.rec} onClose={close} onDelete={async (reason) => { if (await incomeApi.remove(r.rec.id, reason)) close(); }} />;
    if (r.kind === "tx-edit") return <TransactionForm initial={r.tx} currentUser={currentUser} categories={categories} orders={orders} employees={employees} onAddSubcategory={onAddSubcategory} onClose={close}
      onSave={(tx) => { onUpdateTxs?.([{ ...r.tx, ...tx, id: r.tx.id, editedBy: currentUser?.name || "", editedAt: new Date().toISOString() }]); showToast?.("Rasxod tahrirlandi"); close(); }} />;
    if (r.kind === "tx-link") return <LinkOrderModal orders={orders} rows={[{ amount: r.tx.amount }]} onClose={close} onPick={(o) => { onUpdateTxs?.([{ ...r.tx, relatedOrderId: o.id, editedBy: currentUser?.name || "", editedAt: new Date().toISOString() }]); showToast?.(`Rasxod ${o.orderNumber} ga bog'landi`); close(); }} />;
    const ask = (title, text, go) => <ConfirmDialog title={title} message={text} confirmLabel="O'chirish" onCancel={close} onConfirm={() => { go(); close(); }} />;
    if (r.kind === "tx-del") return ask("Rasxodni o'chirish", `${money(r.tx.amount)} · ${[r.tx.category, r.tx.note].filter(Boolean).join(" · ")}`, () => onDeleteTxIds?.([r.tx.id]));
    if (r.kind === "pay-del") { const o = orders.find((x) => x.id === r.orderId); const p = (o?.payments || []).find((x) => x.id === r.paymentId); return ask("To'lovni o'chirish", `${o?.orderNumber || ""} · ${money(p?.amount || 0)} — buyurtma qarzi qayta oshadi`, () => onDeletePayment?.(r.orderId, r.paymentId)); }
    if (r.kind === "tr-del") return ask("O'tkazmani o'chirish", `${money(r.rec.amount)} · ${r.rec.note || "ichki o'tkazma"}`, () => save((transfers || []).map((x) => (x.id === r.rec.id ? { ...x, deletedAt: new Date().toISOString(), deletedBy: currentUser?.name || "" } : x))));
    return null;
  })();  const rxFlag = transactions.filter((t) => !t.deletedAt && (t.type || "chiqim") === "chiqim" && (!t.category || t.category === "Kategoriyasiz") && String(t.date).startsWith(curMonth)).length;
  const seg = (on, l, v, go) => (
    <button key={v} type="button" onClick={go} aria-pressed={on} data-moves={v}
      style={{ height: 32, padding: "0 13px", border: 0, borderRadius: 8, cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 600, background: on ? THEME.card : "transparent", color: on ? THEME.text : THEME.muted, boxShadow: on ? THEME.shadowSm : "none" }}>{l}</button>
  );
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }} data-testid="kassa-view">
      {(cur === "pnl" || (cur === "moves" && !allOps)) && <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <PeriodBar p={per} testid="kassa-period" />
        <div style={{ flex: 1 }} />
        {canTransfer && <Button variant="ghost" onClick={() => setForm(true)} data-testid="transfer-new"><ArrowRightLeft size={14} /> O'tkazma</Button>}
        <ExportButtons busy={busy} onExcel={() => doExport("xlsx")} onPdf={() => doExport("pdf")} />
      </div>}
      <div style={{ display: "flex", alignItems: "center", gap: 12, borderBottom: `1px solid ${THEME.border}` }}>
      <div role="tablist" className="uvix-noscrollbar" style={{ display: "flex", gap: 22, flex: 1, minWidth: 0, overflowX: "auto", overflowY: "hidden" }}>
        {[["bal", "Hamyonlar", Wallet], ["in", "Kirimlar", ArrowDownLeft, inFlag + pendN], ["rx", "Rasxodlar", ArrowUpRight, rxFlag], ...(isAdmin ? [["cards", "Kartalar", Settings2]] : []), ...(canPnl ? [["pnl", "Foyda va zarar", TrendingUp]] : []), ["moves", "Harakatlar", List]].map(([v, l, I, n]) => (
          <button key={v} type="button" role="tab" aria-selected={cur === v} data-tab={v} onClick={() => pick(v)}
            style={{ border: 0, background: "none", padding: "10px 2px", marginBottom: -1, borderBottom: `2.5px solid ${cur === v ? THEME.text : "transparent"}`, color: cur === v ? THEME.text : THEME.muted, fontWeight: cur === v ? 700 : 600, whiteSpace: "nowrap", fontSize: 14.5, fontFamily: "inherit", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}><I size={15} />{l}
            {n ? <span data-tab-n={n} style={{ fontSize: 11, fontWeight: 700, background: THEME.amberBg, color: THEME.amber, borderRadius: 6, padding: "1px 6px" }}>{n}</span> : null}</button>
        ))}
      </div>
      {canQuick && !onNaqdPage && (
        <div style={{ position: "relative", flexShrink: 0, marginBottom: 6 }}>
          <div role="group" style={{ display: "inline-flex", borderRadius: 10, overflow: "hidden", border: `1px solid ${THEME.border}`, background: THEME.card, boxShadow: THEME.shadowSm }}>
            <button type="button" onClick={() => openEntry("out")} data-testid="hdr-rasxod" title="Rasxod (R)" style={{ height: 34, padding: "0 12px 0 9px", border: 0, background: "transparent", color: THEME.text, display: "inline-flex", alignItems: "center", gap: 7, fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              <span style={{ width: 22, height: 22, borderRadius: 7, background: THEME.roseBg, color: THEME.rose, display: "grid", placeItems: "center" }}><ArrowUpRight size={13} strokeWidth={2.5} /></span>Rasxod</button>
            <button type="button" onClick={() => setHdrMenu(!hdrMenu)} data-testid="hdr-more" aria-label="Boshqa yozuvlar" style={{ height: 34, width: 30, border: 0, borderLeft: `1px solid ${THEME.border}`, background: "transparent", color: THEME.muted, cursor: "pointer", display: "grid", placeItems: "center" }}><ChevronDown size={14} /></button>
          </div>
          {hdrMenu && (
            <div data-testid="hdr-menu" style={{ position: "absolute", right: 0, top: 40, zIndex: 40, width: 190, background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 12, padding: 5, boxShadow: "0 16px 36px rgba(0,0,0,.28)" }}>
              {[["in", "Kirim", ArrowDownLeft, THEME.greenText], ["out", "Rasxod", ArrowUpRight, THEME.rose], ...(canTransfer ? [["tr", "O'tkazma", ArrowRightLeft, THEME.text]] : [])].map(([k, l, I, c]) => (
                <button key={k} type="button" data-hdr={k} onClick={() => { setHdrMenu(false); if (k === "tr") setForm(true); else openEntry(k); }}
                  style={{ display: "flex", alignItems: "center", gap: 9, width: "100%", border: 0, background: "none", color: THEME.text, borderRadius: 8, padding: "8px 10px", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}><I size={15} color={c} />{l}{k !== "tr" && <kbd style={{ marginLeft: "auto", font: `600 10px ${THEME.font}`, color: THEME.muted, border: `1px solid ${THEME.border}`, borderBottomWidth: 2, borderRadius: 5, padding: "0 5px" }}>{k === "in" ? "K" : "R"}</kbd>}</button>
              ))}
            </div>
          )}
        </div>
      )}
      </div>

      {cur === "moves" && opsView && (
        <div role="group" aria-label="Harakatlar" data-testid="moves-mode" style={{ display: "inline-flex", alignSelf: "flex-start", gap: 2, background: THEME.chip, borderRadius: 10, padding: 3 }}>
          {seg(!allOps, "Kassa bo'yicha", "kassa", () => { if (section !== "kassa") onSection?.("kassa"); setTab("moves"); })}
          {seg(allOps, "Barcha operatsiyalar", "all", () => onSection?.("operations"))}
        </div>
      )}
      {allOps && opsView}

      {cur === "bal" && <CloseBanner mc={mc} left={lines.reduce((s, l) => s + prevRep.lines[l].close, 0)} />}
      {cur === "bal" && isAdmin && !start && !mc.last && (
        <div data-testid="opening-banner" style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 14px", borderRadius: 14, background: THEME.amberBg, color: THEME.amber, flexWrap: "wrap" }}>
          <span style={{ flex: 1, minWidth: 220, fontSize: 13.5 }}><b>Boshlang'ich qoldiq kiritilmagan.</b> Kassani sanab kiriting — Pul hisobi shu sanadan boshlanadi. Undan oldingi CRM to'lovlari kassaga kirmaydi, «Sverka»da tekshiriladi.</span>
          <Button onClick={() => setOpening(true)} data-testid="opening-open">Boshlang'ich qoldiq</Button>
        </div>
      )}
      {cur === "bal" && !phone && kNew && (
        // Kompyuter (26.12 «Yangi»): tepada jami pul katta, yonida tanlangan davrdagi kirim va chiqim; davr — Barchasi / Oy / Oraliq
        <div data-testid="kassa-hero" style={{ ...heroStyle(), display: "grid", gridTemplateColumns: "minmax(0, 1.4fr) 1fr 1fr auto", gap: 22, alignItems: "end", padding: "18px 22px" }}>
          <div>
            <div data-testid="kassa-hero-label" style={{ fontSize: 13, opacity: 0.82 }}>{heroLabel}</div>
            <div data-testid="kassa-hero-total" style={{ fontSize: 38, fontWeight: 800, letterSpacing: -1.1, lineHeight: 1.1, marginTop: 4, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", color: tot.close < 0 ? "#FFC2BD" : "#fff" }}>{sgn(tot.close)}</div>
            {heroPrev}
          </div>
          {[["↓ Kirim", "+" + mln(tot.in), "#B8F5CB"], ["↑ Chiqim", tot.out ? "−" + mln(tot.out) : "0", "#FFC2BD"]].map(([l, v, c]) => (
            <div key={l} style={{ background: "rgba(255,255,255,.13)", borderRadius: 14, padding: "10px 14px" }}><div style={{ fontSize: 12, opacity: 0.8 }}>{l} · {periodLabel.toLowerCase()}</div><b style={{ fontSize: 19, whiteSpace: "nowrap", color: c, fontVariantNumeric: "tabular-nums" }}>{v}</b></div>
          ))}
          <div data-testid="kassa-hero-period" style={{ background: THEME.card, borderRadius: 12, padding: 4, alignSelf: "center" }}><PeriodBar p={per} testid="kassa-period-bal" /></div>
        </div>
      )}
      {cur === "bal" && phone && (() => {
        // Telefon (yangi ko'rinish): tepada kassadagi jami pul to'liq, kirim/chiqim kichik (mln); ostida haftalik kirim-chiqim
        return <>
          <div data-testid="kassa-hero" style={heroStyle()}>
            <div data-testid="kassa-hero-label" style={{ fontSize: 12.5, opacity: 0.82 }}>{heroLabel}</div>
            <div data-testid="kassa-hero-total" style={{ fontSize: "clamp(30px, 9.4vw, 36px)", fontWeight: 800, letterSpacing: -1, lineHeight: 1.1, margin: "4px 0 2px", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", color: tot.close < 0 ? "#FFC2BD" : "#fff" }}>{sgn(tot.close)}<small style={{ fontSize: 15, fontWeight: 600, opacity: 0.75, letterSpacing: 0, marginLeft: 5 }}>so'm</small></div>
            {heroPrev}
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              {[["↓ Kirim", "+" + mln(tot.in)], ["↑ Chiqim", tot.out ? "−" + mln(tot.out) : "0"]].map(([l, v]) => (
                <div key={l} style={{ flex: 1, background: "rgba(255,255,255,.13)", borderRadius: 14, padding: "8px 10px" }}><div style={{ fontSize: 11, opacity: 0.78 }}>{l} · {periodLabel.toLowerCase()}</div><b style={{ fontSize: 14.5, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{v}</b></div>
              ))}
            </div>
          </div>
        </>;
      })()}
      {cur === "bal" && isClosedView && <ClosedCard mc={mc} live={tot.close} lines={lines} isAdmin={isAdmin} onBack={() => goMonth(mc.cur)} />}
      {mc.modal}
      {cur === "bal" && (
        <div role="tablist" aria-label="Hamyonlar" data-testid="pul-wallets" className="uvix-noscrollbar" style={{ display: "flex", gap: 10, overflowX: "auto", paddingBottom: 2 }}>
          {strip.map((x) => { const on = curW?.key === x.key; const I = x.icon;
            // Yangi ko'rinish (telefon va kompyuter): har hamyon o'z rangidagi karta — UVIXPRINT ko'k, UVONYX zangori
            if (kNew) {
              const wl = x.kind === "card" ? cardsCfg[x.card]?.line : x.line;
              const g = wl === "UVONYX" ? (x.type === "bank" ? ["#1F7A86", "#0F4D57"] : ["#13917D", "#0A5E50"]) : wl === "common" ? ["#5B5FC7", "#33357E"] : x.kind === "card" ? ["#3D5FC2", "#22357E"] : x.type === "bank" ? ["#2F55B8", "#1A3274"] : ["#2B6BE0", "#1747A8"];
              return (
                <button key={x.key} type="button" role="tab" aria-selected={on} data-w={x.key} onClick={() => { setWsel(x.key); if (section === "card" && x.kind === "cash") onSection?.("kassa"); }}
                  style={{ flex: phone ? "0 0 72%" : "0 0 220px", maxWidth: 270, minHeight: phone ? 112 : 104, textAlign: "left", fontFamily: "inherit", color: "#fff", cursor: "pointer", border: 0, borderRadius: 20, padding: "13px 15px", display: "flex", flexDirection: "column", position: "relative", overflow: "hidden", scrollSnapAlign: "start",
                    background: `linear-gradient(150deg, ${g[0]}, ${g[1]})`, boxShadow: on ? `0 0 0 2.5px ${THEME.card}, 0 0 0 4.5px ${g[0]}` : "none", opacity: on ? 1 : 0.9 }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 600, opacity: 0.92, minWidth: 0 }}><I size={13} style={{ flexShrink: 0 }} /><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.label}</span>{x.sub ? <span style={{ opacity: 0.75, flexShrink: 0 }}>· {x.sub}</span> : null}</span>
                  {x.was != null && x.bal != null && <span data-w-month style={{ fontSize: 11.5, opacity: 0.85, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>{monthName(mc.cur).toLowerCase()}da {signed(x.bal - x.was)}, {monthName(mc.prev).toLowerCase()} oxirida {sgn(x.was)}</span>}
                  <span style={{ display: "flex", alignItems: "center", gap: 8, marginTop: "auto" }}>
                    <span data-w-bal style={{ fontSize: 22, fontWeight: 800, letterSpacing: -0.5, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", color: x.bal < 0 ? "#FFC2BD" : "#fff" }}>{x.bal == null ? "—" : sgn(x.bal)}</span>
                    {x.open ? <span data-w-open={x.open} title="Belgilash kerak" style={{ marginLeft: "auto", fontSize: 11, fontWeight: 700, background: "rgba(255,255,255,.22)", color: "#fff", borderRadius: 6, padding: "1px 7px" }}>{x.open}</span> : null}
                  </span>
                </button>
              );
            }
            return (
            <button key={x.key} type="button" role="tab" aria-selected={on} data-w={x.key} onClick={() => { setWsel(x.key); if (section === "card" && x.kind === "cash") onSection?.("kassa"); }}
              style={{ flex: "0 0 auto", minWidth: 150, textAlign: "left", fontFamily: "inherit", color: THEME.text, cursor: "pointer", background: THEME.card, border: `1px solid ${on ? THEME.blue : THEME.border}`, boxShadow: on ? `0 0 0 1px ${THEME.blue}` : THEME.shadowSm, borderRadius: 14, padding: "10px 13px", maxWidth: 220 }}>
              <div style={{ fontSize: 12, color: THEME.muted, display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap", minWidth: 0 }}><I size={13} style={{ flexShrink: 0 }} /><span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{x.label}</span>{x.sub ? <span style={{ opacity: 0.7, flexShrink: 0 }}>· {x.sub}</span> : null}</div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 3 }}>
                <span data-w-bal style={{ fontSize: 17, fontWeight: 700, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", color: x.bal < 0 ? THEME.rose : THEME.text }}>{x.bal == null ? "—" : sgn(x.bal)}</span>
                {x.open ? <span data-w-open={x.open} title="Belgilash kerak" style={{ marginLeft: "auto", fontSize: 11, fontWeight: 700, background: THEME.roseBg, color: THEME.rose, borderRadius: 6, padding: "1px 6px" }}>{x.open}</span> : null}
              </div>
            </button>
          ); })}
          {isAdmin && <button type="button" onClick={() => pick("cards")} data-testid="pul-add-card"
            style={{ flex: "0 0 auto", minWidth: 130, fontFamily: "inherit", color: THEME.muted, cursor: "pointer", background: "transparent", border: `1px dashed ${THEME.border}`, borderRadius: 14, padding: "10px 13px", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, fontWeight: 600, fontSize: 13 }}><Plus size={14} /> Karta ulash</button>}
          {isAdmin && start && <button type="button" onClick={() => setOpening(true)} data-testid="opening-edit" title="Boshlang'ich qoldiqni tuzatish"
            style={{ flex: "0 0 auto", fontFamily: "inherit", color: THEME.muted, cursor: "pointer", background: "transparent", border: 0, padding: "10px 6px", fontWeight: 600, fontSize: 12, whiteSpace: "nowrap" }}>Hisob boshi: {start.slice(8)}.{start.slice(5, 7)}.{start.slice(0, 4)}</button>}
        </div>
      )}
      {cur === "bal" && kNew && weeksCard()}
      {cur === "bal" && curW?.kind === "card" && (cardView ? cardView(curW.card, setCardData, { onBindChat: isAdmin ? (t, onItems) => openBind(t.dir === "out" ? "out" : "in", { id: t.id }, null, onItems) : null, rowApi }) : null)}
      {cur === "in" && isAdmin && (
        <div role="group" aria-label="Kirimlar" data-testid="in-sub" style={{ display: "inline-flex", alignSelf: "flex-start", gap: 2, background: THEME.chip, borderRadius: 10, padding: 3 }}>
          {seg(inSub === "an", "Tahlil", "an", () => setInSub("an"))}
          {seg(inSub === "sv", <>Sverka{pendN ? <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, background: THEME.amberBg, color: THEME.amber, borderRadius: 6, padding: "0 6px" }}>{pendN}</span> : null}</>, "sv", () => setInSub("sv"))}
        </div>
      )}
      {cur === "in" && isAdmin && inSub === "sv" && <SverkaView orders={orders} cardItems={cardAll} cardsCfg={cardsCfg} start={start} currentUser={currentUser}
        onConfirm={(items) => onConfirmPayments?.(items)} onConfirmCard={(p) => confirmCard(p).catch((e) => showToast?.(e.message))} onDeletePayment={(oid, pid) => onDeletePayment?.(oid, pid)}
        onLinkCard={linkCards} onBindChat={(t) => openBind("in", t)} onPersonal={async (t) => { const it = await markCardTx(t.id, { personal: true }); mergeCard([it]); }} />}
      {cur === "in" && (!isAdmin || inSub === "an") && <AnalysisView mode="in" orders={orders} transactions={transactions} transfers={active} cardItems={isAdmin ? cardAll : []} cardsCfg={cardsCfg} categories={categories} currentUser={currentUser} onUpdateTxs={onUpdateTxs}
        onLinkCard={linkCards} onBindChat={isAdmin ? (c, d) => openBind("in", c, d) : null} bindCount={isAdmin ? openCard("in").length : 0}
        removed={isAdmin ? removedInc : []} incomeApi={accApi} rowApi={rowApi} />}
      {cur === "rx" && <AnalysisView mode="out" orders={orders} transactions={transactions} transfers={active} cardItems={[]} openCards={isAdmin ? cardData?.items || [] : []} cardsCfg={cardsCfg} categories={categories} currentUser={currentUser} onUpdateTxs={onUpdateTxs}
        onBindChat={isAdmin ? (c, d) => openBind("out", c, d) : null} bindCount={isAdmin ? openCard("out").length : 0} rowApi={rowApi} />}
      {rowModals}
      {bind && <BindChatModal key={bind.n} items={bindList} startDir={bind.dir} startId={bind.id} startDay={bind.day} onServerChange={onServerChange} orders={orders} leads={leads} customerProfiles={customerProfiles} categories={categories} transactions={transactions}
        onCardItems={(list) => { mergeCard(list); bind.onItems?.(list); }} onTransfers={(list) => setTransfersLocal(list)} onTransactions={onTxRefresh} onClose={() => setBind(null)} />}
      {entry && <QuickEntry key={entry.n} mode={entry.mode} line={entry.line} lines={lines} categories={categories} transactions={transactions} orders={orders} currentUser={currentUser}
        onClose={() => setEntry(null)}
        onSaveTx={(tx) => onSaveTx(tx)} onAddPayment={(oid, pays) => onAddPayment?.(oid, pays)}
        onIncome={(rec) => save([rec, ...(transfers || [])])}
        onSaved={(r) => { const rec = { ...r, at: Date.now() }; setEntry(null); setLastEntry(rec); showToast?.(`${r.kind === "out" ? "Rasxod" : "Kirim"} yozildi: ${r.kind === "out" ? "−" : "+"}${money(r.amount)}`, () => undoEntry(rec)); }} />}
      {cur === "cards" && isAdmin && <CardsManager settings={settings} data={cardData} onData={setCardData} />}

      {cur === "bal" && curW?.kind === "cash" && <>
        <WalletPanel fixed={{ line: curW.line, type: curW.type }} lines={lines} orders={orders} rowApi={rowApi} onKirim={isAdmin ? (l, t) => setKirim({ line: l, wallet: t }) : null}
          onUsdCount={(isAdmin || currentUser?.role === "manager") ? async ({ line: cl, counted, expected }) => { const diff = Math.round((counted - expected) * 100) / 100; await save([{ id: uid(), kind: "count", date: todayStr(), line: cl, type: "usd", expected, counted, diff, via: "app", createdBy: currentUser?.name || "", createdAt: new Date().toISOString() }, ...(transfers || [])]); showToast?.(diff ? `Naqd $ sanaldi: farq ${diff > 0 ? "+" : "−"}$${Math.abs(diff)}` : "Naqd $ sanaldi — mos"); } : null}
          onFx={isAdmin ? async ({ line: fl, usd: fu, amount: fa }) => { await save([{ id: uid(), kind: "fx", date: todayStr(), line: fl, usd: fu, amount: fa, rate: Math.round(fa / fu), createdBy: currentUser?.name || "", createdAt: new Date().toISOString() }, ...(transfers || [])]); showToast?.(`Almashtirildi: $${fu} → ${money(fa)}`); } : null}
          onPayOrder={({ order, amount, line: pl, type, note }) => onAddPayment?.(order.id, [{ id: uid(), amount, date: todayStr(), paymentType: type, comment: note || `Pul · ${PAY_LABEL[type]}`, createdBy: currentUser?.name || "", createdAt: new Date().toISOString(), fact: { by: type === "bank" ? "bank" : "cash", via: "pul", at: new Date().toISOString(), who: currentUser?.name || "" } }])} rep={wRep} kassa={k} moves={wMoves} transfers={active} month={wMonth} setMonth={setWMonth}
          isAdmin={isAdmin} canCount={isAdmin || currentUser?.role === "manager"} canTransfer={canTransfer}
          onCount={setCounting} onTransfer={() => setForm(true)}
          onExpense={(prefill) => onQuickExpense?.(prefill)}
          onIncome={async (rec) => { await save([{ ...rec, createdBy: currentUser?.name || "" }, ...(transfers || [])]); showToast?.(`Kirim yozildi: ${money(rec.amount)}`); }}
          today={todayData} wide={!narrowK}
          onQuick={canQuick && curW.type === "naqd" ? (m) => openEntry(m, curW.line) : null} lastEntry={lastEntry} onUndoLast={() => undoEntry(lastEntry)}
          onBindCash={isAdmin ? (inc) => openBind("in", { id: `cash:${inc.id}` }, null) : null} onSverka={isAdmin ? () => { setTab("in"); setInSub("sv"); } : null}>
        <button type="button" onClick={() => setAllOpen(!allOpen)} data-testid="all-kassa-toggle" aria-expanded={allOpen}
          style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", marginTop: 8, padding: "11px 14px", borderRadius: 14, border: `1px solid ${THEME.border}`, background: THEME.card, color: THEME.text, fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: "pointer", textAlign: "left" }}>
          {allOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />} Barcha kassalar<span style={{ fontSize: 12, fontWeight: 500, color: THEME.muted }}>· oy bo'yicha jadval, ichki o'tkazmalar</span></button>
        {allOpen && <>
        {["UVIXPRINT", "UVONYX"].some((l) => k[l]?.usd && (k[l].usd.in || k[l].usd.bal)) && (
          <div data-testid="kassa-usd" style={{ fontSize: 13, color: THEME.muted }}>Naqd $ (alohida, jamiga kirmaydi): {["UVIXPRINT", "UVONYX"].filter((l) => k[l]?.usd && (k[l].usd.in || k[l].usd.bal)).map((l) => <b key={l} style={{ color: THEME.text, marginLeft: 8 }}>{SH[l]} ${String(k[l].usd.bal).replace(".", ",")}</b>)}</div>
        )}
        <div data-testid="kassa-total" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
          {[[`${periodLabel} boshida`, sgn(tot.open), THEME.text], ["Kirim", "+" + fmt(tot.in), THEME.greenText], ["Chiqim", tot.out ? "−" + fmt(tot.out) : "0", tot.out ? THEME.rose : THEME.text], [per.mode === "all" ? "Hozir" : `${periodLabel} oxirida`, sgn(tot.close), tot.close < 0 ? THEME.rose : THEME.text]].map(([l, v, c], i) => (
            <Card key={l} style={{ padding: "12px 14px", border: i === 3 ? `1.5px solid ${THEME.text}` : undefined }}><div style={{ fontSize: 12, color: THEME.muted }}>{l}</div><div data-kpi={i} style={{ fontSize: 20, fontWeight: 700, color: c, fontVariantNumeric: "tabular-nums" }}>{v}</div></Card>
          ))}
        </div>
        {split && line === "all" ? LINES.map((l) => <div key={l}><LineHeader line={l} right={money(rep.lines[l].close)} />{table([l], l)}</div>) : table(lines, "one")}
        <div style={{ fontSize: 12.5, color: THEME.muted }}>Boshida + kirim − chiqim ± o'tkazma = oxirida. Umumiy rasxod — qaysi kassadan to'langan bo'lsa, o'shandan. Qatorni bosing — harakatlari.</div>
        <Card style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "12px 14px", fontWeight: 700, fontSize: 14, borderBottom: `1px solid ${THEME.border}` }}>Ichki o'tkazmalar</div>
          {!transfers ? <div style={{ padding: 16, color: THEME.muted, fontSize: 13 }}>Yuklanmoqda…</div> : recent.length === 0 ? <EmptyState text="Hali o'tkazma yo'q" /> : recent.map((r) => (
            <div key={r.id} data-transfer={r.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderTop: `1px solid ${THEME.border}`, flexWrap: "wrap" }}>
              <span style={{ fontSize: 12.5, color: THEME.muted, width: 70 }}>{shortDateUz(r.date)}</span>
              <LineTag line={r.from.line} /><span style={{ fontSize: 12.5 }}>{PAY_LABEL[r.from.type]}</span>
              <ArrowRight size={13} color={THEME.muted} />
              <LineTag line={r.to.line} /><span style={{ fontSize: 12.5 }}>{PAY_LABEL[r.to.type]}</span>
              <span style={{ flex: 1, minWidth: 80, fontSize: 12.5, color: THEME.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.note}{r.createdBy ? ` · ${r.createdBy}` : ""}</span>
              <b style={{ fontVariantNumeric: "tabular-nums" }}>{money(r.amount)}</b>
              {canTransfer && <button type="button" onClick={() => setDel(r)} className="uvix-iconbtn" style={getIconBtn()} aria-label="O'tkazmani o'chirish"><Trash2 size={13} color={THEME.rose} /></button>}
            </div>
          ))}
        </Card>
        </>}
        </WalletPanel>
        {kirim && <IncomeOrderModal line={kirim.line} wallet={kirim.wallet} orders={orders} materials={categories?.Material || []} onAddMaterial={onAddSubcategory ? (nm) => onAddSubcategory("Material", nm) : null}
          onClose={() => setKirim(null)} onServerChange={onServerChange} showToast={showToast} onOther={canQuick ? () => { const l = kirim.line; setKirim(null); openEntry("in", l); } : null}
          onPay={(o, amount, type, fxDiff, usdx) => onAddPayment?.(o.id, [{ id: uid(), amount, date: todayStr(), paymentType: type, ...(usdx || {}), comment: "Pul · Kirim", createdBy: currentUser?.name || "", createdAt: new Date().toISOString(), ...(type === "karta" ? {} : { fact: { by: type === "bank" ? "bank" : "cash", via: "pul", at: new Date().toISOString(), who: currentUser?.name || "" } }) }], { fxDiff })} />}
      </>}

      {cur === "pnl" && canPnl && (
        split && line === "all"
          ? <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", gap: 14 }}>{LINES.map((l) => <ProfitLoss key={l} orders={orders} transactions={transactions} months={pnlMonths} only={l} />)}</div>
          : <ProfitLoss orders={orders} transactions={transactions} months={pnlMonths} only={line === "all" ? null : line} />
      )}

      {cur === "moves" && !allOps && (
        <Card style={{ padding: 0, overflow: "hidden" }} data-testid="kassa-moves">
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderBottom: `1px solid ${THEME.border}`, flexWrap: "wrap" }}>
            <b style={{ fontSize: 14 }}>{visMoves.length} ta harakat</b>
            <select value={moveKassa} onChange={(e) => setMoveKassa(e.target.value)} style={{ ...getInputStyle(), width: "auto", marginLeft: "auto" }} aria-label="Kassa">
              <option value="">Barcha kassalar</option>
              {lines.flatMap((l) => PAY_TYPES.map((t) => <option key={`${l}:${t}`} value={`${l}:${t}`}>{LINE_META[l].name} · {PAY_LABEL[t]}</option>))}
            </select>
          </div>
          {movesWithBal.length === 0 ? <EmptyState text="Bu davrda harakat yo'q" /> : phone ? (
            <div data-testid="kassa-moves-mlist">
              {movesWithBal.slice(0, 500).map((m, i, arr) => {
                const v = m.delta != null ? m.delta : m.kind === "in" ? m.amount : m.kind === "out" ? -m.amount : 0;
                const txt = m.delta != null ? signed(m.delta) : m.kind === "in" ? "+" + fmt(m.amount) : m.kind === "out" ? "−" + fmt(m.amount) : fmt(m.amount);
                const newDay = i === 0 || arr[i - 1].date !== m.date;
                return (
                  <div key={i}>
                    {newDay && <div style={{ padding: "10px 14px 4px", fontSize: 12, fontWeight: 700, color: THEME.muted, background: THEME.isDark ? THEME.hover : "#FAFAFB" }}>{shortDateUz(m.date)}</div>}
                    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderTop: newDay ? 0 : `1px solid ${THEME.border}` }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.title}</div>
                        <div style={{ fontSize: 12, color: THEME.muted, marginTop: 2, display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                          <LineTag line={m.line} /> {PAY_LABEL[m.type]}{m.kind === "transfer" && <> <ArrowRight size={11} /> <LineTag line={m.toLine} /> {PAY_LABEL[m.toType]}</>}{m.who ? <span> · {m.who}</span> : null}{mk ? <span style={{ fontVariantNumeric: "tabular-nums" }}> · qoldiq {mln(m.bal)}</span> : null}
                        </div>
                      </div>
                      <b style={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", color: v > 0 ? THEME.greenText : v < 0 ? THEME.rose : THEME.text }}>{txt}</b>
                      {m.ref && <RowActions row={m.ref} api={rowApi} compact />}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ overflowX: "auto" }} className="uvix-scroll">
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 620 }}>
                <thead><tr style={{ borderBottom: `1px solid ${THEME.border}` }}><th style={{ ...th, textAlign: "left" }}>Sana</th><th style={{ ...th, textAlign: "left" }}>Kassa</th><th style={{ ...th, textAlign: "left" }}>Tavsif</th><th style={th}>Summa</th>{mk && <th style={th}>Qoldiq</th>}<th style={th} aria-label="Amallar" /></tr></thead>
                <tbody>
                  {movesWithBal.slice(0, 500).map((m, i) => (
                    <tr key={i} style={{ borderBottom: `1px solid ${THEME.border}` }}>
                      <td style={{ ...td, textAlign: "left", color: THEME.muted }}>{shortDateUz(m.date)}</td>
                      <td style={{ ...td, textAlign: "left" }}><LineTag line={m.line} /> {PAY_LABEL[m.type]}{m.kind === "transfer" && <> <ArrowRight size={11} /> <LineTag line={m.toLine} /> {PAY_LABEL[m.toType]}</>}</td>
                      <td style={{ ...td, textAlign: "left", whiteSpace: "normal", minWidth: 180 }}>{m.title}{m.who ? <span style={{ color: THEME.muted }}> · {m.who}</span> : null}</td>
                      <td style={{ ...td, fontWeight: 700, color: (m.delta ?? (m.kind === "in" ? 1 : m.kind === "out" ? -1 : 0)) > 0 ? THEME.greenText : (m.delta ?? (m.kind === "out" ? -1 : 0)) < 0 ? THEME.rose : THEME.text }}>{m.delta != null ? signed(m.delta) : m.kind === "in" ? "+" + fmt(m.amount) : m.kind === "out" ? "−" + fmt(m.amount) : fmt(m.amount)}</td>
                      {mk && <td style={{ ...td, fontWeight: 600, color: m.bal < 0 ? THEME.rose : undefined }}>{sgn(m.bal)}</td>}
                      <td style={{ ...td, width: 1, paddingLeft: 4 }}>{m.ref && <RowActions row={m.ref} api={rowApi} compact />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {opening && <OpeningModal lines={lines} start={start} active={active} onClose={() => setOpening(false)}
        onSave={async (date, vals) => { const at = new Date().toISOString(); const recs = Object.entries(vals).map(([key, amount]) => { const [type, line] = key.split(":"); return { id: uid(), kind: "opening", date, to: { line, type }, amount, createdBy: currentUser?.name || "", createdAt: at }; }); await save([...recs, ...(transfers || []).map((t) => (t.kind === "opening" && !t.deletedAt ? { ...t, deletedAt: at, deletedBy: currentUser?.name || "" } : t))]); setOpening(false); showToast?.("Boshlang'ich qoldiq saqlandi — Pul hisobi shu sanadan"); }} />}
      {counting && <CountModal line={counting} onClose={() => setCounting("")} onSaved={(r) => { setTransfersLocal(r.transfers); if (r.orders) onOrdersFromServer?.(r.orders); setCounting(""); showToast?.(r.record.diff ? `Saqlandi — farq ${signed(r.record.diff)} so'm «Hisobsiz farq» bo'lib yozildi` : "Saqlandi — kassa mos"); }} />}
      {form && <TransferForm isAdmin={isAdmin} kassa={k} onClose={() => setForm(false)} onSave={async (r) => { await save([{ ...r, id: uid(), createdBy: currentUser?.name || "", createdAt: new Date().toISOString() }, ...(transfers || [])]); setForm(false); showToast?.("O'tkazma saqlandi"); }} />}
      {del && <ConfirmDialog title="O'tkazmani o'chirish" message={`${money(del.amount)} — o'tkazma o'chiriladi, kassalar qayta hisoblanadi.`} confirmLabel="O'chirish" onConfirm={async () => { await save((transfers || []).map((t) => (t.id === del.id ? { ...t, deletedAt: new Date().toISOString(), deletedBy: currentUser?.name || "" } : t))); setDel(null); }} onCancel={() => setDel(null)} />}
    </div>
  );
}

function CountModal({ line, onClose, onSaved }) {
  const [d, setD] = useState(null);
  const [val, setVal] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetchCashDay(line).then(setD).catch((e) => setErr(e.message)); }, [line]);
  const [conf, setConf] = useState(null); // 174: fakti kutilayotgan naqd to'lovlar — «kassada bor» belgisi
  useEffect(() => { if (d && !conf) setConf(new Set((d.pending || []).map((p) => p.paymentId))); }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = val === "" ? null : Number(String(val).replace(/\D/g, "")) || 0;
  const pendIn = d && conf ? (d.pending || []).filter((p) => conf.has(p.paymentId)).reduce((s, p) => s + p.amount, 0) : 0;
  const exp = d ? d.expected + pendIn : 0;
  const diff = d && n != null ? n - exp : 0;
  async function submit() {
    if (n == null) return setErr("Sanab chiqqan summani kiriting");
    setBusy(true); setErr("");
    try { onSaved(await saveCashCount(line, n, note.trim(), [...(conf || [])])); } catch (e) { setErr(e.message); setBusy(false); }
  }
  const row = (l, v, c) => <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "3px 0" }}><span style={{ color: THEME.muted }}>{l}</span><b style={{ color: c, fontVariantNumeric: "tabular-nums" }}>{v}</b></div>;
  return (
    <Modal title={`Naqdni sanash · ${LINE_META[line].name}`} onClose={onClose} width={420}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }} data-testid="count-modal">
        {!d ? <div style={{ color: err ? THEME.rose : THEME.muted, fontSize: 13 }}>{err || "Yuklanmoqda…"}</div> : <>
          <div style={{ background: THEME.chip, borderRadius: 12, padding: "8px 12px" }}>
            {row("Ertalab", fmt(d.open))}{row("+ Kirim", d.in ? "+" + fmt(d.in) : "0", d.in ? THEME.greenText : undefined)}{row("− Chiqim", d.out ? "−" + fmt(d.out) : "0", d.out ? THEME.rose : undefined)}
            {d.tr ? row("± O'tkazma", signed(d.tr)) : null}{d.diffs ? row("± Oldingi sanash farqi", signed(d.diffs)) : null}
            {pendIn ? row("+ Fakti kutilayotgan to'lovlar", "+" + fmt(pendIn), THEME.amber) : null}
            <div style={{ borderTop: `1px solid ${THEME.border}`, marginTop: 4, paddingTop: 4 }}>{row("= Kassada bo'lishi kerak", money(exp))}</div>
          </div>
          {(d.pending || []).length > 0 && (
            <div data-testid="count-pending" style={{ border: `1px solid ${THEME.border}`, borderRadius: 12, padding: "8px 12px" }}>
              <div style={{ fontSize: 12, color: THEME.muted, marginBottom: 4 }}>CRM'ga yozilgan naqd to'lovlar — pul kassada bo'lsa belgilang (fakt deb tasdiqlanadi):</div>
              {d.pending.map((p) => (
                <label key={p.paymentId} data-pend={p.paymentId} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, padding: "3px 0", cursor: "pointer" }}>
                  <input type="checkbox" checked={!!conf?.has(p.paymentId)} onChange={() => setConf((c) => { const x = new Set(c); x.has(p.paymentId) ? x.delete(p.paymentId) : x.add(p.paymentId); return x; })} />
                  <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.orderNumber} · {p.customer} <span style={{ color: THEME.muted }}>· {p.date.slice(8)}.{p.date.slice(5, 7)} · {p.who}</span></span>
                  <b style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(p.amount)}</b>
                </label>
              ))}
            </div>
          )}
          <Field label="Sanab chiqqan summa"><input autoFocus value={val} onChange={(e) => { const x = e.target.value.replace(/\D/g, ""); setVal(x ? fmt(Number(x)) : ""); }} inputMode="numeric" placeholder={fmt(exp)} style={{ ...getInputStyle(), fontSize: 18, fontWeight: 700, textAlign: "right" }} data-testid="count-amount" /></Field>
          {n != null && <div data-testid="count-diff" data-ok={diff === 0 ? "1" : "0"} style={{ borderRadius: 10, padding: "8px 12px", fontSize: 13, background: diff === 0 ? THEME.greenBg : THEME.amberBg || THEME.chip, color: diff === 0 ? THEME.greenText : THEME.amber || THEME.text }}>
            {diff === 0 ? "✓ Mos — ilova bilan bir xil" : `Farq ${signed(diff)} so'm — «Hisobsiz farq» bo'lib yoziladi`}
          </div>}
          {n != null && diff !== 0 && <Field label="Sabab (ixtiyoriy)"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="masalan: taksiga berildi" style={getInputStyle()} data-testid="count-note" /></Field>}
          <div style={{ fontSize: 12, color: THEME.muted, display: "flex", gap: 6, alignItems: "flex-start" }}><Send size={13} style={{ flexShrink: 0, marginTop: 1 }} /> Har kuni kechqurun UVIX boti ham sanashni so'raydi — javobni botning o'zida yozsa bo'ladi.</div>
        </>}
        {err && d && <div style={{ color: THEME.rose, fontSize: 12.5 }}>{err}</div>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
          <Button onClick={submit} disabled={!d || busy} data-testid="count-save">{busy ? "…" : "Saqlash"}</Button>
        </div>
      </div>
    </Modal>
  );
}

// 174: Boshlang'ich qoldiq — kassani sanab, har hamyonga bitta summa. Pul hisobi shu sanadan boshlanadi.
function OpeningModal({ lines, start, active, onClose, onSave }) {
  const SH = { UVIXPRINT: "UVIX", UVONYX: "ONYX" };
  const keys = [...lines.map((l) => [`naqd:${l}`, `Naqd ${SH[l]}`, Wallet]), ...lines.map((l) => [`bank:${l}`, `Bank ${SH[l]}`, Landmark])];
  const prev = Object.fromEntries((active || []).filter((r) => r.kind === "opening" && r.date === start).map((r) => [`${r.to.type}:${r.to.line}`, r.amount]));
  const [date, setDate] = useState(start || todayStr());
  const [vals, setVals] = useState(() => Object.fromEntries(keys.map(([k]) => [k, prev[k] != null ? fmt(prev[k]) : ""])));
  const [busy, setBusy] = useState(false);
  const num = (v) => Number(String(v || "").replace(/\D/g, "")) || 0;
  return (
    <Modal title="Boshlang'ich qoldiq" onClose={onClose} width={440}>
      <div data-testid="opening-modal" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontSize: 12.5, color: THEME.muted, lineHeight: 1.55 }}>Kassani sanab, har hamyonga bitta summa. Pul hisobi shu sanadan boshlanadi; undan oldingi CRM to'lovlari kassaga ta'sir qilmaydi.</div>
        <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13.5 }}><span style={{ flex: 1 }}>Sana</span><input type="date" value={date} max={todayStr()} onChange={(e) => e.target.value && setDate(e.target.value)} style={{ ...getInputStyle(), width: "auto" }} data-testid="opening-date" /></label>
        {keys.map(([k, l, I]) => (
          <label key={k} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13.5 }}>
            <I size={15} color={THEME.muted} /><span style={{ flex: 1 }}>{l}</span>
            <input value={vals[k]} onChange={(e) => { const x = e.target.value.replace(/\D/g, ""); setVals({ ...vals, [k]: x ? fmt(Number(x)) : "" }); }} inputMode="numeric" placeholder="0" data-open={k}
              style={{ ...getInputStyle(), width: 150, textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }} />
          </label>
        ))}
        <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13.5 }}><CreditCard size={15} color={THEME.muted} /><span style={{ flex: 1 }}>Kartalar</span><span style={{ fontSize: 11.5, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: THEME.blueBg, color: THEME.blueText }}>CardXabar qoldig'idan o'zi</span></div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 6 }}>
          <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
          <Button disabled={busy} data-testid="opening-save" onClick={async () => { setBusy(true); try { await onSave(date, Object.fromEntries(keys.map(([k]) => [k, num(vals[k])]))); } finally { setBusy(false); } }}>Saqlash — hisobni boshlash</Button>
        </div>
      </div>
    </Modal>
  );
}

function TransferForm({ kassa, isAdmin, onClose, onSave }) {
  const [from, setFrom] = useState({ line: "UVIXPRINT", type: "naqd" });
  const [to, setTo] = useState({ line: "UVONYX", type: "naqd" });
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayStr());
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const late = useLateEntry(isAdmin, setErr);
  const n = Number(String(amount).replace(/\D/g, "")) || 0;
  const pick = (v, set, testid) => (
    <div style={{ display: "flex", gap: 6 }} data-testid={testid}>
      <select value={v.line} onChange={(e) => set({ ...v, line: e.target.value })} style={getInputStyle()} data-part="line">{LINES.map((l) => <option key={l} value={l}>{LINE_META[l].name}</option>)}</select>
      <select value={v.type} onChange={(e) => set({ ...v, type: e.target.value })} style={getInputStyle()} data-part="type">{PAY_TYPES.map((t) => <option key={t} value={t}>{PAY_LABEL[t]}</option>)}</select>
    </div>
  );
  function submit() {
    if (from.line === to.line && from.type === to.type) return setErr("Qayerdan va qayerga bir xil kassa");
    if (n <= 0) return setErr("Summani kiriting");
    late.ask(date, (d) => onSave({ date: d, from, to, amount: n, note: note.trim() }));
  }
  if (late.modal) return late.modal;
  return (
    <Modal title="Ichki o'tkazma" onClose={onClose} width={460}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Field label={`Qayerdan (qoldiq: ${money(kassa[from.line][from.type].bal)})`}>{pick(from, setFrom, "tr-from")}</Field>
        <Field label="Qayerga">{pick(to, setTo, "tr-to")}</Field>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Field label="Summa"><input value={amount} onChange={(e) => { const d = e.target.value.replace(/\D/g, ""); setAmount(d ? fmt(Number(d)) : ""); }} inputMode="numeric" placeholder="0" style={getInputStyle()} data-testid="tr-amount" /></Field>
          <Field label="Sana"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={getInputStyle()} /></Field>
        </div>
        <Field label="Izoh"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Masalan: ijara uchun UVONYX ulushi" style={getInputStyle()} /></Field>
        <div style={{ fontSize: 12, color: THEME.muted }}>Bir yo'nalishdan ikkinchisiga yoki bir kassadan boshqasiga (masalan naqd → bank). Foyda hisobiga ta'sir qilmaydi.</div>
        {err && <div style={{ color: THEME.rose, fontSize: 12.5 }}>{err}</div>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
          <Button onClick={submit} data-testid="tr-save">Saqlash</Button>
        </div>
      </div>
    </Modal>
  );
}
