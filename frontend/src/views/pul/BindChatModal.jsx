// BindChatModal.jsx — 180: Pul → Kirimlar (kalendar kuni yoki «Bog'lash») → kun bo'yicha bog'lash oynasi.
// Chapda — shu kunning bog'lanmagan pullari; o'rtada — shu kuni yozishgan chatlar (tanlangan pul summasini yozganlar tepada —
// faqat TAKLIF); o'ngda — tanlangan chatning o'sha kungi suhbati, kunning pullari xabarlar orasida belgilangan.
// Pastda: buyurtmani tanlash (eng mosi oldindan) yoki «＋ Yangi buyurtma (shu puldan)» → «✓ Bog'lash». «Bekor qilish» 7 soniya.
// Chiqim uchun ham shu oyna: buyurtma yoki «Umumiy» + kategoriya → «✓ Bog'lash».
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Plus, Search, X } from "lucide-react";
import { C } from "../crm/chatPalette.js";
import { FolderRail } from "../crm/TgFolders.jsx";
import { PeriodPicker, useChatPeriod } from "../crm/ChatPeriod.jsx";
import { buildCustomers, custKey } from "../../lib/customers.js";
import { orderDebt } from "../../lib/finance.js";
import { lineOfOrder } from "../../lib/lines.js";
import { fmt, localDateStr, uid } from "../../lib/format.js";
import { bulkMarkCardTx, convertQuote, fetchChatAround, fetchPayCandidates, fetchTelegramChats, fetchTelegramFolders, fetchTgMedia, linkCashIncome, searchChatMessages, splitCardTx, splitCashIncome, unlinkCashIncome } from "../../storage.js";
import Avatar from "../../components/Avatar.jsx";
import { Lightbox } from "../crm/ChatConversation.jsx";
import { recentCats } from "./QuickExpense.jsx";

const hm = (iso) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const MON = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const dayTitle = (d) => { const [, m, dd] = d.split("-").map(Number); return `${dd}-${MON[m - 1]}`; };
const shortDay = (d) => { const [, m, dd] = d.split("-").map(Number); return `${dd}-${MON[m - 1].slice(0, 3)}`; };
const addDay = (d, n) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + n); return localDateStr(x); };
const dayOf = (t) => localDateStr(new Date(t.at));
const FILTERS = [["day", "Shu kuni"], ["amount", "Summa yozganlar"], ["photo", "📷 Rasm"], ["all", "Hammasi"]];
const chatCatKey = (chatId) => `uvix:chatCat:${chatId}`;
// 182: kim bilan gaplashilgan — chat ro'yxatida va sarlavhada belgi
// Ranglar mavzuga qarab (chat palitrasi) — chizish paytida olinadi
const ROLE = () => ({ supplier: ["Ta'minotchi", C.noteBg, C.noteHead], employee: ["Usta", `${C.green}26`, C.green], customer: ["Mijoz", C.selected, C.link] });
const RoleTag = ({ role, extra }) => { const r = ROLE()[role]; return r ? <span data-role={role} style={{ fontSize: 10.5, fontWeight: 700, padding: "1px 6px", borderRadius: 5, background: r[1], color: r[2], whiteSpace: "nowrap", flexShrink: 0 }}>{r[0]}{extra || ""}</span> : null; };

