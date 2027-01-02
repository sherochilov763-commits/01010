// «Karta rasxodlari»: Payme Excel yuklash, Pul bilan sverka, kim ko'radi; eski karta xabarlarini o'qish
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const breq = createRequire(path.resolve(here, "../../backend/package.json"));
const CE = breq("./card-expenses.js"), CF = breq("./card-feed.js"), { plain } = breq("./atomic.js");

const ADM = { id: "a1", name: "Sherzod", role: "admin" }, ADM2 = { id: "a2", name: "Ikkinchi", role: "admin" }, MGR = { id: "m1", name: "Menejer", role: "manager" }, OP = { id: "o1", name: "Op", role: "operator" };
function make(store = {}) {
  const routes = {}, reg = (m) => (p, ...h) => { routes[`${m} ${p}`] = h[h.length - 1]; };
  const app = { get: reg("GET"), post: reg("POST"), put: reg("PUT"), patch: reg("PATCH"), delete: reg("DELETE") };
  const getStmt = { get: (k) => (k in store ? { value: store[k] } : undefined) }, upsertStmt = { run: (k, v) => { store[k] = v; } };
  const pass = (q, r, n) => n && n();
  CE(app, { atomic: plain, getStmt, upsertStmt, requireAuth: pass });
  const call = (r, body = {}, user = ADM, extra = {}) => new Promise((ok) => { const res = { code: 200, status(c) { this.code = c; return this; }, json(d) { ok({ code: this.code, ...d }); } }; routes[r]({ body, user, params: {}, ...extra }, res); });
  return { store, call, app, getStmt, upsertStmt, pass, cards: () => JSON.parse(store["uvix:cardTx"] || "{}").items || [] };
}
const R = (d, t, s, n, x = {}) => ({ d, t, s, n, c: "", k: "", card: "4321", ...x });
const C = (id, d, t, amount, x = {}) => ({ id, line: "CARD", tgId: 1, dir: "out", amount, currency: "UZS", card: "4321", merchant: "PAYME", at: new Date(`${d}T${t}:00+05:00`).toISOString(), balance: 1, sig: id, ...x });
const IMP = "POST /api/card-exp/import", GET = "GET /api/card-exp";

test("yuklash: yangi va takror sanaladi, buzuq qator bo'lsa hech narsa yozilmaydi", async () => {
  const s = make();
  const rows = [R("2026-12-03", "11:10:05", 1480000, "Ombor"), R("2026-12-03", "11:10:05", 1480000, "Ombor"), R("2026-12-04", "09:45:00", 6400000, "Mijoz", { in: 1 })];
  const a = await s.call(IMP, { rows });
  assert.equal(a.fresh, 3); assert.equal(a.same, 0); assert.equal(a.month, "2026-12"); // bir xil ikki to'lov — ikkalasi ham bor
  const b = await s.call(IMP, { rows: [...rows, R("2026-12-05", "10:00", 5000, "X")] });
  assert.equal(b.fresh, 1); assert.equal(b.same, 3);
  const before = s.store["uvix:cardExp"];
  for (const bad of [R("2026-02-30", "10:00", 1, "x"), R("2026-12-01", "25:00", 1, "x"), R("2026-12-01", "10:00", -5, "x"), null]) assert.equal((await s.call(IMP, { rows: [R("2026-12-09", "10:00", 1, "y"), bad] })).code, 400);
  assert.equal(s.store["uvix:cardExp"], before);
  assert.equal(s.store["uvix:cardTx"], undefined); // Pulga o'zi hech narsa yozmaydi
  assert.equal(s.store["uvix:transactions"], undefined);
});

test("kim ko'radi: egasi — birinchi yuklagan rahbar; boshqalarga, rahbarga ham, yopiq", async () => {
  const s = make(), A = "GET /api/card-exp/access";
  assert.equal((await s.call(A, {}, ADM)).allowed, true);
  for (const u of [MGR, OP]) { assert.equal((await s.call(A, {}, u)).allowed, false); assert.equal((await s.call(IMP, { rows: [R("2026-12-01", "10:00", 5, "x")] }, u)).code, 403); }
  await s.call(IMP, { rows: [R("2026-12-01", "10:00", 5000, "x")] });
  for (const u of [ADM2, MGR, OP]) { assert.deepEqual(await s.call(A, {}, u), { code: 200, allowed: false }); assert.equal((await s.call(GET, {}, u)).code, 403); }
  assert.equal((await s.call("PUT /api/card-exp/access", { mode: "admins" }, ADM2)).code, 403);
  await s.call("PUT /api/card-exp/access", { mode: "admins" });
  assert.equal((await s.call(GET, {}, ADM2)).rows.length, 1); assert.equal((await s.call(GET, {}, MGR)).code, 403);
  assert.equal((await s.call("PUT /api/card-exp/access", { mode: "me" }, ADM2)).code, 403); // faqat egasi
  await s.call("PUT /api/card-exp/access", { mode: "managers" });
  s.store["uvix:cardTx"] = JSON.stringify({ items: [C("z", "2026-12-01", "15:00", 777)] });
  const m = await s.call(GET, {}, MGR);
  assert.equal(m.sverka, false); assert.deepEqual(m.pul, []); assert.equal(m.rows[0].st, undefined); // karta xabarlari menejerga chiqmaydi
  assert.equal((await s.call("POST /api/card-exp/add", { ids: [m.rows[0].id] }, MGR)).code, 403);
  assert.equal((await s.call(GET, {}, MGR, { viewAs: { by: "a2" } })).code, 403);
});

