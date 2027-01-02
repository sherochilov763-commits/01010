// Oylik → xodim: «Bog'lash» yozadigani, «Kimga qancha berildi» jami, qaytarish
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { setWorker, wageGroups, wageStaff } from "../../frontend/src/lib/wages.js";
const tx = (id, o = {}) => ({ id, type: "chiqim", date: "2026-12-10", amount: 100, category: "Xodimlar", subcategory: "Oylik", paymentType: "naqd", line: "common", ...o });
test("bog'lash: xodim va yo'nalishi yoziladi, pul chiqqan hamyon o'zgarmaydi; yechilsa asl yo'nalish qaytadi", () => {
  const t = tx("a"), on = setWorker(t, { id: "e", role: "manager", line: "UVONYX" }, { by: "R", at: "x" });
  assert.deepEqual([on.employeeId, on.line, on.paidFrom, on.amount, on.editedBy], ["e", "UVONYX", "UVIXPRINT", 100, "R"]); assert.equal(t.employeeId, undefined);
  const two = setWorker(on, { id: "f", role: "manager", line: "UVIXPRINT" }); assert.deepEqual([two.employeeId, two.line, two.paidFrom], ["f", "UVIXPRINT", "UVIXPRINT"]);
  const off = setWorker(two, null); assert.deepEqual([off.employeeId, off.line, off.wageLine0], [undefined, "common", undefined]);
  assert.deepEqual([setWorker(tx("b", { paidFrom: "UVONYX", line: "UVIXPRINT" }), { id: "e", role: "admin" })].map((x) => [x.line, x.paidFrom]), [["UVIXPRINT", "UVONYX"]]);
  const l = setWorker(tx("c", { line: undefined }), { id: "e", role: "manager", line: "common" }); assert.equal(l.line, "common"); assert.equal("line" in setWorker(l, null), false);
});
test("kimga qancha: naqd, karta, botda yozilgani bitta jamida; belgilanmagani alohida; yig'indi to'g'ri", () => {
  const rows = [tx("1", { employeeId: "a", source: "bot" }), tx("2", { employeeId: "a", paymentType: "karta", subcategory: "Avans", amount: 50 }), tx("3", { amount: 7 }), tx("4", { employeeId: "z", amount: 5 }), tx("5", { category: "Ijara" }), tx("6", { deletedAt: "x" })].map((src) => ({ src, amount: src.amount }));
  const g = wageGroups(rows, [{ id: "a", name: "Xodim A" }]);
  assert.deepEqual(g.list.map((x) => [x.name, x.sum, x.kinds]), [["Xodim A", 150, { Oylik: 100, Avans: 50 }], ["O'chirilgan xodim", 5, { Oylik: 5 }]]); assert.deepEqual([g.none.length, g.noneSum, g.total], [1, 7, 162]);
});
test("izohda ismi borlari tepada, o'chirilgani ko'rinmaydi", () => {
  const l = wageStaff([{ id: "1", name: "Anvar" }, { id: "2", name: "Botir Aliyev" }, { id: "3", name: "Zafar", deletedAt: "x" }], { note: "avans Botirga" });
  assert.deepEqual(l.map((e) => [e.id, e.named]), [["2", true], ["1", false]]);
  const two = [{ id: "1", name: "Ali Valiyev" }, { id: "2", name: "Ali Karimov" }];
  assert.deepEqual([wageStaff(two, { note: "Ali oylik" }).map((e) => e.named), wageStaff(two, { note: "Ali Karimov oylik" })[0].id], [[false, false], "2"]);
});
test("bot va Pul bir xil jami beradi", () => {
  const { monthPay } = createRequire(import.meta.url)("../../backend/cash-pay.js");
  const txs = [tx("1", { employeeId: "a" }), setWorker(tx("2", { paymentType: "karta", amount: 50 }), { id: "a", role: "manager", line: "UVONYX" }), tx("3", { amount: 7 }), tx("4", { category: "Ijara", employeeId: "a" }), tx("5", { deletedAt: "x", employeeId: "a" })];
  const bot = monthPay(txs, "2026-12"), pul = wageGroups(txs.map((src) => ({ src, amount: src.amount })), []);
  assert.deepEqual([bot.by.get("a").total, bot.none.length], [150, 1]); assert.deepEqual([pul.list[0].sum, pul.none.length], [150, 1]);
});
