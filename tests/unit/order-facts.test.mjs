// Buyurtma kalendari: asosi — to'lov tushgan kun; to'lovsiz ish yo'qolmaydi; tasdiqlanmagan pul fakt emas
import test from "node:test";
import assert from "node:assert/strict";
import { dayMoney, factDays, orderFacts } from "../../frontend/src/lib/orderFacts.js";
import { setPaidSince } from "../../frontend/src/lib/finance.js";
const P = (id, amount, date, paymentType = "karta", fact = { by: "card", ref: id }) => ({ id, amount, date, paymentType, ...(fact ? { fact } : {}) });
const O = (x) => ({ id: "a", date: "2026-12-20", agreementUzs: 1000, payments: [], ...x });
const J = (at, x) => ({ at, ...x });
test("to'lov kunlari: ikki to'lov — ikki kun, kun tushumi faqat o'sha kunniki", () => {
  setPaidSince("2026-12-01");
  const o = O({ payments: [P("1", 400, "2026-12-29"), P("2", 600, "2026-12-31", "naqd")] }), f = orderFacts(o, [J("2026-12-30T10:00")]);
  assert.deepEqual(factDays(f, "pay"), ["2026-12-29", "2026-12-31"]); assert.deepEqual(factDays(f, "print"), ["2026-12-30"]); assert.deepEqual(factDays(f, "open"), ["2026-12-20"]); assert.deepEqual(factDays(f, "due"), []);
  const m = dayMoney([{ o, f }], "2026-12-31"); assert.deepEqual([m.in, m.Naqd, m.Karta, m.free], [600, 600, 0, 0]);
});
test("to'lovsiz ish: chop etilgan kunida, bo'lmasa ochilgan kunida; tasdiqlanmagan pul hisobga kirmaydi", () => {
  const o = O({ payments: [P("1", 500, "2026-12-31", "karta", null)] }), f = orderFacts(o, [J("2026-12-28T09:00", { brak: true }), J("2026-12-27T09:00", { qayta: true }), J("2026-12-30T09:00"), J("2026-12-31T09:00")]);
  assert.equal(f.free, true); assert.equal(f.waiting.length, 1); assert.deepEqual(factDays(f, "pay"), ["2026-12-30"]);
  assert.deepEqual(factDays(orderFacts(o), "pay"), ["2026-12-20"]);
  const m = dayMoney([{ o, f }], "2026-12-31"); assert.deepEqual([m.in, m.free, m.freeSum], [0, 1, 1000]); setPaidSince("");
});
test("o'chirilgan to'lov kunni belgilamaydi; muddat va topshirilgan kun", () => {
  const f = orderFacts(O({ payments: [{ ...P("1", 5, "2026-12-25"), deletedAt: "x" }], print: { deadline: "2027-01-02" }, prodStage: "delivered", prodAt: "2026-12-30T20:30:00Z" }));
  assert.deepEqual(factDays(f, "pay"), ["2026-12-20"]); assert.deepEqual(factDays(f, "due"), ["2027-01-02"]); assert.equal(f.delivered, "2026-12-31");
});
