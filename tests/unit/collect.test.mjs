// Buyurtmalar «Mijoz bo'yicha»: mijozga bog'langan fayl va pul → bitta buyurtma. Pul bir marta sanaladi, xato bo'lsa hech narsa o'zgarmaydi
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const breq = createRequire(new URL("../../backend/package.json", import.meta.url));
const Database = breq("better-sqlite3");
const { createAtomic } = breq("./atomic.js");
const J = (id, x) => ({ id, name: `${id}.prn`, at: "2026-12-30T10:00", w: 600, h: 400, m2: 0.24, thumb: null, qayta: null, brak: false, namuna: false, line: null, link: { kind: "chat", chatId: "77", client: "Nodira", username: "nodira" }, ...x });
function setup() {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)");
  const get = db.prepare("SELECT value FROM kv WHERE key = ?"), up = db.prepare("INSERT INTO kv VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  const s = { ripFail: false, jobs: [J(1), J(2), J(3, { brak: true }), J(4, { link: null })] };
  const put = (k, v) => up.run(k, JSON.stringify(v));
  put("uvix:orders", []); put("uvix:leads", [{ id: "L1", customer: "Nodira opa", telegramChatId: "77", stage: "new", createdAt: "2026-12-01T00:00:00Z" }]); put("uvix:transactions", []); put("uvix:audit", []);
  put("uvix:cardTx", { items: [{ id: "c1", dir: "in", amount: 1200000, currency: "UZS", card: "8421", at: "2026-12-30T06:20:00.000Z", sig: "s" }], cards: {} });
  put("uvix:transfers", [{ id: "n1", kind: "income", date: "2026-12-31", to: { line: "UVIXPRINT", type: "naqd" }, amount: 500000, note: "Naqd", createdAt: "2026-12-31T09:00:00Z" }]);
  const atomic = createAtomic(db), routes = {};
  const reg = (m) => (p, ...h) => { routes[`${m} ${p}`] = h.at(-1); };
  const app = { get: reg("GET"), put: reg("PUT"), post: reg("POST"), delete: reg("DELETE"), patch: reg("PATCH") };
  const adm = { id: "adm", name: "Admin", role: "admin" };
  const deps = { atomic, getStmt: { get: (k) => get.get(k) }, upsertStmt: { run: (k, v) => up.run(k, v) }, readEmployees: () => [adm], requireAuth: () => {}, requireAdmin: () => {}, requireStaff: () => {}, now: () => new Date("2026-12-31T10:00:00Z") };
  const bot = { api: async () => ({}), onMessage: () => {}, onCallback: () => {}, sendToEmployee: async () => true, isLinked: () => true };
  const quotes = breq("./quotes.js")(app, { ...deps, bot, onOrdersWritten: () => {} });
  const splitCard = breq("./card-split.js")(app, { ...deps, quotes }).split, splitCash = breq("./cash-bot.js")(app, { ...deps, bot, quotes, onExpensesWritten: () => {} }).splitIncome;
  const rip = { list: () => s.jobs, setMany: (ids, p) => { if (s.ripFail) throw new Error("disk"); s.jobs = s.jobs.map((j) => (ids.includes(j.id) ? { ...j, link: p.link } : j)); } };
  breq("./collect.js")(app, { ...deps, quotes, rip, splitCard, splitCash });
  const call = (key, body, params = {}) => new Promise((ok) => { const res = { code: 200, status(c) { this.code = c; return this; }, json(d) { ok({ code: this.code, data: d }); } }; routes[key]({ body, query: {}, params, user: adm, can: () => true, scopeFor: () => null }, res, (e) => ok({ code: 500, data: e.message })); });
  const read = (k) => JSON.parse(get.get(k)?.value || "null");
  return { s, call, read, put, dump: () => ["uvix:orders", "uvix:cardTx", "uvix:transfers", "uvix:leads", "uvix:incomeHold"].map((k) => get.get(k)?.value).join("|") };
}
const chat = { id: "77", name: "Nodira", username: "nodira" };
const hold = async (t) => { for (const [src, id] of [["card", "c1"], ["cash", "n1"]]) assert.equal((await t.call("PUT /api/collect/hold", { src, id, chat })).code, 200); };
const make = (t, x) => t.call("POST /api/collect/order", { chatId: "77", customer: "Nodira", title: "Panno", price: 2000000, line: "UVIXPRINT", leadId: "L1", files: [1, 2], pays: [{ src: "card", id: "c1" }, { src: "cash", id: "n1" }], ...x });

