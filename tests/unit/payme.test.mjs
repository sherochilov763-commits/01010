// «Karta rasxodlari»: Payme Excel, kartalar alohida, sverka; Pulga faqat tugma bilan o'tadi va ikki marta sanalmaydi
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { isApart, kindOf, parseGrid, typeOf } from "../../frontend/src/lib/payme.js";
const breq = createRequire(new URL("../../backend/package.json", import.meta.url));
const { createAtomic } = breq("./atomic.js"), Database = breq("better-sqlite3");
const H = ["Дата платежа", "Время платежа", "Тип операции", "Имя поставщика", "Сумма платежа", "Состояние чека", "Комментарий к платежу", "Категория", "Номер карты"];
const G = (...r) => parseGrid([["Ko'chirma"], H, ...r]);
const L = (d, t, s, x = {}) => [d, t, x.in ? "Поступление" : "Списание", x.n || "Do'kon", s, x.st || "Оплачен", x.c || "", x.k || "", x.card || ""];

test("Excel: bekor bo'lgani kirmaydi, bir xil ikki to'lov ikkalasi qoladi, begona fayl rad etiladi", () => {
  const r = G(L("20-12-2026", "10:15:00", 50000), L("20-12-2026", "10:15:00", 50000), L("21.12.2026", "11:00", "1 200,50", { card: "860012******6305" }), L("21-12-2026", "12:00", 9, { st: "Отменен" }));
  assert.equal(r.rows.length, 3); assert.equal(new Set(r.rows.map((x) => x.id)).size, 3); assert.equal(r.rows[2].s, 1200.5); assert.equal(r.rows[2].card, "6305"); assert.equal(r.skipped.length, 1);
  assert.equal(G([46377, 0.5, "Списание", "A", 5, "Оплачен"]).rows[0].d + G([46377, 0.5, "Списание", "A", 5, "Оплачен"]).rows[0].t, "2026-12-2112:00");
  assert.throws(() => parseGrid([["a"], ["b"]]), /o'xshamaydi/); assert.throws(() => G(["xx", "10:00", "Списание", "A", 5, "Оплачен"]), /hech narsa/);
  assert.deepEqual([kindOf({ c: "Kraska oq" }), kindOf({ k: "Конвертация" }), kindOf({ k: "Магазин" })], ["kraska", "konv", "dokon"]);
});

function setup() {
  const db = new Database(":memory:"); db.exec("CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)");
  const get = db.prepare("SELECT value FROM kv WHERE key = ?"), up = db.prepare("INSERT INTO kv VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"), routes = {};
  const reg = (m) => (p, ...h) => { routes[`${m} ${p}`] = h.filter((f) => f !== pass); }, pass = (a, b, n) => n?.();
  const app = { get: reg("GET"), put: reg("PUT"), post: reg("POST"), patch: reg("PATCH"), delete: reg("DELETE") }, staff = [{ id: "a", name: "Ega", role: "admin" }, { id: "b", name: "Ikki", role: "admin" }, { id: "m", name: "Men", role: "manager" }];
  const deps = { atomic: createAtomic(db), getStmt: { get: (k) => get.get(k) }, upsertStmt: { run: (k, v) => up.run(k, v) }, requireAuth: pass, requireAdmin: (q, r, n) => (q.user.role === "admin" ? n() : r.status(403).json({})), readEmployees: () => staff };
  breq("./payme.js")(app, deps); let onMsg; const bot = { isConnected: () => true, fetchBotChat: async () => null, connectFromSettings: async (a, b, o) => { onMsg = o.onBotMessage; return { ok: true }; }, getStatus: () => ({}) };
  const feed = breq("./card-feed.js")(app, { ...deps, deleteKey: () => {}, bots: [], cardBot: bot, cardLogin: null, readCreds: () => ({ apiId: 1, apiHash: "x" }) });
  const call = (key, body, who = "a") => new Promise((ok) => { const res = { c: 200, status(c) { this.c = c; return this; }, json(d) { ok({ code: this.c, data: d }); } }, q = { body, query: {}, params: {}, user: staff.find((x) => x.id === who) }, h = routes[key]; let i = 0; const n = () => h[i++](q, res, n); n(); });
  const put = (k, v) => up.run(k, JSON.stringify(v)), read = (k) => JSON.parse(get.get(k)?.value || "null");
  return { call, put, read, feed, msg: (m) => onMsg(m) };
}
const T = (id, at, amount, dir = "out", card = "8313") => ({ id, at: new Date(`${at}:00+05:00`).toISOString(), amount, dir, card, currency: "UZS", merchant: "PAYME", tgId: 1, sig: id });
const imp = (t, card, ...r) => t.call("POST /api/payme/import", { card, ...G(...r) });
const st = (d) => d.rows.map((r) => `${r.card}:${r.s}:${r.st}`);

test("kartalar alohida: sverka faqat o'z kartasi ichida; qamralmagan kun farq bermaydi", async () => {
  const t = setup(); t.put("uvix:cardTx", { items: [T("1", "2026-12-20T10:16", 50000), T("2", "2026-12-21T09:00", 70000, "out", "6305"), T("3", "2026-12-20T13:00", 999), T("4", "2026-12-28T13:00", 888), T("5", "2026-12-21T12:03", 102000)], cards: {} });
  const a = (await imp(t, "8313", L("20-12-2026", "10:15", 50000), L("21-12-2026", "09:00", 70000), L("21-12-2026", "12:00", 100000))).data;
  assert.deepEqual(st(a), ["8313:50000:ok", "8313:70000:miss", "8313:100000:diff"]); assert.deepEqual(a.only.map((x) => x.id), ["3"]);
  assert.deepEqual(a.cards.map((c) => [c.card, c.n, c.miss]), [["8313", 3, 1], ["6305", 0, 0]]);
  assert.equal(JSON.stringify(t.read("uvix:cardTx").items.length), "5"); // import Pulga tegmaydi
  const b = (await imp(t, "6305", L("21-12-2026", "09:00", 70000))).data; assert.equal(b.fresh, 1); assert.ok(st(b).includes("6305:70000:ok"));
  const again = (await imp(t, "6305", L("21-12-2026", "09:00", 70000))).data; assert.deepEqual([again.fresh, again.same], [0, 1]);
  const d = a.rows.find((r) => r.st === "diff"); const g = (await t.call("PUT /api/payme/agree", { id: d.id })).data; assert.ok(st(g).includes("8313:100000:ok"));
  assert.equal((await imp(t, "1111", L("21-12-2026", "09:00", 1))).code, 400);
});
test("Pulga faqat tugma bilan; keyin kelgan xabar ikkinchi marta sanalmaydi; ishlatilgani qaytmaydi", async () => {
  const t = setup(); t.put("uvix:cardTx", { items: [], cards: {} }); await t.feed.connectCard?.();
  const a = (await imp(t, "8313", L("20-12-2026", "10:15", 50000), L("20-12-2026", "15:00", 30000, { in: 1 }))).data, id = a.rows[0].id;
  const r = await t.call("POST /api/payme/to-pul", { ids: a.rows.map((x) => x.id) }); assert.equal(r.data.added, 2); assert.equal((await t.call("POST /api/payme/to-pul", { ids: [id] })).code, 409);
  let it = t.read("uvix:cardTx").items; assert.deepEqual(it.map((x) => [x.dir, x.amount, x.card, x.source]), [["in", 30000, "8313", "payme"], ["out", 50000, "8313", "payme"]]);
  assert.equal((await t.call("POST /api/payme/import/undo", {})).code, 409);
  assert.equal((await t.call("POST /api/payme/from-pul", { id: a.rows[1].id })).code, 200);
  t.put("uvix:cardTx", { ...t.read("uvix:cardTx"), items: t.read("uvix:cardTx").items.map((x) => ({ ...x, txId: "e1" })) }); assert.equal((await t.call("POST /api/payme/from-pul", { id })).code, 409);
  t.put("uvix:cardTgSession", { session: "s" }); await t.feed.connectCard();
  t.msg({ username: "CardXabarBot", name: "CardXabar", chatId: "9", tgId: 77, date: "2026-12-20T05:16:00.000Z", text: "🔴 Platezh\n➖ 50 000.00 UZS\n💳 ***8313\n📍 PAYME\n🕓 20.12.26 10:16\n💵 1 000.00 UZS" });
  it = t.read("uvix:cardTx").items; assert.equal(it.length, 1); assert.deepEqual([it[0].tgId, it[0].balance, it[0].txId], [77, 1000, "e1"]);
});
test("kim ko'radi: birinchi yuklagan egasi; yuklashni qaytarish; oradagi kunlar", async () => {
  const t = setup(), see = async (w) => (await t.call("GET /api/payme/access", {}, w)).data.see;
  assert.deepEqual([await see("a"), await see("m")], [true, false]); await imp(t, "8313", L("01-12-2026", "10:00", 1), L("05-12-2026", "10:00", 2));
  assert.deepEqual([await see("a"), await see("b")], [true, false]); assert.equal((await t.call("GET /api/payme", {}, "b")).code, 403);
  await t.call("PUT /api/payme/who", { who: "managers" }); assert.deepEqual([await see("b"), await see("m")], [true, true]); assert.equal((await t.call("POST /api/payme/to-pul", { ids: ["x"] }, "m")).code, 403);
  const b = (await imp(t, "8313", L("10-12-2026", "10:00", 3))).data; assert.deepEqual(b.cards[0].spans, [["2026-12-01", "2026-12-05"], ["2026-12-10", "2026-12-10"]]);
  const u = (await t.call("POST /api/payme/import/undo", {})).data; assert.deepEqual([u.removed, u.rows.length, u.cards[0].spans.length], [1, 2, 1]);
});

test("tur: bir nechta to'lov birdan; odam uchun eslab qolinadi, lekin izohi aniq, qarz va umumiy nomga tegmaydi", async () => {
  const t = setup(), a = (await imp(t, "8313", L("20-12-2026", "10:15", 1, { n: "Ali" }), L("21-12-2026", "10:15", 2, { n: "Ali" }), L("21-12-2026", "11:15", 3, { n: "Vali" }), L("21-12-2026", "12:15", 4, { n: "Ali", in: 1 }))).data.rows, k = (b, w) => t.call("PUT /api/payme/kind", b, w);
  const r = (await k({ ids: [a[0].id, a[1].id], kind: "oylik", who: "Ali" })).data; assert.equal(r.marked, 2); assert.deepEqual(r.rules, { Ali: "oylik" }); assert.deepEqual(r.rows.map((x) => x.kind), ["oylik", "oylik", null, null]);
  assert.equal((await k({ ids: [a[2].id], kind: "oylik", who: "Ali" })).code, 400); assert.equal((await k({ ids: [a[3].id], kind: "oylik" })).code, 400); assert.equal((await k({ ids: ["yoq", a[2].id], kind: "oylik" })).code, 400); assert.equal((await k({ ids: [a[2].id], kind: "xx" })).code, 400); assert.equal((await k({ ids: [a[2].id], kind: "oylik" }, "m")).code, 403);
  const ru = { Ali: "oylik", "Перевод на карту": "taksi" }; assert.deepEqual([{ n: "Ali" }, { n: "Ali", c: "Kraska" }, { n: "Ali", c: "Ali qarz" }, { n: "Ali", kind: "ai" }, { n: "Перевод на карту" }, { n: "constructor" }].map((x) => typeOf(x, ru)), ["oylik", "kraska", "qarz", "ai", "boshqa", "boshqa"]);
  assert.deepEqual((await k({ ids: [a[0].id], kind: "boshqa", who: "Ali" })).data.rules, {});
});
test("rahbar, boshqa yo'nalish, qarz — faqat izoh bilan va bittalab; bank yechgani izohsiz ham bo'ladi", async () => {
  const t = setup(), a = (await imp(t, "8313", L("20-12-2026", "10:15", 1, { n: "Ali" }), L("21-12-2026", "10:15", 2, { n: "UB AVTOSPISANIE APT", k: "Кредит" }))).data.rows, k = (b) => t.call("PUT /api/payme/kind", b), id = a[0].id;
  for (const kind of ["rahbar", "yon", "qarz"]) { assert.equal((await k({ ids: [id], kind })).code, 400); assert.equal((await k({ ids: [id], kind, note: "  " })).code, 400); assert.equal((await k({ ids: [id], kind, note: "Aka", who: "Ali" })).code, 400); }
  assert.deepEqual((({ kind, note }) => [kind, note])((await k({ ids: [id], kind: "yon", note: " Aka puli " })).data.rows[0]), ["yon", "Aka puli"]);
  assert.equal((await k({ ids: [id], kind: "oylik" })).data.rows[0].note, ""); assert.equal((await k({ ids: [a[1].id], kind: "bank" })).code, 200);
  assert.equal(typeOf(a[1]), "bank"); assert.deepEqual(["yon", "qarz", "rahbar", "bank"].map(isApart), [true, true, false, false]);
});
