import { Suspense, lazy, useContext, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Banknote, ChevronRight, Clock, CreditCard, Factory, FileBarChart2, FolderTree, Landmark, Package, PieChart, Settings, ShieldCheck, TrendingDown, TrendingUp, Users, Wallet, X } from "lucide-react";
import { useBackToClose } from "../lib/history.js";
import { Avatar, Button, Card, EmptyState, MetricCard, SectionTitle, getInputStyle } from "../components/ui.jsx";
import { DASHBOARD_GROUPS, DASHBOARD_SIZE_SPANS, DASHBOARD_WIDGET_CATALOG, GLASS_DASHBOARD_MAIN } from "../constants.js";
import { ActiveOrder, LineRings, MonthBars, PayGauge, TgChatsCard } from "./dashboard/GlassWidgets.jsx";
import { PhoneHome } from "./dashboard/PhoneHome.jsx";
import { PhoneOverview } from "./dashboard/PhoneOverview.jsx";
import { DesktopOverview } from "./dashboard/DesktopOverview.jsx";
import { SwipeTabs } from "../components/SwipeTabs.jsx";
import { computeFinanceStats, orderDebt } from "../lib/finance.js";
import { dateLabel, fmt, localDateStr, money, monthKey, monthLabel, todayStr, usd } from "../lib/format.js";
import { THEME, CHART_COLORS } from "../theme.js";
import { usePerms } from "../lib/perms.jsx";
import { AddWidgetGallery, EDITOR_CSS, EditToolbar, WidgetFrame, useDashboardConfig, useDragReorder } from "./dashboard/DashboardEditor.jsx";
import { CardStyleContext } from "../components/CardStyleMenu.jsx";
import { WorkStatsContext, scopeByLine, useLine } from "../lib/lines.js";
import { LineTag } from "../components/LineSwitcher.jsx";
import { MoneyCard, SplitCompare } from "./dashboard/MoneyCard.jsx";
import { useTransfers } from "../lib/transfers.js";
import { computeKassa } from "../lib/kassa.js";
import { BigExpenses } from "./dashboard/BigExpenses.jsx";
import { isNoMoney, usePulStart } from "../components/FactTag.jsx";
import { AttentionCard, CustomersCard, DebtAgingCard, ExpenseDonut, FixedCostsCard, FixedCostsModal, ForecastCard, FunnelCard, KpiRow, LineShareCard, ManagersModal, ManagersPanel, PayTypesCard, ProductionCard, RecentPayments, RevenueChart, TopMaterialsCard } from "./dashboard/Widgets2.jsx";
import { customerStats, dailySeries, debtAging, expenseBreakdown, fixedCosts, forecast, kpis, managerStats, paymentsIn, payTypes, periodOf, production, topMaterials } from "../lib/dash.js";
import { attentionItems } from "./dashboard/TodayView.jsx";
import { CustMsgQueueModal, useCustMsgQueue } from "../components/CustMsgQueue.jsx";
import { monthIncome, shareOf } from "../lib/lines.js";
import { queueDebtReminder } from "../storage.js";
import { setOpenTab } from "../lib/deeplink.js";

// Grafiklar alohida bo'lakda — dashboard raqamlari grafik kutubxonasini kutmasdan chiqadi
const MoneyBarChart = lazy(() => import("./dashboard/Charts.jsx").then((m) => ({ default: m.MoneyBarChart })));
const DonutChart = lazy(() => import("./dashboard/Charts.jsx").then((m) => ({ default: m.DonutChart })));
function ChartSkeleton() {
  return <div className="uvix-skeleton" style={{ width: "100%", height: "100%", borderRadius: 10, background: THEME.surface }} />;
}
function Chart({ kind, ...props }) {
  const C = kind === "donut" ? DonutChart : MoneyBarChart;
  return <Suspense fallback={<ChartSkeleton />}><C {...props} /></Suspense>;
}

const dmy = (s) => String(s).split("-").reverse().slice(0, 2).join(".");
const fmtR = (r) => (r.from === r.to ? dmy(r.from) : `${dmy(r.from)}–${dmy(r.to)}`);
const shiftDay = (s, n) => { const d = new Date(`${s}T12:00:00`); d.setDate(d.getDate() + n); return localDateStr(d); };
const spanDaysSafe = (r) => Math.round((new Date(`${r.to}T12:00:00`) - new Date(`${r.from}T12:00:00`)) / 864e5) + 1;

