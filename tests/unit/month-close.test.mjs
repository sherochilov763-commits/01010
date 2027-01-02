// Oyni yopish (month-close.js, cash-calc.js, lib/kassa.js): oy o'z puli bilan yopiladi, keyingi oy noldan; qayta ochilsa — aynan avvalgisi.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const breq = createRequire(path.resolve(here, "../../backend/package.json"));
const calc = breq("./cash-calc.js");
const mc = breq("./month-close.js");
const registerCashBot = breq("./cash-bot.js");
const registerQuotes = breq("./quotes.js");
const { guardTransfers } = breq("./transfers-guard.js");
const { guardOrders } = breq("./money-guard.js");
const { buildBrief } = breq("./daily-brief.js");
const front = await import(pathToFileURL(path.resolve(here, "../../frontend/src/lib/kassa.js")));

const fact = { by: "cash" };
const pay = (id, date, amount, x = {}) => ({ id, date, amount, paymentType: "naqd", fact, createdAt: `${date}T08:00:00Z`, ...x });
const ORDERS = () => [
  { id: "o1", orderNumber: "UV-1", customer: "Ali", subcategory: "UVIXPRINT", agreementUzs: 9e6, payments: [pay("p1", "2026-12-20", 5_000_000), pay("p2", "2027-01-02", 900_000), pay("p3", "2026-12-28", 700_000, { fact: undefined })] },
  { id: "o2", orderNumber: "ON-1", customer: "Vali", subcategory: "UVONYX", agreementUzs: 9e6, payments: [pay("p4", "2026-12-22", 1_400_000), pay("p5", "2026-12-23", 1_000_000, { paymentType: "karta" }), pay("p6", "2026-12-24", 1_200_000, { cur: "usd", usd: 100 })] },
];
const TXS = () => [
  { id: "t1", type: "chiqim", date: "2026-12-25", amount: 650_000, paymentType: "naqd", line: "UVIXPRINT", createdAt: "2026-12-25T08:00:00Z" },
  { id: "t2", type: "chiqim", date: "2027-01-02", amount: 250_000, paymentType: "naqd", line: "UVIXPRINT", createdAt: "2027-01-02T08:00:00Z" },
];
const open = (id, date, amount, x = {}) => ({ id, kind: "opening", date, to: { line: "UVIXPRINT", type: "naqd" }, amount, createdAt: `${date}T05:00:00Z`, ...x });
const TRANSFERS = () => [
  open("op", "2026-12-14", 500_000),
  { id: "c1", kind: "count", date: "2026-12-26", line: "UVIXPRINT", type: "naqd", expected: 4_850_000, counted: 4_840_000, diff: -10_000, createdAt: "2026-12-26T15:00:00Z" },
  { id: "tr", date: "2026-12-27", from: { line: "UVIXPRINT", type: "naqd" }, to: { line: "UVONYX", type: "bank" }, amount: 340_000, createdAt: "2026-12-27T08:00:00Z" },
];
const EMPS = [{ id: "adm", name: "Sherzod", role: "admin" }, { id: "mgr", name: "Akmal", role: "manager", line: "UVIXPRINT" }];

