// Pul → Kirimlar → «Vizual»: kirim qaysi akkauntniki; bog'lanmagani alohida; yig'indi doim jami kirimga teng
import test from "node:test";
import assert from "node:assert/strict";
import { accountGroups, withAccounts } from "../../frontend/src/lib/incomeAcc.js";
test("akkaunt: to'lovdagi chat, buyurtma chati, faqat mijozga bog'langan pul; qolgani bog'lanmagan", () => {
  const orders = [{ id: "a", customer: "Mijoz A", telegramChatId: "11" }, { id: "b", customer: "Mijoz B", leadId: "l" }, { id: "c", customer: "Mijoz C" }], leads = [{ id: "l", customer: "B lid", telegramChatId: "22" }];
  const rows = [{ id: "p:1", kind: "pay", orderId: "a", amount: 1500, split: { id: "s" } }, { id: "p:2", kind: "pay", orderId: "b", chatId: "11", amount: 1000, split: { id: "s" } }, { id: "p:3", kind: "pay", orderId: "b", amount: 70 }, { id: "p:4", kind: "pay", orderId: "c", amount: 5 }, { id: "c:k", kind: "card", card: { id: "k" }, amount: 30 }, { id: "c:z", kind: "card", card: { id: "z" }, amount: 7 }, { id: "i:n", kind: "income", src: { id: "n" }, amount: 9 }];
  const r = withAccounts(rows, { orders, leads, holds: { "card:k": { chatId: "33", name: "Uchinchi" } } }), g = accountGroups(r);
  assert.deepEqual(r.map((x) => x.acc?.id || null), ["11", "11", "22", null, "33", null, null]);
  assert.deepEqual(g.list.map((x) => [x.name, x.sum]), [["Mijoz A", 2500], ["B lid", 70], ["Uchinchi", 30]]); assert.deepEqual(g.none.map((x) => x.amount), [5, 7, 9]);
  assert.equal([...g.list.map((x) => x.sum), ...g.none.map((x) => x.amount)].reduce((a, b) => a + b, 0), rows.reduce((a, x) => a + x.amount, 0));
});
