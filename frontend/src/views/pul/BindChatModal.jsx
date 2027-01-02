// BindChatModal.jsx — Pul: kirim va rasxodni bog'lashning YAGONA oynasi (30.12.2026: taqsimlash va «buyurtmaga bog'lash» oynalari shunga birlashdi).
// Chapda — shu kunning pullari (bog'langani ham: bossa o'zgartirsa, yechsa bo'ladi); o'rtada — shu kuni yozishgan chatlar (faqat TAKLIF);
// o'ngda — tanlangan chatning suhbati; pastda — BindPanel: bitta buyurtma belgilansa bog'lash, bir nechtasi — taqsimot.
// Tepadagi «Kirim / Rasxod» — bitta oynaning ikki tomoni. Hech narsa o'zi bog'lanmaydi: doim tugma bosiladi. «Bekor qilish» 7 soniya.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { C } from "../crm/chatPalette.js";
import { FolderRail } from "../crm/TgFolders.jsx";
import { PeriodPicker, useChatPeriod } from "../crm/ChatPeriod.jsx";
import { buildCustomers, custKey } from "../../lib/customers.js";
import { orderRoom, orderWaiting } from "../../lib/finance.js";
import { THEME } from "../../theme.js";
import { sameClient, similarOrders } from "../../lib/dupOrders.js";
import { lineOfOrder } from "../../lib/lines.js";
import { fmt, localDateStr } from "../../lib/format.js";
import { bindExpense, bulkMarkCardTx, fetchChatAround, fetchCollect, fetchPayCandidates, fetchTelegramChats, fetchTelegramFolders, fetchTgMedia, holdIncome, holdMaterialAsk, searchChatMessages, splitCardTx, splitCashIncome, unlinkCashIncome } from "../../storage.js";
import { useIsMobile } from "../../components/ui.jsx";
import { BindPanel } from "./BindPanel.jsx";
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

const LINE = { UVIXPRINT: "UVIX", UVONYX: "ONYX" };
const num = (v) => Number(String(v ?? "").replace(/\D/g, "")) || 0;

