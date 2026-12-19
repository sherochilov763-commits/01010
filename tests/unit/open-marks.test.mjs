import test from "node:test";
import assert from "node:assert/strict";
import { openMarks, openTotals } from "../../frontend/src/lib/openMarks.js";

const at = (d) => new Date(`${d}T10:00:00`).toISOString();
test("215: bog'lanmagan kirim va rasxodga yozilmagan chiqim kun bo'yicha", () => {
  const transfers = [
    { id: "a", kind: "income", date: "2026-12-10", amount: 500, to: { line: "UVIXPRINT", type: "naqd" } },
    { id: "b", kind: "income", date: "2026-12-10", amount: 100, to: { line: "UVIXPRINT", type: "karta" } }, // karta «Boshqa kirim» — bog'lab bo'lmaydi
    { id: "c", kind: "income", date: "2026-12-11", amount: 100, to: { line: "UVONYX", type: "naqd" } },
    { id: "d", kind: "income", date: "2026-12-12", amount: 100, deletedAt: "x", to: { type: "naqd" } }, // bog'langan → o'chirilgan
  ];
  const cardItems = [
    { id: 1, dir: "in", amount: 1000, at: at("2026-12-18") },
    { id: 2, dir: "in", amount: 1000, at: at("2026-12-18"), orderId: "o" },
    { id: 3, dir: "in", amount: 70, at: at("2026-12-18"), seen: true }, // kirim «ko'rildi» bo'lsa ham bog'lanmagan
    { id: 4, dir: "out", amount: 300, at: at("2026-12-18") },
    { id: 5, dir: "out", amount: 300, at: at("2026-12-18"), seen: true },
    { id: 6, dir: "out", amount: 300, at: at("2026-12-18"), txId: "t" },
    { id: 7, dir: "out", amount: 300, at: at("2026-12-18"), personal: true },
  ];
  const m = openMarks({ transfers, cardItems, today: "2026-12-19" });
  assert.deepEqual([m.get("2026-12-10").in, m.get("2026-12-10").inOld], [1, true]);
  assert.equal(m.get("2026-12-11").in, 1);
  assert.equal(m.has("2026-12-12"), false);
  const x = m.get("2026-12-18");
  assert.deepEqual([x.in, x.inSum, x.out, x.outSum, x.inOld, x.outOld], [2, 1070, 1, 300, false, false]);
  const naqd = openMarks({ transfers, line: "UVIXPRINT", cards: false, dirs: ["in"], today: "2026-12-19" });
  assert.deepEqual([...naqd.keys()], ["2026-12-10"]);
  const t = openTotals(m);
  assert.deepEqual([t.in, t.out, t.inOldest, t.outOldest], [4, 1, "2026-12-10", "2026-12-18"]);
});
