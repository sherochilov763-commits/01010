import { usePerms } from "../../lib/perms.jsx";
import { ExportMenu } from "../../components/ExportMenu.jsx";
import { Fragment, Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, MoreHorizontal, Wallet, Download, FileBarChart2, FileText, Landmark, Pencil, Plus, Search, SlidersHorizontal, Trash2, Upload, X } from "lucide-react";
import { Button, Card, ConfirmDialog, EmptyState, Field, Pagination, getIconBtn, getInputStyle, usePagination, useIsMobile } from "../../components/ui.jsx";
import { exportWorkbook, loadXLSX } from "../../lib/excel.js";
import { generateOrderNumber, orderBrakSum, orderDebt, orderTotalPaid } from "../../lib/finance.js";
import { lineColor, lineOfOrder, useLine } from "../../lib/lines.js";
import { fmt, money, todayStr, uid, usd, shortDateUz, moneyCompact } from "../../lib/format.js";
import { THEME } from "../../theme.js";
import { NoMoneyTag, isNoMoney, usePulStart } from "../../components/FactTag.jsx";
import { OrderForm } from "./OrderForm.jsx";
import { PaymentsModal } from "./PaymentsModal.jsx";
import { buildCustomers, custKey, telLink, tgLink } from "../../lib/customers.js";
import { MobileOrderRow } from "./MobileOrderRow.jsx";
import { useApprovals } from "../../lib/approvals.jsx";
import { ApprovalRequestModal } from "../../components/ApprovalRequestModal.jsx";
import { InvoiceModal } from "../../components/InvoiceModal.jsx";
import { OrderPanel } from "./OrderPanel.jsx";
import { IncomeOrderModal } from "../pul/IncomeOrderModal.jsx";
import { Avatar } from "../../components/ui.jsx";
import { BatchPayModal } from "./BatchPayModal.jsx";
import { PROD_LABEL, PROD_STAGES, legacyLeadIndex, orderStage, prodColors, stageHint } from "../../lib/production.js";
import { assignOrderTask, setOrderStage } from "../../storage.js";
import { ORDER_VISUAL_CSS, OrderPeek, OrderThumb, PinButton, PlaceTag, RecentOrders, orderTitle, useFlip, useOrderMarks, useOrderPeek } from "../../components/OrderVisual.jsx";

