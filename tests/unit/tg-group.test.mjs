// 172: mavzuli guruh — /ulash (mavzular yaratiladi), yig'ma xabar, jim vaqt («Tun xulosasi»), shoshilinch (≥ 5 mln, tizim), teglar.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const breq = createRequire(path.resolve(here, "../../backend/package.json"));
const { createTgGroup, maxAmount, tagsFor, tagify, inQuiet, TOPICS } = breq("./tg-group.js");

const EMPS = [{ id: "adm", name: "Admin", role: "admin" }, { id: "op", name: "Aziza", role: "operator" }];
function setup(clock = { date: "2026-12-11", hm: "14:20" }) {
  const kv = new Map();
  const getStmt = { get: (k) => (kv.has(k) ? { value: kv.get(k) } : undefined) };
  const upsertStmt = { run: (k, v) => kv.set(k, v) };
  const sent = []; let thread = 100; let groupFn = null;
  const staffBot = {
    api: async (m, b) => { if (m === "createForumTopic") return { message_thread_id: ++thread, name: b.name }; if (m === "sendMessage") sent.push(b); return {}; },
    onGroup: (fn) => { groupFn = fn; },
    sendDocumentToChat: async (chat, th, buf, name, cap) => { sent.push({ chat_id: chat, message_thread_id: th, doc: name, text: cap }); return true; },
  };
  const g = createTgGroup({ getStmt, upsertStmt, staffBot, readEmployees: () => EMPS, nowTashkent: () => clock });
  const groupMsg = (text, from = "111", extra = {}) => groupFn({ msg: { text, chat: { id: -100500, type: "supergroup", is_forum: true, title: "UVIX Ish", ...extra }, from: { id: Number(from) } }, empId: from === "111" ? "adm" : from === "222" ? "op" : null });
  return { g, kv, sent, clock, groupMsg };
}
const thread = (kv, key) => JSON.parse(kv.get("uvix:tgGroup")).topics[key];

test("yordamchilar: summa, teglar (apostrofsiz), jim vaqt", () => {
  assert.equal(maxAmount("Summa: 1 200 000 so'm · qoldiq 300 000"), 1200000);
  assert.equal(maxAmount("Summa: 5.000.000 so'm"), 5000000);
  assert.deepEqual(tagsFor("payments", "💰 <b>Yangi to'lov</b>\nMijoz: Mebel Pro\nBuyurtmalar: UV-261209-002"), ["tolov", "UV261209002", "MebelPro"]);
  assert.equal(tagify("To'lov o'g'li"), "TolovOgli");
  assert.ok(inQuiet("23:00", "22:00", "08:00") && inQuiet("07:59", "22:00", "08:00") && !inQuiet("08:00", "22:00", "08:00") && !inQuiet("12:00", "22:00", "08:00"));
});

test("/ulash: faqat rahbar, Mavzular yoqilgan bo'lsa — 6 ta mavzu yaratiladi", async () => {
  const { g, kv, sent, groupMsg } = setup();
  await groupMsg("/ulash", "222");
  assert.match(sent.at(-1).text, /faqat UVIX rahbari/);
  assert.equal(g.takes("payments"), false);
  await groupMsg("/ulash", "111", { is_forum: false });
  assert.match(sent.at(-1).text, /Mavzular/);
  await groupMsg("/ulash@uvix_bot", "111");
  const cfg = JSON.parse(kv.get("uvix:tgGroup"));
  assert.equal(cfg.chatId, "-100500");
  assert.equal(Object.keys(cfg.topics).length, TOPICS.length + 2, "6 ta mavzu + «💵 Naqd pul» + «🗓 Kunlik hisobot»");
  assert.ok(cfg.topics.brief && g.state().brief.topic && g.state().brief.at === "09:00");
  assert.ok(cfg.topics.naqd && g.isCashThread("-100500", cfg.topics.naqd) && !g.isCashThread("-100500", cfg.topics.pul));
  assert.match(sent.at(-1).text, /ulandi/);
  assert.equal(g.takes("payments"), true);
  assert.equal(g.state().topics.find((t) => t.key === "pul").mode, "hourly");
  assert.equal(g.state().topics.find((t) => t.key === "att").mode, "2x");
});

