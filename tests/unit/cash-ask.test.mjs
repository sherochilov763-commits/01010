// Kassa botining savollari (cash-ask.js, cash-pay.js): «Kimdan?» → «Izoh?», material → buyurtma, rasmli oyna, kechki eslatma, oylik xodimga.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
const here = path.dirname(fileURLToPath(import.meta.url));
const breq = createRequire(path.resolve(here, "../../backend/package.json"));
const registerQuotes = breq("./quotes.js"), registerCashBot = breq("./cash-bot.js"), registerExpenseLink = breq("./expense-link.js"), atomic = breq("./atomic.js").plain;
const { createChatLink } = breq("./chat-link.js"), { splitByArea } = breq("./cash-ask.js");

const EMPS = [{ id: "adm", name: "Rahbar", role: "admin" }, { id: "mgr", name: "Akmal", role: "manager", line: "UVONYX" }, { id: "op", name: "Aziza", role: "operator", line: "UVIXPRINT" }, { id: "sar", name: "Sardor", role: "printer", line: "UVONYX" }, { id: "jas", name: "Jasur", role: "installer", line: "common" }];
const O = (id, customer, due, x = {}) => ({ id, orderNumber: `UV-${id}`, customer, subcategory: "UVIXPRINT", date: "2026-12-08", createdAt: "2026-12-08T10:00:00Z", agreementUzs: 1000000 + due, payments: [{ id: `p${id}`, amount: 1000000, date: "2026-12-08", paymentType: "karta", fact: { by: "x" } }], ...x });
function setup(init = {}, opt = {}) {
  let t = new Date(opt.now || "2026-12-09T15:30:00Z");
  const kv = new Map(Object.entries({ "uvix:orders": [], "uvix:leads": [], "uvix:transactions": [], "uvix:transfers": [], "uvix:settings": {}, "uvix:sales": { advancePct: 0 }, "uvix:categories": { Material: ["Shisha", "Boshqa material"], Logistika: ["Taxi"], Xodimlar: ["Oylik", "Avans", "Bonus"], Boshqa: ["Boshqa"] }, ...init }).map(([k, v]) => [k, JSON.stringify(v)]));
  const routes = {}, reg = (m) => (p, ...h) => { routes[`${m} ${p}`] = h[h.length - 1]; }, app = { get: reg("GET"), put: reg("PUT"), post: reg("POST"), delete: reg("DELETE") };
  const msgs = [], dm = []; let n = 0;
  const bot = { api: async (m, b) => { if (/^(sendMessage|editMessageText)$/.test(m)) { msgs.push(b); return { message_id: ++n }; } return {}; }, onMessage() {}, sendToEmployee: async (id, text, extra) => { dm.push({ id, text, extra }); return id !== "jas"; }, isLinked: (id) => id !== "op" };
  const deps = { getStmt: { get: (k) => (kv.has(k) ? { value: kv.get(k) } : undefined) }, upsertStmt: { run: (k, v) => kv.set(k, v) }, readEmployees: () => EMPS, requireAuth() {}, now: () => t };
  const quotes = registerQuotes(app, { ...deps, requireAdmin() {}, requireStaff() {}, bot });
  const read = (k) => JSON.parse(kv.get(k) || "null"), set = (k, v) => kv.set(k, JSON.stringify(v));
  const { bind } = registerExpenseLink(app, { ...deps, atomic, requireAdmin() {} });
  const chatLink = createChatLink({ read: (k, d) => read(k) ?? d, write: set, summaries: () => new Map(), onLinked: (l) => cash.onLeadLinked(l) });
  const cash = registerCashBot(app, { ...deps, bot, quotes, chatLink, startScheduler: false, webAppUrl: () => "https://x.test", expenseBind: bind, chats: () => new Map(Object.entries(opt.chats || {})), avatars: () => ({}), ripAreas: () => new Map(), transcribe: async () => "ovozli izoh", chatOfEmp: (id) => `c-${id}`, cardChat: () => null });
  const isQ = (m) => /materiali bormi\?/.test(m.text || ""), matQ = () => msgs.filter(isQ).at(-1); // to'lovdan keyingi material savoli — alohida
  const last = () => msgs.filter((m) => !isQ(m)).at(-1), btns = (m = last()) => (m?.reply_markup?.inline_keyboard || []).flat();
  const say = (text, emp = "adm", chat = `c-${emp}`) => cash.handle({ empId: emp, chatId: chat, message: typeof text === "string" ? { text } : text });
  const tapData = (data, emp = "adm") => cash.handle({ empId: emp, chatId: `c-${emp}`, callback: { id: "q", data, message: { message_id: 1 } } });
  const tap = (label, emp = "adm", m = last()) => { const b = btns(m).find((x) => x.text.includes(label)); assert.ok(b, `tugma yo'q: ${label} — ${btns(m).map((x) => x.text).join(" | ")}`); return tapData(b.callback_data, emp); };
  const call = (key, { body = {}, params = {}, user = EMPS[0] } = {}) => new Promise((res) => { const method = key.split(" ")[0]; const r = { code: 200, status(c) { this.code = c; return this; }, json(d) { res({ code: this.code, data: d }); } }; routes[key]({ method, body, params, query: {}, user, can: () => true }, r); });
  return { matQ, read, set, msgs, dm, last, btns, say, tap, tapData, call, cash, chatLink, at: (x) => { t = new Date(x); } };
}
const alive = (t, k) => t.read(k).filter((x) => !x.deletedAt), paid = (t, id) => t.read("uvix:orders").find((o) => o.id === id).payments.filter((p) => !p.deletedAt).reduce((a, p) => a + p.amount, 0);

