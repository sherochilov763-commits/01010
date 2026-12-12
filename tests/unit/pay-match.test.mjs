// 178: pul kelgan paytda yozgan chatlar — summa / «tashladim» / chek bo'yicha saralash (faqat taklif)
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
const breq = createRequire(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../backend/package.json"));
const { parseAmounts, rankChats } = breq("./pay-match.js");

test("xabardagi summa: turli yozilishlar", () => {
  for (const [s, n] of [["1 500 000 tashladim", 1500000], ["1.500.000", 1500000], ["1500000", 1500000], ["1,5 mln", 1500000], ["1.5mln", 1500000], ["1500 ming", 1500000], ["500 ming tashladim", 500000]]) assert.ok(parseAmounts(s).includes(n), `${s} → ${n}`);
  assert.deepEqual(parseAmounts("salom, qachon tayyor?"), []);
});

test("saralash: summa yozgan chat birinchi, keyin «tashladim»/rasm, keyin vaqt", () => {
  const at = "2026-12-12T06:05:00Z";
  const msgs = [
    { chatId: "near", msg: { date: "2026-12-12T06:05:30Z", text: "salom" } },
    { chatId: "word", msg: { date: "2026-12-12T07:30:00Z", text: "pulni tashladim" } },
    { chatId: "amt", msg: { date: "2026-12-12T07:50:00Z", text: "1,5 mln o'tkazdim" } },
    { chatId: "me", msg: { date: "2026-12-12T06:06:00Z", text: "1 500 000", out: true } },
  ];
  const r = rankChats(msgs, { at, amount: 1500000 });
  assert.deepEqual(r.map((c) => c.chatId).slice(0, 2), ["amt", "word"]);
  assert.equal(r[0].amountHit, true);
  assert.equal(r.find((c) => c.chatId === "me").amountHit, false, "o'zimiz yozgan summa hisoblanmaydi");
});
