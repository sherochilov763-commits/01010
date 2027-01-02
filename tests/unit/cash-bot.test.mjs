// Kassa boti (166): kirim / chiqim / yangi mijoz + buyurtma, kechki sanash, «Hisobsiz farq»;
// serverdagi kassa hisobi (cash-calc.js) brauzerdagi lib/kassa.js bilan bir xil.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const breq = createRequire(path.resolve(here, "../../backend/package.json"));
const registerQuotes = breq("./quotes.js");
const registerCashBot = breq("./cash-bot.js");
const calc = breq("./cash-calc.js");
const { parseEntry, parseAmount, guessCategory } = registerCashBot;
const { createChatLink } = breq("./chat-link.js");

const EMPS = [
  { id: "adm", name: "Admin", role: "admin" },
  { id: "mgr", name: "Akmal", role: "manager", line: "UVONYX" },
  { id: "op", name: "Aziza", role: "operator" },
];
const NOW = new Date("2026-12-09T15:30:00Z"); // Toshkent 20:30
function setup({ orders = [], settings = {}, link = null } = {}) {
  const kv = new Map([["uvix:orders", JSON.stringify(orders)], ["uvix:leads", "[]"], ["uvix:transactions", "[]"], ["uvix:transfers", "[]"], ["uvix:settings", JSON.stringify(settings)], ["uvix:sales", JSON.stringify({ advancePct: 0 })]]);
  const routes = {};
  const reg = (m) => (p, ...h) => { routes[`${m} ${p}`] = h[h.length - 1]; };
  const app = { get: reg("GET"), put: reg("PUT"), post: reg("POST"), delete: reg("DELETE") };
  const msgs = []; const handlers = []; const dm = [];
  const bot = {
    // «Materiali bormi?» savoli alohida sinaladi (cash-ask.test.mjs) — bu yerda ro'yxatga olinmaydi
    api: async (m, b) => { if ((m === "sendMessage" || m === "editMessageText") && !/materiali bormi\?/.test(b.text || "")) msgs.push(b); return {}; },
    onMessage: (fn, first) => (first ? handlers.unshift(fn) : handlers.push(fn)),
    sendToEmployee: async (id, text, extra) => { dm.push({ id, text, extra }); return true; },
    isLinked: (id) => id !== "op",
  };
  const deps = { getStmt: { get: (k) => (kv.has(k) ? { value: kv.get(k) } : undefined) }, upsertStmt: { run: (k, v) => kv.set(k, v) }, readEmployees: () => EMPS, requireAuth: () => {}, now: () => NOW };
  const quotes = registerQuotes(app, { ...deps, requireAdmin: () => {}, requireStaff: () => {}, bot });
  const read0 = (k, d) => (kv.has(k) ? JSON.parse(kv.get(k)) : d);
  const chatLink = link ? createChatLink({ read: read0, write: (k, v) => kv.set(k, JSON.stringify(v)), summaries: () => new Map(Object.entries(link.chats || {}).map(([id, date]) => [id, { recent: [{ date, text: "salom" }] }])), resolveUsername: async (u) => (link.users || {})[u] || null, now: () => NOW }) : null;
  const cash = registerCashBot(app, { ...deps, bot, quotes, chatLink, startScheduler: false });
  const read = (k) => JSON.parse(kv.get(k) || "null");
  const last = () => msgs[msgs.length - 1];
  const btns = (m = last()) => (m?.reply_markup?.inline_keyboard || []).flat();
  const say = (empId, text) => cash.handle({ empId, chatId: `c-${empId}`, message: { text } });
  const tap = (empId, labelOrData) => {
    const b = btns().find((x) => x.text.includes(labelOrData) || x.callback_data === labelOrData);
    assert.ok(b, `tugma topilmadi: ${labelOrData} — ${btns().map((x) => x.text).join(" | ")}`);
    return cash.handle({ empId, chatId: `c-${empId}`, callback: { id: "q", data: b.callback_data, message: { message_id: 1 } } });
  };
  const call = (key, { body = {}, query = {}, user = EMPS[0], scope = null } = {}) => new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(d) { resolve({ code: this.code, data: d }); } };
    routes[key]({ body, query, user, can: () => true, scopeFor: () => scope }, res);
  });
  return { kv, read, msgs, last, btns, say, tap, call, cash, dm, chatLink };
}
const ORDER = { id: "o1", orderNumber: "UV-261205-003", customer: "Aziz (Mebel Pro)", subcategory: "UVIXPRINT", date: "2026-12-05", agreementUzs: 2000000, payments: [{ id: "p", amount: 1200000, date: "2026-12-05", paymentType: "naqd", fact: { by: "cash" } }], customerTelegram: "aziz_mebel" };

test("matn tahlili: +/− summa, izoh, ming/mln", () => {
  assert.deepEqual(parseEntry("+1 200 000 UV-261209-002"), { in: true, amount: 1200000, note: "UV-261209-002" });
  assert.deepEqual(parseEntry("-180 000 taksi"), { in: false, amount: 180000, note: "taksi" });
  assert.deepEqual(parseEntry("−45000"), { in: false, amount: 45000, note: "" });
  assert.equal(parseEntry("+500k Aziz").amount, 500000);
  assert.equal(parseEntry("+1.5 mln").amount, 1500000);
  assert.equal(parseEntry("salom"), null);
  assert.equal(parseEntry("+0"), null);
  assert.deepEqual(guessCategory("taksi uyga"), { category: "Logistika", subcategory: "Taxi" });
  assert.deepEqual(guessCategory("benzin"), { category: "Logistika", subcategory: "Transport" });
  assert.deepEqual(guessCategory("non"), { category: "Boshqa", subcategory: "Boshqa" });
});

test("nuqta yoki vergul bilan yozilgan minglik summa 1000 marta kichrayib ketmaydi", () => {
  const sum = { "+600.000": 600000, "+1.500.000": 1500000, "+600,000": 600000, "+1.500.000 so'm": 1500000, "+1 500.000": 1500000, "+1.500.000,00": 1500000, "+1.5 mln": 1500000, "+1,5 mln": 1500000, "+1,25 mln": 1250000, "+45 ming": 45000, "+2.500 ming": 2500000, "+500k": 500000, "+600 000": 600000, "+600000.": 600000, "+45000": 45000 };
  for (const [t, n] of Object.entries(sum)) { assert.equal(parseEntry(t)?.amount, n, t); assert.equal(parseAmount(t.slice(1)), n, `faqat summa: ${t}`); }
  assert.deepEqual(parseEntry("-1.450.000 material"), { in: false, amount: 1450000, note: "material" });
  assert.deepEqual(parseEntry("+600.000 so'm Kamron"), { in: true, amount: 600000, note: "Kamron" });
  assert.deepEqual(parseEntry("+1.200.000 UV-261209-002"), { in: true, amount: 1200000, note: "UV-261209-002" });
  assert.deepEqual(parseEntry("-12 000 2 ta non"), { in: false, amount: 12000, note: "2 ta non" });
  assert.equal(parseEntry("+1.5"), null, "birliksiz kasr 2 so'm bo'lib yozilmaydi");
  assert.equal(parseAmount("1.5"), 0);
});

