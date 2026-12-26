// tg-group.js — 172: bot xabarlari mavzuli guruhga («UVIX Ish»): har mavzu o'z bo'limida, mayda xabarlar yig'ma xulosa,
// 22:00–08:00 jim («Tun xulosasi» 08:00 da), shoshilinchlari (tizim xatosi, ≥ 5 mln) darhol. Har xabar oxirida teglar.
// Ulash: bot guruhga admin qilinadi → guruhda /ulash (rahbar yozadi) → bot mavzularni o'zi yaratadi.
// Sozlama: uvix:tgGroup = { chatId, title, topics: { pul: threadId, … }, modes: { pul: "hourly", … }, quietFrom, quietTo, linkedAt, linkedBy }
// Navbat: uvix:tgGroupQueue = { [topic]: [{ at, cat, text, night }] }

const TOPICS = [
  { key: "pul", icon: "💼", name: "Pul", cats: ["payments", "expenses", "debts"] },
  { key: "orders", icon: "📦", name: "Buyurtmalar", cats: ["orders", "paint"] },
  { key: "tasks", icon: "✅", name: "Vazifalar", cats: ["tasks"] },
  { key: "att", icon: "🕒", name: "Davomat", cats: ["attendanceDaily", "attendanceAbsent", "attendanceReports"] },
  { key: "reports", icon: "📊", name: "Hisobotlar", cats: ["dailyReport", "monthlyReport"] },
  { key: "sys", icon: "⚙", name: "Tizim", cats: ["system", "backup"] },
];
const MODES = ["instant", "hourly", "3x", "2x", "off"];
// 185: «💵 Naqd pul» — bildirishnoma emas: rahbar / katta menejer shu mavzuda naqd kirim-chiqim yozadi (cash-bot.js)
const CASH_TOPIC = { key: "naqd", icon: "💵", name: "Naqd pul" };
const CASH_INTRO = "💵 <b>Naqd pul</b> — naqd kirim va chiqim shu yerda yoziladi (rahbar va katta menejer):\n"
  + "• <b>+250 000 Jahongir</b> yoki <b>+250 000 UV-…</b> — buyurtmaga to'lov\n• <b>-45 000 taksi</b> — rasxod\n• <b>+300 000</b> — boshqa kirim\n"
  + "• /menu — tugmalar: ➖ Rasxod · ➕ Prixod · 💵 Kassa\nYozuv darhol saqlanadi, ostida «↩ Bekor».";
// «🗓 Kunlik hisobot» — har kuni ertalab bitta qisqa xabar (daily-brief.js), o'z mavzusida; rejimi yo'q, vaqti briefAt
const BRIEF_TOPIC = { key: "brief", icon: "🗓", name: "Kunlik hisobot" };
const BRIEF_INTRO = "🗓 <b>Kunlik hisobot</b> — har kuni ertalab shu yerga bitta qisqa xabar keladi: kechagi kassa kirim-chiqimi, bugun topshiriladigan buyurtmalar, kim ishga keldi va kechikkan vazifalar.";
const DEFAULT_BRIEF_AT = "09:00";
const DEFAULT_MODES = { pul: "hourly", orders: "instant", tasks: "instant", att: "2x", reports: "instant", sys: "instant" };
const SLOTS = { "3x": ["09:00", "14:00", "19:00"], "2x": ["09:00", "18:00"] };
const CAT_TAG = { payments: "tolov", expenses: "rasxod", debts: "qarz", orders: "buyurtma", paint: "boyoq", attendanceDaily: "davomat", attendanceAbsent: "davomat", attendanceReports: "davomat", dailyReport: "hisobot", monthlyReport: "hisobot", system: "tizim", backup: "tizim", tasks: "vazifa" };
const URGENT_SUM = 5000000;
const topicOfCat = (cat) => TOPICS.find((t) => t.cats.includes(cat)) || null;