function setup({ orders = ORDERS(), txs = TXS(), transfers = TRANSFERS() } = {}) {
  const kv = new Map(Object.entries({ "uvix:orders": orders, "uvix:transactions": txs, "uvix:transfers": transfers, "uvix:leads": [] }).map(([k, v]) => [k, JSON.stringify(v)]));
  const routes = {}, clock = { t: "2027-01-02T15:00:00Z" };
  const reg = (m) => (p, ...h) => { routes[`${m} ${p}`] = h; };
  const app = { get: reg("GET"), put: reg("PUT"), post: reg("POST"), delete: reg("DELETE") };
  const msgs = [];
  const bot = { api: async (m, b) => { if (m === "sendMessage" || m === "editMessageText") msgs.push(b); return {}; }, onMessage: () => {}, sendToEmployee: async () => true, isLinked: () => true };
  const pass = (req, res, next) => next();
  const deps = { getStmt: { get: (k) => (kv.has(k) ? { value: kv.get(k) } : undefined) }, upsertStmt: { run: (k, v) => kv.set(k, v) }, readEmployees: () => EMPS, requireAuth: pass, now: () => new Date(clock.t) };
  const quotes = registerQuotes(app, { ...deps, requireAdmin: pass, requireStaff: pass, bot });
  const cash = registerCashBot(app, { ...deps, bot, quotes, startScheduler: false });
  const read = (k) => JSON.parse(kv.get(k) || "null");
  const call = (who, route, body) => {
    const user = EMPS.find((e) => e.id === who), out = { code: 200 };
    const res = { status: (c) => { out.code = c; return res; }, json: (b) => { out.body = b; return res; } };
    const req = { method: route.split(" ")[0], user, query: body || {}, body: route.startsWith("GET") ? undefined : body || {} };
    const hs = routes[route]; let i = 0; const next = () => { const h = hs[i++]; if (h) h(req, res, next); }; next();
    return out;
  };
  const tick = (min = 1) => { clock.t = new Date(Date.parse(clock.t) + min * 60000).toISOString(); };
  const close = (x = {}) => { const d = call("adm", "GET /api/kassa/close", { month: "2026-12" }).body; tick(); return call("adm", "POST /api/kassa/close", { month: "2026-12", sums: d.sums, ...x }); };
  const say = (who, text) => cash.handle({ empId: who, chatId: `c-${who}`, message: { text } });
  const tap = (who, data) => cash.handle({ empId: who, chatId: `c-${who}`, callback: { data, message: { message_id: 1 } } });
  const bal = (opt) => calc.computeKassa(read("uvix:orders"), read("uvix:transactions"), read("uvix:transfers"), opt);
  return { kv, read, call, close, tick, say, tap, bal, msgs, clock, write: (k, v) => kv.set(k, JSON.stringify(v)) };
}
const DEC = { from: "2026-12-01", to: "2026-12-31" }, JAN = { from: "2027-01-01", to: "2027-01-31" };
const reps = (s) => [DEC, JAN, { from: "2026-12-20", to: "2027-01-10" }, {}, { from: "2027-01-02", to: "2027-01-02" }].map((r) => front.kassaReport(s.read("uvix:orders"), s.read("uvix:transactions"), s.read("uvix:transfers"), r));
const rep = (s, r) => front.kassaReport(s.read("uvix:orders"), s.read("uvix:transactions"), s.read("uvix:transfers"), r);

test("yopilmaguncha qoldiq oydan oyga o'tadi; yopilganda dekabr o'z summasi bilan, yanvar noldan", () => {
  const s = setup();
  assert.equal(s.bal().UVIXPRINT.naqd.bal, 5_150_000); // 4 500 000 dekabrdan + 650 000
  const r = s.close(); assert.equal(r.code, 200, r.body?.message);
  assert.equal(s.bal().UVIXPRINT.naqd.bal, 650_000);
  assert.equal(s.bal().UVONYX.naqd.bal, 0); assert.equal(s.bal().UVONYX.karta.bal, 0); assert.equal(s.bal().UVONYX.bank.bal, 0); assert.equal(s.bal().UVONYX.usd.bal, 0);
  const d = rep(s, DEC).rows.UVIXPRINT.naqd; assert.equal(d.close, 4_500_000);
  const j = rep(s, JAN).rows.UVIXPRINT.naqd; assert.deepEqual([j.open, j.in, j.out, j.close], [0, 900_000, 250_000, 650_000]);
  assert.equal(rep(s, DEC).rows.UVONYX.karta.close, 1_000_000);
  const day = calc.cashDay(s.read("uvix:orders"), s.read("uvix:transactions"), s.read("uvix:transfers"), "UVIXPRINT", "2027-01-02");
  assert.deepEqual([day.open, day.expected], [0, 650_000]);
  const first = calc.cashDay(s.read("uvix:orders"), s.read("uvix:transactions"), s.read("uvix:transfers"), "UVIXPRINT", "2027-01-01"); assert.equal(first.open, 0);
  const dec31 = calc.cashDay(s.read("uvix:orders"), s.read("uvix:transactions"), s.read("uvix:transfers"), "UVIXPRINT", "2026-12-31"); assert.equal(dec31.expected, 4_500_000);
});

