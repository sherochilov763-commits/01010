// 174: Pul — haqiqat manbai. To'lov kassaga faqat fakt bilan; boshlang'ich qoldiq; sanashda kutilayotgan naqd to'lovlar;
// operator «fakt» belgisini o'zi qo'ya olmaydi (server olib tashlaydi).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const breq = createRequire(path.resolve(here, "../../backend/package.json"));
const calc = breq("./cash-calc.js");
const { guardOrders } = breq("./money-guard.js");

const O = (id, line, pays) => ({ id, orderNumber: id, customer: "M", subcategory: line, payments: pays });
const orders = [
  O("a", "UVIXPRINT", [{ id: "p1", amount: 500, date: "2026-12-01", paymentType: "naqd" }, { id: "p2", amount: 300, date: "2026-12-14", paymentType: "naqd", fact: { by: "cash" } }, { id: "p3", amount: 200, date: "2026-12-14", paymentType: "naqd" }]),
  O("b", "UVONYX", [{ id: "p4", amount: 900, date: "2026-12-10", paymentType: "karta", fact: { by: "card" } }]),
];
const txs = [{ id: "t1", type: "chiqim", date: "2026-12-05", amount: 70, paymentType: "naqd", line: "UVIXPRINT" }, { id: "t2", type: "chiqim", date: "2026-12-14", amount: 40, paymentType: "naqd", line: "UVIXPRINT" }];
const opening = [{ id: "s1", kind: "opening", date: "2026-12-13", to: { line: "UVIXPRINT", type: "naqd" }, amount: 10000 }, { id: "s0", kind: "opening", date: "2026-12-01", to: { line: "UVIXPRINT", type: "naqd" }, amount: 1, deletedAt: "x" }];

test("fakti yo'q to'lov kassaga kirmaydi; boshlang'ich qoldiqgacha hammasi chetda", async () => {
  const noStart = calc.computeKassa(orders, txs, []);
  assert.equal(noStart.UVIXPRINT.naqd.in, 300, "faqat fakt");
  assert.equal(noStart.UVONYX.karta.in, 900);
  const k = calc.computeKassa(orders, txs, opening);
  assert.equal(calc.pulStart(opening), "2026-12-13");
  assert.equal(k.UVIXPRINT.naqd.bal, 10000 + 300 - 40, "qoldiq + fakt − start'dan keyingi rasxod");
  assert.equal(k.UVONYX.karta.bal, 0, "start'dan oldingi fakt ham qoldiq ichida");
  const { computeKassa } = await import(pathToFileURL(path.resolve(here, "../../frontend/src/lib/kassa.js")).href);
  const f = computeKassa(orders, txs, opening);
  assert.equal(f.UVIXPRINT.naqd.bal, k.UVIXPRINT.naqd.bal, "brauzer = server");
});

test("kutilayotgan naqd to'lovlar (start'dan keyin) va ularni tasdiqlash", () => {
  const pend = calc.pendingPays(orders, opening, { line: "UVIXPRINT", type: "naqd", to: "2026-12-14" });
  assert.deepEqual(pend.map((p) => p.paymentId), ["p3"], "p1 — start'dan oldin (sverka), p2 — fakt");
  const day = calc.cashDay(orders, txs, opening, "UVIXPRINT", "2026-12-14");
  assert.deepEqual(day.pending.map((p) => p.paymentId), ["p3"]);
  const { orders: next, n } = calc.confirmPays(orders, ["p3", "p2"], { by: "cash", ref: "c1" });
  assert.equal(n, 1, "fakti borini qayta belgilamaydi");
  assert.equal(next[0].payments[2].fact.ref, "c1");
  assert.equal(next[0].payments[1].fact.by, "cash");
  assert.equal(calc.computeKassa(next, txs, opening).UVIXPRINT.naqd.bal, 10000 + 300 + 200 - 40);
});

test("operator «fakt» belgisini qo'ya olmaydi; mavjud fakt saqlanadi", () => {
  const db = [O("a", "UVIXPRINT", [{ id: "p2", amount: 300, date: "2026-12-14", paymentType: "naqd", fact: { by: "cash" } }])];
  const incoming = [O("a", "UVIXPRINT", [{ id: "p2", amount: 300, date: "2026-12-14", paymentType: "naqd" }, { id: "pX", amount: 999, date: "2026-12-14", paymentType: "naqd", fact: { by: "manual" } }])];
  const { list } = guardOrders(incoming, db, { id: "op", name: "Aziza", role: "operator" });
  const pays = list[0].payments;
  assert.equal(pays.find((p) => p.id === "p2").fact.by, "cash", "serverdagi fakt qoldi");
  assert.equal(pays.find((p) => p.id === "pX").fact, undefined, "yangi to'lovdagi soxta fakt olib tashlandi");
  const adm = guardOrders(incoming, db, { id: "ad", name: "Admin", role: "admin" }).list[0].payments;
  assert.equal(adm.find((p) => p.id === "pX").fact.by, "manual", "rahbar tasdig'i saqlanadi");
});
