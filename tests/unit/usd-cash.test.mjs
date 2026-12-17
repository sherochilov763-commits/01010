// 213 (B-14): «Naqd $» — dollarda olingan naqd alohida hamyonda; almashtirish (fx) — $ dan chiqadi, so'mga kiradi.
// Server (cash-calc.js) va brauzer (lib/kassa.js) bir xil natija berishi kerak.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const breq = createRequire(path.resolve(here, "../../backend/package.json"));
const calc = breq("./cash-calc.js");
const front = await import(pathToFileURL(path.resolve(here, "../../frontend/src/lib/kassa.js")).href);

const orders = [{ id: "o1", subcategory: "UVIXPRINT", agreementUzs: 2300000, agreementUsd: 180, exchangeRate: 12780, payments: [
  { id: "p1", amount: 1278000, date: "2026-12-10", paymentType: "naqd", cur: "usd", usd: 100, rate: 12780, fact: { by: "cash" } },
  { id: "p2", amount: 500000, date: "2026-12-11", paymentType: "naqd", fact: { by: "cash" } },
] }];
const transfers = [{ id: "f1", kind: "fx", date: "2026-12-12", line: "UVIXPRINT", usd: 40, amount: 512000 }];

test("Naqd $ alohida, so'm kassaga kirmaydi; almashtirish $ → so'm", () => {
  for (const k of [calc.computeKassa(orders, [], transfers), front.computeKassa(orders, [], transfers)]) {
    assert.equal(k.UVIXPRINT.usd.bal, 60);
    assert.equal(k.UVIXPRINT.naqd.bal, 500000 + 512000);
  }
  assert.equal(front.computeKassa(orders, [], transfers).totals.UVIXPRINT, 1012000); // $ jamilarga kirmaydi
});

test("Naqd $ sanash: farq dollarda, so'm kassaga ta'sir qilmaydi", () => {
  const tr2 = [...transfers, { id: "c1", kind: "count", date: "2026-12-13", line: "UVIXPRINT", type: "usd", expected: 60, counted: 55, diff: -5 }];
  for (const k of [calc.computeKassa(orders, [], tr2), front.computeKassa(orders, [], tr2)]) {
    assert.equal(k.UVIXPRINT.usd.bal, 55);
    assert.equal(k.UVIXPRINT.naqd.bal, 1012000);
  }
});