// ---- matn yordamchilari (test uchun eksport) ----
const stripTags = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const escHtml = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// Matndagi eng katta summa (1 200 000 / 1.200.000 / 1200000 so'm)
function maxAmount(text) {
  let m = 0;
  for (const x of stripTags(text).matchAll(/(\d{1,3}(?:[  .,]\d{3})+|\d{4,})(?:[.,]\d{1,2})?\s*(?:so'm|so‘m|sum|UZS)?/gi)) {
    const n = Number(x[1].replace(/[  .,]/g, ""));
    if (n > m && n < 1e13) m = n;
  }
  return m;
}
// Teg: apostrof va belgilar olib tashlanadi, so'zlar CamelCase (Telegram tegida ' bo'lmaydi)
function tagify(s) {
  const words = String(s || "").replace(/[ʻʼ'‘’`]/g, "").split(/[^0-9A-Za-zА-Яа-яЁёҚқҒғҲҳЎў]+/).filter(Boolean);
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join("").slice(0, 40);
}
function tagsFor(cat, text) {
  const plain = stripTags(text);
  const out = [];
  if (CAT_TAG[cat]) out.push(CAT_TAG[cat]);
  for (const m of plain.matchAll(/\b([A-Z]{2})-(\d{6})-(\d{3})\b/g)) out.push(`${m[1]}${m[2]}${m[3]}`);
  const cust = plain.match(/Mijoz:\s*([^\n]+)/);
  if (cust) { const t = tagify(cust[1].split(/[,·(]/)[0]); if (t && !/^\d/.test(t)) out.push(t); }
  return [...new Set(out.filter(Boolean))].slice(0, 6);
}
const withTags = (text, tags) => (tags.length ? `${text}\n${tags.map((t) => `#${t}`).join(" ")}` : text);
// Navbatdagi xabar → bitta qator: «💰 Yangi to'lov · Mijoz: X · Summa: …»
function compact(text) {
  const lines = stripTags(text).split("\n").map((x) => x.trim()).filter(Boolean);
  return escHtml(lines.slice(0, 5).join(" · ")).slice(0, 300);
}
const summaOf = (text) => { const m = stripTags(text).match(/Summa:\s*([\d  .,]+)/i); return m ? Number(m[1].replace(/[  .,]/g, "").replace(/\D/g, "")) || 0 : 0; };
const fmt = (n) => Math.round(n).toLocaleString("ru-RU").replace(/,/g, " ").replace(/ /g, " ");

function digestText(topic, items, title) {
  const head = `${topic.icon} <b>${escHtml(title)}</b>`;
  const body = items.slice(0, 40).map((x) => `• ${compact(x.text)}`).join("\n");
  const more = items.length > 40 ? `\n… yana ${items.length - 40} ta` : "";
  let tot = "";
  if (topic.key === "pul") {
    const inS = items.filter((x) => x.cat === "payments").reduce((s, x) => s + summaOf(x.text), 0);
    const outS = items.filter((x) => x.cat === "expenses").reduce((s, x) => s + summaOf(x.text), 0);
    if (inS || outS) tot = `\n<b>Jami</b> ${inS ? `+${fmt(inS)}` : ""}${inS && outS ? " / " : ""}${outS ? `−${fmt(outS)}` : ""}`;
  }
  const tags = [...new Set(items.flatMap((x) => tagsFor(x.cat, x.text)))].slice(0, 10);
  return withTags(`${head} · ${items.length} ta\n${body}${more}${tot}`, tags);
}

function inQuiet(hm, from, to) {
  if (!from || !to || from === to) return false;
  return from < to ? hm >= from && hm < to : hm >= from || hm < to;
}

function createTgGroup({ getStmt, upsertStmt, staffBot, readEmployees, nowTashkent }) {
  const readJson = (k, fb) => { try { const r = getStmt.get(k); return r ? JSON.parse(r.value) ?? fb : fb; } catch { return fb; } };
  // Alohida kalit (uvix:tgGroup) — ilova sozlamalarni butunlay qayta yozganda guruh ulanishi yo'qolmasin
  const cfg = () => {
    const g = readJson("uvix:tgGroup", {}) || {};
    return { ...g, modes: { ...DEFAULT_MODES, ...(g.modes || {}) }, quietFrom: g.quietFrom ?? "22:00", quietTo: g.quietTo ?? "08:00" };
  };
  const saveCfg = (patch) => {
    upsertStmt.run("uvix:tgGroup", JSON.stringify({ ...(readJson("uvix:tgGroup", {}) || {}), ...patch }));
    return cfg();
  };
  const active = () => { const g = cfg(); return !!(g.chatId && g.topics && Object.keys(g.topics).length && g.enabled !== false); };
  const queue = () => readJson("uvix:tgGroupQueue", {}) || {};
  const saveQueue = (q) => upsertStmt.run("uvix:tgGroupQueue", JSON.stringify(q));
  const now = () => nowTashkent(); // { date: "YYYY-MM-DD", hm: "HH:MM" }

  // queue: true — aloqa uzilsa navbatga (bir martalik xabarlar); yig'ma xulosaning o'z navbati bor
  async function sendTo(topicKey, text, { queue: q = false } = {}) {
    const g = cfg();
    const thread = g.topics?.[topicKey];
    if (!g.chatId) return false;
    try {
      const body = { chat_id: g.chatId, ...(thread ? { message_thread_id: thread } : {}), text, parse_mode: "HTML", disable_web_page_preview: true };
      if (q && staffBot.sendOrQueue) await staffBot.sendOrQueue(body); else await staffBot.api("sendMessage", body);
      return true;
    } catch (e) {
      console.error("Guruhga yuborib bo'lmadi:", e.message);
      if (e.code === 403 || /chat not found|kicked|not a member/i.test(e.message)) saveCfg({ enabled: false, problem: e.message, problemAt: new Date().toISOString() });
      return false;
    }
  }

  // Guruh bu turni oladimi? true — guruh hal qildi (shaxsiy chatga yuborilmaydi)
  function takes(cat) {
    if (!active()) return false;
    const t = topicOfCat(cat);
    return !!t;
  }
  function isUrgent(cat, text) { return cat === "system" || maxAmount(text) >= URGENT_SUM; }

  async function post(cat, text) {
    const t = topicOfCat(cat);
    if (!t || !active()) return false;
    const g = cfg();
    const mode = g.modes[t.key] || "instant";
    if (mode === "off") return true;
    const tagged = withTags(text, tagsFor(cat, text));
    if (isUrgent(cat, text)) return sendTo(t.key, cat === "system" ? tagged : `🔴 <b>Katta summa · darhol</b>\n${tagged}`, { queue: true });
    const { hm } = now();
    const night = inQuiet(hm, g.quietFrom, g.quietTo);
    if (mode === "instant" && !night) return sendTo(t.key, tagged, { queue: true });
    const q = queue();
    (q[t.key] = q[t.key] || []).push({ at: new Date().toISOString(), hm, cat, text, night });
    saveQueue(q);
    return true;
  }

  // Baza fayli rahbarga HAQIQATAN yetib borgandan keyin — guruhga qisqa tasdiq
  async function backupSaved(size) {
    const t = topicOfCat("backup");
    if (!active() || !t || cfg().modes[t.key] === "off") return false;
    return sendTo(t.key, withTags(`⚙ <b>Zaxira ✓</b> Baza saqlandi · ${(size / 1048576).toFixed(1)} MB`, ["tizim"]));
  }
  async function postDoc(cat, buffer, filename, caption) {
    if (!active()) return false;
    const t = topicOfCat(cat);
    if (!t) return false;
    const g = cfg();
    // Baza fayli guruhga hech qachon chiqmaydi — rahbarning shaxsiy chatiga (false). Fayl yetgach guruhga backupSaved() «✓» yozadi
    if (cat === "backup") return false;
    if (g.modes[t.key] === "off") return true;
    return staffBot.sendDocumentToChat(g.chatId, g.topics?.[t.key], buffer, filename, withTags(caption || "", tagsFor(cat, caption || "")));
  }

  // Navbatni yuborish: kunduzgilar — rejim vaqtida; tungilar — jim vaqt tugaganda «Tun xulosasi»
  async function flush(topicKey, { night = false, force = false } = {}) {
    const t = TOPICS.find((x) => x.key === topicKey);
    const q = queue();
    const list = (q[topicKey] || []).filter((x) => force || !!x.night === night);
    if (!t || !list.length) return 0;
    const g = cfg();
    const first = list[0].hm || "", last = now().hm;
    const title = night ? `Tun xulosasi · ${g.quietFrom}–${g.quietTo}` : `${t.name} · ${first}–${last}`;
    const ok = await sendTo(topicKey, digestText(t, list, title));
    if (ok) { const sent = new Set(list.map((x) => `${x.at}|${x.text}`)); const q2 = queue(); q2[topicKey] = (q2[topicKey] || []).filter((x) => !sent.has(`${x.at}|${x.text}`)); saveQueue(q2); }
    return ok ? list.length : 0;
  }
  // Ulangan guruhda «Kunlik hisobot» mavzusi bo'lmasa — o'zi yaratadi (soatiga bir urinish)
  let briefTry = 0;
  async function ensureBriefTopic() {
    const g = cfg();
    if (!active() || g.topics?.[BRIEF_TOPIC.key] || Date.now() - briefTry < 3600000) return false;
    briefTry = Date.now();
    try {
      const r = await staffBot.api("createForumTopic", { chat_id: g.chatId, name: `${BRIEF_TOPIC.icon} ${BRIEF_TOPIC.name}` });
      saveCfg({ topics: { ...(cfg().topics || {}), [BRIEF_TOPIC.key]: r.message_thread_id } });
      await sendTo(BRIEF_TOPIC.key, BRIEF_INTRO);
      return true;
    } catch (e) { console.error("«Kunlik hisobot» mavzusini yaratib bo'lmadi:", e.message); return false; }
  }
  const briefCfg = () => {
    const g = cfg();
    return { ready: active() && !!g.topics?.[BRIEF_TOPIC.key], on: g.briefOn !== false, at: g.briefAt || DEFAULT_BRIEF_AT, quiet: (hm) => inQuiet(hm, g.quietFrom, g.quietTo) };
  };
  const sendBrief = (text) => (briefCfg().ready ? sendTo(BRIEF_TOPIC.key, text) : Promise.resolve(false));
  // Ulangan guruhda «Naqd pul» mavzusi bo'lmasa — o'zi yaratadi (soatiga bir urinish)
  let cashTry = 0;
  async function ensureCashTopic() {
    const g = cfg();
    if (!active() || g.topics?.[CASH_TOPIC.key] || Date.now() - cashTry < 3600000) return false;
    cashTry = Date.now();
    try {
      const r = await staffBot.api("createForumTopic", { chat_id: g.chatId, name: `${CASH_TOPIC.icon} ${CASH_TOPIC.name}` });
      saveCfg({ topics: { ...(cfg().topics || {}), [CASH_TOPIC.key]: r.message_thread_id } });
      await sendTo(CASH_TOPIC.key, CASH_INTRO);
      return true;
    } catch (e) { console.error("«Naqd pul» mavzusini yaratib bo'lmadi:", e.message); return false; }
  }
  const isCashThread = (chatId, thread) => { const g = cfg(); return active() && String(g.chatId) === String(chatId) && !!thread && Number(g.topics?.[CASH_TOPIC.key]) === Number(thread); };

  let lastTick = "";
  async function tick() {
    if (!active()) return;
    ensureCashTopic().catch(() => {});
    ensureBriefTopic().catch(() => {});
    const { date, hm } = now();
    const key = `${date} ${hm}`;
    if (key === lastTick) return;
    lastTick = key;
    const g = cfg();
    const night = inQuiet(hm, g.quietFrom, g.quietTo);
    for (const t of TOPICS) {
      const mode = g.modes[t.key];
      if (hm === g.quietTo) await flush(t.key, { night: true });
      if (night) continue;
      if (mode === "hourly" && hm.endsWith(":00")) await flush(t.key);
      else if (SLOTS[mode]?.includes(hm)) await flush(t.key);
      else if (mode === "instant" || mode === "off") { const q = queue(); if ((q[t.key] || []).some((x) => !x.night)) await flush(t.key); }
    }
  }

  // ---- /ulash guruhda ----
  async function onGroup({ msg, empId }) {
    const text = String(msg.text || "").trim();
    const cmd = (text.match(/^\/(\w+)(?:@\w+)?/) || [])[1];
    if (!cmd || !["ulash", "uzish", "holat"].includes(cmd)) return;
    const chatId = String(msg.chat.id);
    const reply = (t) => staffBot.api("sendMessage", { chat_id: chatId, ...(msg.message_thread_id ? { message_thread_id: msg.message_thread_id } : {}), text: t, parse_mode: "HTML" }).catch(() => {});
    const emp = empId && (readEmployees() || []).find((e) => e.id === empId);
    if (!emp || emp.role !== "admin") return reply("Bu buyruq faqat UVIX rahbari uchun. Avval botga shaxsan /start yozib, UVIX'ga ulangan bo'ling.");
    if (cmd === "holat") { const g = cfg(); return reply(g.chatId === chatId ? `✅ Guruh ulangan · mavzular: ${Object.keys(g.topics || {}).length}` : "Bu guruh UVIX'ga ulanmagan. /ulash yozing."); }
    if (cmd === "uzish") {
      if (cfg().chatId !== chatId) return reply("Bu guruh ulanmagan.");
      saveCfg({ chatId: "", topics: {}, enabled: false });
      return reply("Guruh uzildi — xabarlar yana shaxsiy chatga keladi.");
    }
    if (!msg.chat.is_forum) return reply("Avval guruhda <b>Mavzular</b>ni yoqing: Guruh sozlamalari → Topics. Keyin /ulash ni qayta yozing.");
    const topics = { ...(cfg().chatId === chatId ? cfg().topics || {} : {}) };
    try {
      for (const t of [...TOPICS, CASH_TOPIC, BRIEF_TOPIC]) {
        if (topics[t.key]) continue;
        const r = await staffBot.api("createForumTopic", { chat_id: chatId, name: `${t.icon} ${t.name}` });
        topics[t.key] = r.message_thread_id;
      }
    } catch (e) {
      return reply(`Mavzu yaratib bo'lmadi: ${escHtml(e.message)}.\nBotni guruhga <b>admin</b> qiling («Mavzularni boshqarish» huquqi bilan) va /ulash ni qayta yozing.`);
    }
    saveCfg({ chatId, title: msg.chat.title || "", topics, enabled: true, problem: "", linkedAt: new Date().toISOString(), linkedBy: emp.name });
    for (const t of TOPICS) await sendTo(t.key, `${t.icon} <b>${t.name}</b> — UVIX xabarlari shu yerga keladi.`);
    await sendTo(CASH_TOPIC.key, CASH_INTRO);
    await sendTo(BRIEF_TOPIC.key, BRIEF_INTRO);
    return reply(`✅ <b>${escHtml(msg.chat.title || "Guruh")}</b> UVIX'ga ulandi — ${TOPICS.length} ta mavzu. Tartibni UVIX'da sozlang: Sozlamalar → Integratsiyalar → Telegram guruh.`);
  }
  staffBot.onGroup?.(onGroup);

  const state = () => {
    const g = cfg();
    const q = queue();
    return {
      connected: active(), chatId: g.chatId || "", title: g.title || "", linkedAt: g.linkedAt || "", linkedBy: g.linkedBy || "", problem: g.enabled === false && g.problem ? g.problem : "",
      quietFrom: g.quietFrom, quietTo: g.quietTo,
      topics: TOPICS.map((t) => ({ key: t.key, icon: t.icon, name: t.name, mode: g.modes[t.key], thread: g.topics?.[t.key] || null, queued: (q[t.key] || []).length })),
      modes: MODES,
      cash: !!g.topics?.[CASH_TOPIC.key],
      brief: { topic: !!g.topics?.[BRIEF_TOPIC.key], on: g.briefOn !== false, at: g.briefAt || DEFAULT_BRIEF_AT },
    };
  };
  function register(app, { requireAuth, requireAdmin }) {
    app.get("/api/tg-group", requireAuth, requireAdmin, (req, res) => res.json(state()));
    app.patch("/api/tg-group", requireAuth, requireAdmin, (req, res) => {
      const b = req.body || {};
      const patch = {};
      if (b.modes && typeof b.modes === "object") { const m = { ...(cfg().modes) }; for (const [k, v] of Object.entries(b.modes)) if (TOPICS.some((t) => t.key === k) && MODES.includes(v)) m[k] = v; patch.modes = m; }
      const hmOk = (v) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
      if ("quietFrom" in b) patch.quietFrom = hmOk(b.quietFrom) ? b.quietFrom : "";
      if ("quietTo" in b) patch.quietTo = hmOk(b.quietTo) ? b.quietTo : "";
      if ("briefAt" in b && hmOk(b.briefAt)) patch.briefAt = b.briefAt;
      if ("briefOn" in b) patch.briefOn = b.briefOn !== false;
      saveCfg(patch);
      res.json(state());
    });
    app.post("/api/tg-group/disconnect", requireAuth, requireAdmin, (req, res) => { saveCfg({ chatId: "", topics: {}, enabled: false }); res.json(state()); });
    app.post("/api/tg-group/test", requireAuth, requireAdmin, async (req, res) => {
      if (!active()) return res.status(400).json({ error: "not_connected", message: "Guruh ulanmagan" });
      const ok = await sendTo("sys", withTags("⚙ <b>Sinov xabari</b> — UVIX guruhi ishlayapti ✓", ["tizim"]));
      res.json({ ok });
    });
  }

  staffBot.onGroupCash?.(isCashThread);
  return { takes, post, postDoc, backupSaved, tick, flush, register, state, onGroup, cfg, ensureCashTopic, isCashThread, ensureBriefTopic, briefCfg, sendBrief };
}

module.exports = { createTgGroup, CASH_TOPIC, BRIEF_TOPIC, TOPICS, DEFAULT_MODES, maxAmount, tagsFor, tagify, digestText, inQuiet, topicOfCat };