test("buyurtma raqami bilan to'lov: 183 — savolsiz darhol yoziladi («↩ Bekor» bilan), qarzdan ko'p bo'lmaydi", async () => {
  const t = setup({ orders: [ORDER] });
  await t.say("adm", "+900 000 UV-261205-003");
  assert.match(t.last().text, /qarzdan \(800 000\) ko'p/);
  await t.say("adm", "+500 000 uv-261205-003");
  const saved = t.msgs[t.msgs.length - 2]; // oxirgisi — 190: «💰 Qolgani qachon?»
  assert.ok(t.btns(saved).some((b) => b.text === "↩ Bekor"));
  const o = t.read("uvix:orders")[0];
  assert.equal(o.payments.length, 2);
  assert.deepEqual([o.payments[1].amount, o.payments[1].paymentType, o.payments[1].createdBy], [500000, "naqd", "Admin"]);
  assert.match(saved.text, /qarz qoldi 300 000/);
  assert.match(t.last().text, /Qolgani <b>300 000<\/b> qachon/);
});

test("mijoz ismi / @telegram bilan qidirish → ochiq buyurtmaga to'lov", async () => {
  const t = setup({ orders: [ORDER] });
  await t.say("adm", "+300 000 Aziz");
  assert.match(t.last().text, /Topildi \(1\)/);
  assert.ok(!t.btns().some((b) => /UV-/.test(b.text)), "tugmada buyurtma raqami emas, mijoz nomi");
  await t.tap("adm", "Aziz (Mebel Pro)");
  assert.equal(t.read("uvix:orders")[0].payments.length, 2);
  await t.say("adm", "+100 000 @aziz_mebel");
  assert.match(t.last().text, /Topildi \(1\)/);
});

test("yangi mijoz + buyurtma: narx → bosqich → menejer → kassa → bitta tasdiq; smeta to'ldirilmagan", async () => {
  const t = setup();
  await t.say("adm", "+1 000 000 Jasur @jasur_uz");
  assert.match(t.last().text, /topilmadi/);
  await t.tap("adm", "Yangi mijoz");
  await t.say("adm", "500 000");
  assert.match(t.last().text, /kam bo'lmasin/);
  await t.say("adm", "3 000 000");
  await t.tap("adm", "Pechat");
  await t.tap("adm", "Akmal");
  await t.tap("adm", "ONYX naqd");
  assert.match(t.last().text, /Qoldiq: <b>2 000 000/);
  assert.equal(t.read("uvix:orders").length, 0, "tasdiqsiz yaratilmadi");
  await t.tap("adm", "Yaratish va saqlash");
  const [o] = t.read("uvix:orders");
  assert.match(o.orderNumber, /^ON-261209-001$/);
  assert.deepEqual([o.customer, o.agreementUzs, o.subcategory, o.manager, o.prodStage, o.smetaPending, o.customerTelegram], ["Jasur", 3000000, "UVONYX", "Akmal", "printing", true, "jasur_uz"]);
  assert.deepEqual(o.payments.map((p) => [p.amount, p.paymentType]), [[1000000, "naqd"]]);
  const [l] = t.read("uvix:leads");
  assert.equal(l.orderId, o.id); assert.equal(l.telegramUsername, "jasur_uz"); assert.equal(l.source, "Kassa boti");
  assert.match(t.last().text, /ON-261209-001/);
});

test("chiqim → rasxod (naqd, yo'nalish), turkumni o'zgartirish; buyurtmasiz kirim", async () => {
  const t = setup({ settings: {} });
  t.kv.set("uvix:categories", JSON.stringify({ Logistika: ["Taxi", "Transport"], Material: ["Shisha", "Boshqa material"], Boshqa: ["Boshqa"] }));
  await t.say("adm", "-45 000 benzin");
  assert.match(t.last().text, /Yozildi: <b>−45 000[\s\S]*UVIX naqd/, "savolsiz — kassa so'ralmaydi");
  await t.tap("adm", "Turkum");
  await t.tap("adm", "Material");
  const [tx] = t.read("uvix:transactions");
  assert.deepEqual([tx.type, tx.amount, tx.paymentType, tx.line, tx.category, tx.subcategory, tx.note], ["chiqim", 45000, "naqd", "UVIXPRINT", "Material", "Boshqa material", "benzin"]);
  await t.say("adm", "+300 000");
  assert.match(t.last().text, /Kimdan\?/);
  assert.equal(t.read("uvix:transfers").length, 0, "javobsiz hech narsa yozilmaydi");
  await t.tap("adm", "Keyin");
  await t.tap("adm", "⇄ ONYX");
  const [inc] = t.read("uvix:transfers");
  assert.deepEqual([inc.kind, inc.amount, inc.to.line, inc.to.type], ["income", 300000, "UVONYX", "naqd"]);
  await t.say("adm", "-10 000 taksi");
  assert.match(t.last().text, /ONYX naqd/, "oxirgi tanlangan kassa eslab qolinadi");
  await t.tap("adm", "↩ Bekor");
  assert.equal(t.read("uvix:transactions").filter((x) => !x.deletedAt).length, 1, "bekor — o'chdi");
});

test("huquq: operator yoza olmaydi; katta menejer faqat o'z yo'nalishi (kassa tugmasi so'ralmaydi)", async () => {
  const t = setup();
  await t.say("op", "-10 000 taksi");
  assert.match(t.last().text, /faqat rahbar va katta menejer/);
  assert.match(t.last().text, /Aziza/, "kim sifatida ulangani aytiladi");
  await t.cash.handle({ empId: null, chatId: "begona", message: { text: "-550 000" } });
  assert.match(t.last().text, /hech bir xodimga ulanmagan/);
  await t.say("mgr", "-10 000 taksi");
  assert.match(t.last().text, /Yozildi[\s\S]*ONYX naqd/);
  assert.ok(!t.btns().some((b) => /⇄/.test(b.text)), "bitta yo'nalish — almashtirish tugmasi yo'q");
  assert.equal(await t.cash.handle({ empId: "adm", chatId: "x", message: { text: "salom" } }), false, "boshqa matn — boshqa ishlovchilarga");
});

test("kechki sanash: 20:00 dan keyin bir marta; «Mos» va boshqa summa → hisobsiz farq + sabab", async () => {
  const t = setup({ orders: [ORDER] });
  assert.equal(await t.cash.eveningTick(), true);
  assert.equal(await t.cash.eveningTick(), false, "bir kunda bir marta");
  assert.deepEqual(t.dm.map((d) => d.id), ["adm", "mgr"]);
  assert.match(t.dm[0].text, /UVIX[\s\S]*Ertalab: 1 200 000[\s\S]*Kassada bo'lishi kerak: <b>1 200 000/);
  assert.doesNotMatch(t.dm[1].text, /UVIX\n/, "menejer — faqat ONYX");
  await t.cash.handle({ empId: "adm", chatId: "c-adm", callback: { id: "q", data: "cnt:x:UVIXPRINT" } });
  await t.say("adm", "1 180 000");
  assert.match(t.last().text, /Farq <b>−20 000/);
  await t.say("adm", "taksiga berildi");
  const [c] = t.read("uvix:transfers");
  assert.deepEqual([c.kind, c.expected, c.counted, c.diff, c.note, c.via], ["count", 1200000, 1180000, -20000, "taksiga berildi", "bot"]);
  assert.equal(calc.computeKassa(t.read("uvix:orders"), [], t.read("uvix:transfers")).UVIXPRINT.naqd.bal, 1180000);
  assert.ok(t.dm.some((d) => d.id !== "adm" && /farq/.test(d.text)) === false, "faqat boshqa rahbarlarga xabar (bu yerda yo'q)");
  await t.cash.handle({ empId: "adm", chatId: "c-adm", callback: { id: "q", data: "cnt:ok:UVIXPRINT" } });
  const [c2] = t.read("uvix:transfers");
  assert.deepEqual([c2.expected, c2.diff], [1180000, 0], "ikkinchi sanash oldingi farqni hisobga oladi");
});

test("sozlama: kechki sanash o'chirilgan yoki vaqti kelmagan", async () => {
  assert.equal(await setup({ settings: { cashCountOn: false } }).cash.eveningTick(), false);
  assert.equal(await setup({ settings: { cashCountTime: "21:00" } }).cash.eveningTick(), false);
});

test("ilovadagi «Sanash»: /api/kassa/count — server kutilganni o'zi hisoblaydi; yo'nalish huquqi", async () => {
  const t = setup({ orders: [ORDER] });
  const d = await t.call("GET /api/kassa/cash-day", { query: { line: "UVIXPRINT" } });
  assert.equal(d.data.expected, 1200000);
  const r = await t.call("POST /api/kassa/count", { body: { line: "UVIXPRINT", counted: 1250000, expected: 1 } });
  assert.deepEqual([r.data.record.expected, r.data.record.diff, r.data.record.via], [1200000, 50000, "app"]);
  const f = await t.call("POST /api/kassa/count", { body: { line: "UVIXPRINT", counted: 1 }, user: EMPS[1], scope: "UVONYX" });
  assert.equal(f.code, 403);
});

test("server va brauzer kassa hisobi bir xil (o'tkazma, boshqa kirim, sanash farqi)", async () => {
  const { computeKassa } = await import(pathToFileURL(path.resolve(here, "../../frontend/src/lib/kassa.js")).href);
  const orders = [ORDER, { id: "o2", subcategory: "UVONYX", payments: [{ amount: 700, date: "2026-12-08", paymentType: "karta", fact: { by: "card" } }] }];
  const txs = [{ type: "chiqim", amount: 100, date: "2026-12-08", paymentType: "naqd", line: "common", paidFrom: "UVONYX" }, { type: "chiqim", amount: 50, date: "2026-12-09", relatedOrderId: "o1" }];
  const tr = [{ date: "2026-12-08", from: { line: "UVIXPRINT", type: "naqd" }, to: { line: "UVONYX", type: "bank" }, amount: 30 },
    { kind: "income", date: "2026-12-09", to: { line: "UVONYX", type: "naqd" }, amount: 300 },
    { kind: "count", date: "2026-12-09", line: "UVIXPRINT", type: "naqd", diff: -20 }, { kind: "count", date: "2026-12-09", line: "UVONYX", type: "naqd", diff: 5 }];
  const a = computeKassa(orders, txs, tr), b = calc.computeKassa(orders, txs, tr);
  for (const l of calc.LINES) for (const p of calc.PAY_TYPES) assert.deepEqual({ ...a[l][p] }, { ...b[l][p] }, `${l} ${p}`);
  assert.equal(b.UVIXPRINT.naqd.bal, 1200000 - 50 - 30 - 20);
  assert.equal(b.UVONYX.naqd.bal, -100 + 300 + 5);
});

test("171: rasxod qaysi kassadan to'langani (paidFrom) har doim ustun — Naqd UVIX'dan ONYX uchun", async () => {
  const k = calc.computeKassa([], [{ id: "x", type: "chiqim", date: "2026-12-01", amount: 70000, paymentType: "naqd", category: "Material", line: "UVONYX", paidFrom: "UVIXPRINT" }], []);
  assert.equal(k.UVIXPRINT.naqd.out, 70000);
  assert.equal(k.UVONYX.naqd.out, 0);
  const { computeKassa } = await import(pathToFileURL(path.resolve(here, "../../frontend/src/lib/kassa.js")).href);
  const f = computeKassa([], [{ id: "x", type: "chiqim", date: "2026-12-01", amount: 70000, paymentType: "naqd", category: "Material", line: "UVONYX", paidFrom: "UVIXPRINT" }], []);
  assert.equal(f.UVIXPRINT.naqd.out, 70000);
});

test("183: pastki tugmalar, shablon (1 bosish / summa so'raladi), prixod — qarzdorlar, katta summa tasdiq bilan, shablon taklifi", async () => {
  const t = setup({ orders: [ORDER] });
  t.kv.set("uvix:categories", JSON.stringify({ Logistika: ["Taxi", "Transport"], Ovqat: ["Obed"], Kommunal: ["Elektr"], Boshqa: ["Boshqa"] }));
  await t.say("adm", "➖ Rasxod");
  assert.deepEqual(t.msgs[0].reply_markup.keyboard[0].map((b) => b.text), ["➖ Rasxod", "➕ Prixod", "💵 Kassa"], "birinchi marta — pastki tugmalar");
  assert.ok(t.btns().some((b) => /Taksi/.test(b.text)));
  // admin shablon qo'shadi: Obed 60 000
  const put = await t.call("PUT /api/kassa/templates", { body: { items: [{ id: "ob", emoji: "🍽", name: "Obed", kind: "out", category: "Ovqat", subcategory: "Obed", amount: 60000 }, { id: "tx", emoji: "🚕", name: "Taksi", kind: "out", category: "Logistika", subcategory: "Taxi" }], confirmOver: 1000000 } });
  assert.equal(put.data.items.length, 2);
  assert.equal((await t.call("PUT /api/kassa/templates", { body: {}, user: EMPS[1] })).code, 403, "faqat rahbar");
  await t.say("adm", "➖ Rasxod");
  await t.tap("adm", "Obed");
  let [tx] = t.read("uvix:transactions");
  assert.deepEqual([tx.amount, tx.category, tx.subcategory, tx.source], [60000, "Ovqat", "Obed", "bot"], "summali shablon — 1 bosish");
  await t.say("adm", "➖ Rasxod");
  await t.tap("adm", "Taksi");
  assert.match(t.last().text, /summa/);
  await t.say("adm", "45 000");
  [tx] = t.read("uvix:transactions");
  assert.deepEqual([tx.amount, tx.subcategory], [45000, "Taxi"]);
  await t.say("adm", "➖ Rasxod"); await t.tap("adm", "Taksi");
  assert.ok(t.btns().some((b) => b.text === "45 000"), "oxirgi summa tugma bo'lib chiqadi");
  await t.tap("adm", "45 000");
  await t.say("adm", "➖ Rasxod");
  assert.match(t.btns()[0].text, /Taksi/, "ko'p ishlatilgani tepada");
  // prixod: qarzdor → «To'liq»
  await t.say("adm", "➕ Prixod");
  await t.tap("adm", "Aziz (Mebel Pro)");
  await t.tap("adm", "To'liq 800 000");
  const o = t.read("uvix:orders")[0];
  assert.deepEqual([o.payments.length, o.payments[1].amount, o.payments[1].fact.by], [2, 800000, "cash"]);
  assert.match(t.last().text, /qarz yopildi/);
  await t.tap("adm", "↩ Bekor");
  assert.ok(t.read("uvix:orders")[0].payments[1].deletedAt, "to'lov bekor qilindi");
  // katta summa — tasdiq bilan
  await t.say("adm", "-1 500 000 material");
  assert.match(t.last().text, /Saqlaymi/);
  await t.tap("adm", "✓ Saqlash");
  assert.equal(t.read("uvix:transactions")[0].amount, 1500000);
  // bir xil xarajat 3 marta → shablon taklifi
  for (let i = 0; i < 3; i++) await t.say("adm", "-150 000 svet");
  assert.match(t.last().text, /Shablon qilaymi/);
  await t.tap("adm", "Ha");
  const cfg = await t.call("GET /api/kassa/templates");
  assert.ok(cfg.data.items.some((x) => x.category === "Kommunal" && x.amount === 150000));
});

test("184: botda yangi mijoz → Telegram chatiga bog'lash (ismi mos, @username, telefon, yozganda)", async () => {
  const t = setup({ link: { chats: { "555": "2026-12-09T15:20:00Z", "556": "2026-12-09T14:00:00Z", "on:9": "2026-12-09T15:00:00Z" }, users: { ali_uz: "557" } } });
  t.kv.set("uvix:telegramContacts", JSON.stringify({ "555": { name: "Jasur Karimov" }, "556": { name: "Dilshod" }, "557": { name: "Ali", username: "ali_uz" } }));
  const newCustomer = async (text) => {
    await t.say("adm", text); await t.tap("adm", "Yangi mijoz"); await t.say("adm", "3 000 000");
    await t.tap("adm", "Pechat"); await t.tap("adm", "Admin"); await t.tap("adm", "UVIX naqd"); await t.tap("adm", "Yaratish va saqlash");
  };
  await newCustomer("+1 000 000 Jasur");
  assert.match(t.last().text, /Qaysi Telegram chati/);
  assert.ok(t.btns()[0].text.startsWith("Jasur Karimov"), "ismi mos chat tepada");
  assert.ok(t.btns().some((b) => /Dilshod/.test(b.text)), "so'nggi yozishganlar ham");
  assert.ok(!t.btns().some((b) => /Chat on:9/.test(b.text)), "boshqa yo'nalish chati chiqmaydi");
  await t.tap("adm", "Jasur Karimov");
  let lead = t.read("uvix:leads").find((l) => l.customer === "Jasur");
  assert.equal(lead.telegramChatId, "555");
  await t.tap("adm", "↩ Bekor");
  assert.equal(t.read("uvix:leads").find((l) => l.customer === "Jasur").telegramChatId, null, "bekor — uzildi");
  // @username — o'zi bog'lanadi
  await newCustomer("+500 000 Ali @ali_uz");
  assert.match(t.last().text, /Telegram chatiga bog'landi/);
  assert.equal(t.read("uvix:leads").find((l) => l.customer === "Ali").telegramChatId, "557");
  // telefon — topilmadi → yozganda bog'lanadi
  await newCustomer("+200 000 Bobur");
  await t.tap("adm", "Telefon bilan");
  await t.say("adm", "90 111 22 33");
  assert.match(t.last().text, /yozganda chatiga o'zi bog'lanadi/);
  const l2 = t.chatLink.onIncoming("777", { phone: "998901112233" });
  assert.equal(l2?.customer, "Bobur");
  assert.throws(() => t.chatLink.link(lead.id, "777", { name: "x" }), /allaqachon «Bobur»/, "bitta chat — bitta mijoz");
});

test("kalit so'zlar: rahbar kategoriyaga so'z beradi, bot erkin yozuvda topadi; «Turkum» tuzatishi eslab qolinadi", async () => {
  const t = setup();
  t.kv.set("uvix:categories", JSON.stringify({ Ovqat: ["Obed", "Choy"], Logistika: ["Taxi"], Boshqa: ["Boshqa"] }));
  const r = await t.call("PUT /api/kassa/keywords", { body: { keywords: { "Ovqat|Obed": "obed, Tushlik", "Yo'q|x": ["a"] } } });
  assert.deepEqual(r.data.keywords, { "Ovqat|Obed": ["obed", "tushlik"] }, "yo'q kategoriya tashlanadi, so'zlar tozalanadi");
  await t.say("adm", "-60 000 tushlik ustaga");
  let [tx] = t.read("uvix:transactions");
  assert.deepEqual([tx.category, tx.subcategory], ["Ovqat", "Obed"]);
  // noma'lum so'z → Boshqa; «Turkum» → Ovqat → so'z eslab qolinadi
  await t.say("adm", "-15 000 choyxona");
  assert.equal(t.read("uvix:transactions")[0].category, "Boshqa");
  await t.tap("adm", "Turkum"); await t.tap("adm", "Ovqat");
  assert.match(t.last().text, /«choyxona» so'zi eslab qolindi/);
  await t.say("adm", "-20 000 choyxona");
  [tx] = t.read("uvix:transactions");
  assert.equal(tx.category, "Ovqat");
  const kw = await t.call("GET /api/kassa/keywords");
  assert.ok(Object.values(kw.data.keywords).flat().includes("choyxona"));
});

test("185: guruhdagi «💵 Naqd pul» mavzusi — rahbar yozadi, javob shu mavzuga; begonaga jim; har xodimning o'z tugmalari", async () => {
  const t = setup({ orders: [ORDER] });
  const g = (empId, text) => t.cash.handle({ group: true, chatId: "-100500", threadId: 77, empId, message: { text } });
  await g("adm", "-45 000 taksi");
  const r = t.last();
  assert.deepEqual([r.chat_id, r.message_thread_id], ["-100500", 77], "javob guruhning shu mavzusiga");
  assert.match(r.text, /Yozildi: <b>−45 000/);
  assert.equal(t.read("uvix:transactions").length, 1);
  const n = t.msgs.length;
  assert.equal(await g("op", "-10 000 taksi"), true);
  assert.equal(await g(null, "+100 000"), true);
  assert.equal(t.msgs.length, n, "operator va ulanmagan odamga guruhda javob yo'q");
  assert.equal(t.read("uvix:transactions").length, 1);
  // operator rahbarning «↩ Bekor» tugmasini bossa — hech narsa bo'lmaydi
  const undo = t.btns(r).find((b) => b.text === "↩ Bekor").callback_data;
  await t.cash.handle({ group: true, chatId: "-100500", threadId: 77, empId: "op", callback: { id: "q", data: undo, message: { message_id: 5 } } });
  assert.ok(!t.read("uvix:transactions")[0].deletedAt);
  await t.cash.handle({ group: true, chatId: "-100500", threadId: 77, empId: "adm", callback: { id: "q", data: undo, message: { message_id: 5 } } });
  assert.ok(t.read("uvix:transactions")[0].deletedAt, "o'zi bosganda bekor bo'ldi");
  assert.equal(t.last().message_thread_id, 77);
  // prixod: qarzdorlar → To'liq (sessiya shu xodimniki)
  await g("adm", "➕ Prixod");
  await t.cash.handle({ group: true, chatId: "-100500", threadId: 77, empId: "adm", callback: { id: "q", data: "cb:pd:0", message: { message_id: 6 } } });
  await t.cash.handle({ group: true, chatId: "-100500", threadId: 77, empId: "adm", callback: { id: "q", data: "cb:pf", message: { message_id: 7 } } });
  assert.equal(t.read("uvix:orders")[0].payments.length, 2);
  assert.match(t.last().text, /qarz yopildi/);
});

test("187: «💵 Kassa» — oy kalendari (🟢/🔴/⚠), kun yozuvlari, o'tgan kunga yozuv → sanash farqi qayta hisoblanadi (🔴 → 🟢)", async () => {
  const t = setup();
  t.kv.set("uvix:transfers", JSON.stringify([
    { id: "i7", kind: "income", date: "2026-12-07", to: { line: "UVIXPRINT", type: "naqd" }, amount: 100000, note: "sherikdan", createdBy: "Admin", createdAt: "2026-12-07T05:00:00Z" },
    { id: "c7", kind: "count", date: "2026-12-07", line: "UVIXPRINT", type: "naqd", expected: 100000, counted: 100000, diff: 0, createdBy: "Admin", createdAt: "2026-12-07T15:00:00Z" },
    { id: "i8", kind: "income", date: "2026-12-08", to: { line: "UVIXPRINT", type: "naqd" }, amount: 300000, note: "sherikdan", createdBy: "Admin", createdAt: "2026-12-08T06:12:00Z" },
    { id: "c8", kind: "count", date: "2026-12-08", line: "UVIXPRINT", type: "naqd", expected: 400000, counted: 370000, diff: -30000, note: "sdacha", createdBy: "Admin", createdAt: "2026-12-08T15:00:00Z" },
  ]));
  await t.say("adm", "-45 000 taksi");
  await t.say("adm", "/kassa");
  assert.match(t.last().text, /UVIX naqd · bugun, 9-dekabr/);
  const labels = t.btns().map((b) => b.text);
  assert.ok(labels.includes("7🟢") && labels.includes("8🔴") && labels.includes("·9⚠"), labels.join(" "));
  assert.ok(labels.includes("● UVIX naqd") && labels.includes("ONYX naqd"), "ikkala kassa almashtirgichi");
  assert.ok(t.btns().find((b) => b.text === "10").callback_data === "cal:n", "kelajak kuni bosilmaydi");
  await t.tap("adm", "8🔴");
  assert.match(t.last().text, /8-dekabr, seshanba · UVIX naqd/);
  assert.match(t.last().text, /sherikdan · Admin · <b>\+300 000/);
  assert.match(t.last().text, /farq −30 000 🔴 \(izoh: «sdacha»\)/);
  await t.tap("adm", "Rasxod shu kunga");
  assert.match(t.last().text, /8-dekabr, seshanba<\/b> sanasiga/);
  await t.say("adm", "-30 000 sdacha yo'qoldi");
  const tx = t.read("uvix:transactions").find((x) => x.amount === 30000);
  assert.equal(tx.date, "2026-12-08", "o'sha kun sanasiga");
  assert.match(t.last().text, /8-dekabr, seshanba<\/b> sanasiga yozildi[\s\S]*mos 🟢/);
  const c8 = t.read("uvix:transfers").find((x) => x.id === "c8");
  assert.deepEqual([c8.expected, c8.diff], [370000, 0], "farq qayta hisoblandi");
  // keyingi yozuv yana bugunga
  await t.say("adm", "-10 000 taksi");
  assert.equal(t.read("uvix:transactions")[0].date, "2026-12-09");
  // ↩ Bekor — o'tgan kunga yozilgan yozuv o'chsa, farq qaytadi
  await t.say("adm", "/kassa"); await t.tap("adm", "8🟢"); await t.tap("adm", "Rasxod shu kunga"); await t.say("adm", "-5 000 ruchka");
  await t.tap("adm", "↩ Bekor");
  assert.equal(t.read("uvix:transfers").find((x) => x.id === "c8").diff, 0);
  // eski kun (31 kundan oldin) — qo'shish tugmasi yo'q
  await t.say("adm", "/kassa"); await t.tap("adm", "‹");
  assert.match(t.btns().map((b) => b.text).join(" "), /Noyabr 2026/);
  await t.cash.handle({ empId: "adm", chatId: "c-adm", callback: { id: "q", data: "cal:d:UVIXPRINT:2026-11-01", message: { message_id: 1 } } });
  assert.match(t.last().text, /Eski kun/);
  assert.ok(!t.btns().some((b) => /shu kunga/.test(b.text)));
});

// ---- 190: aqlli belgilar (⚡ 🔁 📌 💰) ----
const ins = breq("./cash-insights.js");
const exp = (date, amount, note = "", extra = {}) => ({ id: `t${date}${amount}${note}`, type: "chiqim", date, amount, paymentType: "naqd", note, category: "Ijara", subcategory: "Sex", line: "UVIXPRINT", createdAt: `${date}T05:00:00Z`, ...extra });

test("⚡ g'ayrioddiy kun: 30 kunlik o'rtachadan 2× ko'p, kamida 7 kunlik tarix", () => {
  const outs = { "2026-12-09": 1400000 };
  for (let i = 1; i <= 30; i++) outs[ins.addDays("2026-12-09", -i)] = 450000;
  const outOf = (d) => outs[d] || 0;
  const a = ins.anomalyOf("2026-12-09", outOf, null);
  assert.equal(a.ratio, 3.1); assert.equal(a.avg, 450000);
  assert.equal(ins.anomalyOf("2026-12-08", outOf, null), null, "odatdagi kun");
  assert.equal(ins.anomalyOf("2026-12-09", outOf, "2026-12-05"), null, "tarix 7 kundan kam");
  assert.equal(ins.anomalyOf("2026-12-09", () => 0, null), null);
});

test("🔁 takroriy farq: 3 kun ketma-ket yoki 7 kunda 2+ kamomad; faqat so'nggi 3 kun faol", () => {
  const r = ins.diffAlerts([{ date: "2026-12-08", diff: -60000 }, { date: "2026-12-09", diff: -70000 }, { date: "2026-12-10", diff: 50000 }, { date: "2026-12-11", diff: 0 }], "2026-12-12");
  assert.deepEqual([...r.marked].sort(), ["2026-12-08", "2026-12-09", "2026-12-10"]);
  assert.equal(r.alert.kind, "streak"); assert.equal(r.alert.total, -80000);
  const w = ins.diffAlerts([{ date: "2026-12-01", diff: -10000 }, { date: "2026-12-05", diff: -20000 }], "2026-12-06");
  assert.equal(w.alert.kind, "week"); assert.deepEqual(w.alert.dates, ["2026-12-01", "2026-12-05"]);
  assert.equal(ins.diffAlerts([{ date: "2026-12-01", diff: -10000 }, { date: "2026-12-05", diff: -20000 }], "2026-12-20").alert, null, "eski — faol emas");
  assert.equal(ins.diffAlerts([{ date: "2026-12-01", diff: -10000 }, { date: "2026-12-09", diff: -20000 }], "2026-12-10").alert, null, "7 kundan uzoq");
});

test("📌 doimiy xarajat: 3 oy, ±3 kun, ±15% → taklif; rad etilgani / qo'shilgani qayta taklif qilinmaydi", () => {
  const txs = [exp("2026-09-05", 3000000, "ijara"), exp("2026-10-06", 3000000, "ijara"), exp("2026-11-04", 3100000, "ijara"), exp("2026-12-01", 45000, "taksi", { category: "Logistika", subcategory: "Taxi" })];
  const s = ins.findRecurring(txs, "UVIXPRINT", "2026-12-14");
  assert.equal(s.length, 1);
  assert.deepEqual([s[0].day, s[0].amount, s[0].category, s[0].months.join(",")], [5, 3000000, "Ijara", "2026-09,2026-10,2026-11"]);
  assert.equal(ins.findRecurring(txs, "UVONYX", "2026-12-14").length, 0, "boshqa kassa");
  assert.equal(ins.findRecurring(txs, "UVIXPRINT", "2026-12-14", { declined: { [`UVIXPRINT|${s[0].key}`]: 1 } }).length, 0);
  assert.equal(ins.findRecurring(txs, "UVIXPRINT", "2026-12-14", { items: [{ line: "UVIXPRINT", key: s[0].key }] }).length, 0);
  const far = [exp("2026-09-05", 3000000, "ijara"), exp("2026-10-20", 3000000, "ijara"), exp("2026-11-05", 3000000, "ijara")];
  assert.equal(ins.findRecurring(far, "UVIXPRINT", "2026-12-14").length, 0, "sana ±3 kundan uzoq");
  const item = { id: "r1", key: s[0].key, line: "UVIXPRINT", day: 5, amount: 3000000, createdAt: "2026-11-20T00:00:00Z" };
  assert.deepEqual(ins.recurringStatus(item, txs, "2026-12", "2026-12-14"), { due: "2026-12-05", paid: null, stale: false });
  assert.equal(ins.recurringStatus(item, txs, "2026-11", "2026-12-14").paid.amount, 3100000);
  assert.equal(ins.recurringStatus({ ...item, day: 31 }, txs, "2026-02", "2026-12-14").due, "2026-02-28");
});

test("💰 va'da holati: to'lansa yopiladi, muddati o'tsa — late", () => {
  const o = { id: "o1", agreementUzs: 2000000, payments: [{ id: "p", amount: 1200000 }] };
  const p = { orderId: "o1", amount: 800000, date: "2026-12-17", baseIds: ["p"] };
  assert.equal(ins.promiseStatus(p, o, "2026-12-14"), "open");
  assert.equal(ins.promiseStatus(p, o, "2026-12-18"), "late");
  assert.equal(ins.promiseStatus(p, { ...o, payments: [...o.payments, { id: "q", amount: 800000 }] }, "2026-12-18"), "done");
  assert.equal(ins.promiseStatus({ ...p, dropped: true }, o, "2026-12-14"), "dropped");
});

test("💰 bot: qisman to'lovdan keyin «Qolgani qachon?» → Haftada / 📅 Sana → va'da; ertalab eslatma", async () => {
  const t = setup({ orders: [ORDER] });
  await t.say("adm", "+300 000 UV-261205-003");
  await t.tap("adm", "Haftada");
  let ps = t.read("uvix:cashPromises");
  assert.deepEqual([ps.length, ps[0].amount, ps[0].date, ps[0].via], [1, 500000, "2026-12-16", "bot"]);
  assert.match(t.last().text, /16-dekabr/);
  // qayta va'da — eskisi almashtiriladi
  await t.say("adm", "+100 000 UV-261205-003");
  await t.tap("adm", "📅 Sana");
  await t.say("adm", "5");
  ps = t.read("uvix:cashPromises");
  assert.equal(ps[0].date, "2027-01-05", "o'tgan kun → keyingi oy");
  assert.equal(ps[0].amount, 400000);
  assert.ok(ps[1].dropped, "eski va'da yopildi");
  await t.say("adm", "+100 000 UV-261205-003");
  await t.tap("adm", "Bilmayman");
  assert.equal(t.read("uvix:cashPromises").length, 2);
  // ertalab — bugungi va'da
  const all = t.read("uvix:cashPromises"); all[0].date = "2026-12-09"; t.kv.set("uvix:cashPromises", JSON.stringify(all));
  const m = t.cash.morningText(EMPS[0], "2026-12-09");
  assert.match(m.text, /Va'dalar[\s\S]*Aziz \(Mebel Pro\) — <b>400 000<\/b>/);
  assert.equal(t.cash.morningText(EMPS[1], "2026-12-09"), null, "ONYX menejeriga UVIX va'dasi yo'q");
  await t.cash.morningTick();
  assert.equal(t.dm.filter((d) => /Bugun/.test(d.text)).length, 1, "faqat UVIX ko'radigan rahbarga");
  await t.cash.morningTick();
  assert.equal(t.dm.filter((d) => /Bugun/.test(d.text)).length, 1, "kuniga bir marta");
});

test("📌 API: taklif → qo'shish → kalendarda sanasida → «✓ To'landi» → yopiladi; o'chirish", async () => {
  const t = setup();
  t.kv.set("uvix:transactions", JSON.stringify([exp("2026-09-05", 3000000, "ijara"), exp("2026-10-06", 3000000, "ijara"), exp("2026-11-04", 3000000, "ijara")]));
  let c = await t.call("GET /api/kassa/calendar", { query: { line: "UVIXPRINT" } });
  const sg = c.data.insights.suggest;
  assert.equal(sg.amount, 3000000);
  const add = await t.call("POST /api/kassa/recurring/add", { body: { line: "UVIXPRINT", key: sg.key } });
  assert.ok(add.data.ok);
  c = await t.call("GET /api/kassa/calendar", { query: { line: "UVIXPRINT" } });
  assert.equal(c.data.insights.suggest, null, "qo'shilgani qayta taklif qilinmaydi");
  const d5 = c.data.days.find((d) => d.date === "2026-12-05");
  assert.equal(d5.pins[0].name, "ijara"); assert.ok(d5.pins[0].late);
  const day = await t.call("GET /api/kassa/day", { query: { line: "UVIXPRINT", date: "2026-12-05" } });
  assert.equal(day.data.pins.length, 1);
  const pay = await t.call("POST /api/kassa/recurring/pay", { body: { id: add.data.item.id, date: "2026-12-05" } });
  assert.equal(pay.data.record.amount, 3000000);
  const tx = t.read("uvix:transactions")[0];
  assert.deepEqual([tx.date, tx.category, tx.recurringId, tx.source], ["2026-12-05", "Ijara", add.data.item.id, "tgapp"]);
  c = await t.call("GET /api/kassa/calendar", { query: { line: "UVIXPRINT" } });
  assert.equal(c.data.days.find((d) => d.date === "2026-12-05").pins, undefined, "to'langan");
  await t.call("POST /api/kassa/recurring/delete", { body: { id: add.data.item.id } });
  assert.equal((await t.call("GET /api/kassa/recurring")).data.items.length, 0);
  // rad etish
  const t2 = setup();
  t2.kv.set("uvix:transactions", JSON.stringify([exp("2026-09-05", 3000000, "ijara"), exp("2026-10-06", 3000000, "ijara"), exp("2026-11-04", 3000000, "ijara")]));
  await t2.call("POST /api/kassa/recurring/decline", { body: { line: "UVIXPRINT", key: sg.key } });
  assert.equal((await t2.call("GET /api/kassa/calendar", { query: { line: "UVIXPRINT" } })).data.insights.suggest, null);
});

test("🔁 sanashda 3 kun ketma-ket farq → rahbarga bir marta xabar; kalendarda ogohlantirish va belgilar", async () => {
  const t = setup();
  t.kv.set("uvix:transfers", JSON.stringify([
    { id: "c1", kind: "count", date: "2026-12-07", line: "UVIXPRINT", type: "naqd", expected: 0, counted: 0, diff: -60000, createdAt: "2026-12-07T15:00:00Z" },
    { id: "c2", kind: "count", date: "2026-12-08", line: "UVIXPRINT", type: "naqd", expected: 0, counted: 0, diff: -70000, createdAt: "2026-12-08T15:00:00Z" },
  ]));
  await t.say("adm", "/kassa");
  await t.tap("adm", "Boshqa summa");
  await t.say("adm", "50 000");
  const al = t.dm.filter((d) => /🔁/.test(d.text));
  assert.equal(al.length, 1, "uchinchi kun sanalganda — rahbarga ogohlantirish");
  assert.match(al[0].text, /3 kun ketma-ket farq[\s\S]*7-dek −60 000 · 8-dek −70 000/);
  const t3 = setup();
  t3.kv.set("uvix:transfers", t.kv.get("uvix:transfers"));
  assert.equal(t3.cash.checkRepeat("UVIXPRINT").kind, "streak");
  assert.equal(t3.dm.filter((d) => /3 kun ketma-ket farq/.test(d.text)).length, 1);
  t3.cash.checkRepeat("UVIXPRINT");
  assert.equal(t3.dm.filter((d) => /🔁/.test(d.text)).length, 1, "bir marta");
  const c = await t3.call("GET /api/kassa/calendar", { query: { line: "UVIXPRINT" } });
  assert.match(c.data.insights.alert.text, /3 kun ketma-ket farq/);
  assert.ok(["2026-12-07", "2026-12-08", "2026-12-09"].every((d) => c.data.days.find((x) => x.date === d).rep));
});

test("⚡ API: kunda belgi, kun oynasida sabab; «Normal» bilan olib tashlanadi", async () => {
  const t = setup();
  const txs = [exp("2026-12-09", 1100000, "plyonka", { category: "Material", subcategory: "Plyonka" }), exp("2026-12-09", 300000, "obed", { category: "Boshqa", subcategory: "Boshqa" })];
  for (let i = 1; i <= 20; i++) txs.push(exp(ins.addDays("2026-12-09", -i), 400000, "taksi", { category: "Logistika", subcategory: "Taxi" }));
  t.kv.set("uvix:transactions", JSON.stringify(txs));
  let c = await t.call("GET /api/kassa/calendar", { query: { line: "UVIXPRINT" } });
  assert.equal(c.data.days.find((d) => d.date === "2026-12-09").ax, 5.3, "30 kun: 20 kun × 400k, qolgani 0");
  assert.equal(c.data.days.find((d) => d.date === "2026-12-08").ax, undefined);
  const day = await t.call("GET /api/kassa/day", { query: { line: "UVIXPRINT", date: "2026-12-09" } });
  assert.equal(day.data.ax.top.amount, 1100000); assert.equal(day.data.ax.top.share, 79);
  await t.call("POST /api/kassa/insight/dismiss", { body: { line: "UVIXPRINT", date: "2026-12-09" } });
  c = await t.call("GET /api/kassa/calendar", { query: { line: "UVIXPRINT" } });
  assert.equal(c.data.days.find((d) => d.date === "2026-12-09").ax, undefined);
});

test("💰 API: va'da (mini-ilova) — sana chegarasi, qarzdan ko'p emas, kalendarda va kutilayotgan kirimda", async () => {
  const t = setup({ orders: [ORDER] });
  assert.equal((await t.call("POST /api/kassa/promise", { body: { orderId: "o1", date: "2026-12-01" } })).code, 400);
  assert.equal((await t.call("POST /api/kassa/promise", { body: { orderId: "o1", date: "2026-12-20", amount: 900000 } })).code, 400);
  const r = await t.call("POST /api/kassa/promise", { body: { orderId: "o1", date: "2026-12-20" } });
  assert.equal(r.data.promise.amount, 800000);
  const c = await t.call("GET /api/kassa/calendar", { query: { line: "UVIXPRINT" } });
  assert.equal(c.data.days.find((d) => d.date === "2026-12-20").proms[0].customer, "Aziz (Mebel Pro)");
  assert.deepEqual([c.data.insights.expected.in, c.data.insights.expected.nIn], [800000, 1]);
  const fut = await t.call("GET /api/kassa/day", { query: { line: "UVIXPRINT", date: "2026-12-20" } });
  assert.ok(fut.data.future); assert.equal(fut.data.proms.length, 1);
  assert.equal((await t.call("POST /api/kassa/promise", { body: { orderId: "o1", date: "2026-12-20" }, user: EMPS[1] })).code, 403, "ONYX menejeri UVIX buyurtmasiga emas");
  await t.call("POST /api/kassa/promise/drop", { body: { id: r.data.promise.id } });
  assert.equal((await t.call("GET /api/kassa/calendar", { query: { line: "UVIXPRINT" } })).data.days.find((d) => d.date === "2026-12-20").proms, undefined);
});

// ---- 191: naqd «Boshqa kirim» → buyurtma to'lovi ----
test("naqd kirimni bog'lash: to'lovga aylanadi (kassa o'zgarmaydi), boshqa kassa / ortiqcha summa yo'q, bekor qilish", async () => {
  const t = setup({ orders: [ORDER, { ...ORDER, id: "o2", orderNumber: "UV-261205-009", subcategory: "UVONYX", payments: [] }] });
  const inc = { id: "inc1", kind: "income", date: "2026-12-08", to: { line: "UVIXPRINT", type: "naqd" }, amount: 800000, note: "Aziz", createdBy: "Akmal", createdAt: "2026-12-08T09:00:00Z" };
  t.kv.set("uvix:transfers", JSON.stringify([inc]));
  const before = t.cash.day("UVIXPRINT", "2026-12-08").in;
  assert.equal((await t.call("POST /api/kassa/income/link", { body: { incomeId: "inc1", orderId: "o1" }, user: EMPS[1] })).code, 403, "faqat rahbar");
  assert.equal((await t.call("POST /api/kassa/income/link", { body: { incomeId: "inc1", orderId: "o2" } })).code, 400, "ONYX buyurtmasi — UVIX kassasidagi kirimga emas");
  const r = await t.call("POST /api/kassa/income/link", { body: { incomeId: "inc1", orderId: "o1" } });
  assert.ok(r.data.ok, JSON.stringify(r.data));
  const o = t.read("uvix:orders")[0];
  const p = o.payments.find((x) => x.id === r.data.paymentId);
  assert.deepEqual([p.amount, p.paymentType, p.date, p.fact.by], [800000, "naqd", "2026-12-08", "cash"]);
  const tr = t.read("uvix:transfers")[0];
  assert.ok(tr.deletedAt); assert.equal(tr.linked.orderId, "o1");
  assert.equal(t.cash.day("UVIXPRINT", "2026-12-08").in, before, "kassa kirimi o'zgarmadi");
  assert.equal((await t.call("POST /api/kassa/income/link", { body: { incomeId: "inc1", orderId: "o1" } })).code, 404, "ikkinchi marta yo'q");
  const u = await t.call("POST /api/kassa/income/unlink", { body: { incomeId: "inc1" } });
  assert.ok(u.data.ok);
  assert.ok(!t.read("uvix:orders")[0].payments.find((x) => x.id === r.data.paymentId && !x.deletedAt), "to'lov o'chdi");
  assert.ok(!t.read("uvix:transfers")[0].deletedAt, "kirim qaytdi");
  assert.equal(t.cash.day("UVIXPRINT", "2026-12-08").in, before);
  // qarzdan ko'p
  t.kv.set("uvix:transfers", JSON.stringify([{ ...inc, amount: 900000 }]));
  assert.equal((await t.call("POST /api/kassa/income/link", { body: { incomeId: "inc1", orderId: "o1" } })).code, 400);
});

test("naqd kirimni bog'lash: buyurtmada shu summada tasdiqlanmagan naqd to'lov bo'lsa — o'sha tasdiqlanadi, yangisi yozilmaydi", async () => {
  const o = { ...ORDER, payments: [...ORDER.payments, { id: "pend", amount: 800000, date: "2026-12-07", paymentType: "naqd" }] };
  const t = setup({ orders: [o] });
  t.kv.set("uvix:transfers", JSON.stringify([{ id: "inc1", kind: "income", date: "2026-12-08", to: { line: "UVIXPRINT", type: "naqd" }, amount: 800000, createdAt: "2026-12-08T09:00:00Z" }]));
  const r = await t.call("POST /api/kassa/income/link", { body: { incomeId: "inc1", orderId: "o1" } });
  assert.ok(r.data.confirmed);
  const ps = t.read("uvix:orders")[0].payments;
  assert.equal(ps.length, 2);
  assert.deepEqual([ps[1].fact.by, ps[1].fact.ref, ps[1].date], ["cash", "inc1", "2026-12-08"]);
  await t.call("POST /api/kassa/income/unlink", { body: { incomeId: "inc1" } });
  const p2 = t.read("uvix:orders")[0].payments[1];
  assert.deepEqual([p2.fact, p2.date], [undefined, "2026-12-07"], "bekor — tasdiq olindi, sana qaytdi");
});

// ---- 193: bitta naqd kirimni bir nechta buyurtmaga taqsimlash ----
test("taqsimlash: bor buyurtmalar + yangi (eslab ochilgan) buyurtma, qolgani «Boshqa kirim»; kassa o'zgarmaydi; bekor qilish", async () => {
  const o2 = { ...ORDER, id: "o2", orderNumber: "UV-261201-002", customer: "Nodira", agreementUzs: 2000000, payments: [] };
  const t = setup({ orders: [ORDER, o2] });
  const inc = { id: "inc1", kind: "income", date: "2026-12-08", to: { line: "UVIXPRINT", type: "naqd" }, amount: 3000000, note: "Eski naqd", createdAt: "2026-12-08T09:00:00Z" };
  t.kv.set("uvix:transfers", JSON.stringify([inc]));
  const before = t.cash.day("UVIXPRINT", "2026-12-08").in;
  const bad = await t.call("POST /api/kassa/income/split", { body: { incomeId: "inc1", parts: [{ orderId: "o1", amount: 900000 }] } });
  assert.equal(bad.code, 400, "qarzdan (800 000) ko'p");
  assert.equal((await t.call("POST /api/kassa/income/split", { body: { incomeId: "inc1", parts: [{ orderId: "o2", amount: 2000000 }, { orderId: "o1", amount: 800000 }, { new: { customer: "X", price: 500000 }, amount: 400000 }] } })).code, 400, "jami kirimdan ko'p");
  const r = await t.call("POST /api/kassa/income/split", { body: { incomeId: "inc1", parts: [
    { orderId: "o1", amount: 800000 }, { orderId: "o2", amount: 900000 }, { new: { customer: "Behruz", title: "Banner 3×2", price: 1100000, date: "2026-11-18" }, amount: 900000 }] } });
  assert.ok(r.data.ok, JSON.stringify(r.data));
  assert.equal(r.data.rest.amount, 400000);
  const os = t.read("uvix:orders");
  const nb = os.find((o) => o.customer === "Behruz");
  assert.deepEqual([nb.date, nb.title, nb.agreementUzs, nb.payments[0].amount, nb.payments[0].date, nb.payments[0].fact.by], ["2026-11-18", "Banner 3×2", 1100000, 900000, "2026-12-08", "cash"]);
  assert.equal(os.find((o) => o.id === "o2").payments[0].amount, 900000);
  assert.equal(t.cash.day("UVIXPRINT", "2026-12-08").in, before, "kassa kirimi o'zgarmadi");
  const tr = t.read("uvix:transfers");
  assert.ok(tr.find((x) => x.id === "inc1").deletedAt);
  assert.equal(tr.find((x) => x.id === r.data.rest.id).amount, 400000);
  const u = await t.call("POST /api/kassa/income/unlink", { body: { incomeId: "inc1" } });
  assert.ok(u.data.ok);
  const tr2 = t.read("uvix:transfers");
  assert.ok(!tr2.find((x) => x.id === "inc1").deletedAt && tr2.find((x) => x.id === r.data.rest.id).deletedAt);
  assert.equal(t.cash.day("UVIXPRINT", "2026-12-08").in, before);
  assert.ok(t.read("uvix:orders").every((o) => (o.payments || []).filter((p) => p.comment?.includes("taqsimlangan") && !p.deletedAt).length === 0), "to'lovlar o'chdi");
});

test("198: kirimni tuzatish — faqat rahbar, sabab majburiy; tahrir → sanash farqi qayta hisoblanadi; o'chirish → tiklash; bog'langan himoyalangan", async () => {
  const t = setup({ orders: [ORDER] });
  const inc = { id: "inc1", kind: "income", date: "2026-12-07", to: { line: "UVIXPRINT", type: "naqd" }, amount: 1596000, note: "133$ obshiy", createdBy: "Admin", createdAt: "2026-12-07T09:00:00Z" };
  const cnt = { id: "c1", kind: "count", line: "UVIXPRINT", type: "naqd", date: "2026-12-08", counted: 2796000, expected: 2796000, diff: 0, createdAt: "2026-12-08T15:00:00Z" };
  t.kv.set("uvix:transfers", JSON.stringify([inc, cnt]));
  assert.equal((await t.call("POST /api/kassa/income/edit", { body: { id: "inc1", amount: 1330000, reason: "kurs" }, user: EMPS[1] })).code, 403, "faqat rahbar");
  assert.equal((await t.call("POST /api/kassa/income/edit", { body: { id: "inc1", amount: 1330000 } })).code, 400, "sababsiz yo'q");
  assert.equal((await t.call("POST /api/kassa/income/edit", { body: { id: "inc1", date: "2026-12-20", reason: "x sana" } })).code, 400, "kelajak sana yo'q");
  const e = await t.call("POST /api/kassa/income/edit", { body: { id: "inc1", amount: 1330000, reason: "Kurs xato" } });
  assert.ok(e.data.ok, JSON.stringify(e.data));
  const tr = t.read("uvix:transfers");
  assert.equal(tr.find((x) => x.id === "inc1").amount, 1330000);
  assert.deepEqual(tr.find((x) => x.id === "inc1").edits[0].from, { amount: 1596000 });
  const c = tr.find((x) => x.id === "c1");
  assert.deepEqual([c.expected, c.diff], [2530000, 266000], "sanash farqi qayta hisoblandi");
  assert.ok(t.read("uvix:audit")[0].what.includes("Kurs xato"));
  // o'chirish → tiklash
  assert.equal((await t.call("POST /api/kassa/income/delete", { body: { id: "inc1" } })).code, 400, "sababsiz yo'q");
  assert.ok((await t.call("POST /api/kassa/income/delete", { body: { id: "inc1", reason: "Dublikat" } })).data.ok);
  let r = t.read("uvix:transfers").find((x) => x.id === "inc1");
  assert.ok(r.deletedAt); assert.equal(r.removed.reason, "Dublikat");
  assert.equal(t.read("uvix:transfers").find((x) => x.id === "c1").expected, 1200000);
  assert.equal((await t.call("POST /api/kassa/income/edit", { body: { id: "inc1", amount: 5, reason: "xx" } })).code, 400, "o'chirilganni tahrirlab bo'lmaydi");
  assert.ok((await t.call("POST /api/kassa/income/restore", { body: { id: "inc1" } })).data.ok);
  r = t.read("uvix:transfers").find((x) => x.id === "inc1");
  assert.ok(!r.deletedAt && !r.removed && r.restored);
  assert.equal(t.read("uvix:transfers").find((x) => x.id === "c1").expected, 2530000);
  // bog'langan kirim — tegilmaydi
  t.kv.set("uvix:transfers", JSON.stringify([{ ...inc, id: "inc2", deletedAt: "2026-12-08T10:00:00Z", linked: { orderId: "o1", paymentId: "px" } }]));
  assert.equal((await t.call("POST /api/kassa/income/delete", { body: { id: "inc2", reason: "Dublikat" } })).code, 409);
  assert.equal((await t.call("POST /api/kassa/income/edit", { body: { id: "inc2", amount: 5, reason: "xx" } })).code, 409);
  assert.equal((await t.call("POST /api/kassa/income/restore", { body: { id: "inc2" } })).code, 409);
});