export function BindChatModal({ items: itemsProp, startId, startDay, startMode = "one", orders, leads, customerProfiles, categories = {}, transactions = [], currentUser,
  onLinkPay, onConfirmCard, onSaveTx, onDeletePayment, onDeleteTxIds, onConfirmPayments, onCardItems, onTransfers, onServerChange, onClose }) {
  // Oyna ochilgandagi ro'yxat saqlanadi — bog'langan pul chiziladi (yo'qolmaydi); yangi kelganlar qo'shiladi
  const [snap, setSnap] = useState(itemsProp);
  useEffect(() => { setSnap((cur) => { const have = new Set(cur.map((x) => x.id)); const add = itemsProp.filter((x) => !have.has(x.id)); return add.length ? [...cur, ...add] : cur; }); }, [itemsProp]);
  const itemsIn = snap;
  const [day, setDay] = useState(() => startDay || (itemsIn.find((t) => t.id === startId) ? dayOf(itemsIn.find((t) => t.id === startId)) : itemsIn[0] ? dayOf(itemsIn[0]) : localDateStr(new Date())));
  const [done, setDone] = useState(() => new Set());
  const dayItems = useMemo(() => itemsIn.filter((t) => dayOf(t) === day).sort((a, b) => String(a.at).localeCompare(String(b.at))), [itemsIn, day]);
  const [payId, setPayId] = useState(startId || null);
  const t = dayItems.find((x) => x.id === payId) || dayItems.find((x) => !done.has(x.id)) || dayItems[0] || null;
  const isIn = (t?.dir || itemsIn[0]?.dir) !== "out";
  const range = useMemo(() => ({ from: new Date(`${day}T00:00:00`).toISOString(), to: new Date(`${addDay(day, 1)}T00:00:00`).toISOString() }), [day]);
  const daysWith = useMemo(() => [...new Set(itemsIn.filter((x) => !done.has(x.id)).map(dayOf))].sort(), [itemsIn, done]);
  const [chats, setChats] = useState([]);
  const [cands, setCands] = useState(null);
  // 195: Telegram papkalari (masalan «Dekabr» mijozlari) — oxirgi tanlangan papka eslab qolinadi
  const [filter, setFilter] = useState("day");
  // 195: Telegram papkalari — chap tomonda tik ustun (Chatlar bo'limidagidek); oxirgi tanlangani eslab qolinadi
  const [folders, setFolders] = useState([]);
  const [fid, setFid] = useState(() => { try { return Number(localStorage.getItem("uvix:bindFolder") || 0); } catch { return 0; } });
  const [q, setQ] = useState("");
  const [hits, setHits] = useState([]);
  const [sel, setSel] = useState(null);
  const [msgs, setMsgs] = useState(null);
  const [lightbox, setLightbox] = useState(null);
  const [orderSel, setOrderSel] = useState(null); // order.id | "new" | "common"
  const [other, setOther] = useState(null); // «Boshqa…» qidiruvidan tanlangan buyurtma
  const [otherQ, setOtherQ] = useState("");
  const [nf, setNf] = useState({ title: "", price: "", line: "UVIXPRINT" });
  const [cat, setCat] = useState("");
  const [proof, setProof] = useState(null); // 182: dalil — chatdagi faktura / chek rasmi (url)
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState(null);
  // 194: naqd kirimni chat asosida taqsimlash — ulushlar ro'yxati, suhbat kuni (‹ ›)
  const [mode, setMode] = useState(startMode === "split" ? "split" : "one");
  const [alloc, setAlloc] = useState([]);
  const [splitAmt, setSplitAmt] = useState("");
  const [convDay, setConvDay] = useState(null);
  const [err, setErr] = useState("");
  const convRef = useRef(null);

  useEffect(() => { fetchTelegramChats().then(setChats).catch(() => setChats([])); }, []);
  useEffect(() => { fetchTelegramFolders().then((f) => setFolders(f || [])).catch(() => {}); }, []);
  const folder = fid ? folders.find((x) => x.id === fid && x.kind !== "all") || null : null;
  useEffect(() => { if (folders.length && fid && !folder) pickFolder(0); }, [folders.length]); // eslint-disable-line react-hooks/exhaustive-deps
  function pickFolder(id) { setFid(id); setQ(""); try { if (id) localStorage.setItem("uvix:bindFolder", String(id)); else localStorage.removeItem("uvix:bindFolder"); } catch { /* */ } }
  const per = useChatPeriod("uvix:bindPeriod"); // 197: davr filtri
  const pickFilter = (k) => { setFilter(k); setQ(""); if (fid) pickFolder(0); if (per.range) per.setPeriod("all"); };
  const leadByChat = useMemo(() => { const m = new Map(); (leads || []).forEach((l) => { if (l.telegramChatId && !m.has(String(l.telegramChatId))) m.set(String(l.telegramChatId), l); }); return m; }, [leads]);
  const customers = useMemo(() => buildCustomers(orders || [], leads || [], customerProfiles || []), [orders, leads, customerProfiles]);
  const chatInfo = (chatId) => {
    const c = chats.find((x) => String(x.chatId) === String(chatId));
    const lead = leadByChat.get(String(chatId));
    return { chatId: String(chatId), name: lead?.customer || c?.name || "Noma'lum", username: lead?.telegramUsername || c?.username || "", phone: lead?.phone || (c?.phone ? `+${String(c.phone).replace(/^\+/, "")}` : ""), lead, lastDate: c?.lastDate, lastText: c?.lastText || "" };
  };
  const customerOf = (info) => {
    if (!info) return null;
    const tg = String(info.username || "").replace(/^@/, "").toLowerCase(), k = custKey(info.lead?.customer || info.name), ph = String(info.phone || "").replace(/\D/g, "").slice(-9);
    return customers.find((c) => info.lead && c.leads.some((l) => l.id === info.lead.id))
      || (tg && customers.find((c) => c.telegram === tg))
      || (ph && customers.find((c) => String(c.phone || "").replace(/\D/g, "").slice(-9) === ph))
      || (k && customers.find((c) => c.keys.includes(k))) || null;
  };

  // Pul (yoki kun) almashganda — shu kuni yozishgan chatlar, tanlangan pulga qarab saralangan
  useEffect(() => {
    if (!t) { setCands([]); return; }
    setCands(null); setErr("");
    const r = filter === "amount" ? { from: new Date(Date.parse(range.from) - 2 * 86400000).toISOString(), to: new Date(Date.parse(range.to) + 86400000).toISOString() } : range;
    fetchPayCandidates(t.at, t.amount, 2, r, t.dir === "out" ? "out" : "in").then((list) => {
      setCands(list);
      const best = list[0];
      setSel((cur) => (best && best.amountHit ? String(best.chatId) : cur && list.some((c) => String(c.chatId) === cur) ? cur : null));
    }).catch((e) => { setCands([]); setErr(e.message); });
  }, [t?.id, filter, day]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) { setHits([]); return undefined; }
    const h = setTimeout(() => searchChatMessages(s).then(setHits).catch(() => setHits([])), 300);
    return () => clearTimeout(h);
  }, [q]);

  // Tanlangan chat — shu kungi xabarlar
  useEffect(() => {
    if (!sel) { setMsgs(null); return; }
    setMsgs(null);
    const cd = convDay && t?.src === "cash" && mode === "split" ? convDay : null;
    const rg = cd ? { from: new Date(`${cd}T00:00:00`).toISOString(), to: new Date(`${addDay(cd, 1)}T00:00:00`).toISOString() } : range;
    fetchChatAround(sel, cd ? rg.from : t?.at || range.from, rg).then((m) => { setMsgs(m); setTimeout(() => { const el = convRef.current?.querySelector("[data-paymark='on']"); if (el) el.scrollIntoView({ block: "center" }); }, 40); }).catch(() => setMsgs([]));
  }, [sel, day, convDay, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  // 181: serverga hali yuklanmagan rasmlar — oyna ochilganda o'zi yuklanadi (bittadan, ko'pi bilan 20 ta)
  useEffect(() => {
    if (!sel || !msgs) return undefined;
    const todo = msgs.filter((m) => m.mediaType === "photo" && !m.mediaUrl && m.lazy && m.tgId && !m.failed).slice(0, 20);
    if (!todo.length) return undefined;
    let alive = true;
    (async () => {
      for (const m of todo) {
        if (!alive) return;
        let patch;
        try { const r = await fetchTgMedia(sel, m.tgId); patch = r?.mediaUrl ? { mediaUrl: r.mediaUrl, lazy: undefined } : { failed: true }; } catch { patch = { failed: true }; }
        if (!alive) return;
        setMsgs((list) => (list || []).map((x) => (x.id === m.id ? { ...x, ...patch } : x)));
      }
    })();
    return () => { alive = false; };
  }, [sel, msgs && msgs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const el = convRef.current?.querySelector("[data-paymark='on']"); if (el) el.scrollIntoView({ block: "center", behavior: "smooth" }); }, [t?.id]);

  const info = sel ? chatInfo(sel) : null;
  const cust = customerOf(info);
  const custOrders0 = useMemo(() => (cust?.orders || []).filter((o) => !o.deletedAt).sort((a, b) => String(b.date).localeCompare(String(a.date))), [cust]);
  // 191: naqd — chat tanlanmasa ham bo'ladi: shu kassaning barcha qarzdor buyurtmalari (summasi mosi tepada)
  const cashNoChat = t?.src === "cash" && !sel;
  const custOrders = useMemo(() => (cashNoChat ? (orders || []).filter((o) => o && !o.deletedAt).sort((a, b) => String(b.date).localeCompare(String(a.date))) : custOrders0), [cashNoChat, orders, custOrders0]);
  const pendingSame = (o) => t && (o.payments || []).find((p) => p && !p.deletedAt && !p.fact && p.paymentType === (t.src === "cash" ? "naqd" : "karta") && Math.round(Number(p.amount)) === Math.round(t.amount));
  const debtOrders = useMemo(() => {
    if (!t) return [];
    const amt = Math.round(t.amount);
    const rank = (o) => (pendingSame(o) ? 0 : Math.round(orderDebt(o)) === amt ? 1 : orderDebt(o) >= amt ? 2 : 3);
    return custOrders.filter((o) => (orderDebt(o) > 0 || pendingSame(o)) && (t?.src !== "cash" || lineOfOrder(o) === t.line)).sort((a, b) => rank(a) - rank(b) || String(b.date).localeCompare(String(a.date)));
  }, [custOrders, t?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const outOrders = custOrders.slice(0, 6);
  const cand = sel ? (cands || []).find((c) => String(c.chatId) === String(sel)) || null : null;
  // 182: shu chat bilan avval bog'langan rasxodlar — qaysi kategoriya ko'p tanlangan
  const chatCats = useMemo(() => {
    if (!sel) return [];
    const n = new Map();
    for (const x of transactions || []) if (x && !x.deletedAt && String(x.telegramChatId || "") === String(sel) && x.category) n.set(x.category, (n.get(x.category) || 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  }, [sel, transactions]);
  const empCat = Object.keys(categories || {}).find((c) => /xodim|ish haqi|oylik/i.test(c)) || "";
  useEffect(() => {
    setOther(null); setOtherQ(""); setCat("");
    setProof(cand?.proof?.url || null);
    if (t && !isIn && sel) {
      const ls = (() => { try { return localStorage.getItem(chatCatKey(sel)) || ""; } catch { return ""; } })();
      setCat(chatCats[0] || (cand?.role === "employee" ? empCat : "") || ls || "");
    }
    if (!t) return;
    if (isIn && t.src === "cash") setOrderSel((debtOrders[0] && (sel || Math.round(orderDebt(debtOrders[0])) === Math.round(t.amount) || pendingSame(debtOrders[0])) ? debtOrders[0].id : sel ? "new" : null));
    else if (isIn) setOrderSel(debtOrders[0]?.id || (cust || sel ? "new" : null));
    else setOrderSel(outOrders.find((o) => o.prodStage !== "delivered")?.id || "common");
    setNf((f) => ({ ...f, title: "", price: "", line: t.src === "cash" ? t.line : cust?.orders?.[0] ? lineOfOrder(cust.orders[0]) : "UVIXPRINT" }));
  }, [sel, t?.id, cust?.orders?.length, cand?.chatId]); // eslint-disable-line react-hooks/exhaustive-deps

  // O'rtadagi ro'yxat
  const list0 = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length >= 2) {
      const byName = chats.filter((c) => { const i = chatInfo(c.chatId); return `${i.name} ${i.username}`.toLowerCase().includes(s); }).slice(0, 30).map((c) => ({ chatId: String(c.chatId), sub: c.lastText || "", date: c.lastDate }));
      const byMsg = hits.filter((h) => !byName.some((x) => x.chatId === String(h.chatId))).map((h) => ({ chatId: String(h.chatId), sub: `💬 ${h.text}`, date: h.date }));
      return [...byName, ...byMsg];
    }
    if (folder) {
      const f = folder;
      const byId = new Map(chats.map((c) => [String(c.chatId), c]));
      const cmap = new Map((cands || []).map((c) => [String(c.chatId), c]));
      return (f?.chatIds || []).map(String).map((id) => { const c = byId.get(id) || {}, k = cmap.get(id); return { chatId: id, sub: c.lastText || "", date: c.lastDate, amountHit: k?.amountHit, role: k?.role }; });
    }
    if (filter === "all") return [...chats].sort((a, b) => String(b.lastDate || "").localeCompare(String(a.lastDate || ""))).slice(0, 100).map((c) => ({ chatId: String(c.chatId), sub: c.lastText || "", date: c.lastDate }));
    const l = (cands || []).filter((c) => (filter === "amount" ? c.amountHit : filter === "photo" ? c.photo : true));
    return l.map((c) => { const h = c.hits[c.hits.length - 1] || c.last || {}; return { chatId: String(c.chatId), sub: `${h.out ? "Siz: " : ""}${h.text || ""}`, date: h.date, amountHit: c.amountHit, role: c.role }; });
  }, [q, hits, filter, cands, chats, leadByChat, folder]);
  const list = useMemo(() => {
    if (!per.range || !per.active) return list0;
    if (q.trim().length >= 2 || folder) return list0.filter((x) => per.active.has(String(x.chatId)));
    const byId = new Map(chats.map((c) => [String(c.chatId), c]));
    const cmap = new Map((cands || []).map((c) => [String(c.chatId), c]));
    return [...per.active.values()].sort((a, b) => String(b.last).localeCompare(String(a.last))).slice(0, 300)
      .map((a) => { const id = String(a.chatId), c = byId.get(id) || {}, k = cmap.get(id); return { chatId: id, sub: c.lastText || `${a.n} ta xabar`, date: a.last, amountHit: k?.amountHit, role: k?.role }; });
  }, [list0, per.range, per.active, q, folder, chats, cands]); // eslint-disable-line react-hooks/exhaustive-deps // eslint-disable-line react-hooks/exhaustive-deps

  const lastCat = sel ? (() => { try { return localStorage.getItem(chatCatKey(sel)) || ""; } catch { return ""; } })() : "";
  const recent = recentCats(transactions, 4);
  const catList = [...new Set([...chatCats, cand?.role === "employee" ? empCat : "", lastCat, ...recent, ...Object.keys(categories || {})].filter(Boolean))].slice(0, 12);
  const otherList = useMemo(() => { const s = otherQ.trim().toLowerCase(); if (s.length < 2) return []; return (orders || []).filter((o) => !o.deletedAt && `${o.orderNumber} ${o.customer} ${o.phone || ""}`.toLowerCase().includes(s)).slice(0, 8); }, [otherQ, orders]);

  const chosen = orderSel === "other" ? other : orderSel && !["new", "common"].includes(orderSel) ? (custOrders.find((o) => o.id === orderSel) || null) : null;
  const priceN = Number(String(nf.price).replace(/\D/g, "")) || 0;
  const canBind = !!t && !done.has(t.id) && !busy && (isIn ? (orderSel === "new" ? !!(info || nf.title) && priceN >= Math.round(t.amount) && !!(nf.title || "").trim() : !!chosen) : !!cat && (orderSel !== "other" || !!other));

  function markDone(id) {
    setDone((s) => new Set([...s, id]));
    const next = dayItems.find((x) => x.id !== id && !done.has(x.id));
    setPayId(next?.id || id);
  }
  const fact = () => ({ by: "card", ref: t.id, card: t.card || "", at: new Date().toISOString(), who: currentUser?.name || "" });
  async function bind() {
    if (!canBind) return;
    setBusy(true); setErr("");
    const cur = t;
    try {
      if (cur.src === "cash") { // 191: naqd «Boshqa kirim» → buyurtma to'lovi (server bitta yozuvda)
        const o = chosen;
        if (orderSel === "new") { // 192: yangi mijoz — buyurtma va to'lov bitta yozishda; bekor qilinsa buyurtma ham ketadi (dublikat qolmaydi)
          const r = await splitCashIncome(cur.cashId, [{ new: { customer: info?.lead?.customer || info?.name || "Mijoz", title: nf.title.trim(), price: priceN, date: dayOf(cur), telegramChatId: info?.chatId || "", telegramUsername: info?.username || "", leadId: info?.lead?.id || "", phone: info?.phone || "" }, amount: Math.round(cur.amount) }]);
          if (r.orders?.length) onServerChange?.({ orders: r.orders });
          if (r.transfers) onTransfers?.(r.transfers);
          setUndo({ id: cur.id, label: `+${fmt(cur.amount)} naqd → yangi buyurtma ${r.split[0].orderNumber}`, n: Date.now(), run: async () => { const u = await unlinkCashIncome(cur.cashId); if (u.orders?.length) onServerChange?.({ orders: u.orders }); if (u.transfers) onTransfers?.(u.transfers); } });
          markDone(cur.id); setBusy(false);
          return;
        }
        const r = await linkCashIncome(cur.cashId, o.id);
        if (r.order) onServerChange?.({ orders: [r.order] });
        if (r.transfers) onTransfers?.(r.transfers);
        setUndo({ id: cur.id, label: `+${fmt(cur.amount)} naqd → ${o.orderNumber} · ${o.customer}${r.confirmed ? " (CRM'dagi to'lov tasdiqlandi)" : ""}`, n: Date.now(), run: async () => { const u = await unlinkCashIncome(cur.cashId); if (u.order) onServerChange?.({ orders: [u.order] }); if (u.transfers) onTransfers?.(u.transfers); } });
      } else if (isIn && orderSel === "new") {
        const r = await convertQuote({ customer: info?.lead?.customer || info?.name || "Mijoz", ...(info?.lead ? { leadId: info.lead.id } : {}), telegramChatId: info?.chatId, telegramUsername: info?.username, phone: info?.phone,
          subcategory: nf.line, title: nf.title.trim(), items: [{ id: "i1", unit: "lump", title: nf.title.trim(), price: priceN }], payments: [{ amount: Math.round(cur.amount), paymentType: "karta" }], force: true,
          fact: { ref: cur.id, card: cur.card || "", date: dayOf(cur) } });
        const o = r.order;
        onServerChange?.({ lead: r.lead, orders: [o] });
        if (r.card) onCardItems?.([r.card]); // bog'lanishni server o'sha yozishning o'zida qo'ygan
        setUndo({ id: cur.id, label: `+${fmt(cur.amount)} → yangi buyurtma ${o.orderNumber}`, n: Date.now(), run: async () => { const u = await splitCardTx(cur.id, []); onServerChange?.({ orders: u.orders }); onCardItems?.([u.item]); } });
      } else if (isIn) {
        const o = chosen, p0 = pendingSame(o);
        if (p0) {
          await onConfirmCard([{ orderId: o.id, paymentId: p0.id, card: cur, order: o }]);
          setUndo({ label: `+${fmt(cur.amount)} → ${o.orderNumber} · ${o.customer} (CRM'dagi to'lov tasdiqlandi)`, n: Date.now(), run: async () => { onConfirmPayments?.([{ orderId: o.id, paymentId: p0.id, fact: null }]); onCardItems?.(await bulkMarkCardTx([{ id: cur.id, patch: { orderId: null, paymentId: null, label: null } }])); } });
        } else {
          const p = { id: uid(), amount: Math.round(cur.amount), date: dayOf(cur), paymentType: "karta", comment: `Karta${cur.card ? ` ••${cur.card}` : ""} · ${cur.merchant || cur.kind || "Karta"}`, createdBy: currentUser?.name || "", createdAt: new Date().toISOString(), fact: fact() };
          onCardItems?.(await bulkMarkCardTx([{ id: cur.id, patch: { orderId: o.id, paymentId: p.id, label: `${o.orderNumber || ""} · ${o.customer || ""}`.trim(), personal: false } }]));
          onLinkPay(o.id, [p]); // avval belgi: pul band bo'lsa server rad etadi va to'lov yozilmaydi
          setUndo({ label: `+${fmt(cur.amount)} → ${o.orderNumber} · ${o.customer}`, n: Date.now(), run: async () => { onDeletePayment?.(o.id, p.id); onCardItems?.(await bulkMarkCardTx([{ id: cur.id, patch: { orderId: null, paymentId: null, label: null } }])); } });
        }
      } else {
        const o = chosen;
        const subs = (categories || {})[cat] || [];
        const tx = { id: uid(), type: "chiqim", date: dayOf(cur), amount: Math.round(cur.amount), paymentType: "karta", category: cat, subcategory: cand?.role === "employee" && subs.includes("Avans") ? "Avans" : "",
          ...(sel ? { telegramChatId: String(sel), counterparty: info?.name || "", ...(cand?.role ? { counterRole: cand.role } : {}) } : {}),
          ...(cand?.emp ? { employeeId: cand.emp.id } : {}), ...(proof ? { proofUrl: proof } : {}),
          line: o ? lineOfOrder(o) : "common", paidFrom: "UVIXPRINT", ...(o ? { relatedOrderId: o.id } : {}),
          note: `${cur.merchant || cur.kind || "Karta"}${cur.card ? ` · karta ••${cur.card}` : ""}${info ? ` · ${info.name}` : ""}`, createdBy: currentUser?.name || "", createdAt: new Date().toISOString(), source: "pul-chat" };
        onSaveTx(tx);
        if (sel) { try { localStorage.setItem(chatCatKey(sel), cat); } catch { /* */ } }
        onCardItems?.(await bulkMarkCardTx([{ id: cur.id, patch: { txId: tx.id, txIds: [tx.id], label: cat + (o ? ` · ${o.orderNumber}` : "") + (info && !o ? ` · ${info.name}` : ""), personal: false, ...(proof ? { proofUrl: proof } : {}) } }]));
        setUndo({ label: `−${fmt(cur.amount)} → ${cat}${o ? ` · ${o.orderNumber}` : ""}`, n: Date.now(), run: async () => { onDeleteTxIds?.([tx.id]); onCardItems?.(await bulkMarkCardTx([{ id: cur.id, patch: { txId: null, txIds: null, label: null } }])); } });
      }
      markDone(cur.id);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  async function personal() {
    if (!t || busy || done.has(t.id) || t.src === "cash") return;
    const cur = t;
    setBusy(true);
    try { onCardItems?.(await bulkMarkCardTx([{ id: cur.id, patch: { personal: true } }])); setUndo({ label: `${fmt(cur.amount)} — shaxsiy`, n: Date.now(), run: async () => onCardItems?.(await bulkMarkCardTx([{ id: cur.id, patch: { personal: false } }])) }); markDone(cur.id); } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  async function runUndo() {
    const u = undo; setUndo(null);
    if (!u?.run) return;
    try {
      await u.run();
      if (u.id) { setDone((s) => { const n = new Set(s); n.delete(u.id); return n; }); setPayId(u.id); } // 191: qaytadan bog'lash mumkin
    } catch (e) { setErr(e.message); }
  }
  useEffect(() => { setAlloc([]); setSplitAmt(""); setConvDay(null); if (t?.src !== "cash") setMode("one"); }, [t?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setConvDay(null); }, [sel]); // yangi chat — yana pul kuni
  // taqsimlashda buyurtma tanlansa — summa: qarz yoki qolgan (kichigi); o'zgartirsa bo'ladi
  useEffect(() => { if (t?.src === "cash" && mode === "split" && chosen) setSplitAmt(String(Math.max(0, Math.min(orderDebt(chosen) - alloc.filter((x) => x.orderId === chosen.id).reduce((a, x) => a + x.amount, 0), Math.round(t.amount) - alloc.reduce((a, x) => a + x.amount, 0))))); }, [chosen?.id, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!undo) return undefined; const h = setTimeout(() => setUndo(null), 7000); return () => clearTimeout(h); }, [undo?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const keyRef = useRef(null);
  keyRef.current = (e) => {
    if (lightbox) { if (e.key === "Escape") setLightbox(null); return; }
    if (e.key === "Escape") return onClose();
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)) return;
    if (e.key === "Enter") { e.preventDefault(); bind(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const i = list.findIndex((x) => x.chatId === sel); const n = list[Math.max(0, Math.min(list.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))]; if (n) setSel(n.chatId); }
  };
  useEffect(() => { const h = (e) => keyRef.current?.(e); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);

  const tMs = t ? Date.parse(t.at) : 0;
  const conv = msgs || [];
  // Suhbat + kunning pullari bitta vaqt chizig'ida
  const timeline = useMemo(() => {
    const out = conv.map((m) => ({ kind: "m", at: m.date, m }));
    if (!convDay || convDay === day) for (const p of dayItems) out.push({ kind: "p", at: p.at, p });
    return out.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  }, [conv, dayItems, convDay, day]);
  const amtStr = t ? fmt(t.amount) : "";
  const splitMode = t?.src === "cash" && mode === "split";
  const allocSum = alloc.reduce((a, x) => a + x.amount, 0);
  const restAmt = t ? Math.round(t.amount) - allocSum : 0;
  const allocOn = (oid) => alloc.filter((x) => x.orderId === oid).reduce((a, x) => a + x.amount, 0);
  const splitN = Number(String(splitAmt).replace(/\D/g, "")) || 0;
  const canAddPart = splitMode && splitN > 0 && splitN <= restAmt && (orderSel === "new" ? !!(info || nf.title) && !!(nf.title || "").trim() && priceN >= splitN : !!chosen && splitN <= orderDebt(chosen) - allocOn(chosen.id));
  function addPart() {
    if (!canAddPart) return;
    const base = { key: `${Date.now()}${Math.random()}`, chatId: sel || null, chatName: info?.name || "", amount: splitN };
    if (orderSel === "new") setAlloc((a) => [...a, { ...base, isNew: true, customer: info?.lead?.customer || info?.name || "Mijoz", title: nf.title.trim(), price: priceN, date: convDay || day,
      telegramChatId: info?.chatId || "", telegramUsername: info?.username || "", leadId: info?.lead?.id || "", phone: info?.phone || "" }]);
    else setAlloc((a) => [...a, { ...base, orderId: chosen.id, orderNumber: chosen.orderNumber, customer: chosen.customer }]);
    setSplitAmt(""); setOrderSel(null); setOther(null); setNf((f) => ({ ...f, title: "", price: "" }));
  }
  async function doSplit() {
    if (!t || !alloc.length || busy) return;
    const cur = t;
    setBusy(true); setErr("");
    try {
      const parts = alloc.map((x) => (x.isNew ? { new: { customer: x.customer, title: x.title, price: x.price, date: x.date, telegramChatId: x.telegramChatId, telegramUsername: x.telegramUsername, leadId: x.leadId, phone: x.phone }, amount: x.amount } : { orderId: x.orderId, amount: x.amount, chatId: x.chatId }));
      const r = await splitCashIncome(cur.cashId, parts);
      if (r.orders?.length) onServerChange?.({ orders: r.orders });
      if (r.transfers) onTransfers?.(r.transfers);
      setUndo({ id: cur.id, label: `${fmt(allocSum)} naqd → ${r.split.length} ta buyurtma${r.rest ? ` · qoldi ${fmt(r.rest.amount)}` : ""}`, n: Date.now(), run: async () => { const u = await unlinkCashIncome(cur.cashId); if (u.orders?.length) onServerChange?.({ orders: u.orders }); if (u.transfers) onTransfers?.(u.transfers); } });
      setAlloc([]); setMode("one");
      markDone(cur.id);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  const btn = (on, extra = {}) => ({ border: `1px solid ${on ? C.blue : C.border}`, background: on ? C.blue : C.hover, color: on ? "#fff" : C.text, borderRadius: 9, padding: "7px 11px", fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap", ...extra });
  const radio = (on, extra = {}) => btn(false, { borderColor: on ? C.blue : C.border, background: on ? `${C.blue}33` : C.hover, color: C.text, ...extra });
  const inp = { border: `1px solid ${C.border}`, background: C.bg, color: C.text, borderRadius: 8, padding: "7px 9px", fontSize: 13, fontFamily: "inherit", outline: "none", minWidth: 0 };
  const dayIdx = daysWith.indexOf(day);
  const prevDay = dayIdx > 0 ? daysWith[dayIdx - 1] : daysWith.filter((d) => d < day).pop();
  const nextDay = daysWith.find((d) => d > day);
  const goDay = (d) => { if (!d) return; setDay(d); setPayId(null); setSel(null); setQ(""); };

  const summary = !t ? null : isIn
    ? (orderSel === "new" ? `→ yangi buyurtma: ${nf.title || "…"}${priceN ? ` · ${fmt(priceN)} · qarz ${fmt(Math.max(0, priceN - t.amount))}` : ""}` : chosen ? `→ ${chosen.orderNumber} · ${chosen.customer}${pendingSame(chosen) ? " · CRM'dagi to'lovni tasdiqlaydi" : ` · qarz ${fmt(orderDebt(chosen))} → ${fmt(Math.max(0, orderDebt(chosen) - t.amount))}`}` : "→ buyurtmani tanlang")
    : `→ ${info ? `${info.name} · ` : ""}${cat || "kategoriyani tanlang"} · ${chosen ? chosen.orderNumber : "Umumiy"}${proof ? " · 🧾 dalil" : ""}`;

  return (
    <div role="dialog" aria-modal="true" aria-label="Pulni bog'lash" data-testid="bind-chat" style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(0,0,0,.55)", display: "grid", placeItems: "center", padding: 10 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div style={{ width: "min(1280px, 100%)", height: "min(860px, 100%)", background: C.panel, color: C.text, borderRadius: 18, overflow: "hidden", display: "flex", flexDirection: "column", boxShadow: C.shadow, border: `1px solid ${C.border}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderBottom: `1px solid ${C.border}`, flexWrap: "wrap" }}>
          <button type="button" onClick={() => goDay(prevDay)} disabled={!prevDay} data-testid="bind-prev-day" style={btn(false, { opacity: prevDay ? 1 : 0.4 })}><ChevronLeft size={14} style={{ verticalAlign: -2 }} /> {prevDay ? shortDay(prevDay) : ""}</button>
          <b data-testid="bind-day" style={{ fontSize: 16 }}>{dayTitle(day)}</b>
          <span style={{ fontSize: 12.5, color: C.muted }}>{dayItems.filter((x) => !done.has(x.id)).length} ta bog'lanmagan · {fmt(dayItems.filter((x) => !done.has(x.id)).reduce((s, x) => s + x.amount, 0))}{cands ? ` · shu kuni ${cands.length} ta chatda yozishilgan` : ""}</span>
          <button type="button" onClick={() => goDay(nextDay)} disabled={!nextDay} data-testid="bind-next-day" style={btn(false, { opacity: nextDay ? 1 : 0.4 })}>{nextDay ? shortDay(nextDay) : ""} <ChevronRight size={14} style={{ verticalAlign: -2 }} /></button>
          {t?.src === "cash" && (
            <span data-testid="bind-mode" style={{ display: "inline-flex", gap: 2, background: C.hover, borderRadius: 9, padding: 2, marginLeft: 8 }}>
              {[["one", "Bitta buyurtmaga"], ["split", "➗ Taqsimlash"]].map(([k, l]) => <button key={k} type="button" data-mode={k} aria-pressed={mode === k} onClick={() => { setMode(k); setOrderSel(null); }} style={{ border: 0, borderRadius: 7, padding: "5px 11px", fontFamily: "inherit", fontSize: 12.5, fontWeight: 700, cursor: "pointer", background: mode === k ? C.blue : "transparent", color: mode === k ? "#fff" : C.text }}>{l}</button>)}
            </span>
          )}
          <button type="button" aria-label="Yopish" onClick={onClose} style={btn(false, { marginLeft: "auto", padding: "5px 8px" })}><X size={15} /></button>
        </div>
        <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: folders.length > 1 ? "minmax(200px, 250px) 76px minmax(220px, 300px) minmax(0, 1fr)" : "minmax(200px, 250px) minmax(220px, 300px) minmax(0, 1fr)" }}>
          {/* 1 — shu kunning pullari */}
          <div style={{ borderRight: `1px solid ${C.border}`, display: "flex", flexDirection: "column", minHeight: 0 }}>
            {splitMode && (
              <div data-testid="split-panel" style={{ padding: "10px 12px", borderBottom: `1px solid ${C.border}`, display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, letterSpacing: ".05em" }}>TAQSIMOT · {fmt(t.amount)}</div>
                <div style={{ height: 8, borderRadius: 5, background: C.hover, overflow: "hidden" }}><i style={{ display: "block", height: "100%", width: `${Math.min(100, (allocSum / (t.amount || 1)) * 100)}%`, background: C.green }} /></div>
                <div data-testid="split-left" style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: C.muted }}><span>taqsimlandi <b style={{ color: C.green }}>{fmt(allocSum)}</b></span><span>qoldi <b style={{ color: restAmt ? "#E0A23A" : C.green }}>{fmt(restAmt)}</b></span></div>
                {alloc.map((x) => (
                  <div key={x.key} data-split-part={x.orderId || "new"} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: x.chatId ? "pointer" : "default" }} onClick={() => x.chatId && setSel(String(x.chatId))} title={x.chatId ? "Asos — shu chat" : "Chatsiz"}>
                    <span>{x.chatId ? "💬" : "·"}</span>
                    <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.isNew ? <><b>＋</b> {x.customer} · {x.title}</> : <>{x.orderNumber} · {x.customer}</>}</span>
                    <b style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(x.amount)}</b>
                    <button type="button" aria-label="Olib tashlash" onClick={(e) => { e.stopPropagation(); setAlloc((a) => a.filter((y) => y.key !== x.key)); }} style={{ border: 0, background: "none", color: C.muted, cursor: "pointer", padding: 0 }}><X size={13} /></button>
                  </div>
                ))}
                {!alloc.length && <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.45 }}>O'rtadan chatni tanlang, suhbatni o'qing, o'ng tomonda buyurtma va summani yozib «＋ Taqsimotga qo'shish».</div>}
                <button type="button" data-testid="split-go" onClick={doSplit} disabled={!alloc.length || busy} style={btn(true, { marginTop: 4, opacity: alloc.length ? 1 : 0.45, cursor: alloc.length ? "pointer" : "default" })}><Check size={14} style={{ verticalAlign: -2 }} /> Taqsimlash ({alloc.length} ta)</button>
                {alloc.length > 0 && restAmt > 0 && <div style={{ fontSize: 11.5, color: C.muted }}>Qolgan {fmt(restAmt)} «Boshqa kirim» bo'lib qoladi</div>}
              </div>
            )}
            <div style={{ padding: "9px 13px 6px", fontSize: 11, fontWeight: 700, color: C.muted, letterSpacing: ".05em" }}>SHU KUNNING PULLARI</div>
            <div className="uvix-scroll" style={{ flex: 1, overflowY: "auto" }} data-testid="bind-pays">
              {dayItems.length === 0 && <div style={{ padding: 13, fontSize: 12.5, color: C.muted }}>Bu kunda bog'lanmagan pul yo'q</div>}
              {dayItems.map((p) => {
                const on = t?.id === p.id, isDone = done.has(p.id);
                return (
                  <button key={p.id} type="button" data-pay={p.id} data-done={isDone ? "1" : undefined} onClick={() => !isDone && setPayId(p.id)}
                    style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, padding: "9px 13px", border: 0, borderTop: `1px solid ${C.border}`, background: on ? "rgba(79,174,78,.16)" : "transparent", boxShadow: on ? `inset 3px 0 0 ${C.green}` : "none",
                      color: C.text, cursor: isDone ? "default" : "pointer", fontFamily: "inherit", textAlign: "left", opacity: isDone ? 0.45 : 1, textDecoration: isDone ? "line-through" : "none" }}>
                    <span style={{ fontSize: 12, color: C.muted, width: 38, flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{hm(p.at)}</span>
                    <span style={{ flex: 1, minWidth: 0, fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.src === "cash" ? `💵 ${p.merchant}` : `${(p.merchant || p.kind || "").replace(/,?\s*UZ$/, "")} ••${p.card}`}</span>
                    <b style={{ fontSize: 13, color: p.dir === "in" ? C.green : C.red, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{p.dir === "in" ? "+" : "−"}{fmt(p.amount)}</b>
                  </button>
                );
              })}
            </div>
          </div>

          {folders.length > 1 && <div data-testid="bind-folders" style={{ display: "flex", minHeight: 0 }}><FolderRail folders={folders} active={folder ? folder.id : 0} onPick={pickFolder} chats={chats} /></div>}
          {/* 2 — shu kuni yozishgan chatlar */}
          <div style={{ borderRight: `1px solid ${C.border}`, display: "flex", flexDirection: "column", minHeight: 0 }}>
            <div style={{ padding: "9px 10px 4px", position: "relative" }}>
              <Search size={14} style={{ position: "absolute", left: 21, top: 19, color: C.muted }} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ism, @username, «1 500», «tashladim»" data-testid="bind-q"
                style={{ width: "100%", boxSizing: "border-box", border: 0, outline: "none", borderRadius: 20, padding: "8px 12px 8px 30px", background: C.bg, color: C.text, fontSize: 12.5, fontFamily: "inherit" }} />
            </div>
            <div style={{ padding: "2px 10px 2px" }}>
              <PeriodPicker value={per.period} onChange={per.setPeriod} count={per.active ? per.active.size : null} testid="bind-period"
                palette={{ text: C.text, muted: C.muted, border: C.border, bg: C.panel, hover: C.hover, blue: C.blue }} />
            </div>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap", padding: "4px 10px 7px" }}>
              {FILTERS.map(([k, l]) => <button key={k} type="button" data-f={k} onClick={() => pickFilter(k)} style={{ border: 0, borderRadius: 999, padding: "3px 8px", fontSize: 11.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", background: filter === k && !q && !folder && !per.range ? C.selected : C.hover, color: filter === k && !q && !folder && !per.range ? C.link : C.muted }}>{l}</button>)}
            </div>
            <div className="uvix-scroll" style={{ flex: 1, overflowY: "auto" }} data-testid="bind-chats">
              {per.loading && <div style={{ padding: 13, fontSize: 12.5, color: C.muted }}>Davr bo'yicha qidirilmoqda…</div>}
              {cands === null && !q && filter !== "all" && !folder && !per.range && <div style={{ padding: 13, fontSize: 12.5, color: C.muted }}>Qidirilmoqda…</div>}
              {cands && !list.length && <div style={{ padding: 13, fontSize: 12.5, color: C.muted, lineHeight: 1.5 }}>Bu kunda hech kim yozmagan. Qidiring yoki «Hammasi».</div>}
              {!isIn && !q.trim() && (
                <button type="button" data-testid="bind-nochat" aria-pressed={!sel} onClick={() => setSel(null)}
                  style={{ width: "calc(100% - 20px)", margin: "4px 10px 8px", textAlign: "left", border: `1px dashed ${!sel ? C.blue : C.border}`, background: !sel ? `${C.blue}22` : "transparent", color: C.text, borderRadius: 10, padding: "8px 10px", fontSize: 12.5, cursor: "pointer", fontFamily: "inherit", lineHeight: 1.4 }}>
                  🧾 <b>Chatsiz — faqat kategoriya</b><div style={{ color: C.muted, fontSize: 11.5 }}>Do'kon, taksi, mayda xarajat — Telegram'da gaplashilmagan</div>
                </button>
              )}
              {list.map((c) => {
                const i = chatInfo(c.chatId), on = sel === c.chatId;
                return (
                  <button key={c.chatId} type="button" data-chat={c.chatId} data-amount-hit={c.amountHit ? "1" : undefined} onClick={() => setSel(c.chatId)}
                    style={{ width: "100%", display: "flex", gap: 9, alignItems: "center", padding: "7px 10px", border: 0, background: on ? C.selected : "transparent", color: C.text, cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
                    <Avatar chatId={i.chatId} name={i.name} size={38} fontSize={14} testId="bind-avatar" />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "flex", gap: 6, alignItems: "baseline" }}><b style={{ flex: 1, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.name}</b><RoleTag role={c.role} /><span style={{ fontSize: 11, color: C.muted }}>{c.date ? hm(c.date) : ""}</span></span>
                      <span style={{ display: "flex", gap: 5, alignItems: "center", fontSize: 12, color: C.muted, overflow: "hidden" }}>
                        {c.amountHit && <span style={{ fontSize: 10.5, fontWeight: 700, padding: "0 5px", borderRadius: 5, background: "rgba(79,174,78,.2)", color: C.green, flexShrink: 0 }}>{amtStr}</span>}
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.sub}</span>
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3 — suhbat + bog'lash */}
          <div style={{ display: "flex", flexDirection: "column", minHeight: 0, minWidth: 0, background: C.bg }}>
            {sel && (
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 14px", background: C.panel, borderBottom: `1px solid ${C.border}` }}>
                <Avatar chatId={sel} name={info.name} size={32} fontSize={13} testId="bind-head-avatar" />
                {splitMode && (() => { const cd = convDay || day; return (
                  <span data-testid="conv-day" style={{ order: 9, display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12.5 }}>
                    <button type="button" data-testid="conv-prev" onClick={() => setConvDay(addDay(cd, -1))} style={btn(false, { padding: "3px 7px" })}><ChevronLeft size={13} /></button>
                    <b>{shortDay(cd)}</b>
                    <button type="button" data-testid="conv-next" onClick={() => setConvDay(addDay(cd, 1))} style={btn(false, { padding: "3px 7px" })}><ChevronRight size={13} /></button>
                  </span>); })()}
                <span style={{ flex: 1, minWidth: 0 }}><b data-testid="bind-chat-name">{info.name}</b> <RoleTag role={cand?.role} extra={cand?.emp ? ` · ${cand.emp.name}` : ""} /><div style={{ fontSize: 12, color: C.muted }}>{info.username ? `@${info.username} · ` : ""}{cust ? (cust.debt > 0 ? `qarz ${fmt(cust.debt)} · ${cust.orders.length} ta buyurtma` : `${cust.orders.length} ta buyurtma · qarzi yo'q`) : "CRM'da buyurtmasi yo'q"}</div></span>
              </div>
            )}
            <div ref={convRef} className="uvix-scroll" style={{ flex: 1, overflowY: "auto", padding: "12px 16px", display: "flex", flexDirection: "column", gap: 6 }}>
              {!sel && <div style={{ margin: "auto", color: C.muted, fontSize: 13.5, textAlign: "center", maxWidth: 360, lineHeight: 1.5 }}>{t?.src === "cash" ? "Naqd kim bergan bo'lsa — o'rtadan chatini tanlang yoki chatsiz: pastda summasi mos qarzdor buyurtmalar." : isIn ? "O'rtadan chatni tanlang — shu kungi suhbat va pul tushgan paytlar shu yerda ko'rinadi" : "Chat tanlasangiz — rasxod shu mijoz buyurtmasiga yoziladi. Chatsiz ham bo'ladi: pastda «Umumiy» + kategoriya."}</div>}
              {sel && msgs === null && <div style={{ color: C.muted, fontSize: 13 }}>Yuklanmoqda…</div>}
              {sel && msgs && timeline.map((x, i) => x.kind === "p" ? (
                <div key={`p${x.p.id}`} data-paymark={x.p.id === t?.id ? "on" : "1"} style={{ alignSelf: "center", margin: "5px 0", fontSize: 11.5, fontWeight: 700, borderRadius: 999, padding: "3px 11px", background: C.panel,
                  color: x.p.id === t?.id ? (x.p.dir === "in" ? C.green : C.red) : C.muted, border: `1px solid ${x.p.id === t?.id ? (x.p.dir === "in" ? C.green : C.red) : C.border}`, textDecoration: done.has(x.p.id) ? "line-through" : "none" }}>
                  {x.p.src === "cash" ? "💵" : "💳"} {hm(x.p.at)} · {x.p.dir === "in" ? "+" : "−"}{fmt(x.p.amount)} {x.p.id === t?.id ? (x.p.src === "cash" ? "naqd yozildi" : x.p.dir === "in" ? "kartaga tushdi" : "kartadan chiqdi") : ""}
                </div>
              ) : (() => {
                const m = x.m, hit = t && (!isIn || !m.out) && String(m.text || "").replace(/[\s.,]/g, "").includes(String(Math.round(t.amount)));
                const nx = timeline[i + 1], runEnd = !m.out && (!nx || nx.kind === "p" || nx.m.out);
                const bubble = (
                  <div key={m.id || i} style={{ alignSelf: m.out ? "flex-end" : "flex-start", maxWidth: m.out ? "72%" : "100%", background: m.out ? C.outBubble : C.inBubble, borderRadius: 12, padding: "6px 10px", fontSize: 13.5, lineHeight: 1.4, boxShadow: hit ? `0 0 0 2px ${C.green}` : "none" }} data-msg-hit={hit ? "1" : undefined}>
                    {m.mediaType === "photo" && m.mediaUrl && <img src={m.mediaUrl} alt="Rasm" data-testid="bind-photo" onClick={() => setLightbox(m.mediaUrl)} style={{ display: "block", maxWidth: 220, maxHeight: 160, borderRadius: 8, marginBottom: m.text ? 4 : 0, cursor: "zoom-in", outline: proof === m.mediaUrl ? `2px solid ${C.green}` : "none", outlineOffset: 1 }} />}
                    {!isIn && !m.out && m.mediaUrl && (m.mediaType === "photo" || m.mediaType === "document") && (
                      <button type="button" data-proof-pick={m.id} aria-pressed={proof === m.mediaUrl} onClick={() => setProof(proof === m.mediaUrl ? null : m.mediaUrl)}
                        style={{ display: "block", marginTop: 4, border: 0, background: "none", padding: 0, color: proof === m.mediaUrl ? C.green : C.muted, fontSize: 11.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
                        {proof === m.mediaUrl ? "☑ Dalil sifatida biriktiriladi" : "☐ Dalil qilish"}
                      </button>
                    )}
                    {m.mediaType === "photo" && !m.mediaUrl && <div data-testid="bind-photo-wait" style={{ color: C.muted, display: "flex", alignItems: "center", gap: 6 }}>{m.lazy && m.tgId && !m.failed ? <><span className="uvix-spin" style={{ width: 12, height: 12, borderRadius: "50%", border: `2px solid ${C.border}`, borderTopColor: C.link, display: "inline-block" }} />Rasm yuklanmoqda…</> : "📷 Rasm"}</div>}
                    {m.mediaType && m.mediaType !== "photo" && <div style={{ color: C.muted }}>📎 {m.fileName || "Fayl"}</div>}
                    {m.text && <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{m.text}</div>}
                    <div style={{ textAlign: "right", fontSize: 10.5, color: C.muted, marginTop: 2 }}>{hm(m.date)}</div>
                  </div>
                );
                if (m.out) return bubble;
                return (
                  <div key={`w${m.id || i}`} style={{ alignSelf: "flex-start", maxWidth: "78%", display: "flex", alignItems: "flex-end", gap: 6 }}>
                    {runEnd ? <Avatar chatId={sel} name={info.name} size={26} fontSize={11} testId="bind-msg-avatar" /> : <span style={{ width: 26, flexShrink: 0 }} />}
                    {bubble}
                  </div>
                );
              })())}
              {sel && msgs && !conv.length && <div style={{ color: C.muted, fontSize: 13, alignSelf: "center" }}>Bu kunda xabar yo'q</div>}
            </div>

            {t && (sel || !isIn || t.src === "cash") && (
              <div data-testid="bind-actions" style={{ background: C.panel, borderTop: `1px solid ${C.border}`, padding: "10px 14px", display: "flex", flexDirection: "column", gap: 7 }}>
                {isIn ? (<>
                  <div style={{ fontSize: 12, color: C.muted }}>Qaysi buyurtmaga:</div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {debtOrders.slice(0, 4).map((o) => <button key={o.id} type="button" data-pick-order={o.id} aria-pressed={orderSel === o.id} onClick={() => setOrderSel(o.id)} style={radio(orderSel === o.id)}>{orderSel === o.id ? "◉" : "○"} {o.orderNumber} · {o.title || o.materialType || "buyurtma"} · {pendingSame(o) ? "CRM'da yozilgan" : `qarz ${fmt(orderDebt(o))}`}</button>)}
                    <button type="button" data-pick-order="other" aria-pressed={orderSel === "other"} onClick={() => setOrderSel("other")} style={radio(orderSel === "other")}>{orderSel === "other" ? "◉" : "○"} Boshqa…</button>
                    {(t.src !== "cash" || sel) && <button type="button" data-pick-order="new" aria-pressed={orderSel === "new"} onClick={() => setOrderSel("new")} style={radio(orderSel === "new", { borderStyle: "dashed" })}>{orderSel === "new" ? "◉" : "○"} ＋ Yangi buyurtma ({splitMode ? "shu chatdan" : "shu puldan"})</button>}
                  </div>
                  {orderSel === "other" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      <input autoFocus value={otherQ} onChange={(e) => setOtherQ(e.target.value)} placeholder="Buyurtma raqami yoki mijoz" style={inp} data-testid="bind-other-q" />
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{otherList.map((o) => <button key={o.id} type="button" data-other-order={o.id} onClick={() => setOther(o)} style={radio(other?.id === o.id)}>{o.orderNumber} · {o.customer} · qarz {fmt(orderDebt(o))}</button>)}</div>
                    </div>
                  )}
                  {orderSel === "new" && (
                    <div data-testid="bind-new" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.6fr) minmax(110px, 0.8fr) auto", gap: 6, alignItems: "center" }}>
                      <input value={nf.title} onChange={(e) => setNf({ ...nf, title: e.target.value })} placeholder="Nima? masalan: Shisha fartuk 3 m" style={inp} data-testid="bind-new-title" />
                      <input value={nf.price} onChange={(e) => { const x = e.target.value.replace(/\D/g, ""); setNf({ ...nf, price: x ? fmt(Number(x)) : "" }); }} inputMode="numeric" placeholder="Narx" style={{ ...inp, textAlign: "right", fontWeight: 700 }} data-testid="bind-new-price" />
                      <span style={{ display: "inline-flex", gap: 4 }}>{[["UVIXPRINT", "UVIX"], ["UVONYX", "ONYX"]].filter(([k]) => t.src !== "cash" || k === t.line).map(([k, l]) => <button key={k} type="button" data-line={k} onClick={() => setNf({ ...nf, line: k })} style={radio(nf.line === k)}>{l}</button>)}</span>
                      <div style={{ gridColumn: "1 / -1", fontSize: 11.5, color: C.muted }}>Mijoz: <b style={{ color: C.text }}>{info?.lead?.customer || info?.name}</b> · to'langan {fmt(splitMode ? splitN : t.amount)} 🔒 ✓ Fakt{priceN && priceN < t.amount ? <span style={{ color: C.red }}> · narx to'langandan kam bo'lmasin</span> : null}</div>
                    </div>
                  )}
                </>) : (<>
                  <div style={{ fontSize: 12, color: C.muted }}>Qaysi buyurtma uchun:</div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {outOrders.map((o) => <button key={o.id} type="button" data-out-order={o.id} onClick={() => setOrderSel(o.id)} style={radio(orderSel === o.id)}>{orderSel === o.id ? "◉" : "○"} {o.orderNumber} · {o.title || o.materialType || o.customer}</button>)}
                    <button type="button" data-out-order="common" onClick={() => setOrderSel("common")} style={radio(orderSel === "common")}>{orderSel === "common" ? "◉" : "○"} Umumiy (buyurtmasiz)</button>
                    <button type="button" data-out-order="other" onClick={() => setOrderSel("other")} style={radio(orderSel === "other")}>{orderSel === "other" ? "◉" : "○"} {orderSel === "other" && other ? `${other.orderNumber} · ${other.customer}` : "Boshqa buyurtma…"}</button>
                  </div>
                  {orderSel === "other" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      <input autoFocus value={otherQ} onChange={(e) => setOtherQ(e.target.value)} placeholder="Buyurtma raqami yoki mijoz" style={inp} data-testid="bind-other-q" />
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{otherList.map((o) => <button key={o.id} type="button" data-other-order={o.id} onClick={() => setOther(o)} style={radio(other?.id === o.id)}>{o.orderNumber} · {o.customer}</button>)}</div>
                    </div>
                  )}
                  {proof && (
                    <div data-testid="bind-proof" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: C.green }}>
                      <img src={proof} alt="" style={{ width: 34, height: 34, objectFit: "cover", borderRadius: 6, cursor: "zoom-in" }} onClick={() => setLightbox(proof)} />
                      🧾 Dalil sifatida biriktiriladi (faktura / chek)
                      <button type="button" onClick={() => setProof(null)} style={{ border: 0, background: "none", color: C.muted, cursor: "pointer", fontFamily: "inherit", fontSize: 12, textDecoration: "underline" }}>olib tashlash</button>
                    </div>
                  )}
                  <div style={{ fontSize: 12, color: C.muted }}>Nima uchun:</div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {catList.map((c) => <button key={c} type="button" data-bind-cat={c} onClick={() => setCat(c)} style={radio(cat === c)}>{chatCats.includes(c) || c === lastCat || (cand?.role === "employee" && c === empCat) ? "★ " : ""}{c}</button>)}
                  </div>
                </>)}
                {splitMode ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 3, paddingTop: 9, borderTop: `1px solid ${C.border}` }}>
                    <span style={{ fontSize: 12.5, color: C.muted }}>Summa:</span>
                    <input value={splitAmt ? fmt(Number(String(splitAmt).replace(/\D/g, "")) || 0) : ""} onChange={(e) => setSplitAmt(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder={chosen ? fmt(Math.max(0, Math.min(orderDebt(chosen) - allocOn(chosen.id), restAmt))) : "summa"} style={{ ...inp, width: 140, textAlign: "right", fontWeight: 700 }} data-testid="split-amt" onFocus={(e) => e.target.select()} />
                    <span style={{ fontSize: 12, color: C.muted, flex: 1, minWidth: 160 }}>{chosen ? `${chosen.orderNumber} · qarz ${fmt(orderDebt(chosen) - allocOn(chosen.id))}` : orderSel === "new" ? `yangi buyurtma · ${info?.lead?.customer || info?.name || ""}` : "buyurtmani tanlang"} · qoldi {fmt(restAmt)}</span>
                    <button type="button" data-testid="split-add-part" onClick={addPart} disabled={!canAddPart} style={btn(true, { opacity: canAddPart ? 1 : 0.45, cursor: canAddPart ? "pointer" : "default" })}><Plus size={14} style={{ verticalAlign: -2 }} /> Taqsimotga qo'shish</button>
                  </div>
                ) : (                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 3, paddingTop: 9, borderTop: `1px solid ${C.border}` }}>
                  <span data-testid="bind-summary" style={{ flex: 1, minWidth: 220, fontSize: 13 }}><b style={{ color: isIn ? C.green : C.red }}>{isIn ? "+" : "−"}{amtStr}</b> <span style={{ color: C.muted }}>{hm(t.at)} · {t.src === "cash" ? `💵 naqd ${t.line === "UVONYX" ? "ONYX" : "UVIX"}` : `••${t.card}`}</span> {summary}</span>
                  {t.src !== "cash" && <button type="button" data-testid="bind-personal" onClick={personal} disabled={busy} style={btn(false)}>Shaxsiy</button>}
                  <button type="button" data-testid="bind-go" onClick={bind} disabled={!canBind} style={btn(true, { padding: "10px 18px", fontSize: 14, opacity: canBind ? 1 : 0.45, cursor: canBind ? "pointer" : "default" })}><Check size={15} style={{ verticalAlign: -3 }} /> {isIn && orderSel === "new" ? "Buyurtma ochib bog'lash" : "Bog'lash"}</button>
                </div>
                )}
                {err && <div style={{ color: C.red, fontSize: 12.5 }}>{err}</div>}
              </div>
            )}
            {t && !sel && isIn && (
              <div style={{ display: "flex", gap: 8, padding: "8px 14px", borderTop: `1px solid ${C.border}`, background: C.panel, alignItems: "center" }}>
                <span style={{ flex: 1, fontSize: 12, color: C.muted }}>↑↓ chat · Enter — bog'lash · Esc</span>
                {t.src !== "cash" && <button type="button" data-testid="bind-personal" onClick={personal} disabled={busy} style={btn(false)}>Shaxsiy</button>}
              </div>
            )}
          </div>
        </div>
        {undo && (
          <div data-testid="bind-undo" style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 14px", background: C.text, color: C.panel, fontSize: 13, fontWeight: 600 }}>
            <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>✓ {undo.label}</span>
            {undo.run && <button type="button" onClick={runUndo} style={{ border: 0, background: "none", color: C.blue, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", textDecoration: "underline" }}>Bekor qilish</button>}
          </div>
        )}
      </div>
      {lightbox && <div data-testid="bind-lightbox"><Lightbox url={lightbox} onClose={() => setLightbox(null)} /></div>}
      <style>{"@keyframes bindSpin{to{transform:rotate(360deg)}}.uvix-spin{animation:bindSpin .9s linear infinite}@media (prefers-reduced-motion:reduce){.uvix-spin{animation:none}}"}</style>
    </div>
  );
}