test("qayta ochish — hamma hisob aynan avvalgi holatiga qaytadi, yozuvlar tegilmagan", () => {
  const s = setup(), was = JSON.stringify(reps(s)), rows = JSON.stringify([s.read("uvix:orders"), s.read("uvix:transactions")]), tr = s.read("uvix:transfers");
  s.close({ mode: "move", carry: { UVIXPRINT: { naqd: 2_000_000 } } });
  assert.notEqual(JSON.stringify(reps(s)), was);
  s.tick(); assert.equal(s.call("adm", "POST /api/kassa/close/reopen", { month: "2026-12" }).code, 200);
  assert.equal(JSON.stringify(reps(s)), was);
  assert.equal(JSON.stringify([s.read("uvix:orders"), s.read("uvix:transactions")]), rows);
  assert.deepEqual(s.read("uvix:transfers").filter((r) => r.kind !== "close"), tr);
});

test("qoldiq: topshirildi — yanvar 0; o'tkazildi — faqat yozilgan summa; keyin o'zgartirsa bo'ladi; ko'p summa — yo'q", () => {
  const s = setup();
  assert.equal(s.close({ mode: "move", carry: { UVIXPRINT: { naqd: 9_000_000 } } }).code, 400);
  assert.equal(s.close({ mode: "move" }).code, 400);
  assert.equal(s.read("uvix:transfers").length, 3, "xatoda hech narsa yozilmaydi");
  s.close({ mode: "hand" }); assert.equal(s.bal().UVIXPRINT.naqd.bal, 650_000);
  s.tick(); assert.equal(s.call("adm", "POST /api/kassa/close/rest", { month: "2026-12", mode: "move", carry: { UVIXPRINT: { naqd: 2_000_000 } } }).code, 200);
  assert.equal(s.bal().UVIXPRINT.naqd.bal, 2_650_000);
  assert.equal(rep(s, JAN).rows.UVIXPRINT.naqd.open, 2_000_000); assert.equal(rep(s, DEC).rows.UVIXPRINT.naqd.close, 4_500_000);
  assert.equal(s.call("adm", "GET /api/kassa/close", { month: "2026-12" }).body.sums.UVIXPRINT.naqd, 4_500_000);
  s.tick(); s.call("adm", "POST /api/kassa/close/rest", { month: "2026-12", mode: "stay" }); assert.equal(s.bal().UVIXPRINT.naqd.bal, 650_000);
});

test("faqat rahbar; joriy oy va ikki marta yopilmaydi; ko'rgan summasi o'zgargan bo'lsa — yopilmaydi", () => {
  const s = setup(), sums = s.call("adm", "GET /api/kassa/close", { month: "2026-12" }).body.sums;
  for (const r of ["GET /api/kassa/close", "POST /api/kassa/close", "POST /api/kassa/close/rest", "POST /api/kassa/close/reopen"]) assert.equal(s.call("mgr", r, { month: "2026-12", sums }).code, 403);
  assert.equal(s.call("adm", "POST /api/kassa/close", { month: "2027-01", sums }).code, 400);
  s.write("uvix:transactions", [...s.read("uvix:transactions"), { id: "t9", type: "chiqim", date: "2026-12-30", amount: 1000, paymentType: "naqd", line: "UVIXPRINT" }]);
  assert.equal(s.call("adm", "POST /api/kassa/close", { month: "2026-12", sums }).code, 409);
  assert.equal(s.close().code, 200); assert.equal(s.call("adm", "POST /api/kassa/close", { month: "2026-12", sums }).code, 409);
  assert.equal(s.call("adm", "POST /api/kassa/close", { month: "2026-11", sums }).code, 409);
});

