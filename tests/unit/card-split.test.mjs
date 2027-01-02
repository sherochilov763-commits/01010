// Kartaga tushgan bitta kirimni bir nechta buyurtmaga taqsimlash: pul ikki marta sanalmaydi, xato bo'lsa hech narsa o'zgarmaydi
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { liveSplit, splitRest } from "../../frontend/src/lib/cardSplit.js";
import { openMarks, openTotals } from "../../frontend/src/lib/openMarks.js";
const breq = createRequire(new URL("../../backend/package.json", import.meta.url));
const Database = breq("better-sqlite3");
const { createAtomic } = breq("./atomic.js");
const calc = breq("./cash-calc.js");
const ORDERS = () => [{ id: "o1", orderNumber: "UV-1", customer: "Dilshod", subcategory: "UVIXPRINT", agreementUzs: 3000000, payments: [] }, { id: "o2", orderNumber: "UV-2", customer: "Dilshod", subcategory: "UVONYX", agreementUzs: 1500000, payments: [] },
  { id: "o3", orderNumber: "UV-3", customer: "Dilshod", subcategory: "UVIXPRINT", agreementUzs: 900000, payments: [{ id: "w", amount: 900000, paymentType: "karta", date: "2026-12-01" }] }];
const CARD = { id: "c1", dir: "in", amount: 5000000, currency: "UZS", card: "8421", at: "2026-12-26T20:30:00.000Z", sig: "s" };
function setup(orders = ORDERS(), card = {}) {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)");
  const get = db.prepare("SELECT value FROM kv WHERE key = ?"), up = db.prepare("INSERT INTO kv VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  const s = { fail: null, diffs: 0 };
  const upsertStmt = { run: (k, v) => { if (s.fail?.(k, v)) throw new Error("disk xatosi"); return up.run(k, v); } };
  up.run("uvix:orders", JSON.stringify(orders)); up.run("uvix:cardTx", JSON.stringify({ items: [{ ...CARD, ...card }], cards: { 8421: { line: "UVIXPRINT" } } })); up.run("uvix:leads", "[]"); up.run("uvix:transactions", "[]");
  const atomic = createAtomic(db), routes = {};
  const reg = (m) => (p, ...h) => { routes[`${m} ${p}`] = h.at(-1); };
  const app = { get: reg("GET"), put: reg("PUT"), post: reg("POST"), delete: reg("DELETE") };
  const adm = { id: "adm", name: "Admin", role: "admin" };
  const deps = { atomic, getStmt: { get: (k) => get.get(k) }, upsertStmt, readEmployees: () => [adm], requireAuth: () => {}, requireAdmin: () => {}, requireStaff: () => {}, now: () => new Date("2026-12-27T10:00:00Z") };
  const bot = { api: async () => ({}), onMessage: () => {}, sendToEmployee: async () => true, isLinked: () => true };
  const quotes = breq("./quotes.js")(app, { ...deps, bot, onOrdersWritten: () => atomic.afterCommit(() => { s.diffs++; }) });
  breq("./card-split.js")(app, { ...deps, quotes });
  const callP = (key, params, body) => new Promise((ok) => { const res = { code: 200, status(c) { this.code = c; return this; }, json(d) { ok({ code: this.code, data: d }); } }; routes[key]({ body, query: {}, params, user: adm, can: () => true, scopeFor: () => null }, res, (e) => ok({ code: 500, data: e.message })); });
  return { s, callP, up: (k, v) => up.run(k, JSON.stringify(v)), read: (k) => JSON.parse(get.get(k).value), dump: () => ["uvix:orders", "uvix:cardTx", "uvix:leads"].map((k) => get.get(k).value).join("|") };
}

const split = (t, parts) => t.callP("PUT /api/card-tx/:id/split", { id: "c1" }, { parts });
const alive = (t) => t.read("uvix:orders").flatMap((o) => o.payments.filter((p) => !p.deletedAt).map((p) => [o.id, p.amount, p.paymentType, p.date, !!p.fact]));
const item = (t) => t.read("uvix:cardTx").items[0];
const fact = (t) => { const k = calc.computeKassa(t.read("uvix:orders"), [], []); return k.UVIXPRINT.karta.in + k.UVONYX.karta.in; };