export function BindChatModal({ items, startDir = "in", startId, startDay, orders, leads, customerProfiles, categories = {}, transactions = [],
  onCardItems, onTransfers, onTransactions, onServerChange, onClose }) {
  const phone = useIsMobile();
  const [dir, setDir] = useState(startDir);
  const isIn = dir === "in";
  const itemsIn = useMemo(() => items.filter((x) => x.dir === dir), [items, dir]);
  const isOpen = (x) => !x.linked || x.rest > 0;
  const [day, setDay] = useState(() => { const x = items.find((y) => y.id === startId), o = items.filter((y) => y.dir === startDir && isOpen(y)).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0]; return x ? dayOf(x) : startDay || (o ? dayOf(o) : localDateStr(new Date())); });
  const dayItems = useMemo(() => itemsIn.filter((t) => dayOf(t) === day).sort((a, b) => isOpen(b) - isOpen(a) || String(a.at).localeCompare(String(b.at))), [itemsIn, day]);
  const [payId, setPayId] = useState(startId || null);
  const t = dayItems.find((x) => x.id === payId) || dayItems.find(isOpen) || dayItems[0] || null;
  const openOnes = dayItems.filter(isOpen);
  const range = useMemo(() => ({ from: new Date(`${day}T00:00:00`).toISOString(), to: new Date(`${addDay(day, 1)}T00:00:00`).toISOString() }), [day]);
  const daysWith = useMemo(() => [...new Set(itemsIn.filter(isOpen).map(dayOf))].sort(), [itemsIn]);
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
  const [parts, setParts] = useState([]); // belgilangan buyurtmalar: { id, amount, chatId, isNew?, … }
  const touched = useRef(false); // foydalanuvchi belgilagan bo'lsa, chat almashganda o'zi o'zgarmaydi (bir pulni bir nechta chatdan taqsimlash)
  const [searching, setSearching] = useState(false);
  const [otherQ, setOtherQ] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const NF = { customer: "", title: "", price: "", line: "UVIXPRINT" };
  const [nf, setNf] = useState(NF);
  const [pane, setPane] = useState(startId && items.find((x) => x.id === startId)?.linked ? "chat" : "list"); // telefon: ro'yxat → chat
  const [cat, setCat] = useState("");
  const [proof, setProof] = useState(null); // 182: dalil — chatdagi faktura / chek rasmi (url)
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState(null);
  const [convDay, setConvDay] = useState(null);
  const [err, setErr] = useState("");
  const convRef = useRef(null);
  // 31.12: pulni buyurtmasiz mijozga bog'lash — Buyurtmalar → «Mijoz bo'yicha»da fayllari bilan yig'iladi (kirimga tegilmaydi)
  const [holds, setHolds] = useState({});
  useEffect(() => { holdMaterialAsk(1); return () => holdMaterialAsk(-1); }, []); // «Materiali bormi?» — oyna yopilgach
  useEffect(() => { fetchCollect().then((d) => setHolds(d.holds || {})).catch(() => {}); }, []);
  const holdKey = (x) => (x?.src === "cash" ? `cash:${x.cashId}` : `card:${x?.id}`);
  const holdOf = (x) => (x && x.dir === "in" && !x.linked ? holds[holdKey(x)] || null : null);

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
    const own = t.linked ? t.linked.chatId || t.linked.parts.find((x) => x.chatId)?.chatId : holdOf(t)?.chatId;
    if (own) setSel(String(own));
    const r = filter === "amount" ? { from: new Date(Date.parse(range.from) - 2 * 86400000).toISOString(), to: new Date(Date.parse(range.to) + 86400000).toISOString() } : range;
    fetchPayCandidates(t.at, t.amount, 2, r, t.dir === "out" ? "out" : "in").then((list) => {
      setCands(list);
      const best = list[0];
      setSel((cur) => (own ? String(own) : best && best.amountHit ? String(best.chatId) : cur && list.some((c) => String(c.chatId) === cur) ? cur : null));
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
    const cd = convDay;
    const rg = cd ? { from: new Date(`${cd}T00:00:00`).toISOString(), to: new Date(`${addDay(cd, 1)}T00:00:00`).toISOString() } : range;
    fetchChatAround(sel, cd ? rg.from : t?.at || range.from, rg).then((m) => { setMsgs(m); setTimeout(() => { const el = convRef.current?.querySelector("[data-paymark='on']"); if (el) el.scrollIntoView({ block: "center" }); }, 40); }).catch(() => setMsgs([]));
  }, [sel, day, convDay]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const kind = t?.src === "cash" ? "naqd" : "karta";
  const was = useMemo(() => new Map((t?.linked?.parts || []).map((p) => [p.orderId, p.amount])), [t]);
  const byId = useMemo(() => new Map((orders || []).filter((o) => o && !o.deletedAt).map((o) => [o.id, o])), [orders]);
  // CRM'da qo'lda yozilgan, hali tasdiqlanmagan to'lov: xuddi shu summa tanlansa yangisi yozilmaydi, o'sha tasdiqlanadi
  const pendOf = (o) => Math.round(Number((o.payments || []).find((p) => p && !p.deletedAt && !p.fact && p.paymentType === kind)?.amount) || 0);
  const debtOf = (o) => Math.round(orderRoom(o)) + (was.get(o.id) || 0);
  const capOf = (o) => (isIn ? Math.max(debtOf(o), pendOf(o)) : t?.amount || 0);
  const lineOk = (o) => !isIn || t?.src !== "cash" || lineOfOrder(o) === t.line;
  // Chat tanlansa — shu mijozning qarzdorlari (keyin ismi o'xshashlari); chatsiz — hamma qarzdorlar, summasi mosi tepada
  const debtOrders = useMemo(() => {
    if (!t) return [];
    const amt = t.amount;
    const rank = (o) => (pendOf(o) === amt ? 0 : debtOf(o) === amt ? 1 : debtOf(o) >= amt ? 2 : 3);
    const sort = (l) => l.filter((o) => capOf(o) > 0 && lineOk(o)).sort((a, b) => rank(a) - rank(b) || String(b.date).localeCompare(String(a.date)));
    if (!sel) return sort([...byId.values()]);
    const mine = new Set(custOrders0.map((o) => o.id)), who = { customer: info?.lead?.customer || info?.name || "" };
    return [...sort(custOrders0), ...sort([...byId.values()].filter((o) => !mine.has(o.id) && sameClient(o, who)))];
  }, [custOrders0, t, byId, sel]); // eslint-disable-line react-hooks/exhaustive-deps
  const outOrders = custOrders0.slice(0, 6);
  const cand = sel ? (cands || []).find((c) => String(c.chatId) === String(sel)) || null : null;
  // 182: shu chat bilan avval bog'langan rasxodlar — qaysi kategoriya ko'p tanlangan
  const chatCats = useMemo(() => {
    if (!sel) return [];
    const n = new Map();
    for (const x of transactions || []) if (x && !x.deletedAt && String(x.telegramChatId || "") === String(sel) && x.category) n.set(x.category, (n.get(x.category) || 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  }, [sel, transactions]);
  const empCat = Object.keys(categories || {}).find((c) => /xodim|ish haqi|oylik/i.test(c)) || "";
  const defAmt = (o, left) => { const p = pendOf(o); return isIn ? Math.min(p && p <= left ? p : debtOf(o) || p, left) : left; };
  // Pul tanlanganda: bog'langani — o'z taqsimoti bilan; ochig'i — toza
  const linkedKey = t?.linked ? JSON.stringify([t.linked.parts.map((p) => [p.orderId, p.amount]), t.linked.cat]) : "";
  useEffect(() => {
    touched.current = false; setErr(""); setConvDay(null); setSearching(false); setOtherQ(""); setNewOpen(false); setNf(NF);
    setParts((t?.linked?.parts || []).map((p) => ({ id: p.orderId, amount: p.amount, chatId: p.chatId || null })));
    if (t?.linked) { setCat(t.linked.cat || ""); setProof(t.linked.proof || null); }
  }, [t?.id, linkedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Chat tanlanganda — eng mos buyurtma oldindan belgilanadi (saqlash baribir tugma bilan)
  useEffect(() => {
    setConvDay(null);
    if (!t || t.linked) return;
    if (!isIn) {
      setProof(cand?.proof?.url || null);
      if (sel) { const ls = (() => { try { return localStorage.getItem(chatCatKey(sel)) || ""; } catch { return ""; } })(); setCat(chatCats[0] || (cand?.role === "employee" ? empCat : "") || ls || ""); } else setCat("");
    }
    if (touched.current) { setNewOpen(isIn && !!sel && !debtOrders.length); return; }
    const best = isIn ? debtOrders[0] : outOrders.find((o) => o.prodStage !== "delivered");
    const sure = best && (!isIn || (sel && custOrders0.includes(best)) || pendOf(best) === t.amount || debtOf(best) === t.amount);
    setParts(sure ? [{ id: best.id, amount: defAmt(best, t.amount), chatId: sel || null }] : []);
    setNewOpen(isIn && !!sel && !sure);
    setNf({ ...NF, line: t.src === "cash" ? t.line : cust?.orders?.[0] ? lineOfOrder(cust.orders[0]) : "UVIXPRINT" });
  }, [sel, t?.id, cust?.orders?.length, cand?.chatId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { const h = holdOf(t); if (h && !touched.current) setSel(h.chatId); }, [t?.id, holds]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const sum = parts.reduce((a, p) => a + p.amount, 0), rest = t ? t.amount - sum : 0;
  const amtOf = (id) => { const p = parts.find((x) => x.id === id); return p ? p.amount : null; };
  const edit = (fn) => { touched.current = true; setErr(""); setParts(fn); };
  const toggle = (id) => { const o = byId.get(id); if (!o) return; edit((l) => (l.some((x) => x.id === id) ? l.filter((x) => x.id !== id) : [...l, { id, amount: defAmt(o, t.amount - l.reduce((a, p) => a + p.amount, 0)), chatId: sel || null }])); };
  const typeAmt = (id, n) => edit((l) => { const left = t.amount - l.reduce((a, p) => a + (p.id === id ? 0 : p.amount), 0), x = l.find((p) => p.id === id); return l.map((p) => (p.id === id ? { ...p, amount: Math.min(n, left, x.isNew ? x.price : capOf(byId.get(id))) } : p)); });
  const clientName = sel ? info?.lead?.customer || info?.name || "" : "";
  const formPart = () => {
    const customer = clientName || nf.customer.trim(), title = nf.title.trim(), price = num(nf.price);
    return customer && title && price ? { id: `new:${Date.now()}`, isNew: true, customer, title, price, line: t.src === "cash" ? t.line : nf.line, amount: Math.min(price, rest), chatId: sel || null,
      telegramChatId: sel ? info?.chatId || "" : "", telegramUsername: sel ? info?.username || "" : "", leadId: sel ? info?.lead?.id || "" : "", phone: sel ? info?.phone || "" : "" } : null;
  };
  const addNew = () => { const p = formPart(); if (!p) { setErr("Mijoz, ish nomi va narxini yozing"); return; } edit((l) => [...l, p]); setNf({ ...nf, customer: "", title: "", price: "" }); setNewOpen(false); };
  const similar = newOpen && isIn && t ? similarOrders(orders, { customer: clientName || nf.customer, leadId: sel ? info?.lead?.id : "", title: nf.title, price: num(nf.price), date: day }).filter((o) => lineOk(o) && capOf(o) > 0 && amtOf(o.id) == null) : [];
  const takeSimilar = (o) => { toggle(o.id); setNewOpen(false); setNf({ ...nf, customer: "", title: "", price: "" }); };

  // Qatorlar: belgilanganlar tepada, keyin mijozning qarzdorlari, «Boshqa…» qidiruvi topganlari
  const found = searching && otherQ.trim().length > 1 ? [...byId.values()].filter((o) => lineOk(o) && capOf(o) > 0 && `${o.orderNumber} ${o.customer} ${o.title || ""} ${o.phone || ""}`.toLowerCase().includes(otherQ.trim().toLowerCase())).slice(0, 8) : null;
  const sug = (found || (isIn ? debtOrders.slice(0, sel ? 6 : 4) : outOrders)).filter((o) => !parts.some((p) => p.id === o.id));
  const rowOf = (o) => { const p = pendOf(o), d = debtOf(o); return { id: o.id, title: o.title || o.materialType || o.orderNumber || "Buyurtma", sub: [o.title || o.materialType ? o.orderNumber : "", !cust || !custOrders0.includes(o) ? o.customer : "", isIn ? (d > 0 ? `qarzi ${fmt(d)}${orderWaiting(o) > 0 ? ` (yana ${fmt(orderWaiting(o))} tasdiqlanmagan)` : ""}` : `kutilayotgan to'lov ${fmt(p)}`) : "", isIn && p && p === amtOf(o.id) ? "CRM'dagi to'lovni tasdiqlaydi" : "", isIn && t?.src !== "cash" ? LINE[lineOfOrder(o)] : ""].filter(Boolean).join(" · ") }; };
  const rows = [...parts.map((p) => (p.isNew ? { id: p.id, isNew: true, title: p.title, sub: `${p.customer} · yangi buyurtma · narxi ${fmt(p.price)} · ${LINE[p.line]}` } : byId.get(p.id) ? rowOf(byId.get(p.id)) : { id: p.id, title: "Buyurtma", sub: "" })), ...sug.map(rowOf)];
  const same = !!t?.linked && parts.length === was.size && parts.every((p) => was.get(p.id) === p.amount) && (isIn || (cat === t.linked.cat && (proof || null) === (t.linked.proof || null)));
  const pendNew = newOpen && isIn && rest > 0 && t ? formPart() : null; // forma to'ldirilgan bo'lsa «Qo'shish»siz ham ketadi
  const all = pendNew ? [...parts, pendNew] : parts;
  const canGo = !!t && !busy && !(same && !pendNew) && all.every((p) => p.amount > 0) && (isIn ? all.length > 0 : !!cat);
  const goLabel = t?.linked ? "O'zgarishni saqlash" : all.length === 1 && all[0].isNew ? "Buyurtma ochib bog'lash" : all.length > 1 ? `Bog'lash · ${all.length} ta` : "Bog'lash";

  // Yagona saqlash: karta kirimi, naqd kirim, chiqim. list = null — yechish
  async function send(cur, list, x = {}) {
    const wire = (list || []).map((p) => (p.isNew ? { new: { customer: p.customer, title: p.title, price: p.price, line: p.line, date: dayOf(cur), telegramChatId: p.telegramChatId, telegramUsername: p.telegramUsername, leadId: p.leadId, phone: p.phone }, amount: p.amount, chatId: p.chatId } : { orderId: p.id, amount: p.amount, chatId: p.chatId }));
    if (cur.dir === "out") {
      const r = await bindExpense({ src: cur.src === "tx" ? "tx" : "card", id: cur.src === "tx" ? cur.txId : cur.id, ...(list ? { parts: wire, ...x } : { clear: true }) });
      await onTransactions?.();
      if (r.item) onCardItems?.([r.item]);
      return;
    }
    if (cur.src === "cash") {
      const r = list ? await splitCashIncome(cur.cashId, wire, !!x.relink) : await unlinkCashIncome(cur.cashId);
      onServerChange?.({ orders: r.orders || [] }); if (r.transfers) onTransfers?.(r.transfers);
    } else {
      const r = await splitCardTx(cur.id, wire);
      onServerChange?.({ orders: r.orders || [] }); onCardItems?.([r.item]);
    }
  }
  const expense = () => { const subs = (categories || {})[cat] || [], same0 = t.linked?.cat === cat; return { category: cat, subcategory: same0 ? t.linked.sub : cand?.role === "employee" && subs.includes("Avans") ? "Avans" : "", ...(sel ? { chat: { id: String(sel), name: info?.name || "", role: cand?.role || "", employeeId: cand?.emp?.id || "" } } : {}), proofUrl: proof || "" }; };
  const back = (cur) => { const l = cur.linked; return l ? [l.parts.map((p) => ({ id: p.orderId, amount: p.amount, chatId: p.chatId || null })), { category: l.cat, subcategory: l.sub, proofUrl: l.proof || "", relink: true }] : [null]; };
  async function run(cur, list, x, label) {
    setBusy(true); setErr("");
    try {
      await send(cur, list, x);
      const [bl, bx] = back(cur);
      setUndo({ label, n: Date.now(), run: async () => { await send(cur, bl, bx); setPayId(cur.id); setDay(dayOf(cur)); } });
      if (!cur.linked) { const next = openOnes.find((y) => y.id !== cur.id); setPayId(next?.id || cur.id); if (phone && next) setPane("list"); }
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  function bind() {
    if (!canGo) return;
    const o1 = all.length === 1 && !all[0].isNew ? byId.get(all[0].id) : null, left = t.amount - all.reduce((a, p) => a + p.amount, 0);
    const to = all.length > 1 ? `${all.length} ta buyurtma` : o1 ? `${o1.orderNumber} · ${o1.customer}` : all[0]?.isNew ? `yangi buyurtma: ${all[0].customer}` : "Umumiy";
    if (!isIn && sel) { try { localStorage.setItem(chatCatKey(sel), cat); } catch { /* */ } }
    run(t, all, isIn ? { relink: !!t.linked } : expense(), `${isIn ? "+" : "−"}${fmt(t.amount)} → ${isIn ? "" : `${cat} · `}${to}${left && all.length ? ` · ${isIn ? "qoldi" : "umumiyga"} ${fmt(left)}` : ""}`);
  }
  const setHold = async (cur, chat) => { const r = await holdIncome(cur.src === "cash" ? "cash" : "card", cur.src === "cash" ? cur.cashId : cur.id, chat); setHolds((h) => { const n = { ...h }; if (r.hold) n[holdKey(cur)] = r.hold; else delete n[holdKey(cur)]; return n; }); };
  async function toClient(off) {
    if (!t || busy || t.linked || (!off && !sel)) return;
    const cur = t, was0 = holdOf(cur), chatBack = was0 ? { id: was0.chatId, name: was0.name, username: was0.username } : null;
    setBusy(true); setErr("");
    try {
      await setHold(cur, off ? null : { id: String(sel), name: clientName, username: info?.username || "" });
      setUndo({ label: off ? `${fmt(cur.amount)}: mijozdan yechildi` : `+${fmt(cur.amount)} → ${clientName} · buyurtma kutmoqda`, n: Date.now(), run: async () => { await setHold(cur, chatBack); setPayId(cur.id); } });
      if (!off) { const next = openOnes.find((y) => y.id !== cur.id && !holdOf(y)); if (next) { setPayId(next.id); if (phone) setPane("list"); } }
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  const clear = () => run(t, null, {}, `${fmt(t.amount)}: bog'lanish yechildi`);
  async function personal() {
    if (!t || busy || t.src !== "card" || t.linked) return;
    const cur = t;
    setBusy(true);
    try { const n = openOnes.find((y) => y.id !== cur.id); onCardItems?.(await bulkMarkCardTx([{ id: cur.id, patch: { personal: true } }])); setPayId(n?.id || null); setUndo({ label: `${fmt(cur.amount)} — shaxsiy`, n: Date.now(), run: async () => { onCardItems?.(await bulkMarkCardTx([{ id: cur.id, patch: { personal: false } }])); setPayId(cur.id); } }); } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  async function runUndo() {
    const u = undo; setUndo(null);
    if (!u?.run) return;
    try { await u.run(); } catch (e) { setErr(e.message); }
  }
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
  const btn = (on, extra = {}) => ({ border: `1px solid ${on ? C.blue : C.border}`, background: on ? C.blue : C.hover, color: on ? "#fff" : C.text, borderRadius: 9, padding: "7px 11px", fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap", ...extra });
  const dayIdx = daysWith.indexOf(day);
  const prevDay = dayIdx > 0 ? daysWith[dayIdx - 1] : daysWith.filter((d) => d < day).pop();
  const nextDay = daysWith.find((d) => d > day);
  const goDay = (d) => { if (!d) return; setDay(d); setPayId(null); setSel(null); setQ(""); };
  const flip = (k) => { if (k === dir) return; const o = items.filter((x) => x.dir === k && isOpen(x)).map(dayOf).sort().pop(); setDir(k); setPayId(null); setSel(null); setQ(""); if (!items.some((x) => x.dir === k && dayOf(x) === day)) setDay(o || day); };

  const summary = t ? `${hm(t.at)} · ${t.src === "cash" ? `naqd ${LINE[t.line]}` : t.card ? `••${t.card}` : t.kind} · ${clientName || "chatsiz"} · ${all.length ? `${all.length} ta buyurtma` : isIn ? "buyurtmani belgilang" : "umumiy"}` : "";

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Pulni bog'lash" data-testid="bind-chat" style={{ position: "fixed", inset: 0, zIndex: 1200, fontFamily: THEME.font, background: "rgba(0,0,0,.55)", display: "grid", placeItems: "center", padding: phone ? 0 : 10 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div style={{ width: "min(1280px, 100%)", height: phone ? "100%" : "min(860px, 100%)", background: C.panel, color: C.text, borderRadius: phone ? 0 : 18, overflow: "hidden", display: "flex", flexDirection: "column", boxShadow: C.shadow, border: `1px solid ${C.border}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderBottom: `1px solid ${C.border}`, flexWrap: "wrap" }}>
          <button type="button" onClick={() => goDay(prevDay)} disabled={!prevDay} data-testid="bind-prev-day" style={btn(false, { opacity: prevDay ? 1 : 0.4 })}><ChevronLeft size={14} style={{ verticalAlign: -2 }} /> {prevDay ? shortDay(prevDay) : ""}</button>
          <b data-testid="bind-day" style={{ fontSize: 16 }}>{dayTitle(day)}</b>
          <span style={{ fontSize: 12.5, color: C.muted }}>{openOnes.length} ta bog'lanmagan · {fmt(openOnes.reduce((a, x) => a + x.rest, 0))}{cands && !phone ? ` · shu kuni ${cands.length} ta chatda yozishilgan` : ""}</span>
          <button type="button" onClick={() => goDay(nextDay)} disabled={!nextDay} data-testid="bind-next-day" style={btn(false, { opacity: nextDay ? 1 : 0.4 })}>{nextDay ? shortDay(nextDay) : ""} <ChevronRight size={14} style={{ verticalAlign: -2 }} /></button>
          <span data-testid="bind-dir" role="group" aria-label="Kirim yoki rasxod" style={{ display: "inline-flex", gap: 2, background: C.hover, borderRadius: 9, padding: 2, marginLeft: phone ? 0 : 8 }}>
            {[["in", "Kirim"], ["out", "Rasxod"]].map(([k, l]) => <button key={k} type="button" data-dir={k} aria-pressed={dir === k} onClick={() => flip(k)} style={{ border: 0, borderRadius: 7, padding: phone ? "9px 13px" : "5px 12px", fontFamily: "inherit", fontSize: 12.5, fontWeight: 700, cursor: "pointer", background: dir === k ? C.blue : "transparent", color: dir === k ? "#fff" : C.text }}>{l}</button>)}
          </span>
          <button type="button" aria-label="Yopish" onClick={onClose} style={btn(false, { marginLeft: "auto", padding: "5px 8px" })}><X size={15} /></button>
        </div>
        <div className={phone ? "uvix-scroll" : undefined} style={phone ? { flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column" } : { flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: folders.length > 1 ? "minmax(200px, 250px) 76px minmax(220px, 300px) minmax(0, 1fr)" : "minmax(200px, 250px) minmax(220px, 300px) minmax(0, 1fr)" }}>
          {/* 1 — shu kunning pullari */}
          <div style={{ borderRight: `1px solid ${C.border}`, display: phone && pane === "chat" ? "none" : "flex", flexDirection: "column", minHeight: 0, flexShrink: 0 }}>
            <div style={{ padding: "9px 13px 6px", fontSize: 11, fontWeight: 700, color: C.muted, letterSpacing: ".05em" }}>SHU KUNNING PULLARI</div>
            <div className="uvix-scroll" style={phone ? { display: "flex", overflowX: "auto", borderBottom: `1px solid ${C.border}` } : { flex: 1, overflowY: "auto" }} data-testid="bind-pays">
              {dayItems.length === 0 && <div style={{ padding: 13, fontSize: 12.5, color: C.muted }}>Bu kunda {isIn ? "kirim" : "rasxod"} yo'q</div>}
              {dayItems.map((p) => {
                const on = t?.id === p.id, open = isOpen(p);
                return (
                  <button key={p.id} type="button" data-pay={p.id} data-done={open ? undefined : "1"} aria-pressed={on} onClick={() => { setPayId(p.id); if (phone && p.linked) setPane("chat"); }}
                    style={{ width: phone ? 220 : "100%", flexShrink: 0, display: "flex", alignItems: "center", gap: 8, padding: "9px 13px", border: 0, borderTop: `1px solid ${C.border}`, background: on ? "rgba(79,174,78,.16)" : "transparent", boxShadow: on ? `inset 3px 0 0 ${C.green}` : "none", color: C.text, cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.src === "cash" ? `💵 ${p.merchant}` : p.src === "tx" ? p.merchant : `${(p.merchant || p.kind || "").replace(/,?\s*UZ$/, "")} ••${p.card}`}</span>
                      <span style={{ display: "block", fontSize: 11.5, color: open ? C.muted : C.green }}>{hm(p.at)} · {!open ? (p.dir === "in" ? "✓ bog'langan" : `✓ ${p.linked.cat || "yozilgan"}`) : p.linked ? `qoldi ${fmt(p.rest)}` : holdOf(p) ? `${holdOf(p).name} · buyurtma kutmoqda` : "bog'lanmagan"}</span>
                    </span>
                    <b style={{ fontSize: 13, color: p.dir === "in" ? C.green : C.red, opacity: open ? 1 : 0.65, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{p.dir === "in" ? "+" : "−"}{fmt(p.amount)}</b>
                  </button>
                );
              })}
            </div>
          </div>

          {folders.length > 1 && !phone && <div data-testid="bind-folders" style={{ display: "flex", minHeight: 0 }}><FolderRail folders={folders} active={folder ? folder.id : 0} onPick={pickFolder} chats={chats} /></div>}
          {/* 2 — shu kuni yozishgan chatlar */}
          <div style={{ borderRight: `1px solid ${C.border}`, display: phone && pane === "chat" ? "none" : "flex", flexDirection: "column", minHeight: 0, flexShrink: 0 }}>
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
              {!q.trim() && t && (
                <button type="button" data-testid="bind-nochat" aria-pressed={!sel} onClick={() => { setSel(null); setPane("chat"); }}
                  style={{ width: "calc(100% - 20px)", margin: "4px 10px 8px", textAlign: "left", border: `1px dashed ${!sel ? C.blue : C.border}`, background: !sel ? `${C.blue}22` : "transparent", color: C.text, borderRadius: 10, padding: "8px 10px", fontSize: 12.5, cursor: "pointer", fontFamily: "inherit", lineHeight: 1.4 }}>
                  <b>{isIn ? "Chatsiz — hamma qarzdorlar" : "Chatsiz — faqat kategoriya"}</b><div style={{ color: C.muted, fontSize: 11.5 }}>{isIn ? "Telegram'da gaplashilmagan mijoz" : "Do'kon, taksi, mayda xarajat"}</div>
                </button>
              )}
              {list.map((c) => {
                const i = chatInfo(c.chatId), on = sel === c.chatId;
                return (
                  <button key={c.chatId} type="button" data-chat={c.chatId} data-amount-hit={c.amountHit ? "1" : undefined} onClick={() => { setSel(c.chatId); setPane("chat"); }}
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
          <div style={{ display: phone && pane !== "chat" ? "none" : "flex", flexDirection: "column", minHeight: 0, minWidth: 0, background: C.bg, ...(phone ? { flex: "1 0 auto" } : {}) }}>
            {phone && !sel && t && <div style={{ background: C.panel, borderBottom: `1px solid ${C.border}`, padding: "8px 14px" }}><button type="button" data-testid="bind-back" onClick={() => setPane("list")} style={btn(false)}><ArrowLeft size={14} style={{ verticalAlign: -2 }} /> Chatlar</button></div>}
            {sel && (
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, padding: "8px 14px", background: C.panel, borderBottom: `1px solid ${C.border}` }}>
                {phone && <button type="button" data-testid="bind-back" aria-label="Chatlar ro'yxati" onClick={() => setPane("list")} style={btn(false)}><ArrowLeft size={14} /></button>}
                <Avatar chatId={sel} name={info.name} size={32} fontSize={13} testId="bind-head-avatar" />
                {(() => { const cd = convDay || day; return (
                  <span data-testid="conv-day" style={{ order: 9, display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12.5 }}>
                    <button type="button" data-testid="conv-prev" onClick={() => setConvDay(addDay(cd, -1))} style={btn(false, { padding: "3px 7px" })}><ChevronLeft size={13} /></button>
                    <b>{shortDay(cd)}</b>
                    <button type="button" data-testid="conv-next" onClick={() => setConvDay(addDay(cd, 1))} style={btn(false, { padding: "3px 7px" })}><ChevronRight size={13} /></button>
                  </span>); })()}
                <span style={{ flex: 1, minWidth: 0 }}><b data-testid="bind-chat-name">{info.name}</b> <RoleTag role={cand?.role} extra={cand?.emp ? ` · ${cand.emp.name}` : ""} /><div style={{ fontSize: 12, color: C.muted }}>{info.username ? `@${info.username} · ` : ""}{cust ? (cust.debt > 0 ? `qarz ${fmt(cust.debt)} · ${cust.orders.length} ta buyurtma` : `${cust.orders.length} ta buyurtma · qarzi yo'q`) : "CRM'da buyurtmasi yo'q"}</div></span>
              </div>
            )}
            <div ref={convRef} className="uvix-scroll" style={{ flex: 1, ...(phone ? { minHeight: 90, maxHeight: "34vh" } : {}), overflowY: "auto", padding: "12px 16px", display: "flex", flexDirection: "column", gap: 6 }}>
              {!sel && <div style={{ margin: "auto", color: C.muted, fontSize: 13.5, textAlign: "center", maxWidth: 360, lineHeight: 1.5 }}>{!t ? "Chapdan pulni tanlang" : isIn ? "Chatni tanlang: suhbat va shu mijozning buyurtmalari chiqadi. Chatsiz ham bo'ladi, pastda qarzdor buyurtmalar." : "Chat tanlasangiz, rasxod kimga ketgani ham yoziladi. Chatsiz ham bo'ladi: pastda kategoriyani tanlang."}</div>}
              {sel && msgs === null && <div style={{ color: C.muted, fontSize: 13 }}>Yuklanmoqda…</div>}
              {sel && msgs && timeline.map((x, i) => x.kind === "p" ? (
                <div key={`p${x.p.id}`} data-paymark={x.p.id === t?.id ? "on" : "1"} style={{ alignSelf: "center", margin: "5px 0", fontSize: 11.5, fontWeight: 700, borderRadius: 999, padding: "3px 11px", background: C.panel,
                  color: x.p.id === t?.id ? (x.p.dir === "in" ? C.green : C.red) : C.muted, border: `1px solid ${x.p.id === t?.id ? (x.p.dir === "in" ? C.green : C.red) : C.border}`, textDecoration: "none" }}>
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

            {t && <BindPanel t={t} isIn={isIn} rows={rows} parts={parts} rest={rest} amtOf={amtOf} toggle={toggle} typeAmt={typeAmt} dropNew={(id) => edit((l) => l.filter((p) => p.id !== id))}
              search={otherQ} setSearch={setOtherQ} searching={searching} setSearching={setSearching} nf={nf} setNf={setNf} newOpen={newOpen} setNewOpen={setNewOpen} addNew={addNew} similar={similar} takeSimilar={takeSimilar} clientName={clientName}
              cats={catList.includes(cat) || !cat ? catList : [cat, ...catList]} cat={cat} setCat={setCat} starred={(c) => chatCats.includes(c) || c === lastCat || (cand?.role === "employee" && c === empCat)} proof={proof} setProof={setProof} onZoom={setLightbox}
              summary={summary} canGo={canGo} goLabel={goLabel} go={bind} clear={clear} personal={personal} busy={busy} err={err} phone={phone}
              hold={holdOf(t)} toClient={toClient} canHold={isIn && !t.linked && !!sel && String(holdOf(t)?.chatId || "") !== String(sel)} />}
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
    </div>, document.body
  );
}