test("belgisiz summa: «Bu nima?», javobsiz hech narsa yozilmaydi; «Hech narsa» yopadi", async () => {
  const t = setup();
  await t.say("1.500.000"); assert.match(t.last().text, /1 500 000.*Bu nima\?/s);
  assert.equal(t.read("uvix:transfers").length + t.read("uvix:transactions").length, 0);
  await t.tap("Hech narsa"); assert.equal(t.read("uvix:transfers").length + t.read("uvix:transactions").length, 0);
  await t.say("45 000"); await t.tap("Boshqa rasxod"); await t.say("taksi");
  assert.deepEqual(t.read("uvix:transactions").map((x) => [x.amount, x.category]), [[45000, "Logistika"]]);
  assert.doesNotMatch(t.last().text, /[Kk]im(ga|dan|niki)/, "taksi uchun kimniki deb so'ralmaydi");
});

test("naqd kirim: bitta qarzi bor mijoz → izoh → buyurtmaga to'lov; «Bekor» hammasini qaytaradi", async () => {
  const t = setup({ "uvix:orders": [O("a", "Aziz Mebel", 600000), O("b", "Dilshod", 900000)] });
  await t.say("+600.000"); assert.match(t.last().text, /Kimdan\?/);
  assert.ok(t.btns()[0].text.startsWith("Aziz Mebel"), "summasi aynan mos qarzdor birinchi"); assert.ok(!t.btns().some((b) => /UV-/.test(b.text)));
  assert.ok(t.btns().some((b) => b.web_app?.url.startsWith("https://x.test/tg/tanlash?ask=")));
  await t.tap("Aziz Mebel"); assert.match(t.last().text, /Izoh\?/); assert.equal(paid(t, "a"), 1000000);
  const note = t.last(); await t.say("qolgan pulini berdi");
  assert.match(t.last().text, /Yozildi[\s\S]*Aziz Mebel[\s\S]*qolgan pulini berdi[\s\S]*yopildi/); assert.equal(paid(t, "a"), 1600000);
  const done = t.last(); await t.tap("Izohsiz", "adm", note); assert.match(t.last().text, /javob berib bo'lingan/); assert.equal(paid(t, "a"), 1600000, "ikki marta bosilsa ikki marta yozilmaydi");
  await t.tap("Bekor", "adm", done); assert.equal(paid(t, "a"), 1000000); assert.equal(alive(t, "uvix:transfers").length, 0); assert.match(t.last().text, /Kimdan\?/);
});

test("naqd kirim: bir nechta qarz — «Hammasiga»; ortig'i mijoz hisobida turadi", async () => {
  const lead = { id: "l1", customer: "Aziz Mebel", telegramChatId: "77" };
  const t = setup({ "uvix:leads": [lead], "uvix:orders": [O("a", "Aziz Mebel", 300000, { leadId: "l1" }), O("b", "Aziz Mebel", 200000, { leadId: "l1" })] });
  await t.say("+500 000"); await t.tap("Aziz"); assert.match(t.last().text, /qaysi ishining/); await t.tap("Hammasiga"); await t.tap("Izohsiz");
  assert.deepEqual([paid(t, "a"), paid(t, "b")], [1300000, 1200000]);
  const t2 = setup({ "uvix:leads": [lead], "uvix:orders": [O("a", "Aziz Mebel", 300000, { leadId: "l1" })] });
  await t2.say("+500 000"); await t2.tap("Aziz"); assert.match(t2.last().text, /Hisobida turadi: 200 000/); await t2.tap("Izohsiz");
  assert.equal(paid(t2, "a"), 1300000);
  const rest = alive(t2, "uvix:transfers").filter((r) => !r.linked); assert.deepEqual(rest.map((r) => r.amount), [200000]);
  assert.equal(t2.read("uvix:incomeHold")[`cash:${rest[0].id}`].chatId, "77");
});

test("«Keyin»: kirim darhol kassaga yoziladi, kechqurun eslatiladi va o'sha yozuv bog'lanadi (ikkinchisi ochilmaydi)", async () => {
  const t = setup({ "uvix:orders": [O("a", "Aziz Mebel", 600000)] });
  await t.say("+600 000"); await t.tap("Keyin"); assert.equal(alive(t, "uvix:transfers").length, 1);
  assert.equal(await t.cash.askTick(), true); const m = t.dm.at(-1); assert.match(m.text, /Ochiq qolganlar: 1 ta[\s\S]*600 000/);
  assert.equal(await t.cash.askTick(), false, "kuniga bir marta");
  await t.tapData(m.extra.reply_markup.inline_keyboard[0][0].callback_data); await t.tap("Aziz"); await t.tap("Izohsiz");
  assert.equal(paid(t, "a"), 1600000); assert.equal(alive(t, "uvix:transfers").filter((r) => !r.linked).length, 0);
  t.at("2026-12-10T15:30:00Z"); const k = t.dm.length; await t.cash.askTick(); assert.equal(t.dm.length, k, "ochiq narsa yo'q — jim");
});

test("qidirish: ism, telefon oxiri; yangi mijoz; keyin Telegramdan yozsa so'rab bog'lanadi, puli ham o'tadi", async () => {
  const t = setup({ "uvix:leads": [{ id: "l1", customer: "Rustam aka", phone: "+998901234512" }], "uvix:telegramContacts": {} });
  await t.say("+400 000"); await t.say("45 12"); assert.match(t.last().text, /Topildi: 1/); assert.ok(t.btns()[0].text.startsWith("Rustam"));
  await t.say("Nodir"); assert.match(t.last().text, /topilmadi/); await t.tap("Yangi mijoz: Nodir"); assert.match(t.last().text, /Telefoni/);
  await t.say("12"); assert.match(t.last().text, /to'liq emas/); await t.say("90 700 11 22"); await t.say({ voice: { file_id: "v" } });
  const lead = t.read("uvix:leads").find((l) => l.customer === "Nodir"); assert.equal(lead.phone, "+998907001122");
  assert.match(t.last().text, /400 000[\s\S]*Nodir[\s\S]*ovozli izoh/);
  t.set("uvix:telegramContacts", { 99: { name: "Nodir" } }); await t.cash.onUnknownChat("99", { name: "Nodir" }); assert.match(t.last().text, /Bu siz qo'shgan/);
  const k = t.msgs.length; await t.cash.onUnknownChat("99", { name: "Nodir" }); assert.equal(t.msgs.length, k, "bir marta so'raladi");
  await t.tap("Ha, bog'la"); assert.equal(t.read("uvix:leads").find((l) => l.id === lead.id).telegramChatId, "99");
  assert.equal(Object.values(t.read("uvix:incomeHold"))[0].chatId, "99");
});

test("yangi mijoz: raqam CRMda bo'lsa — ikkinchi karta ochilmaydi", async () => {
  const t = setup({ "uvix:leads": [{ id: "l1", customer: "Rustam aka", phone: "+998901234512" }] });
  await t.say("+400 000"); await t.tap("Yangi mijoz"); await t.say("Rustam 2"); await t.say("901234512"); assert.match(t.last().text, /CRMda bor/); await t.tap("Ha, Rustam"); await t.tap("Izohsiz");
  assert.equal(t.read("uvix:leads").length, 1); assert.equal(alive(t, "uvix:transfers")[0].who.leadId, "l1");
});

const CARD = { id: "k1", dir: "out", amount: 1450000, at: "2026-12-09T15:00:00Z", merchant: "Akril <Servis>", line: "CARD" };
test("kartadan chiqim: «Material» → buyurtma; bo'lib yozish kvadratga qarab, jami aynan; bekor qilinadi", async () => {
  const t = setup({ "uvix:cardTx": { items: [CARD] }, "uvix:orders": [O("a", "Aziz Mebel", 0, { area: 12 }), O("b", "Dilshod", 0, { area: 4.5 }), O("z", "Zafar", 0, { date: "2026-10-01" })] });
  await t.cash.onCardOut(CARD); assert.match(t.last().text, /1 450 000[\s\S]*Akril &lt;Servis&gt;[\s\S]*nima uchun/); assert.equal(t.read("uvix:transactions").length, 0);
  await t.say("material"); assert.match(t.last().text, /qaysi buyurtmaga/); assert.ok(!t.btns().some((b) => b.text.startsWith("Zafar") || /UV-/.test(b.text)));
  await t.tap("Bo'lib"); await t.tap("Aziz Mebel"); await t.tap("Dilshod"); await t.tap("Davom"); assert.match(t.last().text, /1 055 000[\s\S]*395 000/); await t.tap("Shunday yoz");
  const txs = alive(t, "uvix:transactions"); assert.equal(txs.reduce((a, x) => a + x.amount, 0), 1450000); assert.deepEqual(txs.map((x) => [x.category, x.relatedOrderId]).sort(), [["Material", "a"], ["Material", "b"]]);
  await t.tap("Bekor"); assert.equal(alive(t, "uvix:transactions").length, 0);
  await t.tap("Aziz Mebel"); assert.deepEqual(alive(t, "uvix:transactions").map((x) => [x.amount, x.relatedOrderId]), [[1450000, "a"]]);
});

test("kartadan chiqim: boshqa rasxod va javobsiz karta kechki eslatmada yo'q; material «Keyin» — bor", async () => {
  const t = setup({ "uvix:cardTx": { items: [CARD, { ...CARD, id: "k2" }, { ...CARD, id: "k3", amount: 90000 }] }, "uvix:orders": [O("a", "Aziz Mebel", 0)] });
  await t.cash.onCardOut(CARD); await t.tap("Boshqa rasxod"); await t.cash.onCardOut({ ...CARD, id: "k3", amount: 90000 });
  await t.cash.askTick(); assert.equal(t.dm.length, 0, "faqat material so'raladi");
  await t.cash.onCardOut({ ...CARD, id: "k2" }); await t.tap("Material"); await t.tap("Keyin"); assert.equal(alive(t, "uvix:transactions").length, 1, "rasxod yozilib qo'yiladi");
  t.at("2026-12-10T15:30:00Z"); await t.cash.askTick(); assert.match(t.dm.at(-1).text, /Ochiq qolganlar: 1 ta[\s\S]*Material/);
  await t.tapData(t.dm.at(-1).extra.reply_markup.inline_keyboard[0][0].callback_data); await t.tap("Umumiy"); t.at("2026-12-11T15:30:00Z"); const k = t.dm.length; await t.cash.askTick(); assert.equal(t.dm.length, k);
});

test("naqd material: yozilgach buyurtmasi so'raladi; «Umumiy»; taksi so'ramaydi", async () => {
  const t = setup({ "uvix:orders": [O("a", "Aziz Mebel", 0)] });
  await t.say("450.000 material"); assert.equal(alive(t, "uvix:transactions").length, 1); await t.tap("Aziz Mebel"); assert.equal(alive(t, "uvix:transactions")[0].relatedOrderId, "a");
  await t.say("-200 000 material"); await t.tap("Umumiy"); assert.match(t.last().text, /buyurtmaga bog'lanmadi/);
  await t.say("-30 000 taksi"); assert.doesNotMatch(t.last().text, /buyurtma/i);
});

test("materiali 3 kundan beri kutilayotgan buyurtma: faqat yangi to'lovlar, ko'pi bilan ikki marta, rahbarga", async () => {
  const t = setup({ "uvix:orders": [O("old", "Eski", 0)] }, { now: "2026-12-10T15:30:00Z" });
  t.set("uvix:orders", [...t.read("uvix:orders"), O("n", "Yangi ish", 0, { date: "2026-12-10", payments: [{ id: "q", amount: 1000000, date: "2026-12-10", paymentType: "karta", fact: {} }] })]);
  const run = async (d) => { t.at(`2026-12-${d}T15:30:00Z`); const k = t.dm.length; await t.cash.askTick(); return t.dm.slice(k); };
  assert.equal((await run(12)).length, 0); const a = await run(13); assert.deepEqual(a.map((x) => x.id), ["adm"]); assert.match(a[0].text, /Yangi ish/); assert.doesNotMatch(a[0].text, /Eski/);
  await t.tapData(a[0].extra.reply_markup.inline_keyboard[0][0].callback_data); assert.ok(t.read("uvix:orders")[1].matNone); await t.tap("Bekor"); assert.ok(!t.read("uvix:orders")[1].matNone);
  assert.equal((await run(14)).length, 1); assert.equal((await run(15)).length, 0);
});

test("ruxsat: operator yozolmaydi; menejer faqat o'z yo'nalishini ko'radi; guruhda rasmli oyna tugmasi yo'q", async () => {
  const t = setup({ "uvix:orders": [O("a", "Aziz Mebel", 600000), O("b", "Onyx Mijoz", 700000, { subcategory: "UVONYX" })] });
  await t.say("+600 000", "op"); assert.equal(t.read("uvix:transfers").length, 0); assert.match(t.last().text, /faqat rahbar/);
  await t.say("+600 000", "mgr"); assert.ok(t.btns().some((b) => b.text.startsWith("Onyx"))); assert.ok(!t.btns().some((b) => b.text.startsWith("Aziz")));
  const stolen = t.btns()[0].callback_data; await t.tapData(stolen, "adm"); assert.match(t.last().text, /boshqa xodimga/);
  await t.cash.handle({ group: true, empId: "adm", chatId: "-5", message: { text: "+600 000" } }); assert.match(t.last().text, /Kimdan/); assert.ok(!t.btns().some((b) => b.web_app));
});

test("rasmli oyna API: egasiga, guruhlangan; tanlansa bot davom etadi; begona va yopilgan savol rad", async () => {
  const t = setup({ "uvix:orders": [O("a", "Aziz Mebel", 600000), O("c", "Kamron", 0)] });
  await t.say("+600 000"); const id = t.read("uvix:cashAsk").items[0].id, G = "GET /api/kassa/ask/:id", P = "POST /api/kassa/ask/:id/pick", params = { id };
  const r = await t.call(G, { params }); assert.deepEqual(r.data.groups.map((g) => [g.title, g.items[0].name]), [["Qarzi bor", "Aziz Mebel"], ["Boshqalar", "Kamron"]]);
  assert.equal((await t.call(G, { params, user: EMPS[1] })).code, 404); assert.equal((await t.call(G, { params, user: EMPS[2] })).code, 403);
  assert.equal((await t.call(P, { params, body: { v: "a:yoq" } })).code, 404);
  assert.equal((await t.call(P, { params, body: { v: r.data.groups[0].items[0].v }, user: { ...EMPS[0], ro: true } })).code, 403);
  assert.equal((await t.call(P, { params, body: { v: r.data.groups[0].items[0].v } })).code, 200); assert.match(t.last().text, /Izoh\?/); await t.say("rahmat"); assert.equal(paid(t, "a"), 1600000);
  assert.equal((await t.call(G, { params })).code, 409);
  await t.say("300 000 material"); const mid = { id: t.read("uvix:cashAsk").items.at(-1).id }; assert.equal((await t.call(G, { params: mid })).data.mode, "mat");
  assert.equal((await t.call(P, { params: mid, body: { v: "o:c" } })).code, 200); assert.equal(alive(t, "uvix:transactions")[0].relatedOrderId, "c");
});

test("oylik naqd: «Kimga?» → «Bu nima?» → xodim nomiga; pul yozgan odamning kassasidan; ismi yozilsa so'ramaydi", async () => {
  const t = setup();
  await t.say("avans 500 000"); assert.match(t.last().text, /Avans.*500 000.*Kimga\?/s); assert.equal(t.read("uvix:transactions").length, 0); await t.tap("Sardor");
  let [x] = t.read("uvix:transactions"); assert.deepEqual([x.category, x.subcategory, x.employeeId, x.line, x.paidFrom, x.amount], ["Xodimlar", "Avans", "sar", "UVONYX", "UVIXPRINT", 500000]); assert.match(t.last().text, /Sardor dekabrda jami oldi: <b>500 000/);
  await t.say("oylik 2.000.000 Sardor"); assert.match(t.last().text, /jami oldi: <b>2 500 000/);
  await t.say("1 000 000"); await t.tap("Xodimga berdim"); await t.say("jas"); await t.tap("Bonus"); [x] = t.read("uvix:transactions"); assert.deepEqual([x.employeeId, x.subcategory], ["jas", "Bonus"]);
  await t.say("-70 000 avans"); await t.tap("Xodimsiz"); assert.equal(t.read("uvix:transactions")[0].employeeId, undefined);
  await t.say("avans 90 000"); await t.tap("Bekor"); assert.equal(t.read("uvix:transactions").length, 4);
});

test("oy yakuni: karta orqali berilgani ham jamida; matn ko'rsatiladi, faqat rahbar bosganda, har kimga o'ziniki", async () => {
  const tx = (id, e, sub, d, a, x = {}) => ({ id, type: "chiqim", category: "Xodimlar", subcategory: sub, employeeId: e, date: d, amount: a, paymentType: "naqd", createdAt: d, ...x });
  const t = setup({ "uvix:transactions": [tx("1", "sar", "Avans", "2026-12-05", 500000), tx("2", "sar", "Oylik", "2026-12-30", 2000000, { paymentType: "karta" }), tx("3", "jas", "Oylik", "2026-12-30", 1000000), tx("4", "op", "Oylik", "2026-12-30", 900000), tx("5", "sar", "Oylik", "2026-11-30", 7), tx("6", null, "Avans", "2026-12-01", 100), tx("7", "sar", "Bonus", "2026-12-02", 55, { deletedAt: "x" })] }, { now: "2026-12-31T15:30:00Z" });
  await t.cash.askTick(); assert.deepEqual(t.dm.map((x) => x.id), ["adm"]); assert.match(t.dm[0].text, /Dekabr tugadi/); t.dm.length = 0;
  await t.say("oylik"); assert.match(t.last().text, /Aziza: <b>900 000<\/b> · Telegrami ulanmagan[\s\S]*Sardor: <b>2 500 000[\s\S]*Xodimi yozilmagan: 1 ta/); assert.ok(!t.btns().some((b) => b.text.includes("Aziza")));
  await t.tap("Sardor"); assert.match(t.last().text, /5-dekabr, avans: 500 000\n30-dekabr, oylik: 2 000 000\n\nJami: <b>2 500 000/); assert.doesNotMatch(t.last().text, /Jasur/); assert.equal(t.dm.length, 0, "bosilmaguncha ketmaydi");
  const old = t.last(); t.set("uvix:transactions", [...t.read("uvix:transactions"), tx("8", "sar", "Bonus", "2026-12-31", 300000)]);
  await t.tap("Yuborish"); assert.equal(t.dm.length, 0, "summa o'zgargan — qayta ko'rsatiladi"); assert.match(t.last().text, /o'zgargan[\s\S]*2 800 000/); await t.tap("Yuborish");
  assert.deepEqual(t.dm.map((x) => x.id), ["sar"]); await t.tap("Yuborish", "adm", old); assert.equal(t.dm.length, 1, "ikki marta ketmaydi");
  await t.say("oylik"); assert.match(t.last().text, /Sardor.*yuborilgan/); await t.tap("Jasur"); await t.tap("Yuborish"); assert.match(t.last().text, /Yetib bormadi: Jasur/); await t.say("/oylik"); assert.doesNotMatch(t.last().text, /Jasur.*yuborilgan/);
  await t.say("/oylik", "mgr"); assert.match(t.last().text, /faqat rahbarga/); await t.tapData("cb:p:l:2026-12", "mgr"); assert.match(t.last().text, /faqat rahbarga/);
  await t.cash.handle({ group: true, empId: "adm", chatId: "-5", message: { text: "/oylik" } }); assert.match(t.last().text, /shaxsiy chatda/);
});

test("splitByArea: jami aynan, kvadrati yo'q bo'lsa teng", () => {
  for (const [s, a] of [[1450000, [12, 4.5]], [100001, [1, 2, 3]], [7, [5, 1]], [900000, [0, 3]]]) { const r = splitByArea(s, a); assert.equal(r.reduce((x, y) => x + y, 0), s); assert.ok(r.every((x) => x > 0), JSON.stringify(r)); }
});

test("o'zidan o'zi xabar faqat rahbarga boradi: menejerning ochiq savoli kechqurun unga yuborilmaydi", async () => {
  const t = setup(); await t.say("+600 000", "mgr"); await t.tap("Keyin", "mgr"); t.dm.length = 0;
  await t.cash.askTick(); assert.equal(t.dm.length, 0);
  t.set("uvix:leads", [{ id: "l9", customer: "Nodir", source: "Kassa boti", askEmp: "mgr" }]); const k = t.msgs.length;
  await t.cash.onUnknownChat("99", { name: "Nodir" }); assert.equal(t.msgs.length, k);
});

test("«Materiali bormi?»: to'lovdan keyin bir xil savol; Bor → nechi pul; Hali bilmayman; Yo'q; Keyin; bekor", async () => {
  const pay = async (t, id) => { await t.say("+300 000"); await t.tap(id); await t.tap("Izohsiz"); }, ord = (t) => t.read("uvix:orders")[0], mk = (x) => setup({ "uvix:orders": [O("a", "Aziz Mebel", 600000, x)] });
  let t = mk(); await pay(t, "Aziz Mebel"); assert.match(t.matQ().text, /Aziz Mebel/); assert.deepEqual(t.btns(t.matQ()).map((b) => b.text), ["Bor", "Yo'q", "Keyin aytaman"]);
  await t.tap("Bor", "adm", t.matQ()); assert.match(t.last().text, /nechi pul/); await t.say("600.000"); assert.equal(ord(t).materialSum, 600000); assert.ok(ord(t).matHas && ord(t).matAt);
  assert.equal(alive(t, "uvix:transactions").length, 0, "Pulda chiqim yozilmaydi"); await t.tap("Bekor"); assert.deepEqual([ord(t).materialSum || 0, ord(t).matHas], [0, undefined]);
  t = mk(); await pay(t, "Aziz Mebel"); await t.tap("Bor", "adm", t.matQ()); await t.tap("Hali bilmayman"); assert.ok(ord(t).matHas && !ord(t).materialSum); const k = t.msgs.length; await pay(t, "Aziz Mebel"); assert.ok(!t.msgs.slice(k).some((m) => /materiali bormi/.test(m.text)), "«bor» deyilgan — qayta so'ralmaydi");
  t = mk(); await pay(t, "Aziz Mebel"); await t.tap("Yo'q", "adm", t.matQ()); assert.ok(ord(t).matNone); await t.tap("Bekor"); assert.ok(!ord(t).matNone);
  t = mk(); await pay(t, "Aziz Mebel"); await t.tap("Keyin aytaman", "adm", t.matQ()); assert.ok(!ord(t).matNone && !ord(t).matHas);
  t = mk({ matNone: { at: "x" } }); await pay(t, "Aziz Mebel"); assert.equal(t.matQ(), undefined);
  t = mk(); await pay(t, "Aziz Mebel"); await t.tap("Bor", "adm", t.matQ()); await t.say("taksi 30 000"); assert.ok(!ord(t).materialSum, "boshqa yozuv summa deb olinmaydi");
});
test("bir joyda berilgan javob hammasiga asos: CRMdagi javobni botdagi eski tugma va «Bekor» bosmaydi", async () => {
  const pay = async (t) => { await t.say("+300 000"); await t.tap("Aziz Mebel"); await t.tap("Izohsiz"); }, ord = (t) => t.read("uvix:orders")[0], { setMaterial } = breq("./order-material.js");
  const mk = () => setup({ "uvix:orders": [O("a", "Aziz Mebel", 900000)] }), crm = (t, body, at = "2099-01-01T00:00:00Z") => { const os = t.read("uvix:orders"); setMaterial(os[0], body, { by: "CRM", at }); t.set("uvix:orders", os); };
  for (const [body, re] of [[{ state: "none" }, /kerak emas/], [{ state: "sum", amount: 600000 }, /600 000/], [{ state: "has" }, /summasi keyin/]]) {
    for (const label of ["Yo'q", "Bor"]) {
      const t = mk(); await pay(t); const q = t.matQ(); crm(t, body); const was = JSON.stringify(ord(t));
      await t.tap(label, "adm", q); assert.match(t.last().text, /javob berilgan/); assert.match(t.last().text, re); assert.equal(JSON.stringify(ord(t)), was);
      await pay(t); assert.equal(t.msgs.filter((m) => /materiali bormi\?/.test(m.text || "")).length, 1, "boshqa joyda javob berilgan — qayta so'ralmaydi");
    }
  }
  let t = mk(); await pay(t); await t.tap("Bor", "adm", t.matQ()); crm(t, { state: "none" }); await t.say("600 000"); assert.ok(ord(t).matNone && !ord(t).materialSum); assert.match(t.last().text, /javob berilgan/); // summa yozilayotganda CRMda javob berildi
  t = mk(); await pay(t); await t.tap("Yo'q", "adm", t.matQ()); crm(t, { state: "sum", amount: 5 }); await t.tap("Bekor"); assert.equal(ord(t).materialSum, 5); assert.match(t.last().text, /bekor qilinmadi/);
});
test("material summasi yozilgan ishga xarid bog'lansa — ikki marta sanalmaydi; summasi yo'q bo'lsa kechqurun so'raladi", async () => {
  const { materialOf } = breq("./order-material.js"), t = setup({ "uvix:orders": [O("a", "Aziz Mebel", 0, { materialSum: 600000, matHas: { at: "2026-12-09T10:00:00Z" } })] });
  await t.say("450.000 material"); await t.tap("Aziz Mebel"); assert.deepEqual(materialOf(t.read("uvix:orders")[0], t.read("uvix:transactions")).sum, 450000);
  const e = setup({}, { now: "2026-12-10T15:30:00Z" }); e.cash.askTick && e.set("uvix:orders", [O("n", "Yangi ish", 0, { date: "2026-12-10", matHas: { at: "2026-12-10T10:00:00Z" }, payments: [{ id: "q", amount: 1000000, date: "2026-12-10", paymentType: "karta", fact: {} }] })]);
  e.at("2026-12-12T15:30:00Z"); await e.cash.askTick(); assert.equal(e.dm.length, 0); e.at("2026-12-13T15:30:00Z"); await e.cash.askTick(); assert.match(e.dm[0].text, /summasi yozilmagan/);
  await e.tapData(e.dm[0].extra.reply_markup.inline_keyboard[0][0].callback_data); await e.say("1,5 mln"); assert.equal(e.read("uvix:orders")[0].materialSum, 1500000);
});

// ---------- Mini-ilova (/tg/kassa, cash-app.js): botning o'z qoidalari bilan yozadi ----------
const appCall = (t, name, body, user = EMPS[0]) => t.call(`POST /api/kassa/app/${name}`, { body, user });
const home = async (t, user = EMPS[0]) => (await t.call("GET /api/kassa/app", { user, body: undefined })).data;
const strip = (x) => JSON.stringify(x, (k, v) => (["id", "createdAt", "batchId", "via", "source", "comment", "at", "incomeId", "splitFrom", "editedAt", "paymentId", "restId"].includes(k) ? undefined : v));

test("ilova: kirim botdagi bilan bir xil yozuv beradi, «Bekor» hammasini qaytaradi", async () => {
  const init = { "uvix:leads": [{ id: "l1", customer: "Aziz Mebel", telegramChatId: "77" }], "uvix:orders": [O("a", "Aziz Mebel", 300000, { leadId: "l1" })] };
  const t = setup(init), c = setup(init);
  await c.say("+500 000"); await c.tap("Aziz"); await c.say("avans");
  const r = await appCall(t, "income", { amount: 500000, line: "UVIXPRINT", key: "c:77", note: "avans", op: "x1" }); assert.equal(r.code, 200, JSON.stringify(r.data));
  assert.match(r.data.text, /yopildi\nHisobida turibdi: 200 000/); assert.equal(paid(t, "a"), 1300000);
  assert.equal(strip(t.read("uvix:transfers")), strip(c.read("uvix:transfers"))); assert.equal(strip(t.read("uvix:orders")[0].payments.map(({ fact, ...p }) => p)), strip(c.read("uvix:orders")[0].payments.map(({ fact, ...p }) => p)));
  assert.equal((await appCall(t, "income", { amount: 500000, line: "UVIXPRINT", key: "c:77", note: "avans", op: "x1" })).data.id, r.data.id); assert.equal(paid(t, "a"), 1300000, "takror yuborilgan bosish ikkinchi marta yozmaydi");
  const h = await home(t); assert.equal(h.in, 500000); assert.deepEqual(h.entries.map((e) => [e.title, e.amount]).sort(), [["Aziz Mebel", 200000], ["Aziz Mebel", 300000]]);
  assert.equal((await appCall(t, "undo", { id: r.data.id })).code, 200); assert.equal(paid(t, "a"), 1000000); assert.equal(alive(t, "uvix:transfers").length, 0); assert.deepEqual(t.read("uvix:incomeHold"), {});
  assert.equal((await home(t)).open.length, 0, "ilovada bekor qilingan yozuv ochiq savolga aylanmaydi"); assert.equal((await appCall(t, "undo", { id: r.data.id })).code, 409);
});

test("ilova: bir nechta qarzda ish tanlatiladi; yangi mijoz, raqami bor bo'lsa to'xtaydi; 5 daqiqadan keyin bekor bo'lmaydi", async () => {
  const t = setup({ "uvix:leads": [{ id: "l1", customer: "Aziz Mebel", phone: "+998901234512" }], "uvix:orders": [O("a", "Aziz Mebel", 300000, { leadId: "l1" }), O("b", "Aziz Mebel", 200000, { leadId: "l1" })] });
  const who = (await t.call("GET /api/kassa/app/who", { user: EMPS[0] })); assert.equal(who.code, 400);
  assert.equal((await appCall(t, "income", { amount: 500000, key: "l:l1" })).code, 400); assert.equal(t.read("uvix:transfers").length, 0);
  assert.equal((await appCall(t, "income", { amount: 500000, key: "l:l1", orderIds: ["zz"] })).code, 409);
  assert.equal((await appCall(t, "income", { amount: 500000, key: "l:l1", orderIds: ["a", "b"] })).code, 200); assert.deepEqual([paid(t, "a"), paid(t, "b")], [1300000, 1200000]);
  const dup = await appCall(t, "income", { amount: 100000, name: "Rustam", phone: "90 123 45 12" }); assert.equal(dup.data.error, "exists");
  const n = await appCall(t, "income", { amount: 100000, name: "Nodir", phone: "907001122", note: "avans" }); assert.equal(n.code, 200); assert.equal(t.read("uvix:leads")[0].phone, "+998907001122"); assert.match(n.data.text, /Hisobida turibdi/);
  t.at("2026-12-09T15:40:00Z"); assert.equal((await appCall(t, "undo", { id: n.data.id })).data.error, "expired");
});

test("ilova: botda ochiq qolgan savolga ilovada javob berilsa, botda yopiladi va aksincha", async () => {
  const t = setup({ "uvix:orders": [O("a", "Aziz Mebel", 600000)], "uvix:cardTx": { items: [CARD] } });
  await t.say("+600 000"); const ask = t.last(); let h = await home(t); assert.deepEqual(h.open.map((x) => [x.kind, x.sum]), [["in", 600000]]);
  const r = await appCall(t, "income", { ask: h.open[0].id, key: "n:aziz mebel" }); assert.equal(r.code, 200, JSON.stringify(r.data)); assert.equal(paid(t, "a"), 1600000);
  assert.match(t.last().text, /kassa ilovasida belgilandi/); assert.equal(t.last().message_id, 2); assert.equal((await home(t)).open.length, 0);
  await t.tap("Aziz", "adm", ask); assert.match(t.last().text, /javob berib bo'lingan/); assert.equal(paid(t, "a"), 1600000);
  assert.equal((await appCall(t, "undo", { id: r.data.id })).code, 200); h = await home(t); assert.equal(h.open.length, 1, "botning savoli yana ochiladi"); assert.equal(alive(t, "uvix:transfers").length, 0);
  await t.tap("Aziz", "adm", ask); await t.tap("Izohsiz"); assert.equal(paid(t, "a"), 1600000); assert.equal((await appCall(t, "income", { ask: h.open[0].id, key: "n:aziz mebel" })).data.error, "answered");
  await t.cash.onCardOut(CARD); assert.equal((await home(t)).open.length, 0, "karta chiqimi material deyilmaguncha ochiq qolgan emas"); await t.tap("Material"); await t.tap("Keyin");
  h = await home(t); assert.equal(h.open[0].card, true); const m = await appCall(t, "material", { ask: h.open[0].id, parts: [{ id: "a", amount: 1450000 }] }); assert.equal(m.code, 200, JSON.stringify(m.data));
  assert.deepEqual(alive(t, "uvix:transactions").map((x) => [x.amount, x.relatedOrderId, x.paymentType]), [[1450000, "a", "karta"]]);
});

test("ilova: «Bu nima?» savoli — material, xodim, boshqa; bekor qilinsa savol qaytadi", async () => {
  const t = setup({ "uvix:orders": [O("a", "Aziz Mebel", 0, { area: 12 }), O("b", "Dilshod", 0, { area: 4 })] });
  const ids = async () => (await home(t)).open.map((x) => x.id);
  await t.say("1 600 000"); const [id] = await ids();
  assert.equal((await appCall(t, "material", { ask: id, parts: [{ id: "a", amount: 1000000 }] })).code, 400);
  const m = await appCall(t, "material", { ask: id, parts: [{ id: "a", amount: 1200000 }, { id: "b", amount: 400000 }] }); assert.equal(m.code, 200, JSON.stringify(m.data)); assert.equal(alive(t, "uvix:transactions").length, 2); assert.deepEqual(await ids(), []);
  await appCall(t, "undo", { id: m.data.id }); assert.equal(alive(t, "uvix:transactions").length, 0); assert.deepEqual(await ids(), [id]);
  const w = await appCall(t, "wage", { ask: id, empId: "sar", sub: "Avans" }); assert.match(w.data.text, /Dekabrda jami oldi: 1 600 000/); const tx = alive(t, "uvix:transactions")[0]; assert.deepEqual([tx.employeeId, tx.category, tx.line, tx.paidFrom], ["sar", "Xodimlar", "UVONYX", "UVIXPRINT"]);
  await appCall(t, "undo", { id: w.data.id }); assert.equal(alive(t, "uvix:transactions").length, 0); assert.deepEqual(await ids(), [id]);
  const s = await appCall(t, "skip", { ask: id }); assert.deepEqual(await ids(), []); await appCall(t, "undo", { id: s.data.id }); assert.deepEqual(await ids(), [id]);
});

test("ilova: rasxod turlari CRM turkumiga tushadi; taksi so'ralmaydi; izohi material bo'lsa buyurtmasi so'raladi", async () => {
  const t = setup({ "uvix:categories": { Material: ["Boshqa material"], Logistika: ["Taxi"], Ijara: ["Sex", "Ofis"], Boshqa: ["Boshqa", "Obed"] } });
  const go = async (type, note) => (await appCall(t, "expense", { amount: 50000, type, note })).data;
  await go("Taksi", "ustaga"); await go("Ijara", "ofis"); await go("Ovqat", "jamoaga"); assert.equal((await home(t)).open.length, 0);
  assert.deepEqual(t.read("uvix:transactions").map((x) => [x.category, x.subcategory, x.note]).reverse(), [["Logistika", "Taxi", "ustaga"], ["Ijara", "Ofis", "ofis"], ["Boshqa", "Obed", "ovqat, jamoaga"]]);
  const p = await go("Boshqa", "plyonka"); assert.deepEqual((await home(t)).open.map((x) => x.kind), ["mat"]); await appCall(t, "undo", { id: p.id }); assert.equal((await home(t)).open.length, 0);
  assert.equal((await appCall(t, "expense", { amount: 50000, type: "zzz" })).code, 400); assert.equal((await appCall(t, "expense", { amount: 50000, type: "Taksi", date: "2026-01-01" })).code, 400);
  const e = (await home(t)).entries; assert.deepEqual(e.map((x) => x.pic).sort(), ["Ijara", "Ovqat", "Taksi"]);
});

test("ilova: materiali kutilayotgan ish va ruxsatlar", async () => {
  const t = setup({}, { now: "2026-12-10T15:30:00Z" }); t.set("uvix:orders", [O("n", "Yangi ish", 0, { date: "2026-12-10", payments: [{ id: "q", amount: 1000000, date: "2026-12-10", paymentType: "karta", fact: {} }] })]);
  t.at("2026-12-14T09:00:00Z"); assert.deepEqual((await home(t)).open.map((x) => [x.kind, x.title]), [["wait", "Yangi ish"]]);
  const r = await appCall(t, "has", { id: "n", state: "none" }); assert.ok(t.read("uvix:orders")[0].matNone); assert.equal((await home(t)).open.length, 0); await appCall(t, "undo", { id: r.data.id }); assert.ok(!t.read("uvix:orders")[0].matNone);
  for (const u of [EMPS[2], EMPS[4]]) { assert.equal((await appCall(t, "income", { amount: 1000, name: "X" }, u)).code, 403); assert.equal((await t.call("GET /api/kassa/app", { user: u })).code, 403); }
  assert.equal((await appCall(t, "income", { amount: 1000, name: "X" }, { ...EMPS[0], ro: true })).code, 403); assert.equal((await appCall(t, "expense", { amount: 1000, type: "Taksi", line: "UVIXPRINT" }, EMPS[1])).code, 403, "menejer faqat o'z kassasiga");
  assert.equal((await appCall(t, "undo", { id: r.data.id }, EMPS[1])).code, 404);
  assert.equal((await t.call("GET /api/kassa/app/staff", { user: EMPS[1] })).data.items[0].total, null, "oylik jami faqat rahbarga");
});

test("ilova: «Materiali bormi?» — bot va CRM bilan bitta qoida; bir joyda javob berilsa botdagi savol yopiladi", async () => {
  const mk = (x) => setup({ "uvix:orders": [O("a", "Aziz Mebel", 600000, x)] }), ord = (t) => t.read("uvix:orders")[0], pay = (t) => appCall(t, "income", { amount: 300000, key: "n:aziz mebel" });
  let t = mk(), r = await pay(t); assert.deepEqual(r.data.has.map((x) => [x.id, x.name]), [["a", "Aziz Mebel"]]);
  assert.equal((await appCall(t, "has", { id: "a", state: "sum" })).code, 400); assert.equal((await appCall(t, "has", { id: "a", state: "wait" })).code, 400);
  const s = await appCall(t, "has", { id: "a", state: "sum", amount: 250000 }), c = mk(); await c.say("+300 000"); await c.tap("Aziz Mebel"); await c.tap("Izohsiz"); await c.tap("Bor", "adm", c.matQ()); await c.say("250 000");
  const f = (o) => [o.materialSum, o.matHas, o.matNone, o.matAt]; assert.deepEqual(f(ord(t)), f(ord(c)), "botdagi javob bilan bir xil"); assert.equal(alive(t, "uvix:transactions").length, 0, "Pulda chiqim yozilmaydi");
  assert.equal((await pay(t)).data.has.length, 0, "javob berilgan — qayta so'ralmaydi");
  assert.equal((await appCall(t, "undo", { id: s.data.id })).code, 200); assert.deepEqual([ord(t).materialSum || 0, ord(t).matHas], [0, undefined]);
  t = mk(); await t.say("+300 000"); await t.tap("Aziz Mebel"); await t.tap("Izohsiz"); const q = t.matQ(); assert.equal((await appCall(t, "has", { id: "a", state: "none" })).code, 200); assert.ok(ord(t).matNone); assert.match(t.last().text, /kassa ilovasida belgilandi/);
  await t.tap("Bor", "adm", q); assert.match(t.last().text, /javob berib bo'lingan/); assert.ok(ord(t).matNone);
  // Ilova savoli ochiq turganda CRMda javob berildi: o'sha asos
  for (const x of [{ matNone: { at: "x" } }, { matHas: { at: "x" } }, { materialSum: 5 }]) { t = mk(x); const was = JSON.stringify(ord(t)), y = await appCall(t, "has", { id: "a", had: false, state: "sum", amount: 9 }); assert.deepEqual([y.code, JSON.stringify(ord(t)) === was], [409, true]); }
  t = mk({ matHas: { at: "x" } }); assert.equal((await appCall(t, "has", { id: "a", had: true, state: "sum", amount: 9 })).code, 200); assert.equal(ord(t).materialSum, 9);
  t = mk({ date: "2026-10-01" }); assert.equal((await pay(t)).data.has.length, 0, "eski ishning qarzida so'ralmaydi");
});
