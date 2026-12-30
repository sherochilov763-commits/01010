// Tasdiqlanmagan to'lov qarzdan ayrilmaydi — ekran, server, eslatma bir xil; eski (hisobdan oldingi) to'lovlar qarzga aylanmaydi
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { orderDebt, orderRoom, orderTotalPaid, orderWaiting, setPaidSince } from "../../frontend/src/lib/finance.js";
import { payGroups } from "../../frontend/src/lib/custMoney.js";
import { buildCustomers } from "../../frontend/src/lib/customers.js";
const require = createRequire(import.meta.url);
const paid = require("../../backend/paid.js");
const S = "2026-10-01";
const alive = setInterval(() => {}, 1000); test.after(() => clearInterval(alive)); // xabarlar orasidagi pauza taymeri jarayonni ushlab turmaydi
const P = (id, amount, date, x = {}) => ({ id, amount, date, paymentType: "naqd", ...x });
const O = { id: "o1", orderNumber: "UV-1", customer: "Madina", subcategory: "UVIXPRINT", agreementUzs: 2400000, date: "2026-10-05", payments: [P("a", 1000000, "2026-10-05", { fact: { by: "card", ref: "c1" } }), P("b", 500000, "2026-10-10"), P("c", 300000, "2026-09-20"), P("d", 900000, "2026-10-11", { deletedAt: "x" })] };

test("qoida: fakti yo'q — ayrilmaydi; hisobdan oldingisi — to'langan; brauzer va server bir xil", () => {
  for (const start of [S, "", "2026-10-10", "2026-12-01"]) {
    setPaidSince(start);
    assert.deepEqual([orderTotalPaid(O), orderWaiting(O), orderDebt(O)], [paid.paidOf(O, start), paid.waitOf(O, start), paid.debtOf(O, start)], start);
  }
  setPaidSince(S); assert.deepEqual([orderTotalPaid(O), orderWaiting(O), orderDebt(O), orderRoom(O)], [1300000, 500000, 1100000, 600000]);
  setPaidSince(""); assert.equal(orderDebt(O), 600000, "sana qo'yilmagan bo'lsa — avvalgidek");
});
test("bo'lingan pul bitta to'lov; tasdiqlanmagani alohida; mijoz jami to'g'ri", () => {
  setPaidSince(S);
  const f = { by: "card", ref: "c9", card: "4521" };
  const L = [{ ...O, payments: [P("x", 774000, "2026-10-12", { paymentType: "karta", fact: f }), P("w", 100, "2026-10-12")] }, { ...O, id: "o2", agreementUzs: 1000000, payments: [P("y", 726000, "2026-10-12", { paymentType: "karta", fact: f })] }];
  const g = payGroups(L); assert.equal(g.length, 2);
  const s = g.find((x) => !x.waiting); assert.deepEqual([s.amount, s.card, s.to], [1500000, "4521", [{ orderId: "o1", amount: 774000 }, { orderId: "o2", amount: 726000 }]]);
  const [c] = buildCustomers(L, [], [], "2026-10-20"); assert.deepEqual([c.total, c.paid, c.waiting, c.debt], [3400000, 1500000, 100, 1900000]);
  setPaidSince("");
});
function msg(auto, payments) {
  const db = { "uvix:orders": JSON.stringify([{ ...O, date: "2026-10-01", payments }]), "uvix:leads": JSON.stringify([{ id: "l1", customer: "Madina", telegramChatId: "111" }]), "uvix:transfers": JSON.stringify([{ id: "op", kind: "opening", date: S, to: { line: "UVIXPRINT", type: "naqd" }, amount: 0 }]),
    "uvix:custMsgConfig": JSON.stringify({ debtRemind: true, debtDays: 7, remindAt: "11:00", days: [0, 1, 2, 3, 4, 5, 6], auto: { debt: auto, receipt: false } }) };
  const sent = [], app = { get() {}, post() {}, put() {} };
  const api = require("../../backend/customer-msg.js")(app, { getStmt: { get: (k) => (db[k] !== undefined ? { value: db[k] } : undefined) }, upsertStmt: { run: (k, v) => { db[k] = v; } }, sender: { isConnected: () => true, sendText: async (p, t) => { sent.push(t); }, sendImage: async () => {} }, nowFn: () => new Date("2026-10-20T09:00:00Z"), pauseMs: 0 });
  return { db, api, sent, q: () => JSON.parse(db["uvix:custMsgQueue"] || "[]") };
}
test("qarz eslatmasi: tasdiqlanmagan to'lovi bor mijozga o'zi ketmaydi, rahbarni kutadi", async () => {
  const a = msg(true, [O.payments[0], O.payments[1]]); await a.api.tick();
  assert.equal(a.sent.length, 0); assert.equal(a.q().length, 1); assert.match(a.q()[0].flags.join(), /Tasdiqlanmagan to'lovi bor: 500 000/); assert.equal(a.q()[0].amount, 1400000);
  const b = msg(true, [O.payments[0]]); await b.api.tick(); assert.equal(b.sent.length, 1); assert.match(b.sent[0], /1 400 000/);
});
test("kvitansiya: mijoz hozir bergan pul qoldiqdan ayriladi", async () => {
  const t = msg(false, [O.payments[0]]), cfg = JSON.parse(t.db["uvix:custMsgConfig"]); t.db["uvix:custMsgConfig"] = JSON.stringify({ ...cfg, receipt: true });
  const before = t.db["uvix:orders"], after = JSON.stringify([{ ...O, payments: [O.payments[0], P("n", 400000, "2026-10-20", { createdAt: "2026-10-20T08:59:00Z" })] }]); t.db["uvix:orders"] = after;
  await t.api.onOrdersChanged(before, after); assert.match(t.q()[0].text, /Qoldiq: 1 000 000/);
});
