// CardView.jsx — «Karta»: shaxsiy karta (Uzcard) kirim-chiqimi CardXabar Telegram xabarlaridan.
// Chiqimni rasxodga yozish, kirimni buyurtma to'loviga bog'lash yoki «shaxsiy» deb belgilash mumkin.
// Faqat rahbar ko'radi (server ham tekshiradi).
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CalendarDays, Check, ChevronDown, CreditCard, Download, List, LogOut, Link2, Package, RefreshCw, Search, Send, User, X } from "lucide-react";
import { Button, Card, Modal, getInputStyle, useIsMobile } from "../../components/ui.jsx";
import { RowActions } from "../pul/RowActions.jsx";
import { PaySuggest } from "../pul/PaySuggest.jsx";
import { THEME } from "../../theme.js";
import { bulkMarkCardTx, cardAccountLogin, deleteCardRule, disconnectCardAccount, fetchCardAccount, fetchCardTx, markCardTx, saveCardRule, syncCardTx } from "../../storage.js";
import { CardInbox, normMerchant } from "./CardInbox.jsx";
import { LINE_META } from "../../lib/lines.js";
import { TelegramLoginModal } from "../settings/TelegramAccountSection.jsx";
import { fmt, localDateStr, money, uid } from "../../lib/format.js";
import { liveSplit, splitRest } from "../../lib/cardSplit.js";
import { orderDebt } from "../../lib/finance.js";
import { exportRows } from "../../lib/excel.js";
import { TransactionForm } from "../expenses/TransactionForm.jsx";
import { openMarks, openTotals } from "../../lib/openMarks.js";
import { DayMarks, DayClean, OpenSummary } from "../../components/OpenMarks.jsx";

const MONTHS = ["yan", "fev", "mar", "apr", "may", "iyun", "iyul", "avg", "sen", "okt", "noy", "dek"];
const pad = (n) => String(n).padStart(2, "0");
const sum = (n) => (Number(n) || 0).toLocaleString("ru-RU", { maximumFractionDigits: 2 }).replace(/,/g, ".");
const hm = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dayKey = (iso) => localDateStr(new Date(iso));
function dayTitle(key) {
  const today = localDateStr(new Date());
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (key === today) return "Bugun";
  if (key === localDateStr(y)) return "Kecha";
  const [yy, m, d] = key.split("-").map(Number);
  return `${d}-${MONTHS[m - 1]}${yy !== new Date().getFullYear() ? ` ${yy}` : ""}`;
}
function ago(iso) {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 90) return "hozirgina";
  if (s < 3600) return `${Math.round(s / 60)} daqiqa oldin`;
  if (s < 86400) return `${Math.round(s / 3600)} soat oldin`;
  return `${Math.round(s / 86400)} kun oldin`;
}
const MONTHS_FULL = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const PERIODS = [["today", "Bugun"], ["week", "Hafta"], ["month", "Oy"], ["all", "Hammasi"]];
function periodStart(p) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (p === "today") return d;
  if (p === "week") { d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }
  if (p === "month") { d.setDate(1); return d; }
  return null;
}
const FILTERS = [["all", "Hammasi"], ["in", "Kirim"], ["out", "Chiqim"], ["open", "Belgilanmagan"]];
const isOpen = (t) => !t.personal && !t.txId && !t.orderId;
// 174: karta xabari — to'lovning fakti
export const cardFact = (t, user) => ({ by: "card", ref: t.id, card: t.card || "", at: new Date().toISOString(), who: user?.name || "" });
const titleOf = (t) => t.merchant || t.kind || "Karta";