test("Pul — har soatda yig'ma; ≥ 5 mln darhol; Buyurtmalar darhol (teglar bilan)", async () => {
  const { g, kv, sent, clock, groupMsg } = setup();
  await groupMsg("/ulash");
  sent.length = 0;
  await g.post("payments", "💰 <b>Yangi to'lov</b>\nMijoz: Mebel Pro\nSumma: 1 200 000 so'm\nBuyurtmalar: UV-261209-002");
  await g.post("expenses", "🧾 <b>Yangi rasxod</b>\nSumma: 45 000 so'm\nKategoriya: Taksi");
  assert.equal(sent.length, 0, "Pul — navbatda");
  await g.post("payments", "💰 <b>Yangi to'lov</b>\nMijoz: Jasur\nSumma: 5 000 000 so'm");
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /Katta summa · darhol/);
  assert.equal(sent[0].message_thread_id, thread(kv, "pul"));
  await g.post("orders", "🆕 <b>Yangi buyurtma</b>\nMijoz: Jasur\nBuyurtma №: UV-261211-004");
  assert.equal(sent.length, 2);
  assert.equal(sent[1].message_thread_id, thread(kv, "orders"));
  assert.match(sent[1].text, /#buyurtma #UV261211004 #Jasur$/);
  clock.hm = "15:00";
  await g.tick();
  const d = sent.at(-1);
  assert.equal(d.message_thread_id, thread(kv, "pul"));
  assert.match(d.text, /Pul · 14:20–15:00<\/b> · 2 ta/);
  assert.match(d.text, /Jami<\/b> \+1 200 000 \/ −45 000/);
  assert.match(d.text, /#tolov/);
  assert.deepEqual(JSON.parse(kv.get("uvix:tgGroupQueue")).pul, []);
});

test("Jim vaqt: 22:00–08:00 xabarlari 08:00 da «Tun xulosasi»; tizim xatosi darhol", async () => {
  const { g, sent, clock, groupMsg } = setup({ date: "2026-12-11", hm: "21:00" });
  await groupMsg("/ulash");
  sent.length = 0;
  clock.hm = "23:15";
  await g.post("orders", "🆕 <b>Yangi buyurtma</b>\nMijoz: Tun\nBuyurtma №: UV-261211-009");
  assert.equal(sent.length, 0);
  await g.post("system", "⚠️ <b>Serverda xato</b>");
  assert.equal(sent.length, 1);
  clock.date = "2026-12-12"; clock.hm = "08:00";
  await g.tick();
  assert.match(sent.at(-1).text, /Tun xulosasi · 22:00–08:00/);
  assert.match(sent.at(-1).text, /UV-261211-009/);
});

test("Sozlama: rejim o'chiq — guruhga ham, shaxsiyga ham yo'q; zaxira fayli guruhga chiqmaydi", async () => {
  const { g, sent, groupMsg } = setup();
  await groupMsg("/ulash");
  const routes = {};
  g.register({ get: (p, ...h) => { routes[`GET ${p}`] = h.at(-1); }, patch: (p, ...h) => { routes[`PATCH ${p}`] = h.at(-1); }, post: (p, ...h) => { routes[`POST ${p}`] = h.at(-1); } }, { requireAuth: () => {}, requireAdmin: () => {} });
  let out; routes["PATCH /api/tg-group"]({ body: { modes: { orders: "off", bad: "x" }, quietFrom: "23:00" } }, { json: (x) => { out = x; } });
  assert.equal(out.topics.find((t) => t.key === "orders").mode, "off");
  assert.equal(out.quietFrom, "23:00");
  sent.length = 0;
  assert.equal(await g.post("orders", "🆕 Yangi"), true);
  assert.equal(sent.length, 0);
  assert.equal(await g.postDoc("backup", Buffer.alloc(2 * 1048576), "uvix.db", "Zaxira"), false, "fayl shaxsiy chatga ketadi");
  assert.equal(sent.length, 0, "fayl yetib bormasdan «✓» yozilmaydi");
  await g.backupSaved(2 * 1048576);
  assert.match(sent.at(-1).text, /Zaxira ✓/);
  assert.ok(!sent.some((m) => m.doc));
  assert.equal(await g.postDoc("dailyReport", Buffer.from("x"), "h.xlsx", "📊 Kunlik hisobot"), true);
  assert.equal(sent.at(-1).doc, "h.xlsx");
});

test("185: ulangan guruhda «💵 Naqd pul» mavzusi bo'lmasa — o'zi yaratiladi (bir marta), yo'riqnoma bilan", async () => {
  const { g, kv, sent } = setup();
  kv.set("uvix:tgGroup", JSON.stringify({ chatId: "-100500", title: "UVIX Ish", enabled: true, topics: { pul: 5, orders: 6 } }));
  assert.equal(g.isCashThread("-100500", 5), false);
  assert.equal(await g.ensureCashTopic(), true);
  const th = thread(kv, "naqd");
  assert.ok(th && g.isCashThread("-100500", th));
  assert.match(sent.at(-1).text, /Naqd pul[\s\S]*\+250 000 Jahongir/);
  assert.equal(sent.at(-1).message_thread_id, th);
  assert.equal(await g.ensureCashTopic(), false, "qayta yaratilmaydi");
  assert.equal(g.state().cash, true);
});
