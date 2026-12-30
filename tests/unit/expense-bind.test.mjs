// Chiqimni bitta oynadan bog'lash: jami o'zgarmaydi, bo'linadi, o'zgartiriladi, yechiladi; o'xshash buyurtmalar
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { bindItems } from "../../frontend/src/lib/bindItems.js";
import { dupGroups, similarOrders } from "../../frontend/src/lib/dupOrders.js";
const breq = createRequire(new URL("../../backend/package.json", import.meta.url));
const { createAtomic } = breq("./atomic.js"), calc = breq("./cash-calc.js"), Database = breq("better-sqlite3");
const ORD = [{ id: "a", orderNumber: "UV-1", customer: "A", subcategory: "UVIXPRINT" }, { id: "b", orderNumber: "ON-1", customer: "B", subcategory: "UVONYX" }];
function setup(txs = []) {
  const db = new Database(":memory:"); db.exec("CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)");
  const get = db.prepare("SELECT value FROM kv WHERE key = ?"), up = db.prepare("INSERT INTO kv VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  up.run("uvix:orders", JSON.stringify(ORD)); up.run("uvix:transactions", JSON.stringify(txs)); up.run("uvix:cardTx", JSON.stringify({ items: [{ id: "k", dir: "out", amount: 780000, card: "8313", merchant: "STROYBAZA", at: "2026-12-30T07:00:00Z", sig: "s" }, { id: "i", dir: "in", amount: 5 }] }));
  let h; breq("./expense-link.js")({ put: (p, ...x) => { h = x.at(-1); } }, { atomic: createAtomic(db), getStmt: { get: (k) => get.get(k) }, upsertStmt: { run: (k, v) => up.run(k, v) }, requireAuth() {}, requireAdmin() {} });
  const read = (k) => JSON.parse(get.get(k).value);
  return { read, live: () => read("uvix:transactions").filter((t) => !t.deletedAt), card: () => read("uvix:cardTx").items[0],
    call: (body) => new Promise((ok) => { const res = { code: 200, status(c) { this.code = c; return this; }, json(d) { ok({ code: this.code, data: d }); } }; h({ body, user: { name: "Admin" } }, res, (e) => ok({ code: 500, data: e.message })); }) };
}
const sum = (l) => l.reduce((a, t) => a + t.amount, 0), out = (t) => { const k = calc.computeKassa(ORD, t.live(), []); return [k.UVIXPRINT.naqd.out, k.UVONYX.naqd.out]; };

test("karta chiqimi: ikki buyurtma + umumiy, o'zgartirish, yechish", async () => {
  const t = setup(), r = await t.call({ src: "card", id: "k", category: "Material", parts: [{ orderId: "a", amount: 300000 }, { orderId: "b", amount: 200000 }] });
  assert.equal(r.code, 200, JSON.stringify(r.data)); assert.equal(r.data.item.sig, undefined);
  assert.deepEqual(t.live().map((x) => [x.relatedOrderId || null, x.amount, x.line]).sort(), [["a", 300000, "UVIXPRINT"], ["b", 200000, "UVONYX"], [null, 280000, "common"]].sort());
  assert.equal(sum(t.live()), 780000); assert.equal(t.card().txIds.length, 3); assert.equal(t.card().label, "Material · 2 ta buyurtma");
  const [it] = bindItems({ cardItems: t.read("uvix:cardTx").items, transactions: t.read("uvix:transactions"), orders: ORD });
  assert.deepEqual([it.linked.parts.length, it.linked.cat, it.rest], [2, "Material", 0]);
  const idA = t.live().find((x) => x.relatedOrderId === "a").id;
  assert.equal((await t.call({ src: "card", id: "k", category: "Yetkazish", parts: [{ orderId: "a", amount: 780000 }] })).code, 200);
  assert.deepEqual(t.live().map((x) => [x.id, x.amount, x.category]), [[idA, 780000, "Yetkazish"]]);
  assert.equal((await t.call({ src: "card", id: "k", clear: true })).code, 200); assert.equal(t.live().length, 0); assert.deepEqual([t.card().txId, t.card().txIds], [null, null]);
});
test("yozilgan naqd rasxod: bo'linadi va yig'iladi, kassa qoldig'i o'zgarmaydi", async () => {
  const t = setup([{ id: "x", createdAt: "2026-12-30T05:00:00Z", type: "chiqim", date: "2026-12-30", amount: 500000, paymentType: "naqd", category: "Material", line: "UVIXPRINT", note: "akril" }]), k0 = out(t);
  assert.equal((await t.call({ src: "tx", id: "x", category: "Material", parts: [{ orderId: "b", amount: 200000 }] })).code, 200);
  assert.equal(t.live().length, 2); assert.equal(sum(t.live()), 500000); assert.deepEqual(out(t), k0, "ONYX buyurtmasiga ham pul UVIX kassasidan chiqqan");
  assert.equal(bindItems({ transactions: t.live(), orders: ORD }).length, 1);
  assert.equal((await t.call({ src: "tx", id: "x", clear: true })).code, 200);
  assert.deepEqual(t.live().map((x) => [x.id, x.amount, x.relatedOrderId, x.splitGroup, x.line]), [["x", 500000, undefined, undefined, "UVIXPRINT"]]); assert.deepEqual(out(t), k0);
});
test("xato so'rov — hech narsa o'zgarmaydi", async () => {
  const t = setup(), before = JSON.stringify([t.live(), t.card()]);
  for (const [b, code] of [[{ parts: [{ orderId: "a", amount: 780001 }], category: "M" }, 400], [{ parts: [] }, 400], [{ parts: [{ orderId: "z", amount: 1 }], category: "M" }, 404], [{ id: "i", parts: [], category: "M" }, 400]]) assert.equal((await t.call({ src: "card", id: "k", ...b })).code, code);
  assert.equal(JSON.stringify([t.live(), t.card()]), before);
});
test("o'xshash buyurtmalar: bir xil narx, ikki ish yig'indisi, «dublikat emas»", () => {
  const o = (id, customer, agreementUzs, date = "2026-12-30", x = {}) => ({ id, customer, agreementUzs, date, ...x });
  const L = [o("6", "Javohir", 1800000), o("5", "Javohir oyna kaligrafiya", 774000), o("4", "Javohir xolst", 1026000), o("1", "Malika", 500000), o("2", "Malika", 500000, "2026-12-29"), o("3", "Malika", 500000, "2026-11-01"), o("9", "Ali", 500000)];
  const g = dupGroups(L); assert.deepEqual(g.map((x) => [x.reason, x.orders.map((y) => y.id).sort().join()]).sort(), [["same", "1,2"], ["sum", "4,5,6"]]);
  assert.equal(dupGroups(L.map((x) => (x.id === "1" ? { ...x, notDup: ["2"] } : x.id === "6" ? { ...x, notDup: ["4", "5"] } : x))).length, 0);
  assert.deepEqual(similarOrders(L, { customer: "malika", price: 500000, date: "2026-12-30" }).map((x) => x.id), ["1", "2"]);
  assert.equal(similarOrders(L, { customer: "Yangi", price: 500000, date: "2026-12-30" }).length, 0);
});
