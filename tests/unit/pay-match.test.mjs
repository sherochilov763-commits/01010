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

test("182: chiqim — bizning «o'tkazdim» xabarimiz va ularning faktura rasmi (dalil, ±2 soat)", () => {
  const at = "2026-12-12T06:42:00Z";
  const msgs = [
    { chatId: "sup", msg: { id: "f", date: "2026-12-12T06:21:00Z", out: false, mediaType: "photo", mediaUrl: "/api/photos/inv.jpg", text: "" } },
    { chatId: "sup", msg: { id: "o", date: "2026-12-12T06:43:00Z", out: true, text: "1 200 000 o'tkazdim" } },
    { chatId: "cus", msg: { id: "c", date: "2026-12-12T06:40:00Z", out: false, text: "salom" } },
    { chatId: "far", msg: { id: "p", date: "2026-12-12T02:00:00Z", out: false, mediaType: "photo", mediaUrl: "/api/photos/old.jpg" } },
  ];
  const out = rankChats(msgs, { at, amount: 1200000, dir: "out" });
  assert.equal(out[0].chatId, "sup");
  assert.equal(out[0].amountHit, true);
  assert.equal(out[0].proof.url, "/api/photos/inv.jpg");
  assert.equal(out.find((c) => c.chatId === "far").proof, null, "2 soatdan uzoq — dalil emas");
  const inn = rankChats(msgs, { at, amount: 1200000 });
  assert.equal(inn.find((c) => c.chatId === "sup").amountHit, false, "kirimda bizning xabarimiz hisobga olinmaydi");
});
