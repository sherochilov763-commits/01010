import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import LoginScreen from "./auth/LoginScreen.jsx";
import { openSettingsSection, setOpenTab } from "./lib/deeplink.js";
import { ORDER_SCAN_EVT, QrApproveHost, QrScanButton, openScanner, takePendingOrder } from "./components/PhoneToDesktop.jsx";
import { TodayView } from "./views/dashboard/TodayView.jsx";
import { JobsView } from "./views/jobs/JobsView.jsx";
import { GeoTracker } from "./views/jobs/GeoTracker.jsx";
import { PermsContext, usePermsState } from "./lib/perms.jsx";
import { ViewAsBanner } from "./components/ViewAsBanner.jsx";
import { overHeld } from "./lib/cardSplit.js";
import { askMaterial, bulkMarkCardTx, closeReq, fetchPaymeAccess, fetchPulStart, exitViewAs, fetchCardTx, markCardTx, sendTeamChat, viewAsActive } from "./storage.js";
import { LineChip, LineSelector, LineStrip } from "./components/LineSelector.jsx";
import { LineContext, WorkStatsContext, applyLineProfiles, scopeByLine, useLineState } from "./lib/lines.js";
import { ExpenseRulesContext, rulesFrom } from "./lib/expenseRules.js";
import { legacyLeadIndex, orderStage } from "./lib/production.js";
import { authBootstrap, authListEmployees, authLogout, authMe, getToken, connectTelegramUser, deletePhoto, disconnectTelegramUser, fetchMyAppearance, saveMyAppearance, fetchTelegramChats, fetchTelegramMessages, fetchTelegramUserStatus, markTelegramChatRead, sendBackupNow, sendTelegramUserMessage, uploadPhotos, fetchWorkStats } from "./storage.js";
import { Sidebar, Topbar } from "./components/Layout.jsx";
import { BottomNav, BOTTOM_NAV_CSS, HeaderPlus, openMore } from "./components/BottomNav.jsx";
import { MORE_SHEET_CSS } from "./components/MoreSheet.jsx";
import { ApprovalsProvider, useApprovalsState } from "./lib/approvals.jsx";
import { ApprovalsCard, APPROVALS_CSS } from "./components/ApprovalsCard.jsx";
import { LockScreen, LOCK_CSS } from "./components/LockScreen.jsx";
import { clearLockState, shouldLockOnStart, useIdleLock } from "./lib/lock.js";
import { ErrorBoundary } from "./components/ErrorBoundary.jsx";
import { installErrorReporting, setErrorView } from "./lib/errors.js";

installErrorReporting();
// Xato oynasini sinash uchun (faqat shu brauzerda): localStorage.uvix_crash_test = "<bo'lim>"
function CrashProbe({ view }) {
  let v = null;
  try { v = localStorage.getItem("uvix_crash_test"); } catch { /* */ }
  if (v && v === view) throw new Error("Sinov xatosi (uvix_crash_test)");
  return null;
}
import { NAV_SHORT, navCss, RailNav, TopNav, useNavPrefs } from "./components/Nav.jsx";
import { CommandPalette, SearchTrigger, useCommandHotkey } from "./components/CommandPalette.jsx";
import { buildCustomers } from "./lib/customers.js";
import { useNotifications } from "./lib/notify.js";
import { useBackground, useBgSuppressed, BG_OFF_QUERY } from "./lib/background.js";
import { LiveMoneyToast, SeasonFx, useSpotlight } from "./components/Ambient.jsx";
import { NotificationBell, ncenterCss } from "./components/NotificationBell.jsx";
import { CheckInButton } from "./components/CheckInButton.jsx";
import { AttendanceGate } from "./components/AttendanceGate.jsx";
import { TelegramOnboard } from "./components/TelegramOnboard.jsx";
import { resetAttendance } from "./lib/attendanceStore.js";
import { StorageWarning } from "./components/StorageWarning.jsx";
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS, LEAD_STAGES, NAV, isWorkerRole } from "./constants.js";
import { generateOrderNumber, orderDebt, setPaidSince } from "./lib/finance.js";
import { localDateStr, money, paymentTypeLabel, todayStr, uid } from "./lib/format.js";
import { resumePending, storageGet, storageRefresh, storageSet, subscribeRemote } from "./lib/kv.js";
import { refreshTransfers } from "./lib/transfers.js";
import { SaveStatus } from "./components/SaveStatus.jsx";
import { MaterialAsk } from "./components/MaterialAsk.jsx";
import { VoiceAssistant, VoiceHeaderButton, VOICE_CSS } from "./components/VoiceAssistant.jsx";
import { FeedbackButton, FEEDBACK_CSS } from "./components/FeedbackButton.jsx";
import { canonicalCustomer, expensePreset, jobPreset, leadPrefill, paymentPrefill } from "./lib/voice.js";
import { voiceItemsToRows } from "./lib/quoteLegacy.js";
import { useBackToClose, useHistoryView } from "./lib/history.js";
import { DEFAULT_APPEARANCE, THEME, setTheme, buildTheme, migrateAppearance, withAlpha, resolveAppearance, effectiveAppearance as effectiveOf, personalPart } from "./theme.js";
import { useAutoNight } from "./lib/autoNight.js";
import { applyChatPalette } from "./views/crm/chatPalette.js";
import { useIsMobile } from "./components/ui.jsx";
import { Dashboard } from "./views/Dashboard.jsx";
import { SectionTabs } from "./components/SectionTabs.jsx";
import { Clock as ClockIcon, Users as UsersIcon } from "lucide-react";

// Sahifalar alohida bo'laklarda: faqat ochilganda yuklanadi (birinchi ochilish tezroq).
// Dashboard darhol kerak bo'lgani uchun asosiy faylda qoladi.
const WorkerApp = lazy(() => import("./views/tasks/WorkerApp.jsx").then((m) => ({ default: m.WorkerApp })));
const TaskAssignModal = lazy(() => import("./views/crm/TaskAssignModal.jsx").then((m) => ({ default: m.TaskAssignModal })));
const KassaView = lazy(() => import("./views/KassaView.jsx").then((m) => ({ default: m.KassaView })));
const CategoriesView = lazy(() => import("./views/CategoriesView.jsx").then((m) => ({ default: m.CategoriesView })));
const EmployeesView = lazy(() => import("./views/EmployeesView.jsx").then((m) => ({ default: m.EmployeesView })));
const OperationsView = lazy(() => import("./views/OperationsView.jsx").then((m) => ({ default: m.OperationsView })));
const ReportView = lazy(() => import("./views/ReportView.jsx").then((m) => ({ default: m.ReportView })));
const CRMView = lazy(() => import("./views/crm/CRMView.jsx").then((m) => ({ default: m.CRMView })));
const ChatsView = lazy(() => import("./views/crm/ChatsView.jsx").then((m) => ({ default: m.ChatsView })));
const TransactionFormLazy = lazy(() => import("./views/expenses/TransactionForm.jsx").then((m) => ({ default: m.TransactionForm })));
const ExpenseView = lazy(() => import("./views/expenses/ExpenseView.jsx").then((m) => ({ default: m.ExpenseView })));
const OrdersView = lazy(() => import("./views/orders/OrdersView.jsx").then((m) => ({ default: m.OrdersView })));
const SettingsView = lazy(() => import("./views/settings/SettingsView.jsx").then((m) => ({ default: m.SettingsView })));
const AttendanceView = lazy(() => import("./views/attendance/AttendanceView.jsx").then((m) => ({ default: m.AttendanceView })));
const CustomersView = lazy(() => import("./views/customers/CustomersView.jsx").then((m) => ({ default: m.CustomersView })));
const PaintView = lazy(() => import("./views/paint/PaintView.jsx").then((m) => ({ default: m.PaintView })));
const PaymeView = lazy(() => import("./views/payme/PaymeView.jsx").then((m) => ({ default: m.PaymeView })));
const RipArchiveView = lazy(() => import("./views/rip/RipArchiveView.jsx").then((m) => ({ default: m.RipArchiveView })));
const CardView = lazy(() => import("./views/card/CardView.jsx").then((m) => ({ default: m.CardView })));
const QuoteSheet = lazy(() => import("./views/quotes/QuoteSheet.jsx").then((m) => ({ default: m.QuoteSheet })));
const VIEW_PRELOADERS = [() => import("./views/customers/CustomersView.jsx"), () => import("./views/attendance/AttendanceView.jsx"), () => import("./views/paint/PaintView.jsx"), () => import("./views/CategoriesView.jsx"), () => import("./views/EmployeesView.jsx"), () => import("./views/OperationsView.jsx"), () => import("./views/ReportView.jsx"), () => import("./views/crm/CRMView.jsx"), () => import("./views/crm/ChatsView.jsx"), () => import("./views/expenses/ExpenseView.jsx"), () => import("./views/orders/OrdersView.jsx"), () => import("./views/settings/SettingsView.jsx")];
function ViewFallback() {
  // Bo'lim yuklanayotganda — sahifa skeleti (asboblar qatori + jadval qatorlari)
  const sk = (st) => <div className="uvix-skeleton" style={st} />;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }} aria-busy="true" aria-label="Yuklanmoqda">
      <div style={{ display: "flex", gap: 8 }}>
        {sk({ height: 32, width: 110, borderRadius: 16 })}{sk({ height: 32, width: 96, borderRadius: 16 })}{sk({ height: 32, width: 90, borderRadius: 16 })}
        <div style={{ flex: 1 }} />{sk({ height: 36, width: 150, borderRadius: 8 })}
      </div>
      <div style={{ border: `1px solid ${THEME.border}`, borderRadius: THEME.radius + 2, background: THEME.card, overflow: "hidden" }}>
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 16, padding: "14px 16px", borderTop: i ? `1px solid ${THEME.border}` : "none" }}>
            {sk({ height: 28, width: 28, borderRadius: "50%" })}
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>{sk({ height: 10, width: `${40 + ((i * 17) % 35)}%` })}{sk({ height: 8, width: "22%" })}</div>
            {sk({ height: 10, width: 90 })}{sk({ height: 10, width: 70 })}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  return <ErrorBoundary><AppInner /></ErrorBoundary>;
}

