// AnalysisView.jsx — 171: «Pul» → Kirimlar / Rasxodlar tahlili (eskiz 171).
// Ro'yxat yoki «Vizual» (VizView.jsx: kalendar, rasmlar, halqa); kunni bossangiz shu kun yozuvlari.
// 217: tepa ikki qatorda — oy | Ro'yxat/Vizual | ⋯ (Excel); korxona | qidiruv | Filtr (kategoriya/manba, hamyon). Ochiq pullar — alohida sariq qator.
// O'ngda: kategoriya/manba bo'yicha (o'tgan oy bilan %), korxona jami, Top mijozlar. Excel — joriy filtr bilan.
// Yangi rasxod bu yerda yozilmaydi — faqat hamyonda.
import { Fragment, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, MessageCircle, CalendarDays, ChevronLeft, ChevronRight, Download, Link2, List, ListFilter, MoreHorizontal, Pencil, RotateCcw, Search, Trash2, X } from "lucide-react";
import { Button, Card, Modal, getInputStyle, useIsMobile } from "../../components/ui.jsx";
import { LINE_META, lineOfOrder, txLine } from "../../lib/lines.js";
import { activePayments } from "../../lib/finance.js";
import { PAY_LABEL } from "../../lib/kassa.js";
import { fmt, localDateStr, todayStr } from "../../lib/format.js";
import { exportSheets } from "../../lib/excel.js";
import { KORXONA } from "./QuickExpense.jsx";
import { LineTag } from "../../components/LineSwitcher.jsx";
import { RowActions } from "./RowActions.jsx";
import { PaySuggest } from "./PaySuggest.jsx";
import { WageBox, WageWarn } from "./Wages.jsx";
import { WAGE_CAT, isWage, wageGroups } from "../../lib/wages.js";
import { THEME } from "../../theme.js";
import { openMarks, isOpenCard } from "../../lib/openMarks.js";
import { splitRest } from "../../lib/cardSplit.js";
import { VizView } from "./VizView.jsx";
import { withAccounts } from "../../lib/incomeAcc.js";
import { fetchCollect } from "../../storage.js";

