// «Karta rasxodlari»: Payme Excel, kartalar alohida, sverka; Pulga faqat tugma bilan o'tadi va ikki marta sanalmaydi
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { GROUPS, catOfKind, groupOut, isApart, kindOf, parseGrid, typeOf } from "../../frontend/src/lib/payme.js";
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

const TX = (t) => (t.read("uvix:transactions") || []).filter((x) => !x.deletedAt), CATS = { Kraska: ["UV kraska"], Material: ["MDF"], Xodimlar: ["Oylik"], Logistika: ["Taxi"], Boshqa: [] };
const grp = (d) => groupOut(d.rows.map((r) => ({ ...r, kd: r.in ? "kirim" : typeOf(r, d.rules) })), { map: d.map, categories: CATS });
test("Pulga rasxod: izoh va kategoriya bilan, bir marta; qayta yuklash va qayta bosish ikkinchisini yozmaydi; qaytarish", async () => {
  const t = setup(); t.put("uvix:cardTx", { items: [T("1", "2026-12-20T10:16", 50000), T("2", "2026-12-21T09:00", 70000), T("3", "2026-12-22T09:00", 90000), { ...T("4", "2026-12-23T09:00", 11000), personal: true }, { ...T("5", "2026-12-24T09:00", 12000), txId: "old", txIds: ["old"] }, { ...T("6", "2026-12-24T12:00", 13000), txId: "x1", txIds: ["x1"] }], cards: {} });
  t.put("uvix:transactions", [{ id: "old", type: "chiqim", date: "2026-12-24", amount: 12000, category: "Boshqa", note: "qo'lda" }, { id: "x1", type: "chiqim", date: "2026-12-24", amount: 13000, deletedAt: "z" }]);
  const file = [L("20-12-2026", "10:15", 50000, { c: "kraska qora" }), L("21-12-2026", "09:00", 70000, { k: "Наличные" }), L("22-12-2026", "09:00", 90000, { k: "Магазин" }), L("23-12-2026", "09:00", 11000), L("24-12-2026", "09:00", 12000), L("24-12-2026", "12:00", 13000), L("25-12-2026", "09:00", 5000, { c: "taksi" }), L("25-12-2026", "10:00", 777, { in: 1 })];
  const a = (await imp(t, "8313", ...file)).data, g = grp(a), ids = (k) => g[k].map((r) => r.s);
  assert.deepEqual([ids("go"), ids("type"), ids("apart"), ids("busy"), ids("had"), ids("miss")], [[50000], [90000], [70000], [11000, 13000], [12000], [5000]]);
  assert.equal(GROUPS.flatMap((k) => g[k]).reduce((x, r) => x + r.s, 0), a.rows.filter((r) => !r.in).reduce((x, r) => x + r.s, 0));
  assert.deepEqual(g.go[0].cat, { category: "Kraska", subcategory: "UV kraska" }); assert.equal(catOfKind("oylik", { oylik: { category: "", subcategory: "" } }, CATS), null);
  const items = a.rows.map((r) => ({ id: r.id, category: "Kraska", subcategory: "UV kraska" })), before = t.read("uvix:transactions").length;
  const r = (await t.call("POST /api/payme/to-expense", { items, line: "UVIXPRINT" })).data; assert.deepEqual([r.added, r.sum], [2, 140000]);
  const made = TX(t).find((x) => x.amount === 50000); assert.deepEqual([made.date, made.category, made.subcategory, made.paymentType, made.line, made.paidFrom, made.note], ["2026-12-20", "Kraska", "UV kraska", "karta", "UVIXPRINT", "UVIXPRINT", "kraska qora · Do'kon · karta ••8313"]);
  assert.equal(t.read("uvix:transactions").length, before + 2); assert.equal(TX(t).find((x) => x.id === "old").note, "qo'lda");
  assert.equal((await t.call("POST /api/payme/to-expense", { items })).code, 409); await imp(t, "8313", ...file); assert.equal((await t.call("POST /api/payme/to-expense", { items })).code, 409); assert.equal(TX(t).length, 3);
  // karta yozuvidagi bog'lanish yo'qolsa ham — shu to'lovdan yozilgan rasxod bor, ikkinchisi yozilmaydi
  const c = t.read("uvix:cardTx"); t.put("uvix:cardTx", { ...c, items: c.items.map((x) => (x.id === "1" ? { ...x, txId: null, txIds: null } : x)) }); assert.equal((await t.call("POST /api/payme/to-expense", { items })).code, 409); t.put("uvix:cardTx", c);
  const u = (await t.call("POST /api/payme/from-expense", { ids: r.ids })).data; assert.equal(u.removed, 2); assert.deepEqual(TX(t).map((x) => x.id), ["old"]); assert.deepEqual(grp(u).go.map((x) => x.s), [50000]);
  assert.equal((await t.call("POST /api/payme/to-expense", { items }, "m")).code, 403);
});
test("Pulda o'xshash rasxod bo'lsa so'raydi; «O'sha rasxod» bog'laydi; farqli summa tasdiqdan keyin Puldagi summa bilan; kategoriya saqlanadi", async () => {
  const t = setup(); t.put("uvix:cardTx", { items: [T("1", "2026-12-20T10:16", 50000), T("2", "2026-12-20T12:00", 50000), T("3", "2026-12-21T12:03", 102000)], cards: {} });
  t.put("uvix:transactions", [{ id: "h", type: "chiqim", date: "2026-12-21", amount: 50000, category: "Material", note: "MDF", paymentType: "naqd" }]);
  let d = (await imp(t, "8313", L("20-12-2026", "10:15", 50000), L("20-12-2026", "12:00", 50000), L("21-12-2026", "12:00", 100000))).data; let g = grp(d);
  assert.deepEqual([g.sim.length, g.type.length, g.diff.length], [1, 1, 1]); const id = g.sim[0].id, other = g.type[0].id, df = g.diff[0].id, w = (i, x) => ({ id: i, category: "Boshqa", ...x });
  const r = (await t.call("POST /api/payme/to-expense", { items: [w(id), w(other), w(df)] })).data; assert.deepEqual([r.added, r.left, r.ids], [1, 2, [other]]);
  d = (await t.call("PUT /api/payme/link-expense", { id, txId: "h" })).data; assert.equal(grp(d).sent.length, 2); assert.equal(TX(t).length, 2); assert.equal((await t.call("PUT /api/payme/link-expense", { id, txId: "h" })).code, 409);
  assert.equal((await t.call("POST /api/payme/to-expense", { items: [w(id, { free: true })] })).code, 409);
  d = (await t.call("PUT /api/payme/link-expense", { id, txId: null })).data; assert.equal(grp(d).sim.length, 1); assert.equal(TX(t).length, 2);
  assert.equal((await t.call("POST /api/payme/to-expense", { items: [w(id, { free: true })] })).data.added, 1);
  await t.call("PUT /api/payme/agree", { id: df }); await t.call("POST /api/payme/to-expense", { items: [w(df)] }); assert.ok(TX(t).some((x) => x.amount === 102000 && x.paymeId === df));
  await t.call("PUT /api/payme/cat", { kind: "dokon", category: "Material", subcategory: "MDF" }); await t.call("PUT /api/payme/cat", { id, category: "Boshqa" }); d = (await t.call("GET /api/payme", {})).data;
  assert.deepEqual([d.map.dokon, d.rows.find((x) => x.id === id).cat], [{ category: "Material", subcategory: "MDF" }, { category: "Boshqa", subcategory: "" }]);
  assert.equal((await t.call("PUT /api/payme/cat", { kind: "zz", category: "A" })).code, 400);
});
test("menejer ko'rsa ham rasxod holati ko'rinmaydi", async () => {
  const t = setup(); t.put("uvix:cardTx", { items: [T("1", "2026-12-20T10:16", 50000)], cards: {} }); await imp(t, "8313", L("20-12-2026", "10:15", 50000)); await t.call("PUT /api/payme/who", { who: "managers" });
  assert.equal((await t.call("GET /api/payme", {}, "m")).data.rows[0].exp, undefined);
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
test("Pulga rasxod: qarz va boshqa yo'nalish puli o'tmaydi, yozilgan izoh rasxodga ham boradi", async () => {
  const t = setup(); t.put("uvix:cardTx", { items: [T("1", "2026-12-20T10:16", 50000), T("2", "2026-12-21T09:00", 70000), T("3", "2026-12-22T09:00", 90000)], cards: {} });
  const a = (await imp(t, "8313", L("20-12-2026", "10:15", 50000), L("21-12-2026", "09:00", 70000), L("22-12-2026", "09:00", 90000, { c: "Ali qarz" }))).data.rows, id = (s) => a.find((r) => r.s === s).id;
  await t.call("PUT /api/payme/kind", { ids: [id(50000)], kind: "rahbar", note: "Aka aytdi" }); const d = (await t.call("PUT /api/payme/kind", { ids: [id(70000)], kind: "yon", note: "Birovniki" })).data, g = grp(d);
  assert.deepEqual([g.type.map((r) => r.s), g.apart.map((r) => r.s).sort()], [[50000], [70000, 90000]]);
  const r = (await t.call("POST /api/payme/to-expense", { items: a.map((x) => ({ id: x.id, category: "Boshqa" })) })).data; assert.deepEqual([r.added, r.sum], [1, 50000]); assert.match(TX(t)[0].note, /^Aka aytdi · /);
});