function AppInner() {
  const [ready, setReady] = useState(false);
  const [dataFor, setDataFor] = useState(null); // ma'lumotlari yuklangan xodim id'si (QR havolani shundan keyin ochamiz)
  const [transactions, setTransactions] = useState([]); // faqat rasxod (chiqim)
  const [orders, setOrders] = useState([]); // buyurtmalar (har birida payments[])
  const [leads, setLeads] = useState([]); // CRM — savdo voronkasi lidlari
  const [customers, setCustomers] = useState([]); // Mijozlar bazasi — qo'lda kiritilgan ma'lumotlar (telefon, izoh, birlashtirish)
  const [employees, setEmployees] = useState([]);
  const [auditLog, setAuditLog] = useState([]);
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  // Ko'rinish: kompaniya standarti (admin) + xodimning shaxsiy tanlovi (null — standartga ergashadi)
  const [companyAppearance, setCompanyAppearance] = useState(DEFAULT_APPEARANCE);
  const [myAppearance, setMyAppearance] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);
  // Rollar va huquqlar: menyu, tugmalar (server ham tekshiradi)
  const permsCtx = usePermsState(currentUser, currentUser ? employees.find((e) => e.id === currentUser.id) : null);
  // Ekran qulfi: harakatsizlikda (standart 15 daqiqa) — PIN yoki Face ID bilan ochiladi
  const idle = useIdleLock(!!currentUser);
  const shellRef = useRef(null);
  // Qulf paytida ilova klaviatura/ekran o'quvchi uchun ham yopiq (inert)
  useEffect(() => { if (shellRef.current) shellRef.current.inert = !!idle.locked; });
  useEffect(() => {
    const on = () => idle.lock();
    window.addEventListener("uvix:lock-now", on);
    return () => window.removeEventListener("uvix:lock-now", on);
  }, [idle.lock]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // «Rol bo'lib ko'rish» muddati tugasa — rahbar o'z seansiga qaytadi
    const lost = () => { if (viewAsActive() && exitViewAs()) { window.location.reload(); return; } clearLockState(); idle.unlock(); setCurrentUser(null); };
    window.addEventListener("uvix:auth-lost", lost);
    return () => window.removeEventListener("uvix:auth-lost", lost);
  }, [idle.unlock]); // eslint-disable-line react-hooks/exhaustive-deps
  // Kirgandan so'ng, brauzer bo'sh turganda qolgan sahifalarni oldindan yuklab qo'yamiz —
  // birinchi ochilish yengil, keyin menyudan o'tish esa kutishsiz bo'ladi.
  useEffect(() => {
    if (!currentUser || isWorkerRole(currentUser.role)) return;
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1200));
    const cancel = window.cancelIdleCallback || clearTimeout;
    const h = idle(() => VIEW_PRELOADERS.forEach((load) => load().catch(() => {})), { timeout: 4000 });
    return () => cancel(h);
  }, [currentUser?.id]);
  // Bo'limlar tarixi: ← strelka va telefonning "orqaga" harakati oldingi bo'limga qaytaradi
  const { view, go: setView, back: goBack, canGoBack, from: cameFrom } = useHistoryView("dashboard", !!currentUser && !isWorkerRole(currentUser.role));
  setErrorView(view); // xato hisobotida qaysi bo'lim — render paytida (xato aynan shu yerda chiqishi mumkin)
  const [navFilter, setNavFilter] = useState(null);
  const [navLead, setNavLead] = useState(null); // buyurtmadan CRM kartasiga o'tish
  const [sidebarOpen, setSidebarOpen] = useState(false);
  useBackToClose(sidebarOpen, () => setSidebarOpen(false));
  const [openChatId, setOpenChatId] = useState(null); // CRM → Chatlar: ochiladigan suhbat
  const [cardAction, setCardAction] = useState(null); // 137-eskiz: «Kartaga pul tushdi» oynasidan — {id, mode, n}
  const [quickAdd, setQuickAdd] = useState(null); // {kind: "order"|"expense", n} — pastki "+" tugmasidan
  // 171: «Pul»dagi rasxod formasi (modal) — boshqa bo'limga o'tilsa yopiladi (yangi ochilgani — qoladi)
  useEffect(() => { setQuickAdd((q) => (q?.kind === "expense" && Date.now() - q.n > 800 ? null : q)); }, [view]);
  // «Smeta / Buyurtma» oynasi (138–140-eskiz): { lead?, prefill?, payment?, cardTx? } — istalgan bo'limdan ochiladi
  const [quoteSheet, setQuoteSheet] = useState(null);
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const openCmdk = useCallback(() => setCmdkOpen(true), []);
  useCommandHotkey(openCmdk, !!currentUser && !isWorkerRole(currentUser.role));
  // Bildirishnomalar markazi (qo'ng'iroqcha, ovoz, push)
  const notif = useNotifications({
    enabled: !!currentUser && !isWorkerRole(currentUser.role),
    onNavigate: (v) => { setNavFilter(null); setView(v); },
  });
  // Tasdiqlash so'rovlari (pul ma'lumotlari himoyasi): admin qaror qilgach — buyurtmalar va jurnal yangilanadi
  const approvalsState = useApprovalsState({
    enabled: !!currentUser && !isWorkerRole(currentUser.role),
    isAdmin: currentUser?.role === "admin",
    onDecided: async () => {
      for (const [key, setter] of [["uvix:orders", setOrders], ["uvix:audit", setAuditLog]]) {
        const fresh = await storageRefresh(key);
        if (Array.isArray(fresh)) setter(fresh);
      }
    },
  });
  const editPaymentRef = useRef(null);
  const approvalsCtx = useMemo(() => ({
    ...approvalsState,
    editPayment: currentUser?.role === "admin" || permsCtx.can("payments.edit", "direct") ? (...a) => editPaymentRef.current?.(...a) : null,
  }), [approvalsState, currentUser?.role]);
  // Shaxsiy fon va shisha rejimi (faqat kompyuterda — telefonda tezlik uchun o'chiq)
  const bgState = useBackground(!!currentUser && !isWorkerRole(currentUser.role));
  const narrow = useBgSuppressed();
  // 153: fasl foni telefonda ham (yengil rejimda); boshqa fonlar telefonda tezlik uchun o'chiq
  const bgOn = !!bgState.resolved && (!narrow || bgState.bg.kind === "season");
  const glassOn = bgOn && bgState.bg.glass;
  const nightDark = bgOn && bgState.bg.kind === "dynamic" && bgState.bg.nightDark && bgState.resolved.dark;
  const appearance = useMemo(() => resolveAppearance(companyAppearance, myAppearance, currentUser?.role), [companyAppearance, myAppearance, currentUser?.role]);
  const autoNight = useAutoNight(appearance);
  // Mavzu har doim shu yakuniy holatdan hisoblanadi (shisha fon, tungi fon, avtomatik tun) — boshqa joyda setTheme chaqirilmaydi
  const season = bgOn && bgState.resolved.season ? bgState.resolved.season : null;
  const baseEffective = effectiveOf(appearance, { glass: glassOn, night: nightDark || autoNight, season });
  // 152: Chatlar va CRM — Grafit (qorong'i) mavzuda «Telegram tun» ranglari, ko'zga yumshoqroq
  const effectiveAppearance = (view === "chats" || view === "crm") && baseEffective.mode === "dark" && !baseEffective.glass ? { ...baseEffective, mode: "tgnight" } : baseEffective;
  useSpotlight();
  const themeKeyRef = useRef("");
  const themeKey = JSON.stringify(effectiveAppearance);
  if (themeKeyRef.current !== themeKey) { setTheme(buildTheme(effectiveAppearance)); applyChatPalette(THEME); themeKeyRef.current = themeKey; }
  const openNotifySettings = () => {
    setNavFilter(null); setView("settings");
    openSettingsSection("bildirish", "notify-settings");
  };
  // Sozlamalardagi «Sozlamani qidirish» tugmasi umumiy Ctrl K oynasini ochadi
  useEffect(() => {
    const on = () => setCmdkOpen(true);
    window.addEventListener("uvix:open-cmdk", on);
    return () => window.removeEventListener("uvix:open-cmdk", on);
  }, []);

  function navigateWithFilter(targetView, filter) {
    setNavFilter(filter || {});
    setView(targetView);
  }
  // Ovozli yordamchi: gap → kerakli bo'lim + to'ldirilgan forma (saqlashni foydalanuvchi bosadi)
  function onVoiceAction(action, data, extra = {}) {
    const n = Date.now();
    const custNames = () => buildCustomers(orders, leads, customers);
    if (action === "payment" && extra.order) return navigateWithFilter("orders", { payId: extra.order.id, pay: paymentPrefill(data), n });
    if (action === "search") return navigateWithFilter("orders", { search: data.search || "", n });
    setNavFilter(null);
    if (action === "order") { setQuoteSheet({ prefill: { customer: canonicalCustomer(data.customer, custNames()), phone: data.phone || "", rows: voiceItemsToRows(data.items) } }); }
    else if (action === "expense") { setView("expense"); setQuickAdd({ kind: "expense", n, prefill: expensePreset(data, employees) }); }
    else if (action === "job") { setView("jobs"); setQuickAdd({ kind: "job", n, prefill: jobPreset(data, employees) }); }
    else if (action === "lead") { setView("crm"); setQuickAdd({ kind: "lead", n, prefill: leadPrefill(data, custNames()) }); }
  }
  const [toast, setToast] = useState(null);
  const [needsSetup, setNeedsSetup] = useState(false); // tizimda hali birorta xodim yo'q

  useEffect(() => {
    if (currentUser) return; // tizimdan chiqilganda ro'yxat (va Face ID holati) yangilanadi
    (async () => {
      // Sahifa yangilandi (F5) yoki ilova qayta ochildi: saqlangan kirish hali amal qilsa — PIN so'ramaymiz.
      // Uzoq harakatsizlikdan keyin — qulf ekrani.
      if (getToken()) {
        try {
          const me = await authMe();
          if (me?.employee && !me.mustChangePin) {
            if (shouldLockOnStart()) idle.lock();
            setCurrentUser(me.employee);
            setReady(true);
            return;
          }
        } catch { /* server javob bermadi — oddiy kirish ekrani */ }
      }
      let emp = [];
      let loaded = false;
      try {
        emp = await authListEmployees();
        loaded = true;
      } catch (e) {
        emp = [];
      }
      setEmployees(emp);
      setNeedsSetup(loaded && emp.length === 0);
      setReady(true);
    })();
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    if (isWorkerRole(currentUser.role)) {
      // Dizayner/Pechatchi: moliyaviy ma'lumotlar umuman yuklanmaydi (server ham bermaydi) — faqat ko'rinish
      (async () => {
        const [company, mine] = await Promise.all([storageGet("uvix:appearance", false, null), fetchMyAppearance().catch(() => null)]);
        setCompanyAppearance(migrateAppearance(company)); setMyAppearance(mine);
      })();
      return;
    }
    (async () => {
      let tx = await storageGet("uvix:transactions", true, []);
      let ords = await storageGet("uvix:orders", true, null);

      // --- Eski (kirim+chiqim aralash) formatdan migratsiya ---
      if (ords === null) {
        const legacyKirim = tx.filter((t) => t.type === "kirim");
        const migrated = [];
        legacyKirim.forEach((t) => {
          const order = {
            id: t.id || uid(),
            orderNumber: generateOrderNumber(migrated, t.date),
            date: t.date,
            customer: t.customer || "",
            subcategory: t.subcategory || "",
            materialType: t.materialType || "",
            materialLines: t.materialLines || [],
            manager: t.manager || "",
            area: t.area || 0,
            exchangeRate: t.exchangeRate || DEFAULT_SETTINGS.usdRate,
            agreementUsd: t.agreementUsd || 0,
            agreementUzs: t.agreementUzs || 0,
            kraskaLines: t.kraskaLines || [],
            kraskaSum: t.kraskaSum || 0,
            materialSum: t.materialSum || 0,
            payments: t.amount
              ? [{ id: uid(), amount: t.amount, date: t.date, paymentType: t.paymentType || "naqd", comment: "", createdBy: t.createdBy || "Noma'lum", createdAt: t.createdAt || new Date().toISOString() }]
              : [],
            note: t.note || "",
            createdBy: t.createdBy || "Noma'lum",
            createdAt: t.createdAt || new Date().toISOString(),
          };
          migrated.push(order);
        });
        ords = migrated;
        tx = tx.filter((t) => t.type !== "kirim");
        await storageSet("uvix:orders", true, ords);
        await storageSet("uvix:transactions", true, tx);
      }

      // To'liq xodimlar ro'yxati (email bilan) — kirish ekranidagi qisqa ro'yxat o'rniga
      const fullEmployees = await storageGet("uvix:employees", true, null);
      if (Array.isArray(fullEmployees) && fullEmployees.length) setEmployees(fullEmployees);
      const log = await storageGet("uvix:audit", true, []);
      const leadsData = await storageGet("uvix:leads", true, []);
      const custData = await storageGet("uvix:customers", true, []);
      let cats = await storageGet("uvix:categories", true, null);
      if (!cats || Object.keys(cats).length === 0) {
        cats = DEFAULT_CATEGORIES;
        await storageSet("uvix:categories", true, cats);
      } else if (!cats["Brak"]) {
        cats = { ...cats, Brak: DEFAULT_CATEGORIES["Brak"] };
        await storageSet("uvix:categories", true, cats);
      }
      let sett = await storageGet("uvix:settings", true, null);
      if (!sett) {
        sett = DEFAULT_SETTINGS;
        await storageSet("uvix:settings", true, sett);
      }
      const [company, mine] = await Promise.all([storageGet("uvix:appearance", false, null), fetchMyAppearance().catch(() => null)]);
      await fetchPulStart().then(setPaidSince).catch(() => {}); // qarz qoidasi: tasdiqlanmagan to'lov ayrilmaydi
      setTransactions(tx);
      setOrders(ords);
      setDataFor(currentUser.id);
      setAuditLog(log);
      setLeads(leadsData);
      setCustomers(Array.isArray(custData) ? custData : []);
      setCategories(cats);
      setSettings(sett);
      setCompanyAppearance(migrateAppearance(company)); setMyAppearance(mine);
      // Oldingi safar internet uzilib saqlanmay qolgan o'zgarishlar bo'lsa — endi yuboramiz
      resumePending().then((keys) => keys.length && showToast("Saqlanmay qolgan o'zgarishlar serverga yuborildi"));
    })();
  }, [currentUser]);

  // Server birlashtirgan natija (boshqa xodimning o'zgarishlari bilan) — ekranga qo'llaymiz
  useEffect(() => {
    const setters = { "uvix:orders": setOrders, "uvix:transactions": setTransactions, "uvix:leads": setLeads, "uvix:audit": setAuditLog, "uvix:customers": setCustomers };
    return subscribeRemote((key, value) => setters[key]?.(value));
  }, []);

  // Boshqa xodimlar kiritgan o'zgarishlarni vaqti-vaqti bilan tortib olamiz (faqat o'zgargan bo'lsa yuklanadi)
  useEffect(() => {
    if (!currentUser || isWorkerRole(currentUser.role)) return;
    const setters = { "uvix:orders": setOrders, "uvix:transactions": setTransactions, "uvix:leads": setLeads, "uvix:audit": setAuditLog, "uvix:customers": setCustomers };
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      for (const key of Object.keys(setters)) {
        const fresh = await storageRefresh(key);
        if (Array.isArray(fresh)) setters[key](fresh);
      }
      await refreshTransfers();
      const since = await fetchPulStart().catch(() => null);
      if (since != null && setPaidSince(since)) setOrders((o) => [...o]); // sana o'zgarsa — hamma qarz qayta hisoblanadi
    };
    const t = setInterval(tick, 20000);
    const onFocus = () => tick();
    window.addEventListener("focus", onFocus);
    return () => { clearInterval(t); window.removeEventListener("focus", onFocus); };
  }, [currentUser]);

  // 153: shisha rejimi shell'dan tashqaridagi qismlarga (pastki menyu) ham — body sinfi orqali
  useEffect(() => { document.body.classList.toggle("uvix-glass-on", glassOn); return () => document.body.classList.remove("uvix-glass-on"); }, [glassOn]);
  // 156: glisse qorong'i shishada; kuchsiz qurilmada (≤4 yadro) egilish o'chadi — muz va yaltiroq qirra qoladi
  useEffect(() => {
    const h = document.documentElement;
    if (glassOn) { h.dataset.theme = "dark"; if ((navigator.hardwareConcurrency || 8) <= 4) h.dataset.glisseRefraction = "off"; }
    else { delete h.dataset.theme; delete h.dataset.glisseRefraction; }
  }, [glassOn]);
  // Brauzer/telefon yuqori panel rangi joriy mavzuga mos bo'lsin
  useEffect(() => {
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute("content", THEME.navBg);
    document.documentElement.style.colorScheme = THEME.isDark ? "dark" : "light";
  }, [themeKey]);

  // Shaxsiy ko'rinish (faqat shu xodim uchun). null — kompaniya / rol standartiga qaytish
  function applyAppearance(next) {
    const mine = next ? { ...personalPart(next), v: 2 } : null;
    setMyAppearance(mine);
    saveMyAppearance(mine).catch((e) => showToast(e.message || "Ko'rinishni saqlab bo'lmadi"));
  }
  // Kompaniya standarti va rollar bo'yicha mavzu (faqat admin)
  function applyCompanyAppearance(next) {
    setCompanyAppearance(next);
    storageSet("uvix:appearance", false, next);
  }

  // Toast: oddiy xabar yoki "Bekor qilish" tugmali (o'chirishdan keyin 6 soniya)
  const toastTimer = useRef(null);
  function showToast(msg, undo) {
    clearTimeout(toastTimer.current);
    setToast({ msg, undo: undo || null, id: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), undo ? 6000 : 2600);
  }
  // Bekor qilish har doim eng so'nggi holat bilan ishlashi uchun (eski closure emas)
  const latest = useRef({});

  async function persistSettings(next) {
    setSettings(next);
    await storageSet("uvix:settings", true, next);
  }
  // Menyu: joylashuv, tartib, yashirilganlar, telefon paneli (xodimning o'zi yoki admin standarti)
  // «Karta rasxodlari»: kim ko'rishini server aytadi (egasi belgilaydi)
  const [paymeSee, setPaymeSee] = useState(false);
  useEffect(() => { let on = true; setPaymeSee(false); if (currentUser?.id && ["admin", "manager"].includes(currentUser.role)) fetchPaymeAccess().then((r) => on && setPaymeSee(!!r.see)).catch(() => {}); return () => { on = false; }; }, [currentUser?.id, currentUser?.role]);
  const navCfg = useNavPrefs({ gates: { payme: paymeSee }, currentUser, settings, onSaveSettings: persistSettings, isAdmin: currentUser?.role === "admin", can: permsCtx.can });

  async function persistTx(next) {
    setTransactions(next);
    await storageSet("uvix:transactions", true, next);
  }
  async function persistOrders(next) {
    setOrders(next);
    await storageSet("uvix:orders", true, next);
  }
  async function persistLeads(next) {
    setLeads(next);
    await storageSet("uvix:leads", true, next);
  }
  async function persistCustomers(next) {
    setCustomers(next);
    await storageSet("uvix:customers", true, next);
  }
  // Mijoz ma'lumotini saqlash (yangi profil yoki tahrir); birlashtirilgan profillar o'chiriladi
  function saveCustomer(profile, mergedIds = []) {
    const now = new Date().toISOString();
    const exists = customers.some((c) => c.id === profile.id);
    let next = exists ? customers.map((c) => (c.id === profile.id ? { ...c, ...profile, updatedAt: now } : c)) : [{ ...profile, createdAt: now, updatedAt: now, createdBy: currentUser.name }, ...customers];
    if (mergedIds.length) next = next.filter((c) => !mergedIds.includes(c.id));
    persistCustomers(next);
    addLog(`Mijoz ma'lumoti ${exists ? "tahrirlandi" : "qo'shildi"}: ${profile.name}`);
    showToast("Saqlandi");
  }
  async function persistEmployees(next) {
    setEmployees(next);
    await storageSet("uvix:employees", true, next);
  }
  async function persistLog(next) {
    setAuditLog(next);
    await storageSet("uvix:audit", true, next);
  }
  async function persistCategories(next) {
    setCategories(next);
    await storageSet("uvix:categories", true, next);
  }
  function addCategory(name) {
    const clean = (name || "").trim();
    if (!clean || categories[clean]) return false;
    const next = { ...categories, [clean]: ["Umumiy"] };
    persistCategories(next);
    addLog(`Yangi rasxod kategoriyasi qo'shildi: "${clean}"`);
    return true;
  }
  function addSubcategory(cat, sub) {
    // 213 (B-16): bir nechtasi birdan (massiv) — Material ro'yxatini buyurtmalardan yig'ish
    if (Array.isArray(sub)) {
      const list = categories[cat] || [];
      const add = [...new Set(sub.map((x) => String(x || "").trim()).filter((x) => x && !list.includes(x)))];
      if (!cat || !add.length) return false;
      persistCategories({ ...categories, [cat]: [...list, ...add] });
      addLog(`"${cat}" kategoriyasiga qo'shildi: ${add.map((x) => `"${x}"`).join(", ")}`);
      return true;
    }
    const clean = (sub || "").trim();
    if (!cat || !clean) return false;
    const list = categories[cat] || [];
    if (list.includes(clean)) return false;
    const next = { ...categories, [cat]: [...list, clean] };
    persistCategories(next);
    addLog(`"${cat}" kategoriyasiga subkategoriya qo'shildi: "${clean}"`);
    return true;
  }
  function renameCategory(oldName, newName) {
    const clean = (newName || "").trim();
    if (!clean || oldName === clean || categories[clean]) return false;
    const next = { ...categories };
    next[clean] = next[oldName];
    delete next[oldName];
    persistCategories(next);
    const txNext = transactions.map((t) => (t.category === oldName ? { ...t, category: clean } : t));
    persistTx(txNext);
    addLog(`Kategoriya nomi o'zgartirildi: "${oldName}" -> "${clean}"`);
    return true;
  }
  function deleteCategory(cat) {
    const next = { ...categories };
    delete next[cat];
    persistCategories(next);
    addLog(`Rasxod kategoriyasi o'chirildi: "${cat}"`);
  }
  function deleteSubcategory(cat, sub) {
    const next = { ...categories, [cat]: (categories[cat] || []).filter((s) => s !== sub) };
    persistCategories(next);
    addLog(`"${cat}" kategoriyasidan subkategoriya o'chirildi: "${sub}"`);
  }

  function addLog(what) {
    const entry = {
      id: uid(),
      who: currentUser ? currentUser.name : "Noma'lum",
      what,
      when: new Date().toISOString(),
    };
    const next = [entry, ...auditLog].slice(0, 500);
    persistLog(next);
  }

  // ---- Rasxod (chiqim) CRUD ----
  // Yirik rasxod: rahbar «Ko'rildi» bosadi — Dashboard kartasidan chiqadi
  function markBigSeen(id) {
    persistTx(transactions.map((t) => (t.id === id ? { ...t, bigSeenAt: new Date().toISOString(), bigSeenBy: currentUser?.name || "" } : t)));
  }
  function saveTransaction(tx, isEdit) {
    let next;
    if (Array.isArray(tx)) {
      // Material bir nechta buyurtmaga bo'lib yozildi — bir nechta rasxod bitta saqlashda
      next = [...tx, ...transactions];
      addLog(`Rasxod qo'shildi: ${money(tx.reduce((s, t) => s + (t.amount || 0), 0))} (${tx.length} qism, ${tx[0]?.date || ""})`);
      persistTx(next);
      showToast("Qo‘shildi");
      return;
    }
    if (isEdit) {
      next = transactions.map((t) => (t.id === tx.id ? tx : t));
      addLog(`Rasxod tahrirlandi: ${money(tx.amount)} (${tx.date})`);
    } else {
      next = [tx, ...transactions];
      addLog(`Rasxod qo'shildi: ${money(tx.amount)} (${tx.date})`);
    }
    persistTx(next);
    showToast(isEdit ? "O‘zgartirildi" : "Qo‘shildi");
  }
  // 171: Pul → Rasxodlar — belgilanganlarni ommaviy tuzatish (kategoriya / korxona)
  function updateTransactions(list) {
    const m = new Map(list.map((t) => [t.id, t]));
    persistTx(transactions.map((t) => m.get(t.id) || t));
    addLog(`Rasxodlar tahrirlandi: ${list.length} ta`);
    showToast(`${list.length} ta rasxod yangilandi`);
  }
  // 171: Pul → Kirimlar — bog'lanmagan karta kirimlarini buyurtmaga to'lov qilib bog'lash
  async function linkCardToOrder(list, o) {
    const pays = list.map((t) => ({ id: uid(), amount: Math.round(t.amount), date: localDateStr(new Date(t.at)), paymentType: "karta", comment: `Karta${t.card ? ` ••${t.card}` : ""} · ${t.merchant || t.kind || "Karta"}`, createdBy: currentUser?.name || "", createdAt: new Date().toISOString(), fact: { by: "card", ref: t.id, card: t.card || "", at: new Date().toISOString(), who: currentUser?.name || "" } }));
    const out = await bulkMarkCardTx(list.map((t, i) => ({ id: t.id, patch: { orderId: o.id, paymentId: pays[i].id, label: `${o.orderNumber || ""} · ${o.customer || ""}`.trim(), personal: false } })));
    addPayment(o.id, pays);
    showToast(`${list.length} ta kirim — ${o.orderNumber || o.customer} ga bog'landi`);
    return out;
  }
  // 174: Sverka — to'lovlarga fakt qo'yish (karta xabari / naqd / bank / rahbar). items: [{ orderId, paymentId, fact }]
  function confirmPayments(items) {
    const m = new Map(items.map((x) => [x.paymentId, x]));
    persistOrders(orders.map((o) => (!(o.payments || []).some((p) => m.has(p.id)) ? o : { ...o, payments: o.payments.map((p) => (m.has(p.id) ? { ...p, fact: m.get(p.id).fact } : p)) })));
    addLog(`Sverka: ${items.length} ta to'lov fakt bilan tasdiqlandi`);
    showToast(`${items.length} ta to'lov tasdiqlandi`);
  }
  // Sanash (server) to'lovlarni tasdiqlagan bo'lsa — yangi buyurtmalar ro'yxati serverdan keladi
  const ordersFromServer = (list) => { if (Array.isArray(list)) setOrders(list); };
  // 169: Karta — «Bekor qilish» bir nechta rasxodni bitta yozishda chiqindiga o'tkazadi
  function deleteTransactionIds(ids) {
    const set = new Set(ids);
    persistTx(transactions.map((t) => (set.has(t.id) ? { ...t, deletedAt: new Date().toISOString(), deletedBy: currentUser.name } : t)));
  }
  function deleteTransaction(tx) {
    const next = transactions.map((t) => (t.id === tx.id ? { ...t, deletedAt: new Date().toISOString(), deletedBy: currentUser.name } : t));
    persistTx(next);
    addLog(`Rasxod chiqindi qutisiga o'tkazildi: ${money(tx.amount)} (${tx.date})`);
    showToast("Rasxod chiqindi qutisiga o'tkazildi", () => latest.current.restoreTransaction(tx));
  }
  function restoreTransaction(tx) {
    const next = transactions.map((t) => (t.id === tx.id ? { ...t, deletedAt: null, deletedBy: null } : t));
    persistTx(next);
    addLog(`Rasxod tiklandi: ${money(tx.amount)} (${tx.date})`);
    showToast("Tiklandi");
  }
  function permanentlyDeleteTransaction(tx) {
    const next = transactions.filter((t) => t.id !== tx.id);
    persistTx(next);
    addLog(`Rasxod butunlay o'chirildi: ${money(tx.amount)} (${tx.date})`);
    showToast("Butunlay o'chirildi");
  }

  // ---- Buyurtma (order) CRUD ----
  function addOrdersBulk(newOrders) {
    if (!newOrders || newOrders.length === 0) return;
    const next = [...newOrders, ...orders];
    persistOrders(next);
    addLog(`Excel orqali ${newOrders.length} ta buyurtma import qilindi`);
    showToast(`${newOrders.length} ta buyurtma qo'shildi`);
  }
  function saveOrder(order, isEdit, linkedExpenseTx, extra) {
    let next;
    // Operator summani kamaytirgan bo'lsa: boshqa o'zgarishlar saqlanadi, yangi summa — admin tasdig'iga
    let totalRequest = null;
    if (isEdit && currentUser?.role !== "admin") {
      const prev = orders.find((o) => o.id === order.id);
      if (prev && (Number(order.agreementUzs) || 0) < (Number(prev.agreementUzs) || 0)) {
        totalRequest = { kind: "order_total", orderId: order.id, agreementUzs: order.agreementUzs, reason: extra?.totalReason || "Sabab ko'rsatilmagan" };
        order = { ...order, agreementUzs: prev.agreementUzs, agreementUsd: prev.agreementUsd, ...(order.itemsTotal != null ? { ustama: (prev.agreementUzs || 0) - order.itemsTotal, agreed: prev.agreed || { amount: prev.agreementUzs || 0, cur: "uzs" } } : {}) };
      }
    }
    if (totalRequest) {
      // Avval tahrir saqlanadi, so'ng so'rov yuboriladi (server buyurtmaning joriy summasini tekshiradi)
      Promise.resolve().then(() => approvalsState.request(totalRequest))
        .then(() => showToast("Summani kamaytirish so'rovi adminga yuborildi"))
        .catch((e) => showToast(e.message));
    }
    if (isEdit) {
      next = orders.map((o) => (o.id === order.id ? order : o));
      addLog(`Buyurtma tahrirlandi: ${order.orderNumber} (${money(order.agreementUzs)})`);
    } else {
      next = [order, ...orders];
      addLog(`Yangi buyurtma qo'shildi: ${order.orderNumber} (${money(order.agreementUzs)})`);
    }
    persistOrders(next);
    if (linkedExpenseTx) {
      const exists = transactions.some((t) => t.id === linkedExpenseTx.id);
      const txNext = exists
        ? transactions.map((t) => (t.id === linkedExpenseTx.id ? linkedExpenseTx : t))
        : [linkedExpenseTx, ...transactions];
      persistTx(txNext);
      addLog(exists
        ? `Buyurtmaga bog'liq material xarajati yangilandi: ${money(linkedExpenseTx.amount)} (${linkedExpenseTx.date})`
        : `Buyurtmaga bog'liq material xarajati qo'shildi: ${money(linkedExpenseTx.amount)} (${linkedExpenseTx.date})`);
    }
    showToast(isEdit ? "O‘zgartirildi" : "Qo‘shildi");
    if (!isEdit && (order.payments || []).length) askMaterial([order.id]);
    return order;
  }
  // 163: buyurtma smetasi o'zgarsa — bog'langan lid smetasi ham (bitta manba: lid, smeta, buyurtma bir xil)
  function syncLeadQuote(order) {
    if (!order?.leadId || !Array.isArray(order.items)) return;
    const at = new Date().toISOString();
    const next = leads.map((l) => {
      if (l.id !== order.leadId || !l.quote) return l;
      const quote = { ...l.quote, v: 2, items: order.items, total: order.agreementUzs, itemsTotal: order.itemsTotal, ustama: order.ustama, rate: order.exchangeRate || 0, updatedAt: at, updatedBy: currentUser.name };
      if (order.agreed) quote.agreed = order.agreed; else delete quote.agreed;
      return { ...l, quote, estimatedValue: order.agreementUzs, updatedAt: at };
    });
    persistLeads(next);
  }
  function deleteOrder(order) {
    const next = orders.map((o) => (o.id === order.id ? { ...o, deletedAt: new Date().toISOString(), deletedBy: currentUser.name } : o));
    persistOrders(next);
    addLog(`Buyurtma chiqindi qutisiga o'tkazildi: ${order.orderNumber}`);
    showToast(`${order.orderNumber} chiqindi qutisiga o'tkazildi`, () => latest.current.restoreOrder(order));
  }
  // Chiqindidan tiklash: karta puli shu orada boshqa buyurtmaga bog'langan bo'lsa — ikki marta sanalmasin
  async function heldElsewhere(pays) {
    if (!pays.some((p) => p.fact?.by === "card")) return null;
    try { return overHeld(orders, pays, (await fetchCardTx()).items); } catch { return null; }
  }
  // «O'xshash buyurtmalar»: rahbar «Dublikat emas» desa — shu juftlik qayta ko'rsatilmaydi
  function markNotDup(ids) {
    persistOrders(orders.map((o) => (ids.includes(o.id) ? { ...o, notDup: [...new Set([...(o.notDup || []), ...ids.filter((x) => x !== o.id)])].slice(-20) } : o)));
    showToast("Belgilandi: dublikat emas");
  }
  async function restoreOrder(order) {
    const held = await heldElsewhere((order.payments || []).filter((p) => !p.deletedAt));
    if (held) return showToast(`Tiklanmadi: shu karta puli endi ${held.orderNumber} da. Avval u yerdan yeching`);
    const next = orders.map((o) => (o.id === order.id ? { ...o, deletedAt: null, deletedBy: null } : o));
    persistOrders(next);
    addLog(`Buyurtma tiklandi: ${order.orderNumber}`);
    showToast("Tiklandi");
  }
  // ==================== CRM (savdo voronkasi) ====================
  function saveLead(lead, isEdit) {
    let next;
    if (isEdit) {
      // Formadagi maydonlargina yangilanadi — Telegram bog'lanishi, dizayn/pechat vazifalari va sanalar saqlanib qoladi
      next = leads.map((l) => {
        if (l.id !== lead.id) return l;
        const upd = { ...l, ...lead, createdBy: l.createdBy, createdAt: l.createdAt, updatedAt: new Date().toISOString() };
        if (!lead.priority) delete upd.priority;
        const from = l.priority || "mid", to = lead.priority || "mid";
        if (from !== to) Object.assign(upd, priorityStamp(l, from, to));
        return upd;
      });
      addLog(`Lid tahrirlandi: ${lead.customer}`);
    } else {
      lead.createdBy = currentUser.name;
      lead.createdAt = new Date().toISOString();
      lead.stageAt = lead.createdAt;
      next = [lead, ...leads];
      addLog(`Yangi lid qo'shildi: ${lead.customer}`);
    }
    persistLeads(next);
    showToast(isEdit ? "O‘zgartirildi" : "Qo‘shildi");
  }
  // Muhimlik o'zgarishi lid tarixiga yoziladi (kim, qachon); «Shoshilinch» — server mas'ulga Telegram eslatma yuboradi
  function priorityStamp(l, from, to) {
    const at = new Date().toISOString();
    return { priorityAt: at, priorityBy: currentUser.name, history: [...(l.history || []).slice(-49), { at, by: currentUser.name, kind: "priority", from, to }] };
  }
  function setLeadPriority(lead, priority) {
    const from = lead.priority || "mid";
    if (from === priority) return;
    const next = leads.map((l) => {
      if (l.id !== lead.id) return l;
      const upd = { ...l, ...priorityStamp(l, from, priority) };
      if (priority === "mid") delete upd.priority; else upd.priority = priority;
      return upd;
    });
    persistLeads(next);
    addLog(`Lid muhimligi: ${lead.customer} → ${{ urgent: "Shoshilinch", high: "Yuqori", mid: "O'rta", low: "Past" }[priority]}`);
  }
  function deleteLead(lead) {
    const next = leads.filter((l) => l.id !== lead.id);
    persistLeads(next);
    addLog(`Lid o'chirildi: ${lead.customer}`);
    showToast("O'chirildi");
  }
  // Dizayn / Pechat bosqichiga o'tkazishda mas'ul tayinlanmagan bo'lsa — avval tayinlash oynasi
  const [taskAssign, setTaskAssign] = useState(null); // { lead, kind, targetStage }
  function saveTaskAssignment({ jobTitle, task, preassignPrinter }) {
    const { lead, kind, targetStage } = taskAssign;
    const now = new Date().toISOString();
    const next = leads.map((l) => {
      if (l.id !== lead.id) return l;
      const prev = l[kind] || {};
      const reassigned = prev.assigneeId && prev.assigneeId !== task.assigneeId;
      // Pechat vazifasi faqat dizayn tugagach (yoki lid shu bosqichda bo'lsa) faol bo'ladi
      const activate = kind === "design" || targetStage === "printing" || l.stage === "printing" || prev.status === "unassigned" || l.design?.status === "done";
      const status = !activate ? undefined : (prev.status && prev.status !== "unassigned" && !reassigned ? prev.status : "new");
      const upd = {
        ...l,
        jobTitle,
        stage: targetStage || l.stage,
        ...(targetStage && targetStage !== l.stage ? { stageAt: now, history: [...(l.history || []).slice(-49), { at: now, by: currentUser.name, kind: "stage", from: l.stage, to: targetStage, toLabel: LEAD_STAGES.find((s) => s.key === targetStage)?.label }] } : {}),
        [kind]: { ...prev, ...task, status, statusAt: now, assignedAt: reassigned || !prev.assignedAt ? now : prev.assignedAt, autoCreated: undefined },
      };
      if (kind === "design" && preassignPrinter && !(l.print?.status && l.print.status !== "unassigned")) {
        // Standart pechat sozlamalari — menejer CRM kartochkasidagi pechatchi qatorini bosib o'zgartira oladi
        upd.print = { quality: "1440 dpi", colorProfile: "CMYK", ...(l.print || {}), assigneeId: preassignPrinter, status: undefined };
      }
      return upd;
    });
    persistLeads(next);
    const who = employees.find((e) => e.id === task.assigneeId)?.name || "";
    addLog(`${kind === "design" ? "Dizayn" : "Pechat"} vazifasi: ${lead.customer} → ${who}`);
    // 128-eskiz: jamoa «Muhokama» chatiga kulrang qator (kim, kimga, qachongacha, nima)
    const dl = task.deadline ? ` · muddat ${task.deadline.split("-").reverse().join(".")}` : "";
    const what = task.notes ? ` — ${task.notes.slice(0, 200)}` : "";
    sendTeamChat(`l:${lead.id}`, `${currentUser?.name || ""}: ${kind === "design" ? "dizayn" : "pechat"} vazifasi → ${who}${dl}${what}`, true).catch(() => {});
    setTaskAssign(null);
  }


  function moveLead(lead, newStage) {
    // 163: Muzokaradan keyingi bosqich (ish bosqichlari, «Yopilgan») — faqat smeta → buyurtma orqali
    if (["design", "printing", "ready", "won"].includes(newStage) && !["design", "printing", "ready", "won"].includes(lead.stage)) {
      const ids = [...(lead.orderIds || []), lead.orderId].filter(Boolean);
      if (!orders.some((o) => ids.includes(o.id) && !o.deletedAt)) {
        setQuoteSheet({ lead: leads.find((l) => l.id === lead.id) || lead });
        showToast("Muzokaradan keyingi bosqich uchun smeta tuzib, buyurtma yarating");
        return;
      }
    }
    // Holat bitta: buyurtmasi bor lidning ish bosqichi serverda o'zgaradi — buyurtmalari ham o'sha holatga o'tadi (close-ask.js)
    if (["design", "printing", "ready", "won"].includes(newStage) && orders.some((o) => !o.deletedAt && o.prodStage && (o.leadId === lead.id || [...(lead.orderIds || []), lead.orderId].includes(o.id)))) {
      return closeReq("stage", { id: lead.id, stage: newStage }).then(async (r) => { await onServerChange(r); showToast(newStage === "won" ? `Yopildi: ${r.date.split("-").reverse().join(".")}` : "CRM va buyurtma holati yangilandi"); }).catch((e) => showToast(e.message));
    }
    // Smetadan buyurtmaga aylangan bitimda vazifalar har bir buyurtmaning o'zida — lid uchun alohida tayinlash so'ralmaydi
    const viaOrders = lead.quote?.status === "converted";
    if (!viaOrders && newStage === "design" && !lead.design?.assigneeId) return setTaskAssign({ lead, kind: "design", targetStage: newStage });
    if (!viaOrders && newStage === "printing" && !lead.print?.assigneeId) return setTaskAssign({ lead, kind: "print", targetStage: newStage });
    const next = leads.map((l) => {
      if (l.id !== lead.id) return l;
      const nowIso = new Date().toISOString();
      const upd = { ...l, stage: newStage, stageAt: nowIso, history: [...(l.history || []).slice(-49), { at: nowIso, by: currentUser.name, kind: "stage", from: l.stage, to: newStage, toLabel: LEAD_STAGES.find((s) => s.key === newStage)?.label }] };
      // Yopilish sanasi — arxiv va oylik statistika shu bo'yicha ishlaydi
      if (newStage === "won" || newStage === "lost") upd.closedAt = nowIso;
      else delete upd.closedAt;
      // Pechatga oldindan tayinlangan (navbatdagi) ish qo'lda shu bosqichga o'tkazilsa — faollashtiramiz
      if (newStage === "printing" && l.print?.assigneeId && (!l.print.status || l.print.status === "unassigned")) {
        upd.print = { ...l.print, status: "new", statusAt: new Date().toISOString(), assignedAt: new Date().toISOString() };
      }
      return upd;
    });
    persistLeads(next);
    addLog(`Lid bosqichi o'zgardi: ${lead.customer} -> ${LEAD_STAGES.find((s) => s.key === newStage)?.label}`);
  }
  // Server bajargan amal (smeta → buyurtmalar, umumiy to'lov, holat) — natijani darhol ko'rsatamiz,
  // so'ng serverdagi aniq holatni tortib olamiz (keyingi saqlashlar to'g'ri asosdan hisoblansin)
  async function onServerChange({ lead, orders: changed } = {}) {
    if (lead) setLeads((prev) => (prev.some((l) => l.id === lead.id) ? prev.map((l) => (l.id === lead.id ? lead : l)) : [lead, ...prev]));
    if (changed?.length) {
      setOrders((prev) => {
        const byId = new Map(changed.map((o) => [o.id, o]));
        const known = new Set(prev.map((o) => o.id));
        return [...changed.filter((o) => !known.has(o.id)), ...prev.map((o) => byId.get(o.id) || o)];
      });
    }
    for (const [key, setter] of [["uvix:orders", setOrders], ["uvix:leads", setLeads], ["uvix:audit", setAuditLog]]) {
      const fresh = await storageRefresh(key);
      if (Array.isArray(fresh)) setter(fresh);
    }
  }
  // Pul → bog'lash oynasi rasxodni serverda yozadi — yangi ro'yxat shu yerdan olinadi
  const refreshTransactions = async () => { const fresh = await storageRefresh("uvix:transactions"); if (Array.isArray(fresh)) setTransactions(fresh); };
  function createOrderFromLead(lead) {
    setQuoteSheet({ lead: leads.find((l) => l.id === lead?.id) || lead || null });
  }
  function permanentlyDeleteOrder(order) {
    const next = orders.filter((o) => o.id !== order.id);
    persistOrders(next);
    addLog(`Buyurtma butunlay o'chirildi: ${order.orderNumber}`);
    showToast("Butunlay o'chirildi");
  }
  // opts.fxDiff — 213 (B-15): mijoz biroz kam berdi, farq «Kurs farqi» bo'lib yopiladi (summa kamayadi, kassa — haqiqiy)
  function addPayment(orderId, paymentsArr, opts = {}) {
    const list = Array.isArray(paymentsArr) ? paymentsArr : [paymentsArr];
    const order = orders.find((o) => o.id === orderId);
    const fx = Math.round(Number(opts.fxDiff) || 0);
    const next = orders.map((o) => (o.id === orderId ? { ...o, payments: [...(o.payments || []), ...list], ...(fx > 0 ? { agreementUzs: (Number(o.agreementUzs) || 0) - fx, fxDiff: (Number(o.fxDiff) || 0) - fx, fxDiffAt: todayStr() } : {}) } : o));
    persistOrders(next);
    const total = list.reduce((s, p) => s + p.amount, 0);
    const methods = [...new Set(list.map((p) => paymentTypeLabel(p.paymentType)))].join(" + ");
    addLog(`To'lov qo'shildi: ${order?.orderNumber || ""} — ${money(total)} (${methods})`);
    showToast(list.length > 1 ? "To'lovlar qo'shildi" : "To'lov qo'shildi");
    askMaterial([orderId]);
  }
  function deletePayment(orderId, paymentId) {
    const order = orders.find((o) => o.id === orderId);
    const next = orders.map((o) => (o.id === orderId ? { ...o, payments: (o.payments || []).map((p) => (p.id === paymentId ? { ...p, deletedAt: new Date().toISOString(), deletedBy: currentUser.name } : p)) } : o));
    persistOrders(next);
    addLog(`To'lov chiqindi qutisiga o'tkazildi: ${order?.orderNumber || ""}`);
    showToast("To'lov chiqindi qutisiga o'tkazildi", () => latest.current.restorePayment(orderId, paymentId));
  }
  async function restorePayment(orderId, paymentId) {
    const order = orders.find((o) => o.id === orderId);
    const held = await heldElsewhere((order?.payments || []).filter((p) => p.id === paymentId));
    if (held) return showToast(`Tiklanmadi: shu karta puli endi ${held.orderNumber} da. Avval u yerdan yeching`);
    const next = orders.map((o) => (o.id === orderId ? { ...o, payments: (o.payments || []).map((p) => (p.id === paymentId ? { ...p, deletedAt: null, deletedBy: null } : p)) } : o));
    persistOrders(next);
    addLog(`To'lov tiklandi: ${order?.orderNumber || ""}`);
    showToast("Tiklandi");
  }
  function permanentlyDeletePayment(orderId, paymentId) {
    const order = orders.find((o) => o.id === orderId);
    const next = orders.map((o) => (o.id === orderId ? { ...o, payments: (o.payments || []).filter((p) => p.id !== paymentId), purgedPaymentIds: [...(o.purgedPaymentIds || []), paymentId].slice(-50) } : o));
    persistOrders(next);
    addLog(`To'lov butunlay o'chirildi: ${order?.orderNumber || ""}`);
    showToast("Butunlay o'chirildi");
  }

  // Admin: to'lov summasini to'g'ridan-to'g'ri o'zgartirish (operator — tasdiq so'rovi orqali)
  function editPayment(orderId, paymentId, amount, note) {
    const order = orders.find((o) => o.id === orderId);
    const p = order?.payments?.find((x) => x.id === paymentId);
    if (!order || !p || !amount || amount === p.amount) return;
    const at = new Date().toISOString();
    const next = orders.map((o) => (o.id === orderId ? { ...o, payments: o.payments.map((x) => (x.id === paymentId ? { ...x, amount, prevAmount: x.amount, editedAt: at, editedBy: currentUser.name } : x)) } : o));
    persistOrders(next);
    addLog(`To'lov o'zgartirildi: ${order.orderNumber} — ${money(p.amount)} → ${money(amount)}${note ? ` · «${note}»` : ""}`);
    showToast("To'lov o'zgartirildi");
  }
  editPaymentRef.current = editPayment;

  latest.current = { restoreOrder, restoreTransaction, restorePayment };

  // 173: «Pul» yonidagi raqam — belgilanmagan karta yozuvlari (yashirilgan kartalarsiz). Ekran o'rtasidagi oyna yo'q.
  const [cardOpenN, setCardOpenN] = useState(0);
  const isAdminUser = currentUser?.role === "admin" && !permsCtx.viewAs;
  useEffect(() => {
    if (!isAdminUser) { setCardOpenN(0); return undefined; }
    const load = () => {
      if (document.visibilityState === "hidden") return;
      fetchCardTx().then((d) => {
        const cfg = d?.cards || {};
        setCardOpenN((d?.items || []).filter((t) => !t.personal && !t.txId && !t.orderId && !t.seen && !(t.card && cfg[t.card]?.hidden)).length);
      }).catch(() => {});
    };
    load();
    const id = setInterval(load, 60000);
    const onVis = () => load();
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, [isAdminUser, view]);
  // Sidebar'dagi «Mijozlar» yonidagi raqam — qarzdor mijozlar soni
  const navBadges = useMemo(() => {
    if (!currentUser || isWorkerRole(currentUser.role)) return {};
    const set = new Set();
    for (const o of orders || []) {
      if (o.deletedAt || (currentUser.role !== "admin" && o.createdBy !== currentUser.name)) continue;
      if (orderDebt(o) > 0) set.add(String(o.customer || "").trim().toLowerCase());
    }
    return { customers: set.size, ...(cardOpenN ? { kassa: cardOpenN } : {}) };
  }, [orders, currentUser, cardOpenN]);

  // Telefon pastki menyusi: «Chatlar» ustidagi raqam — oxirgi marta Chatlar ochilgandan keyin kelgan Telegram xabarlari
  const [chatsSeen, setChatsSeen] = useState(0);
  useEffect(() => {
    try { setChatsSeen(Number(localStorage.getItem(`uvix_chats_seen:${currentUser?.id}`)) || 0); } catch { setChatsSeen(0); }
  }, [currentUser?.id]);
  useEffect(() => {
    if (view !== "chats" || !currentUser?.id) return;
    const mark = () => { const t = Date.now(); setChatsSeen(t); try { localStorage.setItem(`uvix_chats_seen:${currentUser.id}`, String(t)); } catch { /* */ } };
    mark();
    return mark;
  }, [view, currentUser?.id]);
  // Telefon: «Bugun» bosh ekrani (to'liq hisobot — so'rov bilan) va QR yorliqdan buyurtmani ochish
  const phoneUi = useIsMobile();
  // Ikki yo'nalish: joriy ish maydoni (UVIXPRINT / UVONYX / admin — ikkalasi)
  const meEmp = currentUser ? employees.find((e) => e.id === currentUser.id) : null;
  const expenseRules = useMemo(() => rulesFrom(settings), [settings]);
  // Yo'nalish rangi va raqam prefiksi (Sozlamalar → Yo'nalishlar) — bolalar chizilishidan oldin qo'llanadi
  useMemo(() => applyLineProfiles(settings?.lineProfiles), [settings?.lineProfiles]);
  // Umumiy xodim oyligini bo'lish uchun bajarilgan ish statistikasi (faqat rahbar)
  const [workStats, setWorkStats] = useState(null);
  const wsAdmin = currentUser?.role === "admin";
  useEffect(() => {
    if (!wsAdmin) return undefined;
    let alive = true;
    const load = () => fetchWorkStats().then((w) => alive && setWorkStats(w)).catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => { alive = false; clearInterval(t); };
  }, [wsAdmin]);
  // «Buyurtmalarni ko'rish: Hammasi» huquqi — ikkala yo'nalish (rahbardek)
  const lineState = useLineState(currentUser && !isWorkerRole(currentUser.role) ? { ...currentUser, line: permsCtx.scope("orders.view") === "all" ? "common" : meEmp ? meEmp.line : currentUser.line } : null);
  const legacyIdx = useMemo(() => legacyLeadIndex(leads), [leads]);
  const stageOfOrder = useCallback((o) => orderStage(o, legacyIdx), [legacyIdx]);
  useEffect(() => {
    if (!currentUser || isWorkerRole(currentUser.role)) return undefined;
    if (dataFor !== currentUser.id) return undefined;
    const open = (id) => { if (id) { setNavFilter({ openId: id, n: Date.now() }); setView("orders"); } };
    open(takePendingOrder());
    const on = (e) => open(e.detail?.id);
    window.addEventListener(ORDER_SCAN_EVT, on);
    return () => window.removeEventListener(ORDER_SCAN_EVT, on);
  }, [currentUser?.id, dataFor]); // eslint-disable-line react-hooks/exhaustive-deps
  const mobileBadges = useMemo(() => {
    const chats = view === "chats" ? 0 : (notif.items || []).filter((n) => n.cat === "chats" && !n.read && Date.parse(n.at) > chatsSeen).length;
    return { ...navBadges, chats };
  }, [navBadges, notif.items, chatsSeen, view]);

  // Ctrl+K oynasi uchun mijozlar ro'yxati — faqat oyna ochiqligida hisoblanadi
  const cmdkCustomers = useMemo(() => {
    if (!cmdkOpen || !currentUser) return [];
    const mine = (orders || []).filter((o) => !o.deletedAt && (currentUser.role === "admin" || o.createdBy === currentUser.name));
    return buildCustomers(mine, leads, customers);
  }, [cmdkOpen, orders, leads, customers, currentUser]);

  if (!ready) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: THEME.surface, fontFamily: "ui-sans-serif, system-ui, sans-serif" }}>
        <style>{`@keyframes uvixPulse { 0%,100% { opacity: 0.55; transform: scale(0.94); } 50% { opacity: 1; transform: scale(1); } }`}</style>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
          <div style={{
            width: 48, height: 48, borderRadius: 14,
            background: THEME.text,
            display: "flex", alignItems: "center", justifyContent: "center",
            animation: "uvixPulse 1.1s ease-in-out infinite",
          }}>
            <span style={{ color: THEME.card, fontWeight: 700, fontSize: 15 }}>UV</span>
          </div>
          <div style={{ color: THEME.muted, fontSize: 13, fontWeight: 500 }}>Yuklanmoqda...</div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <LoginScreen
        employees={employees}
        needsSetup={needsSetup}
        onCreateFirstAdmin={async (name, pin) => {
          const user = await authBootstrap(name, pin);
          setNeedsSetup(false);
          setCurrentUser(user);
        }}
        onAuthenticated={(user) => setCurrentUser(user)}
      />
    );
  }

  if (isWorkerRole(currentUser.role)) {
    const workerLogout = () => { authLogout(); resetAttendance(); clearLockState(); idle.unlock(); setCurrentUser(null); };
    return (
      <PermsContext.Provider value={permsCtx}>
      <ViewAsBanner />
      <div ref={shellRef}>
      <TelegramOnboard user={currentUser} onLogout={workerLogout}>
      <AttendanceGate user={currentUser} onLogout={workerLogout}>
        <Suspense fallback={<div style={{ padding: 24 }}><ViewFallback /></div>}><WorkerApp currentUser={currentUser} onLogout={workerLogout} /></Suspense>
      </AttendanceGate>
      </TelegramOnboard>
      </div>
      {idle.locked && <><style>{LOCK_CSS()}</style><LockScreen user={currentUser} onUnlock={idle.unlock} onLogout={workerLogout} /></>}
      </PermsContext.Provider>
    );
  }

  const isAdmin = currentUser.role === "admin";
  // Bo'yoq ombori — faqat UVIXPRINT
  const visibleNav = lineState.line === "UVONYX" ? navCfg.items.filter((n) => n.key !== "paint") : navCfg.items;
  const goView = (v) => { setNavFilter(null); setView(v); };
  // Menyu A varianti: Rasxod/Operatsiyalar → Kassalar, Davomat → Xodimlar, Kategoriyalar → Sozlamalar (menyuda ota bo'lim yonadi)
  const navView = navCfg.navKey(view);
  const paletteNav = lineState.line === "UVONYX" ? navCfg.allowedItems.filter((n) => n.key !== "paint") : navCfg.allowedItems;
  const logout = () => { authLogout(); resetAttendance(); clearLockState(); idle.unlock(); setCurrentUser(null); };
  const activeTransactions = transactions.filter((t) => !t.deletedAt);
  const activeOrders = orders.filter((o) => !o.deletedAt);
  // Katta menejer — o'z yo'nalishining hammasini ko'radi (server yo'nalish bo'yicha ajratib beradi)
  // Rollar va huquqlar: «O'ziniki» — faqat o'zi kiritganlar; «Yo'nalishi»/«Hammasi» — server ajratib beradi
  const C = permsCtx.can;
  const seesAll = isAdmin || C("orders.view", "line");
  const myTx = isAdmin || C("expense.edit", "line") ? activeTransactions : activeTransactions.filter((t) => t.createdBy === currentUser.name);
  const myOrders = seesAll ? activeOrders : activeOrders.filter((o) => o.createdBy === currentUser.name);
  // Yo'nalish bo'yicha: buyurtmalar, rasxodlar ro'yxati (to'liq) va hisob-kitob uchun (umumiy rasxod — ulushi bilan)
  const scope = scopeByLine(lineState.line, myOrders, myTx, activeOrders, workStats);
  const lOrders = scope.orders;
  const reportScope = isAdmin || C("report.view") ? scopeByLine(lineState.line, activeOrders, activeTransactions, activeOrders, workStats) : null;

  return (
    <PermsContext.Provider value={permsCtx}>
    <ViewAsBanner />
    <TelegramOnboard user={currentUser} onLogout={logout}>
    <AttendanceGate user={currentUser} onLogout={logout}>
    <ApprovalsProvider value={approvalsCtx}>
    <LineContext.Provider value={lineState}>
    <ExpenseRulesContext.Provider value={expenseRules}>
    <WorkStatsContext.Provider value={workStats}>
    {!isAdmin && !permsCtx.viewAs && <GeoTracker user={currentUser} />}
    {idle.locked && <LockScreen user={currentUser} onUnlock={idle.unlock} onLogout={logout} />}
    <div ref={shellRef} style={{ fontFamily: THEME.font, color: THEME.text, minHeight: "100vh" }}>
      <style>{`
        html, body { overflow-x: hidden; max-width: 100vw; overscroll-behavior-x: none; }
        /* clip — gorizontal aylanishni to'sadi, lekin (hidden'dan farqli) tepa panelning "yopishqoq"ligini buzmaydi */
        @supports (overflow-x: clip) { html, body { overflow-x: clip; } }
        * { box-sizing: border-box; }
        .uvix-scroll::-webkit-scrollbar { height: 6px; width: 6px; }
        .uvix-scroll::-webkit-scrollbar-thumb { background: ${THEME.isDark ? "rgba(255,255,255,0.14)" : "#D4D4D8"}; border-radius: 4px; }
        .uvix-scroll::-webkit-scrollbar-thumb:hover { background: ${THEME.isDark ? "rgba(255,255,255,0.25)" : "#A1A1AA"}; }
        body { background: ${THEME.surface}; }
        /* Fon (oboi) — sahifa ortida qotib turadi; ustida yumshoq parda, yozuvlar o'qilsin */
        .uvix-bg { position: fixed; inset: 0; z-index: -1; background-size: cover; background-position: center; pointer-events: none; }
        .uvix-bg::after { content: ""; position: absolute; inset: 0; background: ${glassOn ? `rgba(0,0,0,${Math.min(0.85, (bgState.resolved?.dark ? 0.22 : 0.64) + (bgState.bg.dim || 0))})` : withAlpha(THEME.surface, Math.min(0.85, 0.35 + (bgState.bg.dim || 0)))}; }
        @media ${BG_OFF_QUERY} { .uvix-bg:not(.uvix-bg-season) { display: none; } }
        /* 153: telefonda muzli shisha — yengilroq xiralashtirish, suzuvchi shisha pastki menyu */
        @media (max-width: 860px) {
          .uvix-glass .uvix-card, .uvix-glass .uvix-order-panel { -webkit-backdrop-filter: blur(10px) saturate(1.2) !important; backdrop-filter: blur(10px) saturate(1.2) !important; border-radius: 18px !important; }
          .uvix-glass-on .uvix-bottomnav { left: 12px !important; right: 12px !important; bottom: calc(10px + env(safe-area-inset-bottom, 0px)) !important; padding: 6px 4px !important; border-radius: 24px; background: rgba(20,28,38,0.58) !important; -webkit-backdrop-filter: blur(16px) saturate(1.3) !important; backdrop-filter: blur(16px) saturate(1.3) !important; border: 1px solid rgba(255,255,255,0.12) !important; box-shadow: inset 0 1px 0 rgba(255,255,255,0.1), 0 14px 36px rgba(0,0,0,0.35); }
          .uvix-glass-on .uvix-tab[aria-current=page] { color: ${THEME.violet} !important; }
          .uvix-glass .uvix-main-pad { padding-bottom: calc(110px + env(safe-area-inset-bottom, 0px)) !important; }
          .uvix-glass .uvix-iconbtn, .uvix-glass .uvix-topbar button:not(.uvix-hplus) { background: rgba(255,255,255,0.08) !important; border-color: rgba(255,255,255,0.12) !important; }
          .uvix-glass .uvix-m-filters { background: rgba(16,22,30,0.55) !important; -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); }
        }
        /* Shisha rejimi (Bitrix24 kabi): panellar shaffof, fon ko'rinadi, matn oq */
        .uvix-glass .uvix-glass-side { background: rgba(14,14,16,0.42) !important; -webkit-backdrop-filter: blur(22px) saturate(1.3); backdrop-filter: blur(22px) saturate(1.3); border-color: rgba(255,255,255,0.08) !important; }
        .uvix-glass .uvix-card, .uvix-glass .uvix-order-panel { background: rgba(20,20,23,0.5) !important; border-color: rgba(255,255,255,0.09) !important; -webkit-backdrop-filter: blur(16px) saturate(1.2); backdrop-filter: blur(16px) saturate(1.2); }
        .uvix-glass .uvix-lead-card { background: rgba(20,20,23,0.62) !important; border-color: rgba(255,255,255,0.09) !important; }
        .uvix-glass thead tr { background: rgba(255,255,255,0.04) !important; }
        .uvix-glass .uvix-row:hover { background-color: rgba(255,255,255,0.05) !important; }
        .uvix-glass .uvix-topbar h1, .uvix-glass .uvix-topbar { text-shadow: 0 1px 2px rgba(0,0,0,0.25); }
        /* 143: tirik qatlam — sichqoncha nuri, shisha yaltirog'i, kartochkalar ohista paydo bo'ladi */
        @media (hover: hover) and (pointer: fine) {
          .uvix-card { background-image: radial-gradient(380px circle at var(--mx, -400px) var(--my, -400px), ${withAlpha(THEME.isDark ? "#FFFFFF" : THEME.violet, THEME.isDark ? 0.055 : 0.04)}, transparent 60%) !important; }
        }
        .uvix-glass .uvix-card, .uvix-glass .uvix-order-panel { box-shadow: inset 0 1px 0 rgba(255,255,255,0.07), 0 18px 44px rgba(0,0,0,0.28) !important; }
        /* 143c: yon panel — suzuvchi yumaloq shisha, faol bo'lim oqish pill; kartochkalar kattaroq yumaloq */
        @media (min-width: 900px) {
          .uvix-glass .uvix-sidebar.uvix-glass-side { margin: 16px 0 16px 16px; height: auto !important; max-height: calc(100vh - 32px); align-self: flex-start; top: 16px !important; border-radius: 22px; border: 1px solid rgba(255,255,255,0.12) !important; box-shadow: inset 0 1px 0 rgba(255,255,255,0.1), 0 24px 60px rgba(0,0,0,0.3) !important; }
        }
        .uvix-glass .uvix-nav-item { border-radius: 12px !important; }
        /* 156: glisse «suyuq shisha» — o'z qatlami bor elementlarda bizning xiralashtirish o'chadi */
        .uvix-glass .uvix-lg, .uvix-glass-on .uvix-lg { background: transparent !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; border-color: transparent !important; isolation: isolate; }
        .uvix-glass .uvix-card.uvix-lg { position: relative; }
        .uvix-lgseg .lg-tab { white-space: nowrap; }
        [data-testid=dash-period-lg] .lg-segmented { --lg-tab-width: 104px; }
        .uvix-ph-seg .lg-segmented { --lg-tab-width: calc((min(100vw, 560px) - 40px) / 2); }
        .uvix-lg-layer { position: absolute !important; inset: 0; border-radius: inherit; z-index: -1; pointer-events: none; }
        /* 143c: kalta yon panel — guruh sarlavhalari, belgilar va bo'sh joy yo'q, balandligi ro'yxatga teng */
        @media (min-width: 900px) {
          /* 158: belgilar va guruh sarlavhalari qaytdi (ingichka chiziq bilan ajratilgan), yig'iladigan panel */
          .uvix-glass .uvix-sidebar .uvix-nav-spacer { display: none !important; }
          .uvix-head-edit { display: flex; flex-shrink: 0; }
          .uvix-head-edit .uvix-editnav { width: 28px !important; height: 28px !important; border-radius: 9px !important; color: rgba(234,242,250,0.7) !important; border: 1px solid rgba(255,255,255,0.14) !important; }
          .uvix-head-edit .uvix-editnav:hover { background: rgba(255,255,255,0.1) !important; color: #F2F6FA !important; }
          .uvix-glass .uvix-sidebar .uvix-nav-item { height: 35px !important; font-size: 14px !important; gap: 12px !important; overflow: hidden; }
          .uvix-glass .uvix-sidebar .uvix-nav-ic { width: 17px; height: 17px; }
          .uvix-glass .uvix-sidebar .uvix-nav-group { text-transform: uppercase; letter-spacing: .06em; font-size: 10.5px !important; font-weight: 600 !important; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
          .uvix-glass .uvix-sidebar .uvix-nav-group-sep { border-top: 1px solid rgba(255,255,255,0.09); margin-top: 6px; padding-top: 10px !important; }
          .uvix-glass .uvix-sidebar { overflow: hidden; }
          .uvix-glass .uvix-sidebar .uvix-scroll { scrollbar-width: none; overflow-x: hidden !important; }
          .uvix-glass .uvix-sidebar .uvix-scroll::-webkit-scrollbar { display: none; }
          .uvix-side-toggle { width: 28px; height: 28px; flex-shrink: 0; border-radius: 9px; border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.9); color: #10202E; display: grid; place-items: center; cursor: pointer; padding: 0; transition: transform .3s; }
          .uvix-side-toggle:hover { background: #fff; }
          .uvix-side-mini .uvix-side-toggle { transform: rotate(180deg); }
          .uvix-side-mini .uvix-side-head { flex-direction: column; gap: 10px !important; padding: 0 0 14px !important; }
          .uvix-side-mini .uvix-side-brand, .uvix-side-mini .uvix-nav-lb, .uvix-side-mini .uvix-nav-badge, .uvix-side-mini .uvix-side-user { display: none !important; }
          .uvix-side-mini .uvix-nav-item { padding: 0 !important; justify-content: center; }
          .uvix-side-mini .uvix-nav-group { padding: 12px 0 4px !important; text-align: center; }
          .uvix-side-mini .uvix-side-foot { flex-direction: column; padding: 12px 0 2px !important; }
          .uvix-side-tip { position: fixed; z-index: 1000; transform: translateY(-50%); background: rgba(240,246,252,0.96); color: #10202E; font-size: 13px; font-weight: 500; padding: 7px 11px; border-radius: 9px; white-space: nowrap; pointer-events: none; box-shadow: 0 8px 24px rgba(0,0,0,0.3); }
        }
        .uvix-glass .uvix-nav-active { background: rgba(255,255,255,0.14) !important; color: #F2F6FA !important; box-shadow: none !important; }
        .uvix-glass .uvix-nav-active::before { display: none !important; }
        .uvix-swseg { position: relative; display: flex; height: 40px; padding: 3px; border-radius: 20px; background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.12); touch-action: none; -webkit-user-select: none; user-select: none; }
        .uvix-swseg > button { flex: 1; min-width: 0; border: 0; background: none; color: rgba(234,242,250,0.66); font: 500 13px/1 inherit; font-family: inherit; position: relative; z-index: 1; cursor: pointer; white-space: nowrap; transition: color .18s; -webkit-tap-highlight-color: transparent; }
        .uvix-swseg > button.on { color: #10202E; font-weight: 600; }
        .uvix-swthumb { position: absolute; top: 3px; bottom: 3px; left: 3px; border-radius: 17px; background: rgba(207,234,255,0.94); box-shadow: 0 4px 14px rgba(0,0,0,0.25), inset 0 1px 0 rgba(255,255,255,0.6); will-change: transform; pointer-events: none; }
        .uvix-swseg-inline { height: 38px; }
        .uvix-swseg-inline > button { font-size: 13px; }
        .uvix-swpager { -webkit-user-select: none; user-select: none; }
        @media (max-width: 899px) { .uvix-side-toggle { display: none !important; } }
        .uvix-nav-pill, .uvix-tab-pill { position: absolute; left: 0; top: 0; pointer-events: none; z-index: 0; will-change: transform, width, height; transform-origin: center; }
        .uvix-nav-pill { border-radius: 10px; background: rgba(255,255,255,0.14); box-shadow: inset 0 1px 0 rgba(255,255,255,0.12); }
        .uvix-nav-pill::before { content: ""; position: absolute; left: 0; top: 9px; bottom: 9px; width: 3px; border-radius: 0 3px 3px 0; background: #8FD0FF; box-shadow: 0 0 10px #8FD0FF; }
        .uvix-tab-pill { border-radius: 18px; background: rgba(255,255,255,0.12); box-shadow: inset 0 1px 0 rgba(255,255,255,0.1); }
        .uvix-has-pill > .uvix-nav-item, .uvix-has-pill > .uvix-tab { position: relative; z-index: 1; }
        .uvix-glass .uvix-has-pill > .uvix-nav-active { background: transparent !important; }
        .uvix-glass .uvix-card, .uvix-glass .uvix-order-panel { border-radius: 20px !important; }
        .uvix-glass .uvix-search-trigger { border-radius: 12px !important; background: rgba(255,255,255,0.06) !important; }
        .uvix-dash-card, .uvix-live-toast { animation: uvixRise .45s cubic-bezier(.2,.8,.2,1) backwards; }
        @keyframes uvixRise { from { opacity: 0; transform: translateY(8px); } }
        @media (prefers-reduced-motion: reduce) { .uvix-dash-card, .uvix-live-toast { animation: none; } }
        @media (prefers-reduced-transparency: reduce) { .uvix-glass .uvix-card, .uvix-glass .uvix-glass-side, .uvix-glass .uvix-order-panel { -webkit-backdrop-filter: none; backdrop-filter: none; background: ${THEME.card} !important; } }
        button { font-family: inherit; }
        input, select, textarea { font-family: inherit; transition: border-color 0.15s ease, box-shadow 0.15s ease; }
        input:focus, select:focus, textarea:focus { outline: none; border-color: ${THEME.violet} !important; box-shadow: 0 0 0 3px ${withAlpha(THEME.violet, 0.16)}; }
        :focus-visible { outline: 2px solid ${withAlpha(THEME.violet, 0.55)}; outline-offset: 1px; }
        ${THEME.contrast ? `/* Yuqori kontrast: aniq fokus va chegaralar */
        :focus-visible { outline: 3px solid ${THEME.violet}; outline-offset: 2px; }
        .uvix-card { box-shadow: none !important; }
        .uvix-table th, .uvix-table td { border-color: ${THEME.border} !important; }` : ""}
        body, input, select, textarea, button { -webkit-font-smoothing: antialiased; }
        .uvix-num, td, th { font-variant-numeric: tabular-nums; }
        button { transition: transform 0.12s ease, box-shadow 0.15s ease, opacity 0.15s ease, background-color 0.15s ease, border-color 0.15s ease; }
        button:active:not(:disabled) { transform: scale(0.985); }
        .uvix-card { transition: box-shadow 0.2s ease, transform 0.2s ease, border-color 0.2s ease; }
        .uvix-card:hover { border-color: ${THEME.border2}; }
        .uvix-metric:hover { border-color: ${THEME.border2}; box-shadow: ${THEME.shadowSm}; }
        .uvix-row { transition: background-color 0.12s ease; }
        .uvix-row:hover { background-color: ${THEME.hover}; }
        .uvix-iconbtn { transition: background-color 0.15s ease, transform 0.15s ease; }
        .uvix-iconbtn:hover { background-color: ${THEME.hover}; }
        .uvix-nav-item { transition: background-color 0.15s ease, color 0.15s ease; }
        .uvix-nav-item:hover:not(.uvix-nav-active) { background: ${THEME.navHover}; color: ${THEME.navActiveText}; }
        .uvix-btn-primary:hover:not(:disabled) { background: ${THEME.violetDark} !important; }
        .uvix-btn-ghost:hover:not(:disabled) { background: ${THEME.hover}; border-color: ${THEME.border2} !important; }
        .uvix-btn-danger:hover:not(:disabled) { background: ${withAlpha(THEME.rose, 0.16)}; }
        .uvix-modal-backdrop { animation: uvixFadeIn 0.15s ease; }
        .uvix-modal-panel { animation: uvixScaleIn 0.18s cubic-bezier(0.16,1,0.3,1); }
        .uvix-modal-shake { animation: uvixShake 0.35s ease !important; }
        @keyframes uvixShake { 10%, 90% { transform: translateX(-1px); } 20%, 80% { transform: translateX(2px); } 30%, 50%, 70% { transform: translateX(-4px); } 40%, 60% { transform: translateX(4px); } }
        @keyframes uvixFadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes uvixScaleIn { from { opacity: 0; transform: scale(0.96) translateY(6px); } to { opacity: 1; transform: scale(1) translateY(0); } }
        @keyframes uvixSlideUp { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
        .uvix-toast { animation: uvixSlideUp 0.22s cubic-bezier(0.16,1,0.3,1); }
        .uvix-toast { overflow: hidden; }
        .uvix-toast-bar { position: absolute; left: 0; bottom: 0; height: 2px; width: 100%; background: rgba(255,255,255,0.35); transform-origin: left; animation: uvixToastBar 6s linear forwards; }
        @keyframes uvixToastBar { from { transform: scaleX(1); } to { transform: scaleX(0); } }
        @media (max-width: 860px) { .uvix-toast { left: 16px; right: 16px !important; bottom: calc(88px + env(safe-area-inset-bottom, 0px)) !important; justify-content: space-between; } }
        .uvix-view-enter { animation: uvixFadeIn 0.22s ease; }
        .uvix-skeleton { background: linear-gradient(90deg, ${THEME.chip} 25%, ${THEME.hover} 37%, ${THEME.chip} 63%); background-size: 400% 100%; animation: uvixShimmer 1.4s ease infinite; border-radius: 6px; }
        @keyframes uvixShimmer { 0% { background-position: 100% 50%; } 100% { background-position: 0 50%; } }
        .uvix-chip { transition: all 0.15s ease; }
        .uvix-chip:hover { border-color: ${THEME.violet} !important; }
        .uvix-login-item { transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.15s ease; }
        .uvix-login-item:hover { background: rgba(255,255,255,0.09) !important; border-color: rgba(255,255,255,0.22) !important; transform: translateY(-1px); }
        .uvix-dash-card { border-radius: ${THEME.radius + 2}px !important; box-shadow: none !important; }
        @media print {
          .no-print { display: none !important; }
          .print-area { display: block !important; }
        }
        .print-area { display: none; }

        /* Zichlik (density) — Card va jadval qatorlarining ichki bo'shlig'iga ta'sir qiladi */
        .uvix-density-compact .uvix-card { padding: 12px !important; }
        .uvix-density-compact td, .uvix-density-compact th { padding: 8px 11px !important; }
        .uvix-density-spacious .uvix-card { padding: 24px !important; }
        .uvix-density-spacious td, .uvix-density-spacious th { padding: 17px 20px !important; }

        /* ---- Mobil (telefon) moslashuvi ---- */
        .uvix-hamburger { display: none; }
        @media (max-width: 860px) {
          .uvix-hamburger { display: flex !important; }
          .uvix-sidebar {
            position: fixed !important;
            top: 0;
            left: 0;
            height: 100vh;
            z-index: 200;
            transform: translateX(-100%);
            transition: transform 0.25s ease;
            box-shadow: ${THEME.shadowLg};
          }
          .uvix-sidebar-open { transform: translateX(0) !important; }
          .uvix-sidebar-backdrop {
            position: fixed;
            inset: 0;
            background: rgba(9,9,11,0.4);
            z-index: 190;
          }
        }
        @media (max-width: 900px) { .uvix-hero-grid { grid-template-columns: 1fr !important; gap: 18px !important; } }
        @media (max-width: 720px) {
          /* «clip» — gorizontal siljishni to'sadi, lekin aylantirish konteyneri yaratmaydi: telefonda yopishqoq filtrlar ishlaydi */
          @supports (overflow: clip) { .uvix-shell { overflow-x: clip !important; } }
          .uvix-hide-mobile { display: none !important; }
          .uvix-hero { padding: 16px !important; }
          .uvix-topbar { padding: 10px 16px 0 !important; align-items: flex-end !important; }
          .uvix-main-pad { padding-left: 16px !important; padding-right: 16px !important; }
          /* iOS uslubidagi katta sarlavha (eskiz 61–67) */
          .uvix-topbar > div:first-child { min-width: 0; flex: 1; }
          .uvix-topbar h1 { font-size: 27px !important; font-weight: 700 !important; letter-spacing: -0.6px !important; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; order: 3; }
          .uvix-ttl { display: flex; flex-direction: column; align-items: flex-start; }
          .uvix-ttl-date { display: none; }
          .uvix-ttl-sub { order: 2; margin-bottom: 2px; }
          .uvix-ttl-sub [data-testid=line-chip] { height: 26px !important; padding: 0 9px !important; font-size: 11.5px !important; }
        }
        .uvix-ios-back { display: none; }
        @media (max-width: 860px) {
          .uvix-ios-back { display: flex; align-items: center; border: 0; background: none; padding: 0 0 2px; margin-left: -7px; font-family: inherit; font-size: 16px; font-weight: 500; cursor: pointer; order: 1; -webkit-tap-highlight-color: transparent; }
          .uvix-desk-back { display: none !important; }
          .uvix-desk-only { display: none !important; }
        }
        /* Jadval + o'ng panel (Buyurtmalar va boshqalar) */
        .uvix-split { display: block; }
        .uvix-split-open { display: grid; grid-template-columns: minmax(0, 1fr) 400px; gap: 14px; align-items: start; }
        .uvix-split-open > .uvix-order-panel, .uvix-split-open > .uvix-side-panel { position: sticky; top: 12px; max-height: calc(100vh - 24px); }
        .uvix-split-backdrop { display: none; }
        @media (max-width: 1180px) {
          .uvix-split-open { display: block; }
          .uvix-split-open > .uvix-order-panel, .uvix-split-open > .uvix-side-panel { position: fixed; top: 0; right: 0; bottom: 0; width: min(420px, 100vw); max-height: none; z-index: 210; border-radius: 0 !important; box-shadow: ${THEME.shadowLg}; animation: uvixPanelIn .2s cubic-bezier(.16,1,.3,1); }
          .uvix-split-backdrop { display: block; position: fixed; inset: 0; z-index: 205; background: rgba(9,9,11,0.25); }
        }
        @keyframes uvixPanelIn { from { transform: translateX(24px); opacity: 0; } to { transform: none; opacity: 1; } }
        .uvix-table tbody tr.uvix-row-selected:hover { background: ${THEME.navActiveBg} !important; }
        @media (hover: hover) {
          .uvix-row-actions { opacity: 0; transition: opacity .12s ease; }
          tr:hover .uvix-row-actions, tr:focus-within .uvix-row-actions, tr.uvix-row-selected .uvix-row-actions { opacity: 1; }
        }
        /* Barcha jadvallar sarlavhasi bir xil: kichik harf, sokin rang */
        .uvix-shell th { text-transform: none !important; letter-spacing: 0 !important; font-size: 12.5px !important; font-weight: 500 !important; color: ${THEME.muted} !important; }
        .uvix-shell thead tr { background: ${THEME.isDark ? THEME.hover : "#FAFAFA"}; }
        .uvix-mobile-only { display: none; }
        @media (max-width: 860px) { .uvix-mobile-only { display: inline-flex; } }
        .uvix-search-trigger:hover { border-color: ${THEME.border2} !important; color: ${THEME.muted} !important; }
        .uvix-noscrollbar { scrollbar-width: none; } .uvix-noscrollbar::-webkit-scrollbar { display: none; }
        .uvix-fchip:hover { border-color: ${THEME.mutedDark} !important; }
        /* Dashboard'ning 12-ustunli grid'i tor ekranlarda 2 ustun, keyin 1 ustunga siqiladi */
        @media (max-width: 680px) {
          .uvix-dash-grid { grid-template-columns: repeat(2, 1fr) !important; }
          .uvix-dash-grid > div { grid-column: span 2 !important; }
        }
        /* Yangi Dashboard: planshetda bloklar 2 tadan, asosiy raqamlar 2×2 */
        @media (max-width: 1180px) and (min-width: 681px) {
          .uvix-dash-grid > div[data-size="md"]:not(:has(.uvix-metric)), .uvix-dash-grid > div[data-size="ml"], .uvix-dash-grid > div[data-size="xl"] { grid-column: span 6 !important; }
        }
        @media (max-width: 900px) { .uvix-kpi-row { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; } }
        /* telefonda kichik/o'rta ko'rsatkichlar 2 tadan yonma-yon (raqam ixchamroq) */
        @media (max-width: 680px) {
          .uvix-dash-grid { gap: 10px !important; }
          .uvix-dash-grid > div[data-size="sm"]:has(.uvix-metric), .uvix-dash-grid > div[data-size="md"]:has(.uvix-metric) { grid-column: span 1 !important; }
          .uvix-dash-grid > div[data-size="sm"] .uvix-metric, .uvix-dash-grid > div[data-size="md"] .uvix-metric { padding: 12px !important; gap: 8px !important; }
          .uvix-dash-grid > div[data-size="sm"] .uvix-metric > div:nth-child(2) span, .uvix-dash-grid > div[data-size="md"] .uvix-metric > div:nth-child(2) span { font-size: 16px !important; letter-spacing: -0.2px !important; }
          .uvix-hero-bal { grid-template-columns: 1fr !important; gap: 8px !important; }
          .uvix-hero-bal > div { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }
          .uvix-hero-bal > div > div:last-child { margin-top: 0 !important; font-size: 15px !important; }
        }
        @media (max-width: 340px) {
          .uvix-dash-grid > div[data-size] { grid-column: span 2 !important; }
        }
        /* Forma ichidagi 2-ustunli grid'lar (Field'lar) tor ekranda 1 ustunga tushadi */
        @media (max-width: 560px) {
          [style*="grid-template-columns: 1fr 1fr"] { grid-template-columns: 1fr !important; }
          [style*="grid-template-columns: 1.2fr 0.8fr 0.8fr auto"] { grid-template-columns: 1fr !important; }
        }
        /* Pastki menyu — oxirida turishi shart, hamburger qoidasini bekor qiladi */
        ${navCss()}
        ${ncenterCss()}
        ${BOTTOM_NAV_CSS()}
        ${MORE_SHEET_CSS()}
        ${VOICE_CSS()}
        ${FEEDBACK_CSS()}
        ${APPROVALS_CSS()}
        ${LOCK_CSS()}
      `}</style>
      {bgOn && <div className={`uvix-bg no-print${season ? " uvix-bg-season" : ""}`} aria-hidden="true" data-testid="app-bg" data-phase={bgState.resolved.phase || ""} data-season={season || ""} style={{ backgroundImage: `url("${bgState.resolved.url}")` }} />}
      <SeasonFx season={season} enabled={!!season && bgState.bg.anim !== false} />
      <div className={`uvix-shell uvix-layout-${navCfg.layout} uvix-density-${appearance.density || "comfortable"}${bgOn ? " uvix-has-bg" : ""}${glassOn ? " uvix-glass" : ""}`} style={{ display: "flex", minHeight: "100vh", background: bgOn ? "transparent" : THEME.surface, maxWidth: "100vw", overflowX: navCfg.layout === "top" ? "visible" : "hidden" }}>
        <Sidebar nav={visibleNav} navCfg={navCfg} view={navView} setView={goView} user={currentUser} onLogout={logout} sidebarStyle={appearance.sidebarStyle} isOpen={sidebarOpen} onClose={() => { setSidebarOpen(false); navCfg.setEditing(false); }} badges={navBadges}
          top={<><LineSelector /><SearchTrigger onClick={() => { setSidebarOpen(false); openCmdk(); }} /><QrScanButton full onClick={() => setSidebarOpen(false)} /></>} />
        {navCfg.layout === "rail" && <RailNav nav={navCfg} view={navView} setView={goView} user={currentUser} onLogout={logout} onSearch={openCmdk} />}
        {navCfg.layout === "top" && <TopNav nav={navCfg} view={navView} setView={goView} user={currentUser} onLogout={logout} onSearch={openCmdk} />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <LineStrip />
          <Topbar user={currentUser} view={navView} onBack={canGoBack ? goBack : null} onLogout={logout} onMenuClick={() => setSidebarOpen(true)}
            phoneBack={canGoBack && cameFrom ? { label: cameFrom === "dashboard" ? "Dashboard" : NAV_SHORT[cameFrom] || NAV.find((n) => n.key === cameFrom)?.label || "Orqaga", onClick: goBack } : navView === "dashboard" || navCfg.mobileBar.includes(view) || navCfg.mobileBar.includes(navView) ? null : { label: "Yana", onClick: openMore }}
            sub={<span className="uvix-mobile-only"><LineChip /></span>}
            right={<>{navCfg.layout !== "side" && <span className="uvix-desk-only"><LineChip /></span>}<span className="uvix-mobile-only"><SearchTrigger compact onClick={openCmdk} /></span><NotificationBell n={notif} onNavigate={goView} onOpenSettings={openNotifySettings} />{!permsCtx.viewAs && <CheckInButton compact={typeof window !== "undefined" && window.innerWidth < 600} />}
              {isAdmin && !permsCtx.viewAs && <FeedbackButton viewLabel={view === "settings" ? "Sozlamalar" : NAV.find((n) => n.key === view)?.label || view} onOpenList={() => { setView("settings"); openSettingsSection("takliflar"); }} />}
              {!permsCtx.viewAs && <VoiceHeaderButton />}
              <HeaderPlus canExpense={navCfg.can("expense")} canLead={visibleNav.some((n) => n.key === "crm")} canFeedback={isAdmin && !permsCtx.viewAs} onPick={(k) => {
                if (k === "feedback") return window.dispatchEvent(new Event("uvix:feedback-open"));
                if (k === "pay") return navigateWithFilter("orders", { onlyDebt: true, n: Date.now() });
                if (k === "scan") return openScanner("order");
                if (k === "order") return setQuoteSheet({});
                setNavFilter(null); setView(k === "lead" ? "crm" : "expense"); setQuickAdd({ kind: k, n: Date.now() });
              }} /></>} />
          {isAdmin && <StorageWarning onOpenSettings={view === "settings" ? null : () => setView("settings")} />}
          <div key={navView} className="uvix-view-enter uvix-main-pad" style={{ padding: "20px 28px 40px" }}>
            <ErrorBoundary inline onHome={() => goView("dashboard")}>
            <CrashProbe view={view} />
            <Suspense fallback={<ViewFallback />}>
            {(isAdmin || C("approve.limit")) && (view === "dashboard" || view === "orders") && <ApprovalsCard approvals={approvalsCtx} onDecide={approvalsCtx.decide} showToast={showToast} />}
            {view === "dashboard" && <Dashboard phone={phoneUi} attention={phoneUi ? (
              <TodayView mode="attention" user={currentUser} orders={lOrders} employees={employees} stageOf={stageOfOrder} canSendMsg={isAdmin || permsCtx?.can?.("invoice")}
                chatsEnabled={visibleNav.some((n) => n.key === "chats")}
                onOpenChat={(id) => { if (id) setOpenChatId(id); goView("chats"); }}
                onOpenOrder={(o) => navigateWithFilter("orders", { openId: o.id, n: Date.now() })}
                onNavigate={(v, f) => navigateWithFilter(v, { ...f, n: Date.now() })} />
            ) : null} orders={lOrders} expenses={scope.txStats} kassaOrders={activeOrders} kassaTx={activeTransactions} isAdmin={isAdmin} perm={meEmp?.perm} onMarkBigSeen={markBigSeen} allExpenses={scope.txList} onNavigate={navigateWithFilter} settings={settings} onSaveSettings={persistSettings} employees={employees} leads={leads} stageOf={stageOfOrder} categories={categories} onOpenOrder={(o) => navigateWithFilter("orders", { openId: o.id })} />}
            {view === "orders" && (
              <OrdersView
                onNewOrder={(p) => setQuoteSheet(p?.lead ? { lead: leads.find((l) => l.id === p.lead.id) || p.lead } : p?.customer ? { prefill: { customer: p.customer } } : {})}
                onEditOrder={(o) => setQuoteSheet({ order: o })}
                onOpenLead={(id) => { setNavLead({ id, n: Date.now() }); setView("crm"); }}
                orders={lOrders}
                onNotDup={markNotDup} onTrashOrder={deleteOrder}
                allOrders={orders}
                transactions={scope.txList}
                currentUser={currentUser}
                isAdmin={isAdmin}
                categories={categories}
                employees={employees}
                settings={settings}
                initialFilter={navFilter}
                onAddSubcategory={addSubcategory}
                onSaveOrder={saveOrder}
                onImportOrders={addOrdersBulk}
                onDeleteOrder={deleteOrder}
                onAddPayment={addPayment}
                onDeletePayment={deletePayment}
                onUploadPhotos={uploadPhotos}
                onDeletePhoto={deletePhoto}
                leads={leads}
                customerProfiles={customers}
                onOpenChat={(lead) => { setOpenChatId(lead.telegramChatId); setView("chats"); }}
                onServerChange={onServerChange}
                showToast={showToast}
              />
            )}
            {view === "crm" && (
              <CRMView
                quickAddNonce={quickAdd?.kind === "lead" ? quickAdd.n : 0}
                quickAddPrefill={quickAdd?.kind === "lead" ? quickAdd.prefill : null}
                onQuickAddHandled={() => setQuickAdd(null)}
                onOpenChat={(lead) => { setOpenChatId(lead.telegramChatId); setView("chats"); }}
                onAssignTask={(lead, kind) => setTaskAssign({ lead, kind })}
                leads={leads}
                orders={orders}
                employees={employees}
                currentUser={currentUser}
                isAdmin={isAdmin}
                onSaveLead={saveLead}
                onDeleteLead={deleteLead}
                onMoveLead={moveLead}
                onServerChange={onServerChange} showToast={showToast} openLead={navLead}
                onSetPriority={setLeadPriority}
                onCreateOrderFromLead={createOrderFromLead}
                onOpenOrder={(o) => navigateWithFilter("orders", { openId: o.id, n: Date.now() })}
                onFetchTelegramMessages={fetchTelegramMessages}
                onSendTelegramMessage={sendTelegramUserMessage}
              />
            )}
            {view === "chats" && (
              <ChatsView
                leads={leads}
                onFetchChats={fetchTelegramChats}
                onSendMessage={sendTelegramUserMessage}
                onMarkRead={markTelegramChatRead}
                onMoveLead={moveLead}
                onLeadLinked={(lead) => { setLeads((prev) => (prev.some((l) => l.id === lead.id) ? prev.map((l) => (l.id === lead.id ? lead : l)) : [lead, ...prev])); addLog(`Telegram chati mijozga bog'landi: ${lead.customer}`); }}
                onLeadCreated={(lead) => {
                  setLeads((prev) => (prev.some((l) => l.id === lead.id) ? prev : [lead, ...prev]));
                  addLog(`Telegram suhbati CRM'ga qo'shildi: ${lead.customer}`);
                }}
                initialChatId={openChatId}
                onInitialChatHandled={() => setOpenChatId(null)}
                isAdmin={isAdmin}
                onOpenSettings={() => { setNavFilter(null); setView("settings"); }}
                currentUser={currentUser}
                employees={employees}
                orders={myOrders}
                allOrders={orders}
                transactions={myTx}
                customerProfiles={customers}
                onCreateOrderFromLead={createOrderFromLead}
                onAssignTask={(lead, kind, attachment) => setTaskAssign({ lead, kind, attachment })}
                onServerChange={onServerChange}
                onAddPayment={addPayment}
                onDeletePayment={deletePayment}
              />
            )}
            {navView === "kassa" && (isAdmin || C("kassa.view")) ? (
              <KassaView onOpenOrder={(o) => navigateWithFilter("orders", { openId: o.id, n: Date.now() })} orders={activeOrders} transactions={activeTransactions} isAdmin={isAdmin} canCash={C("kassa.view")} currentUser={currentUser} showToast={showToast}
                section={view} onSection={goView}
                onQuickExpense={(prefill) => setQuickAdd({ kind: "expense", n: Date.now(), prefill })}
                categories={categories} employees={employees} settings={settings} onSaveTx={saveTransaction} onUpdateTxs={updateTransactions} onLinkCard={linkCardToOrder}
                onConfirmPayments={confirmPayments} onOrdersFromServer={ordersFromServer} onTxRefresh={refreshTransactions} onPayme={navCfg.can("payme") ? () => setView("payme") : null} onAddPayment={addPayment} onAddSubcategory={addSubcategory} onDeletePayment={deletePayment} onDeleteTxIds={deleteTransactionIds} leads={leads} customerProfiles={customers} onServerChange={onServerChange}
                cardView={isAdmin ? (card, onData, extra = {}) => (
                  <CardView key={card} fixedCard={card} embedded onData={onData} onBindChat={extra.onBindChat || null} rowApi={extra.rowApi || null} currentUser={currentUser} settings={settings} orders={activeOrders} categories={categories} employees={employees} action={cardAction} onNewOrder={(t) => setQuoteSheet({ payment: { amount: Math.round(t.amount), paymentType: "karta", locked: true }, cardTx: t })}
                    onAddCategory={addCategory} onAddSubcategory={addSubcategory} onSaveTx={saveTransaction} onAddPayment={addPayment}
                    transactions={activeTransactions} onDeleteTxIds={deleteTransactionIds} onDeletePayment={deletePayment} />
                ) : null}
                opsView={navCfg.can("operations") ? (
                  <OperationsView
                    orders={lOrders}
                    transactions={scope.txStats}
                    isAdmin={isAdmin}
                    onDeletePayment={deletePayment}
                    onDeleteExpense={deleteTransaction}
                    currentUser={currentUser}
                    categories={categories}
                    initialFilter={navFilter}
                  />
                ) : null}
              />
            ) : null}
            {navView === "kassa" && (isAdmin || C("kassa.view")) && quickAdd?.kind === "expense" && (
              <Suspense fallback={null}>
                <TransactionFormLazy preset={quickAdd.prefill || undefined} currentUser={currentUser} categories={categories} orders={myOrders} employees={employees} allowSplit
                  onAddCategory={addCategory} onAddSubcategory={addSubcategory} onClose={() => setQuickAdd(null)}
                  onSave={(tx) => { saveTransaction(tx, false); setQuickAdd(null); }} />
              </Suspense>
            )}
            {navView === "kassa" && (isAdmin || C("kassa.view")) ? null : <>
              {view === "expense" && (
                <ExpenseView
                  quickAddNonce={quickAdd?.kind === "expense" ? quickAdd.n : 0}
                  quickAddPrefill={quickAdd?.kind === "expense" ? quickAdd.prefill : null}
                  onQuickAddHandled={() => setQuickAdd(null)}
                  transactions={scope.txList}
                  orders={myOrders}
                  employees={employees}
                  currentUser={currentUser}
                  categories={categories}
                  onAddCategory={addCategory}
                  onAddSubcategory={addSubcategory}
                  onSave={saveTransaction}
                  onDelete={deleteTransaction}
                />
              )}
              {view === "operations" && (
                <OperationsView
                  orders={lOrders}
                  transactions={scope.txStats}
                  isAdmin={isAdmin}
                  onDeletePayment={deletePayment}
                  onDeleteExpense={deleteTransaction}
                  currentUser={currentUser}
                  categories={categories}
                  initialFilter={navFilter}
                />
              )}
            </>}
            {view === "customers" && (
              <CustomersView currentUser={currentUser} isAdmin={isAdmin} employees={employees} orders={lOrders} leads={leads} profiles={customers} transactions={scope.txList}
                onServerChange={onServerChange} onSaveCustomer={saveCustomer} onAddPayment={addPayment} onDeletePayment={deletePayment}
                onOpenChat={(lead) => { setOpenChatId(lead.telegramChatId); setView("chats"); }}
                onOpenOrders={(name) => { setNavFilter({ search: name }); setView("orders"); }}
                onLeadLinked={(lead) => setLeads((prev) => (prev.some((l) => l.id === lead.id) ? prev.map((l) => (l.id === lead.id ? lead : l)) : [lead, ...prev]))} />
            )}
            {view === "jobs" && <JobsView employees={employees} orders={activeOrders} currentUser={currentUser} onGo={setView}
              quickAddNonce={quickAdd?.kind === "job" ? quickAdd.n : 0} quickAddPrefill={quickAdd?.kind === "job" ? quickAdd.prefill : null} onQuickAddHandled={() => setQuickAdd(null)} />}
            {view === "paint" && (
              <PaintView currentUser={currentUser} isAdmin={isAdmin} orders={myOrders} categories={categories}
                onAddCategory={addCategory} onAddSubcategory={addSubcategory} onSaveTx={saveTransaction} />
            )}
            {view === "payme" && navCfg.can("payme") && <PaymeView showToast={showToast} categories={categories} onTxRefresh={refreshTransactions} />}
            {view === "rip" && navCfg.can("rip") && <RipArchiveView orders={activeOrders} leads={leads} showToast={showToast} />}
            {view === "report" && reportScope && <ReportView orders={reportScope.orders} transactions={reportScope.txStats} categories={categories} />}
            {navView === "card" && isAdmin && (
              <CardView currentUser={currentUser} settings={settings} orders={activeOrders} categories={categories} employees={employees} action={cardAction} onNewOrder={(t) => setQuoteSheet({ payment: { amount: Math.round(t.amount), paymentType: "karta", locked: true }, cardTx: t })}
                onAddCategory={addCategory} onAddSubcategory={addSubcategory} onSaveTx={saveTransaction} onAddPayment={addPayment}
                transactions={activeTransactions} onDeleteTxIds={deleteTransactionIds} onDeletePayment={deletePayment} />
            )}
            {view === "categories" && (
              <CategoriesView
                transactions={activeTransactions}
                orders={activeOrders}
                categories={categories}
                isAdmin={isAdmin}
                onAddCategory={addCategory}
                onAddSubcategory={addSubcategory}
                onRenameCategory={renameCategory}
                onDeleteCategory={deleteCategory}
                onDeleteSubcategory={deleteSubcategory}
                settings={settings}
                onSaveSettings={isAdmin || C("categories.manage") || C("expense.big") ? persistSettings : null}
              />
            )}
            {navView === "employees" && (isAdmin || C("staff.view")) ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <SectionTabs value={view} onChange={goView} tabs={[["employees", "Xodimlar", UsersIcon], ["attendance", "Davomat", ClockIcon]]} />
                {view === "attendance" ? <AttendanceView currentUser={currentUser} isAdmin={isAdmin} /> : (
                  <EmployeesView
                    employees={employees}
                    transactions={transactions}
                    onSave={persistEmployees}
                    auditLog={auditLog}
                    currentUser={currentUser}
                  />
                )}
              </div>
            ) : <>
              {view === "attendance" && <AttendanceView currentUser={currentUser} isAdmin={isAdmin} />}
              {view === "employees" && (isAdmin || C("staff.view")) && (
                <EmployeesView
                  employees={employees}
                  transactions={transactions}
                  onSave={persistEmployees}
                  auditLog={auditLog}
                  currentUser={currentUser}
                />
              )}
            </>}
            {view === "settings" && (
              <SettingsView
                onOpenView={goView}
                categories={categories}
                notif={notif}
                bgState={bgState}
                currentUser={currentUser}
                employees={employees}
                onSave={persistEmployees}
                onLogout={logout}
                isAdmin={isAdmin}
                settings={settings}
                onSaveSettings={persistSettings}
                appearance={appearance}
                onApplyAppearance={applyAppearance}
                companyAppearance={companyAppearance}
                onApplyCompanyAppearance={applyCompanyAppearance}
                orders={orders}
                transactions={transactions}
                onRestoreOrder={restoreOrder}
                onPermanentDeleteOrder={permanentlyDeleteOrder}
                onRestoreTransaction={restoreTransaction}
                onPermanentDeleteTransaction={permanentlyDeleteTransaction}
                onRestorePayment={restorePayment}
                onPermanentDeletePayment={permanentlyDeletePayment}
                onResetAll={async () => {
                  await persistTx([]);
                  await persistOrders([]);
                  addLog("Barcha buyurtma va operatsiyalar tozalandi");
                }}
                onSendBackupNow={sendBackupNow}
                onConnectTelegramUser={connectTelegramUser}
                onDisconnectTelegramUser={disconnectTelegramUser}
                onFetchTelegramUserStatus={fetchTelegramUserStatus}
              />
            )}
            </Suspense>
            </ErrorBoundary>
          </div>
        </div>
      </div>
      {taskAssign && (
        <Suspense fallback={null}>
        <TaskAssignModal
          lead={leads.find((l) => l.id === taskAssign.lead.id) || taskAssign.lead}
          kind={taskAssign.kind}
          attachment={taskAssign.attachment || null}
          employees={employees}
          me={currentUser}
          onSave={saveTaskAssignment}
          onCancel={() => setTaskAssign(null)}
        />
        </Suspense>
      )}
      <LiveMoneyToast transactions={transactions} me={currentUser?.name} enabled={!!currentUser && !isWorkerRole(currentUser.role) && permsCtx.can("kassa.view")} />
      <CommandPalette
        open={cmdkOpen}
        onClose={() => setCmdkOpen(false)}
        nav={paletteNav}
        orders={myOrders}
        leads={leads}
        customers={cmdkCustomers}
        onNavigate={goView}
        isAdmin={isAdmin}
        onOpenSetting={(it) => {
          setNavFilter(null);
          if (it.view) { if (it.view[1]) setOpenTab(it.view[0], it.view[1]); setView(it.view[0]); }
          else { setView("settings"); openSettingsSection(it.section, it.anchor); }
        }}
        onSearchOrders={(q) => navigateWithFilter("orders", { search: q })}
        onOpenOrder={(o) => navigateWithFilter("orders", { openId: o.id, n: Date.now() })}
        onQuickAdd={(kind) => { if (kind === "order") return setQuoteSheet({}); setNavFilter(null); setView("expense"); setQuickAdd({ kind, n: Date.now() }); }}
        onNewLead={visibleNav.some((n) => n.key === "crm") ? () => { setNavFilter(null); setView("crm"); setQuickAdd({ kind: "lead", n: Date.now() }); } : null}
      />
      <SaveStatus />
      {!permsCtx.viewAs && !isWorkerRole(currentUser.role) && <MaterialAsk orders={orders} transactions={transactions} showToast={showToast}
        onSaved={(s) => setOrders((prev) => prev.map((o) => (o.id === s.id ? { ...o, matNone: s.matNone, matHas: s.matHas, materialSum: s.materialSum, matAt: s.matAt } : o)))} />}
      {!permsCtx.viewAs && <VoiceAssistant orders={orders} onAction={onVoiceAction} />}
      {quoteSheet && (
        <Suspense fallback={null}>
          <QuoteSheet key={quoteSheet.order?.id || quoteSheet.lead?.id || "new"} lead={quoteSheet.lead || null} prefill={quoteSheet.prefill || null} payment={quoteSheet.payment || null}
            order={quoteSheet.order ? orders.find((o) => o.id === quoteSheet.order.id) || quoteSheet.order : null}
            employees={employees} materialOptions={(categories && categories["Material"]) || []} transactions={transactions} allOrders={orders}
            onOrderSave={(o, tx, extra) => { const saved = saveOrder(o, true, tx, extra); syncLeadQuote(saved || o); }}
            onUploadPhotos={uploadPhotos} onDeletePhoto={deletePhoto}
            currentUser={currentUser} isAdmin={isAdmin} customers={buildCustomers(orders, leads, customers)}
            onClose={() => setQuoteSheet(null)}
            onSaved={(lead) => { if (lead) { onServerChange({ lead }); showToast(`Smeta ${lead.quote?.no || ""} saqlandi — CRM'da «${lead.customer}»`); } }}
            onRequested={(lead) => { onServerChange({ lead }); showToast("So'rov rahbarga yuborildi — Telegram'da tasdiqlaydi"); }}
            onConverted={(r) => {
              const o = r.order || r.orders?.[0];
              onServerChange({ lead: r.lead, orders: o ? [o] : [] });
              const tx = quoteSheet.cardTx;
              if (tx && o) markCardTx(tx.id, { orderId: o.id, paymentId: o.payments?.[0]?.id || null, label: `${o.orderNumber} · ${o.customer}`, personal: false }).then(() => setCardAction({ refresh: true, n: Date.now() })).catch(() => {});
              showToast(o ? `Buyurtma ${o.orderNumber} yaratildi` : "Buyurtma yaratildi");
            }} />
        </Suspense>
      )}
      <QrApproveHost />
      <BottomNav
        view={view}
        navView={navView}
        tabs={navCfg.mobileBar}
        onNavigate={(v) => { setNavFilter(null); setView(v, { root: true }); }}
        onMore={() => setSidebarOpen(true)}
        badges={mobileBadges}
        more={{
          items: visibleNav, badges: mobileBadges, user: currentUser, onToggleBar: navCfg.toggleBar, onLogout: logout,
          onEditMenu: () => { navCfg.setScope("mine"); navCfg.setEditing(true); setSidebarOpen(true); },
        }}
      />
      {toast && (
        <div key={toast.id} className="uvix-toast" role="status" aria-live="polite" style={{ position: "fixed", bottom: 20, right: 20, background: THEME.isDark ? "#2A2A2E" : "#18181B", color: "#FAFAFA", padding: toast.undo ? "8px 8px 8px 14px" : "10px 16px", borderRadius: 8, fontSize: 13, fontWeight: 500, boxShadow: THEME.shadowLg, zIndex: 400, display: "flex", alignItems: "center", gap: 10, maxWidth: "calc(100vw - 32px)" }}>
          {!toast.undo && <div style={{ width: 6, height: 6, borderRadius: "50%", background: THEME.isDark ? "#3FB97A" : "#4ADE80", flexShrink: 0 }} />}
          <span style={{ minWidth: 0 }}>{toast.msg}</span>
          {toast.undo && (
            <button type="button" data-testid="toast-undo" onClick={() => { const u = toast.undo; setToast(null); clearTimeout(toastTimer.current); u(); }}
              style={{ height: 28, padding: "0 10px", borderRadius: 6, border: 0, background: "rgba(255,255,255,0.12)", color: "#FFFFFF", fontSize: 12.5, fontWeight: 600, cursor: "pointer", flexShrink: 0 }}>
              Bekor qilish
            </button>
          )}
          {toast.undo && <span key={toast.id} className="uvix-toast-bar" aria-hidden="true" />}
        </div>
      )}
    </div>
    </WorkStatsContext.Provider>
    </ExpenseRulesContext.Provider>
    </LineContext.Provider>
    </ApprovalsProvider>
    </AttendanceGate>
    </TelegramOnboard>
    </PermsContext.Provider>
  );
}
