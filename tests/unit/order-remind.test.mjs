// «Buyurtma yo'li»: to'lovli buyurtmaga 3 xabar (boshlandi, ertaga muddat, kechikyapti) — menejer va rahbarga; soxta ma'lumot, haqiqiy Telegram yo'q.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const breq = createRequire(path.resolve(here, "../../backend/package.json"));
const { createOrderReminder, orderDue, dueEvents, inWindow, recipients } = breq("./order-remind.js");

const EMPS = [{ id: "e1", name: "Behruz", role: "manager" }, { id: "a1", name: "Sherzod", role: "admin" }, { id: "e2", name: "Boshqa", role: "manager" }];
const pay = (date, fact = true) => ({ id: `p${date}`, date, amount: 500000, ...(fact ? { fact: { by: "x" } } : {}) });

function harness(orders, settings = {}, state) {
  const kv = new Map([["uvix:orders", JSON.stringify(orders)], ["uvix:settings", JSON.stringify(settings)]]);
  if (state) kv.set("uvix:orderRemind", JSON.stringify(state));
  const out = [];
  const r = createOrderReminder({
    getStmt: { get: (k) => (kv.has(k) ? { value: kv.get(k) } : undefined) },
    upsertStmt: { run: (k, v) => kv.set(k, v) },
    readEmployees: () => EMPS,
    sendToEmployee: async (id, text) => { out.push({ id, text }); return true; },
    nowTashkent: () => ({ date: "2026-12-28", hm: "11:00" }),
    interval: 0,
  });
  return { r, kv, out, setOrders: (o) => kv.set("uvix:orders", JSON.stringify(o)) };
}

test("muddat: qo'lda belgilangan, bo'lmasa birinchi to'lovdan 4 kun (sozlamadan N)", () => {
  assert.equal(orderDue({ payments: [pay("2026-12-26"), pay("2026-12-20", false)] }), "2026-12-30");
  assert.equal(orderDue({ payments: [pay("2026-12-26")] }, 6), "2027-01-01");
  assert.equal(orderDue({ dueDate: "2027-01-05", payments: [pay("2026-12-26")] }), "2027-01-05");
  assert.equal(orderDue({ print: { deadline: "2026-12-29" }, payments: [pay("2026-12-26")] }), "2026-12-29");
  assert.equal(orderDue({ payments: [] }), "");
});

test("hodisalar: to'lovsiz va tayyor buyurtmaga yo'q; muddatdan bir kun oldin «ertaga», o'tsa «kechikyapti»", () => {
  const o = { id: "o", prodStage: "printing", payments: [pay("2026-12-26")] }; // muddat 30.12
  assert.deepEqual(dueEvents(o, "2026-12-28", 4), ["start"]);
  assert.deepEqual(dueEvents(o, "2026-12-29", 4), ["start", "before"]);
  assert.deepEqual(dueEvents(o, "2026-12-31", 4), ["start", "late"]);
  assert.deepEqual(dueEvents({ ...o, prodStage: "ready" }, "2026-12-31", 4), []);
  assert.deepEqual(dueEvents({ id: "x", payments: [] }, "2026-12-31", 4), []);
});

test("ish vaqti: 10:00–19:00, yakshanba yo'q", () => {
  assert.equal(inWindow({ date: "2026-12-28", hm: "09:59" }), false);
  assert.equal(inWindow({ date: "2026-12-28", hm: "10:00" }), true);
  assert.equal(inWindow({ date: "2026-12-28", hm: "19:00" }), false);
  assert.equal(inWindow({ date: "2026-12-27", hm: "12:00" }), false); // yakshanba
});

test("kimga: buyurtmadagi menejer va rahbar (admin)", () => {
  assert.deepEqual(recipients({ manager: "behruz " }, EMPS), ["e1", "a1"]);
  assert.deepEqual(recipients({}, EMPS), ["a1"]);
});

test("birinchi yoqilish: eski buyurtmalarga xabar yo'q; keyin yangi to'lov — bitta «boshlandi», takror yo'q", async () => {
  const old = { id: "old", orderNumber: "UV-1", manager: "Behruz", prodStage: "printing", payments: [pay("2026-12-10")] };
  const h = harness([old]);
  const a = await h.r.check();
  assert.equal(a.seeded, 1); assert.equal(h.out.length, 0);
  assert.equal((await h.r.check()).sent, 0); assert.equal(h.out.length, 0);
  const fresh = { id: "new", orderNumber: "UV-2", customer: "Ali", manager: "Behruz", prodStage: "new", payments: [pay("2026-12-28")] };
  h.setOrders([old, fresh]);
  assert.equal((await h.r.check()).sent, 1);
  assert.deepEqual(h.out.map((x) => x.id), ["e1", "a1"]);
  assert.match(h.out[0].text, /ishga tushdi/); assert.match(h.out[0].text, /UV-2/); assert.match(h.out[0].text, /01\.01/);
  await h.r.check();
  assert.equal(h.out.length, 2);
});

test("ish vaqtidan tashqarida kutadi; o'chirilgan sozlama — xabar yo'q", async () => {
  const o = { id: "n", orderNumber: "UV-3", prodStage: "new", payments: [pay("2026-12-28")] };
  const h = harness([o], {}, { v: 1, sent: {} });
  const r2 = createOrderReminder({ getStmt: { get: (k) => (h.kv.has(k) ? { value: h.kv.get(k) } : undefined) }, upsertStmt: { run: (k, v) => h.kv.set(k, v) }, readEmployees: () => EMPS,
    sendToEmployee: async (id, text) => { h.out.push({ id, text }); return true; }, nowTashkent: () => ({ date: "2026-12-28", hm: "21:00" }), interval: 0 });
  assert.equal((await r2.check()).waiting, true); assert.equal(h.out.length, 0);
  const off = harness([o], { orderRemindOff: true }, { v: 1, sent: {} });
  assert.equal((await off.r.check()).off, true); assert.equal(off.out.length, 0);
});

test("kechikkan buyurtma: bitta «kechikyapti» (oldingi xabarlar alohida yuborilmaydi)", async () => {
  const o = { id: "l", orderNumber: "UV-4", manager: "Behruz", prodStage: "design", payments: [pay("2026-12-20")] }; // muddat 24.12
  const h = harness([o], {}, { v: 1, sent: {} });
  await h.r.check();
  assert.equal(h.out.length, 2);
  assert.match(h.out[0].text, /kechikyapti/); assert.match(h.out[0].text, /24\.12 edi/); assert.match(h.out[0].text, /Dizaynda/);
  await h.r.check(); assert.equal(h.out.length, 2);
});
