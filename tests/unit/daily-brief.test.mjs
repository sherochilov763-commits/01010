// Ertalabki «🗓 Kunlik hisobot»: kechagi kassa, bugun topshiriladigan buyurtmalar, kim keldi, kechikkan vazifalar — o'z mavzusida, kuniga bir marta.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const breq = createRequire(path.resolve(here, "../../backend/package.json"));
const { createTgGroup } = breq("./tg-group.js");
const { createDailyBrief, buildBrief, cashLine, isDue } = breq("./daily-brief.js");

const TODAY = "2026-12-21", Y = "2026-12-20";
const ORDERS = [
  { id: "o1", orderNumber: "UV-261218-001", customer: "Jasur", prodStage: "ready", print: { deadline: TODAY, status: "done" },
    payments: [{ id: "p1", date: Y, amount: 1200000, paymentType: "naqd", fact: { by: "x" } }, { id: "p2", date: Y, amount: 999, paymentType: "naqd" }] },
  { id: "o2", orderNumber: "UV-261219-002", customer: "Mebel <Pro>", prodStage: "printing", leadId: "l1", print: { deadline: "2026-12-19", status: "in_progress" },
    payments: [{ id: "p3", date: Y, amount: 500000, paymentType: "karta", fact: { by: "x" } }, { id: "p4", date: "2026-12-19", amount: 7000000, paymentType: "naqd", fact: { by: "x" } }] },
  { id: "o3", orderNumber: "UV-261219-003", customer: "Topshirilgan", prodStage: "delivered", print: { deadline: "2026-12-10", status: "in_progress" } },
  { id: "o4", orderNumber: "UV-261220-004", customer: "Lid muddati", prodStage: "design" },
];
const LEADS = [{ id: "l1", customer: "Mebel Pro" }, { id: "l2", customer: "Lid", orderIds: ["o4"], deadline: TODAY }];
const TXS = [{ id: "t1", date: Y, amount: 45000, paymentType: "naqd", category: "Taksi" }, { id: "t2", date: "2026-12-19", amount: 1, paymentType: "naqd" }];
const TRANSFERS = [{ id: "tr1", date: Y, amount: 300000, from: { line: "UVIXPRINT", type: "naqd" }, to: { line: "UVIXPRINT", type: "karta" } }];
const JOBS = [
  { id: "j1", kind: "deliver", date: TODAY, status: "new", title: "UV-261218-001 · Jasur" },
  { id: "j2", kind: "measure", date: "2026-12-18", status: "new", title: "O'lchov · Ali" },
  { id: "j3", kind: "install", date: "2026-12-15", status: "done", title: "tugagan" },
];
const ATT = { rows: [
  { employee: { name: "Aziza" }, days: [{ workday: true, in: "08:55", status: "ontime" }] },
  { employee: { name: "Bek" }, days: [{ workday: true, in: "09:20", status: "late" }] },
  { employee: { name: "Doston" }, days: [{ workday: true, in: null, status: "pending" }] },
] };

