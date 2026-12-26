// «Buyurtma yo'li»: to'lovli buyurtmaga 3 xabar (ishga tushdi, muddat yaqin, kechikyapti) — menejer va tanlangan rahbarga.
// Faqat soxta ma'lumot, haqiqiy Telegram yo'q.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const breq = createRequire(path.resolve(here, "../../backend/package.json"));
const { createOrderReminder, orderDue, dueEvents, inWindow, recipients, bossIds, remindDay, message } = breq("./order-remind.js");

const EMPS = [{ id: "e1", name: "Behruz", role: "manager" }, { id: "a1", name: "Sherzod", role: "admin" }, { id: "a2", name: "Ikkinchi admin", role: "admin" }, { id: "e2", name: "Boshqa", role: "manager" }];
const pay = (date, fact = true) => ({ id: `p${date}`, date, amount: 500000, ...(fact ? { fact: { by: "x" } } : {}) });
// 2026-12-28 dushanba, 2027-01-03 yakshanba

function harness(orders, { settings = {}, state, now = { date: "2026-12-28", hm: "11:00" }, linked = () => true, send = () => true } = {}) {
  const kv = new Map([["uvix:orders", JSON.stringify(orders)], ["uvix:settings", JSON.stringify(settings)]]);
  if (state) kv.set("uvix:orderRemind", JSON.stringify(state));
  const out = [];
  const clock = { now };
  const r = createOrderReminder({
    getStmt: { get: (k) => (kv.has(k) ? { value: kv.get(k) } : undefined) },
    upsertStmt: { run: (k, v) => kv.set(k, v) },
    readEmployees: () => EMPS,
    isLinked: (id) => linked(id),
    sendToEmployee: async (id, text) => { const ok = send(id); out.push({ id, text, ok }); return ok; },
    nowTashkent: () => clock.now,
    interval: 0,
  });
  return { r, kv, out, clock, state: () => JSON.parse(kv.get("uvix:orderRemind")), setOrders: (o) => kv.set("uvix:orders", JSON.stringify(o)), setSettings: (s) => kv.set("uvix:settings", JSON.stringify(s)) };
}

test("muddat: qo'lda belgilangani o'zgarmaydi; bo'lmasa to'lovdan 4 kun, yakshanbaga tushsa dushanba", () => {
  assert.equal(orderDue({ payments: [pay("2026-12-26"), pay("2026-12-20", false)] }), "2026-12-30");
  assert.equal(orderDue({ payments: [pay("2026-12-26")] }, 6), "2027-01-01");
  assert.equal(orderDue({ payments: [pay("2026-12-30")] }), "2027-01-04"); // 03.01 yakshanba → dushanba
  assert.equal(orderDue({ dueDate: "2027-01-03", payments: [pay("2026-12-26")] }), "2027-01-03"); // qo'lda — o'zgarmaydi
  assert.equal(orderDue({ print: { deadline: "2026-12-29" }, payments: [pay("2026-12-26")] }), "2026-12-29");
  assert.equal(orderDue({ payments: [] }), "");
});

test("«muddat yaqin» — oldingi oxirgi ish kuni: dushanbadagi muddatga shanba, yakshanbadagisiga shanba", () => {
  assert.equal(remindDay("2026-12-30"), "2026-12-29");
  assert.equal(remindDay("2027-01-04"), "2027-01-02"); // dushanba → shanba
  assert.equal(remindDay("2027-01-03"), "2027-01-02"); // yakshanba → shanba
  const o = { id: "o", prodStage: "printing", payments: [pay("2026-12-26")] }; // muddat 30.12
  assert.deepEqual(dueEvents(o, "2026-12-28", 4), ["start"]);
  assert.deepEqual(dueEvents(o, "2026-12-29", 4), ["start", "before"]);
  assert.deepEqual(dueEvents(o, "2026-12-30", 4), ["start", "before"]);
  assert.deepEqual(dueEvents(o, "2026-12-31", 4), ["start", "late"]);
  assert.deepEqual(dueEvents({ ...o, prodStage: "ready" }, "2026-12-31", 4), []);
  assert.deepEqual(dueEvents({ id: "x", payments: [] }, "2026-12-31", 4), []);
});

