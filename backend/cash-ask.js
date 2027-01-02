// cash-ask.js — kassa botining savollari (tasdiqlangan chizma, 02.01.2027):
//   • Naqd kirim ikki qadamda: «Kimdan?» (akkaunt tugmalari / rasmli oyna / ism yoki telefon oxiri) → «Izoh?» → yoziladi.
//   • Material: rasxod yozilganda yoki kartadan pul chiqqanda — «Bu qaysi buyurtmaga?»; bir nechtasiga bo'lish; «Umumiy».
//   • Belgisiz summa («1.500.000») — «Bu nima?».
//   • «Yangi mijoz»: ism + telefon; keyin Telegramdan yozsa — so'rab bog'lanadi, hisobidagi puli ham o'sha chatga o'tadi.
//   • To'lov buyurtmaga yozildi — «Materiali bormi?»: Bor (nechi pul) / Yo'q / Keyin aytaman. Xuddi shu savol CRMda ham bor (order-material.js).
//   • Kechki eslatma: javobsiz qolganlar va materiali 3 kundan beri kutilayotgan buyurtmalar.
// Tugmalarda Telegram akkaunt nomi turadi, buyurtma raqami emas. Hech narsa egasining bosishisiz yozilmaydi.
// Savollar bazada turadi (uvix:cashAsk) — server qayta ishga tushsa ham tugmalar ishlayveradi.
// Pulni yozish bor yo'llar orqali: naqd — taqsimlash (cash-bot splitCore), rasxod — expense-link, mijozda turgan pul — uvix:incomeHold.
const { materialOf, setMaterial, snapshot, restore, answered } = require("./order-material");
const KEY = "uvix:cashAsk", HOLD = "uvix:incomeHold";
const DAY = 86400000, KEEP_DONE = 4 * DAY, KEEP_OPEN = 14 * DAY, UNDO_MS = 5 * 60 * 1000;
const WAIT_DAYS = 3, CAND_DAYS = 45, MAX_REMIND = 2;
const arr = (v) => (Array.isArray(v) ? v : []);
const int = (v) => Math.round(Number(v) || 0);
const digits = (v) => String(v || "").replace(/\D/g, "");
const norm = (s) => String(s || "").toLowerCase().replace(/[‘’ʻʼ`´']/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
const paidOf = (o) => arr(o.payments).filter((p) => p && !p.deletedAt).reduce((a, p) => a + (Number(p.amount) || 0), 0);
const dueOf = (o) => Math.max(0, int(o.agreementUzs) - paidOf(o));

// Xaridni kvadratga qarab bo'lish; birortasining kvadrati noma'lum bo'lsa — teng. Jami har doim aynan total
function splitByArea(total, areas) {
  const sum = areas.reduce((a, x) => a + (x > 0 ? x : 0), 0), byArea = areas.every((x) => x > 0);
  const step = total >= areas.length * 10000 ? 1000 : 1;
  let used = 0;
  return areas.map((x, i) => { const v = i === areas.length - 1 ? total - used : Math.max(1, Math.round((total * (byArea ? x / sum : 1 / areas.length)) / step) * step); used += v; return v; });
}

function createCashAsk(c) {
  const { list, readJson, write, atomic, now, today, rid, btn, say, editOrSay, setSess, sessions, linesOf, lineFor, fmt, esc, NAME, LINES, lineOfOrder, parseAmount, audit } = c;
  const state = () => { const v = readJson(KEY, null); return v && Array.isArray(v.items) ? v : { since: today(), items: [] }; };
  const save = (st) => {
    const t = now().getTime();
    st.items = st.items.filter((a) => t - Date.parse(a.at) < (a.kind === "join" ? 60 * DAY : a.status === "open" || a.status === "later" ? KEEP_OPEN : KEEP_DONE)).slice(-400);
    write(KEY, st);
  };
  const get = (id) => state().items.find((a) => a.id === id) || null;
  const put = (a) => { const st = state(); const i = st.items.findIndex((x) => x.id === a.id); if (i < 0) st.items.push(a); else st.items[i] = a; save(st); return a; };
  const make = (emp, chatId, x) => put({ id: rid().slice(0, 10), empId: emp.id, chatId: String(chatId), status: "open", at: now().toISOString(), ...x });
  const live = (a) => a.status === "open" || a.status === "later";
  const dm = (d) => {
    d = String(d || "").slice(0, 10);
    if (d === today()) return "bugun";
    const y = new Date(`${today()}T12:00:00Z`); y.setUTCDate(y.getUTCDate() - 1);
    return d === y.toISOString().slice(0, 10) ? "kecha" : /^\d{4}-\d\d-\d\d$/.test(d) ? c.dayLabel(d).split(",")[0] : "";
  };
  const m2 = (v) => (v > 0 ? `${String(Math.round(v * 100) / 100).replace(".", ",")} m²` : "");

  // ---------- Akkauntlar ----------
  // Kalit: c:<chat> | l:<lid> | n:<ism>. Buyurtma: chatId → lid → shu ismli yagona lid → ismning o'zi
  function book(emp) {
    const ls = linesOf(emp), txs = list("uvix:transactions"), leads = list("uvix:leads").filter((l) => l && !l.deletedAt), contacts = readJson("uvix:telegramContacts", {}) || {};
    const byId = new Map(leads.map((l) => [l.id, l])), byName = new Map(), by = new Map();
    for (const l of leads) { const k = norm(l.customer); if (k) byName.set(k, byName.has(k) ? null : l); }
    const lineOfChat = (id) => (String(id).startsWith("on:") ? "UVONYX" : "UVIXPRINT");
    const acc = (key, x) => { let a = by.get(key); if (!a) { a = { key, name: "", customer: "", chatId: null, leadId: null, username: "", phone: "", lastAt: "", orders: [], due: 0 }; by.set(key, a); } for (const [k, v] of Object.entries(x)) if (v && !a[k]) a[k] = v; return a; };
    const ofLead = (l) => {
      const ct = (l.telegramChatId && contacts[l.telegramChatId]) || {};
      return acc(l.telegramChatId ? `c:${l.telegramChatId}` : `l:${l.id}`, { name: ct.name || l.customer, customer: l.customer, chatId: l.telegramChatId ? String(l.telegramChatId) : null, leadId: l.id, username: ct.username || l.telegramUsername, phone: l.phone || ct.phone });
    };
    for (const l of leads) if (ls.length > 1 || !l.line || ls.includes(l.line)) ofLead(l);
    const areas = c.ripAreas ? c.ripAreas() : new Map();
    for (const o of list("uvix:orders")) {
      if (!o || o.deletedAt || !ls.includes(lineOfOrder(o))) continue;
      const l = byId.get(o.leadId) || (o.leadId ? null : byName.get(norm(o.customer)));
      const ct = (o.telegramChatId && contacts[o.telegramChatId]) || {};
      const a = o.telegramChatId && !(l && l.telegramChatId) ? acc(`c:${o.telegramChatId}`, { name: ct.name || o.customer, customer: o.customer, chatId: String(o.telegramChatId), leadId: l?.id, username: ct.username || o.customerTelegram, phone: o.phone || ct.phone })
        : l ? ofLead(l) : acc(`n:${norm(o.customer)}`, { name: o.customer, customer: o.customer, username: o.customerTelegram, phone: o.phone });
      const mat = materialOf(o, txs);
      a.orders.push({ id: o.id, acc: a, date: String(o.date || ""), at: String(o.createdAt || o.date || ""), title: o.title || o.materialType || "", area: Number(o.area) || Number(o.materialArea) || areas.get(o.id) || 0, sum: int(o.agreementUzs), due: dueOf(o), paid: paidOf(o), line: lineOfOrder(o), mat: mat.state, matSum: mat.sum, matHas: mat.has, matTyped: mat.typed,
        pend: arr(o.payments).filter((p) => p && !p.deletedAt && !p.fact && (p.paymentType || "naqd") === "naqd").map((p) => int(p.amount)) });
      a.due += dueOf(o);
    }
    for (const [id, s] of c.chats ? c.chats() : []) {
      if (!contacts[id]?.name || !ls.includes(lineOfChat(id))) continue;
      const last = arr(s.recent)[arr(s.recent).length - 1];
      const a = acc(`c:${id}`, { name: contacts[id].name, chatId: String(id), username: contacts[id].username, phone: contacts[id].phone });
      a.lastAt = last?.date || s.lastIn || "";
    }
    for (const a of by.values()) a.orders.sort((x, y) => y.date.localeCompare(x.date) || y.at.localeCompare(x.at));
    const withChat = new Set([...by.values()].filter((a) => a.chatId && a.leadId).map((a) => a.leadId)); // bitta lid ikki marta chiqmasin
    const accounts = [...by.values()].filter((a) => a.name && (a.orders.length || !a.key.startsWith("l:") || !withChat.has(a.leadId)));
    return { accounts, acc: (k) => by.get(k) || null, orders: accounts.flatMap((a) => a.orders) };
  }
  const recency = (a) => [a.lastAt, a.orders[0]?.at || ""].sort().pop() || "";
  function search(accounts, q) {
    const t = norm(q), d = digits(q), phoneLike = d.length >= 2 && !/\p{L}/u.test(q);
    if (!t) return [];
    return accounts.map((a) => {
      const names = [norm(a.name), norm(a.customer), norm(a.username)].filter(Boolean);
      const s = phoneLike ? (digits(a.phone).endsWith(d) ? 3 : 0) : names.some((n) => n === t) ? 3 : t.length >= 2 && names.some((n) => n.split(" ").some((w) => w.startsWith(t))) ? 2 : t.length >= 2 && names.some((n) => n.includes(t)) ? 1 : 0;
      return { a, s };
    }).filter((x) => x.s).sort((x, y) => y.s - x.s || recency(y.a).localeCompare(recency(x.a))).map((x) => x.a);
  }
  const cut = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));
  const ordLabel = (o) => [cut(o.acc.name, 26), dm(o.date), m2(o.area) || cut(o.title, 18)].filter(Boolean).join(" · ");
  const accLabel = (a) => `${cut(a.name, 28)}${a.due ? ` · qarzi ${fmt(a.due)}` : a.orders[0] ? ` · ${dm(a.orders[0].date)}` : a.phone ? ` · ••• ${digits(a.phone).slice(-4)}` : a.lastAt ? " · yozgan" : ""}`;

  // ---------- Savollar ----------
  const pickRow = (a) => { const u = c.pickUrl?.(a.id); return u && !a.chatId.startsWith("g:") ? [[{ text: "🖼 Rasmi bilan tanlash", web_app: { url: u } }]] : []; };
  const pair = (b) => { const out = []; for (let i = 0; i < b.length; i += 2) out.push(b.slice(i, i + 2)); return out; };
  async function ask(a, text, rows, what) {
    const m = await say(a.chatId, text, rows);
    const cur = get(a.id) || a;
    cur.msgId = m?.message_id || null; put(cur); Object.assign(a, cur);
    if (what) setSess(a.chatId, { step: "ask", draft: { id: a.id, what } });
  }
  const B = (a, act, arg) => `cb:q:${act}:${a.id}${arg === undefined ? "" : `:${arg}`}`;

  // --- «Kimdan?» ---
  async function askWho(a, emp, lead = "") {
    const bk = book(emp), top = bk.accounts.filter((x) => x.due > 0 || x.orders.some((o) => o.pend.includes(a.amount)))
      .sort((x, y) => exact(y, a.amount) - exact(x, a.amount) || recency(y).localeCompare(recency(x))).slice(0, 3);
    const t = today(), wrote = bk.accounts.filter((x) => x.lastAt && c.localDate(x.lastAt) === t && !top.includes(x)).sort((x, y) => String(y.lastAt).localeCompare(String(x.lastAt))).slice(0, 1);
    a.stage = "who"; a.opts = [...top, ...wrote].map((x) => x.key); put(a);
    const rows = [...top.map((x, i) => [btn(accLabel(x), B(a, "w", i))]), ...wrote.map((x, i) => [btn(`${cut(x.name, 28)} · bugun yozgan`, B(a, "w", top.length + i))]),
      ...pickRow(a), [btn("➕ Yangi mijoz", B(a, "n")), btn("Keyin", B(a, "l"))]];
    await ask(a, `${lead}Naqd kirim <b>${fmt(a.amount)}</b>${a.date ? ` · ${dm(a.date)}` : ""}. <b>Kimdan?</b>\nTugmani bosing yoki ismini, telefonining oxirgi raqamlarini yozing.`, rows, "who");
  }
  const exact = (x, sum) => (x.orders.some((o) => o.due === sum || o.pend.includes(sum)) || x.due === sum ? 1 : 0);
  async function found(a, emp, q) {
    const bk = book(emp);
    if (a.kind === "mat") {
      const os = search(bk.accounts, q).flatMap((x) => x.orders).slice(0, 6);
      a.opts = os.map((o) => o.id); put(a);
      return ask(a, os.length ? `Topildi: ${os.length} ta. Qaysi biriga?` : `«${esc(cut(q, 40))}» — bunday akkauntning buyurtmasi topilmadi. Boshqacha yozib ko'ring.`, [...os.map((o, i) => [btn(ordLabel(o), B(a, "o", i))]), ...pickRow(a), [btn("Keyin", B(a, "l"))]], "mat");
    }
    const hits = search(bk.accounts, q).slice(0, 6);
    a.opts = hits.map((x) => x.key); a.q = /\p{L}/u.test(q) ? q.slice(0, 60) : ""; put(a);
    await ask(a, hits.length ? `Topildi: ${hits.length} ta. Qaysi biri?` : `«${esc(cut(q, 40))}» — CRMda bunday mijoz topilmadi.`, [...hits.map((x, i) => [btn(accLabel(x), B(a, "w", i))]), [btn(a.q ? `➕ Yangi mijoz: ${cut(a.q, 22)}` : "➕ Yangi mijoz", B(a, "n", a.q ? 1 : undefined)), btn("Keyin", B(a, "l"))]], "who");
  }
  // Summa qaysi ishga tushishi: one — o'zi aniq; os — tanlatish kerak bo'lgan ishlar (bo'sh bo'lsa puli mijoz hisobida turadi)
  function routeOf(x, amount) {
    const pend = x.orders.filter((o) => o.pend.includes(amount)), due = x.orders.filter((o) => o.due > 0), same = due.filter((o) => o.due === amount);
    const one = pend.length === 1 ? pend[0] : pend.length ? null : due.length === 1 ? due[0] : same.length === 1 ? same[0] : null;
    return { one, os: one ? [] : (pend.length ? pend : due).slice(0, 6), all: !pend.length && x.due === amount };
  }
  async function chooseAccount(a, emp, key) {
    const x = book(emp).acc(key);
    if (!x) return say(a.chatId, "Bu akkaunt topilmadi. Ismini yozib qidiring.");
    a.acc = { key: x.key, name: x.name, chatId: x.chatId, leadId: x.leadId, username: x.username || "" };
    const { one, os, all } = routeOf(x, a.amount);
    if (one || !os.length) { a.orderIds = one ? [one.id] : []; put(a); return askNote(a, emp); }
    a.stage = "which"; a.opts = os.map((o) => o.id); put(a);
    return ask(a, `<b>${esc(x.name)}</b>: qaysi ishining puli?`, [...os.map((o, i) => [btn([dm(o.date), m2(o.area), cut(o.title, 18), o.due ? `qarzi ${fmt(o.due)}` : "to'lovi kutilyapti"].filter(Boolean).join(" · "), B(a, "i", i))]),
      ...(all ? [[btn(`Hammasiga, jami ${fmt(x.due)}`, B(a, "i", "all"))]] : []), [btn("Hisobida tursin", B(a, "i", "none")), btn("‹ Boshqa mijoz", B(a, "b"))]]);
  }
  // Pul qaysi buyurtmalarga qancha tushadi (hozirgi qarz bo'yicha), qolgani — mijoz hisobida
  function plan(a) {
    const os = list("uvix:orders"); let left = a.amount; const parts = [];
    for (const id of arr(a.orderIds)) {
      const o = os.find((x) => x && x.id === id && !x.deletedAt); if (!o || left <= 0) continue;
      const pend = arr(a.orderIds).length === 1 && arr(o.payments).some((p) => p && !p.deletedAt && !p.fact && (p.paymentType || "naqd") === "naqd" && int(p.amount) === left);
      const v = pend ? left : Math.min(left, dueOf(o));
      if (v > 0) { parts.push({ o, amount: v, pend }); left -= v; }
    }
    return { parts, left };
  }
  async function askNote(a) {
    a.stage = "note"; put(a);
    const p = plan(a), line = p.parts[0] ? lineOfOrder(p.parts[0].o) : a.line;
    const t = p.parts.map((x) => (x.pend ? "CRMda kutilayotgan to'lovi tasdiqlanadi" : dueOf(x.o) - x.amount > 0 ? `Qarzi qoladi: ${fmt(dueOf(x.o) - x.amount)}` : "Qarzi yopiladi"));
    if (p.left) t.push(`Hisobida turadi: ${fmt(p.left)}`);
    await ask(a, `<b>${esc(a.acc.name)}</b> · +${fmt(a.amount)} · ${NAME[line]} naqd\n${t.join("\n")}\n\n<b>Izoh?</b> Matn${c.transcribe ? " yoki ovozli xabar" : ""} yuboring, shundan keyin yoziladi.`, [[btn("✓ Izohsiz saqlash", B(a, "s"))], [btn("‹ Boshqa mijoz", B(a, "b")), btn("Keyin", B(a, "l"))]], "note");
  }
  const fail = (code, message) => { throw Object.assign(new Error(message || "Saqlanmadi"), { status: code || 400 }); };
  const capture = (fn) => { const r = { code: 200, body: null }, cap = { status(x) { r.code = x; return cap; }, json(d) { r.body = d; return cap; } }; fn(cap); return r; };
  const setHold = (incomeId, acc, emp) => { const h = readJson(HOLD, {}) || {}; h[`cash:${incomeId}`] = { chatId: acc.chatId, name: acc.name, username: String(acc.username || "").replace(/^@/, ""), by: emp.name, at: now().toISOString() }; write(HOLD, h); };
  const dropHold = (incomeId) => { const h = readJson(HOLD, {}) || {}; if (h[`cash:${incomeId}`]) { delete h[`cash:${incomeId}`]; write(HOLD, h); } };

  // Yozishning o'zi: bot suhbati ham, mini-ilova ham (cash-app.js) shu yadrodan o'tadi — yozuv va «Bekor» bir xil bo'lsin
  const incomeCore = (a, emp, note, app = false) => atomic.run(() => {
    const cur = get(a.id);
    if (!cur || !live(cur) || cur.stage !== "note" || !cur.acc) fail(409, "Bu savolga javob berib bo'lingan");
    const p = plan(cur), line = p.parts[0] ? lineOfOrder(p.parts[0].o) : cur.line;
    if (!p.parts.length && arr(cur.orderIds).length) fail(409, "Buyurtma qarzi o'zgargan. Mijozni qaytadan tanlang");
    if (p.parts.some((x) => lineOfOrder(x.o) !== line)) fail(400, "Ishlar ikki xil kassada. Bittasini tanlang");
    const text = `${cur.acc.name}${note ? `: ${note}` : ""}`;
    let id = cur.incomeId, fresh = false;
    if (id) {
      const all = list("uvix:transfers"), r = all.find((x) => x && x.id === id && x.kind === "income" && !x.deletedAt && !x.linked);
      if (!r || int(r.amount) !== cur.amount) fail(409, "Bu kirim ilovada o'zgartirilgan yoki allaqachon bog'langan");
      Object.assign(r, { note: text, who: { name: cur.acc.name, leadId: cur.acc.leadId || null, chatId: cur.acc.chatId || null }, to: { ...r.to, line } });
      write("uvix:transfers", all);
    } else {
      id = c.recordIncome({ line, amount: cur.amount, note: text, user: emp, date: cur.date, ...(app ? { via: "tgapp" } : {}), who: { name: cur.acc.name, leadId: cur.acc.leadId || null, chatId: cur.acc.chatId || null } }).id; fresh = true;
    }
    let restId = id;
    if (p.parts.length) {
      const r = capture((res) => c.splitCore(emp, { incomeId: id, parts: p.parts.map((x) => ({ orderId: x.o.id, amount: x.amount, ...(cur.acc.chatId ? { chatId: cur.acc.chatId } : {}) })) }, res, { comment: `${app ? "Kassa ilovasi" : "Kassa boti"}${note ? `: ${note}` : ""}` }));
      if (r.code >= 400) fail(r.code, r.body?.message);
      restId = r.body.rest?.id || null;
    }
    if (restId && cur.acc.chatId) setHold(restId, cur.acc, emp);
    Object.assign(cur, { status: "done", doneAt: now().toISOString(), incomeId: id, fresh, restId, line, note }); put(cur);
    if (cur.date) c.reconcile(line, cur.date);
    return { cur, p, line };
  });
  async function finishIncome(a, emp, note) {
    note = String(note || "").trim().slice(0, 160);
    let done;
    try { done = incomeCore(a, emp, note); }
    catch (e) { return say(a.chatId, `❌ Saqlanmadi: ${esc(e.message)}`, [[btn("‹ Mijozni tanlash", B(a, "b"))]]); }
    Object.assign(a, done.cur); sessions.delete(a.chatId); c.touch(emp, done.line);
    const os = new Map(list("uvix:orders").filter(Boolean).map((o) => [o.id, o]));
    const t = done.p.parts.map((x) => { const d = dueOf(os.get(x.o.id)); return d ? `Qarzi qoldi: <b>${fmt(d)}</b>` : "Qarzi yopildi ✓"; });
    if (done.p.left) t.push(`Hisobida turibdi: <b>${fmt(done.p.left)}</b>`);
    await say(a.chatId, `✅ Yozildi: <b>+${fmt(a.amount)}</b> naqd · ${esc(a.acc.name)}\n${note ? `Izoh: ${esc(note)}\n` : ""}${t.join("\n")}\n${c.kassaLine(done.line, a.date)}`, [[btn("↩ Bekor", B(a, "u")), ...(!done.p.parts.length && linesOf(emp).length > 1 ? [btn(`⇄ ${NAME[LINES.find((l) => l !== done.line)]}`, B(a, "x"))] : [])]]);
    const part = done.p.parts.length === 1 ? os.get(done.p.parts[0].o.id) : null;
    if (part && dueOf(part) > 0) await c.askPromise(a.chatId, part.id, dueOf(part));
    for (const x of done.p.parts.slice(0, 3)) await askHas(a.chatId, emp, x.o.id);
  }
  // «Keyin»: kirim hozirgidek «Boshqa kirim» bo'lib yoziladi (kassa to'g'ri tursin), kimdanligi kechqurun so'raladi
  async function laterIncome(a, emp) {
    if (!a.incomeId) {
      try { atomic.run(() => { a.incomeId = c.recordIncome({ line: a.line, amount: a.amount, note: "", user: emp, date: a.date }).id; a.status = "later"; put(a); if (a.date) c.reconcile(a.line, a.date); }); } catch (e) { return say(a.chatId, `❌ Saqlanmadi: ${esc(e.message)}`); }
      c.touch(emp, a.line);
      await c.showSaved(a.chatId, emp, { kind: "inc", id: a.incomeId, line: a.line, amount: a.amount, ...(a.date ? { date: a.date } : {}) }, "\nKimdanligini kechqurun eslataman.");
    } else { a.status = "later"; put(a); await say(a.chatId, "Mayli, kechqurun eslataman."); }
    sessions.delete(a.chatId);
  }

  // --- Material ---
  const itemOf = (a) => (a.src === "card" ? arr(readJson("uvix:cardTx", {})?.items).find((x) => x && x.id === a.ref && !x.personal && !x.orderId) : list("uvix:transactions").find((t) => t && t.id === a.ref && !t.deletedAt && t.category === "Material"));
  function waiting(bk, a) {
    const ref = a.date || today(), from = new Date(Date.parse(`${ref}T12:00:00Z`) - CAND_DAYS * DAY).toISOString().slice(0, 10);
    return bk.orders.filter((o) => (o.mat === "wait" || o.matTyped) && o.paid > 0 && o.date >= from && o.date <= ref).sort((x, y) => y.date.localeCompare(x.date) || y.at.localeCompare(x.at));
  }
  async function askMat(a, emp, lead = "") {
    a.stage = "mat"; const os = waiting(book(emp), a).slice(0, 2); a.opts = os.map((o) => o.id); put(a);
    await ask(a, `${lead}Material <b>${fmt(a.amount)}</b>. <b>Bu qaysi buyurtmaga?</b>\nTugmani bosing yoki akkaunt nomini yozing.`, [...os.map((o, i) => [btn(ordLabel(o), B(a, "o", i))]), ...pickRow(a), ...pair([btn("Bo'lib yozish", B(a, "p")), btn("Umumiy", B(a, "g")), btn("Keyin", B(a, "l"))])], "mat");
  }
  const matSub = (a) => { const t = a.src === "tx" && itemOf(a); const s = arr((readJson("uvix:categories", {}) || {}).Material); return t?.subcategory || s.find((x) => /^Boshqa/i.test(x)) || s[0] || "Boshqa material"; };
  // parts: [{ id, amount }]; [] — umumiy (buyurtmasiz)
  function bindCore(id, emp, parts, status = "done") {
    const cur = get(id);
    if (!cur || !live(cur)) fail(409, "Bu savolga javob berib bo'lingan.");
    const it = itemOf(cur);
    if (!it) { cur.status = "done"; put(cur); fail(410, "Bu rasxod ilovada o'chirilgan yoki boshqa joyga belgilangan."); }
    const own = new Set(book(emp).orders.map((o) => o.id));
    if (parts.some((p) => !own.has(p.id))) fail(404, "Buyurtma topilmadi. Qaytadan tanlang.");
    let r = { code: 200 };
    if (cur.src === "card" || parts.length || it.relatedOrderId) r = capture((res) => c.expenseBind({ user: { id: emp.id, name: emp.name, role: emp.role }, body: { src: cur.src, id: cur.ref, category: "Material", subcategory: matSub(cur), parts: parts.map((p) => ({ orderId: p.id, amount: p.amount })) } }, res));
    if (r.code >= 400) throw Object.assign(new Error(r.body?.message || "Saqlanmadi"), { status: r.code, retry: true });
    Object.assign(cur, { status, doneAt: now().toISOString(), bound: parts }); put(cur);
    if (status === "done") { const os = new Map(book(emp).orders.map((o) => [o.id, o])); audit(emp.name, `Kassa boti: material ${fmt(cur.amount)} so'm → ${parts.length ? parts.map((p) => os.get(p.id)?.acc.name).join(", ") : "umumiy"}`); }
    return cur;
  }
  async function bindMat(a, emp, parts, status = "done") {
    try { Object.assign(a, bindCore(a.id, emp, parts, status)); }
    catch (e) { return e.retry ? say(a.chatId, `❌ Saqlanmadi: ${esc(e.message)}`, [[btn("‹ Qaytadan tanlash", B(a, "m"))]]) : e.status ? say(a.chatId, esc(e.message)) : Promise.reject(e); }
    sessions.delete(a.chatId);
    if (status === "later") return say(a.chatId, "Mayli, rasxod yozilgan. Qaysi buyurtmagaligini kechqurun eslataman.");
    const bk = book(emp), os = new Map(bk.orders.map((o) => [o.id, o]));
    const t = parts.map((p) => { const o = os.get(p.id); return `${esc(ordLabel(o))}: material <b>${fmt(p.amount)}</b>\n${o.sum ? `Summasi ${fmt(o.sum)}, materialdan keyin <b>${fmt(o.sum - o.matSum)}</b>` : "Summasi yozilmagan"}`; });
    await say(a.chatId, `✅ CRMga yozildi\n\n${t.length ? t.join("\n\n") : "Umumiy material, buyurtmaga bog'lanmadi."}`, [[btn("↩ Bekor", B(a, "u"))]]);
  }
  // Bo'lib yozish: belgilash (o'sha xabar o'zgaradi) → kvadratga qarab taklif → saqlash yoki summani o'zi yozish
  function splitView(a, emp) {
    const bk = book(emp);
    if (!a.pickOpts) { const w = waiting(bk, a), ids = new Set(w.map((o) => o.id)); a.pickOpts = [...w, ...bk.orders.filter((o) => !ids.has(o.id) && o.mat !== "none").sort((x, y) => y.date.localeCompare(x.date))].slice(0, 8).map((o) => o.id); }
    a.pick = arr(a.pick); put(a);
    const os = new Map(bk.orders.map((o) => [o.id, o]));
    return { text: `Material <b>${fmt(a.amount)}</b>. Qaysilariga? Keraklilarini belgilang.`, rows: [...a.pickOpts.map((id, i) => os.get(id) && [btn(`${a.pick.includes(id) ? "☑" : "☐"} ${ordLabel(os.get(id))}`, B(a, "t", i))]).filter(Boolean), ...(a.pick.length > 1 ? [[btn(`Davom etish, ${a.pick.length} ta`, B(a, "k"))]] : []), [btn("‹ Orqaga", B(a, "m"))]] };
  }
  const partsText = (a, emp) => { const os = new Map(book(emp).orders.map((o) => [o.id, o])); return a.parts.map((p) => `${esc(ordLabel(os.get(p.id) || { acc: { name: "?" } }))}: <b>${fmt(p.amount)}</b>`).join("\n"); };
  async function askPart(a, emp) {
    const os = new Map(book(emp).orders.map((o) => [o.id, o])), i = a.parts.length, left = a.amount - a.parts.reduce((s, p) => s + p.amount, 0);
    if (i === a.pick.length - 1) { a.parts.push({ id: a.pick[i], amount: left }); put(a); return ask(a, `${partsText(a, emp)}\n\nShunday yozaymi?`, [[btn("✓ Shunday yoz", B(a, "y")), btn("‹ Orqaga", B(a, "k"))]]); }
    put(a);
    return ask(a, `${esc(ordLabel(os.get(a.pick[i])))}: <b>qancha?</b>\nQolgani ${fmt(left)}. Summani yozing.`, [[btn("‹ Orqaga", B(a, "k"))]], "part");
  }

  // --- «Materiali bormi?» (to'lov yozilgach; qoidasi CRM bilan bitta — order-material.js) ---
  const needHas = (o) => !!o && o.mat === "wait" && !o.matHas && o.date >= new Date(now().getTime() - CAND_DAYS * DAY).toISOString().slice(0, 10); // eski ishning qarzi to'lansa so'ralmaydi
  async function askHas(chatId, emp, orderId) {
    const o = book(emp).orders.find((x) => x.id === orderId);
    if (!needHas(o)) return;
    const a = make(emp, chatId, { kind: "nomat", ref: orderId });
    return ask(a, `🧱 ${esc(ordLabel(o))}: <b>materiali bormi?</b>`, [[btn("Bor", B(a, "mh")), btn("Yo'q", B(a, "nm"))], [btn("Keyin aytaman", B(a, "ml"))]]);
  }
  const askSum = (a) => ask(a, "Materialga <b>nechi pul?</b> Summani yozing.", [[btn("Hali bilmayman", B(a, "mu"))]], "matsum");
  // CRMda yoki ilovada javob berilgan: o'sha asos, botdagi eski tugma uni o'zgartirmaydi
  const oldText = (old) => `Bunga javob berilgan: <b>${esc(old)}</b>. O'zgartirish kerak bo'lsa, CRMda zakazning ichida.`;
  function startSum(a) {
    const o = list("uvix:orders").find((x) => x && x.id === a.ref && !x.deletedAt), old = o && answered(o, list("uvix:transactions"), a.at);
    if (!old) return askSum(a);
    a.status = "done"; put(a); return say(a.chatId, oldText(old));
  }
  const matCore = (a, emp, body) => atomic.run(() => {
    const os = list("uvix:orders"), x = os.find((y) => y && y.id === a.ref && !y.deletedAt); if (!x) fail(404, "Buyurtma topilmadi");
    const txs = list("uvix:transactions"), old = answered(x, txs, a.at); if (old) { a.status = "done"; put(a); return { old }; }
    const was = snapshot(x), what = setMaterial(x, body, { by: emp.name, at: now().toISOString(), txs });
    write("uvix:orders", os); Object.assign(a, { status: "done", doneAt: now().toISOString(), was, matAt: x.matAt }); put(a);
    audit(emp.name, `Kassa boti: ${x.orderNumber} — ${what}`); return x;
  });
  function saveMat(a, emp, body) {
    try {
      const o = matCore(a, emp, body);
      sessions.delete(a.chatId); if (o.old) return say(a.chatId, oldText(o.old));
      const t = body.state === "none" ? "Belgilandi: bu ishda bizning material yo'q." : body.state === "has" ? "Belgilandi: material bor, summasi kutilyapti. Keyin eslataman." : `✅ Material: <b>${fmt(o.materialSum)}</b>\nXaridning o'zini yozib shu ishga bog'lasangiz, hisobda o'sha summa turadi.`;
      return say(a.chatId, t, [[btn("↩ Bekor", B(a, "u"))]]);
    } catch (e) { if (!e.status) throw e; return say(a.chatId, `❌ ${esc(e.message)}`); }
  }

  // --- Belgisiz summa / kartadan chiqim ---
  async function askWhat(chatId, emp, amount) {
    const a = make(emp, chatId, { kind: "what", amount, line: lineFor(emp) });
    await ask(a, `<b>${fmt(amount)}</b> so'm. <b>Bu nima?</b>`, [[btn("➕ Pul oldim", B(a, "in"))], [btn("🧱 Materialga ketdi", B(a, "mt")), btn("👷 Xodimga berdim", B(a, "wg"))], [btn("➖ Boshqa rasxod", B(a, "ex")), btn("Hech narsa", B(a, "0"))]]);
  }
  const startIncome = (chatId, emp, amount, date, line) => askWho(make(emp, chatId, { kind: "in", amount, line: line || lineFor(emp), ...(date ? { date } : {}) }), emp);
  const startMaterial = (chatId, emp, tx) => askMat(make(emp, chatId, { kind: "mat", src: "tx", ref: tx.id, amount: int(tx.amount), date: tx.date, line: tx.line }), emp);
  // Kartadan pul chiqdi (card-feed, faqat jonli xabar). targets: [{ emp, chatId }]
  async function onCardOut(item, targets) {
    if (item.dir !== "out" || item.personal || item.txId || item.orderId || (item.currency && item.currency !== "UZS") || !(Number(item.amount) > 0)) return;
    if (now().getTime() - Date.parse(item.at) > 6 * 3600000) return;
    for (const { emp, chatId } of targets) {
      if (state().items.some((x) => x.ref === item.id && x.empId === emp.id)) continue;
      const a = make(emp, chatId, { kind: "card", src: "card", ref: item.id, amount: int(item.amount), date: c.localDate(item.at), line: "UVIXPRINT", shop: cut(item.merchant || item.kind || "", 60), hm: c.localHm(item.at) });
      await cardQ(a);
    }
  }
  // Sessiya ochilmaydi: karta xabari yarim qolgan boshqa yozuvni buzmasin. Javobiga «material» deb yozsa ham bo'ladi
  const cardQ = (a) => ask(a, `💳 Kartadan <b>${fmt(a.amount)}</b> so'm chiqdi\n${esc([a.shop, a.hm].filter(Boolean).join(" · "))}\n\n<b>Bu nima uchun?</b>`, [[btn("🧱 Material", B(a, "mt")), btn("Boshqa rasxod", B(a, "co"))]]);
  function toMat(a, emp) {
    if (a.kind === "what") { // naqd xarid — shu bosishda yoziladi
      const tx = atomic.run(() => { const t = c.recordExpense({ line: a.line, amount: a.amount, note: "material", category: "Material", subcategory: matSub(a), user: emp }); Object.assign(a, { kind: "mat", src: "tx", ref: t.id, date: t.date }); put(a); return t; });
      c.touch(emp, a.line);
      return c.showSaved(a.chatId, emp, { kind: "exp", id: tx.id, line: a.line, amount: a.amount }).then(() => askMat(a, emp));
    }
    a.kind = "mat"; put(a); return askMat(a, emp);
  }

  // --- Yangi mijoz ---
  async function newName(a, name) {
    name = String(name || "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (!/\p{L}/u.test(name)) return ask(a, "<b>Yangi mijozning ismi?</b>", [[btn("‹ Orqaga", B(a, "b"))]], "name");
    a.newName = name; put(a);
    return ask(a, `<b>${esc(name)}</b>. Telefoni?\nmasalan: 90 123 45 67`, [[btn("Telefonsiz", B(a, "np")), btn("‹ Orqaga", B(a, "b"))]], "phone");
  }
  async function newPhone(a, emp, text) {
    const d = digits(text);
    if (d.length < 9 || d.length > 15) return ask(a, "Raqam to'liq emas. Masalan: 90 123 45 67", [[btn("Telefonsiz", B(a, "np")), btn("‹ Orqaga", B(a, "b"))]], "phone");
    const hit = book(emp).accounts.find((x) => digits(x.phone).slice(-9) === d.slice(-9) && digits(x.phone).length >= 9);
    if (hit) { a.opts = [hit.key]; a.newPhone = d; put(a); return ask(a, `Bu raqam CRMda bor: <b>${esc(hit.name)}</b>. Shu mijozmi?`, [[btn(`Ha, ${cut(hit.name, 24)}`, B(a, "w", 0)), btn("Yo'q, yangi", B(a, "nf"))]]); }
    return createLead(a, emp, d);
  }
  function leadCore(a, emp, phone) {
    const at = now().toISOString();
    atomic.run(() => {
      const lead = { id: rid(), customer: a.newName, phone: phone ? `+${phone.length === 9 ? "998" : ""}${phone}` : "", source: "Kassa boti", estimatedValue: 0, manager: emp.name, notes: "", stage: "new", orderId: null, createdBy: emp.name, createdAt: at, stageAt: at, line: a.line, tgPending: true, askEmp: emp.id };
      write("uvix:leads", [lead, ...list("uvix:leads")]);
      audit(emp.name, `Kassa boti: yangi mijoz ${a.newName}`);
      a.acc = { key: `l:${lead.id}`, name: lead.customer, chatId: null, leadId: lead.id, username: "" }; a.orderIds = []; a.isNew = true; put(a);
    });
  }
  async function createLead(a, emp, phone) { leadCore(a, emp, phone); return askNote(a); }
  // Mijoz chatga bog'landi (bot, CRM yoki o'zi yozganda): hisobida turgan naqdi ham shu chatda ko'rinadi
  function onLeadLinked(lead) {
    if (!lead?.telegramChatId) return;
    const h = readJson(HOLD, {}) || {}; let ch = false;
    const nm = (readJson("uvix:telegramContacts", {}) || {})[lead.telegramChatId] || {};
    for (const r of list("uvix:transfers")) if (r && r.kind === "income" && !r.deletedAt && !r.linked && r.who?.leadId === lead.id && !h[`cash:${r.id}`]) { h[`cash:${r.id}`] = { chatId: String(lead.telegramChatId), name: nm.name || lead.customer, username: nm.username || "", by: r.createdBy || "", at: now().toISOString() }; ch = true; }
    if (ch) write(HOLD, h);
  }
  // Notanish chat yozdi: botda ochilgan, hali chatsiz mijozga ismi o'xshasa — bir marta so'raladi
  async function onUnknownChat(chatId, { name } = {}) {
    if (!c.nameScore || !name) return;
    const l = list("uvix:leads").find((x) => x && !x.deletedAt && !x.telegramChatId && x.source === "Kassa boti" && x.askEmp && c.nameScore(x.customer, name) >= 2);
    const emp = l && c.activeEmps().find((e) => e.id === l.askEmp);
    if (!emp || emp.role !== "admin" || state().items.some((x) => x.kind === "join" && x.leadId === l.id && x.chat === String(chatId))) return;
    const to = c.chatOfEmp?.(emp.id); if (!to) return;
    const a = make(emp, to, { kind: "join", leadId: l.id, chat: String(chatId) });
    await ask(a, `Telegramdan <b>${esc(name)}</b> yozdi. Bu siz qo'shgan <b>${esc(l.customer)}</b>mi?`, [[btn("Ha, bog'la", B(a, "j")), btn("Yo'q", B(a, "0"))]]);
  }

  const canUndo = (a) => a.status === "done" && !!a.doneAt && now().getTime() - Date.parse(a.doneAt) <= UNDO_MS;
  // Qaytarishning o'zi: savol yana ochiq holatga o'tadi
  function undoCore(a, emp) {
    if (a.kind === "in") {
    atomic.run(() => {
      const r = list("uvix:transfers").find((x) => x && x.id === a.incomeId);
      if (!r || (r.deletedAt && !r.linked)) fail(409, "Kirim ilovada o'chirilgan");
      if (r.linked) c.unlinkIncome(a.incomeId, emp);
      dropHold(a.incomeId); if (a.restId) dropHold(a.restId);
      const all = list("uvix:transfers"), x = all.find((y) => y && y.id === a.incomeId); delete x.who;
      if (a.fresh) { x.deletedAt = now().toISOString(); x.deletedBy = emp.name; a.incomeId = null; } else x.note = "Boshqa kirim";
      write("uvix:transfers", all);
      if (a.date) c.reconcile(a.line, a.date);
      audit(emp.name, `Kassa boti: bekor qilindi ${fmt(a.amount)} so'm (kirim)`);
      Object.assign(a, { status: a.incomeId ? "later" : "open", stage: "who", acc: null, orderIds: [], restId: null }); put(a);
    });
    } else if (a.kind === "mat") {
      if (a.src === "card" || arr(a.bound).length) {
        const r = capture((res) => c.expenseBind({ user: { id: emp.id, name: emp.name, role: emp.role }, body: { src: a.src, id: a.ref, clear: true } }, res));
        if (r.code >= 400) fail(r.code, r.body?.message);
      }
      Object.assign(a, { status: "open", bound: [], pick: [], pickOpts: null }); put(a);
    } else if (a.kind === "nomat") {
      atomic.run(() => { const os = list("uvix:orders"), o = os.find((x) => x && x.id === a.ref && !x.deletedAt); if (!o) fail(404, "Buyurtma topilmadi"); if (a.matAt && o.matAt !== a.matAt) fail(409, "Bu javob keyin boshqa joyda o'zgartirilgan, bekor qilinmadi"); restore(o, a.was, now().toISOString()); write("uvix:orders", os); a.status = "open"; put(a); });
    }
  }
  async function undo(a, emp) {
    if (!canUndo(a)) return say(a.chatId, "Buni endi bot orqali qaytarib bo'lmaydi (5 daqiqa o'tdi). Ilovadan o'zgartiring.");
    try { undoCore(a, emp); } catch (e) { return say(a.chatId, `❌ ${esc(e.message)}`); }
    return a.kind === "in" ? askWho(a, emp, "↩ Bekor qilindi. ") : a.kind === "mat" ? askMat(a, emp, "↩ Bekor qilindi. ") : say(a.chatId, "↩ Bekor qilindi: material yana kutilyapti.");
  }

  // ---------- Tugmalar ----------
  async function onCallback(chatId, emp, data, msgId) {
    const [, , act, id, arg] = data.split(":");
    const a = get(id);
    if (!a) return say(chatId, "Bu savol eskirgan. Summani qaytadan yozing.");
    if (a.empId !== emp.id) return say(chatId, "Bu savol boshqa xodimga berilgan.");
    if (act === "u") return undo(a, emp);
    if (act === "x") return switchLine(a, emp);
    if (!live(a)) return say(chatId, "Bu savolga javob berib bo'lingan.");
    a.chatId = String(chatId);
    const opt = arr(a.opts)[Number(arg)];
    const who = a.kind === "in", mat = a.kind === "mat";
    if (act === "0") { a.status = "done"; put(a); sessions.delete(chatId); return say(chatId, "Mayli, hech narsa yozilmadi."); }
    if (act === "in" && a.kind === "what") { a.kind = "in"; put(a); return askWho(a, emp); }
    if (act === "mt" && (a.kind === "what" || a.kind === "card")) return toMat(a, emp);
    if (act === "ex" && a.kind === "what") { setSess(chatId, { step: "ask", draft: { id: a.id, what: "exp" } }); return say(chatId, "Nima uchun? Yozing, masalan: <b>taksi</b>"); }
    if (act === "wg" && a.kind === "what") { a.status = "done"; put(a); sessions.delete(chatId); return c.startWage(chatId, emp, a.amount); }
    if (act === "co" && a.kind === "card") { a.status = "done"; put(a); return say(chatId, "Mayli. Turkumini CRMda, Pul bo'limida belgilaysiz."); }
    if (act === "op") return reask(a, emp);
    if (act === "l" && who) return laterIncome(a, emp);
    if (act === "l" && mat) return a.status === "open" ? bindMat(a, emp, [], "later") : (sessions.delete(chatId), say(chatId, "Mayli, kechqurun eslataman."));
    if (act === "w" && who && opt) return chooseAccount(a, emp, opt);
    if (act === "i" && who && a.acc) { a.orderIds = arg === "none" ? [] : arg === "all" ? [...arr(a.opts)] : opt ? [opt] : null; if (!a.orderIds) return; put(a); return askNote(a); }
    if (act === "b" && who) return askWho(a, emp);
    if (act === "s" && who) return finishIncome(a, emp, "");
    if (act === "n" && who) return newName(a, arg ? a.q : "");
    if (act === "np" && who && a.newName) return createLead(a, emp, "");
    if (act === "nf" && who && a.newName) return createLead(a, emp, a.newPhone || "");
    if (act === "m" && mat) { a.pick = []; a.pickOpts = null; put(a); return askMat(a, emp); }
    if (act === "o" && mat && opt) return bindMat(a, emp, [{ id: opt, amount: a.amount }]);
    if (act === "g" && mat) return bindMat(a, emp, []);
    if (act === "p" && mat) { a.pick = []; a.pickOpts = null; const v = splitView(a, emp); return say(chatId, v.text, v.rows); }
    if (act === "t" && mat) { const o = arr(a.pickOpts)[Number(arg)]; if (!o) return; a.pick = arr(a.pick).includes(o) ? a.pick.filter((x) => x !== o) : [...arr(a.pick), o]; const v = splitView(a, emp); return editOrSay(chatId, msgId, v); }
    if (act === "k" && mat && arr(a.pick).length > 1) {
      const os = new Map(book(emp).orders.map((o) => [o.id, o])), areas = a.pick.map((x) => os.get(x)?.area || 0);
      a.parts = splitByArea(a.amount, areas).map((v, i) => ({ id: a.pick[i], amount: v })); put(a);
      return ask(a, `${areas.every((x) => x > 0) ? "Kvadratiga qarab bo'ldim" : "Kvadrati hammasida yo'q, teng bo'ldim"}:\n\n${partsText(a, emp)}`, [[btn("✓ Shunday yoz", B(a, "y"))], [btn("Summani o'zim yozaman", B(a, "z")), btn("‹ Orqaga", B(a, "p"))]]);
    }
    if (act === "z" && mat && arr(a.pick).length > 1) { a.parts = []; return askPart(a, emp); }
    if (act === "y" && mat && arr(a.parts).length && a.parts.reduce((s, p) => s + p.amount, 0) === a.amount && a.parts.every((p) => p.amount > 0)) return bindMat(a, emp, a.parts);
    if (act === "nm" && a.kind === "nomat") return saveMat(a, emp, { state: "none" });
    if (act === "mh" && a.kind === "nomat") return startSum(a);
    if (act === "mu" && a.kind === "nomat") return saveMat(a, emp, { state: "has" });
    if (act === "ml" && a.kind === "nomat") { a.status = "done"; put(a); return say(chatId, `Mayli. ${WAIT_DAYS} kunda yozilmasa, kechqurun eslataman.`); }
    if (act === "j" && a.kind === "join") {
      try { const { lead } = c.chatLink.link(a.leadId, a.chat, emp); onLeadLinked(lead); a.status = "done"; put(a); return say(chatId, `🔗 Bog'landi. <b>${esc(lead.customer)}</b>ning puli ham endi shu akkauntda.`); } catch (e) { return say(chatId, `❌ ${esc(e.message)}`); }
    }
  }
  async function switchLine(a, emp) {
    const to = LINES.find((l) => l !== a.line);
    if (a.kind !== "in" || a.status !== "done" || arr(a.orderIds).length || !linesOf(emp).includes(to) || now().getTime() - Date.parse(a.doneAt) > UNDO_MS) return say(a.chatId, "Buni endi bot orqali o'zgartirib bo'lmaydi. Ilovadan o'zgartiring.");
    const all = list("uvix:transfers"), r = all.find((x) => x && x.id === a.incomeId && !x.deletedAt && !x.linked); if (!r) return;
    r.to = { ...r.to, line: to }; write("uvix:transfers", all);
    if (a.date) { c.reconcile(a.line, a.date); c.reconcile(to, a.date); }
    const from = a.line; a.line = to; put(a); c.touch(emp, to);
    return say(a.chatId, `✅ <b>+${fmt(a.amount)}</b> · ${esc(a.acc.name)} endi ${NAME[to]} naqdda.\n${c.kassaLine(to, a.date)}`, [[btn("↩ Bekor", B(a, "u")), btn(`⇄ ${NAME[from]}`, B(a, "x"))]]);
  }
  const reask = (a, emp) => (a.kind === "in" ? askWho(a, emp) : a.kind === "mat" ? askMat(a, emp) : a.kind === "card" ? cardQ(a) : a.kind === "what" ? ask(a, `<b>${fmt(a.amount)}</b> so'm. <b>Bu nima?</b>`, [[btn("➕ Pul oldim", B(a, "in"))], [btn("🧱 Materialga ketdi", B(a, "mt")), btn("👷 Xodimga berdim", B(a, "wg"))], [btn("➖ Boshqa rasxod", B(a, "ex")), btn("Hech narsa", B(a, "0"))]]) : null);

  // ---------- Yozilgan matn / ovoz (sess.step === "ask") ----------
  async function onText(chatId, emp, s, text, message) {
    const a = get(s.draft.id), what = s.draft.what;
    if (!a || a.empId !== emp.id || !live(a)) { sessions.delete(chatId); return false; }
    a.chatId = String(chatId);
    const voice = message?.voice || message?.audio;
    if (voice) {
      if (what !== "note" || !c.transcribe) return false;
      let t = ""; try { t = await c.transcribe(voice); } catch (e) { console.error("Kassa boti, ovozli izoh:", e.message); }
      if (!t) { await say(chatId, "Ovozdan matn chiqmadi. Izohni yozib yuboring yoki «Izohsiz saqlash»ni bosing."); return true; }
      await finishIncome(get(a.id), emp, t); return true;
    }
    if (!text) return false;
    if (what === "note") { if (c.parseBare(text)) return false; await finishIncome(a, emp, text); }
    else if (what === "who" || what === "mat") {
      const n = c.parseBare(text)?.amount; // javob o'rniga yangi summa yozildi — eskisi ochiq qoladi, kechqurun eslatiladi
      if (n && !search(book(emp).accounts, text).length) return false;
      await found(a, emp, text);
    } else if (what === "name") await newName(a, text);
    else if (what === "phone") await newPhone(a, emp, text);
    else if (what === "part") {
      const v = parseAmount(text), left = a.amount - arr(a.parts).reduce((x, p) => x + p.amount, 0);
      if (!v || v >= left) { await say(chatId, `Summa ${fmt(left)}dan kam bo'lsin. Qaytadan yozing 👇`); return true; }
      a.parts.push({ id: a.pick[a.parts.length], amount: v }); await askPart(a, emp);
    } else if (what === "matsum") {
      if (/\p{L}/u.test(text.replace(/material\p{L}*|so['ʻ‘’`]?m|сум|uzs|ming|mln|million|(?<=\d\s*)k(?!\p{L})/giu, ""))) return false; // «taksi 30 000» — bu javob emas, yangi yozuv
      const v = parseAmount(text); if (!v) { await say(chatId, "Summani raqam bilan yozing, masalan: <b>600 000</b>"); return true; }
      await saveMat(a, emp, { state: "sum", amount: v });
    } else if (what === "exp") { a.status = "done"; put(a); sessions.delete(chatId); await c.startExpense(chatId, emp, a.amount, text.slice(0, 200)); } else return false;
    return true;
  }
  // Savol javobsiz qoldi, yangi summa yozildi — eskisi jimgina yo'qolib ketmasin
  async function leave(chatId, emp, s) {
    const a = get(s.draft.id);
    if (a && a.empId === emp.id && a.status === "open" && a.kind === "in" && !a.incomeId) await say(chatId, `⏸ Oldingi kirim <b>${fmt(a.amount)}</b>${a.acc ? ` (${esc(a.acc.name)})` : ""} hali yozilmadi. Yuqoridagi tugmadan davom eting, bo'lmasa kechqurun eslataman.`);
  }
  // «material» deb yozildi: so'nggi javobsiz karta savoli (12 soat ichida)
  function lastCard(emp) { const t = now().getTime(); return state().items.filter((x) => x.kind === "card" && x.status === "open" && x.empId === emp.id && t - Date.parse(x.at) < 12 * 3600000).pop() || null; }

  // ---------- Kechki eslatma ----------
  function openOf(emp) {
    const out = [], tr = new Map(list("uvix:transfers").filter(Boolean).map((r) => [r.id, r])), holds = readJson(HOLD, {}) || {};
    for (const a of state().items.filter((x) => live(x) && x.empId === emp.id)) {
      if (a.kind === "in") {
        const r = a.incomeId && tr.get(a.incomeId);
        if (a.incomeId && (!r || r.deletedAt || r.linked || holds[`cash:${r.id}`])) { a.status = "done"; put(a); continue; }
        out.push({ a, t: `Naqd kirim <b>${fmt(a.amount)}</b>: kimdanligi yo'q${a.incomeId ? "" : ", hali yozilmagan"}`, b: `Kirim ${fmt(a.amount)}: kimdan?` });
      } else if (a.kind === "mat") { // faqat material so'raladi: taksi, ijara va boshqa chiqimga turi bilan izoh yetadi (02.01.2027)
        const it = a.src === "card" ? arr(readJson("uvix:cardTx", {})?.items).find((x) => x && x.id === a.ref) : itemOf(a);
        const txs = a.src === "card" && it ? list("uvix:transactions").filter((x) => x && !x.deletedAt && [it.txId, ...arr(it.txIds)].includes(x.id)) : [];
        if (!it || it.relatedOrderId || txs.some((x) => x.relatedOrderId) || (a.src === "card" && (it.personal || it.orderId))) { a.status = "done"; put(a); continue; }
        out.push({ a, t: `Material <b>${fmt(a.amount)}</b>: buyurtmasi yo'q`, b: `Material ${fmt(a.amount)}: qaysi ishga?` });
      } else if (a.kind === "what") out.push({ a, t: `<b>${fmt(a.amount)}</b>: nimaligi aytilmagan, yozilmagan`, b: `${fmt(a.amount)}: bu nima?` });
    }
    return out;
  }
  // all — mini-ilova: eslatma sanog'isiz, hammasi
  function waitingLong(emp, all = false) {
    const st = state(), lim = new Date(Date.parse(`${today()}T12:00:00Z`) - WAIT_DAYS * DAY).toISOString().slice(0, 10), pay = new Map(list("uvix:orders").filter(Boolean).map((o) => [o.id, arr(o.payments).filter((p) => p && !p.deletedAt).map((p) => String(p.date || "")).sort()[0] || ""]));
    const seen = (id) => Number(st.reminded?.[id]) || 0, said = new Map(list("uvix:orders").filter((o) => o?.matHas?.at).map((o) => [o.id, c.localDate(o.matHas.at)])), hasDay = (id) => said.get(id) || "";
    return book(emp).orders.filter((o) => o.mat === "wait" && o.paid > 0 && pay.get(o.id) >= st.since && pay.get(o.id) <= lim && hasDay(o.id) <= lim && (all || seen(remKey(o)) < MAX_REMIND)).slice(0, all ? 20 : 3);
  }
  const remKey = (o) => (o.matHas ? `${o.id}:s` : o.id); // «bor» deyilgandan keyin summasi alohida eslatiladi
  // Xabar yoki null. Ochiq narsa bo'lmasa — jim
  function eveningText(emp, chatId) {
    const open = openOf(emp), wait = emp.role === "admin" ? waitingLong(emp) : [];
    if (!open.length && !wait.length) return null;
    const show = open.slice(-5), rows = show.map((x) => [btn(cut(x.b, 48), B(x.a, "op"))]), t = show.map((x) => x.t);
    if (wait.length) {
      for (const o of wait) { const a = make(emp, chatId, { kind: "nomat", ref: o.id }); t.push(`${esc(ordLabel(o))}: ${o.matHas ? "materiali bor, summasi yozilmagan" : "materiali 3 kundan beri kutilyapti"}`); rows.push(...(o.matHas ? [[btn(cut(`${o.acc.name}: summasini yozish`, 48), B(a, "mh"))]] : [[btn(cut(`${o.acc.name}: material kerak emas`, 48), B(a, "nm"))], [btn(cut(`${o.acc.name}: bor`, 48), B(a, "mh"))]])); }
      const st = state(); st.reminded = Object.fromEntries(Object.entries(st.reminded || {}).slice(-300)); for (const o of wait) st.reminded[remKey(o)] = (Number(st.reminded[remKey(o)]) || 0) + 1; save(st);
    }
    return { text: `🌙 <b>Ochiq qolganlar: ${open.length + wait.length} ta</b>\n\n${t.map((x, i) => `${i + 1}. ${x}`).join("\n")}${open.length > show.length ? `\n… yana ${open.length - show.length} ta` : ""}`, rows };
  }
  const init = () => { if (!readJson(KEY, null)) save(state()); };

  // ---------- Rasmli oyna (/tg/tanlash) ----------
  function forPick(id, emp) {
    const a = get(id); if (!a || a.empId !== emp.id) fail(404, "Savol topilmadi. Botda qaytadan yozing");
    if (!live(a) || !["in", "mat"].includes(a.kind)) fail(409, "Bu savolga javob berib bo'lingan");
    const bk = book(emp), s = (x, extra = "") => [x.name, x.customer, x.username, digits(x.phone), extra].filter(Boolean).join(" ").toLowerCase();
    const card = (x) => ({ v: `a:${x.key}`, name: x.name, chat: x.chatId, s: s(x), due: x.due, sub: x.due ? "" : x.orders[0] ? [dm(x.orders[0].date), m2(x.orders[0].area)].filter(Boolean).join(", ") : x.phone ? `••• ${digits(x.phone).slice(-4)}` : x.lastAt ? "yozgan" : "" });
    const work = (o) => ({ v: `o:${o.id}`, name: o.acc.name, chat: o.acc.chatId, s: s(o.acc, norm(o.title)), due: 0, sub: o.title, sub2: [dm(o.date), m2(o.area)].filter(Boolean).join(", ") });
    let groups;
    if (a.kind === "in") {
      const sorted = [...bk.accounts].sort((x, y) => recency(y).localeCompare(recency(x)));
      groups = [{ title: "Qarzi bor", items: sorted.filter((x) => x.due > 0).sort((x, y) => exact(y, a.amount) - exact(x, a.amount)).slice(0, 150).map(card) }, { title: "Boshqalar", items: sorted.filter((x) => !(x.due > 0)).slice(0, 400).map(card) }];
    } else {
      const w = waiting(bk, a), ids = new Set(w.map((o) => o.id));
      groups = [{ title: "Material kutilyapti", items: w.slice(0, 100).map(work) }, { title: "Boshqa ishlar", items: bk.orders.filter((o) => !ids.has(o.id)).sort((x, y) => y.date.localeCompare(x.date)).slice(0, 200).map(work) }];
    }
    const chats = [...new Set(groups.flatMap((g) => g.items.map((x) => x.chat)).filter(Boolean))].slice(0, 300), av = c.avatars ? c.avatars(chats) : {};
    for (const g of groups) for (const x of g.items) { x.avatar = (x.chat && av[x.chat]) || null; delete x.chat; }
    return { id: a.id, mode: a.kind === "in" ? "who" : "mat", amount: a.amount, groups: groups.filter((g) => g.items.length) };
  }
  async function doPick(id, emp, v) {
    forPick(id, emp); // huquq va holat tekshiruvi
    const a = get(id); v = String(v || "");
    if (a.msgId) c.clearButtons(a.chatId, a.msgId);
    if (a.kind === "in" && v.startsWith("a:")) { if (!book(emp).acc(v.slice(2))) fail(404, "Akkaunt topilmadi"); return chooseAccount(a, emp, v.slice(2)); }
    if (a.kind === "in" && v === "new") return newName(a, "");
    if (a.kind === "mat" && v.startsWith("o:")) return bindMat(a, emp, [{ id: v.slice(2), amount: a.amount }]);
    if (a.kind === "mat" && v === "stock") return bindMat(a, emp, []);
    fail(400, "Noto'g'ri tanlov");
  }

  return { init, askHas, startIncome, startMaterial, askWhat, onCardOut, toMat, lastCard, onCallback, onText, leave, onLeadLinked, onUnknownChat, eveningText, forPick, doPick, book, get,
    core: { book, recency, exact, routeOf, waiting, waitingLong, openOf, make, put, live, leadCore, incomeCore, bindCore, undoCore, canUndo, needHas, matCore, asking: (orderId) => state().items.filter((x) => x.kind === "nomat" && x.ref === orderId && live(x)), matSub, dueOf, dm, m2 } };
}
module.exports = { createCashAsk, materialOf, splitByArea, KEY };
