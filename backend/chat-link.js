// chat-link.js — 184: mijozni (CRM lidi) Telegram chatiga bog'lash.
//  • @username bo'lsa — Telegram'dan topib darhol bog'lanadi; topilmasa — o'sha odam birinchi yozganda (onIncoming).
//  • Username yo'q — ismi mos chatlar va so'nggi yozishganlar ro'yxati (bot tugmalari / CRM oynasi), yoki telefon.
//  • Bitta chat — bitta mijoz: chat boshqa lidga bog'langan bo'lsa, ko'chirilmaydi (xato).
//  • Pulga tegmaydi: faqat lid.telegramChatId (va bo'sh bo'lsa username/telefon) yoziladi.
const crypto = require("crypto");

const okChat = (id) => /^(on:)?-?\d{1,20}$/.test(String(id || ""));
const norm = (s) => String(s || "").toLowerCase().replace(/[‘’ʻʼ`´']/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
const tgKey = (u) => String(u || "").replace(/^@/, "").toLowerCase().trim();
const phoneKey = (p) => { const d = String(p || "").replace(/\D/g, ""); return d.length >= 7 ? d.slice(-9) : ""; };
const lineOfChat = (id) => (String(id).startsWith("on:") ? "UVONYX" : "UVIXPRINT");

// Ism o'xshashligi: to'liq mos 3, bitta so'z mos 2, boshlanishi mos 1
function nameScore(a, b) {
  const x = norm(a), y = norm(b);
  if (!x || !y) return 0;
  if (x === y) return 3;
  const xs = x.split(" "), ys = y.split(" ");
  if (xs.some((w) => w.length >= 3 && ys.includes(w))) return 2;
  if (xs.some((w) => w.length >= 3 && ys.some((v) => v.startsWith(w) || w.startsWith(v)))) return 1;
  return 0;
}

function createChatLink({ read, write, summaries, resolveUsername, now = () => new Date(), audit = () => {}, onLinked = () => {} }) {
  const leads = () => { const v = read("uvix:leads", []); return Array.isArray(v) ? v : []; };
  const contacts = () => read("uvix:telegramContacts", {}) || {};
  const linkedChats = (ls = leads()) => new Set(ls.filter((l) => l && !l.deletedAt && l.telegramChatId).map((l) => String(l.telegramChatId)));

  // Bog'lanmagan chatlar: { byName, recent } — name bo'yicha mosi va so'nggi 24 soatda yozganlar
  function candidates({ name = "", lines = null, limit = 4 } = {}) {
    const ct = contacts();
    const taken = linkedChats();
    const all = [];
    for (const [chatId, s] of summaries()) {
      if (taken.has(chatId) || !okChat(chatId) || (lines && !lines.includes(lineOfChat(chatId)))) continue;
      const msgs = s.recent || [];
      const last = msgs[msgs.length - 1];
      const info = ct[chatId] || {};
      all.push({ chatId, name: info.name || `Chat ${chatId}`, username: info.username || "", phone: info.phone || "", lastDate: last?.date || s.lastIn || null, lastText: String(last?.text || "").slice(0, 60), lastOut: !!last?.out });
    }
    all.sort((a, b) => String(b.lastDate || "").localeCompare(String(a.lastDate || "")));
    const byName = name ? all.map((c) => ({ c, s: nameScore(name, c.name) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.c).slice(0, limit) : [];
    const since = now().getTime() - 36 * 3600000;
    const recent = all.filter((c) => !byName.includes(c) && Date.parse(c.lastDate || 0) >= since).slice(0, limit);
    return { byName, recent };
  }

  function findByPhone(phone, lines = null) {
    const k = phoneKey(phone);
    if (!k) return null;
    const taken = linkedChats();
    for (const [chatId, info] of Object.entries(contacts())) {
      if (taken.has(chatId) || (lines && !lines.includes(lineOfChat(chatId)))) continue;
      if (phoneKey(info?.phone) === k) return { chatId, name: info.name || chatId, phone: info.phone };
    }
    return null;
  }

  function link(leadId, chatId, user, { phone } = {}) {
    chatId = String(chatId || "");
    if (!okChat(chatId)) throw Object.assign(new Error("Chat noto'g'ri"), { status: 400 });
    const ls = leads();
    const lead = ls.find((l) => l && l.id === leadId && !l.deletedAt);
    if (!lead) throw Object.assign(new Error("Mijoz topilmadi"), { status: 404 });
    const other = ls.find((l) => l && !l.deletedAt && l.id !== leadId && String(l.telegramChatId || "") === chatId);
    if (other) throw Object.assign(new Error(`Bu chat allaqachon «${other.customer}» ga bog'langan`), { status: 409, code: "taken" });
    const info = contacts()[chatId] || {};
    const prev = lead.telegramChatId || null;
    lead.telegramChatId = chatId;
    if (!lead.telegramUsername && info.username) lead.telegramUsername = info.username;
    if (!lead.phone && (phone || info.phone)) lead.phone = `+${String(phone || info.phone).replace(/\D/g, "")}`;
    delete lead.tgPending;
    lead.updatedAt = now().toISOString();
    write("uvix:leads", ls);
    audit(user?.name || "Tizim", `Mijoz Telegram chatiga bog'landi: ${lead.customer} ↔ ${info.name || chatId}`);
    try { onLinked(lead); } catch (e) { console.error("Chat bog'langandan keyin:", e.message); }
    return { lead, prev };
  }
  function unlink(leadId, user) {
    const ls = leads();
    const lead = ls.find((l) => l && l.id === leadId && !l.deletedAt);
    if (!lead) throw Object.assign(new Error("Mijoz topilmadi"), { status: 404 });
    const was = lead.telegramChatId;
    lead.telegramChatId = null;
    lead.updatedAt = now().toISOString();
    write("uvix:leads", ls);
    audit(user?.name || "Tizim", `Mijoz Telegram chatidan uzildi: ${lead.customer}${was ? ` (${was})` : ""}`);
    return lead;
  }
  // Bot/CRM'da ochilgan, lekin hali chatsiz mijoz uchun: «yozganda bog'lansin» (username yoki telefon bo'yicha)
  function markPending(leadId, { username, phone } = {}) {
    const ls = leads();
    const lead = ls.find((l) => l && l.id === leadId);
    if (!lead) return null;
    if (username && !lead.telegramUsername) lead.telegramUsername = tgKey(username);
    if (phone && !lead.phone) lead.phone = `+${String(phone).replace(/\D/g, "")}`;
    lead.tgPending = true;
    write("uvix:leads", ls);
    return lead;
  }
  // @username → Telegram'dan qidirib bog'lash. { linked: lead } | { pending: true }
  async function linkByUsername(leadId, username, user, lines = null) {
    const u = tgKey(username);
    if (!u) return { pending: false };
    // avval saqlangan kontaktlardan
    for (const [chatId, info] of Object.entries(contacts())) {
      if (tgKey(info?.username) === u && (!lines || lines.includes(lineOfChat(chatId))) && !linkedChats().has(chatId)) return { linked: link(leadId, chatId, user).lead };
    }
    let found = null;
    try { found = resolveUsername ? await resolveUsername(u, lines) : null; } catch { found = null; }
    if (found && !linkedChats().has(String(found))) return { linked: link(leadId, String(found), user).lead };
    markPending(leadId, { username: u });
    return { pending: true };
  }
  // Kiruvchi xabar: chat hech kimga bog'lanmagan bo'lsa — kutib turgan (tgPending) lid username yoki telefon bo'yicha
  function onIncoming(chatId, { username, phone } = {}) {
    chatId = String(chatId);
    const ls = leads();
    if (ls.some((l) => l && !l.deletedAt && String(l.telegramChatId || "") === chatId)) return null;
    const u = tgKey(username), p = phoneKey(phone);
    const lead = ls.find((l) => l && !l.deletedAt && !l.telegramChatId && ((u && tgKey(l.telegramUsername) === u) || (l.tgPending && p && phoneKey(l.phone) === p)));
    if (!lead) return null;
    return link(lead.id, chatId, { name: "Telegram (avto)" }).lead;
  }
  // Buyurtmasi bor, lekin lidi yo'q mijozga — lid ochib bog'lash
  function linkCustomer({ customer, orderId, phone }, chatId, user) {
    const ls = leads();
    const lead = { id: crypto.randomUUID(), customer: String(customer || "Mijoz").slice(0, 120), phone: phone || "", source: "Telegram", estimatedValue: 0, manager: "", notes: "", stage: orderId ? "won" : "new",
      orderId: orderId || null, createdBy: user?.name || "", createdAt: now().toISOString() };
    write("uvix:leads", [lead, ...ls]);
    try { return link(lead.id, chatId, user).lead; } catch (e) { write("uvix:leads", ls); throw e; }
  }
  return { candidates, findByPhone, link, unlink, markPending, linkByUsername, onIncoming, linkCustomer, nameScore };
}

function registerChatLink(app, { chatLink, requireAuth, requireStaff, chatAllowed = () => true }) {
  const send = (res, fn) => { try { res.json(fn()); } catch (e) { res.status(e.status || 500).json({ error: e.code || "error", message: e.message }); } };
  app.post("/api/chat-link/link", requireAuth, requireStaff, (req, res) => {
    const chatId = String(req.body?.chatId || "");
    if (!chatAllowed(req, chatId)) return res.status(404).json({ error: "not_found", message: "Suhbat topilmadi" });
    send(res, () => ({ lead: req.body?.leadId ? chatLink.link(String(req.body.leadId), chatId, req.user).lead : chatLink.linkCustomer({ customer: req.body?.customer, orderId: req.body?.orderId, phone: req.body?.phone }, chatId, req.user) }));
  });
  app.post("/api/chat-link/unlink", requireAuth, requireStaff, (req, res) => send(res, () => ({ lead: chatLink.unlink(String(req.body?.leadId || ""), req.user) })));
}

module.exports = { createChatLink, registerChatLink, nameScore };
