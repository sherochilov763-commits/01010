// order-remind.js — «Buyurtma yo'li» (26.12 eskizi, tasdiqlangan): to'lovga bog'langan buyurtma — vazifa.
// Mas'ul menejerga (buyurtmadagi «manager») va tanlangan rahbar(lar)ga shaxsiy Telegram'da uchta xabar:
//   1) ishga tushdi — to'lov tushib, buyurtma ishga kirganda;
//   2) muddat yaqin — muddatdan oldingi oxirgi ish kunida («Ertaga muddat»; shanba kuni dushanbadagi muddat uchun
//      «Dushanba muddat»; shu kungacha yuborilmagan bo'lsa, muddat kuni «Bugun muddat»);
//   3) kechikyapti — muddat o'tib, buyurtma hali tayyor emas.
// Muddat: qo'lda belgilangani (buyurtmadagi dueDate, pechat yoki dizayn vazifasidagi muddat) o'zgarmaydi;
// bo'lmasa birinchi to'lov sanasidan N kun (Sozlamalar → orderDueDays, standart 4) — yakshanbaga tushsa dushanba.
// Tayyor yoki topshirilgan buyurtmaga xabar yo'q. Birinchi yoqilishda eski buyurtmalar «yuborilgan» deb belgilanadi.
// Yuborish vaqti: 10:00–19:00 (Toshkent), yakshanba yo'q — bu vaqtdan tashqarida xabar kutib turadi.
// Har qabul qiluvchi alohida kuzatiladi: Telegram ulanmagan xodimga xabar ulanguncha kutadi (hodisa dolzarb ekan),
// yuborish xatosi — 30 daqiqadan keyin qayta, ko'pi bilan 5 marta. Muammolar (mas'ul topilmadi, Telegram ulanmagan)
// holatda saqlanadi va Sozlamalardagi kartada ko'rinadi.
// Holat: uvix:orderRemind = { v: 2, sent: { [orderId]: { [kind]: { ok: {empId: at}, tries: {empId: n}, last: {empId: min}, done } } }, issues: [] }
const KEY = "uvix:orderRemind";
const DEFAULT_DAYS = 4;
const RETRY_MIN = 30;
const MAX_TRIES = 5;
const DONE = new Set(["ready", "delivered"]);
const STAGE_L = { new: "Navbatda", design: "Dizaynda", material: "Material", printing: "Pechatda", install: "Montajda", ready: "Tayyor", delivered: "Topshirildi" };
const KIND_L = { pechat: "Pechat", material: "Material", rezka: "Rezka", montaj: "Montaj", dizayn: "Dizayn", other: "Xizmat" };
const DOW = ["yakshanba", "dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba"];
const isDay = (v) => /^\d{4}-\d{2}-\d{2}/.test(String(v || ""));
const addDays = (d, n) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const dow = (d) => new Date(`${d}T00:00:00Z`).getUTCDay();
const ddmm = (d) => (isDay(d) ? `${String(d).slice(8, 10)}.${String(d).slice(5, 7)}` : "");
const esc = (s) => String(s == null ? "" : s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("ru-RU").replace(/[,\u00a0\u202f]/g, " ");
const toMin = (hm) => { const [h, m] = String(hm || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const absMin = (now) => Math.round(Date.parse(`${now.date}T00:00:00Z`) / 60000) + toMin(now.hm);
const m2 = (v) => String(Math.round((Number(v) || 0) * 100) / 100).replace(".", ",");

const activePays = (o) => (Array.isArray(o?.payments) ? o.payments : []).filter((p) => p && !p.deletedAt && Number(p.amount) > 0 && isDay(p.date));
// Ish boshlangan kun: birinchi to'lov (fakt bo'lgani afzal)
function startDay(o) {
  const ps = activePays(o);
  const fact = ps.filter((p) => p.fact).map((p) => p.date.slice(0, 10)).sort();
  const all = ps.map((p) => p.date.slice(0, 10)).sort();
  return fact[0] || all[0] || "";
}
function manualDue(o) { const v = [o?.dueDate, o?.print?.deadline, o?.design?.deadline].find(isDay); return v ? String(v).slice(0, 10) : ""; }
function orderDue(o, days = DEFAULT_DAYS) {
  const n = Number(days) > 0 ? Number(days) : DEFAULT_DAYS;
  const set = manualDue(o);
  if (set) return set;
  const s = startDay(o);
  if (!s) return "";
  const d = addDays(s, n);
  return dow(d) === 0 ? addDays(d, 1) : d; // yakshanba — dam olish: dushanbaga
}
// Muddatdan oldingi oxirgi ish kuni (yakshanba o'tkazib yuboriladi)
function remindDay(due) { let d = addDays(due, -1); if (dow(d) === 0) d = addDays(d, -1); return d; }
// Qaysi xabarlar hozir «vaqti kelgan»
function dueEvents(o, today, days) {
  if (!o || o.deletedAt || DONE.has(o.prodStage)) return [];
  if (!startDay(o)) return [];
  const due = orderDue(o, days);
  const ev = ["start"];
  if (due && today >= remindDay(due) && today <= due) ev.push("before");
  if (due && today > due) ev.push("late");
  return ev;
}
function inWindow(now, cfg = {}) {
  if (dow(now.date) === 0) return false;
  const m = toMin(now.hm);
  return m >= toMin(cfg.from || "10:00") && m < toMin(cfg.to || "19:00");
}
// Nima tayyorlanadi: smeta pozitsiyalari (material, o'lcham × soni) yoki eski material qatorlari
function prepLines(o) {
  const out = [];
  for (const it of Array.isArray(o?.items) ? o.items : []) {
    const name = it.name || KIND_L[it.kind] || "Pozitsiya";
    const parts = Array.isArray(it.parts) ? it.parts.filter((p) => p && p.w && p.h) : [];
    let what = "";
    if (parts.length) { what = parts.slice(0, 3).map((p) => `${p.w}×${p.h}${Number(p.n) > 1 ? ` × ${p.n} dona` : ""}`).join(", ") + (parts.length > 3 ? ` va yana ${parts.length - 3} ta` : ""); }
    else if (it.calc === "pcs" && it.qty) what = `${it.qty} dona`;
    else if (it.area) what = `${m2(it.area)} m²`;
    out.push(`• ${esc(name)}${what ? ` — ${esc(what)}` : ""}`);
  }
  if (!out.length) for (const l of Array.isArray(o?.materialLines) ? o.materialLines : []) if (l?.materialType || l?.area) out.push(`• ${esc(l.materialType || "Material")}${l.area ? ` — ${m2(l.area)} m²` : ""}`);
  if (!out.length && (o?.materialType || o?.title)) out.push(`• ${esc(o.materialType || o.title)}`);
  return out.slice(0, 6);
}
function stageSince(o) { const s = o?.prodStage || "new"; const at = o?.stageAt?.[s] || o?.prodAt || ""; return isDay(at) ? String(at).slice(0, 10) : ""; }
function headOf(kind, o, today, days) {
  if (kind === "start") return "🧾 <b>Buyurtma ishga tushdi</b>";
  if (kind === "late") return "⚠️ <b>Buyurtma kechikyapti</b>";
  const due = orderDue(o, days);
  if (due === today) return "⏳ <b>Bugun muddat</b>";
  if (due === addDays(today, 1)) return "⏳ <b>Ertaga muddat</b>";
  return `⏳ <b>Muddat — ${DOW[dow(due)]}</b>`;
}
function message(kind, o, days, today = "") {
  const due = orderDue(o, days);
  const st = o.prodStage || "new";
  const since = stageSince(o);
  const lines = [headOf(kind, o, today, days), "", `<b>${esc(o.orderNumber || "")}</b>${o.customer ? ` · ${esc(o.customer)}` : ""}`];
  if (o.title && !(o.items || []).length) lines.push(esc(o.title));
  const prep = prepLines(o);
  if (prep.length) lines.push("Tayyorlanadi:", ...prep);
  lines.push(`Qabul qilingan: ${ddmm(String(o.date || "").slice(0, 10)) || "—"} · to'lov: ${ddmm(startDay(o))}`);
  lines.push(kind === "late" ? `Muddat ${ddmm(due)} edi` : `Muddat: <b>${ddmm(due)}</b>${manualDue(o) ? " (qo'lda)" : ""}`);
  lines.push(`Hozir: ${STAGE_L[st] || st}${since ? ` · ${ddmm(since)} dan` : ""}`);
  if (o.agreementUzs) lines.push(`Summa: ${fmt(o.agreementUzs)} so'm`);
  if (o.manager) lines.push(`Mas'ul: ${esc(o.manager)}`);
  return lines.join("\n");
}
const live = (e) => e && !e.deletedAt && e.active !== false;
// Rahbar(lar): Sozlamalardagi tanlov; tanlanmagan bo'lsa — yagona admin, bir nechta bo'lsa birinchi admin
function bossIds(emps, settings = {}) {
  const pick = Array.isArray(settings.orderRemindTo) ? settings.orderRemindTo : null;
  const ok = new Set(emps.filter(live).map((e) => e.id));
  if (pick) return pick.filter((id) => ok.has(id));
  const admins = emps.filter((e) => live(e) && e.role === "admin");
  return admins.length ? [admins[0].id] : [];
}
function recipients(o, emps, settings = {}) {
  const norm = (s) => String(s || "").trim().toLowerCase();
  const issues = [];
  const ids = [];
  const mgr = norm(o.manager);
  if (!mgr) issues.push("Buyurtmada mas'ul menejer yo'q");
  else {
    const m = emps.filter((e) => live(e) && norm(e.name) === mgr);
    if (m.length) ids.push(m[0].id); else issues.push(`Mas'ul «${o.manager}» xodimlar ro'yxatida topilmadi`);
  }
  ids.push(...bossIds(emps, settings));
  return { ids: [...new Set(ids)], issues };
}

function createOrderReminder({ app = null, requireAuth = null, getStmt, upsertStmt, readEmployees, sendToEmployee, isLinked = () => true, nowTashkent, appUrl = () => "", interval = 60000 }) {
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
      let state = read(KEY, null);
      if (!state) {
        const sent = {};
        for (const o of orders) { const ev = dueEvents(o, now.date, days); if (ev.length) sent[o.id] = Object.fromEntries(ev.map((k) => [k, { done: "seed" }])); }
        upsertStmt.run(KEY, JSON.stringify({ v: 2, sent, issues: [] }));
        return { sent: 0, seeded: Object.keys(sent).length };
      }
      // v1 (bitta belgi) → v2
      const sentMap = {};
      for (const [id, x] of Object.entries(state.sent || {})) sentMap[id] = Object.fromEntries(Object.entries(x || {}).map(([k, v]) => [k, v && typeof v === "object" ? v : { done: String(v) }]));
      const emps = readEmployees() || [];
      const name = (id) => emps.find((e) => e.id === id)?.name || id;
      const open = inWindow(now, settings.orderRemindHours || {});
      const link = appUrl();
      const extra = /^https:\/\//.test(link) ? { reply_markup: { inline_keyboard: [[{ text: "CRM'da ochish", url: link }]] } } : undefined;
      const nowM = absMin(now), at = `${now.date} ${now.hm}`;
      const issues = [];
      let sent = 0;
      for (const o of orders) {
        const ev = dueEvents(o, now.date, days);
        if (!ev.length) continue;
        const rec = sentMap[o.id] || {};
        // eng so'nggi dolzarb xabar: kechikkan bo'lsa «boshlandi»/«muddat yaqin» alohida yuborilmaydi
        const todo = ev.filter((k) => !rec[k]?.done);
        if (!todo.length) continue;
        const kind = todo.includes("late") ? "late" : todo.includes("before") ? "before" : "start";
        const { ids, issues: why } = recipients(o, emps, settings);
        const e = rec[kind] || { ok: {}, tries: {}, last: {} };
        e.ok = e.ok || {}; e.tries = e.tries || {}; e.last = e.last || {};
        const note = [...why];
        if (!ids.length) note.push("Xabar oladigan xodim yo'q");
        for (const id of ids) {
          if (e.ok[id]) continue;
          if (!isLinked(id)) { note.push(`${name(id)}: Telegram ulanmagan`); continue; }
          if ((e.tries[id] || 0) >= MAX_TRIES) { note.push(`${name(id)}: xabar yetib bormadi`); continue; }
          if (!open) continue;
          if (e.last[id] && nowM - e.last[id] < RETRY_MIN) continue;
          let ok = false;
          try { ok = await sendToEmployee(id, message(kind, o, days, now.date), extra); } catch { ok = false; }
          e.last[id] = nowM;
          if (ok) { e.ok[id] = at; sent++; } else { e.tries[id] = (e.tries[id] || 0) + 1; if (e.tries[id] >= MAX_TRIES) note.push(`${name(id)}: xabar yetib bormadi`); }
        }
        // hamma qabul qiluvchiga yetdi — hodisa (va undan oldingilari) yopiladi
        if (ids.length && ids.every((id) => e.ok[id])) { e.done = at; for (const k of todo) if (k !== kind) rec[k] = { ...(rec[k] || {}), done: `${at} (o'rniga ${kind})` }; }
        rec[kind] = e;
        sentMap[o.id] = rec;
        if (note.length) issues.push({ orderId: o.id, orderNumber: o.orderNumber || "", customer: o.customer || "", kind, notes: [...new Set(note)] });
      }
      const liveIds = new Set(orders.map((o) => o.id));
      for (const id of Object.keys(sentMap)) if (!liveIds.has(id)) delete sentMap[id];
      upsertStmt.run(KEY, JSON.stringify({ v: 2, sent: sentMap, issues: issues.slice(0, 50), checkedAt: at }));
      return { sent, waiting: !open, issues };
    } finally { busy = false; }
  }
  if (app && requireAuth) {
    // Sozlamalar kartasi: kimga boradi, kimda Telegram ulanmagan, qaysi buyurtmada muammo bor
    app.get("/api/order-remind/status", requireAuth, (req, res) => {
      if (req.user?.role !== "admin") return res.status(403).json({ error: "forbidden" });
      const settings = read("uvix:settings", {}) || {};
      const emps = (readEmployees() || []).filter(live);
      const st = read(KEY, null) || {};
      const bosses = new Set(bossIds(emps, settings));
      res.json({
        bosses: [...bosses],
        candidates: emps.filter((e) => e.role === "admin" || e.role === "manager").map((e) => ({ id: e.id, name: e.name, role: e.role, linked: !!isLinked(e.id), boss: bosses.has(e.id) })),
        issues: st.issues || [], checkedAt: st.checkedAt || "",
      });
    });
  }
  const timer = interval ? setInterval(() => check().catch((e) => console.error("Buyurtma eslatmasi:", e.message)), interval) : null;
  if (timer?.unref) timer.unref();
  return { check };
}

module.exports = { createOrderReminder, orderDue, dueEvents, inWindow, message, recipients, bossIds, remindDay, startDay, prepLines, DEFAULT_DAYS };