const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const SHORT = { UVIXPRINT: "UVIX", UVONYX: "ONYX", common: "Umumiy" };
const PAY = (v) => (v === "perechisleniye" ? "bank" : PAY_LABEL[v] ? v : "naqd");
const addMonth = (m, d) => { const [y, mo] = m.split("-").map(Number); const x = new Date(y, mo - 1 + d, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`; };
const UNCAT = "Kategoriyasiz";
export const UNLINKED = "Bog'lanmagan";
const isUncat = (r) => !r.cat || r.cat === UNCAT;
const short = (n) => { const a = Math.abs(n); return a >= 1e6 ? `${(n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(".0", "")} mln` : a >= 1e3 ? `${Math.round(n / 1e3)} ming` : fmt(n); };

// Kirim / rasxod yozuvlarini bitta ko'rinishga keltiramiz
export function pulRows(mode, { orders = [], transactions = [], transfers = [], cardItems = [], cardsCfg = {} }) {
  const lineById = new Map(orders.map((o) => [o.id, lineOfOrder(o)]));
  if (mode === "out") {
    return transactions.filter((t) => t && !t.deletedAt && (t.type || "chiqim") === "chiqim").map((t) => {
      const k = txLine(t, lineById);
      const wl = ["UVIXPRINT", "UVONYX"].includes(t.paidFrom) ? t.paidFrom : k === "common" ? "UVIXPRINT" : k;
      return { id: t.id, kind: "tx", pay: PAY(t.paymentType), date: t.date, amount: Number(t.amount) || 0, title: t.note || t.subcategory || t.category || "—", cat: t.category || "", sub: t.subcategory || "", korxona: k, wallet: `${PAY_LABEL[PAY(t.paymentType)]} ${SHORT[wl]}`, who: t.createdBy || "", src: t };
    });
  }
  const out = [];
  // Taqsimlangan karta kirimi: ulushlari ro'yxatda bitta sarlavha ostida turadi (summa ikki marta sanalmaydi — sarlavha qator emas)
  const splitBy = new Map(cardItems.filter((t) => t?.split?.length > 1 || splitRest(t)).flatMap((t) => t.split.map((s) => [s.paymentId, t])));
  for (const o of orders) {
    if (!o || o.deletedAt) continue;
    const l = lineOfOrder(o);
    // 174: kirim — faqat fakt (karta xabari / sanalgan naqd / bank / rahbar tasdig'i); fakti yo'qlari — «Sverka»da
    for (const p of activePayments(o).filter((x) => x.fact)) out.push({ ...(splitBy.has(p.id) ? { split: splitBy.get(p.id) } : {}), id: `p:${p.id}`, kind: "pay", pay: PAY(p.paymentType), chatId: p.chatId || null, orderId: o.id, paymentId: p.id, date: p.date, amount: Number(p.amount) || 0, title: `${o.orderNumber || ""} · ${o.customer || ""}`.trim(), cat: "Buyurtma to'lovi", customer: o.customer || "", korxona: l, wallet: `${PAY_LABEL[PAY(p.paymentType)]} ${SHORT[l]}`, who: p.createdBy || "" });
  }
  for (const r of transfers) {
    if (!r || r.deletedAt || r.kind !== "income") continue;
    out.push({ id: `i:${r.id}`, kind: "income", pay: PAY(r.to?.type), src: r, cashBind: PAY(r.to?.type) === "naqd", date: r.date, amount: Number(r.amount) || 0, title: r.note || "Boshqa kirim", cat: "Boshqa kirim", korxona: r.to?.line || "UVIXPRINT", wallet: `${PAY_LABEL[PAY(r.to?.type)]} ${SHORT[r.to?.line] || ""}`, who: r.createdBy || "" });
  }
  for (const t of cardItems) {
    const rest = splitRest(t);
    if (!t || t.dir !== "in" || t.personal || ((t.orderId || t.txId) && !rest)) continue;
    if (t.card && cardsCfg[t.card]?.hidden) continue;
    const cfg = cardsCfg[t.card] || {};
    out.push({ id: `c:${t.id}`, kind: "card", pay: "karta", date: localDateStr(new Date(t.at)), amount: rest || Number(t.amount) || 0, title: rest ? "Qolgani — hali bog'lanmagan" : t.merchant || t.kind || "Karta kirimi", ...(rest ? { split: t } : {}), cat: UNLINKED, korxona: cfg.line || "UVIXPRINT", wallet: cfg.name || `Karta ••${t.card || ""}`, who: "CardXabar", card: t });
  }
  return out;
}

export function AnalysisView({ mode, orders, transactions, transfers, cardItems, cardsCfg, categories = {}, currentUser, onUpdateTxs, onLinkCard, onBindChat = null, bindCount = 0, employees = null, removed = [], incomeApi = null, rowApi = null, openCards = null, leads = [], customerProfiles = [], bindOpen = false, onPayme = null }) {
  const [more, setMore] = useState(null); // 198: «Boshqa kirim» ⋯ menyusi
  // Menyular ro'yxat kartasi (overflow: hidden) ichida qirqilmasin — ekranga nisbatan (fixed), pastda joy bo'lmasa tepaga ochiladi
  const [anchor, setAnchor] = useState(null);
  const place = (el) => { const b = el.getBoundingClientRect(); const up = window.innerHeight - b.bottom < 240; setAnchor({ right: Math.max(8, window.innerWidth - b.right), ...(up ? { bottom: window.innerHeight - b.top + 4 } : { top: b.bottom + 4 }) }); };
  useEffect(() => {
    if (!more) return undefined;
    const close = () => { setMore(null); };
    const down = (e) => { if (!e.target.closest?.("[data-an-menu], [data-an-menu-btn]")) close(); };
    window.addEventListener("scroll", close, true); window.addEventListener("resize", close); document.addEventListener("mousedown", down);
    return () => { window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); document.removeEventListener("mousedown", down); };
  }, [more]);
  const [editInc, setEditInc] = useState(null);
  const [delInc, setDelInc] = useState(null);
  const [showRem, setShowRem] = useState(false); // 193: naqd kirim — «Bitta buyurtmaga» / «Taqsimlash»
  const isMobile = useIsMobile();
  const wide = !useIsMobile(1099);
  const isIn = mode === "in";
  const [month, setMonth] = useState(() => todayStr().slice(0, 7));
  const [view, setViewRaw] = useState(() => { try { return localStorage.getItem("uvix:pulAnView") || "list"; } catch { return "list"; } });
  const setView = (v) => { setViewRaw(v); try { localStorage.setItem("uvix:pulAnView", v); } catch { /* */ } };
  const [day, setDay] = useState("");
  const [pop, setPop] = useState(""); // 217: "more" (⋯) | "filter"
  useEffect(() => {
    if (!pop) return undefined;
    const down = (e) => { if (!e.target.closest?.("[data-an-pop]")) setPop(""); };
    const key = (e) => { if (e.key === "Escape") setPop(""); };
    document.addEventListener("mousedown", down); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [pop]);
  const [fK, setFK] = useState("all");
  const [fCat, setFCat] = useState("");
  const [fW, setFW] = useState("");
  const [flag, setFlag] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(() => new Set());
  const [xl, setXl] = useState(false);
  const [linkPick, setLinkPick] = useState(false);

  const all = useMemo(() => pulRows(mode, { orders, transactions, transfers: transfers || [], cardItems: cardItems || [], cardsCfg: cardsCfg || {} }), [mode, orders, transactions, transfers, cardItems, cardsCfg]);
  const prevM = addMonth(month, -1);
  const inMonth = useMemo(() => all.filter((r) => String(r.date).startsWith(month)), [all, month]);
  const inPrev = useMemo(() => all.filter((r) => String(r.date).startsWith(prevM)), [all, prevM]);
  const ql = q.trim().toLowerCase();
  const qn = /^[\d\s.,]+$/.test(ql) ? ql.replace(/\D/g, "") : ""; // summa bo'yicha ham qidiriladi
  // 217: ochiq pullar — kirimda bog'lanmagan (naqd «Boshqa kirim» + karta), rasxodda yozilmagan karta chiqimi. Oylik va jami son bitta qoidada
  const [onlyOpen, setOnlyOpen] = useState(false);
  const oCards = openCards || cardItems || [];
  const inK = (k) => fK === "all" || k === fK;
  const openAll = isIn ? all.filter((r) => (r.kind === "card" || (r.kind === "income" && r.cashBind)) && inK(r.korxona))
    : oCards.filter((t) => t.dir === "out" && isOpenCard(t) && !(t.card && cardsCfg?.[t.card]?.hidden) && inK(cardsCfg?.[t.card]?.line || "UVIXPRINT")).map((t) => ({ id: t.id, date: localDateStr(new Date(t.at)), amount: Number(t.amount) || 0, card: t }));
  const openMonth = openAll.filter((r) => String(r.date).startsWith(month));
  const openIds = new Set(openMonth.map((r) => r.id));
  const viz = view === "cal";
  const only = !viz && onlyOpen && openMonth.length > 0; // «Vizual»da bog'lanmaganlari o'z joyida turadi
  const flagN = isIn ? 0 : inMonth.filter(isUncat).length;
  const uncatOn = flag && flagN > 0;
  // Oylik, avans, bonus: kimga berilgani (faqat rahbar). who — xodim id, "?" — belgilanmaganlari
  const [who0, setWho0] = useState("");
  const wages = useMemo(() => (!isIn && employees ? wageGroups(inMonth.filter((r) => fK === "all" || r.korxona === fK), employees) : null), [isIn, employees, inMonth, fK]);
  const who = wages && (who0 === "?" ? wages.none.length > 0 : wages.list.some((g) => g.id === who0)) ? who0 : "";
  const mine = (r) => !who || (isWage(r.src) && (who === "?" ? !r.src.employeeId : r.src.employeeId === who));
  const whoL = who === "?" ? "Xodimi belgilanmagan" : who ? wages.list.find((g) => g.id === who).name : "";
  const setWho = (v) => { setWho0(v); setDay(""); if (v && fCat && fCat !== WAGE_CAT) setFCat(""); };
  const base = inMonth.filter((r) => mine(r) && inK(r.korxona) && (!fCat || (r.cat || UNCAT) === fCat) && (!fW || r.wallet === fW) && (!uncatOn || isUncat(r)) && (!only || !isIn || openIds.has(r.id)) && (!ql || `${r.title} ${r.cat} ${r.sub || ""} ${r.who}`.toLowerCase().includes(ql) || (!!qn && String(Math.round(r.amount)).includes(qn))));
  const remRows = useMemo(() => (isIn && incomeApi ? (removed || []).filter((r) => String(r.date).startsWith(month)).map((r) => ({ id: `x:${r.id}`, kind: "removed", src: r, date: r.date, amount: Number(r.amount) || 0, title: r.note || "Boshqa kirim", cat: "O'chirilgan", korxona: r.to?.line || "UVIXPRINT", wallet: `${PAY_LABEL[PAY(r.to?.type)]} ${SHORT[r.to?.line] || ""}`, who: r.removed?.by || "" })) : []), [isIn, incomeApi, removed, month]);
  const remOn = showRem && remRows.length > 0;
  const shown = remOn ? remRows : (day ? base.filter((r) => r.date === day) : base).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.split?.id || "").localeCompare(String(a.split?.id || "")));
  const total = shown.reduce((s, r) => s + r.amount, 0);
  const cats = [...new Set(inMonth.map((r) => r.cat || UNCAT))].sort();
  const wallets = [...new Set(inMonth.map((r) => r.wallet))].sort();

  // 215: kalendar belgilari — kirimda ↙N bog'lanmagan (naqd «Boshqa kirim» + karta), rasxodda ↗N rasxodga yozilmagan karta chiqimi
  const oDir = isIn ? "in" : "out";
  const aMarks = useMemo(() => openMarks({ transfers, cardItems: oCards, cardsCfg: cardsCfg || {}, dirs: [oDir], cash: isIn }), [transfers, oCards, cardsCfg, oDir, isIn]);
  const dayOpenOut = !isIn && (day || only) ? openMonth.filter((r) => !day || r.date === day).sort((a, b) => String(b.card.at).localeCompare(String(a.card.at))).map((r) => r.card) : [];
  const [y, mo] = month.split("-").map(Number);

  // ---- «Vizual» ----
  const [pay, setPay] = useState(""), [acc, setAcc] = useState(""), [holds, setHolds] = useState({}), [xlBusy, setXlBusy] = useState("");
  const admin = isIn && !!onBindChat;
  // Buyurtmasiz, faqat mijozga bog'langan pullar (server faqat rahbarga beradi); bog'lash oynasi yopilganda yangilanadi
  useEffect(() => { if (admin && viz && !bindOpen) fetchCollect().then((d) => setHolds(d.holds || {})).catch(() => {}); }, [admin, viz, bindOpen]);
  const hit = (r) => inK(r.korxona) && (!fW || r.wallet === fW) && (!ql || `${r.title} ${r.cat} ${r.sub || ""} ${r.who}`.toLowerCase().includes(ql) || (qn && String(Math.round(r.amount)).includes(qn)));
  const vRows = useMemo(() => { if (!viz) return []; const l = inMonth.filter((r) => hit(r) && (!isIn || !fCat || r.cat === fCat)); return isIn ? withAccounts(l, { orders, leads, profiles: customerProfiles, holds }) : l; }, [viz, inMonth, fK, fW, fCat, ql, orders, leads, customerProfiles, holds]); // eslint-disable-line react-hooks/exhaustive-deps
  // O'tgan oy bilan: oy tugamagan bo'lsa — faqat shu kungacha
  const nowM = month === todayStr().slice(0, 7), cut = `${prevM}-${todayStr().slice(8)}`, prevT = viz && !fW && !ql && !(isIn && fCat) ? inPrev.filter((r) => inK(r.korxona) && (!nowM || r.date <= cut)).reduce((a, r) => a + r.amount, 0) : 0;
  const bindOf = (r) => { // bog'lanmagan kirim → CRM'dagi mavjud bog'lash oynasi
    if (!onBindChat) return null;
    if (r.kind === "card") return { label: "Akkauntga bog'lash", fn: () => onBindChat(r.card) };
    if (r.kind === "income") return r.cashBind ? { label: "Akkauntga bog'lash", fn: () => onBindChat({ id: `cash:${r.src.id}`, at: r.src.createdAt && localDateStr(new Date(r.src.createdAt)) === r.date ? r.src.createdAt : `${r.date}T12:00:00` }) } : null;
    const x = r.kind === "pay" ? rowApi?.payBind?.(r.orderId, r.paymentId) : null;
    return x ? { label: "Akkauntga bog'lash", fn: x } : r.orderId && rowApi?.openOrder ? { label: "Buyurtmani ochish", open: true, fn: () => rowApi.openOrder(r.orderId) } : null;
  };
  const xMeta = [fK !== "all" ? SHORT[fK] : "", fCat, whoL, fW, day ? `${Number(day.slice(8))}-${MONTHS[mo - 1].toLowerCase()}` : "", viz && pay ? PAY_LABEL[pay] : "", q.trim() ? `qidiruv: ${q.trim()}` : ""].filter(Boolean);
  async function pictureExcel() { // ekrandagi rasxodlar — jami bir xil chiqadi
    const cat = vRows.some((r) => (r.cat || UNCAT) === fCat) ? fCat : "";
    const rows = viz ? vRows.filter((r) => (!pay || r.pay === pay) && (!cat || (r.cat || UNCAT) === cat) && mine(r) && (!day || r.date === day)) : shown; if (!rows.length || xlBusy) return;
    setXlBusy("pic"); const by = (k) => fmt(rows.filter((r) => r.pay === k).reduce((a, r) => a + r.amount, 0));
    try { await (await import("../../lib/pulExcel.js")).exportPulBook(rows, { title: `Rasxodlar, ${MONTHS[mo - 1].toLowerCase()} ${y}`, sub: `Naqd ${by("naqd")}, karta ${by("karta")}, bank ${by("bank")} so'm${xMeta.length ? `. Tanlov: ${xMeta.join(", ")}` : ""}`, file: `rasxod-hisobot-${MONTHS[mo - 1].toLowerCase()}-${y}.xlsx` }); setXlBusy(""); }
    catch (e) { console.error(e); setXlBusy("err"); setTimeout(() => setXlBusy(""), 5000); }
  }

  // O'ng panel
  const sumBy = (rows, key) => rows.reduce((m, r) => { const k = key(r); m[k] = (m[k] || 0) + r.amount; return m; }, {});
  const filt = (rows) => rows.filter((r) => fK === "all" || r.korxona === fK);
  const catNow = sumBy(filt(inMonth), (r) => r.cat || UNCAT), catPrev = sumBy(filt(inPrev), (r) => r.cat || UNCAT);
  const catList = Object.entries(catNow).sort((a, b) => b[1] - a[1]);
  const catTot = catList.reduce((s, [, v]) => s + v, 0) || 1;
  const korx = sumBy(inMonth, (r) => r.korxona);
  const topCust = isIn ? Object.entries(sumBy(filt(inMonth).filter((r) => r.customer), (r) => r.customer)).sort((a, b) => b[1] - a[1]).slice(0, 6) : [];

  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const selRows = shown.filter((r) => sel.has(r.id));
  const editable = isIn ? selRows.filter((r) => r.kind === "card" && !r.split) : selRows.filter((r) => r.kind === "tx");
  function bulkSet(patch) {
    const list = editable.map((r) => ({ ...r.src, ...patch(r.src), editedBy: currentUser?.name || "", editedAt: new Date().toISOString() }));
    if (list.length) onUpdateTxs(list);
    setSel(new Set());
  }

  async function doExport(opts) {
    const label = isIn ? "Kirimlar" : "Rasxodlar";
    const rows = shown.map((r) => ({ Sana: r.date, Izoh: r.title, [isIn ? "Manba" : "Kategoriya"]: r.cat || UNCAT, ...(isIn ? {} : { "Ichki tur": r.sub || "" }), Korxona: SHORT[r.korxona] || r.korxona, Hamyon: r.wallet, Kim: r.who, "Summa (so'm)": r.amount }));
    const grp = (key, name) => Object.entries(sumBy(shown, key)).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ [name]: k, "Summa (so'm)": v, "Ulush %": Math.round((v / (total || 1)) * 1000) / 10 }));
    const sheets = [{ name: "Ro'yxat", rows }];
    if (opts.cat) sheets.push({ name: isIn ? "Manbalar" : "Kategoriyalar", rows: grp((r) => r.cat || UNCAT, isIn ? "Manba" : "Kategoriya") });
    if (opts.korx) sheets.push({ name: "Korxona", rows: grp((r) => SHORT[r.korxona] || r.korxona, "Korxona") });
    if (isIn && opts.cust) sheets.push({ name: "Mijozlar", rows: grp((r) => r.customer || "—", "Mijoz") });
    if (opts.days) sheets.push({ name: "Kunlar", rows: Object.entries(sumBy(shown, (r) => r.date)).sort((a, b) => a[0].localeCompare(b[0])).map(([d, v]) => ({ Sana: d, "Summa (so'm)": v })) });
    await exportSheets(sheets, `${label.toLowerCase()}-${MONTHS[mo - 1].toLowerCase()}-${y}`, { title: `${label} · ${MONTHS[mo - 1]} ${y}`, user: currentUser?.name, meta: [fK !== "all" ? `Korxona: ${SHORT[fK]}` : "", fCat ? `${isIn ? "Manba" : "Kategoriya"}: ${fCat}` : "", whoL ? `Xodim: ${whoL}` : "", fW ? `Hamyon: ${fW}` : "", day ? `Kun: ${day}` : ""].filter(Boolean) });
    setXl(false);
  }

  const chip = (on, onClick, children, extra = {}) => (
    <button type="button" onClick={onClick} aria-pressed={on} {...extra}
      style={{ padding: "6px 11px", borderRadius: 999, border: `1px solid ${on ? THEME.text : THEME.border}`, background: on ? THEME.text : THEME.card, color: on ? THEME.card : THEME.text, fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 5 }}>{children}</button>
  );
  const fN = (fCat ? 1 : 0) + (fW ? 1 : 0);
  const segBox = { display: "inline-flex", background: THEME.chip, borderRadius: 10, padding: 3 };
  const popBox = { position: "absolute", right: 0, top: 44, zIndex: 40, background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 12, boxShadow: "0 16px 36px rgba(0,0,0,.28)" };
  const popSel = { ...getInputStyle(), display: "block", width: "100%", height: 40, marginTop: 4, fontSize: 13, padding: "0 8px" };
  const openBtn = { height: 38, borderRadius: 10, padding: "0 14px", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap", ...(isMobile ? { flex: "1 1 auto" } : {}) };
  const seg = (on, onClick, children, { grow, ...extra } = {}) => (
    <button type="button" onClick={onClick} aria-pressed={on} {...extra}
      style={{ ...(grow ? { flex: "1 1 auto", justifyContent: "center" } : {}), minHeight: 32, whiteSpace: "nowrap", border: 0, borderRadius: 8, padding: isMobile ? "6px 9px" : "6px 11px", display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", background: on ? THEME.card : "transparent", color: on ? THEME.text : THEME.muted, boxShadow: on ? THEME.shadowSm : "none" }}>{children}</button>
  );
  const sel2 = { ...getInputStyle(), width: "auto", height: 34, fontSize: 13, padding: "0 8px" };
  const amtColor = isIn ? THEME.greenText : THEME.rose;
  const sign = isIn ? "+" : "−";

  const side = (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
      <Card data-testid="an-cats" style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "11px 14px", borderBottom: `1px solid ${THEME.border}`, display: "flex", alignItems: "baseline", gap: 6 }}>
          <b style={{ fontSize: 14 }}>{isIn ? "Manbalar" : "Kategoriyalar"}</b><span style={{ fontSize: 12, color: THEME.muted }}>· {MONTHS[mo - 1].toLowerCase()} · o'tgan oy bilan</span>
        </div>
        {catList.length === 0 && <div style={{ padding: 14, fontSize: 13, color: THEME.muted }}>Bu oyda yozuv yo'q</div>}
        {catList.slice(0, 10).map(([c, v]) => {
          const p = catPrev[c] || 0, d = p ? Math.round(((v - p) / p) * 100) : null;
          const up = d != null && d > 0;
          return (
            <button key={c} type="button" data-an-cat={c} onClick={() => setFCat(fCat === c ? "" : c)}
              style={{ width: "100%", textAlign: "left", border: 0, borderTop: `1px solid ${THEME.border}`, background: fCat === c ? THEME.blueBg : "transparent", padding: "9px 14px", cursor: "pointer", fontFamily: "inherit", color: THEME.text, display: "flex", flexDirection: "column", gap: 5 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: c === UNCAT || c === UNLINKED ? THEME.amber : THEME.text }}>{c}</span>
                <b style={{ fontVariantNumeric: "tabular-nums" }}>{short(v)}</b>
                <span style={{ width: 48, textAlign: "right", fontSize: 11.5, fontWeight: 700, color: d == null ? THEME.muted : (up === !isIn ? THEME.rose : THEME.greenText) }}>{d == null ? "yangi" : `${d > 0 ? "+" : ""}${d}%`}</span>
              </span>
              <span style={{ height: 5, borderRadius: 4, background: THEME.chip, overflow: "hidden" }}><i style={{ display: "block", height: "100%", width: `${Math.max(2, (v / catTot) * 100)}%`, background: amtColor, opacity: 0.75 }} /></span>
            </button>
          );
        })}
      </Card>
      <Card data-testid="an-korxona" style={{ padding: "11px 14px", display: "flex", flexDirection: "column", gap: 6 }}>
        <b style={{ fontSize: 14 }}>Korxona</b>
        {KORXONA.filter(([k]) => korx[k] || k !== "common" || !isIn).map(([k, l]) => (
          <div key={k} data-korx={k} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: LINE_META[k]?.color || THEME.muted }} /><span style={{ flex: 1 }}>{l}</span>
            <b style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(korx[k] || 0)}</b>
          </div>
        ))}
      </Card>
      {isIn && topCust.length > 0 && (
        <Card data-testid="an-customers" style={{ padding: "11px 14px", display: "flex", flexDirection: "column", gap: 6 }}>
          <b style={{ fontSize: 14 }}>Top mijozlar</b>
          {topCust.map(([c, v], i) => <div key={c} style={{ display: "flex", gap: 8, fontSize: 13 }}><span style={{ color: THEME.muted, width: 14 }}>{i + 1}</span><span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c}</span><b style={{ fontVariantNumeric: "tabular-nums" }}>{short(v)}</b></div>)}
        </Card>
      )}
    </div>
  );

  return (
    <div data-testid={`an-${mode}`} style={wide && !viz ? { display: "grid", gridTemplateColumns: "minmax(0, 1.55fr) minmax(300px, 1fr)", gap: 16, alignItems: "start" } : { display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button type="button" onClick={() => { setMonth(addMonth(month, -1)); setDay(""); }} aria-label="Oldingi oy" data-testid="an-prev" style={navBtn()}><ChevronLeft size={16} /></button>
          <b data-testid="an-month" style={{ fontSize: 15.5, minWidth: 118, textAlign: "center" }}>{MONTHS[mo - 1]} {y}</b>
          <button type="button" onClick={() => { setMonth(addMonth(month, 1)); setDay(""); }} aria-label="Keyingi oy" data-testid="an-next" style={navBtn()}><ChevronRight size={16} /></button>
          <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
            <div role="tablist" aria-label="Ko'rinish" data-testid="an-view" style={segBox}>
              {seg(view === "list", () => setView("list"), <><List size={14} />{!isMobile && " Ro'yxat"}</>, { "data-v": "list", role: "tab", "aria-label": "Ro'yxat" })}
              {seg(view === "cal", () => setView("cal"), <><CalendarDays size={14} />{!isMobile && " Vizual"}</>, { "data-v": "cal", role: "tab", "aria-label": "Vizual" })}
            </div>
            <span data-an-pop="" style={{ position: "relative" }}>
              <button type="button" onClick={() => setPop(pop === "more" ? "" : "more")} aria-label="Yana" aria-expanded={pop === "more"} data-testid="an-more" style={{ ...navBtn(), width: 38, height: 38, borderRadius: 10 }}><MoreHorizontal size={16} /></button>
              {pop === "more" && <div style={{ ...popBox, width: 220, padding: 5 }}>
                <button type="button" onClick={() => { setPop(""); setXl(true); }} data-testid="an-excel" style={{ width: "100%", minHeight: 40, border: 0, background: "none", color: THEME.text, borderRadius: 8, padding: "0 10px", display: "flex", alignItems: "center", gap: 8, fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}><Download size={15} /> Excel yuklash</button>
                {!isIn && <button type="button" onClick={() => { setPop(""); pictureExcel(); }} data-testid="an-excel-pic" style={{ width: "100%", minHeight: 40, border: 0, background: "none", color: THEME.text, borderRadius: 8, padding: "0 10px", display: "flex", alignItems: "center", gap: 8, fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}><Download size={15} /> Rasmli Excel hisobot</button>}
                {isIn && incomeApi?.accounts && <button type="button" onClick={() => { setPop(""); incomeApi.accounts(month); }} data-testid="an-excel-acc" style={{ width: "100%", minHeight: 40, border: 0, background: "none", color: THEME.text, borderRadius: 8, padding: "0 10px", display: "flex", alignItems: "center", gap: 8, fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}><Download size={15} /> Akkauntlar va PRN</button>}
              </div>}
            </span>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }} data-testid="an-filters">
          <div role="group" aria-label="Korxona" style={{ ...segBox, ...(isMobile ? { flex: "1 1 auto" } : {}) }}>
            {[["all", "Hammasi"], ...KORXONA.filter(([k]) => !isIn || k !== "common")].map(([k, l]) => seg(fK === k, () => setFK(k), l, { key: k, "data-fk": k, ...(isMobile ? { grow: true } : {}) }))}
          </div>
          <span style={{ position: "relative", flex: isMobile ? "1 1 100%" : "1 1 150px", order: isMobile ? 3 : 0, minWidth: 130 }}>
            <Search size={14} style={{ position: "absolute", left: 11, top: 12, color: THEME.muted }} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={isIn ? "Mijoz yoki summa" : "Izoh yoki summa"} aria-label="Qidirish" style={{ ...getInputStyle(), height: 38, paddingLeft: 32, fontSize: 13 }} />
          </span>
          <span data-an-pop="" style={{ position: "relative" }}>
            <button type="button" onClick={() => setPop(pop === "filter" ? "" : "filter")} aria-expanded={pop === "filter"} data-testid="an-filter-btn" style={{ height: 38, borderRadius: 10, border: `1px solid ${fN ? THEME.blue : THEME.border}`, background: THEME.card, color: fN ? THEME.blueText : THEME.text, padding: "0 13px", display: "inline-flex", alignItems: "center", gap: 7, fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}><ListFilter size={15} /> Filtr{fN ? ` · ${fN}` : ""}</button>
            {pop === "filter" && <div data-testid="an-filter-pop" style={{ ...popBox, width: 260, padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
              <label style={{ fontSize: 12, color: THEME.muted }}>{isIn ? "Manba" : "Kategoriya"}
                <select value={fCat} onChange={(e) => setFCat(e.target.value)} style={popSel} data-testid="an-fcat">
                  <option value="">{isIn ? "Barcha manbalar" : "Barcha kategoriyalar"}</option>{cats.map((c) => <option key={c} value={c}>{c}</option>)}
                </select></label>
              <label style={{ fontSize: 12, color: THEME.muted }}>Hamyon
                <select value={fW} onChange={(e) => setFW(e.target.value)} style={popSel} data-testid="an-fw">
                  <option value="">Barcha hamyonlar</option>{wallets.map((w) => <option key={w} value={w}>{w}</option>)}
                </select></label>
            </div>}
          </span>
        </div>

        {(fN > 0 || (flagN > 0 && !viz)) && <div data-testid="an-active" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: -4 }}>
          {flagN > 0 && !viz && chip(uncatOn, () => setFlag(!uncatOn), <><AlertTriangle size={13} /> {UNCAT} · {flagN}</>, { "data-testid": "an-flag" })}
          {whoL && !viz && chip(false, () => setWho0(""), <>{whoL} <X size={12} /></>, { "data-clear": "who", "aria-label": `${whoL}, filtrni olib tashlash` })}
          {fCat && chip(false, () => setFCat(""), <>{fCat} <X size={12} /></>, { "data-clear": "cat", "aria-label": `${fCat} — filtrni olib tashlash` })}
          {fW && chip(false, () => setFW(""), <>{fW} <X size={12} /></>, { "data-clear": "w", "aria-label": `${fW} — filtrni olib tashlash` })}
        </div>}

        {xlBusy && <div role="status" style={{ fontSize: 13, color: xlBusy === "err" ? THEME.rose : THEME.muted }}>{xlBusy === "err" ? "Excel tayyorlanmadi, qayta urinib ko'ring" : "Excel tayyorlanyapti…"}</div>}
        {onBindChat && openAll.length > 0 && !(viz && isIn) && <div data-testid="an-open" style={{ display: "flex", alignItems: "center", gap: "8px 10px", flexWrap: "wrap", border: `1px solid ${THEME.amber}66`, background: THEME.amberBg, borderRadius: 12, padding: "9px 10px 9px 14px" }}>
          <AlertTriangle size={16} color={THEME.amber} style={{ flexShrink: 0 }} />
          <span style={{ flex: isMobile ? "1 1 calc(100% - 40px)" : "1 1 180px", minWidth: 0 }}>
            <b data-testid="an-open-n" style={{ display: "block", fontSize: 13.5 }}>{openMonth.length ? `${openMonth.length} ta ${isIn ? "kirim bog'lanmagan" : "karta chiqimi yozilmagan"}` : `Bu oyda hammasi ${isIn ? "bog'langan" : "yozilgan"}`}</b>
            <span style={{ display: "block", fontSize: 12, color: THEME.muted }}>{openMonth.length ? `shu oyda · ${fmt(openMonth.reduce((a, r) => a + r.amount, 0))} so'm · jami ${openAll.length} ta` : `boshqa oylarda ${openAll.length} ta qolgan`}</span>
          </span>
          {openMonth.length > 0 && !viz && <button type="button" aria-pressed={only} onClick={() => setOnlyOpen(!only)} data-testid="an-only-open" style={{ ...openBtn, border: `1px solid ${only ? THEME.text : `${THEME.amber}66`}`, background: only ? THEME.text : "transparent", color: only ? THEME.card : THEME.text }}>{only ? "Hammasini ko'rsat" : "Faqat shular"}</button>}
          <button type="button" onClick={() => onBindChat(null)} data-testid="an-bind-chat" style={{ ...openBtn, border: 0, background: THEME.blue, color: THEME.isDark ? "#06121E" : "#fff", fontWeight: 700 }}>{isIn ? "Bog'lash" : "Rasxodga yozish"}</button>
          {!isIn && onPayme && openMonth.length > 0 && <button type="button" onClick={onPayme} data-testid="an-payme" style={{ ...openBtn, border: `1px solid ${THEME.amber}66`, background: "transparent", color: THEME.text }}>Karta rasxodlaridan o'tkazish</button>}
        </div>}

        {wages?.none.length > 0 && <WageWarn g={wages} on={who === "?"} onShow={() => setWho(who === "?" ? "" : "?")} />}
        {viz && <VizView only={who ? { label: whoL, test: mine, clear: () => setWho0("") } : null} isIn={isIn} rows={vRows} month={month} day={day} setDay={setDay} pay={pay} setPay={setPay} pick={isIn ? acc : fCat} setPick={isIn ? setAcc : setFCat} prev={prevT || null} prevLabel={nowM ? "o'tgan oyning shu kunlaridan" : "o'tgan oydan"}
          openOut={!isIn && onBindChat ? aMarks : null} onBind={bindOf} rowApi={rowApi} onExcel={isIn ? null : pictureExcel} />}
        {wages?.total > 0 && (viz || who || fCat === WAGE_CAT) && <WageBox g={wages} month={month} who={who} setWho={setWho} />}

        {dayOpenOut.length > 0 && <Card data-testid="an-day-open" style={{ padding: 0, overflow: "hidden", border: `1px solid ${THEME.rose}` }}>
          <div style={{ padding: "8px 14px", fontSize: 11.5, fontWeight: 800, letterSpacing: ".04em", color: THEME.rose, borderBottom: `1px solid ${THEME.border}` }}>RASXODGA YOZILMAGAN · {dayOpenOut.length} ta</div>
          {dayOpenOut.map((t) => (
            <div key={t.id} data-open-row={t.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 14px", borderTop: `1px solid ${THEME.border}` }}>
              <span style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.merchant || t.kind || "Karta chiqimi"}</div><div style={{ fontSize: 11.5, color: THEME.muted }}>{cardsCfg?.[t.card]?.name || `Karta ••${t.card || ""}`}</div></span>
              <b style={{ color: THEME.rose, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>−{fmt(Number(t.amount) || 0)}</b>
              {rowApi && <RowActions row={{ kind: "card", card: t, src: t }} api={rowApi} compact />}
            </div>
          ))}
        </Card>}
        {!viz && !(only && !isIn) && <Card data-testid="an-list" style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderBottom: `1px solid ${THEME.border}`, fontSize: 13 }}>
            <b>{shown.length} ta{remOn ? " o'chirilgan" : ""}</b><span style={{ color: THEME.muted }}>·</span><b data-testid="an-total" style={{ color: remOn ? THEME.muted : amtColor, textDecoration: remOn ? "line-through" : "none", fontVariantNumeric: "tabular-nums" }}>{sign}{fmt(total)}</b>
            {day && onBindChat && bindCount > 0 && <button type="button" onClick={() => onBindChat(null, day)} data-testid="an-day-bind" style={{ marginLeft: "auto", border: `1px solid ${THEME.blue}`, background: THEME.blueBg, color: THEME.blueText, borderRadius: 999, padding: "3px 11px", fontFamily: "inherit", fontSize: 12, fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 5 }}><MessageCircle size={13} /> Shu kunni chat orqali bog'lash</button>}
            {mode === "in" && (() => { // 213 (B-15): oy bo'yicha kurs farqlari jami
              const fx = (orders || []).filter((o) => o && !o.deletedAt && Number(o.fxDiff) && String(o.fxDiffAt || o.date || "").startsWith(month)).reduce((a, o) => a + Number(o.fxDiff), 0);
              return fx ? <span data-testid="an-fxdiff" title="Mijoz biroz kam/ko'p bergan — buyurtmalarda «Kurs farqi» bilan yopilgan" style={{ fontSize: 12.5, color: THEME.amber, whiteSpace: "nowrap" }}>Kurs farqlari: <b style={{ fontVariantNumeric: "tabular-nums" }}>{fx > 0 ? "+" : "−"}{fmt(Math.abs(fx))}</b></span> : null;
            })()}
            {remRows.length > 0 && <button type="button" onClick={() => setShowRem(!remOn)} data-testid="an-removed" data-on={remOn ? "1" : "0"} style={{ border: `1px solid ${remOn ? THEME.rose : THEME.border}`, background: remOn ? THEME.roseBg : "transparent", color: remOn ? THEME.rose : THEME.muted, borderRadius: 999, padding: "3px 11px", fontFamily: "inherit", fontSize: 12, fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 5 }}><Trash2 size={12} /> O'chirilgan · {remRows.length}</button>}
            {day && <button type="button" onClick={() => setDay("")} data-testid="an-day-clear" style={{ marginLeft: onBindChat && bindCount > 0 ? 0 : "auto", border: 0, background: THEME.chip, borderRadius: 999, padding: "3px 10px", fontFamily: "inherit", fontSize: 12, cursor: "pointer", color: THEME.text, display: "inline-flex", alignItems: "center", gap: 4 }}>{Number(day.slice(8))}-{MONTHS[mo - 1].toLowerCase()} <X size={12} /></button>}
          </div>
          {selRows.length > 0 && (
            <div data-testid="an-bulk" style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", padding: "10px 14px", borderBottom: `1px solid ${THEME.border}`, background: THEME.blueBg }}>
              <b style={{ fontSize: 13 }}>{selRows.length} tanlandi</b>
              {isIn ? (editable.length ? <Button onClick={() => setLinkPick(true)} data-testid="an-bulk-link"><Link2 size={14} /> Buyurtmaga bog'lash ({editable.length})</Button> : <span style={{ fontSize: 12.5, color: THEME.muted }}>Faqat bog'lanmagan karta kirimlarini bog'lasa bo'ladi</span>) : <>
                <select defaultValue="" onChange={(e) => { const [c, s] = e.target.value.split("\u0001"); if (c) bulkSet(() => ({ category: c, subcategory: s || "" })); }} style={sel2} data-testid="an-bulk-cat" aria-label="Kategoriya">
                  <option value="">Kategoriya →</option>
                  {Object.entries(categories || {}).flatMap(([c, subs]) => [<option key={c} value={c}>{c}</option>, ...(subs || []).filter((s) => s !== "Umumiy").map((s) => <option key={`${c}/${s}`} value={`${c}\u0001${s}`}>{c} / {s}</option>)])}
                </select>
                {KORXONA.map(([k, l]) => <Button key={k} variant="ghost" onClick={() => bulkSet((t) => ({ line: k, ...(t.paidFrom ? {} : { paidFrom: ["UVIXPRINT", "UVONYX"].includes(t.line) ? t.line : "UVIXPRINT" }) }))} data-bulk-k={k}>{l}</Button>)}
              </>}
              <button type="button" onClick={() => setSel(new Set())} style={{ marginLeft: "auto", border: 0, background: "none", color: THEME.muted, fontFamily: "inherit", cursor: "pointer", fontSize: 12.5 }}>Bekor</button>
            </div>
          )}
          {shown.length === 0 && <div style={{ padding: 22, textAlign: "center", color: THEME.muted, fontSize: 13 }}>{day ? "Bu kunda yozuv yo'q" : "Bu filtrda yozuv yo'q"}</div>}
          {shown.slice(0, 400).map((r, ix) => {
            const head = r.split && shown[ix - 1]?.split?.id !== r.split.id ? r.split : null;
            const can = isIn ? r.kind === "card" && !r.split : r.kind === "tx";
            const warn = isIn ? r.cat === UNLINKED : isUncat(r);
            return (
              <Fragment key={r.id}>{head && (
                <div data-split-head={head.id} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "9px 14px", borderTop: `1px solid ${THEME.border}`, background: THEME.chip }}>
                  <span style={{ flex: "1 1 180px", minWidth: 0, fontSize: 13 }}><b>{[...new Set(head.split.map((s) => s.customer))].slice(0, 2).join(", ")} · {head.split.length} ta buyurtmaga bo'lindi</b>
                    <span style={{ display: "block", fontSize: 11.5, color: THEME.muted }}>Karta{head.card ? ` ••${head.card}` : ""} · bitta kirim {fmt(head.amount)}</span></span>
                  {rowApi?.bindCard && <button type="button" data-testid="split-edit" onClick={() => rowApi.bindCard(head)} style={{ ...miniBtn(), padding: "5px 11px" }}>O'zgartirish</button>}
                </div>)}<label data-an-row={r.id} data-split-of={r.split?.id} data-kind={r.kind} style={{ position: "relative", display: "flex", alignItems: "center", gap: 10, ...(isMobile ? { flexWrap: "wrap", justifyContent: "flex-end", rowGap: 6 } : {}), padding: r.split ? "9px 14px 9px 26px" : "9px 14px", borderTop: `1px solid ${THEME.border}`, cursor: can ? "pointer" : "default", background: sel.has(r.id) ? THEME.blueBg : "transparent" }}>
                <input type="checkbox" checked={sel.has(r.id)} disabled={!can} onChange={() => toggle(r.id)} style={{ width: 16, height: 16, flexShrink: 0, opacity: can ? 1 : 0.3 }} aria-label="Tanlash" />
                <span style={{ width: 46, fontSize: 12, color: THEME.muted, flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{Number(String(r.date).slice(8))}-{MONTHS[Number(String(r.date).slice(5, 7)) - 1]?.slice(0, 3).toLowerCase()}</span>
                <span style={{ flex: isMobile ? "1 1 200px" : 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.title}</span>
                  <span style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11.5, color: THEME.muted, minWidth: 0, flexWrap: "wrap" }}>
                    <span style={{ fontWeight: 600, padding: "0 6px", borderRadius: 5, background: r.kind === "removed" ? THEME.roseBg : warn ? THEME.amberBg : THEME.chip, color: r.kind === "removed" ? THEME.rose : warn ? THEME.amber : THEME.text }}>{warn && !isIn ? "⚠ " : ""}{r.cat || UNCAT}{r.sub && r.sub !== "Umumiy" ? ` / ${r.sub}` : ""}</span>
                    {r.kind === "removed" && <span data-testid="an-rem-reason">«{r.src.removed?.reason}»</span>}
                    {r.kind === "income" && r.src?.editedAt && <span title={(r.src.edits || []).map((x) => `${x.by}: ${x.reason}`).join("\n")}>✏️ tahrirlangan</span>}
                    <LineTag line={r.korxona} /><span>{r.wallet}</span>{r.who && !isMobile ? <span>· {r.who}</span> : null}
                  </span>
                </span>
                {r.src?.proofUrl && <a href={r.src.proofUrl} target="_blank" rel="noreferrer" data-testid="an-proof" title={`Dalil${r.src.counterparty ? ` · ${r.src.counterparty}` : ""}`} onClick={(e) => e.stopPropagation()}
                  style={{ fontSize: 15, textDecoration: "none", lineHeight: 1 }}>🧾</a>}
                <b style={{ color: r.kind === "removed" ? THEME.muted : amtColor, textDecoration: r.kind === "removed" ? "line-through" : "none", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{sign}{fmt(r.amount)}</b>
                {r.kind === "removed" && <button type="button" data-testid="an-restore" onClick={(e) => { e.preventDefault(); e.stopPropagation(); incomeApi.restore(r.src.id); }} style={miniBtn()}><RotateCcw size={12} /> Tiklash</button>}
                {rowApi && r.kind !== "removed" && !(r.split && r.kind === "card") && <RowActions row={r} api={rowApi} />}
                {!rowApi && onBindChat && (r.kind === "card" || (r.kind === "income" && r.cashBind)) && <button type="button" data-testid="an-row-bind" data-an-menu-btn="" data-bind-kind={r.kind} onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (r.kind === "card") onBindChat(r.card); else onBindChat({ id: `cash:${r.src.id}` }); }}
                  style={{ border: `1px solid ${THEME.blue}`, background: THEME.blueBg, color: THEME.blueText, borderRadius: 8, padding: "4px 9px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>Bog'lash</button>}
                {!rowApi && incomeApi && r.kind === "income" && <button type="button" data-testid="an-row-more" data-an-menu-btn="" aria-label="Kirim amallari" onClick={(e) => { e.preventDefault(); e.stopPropagation(); place(e.currentTarget); setMore(more === r.id ? null : r.id); }} style={{ ...miniBtn(), padding: "4px 8px" }}><MoreHorizontal size={15} /></button>}
                {more === r.id && createPortal(
                  <span data-testid="an-more-menu" data-an-menu="" onClick={(e) => { e.preventDefault(); e.stopPropagation(); }} style={{ position: "fixed", ...anchor, zIndex: 60, fontFamily: THEME.font, color: THEME.text, width: 220, background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 12, padding: 5, boxShadow: "0 16px 36px rgba(0,0,0,.28)" }}>
                    <button type="button" data-more="edit" onClick={() => { setMore(null); setEditInc(r.src); }} style={menuItem()}><Pencil size={14} /> Tahrirlash</button>
                    {onBindChat && r.cashBind && <button type="button" data-more="bind" onClick={() => { setMore(null); onBindChat({ id: `cash:${r.src.id}` }); }} style={menuItem()}><Link2 size={14} /> Bog'lash / taqsimlash</button>}
                    <span style={{ display: "block", borderTop: `1px solid ${THEME.border}`, margin: "4px 0" }} />
                    <button type="button" data-more="del" onClick={() => { setMore(null); setDelInc(r.src); }} style={{ ...menuItem(), color: THEME.rose }}><Trash2 size={14} /> O'chirish…</button>
                  </span>, document.body
                )}
              </label>
              {isIn && rowApi && <PaySuggest row={r} api={rowApi} />}</Fragment>
            );
          })}
        </Card>}
        {!isIn && <div style={{ fontSize: 12, color: THEME.muted }}>Yangi rasxod — «Hamyonlar»da, kerakli hamyon ichida yoziladi. Bu yerda: ko'rish, filtr, belgilab tuzatish va Excel.</div>}
      </div>
      {!viz && side}
      {xl && <ExcelModal isIn={isIn} n={shown.length} label={`${isIn ? "kirimlar" : "rasxodlar"}-${MONTHS[mo - 1].toLowerCase()}-${y}.xlsx`} onClose={() => setXl(false)} onGo={doExport} />}
      {editInc && <IncomeEditModal inc={editInc} onClose={() => setEditInc(null)} onSave={async (patch, reason) => { if (await incomeApi.edit(editInc.id, patch, reason)) setEditInc(null); }} />}
      {delInc && <IncomeDeleteModal inc={delInc} onClose={() => setDelInc(null)} onDelete={async (reason) => { if (await incomeApi.remove(delInc.id, reason)) setDelInc(null); }} />}
      {linkPick && <LinkOrderModal orders={orders} rows={editable} onClose={() => setLinkPick(false)} onPick={async (o) => { setLinkPick(false); await onLinkCard?.(editable.map((r) => r.card), o); setSel(new Set()); }} />}
    </div>
  );
}
const navBtn = () => ({ width: 32, height: 32, borderRadius: 9, border: `1px solid ${THEME.border}`, background: THEME.card, color: THEME.text, display: "grid", placeItems: "center", cursor: "pointer" });

function ExcelModal({ isIn, n, label, onClose, onGo }) {
  const [o, setO] = useState({ cat: true, korx: true, cust: true, days: false });
  const [busy, setBusy] = useState(false);
  const box = (k, l) => (
    <label key={k} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13.5, padding: "6px 0", cursor: "pointer" }}>
      <input type="checkbox" checked={!!o[k]} onChange={() => setO({ ...o, [k]: !o[k] })} data-x={k} style={{ width: 16, height: 16 }} />{l}
    </label>
  );
  return (
    <Modal title="Excel'ga chiqarish" onClose={onClose} width={420}>
      <div data-testid="an-excel-modal" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ fontSize: 12.5, color: THEME.muted, marginBottom: 4 }}>Joriy filtr bilan · {n} ta yozuv</div>
        <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13.5, padding: "6px 0", color: THEME.muted }}><input type="checkbox" checked disabled style={{ width: 16, height: 16 }} />Ro'yxat (sana, izoh, {isIn ? "manba" : "kategoriya"}, korxona, hamyon, kim, summa)</label>
        {box("cat", isIn ? "Manbalar bo'yicha jami" : "Kategoriyalar bo'yicha jami")}
        {box("korx", "Korxona bo'yicha (UVIX / ONYX / Umumiy)")}
        {isIn && box("cust", "Mijozlar bo'yicha")}
        {box("days", "Kunlar bo'yicha")}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 8 }}>
          <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
          <Button disabled={busy || !n} data-testid="an-excel-go" onClick={async () => { setBusy(true); try { await onGo(o); } finally { setBusy(false); } }}><Download size={14} /> {busy ? "…" : `Yuklab olish · ${label}`}</Button>
        </div>
      </div>
    </Modal>
  );
}

export function LinkOrderModal({ orders, rows, onClose, onPick }) {
  const [q, setQ] = useState("");
  const tot = rows.reduce((s, r) => s + r.amount, 0);
  const ql = q.trim().toLowerCase();
  const list = (orders || []).filter((o) => !o.deletedAt && (!ql || `${o.orderNumber || ""} ${o.customer || ""} ${o.phone || ""}`.toLowerCase().includes(ql))).slice(0, 60);
  return (
    <Modal title={`Buyurtmaga bog'lash · ${fmt(tot)} so'm`} onClose={onClose} width={460}>
      <div data-testid="an-link-modal" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Raqam yoki mijoz" style={getInputStyle()} data-testid="an-link-q" />
        <div style={{ maxHeight: 360, overflowY: "auto", border: `1px solid ${THEME.border}`, borderRadius: 12 }} className="uvix-scroll">
          {list.map((o) => (
            <button key={o.id} type="button" onClick={() => onPick(o)} data-link-order={o.id}
              style={{ width: "100%", textAlign: "left", border: 0, borderBottom: `1px solid ${THEME.border}`, background: "transparent", padding: "10px 12px", fontFamily: "inherit", color: THEME.text, cursor: "pointer", display: "flex", gap: 8, fontSize: 13.5 }}>
              <b>{o.orderNumber || "—"}</b><span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.customer}</span>
            </button>
          ))}
          {list.length === 0 && <div style={{ padding: 14, color: THEME.muted, fontSize: 13 }}>Topilmadi</div>}
        </div>
        <div style={{ fontSize: 12, color: THEME.muted }}>Har bir karta kirimi tanlangan buyurtmaga alohida to'lov bo'lib yoziladi.</div>
      </div>
    </Modal>
  );
}

// ---- 198: «Boshqa kirim»ni tuzatish oynalari ----
const miniBtn = () => ({ border: `1px solid ${THEME.border}`, background: THEME.card, color: THEME.text, borderRadius: 8, padding: "4px 9px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 4 });
const menuItem = () => ({ display: "flex", alignItems: "center", gap: 8, width: "100%", textAlign: "left", border: 0, background: "none", color: THEME.text, borderRadius: 8, padding: "9px 10px", cursor: "pointer", fontFamily: "inherit", fontSize: 13 });
const INC_LINES = [["UVIXPRINT", "UVIX"], ["UVONYX", "ONYX"]];
const walletName = (type, line) => `${PAY_LABEL[PAY(type)]} ${SHORT[line] || ""}`.trim();
const num = (v) => Number(String(v).replace(/[^\d]/g, "")) || 0;
function Effect({ children }) {
  return <div data-testid="inc-effect" style={{ border: `1px dashed ${THEME.border}`, borderRadius: 10, padding: "9px 12px", fontSize: 12.5, color: THEME.text, lineHeight: 1.6 }}>{children}</div>;
}
export function IncomeEditModal({ inc, onClose, onSave }) {
  const line0 = inc.to?.line || "UVIXPRINT", type0 = PAY(inc.to?.type);
  const [amount, setAmount] = useState(fmt(inc.amount));
  const [date, setDate] = useState(inc.date);
  const [line, setLine] = useState(line0);
  const [type, setType] = useState(type0);
  const [note, setNote] = useState(inc.note || "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const n = num(amount);
  const patch = {};
  if (n !== Number(inc.amount)) patch.amount = n;
  if (date !== inc.date) patch.date = date;
  if (line !== line0) patch.line = line;
  if (type !== type0) patch.type = type;
  if (note.trim() !== (inc.note || "")) patch.note = note.trim();
  const changed = Object.keys(patch).length > 0;
  const ok = changed && n > 0 && date && date <= todayStr() && reason.trim().length >= 2;
  const inp = (k) => ({ ...getInputStyle(), width: "100%", ...(k in patch ? { borderColor: THEME.amber } : {}) });
  const moved = line !== line0 || type !== type0;
  return (
    <Modal title="Kirimni tahrirlash" onClose={onClose} width={460}>
      <div data-testid="inc-edit" style={{ display: "grid", gridTemplateColumns: "100px minmax(0,1fr)", gap: "9px 12px", alignItems: "center", fontSize: 13.5 }}>
        <label style={{ color: THEME.muted }}>Summa</label><input data-testid="inc-amount" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} onBlur={() => setAmount(n ? fmt(n) : "")} style={inp("amount")} />
        <label style={{ color: THEME.muted }}>Sana</label><input data-testid="inc-date" type="date" max={todayStr()} value={date} onChange={(e) => setDate(e.target.value)} style={inp("date")} />
        <label style={{ color: THEME.muted }}>Korxona</label><select data-testid="inc-line" value={line} onChange={(e) => setLine(e.target.value)} style={inp("line")}>{INC_LINES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <label style={{ color: THEME.muted }}>Hamyon</label><select data-testid="inc-type" value={type} onChange={(e) => setType(e.target.value)} style={inp("type")}>{Object.entries(PAY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <label style={{ color: THEME.muted }}>Izoh</label><input data-testid="inc-note" value={note} onChange={(e) => setNote(e.target.value)} style={inp("note")} />
        <label style={{ color: THEME.muted }}>Sabab *</label><input data-testid="inc-reason" value={reason} placeholder="Nega tuzatilyapti?" onChange={(e) => setReason(e.target.value)} style={{ ...getInputStyle(), width: "100%" }} />
      </div>
      <div style={{ marginTop: 12 }}>
        <Effect>{!changed ? <span style={{ color: THEME.muted }}>Hali hech narsa o'zgarmadi</span> : moved
          ? <><b>{walletName(type0, line0)}</b>: −{fmt(inc.amount)} · <b>{walletName(type, line)}</b>: +{fmt(n)}</>
          : <><b>{walletName(type, line)}</b> hamyoni: {n === Number(inc.amount) ? "summa o'zgarmaydi" : <b style={{ color: n > inc.amount ? THEME.green : THEME.rose }}>{n > inc.amount ? "+" : "−"}{fmt(Math.abs(n - inc.amount))}</b>}</>}
          {changed && (type === "naqd" || type0 === "naqd") && <span style={{ display: "block", color: THEME.muted, fontSize: 11.5 }}>Shu sanadan keyingi naqd sanash farqlari qayta hisoblanadi.</span>}
        </Effect>
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
        <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
        <Button data-testid="inc-save" disabled={!ok || busy} onClick={async () => { setBusy(true); try { await onSave(patch, reason.trim()); } finally { setBusy(false); } }}>Saqlash</Button>
      </div>
    </Modal>
  );
}
const DEL_REASONS = ["Dublikat", "Xato kiritilgan", "Boshqa hamyonga tegishli"];
export function IncomeDeleteModal({ inc, onClose, onDelete }) {
  const [pick, setPick] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const reason = [pick, text.trim()].filter(Boolean).join(" — ");
  return (
    <Modal title={`Kirimni o'chirish · ${fmt(inc.amount)}`} onClose={onClose} width={460}>
      <div style={{ fontSize: 13, color: THEME.muted, marginBottom: 8 }}>«{inc.note || "Boshqa kirim"}» · {inc.date}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
        {DEL_REASONS.map((x) => <button key={x} type="button" data-reason={x} onClick={() => setPick(pick === x ? "" : x)} style={{ border: `1px solid ${pick === x ? THEME.rose : THEME.border}`, background: pick === x ? THEME.roseBg : "transparent", color: pick === x ? THEME.rose : THEME.text, borderRadius: 999, padding: "5px 11px", fontFamily: "inherit", fontSize: 12.5, fontWeight: pick === x ? 700 : 500, cursor: "pointer" }}>{x}</button>)}
      </div>
      <input data-testid="inc-del-text" value={text} placeholder={pick ? "Qo'shimcha izoh (ixtiyoriy)" : "Sababini yozing yoki yuqoridan tanlang"} onChange={(e) => setText(e.target.value)} style={{ ...getInputStyle(), width: "100%", marginBottom: 10 }} />
      <Effect><b>{walletName(inc.to?.type, inc.to?.line)}</b> hamyonidan <b style={{ color: THEME.rose }}>−{fmt(inc.amount)}</b> chiqadi. Butunlay yo'qolmaydi — «O'chirilgan» ro'yxatidan tiklasa bo'ladi.</Effect>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
        <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
        <Button data-testid="inc-del-go" disabled={reason.length < 2 || busy} onClick={async () => { setBusy(true); try { await onDelete(reason); } finally { setBusy(false); } }} style={{ background: THEME.rose, borderColor: THEME.rose, color: "#fff" }}><Trash2 size={14} /> O'chirish</Button>
      </div>
    </Modal>
  );
}
