// card-feed.js — shaxsiy karta (Uzcard/Humo) kirim-chiqimi: CardXabar botining Telegram xabarlaridan.
//
// Qanday ishlaydi:
//   • CRM'ga ulangan Telegram akkaunt(lar)da CardXabar bot chati bo'lsa — har yangi xabar shu yerga keladi
//     (telegram-userbot.js → onBotMessage), summa/kirim-chiqim/joy/vaqt/qoldiq ajratib olinadi.
//   • Ulanganda va «Yangilash» bosilganda — chatning oxirgi xabarlari qayta o'qiladi (o'tkazib yuborilgan bo'lsa).
//   • Faqat rahbar (admin) ko'radi: bu shaxsiy karta.
//
// Xabar formati (CardXabar):
//   🔴 Platezh
//   ➖ 2 022 000.00 UZS
//   💳 ***8313
//   📍 ATB HAMKORBANK PAYME AJ, UZ
//   🕓 24.10.26 12:19
//   💵 250 539.19 UZS
//
// Saqlash (ichki kalit, KV orqali o'qib/yozib bo'lmaydi):
//   uvix:cardTx — { items: [...], meta: { [line]: { chatId, name, found, lastSyncAt, error } } }
//   uvix:cardTgSession — karta uchun alohida ulangan shaxsiy Telegram akkaunt sessiyasi (line = "CARD").
//     U faqat bot xabarlarini o'qiydi (botsOnly): odamlar bilan yozishmalar CRM'ga tushmaydi.
// Bu faylda fs yo'q.

const { holders, heldMsg } = require("./card-link");
const KEY = "uvix:cardTx";
const SESSION_KEY = "uvix:cardTgSession";
const CARD = "CARD";
const MAX_ITEMS = 5000;
const BOT_MATCH = /card\s*xabar/i;