test("ikki buyurtmaga: karta to'lovlari (fakt), sana — pul kelgan kun; bank yozuvi o'zgarmaydi", async () => {
  const t = setup(), r = await split(t, [{ orderId: "o1", amount: 3000000 }, { orderId: "o2", amount: 1500000 }]);
  assert.equal(r.code, 200, JSON.stringify(r.data)); assert.equal(r.data.rest, 500000); assert.equal(r.data.item.sig, undefined);
  assert.deepEqual(alive(t), [["o1", 3000000, "karta", "2026-12-27", true], ["o2", 1500000, "karta", "2026-12-27", true], ["o3", 900000, "karta", "2026-12-01", false]]);
  const c = item(t); assert.deepEqual([c.amount, c.at, c.orderId, c.label, c.split.length], [5000000, CARD.at, "o1", "2 ta buyurtmaga bo'lindi", 2]);
  assert.equal(fact(t), 4500000); assert.equal(splitRest(c), 500000);
  const m = openTotals(openMarks({ cardItems: [c], today: "2026-12-30" })); assert.deepEqual([m.in, m.inSum], [1, 500000], "faqat qolgani ochiq");
});
test("o'zgartirish: tegilmagan ulush joyida, boshqasi almashadi; [] — hammasi yechiladi", async () => {
  const t = setup(); await split(t, [{ orderId: "o1", amount: 3000000 }, { orderId: "o2", amount: 1500000 }]);
  const first = item(t).split[0].paymentId;
  assert.equal((await split(t, [{ orderId: "o1", amount: 3000000 }, { orderId: "o2", amount: 1000000 }])).code, 200);
  assert.equal(item(t).split[0].paymentId, first); assert.equal(fact(t), 4000000);
  assert.equal((await split(t, [])).code, 200); assert.equal(fact(t), 0);
  assert.deepEqual([item(t).split, item(t).orderId, item(t).label], [null, null, null]);
});
test("CRM'da kutilayotgan karta to'lovi — yangisi yozilmaydi, o'sha tasdiqlanadi; yechilsa yana kutiladi", async () => {
  const t = setup(); assert.equal((await split(t, [{ orderId: "o3", amount: 900000 }, { orderId: "o1", amount: 100000 }])).code, 200);
  const p = t.read("uvix:orders")[2].payments; assert.equal(p.length, 1); assert.equal(p[0].fact.ref, "c1"); assert.equal(fact(t), 1000000);
  await split(t, []); const q = t.read("uvix:orders")[2].payments[0]; assert.deepEqual([q.fact, q.deletedAt, q.date], [undefined, undefined, "2026-12-01"]);
});
test("yangi buyurtma, chegaralar va yaxlitlik", async () => {
  const t = setup(), before = t.dump();
  for (const [parts, code] of [[[{ orderId: "o1", amount: 3000001 }], 400], [[{ orderId: "o1", amount: 3000000 }, { orderId: "o2", amount: 2100000 }], 400], [[{ orderId: "o1", amount: 1 }, { orderId: "o1", amount: 2 }], 400], [[{ orderId: "yo'q", amount: 5 }], 404],
    [[{ orderId: "o1", amount: 1000000 }, { new: { customer: "A", title: "B", price: 100, line: "UVONYX" }, amount: 200 }], 400], [[{ new: { customer: "A", title: "B", price: 100 }, amount: 100 }], 400], [[{ orderId: "o1", amount: 1000000 }, { orderId: "o2", amount: 1500001 }], 400]]) {
    assert.equal((await split(t, parts)).code, code, JSON.stringify(parts)); assert.equal(t.dump(), before, "hech narsa saqlanmadi");
  }
  t.s.fail = (k) => k === "uvix:cardTx"; assert.equal((await split(t, [{ orderId: "o1", amount: 10 }])).code, 500); assert.equal(t.dump(), before); t.s.fail = null;
  assert.equal((await split(t, [{ new: { customer: "Aziz", title: "Bar oldi", price: 700000, line: "UVONYX" }, amount: 500000 }])).code, 200);
  const n = t.read("uvix:orders").find((o) => o.customer === "Aziz"); assert.deepEqual([n.title, n.subcategory, n.agreementUzs, n.date, n.payments[0].amount], ["Bar oldi", "UVONYX", 700000, "2026-12-27", 500000]);
});
test("bog'langan, shaxsiy, chiqim yoki valyutadagi yozuv taqsimlanmaydi", async () => {
  for (const [x, code] of [[{ orderId: "o1" }, 409], [{ personal: true }, 409], [{ dir: "out" }, 400], [{ currency: "USD" }, 400]]) assert.equal((await split(setup(ORDERS(), x), [{ orderId: "o1", amount: 5 }])).code, code);
});
test("buyurtmadan to'lov o'chirilsa — ulush ochiladi, qayta taqsimlash ham ishlaydi", async () => {
  const t = setup(); await split(t, [{ orderId: "o1", amount: 3000000 }, { orderId: "o2", amount: 1500000 }]);
  const os = t.read("uvix:orders"); os[1].payments[0].deletedAt = "x"; t.up("uvix:orders", os);
  const [c] = liveSplit([item(t)], os); assert.deepEqual([c.split.length, splitRest(c), c.label], [1, 2000000, "UV-1 · Dilshod"]);
  assert.equal(liveSplit([item(t)], [])[0].split.length, 2, "buyurtma topilmasa — tegilmaydi");
  os[0].payments[0].deletedAt = "x"; assert.equal(liveSplit([item(t)], os)[0].orderId, null);
  assert.equal((await split(t, [{ orderId: "o1", amount: 3000000 }, { orderId: "o2", amount: 1500000 }])).code, 200); assert.equal(fact(t), 4500000);
});

test("summasi o'zgarmagan ulushga yangi tanlangan chat ham yoziladi", async () => {
  const t = setup(); await split(t, [{ orderId: "o1", amount: 3000000 }]);
  const r = await split(t, [{ orderId: "o1", amount: 3000000, chatId: "555" }, { orderId: "o2", amount: 1500000, chatId: "555" }]);
  assert.equal(r.code, 200);
  assert.deepEqual(t.read("uvix:orders").flatMap((o) => o.payments.filter((p) => p.fact && !p.deletedAt).map((p) => [o.id, p.chatId])), [["o1", "555"], ["o2", "555"]]);
});