test("sverka: mos, kelmagan, tekshirish kerak, faqat Pulda; har yozuv bir marta", async () => {
  const s = make({ "uvix:cardTx": JSON.stringify({ items: [
    C("m1", "2026-12-03", "11:11", 1480000), C("m2", "2026-12-17", "11:26", 2424000), C("m3", "2026-12-08", "20:00", 50000), C("m4", "2026-12-12", "13:42", 85000),
    C("m5", "2026-12-12", "13:42", 85000, { card: "9999" }), C("m6", "2026-12-31", "10:00", 10), C("m7", "2026-12-05", "12:00", 30000, { dir: "in" }), C("m8", "2026-12-10", "10:01", 7000),
  ] }) });
  const g = await s.call(IMP, { rows: [
    R("2026-12-03", "11:10:20", 1480000, "a"), R("2026-12-17", "11:25:00", 2400000, "b"), R("2026-12-08", "10:00:00", 50000, "c"), R("2026-12-05", "12:00:00", 30000, "d"), R("2026-12-10", "10:00:00", 7000, "e1"), R("2026-12-10", "10:02:30", 7000, "e2"), R("2026-12-20", "10:00:00", 1, "f"),
  ] });
  const st = Object.fromEntries(g.rows.map((r) => [r.n, r.st]));
  assert.deepEqual(st, { a: "ok", b: "diff", c: "diff", d: "miss", e1: "ok", e2: "miss", f: "miss" });
  assert.deepEqual(g.pul.map((x) => x.id).sort(), ["m4", "m7"]); // boshqa karta (m5) va Excel qamramagan kun (m6) chiqmaydi
  const b = g.rows.find((r) => r.n === "b");
  assert.equal((await s.call("PUT /api/card-exp/agree", { id: b.id, cardId: "m4" })).code, 409);
  const h = await s.call("PUT /api/card-exp/agree", { id: b.id, cardId: "m2" });
  assert.equal(h.rows.find((r) => r.n === "b").st, "ok");
  assert.equal((await s.call("PUT /api/card-exp/agree", { id: b.id, cardId: null })).rows.find((r) => r.n === "b").st, "diff");
});

test("Pulga qo'shish: rasxod yaratmaydi, takror qo'shilmaydi, bog'langani qaytarilmaydi", async () => {
  const s = make({ "uvix:cardTx": JSON.stringify({ items: [], rules: [{ id: "r", match: "ombor", act: "expense", category: "Material" }] }) });
  const g = await s.call(IMP, { rows: [R("2026-12-03", "11:10:20", 1480000, "Ombor"), R("2026-12-04", "09:00", 500, "Mijoz", { in: 1 })] });
  const [inn, out] = [g.rows.find((r) => r.in), g.rows.find((r) => !r.in)];
  const a = await s.call("POST /api/card-exp/add", { ids: [out.id, inn.id] });
  assert.equal(a.added, 2); assert.ok(a.rows.every((r) => r.st === "add"));
  assert.equal(s.store["uvix:transactions"], undefined);
  const it = s.cards().find((x) => x.dir === "out");
  assert.equal(it.source, "payme-excel"); assert.equal(it.at, "2026-12-03T06:10:20.000Z"); assert.equal(it.card, "4321");
  assert.ok(JSON.parse(s.store["uvix:cardTx"]).rules.length); // qoidalar saqlanib qoladi
  assert.equal((await s.call("POST /api/card-exp/add", { ids: [out.id] })).code, 409);
  s.store["uvix:orders"] = JSON.stringify([{ id: "o", payments: [{ id: "p", fact: { by: "card", ref: `PAYME:${inn.id}` } }] }]);
  assert.equal((await s.call("POST /api/card-exp/undo", { id: inn.id })).code, 409);
  assert.equal((await s.call("POST /api/card-exp/undo", { id: out.id })).rows.find((r) => r.id === out.id).st, "miss");
  assert.equal(s.cards().length, 1);
});

// --- karta xabarlari bilan birga ---
const MSG = (o, sum, when, bal) => `${o === "in" ? "🟢 Popolnenie\n➕" : "🔴 Platezh\n➖"} ${sum} UZS\n💳 ***4321\n📍 OMBOR, UZ\n🕓 ${when}\n💵 ${bal} UZS`;
const msg = (tgId, text, date = "2026-12-03T06:11:00.000Z") => ({ chatId: "9", tgId, text, date, username: "CardXabarBot", name: "CardXabar" });
const feed = (s, bots) => CF(s.app, { getStmt: s.getStmt, upsertStmt: s.upsertStmt, requireAuth: s.pass, requireAdmin: s.pass, bots });

