// Dublikatlar: bitta karta kirimi ikki buyurtmada sanalmaydi, bekor qilingan to'lovdan bo'sh buyurtma qolmaydi
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { liveSplit, overHeld } from "../../frontend/src/lib/cardSplit.js";
const breq = createRequire(new URL("../../backend/package.json", import.meta.url));
const Database = breq("better-sqlite3");
const { createAtomic } = breq("./atomic.js");
const AT = "2026-12-30T08:33:00.000Z";
function setup() {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)");
  const get = db.prepare("SELECT value FROM kv WHERE key = ?"), up = db.prepare("INSERT INTO kv VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  const set = (k, v) => up.run(k, JSON.stringify(v)), read = (k) => JSON.parse(get.get(k).value);
  set("uvix:orders", [{ id: "o4", orderNumber: "UV-004", customer: "Javohir xolst", subcategory: "UVIXPRINT", agreementUzs: 1026000, payments: [] }, { id: "o5", orderNumber: "UV-005", customer: "Javohir oyna", subcategory: "UVIXPRINT", agreementUzs: 774000, payments: [] }]);
  set("uvix:cardTx", { items: [{ id: "c1", dir: "in", amount: 1800000, currency: "UZS", card: "8313", at: AT }], cards: {} }); set("uvix:leads", [{ id: "L", customer: "Javohir", createdAt: "2026-01-01T00:00:00Z", stage: "negotiation" }]); set("uvix:transactions", []);
  const s = { now: new Date("2026-12-30T15:00:00Z"), used: false }, routes = {}, reg = (m) => (p, ...h) => { routes[`${m} ${p}`] = h.at(-1); };
  const app = { get: reg("GET"), put: reg("PUT"), post: reg("POST"), delete: reg("DELETE"), patch: reg("PATCH") }, adm = { id: "a", name: "Admin", role: "admin" }, no = () => {};
  const atomic = createAtomic(db);
  const deps = { atomic, getStmt: { get: (k) => get.get(k) }, upsertStmt: { run: (k, v) => up.run(k, v) }, readEmployees: () => [adm], requireAuth: no, requireAdmin: no, requireStaff: no, now: () => s.now };
  const quotes = breq("./quotes.js")(app, { ...deps, orderInUse: () => s.used });
  breq("./card-split.js")(app, { ...deps, quotes });
  breq("./card-feed.js")(app, { ...deps, deleteKey: no, bots: [], cardSlots: [], readCreds: () => ({}) });
  const call = (key, body, params = {}) => new Promise((ok) => { const res = { code: 200, status(c) { this.code = c; return this; }, json(d) { ok({ code: this.code, data: d }); } }; routes[key]({ body, query: {}, params, user: adm, can: () => true, scopeFor: () => null, lineScope: null }, res, (e) => ok({ code: 500, data: e.message })); });
  const held = () => read("uvix:orders").filter((o) => !o.deletedAt).flatMap((o) => o.payments.filter((p) => !p.deletedAt && p.fact)).reduce((a, p) => a + p.amount, 0);
  return { s, call, read, set, held, live: () => read("uvix:orders").filter((o) => !o.deletedAt).length };
}
const split = (t, parts) => t.call("PUT /api/card-tx/:id/split", { parts }, { id: "c1" });
const fresh = (t, extra = {}) => t.call("POST /api/quotes/convert", { customer: "Javohir", leadId: "L", subcategory: "UVIXPRINT", title: "Xolst", items: [{ id: "i1", unit: "lump", title: "Xolst", price: 1800000 }], payments: [{ amount: 1800000, paymentType: "karta" }], force: true, fact: { ref: "c1", card: "8313", date: "2026-12-30" }, ...extra });
const both = [{ orderId: "o4", amount: 1026000 }, { orderId: "o5", amount: 774000 }];

