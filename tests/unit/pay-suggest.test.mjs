// 216: kirimga mos buyurtma — faqat dalil bo'lsa
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { suggestFor } = createRequire(new URL("../../backend/package.json", import.meta.url))("./pay-suggest.js");
const O = (id, customer, agreementUzs, x) => ({ id, orderNumber: `UV-${id}`, customer, subcategory: "UVIXPRINT", date: "2026-12-20", agreementUzs, payments: [], ...x });
const at = "2026-12-27T09:20:00.000Z", min = (n) => new Date(Date.parse(at) + n * 60000).toISOString();
const run = (inc, orders, leads = [], msgs = []) => suggestFor({ at, line: "UVIXPRINT", ...inc }, { orders, leads, msgsBetween: (a, b) => msgs.filter((m) => m.msg.date >= a && m.msg.date <= b) });
const M = (chatId, text, d = -2, x = {}) => ({ chatId, msg: { id: text, text, date: min(d), ...x } });
const L = (id, chat, customer, orderIds = []) => ({ id, telegramChatId: chat, customer, orderIds });

test("faqat summa teng — taklif yo'q", () => {
  assert.deepEqual(run({ src: "cash", amount: 500000, note: "Boshqa kirim" }, [O("1", "Sardor", 500000)]), []);
  assert.deepEqual(run({ src: "card", amount: 500000 }, [O("1", "Sardor", 500000)]), []);
});
test("naqd: izohda ism yoki raqam; boshqa korxona va qarzdan ko'p summa — yo'q", () => {
  const os = [O("1", "Malika Interior", 3000000), O("2", "Sardor", 1200000), O("3", "Malika Onyx", 3000000, { subcategory: "UVONYX" }), O("4", "Malika eski", 100000)];
  const r = run({ src: "cash", amount: 1200000, note: "Malika opa berdi" }, os);
  assert.deepEqual(r.map((x) => x.orderId), ["1"]); assert.match(r[0].why, /ism mos · qarzi 3 000 000, shundan 1 200 000 yopiladi/);
  assert.equal(run({ src: "cash", amount: 1200000, note: "uv-2 malika" }, os)[0].orderId, "2");
  assert.deepEqual(run({ src: "cash", amount: 1200000, note: "naqd mijoz berdi" }, os), []);
});
test("karta: chatda summa yozgan mijozning buyurtmasi; chek — faqat qarzi teng bo'lsa", () => {
  const os = [O("1", "Sardor", 2300000), O("2", "Dilshod", 900000), O("3", "Boshqa", 2300000)], ls = [L("a", "10", "Sardor", ["1"]), L("b", "20", "Dilshod")];
  const r = run({ src: "card", amount: 2300000 }, os, ls, [M("10", "2 300 000 tashladim"), M("20", "salom")]);
  assert.deepEqual(r.map((x) => x.orderId), ["1"]); assert.match(r[0].why, /14:18 da «2 300 000 tashladim» yozgan · qarzi 2 300 000/);
  const ph = [M("20", "", -5, { mediaType: "photo" })];
  assert.deepEqual(run({ src: "card", amount: 800000 }, os, ls, ph), [], "qarzi teng emas");
  assert.match(run({ src: "card", amount: 900000 }, os, ls, ph)[0].why, /chek yuborgan/);
  assert.deepEqual(run({ src: "card", amount: 2300000 }, os, ls, [M("10", "2 300 000 tashladim", -300)]), [], "2 soatdan tashqari");
});
test("CRM'da kutilayotgan to'lov — o'shanga; noaniq (3+ teng) — hech narsa", () => {
  const p = { id: "p1", amount: 700000, paymentType: "karta" };
  const r = run({ src: "card", amount: 700000 }, [O("1", "Sardor", 700000, { payments: [p] })], [L("a", "10", "Sardor")], [M("10", "o'tkazdim")]);
  assert.equal(r[0].paymentId, "p1");
  const three = [1, 2, 3].map((n) => O(String(n), "Sardor", 700000));
  assert.deepEqual(run({ src: "cash", amount: 700000, note: "Sardor" }, three), []); assert.equal(run({ src: "cash", amount: 700000, note: "Sardor" }, three.slice(0, 2)).length, 2);
});