test("Excel'dan qo'shilgan to'lovning xabari kechikib kelsa — ikki marta sanalmaydi", async () => {
  const s = make(), api = feed(s, []);
  const g = await s.call(IMP, { rows: [R("2026-12-03", "11:10:20", 1480000, "Ombor")] });
  await s.call("POST /api/card-exp/add", { ids: [g.rows[0].id] });
  const on = api.onBotMessage("CARD");
  on(msg(1, MSG("out", "1 480 000.00", "03.12.26 11:10", "20 000.00"))); on(msg(1, MSG("out", "1 480 000.00", "03.12.26 11:10", "20 000.00")));
  assert.equal(s.cards().length, 1); assert.equal(s.cards()[0].balance, 20000);
  assert.equal((await s.call(GET)).rows[0].st, "ok");
  assert.equal((await s.call("POST /api/card-exp/undo", { id: g.rows[0].id })).code, 409);
  on(msg(2, MSG("out", "1 480 000.00", "03.12.26 15:40", "10 000.00"))); // boshqa to'lov — alohida yozuv
  assert.equal(s.cards().length, 2);
});

test("eski xabarlar: bir marta o'qiladi, avto-qoida rasxod yozmaydi, navbatga tushmaydi", async () => {
  const s = make({ "uvix:cardTx": JSON.stringify({ items: [], rules: [{ id: "r", match: "ombor", act: "expense", category: "Material" }] }) });
  let calls = 0;
  const last = [msg(50, MSG("out", "500.00", "30.12.26 10:00", "1.00"), "2026-12-30T05:00:00.000Z")];
  const old = [...last, msg(3, MSG("out", "300.00", "01.06.26 10:00", "3.00")), msg(2, "Noma'lum 200.00 UZS"), msg(1, "Salom")];
  const bot = { isConnected: () => true, fetchBotChat: async () => ({ chatId: "9", name: "CardXabar", messages: last }), fetchBotHistory: async () => { calls++; return { chatId: "9", messages: old, end: true }; } };
  const api = feed(s, [{ line: "CARD", bot }]);
  await api.sync("CARD"); await api.sync("CARD");
  assert.equal(calls, 1);
  const it = s.cards();
  assert.equal(it.length, 2);
  assert.equal(JSON.parse(s.store["uvix:transactions"]).length, 1); // faqat yangi xabar (avvalgidek), eskisi emas
  const o = it.find((x) => x.amount === 300);
  assert.equal(o.old, true); assert.equal(o.seen, true); assert.equal(o.txId, undefined);
  const h = JSON.parse(s.store["uvix:cardTx"]).meta.CARD.history;
  assert.equal(h.added, 1); assert.equal(h.unread, 1); assert.equal(h.full, true); assert.equal(h.oldest, "2026-06-01T05:00:00.000Z");
});

test("tarix joyga sig'masa — yangilari qoladi, mavjud yozuvlar surilib ketmaydi", async () => {
  const have = Array.from({ length: 4450 }, (_, i) => C(`h${i}`, "2026-12-01", "10:00", i + 1, { at: new Date(Date.UTC(2026, 10, 1) + i * 60000).toISOString() }));
  const s = make({ "uvix:cardTx": JSON.stringify({ items: have }) });
  const messages = Array.from({ length: 300 }, (_, i) => msg(1000 + i, MSG("out", `${i + 1}.00`, `${String(1 + (i % 28)).padStart(2, "0")}.0${1 + Math.floor(i / 28) % 9}.25 10:00`, `${i}.00`)));
  const api = feed(s, [{ line: "CARD", bot: { isConnected: () => true, fetchBotHistory: async () => ({ chatId: "9", messages, end: true }) } }]);
  const h = await api.history("CARD");
  assert.equal(h.added, 50); assert.equal(h.full, false);
  const ids = new Set(s.cards().map((x) => x.id));
  assert.equal(ids.size, 4500); assert.ok(have.every((x) => ids.has(x.id)));
});

test("ikki akkaunt birga yangilansa yoki shu payt xabar kelsa — hech biri yo'qolmaydi", async () => {
  const s = make(), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const bot = (id, ms) => ({ isConnected: () => true, fetchBotChat: async () => { await wait(ms); return { chatId: id, name: "CardXabar", messages: [msg(1, MSG("out", `${ms}.00`, "30.12.26 10:00", `${ms}.00`))] }; } });
  const api = feed(s, [{ line: "A", bot: bot("1", 10) }, { line: "B", bot: bot("2", 30) }]);
  const all = api.syncAll();
  await wait(20); api.onBotMessage("A")(msg(9, MSG("out", "777.00", "30.12.26 11:00", "5.00")));
  await all;
  assert.deepEqual(s.cards().map((x) => x.amount).sort((a, b) => a - b), [10, 30, 777]);
});
