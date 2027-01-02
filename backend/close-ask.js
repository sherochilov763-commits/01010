// close-ask.js — ishlarni vaqtida yopish (tasdiqlangan chizma, 02.01.2027).
//   GET  /api/close        → { items: o'tgan oydan ochiq qolgan lidlar, now: [hozir yopsa bo'ladiganlar], ending } — dalillar bilan
//   POST /api/close/save   { items: [{ id, act: "won"|"go"|"lost", date?, until?, reason? }] };  POST /api/close/undo { id }
//   POST /api/close/stage  { id, stage } — CRMda bosqich o'zgarsa, buyurtmalari ham o'sha holatga o'tadi
// Dastur HECH NARSANI o'zi yopmaydi: faqat so'raydi (sayt, bot). Yopilgan kun — ish tugagan kun (oxirgi to'lov / chop etish / tayyor),
// shuning uchun dekabrda bitgan ish yanvarda belgilansa ham dekabr natijasiga tushadi.
const { setStage } = require("./production");
const { lineOfLead } = require("./lines");
const paid = require("./paid");
const { inWindow, bossIds } = require("./order-remind");
const ASK = "uvix:closeAsk", UNDO = "uvix:closeUndo", MAX_DAY = 10, MAX_ASK = 3;
const WORK = ["design", "printing", "ready", "won"];
const isDay = (v) => /^\d{4}-\d{2}-\d{2}/.test(String(v || ""));
const local = (v) => (!isDay(v) ? "" : String(v).length === 10 ? String(v) : Number.isFinite(Date.parse(v)) ? new Date(Date.parse(v) + 5 * 3600e3).toISOString().slice(0, 10) : ""); // Toshkent kuni
const last = (...d) => d.filter(Boolean).sort().at(-1) || "";
const noon = (d) => `${d}T07:00:00.000Z`; // Toshkentda 12:00
const clip = (v, n) => String(v ?? "").trim().slice(0, n);
const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const fmt = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const MON = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const dl = (d) => `${Number(d.slice(8, 10))}-${MON[Number(d.slice(5, 7)) - 1]}`;
const isOpen = (l) => l && !l.deletedAt && l.stage !== "won" && l.stage !== "lost";

function ordersOf(lead, orders) {
  const ids = new Set([...(lead.orderIds || []), lead.orderId].filter(Boolean));
  return orders.filter((o) => o && !o.deletedAt && (ids.has(o.id) || (o.leadId && o.leadId === lead.id)));
}
// Chop etilgan oxirgi kun: { [orderId]: "YYYY-MM-DD" } — Qayta RIP, brak va namuna ish emas
function printDays(jobs) {
  const out = {};
  for (const j of jobs || []) { const id = j?.link?.kind === "order" && j.link.orderId, d = local(j.at); if (id && d && !j.qayta && !j.brak && !j.namuna) out[id] = last(out[id], d); }
  return out;
}
// Dalillar. g: ok — puli to'langan va chop etilgan/tayyor; paid — to'langan, chop etilgani ko'rinmaydi; debt — qarzi bor; quiet — buyurtma yo'q
function look(lead, orders, prints, { start = "", today }) {
  const list = ordersOf(lead, orders), seen = last(local(lead.stageAt), local(lead.updatedAt), local(lead.createdAt));
  const sum = list.reduce((a, o) => a + (Number(o.agreementUzs) || 0), 0), debt = list.reduce((a, o) => a + paid.debtOf(o, start), 0);
  const pay = last(...list.flatMap((o) => (o.payments || []).filter((p) => p && !p.deletedAt && !paid.isWaiting(p, start) && Number(p.amount) > 0).map((p) => local(p.date))));
  const print = last(...list.map((o) => prints[o.id])), ready = last(...list.map((o) => local(o.readyAt)));
  const made = (o) => !!prints[o.id] || ["ready", "install", "delivered"].includes(o.prodStage), full = list.length > 0 && list.every((o) => Number(o.agreementUzs) > 0) && debt <= 0;
  const g = !list.length ? "quiet" : !full ? "debt" : list.every(made) ? "ok" : "paid";
  let date = g === "quiet" ? seen : last(pay, print, ready) || last(...list.map((o) => local(o.date))) || seen;
  if (!date || date > today) date = today;
  return { g, list, sum, debt, pay, print, ready, seen, date };
}