test("mijozga bog'lash pulni o'zgartirmaydi; brak va bog'lanmagan fayl yig'ilmaydi", async () => {
  const t = setup(), before = [t.read("uvix:cardTx"), t.read("uvix:transfers")]; await hold(t);
  assert.deepEqual([t.read("uvix:cardTx"), t.read("uvix:transfers")], before);
  const [c] = (await t.call("GET /api/collect")).data.clients;
  assert.deepEqual([c.chatId, c.files.map((f) => f.id), c.pays.map((p) => p.amount)], ["77", [1, 2], [1200000, 500000]]);
});
test("buyurtma: ikki to'lov (fakt), ikki fayl, bor lidga ulanadi; yig'ilganlar bo'shaydi", async () => {
  const t = setup(); await hold(t); const r = await make(t); assert.equal(r.code, 200, JSON.stringify(r.data));
  const [o] = t.read("uvix:orders");
  assert.deepEqual([o.title, o.customer, o.agreementUzs, o.leadId, o.date], ["Panno", "Nodira opa", 2000000, "L1", "2026-12-30"]);
  assert.deepEqual(o.payments.map((p) => [p.amount, p.paymentType, p.fact.by]).sort(), [[1200000, "karta", "card"], [500000, "naqd", "cash"]]);
  assert.equal(t.read("uvix:cardTx").items[0].orderId, o.id); assert.ok(t.read("uvix:transfers").find((x) => x.id === "n1").linked);
  assert.ok(t.s.jobs.filter((j) => j.link?.orderId === o.id).length === 2); assert.equal(t.read("uvix:leads").length, 1);
  assert.deepEqual((await t.call("GET /api/collect")).data.clients, []); assert.equal(r.data.cardItems[0].sig, undefined);
  assert.equal((await make(t)).code, 409, "ikkinchi marta bosilsa — pul ikki marta yozilmaydi"); assert.equal(t.read("uvix:orders").length, 1);
});
test("fayl yozilmasa yoki summa kam bo'lsa — hammasi orqaga qaytadi", async () => {
  const t = setup(); await hold(t); const d = t.dump();
  assert.equal((await make(t, { price: 1000000 })).code, 400); assert.equal(t.dump(), d);
  assert.equal((await make(t, { line: "UVONYX" })).code, 400, "naqd boshqa kassada"); assert.equal(t.dump(), d);
  t.s.ripFail = true; assert.equal((await make(t)).code, 500); assert.equal(t.dump(), d);
  t.s.ripFail = false; assert.equal((await make(t, { title: " " })).code, 400); assert.equal((await make(t, { files: [4] })).code, 409);
});
test("faqat belgilangani o'tadi, qolgani keyingisiga qoladi; bog'langan pulni mijozga bog'lab bo'lmaydi", async () => {
  const t = setup(); await hold(t); assert.equal((await make(t, { files: [1], pays: [{ src: "card", id: "c1" }] })).code, 200);
  const [c] = (await t.call("GET /api/collect")).data.clients; assert.deepEqual([c.files.map((f) => f.id), c.pays.map((p) => p.id)], [[2], ["n1"]]);
  assert.equal((await t.call("PUT /api/collect/hold", { src: "card", id: "c1", chat })).code, 409);
  assert.equal((await t.call("PUT /api/collect/hold", { src: "cash", id: "n1", chat: null })).code, 200); assert.equal((await t.call("GET /api/collect")).data.clients[0].pays.length, 0);
});

const { custExcelRows, payText } = await import("../../frontend/src/views/orders/custExcelRows.js");
const { splitIndex, payLines } = await import("../../frontend/src/lib/orderPays.js");
const { setPaidSince } = await import("../../frontend/src/lib/finance.js");
test("Excel qatorlari: to'lovlar bitta katakda, bo'lingani va tasdiqlanmagani yozilgan, jamiga kirmaydi", () => {
  setPaidSince("2026-12-01");
  const f = { by: "card", ref: "z" }, O = [{ id: "a", orderNumber: "UV-1", customer: "G", title: "Zal", date: "2026-12-09", agreementUzs: 4200000, payments: [{ id: "1", amount: 3000000, date: "2026-12-10", paymentType: "karta", fact: f }, { id: "2", amount: 100, date: "2026-12-11", paymentType: "naqd" }] }, { id: "b", orderNumber: "UV-2", customer: "G", title: "Menyu", date: "2026-12-08", agreementUzs: 2800000, payments: [{ id: "3", amount: 2000000, date: "2026-12-10", paymentType: "karta", fact: f }] }, { id: "c", customer: "G", date: "2026-12-12", agreementUzs: 5, payments: [] }];
  const r = custExcelRows([{ name: "G", orders: O }, { name: "bo'sh", orders: [] }], { idx: splitIndex(O), stage: () => "Tayyor", area: () => 1, title: (o) => o.title || "?" });
  assert.deepEqual(r.map((x) => x.kind), ["client", "order", "order", "order"]); assert.deepEqual(r.slice(1).map((x) => [x.n, x.id, x.paid, x.debt]), [[1, "b", 2000000, 800000], [2, "a", 3000000, 1200000], [3, "c", 0, 5]]);
  assert.deepEqual(r[2].pays.map((p) => p.t), ["✓ Karta 10.12 — 3 000 000", "5 000 000 2 ta buyurtmaga bo'lingan", "! Naqd 11.12 — 100", "tasdiqlanmagan, jamiga kirmaydi"]);
  assert.equal(r[0].pays, 2); assert.equal(payText(payLines(O[2]))[0].t, "To'lov yo'q"); setPaidSince("");
});

test("hech kimga bog'lanmagan kirimlar: belgilangani chiqib ketadi, qisman bo'lingan kartaning qoldig'i qoladi", async () => {
  const t = setup(), open = async () => (await t.call("GET /api/collect")).data.open.map((p) => [p.id, p.amount, !!p.part]);
  assert.deepEqual(await open(), [["c1", 1200000, false], ["n1", 500000, false]]);
  await t.call("PUT /api/collect/hold", { src: "cash", id: "n1", chat });
  assert.deepEqual(await open(), [["c1", 1200000, false]]);
  t.put("uvix:orders", [{ id: "x", customer: "A", payments: [{ id: "xp", amount: 700000, fact: { by: "card", ref: "c1" } }] }]);
  t.put("uvix:cardTx", { items: [{ id: "c1", dir: "in", amount: 1200000, currency: "UZS", at: "2026-12-30T06:20:00.000Z", orderId: "x", paymentId: "xp", split: [{ orderId: "x", paymentId: "xp", amount: 700000 }] }, { id: "s", dir: "in", personal: true, amount: 9, at: "2026-12-30T06:20:00.000Z" }] });
  assert.deepEqual(await open(), [["c1", 500000, true]]);
});