// ---------------- Xabarni tahlil qilish ----------------
const MONEY_RE = /([+\-−–]?\s*\d[\d\s  ]*(?:[.,]\d{1,2})?)\s*(UZS|USD|EUR|RUB|so'?m|сум)\b/i;

function toNumber(s) {
  let t = String(s).replace(/[\s  ]/g, "").replace(/[−–]/g, "-");
  if (/,\d{1,2}$/.test(t) && !t.includes(".")) t = t.replace(",", ".");
  t = t.replace(/,/g, "");
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}
const stripLead = (line) => line.replace(/^[^\p{L}\p{N}*+\-−–]+/u, "").trim();

const IN_WORDS = /popoln|zachisl|postupl|vozvrat|otmena|kirim|to['ʻ’]?ldir|qaytar|пополн|зачисл|поступл|возврат|отмена/i;
const OUT_WORDS = /platezh|spisan|oplata|pokupk|snyat|perevod\s+s\s+kart|to['ʻ’]?lov|yechib|платеж|списан|оплата|покупк|снят/i;

/**
 * CardXabar xabaridan kirim/chiqim ma'lumotini ajratadi. Tranzaksiya bo'lmasa (reklama, hisobot) — null.
 * @returns {{kind, dir: "in"|"out", amount, currency, card, merchant, at, balance}|null}
 */
function parseCardXabar(text) {
  const raw = String(text || "").replace(/\r/g, "");
  const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return null;

  let amount = null, currency = "UZS", dir = null, balance = null, amountLine = -1;
  lines.forEach((l, i) => {
    const m = l.match(MONEY_RE);
    if (!m) return;
    if (amountLine === -1) {
      amountLine = i;
      const v = toNumber(m[1]);
      amount = v == null ? null : Math.abs(v);
      currency = /so'?m|сум/i.test(m[2]) ? "UZS" : m[2].toUpperCase();
      if (/➖|^\s*[-−–]/.test(l) || /^[-−–]/.test(m[1].trim())) dir = "out";
      else if (/➕|^\s*\+/.test(l) || /^\+/.test(m[1].trim())) dir = "in";
    } else if (balance == null) {
      balance = toNumber(m[1]);
    }
  });
  if (!amount) return null;

  const head = lines[0];
  const kind = stripLead(head).slice(0, 60);
  if (!dir) {
    if (/🟢|✅|🟩/.test(head) || IN_WORDS.test(kind)) dir = "in";
    else if (/🔴|❌|🟥/.test(head) || OUT_WORDS.test(kind)) dir = "out";
  }
  if (!dir) return null;

  const cardM = raw.match(/\*{2,}\s?(\d{4})/);
  const timeM = raw.match(/(\d{2})\.(\d{2})\.(\d{2}|\d{4})\s+(\d{1,2}):(\d{2})/);
  let at = null;
  if (timeM) {
    const yy = timeM[3].length === 2 ? `20${timeM[3]}` : timeM[3];
    const d = new Date(`${yy}-${timeM[2]}-${timeM[1]}T${timeM[4].padStart(2, "0")}:${timeM[5]}:00+05:00`);
    if (!Number.isNaN(d.getTime())) at = d.toISOString();
  }
  // Joy: 📍 belgili qator; bo'lmasa — summa, karta, vaqt va qoldiq emas birinchi qator
  let merchant = "";
  const pin = lines.find((l) => /📍/.test(l));
  if (pin) merchant = stripLead(pin);
  else {
    const cand = lines.slice(1).find((l, i) => i + 1 !== amountLine && !MONEY_RE.test(l) && !/\*{2,}\d{4}/.test(l) && !/\d{2}\.\d{2}\.\d{2}/.test(l));
    if (cand) merchant = stripLead(cand);
  }
  if (!cardM && !at) return null;
  return { kind, dir, amount, currency, card: cardM ? cardM[1] : "", merchant: merchant.slice(0, 120), at, balance };
}

// Joy nomini solishtirish uchun: «KORZINKA, UZ» = «korzinka»
function normMerchant(m) { return String(m || "").toLowerCase().replace(/,?\s*(uz|uzb|uzbekistan)\s*$/i, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 80); }
const rid = () => require("crypto").randomBytes(6).toString("hex") + Date.now().toString(36).slice(-4);

// ---------------- Saqlash va API ----------------
module.exports = function registerCardFeed(app, { getStmt, upsertStmt, deleteKey, requireAuth, requireAdmin, bots: crmBots, cardBot, cardLogin, cardSlots: slotsIn, readCreds }) {
  // crmBots: [{ line, bot }] — CRM chatlari uchun ulangan Telegram akkauntlar (ular orqali ham CardXabar o'qiladi)
  // Karta uchun alohida shaxsiy akkauntlar (171): cardSlots — [{ id: "CARD", bot, login }, { id: "CARD2", bot, login }]
  //   (eski: cardBot / cardLogin — bitta slot "CARD"). Sessiya: CARD → uvix:cardTgSession, CARD2 → uvix:cardTgSession:CARD2
  const cardSlots = (slotsIn && slotsIn.length ? slotsIn : cardBot ? [{ id: CARD, bot: cardBot, login: cardLogin }] : [])
    .map((x) => ({ ...x, key: x.id === CARD ? SESSION_KEY : `${SESSION_KEY}:${x.id}`, expired: null }));
  const slotOf = (id) => cardSlots.find((x) => x.id === (id || CARD)) || null;
  const bots = [...crmBots, ...cardSlots.map((x) => ({ line: x.id, bot: x.bot }))];
  function read() {
    try {
      const v = JSON.parse(getStmt.get(KEY)?.value || "{}");
      return { items: Array.isArray(v.items) ? v.items : [], meta: v.meta && typeof v.meta === "object" ? v.meta : {}, rules: Array.isArray(v.rules) ? v.rules : [], cards: v.cards && typeof v.cards === "object" && !Array.isArray(v.cards) ? v.cards : {} };
    } catch { return { items: [], meta: {}, rules: [], cards: {} }; }
  }
  function write(state) {
    state.items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    if (state.items.length > MAX_ITEMS) state.items.length = MAX_ITEMS;
    upsertStmt.run(KEY, JSON.stringify(state));
  }
  const sigOf = (p) => [p.card, p.at, p.dir, p.amount, p.balance].join("|");

  // ---------------- 169: avto-qoidalar ----------------
  // state.rules: [{ id, match, title, act: "personal"|"expense", category, subcategory, line, paidFrom, n, createdAt, createdBy }]
  // Faqat chiqimlar: shu joydagi (merchant) yangi to'lov navbatga tushmay o'zi belgilanadi (shaxsiy yoki rasxod).
  const rules = (state) => (Array.isArray(state.rules) ? state.rules : (state.rules = []));
  const tashDate = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  function applyRule(state, it) {
    if (it.dir !== "out" || it.personal || it.txId || it.orderId) return null;
    const key = normMerchant(it.merchant);
    if (!key) return null;
    const r = rules(state).find((x) => x.match === key);
    if (!r) return null;
    if (r.act === "personal") it.personal = true;
    else if (r.act === "expense") {
      const tx = { id: rid(), type: "chiqim", date: tashDate(it.at || Date.now()), amount: Math.round(it.amount), paymentType: "karta",
        category: r.category || "Boshqa", subcategory: r.subcategory || "", line: r.line || "common", ...(r.line === "common" && r.paidFrom ? { paidFrom: r.paidFrom } : {}),
        note: `${it.merchant || "Karta"}${it.card ? ` · karta ••${it.card}` : ""}`, createdBy: "Avto-qoida", createdAt: new Date().toISOString(), source: "card-rule" };
      let txs = []; try { txs = JSON.parse(getStmt.get("uvix:transactions")?.value || "[]"); } catch { txs = []; }
      upsertStmt.run("uvix:transactions", JSON.stringify([tx, ...(Array.isArray(txs) ? txs : [])]));
      it.txId = tx.id; it.txIds = [tx.id]; it.label = [tx.category, tx.subcategory].filter(Boolean).join(" / ");
    } else return null;
    it.auto = r.id; it.updatedAt = new Date().toISOString(); it.updatedBy = "Avto-qoida";
    r.n = (r.n || 0) + 1; r.lastAt = it.updatedAt;
    return r;
  }

  // Bir nechta xabarni qo'shadi (takrorlarini o'tkazib yuboradi). Qaytaradi: nechta yangi qo'shildi.
  // old — tarixdan o'qilgan eski xabarlar: avto-qoida ishlamaydi (rasxodga o'zi yozilmaydi) va «Belgilash kerak» navbatiga tushmaydi.
  function ingest(state, line, chatId, msgs, { old = false } = {}) {
    const ids = new Set(state.items.map((x) => x.id));
    const sigs = new Set(state.items.map((x) => x.sig));
    const excel = state.items.filter((x) => x.source === "payme-excel" && !x.tgId); // «Karta rasxodlari»dan qo'lda qo'shilganlar
    let added = 0;
    for (const m of msgs) {
      const p = parseCardXabar(m.text);
      if (!p) continue;
      const id = `${line}:${chatId}:${m.tgId}`;
      const sig = sigOf({ ...p, at: p.at || m.date });
      if (ids.has(id) || sigs.has(sig)) continue;
      ids.add(id); sigs.add(sig);
      // Shu to'lov Payme Excel'dan qo'shilgan bo'lsa — yangi yozuv ochilmaydi, xabar o'shanga ulanadi (ikki marta sanalmaydi)
      const at = Date.parse(p.at || m.date), gap = (x) => Math.abs(Date.parse(x.at) - at);
      const twin = excel.filter((x) => !x.tgId && x.dir === p.dir && Math.round(x.amount) === Math.round(p.amount) && (p.currency || "UZS") === "UZS" && (!x.card || !p.card || x.card === p.card) && gap(x) <= 30 * 60e3).sort((a, b) => gap(a) - gap(b))[0];
      if (twin) { Object.assign(twin, { tgId: m.tgId, msgAt: m.date, sig, balance: p.balance, card: twin.card || p.card }); continue; }
      const item = { id, line, tgId: m.tgId, ...p, at: p.at || m.date, msgAt: m.date, sig, receivedAt: new Date().toISOString(), ...(old ? { old: true, seen: true } : {}) };
      state.items.push(item);
      if (!old) try { applyRule(state, item); } catch (e) { console.error("Karta avto-qoidasi:", e.message); }
      added++;
    }
    return added;
  }

  // Real vaqt: bot xabari keldi
  function onBotMessage(line) {
    return (m) => {
      if (!BOT_MATCH.test(m.username) && !BOT_MATCH.test(m.name)) return;
      try {
        const state = read();
        state.meta[line] = { ...(state.meta[line] || {}), chatId: m.chatId, name: m.name, found: true, lastMsgAt: m.date };
        ingest(state, line, m.chatId, [m]);
        write(state);
      } catch (e) { console.error("CardXabar xabarini saqlashda xato:", e.message); }
    };
  }

  // Tarix: chatning oxirgi xabarlarini qayta o'qish
  async function sync(line, limit = 300) {
    const entry = bots.find((b) => b.line === line);
    if (!entry || !entry.bot.isConnected()) return { line, connected: false, added: 0 };
    let state;
    try {
      const chat = await entry.bot.fetchBotChat(BOT_MATCH, { limit });
      state = read(); // kutish paytida kelgan xabar, qo'yilgan belgi yoki ikkinchi akkaunt yozgani yo'qolmasin
      if (!chat) {
        state.meta[line] = { ...(state.meta[line] || {}), found: false, lastSyncAt: new Date().toISOString(), error: null };
        write(state);
        return { line, connected: true, found: false, added: 0 };
      }
      const added = ingest(state, line, chat.chatId, chat.messages);
      state.meta[line] = { ...(state.meta[line] || {}), chatId: chat.chatId, name: chat.name, found: true, lastSyncAt: new Date().toISOString(), error: null };
      write(state);
      return { line, connected: true, found: true, added };
    } catch (e) {
      state = read();
      state.meta[line] = { ...(state.meta[line] || {}), lastSyncAt: new Date().toISOString(), error: e.message };
      write(state);
      return { line, connected: true, found: !!state.meta[line].found, added: 0, error: e.message };
    }
  }
  const syncAll = () => Promise.all(bots.map((b) => sync(b.line)));

  // Eski xabarlar: oxirgi 300 tadan oldingilari ham bir marta, chat boshigacha o'qiladi (joy tugasa — yangilari ustun).
  // Hech qaysi kitobga yozilmaydi: rasxod ham, to'lov ham ochilmaydi, faqat Pul → karta tarixida va sverkada ko'rinadi.
  const reading = new Set();
  async function history(line) {
    const entry = bots.find((b) => b.line === line);
    if (!entry?.bot.isConnected() || !entry.bot.fetchBotHistory || reading.has(line) || read().meta[line]?.history?.done) return null;
    reading.add(line);
    try {
      const r = await entry.bot.fetchBotHistory(BOT_MATCH, { max: 20000 });
      if (!r) return null;
      const state = read();
      const room = Math.max(0, MAX_ITEMS - 500 - state.items.length); // 500 — yangi xabarlar uchun zaxira
      const good = [], odd = [];
      for (const m of r.messages) { const p = parseCardXabar(m.text); if (p) good.push({ m, at: p.at || m.date }); else if (MONEY_RE.test(m.text || "")) odd.push(m); }
      good.sort((a, b) => String(b.at).localeCompare(String(a.at)));
      // joyga sig'adigan eng yangilari: takrorlar joy olmaydi, shuning uchun bo'lib-bo'lib qo'shamiz
      let added = 0, i = 0;
      for (; i < good.length && added < room; i += 100) added += ingest(state, line, r.chatId, good.slice(i, i + Math.min(100, room - added)).map((x) => x.m), { old: true });
      const taken = good.slice(0, Math.min(i, good.length));
      const h = { done: true, at: new Date().toISOString(), scanned: r.messages.length, parsed: good.length, added, unread: odd.length, oldest: taken.length ? taken[taken.length - 1].at : null, full: r.end && taken.length === good.length };
      state.meta[line] = { ...(state.meta[line] || {}), history: h };
      write(state);
      console.log(`CardXabar tarixi (${line}): ${h.scanned} xabar o'qildi, ${h.parsed} to'lov, ${added} yangi, ${h.unread} tushunilmagan, eng eskisi ${h.oldest || "-"}, oxirigacha: ${h.full ? "ha" : "yo'q"}`);
      return h;
    } finally { reading.delete(line); }
  }
  // Ulangandan keyin: avval oxirgi xabarlar (qoidalar bilan, avvalgidek), keyin eskilari
  const syncThenHistory = (line) => sync(line).then(async (r) => { if (r?.found) await history(line); return r; });

  // ---------------- Karta uchun shaxsiy Telegram akkauntlar (slotlar) ----------------
  function readSession(sl) {
    try { return JSON.parse(getStmt.get(sl.key)?.value || "null"); } catch { return null; }
  }
  async function connectSlot(sl) {
    const saved = readSession(sl);
    const creds = readCreds();
    if (!saved?.session || !creds.apiId || !creds.apiHash) return { ok: false, error: "Karta uchun akkaunt ulanmagan" };
    const settings = { telegramUserApiId: saved.apiId || creds.apiId, telegramUserApiHash: saved.apiHash || creds.apiHash };
    const r = await sl.bot.connectFromSettings(settings, () => {}, {
      session: saved.session,
      botsOnly: true,
      onBotMessage: onBotMessage(sl.id),
      onSessionDead: (info) => { sl.expired = info; deleteKey(sl.key); },
    });
    if (r.ok) { sl.expired = null; syncThenHistory(sl.id).catch((e) => console.error(`CardXabar (${sl.id}):`, e.message)); }
    return r;
  }
  // Server ishga tushganda: barcha saqlangan slotlar
  async function connectCard() {
    if (!cardSlots.length) return { ok: false, error: "yo'q" };
    const rs = await Promise.all(cardSlots.map((sl) => connectSlot(sl).catch((e) => ({ ok: false, error: e.message }))));
    return rs[0];
  }
  function accountState(sl) {
    const saved = readSession(sl);
    const st = sl.bot ? sl.bot.getStatus() : { status: "disconnected" };
    const creds = readCreds();
    return {
      slot: sl.id,
      status: st.status === "disconnected" && sl.expired ? "expired" : st.status,
      message: st.message || sl.expired?.message || "",
      user: saved?.user || null,
      hasApi: !!(creds.apiId && creds.apiHash),
      login: sl.login ? sl.login.getState() : { stage: "idle" },
    };
  }
  const onLogin = (sl) => async ({ session, apiId, apiHash, user }) => {
    upsertStmt.run(sl.key, JSON.stringify({ session, apiId: String(apiId), apiHash, user, savedAt: new Date().toISOString() }));
    const r = await connectSlot(sl);
    if (!r.ok) throw new Error(r.error || "Ulanib bo'lmadi");
  };
  const loginBody = (b) => {
    const c = readCreds();
    return { apiId: b?.apiId || c.apiId, apiHash: b?.apiHash || c.apiHash };
  };
  const pick = (req) => slotOf(String(req.query?.slot || req.body?.slot || CARD));
  const route = (fn) => async (req, res) => {
    const sl = pick(req);
    if (!sl) return res.status(400).json({ error: "bad_slot", message: "Akkaunt joyi noto'g'ri" });
    try { res.json(await fn(req, sl)); } catch (e) { res.status(400).json({ error: "login_failed", message: e.message }); }
  };
  if (cardSlots.length) {
    app.get("/api/card-tx/account", requireAuth, requireAdmin, route((req, sl) => accountState(sl)));
    app.get("/api/card-tx/accounts", requireAuth, requireAdmin, (req, res) => res.json({ accounts: cardSlots.map(accountState) }));
    app.get("/api/card-tx/account/login", requireAuth, requireAdmin, route((req, sl) => sl.login.getState()));
    app.post("/api/card-tx/account/login/qr", requireAuth, requireAdmin, route((req, sl) => sl.login.startQr({ ...loginBody(req.body), onSuccess: onLogin(sl) })));
    app.post("/api/card-tx/account/login/phone", requireAuth, requireAdmin, route((req, sl) => sl.login.startPhone({ ...loginBody(req.body), phone: req.body?.phone, onSuccess: onLogin(sl) })));
    app.post("/api/card-tx/account/login/code", requireAuth, requireAdmin, route((req, sl) => sl.login.submitCode(req.body?.code)));
    app.post("/api/card-tx/account/login/password", requireAuth, requireAdmin, route((req, sl) => sl.login.submitPassword(req.body?.password)));
    app.post("/api/card-tx/account/login/cancel", requireAuth, requireAdmin, route((req, sl) => sl.login.cancel()));
    app.post("/api/card-tx/account/disconnect", requireAuth, requireAdmin, route(async (req, sl) => {
      await sl.login.cancel().catch(() => {});
      await sl.bot.disconnect().catch(() => {});
      deleteKey(sl.key);
      sl.expired = null;
      const state = read();
      if (state.meta[sl.id]) { delete state.meta[sl.id]; write(state); }
      return accountState(sl);
    }));
  }

  // 171: kartalar sozlamasi — { "8313": { hidden, name, line } } (yashirilgan karta «Pul»da ko'rinmaydi, navbatga tushmaydi)
  const cardsCfg = (state) => (state.cards && typeof state.cards === "object" && !Array.isArray(state.cards) ? state.cards : (state.cards = {}));
  app.patch("/api/card-tx/cards/:card", requireAuth, requireAdmin, (req, res) => {
    const card = String(req.params.card || "").replace(/\D/g, "").slice(-4);
    if (card.length !== 4) return res.status(400).json({ error: "bad_request", message: "Karta raqami noto'g'ri" });
    const b = req.body || {};
    const state = read();
    const all = cardsCfg(state);
    const cur = { ...(all[card] || {}) };
    if ("hidden" in b) cur.hidden = !!b.hidden;
    if ("name" in b) cur.name = String(b.name || "").trim().slice(0, 40);
    if ("line" in b) cur.line = ["UVIXPRINT", "UVONYX", "common"].includes(b.line) ? b.line : "";
    all[card] = cur;
    write(state);
    res.json({ cards: all });
  });

  function statusOf(state) {
    return bots.map(({ line, bot }) => ({ line, connected: bot.isConnected(), ...(state.meta[line] || {}) }));
  }

  app.get("/api/card-tx", requireAuth, requireAdmin, (req, res) => {
    const state = read();
    res.json({ items: state.items.map(({ sig, ...x }) => x), status: statusOf(state), rules: rules(state), cards: cardsCfg(state) }); // eslint-disable-line no-unused-vars
  });

  app.post("/api/card-tx/sync", requireAuth, requireAdmin, async (req, res) => {
    const results = await syncAll();
    const state = read();
    res.json({ results, items: state.items.map(({ sig, ...x }) => x), status: statusOf(state), rules: rules(state), cards: cardsCfg(state) }); // eslint-disable-line no-unused-vars
  });

  // Belgilash: shaxsiy / rasxodga yozilgan / buyurtma to'loviga bog'langan / ko'rildi / izoh
  function applyPatch(it, b, user) {
    const str = (v, n = 80) => (v == null || v === "" ? null : String(v).slice(0, n));
    if ("personal" in b) it.personal = !!b.personal;
    if ("seen" in b) it.seen = !!b.seen;
    if ("txId" in b) it.txId = str(b.txId);
    // Material bir nechta buyurtmaga bo'lib yozilganda — barcha rasxod id'lari
    if ("txIds" in b) it.txIds = Array.isArray(b.txIds) ? b.txIds.slice(0, 20).map((x) => String(x).slice(0, 80)) : null;
    if ("orderId" in b) { const same = b.orderId && b.orderId === it.orderId && b.paymentId === it.paymentId; it.orderId = str(b.orderId); if (!same) it.split = null; }
    if ("paymentId" in b) it.paymentId = str(b.paymentId);
    if ("label" in b) it.label = str(b.label, 120);
    if ("note" in b) it.note = str(b.note, 300);
    if ("auto" in b) it.auto = str(b.auto);
    // 182: dalil — chatdagi faktura / chek rasmi (faqat o'z serverimizdagi fayl)
    if ("proofUrl" in b) it.proofUrl = /^\/api\/photos\/[A-Za-z0-9.]+$/.test(String(b.proofUrl || "")) ? String(b.proofUrl) : null;
    it.updatedAt = new Date().toISOString();
    it.updatedBy = user?.name || "";
  }
  // Kirim boshqa to'lovda turgan bo'lsa — ustidan bog'lanmaydi, shaxsiy yoki rasxod ham qilinmaydi
  const heldBy = (it, b) => {
    if (it.dir !== "in" || !(b.orderId || b.txId || b.personal === true)) return [];
    let os = []; try { os = JSON.parse(getStmt.get("uvix:orders")?.value || "[]"); } catch { /* */ }
    return holders(os, it.id, b.paymentId || null);
  };
  const clean = ({ sig, ...x }) => x; // eslint-disable-line no-unused-vars
  app.patch("/api/card-tx/:id", requireAuth, requireAdmin, (req, res) => {
    const state = read();
    const it = state.items.find((x) => x.id === req.params.id);
    if (!it) return res.status(404).json({ error: "not_found", message: "Yozuv topilmadi" });
    const held = heldBy(it, req.body || {});
    if (held.length) return res.status(409).json({ error: "card_linked", message: heldMsg(held) });
    applyPatch(it, req.body || {}, req.user);
    write(state);
    res.json({ item: clean(it) });
  });
  // 169: ommaviy belgilash — { items: [{ id, patch }] } (bitta yozishda)
  app.post("/api/card-tx/bulk", requireAuth, requireAdmin, (req, res) => {
    const list = Array.isArray(req.body?.items) ? req.body.items.slice(0, 500) : [];
    const state = read();
    const byId = new Map(state.items.map((x) => [x.id, x]));
    const out = [];
    // bittasi bo'lsa ham band bo'lsa — hech biri yozilmaydi
    for (const r of list) { const it = byId.get(String(r?.id || "")), held = it && r.patch && typeof r.patch === "object" ? heldBy(it, r.patch) : []; if (held.length) return res.status(409).json({ error: "card_linked", message: heldMsg(held) }); }
    for (const r of list) { const it = byId.get(String(r?.id || "")); if (it && r.patch && typeof r.patch === "object") { applyPatch(it, r.patch, req.user); out.push(clean(it)); } }
    write(state);
    res.json({ items: out });
  });
  // 169: avto-qoidalar
  app.post("/api/card-tx/rules", requireAuth, requireAdmin, (req, res) => {
    const b = req.body || {};
    const match = normMerchant(b.merchant);
    if (!match) return res.status(400).json({ error: "bad_request", message: "Joy nomi yo'q" });
    if (!["personal", "expense"].includes(b.act)) return res.status(400).json({ error: "bad_request", message: "Amal noto'g'ri" });
    if (b.act === "expense" && !b.category) return res.status(400).json({ error: "bad_request", message: "Turkum yo'q" });
    const state = read();
    const list = rules(state).filter((r) => r.match !== match);
    const s2 = (v, n = 60) => (v == null ? "" : String(v).slice(0, n));
    const rule = { id: rid(), match, title: s2(b.merchant, 120), act: b.act, category: b.act === "expense" ? s2(b.category) : "", subcategory: b.act === "expense" ? s2(b.subcategory) : "",
      line: ["UVIXPRINT", "UVONYX", "common"].includes(b.line) ? b.line : "common", paidFrom: ["UVIXPRINT", "UVONYX"].includes(b.paidFrom) ? b.paidFrom : "", n: 0, createdAt: new Date().toISOString(), createdBy: req.user?.name || "" };
    state.rules = [rule, ...list].slice(0, 200);
    write(state);
    res.json({ rule, rules: state.rules });
  });
  app.delete("/api/card-tx/rules/:id", requireAuth, requireAdmin, (req, res) => {
    const state = read();
    state.rules = rules(state).filter((r) => r.id !== req.params.id);
    write(state);
    res.json({ rules: state.rules });
  });

  return { onBotMessage, sync: syncThenHistory, syncAll, connectCard, history };
};

module.exports.parseCardXabar = parseCardXabar;
module.exports.normMerchant = normMerchant;
module.exports.KEY = KEY;
module.exports.SESSION_KEY = SESSION_KEY;