function Chip({ active, onClick, children }) {
  return (
    <button type="button" onClick={onClick}
      style={{ padding: "7px 12px", borderRadius: 999, border: `1px solid ${active ? THEME.text : THEME.border}`, background: active ? THEME.text : THEME.card,
        color: active ? THEME.card : THEME.text, fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>{children}</button>
  );
}
function Metric({ label, value, color }) {
  return (
    <div style={{ background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 12, padding: "12px 14px", minWidth: 0 }}>
      <div style={{ fontSize: 12.5, color: THEME.muted, marginBottom: 2 }}>{label}</div>
      <div style={{ fontSize: 19, fontWeight: 700, color: color || THEME.text, fontFamily: THEME.fontNum, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{value}</div>
    </div>
  );
}
function StatusTag({ t }) {
  const tag = (txt, color, bg, Icon) => (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "1px 7px", borderRadius: 6, fontSize: 11.5, fontWeight: 600, color, background: bg, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
      {Icon && <Icon size={11} />}{txt}
    </span>
  );
  if (t.personal) return tag("Shaxsiy", THEME.muted, THEME.chip, User);
  if (t.txId) return tag(`Rasxod: ${t.label || "yozilgan"}`, THEME.greenText, THEME.greenBg, Check);
  if (t.split?.length) return tag(`${t.label}${splitRest(t) ? ` · qoldi ${fmt(splitRest(t))}` : ""}`, splitRest(t) ? THEME.amberText : THEME.blueText, splitRest(t) ? THEME.amberBg : THEME.blueBg, Link2);
  if (t.orderId) return tag(`Buyurtma ${t.label || ""}`, THEME.blueText, THEME.blueBg, Link2);
  return t.dir === "in" ? tag("Buyurtmaga bog'lash", THEME.blueText, THEME.blueBg) : tag("Rasxodga yozish", THEME.amberText, THEME.amberBg);
}

export function CardView({ currentUser, settings, orders, transactions = [], categories, employees, onAddCategory, onAddSubcategory, onSaveTx, onAddPayment, onDeleteTxIds, onDeletePayment, onNewOrder, action = null, fixedCard = null, embedded = false, onData = null, onBindChat = null, rowApi = null }) {
  const isMobile = useIsMobile();
  const narrow = useIsMobile(1099); // 169: keng ekranda ikki ustun
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [period, setPeriod] = useState("month");
  const [filter, setFilter] = useState("all");
  const [cardSel, setCard] = useState("all");
  const card = fixedCard || cardSel; // 171: «Pul» ichida bitta karta hamyoni
  // 165: «Kalendar | Ro'yxat» (shu qurilmada eslab qolinadi), kalendar oyi va tanlangan kun
  const [view, setViewRaw] = useState(() => { try { return localStorage.getItem("uvix:cardView") === "cal" ? "cal" : "list"; } catch { return "list"; } });
  const setView = (v) => { setViewRaw(v); try { localStorage.setItem("uvix:cardView", v); } catch { /* */ } };
  const [calYm, setCalYm] = useState(() => { const d = new Date(); return [d.getFullYear(), d.getMonth()]; });
  const [selDay, setSelDay] = useState(() => localDateStr(new Date()));
  useEffect(() => {
    const pre = `${calYm[0]}-${pad(calYm[1] + 1)}`;
    if (!selDay.startsWith(pre)) { const t = localDateStr(new Date()); setSelDay(t.startsWith(pre) ? t : `${pre}-01`); }
  }, [calYm[0], calYm[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sel, setSel] = useState(null); // tanlangan yozuv (amallar oynasi)
  const [mode, setMode] = useState(null); // "expense" | "order" | "new"
  const [sheet, setSheet] = useState(false); // amallar oynasi ochiqmi
  // Amallar oynasidan rasxod/buyurtma oynasiga o'tish: avval birinchisi yopilib, «orqaga» yozuvi olib tashlanadi,
  // keyingisi shundan keyin ochiladi — aks holda kechikib kelgan «orqaga» hodisasi yangi oynani ham yopib yuboradi
  function chooseMode(m) {
    setSheet(false);
    let done = false;
    const go = () => { if (done) return; done = true; window.removeEventListener("popstate", go); setMode(m); };
    window.addEventListener("popstate", go);
    setTimeout(go, 500);
  }
  const closeAll = () => { setSel(null); setSheet(false); setMode(null); };

  const [account, setAccount] = useState(null); // karta uchun ulangan shaxsiy Telegram
  const [linking, setLinking] = useState(false);
  const load = useCallback(() => {
    fetchCardAccount().then(setAccount).catch(() => {});
    return fetchCardTx().then((d) => { setData(d); setErr(""); }).catch((e) => setErr(e.message));
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 30000); // yangi xabarlar har 30 soniyada
    return () => clearInterval(t);
  }, [load]);
  async function sync() {
    setSyncing(true);
    try { const d = await syncCardTx(); setData(d); setErr(""); } catch (e) { setErr(e.message); }
    setSyncing(false);
  }
  async function mark(t, patch) {
    const item = await markCardTx(t.id, patch);
    setData((d) => ({ ...d, items: d.items.map((x) => (x.id === item.id ? item : x)) }));
    return item;
  }

  // 171: «Kartalar»da yashirilgan kartalar hech qayerda ko'rinmaydi
  const hiddenCards = useMemo(() => new Set(Object.entries(data?.cards || {}).filter(([, c]) => c?.hidden).map(([k]) => k)), [data?.cards]);
  const items = useMemo(() => liveSplit(data?.items || [], orders).filter((t) => !t.card || !hiddenCards.has(t.card)), [data?.items, hiddenCards, orders]);
  useEffect(() => { if (data) onData?.(data); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  // Ilova bo'ylab chiqadigan «Kartaga pul tushdi» oynasidan kelgan amal: shu yozuvni tegishli oynada ochamiz
  useEffect(() => {
    if (action?.refresh) { load(); return; }
    if (!action?.id || !data) return;
    const t = (data.items || []).find((x) => x.id === action.id);
    if (t) { setSel(t); setSheet(false); setMode(action.mode); }
  }, [action?.n, !!data]); // eslint-disable-line react-hooks/exhaustive-deps
  // «Yangi buyurtma (shu to'lovdan)» — umumiy «Smeta / Buyurtma» oynasi, karta summasi avans bo'lib qulflanadi
  useEffect(() => {
    if (!sel || mode !== "new") return;
    onNewOrder?.(sel);
    setSel(null); setMode(null); setSheet(false);
  }, [sel, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const cards = useMemo(() => [...new Set(items.map((t) => t.card).filter(Boolean))], [items]);
  const calFrom = new Date(calYm[0], calYm[1], 1), calTo = new Date(calYm[0], calYm[1] + 1, 1);
  const inPeriod = useMemo(() => {
    if (view === "cal") return items.filter((t) => (card === "all" || t.card === card) && new Date(t.at) >= calFrom && new Date(t.at) < calTo);
    const from = periodStart(period);
    return items.filter((t) => (card === "all" || t.card === card) && (!from || new Date(t.at) >= from));
  }, [items, period, card, view, calYm[0], calYm[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  const monthBal = useMemo(() => (view === "cal" ? monthBalance(items, calFrom, calTo, card === "all" ? null : card) : null), [items, view, card, calYm[0], calYm[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = inPeriod.filter((t) => filter === "all" || (filter === "open" ? isOpen(t) || splitRest(t) > 0 : t.dir === filter));
  const totIn = inPeriod.filter((t) => t.dir === "in").reduce((s, t) => s + t.amount, 0);
  const totOut = inPeriod.filter((t) => t.dir === "out").reduce((s, t) => s + t.amount, 0);
  const latest = items.find((t) => (card === "all" || t.card === card) && t.balance != null);
  const openCount = inPeriod.filter(isOpen).length;
  // 215: kalendar belgilari — ↙N bog'lanmagan kirim, ↗N rasxodga yozilmagan chiqim
  const [onlyOpen, setOnlyOpen] = useState("");
  const cMarks = useMemo(() => (view === "cal" ? openMarks({ cardItems: inPeriod, cash: false }) : null), [inPeriod, view]);
  const queue = useMemo(() => items.filter((t) => isOpen(t) && !t.seen && (card === "all" || t.card === card)), [items, card]);
  // «Belgilash kerak» blokini ✕ bilan yopish: shu qurilmada eslab qolinadi, keyin yangi pul tushsa yana chiqadi
  const [qHiddenAt, setQHiddenAt] = useState(() => { try { return localStorage.getItem("uvix:cardQueueHidden") || ""; } catch { return ""; } });
  const queueNewest = queue.reduce((m, t) => (String(t.at) > m ? String(t.at) : m), "");
  const queueHidden = !!qHiddenAt && queueNewest <= qHiddenAt;
  const hideQueue = () => { try { localStorage.setItem("uvix:cardQueueHidden", queueNewest); } catch { /* */ } setQHiddenAt(queueNewest); };
  const showQueue = queue.length > 0 && !queueHidden;
  // 201: Hamyon ichida — bitta ustun; ochilganda ish bo'lsa darhol «Belgilanmagan» (bir marta)
  const one = !!onBindChat;
  const autoOpen = useRef(false);
  useEffect(() => { if (one && !autoOpen.current && data && showQueue) { autoOpen.current = true; setFilter("open"); } }, [one, data, showQueue]);

  // ---- 169: tez belgilash amallari va «Bekor qilish» ----
  const [undo, setUndo] = useState(null);
  useEffect(() => { if (!undo) return undefined; const t = setTimeout(() => setUndo(null), 6000); return () => clearTimeout(t); }, [undo?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const say = (label, run) => setUndo({ label, run, n: Date.now() });
  const runUndo = async () => { const u = undo; setUndo(null); if (u?.run) { try { await u.run(); } catch (e) { setErr(e.message); } } };
  const undoRef = useRef(null); undoRef.current = runUndo;
  useEffect(() => {
    const h = (e) => { if (e.key.toLowerCase() === "z" && !e.metaKey && !e.ctrlKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) && !document.querySelector("[role=dialog]")) undoRef.current?.(); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, []);
  async function bulk(list, patchOf) {
    const out = await bulkMarkCardTx(list.map((t) => ({ id: t.id, patch: patchOf(t) })));
    const m = new Map(out.map((x) => [x.id, x]));
    setData((d) => ({ ...d, items: d.items.map((x) => m.get(x.id) || x) }));
  }
  async function addRules(list, rule) {
    const seen = new Set(), ids = [];
    for (const t of list) {
      const k = normMerchant(t.merchant);
      if (t.dir !== "out" || !k || seen.has(k)) continue;
      seen.add(k);
      const r = await saveCardRule({ merchant: t.merchant, ...rule });
      ids.push(r.rule.id); setData((d) => ({ ...d, rules: r.rules }));
    }
    return ids;
  }
  async function delRules(ids) { for (const id of ids) { const r = await deleteCardRule(id); setData((d) => ({ ...d, rules: r.rules })); } }
  async function quickExpense(list, s, rule) {
    const line = s.line || "common";
    const txs = list.map((t) => ({ id: uid(), type: "chiqim", date: dayKey(t.at), amount: Math.round(t.amount), paymentType: "karta", category: s.category, subcategory: s.subcategory || "", line,
      ...(line === "common" ? { paidFrom: s.paidFrom || "UVIXPRINT" } : {}), note: `${titleOf(t)}${t.card ? ` · karta ••${t.card}` : ""}`, createdBy: currentUser?.name || "", createdAt: new Date().toISOString() }));
    onSaveTx(txs, false);
    const label = [s.category, s.subcategory].filter(Boolean).join(" / ");
    await bulk(list, (t) => { const tx = txs[list.indexOf(t)]; return { txId: tx.id, txIds: [tx.id], label, personal: false }; });
    const rids = rule ? await addRules(list, { act: "expense", category: s.category, subcategory: s.subcategory || "", line, paidFrom: s.paidFrom || "" }) : [];
    say(`${list.length} ta — Rasxod · ${label}${rids.length ? " · avto-qoida" : ""}`, async () => { onDeleteTxIds?.(txs.map((x) => x.id)); await bulk(list, () => ({ txId: null, txIds: null, label: null })); await delRules(rids); });
  }
  async function linkDirect(t, o) {
    const p = { id: uid(), amount: Math.round(t.amount), date: dayKey(t.at), paymentType: "karta", comment: `Karta${t.card ? ` ••${t.card}` : ""} · ${titleOf(t)}`, createdBy: currentUser?.name || "", createdAt: new Date().toISOString(), fact: cardFact(t, currentUser) };
    onAddPayment(o.id, [p]);
    await bulk([t], () => ({ orderId: o.id, paymentId: p.id, label: `${o.orderNumber || ""} · ${o.customer || ""}`.trim(), personal: false }));
    say(`Bog'landi — ${o.orderNumber || o.customer}`, async () => { onDeletePayment?.(o.id, p.id); await bulk([t], () => ({ orderId: null, paymentId: null, label: null })); });
  }
  const guard = (fn) => (...a) => Promise.resolve(fn(...a)).catch((e) => setErr(e.message));
  const act = {
    personal: guard(async (list, { rule } = {}) => {
      await bulk(list, () => ({ personal: true }));
      const rids = rule ? await addRules(list, { act: "personal" }) : [];
      say(`${list.length} ta — Shaxsiy${rids.length ? " · avto-qoida" : ""}`, async () => { await bulk(list, () => ({ personal: false })); await delRules(rids); });
    }),
    seen: guard(async (list) => { await bulk(list, () => ({ seen: true })); say(`${list.length} ta — Ko'rildi`, () => bulk(list, () => ({ seen: false }))); }),
    suggestion: guard(async (list, s, { rule } = {}) => {
      const t = list[0];
      if (s.kind === "personal") return act.personal(list, { rule });
      if (s.kind === "expense") return quickExpense(list, s, rule);
      if (s.kind === "link") return linkDirect(t, s.order);
      if (s.kind === "bind") return onBindChat?.(t); // 201: chat oynasi (Kirimlardagi bilan bir xil)
      setSel(t); setSheet(false); setMode(s.kind === "linkPick" ? "order" : s.kind === "new" ? "new" : "expense");
    }),
    expenseForm: (t) => { setSel(t); setSheet(false); setMode("expense"); },
    bulkExpense: guard((list, o) => quickExpense(list, { category: o.category, subcategory: o.subcategory, line: o.line, paidFrom: o.line === "common" ? "UVIXPRINT" : "" }, o.rule)),
  };
  // Shu joyga (merchant) oxirgi marta qaysi kategoriya yozilgan — rasxod oynasida o'sha tanlangan turadi
  const lastCatOf = (t) => {
    const prev = items.find((x) => x.id !== t.id && x.txId && x.label && x.merchant && x.merchant === t.merchant);
    if (!prev) return null;
    const [category, subcategory] = String(prev.label).replace(/ · \d+ buyurtma$/, "").split(" / ");
    return { category, subcategory };
  };

  const status = data?.status || [];
  const found = status.find((s) => s.found);
  const anyConnected = status.some((s) => s.connected);
  const lastAt = items[0]?.receivedAt || items[0]?.msgAt;

  const groups = useMemo(() => {
    const m = new Map();
    shown.forEach((t) => { const k = dayKey(t.at); if (view === "cal" && k !== selDay) return; if (!m.has(k)) m.set(k, []); m.get(k).push(t); });
    return [...m.entries()];
  }, [shown, view, selDay]);

  // 216: mos buyurtma taklifi — ro'yxatda ham, «Belgilash kerak» navbatida ham bir xil
  const openSplit = (c) => rowApi.splitCard(c, (list) => { const m = new Map((list || []).map((y) => [y.id, y])); setData((d) => ({ ...d, items: d.items.map((y) => m.get(y.id) || y) })); });
  const suggestStrip = (t) => (rowApi?.acceptSuggest ? <PaySuggest row={{ kind: "card", card: t }} api={{ ...rowApi, bindCard: onBindChat ? (c) => onBindChat(c) : rowApi.bindCard,
    acceptSuggest: (r, x) => rowApi.acceptSuggest(r, x, (list) => { const m = new Map((list || []).map((y) => [y.id, y])); setData((d) => ({ ...d, items: d.items.map((y) => m.get(y.id) || y) })); }) }} /> : null);
  const inbox = showQueue || (queue.length === 0 && items.length > 0 && !narrow)
    ? <CardInbox queue={showQueue ? queue : []} items={items} transactions={transactions} orders={orders} rules={data?.rules || []} categories={categories} isMobile={isMobile}
        act={act} suggestStrip={suggestStrip} onHide={hideQueue} canBind={!!onBindChat} onDeleteRule={guard(async (r) => { await delRules([r.id]); say("Qoida o'chirildi", async () => { const x = await saveCardRule({ merchant: r.title || r.match, act: r.act, category: r.category, subcategory: r.subcategory, line: r.line, paidFrom: r.paidFrom }); setData((d) => ({ ...d, rules: x.rules })); }); })} />
    : null;

  function exportExcel() {
    const rows = shown.map((t) => ({
      Sana: dayKey(t.at), Vaqt: hm(t.at), Turi: t.dir === "in" ? "Kirim" : "Chiqim", Amal: t.kind, Joy: t.merchant,
      Summa: t.dir === "in" ? t.amount : -t.amount, Qoldiq: t.balance ?? "", Karta: t.card ? `***${t.card}` : "",
      Holat: t.personal ? "Shaxsiy" : t.txId ? `Rasxod: ${t.label || ""}` : t.orderId ? `Buyurtma ${t.label || ""}` : "", Izoh: t.note || "",
    }));
    exportRows(rows, "Karta", `karta-${localDateStr(new Date())}`, { title: "Karta kirim-chiqimi", totals: false, user: currentUser?.name });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }} data-testid="card-view-root">
      {/* 164: karta qaysi Telegram akkauntdan o'qilayotgani — sahifa tepasida doim; shu yerdan ulash / almashtirish / uzish */}
      {err && <Card><div style={{ color: THEME.rose, fontSize: 13 }}>{err}</div></Card>}
      {!data && !err && <Card><div style={{ color: THEME.muted, fontSize: 13 }}>Yuklanmoqda…</div></Card>}
      {data && <AccountBar account={account} found={found} cards={cards} lastAt={lastAt} syncing={syncing} onSync={sync}
        onLink={(kind) => setLinking(kind || true)}
        onUnlink={async () => { if (!window.confirm("Karta uchun Telegram akkaunt uzilsinmi? Yozilgan karta yozuvlari qoladi.")) return; setAccount(await disconnectCardAccount().catch(() => account)); load(); }} />}

      {data && (found || items.length > 0 || embedded) && (
        // 201: Hamyon ichida (onBindChat) — bitta ustun: kalendar to'liq kenglikda, ishlar kalendar ostida («Belgilanmagan»)
        <div style={one || narrow ? { display: "contents" } : { display: "grid", gridTemplateColumns: "minmax(0, 1.3fr) minmax(360px, 1fr)", gap: 16, alignItems: "start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {view === "cal" ? (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }} data-testid="cal-month">
                <Button variant="ghost" onClick={() => setCalYm(([y, m]) => (m ? [y, m - 1] : [y - 1, 11]))} aria-label="Oldingi oy" data-testid="cal-prev" style={{ padding: "6px 11px" }}>‹</Button>
                <b style={{ fontSize: 15, minWidth: 118, textAlign: "center" }}>{MONTHS_FULL[calYm[1]]} {calYm[0]}</b>
                <Button variant="ghost" onClick={() => setCalYm(([y, m]) => (m === 11 ? [y + 1, 0] : [y, m + 1]))} aria-label="Keyingi oy" data-testid="cal-next" style={{ padding: "6px 11px" }}>›</Button>
              </span>
            ) : PERIODS.map(([k, l]) => <Chip key={k} active={period === k} onClick={() => setPeriod(k)}>{l}</Chip>)}
            {!fixedCard && cards.length > 1 && <span style={{ width: 8 }} />}
            {!fixedCard && cards.length > 1 && [["all", "Barcha kartalar"], ...cards.map((c) => [c, `••${c}`])].map(([k, l]) => <Chip key={k} active={card === k} onClick={() => setCard(k)}>{l}</Chip>)}
            <span data-testid="card-view" role="tablist" aria-label="Ko'rinish" style={{ marginLeft: "auto", display: "inline-flex", background: THEME.chip, borderRadius: 10, padding: 3 }}>
              {[["cal", "Kalendar", CalendarDays], ["list", "Ro'yxat", List]].map(([k, l, Ic]) => (
                <button key={k} type="button" role="tab" aria-selected={view === k} data-v={k} onClick={() => setView(k)}
                  style={{ border: 0, borderRadius: 8, padding: "6px 11px", display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", background: view === k ? THEME.card : "transparent", color: view === k ? THEME.text : THEME.muted, boxShadow: view === k ? "0 1px 2px rgba(0,0,0,.12)" : "none" }}>
                  <Ic size={14} />{l}
                </button>
              ))}
            </span>
          </div>
          {view === "cal" && monthBal && <MonthBalance b={monthBal} isMobile={isMobile} />}
          {view === "cal" && cMarks && <div data-testid="card-open-sum"><OpenSummary t={openTotals(cMarks)} only={onlyOpen} setOnly={setOnlyOpen} /></div>}
          {view === "cal" && <CalendarGrid ym={calYm} items={inPeriod} selDay={selDay} onPick={setSelDay} isMobile={isMobile} marks={cMarks} only={onlyOpen} />}
          {view !== "cal" && <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2, minmax(0,1fr))" : "repeat(3, minmax(0,1fr))", gap: 10 }}>
            <Metric label="Kirim" value={`+${sum(totIn)}`} color={THEME.greenText} />
            <Metric label="Chiqim" value={`−${sum(totOut)}`} color={THEME.roseText} />
            {!isMobile && <Metric label="Kartadagi qoldiq" value={latest ? `${sum(latest.balance)} so'm` : "—"} />}
          </div>}
          {isMobile && view !== "cal" && (
            <div style={{ background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 12, padding: "12px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 13, color: THEME.muted }}>Kartadagi qoldiq</span>
              <span style={{ fontSize: 17, fontWeight: 700, fontFamily: THEME.fontNum }}>{latest ? `${sum(latest.balance)} so'm` : "—"}</span>
            </div>
          )}

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {FILTERS.map(([k, l]) => <Chip key={k} active={filter === k} onClick={() => setFilter(k)}>{l}{k === "open" && openCount ? ` · ${openCount}` : ""}</Chip>)}
          </div>

          {!one && narrow && inbox}
          {one && filter === "open" && inbox ? <div data-testid="card-work">{inbox}</div> : <div style={{ border: `1px solid ${THEME.border}`, borderRadius: 14, overflow: "hidden", background: THEME.card }}>
            {groups.length === 0 && <div style={{ padding: "28px 16px", textAlign: "center", color: THEME.muted, fontSize: 13 }}>{view === "cal" ? `${dayTitle(selDay)} — yozuv yo'q` : "Bu davrda yozuv yo'q"}</div>}
            {groups.map(([k, list]) => (
              <div key={k}>
                <div style={{ padding: "8px 14px", fontSize: 12, fontWeight: 700, color: THEME.muted, background: THEME.surface, borderBottom: `1px solid ${THEME.border}` }}>{dayTitle(k)}</div>
                {list.map((t) => (
                  <Fragment key={t.id}><div role="button" tabIndex={0} onClick={() => { setSel(t); setMode(null); setSheet(true); }} onKeyDown={(e) => { if (e.key === "Enter") { setSel(t); setMode(null); setSheet(true); } }} data-testid="card-row"
                    style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "11px 14px", border: 0, borderBottom: `1px solid ${THEME.border}`, background: "transparent", cursor: "pointer", textAlign: "left", fontFamily: "inherit", color: THEME.text, opacity: t.personal ? 0.65 : 1 }}>
                    <span style={{ width: 32, height: 32, borderRadius: 10, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: t.dir === "in" ? THEME.greenBg : THEME.roseBg, color: t.dir === "in" ? THEME.greenText : THEME.roseText }}>
                      {t.dir === "in" ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 14, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{titleOf(t)}</span>
                      <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: THEME.muted, marginTop: 2, minWidth: 0 }}>
                        <span style={{ flexShrink: 0 }}>{hm(t.at)}</span><span style={{ minWidth: 0, display: "flex" }}><StatusTag t={t} /></span>
                      </span>
                    </span>
                    <span style={{ fontSize: 14, fontWeight: 700, whiteSpace: "nowrap", fontFamily: THEME.fontNum, color: t.dir === "in" ? THEME.greenText : THEME.roseText }}>
                      {t.dir === "in" ? "+" : "−"}{sum(t.amount)}
                    </span>
                    {rowApi && <RowActions row={{ kind: "card", card: t }} api={{ ...rowApi, ...(rowApi.splitCard ? { splitCard: openSplit } : {}), bindCard: onBindChat ? (c) => onBindChat(c) : rowApi.bindCard, personal: (c) => mark(c, { personal: true }), seen: (c) => mark(c, { seen: true }) }} compact />}
                  </div>
                  {suggestStrip(t)}</Fragment>
                ))}
              </div>
            ))}
          </div>}
          <div style={{ display: "flex", gap: 8 }}>
            <Button variant="ghost" onClick={exportExcel} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Download size={15} /> Excel</Button>
          </div>
        </div>
        {!one && !narrow && <div style={{ position: "sticky", top: 12, display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>{inbox}</div>}
        </div>
      )}
      {undo && (
        <div data-testid="undo-toast" role="status" style={{ position: "fixed", left: "50%", bottom: isMobile ? 86 : 24, transform: "translateX(-50%)", zIndex: 60, background: THEME.text, color: THEME.card, borderRadius: 12, padding: "10px 14px", display: "flex", alignItems: "center", gap: 14, fontSize: 13.5, fontWeight: 600, boxShadow: "0 10px 30px rgba(0,0,0,.3)", maxWidth: "calc(100vw - 32px)" }}>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{undo.label}</span>
          <button type="button" onClick={runUndo} data-testid="undo-btn" style={{ border: 0, background: "none", color: THEME.blue, fontFamily: "inherit", fontWeight: 700, fontSize: 13.5, cursor: "pointer", textDecoration: "underline", whiteSpace: "nowrap" }}>Bekor qilish</button>
        </div>
      )}

      {linking && (
        <TelegramLoginModal settings={{ ...(settings || {}), telegramUserPhone: "" }} loginFn={cardAccountLogin} title={linking === "swap" ? "Akkauntni almashtirish — karta uchun Telegram" : linking === "re" ? "Qayta ulash — karta uchun Telegram" : "Karta uchun Telegram akkaunt"}
          onClose={() => { setLinking(false); load(); }}
          onDone={() => { load(); setTimeout(() => { sync(); }, 2500); }} />
      )}

      {sel && sheet && <ActionSheet t={sel} onSplit={rowApi?.splitCard && sel.dir === "in" ? () => { const c = sel; closeAll(); setTimeout(() => openSplit(c), 60); } : null} onClose={closeAll} onMode={chooseMode} onMark={async (p) => { await mark(sel, p); closeAll(); }} />}
      {sel && mode === "expense" && (
        <TransactionForm currentUser={currentUser} categories={categories} orders={orders} employees={employees} allowSplit
          preset={{ amount: Math.round(sel.amount), date: dayKey(sel.at), paymentType: "karta", note: `${titleOf(sel)}${sel.card ? ` · karta ••${sel.card}` : ""}`, ...(lastCatOf(sel) || {}) }}
          onAddCategory={onAddCategory} onAddSubcategory={onAddSubcategory} onClose={closeAll}
          onSave={async (txs) => {
            // Material bir nechta buyurtmaga bo'linsa — bir nechta rasxod keladi
            const list = Array.isArray(txs) ? txs : [txs];
            onSaveTx(Array.isArray(txs) ? txs : txs, false);
            const t = sel;
            closeAll();
            const tx = list[0];
            const nOrd = list.filter((x) => x.relatedOrderId).length;
            await mark(t, { txId: tx.id, txIds: list.map((x) => x.id), label: [tx.category, tx.subcategory].filter(Boolean).join(" / ") + (nOrd ? ` · ${nOrd} buyurtma` : ""), personal: false }).catch((e) => setErr(e.message));
          }} />
      )}
      {sel && mode === "order" && (
        <OrderPicker t={sel} orders={orders} onClose={closeAll}
          onPick={async (o) => {
            const p = { id: uid(), amount: Math.round(sel.amount), date: dayKey(sel.at), paymentType: "karta", comment: `Karta${sel.card ? ` ••${sel.card}` : ""} · ${titleOf(sel)}`, createdBy: currentUser?.name || "", createdAt: new Date().toISOString(), fact: cardFact(sel, currentUser) };
            onAddPayment(o.id, [p]);
            const t = sel;
            closeAll();
            await mark(t, { orderId: o.id, paymentId: p.id, label: `${o.orderNumber || ""} · ${o.customer || ""}`.trim(), personal: false }).catch((e) => setErr(e.message));
          }} />
      )}
    </div>
  );
}

function ActionSheet({ t, onSplit = null, onClose, onMode, onMark }) {
  const [note, setNote] = useState(t.note || "");
  const [busy, setBusy] = useState(false);
  const run = async (p) => { setBusy(true); try { await onMark(p); } finally { setBusy(false); } };
  const row = (k, v) => v ? <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13, padding: "5px 0" }}><span style={{ color: THEME.muted }}>{k}</span><span style={{ textAlign: "right" }}>{v}</span></div> : null;
  const linked = t.txId || t.orderId;
  return (
    <Modal title={titleOf(t)} onClose={onClose} width={420}>
      <div style={{ fontSize: 26, fontWeight: 800, fontFamily: THEME.fontNum, color: t.dir === "in" ? THEME.greenText : THEME.roseText, marginBottom: 8 }}>
        {t.dir === "in" ? "+" : "−"}{sum(t.amount)} <span style={{ fontSize: 15, fontWeight: 600 }}>{t.currency === "UZS" ? "so'm" : t.currency}</span>
      </div>
      <div style={{ borderTop: `1px solid ${THEME.border}`, borderBottom: `1px solid ${THEME.border}`, padding: "6px 0", marginBottom: 12 }}>
        {row("Amal", t.kind)}
        {row("Vaqt", `${dayTitle(dayKey(t.at))}, ${hm(t.at)}`)}
        {row("Karta", t.card ? `••${t.card}` : "")}
        {row("Qoldiq", t.balance != null ? `${sum(t.balance)} so'm` : "")}
        {row("Holat", t.personal ? "Shaxsiy" : t.txId ? `Rasxod: ${t.label || "yozilgan"}` : t.orderId ? `Buyurtma ${t.label || ""}` : "Belgilanmagan")}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {!linked && !t.personal && t.dir === "out" && <Button onClick={() => onMode("expense")} disabled={busy}>Rasxodga yozish</Button>}
        {!linked && !t.personal && t.dir === "in" && <Button onClick={() => onMode("order")} disabled={busy}>Buyurtmaga bog'lash</Button>}
        {!linked && !t.personal && t.dir === "in" && <Button variant="ghost" onClick={() => onMode("new")} disabled={busy} data-testid="sheet-new">Yangi buyurtma (shu to'lovdan)</Button>}
        {!linked && <Button variant="ghost" disabled={busy} onClick={() => run({ personal: !t.personal })}>{t.personal ? "Shaxsiy emas" : "Shaxsiy (biznesga aloqasi yo'q)"}</Button>}
        {onSplit && !t.personal && (!linked || t.split?.length) && <Button variant="ghost" onClick={onSplit} disabled={busy} data-testid="sheet-split">{t.split?.length ? "Taqsimotni o'zgartirish" : "Bir nechta buyurtmaga taqsimlash"}</Button>}
        {linked && !t.split?.length && (
          <>
            <div style={{ fontSize: 12.5, color: THEME.muted, lineHeight: 1.5 }}>
              Bog'lanishni olib tashlash {t.txId ? "rasxodni" : "to'lovni"} o'chirmaydi — kerak bo'lsa {t.txId ? "Rasxod" : "Buyurtmalar"} bo'limidan o'chiring.
            </div>
            <Button variant="ghost" disabled={busy} onClick={() => run({ txId: null, txIds: null, orderId: null, paymentId: null, label: null })}>Bog'lanishni olib tashlash</Button>
          </>
        )}
        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Izoh" maxLength={300} style={{ ...getInputStyle(), flex: 1 }} />
          <Button variant="ghost" disabled={busy || note === (t.note || "")} onClick={() => run({ note })}>Saqlash</Button>
        </div>
      </div>
    </Modal>
  );
}

function OrderPicker({ t, orders, onClose, onPick }) {
  const [q, setQ] = useState("");
  const amt = Math.round(t.amount);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const base = (orders || []).filter((o) => !o.deletedAt);
    const hits = s ? base.filter((o) => `${o.customer || ""} ${o.orderNumber || ""} ${o.phone || ""}`.toLowerCase().includes(s)) : base.filter((o) => orderDebt(o) > 0);
    // Eng yangi buyurtmalar tepada
    return hits.map((o) => ({ o, debt: orderDebt(o) })).sort((a, b) => String(b.o.date || "").localeCompare(String(a.o.date || ""))).slice(0, 30);
  }, [orders, q]);
  return (
    <Modal title={`Buyurtmaga bog'lash · +${fmt(amt)}`} onClose={onClose} width={460}>
      <div style={{ position: "relative", marginBottom: 10 }}>
        <Search size={15} color={THEME.muted} style={{ position: "absolute", left: 10, top: 11 }} />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Mijoz yoki buyurtma raqami" style={{ ...getInputStyle(), paddingLeft: 32, width: "100%" }} />
        {q && <button type="button" aria-label="Tozalash" onClick={() => setQ("")} style={{ position: "absolute", right: 8, top: 8, border: 0, background: "transparent", cursor: "pointer", color: THEME.muted }}><X size={15} /></button>}
      </div>
      {!q && <div style={{ fontSize: 12, color: THEME.muted, marginBottom: 6 }}>Qarzi bor buyurtmalar (eng yangisi tepada)</div>}
      <div style={{ display: "flex", flexDirection: "column", maxHeight: 360, overflowY: "auto", border: `1px solid ${THEME.border}`, borderRadius: 10 }}>
        {list.length === 0 && <div style={{ padding: 16, fontSize: 13, color: THEME.muted, textAlign: "center" }}>Buyurtma topilmadi</div>}
        {list.map(({ o, debt }) => (
          <button key={o.id} type="button" onClick={() => onPick(o)}
            style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "10px 12px", border: 0, borderBottom: `1px solid ${THEME.border}`, background: "transparent", cursor: "pointer", textAlign: "left", fontFamily: "inherit", color: THEME.text }}>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 13.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.customer || "—"}</span>
              <span style={{ fontSize: 12, color: THEME.muted }}>{o.orderNumber} · {o.date}</span>
            </span>
            <span style={{ fontSize: 12.5, whiteSpace: "nowrap", color: debt > 0 ? THEME.roseText : THEME.muted, fontWeight: 600 }}>
              {debt > 0 ? `qarz ${money(debt)}` : "to'langan"}
            </span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

// ---------- 164: Karta akkaunti qatori ----------
function maskPhone(p) { return p ? ` · +${String(p).replace(/^\+/, "").replace(/^(\d{3})\d+(\d{2})$/, "$1 •• ••• $2")}` : ""; }
function AccountBar({ account, found, cards, lastAt, syncing, onSync, onLink, onUnlink }) {
  const [menu, setMenu] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!menu) return undefined;
    const off = (e) => { if (!ref.current?.contains(e.target)) setMenu(false); };
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, [menu]);
  const connected = account?.status === "connected";
  const expired = account?.status === "expired";
  const pill = (txt, c, bg) => <span style={{ fontSize: 12, fontWeight: 600, color: c, background: bg, padding: "4px 10px", borderRadius: 8, display: "inline-flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>{txt}</span>;
  const btn = (label, onClick, opts = {}) => <Button variant={opts.primary ? undefined : "ghost"} onClick={onClick} disabled={opts.disabled} data-testid={opts.testId} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 12px", fontSize: 13 }}>{opts.icon}{label}</Button>;
  // Ulanmagan: ulash taklifi
  if (!found && !connected && !expired) {
    return (
      <Card data-testid="card-connect" style={{ textAlign: "center", padding: 20, border: `1px dashed ${THEME.blue}66` }}>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>Kartani ulang</div>
        <div style={{ fontSize: 13, color: THEME.muted, lineHeight: 1.6, margin: "0 auto 14px", maxWidth: 480 }}>
          Karta xabarlari Telegram'dagi @CardXabar botidan o'qiladi. Kartangiz ulangan shaxsiy Telegram akkauntni shu yerda ulang — faqat CardXabar chati o'qiladi, boshqa chatlar CRM'ga tushmaydi, xodimlar ko'rmaydi.
        </div>
        <Button onClick={() => onLink("new")} data-testid="card-connect-btn" style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "#2AABEE", borderColor: "#2AABEE", color: "#fff" }}><Send size={15} /> Telegram akkauntni ulash</Button>
        <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap", marginTop: 14, fontSize: 12, color: THEME.muted }}>
          {["1 · @CardXabar'ga kartani qo'shing", "2 · Akkauntni ulang (QR yoki kod)", "3 · Xabarlar o'zi tushadi"].map((t) => <span key={t} style={{ background: THEME.chip, borderRadius: 8, padding: "5px 9px" }}>{t}</span>)}
        </div>
      </Card>
    );
  }
  const name = connected ? `${account.user?.name || "Telegram"}${maskPhone(account.user?.phone)}` : found ? (found.line === "CARD" ? "Karta akkaunti" : `${LINE_META?.[found.line]?.name || "Asosiy"} Telegram akkaunti`) : "Telegram";
  let tone, sub, actions;
  if (found) {
    tone = pill(<><Check size={13} /> CardXabar ulangan</>, THEME.greenText, THEME.greenBg);
    sub = `Uzcard${cards.length === 1 ? ` ••${cards[0]}` : cards.length > 1 ? ` · ${cards.length} ta karta` : ""} · oxirgi xabar ${ago(lastAt) || "—"}`;
    actions = (
      <span ref={ref} style={{ position: "relative", display: "inline-flex" }}>
        {btn("Akkaunt", () => setMenu((v) => !v), { icon: null, testId: "card-acc-menu" })}
        {menu && (
          <div role="menu" data-testid="card-acc-menu-list" style={{ position: "absolute", right: 0, top: "calc(100% + 6px)", zIndex: 30, minWidth: 240, background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 12, padding: 6, boxShadow: "0 16px 40px rgba(0,0,0,.35)" }}>
            {[[<ArrowLeftRight size={15} key="i" />, "Almashtirish", "boshqa Telegram akkaunt", () => { setMenu(false); onLink("swap"); }, "card-acc-swap"],
              [<RefreshCw size={15} key="i" />, "Yangilash", "CardXabar'ni qayta o'qish", () => { setMenu(false); onSync(); }, "card-acc-sync"],
              ...(connected ? [[<LogOut size={15} key="i" />, "Uzish", "yozilgan yozuvlar qoladi", () => { setMenu(false); onUnlink(); }, "card-acc-unlink", true]] : [])].map(([ic, l, d, fn, tid, danger]) => (
              <button key={l} type="button" role="menuitem" onClick={fn} data-testid={tid}
                style={{ display: "flex", width: "100%", gap: 10, alignItems: "center", border: 0, background: "none", color: danger ? THEME.rose : THEME.text, fontFamily: "inherit", fontSize: 13.5, fontWeight: 500, padding: "9px 10px", borderRadius: 8, cursor: "pointer", textAlign: "left" }}>
                {ic}<span>{l}<small style={{ display: "block", color: THEME.muted, fontSize: 11.5, fontWeight: 400 }}>{d}</small></span>
              </button>
            ))}
          </div>
        )}
      </span>
    );
  } else if (connected) {
    tone = pill("CardXabar topilmadi", THEME.amberText, THEME.amberBg);
    sub = "Bu akkauntda @CardXabar boti bilan chat yo'q — botga kartani qo'shing yoki boshqa akkauntni ulang";
    actions = <>{btn(syncing ? "O'qilmoqda…" : "Yangilash", onSync, { icon: <RefreshCw size={15} className={syncing ? "uvix-spin" : ""} />, disabled: syncing })}{btn("Boshqa akkaunt", () => onLink("swap"), { primary: true, testId: "card-acc-swap" })}{btn("Uzish", onUnlink, { testId: "card-acc-unlink" })}</>;
  } else {
    tone = pill("Sessiya uzilgan", THEME.roseText || THEME.rose, THEME.roseBg);
    sub = `Telegram sessiyasi tugagan${account?.message ? ` (${account.message})` : ""} — qayta ulang`;
    actions = btn("Qayta ulash", () => onLink("re"), { primary: true, testId: "card-acc-relink" });
  }
  return (
    <div data-testid="card-account" style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "12px 14px", border: `1px solid ${THEME.border}`, borderRadius: 16, background: THEME.card }}>
      <span style={{ width: 40, height: 40, borderRadius: "50%", background: "#2AABEE", color: "#fff", display: "grid", placeItems: "center", flexShrink: 0 }}><Send size={18} /></span>
      <div style={{ flex: 1, minWidth: 180 }}>
        <div style={{ fontSize: 14.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</div>
        <div style={{ fontSize: 12.5, color: THEME.muted, marginTop: 2 }}>{sub}</div>
      </div>
      {tone}
      <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>{actions}</span>
    </div>
  );
}

// ---------- 165: oy hisobi va kalendar ----------
// O'tgan oydan (oy boshidagi kartadagi qoldiq) + Kirim − Chiqim = Hozirgi (oy oxiridagi) qoldiq. Har karta alohida, keyin qo'shiladi.
export function monthBalance(items, from, to, onlyCard) {
  const signed = (t) => (t.dir === "in" ? 1 : -1) * (Number(t.amount) || 0);
  const byCard = new Map();
  for (const t of items || []) {
    if (!t || (onlyCard && t.card !== onlyCard)) continue;
    const k = t.card || "";
    if (!byCard.has(k)) byCard.set(k, []);
    byCard.get(k).push(t);
  }
  let open = 0, close = 0, tin = 0, tout = 0, nIn = 0, nOut = 0, known = false;
  for (const list of byCard.values()) {
    const asc = [...list].sort((a, b) => String(a.at).localeCompare(String(b.at)));
    const inM = asc.filter((t) => new Date(t.at) >= from && new Date(t.at) < to);
    const before = asc.filter((t) => new Date(t.at) < from && t.balance != null);
    inM.forEach((t) => { if (t.dir === "in") { tin += Number(t.amount) || 0; nIn++; } else { tout += Number(t.amount) || 0; nOut++; } });
    const withBal = inM.filter((t) => t.balance != null);
    let o = null;
    if (before.length) o = Number(before[before.length - 1].balance);
    else if (withBal.length) o = Number(withBal[0].balance) - signed(withBal[0]); // birinchi xabardan orqaga hisob
    if (o == null) continue;
    known = true;
    const c = withBal.length ? Number(withBal[withBal.length - 1].balance) : o;
    open += o; close += c;
  }
  const calc = open + tin - tout;
  const diff = Math.round((close - calc) * 100) / 100;
  return { known, open, close, tin, tout, nIn, nOut, calc, diff: Math.abs(diff) < 1 ? 0 : diff };
}
function MonthBalance({ b, isMobile }) {
  const cell = (label, value, sub, color) => (
    <div style={{ padding: "12px 14px", minWidth: 0, borderRight: `1px solid ${THEME.border}` }}>
      <div style={{ fontSize: 12, color: THEME.muted }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 700, fontFamily: THEME.fontNum, color: color || THEME.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 2 }}>{value}</div>
      <div style={{ fontSize: 11, color: THEME.dim, marginTop: 1 }}>{sub}</div>
    </div>
  );
  return (
    <>
      <div data-testid="card-month" style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2, minmax(0,1fr))" : "repeat(4, minmax(0,1fr))", background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 14, overflow: "hidden" }}>
        {cell("O'tgan oydan", b.known ? sum(b.open) : "—", "oy boshidagi qoldiq")}
        {cell("+ Kirim", `+${sum(b.tin)}`, `${b.nIn} ta`, THEME.greenText)}
        {cell("− Chiqim", `−${sum(b.tout)}`, `${b.nOut} ta`, THEME.roseText)}
        {cell("= Qoldiq", b.known ? `${sum(b.close)} so'm` : "—", "kartadagi (CardXabar)")}
      </div>
      {b.known && (b.diff === 0
        ? <div data-testid="card-month-check" data-ok="1" style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, lineHeight: 1.45, borderRadius: 12, padding: "9px 12px", background: THEME.greenBg, color: THEME.greenText }}><Check size={15} style={{ flexShrink: 0, marginTop: 2 }} /><span><b>Mos:</b> {sum(b.open)} + {sum(b.tin)} − {sum(b.tout)} = {sum(b.calc)} — kartadagi qoldiq bilan bir xil.</span></div>
        : <div data-testid="card-month-check" data-ok="0" style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, lineHeight: 1.45, borderRadius: 12, padding: "9px 12px", background: THEME.amberBg, color: THEME.amberText }}><b style={{ flexShrink: 0 }}>!</b><span><b>Farq {b.diff > 0 ? "+" : "−"}{sum(Math.abs(b.diff))} so'm:</b> hisob {sum(b.calc)}, kartada {sum(b.close)}. Qaysidir xabar CardXabar'dan kelmagan bo'lishi mumkin — «Akkaunt → Yangilash»ni bosing yoki bank ko'chirmasi bilan solishtiring.</span></div>)}
    </>
  );
}
const WD = ["Du", "Se", "Cho", "Pa", "Ju", "Sha", "Ya"];
const short = (n) => { const a = Math.abs(n); return a >= 1e6 ? `${String(Math.round(a / 1e5) / 10).replace(".", ",")} mln` : a >= 1e3 ? `${Math.round(a / 1e3)} ming` : sum(a); };
function CalendarGrid({ ym, items, selDay, onPick, isMobile, marks = null, only = "" }) {
  const [y, m] = ym;
  const days = new Date(y, m + 1, 0).getDate(), lead = (new Date(y, m, 1).getDay() + 6) % 7;
  const today = localDateStr(new Date());
  const byDay = new Map();
  for (const t of items) { const k = dayKey(t.at); const d = byDay.get(k) || { i: 0, o: 0, open: 0 }; if (t.dir === "in") d.i += t.amount; else d.o += t.amount; if (isOpen(t)) d.open++; byDay.set(k, d); }
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= days; d++) cells.push(`${y}-${pad(m + 1)}-${pad(d)}`);
  while (cells.length % 7) cells.push(null);
  return (
    <div data-testid="card-calendar" style={{ background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 14, overflow: "hidden" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0,1fr))", borderBottom: `1px solid ${THEME.border}` }}>
        {WD.map((w) => <span key={w} style={{ textAlign: "center", fontSize: 11.5, color: THEME.muted, padding: "7px 0" }}>{w}</span>)}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0,1fr))" }}>
        {cells.map((k, i) => {
          const d = k && byDay.get(k);
          const sel = k === selDay;
          const om = k && marks?.get(k), dim = only && k && !(om && om[only]);
          return (
            <button key={k || `e${i}`} type="button" disabled={!k} onClick={() => k && onPick(k)} data-day={k || undefined}
              style={{ opacity: dim ? 0.35 : 1, position: "relative", minHeight: isMobile ? 58 : 78, border: 0, borderRight: (i + 1) % 7 ? `1px solid ${THEME.border}` : 0, borderBottom: `1px solid ${THEME.border}`, padding: isMobile ? "4px 3px" : "6px 7px",
                background: sel ? THEME.blueBg : "transparent", outline: sel ? `2px solid ${THEME.blue}` : "none", outlineOffset: -2, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 1, cursor: k ? "pointer" : "default", fontFamily: "inherit", color: THEME.text, minWidth: 0, textAlign: "left", opacity: k ? 1 : 0.3 }}>
              {k && <span style={{ fontSize: 12, fontWeight: 600, padding: k === today ? "0 6px" : 0, borderRadius: 7, background: k === today ? THEME.blue : "transparent", color: k === today ? "#fff" : THEME.text }}>{Number(k.slice(8))}</span>}
              {k && marks && (om ? <span style={{ position: "absolute", top: isMobile ? 3 : 6, right: isMobile ? 3 : 6 }}><DayMarks x={om} /></span> : d && k <= today ? <span style={{ position: "absolute", top: isMobile ? 3 : 6, right: isMobile ? 3 : 6 }}><DayClean /></span> : null)}
              {d?.i > 0 && <span style={{ fontSize: isMobile ? 10 : 11.5, fontWeight: 600, color: THEME.greenText, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>+{isMobile ? short(d.i) : sum(d.i)}</span>}
              {d?.o > 0 && <span style={{ fontSize: isMobile ? 10 : 11.5, fontWeight: 600, color: THEME.roseText, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>−{isMobile ? short(d.o) : sum(d.o)}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