function registerCloseAsk(app, { atomic, getStmt, upsertStmt, requireAuth, requireStaff, readEmployees, ripJobs = () => [], onOrderReady = () => {}, nowTashkent, bot = null, canSend = () => true, appUrl = () => "", interval = 60000 }) {
  const json = (k, fb) => { try { return JSON.parse(getStmt.get(k)?.value || "null") ?? fb; } catch { return fb; } };
  const arr = (k) => { const v = json(k, []); return Array.isArray(v) ? v : []; };
  const write = (k, v) => upsertStmt.run(k, JSON.stringify(v));
  const ctx = () => { let jobs = []; try { jobs = ripJobs() || []; } catch { jobs = []; } return { leads: arr("uvix:leads"), orders: arr("uvix:orders"), prints: printDays(jobs), start: paid.startFrom(getStmt), today: nowTashkent().date }; };
  const see = (l, c) => look(l, c.orders, c.prints, c);
  const inLine = (req, l) => !req.lineScope || lineOfLead(l) === req.lineScope;
  const audit = (who, what, when) => { const a = arr("uvix:audit"); a.unshift({ id: `cl${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, who, what, when }); write("uvix:audit", a.slice(0, 500)); };
  const bad = (res, message, code = 400) => res.status(code).json({ error: "bad_request", message });
  const title = (l, v) => clip(l.jobTitle || v.list.map((o) => o.title).filter(Boolean).join(", "), 120);

  function move(lead, stage, by, at) {
    lead.history = [...(lead.history || []).slice(-49), { at, by, kind: "stage", from: lead.stage, to: stage, toLabel: { won: "Yopilgan", lost: "Yo'qotilgan", design: "Jarayonda (Dizayn)", printing: "Jarayonda (Pechatchi)", ready: "Tayyor (olib ketish)" }[stage] }];
    lead.stage = stage; lead.stageAt = at; lead.stageAutoAt = at; delete lead.closeAsk;
    if (stage !== "won" && stage !== "lost") delete lead.closedAt;
  }
  function closeLead(lead, v, date, by, at) {
    for (const o of v.list) if (o.prodStage !== "delivered") {
      const was = o.readyAt; setStage(o, "delivered", at); // prodAt = hozir: eskirgan nusxa bosib ketmasin
      o.deliveredAt = noon(date); o.stageAt.delivered = noon(date); if (!was) o.readyAt = noon(date);
    }
    move(lead, "won", by, at); lead.closedAt = noon(date);
  }
  const KEEP_L = ["stage", "stageAt", "closedAt", "closeAsk", "lostReason", "history"], KEEP_O = ["prodStage", "readyAt", "deliveredAt", "stageAt"];
  const pick = (x, keys) => Object.fromEntries([["id", x.id], ...keys.filter((k) => x[k] !== undefined).map((k) => [k, structuredClone(x[k])])]);

  // Boshqa joyda (buyurtma paneli) topshirilganda ham lid o'z oyiga yozilsin
  const closeDate = (lead, orders) => { const c = ctx(), v = look(lead, orders, c.prints, c); return ["ok", "paid"].includes(v.g) ? noon(v.date) : null; };

  app.get("/api/close", requireAuth, requireStaff, (req, res) => {
    const c = ctx(), [y, m, d] = c.today.split("-").map(Number), ending = d > new Date(Date.UTC(y, m, 0)).getUTCDate() - 3; // oyning oxirgi 3 kuni — joriy oy ham
    const cut = ending ? "9999" : `${c.today.slice(0, 7)}-01`, items = [], now = [];
    for (const l of c.leads) {
      if (!isOpen(l) || !inLine(req, l)) continue;
      const born = local(l.createdAt), old = !!born && born < cut, v = see(l, c);
      if (v.g === "ok") now.push({ id: l.id, date: v.date });
      if (!old || (l.closeAsk?.until && l.closeAsk.until > c.today) || (ending && v.g === "quiet" && born.slice(0, 7) === c.today.slice(0, 7))) continue;
      items.push({ id: l.id, g: v.g, name: l.customer || "", title: title(l, v), sum: v.sum || Number(l.estimatedValue) || 0, debt: v.debt, n: v.list.length, pay: v.pay, print: v.print, ready: v.ready, seen: v.seen, date: v.date, born, stage: l.stage, manager: l.manager || "" });
    }
    res.json({ today: c.today, ending, items: items.sort((a, b) => b.sum - a.sum || a.name.localeCompare(b.name)), now });
  });

  app.post("/api/close/save", requireAuth, requireStaff, atomic.route((req, res) => {
    const list = Array.isArray(req.body?.items) ? req.body.items : [], c = ctx(), at = new Date().toISOString(), by = req.user.name;
    if (!list.length || list.length > 1000) return bad(res, "Hech narsa belgilanmagan");
    const byId = new Map(c.leads.filter(Boolean).map((l) => [l.id, l])), undo = { id: `u${Date.now().toString(36)}`, at, by: req.user.id, leads: [], orders: [] }, n = { won: 0, go: 0, lost: 0 }, done = new Set();
    for (const x of list) {
      const l = byId.get(x?.id); if (done.has(x?.id)) continue; done.add(x?.id);
      if (!l || l.deletedAt || !inLine(req, l)) return bad(res, "Lid topilmadi, sahifani yangilang", 404);
      if (!isOpen(l)) continue; // shu orada boshqa xodim yopgan
      const v = see(l, c), date = x.date === undefined ? v.date : String(x.date);
      if (x.act !== "go" && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || date > c.today || date < "2020-01-01")) return bad(res, `${l.customer || "Lid"}: yopilgan kun noto'g'ri`);
      if (x.act === "won" && !v.list.length) return bad(res, `${l.customer || "Lid"}: buyurtmasi yo'q, avval buyurtma oching`);
      if (!["won", "go", "lost"].includes(x.act)) return bad(res, "Noto'g'ri tanlov");
      if (x.act === "go" && !(isDay(x.until) && x.until > c.today)) return bad(res, "Qachon so'ralishini tanlang");
      undo.leads.push(pick(l, KEEP_L)); if (x.act === "won") undo.orders.push(...v.list.map((o) => pick(o, KEEP_O)));
      if (x.act === "won") closeLead(l, v, date, by, at);
      else if (x.act === "lost") { move(l, "lost", by, at); l.closedAt = noon(date); if (x.reason) l.lostReason = clip(x.reason, 60); }
      else { l.closeAsk = { until: x.until.slice(0, 10), at, by }; l.stageAutoAt = at; }
      n[x.act]++;
    }
    if (n.won + n.go + n.lost) {
      write("uvix:leads", c.leads); if (n.won) write("uvix:orders", c.orders); write(UNDO, undo);
      audit(by, `Ochiq ishlar ko'rib chiqildi: ${n.won} ta yopildi, ${n.go} ta davom etadi, ${n.lost} ta yo'qotildi`, at);
    }
    res.json({ ...n, undo: undo.id });
  }));

  app.post("/api/close/undo", requireAuth, requireStaff, atomic.route((req, res) => {
    const u = json(UNDO, null); if (!u || u.id !== req.body?.id || u.by !== req.user.id) return bad(res, "Qaytarib bo'lmaydi: undan keyin boshqa o'zgarish bo'lgan", 409);
    const leads = arr("uvix:leads"), orders = arr("uvix:orders"), at = new Date().toISOString(); let n = 0;
    const back = (x, old, keys) => { for (const k of keys) { if (old[k] === undefined) delete x[k]; else x[k] = old[k]; } };
    const fresh = new Set();
    for (const old of u.leads) { const l = leads.find((x) => x?.id === old.id); if (l && l.stageAutoAt === u.at) { back(l, old, KEEP_L); l.stageAutoAt = at; fresh.add(l.id); n++; } }
    if (n !== u.leads.length) return bad(res, "Qaytarib bo'lmaydi: undan keyin boshqa o'zgarish bo'lgan", 409);
    for (const old of u.orders) { const o = orders.find((x) => x?.id === old.id); if (o && o.prodAt === u.at) { back(o, old, KEEP_O); o.prodAt = at; } }
    write("uvix:leads", leads); write("uvix:orders", orders); write(UNDO, null); audit(req.user.name, `Yopish bekor qilindi: ${n} ta ish`, at); res.json({ ok: true, n });
  }));

  // Holat bitta: CRMdagi bosqich = buyurtma holati
  app.post("/api/close/stage", requireAuth, requireStaff, atomic.route((req, res) => {
    const c = ctx(), stage = String(req.body?.stage || ""), lead = c.leads.find((l) => l && !l.deletedAt && l.id === req.body?.id), at = new Date().toISOString(), by = req.user.name;
    if (!WORK.includes(stage)) return bad(res, "Holat noto'g'ri"); if (!lead || !inLine(req, lead)) return bad(res, "Lid topilmadi", 404);
    const v = see(lead, c); if (!v.list.length) return bad(res, "Avval buyurtma oching");
    const date = ["ok", "paid"].includes(v.g) ? v.date : c.today, ready = [];
    if (stage === "won") closeLead(lead, v, date, by, at);
    else {
      const all = v.list.every((o) => o.prodStage === "delivered"); // bir qismi topshirilgan bo'lsa — topshirilganiga tegilmaydi
      for (const o of v.list) if (all || o.prodStage !== "delivered") {
        if (stage === "printing" && o.print?.assigneeId && (!o.print.status || o.print.status === "unassigned")) o.print = { ...o.print, status: "new", statusAt: at, assignedAt: at };
        if (setStage(o, stage, at) && stage === "ready" && !all) ready.push(o);
      }
      move(lead, stage, by, at);
    }
    write("uvix:leads", c.leads); write("uvix:orders", c.orders); audit(by, `${lead.customer}: bosqich va buyurtma holati — ${lead.history.at(-1).toLabel}`, at);
    atomic.afterCommit(() => ready.forEach((o) => { try { onOrderReady(o); } catch { /* xabar ixtiyoriy */ } }));
    res.json({ lead, orders: v.list, date });
  }));

  // ---------- Bot: «Mijozga topshirildimi?» — mas'ulga, ertasiga ham javob bo'lmasa rahbarga ham; 18:00 da javobsizlari bitta xabarda ----------
  const live = (e) => e && !e.deletedAt && e.active !== false, norm = (s) => String(s || "").trim().toLowerCase();
  const data = (a, id) => `cl:${a}:${id}`;
  const keys = (id) => ({ reply_markup: { inline_keyboard: [[{ text: "Ha, yopish", callback_data: data("y", id) }, { text: "Hali yo'q", callback_data: data("n", id) }]] } });
  const text = (l, v) => `✅ <b>Ish tugaganga o'xshaydi</b>\n\n<b>${esc(l.customer)}</b>${title(l, v) ? ` · ${esc(title(l, v))}` : ""}\n${fmt(v.sum)} so'm to'liq to'langan${v.pay ? ` (${dl(v.pay)})` : ""}, ${v.print ? `chop etilgan (${dl(v.print)})` : "tayyor"}\n\nMijozga topshirildimi?`;
  let busy = false;
  async function tick(now = nowTashkent()) {
    if (busy || !bot) return { sent: 0 }; busy = true;
    try {
      const set = json("uvix:settings", {}) || {}; if (set.orderRemindOff) return { sent: 0 };
      const c = ctx(), cand = c.leads.filter((l) => isOpen(l) && l.id && Buffer.byteLength(data("y", l.id)) <= 64).map((l) => [l, see(l, c)]).filter(([, v]) => v.g === "ok");
      const old = json(ASK, null);
      if (!old) { write(ASK, { q: Object.fromEntries(cand.map(([l]) => [l.id, { seed: 1 }])), eve: "" }); return { sent: 0, seeded: cand.length }; } // birinchi yoqilishda eskilari bot bilan emas, saytdagi ro'yxatda so'raladi
      const q = {}; for (const [l] of cand) q[l.id] = old.q?.[l.id] || { first: now.date, sent: {} };
      if (!inWindow(now, set.orderRemindHours || {})) { write(ASK, { ...old, q }); return { sent: 0 }; }
      const emps = (readEmployees() || []).filter(live), boss = bossIds(emps, set), day = {}; let sent = 0; const late = {};
      for (const x of Object.values(q)) for (const [e, s] of Object.entries(x.sent || {})) if (s.day === now.date) day[e] = (day[e] || 0) + 1;
      for (const [l, v] of cand) {
        const x = q[l.id]; if (x.seed || x.no === now.date || (l.closeAsk?.until && l.closeAsk.until > now.date)) continue;
        const who = norm(l.manager || v.list.find((o) => o.manager)?.manager), m = who && emps.find((e) => norm(e.name) === who && e.role !== "designer" && e.role !== "printer" && e.role !== "installer"), ok = m && canSend(m.id);
        const to = [...new Set([...(ok ? [m.id] : []), ...(!ok || now.date > x.first ? boss : [])])].filter(canSend);
        for (const e of to) {
          const s = x.sent[e] || { n: 0, day: "" }; (late[e] ||= []).push([l, v]);
          if (s.day === now.date || s.n >= MAX_ASK || (day[e] || 0) >= MAX_DAY) continue;
          if (await Promise.resolve(bot.sendToEmployee(e, text(l, v), keys(l.id))).catch(() => false)) { x.sent[e] = { n: s.n + 1, day: now.date }; day[e] = (day[e] || 0) + 1; sent++; }
        }
      }
      let eve = old.eve;
      if (now.hm >= "18:00" && eve !== now.date) {
        eve = now.date; const url = appUrl(), extra = /^https:\/\//.test(url) ? { reply_markup: { inline_keyboard: [[{ text: "CRM'da ochish", url }]] } } : undefined;
        for (const [e, l] of Object.entries(late)) await Promise.resolve(bot.sendToEmployee(e, `🕕 <b>Javob kutayotgan ishlar: ${l.length} ta</b>\n\n${l.slice(0, 15).map(([a, v]) => `• ${esc(a.customer)} · ${fmt(v.sum)} so'm`).join("\n")}${l.length > 15 ? `\nva yana ${l.length - 15} ta` : ""}\n\nTopshirilgan bo'lsa, CRMda yoping.`, extra)).catch(() => false);
      }
      // kutish paytida bosilgan tugma («Hali yo'q») yo'qolmasin
      const cur = json(ASK, { q: {} }); for (const [id, x] of Object.entries(cur.q || {})) if (q[id] && x.no && x.no > (q[id].no || "")) q[id].no = x.no;
      write(ASK, { q, eve }); return { sent };
    } finally { busy = false; }
  }
  async function handle({ empId, chatId, callback }) {
    const m = /^cl:([yn]):(.+)$/.exec(String(callback?.data || "")); if (!m) return false;
    const answer = (t, alert = false) => bot.api("answerCallbackQuery", { callback_query_id: callback.id, text: t, show_alert: alert }).catch(() => {});
    const mark = (t) => callback.message?.message_id ? bot.api("editMessageText", { chat_id: chatId, message_id: callback.message.message_id, text: `${callback.message.text || ""}\n\n${t}`, ...(callback.message.entities ? { entities: callback.message.entities } : {}), disable_web_page_preview: true }).catch(() => {}) : null;
    const emp = (readEmployees() || []).find((e) => e.id === empId && live(e)), st = json(ASK, { q: {} }), x = st.q?.[m[2]];
    if (!emp || ["designer", "printer", "installer"].includes(emp.role) || (x && !x.sent?.[empId])) { await answer("Bu savol sizga emas", true); return true; }
    let r; // o'qish va yozish bitta sinxron bo'lakda — orada boshqa yozuv kirmaydi
    atomic.run(() => {
      const c = ctx(), l = c.leads.find((y) => y?.id === m[2] && !y.deletedAt), at = new Date().toISOString();
      if (!l) { r = ["Bu ish o'chirilgan"]; return; } if (!isOpen(l)) { r = ["Bu ish allaqachon yopilgan", "✅ Yopilgan"]; return; }
      if (m[1] === "n") { if (x) { x.no = c.today; write(ASK, st); } r = ["Yaxshi, ertaga yana so'rayman", "⏳ Hali topshirilmagan"]; return; }
      const v = see(l, c); if (v.g !== "ok") { r = ["Ish o'zgargan: to'lovi yoki holatini CRMda tekshiring", "⚠️ Ish o'zgargan, CRMda tekshiring"]; return; }
      closeLead(l, v, v.date, emp.name, at); write("uvix:leads", c.leads); write("uvix:orders", c.orders); audit(emp.name, `${l.customer}: bot orqali yopildi (${dl(v.date)})`, at);
      r = ["Yopildi", `✅ Yopildi: ${dl(v.date)}`];
    });
    await answer(r[0], !r[1]); if (r[1]) await mark(r[1]); return true;
  }
  const timer = interval ? setInterval(() => tick().catch((e) => console.error("Yopish savoli:", e.message)), interval) : null; timer?.unref?.();
  return { tick, handle, closeDate };
}
module.exports = registerCloseAsk;
module.exports.look = look;
module.exports.printDays = printDays;