test("kechagi kassa: faqat fakt bilan kirgan to'lovlar va rasxodlar; o'tkazma sanalmaydi", () => {
  const t = cashLine(ORDERS, TXS, TRANSFERS, Y);
  assert.match(t, /Kecha kassa:<\/b> \+1 700 000 \/ −45 000/);
  assert.match(t, /naqd \+1 200 000 \/ −45 000 · karta \+500 000$/);
  assert.match(cashLine([], [], [], Y), /harakat yo'q/);
  // boshlang'ich qoldiq — kirim emas
  assert.match(cashLine([], [], [{ kind: "opening", date: Y, to: { line: "UVIXPRINT", type: "naqd" }, amount: 9000000 }], Y), /harakat yo'q/);
});

test("xabar: bugungi buyurtmalar, yetkazish, davomat (shu vaqt holati), kechikkan vazifalar — qisqa", () => {
  const t = buildBrief({ date: TODAY, hm: "09:00", orders: ORDERS, txs: TXS, transfers: TRANSFERS, leads: LEADS, jobs: JOBS, attendance: ATT });
  assert.match(t, /^🗓 <b>Kunlik hisobot · 21-dekabr, dushanba<\/b>/);
  assert.match(t, /Bugun topshiriladi:<\/b> 2 ta\n {3}• UV-261218-001 · Jasur · tayyor ✓\n {3}• UV-261220-004 · Lid muddati/);
  assert.match(t, /Bugun yetkazish \/ montaj: 1 ta/);
  assert.match(t, /Ishga keldi<\/b> \(09:00 holati\): 2\/3 — Aziza 08:55, Bek 09:20 ⏰\n {3}hali yo'q: Doston/);
  assert.match(t, /Kechikkan vazifalar:<\/b> 2 ta\n {3}• O'lchov · O'lchov · Ali · 3 kun\n {3}• Pechat · UV-261219-002 Mebel &lt;Pro&gt; · 2 kun/);
  assert.doesNotMatch(t, /Topshirilgan|tugagan/);
  assert.ok(t.split("\n").length <= 14, "qisqa");
  const empty = buildBrief({ date: TODAY, hm: "09:00", orders: [], txs: [], transfers: [], leads: [], jobs: [], attendance: { rows: [{ employee: { name: "A" }, days: [{ workday: false }] }] } });
  assert.match(empty, /topshiriladi:<\/b> yo'q[\s\S]*dam olish kuni[\s\S]*Kechikkan vazifa:<\/b> yo'q/);
});

test("vaqt oynasi: 09:00–12:00, jim vaqtda emas", () => {
  assert.ok(isDue("09:00", "09:00", false) && isDue("11:59", "09:00", false));
  assert.ok(!isDue("08:59", "09:00", false) && !isDue("12:00", "09:00", false) && !isDue("21:00", "09:00", false) && !isDue("09:30", "09:00", true));
});

function setup(clock) {
  const kv = new Map();
  const getStmt = { get: (k) => (kv.has(k) ? { value: kv.get(k) } : undefined) };
  const upsertStmt = { run: (k, v) => kv.set(k, v) };
  const sent = []; let th = 100;
  const staffBot = { api: async (m, b) => { if (m === "createForumTopic") return { message_thread_id: ++th }; if (m === "sendMessage") sent.push(b); return {}; } };
  const g = createTgGroup({ getStmt, upsertStmt, staffBot, readEmployees: () => [], nowTashkent: () => clock });
  let ms = 1e12;
  const brief = createDailyBrief({ getStmt, upsertStmt, tgGroup: g, attendanceReport: () => ATT, nowTashkent: () => clock, nowMs: () => ms });
  return { g, kv, sent, brief, step: (d) => { ms += d; } };
}

test("allaqachon ulangan guruh: «Kunlik hisobot» mavzusi o'zi yaratiladi; 09:00 da bir marta, o'z mavzusiga", async () => {
  const clock = { date: TODAY, hm: "08:30" };
  const { g, kv, sent, brief, step } = setup(clock);
  kv.set("uvix:tgGroup", JSON.stringify({ chatId: "-100500", enabled: true, topics: { pul: 5, reports: 9, naqd: 7 } }));
  kv.set("uvix:orders", JSON.stringify(ORDERS));
  assert.equal(await brief.tick(), false, "mavzu hali yo'q");
  await g.tick();
  const topic = JSON.parse(kv.get("uvix:tgGroup")).topics.brief;
  assert.ok(topic && topic !== 9, "Hisobotlar mavzusidan alohida");
  assert.match(sent.at(-1).text, /Kunlik hisobot<\/b> — har kuni ertalab/);
  assert.equal(await brief.tick(), false, "08:30 — hali erta");
  clock.hm = "09:00";
  assert.equal(await brief.tick(), true);
  const msg = sent.at(-1);
  assert.equal(msg.message_thread_id, topic);
  assert.match(msg.text, /Kunlik hisobot · 21-dekabr[\s\S]*Kecha kassa[\s\S]*Bugun topshiriladi[\s\S]*Ishga keldi[\s\S]*Kechikkan/);
  const n = sent.length;
  clock.hm = "09:01"; step(11 * 60 * 1000);
  assert.equal(await brief.tick(), false, "kuniga bir marta");
  assert.equal(sent.length, n);
  clock.date = "2026-12-22"; clock.hm = "21:00"; step(11 * 60 * 1000);
  assert.equal(await brief.tick(), false, "kechqurun (deploydan keyin) — yuborilmaydi");
  clock.hm = "10:15";
  assert.equal(await brief.tick(), true, "ertasi kuni oyna ichida");
});

test("sozlama: vaqt o'zgaradi, o'chirilsa yuborilmaydi; jim vaqt hurmat qilinadi", async () => {
  const clock = { date: TODAY, hm: "09:00" };
  const { g, kv, sent, brief, step } = setup(clock);
  kv.set("uvix:tgGroup", JSON.stringify({ chatId: "-100500", enabled: true, topics: { pul: 5, brief: 11 }, quietTo: "10:00" }));
  assert.equal(await brief.tick(), false, "jim vaqt 10:00 gacha");
  const routes = {};
  g.register({ get: () => {}, post: () => {}, patch: (p, ...h) => { routes[p] = h.at(-1); } }, { requireAuth: () => {}, requireAdmin: () => {} });
  let out; routes["/api/tg-group"]({ body: { briefAt: "10:30", briefOn: false } }, { json: (x) => { out = x; } });
  assert.deepEqual(out.brief, { topic: true, on: false, at: "10:30" });
  clock.hm = "10:30"; step(11 * 60 * 1000);
  assert.equal(await brief.tick(), false, "o'chiq");
  routes["/api/tg-group"]({ body: { briefOn: true, briefAt: "25:99" } }, { json: (x) => { out = x; } });
  assert.equal(out.brief.at, "10:30", "noto'g'ri vaqt qabul qilinmaydi");
  assert.equal(await brief.tick(), true);
  assert.equal(sent.at(-1).message_thread_id, 11);
});