export function Dashboard({ orders: ordersIn, expenses: expensesIn, isAdmin, onNavigate, settings, onSaveSettings, perm, onMarkBigSeen, allExpenses, kassaOrders, kassaTx, employees, leads, stageOf, categories, onOpenOrder, phone = false, attention = null }) {
  // Huquqlar (rahbar beradi): kassa qoldig'i va foyda ko'rinishi
  const { can } = usePerms();
  const canCash = isAdmin || (can("kassa.view") && perm?.cash !== false);
  const canProfit = isAdmin || (can("report.view") && perm?.profit !== false);
  // Yo'nalish — umumiy tanlovdan (menyu tepasida): ma'lumot App'da allaqachon ajratilgan
  const { line, split } = useLine();
  const work = useContext(WorkStatsContext);
  const orders = ordersIn;
  const expenses = expensesIn;
  const transfers = useTransfers();
  // Pul (hozir) — Kassalar bilan bir xil formula; foyda — shu oy (tushgan pul bo'yicha)
  const kassaNow = useMemo(() => computeKassa(kassaOrders || ordersIn, kassaTx || expensesIn, (transfers || []).filter((t) => !t.deletedAt)), [kassaOrders, kassaTx, ordersIn, expensesIn, transfers]);
  const cashNow = line === "all" ? kassaNow.totals.all : kassaNow.totals[line] || 0;
  const subFilter = "all";
  const [editMode, setEditMode] = useState(false);
  // Davr: Bugun · Hafta · Oy boshidan · Oraliq (eski «Oy»/«Barchasi» — eski kartalar uchun ham shu davr)
  const [periodMode, setPeriodMode] = useState(() => { try { const v = localStorage.getItem("uvix:dashPeriod"); return ["today", "week", "mtd", "range"].includes(v) ? v : "mtd"; } catch { return "mtd"; } });
  const pickPeriod = (v) => { setPeriodMode(v); try { localStorage.setItem("uvix:dashPeriod", v); } catch { /* */ } };
  const [periodMonth, setPeriodMonth] = useState(() => todayStr().slice(0, 7));
  const [periodFrom, setPeriodFrom] = useState(() => todayStr());
  const [periodTo, setPeriodTo] = useState(() => todayStr());
  const [monthTouched, setMonthTouched] = useState(false); // true bo'lsa — foydalanuvchi qo'lda oy tanlagan, avto-yangilanish to'xtaydi

  // Foydalanuvchi qo'lda boshqa oy tanlamagan bo'lsa, "Oy" rejimi doim joriy oyni ko'rsatib turadi
  // (masalan dastur ochiq turgan holda yangi oy boshlansa, avtomatik yangilanadi)
  useEffect(() => {
    if (monthTouched || periodMode !== "month") return;
    const interval = setInterval(() => {
      const nowMonth = todayStr().slice(0, 7);
      setPeriodMonth((prev) => (prev !== nowMonth ? nowMonth : prev));
    }, 60000);
    return () => clearInterval(interval);
  }, [monthTouched, periodMode]);

  const filteredOrders = useMemo(
    () => (subFilter === "all" ? orders : orders.filter((o) => o.subcategory === subFilter)),
    [orders, subFilter]
  );

  // Davr filtri — "Oy" yoki "Erkin oraliq" tanlansa, butun Dashboard shu davrga moslashadi
  const [todayKey, setTodayKey] = useState(() => todayStr());
  useEffect(() => { const t = setInterval(() => setTodayKey(todayStr()), 60000); return () => clearInterval(t); }, []);
  const P = useMemo(() => periodOf(periodMode, todayKey, { from: periodFrom, to: periodTo }), [periodMode, todayKey, periodFrom, periodTo]);
  const effectivePeriod = useMemo(() => {
    if (["today", "week", "mtd"].includes(periodMode) || (periodMode === "range" && periodFrom && periodTo)) return { from: P.from, to: P.to };
    if (periodMode === "month" && periodMonth) {
      const [y, m] = periodMonth.split("-").map(Number);
      const from = `${periodMonth}-01`;
      const lastDay = new Date(y, m, 0).getDate();
      const to = `${periodMonth}-${String(lastDay).padStart(2, "0")}`;
      return { from, to };
    }
    if (periodMode === "range" && periodFrom && periodTo) {
      return periodFrom <= periodTo ? { from: periodFrom, to: periodTo } : { from: periodTo, to: periodFrom };
    }
    return null;
  }, [periodMode, periodMonth, periodFrom, periodTo]);

  const dateFilteredOrders = useMemo(() => {
    if (!effectivePeriod) return filteredOrders;
    return filteredOrders.filter((o) => o.date >= effectivePeriod.from && o.date <= effectivePeriod.to);
  }, [filteredOrders, effectivePeriod]);

  const dateFilteredExpenses = useMemo(() => {
    if (!effectivePeriod) return expenses;
    return expenses.filter((t) => t.date >= effectivePeriod.from && t.date <= effectivePeriod.to);
  }, [expenses, effectivePeriod]);

  const stats = useMemo(() => computeFinanceStats(dateFilteredOrders, dateFilteredExpenses, { payOrders: filteredOrders, from: effectivePeriod?.from, to: effectivePeriod?.to, allExpenses: expenses }), [dateFilteredOrders, dateFilteredExpenses, filteredOrders, effectivePeriod, expenses]);
  const curMonth = todayStr().slice(0, 7);
  const today = todayStr();
  const monthStart = curMonth + "-01";
  function go(view, filter) {
    if (onNavigate) onNavigate(view, filter);
  }

  const dailyData = useMemo(() => {
    const days = [];
    if (effectivePeriod) {
      const start = new Date(effectivePeriod.from);
      const end = new Date(effectivePeriod.to);
      const spanDays = Math.round((end - start) / 86400000) + 1;
      if (spanDays > 0 && spanDays <= 45) {
        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
          const key = localDateStr(d);
          const paid = stats.allPayments.filter((p) => p.date === key).reduce((s, p) => s + p.amount, 0);
          const exp = dateFilteredExpenses.filter((t) => t.date === key).reduce((s, t) => s + t.amount, 0);
          days.push({ label: dateLabel(key), "To'lov": paid, Rasxod: exp });
        }
        return days;
      }
      // Uzun oraliq — kunlik grafik o'rniga oylik grafikda ko'rinadi, bu yerda bo'sh qoldiramiz
      return days;
    }
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = localDateStr(d);
      const paid = stats.allPayments.filter((p) => p.date === key).reduce((s, p) => s + p.amount, 0);
      const exp = dateFilteredExpenses.filter((t) => t.date === key).reduce((s, t) => s + t.amount, 0);
      days.push({ label: dateLabel(key), "To'lov": paid, Rasxod: exp });
    }
    return days;
  }, [stats.allPayments, dateFilteredExpenses, effectivePeriod]);

  const monthlyData = useMemo(() => {
    const months = [];
    if (effectivePeriod) {
      const [fy, fm] = effectivePeriod.from.split("-").map(Number);
      const [ty, tm] = effectivePeriod.to.split("-").map(Number);
      const cur = new Date(fy, fm - 1, 1);
      const endMonth = new Date(ty, tm - 1, 1);
      let guard = 0;
      while (cur <= endMonth && guard < 36) {
        const key = localDateStr(cur).slice(0, 7);
        const paid = stats.allPayments.filter((p) => monthKey(p.date) === key).reduce((s, p) => s + p.amount, 0);
        const exp = dateFilteredExpenses.filter((t) => monthKey(t.date) === key).reduce((s, t) => s + t.amount, 0);
        months.push({ label: monthLabel(key), "To'lov": paid, Rasxod: exp });
        cur.setMonth(cur.getMonth() + 1);
        guard++;
      }
      return months;
    }
    for (let i = 5; i >= 0; i--) {
      const n0 = new Date();
      const d = new Date(n0.getFullYear(), n0.getMonth() - i, 1); // oyning 29–31-kunlarida ham to'g'ri (setMonth toshib ketmaydi)
      const key = localDateStr(d).slice(0, 7);
      const paid = stats.allPayments.filter((p) => monthKey(p.date) === key).reduce((s, p) => s + p.amount, 0);
      const exp = dateFilteredExpenses.filter((t) => monthKey(t.date) === key).reduce((s, t) => s + t.amount, 0);
      months.push({ label: monthLabel(key), "To'lov": paid, Rasxod: exp });
    }
    return months;
  }, [stats.allPayments, dateFilteredExpenses, effectivePeriod]);

  const categoryPie = useMemo(() => {
    const map = {};
    const source = effectivePeriod ? dateFilteredExpenses : expenses.filter((t) => monthKey(t.date) === curMonth);
    source.forEach((t) => {
      map[t.category] = (map[t.category] || 0) + t.amount;
    });
    return Object.entries(map).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [expenses, dateFilteredExpenses, effectivePeriod, curMonth]);

  const topDebtors = useMemo(() => {
    const map = {};
    dateFilteredOrders.forEach((o) => {
      const debt = orderDebt(o);
      if (debt > 0) map[o.customer || "Noma'lum"] = (map[o.customer || "Noma'lum"] || 0) + debt;
    });
    return Object.entries(map).map(([customer, debt]) => ({ customer, debt })).sort((a, b) => b.debt - a.debt).slice(0, 5);
  }, [dateFilteredOrders]);

  const recentOrders = useMemo(() => {
    return dateFilteredOrders.slice().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 5);
  }, [dateFilteredOrders]);

  const topOrders = useMemo(() => {
    return dateFilteredOrders.slice().sort((a, b) => (b.agreementUzs || 0) - (a.agreementUzs || 0)).slice(0, 5);
  }, [dateFilteredOrders]);

  const totalBrak = useMemo(() => {
    return dateFilteredExpenses.filter((t) => !t.deletedAt && t.category === "Brak").reduce((s, t) => s + t.amount, 0);
  }, [dateFilteredExpenses]);

  const PIE_COLORS = CHART_COLORS();

  // ---------- Yangi Dashboard hisoblari ----------
  const prevLabel = periodMode === "today" ? "kechaga nisbatan" : periodMode === "week" ? "o'tgan haftaga" : periodMode === "mtd" ? "o'tgan oyning shu kunlariga" : "oldingi davrga";
  const K = useMemo(() => kpis(orders, P), [orders, P]);
  const revCur = useMemo(() => dailySeries(paymentsIn(orders, P), spanDaysSafe(P) < 5 ? { from: shiftDay(P.to, -13), to: P.to } : P, (p) => p.date, (p) => p.amount), [orders, P]);
  const revPrev = useMemo(() => { const r = spanDaysSafe(P) < 5 ? { from: shiftDay(P.to, -27), to: shiftDay(P.to, -14) } : P.prev; return dailySeries(paymentsIn(orders, r), r, (p) => p.date, (p) => p.amount); }, [orders, P]);
  const MS = useMemo(() => managerStats(orders, todayKey, periodMode === "range" ? P : null), [orders, todayKey, periodMode, P]);
  const hl = { today: "d", week: "w", mtd: "m", range: "x" }[periodMode] || "m";
  const plans = settings?.salesPlans || {};
  const [mgrOpen, setMgrOpen] = useState(false);
  const EXP = useMemo(() => expenseBreakdown(expenses, P), [expenses, P]);
  const PTY = useMemo(() => payTypes(orders, P), [orders, P]);
  const lineShare = useMemo(() => (line === "all" ? 1 : shareOf(line, todayKey.slice(0, 7), monthIncome(kassaOrders || ordersIn))), [line, todayKey, kassaOrders, ordersIn]);
  const FC = useMemo(() => fixedCosts(settings?.fixedCosts || [], orders, expenses, todayKey, lineShare), [settings?.fixedCosts, orders, expenses, todayKey, lineShare]);
  const [fixedOpen, setFixedOpen] = useState(false);
  const AG = useMemo(() => debtAging(orders, todayKey), [orders, todayKey]);
  const PR = useMemo(() => production(orders, P, stageOf, todayKey), [orders, P, stageOf, todayKey]);
  const CS = useMemo(() => customerStats(orders, P), [orders, P]);
  const canSendMsg = isAdmin || can("invoice");
  const msgQ = useCustMsgQueue(canSendMsg);
  const [queueOpen, setQueueOpen] = useState(false);
  const [pSheet, setPSheet] = useState(null);
  const [moreGroups, setMoreGroups] = useState(() => new Set());
  const empById = useMemo(() => new Map((employees || []).map((e) => [e.id, e])), [employees]);
  const pulStartD = usePulStart();
  const noMoneyList = useMemo(() => (isAdmin ? orders.filter((o) => !o.deletedAt && isNoMoney(o, pulStartD)) : []), [orders, isAdmin, pulStartD]);
  const attn = useMemo(() => {
    const items = attentionItems(orders, { empById, stageOf: stageOf || ((o) => o.prodStage) });
    // 174: fakt pul — pulsiz buyurtmalar, fakti kutilayotgan to'lovlar, eski (sverka)
    if (isAdmin) {
      const live = orders.filter((o) => !o.deletedAt);
      const noMoney = live.filter((o) => isNoMoney(o, pulStartD));
      const pays = live.flatMap((o) => (o.payments || []).filter((p) => p && !p.deletedAt && !p.fact));
      const old = pulStartD ? pays.filter((p) => String(p.date || "") < pulStartD) : [];
      const wait = pays.filter((p) => !old.includes(p));
      const sumP = (l) => l.reduce((a, p) => a + (Number(p.amount) || 0), 0);
      if (noMoney.length) items.push({ key: "nomoney", tone: "rose", count: noMoney.length, orders: noMoney, title: `${noMoney.length} ta buyurtma fakt to'lovsiz qabul qilingan`, sub: noMoney.slice(0, 2).map((o) => o.customer || o.orderNumber).join(", "), action: "Ko'rish" });
      if (wait.length) items.push({ key: "factwait", tone: "amber", count: wait.length, title: `${wait.length} ta to'lov faktini kutyapti`, sub: `Jami ${money(sumP(wait))}`, action: "Sverka" });
      if (old.length) items.push({ key: "sverka", tone: "blue", count: old.length, title: `${old.length} ta eski CRM to'lovi tekshirilmagan`, sub: `Jami ${money(sumP(old))}`, action: "Sverka" });
    }
    if (msgQ.pending.length) items.unshift({ key: "custmsg", tone: "rose", title: `${msgQ.pending.length} ta xabar mijozga yuborilishini kutmoqda`, sub: msgQ.pending.slice(0, 2).map((x) => x.customer).join(", ") + (msgQ.pending.some((x) => x.flags?.length) ? " · tekshirish kerak" : ""), action: "Ko'rish" });
    return items;
  }, [orders, empById, stageOf, msgQ.pending, isAdmin, pulStartD]);
  const onAttn = (it) => {
    if (it.key === "custmsg") return setQueueOpen(true);
    if (it.key === "debt") return go("orders", { onlyDebt: true });
    if (it.key === "factwait" || it.key === "sverka") { try { localStorage.setItem("uvix:pulTab", "in"); localStorage.setItem("uvix:pulInSub", "sv"); } catch { /* */ } return go("kassa", {}); }
    if (it.key === "nomoney") return it.orders?.length === 1 && onOpenOrder ? onOpenOrder(it.orders[0]) : go("orders", {});
    if (it.key === "ready") return it.orders?.length === 1 && onOpenOrder ? onOpenOrder(it.orders[0]) : go("orders", { stage: "ready" });
    if (it.key === "design") return go("orders", { stage: "design" });
    return go("orders", { stage: "new" });
  };
  const remind = async (name) => {
    try { await queueDebtReminder(name); window.dispatchEvent(new Event("uvix:custmsg-changed")); setQueueOpen(true); }
    catch (e) { alert(e.message); }
  };
  const exportManagers = async () => {
    const { exportRows } = await import("../lib/excel.js");
    const rows = MS.rows.map((r) => ({ Menejer: r.name, "Bugun (so'm)": r.d, "Hafta (so'm)": r.w, "Oy boshidan (so'm)": r.m, "O'tgan oy shu kunlar (so'm)": r.prevM, "Oylik reja (so'm)": plans[r.name] || "", "Bajarilishi %": plans[r.name] ? Math.round((r.m / plans[r.name]) * 100) : "" }));
    return exportRows(rows, "Menejerlar", `UVIX_menejerlar_${todayKey}.xlsx`, { kind: "xlsx", title: "Menejerlar — tushum", meta: ["Buyurtma mas'uli bo'yicha · to'lov sanasi bo'yicha", `Sana: ${todayKey}`] });
  };

  // Ko'rinish: administrator belgilagan umumiy yoki xodimning o'zi moslashtirgan
  const cfg = useDashboardConfig({ settings, onSaveSettings, isAdmin });
  const view = editMode ? cfg.editing : cfg.shown;
  // Huquq yo'q bo'lsa — kassa/foyda kartalari ko'rsatilmaydi
  const HIDDEN_BY_PERM = new Set([...(canCash ? [] : ["m_totalMoney", "paymentMethods"]), ...(canProfit ? [] : ["m_addedValue", "m_kraska", "fixedCosts"])]);
  // 143c: shisha (fasl) fonida — muzli shisha tartibi; asosiy guruhdan tashqari bloklar xodimning tartibida qoladi
  const glassPreset = THEME.mode === "glass" && !editMode && !cfg.hasMine && !phone; // telefonda o'z tuzilishi qoladi
  const glassIds = new Set(GLASS_DASHBOARD_MAIN.map(([id]) => id));
  const [archOpen, setArchOpen] = useState(false);
  // Arxiv: xodim tartibidagi qolgan (ko'rinadigan) bloklar — o'chirilmaydi, faqat yig'ilib turadi
  const archived = glassPreset ? view.layout.filter((w) => w.visible && !glassIds.has(w.id) && !HIDDEN_BY_PERM.has(w.id)) : [];
  const baseLayout = glassPreset
    ? [...GLASS_DASHBOARD_MAIN.map(([id, size]) => ({ id, size, visible: true })), ...(archOpen ? archived.map((w) => ({ ...w, archived: true })) : [])]
    : view.layout;
  const layout = baseLayout.filter((w) => editMode || !HIDDEN_BY_PERM.has(w.id));
  const cardStyles = view.cardStyles || {};
  const { dragId, onDragStart } = useDragReorder(cfg);
  const [openMenu, setOpenMenu] = useState(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  useEffect(() => { if (!editMode) { setOpenMenu(null); setGalleryOpen(false); } }, [editMode]);

  const WIDGETS = {
    kpis: () => <KpiRow k={K} prevLabel={prevLabel} canCash={canCash} cashNow={cashNow} kassaNow={kassaNow} line={line} onGo={go} />,
    revenue: () => <RevenueChart cur={revCur} prev={revPrev} prevLabel={periodMode === "mtd" ? "o'tgan oy" : periodMode === "week" ? "o'tgan hafta" : "oldingi davr"} />,
    managers: () => <ManagersPanel ms={MS} hl={hl === "x" ? "m" : hl} plans={plans} onExpand={() => setMgrOpen(true)} />,
    attention: () => <AttentionCard items={attn} onAction={onAttn} />,
    recentPay: () => <RecentPayments orders={orders} onOpen={(o) => (onOpenOrder ? onOpenOrder(o) : go("orders", { search: o.orderNumber }))} />,
    expenseDonut: () => <ExpenseDonut data={EXP} onOpen={() => go("expense", {})} />,
    payTypes: () => <PayTypesCard data={PTY} onOpen={canCash ? () => go("kassa", {}) : null} />,
    fixedCosts: () => <FixedCostsCard fc={FC} canEdit={isAdmin} onEdit={() => setFixedOpen(true)} />,
    debtAging: () => <DebtAgingCard ag={AG} canRemind={canSendMsg} onRemind={remind} onOpen={() => { setOpenTab("customers", "debt"); go("customers", {}); }} />,
    production: () => <ProductionCard pr={PR} onOpen={(f) => go("orders", f.stage ? { stage: f.stage } : {})} />,
    customersStats: () => <CustomersCard cs={CS} onOpen={() => go("customers", {})} />,
    lineRings: () => (line === "all" ? <LineRings orders={kassaOrders || ordersIn} period={P} paymentsIn={paymentsIn} /> : null),
    monthBars: () => <MonthBars orders={orders} paymentsIn={paymentsIn} todayKey={todayKey} />,
    activeOrder: () => <ActiveOrder orders={orders} stageOf={stageOf} onOpen={(o) => (onOpenOrder ? onOpenOrder(o) : go("orders", { search: o.orderNumber }))} />,
    payGauge: () => <PayGauge orders={orders} period={P} />,
    tgChats: () => <TgChatsCard onOpen={() => go("chats", {})} />,
    lineShare: () => (line === "all" ? <LineShareCard orders={kassaOrders || ordersIn} period={P} paymentsIn={paymentsIn} /> : null),
    funnel: () => <FunnelCard leads={leads} period={P} />,
    topMaterials: () => <TopMaterialsCard list={topMaterials(orders, P)} />,
    forecast: () => <ForecastCard f={forecast(orders, todayKey)} />,
    hero: () => (
      <Card className="uvix-dash-card uvix-hero" style={{ padding: 24 }}>
        <div className="uvix-hero-grid" style={{ display: "grid", gridTemplateColumns: canCash || canProfit ? "minmax(0,1.2fr) minmax(0,1fr)" : "1fr", gap: 32, alignItems: "center" }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <div style={{ fontSize: 13, color: THEME.muted, fontWeight: 500 }}>Buyurtmalar summasi</div>
              {line !== "all" && <LineTag line={line} />}
            </div>
            <div className="uvix-hero-big" style={{ fontSize: "clamp(26px, 6vw, 34px)", fontFamily: THEME.fontNum, fontWeight: 600, letterSpacing: -0.8, margin: "6px 0 4px", fontVariantNumeric: "tabular-nums", color: THEME.text, lineHeight: 1.15 }}>
              {money(stats.totalOrderValue)}
            </div>
            <div style={{ fontSize: 13, color: THEME.muted }}>To'langan <b style={{ color: THEME.text, fontWeight: 600 }}>{money(stats.totalPaid)}</b> &middot; qarzdorlik <b style={{ color: stats.totalDebt > 0 ? THEME.rose : THEME.text, fontWeight: 600 }}>{money(stats.totalDebt)}</b>{stats.totalOverpaid > 0 && <> &middot; ortiqcha to'langan <b style={{ color: THEME.amber, fontWeight: 600 }}>{money(stats.totalOverpaid)}</b></>}</div>
            <div style={{ marginTop: 16, height: 8, borderRadius: 4, overflow: "hidden", background: THEME.chip }} aria-label={`${Math.round(stats.collectionRatePct)}% yig'ilgan`}>
              <div style={{ width: `${stats.collectionRatePct}%`, height: "100%", background: THEME.green }} />
            </div>
          </div>
          {(canCash || canProfit) && <MoneyCard cashNow={canCash ? cashNow : null} kassaNow={kassaNow} line={line} orders={kassaOrders || ordersIn} transactions={kassaTx || expensesIn} canProfit={canProfit} onOpen={() => onNavigate?.("kassa")} />}
        </div>
      </Card>
    ),
    debtAlert: () => stats.totalDebt <= 0 ? null : (
      <Card className="uvix-dash-card"
        onClick={() => go("orders", { onlyDebt: true })}
        style={{ cursor: "pointer", padding: "14px 18px" }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ width: 36, height: 36, borderRadius: 9, background: THEME.roseBg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <AlertTriangle size={17} color={THEME.rose} />
            </div>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 500, color: THEME.rose, display: "flex", alignItems: "center", gap: 6 }}>
                Umumiy qarzdorlik
                {subFilter !== "all" && (
                  <span style={{ fontSize: 11, fontWeight: 600, color: THEME.mutedDark, background: THEME.chip, padding: "1px 7px", borderRadius: 5 }}>{subFilter}</span>
                )}
              </div>
              <div style={{ fontSize: 19, fontWeight: 600, color: THEME.text, letterSpacing: -0.3, fontVariantNumeric: "tabular-nums" }}>{money(stats.totalDebt)}</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <div className="uvix-hide-mobile" style={{ fontSize: 12.5, color: THEME.dim, maxWidth: 320 }}>Umumiy buyurtma summasidan barcha to'lovlar ayirilgan — qo'shilgan qiymatga bog'liq emas</div>
            <span style={{ display: "inline-flex", alignItems: "center", height: 32, padding: "0 12px", borderRadius: 8, border: `1px solid ${THEME.border2}`, fontSize: 13, fontWeight: 600, color: THEME.text }}>Qarzdorlar →</span>
          </div>
        </div>
      </Card>
    ),
    m_todayPaid: () => <MetricCard label="Bugungi to'lov" value={money(stats.todayPaid)} accent={THEME.green} bg={THEME.greenBg} icon={TrendingUp} onClick={() => go("operations", { typeFilter: "kirim", from: today, to: today })} />,
    m_todayExpense: () => <MetricCard label="Bugungi rasxod" value={money(stats.todayExpense)} accent={THEME.rose} bg={THEME.roseBg} icon={TrendingDown} onClick={() => go("operations", { typeFilter: "chiqim", from: today, to: today })} />,
    m_monthPaid: () => <MetricCard label="Shu oydagi to'lov" value={money(stats.monthPaid)} accent={THEME.green} bg={THEME.greenBg} icon={TrendingUp} onClick={() => go("operations", { typeFilter: "kirim", from: monthStart, to: today })} />,
    m_monthExpense: () => <MetricCard label="Shu oydagi rasxod" value={money(stats.monthExpense)} accent={THEME.rose} bg={THEME.roseBg} icon={TrendingDown} onClick={() => go("operations", { typeFilter: "chiqim", from: monthStart, to: today })} />,
    m_totalArea: () => <MetricCard label="Umumiy kvadrat" value={`${stats.totalArea.toLocaleString("ru-RU")} kv/m`} accent={THEME.cyan} bg={THEME.cyanBg} icon={FolderTree} onClick={() => go("orders", {})} />,
    m_orderValue: () => (
      <MetricCard
        label="Buyurtmalar qiymati"
        value={money(stats.totalOrderValue)}
        sub={stats.totalAgreementUsd > 0 ? usd(stats.totalAgreementUsd) : `To'langan: ${money(stats.totalPaid)}`}
        pctBadge={`${stats.collectionRatePct.toFixed(1)}% yig'ilgan`}
        progressPct={stats.collectionRatePct}
        accent={THEME.violet}
        bg={THEME.violetSoft}
        icon={Wallet}
        variant="filled"
        onClick={() => go("orders", {})}
      />
    ),
    m_addedValue: () => (
      <MetricCard
        label="Qo'shilgan qiymat"
        value={money(stats.totalAddedValue)}
        pctBadge={`${stats.addedValueMarginPct.toFixed(1)}% marja`}
        sub="Buyurtma summasi − kraska − material (rasxodlarsiz)"
        progressPct={Math.max(0, stats.addedValueMarginPct)}
        accent={stats.totalAddedValue >= 0 ? THEME.green : THEME.rose}
        bg={stats.totalAddedValue >= 0 ? THEME.greenBg : THEME.roseBg}
        icon={Wallet}
        onClick={() => go("orders", {})}
      />
    ),
    m_totalPaid: () => (
      <MetricCard
        label="Jami to'lov"
        value={money(stats.totalPaid)}
        sub={`Shu oy: ${money(stats.monthPaid)}`}
        trendPct={stats.momPaymentGrowthPct}
        goodDirection="up"
        accent={THEME.green}
        bg={THEME.greenBg}
        icon={TrendingUp}
        onClick={() => go("operations", { typeFilter: "kirim" })}
      />
    ),
    m_totalExpense: () => (
      <MetricCard
        label="Jami rasxod"
        value={money(stats.totalExpense)}
        pctBadge={`${stats.expenseToIncomeRatioPct.toFixed(1)}% tushumdan`}
        progressPct={Math.min(100, stats.expenseToIncomeRatioPct)}
        accent={stats.expenseToIncomeRatioPct >= 80 ? THEME.rose : stats.expenseToIncomeRatioPct >= 50 ? THEME.amber : THEME.green}
        bg={stats.expenseToIncomeRatioPct >= 80 ? THEME.roseBg : stats.expenseToIncomeRatioPct >= 50 ? THEME.amberBg : THEME.greenBg}
        icon={TrendingDown}
        onClick={() => go("operations", { typeFilter: "chiqim" })}
      />
    ),
    m_materialExpense: () => <MetricCard label="Material xarajati" value={money(stats.materialExpense)} accent={THEME.amber} bg={THEME.amberBg} icon={Wallet} onClick={() => go("operations", { typeFilter: "chiqim", catFilter: "Material" })} />,
    m_kraska: () => <MetricCard label="Bo'yoq (Kraska rasxodi)" value={money(stats.totalKraska)} accent={THEME.amber} bg={THEME.amberBg} icon={Wallet} onClick={() => go("orders", {})} />,
    m_totalMoney: () => <MetricCard label="Jami pul (kassalar)" value={money(cashNow)} accent={cashNow >= 0 ? THEME.green : THEME.rose} bg={cashNow >= 0 ? THEME.greenBg : THEME.roseBg} icon={Landmark} onClick={() => go("kassa", {})} />,
    m_topDebtors: () => (
      <Card className="uvix-dash-card" style={{ padding: 0 }}>
        <div style={{ padding: "16px 18px 8px", fontSize: 14.5, fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          Eng katta qarzdor mijozlar
          <span style={{ fontSize: 12, fontWeight: 500, color: THEME.dim }}>{topDebtors.length} ta</span>
        </div>
        {topDebtors.length === 0 ? (
          <div style={{ padding: "0 16px 18px" }}><EmptyState text="Qarzdorlik yo'q" /></div>
        ) : (
          <div style={{ padding: "4px 10px 12px" }}>
            {topDebtors.map((d, i) => (
              <div key={d.customer} className="uvix-row" onClick={() => go("orders", { search: d.customer, onlyDebt: true })} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "9px 8px", borderRadius: 8, cursor: "pointer", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
                  <Avatar name={d.customer} size={32} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.customer || "-"}</div>
                    <div style={{ fontSize: 12, color: THEME.dim }}>#{i + 1} eng katta qarzdor</div>
                  </div>
                </div>
                <span style={{ fontSize: 13.5, fontWeight: 600, color: THEME.rose, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{money(d.debt)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    ),
    m_recentOrders: () => (
      <Card className="uvix-dash-card" style={{ padding: 0 }}>
        <div style={{ padding: "16px 18px 8px", fontSize: 14.5, fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          So'nggi buyurtmalar
          <span style={{ fontSize: 12, fontWeight: 500, color: THEME.dim }}>{recentOrders.length} ta</span>
        </div>
        {recentOrders.length === 0 ? (
          <div style={{ padding: "0 16px 18px" }}><EmptyState text="Hali buyurtma yo'q" /></div>
        ) : (
          <div style={{ padding: "4px 10px 12px" }}>
            {recentOrders.map((o) => (
              <div key={o.id} className="uvix-row" onClick={() => go("orders", { search: o.orderNumber })} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "9px 8px", borderRadius: 8, cursor: "pointer", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: THEME.chip, color: THEME.muted, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Package size={16} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.customer || "-"}</div>
                    <div style={{ fontSize: 12, color: THEME.dim }}>{o.orderNumber} &middot; {o.date}</div>
                  </div>
                </div>
                <span style={{ fontSize: 13.5, fontWeight: 600, color: THEME.text, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{money(o.agreementUzs || 0)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    ),
    dailyChart: () => (
      <Card className="uvix-dash-card">
        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>Kunlik to'lov va rasxod (14 kun)</div>
        {stats.allPayments.length === 0 && dateFilteredExpenses.length === 0 ? <EmptyState text="Hozircha ma'lumot yo'q" /> : dailyData.length === 0 ? (
          <div style={{ fontSize: 12.5, color: THEME.muted, textAlign: "center", padding: "24px 0" }}>Tanlangan davr juda uzun — kunlik grafik ko'rsatilmaydi, "Oylik" grafikka qarang</div>
        ) : (
          <div style={{ width: "100%", height: 240 }}>
            <Chart kind="bar" data={dailyData} bars={[{ key: "To'lov", color: THEME.violet }, { key: "Rasxod", color: THEME.isDark ? "#5A5A63" : "#C4C4CC" }]} xTickSize={10} />
          </div>
        )}
      </Card>
    ),
    categoryPie: () => (
      <Card className="uvix-dash-card">
        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>Rasxod kategoriyalari (shu oy)</div>
        {categoryPie.length === 0 ? <EmptyState text="Rasxod yo'q" /> : (
          <>
            <div style={{ width: "100%", height: 200 }}>
              <Chart kind="donut" data={categoryPie} colors={PIE_COLORS} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 5, marginTop: 8, maxHeight: 130, overflowY: "auto" }} className="uvix-scroll">
              {categoryPie.map((c, i) => {
                const catTotal = categoryPie.reduce((s, x) => s + x.value, 0);
                const sharePct = catTotal > 0 ? (c.value / catTotal) * 100 : 0;
                return (
                  <div key={c.name} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11.5 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                      <span style={{ width: 7, height: 7, borderRadius: "50%", background: PIE_COLORS[i % PIE_COLORS.length], flexShrink: 0 }} />
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: THEME.text }}>{c.name}</span>
                    </div>
                    <span style={{ fontWeight: 700, color: THEME.muted, flexShrink: 0 }}>{sharePct.toFixed(1)}%</span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </Card>
    ),
    monthlyChart: () => (
      <Card className="uvix-dash-card">
        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>Oylik to'lov va rasxod (6 oy)</div>
        <div style={{ width: "100%", height: 220 }}>
          <Chart kind="bar" data={monthlyData} bars={[{ key: "To'lov", color: THEME.violet }, { key: "Rasxod", color: THEME.isDark ? "#5A5A63" : "#C4C4CC" }]} xTickSize={10} />
        </div>
      </Card>
    ),
    paymentMethods: () => (
      <Card className="uvix-dash-card">
        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>To'lov turlari taqqoslash</div>
        <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
          {[
            { label: "Karta", pct: stats.cardSharePct, color: THEME.violet },
            { label: "Naqd", pct: stats.cashSharePct, color: THEME.cyan },
            { label: "Bank", pct: stats.bankSharePct, color: THEME.amber },
          ].map((it) => (
            <div key={it.label} style={{ flex: 1, padding: "8px 10px", border: `1px solid ${THEME.border}`, borderRadius: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: THEME.muted, fontWeight: 500 }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: it.color }} /> {it.label}
              </div>
              <div style={{ fontSize: 15, fontWeight: 600, color: THEME.text, marginTop: 2, fontVariantNumeric: "tabular-nums" }}>{it.pct.toFixed(1)}%</div>
            </div>
          ))}
        </div>
        <div style={{ width: "100%", height: 200 }}>
          <Chart kind="bar" data={[
              { label: "Karta", "To'lov": stats.cardPaid, Rasxod: stats.cardExpense },
              { label: "Naqd", "To'lov": stats.cashPaid, Rasxod: stats.cashExpense },
              { label: "Bank", "To'lov": stats.bankPaid, Rasxod: stats.bankExpense },
            ]} bars={[{ key: "To'lov", color: THEME.violet }, { key: "Rasxod", color: THEME.isDark ? "#5A5A63" : "#C4C4CC" }]} xTickSize={11} />
        </div>
      </Card>
    ),
    topOrders: () => (
      <Card className="uvix-dash-card" style={{ padding: 0 }}>
        {topOrders.length === 0 ? (
          <div style={{ padding: 16 }}><EmptyState text="Hali buyurtma yo'q" /></div>
        ) : (
          <div style={{ padding: 8 }}>
            {topOrders.map((o, i) => (
              <div key={o.id} className="uvix-row" onClick={() => go("orders", { search: o.orderNumber })} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "9px 10px", borderRadius: 9, cursor: "pointer" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                  <div style={{ width: 24, height: 24, borderRadius: 6, background: THEME.chip, color: THEME.mutedDark, fontSize: 11.5, fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{i + 1}</div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.customer || "-"}</div>
                    <div style={{ fontSize: 11, color: THEME.muted }}>{o.orderNumber} &middot; {o.date}</div>
                  </div>
                </div>
                <span style={{ fontSize: 13, fontWeight: 600, color: THEME.text, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{money(o.agreementUzs || 0)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    ),
    brakSummary: () => (
      <MetricCard
        label="Jami Brak xarajati"
        value={money(totalBrak)}
        sub={totalBrak > 0 ? "Buyurtmalar qo'shilgan qiymatidan ayirilgan" : "Hozircha brak qayd etilmagan"}
        accent={totalBrak > 0 ? THEME.rose : THEME.muted}
        bg={totalBrak > 0 ? THEME.roseBg : THEME.surface}
        icon={AlertTriangle}
        onClick={() => go("operations", { typeFilter: "chiqim", catFilter: "Brak" })}
      />
    ),
  };

  const modals = (
    <>
      {mgrOpen && <ManagersModal ms={MS} hl={hl} plans={plans} canEdit={isAdmin} rangeLabel={periodMode === "range" ? "Tanlangan davr" : null} onExport={exportManagers} onClose={() => setMgrOpen(false)} onSavePlans={(next) => onSaveSettings?.({ ...settings, salesPlans: next })} />}
      {fixedOpen && <FixedCostsModal items={settings?.fixedCosts || []} categories={categories} onClose={() => setFixedOpen(false)} onSave={(list) => { onSaveSettings?.({ ...settings, fixedCosts: list }); setFixedOpen(false); }} />}
      {queueOpen && <CustMsgQueueModal onClose={() => { setQueueOpen(false); msgQ.reload(); }} />}
    </>
  );

  // ---------- Telefon: ixcham hisobot (eskiz 62) — 4 raqam + har blok bitta qator, bosilsa pastki varaqda to'liq ----------
  if (phone && !editMode) {
    const visibleIds = new Set(layout.filter((w) => w.visible).map((w) => w.id));
    const shortM = (n) => (Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(1).replace(".", ",")} mln` : money(n));
    const topMgr = MS.rows[0];
    const ptyTop = ["naqd", "karta", "bank"].filter((k) => PTY.share[k]).map((k) => `${{ naqd: "naqd", karta: "karta", bank: "bank" }[k]} ${PTY.share[k]}%`).join(" · ");
    const prodWork = Object.entries(PR.counts).filter(([k]) => !["ready", "delivered"].includes(k)).reduce((a, [, v]) => a + v, 0);
    const rows = [
      { id: "revenue", icon: TrendingUp, c: THEME.violet, t: "Tushum dinamikasi", s: "kunma-kun · o'tgan davr bilan", v: shortM(K.income), v2: K.incomeChange == null ? "" : `${K.incomeChange >= 0 ? "▲" : "▼"} ${Math.abs(K.incomeChange)}%`, v2c: K.incomeChange >= 0 ? THEME.green : THEME.rose },
      { id: "managers", icon: Users, c: "#7C3AED", t: "Menejerlar", s: "bugun · hafta · oy boshidan", v: topMgr ? topMgr.name.split(" ")[0] : "—", v2: topMgr ? shortM(topMgr[hl === "x" ? "m" : hl]) : "" },
      { id: "expenseDonut", icon: PieChart, c: THEME.amber || "#B45309", t: "Korxona rasxodi", s: EXP.parts.slice(0, 2).map((p) => `${p.name} ${EXP.total ? Math.round((p.value / EXP.total) * 100) : 0}%`).join(" · ") || "rasxod yo'q", v: shortM(EXP.total), v2: EXP.change == null ? "" : `${EXP.change >= 0 ? "▲" : "▼"} ${Math.abs(EXP.change)}%`, v2c: EXP.change > 0 ? THEME.rose : THEME.green, perm: canCash || canProfit },
      { id: "payTypes", icon: Wallet, c: THEME.cyan, t: "To'lov turlari", s: ptyTop || "to'lov yo'q", v: shortM(PTY.total) },
      { id: "fixedCosts", icon: ShieldCheck, c: THEME.green, t: "Oylik xarajatlar", s: FC.need ? (FC.coveredOn ? `qoplandi ${FC.coveredOn.slice(8)}-sanada` : `${FC.pct}% qoplandi`) : "hali kiritilmagan", v: FC.need ? (FC.coveredOn ? "Qoplandi" : `${FC.pct}%`) : "Sozlash", v2c: FC.coveredOn ? THEME.green : THEME.amber, badge: true, perm: canProfit },
      { id: "debtAging", icon: Clock, c: THEME.rose, t: "Qarzdorlik yoshi", s: `${AG.count} mijoz · 30+ kun ${shortM(AG.buckets[2])}`, v: shortM(AG.total), vc: THEME.rose },
      { id: "production", icon: Factory, c: "#0E7C6B", t: "Ishlab chiqarish", s: `${PR.avgDays != null ? `o'rtacha ${String(PR.avgDays).replace(".", ",")} kun · ` : ""}${PR.stuck ? `${PR.stuck} ta 7+ kun` : "kechikkan yo'q"}`, v: `${prodWork} ta`, v2: "ishda" },
      { id: "customersStats", icon: Users, c: THEME.blue || THEME.violet, t: "Mijozlar", s: `${CS.fresh} yangi · ${CS.returning} qaytgan`, v: `${CS.customers}`, v2: "mijoz" },
      { id: "recentPay", icon: Banknote, c: THEME.green, t: "So'nggi to'lovlar", s: "kim, qachon, qaysi buyurtmaga", v: `${K.payCount} ta` },
    ].filter((r) => r.perm !== false && (visibleIds.has(r.id) || !DASHBOARD_WIDGET_CATALOG.some((c) => c.id === r.id)));
    const report = (
      <div className="uvix-preport" data-testid="phone-report" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {THEME.mode !== "glass" && <PhoneOverview orders={orders} today={todayKey} cashNow={cashNow} canCash={canCash} line={line} plans={plans} managers={MS}
          onIncome={() => go("operations", { typeFilter: "kirim" })} onCash={() => go("kassa", {})} onManagers={() => setMgrOpen(true)} />}
        {THEME.mode !== "glass" && attention}
        {THEME.mode !== "glass" && <div style={{ fontSize: 12, fontWeight: 700, color: THEME.muted, textTransform: "uppercase", letterSpacing: 0.4, margin: "6px 4px -4px" }}>Batafsil hisobot</div>}
        <div role="group" aria-label="Davr" className="uvix-preport-chips">
          {[{ v: "today", l: "Bugun" }, { v: "week", l: "Hafta" }, { v: "mtd", l: "Oy boshidan" }].map((o) => (
            <button key={o.v} type="button" data-period={o.v} aria-pressed={periodMode === o.v} onClick={() => pickPeriod(o.v)}
              style={periodMode === o.v ? { background: THEME.text, color: THEME.card, borderColor: THEME.text } : { background: THEME.card, color: THEME.mutedDark, borderColor: THEME.border }}>{o.l}</button>
          ))}
        </div>
        <span data-testid="dash-range" style={{ fontSize: 12, color: THEME.dim, marginTop: -4 }}>{fmtR(P)} · solishtirma: {fmtR(P.prev)}</span>
        {THEME.mode === "glass" && WIDGETS.kpis()}
        {THEME.mode === "glass" && attention}
        <div className="uvix-preport-list" style={{ background: THEME.card, border: `1px solid ${THEME.border}` }}>
          {rows.map((r, i) => {
            const I = r.icon;
            return (
              <button key={r.id} type="button" data-prow={r.id} onClick={() => setPSheet(r.id)} style={{ borderTop: i ? `1px solid ${THEME.border}` : 0, color: THEME.text }}>
                <span className="ic" style={{ background: `color-mix(in srgb, ${r.c} 13%, transparent)`, color: r.c }}><I size={17} /></span>
                <span className="tx"><b>{r.t}</b><small style={{ color: THEME.muted }}>{r.s}</small></span>
                <span className="vl">
                  {r.badge ? <em style={{ color: r.v2c, background: `color-mix(in srgb, ${r.v2c} 13%, transparent)` }}>{r.v}</em> : <b style={{ color: r.vc || THEME.text }}>{r.v}</b>}
                  {r.v2 && !r.badge ? <small style={{ color: r.v2c || THEME.muted }}>{r.v2}</small> : null}
                </span>
                <ChevronRight size={16} color={THEME.dim} style={{ flexShrink: 0 }} />
              </button>
            );
          })}
        </div>
        {pSheet && <ReportSheet title={rows.find((r) => r.id === pSheet)?.t || ""} onClose={() => setPSheet(null)}>{WIDGETS[pSheet]?.()}</ReportSheet>}
        {modals}
        <style>{PHONE_REPORT_CSS()}</style>
      </div>
    );
    // 155-eskiz (2-variant): muzli shisha rejimida telefon bosh sahifasi — 4 raqam + «Qilish kerak / Ishda»; eski hisobot «Batafsil» ichida
    if (THEME.mode === "glass") {
      const newLeads = (leads || []).filter((l) => l && !l.deletedAt && l.stage === "new").length;
      return (
        <PhoneHome K={K} cashNow={cashNow} canCash={canCash} periodLabel={{ today: "bugun", week: "bu hafta", mtd: "oy boshidan" }[periodMode] || fmtR(P)}
          attn={attn} onAttn={onAttn} newLeads={newLeads} onLeads={() => go("crm", {})} orders={orders} stageOf={stageOf} onOpenOrder={onOpenOrder} onGo={go}>
          {report}
        </PhoneHome>
      );
    }
    return report;
  }

  // 26.12 «Yangi» kompyuter ko'rinishi: tepada pul / qarz / chiqim va to'rtta raqam; kam ishlatiladigan guruhlar «Batafsil» ichida.
  // «Tahrirlash» (26.12, «Ha, shunday»): tepa qism (pul, qarz, chiqim, 4 raqam) qotib turadi va sozlanmaydi;
  // «Dashboardni sozlash» faqat pastdagi bloklarni suradi. Saqlangan tartib o'zgarmaydi — tepani takrorlaydigan
  // «Asosiy raqamlar» va «Diqqat» bloklari faqat ko'rsatilmaydi.
  // 28.12: shisha (fasl foni) uslubida ham tepa qism yangi; u yerda «Batafsil» o'rniga shishaning o'z «Arxiv»i qoladi
  const deskTop = true;
  const deskNew = !editMode && THEME.mode !== "glass";
  const dupOfTop = (id) => id === "kpis" || (THEME.mode !== "glass" && id === "attention");
  const PERIOD_BTNS = (
        <div role="group" aria-label="Davr" style={{ display: "flex", gap: 2, background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 9, padding: 3 }}>
            {[{ v: "today", l: "Bugun" }, { v: "week", l: "Hafta" }, { v: "mtd", l: "Oy boshidan" }, { v: "range", l: "Oraliq" }].map((opt) => (
              <button
                key={opt.v}
                type="button"
                data-period={opt.v}
                aria-pressed={periodMode === opt.v}
                onClick={() => pickPeriod(opt.v)}
                style={{
                  padding: "0 12px", height: 28, borderRadius: 6, border: "none", cursor: "pointer", fontSize: 13, fontWeight: 600,
                  background: periodMode === opt.v ? THEME.chip : "transparent",
                  color: periodMode === opt.v ? THEME.text : THEME.muted,
                }}
              >
                {opt.l}
              </button>
            ))}
          </div>
    );
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div className="uvix-dash-toolbar" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        {THEME.mode === "glass" ? (
          <SwipeTabs label="Davr" testId="dash-period-lg" value={periodMode} onChange={pickPeriod} tabWidth={104}
            tabs={[{ value: "today", label: "Bugun" }, { value: "week", label: "Hafta" }, { value: "mtd", label: "Oy boshidan" }, { value: "range", label: "Oraliq" }]} />
        ) : PERIOD_BTNS}
        {periodMode === "month" && (
          <input
            type="month"
            value={periodMonth}
            onChange={(e) => { setPeriodMonth(e.target.value); setMonthTouched(true); }}
            style={{ ...getInputStyle(), width: "auto", minHeight: 36, padding: "6px 10px", fontSize: 13 }}
          />
        )}
        {periodMode === "month" && monthTouched && (
          <button
            type="button"
            onClick={() => { setPeriodMonth(todayStr().slice(0, 7)); setMonthTouched(false); }}
            style={{ background: "none", border: "none", color: THEME.violet, cursor: "pointer", fontSize: 12.5, fontWeight: 600, padding: 0 }}
          >
            Joriy oyga qaytish
          </button>
        )}
        {periodMode === "range" && (
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <input type="date" value={periodFrom} onChange={(e) => setPeriodFrom(e.target.value)} style={{ ...getInputStyle(), width: "auto", minHeight: 36, padding: "6px 10px", fontSize: 13 }} />
            <span style={{ color: THEME.muted, fontSize: 12 }}>—</span>
            <input type="date" value={periodTo} onChange={(e) => setPeriodTo(e.target.value)} style={{ ...getInputStyle(), width: "auto", minHeight: 36, padding: "6px 10px", fontSize: 13 }} />
          </div>
        )}
        <span data-testid="dash-range" style={{ fontSize: 12.5, color: THEME.dim, fontWeight: 500, fontVariantNumeric: "tabular-nums" }}>
          {fmtR(P)} · solishtirma: {fmtR(P.prev)}
        </span>
        <div style={{ flex: 1 }} />
        {!editMode && (
          <Button variant="ghost" onClick={() => setEditMode(true)} data-testid="dash-edit">
            <Settings size={14} /> {deskTop ? "Pastki bloklarni sozlash" : "Dashboardni sozlash"}
          </Button>
        )}
      </div>

      {deskTop && <DesktopOverview orders={orders} today={todayKey} cashNow={cashNow} canCash={canCash} plans={plans} debtNow={K.debtNow} debtors={K.debtors} debtOld={AG.buckets[2]}
        expTotal={canCash || canProfit ? EXP.total : null} expParts={EXP.parts} isAdmin={isAdmin} noMoney={noMoneyList} attn={attn} onAttn={onAttn} stageOf={stageOf} dueDays={settings?.orderDueDays}
        onIncome={() => go("operations", { typeFilter: "kirim" })} onDebt={() => go("orders", { onlyDebt: true })} onExpense={() => go("operations", { typeFilter: "chiqim" })} onCash={() => go("kassa", {})}
        onOpenOrder={onOpenOrder} onBind={() => { try { localStorage.setItem("uvix:pulTab", "in"); localStorage.setItem("uvix:pulInSub", "sv"); } catch { /* */ } go("kassa", {}); }} />}
      {split && !editMode && <SplitCompare orders={kassaOrders || ordersIn} transactions={kassaTx || expensesIn} kassa={canCash ? kassaNow : null} canProfit={canProfit} work={work} range={effectivePeriod} onPick={(l) => onNavigate?.("orders", {})} />}
      {can("expense.big") && !editMode && <BigExpenses list={allExpenses || expensesIn} orders={ordersIn} onSeen={onMarkBigSeen} onOpenAll={() => onNavigate?.("expense")} />}
      <style>{EDITOR_CSS()}</style>
      {editMode && (
        <EditToolbar isAdmin={isAdmin} cfg={cfg} onDone={() => setEditMode(false)} onAdd={() => setGalleryOpen(true)} hiddenCount={cfg.editing.layout.filter((w) => !w.visible).length} />
      )}
      {galleryOpen && <AddWidgetGallery cfg={cfg} skip={deskTop ? ["kpis", ...(THEME.mode !== "glass" ? ["attention"] : [])] : null} onClose={() => setGalleryOpen(false)} />}

      {deskNew && (() => {
        const hidden = DASHBOARD_GROUPS.filter((g) => g.id !== "main" && layout.some((w) => w.visible && DASHBOARD_WIDGET_CATALOG.some((c) => c.id === w.id && c.group === g.id)));
        if (!hidden.length) return null;
        return (
          <div data-testid="dash-more" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "10px 14px", borderRadius: 16, border: `1px solid ${THEME.border}`, background: THEME.card, order: 99 }}>
            <b style={{ fontSize: 14 }}>Batafsil</b>
            {hidden.map((g) => { const on = moreGroups.has(g.id); return (
              <button key={g.id} type="button" data-more-group={g.id} aria-pressed={on} onClick={() => setMoreGroups((m) => { const n = new Set(m); if (n.has(g.id)) n.delete(g.id); else n.add(g.id); return n; })}
                style={{ height: 32, padding: "0 13px", borderRadius: 999, border: `1px solid ${on ? THEME.blue : THEME.border}`, background: on ? (THEME.blueBg || THEME.chip) : THEME.card, color: on ? THEME.blue : THEME.mutedDark || THEME.muted, fontFamily: "inherit", fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>{g.label || g.id}</button>
            ); })}
          </div>
        );
      })()}
      {DASHBOARD_GROUPS.map((g) => {
        const groupIds = new Set(DASHBOARD_WIDGET_CATALOG.filter((c) => c.group === g.id).map((c) => c.id));
        // «Yangi» ko'rinishda: tepa qism takrorlaydigan bloklar (asosiy raqamlar, diqqat) chiqmaydi; boshqa guruhlar «Batafsil»dan ochiladi
        if (deskNew && g.id !== "main" && !moreGroups.has(g.id)) return null;
        const items = layout.filter((w) => w.visible && groupIds.has(w.id) && !(deskTop && dupOfTop(w.id)));
        if (items.length === 0) return null;
        const groupIcons = { hero: null, main: null, money: Wallet, ops: Users, extra: FileBarChart2, today: TrendingUp, kpis: Package, customers: Users, charts: FileBarChart2 };
        const Icon = groupIcons[g.id];
        return (
          <div key={g.id} data-dash-group={g.id} style={{ display: "flex", flexDirection: "column", gap: 12, order: deskNew && g.id !== "main" ? 100 : undefined }}>
            {Icon && g.label && <SectionTitle icon={Icon} text={g.label} />}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(12, 1fr)", gap: editMode ? "28px 14px" : 14, paddingTop: editMode ? 14 : 0 }} className="uvix-dash-grid">
              {items.map((w) => {
                const renderFn = WIDGETS[w.id];
                if (!renderFn) return null;
                const content = renderFn();
                if (!content) return null;
                const span = DASHBOARD_SIZE_SPANS[w.size] || 12;
                return (
                  <div key={w.id} data-size={w.size} style={{ gridColumn: `span ${span}`, minWidth: 0 }}>
                    <CardStyleContext.Provider value={{ id: w.id, style: cardStyles[w.id] || null, editing: editMode }}>
                      <WidgetFrame id={w.id} editing={editMode} cfg={cfg} dragging={dragId === w.id}
                        onDragStart={onDragStart} menuOpen={openMenu === w.id} onMenu={setOpenMenu}
                        onLongPress={(id) => { setEditMode(true); setOpenMenu(id); }}>
                        {content}
                      </WidgetFrame>
                    </CardStyleContext.Provider>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      {glassPreset && archived.length > 0 && (
        <button type="button" data-testid="dash-archive" onClick={() => setArchOpen((v) => !v)} aria-expanded={archOpen}
          style={{ alignSelf: "center", display: "inline-flex", alignItems: "center", gap: 8, padding: "9px 18px", borderRadius: 999, border: `1px solid ${THEME.border}`, background: THEME.card, color: THEME.muted, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>
          {archOpen ? "Arxivni yopish ▴" : `Arxiv · yana ${archived.length} ta blok ▾`}
        </button>
      )}
      {editMode && <div className="uvix-edit-spacer" aria-hidden="true" />}
      {modals}
    </div>
  );
}

// Telefon hisoboti: blok tafsiloti pastdan chiqadigan varaqda (orqaga / Escape / fon — yopadi)
function ReportSheet({ title, onClose, children }) {
  useBackToClose(true, onClose);
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <>
      <div className="uvix-more-backdrop" onClick={onClose} />
      <div className="uvix-more-sheet" role="dialog" aria-modal="true" aria-label={title} data-testid="report-sheet" style={{ background: THEME.surface, color: THEME.text, borderTop: `1px solid ${THEME.border}` }}>
        <div style={{ position: "sticky", top: 0, zIndex: 2, background: THEME.surface, padding: "8px 16px 10px" }}>
          <div aria-hidden="true" style={{ width: 40, height: 5, borderRadius: 3, background: THEME.border2, margin: "0 auto" }} />
          <div style={{ display: "flex", alignItems: "center", marginTop: 10 }}>
            <b style={{ fontSize: 19, letterSpacing: -0.3 }}>{title}</b>
            <button type="button" onClick={onClose} aria-label="Yopish" style={{ marginLeft: "auto", width: 32, height: 32, borderRadius: "50%", border: 0, background: THEME.chip, color: THEME.text, display: "grid", placeItems: "center", cursor: "pointer" }}><X size={17} /></button>
          </div>
        </div>
        <div style={{ padding: "0 12px 8px" }}>{children}</div>
      </div>
    </>
  );
}

const PHONE_REPORT_CSS = () => `
  .uvix-preport-chips { display: flex; gap: 6px; }
  .uvix-preport-chips button { height: 32px; padding: 0 14px; border-radius: 999px; border: 1px solid; font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; transition: background .15s ease, color .15s ease; -webkit-tap-highlight-color: transparent; }
  .uvix-preport-list { border-radius: 16px; overflow: hidden; }
  .uvix-preport-list > button { width: 100%; display: flex; align-items: center; gap: 11px; padding: 11px 12px 11px 14px; border-left: 0; border-right: 0; border-bottom: 0; background: none; font: inherit; text-align: left; cursor: pointer; -webkit-tap-highlight-color: transparent; transition: background .12s ease; }
  .uvix-preport-list > button:active { background: rgba(127,127,127,.1); }
  .uvix-preport-list .ic { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; flex-shrink: 0; }
  .uvix-preport-list .tx { flex: 1; min-width: 0; }
  .uvix-preport-list .tx b { display: block; font-size: 14px; font-weight: 650; }
  .uvix-preport-list .tx small { display: block; font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .uvix-preport-list .vl { text-align: right; flex-shrink: 0; display: flex; flex-direction: column; align-items: flex-end; }
  .uvix-preport-list .vl b { font-size: 13.5px; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .uvix-preport-list .vl small { font-size: 11px; font-weight: 600; }
  .uvix-preport-list .vl em { font-style: normal; font-size: 11.5px; font-weight: 800; border-radius: 6px; padding: 2px 7px; }
`;
