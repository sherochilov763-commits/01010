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
const { parseEntry, guessCategory } = registerCashBot;

const EMPS = [
  { id: "adm", name: "Admin", role: "admin" },
  { id: "mgr", name: "Akmal", role: "manager", line: "UVONYX" },
  { id: "op", name: "Aziza", role: "operator" },
];
const NOW = new Date("2026-12-09T15:30:00Z"); // Toshkent 20:30
function setup({ orders = [], settings = {} } = {}) {
  const kv = new Map([["uvix:orders", JSON.stringify(orders)], ["uvix:leads", "[]"], ["uvix:transactions", "[]"], ["uvix:transfers", "[]"], ["uvix:settings", JSON.stringify(settings)], ["uvix:sales", JSON.stringify({ advancePct: 0 })]]);
  const routes = {};
  const reg = (m) => (p, ...h) => { routes[`${m} ${p}`] = h[h.length - 1]; };
  const app = { get: reg("GET"), put: reg("PUT"), post: reg("POST"), delete: reg("DELETE") };
  const msgs = []; const handlers = []; const dm = [];
  const bot = {
    api: async (m, b) => { if (m === "sendMessage") msgs.push(b); return {}; },
    onMessage: (fn, first) => (first ? handlers.unshift(fn) : handlers.push(fn)),
    sendToEmployee: async (id, text, extra) => { dm.push({ id, text, extra }); return true; },
    isLinked: (id) => id !== "op",
  };
  const deps = { getStmt: { get: (k) => (kv.has(k) ? { value: kv.get(k) } : undefined) }, upsertStmt: { run: (k, v) => kv.set(k, v) }, readEmployees: () => EMPS, requireAuth: () => {}, now: () => NOW };
  const quotes = registerQuotes(app, { ...deps, requireAdmin: () => {}, requireStaff: () => {}, bot });
  const cash = registerCashBot(app, { ...deps, bot, quotes, startScheduler: false });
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
  return { kv, read, msgs, last, btns, say, tap, call, cash, dm };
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

test("buyurtma raqami bilan to'lov: tasdiqlanmaguncha yozilmaydi, qarzdan ko'p bo'lmaydi", async () => {
  const t = setup({ orders: [ORDER] });
  await t.say("adm", "+900 000 UV-261205-003");
  assert.match(t.last().text, /qarzdan \(800 000\) ko'p/);
  await t.say("adm", "+500 000 uv-261205-003");
  assert.match(t.last().text, /Saqlaymi/);
  assert.equal(t.read("uvix:orders")[0].payments.length, 1, "tasdiqsiz yozilmadi");
  await t.tap("adm", "✓ Saqlash");
  const o = t.read("uvix:orders")[0];
  assert.equal(o.payments.length, 2);
  assert.deepEqual([o.payments[1].amount, o.payments[1].paymentType, o.payments[1].createdBy], [500000, "naqd", "Admin"]);
  assert.match(t.last().text, /qarz qoldi 300 000/);
});

test("mijoz ismi / @telegram bilan qidirish → ochiq buyurtmaga to'lov", async () => {
  const t = setup({ orders: [ORDER] });
  await t.say("adm", "+300 000 Aziz");
  assert.match(t.last().text, /Topildi \(1\)/);
  await t.tap("adm", "UV-261205-003");
  await t.tap("adm", "✓ Saqlash");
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
  await t.tap("adm", "UVIX naqd");
  await t.tap("adm", "Turkumni o'zgartirish");
  await t.tap("adm", "Material");
  await t.tap("adm", "✓ Saqlash");
  const [tx] = t.read("uvix:transactions");
  assert.deepEqual([tx.type, tx.amount, tx.paymentType, tx.line, tx.category, tx.subcategory, tx.note], ["chiqim", 45000, "naqd", "UVIXPRINT", "Material", "Boshqa material", "benzin"]);
  await t.say("adm", "+300 000");
  await t.tap("adm", "ONYX naqd");
  await t.tap("adm", "✓ Saqlash");
  const [inc] = t.read("uvix:transfers");
  assert.deepEqual([inc.kind, inc.amount, inc.to.line, inc.to.type], ["income", 300000, "UVONYX", "naqd"]);
  await t.say("adm", "-10 000 taksi"); await t.tap("adm", "Bekor");
  assert.equal(t.read("uvix:transactions").length, 1, "bekor — yozilmadi");
});

test("huquq: operator yoza olmaydi; katta menejer faqat o'z yo'nalishi (kassa tugmasi so'ralmaydi)", async () => {
  const t = setup();
  await t.say("op", "-10 000 taksi");
  assert.match(t.last().text, /faqat rahbar va katta menejer/);
  assert.match(t.last().text, /Aziza/, "kim sifatida ulangani aytiladi");
  await t.cash.handle({ empId: null, chatId: "begona", message: { text: "-550 000" } });
  assert.match(t.last().text, /hech bir xodimga ulanmagan/);
  await t.say("mgr", "-10 000 taksi");
  assert.match(t.last().text, /ONYX naqd · Chiqim/);
  assert.ok(!t.btns().some((b) => /UVIX naqd/.test(b.text)));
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
