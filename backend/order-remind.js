// order-remind.js — «Buyurtma yo'li» (26.12 eskizi, tasdiqlangan): to'lovga bog'langan buyurtma — vazifa.
// Mas'ul menejerga (buyurtmadagi «manager») va rahbarga (admin) shaxsiy Telegram'da uchta xabar:
//   1) boshlandi — to'lov tushib, buyurtma ishga kirganda;
//   2) ertaga muddat — muddatdan bir kun oldin;
//   3) kechikyapti — muddat o'tib, buyurtma hali tayyor emas.
// Muddat: qo'lda belgilangani (buyurtmadagi dueDate, pechat yoki dizayn vazifasidagi muddat), bo'lmasa birinchi
// to'lov sanasidan N kun (Sozlamalar → orderDueDays, standart 4). Tayyor yoki topshirilgan buyurtmaga xabar yo'q.
// Birinchi yoqilishda eski buyurtmalar «yuborilgan» deb belgilanadi (xabar to'lqini bo'lmasin).
// Yuborish vaqti: 10:00–19:00 (Toshkent), yakshanba dam olish — bu vaqtdan tashqarida xabar kutib turadi.
// Yuborilganlar: uvix:orderRemind = { v: 1, sent: { [orderId]: { start, before, late } } }
const KEY = "uvix:orderRemind";
const DEFAULT_DAYS = 4;
const DONE = new Set(["ready", "delivered"]);
const STAGE_L = { new: "Navbatda", design: "Dizaynda", material: "Material", printing: "Pechatda", install: "Montajda", ready: "Tayyor", delivered: "Topshirildi" };
const isDay = (v) => /^\d{4}-\d{2}-\d{2}/.test(String(v || ""));
const addDays = (d, n) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const ddmm = (d) => (isDay(d) ? `${d.slice(8, 10)}.${d.slice(5, 7)}` : "");
const esc = (s) => String(s == null ? "" : s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("ru-RU").replace(/[,\u00a0\u202f]/g, " ");
const toMin = (hm) => { const [h, m] = String(hm || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };

const activePays = (o) => (Array.isArray(o?.payments) ? o.payments : []).filter((p) => p && !p.deletedAt && Number(p.amount) > 0 && isDay(p.date));
// Ish boshlangan kun: birinchi to'lov (fakt bo'lgani afzal)
function startDay(o) {
  const ps = activePays(o);
  const fact = ps.filter((p) => p.fact).map((p) => p.date.slice(0, 10)).sort();
  const all = ps.map((p) => p.date.slice(0, 10)).sort();
  return fact[0] || all[0] || "";
}
function orderDue(o, days = DEFAULT_DAYS) {
  const n = Number(days) > 0 ? Number(days) : DEFAULT_DAYS;
  const set = [o?.dueDate, o?.print?.deadline, o?.design?.deadline].find(isDay);
  if (set) return String(set).slice(0, 10);
  const s = startDay(o);
  return s ? addDays(s, n) : "";
}
// Qaysi xabarlar hozir «vaqti kelgan»: start (to'lov bor), before (muddatdan bir kun oldin va undan keyin), late (muddat o'tdi)
function dueEvents(o, today, days) {
  if (!o || o.deletedAt || DONE.has(o.prodStage)) return [];
  if (!startDay(o)) return [];
  const due = orderDue(o, days);
  const ev = ["start"];
  if (due && today >= addDays(due, -1) && today <= due) ev.push("before");
  if (due && today > due) ev.push("late");
  return ev;
}
// Yuborish oynasi: ish vaqti (standart 10:00–19:00), yakshanba yo'q
function inWindow(now, cfg = {}) {
  const dow = new Date(`${now.date}T00:00:00Z`).getUTCDay();
  if (dow === 0) return false;
  const m = toMin(now.hm);
  return m >= toMin(cfg.from || "10:00") && m < toMin(cfg.to || "19:00");
}
function message(kind, o, days) {
  const due = orderDue(o, days);
  const st = startDay(o);
  const head = { start: "🧾 <b>Buyurtma ishga tushdi</b>", before: "⏳ <b>Ertaga muddat</b>", late: "⚠️ <b>Buyurtma kechikyapti</b>" }[kind];
  const lines = [head, "", `<b>${esc(o.orderNumber || "")}</b>${o.customer ? ` · ${esc(o.customer)}` : ""}`];
  if (o.title || o.materialType) lines.push(esc(o.title || o.materialType));
  if (kind === "start") lines.push(`To'lov: ${ddmm(st)} · muddat: <b>${ddmm(due)}</b>`);
  else if (kind === "before") lines.push(`Muddat: <b>${ddmm(due)}</b> · hozir: ${STAGE_L[o.prodStage] || STAGE_L.new}`);
  else lines.push(`Muddat ${ddmm(due)} edi · hozir: ${STAGE_L[o.prodStage] || STAGE_L.new}`);
  if (o.agreementUzs) lines.push(`Summa: ${fmt(o.agreementUzs)} so'm`);
  if (o.manager) lines.push(`Mas'ul: ${esc(o.manager)}`);
  return lines.join("\n");
}
function recipients(o, emps) {
  const norm = (s) => String(s || "").trim().toLowerCase();
  const ids = [];
  const mgr = norm(o.manager);
  if (mgr) for (const e of emps) if (!e.deletedAt && e.active !== false && norm(e.name) === mgr) ids.push(e.id);
  for (const e of emps) if (!e.deletedAt && e.active !== false && e.role === "admin") ids.push(e.id);
  return [...new Set(ids)];
}

function createOrderReminder({ getStmt, upsertStmt, readEmployees, sendToEmployee, nowTashkent, appUrl = () => "", interval = 60000 }) {
  const read = (k, fb) => { try { const r = getStmt.get(k); return r ? JSON.parse(r.value) : fb; } catch { return fb; } };
  let busy = false;
  async function check(now = nowTashkent()) {
    if (busy) return { sent: 0 };
    busy = true;
    try {
      const settings = read("uvix:settings", {}) || {};
      if (settings.orderRemindOff) return { sent: 0, off: true };
      const days = settings.orderDueDays;
      const orders = (read("uvix:orders", []) || []).filter(Boolean);
      const state = read(KEY, null);
      // Birinchi yoqilish: hozir vaqti kelgan hamma xabar — «yuborilgan» (eski buyurtmalarga xabar yo'q)
      if (!state) {
        const sent = {};
        for (const o of orders) { const ev = dueEvents(o, now.date, days); if (ev.length) sent[o.id] = Object.fromEntries(ev.map((k) => [k, "seed"])); }
        upsertStmt.run(KEY, JSON.stringify({ v: 1, sent }));
        return { sent: 0, seeded: Object.keys(sent).length };
      }
      if (!inWindow(now, settings.orderRemindHours || {})) return { sent: 0, waiting: true };
      const emps = readEmployees() || [];
      const link = appUrl();
      const extra = /^https:\/\//.test(link) ? { reply_markup: { inline_keyboard: [[{ text: "CRM'da ochish", url: link }]] } } : undefined;
      const sentMap = state.sent || {};
      let sent = 0;
      for (const o of orders) {
        const ev = dueEvents(o, now.date, days);
        if (!ev.length) continue;
        const was = sentMap[o.id] || {};
        // eng so'nggi holat yuboriladi: kechikkan bo'lsa «boshlandi»/«ertaga» alohida yuborilmaydi
        const todo = ev.filter((k) => !was[k]);
        if (!todo.length) continue;
        const kind = todo.includes("late") ? "late" : todo.includes("before") ? "before" : "start";
        const to = recipients(o, emps);
        let ok = false;
        for (const id of to) { try { if (await sendToEmployee(id, message(kind, o, days), extra)) ok = true; } catch { /* xabar ixtiyoriy */ } }
        const at = `${now.date} ${now.hm}`;
        sentMap[o.id] = { ...was, ...Object.fromEntries(todo.map((k) => [k, at])) };
        if (ok) sent++;
      }
      // o'chirilgan buyurtmalar izi tozalanadi
      const live = new Set(orders.map((o) => o.id));
      for (const id of Object.keys(sentMap)) if (!live.has(id)) delete sentMap[id];
      upsertStmt.run(KEY, JSON.stringify({ v: 1, sent: sentMap }));
      return { sent };
    } finally { busy = false; }
  }
  const timer = interval ? setInterval(() => check().catch((e) => console.error("Buyurtma eslatmasi:", e.message)), interval) : null;
  if (timer?.unref) timer.unref();
  return { check };
}

module.exports = { createOrderReminder, orderDue, dueEvents, inWindow, message, recipients, startDay, DEFAULT_DAYS };