test("matn: «Ertaga», shanba kuni «Muddat — dushanba», muddat kuni «Bugun»", () => {
  const o = { orderNumber: "UV-9", prodStage: "printing", payments: [pay("2026-12-30")], date: "2026-12-29" }; // muddat 04.01 (dushanba)
  assert.match(message("before", o, 4, "2027-01-02"), /Muddat — dushanba/);
  assert.match(message("before", o, 4, "2027-01-03"), /Ertaga muddat/);
  assert.match(message("before", o, 4, "2027-01-04"), /Bugun muddat/);
});

test("matn: nima tayyorlanadi (material, o'lcham, soni), qachon qabul qilingan, bosqich qachondan", () => {
  const o = { orderNumber: "UV-7", customer: "Ali", date: "2026-12-25", prodStage: "printing", stageAt: { printing: "2026-12-27T09:00:00Z" }, manager: "Behruz", agreementUzs: 1250000,
    items: [{ kind: "pechat", name: "Banner 440", calc: "m2", parts: [{ w: 3000, h: 2000, n: 2 }, { w: 1000, h: 500, n: 1 }] }, { kind: "montaj", name: "Montaj", calc: "pcs", qty: 3 }],
    payments: [pay("2026-12-26")] };
  const t = message("start", o, 4, "2026-12-28");
  assert.match(t, /Tayyorlanadi:/); assert.match(t, /Banner 440 — 3000×2000 × 2 dona, 1000×500/); assert.match(t, /Montaj — 3 dona/);
  assert.match(t, /Qabul qilingan: 25\.12 · to'lov: 26\.12/); assert.match(t, /Hozir: Pechatda · 27\.12 dan/);
  assert.match(t, /Summa: 1 250 000/); assert.match(t, /Mas'ul: Behruz/);
  const old = message("late", { orderNumber: "UV-8", materialLines: [{ materialType: "Orakal", area: 2.5 }], payments: [pay("2026-12-20")], prodStage: "design" }, 4, "2026-12-28");
  assert.match(old, /Orakal — 2,5 m²/); assert.match(old, /Muddat 24\.12 edi/);
});

test("ish vaqti: 10:00–19:00, yakshanba yo'q", () => {
  assert.equal(inWindow({ date: "2026-12-28", hm: "09:59" }), false);
  assert.equal(inWindow({ date: "2026-12-28", hm: "10:00" }), true);
  assert.equal(inWindow({ date: "2026-12-28", hm: "19:00" }), false);
  assert.equal(inWindow({ date: "2026-12-27", hm: "12:00" }), false);
});

test("kimga: menejer + rahbar; bir nechta admin bo'lsa standart birinchisi, Sozlamalarda tanlanadi", () => {
  assert.deepEqual(bossIds(EMPS, {}), ["a1"]);
  assert.deepEqual(bossIds(EMPS, { orderRemindTo: ["a2", "yoq"] }), ["a2"]);
  assert.deepEqual(bossIds(EMPS, { orderRemindTo: [] }), []);
  assert.deepEqual(recipients({ manager: "behruz " }, EMPS).ids, ["e1", "a1"]);
  const r = recipients({ manager: "Behruzz" }, EMPS);
  assert.deepEqual(r.ids, ["a1"]); assert.match(r.issues[0], /Behruzz.*topilmadi/);
  assert.match(recipients({}, EMPS).issues[0], /mas'ul menejer yo'q/);
});

test("birinchi yoqilish: eski buyurtmalarga xabar yo'q; yangi to'lov — bitta «ishga tushdi», takror yo'q", async () => {
  const old = { id: "old", orderNumber: "UV-1", manager: "Behruz", prodStage: "printing", payments: [pay("2026-12-10")] };
  const h = harness([old]);
  assert.equal((await h.r.check()).seeded, 1); assert.equal(h.out.length, 0);
  assert.equal((await h.r.check()).sent, 0); assert.equal(h.out.length, 0);
  const fresh = { id: "new", orderNumber: "UV-2", customer: "Ali", manager: "Behruz", prodStage: "new", payments: [pay("2026-12-28")] };
  h.setOrders([old, fresh]);
  assert.equal((await h.r.check()).sent, 2);
  assert.deepEqual(h.out.map((x) => x.id), ["e1", "a1"]);
  assert.match(h.out[0].text, /ishga tushdi/); assert.match(h.out[0].text, /01\.01/);
  await h.r.check(); assert.equal(h.out.length, 2);
});

test("Telegram ulanmagan xodim: xabar yo'qolmaydi — ulangach yuboriladi, muammo holatda ko'rinadi", async () => {
  const o = { id: "n", orderNumber: "UV-3", manager: "Behruz", prodStage: "new", payments: [pay("2026-12-28")] };
  let link = false;
  const h = harness([o], { state: { v: 2, sent: {} }, linked: (id) => id !== "e1" || link });
  await h.r.check();
  assert.deepEqual(h.out.map((x) => x.id), ["a1"]);
  assert.match(h.state().issues[0].notes.join(), /Behruz: Telegram ulanmagan/);
  await h.r.check(); assert.equal(h.out.length, 1); // rahbarga qayta yo'q
  link = true;
  await h.r.check();
  assert.deepEqual(h.out.map((x) => x.id), ["a1", "e1"]);
  assert.equal(h.state().issues.length, 0);
  await h.r.check(); assert.equal(h.out.length, 2);
});

test("yuborish xatosi: 30 daqiqadan keyin qayta, 5 martadan keyin to'xtaydi va muammo ko'rinadi", async () => {
  const o = { id: "f", orderNumber: "UV-5", manager: "Behruz", prodStage: "new", payments: [pay("2026-12-28")] };
  const h = harness([o], { state: { v: 2, sent: {} }, send: (id) => id !== "e1" });
  await h.r.check();
  assert.equal(h.out.filter((x) => x.id === "e1").length, 1);
  h.clock.now = { date: "2026-12-28", hm: "11:10" }; await h.r.check();
  assert.equal(h.out.filter((x) => x.id === "e1").length, 1); // 30 daqiqa o'tmadi
  for (const hm of ["11:31", "12:02", "12:33", "13:04", "13:35", "14:06"]) { h.clock.now = { date: "2026-12-28", hm }; await h.r.check(); }
  assert.equal(h.out.filter((x) => x.id === "e1").length, 5);
  assert.equal(h.out.filter((x) => x.id === "a1").length, 1);
  assert.match(h.state().issues[0].notes.join(), /Behruz: xabar yetib bormadi/);
});

test("ish vaqtidan tashqarida kutadi; o'chirilgan sozlama — xabar yo'q", async () => {
  const o = { id: "n", orderNumber: "UV-3", prodStage: "new", payments: [pay("2026-12-28")] };
  const h = harness([o], { state: { v: 2, sent: {} }, now: { date: "2026-12-28", hm: "21:00" } });
  assert.equal((await h.r.check()).waiting, true); assert.equal(h.out.length, 0);
  h.clock.now = { date: "2026-12-29", hm: "10:05" }; await h.r.check(); assert.equal(h.out.length, 1);
  const off = harness([o], { settings: { orderRemindOff: true }, state: { v: 2, sent: {} } });
  assert.equal((await off.r.check()).off, true); assert.equal(off.out.length, 0);
});

test("kechikkan buyurtma: bitta «kechikyapti»; eski (v1) holat ham o'qiladi", async () => {
  const o = { id: "l", orderNumber: "UV-4", manager: "Behruz", prodStage: "design", payments: [pay("2026-12-20")] };
  const h = harness([o], { state: { v: 1, sent: { l: { start: "2026-12-20 10:00" } } } });
  await h.r.check();
  assert.equal(h.out.length, 2);
  assert.match(h.out[0].text, /kechikyapti/); assert.match(h.out[0].text, /24\.12 edi/); assert.match(h.out[0].text, /Dizaynda/);
  await h.r.check(); assert.equal(h.out.length, 2);
});
