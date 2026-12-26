// Pul amallari: yo hammasi, yo hech biri; kassa yozuvini eskirgan nusxa o'chirmaydi; RIP zaxiradan qaytadi
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const breq = createRequire(new URL("../../backend/package.json", import.meta.url));
const Database = breq("better-sqlite3");
const { createAtomic } = breq("./atomic.js");
const { guardTransfers } = breq("./transfers-guard.js");

const ORDERS = () => [{ id: "o1", orderNumber: "UV-1", customer: "A", subcategory: "UVIXPRINT", agreementUzs: 1000000, payments: [] }, { id: "o2", orderNumber: "UV-2", customer: "B", subcategory: "UVIXPRINT", agreementUzs: 1000000, payments: [] }];
const INC = { id: "k1", kind: "income", date: "2026-12-20", to: { line: "UVIXPRINT", type: "naqd" }, amount: 500000, note: "naqd" };
function setup() {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)");
  const get = db.prepare("SELECT value FROM kv WHERE key = ?"), up = db.prepare("INSERT INTO kv VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  const s = { fail: null, diffs: 0 };
  const upsertStmt = { run: (k, v) => { if (s.fail?.(k, v)) throw new Error("disk xatosi"); return up.run(k, v); } };
  up.run("uvix:orders", JSON.stringify(ORDERS())); up.run("uvix:transfers", JSON.stringify([INC])); up.run("uvix:leads", "[]"); up.run("uvix:transactions", "[]");
  const atomic = createAtomic(db), routes = {};
  const reg = (m) => (p, ...h) => { routes[`${m} ${p}`] = h.at(-1); };
  const app = { get: reg("GET"), put: reg("PUT"), post: reg("POST"), delete: reg("DELETE") };
  const adm = { id: "adm", name: "Admin", role: "admin" };
  const deps = { atomic, getStmt: { get: (k) => get.get(k) }, upsertStmt, readEmployees: () => [adm], requireAuth: () => {}, requireAdmin: () => {}, requireStaff: () => {}, now: () => new Date("2026-12-27T10:00:00Z") };
  const bot = { api: async () => ({}), onMessage: () => {}, sendToEmployee: async () => true, isLinked: () => true };
  const quotes = breq("./quotes.js")(app, { ...deps, bot, onOrdersWritten: () => atomic.afterCommit(() => { s.diffs++; }) });
  breq("./cash-bot.js")(app, { ...deps, bot, quotes, startScheduler: false });
  const call = (key, body) => new Promise((ok) => { const res = { code: 200, status(c) { this.code = c; return this; }, json(d) { ok({ code: this.code, data: d }); } }; routes[key]({ body, query: {}, params: {}, user: adm, can: () => true, scopeFor: () => null }, res, (e) => ok({ code: 500, data: e.message })); });
  return { s, call, read: (k) => JSON.parse(get.get(k).value), dump: () => ["uvix:orders", "uvix:transfers", "uvix:leads"].map((k) => get.get(k).value).join("|") };
}
test("bog'lash: kirimni yozishda xato bo'lsa — to'lov ham yozilmaydi, xabar ham ketmaydi", async () => {
  const t = setup(), before = t.dump();
  t.s.fail = (k) => k === "uvix:transfers";
  assert.equal((await t.call("POST /api/kassa/income/link", { incomeId: "k1", orderId: "o1" })).code, 500);
  assert.equal(t.dump(), before); assert.equal(t.s.diffs, 0);
  t.s.fail = null;
  assert.equal((await t.call("POST /api/kassa/income/link", { incomeId: "k1", orderId: "o1" })).code, 200);
  assert.equal(t.read("uvix:orders")[0].payments.length, 1); assert.ok(t.read("uvix:transfers")[0].linked); assert.equal(t.s.diffs, 1);
});
test("taqsimlash: ikkinchi qismda xato — birinchi to'lov va yangi buyurtma ham qolmaydi", async () => {
  const t = setup(), before = t.dump();
  t.s.fail = (k, v) => k === "uvix:orders" && JSON.parse(v).filter((o) => o.payments.length).length === 2;
  const parts = [{ orderId: "o1", amount: 200000 }, { new: { customer: "Yangi", title: "x", price: 400000 }, amount: 300000 }];
  assert.notEqual((await t.call("POST /api/kassa/income/split", { incomeId: "k1", parts })).code, 200);
  assert.equal(t.dump(), before); assert.equal(t.s.diffs, 0);
  t.s.fail = null;
  assert.equal((await t.call("POST /api/kassa/income/split", { incomeId: "k1", parts })).code, 200);
  assert.equal(t.read("uvix:orders").length, 3);
  // taqsimlashni bekor qilish ham yaxlit
  const mid = t.dump(); t.s.fail = (k) => k === "uvix:transfers";
  assert.equal((await t.call("POST /api/kassa/income/unlink", { incomeId: "k1" })).code, 500); assert.equal(t.dump(), mid);
});
test("kassa yozuvlari: eskirgan nusxa sanashni o'chirmaydi, bog'langan kirimni qaytarmaydi", () => {
  const A = { id: "a", kind: "income", amount: 1 };
  const old = [{ id: "c", kind: "count" }, { ...A, deletedAt: "2026-12-27T10:00:00Z", linked: { orderId: "o1" } }];
  const out = guardTransfers([{ id: "n", kind: "income", amount: 5 }, { ...A, deletedAt: "2026-12-27T11:00:00Z" }], old);
  assert.deepEqual(out.map((x) => x.id), ["n", "c", "a"]); assert.equal(out[2].linked.orderId, "o1");
  // oddiy o'chirish (belgi bilan) ishlaydi; eski nusxa uni tiklab qo'ymaydi
  const del = guardTransfers([{ ...A, deletedAt: "x" }], [A]); assert.equal(del[0].deletedAt, "x");
  assert.equal(guardTransfers([A], del)[0].deletedAt, "x");
});
test("RIP: zaxiradan yo'qlari qaytadi, keyin yuklangani o'chmaydi, bog'lanish tiklanadi", () => {
  const R = breq("./rip-archive.js");
  const mk = () => { const db = new Database(":memory:"); return { db, rip: R.createRipArchive({ db, uploadsDir: "/tmp" }) }; };
  const row = (name) => ({ name, at: "2026-12-20T10:00", w: 100, h: 200 });
  const add = (x, names) => { const i = x.db.prepare("INSERT INTO rip_imports (at, total) VALUES ('t', ?)").run(names.length).lastInsertRowid; for (const n of names) x.db.prepare("INSERT INTO rip_jobs (ukey, skey, name, at, w, h, created_at, import_id) VALUES (?, ?, ?, ?, 100, 200, 'c', ?)").run(R.rowKey(n, row(n).at, 100, 200), R.sizeKey(n, 100, 200), n, row(n).at, i); };
  const a = mk(), b = mk();
  add(a, ["1.prn", "2.prn"]); a.db.prepare("UPDATE rip_jobs SET link = '{\"kind\":\"order\",\"orderId\":\"o1\"}', brak = 1 WHERE name = '1.prn'").run();
  add(b, ["3.prn", "1.prn", "5.prn"]);
  b.db.transaction(() => b.rip.restore(R.readBackup(a.db)))();
  const l = Object.fromEntries(b.rip.list().map((x) => [x.name, x]));
  assert.deepEqual(Object.keys(l).sort(), ["1.prn", "2.prn", "3.prn", "5.prn"]);
  assert.equal(l["1.prn"].link.orderId, "o1"); assert.equal(l["1.prn"].brak, true);
  const e = new Database(":memory:"); assert.equal(R.readBackup(e), null);
});