test("hisob boshi 01.01.2027 ga nol bilan qo'yilgan bo'lsa ham dekabr o'z summasi bilan yopiladi, yanvar o'zgarmaydi", () => {
  const at = "2027-01-02T14:00:00.000Z", base = TRANSFERS().map((r) => (r.id === "op" ? { ...r, deletedAt: at, deletedBy: "Sherzod" } : r));
  const s = setup({ transfers: [open("n1", "2027-01-01", 0, { createdAt: at }), ...base] });
  const was = JSON.stringify(reps(s));
  assert.equal(s.bal().UVIXPRINT.naqd.bal, 650_000); assert.equal(rep(s, DEC).rows.UVIXPRINT.naqd.close, 0);
  s.clock.t = "2027-01-02T15:00:00Z"; const d = s.call("adm", "GET /api/kassa/close", { month: "2026-12" }).body;
  assert.equal(d.sums.UVIXPRINT.naqd, 4_500_000);
  s.close();
  assert.equal(s.bal().UVIXPRINT.naqd.bal, 650_000);
  const r = rep(s, DEC).rows.UVIXPRINT.naqd; assert.equal(r.close, 4_500_000); assert.equal(r.open + r.in - r.out + r.tin - r.tout, r.close);
  assert.equal(rep(s, JAN).rows.UVIXPRINT.naqd.open, 0);
  const moves = front.kassaMoves(s.read("uvix:orders"), s.read("uvix:transactions"), s.read("uvix:transfers"), DEC);
  assert.ok(moves.some((m) => m.ref?.src?.id === "t1") && moves.some((m) => /Boshlang'ich/.test(m.title)));
  assert.equal(s.call("adm", "GET /api/kassa/calendar", { line: "UVIXPRINT", ym: "2026-12" }).body.days.find((x) => x.date === "2026-12-31").close, 4_500_000);
  s.tick(); s.call("adm", "POST /api/kassa/close/reopen", { month: "2026-12" });
  assert.equal(JSON.stringify(reps(s)), was);
});

test("yopilgandan KEYIN hisob boshi qayta qo'yilsa: yangi oy yangi sanashdan, dekabr yopilgancha qoladi", () => {
  const s = setup(); s.close({ mode: "move", carry: { UVIXPRINT: { naqd: 2_000_000 } } });
  const at = "2027-01-02T16:00:00.000Z";
  s.write("uvix:transfers", [open("n1", "2027-01-01", 300_000, { createdAt: at }), ...s.read("uvix:transfers").map((r) => (r.kind === "opening" ? { ...r, deletedAt: at } : r))]);
  assert.equal(s.bal().UVIXPRINT.naqd.bal, 950_000); assert.equal(rep(s, DEC).rows.UVIXPRINT.naqd.close, 4_500_000);
});

test("yopilgan oyga kechikkan yozuv: rahbarniki dekabrga tushadi, yanvar o'zgarmaydi; xodimga yo'l yo'q (bot, ilova, sayt)", async () => {
  const s = setup(); s.close(); const jan = JSON.stringify(rep(s, JAN));
  const e = { kind: "expense", amount: 250_000, note: "kuryer", line: "UVIXPRINT", date: "2026-12-30" };
  const no = s.call("mgr", "POST /api/kassa/entry", e); assert.equal(no.code, 403); assert.match(no.body.message, /Dekabr yopilgan/);
  assert.equal(s.call("mgr", "POST /api/kassa/entry", { ...e, kind: "income" }).code, 403);
  assert.equal(s.call("mgr", "POST /api/kassa/entry", { ...e, kind: "pay", orderId: "o1" }).code, 403);
  assert.equal(s.call("mgr", "GET /api/kassa/day", { line: "UVIXPRINT", date: "2026-12-30" }).body.canAdd, false);
  await s.tap("mgr", "cal:a:o:UVIXPRINT:2026-12-30"); assert.match(s.msgs.at(-1).text, /Dekabr yopilgan/);
  assert.equal(rep(s, DEC).rows.UVIXPRINT.naqd.close, 4_500_000);
  assert.equal(s.call("mgr", "POST /api/kassa/entry", { ...e, date: "2027-01-02", amount: 1 }).code, 200, "ochiq oyga yozadi");
  const jan2 = JSON.stringify(rep(s, JAN));
  const ok = s.call("adm", "POST /api/kassa/entry", e); assert.equal(ok.code, 200, ok.body?.message);
  assert.equal(rep(s, DEC).rows.UVIXPRINT.naqd.close, 4_250_000); assert.equal(JSON.stringify(rep(s, JAN)), jan2); assert.notEqual(jan, jan2);
});

test("sayt orqali (KV): xodim yopilgan oydagi rasxod, to'lov va o'tkazmani qo'sha, o'zgartira, o'chira olmaydi; close yozuvini hech kim qo'lda yozmaydi", () => {
  const s = setup(); s.close(); const tr = s.read("uvix:transfers"), m = { ...EMPS[1], perms: { "payments.edit": "yes", "orders.delete": "yes", "orders.edit": "all", "payments.add": true, "orders.create": true } }, old = s.read("uvix:transactions");
  const t1 = old[0], late = { ...t1, id: "x", date: "2026-12-31" }, jan = { ...t1, id: "y", date: "2027-01-02" };
  const g = mc.guardClosedTxs([{ ...t1, amount: 1 }, { ...old[1], amount: 5 }, late, jan], old, tr, m);
  assert.deepEqual(g.map((t) => [t.id, t.amount]), [["t1", 650_000], ["t2", 5], ["y", 650_000]]);
  assert.deepEqual(mc.guardClosedTxs([], old, tr, m).map((t) => t.id), ["t1"]);
  assert.deepEqual(mc.guardClosedTxs([{ ...t1, amount: 1 }], old, tr, EMPS[0]), [{ ...t1, amount: 1 }], "rahbarga cheklov yo'q");
  assert.equal(mc.guardClosedTransfers([...tr, { id: "z", date: "2026-12-30", from: { line: "UVIXPRINT", type: "naqd" }, to: { line: "UVONYX", type: "naqd" }, amount: 1 }], tr, m).length, tr.length);
  const shut = (d) => mc.lockedFor(tr, m, d), os = s.read("uvix:orders"), ch = os.map((o) => ({ ...o, payments: o.payments.map((p) => ({ ...p, amount: 1 })) }));
  const o1 = guardOrders(ch, os, m, "2027-01-02T16:00:00Z", shut).list[0]; assert.equal(o1.payments[0].amount, 5_000_000); assert.equal(o1.payments[1].amount, 1);
  assert.equal(guardOrders([{ ...os[0], deletedAt: "x", deletedBy: m.name }, os[1]], os, m, "2027-01-02T16:00:00Z", shut).list[0].deletedAt, undefined);
  const fake = { id: "f", kind: "close", line: "UVIXPRINT", month: "2027-01", carry: {} }, cl = tr.find((r) => r.kind === "close");
  const k = guardTransfers([fake, { ...cl, carry: { naqd: 9 } }, ...tr.filter((r) => r.id !== cl.id)], tr); assert.equal(k.length, tr.length); assert.deepEqual(k.find((r) => r.id === cl.id), cl);
});

test("sanash: yopilishdan oldin sanalgan kun keyin qayta hisoblansa ham farq paydo bo'lmaydi; yopilgach faqat yanvar puli sanaladi", () => {
  const s = setup();
  const c0 = s.call("mgr", "POST /api/kassa/count", { line: "UVIXPRINT", counted: 5_150_000 }).body.record; assert.equal(c0.diff, 0);
  s.close(); assert.equal(s.bal().UVIXPRINT.naqd.bal, 650_000);
  // 1-yanvarga kechikkan rasxod: 2-yanvar sanashi qayta hisoblanadi — farq faqat shu yozuvniki, dekabr puli emas
  s.tick(); s.call("adm", "POST /api/kassa/entry", { kind: "expense", amount: 50_000, line: "UVIXPRINT", date: "2027-01-01", note: "x" });
  assert.equal(s.read("uvix:transfers").find((r) => r.id === c0.id).diff, 50_000);
  // dekabrga yozuv — yanvar sanashiga tegmaydi
  s.tick(); s.call("adm", "POST /api/kassa/entry", { kind: "expense", amount: 70_000, line: "UVIXPRINT", date: "2026-12-31", note: "y" });
  assert.equal(s.read("uvix:transfers").find((r) => r.id === c0.id).diff, 50_000);
  // fakti yo'q dekabr to'lovi sanashda so'ralmaydi, yopilmaganda so'raladi
  const pend = (x) => x.call("adm", "GET /api/kassa/cash-day", { line: "UVIXPRINT" }).body.pending.length;
  assert.equal(pend(s), 0); assert.equal(pend(setup()), 1);
  s.clock.t = "2027-01-03T15:00:00Z"; const c1 = s.call("mgr", "POST /api/kassa/count", { line: "UVIXPRINT", counted: 650_000 }).body.record; assert.equal(c1.diff, 0);
});

test("server va brauzer hisobi bir xil; harakatlar yig'indisi oxirgi qoldiqqa teng (oy yopilgan oraliqda ham)", () => {
  const s = setup(); s.close({ mode: "move", carry: { UVIXPRINT: { naqd: 2_000_000 }, UVONYX: { usd: 40 } } });
  const A = [s.read("uvix:orders"), s.read("uvix:transactions"), s.read("uvix:transfers")];
  for (const o of [{}, { to: "2026-12-31" }, { to: "2026-12-31", at: "2027-01-01" }, { to: "2026-12-10" }, { to: "2027-01-02" }]) {
    const a = calc.computeKassa(...A, o), { totals, ...b } = front.computeKassa(...A, o); assert.deepEqual(a, b, JSON.stringify(o)); // eslint-disable-line no-unused-vars
  }
  assert.equal(calc.computeKassa(...A).UVONYX.usd.bal, 40);
  for (const r of [DEC, JAN, { from: "2026-12-20", to: "2027-01-10" }, {}]) {
    const R = front.kassaReport(...A, r), mv = front.kassaMoves(...A, r);
    for (const l of ["UVIXPRINT", "UVONYX"]) for (const t of ["naqd", "karta", "bank"]) {
      const x = R.rows[l][t], sum = mv.reduce((n, m) => n + (m.kind === "transfer" ? (m.line === l && m.type === t ? -m.amount : 0) + (m.toLine === l && m.toType === t ? m.amount : 0) : m.line === l && m.type === t ? (m.kind === "in" ? m.amount : -m.amount) : 0), 0);
      assert.equal(x.open + sum, x.close, `${JSON.stringify(r)} ${l} ${t}`); assert.equal(x.open + x.in - x.out + x.tin - x.tout, x.close);
    }
  }
});

test("ketma-ket ikki oy yopiladi; faqat oxirgisi ochiladi", () => {
  const s = setup({ transfers: [], orders: [{ ...ORDERS()[0], payments: [pay("a", "2026-11-10", 300_000), ...ORDERS()[0].payments] }] });
  const c = (month, x = {}) => { s.tick(); return s.call("adm", "POST /api/kassa/close", { month, sums: s.call("adm", "GET /api/kassa/close", { month }).body.sums, ...x }); };
  assert.equal(c("2026-11", { mode: "move", carry: { UVIXPRINT: { naqd: 100_000 } } }).code, 200);
  assert.equal(c("2026-12").code, 200);
  assert.equal(rep(s, DEC).rows.UVIXPRINT.naqd.open, 100_000); assert.equal(rep(s, DEC).rows.UVIXPRINT.naqd.close, 4_450_000); assert.equal(rep(s, { from: "2026-11-01", to: "2026-11-30" }).rows.UVIXPRINT.naqd.close, 300_000);
  assert.equal(s.bal().UVIXPRINT.naqd.bal, 650_000);
  assert.equal(s.call("adm", "POST /api/kassa/close/reopen", { month: "2026-11" }).code, 409);
});

test("bot va ilova yopilgan dekabrni ko'rsatadi; kunlik hisobot yopishdan o'zgarmaydi", async () => {
  const s = setup(), brief = () => JSON.stringify(buildBrief({ date: "2027-01-03", hm: "09:00", orders: s.read("uvix:orders"), txs: s.read("uvix:transactions"), transfers: s.read("uvix:transfers"), leads: [], jobs: [], attendance: null }));
  const was = brief();
  assert.deepEqual(s.call("adm", "GET /api/kassa/app", { line: "UVIXPRINT" }).body.prev, { name: "Dekabr", sum: 4_500_000, closed: false, text: "yopilmagan, shu oyga qo'shilib turibdi" });
  assert.equal(s.call("mgr", "GET /api/kassa/app", {}).body.prev, null);
  s.close({ mode: "hand" });
  assert.equal(brief(), was);
  const a = s.call("mgr", "GET /api/kassa/app", {}).body; assert.equal(a.now, 650_000); assert.equal(a.prev.sum, 4_500_000); assert.match(a.prev.text, /rahbariyatga topshirildi/);
  await s.say("adm", "💵 Kassa"); await s.tap("adm", "cal:m:UVIXPRINT:2027-01");
  const t = s.msgs.map((m) => m.text).find((x) => /UVIX naqd/.test(x) && /🔒/.test(x)); assert.match(t, /Ertalab: 0/); assert.match(t, /Dekabr 4 500 000 bilan yopilgan/);
  const cal = s.call("adm", "GET /api/kassa/calendar", { line: "UVIXPRINT", ym: "2026-12" }).body; assert.equal(cal.closed.sum, 4_500_000); assert.equal(cal.now.expected, 650_000);
});