// Buyurtmalar har safar «Mijoz bo'yicha» ochiladi (rahbar talabi); «Ro'yxat» — faqat shu safar uchun.
// (Avtotestlar eski tartibni «uvix_orders_view_def» = "list" bilan oladi.)
const DEF_KEY = "uvix_orders_view_def";
// 213-eskiz: «Kalendar» — standart ko'rinish (Kirimlardagi kabi). Avtotestlar «list» bilan eski tartibni oladi.
const readView = () => { try { const v = localStorage.getItem(DEF_KEY); return v === "list" ? "list" : v === "customers" ? "customers" : "calendar"; } catch { return "calendar"; } };
function StageChip({ stage, hint }) {
  if (!stage) return <span style={{ color: THEME.dim }}>—</span>;
  const c = prodColors(stage);
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
      <span data-stage={stage} style={{ alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 5, height: 22, padding: "0 8px", borderRadius: 11, fontSize: 12, fontWeight: 600, color: c.color, background: c.bg, whiteSpace: "nowrap" }}>
        {stage === "delivered" ? "✓" : <span style={{ width: 6, height: 6, borderRadius: "50%", background: "currentColor" }} />}{PROD_LABEL[stage]}
      </span>
      {hint && <span style={{ fontSize: 11.5, color: THEME.dim, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{hint}</span>}
    </span>
  );
}
function StageBar({ counts }) {
  const total = PROD_STAGES.reduce((s, k) => s + (counts[k] || 0), 0);
  if (!total) return <span style={{ color: THEME.dim, fontSize: 12 }}>—</span>;
  const parts = PROD_STAGES.filter((k) => counts[k]);
  return (
    <span style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
      <span style={{ display: "flex", gap: 2, height: 6 }}>{parts.map((k) => <span key={k} style={{ flex: counts[k], borderRadius: 3, background: k === "delivered" ? THEME.border2 : prodColors(k).color }} />)}</span>
      <span style={{ fontSize: 12, color: THEME.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{parts.map((k) => `${counts[k]} ${PROD_LABEL[k].toLowerCase()}`).join(" · ")}</span>
    </span>
  );
}

// Mijoz bo'yicha: 7 bosqich bitta chiziqda (Amazon/Uzum buyurtma kuzatuvi kabi); buyurtma turgan bosqichda — rangli doira va soni
const SHORT = { new: "Navbat", design: "Dizayn", material: "Material", printing: "Pechat", ready: "Tayyor", install: "O'rnat", delivered: "Berildi" };
function MetroLine({ counts, orders, stageOf, onPick, compact }) {
  // Ustun kengligiga moslashadi (keng ekranda cho'ziladi, 360px dan oshmaydi)
  const pos = (i, d = 0) => `calc(10px + ${i} * (100% - 20px) / 6 - ${d}px)`;
  const tip = (k) => (orders || []).filter((o) => stageOf(o) === k).map((o) => `${o.orderNumber} · ${o.title || o.materialType || ""}`).join("\n");
  return (
    <span data-metro style={{ position: "relative", display: "block", width: "100%", maxWidth: 360, minWidth: compact ? 100 : 180, height: compact ? 28 : 40 }}>
      <span style={{ position: "absolute", left: 10, right: 10, top: 12, height: 3, background: THEME.border, borderRadius: 2 }} />
      {PROD_STAGES.map((k, i) => {
        const n = counts[k] || 0; const c = k === "delivered" ? THEME.muted : prodColors(k).color;
        return n ? (
          <span key={k} title={`${PROD_LABEL[k]} (${n})\n${tip(k)}`} data-metro-stage={k}>
            <button type="button" onClick={(e) => { e.stopPropagation(); onPick?.(k); }} aria-label={`${PROD_LABEL[k]}: ${n}`}
              style={{ position: "absolute", left: pos(i, 11), top: 3, width: 22, height: 22, borderRadius: "50%", border: 0, background: c, color: "#fff", fontSize: 11, fontWeight: 800, display: "grid", placeItems: "center", boxShadow: `0 0 0 3px ${THEME.card}`, cursor: "pointer", padding: 0, fontFamily: "inherit" }}>{n}</button>
            {!compact && <span style={{ position: "absolute", left: pos(i, 21), width: 42, top: 27, textAlign: "center", fontSize: 10, fontWeight: 700, color: c, whiteSpace: "nowrap", overflow: "hidden" }}>{SHORT[k] || PROD_LABEL[k]}</span>}
          </span>
        ) : <span key={k} title={PROD_LABEL[k]} style={{ position: "absolute", left: pos(i, 4), top: 9, width: 9, height: 9, borderRadius: "50%", background: THEME.card, border: `2px solid ${THEME.border2}` }} />;
      })}
    </span>
  );
}
// Bitta buyurtma uchun kichik metro (o'tilgan bosqichlar to'q, joriy — katta)
function MiniMetro({ stage }) {
  const idx = PROD_STAGES.indexOf(stage);
  if (idx < 0) return null;
  const c = stage === "delivered" ? THEME.muted : prodColors(stage).color;
  const W = 120;
  return (
    <span style={{ position: "relative", display: "block", width: W + 12, height: 12 }}>
      <span style={{ position: "absolute", left: 6, right: 6, top: 5, height: 2, background: THEME.border }} />
      <span style={{ position: "absolute", left: 6, width: (idx * W) / 6, top: 5, height: 2, background: c }} />
      {PROD_STAGES.map((k, i) => {
        const x = 6 + (i * W) / 6;
        return i === idx
          ? <span key={k} style={{ position: "absolute", left: x - 5, top: 1, width: 10, height: 10, borderRadius: "50%", background: c, boxShadow: `0 0 0 3px ${c}33` }} />
          : <span key={k} style={{ position: "absolute", left: x - 3, top: 3, width: 6, height: 6, borderRadius: "50%", background: i < idx ? c : THEME.card, border: i < idx ? 0 : `1.5px solid ${THEME.border2}` }} />;
      })}
    </span>
  );
}
// To'lov: kichik chiziq + foiz + qoldiq (qizil → sariq → yashil)
function PayBar({ pct, left, wide }) {
  const col = pct >= 100 ? THEME.green : pct >= 75 ? "#84CC16" : pct > 0 ? (THEME.amber || "#F59E0B") : THEME.rose;
  return (
    <span data-pay={pct} style={{ display: "block", width: "100%", maxWidth: wide ? "none" : 240, minWidth: 0 }}>
      <span style={{ display: "block", height: 6, borderRadius: 3, background: THEME.chip, overflow: "hidden" }}><i style={{ display: "block", height: "100%", width: `${Math.max(pct, pct > 0 ? 3 : 2)}%`, background: col, borderRadius: 3 }} /></span>
      <span style={{ display: "block", fontSize: 11.5, marginTop: 3, color: THEME.muted, whiteSpace: "nowrap" }}>
        {pct >= 100 && !(left > 0) ? <b style={{ color: THEME.green }}>To'liq to'langan</b> : <><b style={{ color: THEME.text }}>{pct}%</b>{left > 0 ? <span style={{ color: THEME.rose }}> · qoldi {left >= 1e6 ? `${(Math.round(left / 1e4) / 100).toLocaleString("ru-RU")} mln` : fmt(left)}</span> : null}</>}
      </span>
    </span>
  );
}

/* ---------------- ORDERS VIEW ---------------- */
const LabelModal = lazy(() => import("./LabelModal.jsx"));
import { orderCosts, useOrdersView } from "../../lib/ordersView.js";

export function OrdersView({ onNewOrder, onEditOrder, orders, allOrders, transactions, currentUser, isAdmin, categories, employees, settings, initialFilter, onAddSubcategory, onSaveOrder, onImportOrders, onDeleteOrder, onAddPayment, onDeletePayment, onUploadPhotos, onDeletePhoto, onServerChange, showToast, leads, customerProfiles, onOpenChat }) {
  const pulStartD = usePulStart(); // 174: Pul hisobi boshlangan sana
  // Rollar va huquqlar: o'chirish — «Ha» (so'rovsiz) / «So'rov» (rahbar tasdiqlaydi) / «Yo'q»
  const { can, scope } = usePerms();
  const directDel = isAdmin || can("orders.delete", "direct");
  const canEdit = (o) => !!o && (isAdmin || scope("orders.edit") === "all" || scope("orders.edit") === "line" || (scope("orders.edit") === "own" && o.createdBy === currentUser.name));
  const canDel = (o) => !!o && (isAdmin || (can("orders.delete") && (scope("orders.edit") === "all" || scope("orders.edit") === "line" || (scope("orders.edit") === "own" && o.createdBy === currentUser.name))));
  const isMobile = useIsMobile();
  // 142-eskiz: ko'rinish — «Oddiy» / «Batafsil» va alohida qismlar (Sozlamalar → Buyurtmalar ko'rinishi)
  const ov = useOrdersView();
  const [modal, setModal] = useState(null); // {edit} — faqat tahrirlash (yangi buyurtma smeta orqali)
  const [viewMode, setViewModeState] = useState(readView);
  const setViewMode = (v) => setViewModeState(v);
  const [stageF, setStageF] = useState(null);
  // Ochilgan mijozlar — sahifa davomida eslab qolinadi (boshqa bo'limga o'tib qaytganda ham)
  const [expanded, setExpandedRaw] = useState(() => { try { return new Set(JSON.parse(sessionStorage.getItem("uvix:custOpen") || "[]")); } catch { return new Set(); } });
  const setExpanded = (v) => setExpandedRaw((prev) => { const n = typeof v === "function" ? v(prev) : v; try { sessionStorage.setItem("uvix:custOpen", JSON.stringify([...n])); } catch { /* shart emas */ } return n; });
  const [custSort, setCustSort] = useState("last");
  // «Mijoz bo'yicha» jadvali konteyner kengligiga qarab: ≥1000 — to'liq, 720–1000 — ixcham, <720 — kartalar
  const custBoxRef = useRef(null);
  const [custW, setCustW] = useState(1200);
  useEffect(() => {
    const el = custBoxRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([e]) => setCustW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [viewMode, orders.length]);
  const [batchFor, setBatchFor] = useState(null); // { name, orders }
  const [invoiceFor, setInvoiceFor] = useState(null);
  const invoiceCustomer = useMemo(() => {
    if (!invoiceFor) return null;
    const k = custKey(invoiceFor.customer);
    return buildCustomers(allOrders || orders, leads || [], customerProfiles || []).find((c) => c.keys.includes(k)) || null;
  }, [invoiceFor, allOrders, orders, leads, customerProfiles]);
  // Mijoz nomini tanlash/avto-to'ldirish uchun (faqat forma ochiqligida hisoblanadi)
  const customersAll = useMemo(() => buildCustomers(allOrders || orders, leads || [], customerProfiles || []), [allOrders, orders, leads, customerProfiles]);
  // 181: mijoz nomi → Telegram chat (avatar uchun)
  const chatByKey = useMemo(() => { const m = new Map(); for (const c of customersAll) if (c.chatLead) for (const k of c.keys) m.set(k, c.chatLead.telegramChatId); return m; }, [customersAll]);
  const chatOf = (name) => chatByKey.get(custKey(name)) || null;
  const customerList = customersAll;
  const custByKey = useMemo(() => { const m = new Map(); customersAll.forEach((c) => c.keys.forEach((k) => m.set(k, c))); return m; }, [customersAll]);
  const legacyIdx = useMemo(() => legacyLeadIndex(leads), [leads]);
  const empById = useMemo(() => new Map((employees || []).map((e) => [e.id, e])), [employees]);
  const stageOf = (o) => orderStage(o, legacyIdx);
  const [confirmDel, setConfirmDel] = useState(null);
  const [paymentsFor, setPaymentsFor] = useState(null); // order object
  const [kirimFor, setKirimFor] = useState(null); // 213 (B-13): rahbar — bitta «Kirim» oynasi, to'lov darhol fakt
  const [labelFor, setLabelFor] = useState(null); // QR yorliq oynasi
  const [search, setSearch] = useState(initialFilter?.search || "");
  // Ctrl+K yoki boshqa bo'limdan qayta kelinganda filtrni yangilaymiz
  useEffect(() => {
    if (initialFilter?.search || initialFilter?.onlyDebt || initialFilter?.stage) setMonth(null);
    if (initialFilter?.search !== undefined) setSearch(initialFilter.search || "");
    if (initialFilter?.onlyDebt !== undefined) setOnlyDebt(!!initialFilter.onlyDebt);
    if (initialFilter?.stage !== undefined) setStageF(initialFilter.stage || null);
    // «Bugun» ekrani yoki QR yorliqdan — aniq buyurtmani ochamiz (telefonda pastki varaq, kompyuterda o'ng panel)
    if (initialFilter?.openId) {
      const o = orders.find((x) => x.id === initialFilter.openId);
      if (!o) showToast?.((allOrders || []).some((x) => x.id === initialFilter.openId && !x.deletedAt) ? "Bu buyurtma sizga tegishli emas" : "Buyurtma topilmadi");
      else if (isMobile) setSheetId(o.id);
      else setSelectedId(o.id);
    }
    // Ovozli yordamchidan: to'lov oynasi summa va to'lov turi bilan ochiladi
    if (initialFilter?.payId) {
      const o = orders.find((x) => x.id === initialFilter.payId);
      if (!o) showToast?.("Buyurtma topilmadi");
      else setPaymentsFor({ ...o, _prefill: initialFilter.pay || null });
    }
  }, [initialFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const [onlyDebt, setOnlyDebt] = useState(!!initialFilter?.onlyDebt);
  // 126-eskiz: Buyurtmalar — oyma-oy jadval. null = barcha oylar (boshqa bo'limdan filtr bilan kelganda ham)
  const curMonth = todayStr().slice(0, 7);
  const [month, setMonth] = useState(() => (initialFilter && (initialFilter.search || initialFilter.onlyDebt || initialFilter.stage) ? null : curMonth));
  const [onlyPaid, setOnlyPaid] = useState(false);
  // Yo'nalish — umumiy tanlovdan (menyu tepasida); bu yerda alohida tugma yo'q
  const globalLine = useLine();
  const line = globalLine.line;
  const setLine = (v) => { if (globalLine.canSwitch) globalLine.setLine(v); };
  const [selectedId, setSelectedId] = useState(null); // o'ng paneldagi buyurtma (kompyuterda)
  const marks = useOrderMarks(currentUser?.id);
  const pv = useOrderPeek();
  const [sheetId, setSheetId] = useState(null); // telefonda pastki varaqdagi buyurtma
  const [swiped, setSwiped] = useState(null); // telefonda surib ochilgan qator: { id, side }
  const blockTap = useRef(false);
  const ap = useApprovals();
  const [toolsOpen, setToolsOpen] = useState(false);
  const [importErrors, setImportErrors] = useState(null);
  const fileInputRef = useRef(null);
  const byLineAll = line === "all" ? orders : orders.filter((o) => (o.subcategory || "") === line);
  // Qidiruv — hamma oylar bo'yicha (mijozni topish uchun); aks holda tanlangan oy
  const effMonth = search.trim() ? null : month;
  const byLine = effMonth ? byLineAll.filter((o) => String(o.date || "").startsWith(effMonth)) : byLineAll;
  const counts = useMemo(() => ({
    all: byLine.length,
    debt: byLine.filter((o) => orderDebt(o) > 0).length,
    paid: byLine.filter((o) => orderDebt(o) <= 0).length,
  }), [byLine]);
  const stageCounts = useMemo(() => { const m = {}; byLine.forEach((o) => { const st = orderStage(o, legacyIdx); if (st) m[st] = (m[st] || 0) + 1; }); return m; }, [byLine, legacyIdx]);
  const list = byLine
    .filter((o) => !stageF || stageOf(o) === stageF)
    .filter((o) => !onlyDebt || orderDebt(o) > 0)
    .filter((o) => !onlyPaid || orderDebt(o) <= 0)
    .filter((o) => {
      if (!search.trim()) return true;
      // Aqlli qidiruv: har so'z nom, mijoz, telefon, joy, material, kod, summa yoki xodimda bo'lishi kerak
      const words = search.toLowerCase().split(/\s+/).filter(Boolean);
      if (words.length === 1 && (o.groupId || "").toLowerCase() === words[0]) return true;
      const c = custByKey.get(custKey(o.customer));
      const hay = [o.customer, o.orderNumber, o.title, o.place, o.materialType, o.manager, o.note, c?.phone, String(o.agreementUzs || ""), o.groupId].join(" ").toLowerCase();
      const digits = hay.replace(/[\s+()-]/g, "");
      return words.every((w) => hay.includes(w) || (/^[\d\s+()-]+$/.test(w) && digits.includes(w.replace(/[\s+()-]/g, ""))));
    })
    .sort((a, b) => (globalLine.split && lineOfOrder(a) !== lineOfOrder(b) ? (lineOfOrder(a) === "UVIXPRINT" ? -1 : 1) : a.date < b.date ? 1 : a.date > b.date ? -1 : String(b.orderNumber).localeCompare(String(a.orderNumber))))
    // 📌 qadalganlar ro'yxat boshida (yo'nalishlar yonma-yon bo'lsa — har yo'nalish ichida)
    .sort((a, b) => (globalLine.split && lineOfOrder(a) !== lineOfOrder(b) ? 0 : (marks.pinSet.has(b.id) ? 1 : 0) - (marks.pinSet.has(a.id) ? 1 : 0)));
  // «Mijoz bo'yicha»: filtrdan o'tgan buyurtmalar mijoz kesimida (nomi birlashtirilganlar — bitta mijoz)
  const groups = useMemo(() => {
    const m = new Map();
    for (const o of list) {
      const c = custByKey.get(custKey(o.customer));
      const id = c?.id || `k:${custKey(o.customer)}`;
      let g = m.get(id);
      if (!g) { g = { id, name: c?.name || o.customer || "Noma'lum", phone: c?.phone || "", customer: c, orders: [] }; m.set(id, g); }
      g.orders.push(o);
    }
    const mine = new Set(orders.map((o) => o.id));
    return [...m.values()].map((g) => {
      const allMine = (g.customer?.orders || g.orders).filter((o) => mine.has(o.id) && !o.deletedAt);
      const st = {}; g.orders.forEach((o) => { const x = orderStage(o, legacyIdx); if (x) st[x] = (st[x] || 0) + 1; });
      return { ...g, stages: st, total: g.orders.reduce((s, o) => s + (o.agreementUzs || 0), 0), debt: allMine.reduce((s, o) => s + orderDebt(o), 0), payable: allMine, last: g.orders[0]?.date || "", manager: g.orders[0]?.manager || "" };
    }).sort((a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : 0))
      .sort((a, b) => (globalLine.split ? (lineOfOrder(a.orders[0]) === lineOfOrder(b.orders[0]) ? 0 : lineOfOrder(a.orders[0]) === "UVIXPRINT" ? -1 : 1) : 0));
  }, [list, custByKey, orders, legacyIdx, globalLine.split]);
  const customerMode = viewMode === "customers";
  const calMode = viewMode === "calendar";
  const [calDay, setCalDay] = useState(null); // tanlangan kun (YYYY-MM-DD) yoki null = butun oy
  const [filtOpen, setFiltOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // Oy tanlanganda — butun oy oxirigacha bitta ro'yxatda (sahifalarsiz); «Barcha oylar»da — sahifalab
  const pageSize = effMonth ? Infinity : undefined;
  // Jadval kartasi ekran oxirigacha cho'ziladi (kam buyurtma bo'lsa ham — bo'sh joy bilan, Excel varag'idek)
  const [fillH, setFillH] = useState(0);
  useEffect(() => {
    if (isMobile) { setFillH(0); return undefined; }
    const calc = () => { const el = document.querySelector("[data-testid=orders-card]"); if (!el) return; const top = el.getBoundingClientRect().top + window.scrollY; setFillH(Math.max(240, Math.round(window.innerHeight - top - 28))); };
    calc();
    window.addEventListener("resize", calc);
    const t = setTimeout(calc, 300);
    return () => { window.removeEventListener("resize", calc); clearTimeout(t); };
  }, [isMobile, viewMode, list.length > 0, customerMode]); // eslint-disable-line react-hooks/exhaustive-deps
  const { page, setPage, totalPages, pageItems } = usePagination(list, [search, onlyDebt, onlyPaid, line, stageF, orders.length, effMonth], pageSize);
  const gp = usePagination(groups, [search, onlyDebt, onlyPaid, line, stageF, orders.length, effMonth], pageSize);
  const toggle = (id) => setExpanded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  async function changeStage(o, st) { const r = await setOrderStage(o.id, st); await onServerChange?.({ orders: [r.order], lead: r.lead || undefined }); }
  async function assign(o, kind, id) { const r = await assignOrderTask(o.id, { kind, assigneeId: id }); await onServerChange?.({ orders: [r.order], lead: r.lead || undefined }); }
  const selected = !isMobile && selectedId ? orders.find((o) => o.id === selectedId) || null : null;
  const sheetOrder = isMobile && sheetId ? orders.find((o) => o.id === sheetId) || null : null;
  // Mijoz bilan bog'lanish: ilovadagi Telegram chat, Telegram foydalanuvchi nomi yoki telefon
  const contactOf = (o) => {
    const c = o ? custByKey.get(custKey(o.customer)) : null;
    const tg = c?.chatLead && onOpenChat ? () => onOpenChat(c.chatLead) : c?.telegram ? () => window.open(tgLink(c.telegram), "_blank", "noopener") : null;
    return { phone: c?.phone || "", phoneHref: c?.phone ? telLink(c.phone) : null, onTelegram: tg };
  };
  const openSheet = (o) => { setSwiped(null); setSheetId(o.id); };
  useEffect(() => { if (selectedId) marks.touch(selectedId); }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (sheetId) marks.touch(sheetId); }, [sheetId]); // eslint-disable-line react-hooks/exhaustive-deps
  const flipKey = `${customerMode}|${(customerMode ? [] : pageItems).map((o) => o.id).join(",")}`;
  const flipRef = useFlip(flipKey);
  const listSum = useMemo(() => list.reduce((sum, o) => sum + (o.agreementUzs || 0), 0), [list]);
  const selectedPhone = useMemo(() => {
    if (!selected) return "";
    const k = custKey(selected.customer);
    const c = buildCustomers(allOrders || orders, leads || [], customerProfiles || []).find((x) => x.keys.includes(k));
    return c?.phone || "";
  }, [selected?.id, selected?.customer, allOrders, orders, leads, customerProfiles]); // eslint-disable-line react-hooks/exhaustive-deps

  function exportExcel(kind = "xlsx") {
    return exportWorkbook(list, [], categories, "Buyurtmalar", `UVIX_buyurtmalar_${effMonth || todayStr()}.xlsx`, { kind, split: globalLine.split, user: currentUser?.name, meta: [`Yo'nalish: ${globalLine.split ? "yonma-yon" : globalLine.line === "all" ? "barchasi" : globalLine.line}`, ...(effMonth ? [`Oy: ${effMonth}`] : []), `Buyurtmalar: ${list.length} ta`] });
  }

  async function downloadImportTemplate() {
    const XLSX = await loadXLSX();
    const wb = XLSX.utils.book_new();
    const rows = [{
      "Sana": todayStr(), "Mijoz": "Namuna Mijoz", "Sub kategoriya": "UVIXPRINT", "Material turi": "Shisha",
      "Mas'ul menedjer": "", "Kv/m": 10, "1 kv/m narxi ($, ixtiyoriy)": 0, "USD kursi (ixtiyoriy)": 0,
      "Umumiy buyurtma summasi (so'm)": 5000000,
      "Kraska summasi (so'm)": 0, "Material summasi (so'm)": 0, "Avans (so'm)": 0, "To'lov turi (karta/naqd/bank)": "naqd",
      "Kommentariya": "",
    }];
    const ws = XLSX.utils.json_to_sheet(rows);
    ws["!cols"] = Object.keys(rows[0]).map(() => ({ wch: 22 }));
    XLSX.utils.book_append_sheet(wb, ws, "Buyurtmalar");
    XLSX.writeFile(wb, "UVIX_buyurtma_namunasi.xlsx");
  }

  function parseExcelDate(XLSX, val) {
    // Excel'dan kelgan Date obyektlari odatda UTC-asosli bo'ladi (XLSX kutubxonasi shunday hosil qiladi),
    // shuning uchun bu yerda getUTC* metodlari ishlatiladi — mahalliy vaqt bilan aralashtirilsa,
    // sana bir kun siljib ketishi mumkin edi.
    if (val instanceof Date) return `${val.getUTCFullYear()}-${String(val.getUTCMonth() + 1).padStart(2, "0")}-${String(val.getUTCDate()).padStart(2, "0")}`;
    if (typeof val === "number") {
      const d = XLSX.SSF.parse_date_code(val);
      if (d) return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
    }
    if (typeof val === "string" && val.trim()) {
      const m = val.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
      return val.trim();
    }
    return todayStr();
  }
  function parseNum(v) {
    return parseInt(String(v ?? "0").replace(/[^\d]/g, ""), 10) || 0;
  }

  function handleImportFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const XLSX = await loadXLSX();
        const data = new Uint8Array(evt.target.result);
        const wb = XLSX.read(data, { type: "array" });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
        const newOrders = [];
        const errors = [];
        rows.forEach((row, idx) => {
          const customer = String(row["Mijoz"] || "").trim();
          const agreementUzs = parseNum(row["Umumiy buyurtma summasi (so'm)"]);
          if (!customer || !agreementUzs) {
            errors.push(`${idx + 2}-qator: "Mijoz" yoki "Umumiy buyurtma summasi (so'm)" to'g'ri emas`);
            return;
          }
          const dateStr = parseExcelDate(XLSX, row["Sana"]);
          const kraskaSum = parseNum(row["Kraska summasi (so'm)"]);
          const materialSum = parseNum(row["Material summasi (so'm)"]);
          const advance = parseNum(row["Avans (so'm)"]);
          const rawMethod = String(row["To'lov turi (karta/naqd/bank)"] || "naqd").trim().toLowerCase();
          const paymentType = ["karta", "naqd", "bank"].includes(rawMethod) ? rawMethod : "naqd";
          const bizLine = String(row["Sub kategoriya"] || "UVIXPRINT").trim().toUpperCase();
          const areaNum = parseFloat(row["Kv/m"]) || 0;
          const priceUsdNum = parseFloat(row["1 kv/m narxi ($, ixtiyoriy)"]) || 0;
          const exchangeRateNum = parseNum(row["USD kursi (ixtiyoriy)"]);
          const agreementUsd = areaNum * priceUsdNum;
          const order = {
            id: uid(),
            orderNumber: generateOrderNumber([...allOrders, ...newOrders], dateStr, bizLine === "UVONYX" ? "UVONYX" : "UVIXPRINT"),
            date: dateStr,
            customer,
            subcategory: bizLine === "UVONYX" ? "UVONYX" : "UVIXPRINT",
            materialType: String(row["Material turi"] || "").trim(),
            materialLines: agreementUsd > 0 ? [{ materialType: String(row["Material turi"] || "").trim(), area: areaNum, priceUsd: priceUsdNum, totalUsd: agreementUsd }] : [],
            manager: String(row["Mas'ul menedjer"] || "").trim(),
            area: areaNum,
            exchangeRate: exchangeRateNum,
            agreementUsd,
            agreementUzs,
            kraskaLines: kraskaSum > 0 ? [{ amount: kraskaSum }] : [],
            kraskaSum,
            materialSum,
            payments: advance > 0 ? [{
              id: uid(), amount: advance, date: dateStr, paymentType, comment: "Excel import",
              createdBy: currentUser.name, createdAt: new Date().toISOString(),
            }] : [],
            note: String(row["Kommentariya"] || "").trim(),
            createdBy: currentUser.name,
            createdAt: new Date().toISOString(),
          };
          newOrders.push(order);
        });
        if (newOrders.length > 0) onImportOrders(newOrders);
        setImportErrors(errors.length > 0 ? errors : null);
      } catch (err) {
        setImportErrors(["Faylni o'qib bo'lmadi. Excel formatini va namunani tekshiring."]);
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = "";
  }

  const importErrorsBox = importErrors && (

          <div style={{ marginTop: 12, padding: "10px 14px", background: THEME.roseBg, border: `1.5px solid ${THEME.roseBorder}`, borderRadius: 11 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: THEME.rose, marginBottom: 6, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span>Ba'zi qatorlar import qilinmadi:</span>
              <button onClick={() => setImportErrors(null)} style={{ background: "none", border: "none", cursor: "pointer", color: THEME.rose }}><X size={14} /></button>
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: THEME.roseText }}>
              {importErrors.map((e, i) => <li key={i}>{e}</li>)}
            </ul>
          </div>
  );
  const statusChips = [
    { k: "all", l: "Hammasi", n: counts.all, on: !onlyDebt && !onlyPaid, set: () => { setOnlyDebt(false); setOnlyPaid(false); } },
    { k: "debt", l: "Qarzdorlar", n: counts.debt, on: onlyDebt, set: () => { setOnlyDebt(true); setOnlyPaid(false); } },
    { k: "paid", l: "To'langan", n: counts.paid, on: onlyPaid, set: () => { setOnlyDebt(false); setOnlyPaid(true); } },
  ];
  // Yo'nalish chiplari — faqat «Ikkalasi» rejimida (aks holda butun ilova bitta yo'nalishda)
  const lineChips = [];
  const stageChips = ov.stages ? PROD_STAGES.filter((k) => stageCounts[k] || stageF === k) : [];
  const stageChip = (k) => {
    const c = prodColors(k); const on = stageF === k;
    return (
      <button key={k} type="button" onClick={() => setStageF(on ? null : k)} aria-pressed={on} data-stage-filter={k} className="uvix-fchip"
        style={{ height: 32, padding: "0 12px", borderRadius: 16, whiteSpace: "nowrap", cursor: "pointer", fontSize: 13, fontWeight: 500, display: "inline-flex", alignItems: "center", gap: 6,
          border: `1px solid ${on ? c.color : "transparent"}`, background: c.bg, color: c.color }}>
        <span style={{ width: 6, height: 6, borderRadius: "50%", background: "currentColor" }} />{PROD_LABEL[k]} <b style={{ fontWeight: 700 }}>{stageCounts[k] || 0}</b>
      </button>
    );
  };
  const MONTHS_UZ = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
  const monthName = (m) => `${MONTHS_UZ[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
  const shiftMonth = (m, d) => { const [y, mo] = m.split("-").map(Number); const t = new Date(y, mo - 1 + d, 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`; };
  const monthBtn = (on) => ({ height: 30, minWidth: 30, padding: on ? "0 12px" : 0, border: 0, borderRadius: 7, cursor: "pointer", fontSize: 13, fontWeight: on ? 700 : 600, fontFamily: "inherit", whiteSpace: "nowrap", background: on ? THEME.card : "transparent", color: on ? THEME.text : THEME.muted, boxShadow: on ? THEME.shadowSm : "none", display: "inline-flex", alignItems: "center", justifyContent: "center" });
  const monthBar = (
    <div role="group" aria-label="Oy" data-testid="orders-month" style={{ display: "inline-flex", alignItems: "center", background: THEME.chip, borderRadius: 9, padding: 3, gap: 2, flexShrink: 0 }}>
      <button type="button" aria-label="Oldingi oy" data-month-nav="prev" onClick={() => { setSearch(""); setMonth((m) => shiftMonth(m || curMonth, m ? -1 : 0)); }} style={monthBtn(false)}><ChevronLeft size={16} /></button>
      <button type="button" data-month-label={effMonth || "all"} title={effMonth ? "Bosing — barcha oylar" : "Bosing — joriy oy"} onClick={() => { setSearch(""); setMonth((m) => (m && !search.trim() ? null : curMonth)); }} style={monthBtn(true)}>
        {effMonth ? monthName(effMonth) : search.trim() ? "Barcha oylar · qidiruv" : "Barcha oylar"}
      </button>
      <button type="button" aria-label="Keyingi oy" data-month-nav="next" disabled={!!effMonth && effMonth >= curMonth} onClick={() => { setSearch(""); setMonth((m) => (m ? shiftMonth(m, 1) : curMonth)); }} style={{ ...monthBtn(false), opacity: effMonth && effMonth >= curMonth ? 0.35 : 1, cursor: effMonth && effMonth >= curMonth ? "default" : "pointer" }}><ChevronRight size={16} /></button>
    </div>
  );
  const listPaid = list.reduce((sum, o) => sum + orderTotalPaid(o), 0);
  const listDebt = list.reduce((sum, o) => sum + Math.max(0, orderDebt(o)), 0);
  const listCost = useMemo(() => (ov.cost ? list.reduce((a, o) => { const c = orderCosts(o, transactions); return { total: a.total + c.total, profit: a.profit + c.profit }; }, { total: 0, profit: 0 }) : { total: 0, profit: 0 }), [ov.cost, list, transactions]);
  const colCount = 4 + (ov.stages ? 1 : 0) + (ov.cost ? 3 : 0) + (ov.debt ? 2 : 0);
  const viewToggle = (
    <div role="group" aria-label="Ko'rinish" style={{ display: "inline-flex", background: THEME.chip, borderRadius: 9, padding: 3, gap: 2, flexShrink: 0 }}>
      {[["calendar", "▦ Kalendar"], ["list", "☰ Ro'yxat"], ["customers", "Mijoz bo'yicha"]].map(([v, l]) => (
        <button key={v} type="button" onClick={() => setViewMode(v)} aria-pressed={viewMode === v} data-view={v}
          style={{ height: 30, padding: "0 12px", border: 0, borderRadius: 7, cursor: "pointer", fontSize: 13, fontWeight: 600, fontFamily: "inherit", whiteSpace: "nowrap", background: viewMode === v ? THEME.card : "transparent", color: viewMode === v ? THEME.text : THEME.muted, boxShadow: viewMode === v ? THEME.shadowSm : "none" }}>{l}</button>
      ))}
    </div>
  );
  const chip = (on, onClick, children, key) => (
    <button key={key} type="button" onClick={onClick} aria-pressed={on} className="uvix-fchip"
      style={{ height: 32, padding: "0 12px", borderRadius: 16, whiteSpace: "nowrap", cursor: "pointer", fontSize: 13, fontWeight: 500, display: "inline-flex", alignItems: "center", gap: 6,
        border: `1px solid ${on ? THEME.text : THEME.border2}`, background: on ? THEME.text : THEME.card, color: on ? THEME.card : THEME.mutedDark }}>
      {children}
    </button>
  );
  function renderCalendar() {
    const m = effMonth || curMonth;
    const [y, mo] = m.split("-").map(Number);
    const first = new Date(y, mo - 1, 1); const lead = (first.getDay() + 6) % 7; const nDays = new Date(y, mo, 0).getDate();
    const byDay = new Map();
    for (const o of list) { const d = String(o.date || "").slice(0, 10); if (!d.startsWith(m)) continue; const a = byDay.get(d) || []; a.push(o); byDay.set(d, a); }
    const today = todayStr();
    const short = (n) => (n >= 1e6 ? `${(Math.round(n / 1e5) / 10).toLocaleString("ru-RU")} mln` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
    const day = calDay && calDay.startsWith(m) ? calDay : null;
    // 214: xotirjam ko'rinish — kompyuterda kalendar ixcham chapda, kun ro'yxati o'ngda (Kirimlardagi kabi); panel ochilsa — ustma-ust
    const side = !isMobile && !selected;
    const shown = day ? (byDay.get(day) || []) : list.filter((o) => String(o.date || "").startsWith(m));
    const groupsByDay = []; { const gm = new Map(); for (const o of shown) { const d = String(o.date || "").slice(0, 10); if (!gm.has(d)) { gm.set(d, []); groupsByDay.push([d, gm.get(d)]); } gm.get(d).push(o); } }
    const dayLabel = (d) => { const n = Number(d.slice(8, 10)); const mn = MONTHS_UZ[Number(d.slice(5, 7)) - 1].toLowerCase(); const yest = (() => { const t = new Date(); t.setDate(t.getDate() - 1); return t.toISOString().slice(0, 10); })(); return d === today ? `Bugun · ${n}-${mn}` : d === yest ? `Kecha · ${n}-${mn}` : `${n}-${mn}`; };
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push(<div key={`e${i}`} style={{ borderRight: `1px solid ${THEME.border}`, borderBottom: `1px solid ${THEME.border}` }} />);
    for (let n = 1; n <= nDays; n++) {
      const d = `${m}-${String(n).padStart(2, "0")}`; const os = byDay.get(d) || []; const sum = os.reduce((a, o) => a + (o.agreementUzs || 0), 0); const debtN = os.filter((o) => orderDebt(o) > 0).length;
      const sel = day === d; const isT = d === today; const future = d > today;
      cells.push(
        <button key={d} type="button" data-cal-day={d} disabled={!os.length} onClick={() => setCalDay(sel ? null : d)}
          style={{ textAlign: "left", minHeight: isMobile ? 50 : 58, padding: isMobile ? "4px 5px" : "5px 7px", border: 0, borderRight: `1px solid ${THEME.border}`, borderBottom: `1px solid ${THEME.border}`, fontFamily: "inherit", fontSize: 12, color: THEME.text, cursor: os.length ? "pointer" : "default", opacity: future ? 0.45 : 1,
            background: sel ? THEME.navActiveBg : os.length ? (THEME.isDark ? "rgba(74,222,128,.07)" : "#F1FAF4") : "transparent", outline: sel ? `2px solid ${THEME.blue || THEME.violet}` : "none", outlineOffset: -2 }}>
          <b style={{ fontSize: 12.5, color: isT ? (THEME.blue || THEME.violet) : THEME.text }}>{n}</b>
          {os.length > 0 && <span style={{ display: "block", marginTop: 3, color: THEME.green, fontWeight: 700, fontVariantNumeric: "tabular-nums", fontSize: isMobile ? 11 : 11.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{isMobile ? os.length : `${os.length} · ${short(sum)}`}</span>}
          {debtN > 0 && <span style={{ display: "block", color: THEME.rose, fontSize: 11.5 }}>{isMobile ? "●" : `● ${debtN} qarz`}</span>}
        </button>
      );
    }
    while (cells.length % 7) cells.push(<div key={`t${cells.length}`} style={{ borderRight: `1px solid ${THEME.border}`, borderBottom: `1px solid ${THEME.border}` }} />);
    const row = (o) => {
      const st = stageOf(o); const debt = orderDebt(o); const isSel = selected?.id === o.id;
      const col = !st ? THEME.dim : st === "delivered" ? THEME.green : prodColors(st).color;
      return (
        <div key={o.id} role="button" tabIndex={0} data-order-row={o.orderNumber} onClick={() => (isMobile ? openSheet(o) : setSelectedId(isSel ? null : o.id))} onKeyDown={(e) => e.key === "Enter" && (isMobile ? openSheet(o) : setSelectedId(o.id))} className="uvix-row"
          style={{ display: "flex", alignItems: "center", gap: 12, padding: isMobile ? "10px 12px" : "11px 16px", borderTop: `1px solid ${THEME.border}`, cursor: "pointer", background: isSel ? THEME.navActiveBg : undefined }}>
          <Avatar name={o.customer || orderTitle(o)} size={32} chatId={chatOf(o.customer)} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <b style={{ fontWeight: 600, display: "flex", alignItems: "center", gap: 6, overflow: "hidden", whiteSpace: "nowrap" }}><span title={st ? PROD_LABEL[st] : ""} style={{ width: 8, height: 8, borderRadius: 4, background: col, flex: "none" }} /><span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{orderTitle(o)}</span></b>
            <span style={{ display: "block", fontSize: 12, color: THEME.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.customer || "—"} · {o.orderNumber}</span>
          </span>
          <span style={{ textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
            <b style={{ display: "block", fontWeight: 600 }}>{fmt(o.agreementUzs || 0)}</b>
            {debt > 0 && <span style={{ fontSize: 12, color: THEME.rose, fontWeight: 600 }}>qarz {fmt(debt)}</span>}
          </span>
        </div>
      );
    };
    return (
      <div data-testid="orders-calendar" data-cal-layout={side ? "side" : "stack"} style={side ? { display: "grid", gridTemplateColumns: "minmax(0, 520px) minmax(0, 1fr)", alignItems: "start" } : undefined}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7,minmax(0,1fr))", borderBottom: side ? 0 : `1px solid ${THEME.border}`, borderRight: side ? `1px solid ${THEME.border}` : 0 }}>
          {["Du", "Se", "Cho", "Pa", "Ju", "Sha", "Ya"].map((w) => <div key={w} style={{ textAlign: "center", padding: "7px 0", fontSize: 12, color: THEME.muted, fontWeight: 600, borderRight: `1px solid ${THEME.border}`, borderBottom: `1px solid ${THEME.border}` }}>{w}</div>)}
          {cells}
        </div>
        <div style={side ? { minWidth: 0 } : { marginTop: 14, borderTop: `1px solid ${THEME.border}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "11px 16px", fontWeight: 700, fontSize: 13.5, borderBottom: side ? `1px solid ${THEME.border}` : 0 }}>
            {day ? dayLabel(day) : `Butun oy · ${monthName(m)}`}
            <span style={{ color: THEME.muted, fontWeight: 500 }}>· {shown.length} ta · {fmt(shown.reduce((a, o) => a + (o.agreementUzs || 0), 0))}</span>
            <span style={{ flex: 1 }} />
            {day && <button type="button" onClick={() => setCalDay(null)} style={{ border: 0, background: "none", color: THEME.muted, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}>Butun oy ✕</button>}
          </div>
          {shown.length === 0 ? <div style={{ padding: "18px 16px", color: THEME.muted, fontSize: 13 }}>Bu kunda buyurtma yo'q</div>
            : day ? shown.map(row) : groupsByDay.map(([d, os]) => (
              <Fragment key={d}>
                <div style={{ padding: "8px 16px", fontSize: 12, fontWeight: 700, color: THEME.muted, background: THEME.isDark ? THEME.hover : "#FAFAFA", borderTop: `1px solid ${THEME.border}` }}>{dayLabel(d)} <span style={{ fontWeight: 500 }}>· {os.length} ta</span></div>
                {os.map(row)}
              </Fragment>
            ))}
        </div>
      </div>
    );
  }
  function renderCustomers() {
    // Ustunlar proporsional (Linear/Stripe uslubi): ortiqcha joy hammasiga bo'linadi, gorizontal surgich yo'q
    const mode = isMobile || custW < 720 ? "cards" : custW < 1000 ? "compact" : "full";
    const cards = mode === "cards", compact = mode === "compact";
    const GRID = compact ? "20px minmax(140px,1.3fr) minmax(110px,1fr) minmax(100px,0.9fr) 96px 40px" : "28px minmax(180px,1.15fr) minmax(210px,1.35fr) minmax(140px,1fr) 110px 110px 92px";
    const payOf = (paid, total) => (total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : paid > 0 ? 100 : 0);
    const row = (o, last) => {
      const st = stageOf(o); const debt = orderDebt(o); const isSel = selected?.id === o.id; const paid = orderTotalPaid(o);
      const openO = () => (isMobile ? openSheet(o) : setSelectedId(isSel ? null : o.id));
      if (cards) return (
        <div key={o.id} role="button" tabIndex={0} data-order-row={o.orderNumber} onClick={openO} onKeyDown={(e) => e.key === "Enter" && openO()}
          className="uvix-row" style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 10, alignItems: "center", padding: "9px 14px 9px 30px", borderTop: `1px dashed ${THEME.border}`, cursor: "pointer" }}>
          <span style={{ minWidth: 0 }}>
            <b style={{ fontWeight: 600 }}>{orderTitle(o)}</b><span style={{ color: THEME.muted, fontVariantNumeric: "tabular-nums" }}> · {o.orderNumber}</span>{o.smetaPending && o.quoteV !== 2 && <span data-smeta-pending="1" title="Smeta to'ldirilmagan" style={{ marginLeft: 6, fontSize: 10.5, fontWeight: 700, padding: "1px 6px", borderRadius: 5, background: THEME.amberBg, color: THEME.amber }}>smeta yo'q</span>}{o.place && <> <PlaceTag place={o.place} small /></>}
            {ov.stages && <span style={{ display: "block", marginTop: 4 }}><StageChip stage={st} /></span>}
          </span>
          <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: debt > 0 ? THEME.rose : THEME.dim }}>{debt > 0 ? fmt(debt) : "—"}</span>
        </div>
      );
      return (
        <div key={o.id} role="button" tabIndex={0} data-order-row={o.orderNumber} onClick={() => setSelectedId(isSel ? null : o.id)} onKeyDown={(e) => e.key === "Enter" && setSelectedId(o.id)}
          className="uvix-row" style={{ display: "grid", gridTemplateColumns: GRID, gap: 10, alignItems: "center", padding: "8px 16px", borderTop: `1px solid ${THEME.border}`, cursor: "pointer", background: isSel ? THEME.navActiveBg : undefined, position: "relative" }}>
          <span />
          <span style={{ minWidth: 0, position: "relative", paddingLeft: 34 }}>
            <span aria-hidden style={{ position: "absolute", left: 14, top: -9, bottom: last ? "50%" : -9, width: 2, background: THEME.border2 }} />
            <span aria-hidden style={{ position: "absolute", left: 14, top: "50%", width: 14, height: 2, background: THEME.border2 }} />
            <b style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: 13.5, overflow: "hidden", whiteSpace: "nowrap", minWidth: 0 }}><span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{orderTitle(o)}</span>{o.place && <PlaceTag place={o.place} small />}</b>
            <span style={{ display: "block", fontSize: 12, color: THEME.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{o.orderNumber} · {compact ? fmt(o.agreementUzs || 0) : shortDateUz(o.date)}{st && !compact ? ` · ${stageHint(o, empById) || ""}` : ""}</span>
          </span>
          <span style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>{ov.stages && <><StageChip stage={st} />{!compact && <MiniMetro stage={st} />}</>}</span>
          <PayBar pct={payOf(paid, o.agreementUzs || 0)} left={debt} />
          {!compact && <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(o.agreementUzs || 0)}</span>}
          <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: debt > 0 ? THEME.rose : THEME.dim }}>{debt > 0 ? fmt(debt) : "—"}</span>
          <span style={{ textAlign: "right" }}><span className="uvix-iconbtn" style={{ ...getIconBtn(), display: "inline-grid", placeItems: "center", width: 28, height: 28 }} title="Tafsilot"><MoreHorizontal size={15} /></span></span>
        </div>
      );
    };
    const sorted = [...gp.pageItems];
    if (custSort === "debt") sorted.sort((a, b) => b.debt - a.debt);
    else if (custSort === "sum") sorted.sort((a, b) => b.total - a.total);
    const allOpen = gp.pageItems.length > 0 && gp.pageItems.every((g) => expanded.has(g.id));
    return (
      <div data-testid="customer-groups" data-mode={mode} ref={custBoxRef} style={{ maxWidth: 1600, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", borderBottom: `1px solid ${THEME.border}`, flexWrap: "wrap" }}>
          <b style={{ fontSize: 14 }}>{groups.length} mijoz</b>
          <span style={{ fontSize: 13, color: THEME.muted }}>· {money(groups.reduce((s0, g) => s0 + g.total, 0))} · qarz <b style={{ color: THEME.rose }}>{fmt(groups.reduce((s0, g) => s0 + g.debt, 0))}</b></span>
          <span style={{ flex: 1 }} />
          <button type="button" data-testid="expand-all" onClick={() => setExpanded(allOpen ? new Set() : new Set(gp.pageItems.map((g) => g.id)))} style={{ border: 0, background: "none", color: THEME.violet, fontWeight: 600, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>{allOpen ? "Hammasini yopish" : "Hammasini ochish"}</button>
          <select value={custSort} onChange={(e) => setCustSort(e.target.value)} aria-label="Saralash" data-testid="cust-sort" style={{ ...getInputStyle(), width: "auto", height: 32, padding: "0 8px", fontSize: 12.5 }}>
            <option value="last">Oxirgi buyurtma</option><option value="debt">Qarz ↓</option><option value="sum">Summa ↓</option>
          </select>
        </div>
        {!cards && (
          <div style={{ display: "grid", gridTemplateColumns: GRID, gap: 10, padding: "9px 16px", background: THEME.isDark ? THEME.hover : "#FAFAFA", borderBottom: `1px solid ${THEME.border}`, fontSize: 12, color: THEME.muted }}>
            <span /><span>Mijoz</span><span>{!ov.stages ? "" : compact ? "Bosqich" : "Ish bosqichi"}</span><span>To'lov</span>{!compact && <span style={{ textAlign: "right" }}>Summa</span>}<span style={{ textAlign: "right" }}>Qarz</span><span style={{ textAlign: "right" }}>{compact ? "" : "Amal"}</span>
          </div>
        )}
        {sorted.map((g) => {
          const open = expanded.has(g.id) || !!stageF;
          const paid = g.orders.reduce((s0, o) => s0 + orderTotalPaid(o), 0);
          const lines = [...new Set(g.orders.map((o) => (o.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT")))];
          const lineTxt = lines.length > 1 ? "2 yo'nalish" : lines[0];
          const sub = g.orders.length === 1 ? `1 buyurtma · ${g.orders[0].title || g.orders[0].materialType || g.orders[0].orderNumber}` : `${g.orders.length} buyurtma`;
          const payBtn = g.debt > 0 && (
            <button type="button" onClick={(e) => { e.stopPropagation(); setBatchFor({ name: g.name, orders: g.payable }); }} data-testid="batch-open" title="Umumiy to'lov" aria-label={`${g.name}: umumiy to'lov`}
              className="uvix-batch-btn"
              style={!cards && !compact
                ? { height: 30, display: "inline-flex", alignItems: "center", gap: 5, padding: "0 10px", borderRadius: 8, border: 0, background: THEME.greenSolid, color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }
                : { width: 30, height: 30, display: "inline-grid", placeItems: "center", borderRadius: 8, border: `1px solid ${THEME.border2}`, background: THEME.card, color: THEME.green, cursor: "pointer", padding: cards ? "0 10px" : 0, ...(cards ? { width: "auto", display: "inline-flex", gap: 6, fontSize: 12.5, fontWeight: 600, fontFamily: "inherit" } : {}) }}>
              <Wallet size={14} />{cards || !compact ? " To'lov" : null}
            </button>
          );
          const visibleOrders = stageF ? g.orders.filter((o) => stageOf(o) === stageF) : g.orders;
          return (
            <Fragment key={g.id}>
              <div role="button" tabIndex={0} aria-expanded={open} data-customer={g.name} onClick={() => toggle(g.id)} onKeyDown={(e) => e.key === "Enter" && toggle(g.id)}
                style={cards
                  ? { padding: "12px 14px", borderTop: `1px solid ${THEME.border}`, cursor: "pointer", background: open ? THEME.hover : undefined }
                  : { display: "grid", gridTemplateColumns: GRID, gap: 10, alignItems: "center", padding: "10px 16px", borderTop: `1px solid ${THEME.border}`, cursor: "pointer", background: open ? THEME.hover : undefined }}>
                {cards ? (
                  <>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      {open ? <ChevronDown size={16} color={THEME.muted} /> : <ChevronRight size={16} color={THEME.muted} />}
                      <Avatar name={g.name} size={32} chatId={chatOf(g.name)} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.name}</div>
                        <div style={{ fontSize: 12, color: THEME.dim }}>{g.orders.length} ta · {fmt(g.total)}{g.debt > 0 ? <span style={{ color: THEME.rose }}> · qarz {fmt(g.debt)}</span> : ""}</div>
                      </div>
                    </div>
                    {ov.stages && <div style={{ marginTop: 8 }}><StageBar counts={g.stages} /></div>}
                    <div style={{ marginTop: 6 }}><PayBar pct={payOf(paid, g.total)} left={g.debt} wide /></div>
                    {payBtn && <div style={{ marginTop: 8 }}>{payBtn}</div>}
                  </>
                ) : (
                  <>
                    {open ? <ChevronDown size={16} color={THEME.muted} /> : <ChevronRight size={16} color={THEME.muted} />}
                    <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                      <Avatar name={g.name} size={32} chatId={chatOf(g.name)} />
                      <span style={{ minWidth: 0 }}>
                        <span style={{ display: "block", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.name}</span>
                        <span style={{ display: "block", fontSize: 12, color: THEME.dim, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{compact ? <><b style={{ color: THEME.text, fontVariantNumeric: "tabular-nums" }}>{fmt(g.total)}</b> · {g.orders.length} ta · </> : `${sub} · `}<b style={{ color: lines.length > 1 ? THEME.muted : lineColor(lines[0], THEME.isDark) }}>{compact ? (lines.length > 1 ? "2 yo'n." : lines[0] === "UVONYX" ? "ONYX" : "UVIX") : lineTxt}</b></span>
                      </span>
                    </span>
                    {ov.stages ? <MetroLine counts={g.stages} orders={g.orders} stageOf={stageOf} compact={compact} onPick={(st) => setStageF(stageF === st ? null : st)} /> : <span />}
                    <PayBar pct={payOf(paid, g.total)} left={g.debt} />
                    {!compact && <span style={{ textAlign: "right", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{fmt(g.total)}</span>}
                    <span style={{ textAlign: "right", fontWeight: g.debt ? 600 : 400, color: g.debt ? THEME.rose : THEME.dim, fontVariantNumeric: "tabular-nums" }}>{g.debt ? fmt(g.debt) : "—"}</span>
                    <span style={{ textAlign: "right" }}>{payBtn}</span>
                  </>
                )}
              </div>
              {open && visibleOrders.map((o, i) => row(o, i === visibleOrders.length - 1))}
            </Fragment>
          );
        })}
      </div>
    );
  }
  const fileInput = <input ref={fileInputRef} type="file" accept=".xlsx,.xls" onChange={handleImportFile} style={{ display: "none" }} />;

  return (
    <div>
      {isMobile ? (
        <>
          <div style={{ display: "flex", gap: 8 }}>
            <label style={{ flex: 1, position: "relative", display: "block" }}>
              <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Qidirish</span>
              <Search size={17} style={{ position: "absolute", left: 13, top: 14, color: THEME.muted }} />
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nom, mijoz, telefon, summa"
                style={{ ...getInputStyle(), height: 46, paddingLeft: 38, fontSize: 15, background: THEME.card }} />
            </label>
            <button type="button" onClick={() => setToolsOpen((v) => !v)} aria-expanded={toolsOpen} aria-label="Excel va boshqa amallar"
              style={{ width: 46, height: 46, flexShrink: 0, borderRadius: 10, border: `1px solid ${toolsOpen ? THEME.text : THEME.border2}`, background: THEME.card, color: THEME.text, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
              <SlidersHorizontal size={19} />
            </button>
          </div>
          {/* Filtrlar aylantirganda tepada yopishib turadi (ota — butun bo'lim, shuning uchun alohida) */}
          <div style={{ display: "flex", gap: 6, overflowX: "auto", margin: "4px -16px", padding: "6px 16px", position: "sticky", top: 0, zIndex: 20, background: THEME.surface }} role="group" aria-label="Holat bo'yicha filtr" className="uvix-noscrollbar uvix-m-filters" data-testid="m-filters">
            {statusChips.map((c) => chip(c.on, c.set, <>{c.l} <b style={{ fontWeight: 600, opacity: 0.75 }}>{c.n}</b></>, c.k))}
            {stageChips.map(stageChip)}
            {lineChips.map((c) => chip(line === c.v, () => setLine(line === c.v ? "all" : c.v), c.l, c.v))}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 14 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {monthBar}
            <span data-testid="orders-summary-m" style={{ fontSize: 12.5, color: THEME.dim, fontVariantNumeric: "tabular-nums" }}>{list.length} ta · {moneyCompact(listSum).replace(/ (mln|mlrd) so'm$/, " $1")}{listDebt > 0 ? <> · qarz <b style={{ color: THEME.rose, fontWeight: 600 }}>{moneyCompact(listDebt).replace(/ (mln|mlrd) so'm$/, " $1")}</b></> : null}</span>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {viewToggle}
            <div style={{ flex: 1 }} />
            <Button onClick={() => onNewOrder?.()} data-testid="new-order"><Plus size={15} /> Yangi</Button>
          </div>
          {toolsOpen && (
            <Card style={{ padding: 8, display: "flex", flexDirection: "column", gap: 2 }}>
              {[
                { icon: Download, l: "Excel'ga yuklab olish", on: exportExcel, dis: list.length === 0 },
                { icon: Upload, l: "Excel'dan import qilish", on: () => fileInputRef.current?.click() },
                { icon: FileBarChart2, l: "Import namunasi", on: downloadImportTemplate },
              ].map(({ icon: Ic, l, on, dis }) => (
                <button key={l} type="button" disabled={dis} onClick={() => { setToolsOpen(false); on(); }}
                  style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 46, padding: "0 10px", border: 0, background: "none", color: THEME.text, fontSize: 14.5, borderRadius: 10, cursor: dis ? "default" : "pointer", opacity: dis ? 0.45 : 1, textAlign: "left" }}>
                  <Ic size={18} color={THEME.muted} /> {l}
                </button>
              ))}
            </Card>
          )}
          {fileInput}
          {importErrorsBox}
          </div>
        </>
      ) : calMode ? (
      <div style={{ marginBottom: 14, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", position: "relative" }} data-testid="orders-calhead">
        {monthBar}
        <div style={{ fontSize: 13, color: THEME.dim, fontVariantNumeric: "tabular-nums", marginLeft: 4, whiteSpace: "nowrap" }} data-testid="orders-summary">
          <b style={{ color: THEME.text }}>{list.length}</b> buyurtma · <b style={{ color: THEME.text }}>{moneyCompact(listSum).replace(/ (mln|mlrd) so'm$/, " $1")}</b>{listDebt > 0 && <> · qarz <b style={{ color: THEME.rose }}>{moneyCompact(listDebt).replace(/ (mln|mlrd) so'm$/, " $1")}</b></>}
        </div>
        <div style={{ flex: 1 }} />
        {viewToggle}
        {searchOpen || search ? (
          <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} onBlur={() => !search && setSearchOpen(false)} placeholder="Nom, mijoz, telefon…" data-testid="orders-search" style={{ ...getInputStyle(), minHeight: 34, height: 34, width: 220, borderRadius: 17 }} />
        ) : <Button variant="ghost" onClick={() => setSearchOpen(true)} aria-label="Qidiruv"><Search size={15} /></Button>}
        <Button variant="ghost" onClick={() => setFiltOpen((v) => !v)} data-testid="orders-filter">{onlyDebt ? "Qarzdorlar" : onlyPaid ? "To'langan" : stageF ? PROD_LABEL[stageF] : "Filtr"} ▾</Button>
        {(isAdmin || can("orders.create")) && <Button onClick={() => onNewOrder?.()} data-testid="new-order"><Plus size={15} /> Yangi</Button>}
        {fileInput}
        {filtOpen && (
          <>
            <div onClick={() => setFiltOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 40 }} />
            <Card style={{ position: "absolute", right: 0, top: 42, zIndex: 41, width: 250, padding: 8, display: "flex", flexDirection: "column", gap: 2, fontSize: 13 }} data-testid="orders-filter-menu">
              {[["HOLAT", statusChips.map((c) => ({ k: c.k, l: c.l, n: c.n, on: c.on && !stageF, act: () => { c.set(); setStageF(null); } }))],
                ["BOSQICH", stageChips.map((k) => ({ k, l: PROD_LABEL[k], n: stageCounts[k] || 0, on: stageF === k, dot: prodColors(k).color, act: () => setStageF(stageF === k ? null : k) }))],
                ["EXCEL", [{ k: "x1", l: "Excel'ga yuklab olish", act: exportExcel }, { k: "x2", l: "Excel'dan import", act: () => fileInputRef.current?.click() }, { k: "x3", l: "Import namunasi", act: downloadImportTemplate }]],
              ].map(([h, items]) => items.length > 0 && (
                <Fragment key={h}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: THEME.muted, letterSpacing: ".04em", padding: "6px 8px 2px" }}>{h}</div>
                  {items.map((it) => (
                    <button key={it.k} type="button" onClick={() => { it.act(); setFiltOpen(false); }} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 8px", border: 0, borderRadius: 8, cursor: "pointer", fontFamily: "inherit", fontSize: 13, textAlign: "left", color: THEME.text, background: it.on ? THEME.navActiveBg : "transparent" }}>
                      {it.dot && <span style={{ width: 8, height: 8, borderRadius: 4, background: it.dot }} />}<span style={{ flex: 1 }}>{it.l}</span>{it.n != null && <b style={{ color: it.k === "debt" ? THEME.rose : THEME.muted }}>{it.n}</b>}
                    </button>
                  ))}
                </Fragment>
              ))}
            </Card>
          </>
        )}
        {importErrorsBox}
      </div>
      ) : (
      <div style={{ marginBottom: 14, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          {monthBar}
          <div style={{ fontSize: 13, color: THEME.dim, fontVariantNumeric: "tabular-nums", marginRight: 4, marginLeft: 4, whiteSpace: "nowrap" }} data-testid="orders-summary" title={`Ro'yxatdagi buyurtmalar jami: ${money(listSum)}`}>{list.length} ta buyurtma · jami {moneyCompact(listSum).replace(/ (mln|mlrd) so'm$/, " $1")}</div>
          <div style={{ flex: 1 }} />
          {viewToggle}
          {fileInput}
          <Button variant="ghost" onClick={downloadImportTemplate} title="Excel namunasini yuklab olish"><FileBarChart2 size={14} /> Namuna</Button>
          <Button variant="ghost" onClick={() => fileInputRef.current?.click()}><Upload size={14} /> Excel yuklash</Button>
          <ExportMenu onExport={exportExcel} disabled={list.length === 0} />
          {(isAdmin || can("orders.create")) && <Button onClick={() => onNewOrder?.()} data-testid="new-order"><Plus size={15} /> Yangi buyurtma</Button>}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }} role="group" aria-label="Filtrlar">
          {statusChips.map((c) => chip(c.on, c.set, <>{c.l} <b style={{ fontWeight: 600, opacity: 0.75 }}>{c.n}</b></>, c.k))}
          {stageChips.length > 0 && <span style={{ width: 1, height: 20, background: THEME.border2, margin: "0 4px" }} />}
          {stageChips.map(stageChip)}
          <span style={{ width: 1, height: 20, background: THEME.border2, margin: "0 4px" }} />
          {lineChips.map((c) => chip(line === c.v, () => setLine(line === c.v ? "all" : c.v), c.l, c.v))}
          {(search || onlyDebt || onlyPaid || stageF) && (
            <button type="button" onClick={() => { setSearch(""); setOnlyDebt(false); setOnlyPaid(false); setStageF(null); }} style={{ background: "none", border: 0, color: THEME.violet, fontSize: 13, fontWeight: 600, cursor: "pointer", padding: "0 6px" }}>Tozalash</button>
          )}
          <div style={{ flex: 1 }} />
          <label style={{ position: "relative", display: "block" }}>
            <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Qidiruv</span>
            <Search size={14} style={{ position: "absolute", left: 11, top: 11, color: THEME.dim }} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nom, mijoz, telefon, joy, summa…" data-testid="orders-search" style={{ ...getInputStyle(), minHeight: 36, height: 36, paddingLeft: 32, width: 280, borderRadius: 18 }} />
          </label>
        </div>
        {importErrorsBox}
      </div>
      )}
      <style>{ORDER_VISUAL_CSS()}</style>
      {!isMobile && <OrderPeek peek={pv.peek} stageLabel={pv.peek ? PROD_LABEL[stageOf(pv.peek.o)] : ""} debtOf={orderDebt} />}
      {!customerMode && !calMode && !search && <RecentOrders orders={orders} recent={marks.recent} pinSet={marks.pinSet} onOpen={(o) => (isMobile ? openSheet(o) : setSelectedId(o.id))} />}
      <div className={selected ? "uvix-split uvix-split-open" : "uvix-split"}>
      <Card style={{ padding: 0, overflowX: "auto", minWidth: 0, minHeight: fillH || undefined }} className="uvix-scroll" data-testid="orders-card">
        {list.length === 0 && !calMode ? <EmptyState text={stageF || search || onlyDebt || onlyPaid ? "Bu filtr bo'yicha buyurtma yo'q" : effMonth && byLineAll.length ? `${monthName(effMonth)} — buyurtma yo'q` : "Hali buyurtma kiritilmagan"} /> : calMode ? renderCalendar() : customerMode ? renderCustomers() : isMobile ? (
          <div ref={flipRef}>
            {pageItems.map((o) => {
              const paid = orderTotalPaid(o);
              const debt = orderDebt(o);
              const total = Math.max(0, (o.agreementUzs || 0) - orderBrakSum(o, transactions));
              const st = stageOf(o);
              const ct = contactOf(o);
              return (
                <MobileOrderRow key={o.id} order={o} stage={st} showStage={ov.stages} paid={paid} debt={debt} total={total}
                  pinned={marks.pinSet.has(o.id)} onPin={() => marks.togglePin(o.id)}
                  open={swiped?.id === o.id ? swiped.side : null}
                  onOpenChange={(side) => setSwiped(side ? { id: o.id, side } : null)}
                  onTouch={() => { blockTap.current = !!swiped && swiped.id !== o.id; if (blockTap.current) setSwiped(null); }}
                  onTap={() => { if (blockTap.current) { blockTap.current = false; return; } openSheet(o); }}
                  onPay={() => setPaymentsFor(o)}
                  onDeliver={() => changeStage(o, "delivered").then(() => showToast?.(`${o.orderNumber} — mijozga topshirildi`)).catch((e) => showToast?.(e.message))}
                  onTelegram={ct.onTelegram} phoneHref={ct.phoneHref} />
              );
            })}
          </div>
        ) : (
          <table className="uvix-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead>
              <tr style={{ textAlign: "left", background: THEME.isDark ? THEME.hover : "#FAFAFA", borderBottom: `1px solid ${THEME.border}` }}>
                {[["Buyurtma"], ["Mijoz"], ov.stages && ["Holat"], ov.cost && ["Material"], ["Summa, so'm", "right"], ov.debt && ["To'langan", "right"], ov.debt && ["Qarz", "right"], ov.cost && ["Xarajat"], ov.cost && ["Foyda", "right"], [""]].filter(Boolean).map(([h, al]) => (
                  <th key={h || "act"} style={{ padding: "10px 16px", fontSize: 12.5, color: THEME.muted, fontWeight: 500, whiteSpace: "nowrap", textAlign: al || "left" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody ref={flipRef}>
              {pageItems.map((o, i) => {
                const paid = orderTotalPaid(o);
                const debt = orderDebt(o);
                const brakSum = orderBrakSum(o, transactions);
                // «Yonma-yon»: yo'nalishlar aralashmaydi — har yo'nalish o'z sarlavhasi ostida
                const lineHead = globalLine.split && (i === 0 || lineOfOrder(pageItems[i - 1]) !== lineOfOrder(o));
                const isSel = selected?.id === o.id;
                const mat = [o.materialType, o.area ? `${String(o.area).replace(".", ",")} m²` : ""].filter(Boolean).join(" · ");
                const st = stageOf(o);
                return (<Fragment key={o.id}>
                  {lineHead && <tr data-line-group={lineOfOrder(o)}><td colSpan={colCount} style={{ padding: "9px 16px", fontWeight: 800, fontSize: 13, color: lineColor(lineOfOrder(o), THEME.isDark), background: lineColor(lineOfOrder(o), THEME.isDark) + "12", borderTop: `3px solid ${lineColor(lineOfOrder(o), THEME.isDark)}` }}>● {lineOfOrder(o)} · {list.filter((x) => lineOfOrder(x) === lineOfOrder(o)).length} ta</td></tr>}
                  <tr key={o.id} data-flip={o.id} data-order={o.orderNumber} className={`uvix-row${isSel ? " uvix-row-selected" : ""}`} aria-selected={isSel}
                    style={{ borderBottom: `1px solid ${THEME.border}`, cursor: "pointer", background: isSel ? THEME.navActiveBg : undefined }}
                    onMouseEnter={(e) => pv.enter(o, e.currentTarget)} onMouseLeave={pv.leave}
                    onClick={() => { pv.leave(); setSelectedId(isSel ? null : o.id); }}>
                    <td style={{ padding: "8px 16px", maxWidth: 420, minWidth: 260 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
                      <OrderThumb order={o} size={44} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                        <b data-otitle style={{ fontWeight: 650, fontSize: 14.5, color: THEME.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0, flexShrink: 1 }}>{orderTitle(o)}</b>
                        {o.place && <PlaceTag place={o.place} small />}
                        {isNoMoney(o, pulStartD) && <NoMoneyTag />}
                        {o.smetaPending && o.quoteV !== 2 && <span data-smeta-pending="1" title="Bot orqali ochilgan — xizmatlarni smetada kiriting" style={{ fontSize: 10.5, fontWeight: 700, padding: "1px 6px", borderRadius: 5, background: THEME.amberBg, color: THEME.amber, whiteSpace: "nowrap", flexShrink: 0 }}>smeta yo'q</span>}
                        <PinButton on={marks.pinSet.has(o.id)} onClick={() => marks.togglePin(o.id)} />
                      </div>
                      <div style={{ fontSize: 12, color: THEME.dim, display: "flex", gap: 6, alignItems: "center", whiteSpace: "nowrap", minWidth: 0 }}>
                        <span style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 11.5 }}>{o.orderNumber}</span>
                        <span>·</span>
                        {shortDateUz(o.date)}
                        {ov.line && o.subcategory && <span style={{ fontSize: 11, fontWeight: 600, color: THEME.muted, background: THEME.chip, padding: "0 5px", borderRadius: 4, lineHeight: "17px" }}>{o.subcategory}</span>}
                        {o.groupId && o.groupSize > 1 && <span data-group={o.groupId} style={{ fontSize: 11, fontWeight: 600, color: THEME.violet, background: THEME.violetSoft, padding: "0 6px", borderRadius: 4, lineHeight: "17px" }}>{o.groupId} · {o.groupIdx}/{o.groupSize}</span>}
                      </div>
                      </div>
                      </div>
                    </td>
                    <td style={{ padding: "10px 16px", maxWidth: 260 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                        <Avatar name={o.customer} size={28} chatId={chatOf(o.customer)} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.customer || "-"}</div>
                          {ov.people && o.manager && <div style={{ fontSize: 12, color: THEME.dim, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.manager}</div>}
                        </div>
                      </div>
                    </td>
                    {ov.stages && <td style={{ padding: "10px 16px", maxWidth: 190 }}><StageChip stage={st} hint={st ? stageHint(o, empById) : ""} /></td>}
                    {ov.cost && <td style={{ padding: "10px 16px", maxWidth: 200 }}>
                      <div style={{ color: mat ? THEME.mutedDark : THEME.dim, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{mat || "—"}</div>
                    </td>}
                    <td style={{ padding: "10px 16px", whiteSpace: "nowrap", textAlign: "right" }}>
                      {brakSum > 0 ? (
                        <>
                          <div style={{ fontWeight: 500 }}>{fmt((o.agreementUzs || 0) - brakSum)}</div>
                          <div style={{ fontSize: 12, color: THEME.rose }}>brak −{fmt(brakSum)}</div>
                        </>
                      ) : (
                        <div style={{ fontWeight: 500 }}>{fmt(o.agreementUzs || 0)}</div>
                      )}
                      {o.agreementUsd ? <div style={{ fontSize: 12, color: THEME.dim }}>{usd(o.agreementUsd)}</div> : null}
                    </td>
                    {ov.debt && <td style={{ padding: "10px 16px", whiteSpace: "nowrap", textAlign: "right", color: paid ? THEME.text : THEME.dim }}>{paid ? fmt(paid) : "—"}</td>}
                    {ov.debt && <td style={{ padding: "10px 16px", whiteSpace: "nowrap", textAlign: "right", fontWeight: debt > 0 ? 600 : 400, color: debt > 0 ? THEME.rose : THEME.dim }}>{debt > 0 ? fmt(debt) : "—"}</td>}
                    {ov.cost && (() => { const c = orderCosts(o, transactions); return (<>
                      <td data-testid="order-cost" style={{ padding: "8px 16px", maxWidth: 260 }}>
                        {c.total > 0 ? <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>{Object.entries(c.by).map(([k, v]) => <span key={k} style={{ fontSize: 11.5, padding: "1px 6px", borderRadius: 5, background: THEME.chip, color: THEME.mutedDark, whiteSpace: "nowrap" }}>{k} {fmt(v)}</span>)}</div> : <span style={{ color: THEME.dim }}>—</span>}
                      </td>
                      <td data-testid="order-profit" style={{ padding: "10px 16px", whiteSpace: "nowrap", textAlign: "right", fontWeight: 600, color: c.profit >= 0 ? THEME.green : THEME.rose }}>{fmt(c.profit)}</td>
                    </>); })()}
                    <td style={{ padding: "6px 12px 6px 4px", width: 1 }} onClick={(e) => e.stopPropagation()}>
                      <div className="uvix-row-actions" style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}>
                        <button onClick={() => setPaymentsFor(o)} title="To'lovlar" aria-label="To'lovlar" className="uvix-iconbtn" style={getIconBtn()}><Landmark size={14} /></button>
                        <button onClick={() => setInvoiceFor(o)} title="Hisob-faktura" aria-label="Hisob-faktura" className="uvix-iconbtn" style={getIconBtn()} data-invoice={o.id}><FileText size={14} /></button>
                        {canEdit(o) && <button onClick={() => (onEditOrder ? onEditOrder(o) : setModal({ edit: o }))} title="Tahrirlash" aria-label="Tahrirlash" className="uvix-iconbtn" style={getIconBtn()}><Pencil size={14} /></button>}
                        {canDel(o) && (
                          <button onClick={() => setConfirmDel(o)} title="O'chirish" aria-label="O'chirish" className="uvix-iconbtn" style={getIconBtn()}><Trash2 size={14} color={THEME.rose} /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                </Fragment>);
              })}
            </tbody>
            {list.length > 0 && (
              <tfoot data-testid="orders-total">
                <tr style={{ borderTop: `2px solid ${THEME.text}` }}>
                  <td colSpan={2 + (ov.stages ? 1 : 0) + (ov.cost ? 1 : 0)} style={{ padding: "12px 16px", fontSize: 13.5 }}><b>{effMonth ? `${MONTHS_UZ[Number(effMonth.slice(5, 7)) - 1]} jami` : "Jami"}</b> <span style={{ color: THEME.muted }}>· {list.length} ta buyurtma</span></td>
                  <td style={{ padding: "12px 16px", textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{fmt(listSum)}</td>
                  {ov.debt && <td style={{ padding: "12px 16px", textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{fmt(listPaid)}</td>}
                  {ov.debt && <td style={{ padding: "12px 16px", textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", color: listDebt > 0 ? THEME.rose : THEME.muted }}>{listDebt > 0 ? fmt(listDebt) : "—"}</td>}
                  {ov.cost && <td data-testid="orders-cost-total" style={{ padding: "12px 16px", fontWeight: 700, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{fmt(listCost.total)}</td>}
                  {ov.cost && <td style={{ padding: "12px 16px", textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", color: listCost.profit >= 0 ? THEME.green : THEME.rose }}>{fmt(listCost.profit)}</td>}
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        )}
        {calMode ? null : customerMode
          ? <Pagination page={gp.page} totalPages={gp.totalPages} onChange={gp.setPage} totalCount={groups.length} />
          : <Pagination page={page} totalPages={totalPages} onChange={setPage} totalCount={list.length} />}
      </Card>
      {selected && (
        <>
          <div className="uvix-split-backdrop" onClick={() => setSelectedId(null)} />
          <OrderPanel
            chatId={chatOf(selected.customer)}
            order={selected}
            transactions={transactions}
            phone={selectedPhone}
            canDelete={canDel(selected)}
            canFixStage={isAdmin}
            canSeeProfit={isAdmin || can("orders.profit")}
            onClose={() => setSelectedId(null)}
            onPayments={() => (isAdmin ? setKirimFor(selected) : setPaymentsFor(selected))}
            onInvoice={() => setInvoiceFor(selected)}
            onEdit={canEdit(selected) ? () => (onEditOrder ? onEditOrder(selected) : setModal({ edit: selected })) : null}
            onDelete={() => setConfirmDel(selected)}
            stage={stageOf(selected)}
            employees={employees}
            siblings={selected.groupId ? (allOrders || orders).filter((o) => o.groupId === selected.groupId && !o.deletedAt).sort((a, b) => (a.groupIdx || 0) - (b.groupIdx || 0)) : null}
            onStage={(st) => changeStage(selected, st)}
            onAssign={(kind, id) => assign(selected, kind, id)}
            onSelectOrder={(id) => setSelectedId(id)}
            pending={ap?.forOrder(selected.id)}
            onLabel={() => setLabelFor(selected)}
          />
        </>
      )}
      </div>
      {sheetOrder && (() => {
        const ct = contactOf(sheetOrder);
        return (
          <OrderPanel
            variant="sheet"
            chatId={chatOf(sheetOrder.customer)}
            order={sheetOrder}
            transactions={transactions}
            phone={ct.phone}
            phoneHref={ct.phoneHref}
            onTelegram={ct.onTelegram}
            canDelete={canDel(sheetOrder)}
            canFixStage={isAdmin}
            canSeeProfit={isAdmin || can("orders.profit")}
            onClose={() => setSheetId(null)}
            onPayments={() => (isAdmin ? setKirimFor(sheetOrder) : setPaymentsFor(sheetOrder))}
            onInvoice={() => setInvoiceFor(sheetOrder)}
            onEdit={canEdit(sheetOrder) ? () => (onEditOrder ? onEditOrder(sheetOrder) : setModal({ edit: sheetOrder })) : null}
            onDelete={() => setConfirmDel(sheetOrder)}
            stage={stageOf(sheetOrder)}
            employees={employees}
            siblings={sheetOrder.groupId ? (allOrders || orders).filter((o) => o.groupId === sheetOrder.groupId && !o.deletedAt).sort((a, b) => (a.groupIdx || 0) - (b.groupIdx || 0)) : null}
            onStage={(st) => changeStage(sheetOrder, st)}
            onAssign={(kind, id) => assign(sheetOrder, kind, id)}
            onSelectOrder={(id) => setSheetId(id)}
            pending={ap?.forOrder(sheetOrder.id)}
            onLabel={() => setLabelFor(sheetOrder)}
          />
        );
      })()}
      {modal && (
        <OrderForm
          initial={modal.edit}
          currentUser={currentUser}
          categories={categories}
          employees={employees}
          settings={settings}
          allOrders={allOrders}
          transactions={transactions}
          customers={customerList}
          onAddSubcategory={onAddSubcategory}
          onClose={() => setModal(null)}
          onSave={(order, linkedExpenseTx, extra) => {
            onSaveOrder(order, !!modal.edit, linkedExpenseTx, extra);
            setModal(null);
          }}
          onUploadPhotos={onUploadPhotos}
          onDeletePhoto={onDeletePhoto}
          prefillCustomer={modal.prefillCustomer}
        />
      )}
      {kirimFor && <IncomeOrderModal line={kirimFor.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT"} order={kirimFor} orders={orders} onClose={() => setKirimFor(null)} showToast={showToast}
        onPay={(o, amount, type, fxDiff, usdx) => onAddPayment?.(o.id, [{ id: uid(), amount, date: todayStr(), paymentType: type, ...(usdx || {}), comment: "Buyurtma · Kirim", createdBy: currentUser?.name || "", createdAt: new Date().toISOString(), ...(type === "karta" ? {} : { fact: { by: type === "bank" ? "bank" : "cash", via: "pul", at: new Date().toISOString(), who: currentUser?.name || "" } }) }], { fxDiff })}
        onMore={() => { setPaymentsFor(kirimFor); setKirimFor(null); }} />}
      {invoiceFor && <InvoiceModal order={invoiceFor} customer={invoiceCustomer} isAdmin={isAdmin} onClose={() => setInvoiceFor(null)} />}
      {batchFor && (
        <BatchPayModal customerName={batchFor.name} orders={batchFor.orders} onClose={() => setBatchFor(null)}
          onDone={(r) => { setBatchFor(null); onServerChange?.({ orders: r.orders }); showToast?.(`To'lov ${r.orders.length} ta buyurtmaga taqsimlandi`); }} />
      )}
      {paymentsFor && (
        <PaymentsModal
          order={orders.find((o) => o.id === paymentsFor.id) || paymentsFor}
          prefill={paymentsFor._prefill || null}
          transactions={transactions}
          currentUser={currentUser}
          isAdmin={isAdmin}
          onClose={() => setPaymentsFor(null)}
          onAddPayment={onAddPayment}
          onDeletePayment={onDeletePayment}
        />
      )}
      {confirmDel && !directDel && ap && (
        <ApprovalRequestModal kind="order_delete" order={confirmDel} onClose={() => setConfirmDel(null)}
          onSubmit={async (b) => { await ap.request(b); showToast?.("O'chirish so'rovi adminga yuborildi"); }} />
      )}
      {labelFor && (
        <Suspense fallback={null}>
          <LabelModal order={labelFor} onClose={() => setLabelFor(null)}
            group={labelFor.groupId ? (allOrders || orders).filter((o) => o.groupId === labelFor.groupId && !o.deletedAt).sort((a, b) => (a.groupIdx || 0) - (b.groupIdx || 0)) : null} />
        </Suspense>
      )}
      {confirmDel && (directDel || !ap) && (
        <ConfirmDialog
          message={`${confirmDel.orderNumber} buyurtmasini (${money(confirmDel.agreementUzs)}) o'chirmoqchimisiz? Unga tegishli barcha to'lovlar tarixi ham o'chadi.`}
          onCancel={() => setConfirmDel(null)}
          onConfirm={() => { onDeleteOrder(confirmDel); if (selectedId === confirmDel.id) setSelectedId(null); if (sheetId === confirmDel.id) setSheetId(null); setConfirmDel(null); }}
        />
      )}
    </div>
  );
}
