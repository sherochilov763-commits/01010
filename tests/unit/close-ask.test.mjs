// Ishlarni vaqtida yopish: dalil, yopilgan kun (o'z oyi), CRM bosqichi = buyurtma holati, bot savoli. Dastur o'zi yopmaydi.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const breq = createRequire(new URL("../../backend/package.json", import.meta.url));
const { createAtomic } = breq("./atomic.js"), Database = breq("better-sqlite3"), close = breq("./close-ask.js"), { mergeLeadTaskState } = breq("./tasks.js");
const EMPS = [{ id: "b", name: "Behruz", role: "manager" }, { id: "a", name: "Sherzod", role: "admin" }, { id: "p", name: "Jasur", role: "printer" }];
const ord = (id, x = {}) => ({ id, leadId: `l${id}`, orderNumber: id, date: "2026-12-10", agreementUzs: 1000, prodStage: "printing", prodAt: "2026-12-11T07:00:00Z", manager: "Behruz", payments: [{ id: "p" + id, amount: 1000, date: "2026-12-24" }], ...x });
const lead = (id, x = {}) => ({ id: `l${id}`, customer: `Mijoz ${id}`, stage: "printing", createdAt: "2026-12-05T07:00:00Z", orderIds: [id], manager: "Behruz", ...x });
const job = (orderId, at, x = {}) => ({ at, link: { kind: "order", orderId }, ...x });
function setup({ leads, orders, jobs = [], now = { date: "2027-01-02", hm: "11:00" }, can = () => true }) {
  const db = new Database(":memory:"); db.exec("CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)");
  const g = db.prepare("SELECT value FROM kv WHERE key = ?"), u = db.prepare("INSERT INTO kv VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"), R = {}, out = [], api = [], clock = { now }, ready = [];
  const pass = (q, r, n) => n(), reg = (m) => (p, ...h) => { R[`${m} ${p}`] = h.at(-1); }, put = (k, v) => u.run(k, JSON.stringify(v)), read = (k) => JSON.parse(g.get(k)?.value || "null");
  put("uvix:leads", leads); put("uvix:orders", orders);
  const c = close({ get: reg("GET"), post: reg("POST") }, { atomic: createAtomic(db), getStmt: { get: (k) => g.get(k) }, upsertStmt: { run: (k, v) => u.run(k, v) }, requireAuth: pass, requireStaff: pass, readEmployees: () => EMPS, ripJobs: () => jobs, onOrderReady: (o) => ready.push(o.id), nowTashkent: () => clock.now, canSend: can, interval: 0,
    bot: { sendToEmployee: async (id, text, extra) => { out.push({ id, text, extra }); return true; }, api: async (m, b) => { api.push([m, b]); } } });
  const call = (k, body, x = {}) => { let r = { code: 200 }; const res = { status(s) { r.code = s; return res; }, json(d) { r.data = d; return res; } }; R[k]({ body, user: { id: "b", name: "Behruz", role: "manager" }, ...x }, res); return r; };
  return { c, call, put, read, out, api, clock, ready, L: (i) => read("uvix:leads").find((l) => l.id === i), O: (i) => read("uvix:orders").find((o) => o.id === i) };
}