test("taqsimlangan kirimdan eskirgan oynada yangi buyurtma ochib bo'lmaydi", async () => {
  const t = setup(); assert.equal((await split(t, both)).code, 200);
  const r = await fresh(t); assert.equal(r.code, 409, JSON.stringify(r.data)); assert.match(r.data.message, /UV-004, UV-005/);
  assert.equal(t.held(), 1800000); assert.equal(t.live(), 2);
  for (const patch of [{ orderId: "o4", paymentId: "x" }, { personal: true }, { txId: "t" }]) assert.equal((await t.call("POST /api/card-tx/bulk", { items: [{ id: "c1", patch }] })).code, 409);
  assert.equal((await t.call("PATCH /api/card-tx/:id", { orderId: "o4", paymentId: "x" }, { id: "c1" })).code, 409);
  assert.equal(t.read("uvix:cardTx").items[0].split.length, 2);
});
test("yangi buyurtma: karta shu yozishda bog'lanadi; ikkinchi bosish — rad", async () => {
  const t = setup(), r = await fresh(t); assert.equal(r.code, 200, JSON.stringify(r.data));
  assert.equal(r.data.card.orderId, r.data.order.id); assert.equal(t.read("uvix:cardTx").items[0].paymentId, r.data.order.payments[0].id);
  assert.equal((await fresh(t)).code, 409); assert.equal(t.live(), 3); assert.equal(t.held(), 1800000);
  assert.equal((await t.call("POST /api/card-tx/bulk", { items: [{ id: "c1", patch: { orderId: r.data.order.id, paymentId: r.data.order.payments[0].id } }] })).code, 200, "eski sahifaning takroriy belgisi zarar qilmaydi");
  assert.equal(t.read("uvix:cardTx").items[0].split.length, 1);
});
test("bekor qilinsa — ochilgan buyurtma chiqindiga, mijoz (lid) joyida; keyin to'g'ri bo'linadi", async () => {
  const t = setup(), r = await fresh(t); assert.equal((await split(t, [])).code, 200);
  assert.ok(t.read("uvix:orders").find((o) => o.id === r.data.order.id).deletedAt); assert.equal(t.read("uvix:leads").find((l) => l.id === "L").deletedAt, undefined);
  assert.equal(t.held(), 0); assert.equal((await split(t, both)).code, 200); assert.equal(t.held(), 1800000); assert.equal(t.live(), 2);
});
test("10 daqiqadan keyin, RIP fayli yoki rasxodi bo'lsa — buyurtma o'zi o'chmaydi; oldingi buyurtmalar hech qachon", async () => {
  for (const f of [(t) => { t.s.now = new Date("2026-12-30T15:11:00Z"); }, (t) => { t.s.used = true; }, (t, id) => t.set("uvix:transactions", [{ id: "x", relatedOrderId: id }])]) {
    const t = setup(), r = await fresh(t); f(t, r.data.order.id); await split(t, []); assert.equal(t.live(), 3);
  }
  const t = setup(); await split(t, both); await split(t, []); assert.equal(t.live(), 2);
});
test("taqsimotda ochilgan yangi buyurtma ham ortidan ketadi, summasi o'zgarsa — qoladi", async () => {
  const t = setup(), n = { new: { customer: "Javohir", title: "Bar", price: 900000, line: "UVIXPRINT", leadId: "L" }, amount: 500000 };
  await split(t, [both[0], n]); const id = t.read("uvix:cardTx").items[0].split[1].orderId;
  await split(t, [both[0], { orderId: id, amount: 400000 }]); assert.equal(t.live(), 3); assert.equal(t.read("uvix:cardTx").items[0].split[1].created, true);
  await split(t, [both[0]]); assert.equal(t.live(), 2);
});
test("buyurtma o'chirilsa kirim yana ochiladi va qayta bo'linadi; ortiqcha tiklash ushlanadi", async () => {
  const t = setup(), r = await fresh(t); const os = t.read("uvix:orders"); os.find((o) => o.id === r.data.order.id).deletedAt = "x"; t.set("uvix:orders", os);
  const items = t.read("uvix:cardTx").items; assert.equal(liveSplit(items, os)[0].orderId, null); assert.equal(liveSplit(items, os.filter((o) => !o.deletedAt))[0].orderId, null); assert.equal(liveSplit(items, []), items);
  assert.equal(overHeld(os, r.data.order.payments, items), null);
  assert.equal((await split(t, both)).code, 200); assert.equal(t.held(), 1800000);
  assert.equal(overHeld(t.read("uvix:orders"), r.data.order.payments, items).orderNumber, "UV-004");
});