test("dalillar: to'langan+chop etilgan — yopilganga o'xshaydi; kun — oxirgi dalil; shu oyniki so'ralmaydi", () => {
  const t = setup({ leads: [lead("1"), lead("2"), lead("3"), lead("4", { orderIds: [] }), lead("5", { createdAt: "2027-01-01T07:00:00Z" }), lead("6", { stage: "won" })],
    orders: [ord("1"), ord("2"), ord("3", { payments: [] }), ord("5"), ord("6")], jobs: [job("1", "2026-12-26T10:00"), job("2", "2026-12-20T10:00", { brak: true }), job("5", "2027-01-01T10:00")] });
  const d = t.call("GET /api/close").data, by = Object.fromEntries(d.items.map((x) => [x.id, x]));
  assert.deepEqual(Object.fromEntries(d.items.map((x) => [x.id, x.g])), { l1: "ok", l2: "paid", l3: "debt", l4: "quiet" });
  assert.equal(by.l1.date, "2026-12-26"); assert.equal(by.l2.date, "2026-12-24"); assert.equal(by.l3.debt, 1000);
  assert.deepEqual(d.now.map((x) => x.id), ["l1", "l5"]); // shu oyniki ham «hozir yopsa bo'ladi»da
  assert.equal(t.call("GET /api/close", null, { lineScope: "UVONYX" }).data.items.length, 0);
});
test("yopish: lid ham, buyurtma ham; dekabrda bitgani dekabrga; xato bo'lsa hech biri; qaytarish", () => {
  const t = setup({ leads: [lead("1"), lead("2"), lead("4", { orderIds: [] }), lead("7", { orderIds: [] })], orders: [ord("1"), ord("2", { payments: [] })], jobs: [job("1", "2026-12-26T10:00")] }), save = (items) => t.call("POST /api/close/save", { items });
  assert.equal(save([{ id: "l1", act: "won" }, { id: "l4", act: "won" }]).code, 400); assert.equal(t.L("l1").stage, "printing"); // buyurtmasiz yopilmaydi, birga kelgani ham yozilmaydi
  assert.equal(save([{ id: "l1", act: "won", date: "2027-02-01" }]).code, 400); assert.equal(save([{ id: "l1", act: "go" }]).code, 400); assert.equal(save([]).code, 400);
  const r = save([{ id: "l1", act: "won" }, { id: "l2", act: "go", until: "2027-01-05" }, { id: "l4", act: "lost", reason: "Narx" }, { id: "l7", act: "lost" }]).data; assert.deepEqual([r.won, r.go, r.lost], [1, 1, 2]);
  assert.equal(t.L("l1").stage, "won"); assert.equal(t.L("l1").closedAt.slice(0, 10), "2026-12-26"); assert.equal(t.O("1").prodStage, "delivered"); assert.equal(t.O("1").deliveredAt.slice(0, 10), "2026-12-26"); assert.ok(t.O("1").prodAt > "2027-01-01" || t.O("1").prodAt > "2026-12-11T07:00:00Z");
  assert.equal(t.L("l4").lostReason, "Narx"); assert.equal(t.call("GET /api/close").data.items.length, 0); t.clock.now = { date: "2027-01-05", hm: "11:00" }; assert.deepEqual(t.call("GET /api/close").data.items.map((x) => x.id), ["l2"]);
  // eskirgan nusxa yopilganini ochib yubormaydi
  const m = mergeLeadTaskState([lead("1")], [t.L("l1")])[0]; assert.equal(m.stage, "won"); assert.equal(m.closedAt.slice(0, 10), "2026-12-26");
  assert.equal(t.call("POST /api/close/undo", { id: "boshqa" }).code, 409); assert.equal(t.call("POST /api/close/undo", { id: r.undo }).data.n, 4);
  assert.equal(t.L("l1").stage, "printing"); assert.equal(t.L("l1").closedAt, undefined); assert.equal(t.O("1").prodStage, "printing"); assert.equal(t.L("l2").closeAsk, undefined); assert.equal(t.call("POST /api/close/undo", { id: r.undo }).code, 409);
  assert.equal(mergeLeadTaskState([{ ...lead("1"), stage: "won", closedAt: "x", stageAutoAt: "2026-12-30" }], [t.L("l1")])[0].closedAt, undefined);
});
test("CRMda bosqich o'zgarsa, buyurtmalari ham; topshirilgan qismi qolaveradi; yopilgani qayta ochiladi", () => {
  const t = setup({ leads: [lead("1", { orderIds: ["1", "2"] })], orders: [ord("1", { print: { assigneeId: "p" }, prodStage: "design" }), ord("2", { leadId: "l1", prodStage: "delivered" })] }), st = (stage) => t.call("POST /api/close/stage", { id: "l1", stage });
  st("printing"); assert.deepEqual([t.O("1").prodStage, t.O("1").print.status, t.O("2").prodStage], ["printing", "new", "delivered"]);
  st("ready"); assert.deepEqual(t.ready, ["1"]); assert.equal(t.L("l1").stage, "ready");
  const r = st("won").data; assert.equal(r.date, "2027-01-02"); assert.equal(t.O("1").prodStage, "delivered"); assert.equal(t.L("l1").closedAt.slice(0, 7), "2027-01"); // bugun tayyor bo'lgani — bugungi kun
  st("printing"); assert.deepEqual([t.O("1").prodStage, t.O("2").prodStage, t.L("l1").closedAt], ["printing", "printing", undefined]); assert.equal(st("new").code, 400);
});
test("bot: eskisi so'ralmaydi; mas'ulga, ertasiga rahbarga ham; «Hali yo'q» — ertaga; «Ha» — ikkalasi yopiladi", async () => {
  const t = setup({ leads: [lead("1")], orders: [ord("1"), ord("2", { payments: [{ id: "x", amount: 1000, date: "2027-01-02" }] })], jobs: [job("1", "2026-12-26T10:00"), job("2", "2027-01-02T09:00")] });
  await t.c.tick(); assert.equal(t.out.length, 0); t.put("uvix:leads", [lead("1"), lead("2")]);
  t.clock.now = { date: "2027-01-02", hm: "09:00" }; await t.c.tick(); assert.equal(t.out.length, 0); // ish vaqti emas
  t.clock.now = { date: "2027-01-02", hm: "11:00" }; await t.c.tick(); await t.c.tick(); assert.deepEqual(t.out.map((x) => x.id), ["b"]); assert.match(t.out[0].text, /Mijoz 2[\s\S]*topshirildimi/);
  const press = (empId, a) => t.c.handle({ empId, chatId: 1, callback: { id: "q", data: `cl:${a}:l2`, message: { message_id: 5, text: "x" } } });
  await press("a", "y"); assert.equal(t.L("l2").stage, "printing"); // savol unga yuborilmagan
  await press("b", "n"); assert.equal(t.L("l2").stage, "printing"); t.clock.now = { date: "2027-01-02", hm: "18:05" }; await t.c.tick(); assert.equal(t.out.length, 1); // javob berilgan — kechki xabar yo'q
  t.clock.now = { date: "2027-01-04", hm: "10:30" }; await t.c.tick(); assert.deepEqual(t.out.slice(1).map((x) => x.id), ["b", "a"]);
  t.clock.now = { date: "2027-01-04", hm: "18:00" }; await t.c.tick(); await t.c.tick(); assert.equal(t.out.length, 5); assert.match(t.out[3].text, /Javob kutayotgan/);
  await press("a", "y"); assert.equal(t.L("l2").stage, "won"); assert.equal(t.O("2").prodStage, "delivered"); assert.equal(t.L("l2").closedAt.slice(0, 10), "2027-01-02"); assert.equal(await t.c.handle({ callback: { data: "tb:t:s:1" } }), false);
});
