// Mijozlarga javob boti (business-bot.js) — 2026-12-20 eskizi qoidalari. Telegram, Instagram, AI va qidiruv soxtalashtiriladi.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import crypto from "node:crypto";

const here = path.dirname(fileURLToPath(import.meta.url));
const breq = createRequire(path.resolve(here, "../../backend/package.json"));
const BB = breq("./business-bot.js");

const OWNER = 111, CLIENT = 555, CONN = "bc-1";
const INTRO = "Assalomu alaykum! Men UVIX'ning sun'iy intellekt yordamchisiman.";
const T0 = new Date("2026-12-21T10:00:00+05:00");

function setup({ db: dbInit = {}, search = null, aiReady = true, ig = false, lastContact = {}, hours = {}, owner = String(OWNER), admins = [], fail = null } = {}) {
  const db = { ...(owner ? { "uvix:bizBotCfg": { ownerId: owner } } : {}), ...dbInit };
  const calls = [];
  const igSent = [];
  let mid = 1000;
  let topicSeq = 77;
  const memberOf = (b) => (b.user_id === 4242000 ? { status: "administrator", can_manage_topics: true } : b.user_id === OWNER ? { status: "creator" } : { status: "left" });
  const clock = { t: T0 };
  const tg = async (method, body) => {
    calls.push({ method, body });
    if (fail && fail(method, body)) throw new Error("fetch failed");
    if (method === "createForumTopic") return { message_thread_id: topicSeq++ };
    if (method === "getMe") return { id: 4242000, username: "Mijozgajavob_bot" };
    if (method === "getChatMember") return memberOf(body);
    if (method === "sendMediaGroup") return body.media.map(() => ({ message_id: ++mid }));
    return { message_id: ++mid };
  };
  const ai = {
    status: () => ({ ready: aiReady, voice: aiReady }),
    extract: async (_s, user) => ({ text: `Chiroyli: ${JSON.parse(user).sherzod_aytdi}` }),
    transcribe: async () => "akrildan 3 kunda",
  };
  const igApi = ig ? { send: async (id, m) => { igSent.push({ id, ...m }); return { mid: `m${igSent.length}` }; } } : null;
  const bot = BB.createBusinessBot({
    read: (k, d) => (k in db ? JSON.parse(JSON.stringify(db[k])) : d),
    write: (k, v) => { db[k] = JSON.parse(JSON.stringify(v)); },
    tg, tgFile: async () => Buffer.from("x"), ai, ig: igApi, search,
    crm: { ...BB.createCrmLookup((k, d) => (k in db ? db[k] : d)), lastContactAt: (id) => lastContact[id] || 0 },
    hours, adminTgIds: () => admins,
    now: () => clock.t,
    sleep: async () => {},
  });
  const connect = () => bot.handleUpdate({ business_connection: { id: CONN, user: { id: OWNER, first_name: "Sherzod" }, user_chat_id: OWNER, is_enabled: true, rights: { can_reply: true, can_delete_sent_messages: true } } });
  const fromClient = (text, extra = {}, id = CLIENT, name = "Aziz") => bot.handleUpdate({ business_message: { business_connection_id: CONN, chat: { id, type: "private" }, from: { id, first_name: name }, text, ...extra } });
  const toClient = () => calls.filter((c) => c.body?.business_connection_id === CONN && c.method.startsWith("send"));
  const toOwner = () => calls.filter((c) => String(c.body?.chat_id) === String(OWNER));
  const clear = () => { calls.length = 0; };
  return { bot, db, calls, igSent, clock, connect, fromClient, toClient, toOwner, clear };
}
const allText = (calls) => calls.map((c) => [c.body?.text, c.body?.caption, ...(c.body?.media || []).map((m) => m.caption)].filter(Boolean).join(" ")).join("\n");

test("yangi mijoz salom bersa — salom va 5 mavzu tugmasi, faqat bir marta", async () => {
  const s = setup(); await s.connect(); s.clear();
  await s.fromClient("Assalomu alaykum");
  const out = s.toClient();
  assert.equal(out.length, 1);
  assert.equal(out[0].body.text, `${INTRO} UVIX Print'ga xush kelibsiz. Sizni nima qiziqtiryapti?`);
  const labels = out[0].body.reply_markup.inline_keyboard.flat().map((b) => b.text);
  assert.deepEqual(labels, ["Narx bilish", "Qilgan ishlarimiz", "Dizayn g'oyalari", "Manzil", "Ish vaqti"]);
  s.clear();
  await s.fromClient("salom");
  assert.equal(s.toClient().length, 0, "ikkinchi salomga menyu qayta chiqmaydi");
});

test("oldin yozgan mijozga bot yozmaydi, xabar sizga keladi (Eski mijoz / Ochiq buyurtma)", async () => {
  const s = setup({ db: {
    "uvix:telegramContacts": { [CLIENT]: { name: "Aziz" } },
    "uvix:leads": [{ id: "L1", telegramChatId: "777" }],
    "uvix:orders": [{ id: "O1", leadId: "L1", prodStage: "printing" }],
  }, lastContact: { [CLIENT]: T0.getTime() - 3 * 24 * 3600 * 1000 } });
  await s.connect(); s.clear();
  await s.fromClient("Assalomu alaykum, bizning ish qachon tayyor?");
  assert.equal(s.toClient().length, 0);
  assert.match(allText(s.toOwner()), /Eski mijoz/);
  assert.match(allText(s.toOwner()), /Bot mijozga hech narsa yozmadi/);
  s.clear();
  await s.fromClient("Salom, ish qachon tayyor?", {}, 777, "Dilnoza");
  assert.equal(s.toClient().length, 0);
  assert.match(allText(s.toOwner()), /Ochiq buyurtma/);
  s.clear();
  await s.fromClient("yana bir savol", {}, 777, "Dilnoza");
  assert.equal(s.toOwner().length, 0, "suhbat davom etsa — 3 soatda bir marta");
});

test("narx va muddatni bot o'zi aytmaydi, sizga «Narx so'radi» bilan keladi", async () => {
  const s = setup(); await s.connect(); s.clear();
  await s.fromClient("Assalomu alaykum. 1x2 metr banner qancha turadi?");
  const t = s.toClient()[0].body.text;
  assert.equal(t, `${INTRO} Narxini hozir aniqlab aytamiz.`);
  assert.doesNotMatch(t, /\d/);
  assert.match(allText(s.toOwner()), /Narx so'radi/);
  assert.equal(s.bot.summary().waiting[0].price, true);
});

test("«qila olasizmi?» — ma'lum ishga «Ha, qilib beramiz», noma'lumiga «aniqlab aytaman»; «qila olmaymiz» hech qachon", async () => {
  const s = setup(); await s.connect(); s.clear();
  await s.fromClient("Akril harflar qilasizlarmi?");
  assert.equal(s.toClient()[0].body.text, `${INTRO} Ha, qilib beramiz. Muddati va narxini hozir aniqlab aytaman.`);
  s.clear();
  await s.fromClient("Endi peshtoq ham qilasizlarmi?");
  assert.equal(s.toClient()[0].body.text, "Ha, qilib beramiz. Muddati va narxini hozir aniqlab aytaman.", "tanishtirish faqat birinchi xabarda");
  s.clear();
  await s.fromClient("Mebel ham qilasizlarmi?", {}, 556, "Malika");
  assert.match(s.toClient()[0].body.text, /aniqlab aytaman/);
  assert.match(allText(s.toOwner()), /Aniqlash kerak/);
  s.clear();
  await s.fromClient("Uyimni yuvish xizmati bormi?", {}, 557, "Jasur");
  assert.equal(s.toClient()[0].body.text, `${INTRO} Buni hozir aniqlab aytaman.`, "«uv» so'z ichida mos kelmaydi");
  assert.doesNotMatch(allText(s.calls), /qila olmaymiz|qilmaymiz/i);
});

test("rasm yuborsa — mijozga qisqa javob, sizga rasm va tugmalar", async () => {
  const s = setup(); await s.connect(); s.clear();
  await s.fromClient(undefined, { caption: "Shunaqa yozuv qilib berasizmi? Eni 2 metr.", photo: [{ file_id: "small" }, { file_id: "big" }] });
  assert.equal(s.toClient()[0].body.text, `${INTRO} Ha, qilib beramiz. Muddati va narxini hozir aniqlab aytaman.`);
  const n = s.calls.find((c) => c.method === "sendPhoto" && String(c.body.chat_id) === String(OWNER));
  assert.equal(n.body.photo, "big");
  assert.deepEqual(n.body.reply_markup.inline_keyboard[0].map((b) => b.text), ["Javob berish", "Keyinroq"]);
  assert.match(n.body.caption, /Mijozga ketdi/);
});

test("sizning javobingiz chiroyli qilib mijozga ketadi va qaytarib olsa bo'ladi", async () => {
  const s = setup(); await s.connect();
  await s.fromClient("Rasm bor, yozuv qilasizlarmi?");
  s.clear();
  await s.bot.handleUpdate({ callback_query: { id: "q1", from: { id: OWNER }, data: `bb:r:tg:${CLIENT}`, message: { message_id: 1, chat: { id: OWNER } } } });
  assert.match(allText(s.toOwner()), /javobingizni yozing/);
  s.clear();
  await s.bot.handleUpdate({ message: { chat: { id: OWNER, type: "private" }, from: { id: OWNER }, text: "ha qilamiz 3 kunda" } });
  const sent = s.toClient()[0];
  assert.equal(sent.body.text, "Chiroyli: ha qilamiz 3 kunda");
  const conf = s.toOwner().find((c) => /nomingizdan ketdi/.test(c.body.text));
  const undo = conf.body.reply_markup.inline_keyboard[0][0];
  assert.equal(undo.text, "Qaytarib olish");
  assert.equal(s.bot.summary().waiting.length, 0);
  s.clear();
  await s.bot.handleUpdate({ callback_query: { id: "q2", from: { id: OWNER }, data: undo.callback_data, message: { message_id: 9, chat: { id: OWNER } } } });
  const del = s.calls.find((c) => c.method === "deleteBusinessMessages");
  assert.deepEqual(del.body, { business_connection_id: CONN, message_ids: [Number(undo.callback_data.split(":")[2])] });
});

test("ovozli javob matnga o'giriladi; bildirishnomaga reply qilsa ham bo'ladi; begona odam tugmani bosolmaydi", async () => {
  const s = setup(); await s.connect();
  await s.fromClient("Peshtoq qilasizlarmi?");
  const notifId = Number(Object.entries(s.bot.state().notif).find(([, k]) => k === `tg:${CLIENT}`)[0]);
  s.clear();
  await s.bot.handleUpdate({ message: { chat: { id: OWNER, type: "private" }, from: { id: OWNER }, voice: { file_id: "v1" }, reply_to_message: { message_id: notifId } } });
  assert.equal(s.toClient()[0]?.body.text, "Chiroyli: akrildan 3 kunda");
  s.clear();
  await s.bot.handleUpdate({ callback_query: { id: "q3", from: { id: 999 }, data: `bb:r:tg:${CLIENT}`, message: { message_id: 1, chat: { id: 999 } } } });
  assert.equal(s.toOwner().length, 0);
});

test("siz mijoz chatida o'zingiz yozsangiz, bot shu mijozga boshqa yozmaydi; 24 soatdan keyin ham jim", async () => {
  const s = setup(); await s.connect();
  await s.fromClient("Assalomu alaykum");
  await s.bot.handleUpdate({ business_message: { business_connection_id: CONN, chat: { id: CLIENT, type: "private" }, from: { id: OWNER }, text: "Salom, ayting" } });
  s.clear();
  await s.fromClient("Narxi qancha?");
  assert.equal(s.toClient().length, 0);
  const s2 = setup(); await s2.connect();
  await s2.fromClient("Assalomu alaykum");
  s2.clock.t = new Date(T0.getTime() + 25 * 3600 * 1000);
  s2.clear();
  await s2.fromClient("Yana salom, narxi qancha?");
  assert.equal(s2.toClient().length, 0);
  assert.match(allText(s2.toOwner()), /Eski mijoz/);
});

test("manzil: saqlangan bo'lsa aytadi, bo'lmasa «aniqlab aytaman» va sizga", async () => {
  const s = setup(); await s.connect();
  await s.fromClient("Assalomu alaykum");
  s.clear();
  await s.bot.handleUpdate({ callback_query: { id: "a", from: { id: CLIENT }, data: "bc:m:addr", message: { business_connection_id: CONN, chat: { id: CLIENT } } } });
  assert.equal(s.toClient()[0].body.text, "Manzilni hozir aniqlab aytaman.");
  await s.bot.handleUpdate({ message: { chat: { id: OWNER, type: "private" }, from: { id: OWNER }, text: "/manzil Chilonzor 5" } });
  s.clear();
  await s.bot.handleUpdate({ callback_query: { id: "b", from: { id: CLIENT }, data: "bc:m:addr", message: { business_connection_id: CONN, chat: { id: CLIENT } } } });
  assert.match(s.toClient()[0].body.text, /^Manzil: Chilonzor 5/);
});

test("dizayn: 5 uslub + «O'z fikringiz bormi?», g'oya bo'yicha 10 variant, raqam tanlansa sizga manbasi bilan", async () => {
  const variants = Array.from({ length: 10 }, (_, i) => ({ src: i < 4 ? "Adobe Stock" : i < 7 ? "Shutterstock" : "Pinterest (g'oya)", thumb: `https://img/${i + 1}.jpg`, page: `https://page/${i + 1}` }));
  const s = setup({ search: async () => variants }); await s.connect();
  await s.fromClient("Assalomu alaykum");
  s.clear();
  await s.bot.handleUpdate({ callback_query: { id: "d", from: { id: CLIENT }, data: "bc:m:design", message: { business_connection_id: CONN, chat: { id: CLIENT } } } });
  const [styles, own] = s.toClient();
  assert.deepEqual(styles.body.reply_markup.inline_keyboard.flat().map((b) => b.text), ["Abstrakt", "Tabiat", "Shahar", "Minimalizm", "Bolalar uchun"]);
  assert.equal(own.body.text, "O'z fikringiz bormi? Yozib yuboring, shunga qarab aniqlashtirib taklif beramiz.");
  s.clear();
  await s.fromClient("Dunyo xaritasi bo'lsin");
  const g = s.calls.find((c) => c.method === "sendMediaGroup");
  assert.equal(g.body.media.length, 10);
  assert.equal(g.body.media[6].caption, "7 · Shutterstock");
  s.clear();
  await s.fromClient("7");
  assert.equal(s.toClient()[0].body.text, "Zo'r, 7-variantni tanladingiz. O'lchamini kelishib, hozir aniqlab aytamiz.");
  assert.match(allText(s.toOwner()), /7-variantni tanladi · Shutterstock[\s\S]*https:\/\/page\/7/);
});

test("qidiruv sozlanmagan bo'lsa — mijozga «tayyorlab yuboramiz», sizga g'oyasi", async () => {
  const s = setup(); await s.connect();
  await s.fromClient("Do'konga chiroyli narsa kerak");
  s.clear();
  await s.fromClient("Dunyo xaritasi");
  assert.match(s.toClient()[0].body.text, /variantlarni tayyorlab yuboramiz/);
  assert.match(allText(s.toOwner()), /Mijoz g'oyasi: Dunyo xaritasi/);
});

test("qilgan ishlar: kanal forward bilan ulanadi, yangi rasmga bo'lim so'raladi, mijozga shu bo'limdan ko'rsatiladi", async () => {
  const s = setup(); await s.connect();
  await s.bot.handleUpdate({ message: { chat: { id: OWNER, type: "private" }, from: { id: OWNER }, forward_origin: { type: "channel", chat: { id: -100500, title: "UVIX ishlar" } } } });
  s.clear();
  await s.bot.handleUpdate({ channel_post: { chat: { id: -100500 }, photo: [{ file_id: "p1" }], caption: "Shisha stol" } });
  const ask = s.toOwner()[0];
  assert.match(ask.body.text, /shisha ishiga o'xshaydi/);
  const btn = ask.body.reply_markup.inline_keyboard.flat().find((b) => b.text === "Shisha (taxmin)");
  await s.bot.handleUpdate({ callback_query: { id: "p", from: { id: OWNER }, data: btn.callback_data, message: { message_id: 5, chat: { id: OWNER } } } });
  assert.equal(s.bot.state().portfolio.items[0].cat, "Shisha");
  await s.fromClient("Assalomu alaykum");
  s.clear();
  await s.bot.handleUpdate({ callback_query: { id: "w", from: { id: CLIENT }, data: "bc:m:works", message: { business_connection_id: CONN, chat: { id: CLIENT } } } });
  const menu = s.toClient()[0];
  assert.deepEqual(menu.body.reply_markup.inline_keyboard.flat().map((b) => b.text), ["Shisha"]);
  s.clear();
  await s.bot.handleUpdate({ callback_query: { id: "w2", from: { id: CLIENT }, data: menu.body.reply_markup.inline_keyboard[0][0].callback_data, message: { business_connection_id: CONN, chat: { id: CLIENT } } } });
  assert.ok(s.calls.find((c) => c.method === "sendPhoto" && c.body.photo === "p1"));
  assert.match(allText(s.toClient()), /Shisha ishlaridan namunalar/);
});

test("Instagram Direct: menyu tugma bo'lib ketadi, sizga alohida bo'limda keladi; siz Instagram'da yozsangiz bot jim", async () => {
  const s = setup({ ig: true }); await s.connect(); s.clear();
  await s.bot.handleInstagram({ sender: { id: "ig9" }, recipient: { id: "page" }, message: { mid: "x1", text: "Salom" } });
  assert.match(s.igSent[0].text, /xush kelibsiz/);
  assert.equal(s.igSent[0].buttons.length, 5);
  await s.bot.handleInstagram({ sender: { id: "ig9" }, recipient: { id: "page" }, message: { mid: "x2", text: "Narxi qancha?" } });
  const n = s.toOwner().find((c) => /Narx so'radi/.test(c.body.text || ""));
  assert.match(n.body.text, /\[Instagram\]/);
  assert.equal(n.body.message_thread_id, 77);
  await s.bot.handleInstagram({ sender: { id: "page" }, recipient: { id: "ig9" }, message: { mid: "own", is_echo: true, text: "Narxi 100" } });
  const before = s.igSent.length;
  await s.bot.handleInstagram({ sender: { id: "ig9" }, recipient: { id: "page" }, message: { mid: "x3", text: "Rahmat, manzil qayerda?" } });
  assert.equal(s.igSent.length, before);
});

test("ertalabki xulosa: kim yozdi, kim javob kutyapti, narx so'raganlar", async () => {
  const s = setup(); await s.connect();
  await s.fromClient("Narxi qancha?", {}, 1, "Dilnoza");
  await s.fromClient("Assalomu alaykum", {}, 2, "Bekzod");
  await s.bot.handleUpdate({ business_message: { business_connection_id: CONN, chat: { id: 2, type: "private" }, from: { id: OWNER }, text: "Salom" } });
  const sum = s.bot.summary();
  assert.equal(sum.total, 2);
  assert.deepEqual(sum.waiting.map((w) => w.name), ["Dilnoza"]);
  assert.match(s.bot.summaryText(sum), /2 kishi yozdi, 1 tasi javob kutyapti[\s\S]*Dilnoza.*\[Narx so'radi\]/);
  s.clear();
  s.clock.t = new Date("2026-12-22T08:31:00+05:00");
  await s.bot.tick();
  await s.bot.tick();
  assert.equal(s.toOwner().length, 1, "kuniga bir marta");
});

test("bot o'zi yuborgan xabar qaytib kelsa — e'tibor bermaydi; guruh xabarlari ham", async () => {
  const s = setup(); await s.connect(); s.clear();
  await s.bot.handleUpdate({ business_message: { business_connection_id: CONN, chat: { id: CLIENT, type: "private" }, from: { id: OWNER }, sender_business_bot: { id: 1 }, text: "x" } });
  await s.bot.handleUpdate({ business_message: { business_connection_id: CONN, chat: { id: -5, type: "group" }, from: { id: 9 }, text: "salom" } });
  assert.equal(s.calls.length, 0);
});

test("Meta imzosi tekshiriladi", () => {
  const raw = Buffer.from('{"a":1}');
  const sig = "sha256=" + crypto.createHmac("sha256", "s3").update(raw).digest("hex");
  assert.equal(BB.verifyMetaSignature(raw, sig, "s3"), true);
  assert.equal(BB.verifyMetaSignature(raw, sig, "boshqa"), false);
  assert.equal(BB.verifyMetaSignature(raw, sig, ""), false);
});

test("dizayn qidiruvi 10 tani manbalarga teng bo'ladi (4/3/3)", async () => {
  const asked = {};
  const fetchImpl = async (url) => {
    const u = new URL(url);
    if (u.host === "stock.adobe.io") { const n = Number(u.searchParams.get("search_parameters[limit]")); asked.adobe = n; return { ok: true, json: async () => ({ files: Array.from({ length: n }, (_, i) => ({ id: i, thumbnail_500_url: `https://a/${i}` })) }) }; }
    if (u.host === "api.shutterstock.com") { const n = Number(u.searchParams.get("per_page")); asked.ss = n; return { ok: true, json: async () => ({ data: Array.from({ length: n }, (_, i) => ({ id: i, assets: { preview: { url: `https://s/${i}` } } })) }) }; }
    const n = Number(u.searchParams.get("num")); asked.g = n; return { ok: true, json: async () => ({ items: Array.from({ length: n }, (_, i) => ({ link: `https://p/${i}` })) }) };
  };
  const search = BB.createDesignSearch({ env: { ADOBE_STOCK_API_KEY: "a", SHUTTERSTOCK_TOKEN: "s", GOOGLE_CSE_KEY: "g", GOOGLE_CSE_ID: "c" }, fetchImpl });
  const out = await search("world map", 10);
  assert.deepEqual(asked, { adobe: 4, ss: 3, g: 3 });
  assert.equal(out.length, 10);
  assert.equal(BB.createDesignSearch({ env: {} }), null);
});

const DAY = 24 * 3600 * 1000;
test("2 haftadan ko'p yozmagan eski mijozga faqat iliq salom (menyusiz), xabar sizga ham keladi", async () => {
  const s = setup({ db: { "uvix:telegramContacts": { [CLIENT]: { name: "Aziz" } } }, lastContact: { [CLIENT]: T0.getTime() - 20 * DAY } });
  await s.connect(); s.clear();
  await s.fromClient("Assalomu alaykum, yana bir ish bor edi");
  const out = s.toClient();
  assert.equal(out.length, 1);
  assert.equal(out[0].body.text, `${INTRO} Yaxshimisiz? Xabaringizni oldim, hozir javob beraman.`);
  assert.equal(out[0].body.reply_markup, undefined, "menyu yo'q");
  assert.match(allText(s.toOwner()), /Eski mijoz qaytdi[\s\S]*Mijozga ketdi: «Assalomu alaykum! Men UVIX'ning/);
  s.clear();
  await s.fromClient("Peshtoq kerak edi");
  assert.equal(s.toClient().length, 0, "salom bir marta, keyin jim");
});

test("ochiq buyurtmasi bor yoki yaqinda yozishgan eski mijozga — jim; muddatni /qaytish bilan o'zgartirsa bo'ladi", async () => {
  const s = setup({ db: {
    "uvix:telegramContacts": { [CLIENT]: { name: "Aziz" } },
    "uvix:leads": [{ id: "L1", telegramChatId: "777" }],
    "uvix:orders": [{ id: "O1", leadId: "L1", prodStage: "design" }],
  }, lastContact: { 777: T0.getTime() - 40 * DAY, [CLIENT]: T0.getTime() - 20 * DAY } });
  await s.connect();
  await s.bot.handleUpdate({ message: { chat: { id: OWNER, type: "private" }, from: { id: OWNER }, text: "/qaytish 30" } });
  s.clear();
  await s.fromClient("Salom, ish qachon tayyor?", {}, 777, "Dilnoza");
  assert.equal(s.toClient().length, 0, "ochiq buyurtma — jim");
  await s.fromClient("Salom");
  assert.equal(s.toClient().length, 0, "20 kun < 30 kun — jim");
  assert.match(allText(s.toOwner()), /Ochiq buyurtma[\s\S]*Eski mijoz/);
});

test("siz yozgan javobga hech narsa qo'shilmaydi", async () => {
  const s = setup(); await s.connect();
  await s.fromClient("Assalomu alaykum");
  await s.bot.handleUpdate({ callback_query: { id: "q", from: { id: OWNER }, data: `bb:r:tg:${CLIENT}`, message: { message_id: 1, chat: { id: OWNER } } } });
  s.clear();
  await s.bot.handleUpdate({ message: { chat: { id: OWNER, type: "private" }, from: { id: OWNER }, text: "ertaga keling" } });
  assert.equal(s.toClient()[0].body.text, "Chiroyli: ertaga keling");
  assert.doesNotMatch(allText(s.toClient()), /yordamchisiman/);
});

test("mijoz 30 daqiqa javob kutsa — sizga bir marta eslatma; javob bersangiz eslatma yo'q", async () => {
  const s = setup(); await s.connect();
  await s.fromClient("Peshtoq qilasizlarmi?");
  s.clear();
  const rem = () => s.toOwner().filter((c) => /Eslatma/.test(c.body.text || ""));
  s.clock.t = new Date(T0.getTime() + 20 * 60 * 1000); await s.bot.tick();
  assert.equal(rem().length, 0, "20 daqiqada hali emas");
  assert.equal(s.toClient().length, 0);
  s.clock.t = new Date(T0.getTime() + 31 * 60 * 1000); await s.bot.tick();
  const r = rem();
  assert.equal(r.length, 1);
  const sorry = s.toClient();
  assert.equal(sorry.length, 1);
  assert.equal(sorry[0].body.text, "Kutib qolganingiz uchun uzr! Ustalarimiz hozir ish bilan band, bo'shashlari bilan o'zlari javob berishadi. Sabr qilganingiz uchun rahmat!\n<blockquote>🤖 <i>UVIX AI yordamchi</i></blockquote>");
  assert.match(r[0].body.text, /Eslatma:.*Aziz 31 daqiqadan beri javobingizni kutyapti/);
  assert.equal(r[0].body.reply_markup.inline_keyboard[0][0].text, "Javob berish");
  s.clock.t = new Date(T0.getTime() + 50 * 60 * 1000); await s.bot.tick();
  assert.equal(rem().length, 1, "bir marta");
  assert.equal(s.toClient().length, 1, "uzr bir marta");
  const s2 = setup(); await s2.connect();
  await s2.fromClient("Peshtoq qilasizlarmi?");
  await s2.bot.handleUpdate({ business_message: { business_connection_id: CONN, chat: { id: CLIENT, type: "private" }, from: { id: OWNER }, text: "Ha, qilamiz" } });
  s2.clear();
  s2.clock.t = new Date(T0.getTime() + 40 * 60 * 1000); await s2.bot.tick();
  assert.equal(s2.toOwner().filter((c) => /Eslatma/.test(c.body.text || "")).length, 0);
  assert.equal(s2.toClient().length, 0, "siz javob bergansiz — uzr yo'q");
});

test("ish vaqtidan tashqari: yangi mijozga bir marta «ertalab javob beramiz»; Chatlar avtojavobi yoqilgan bo'lsa yo'q; eski mijozga ham bir marta", async () => {
  const hours = { isWork: () => false, from: () => "09:00", externalAway: () => false };
  const NIGHT = new Date(T0.getTime() + 11 * 3600 * 1000); // 21:00 — botning ish vaqti 10:00–19:00
  const s = setup({ hours }); s.clock.t = NIGHT; await s.connect(); s.clear();
  await s.fromClient("Assalomu alaykum. Banner narxi qancha?");
  const texts = s.toClient().map((c) => c.body.text);
  assert.equal(texts.length, 2);
  assert.equal(texts[1], "Assalomu alaykum! Xabaringiz uchun rahmat. Bugungi ish kunimiz yakunlandi. Fikr va istaklaringizni bemalol yozib qoldiring, ertaga soat 10:00 da ishni boshlashimiz bilan albatta ko'rib chiqib, sizga javob beramiz. Xayrli kech!\n<blockquote>🤖 <i>UVIX AI yordamchi</i></blockquote>");
  s.clear();
  await s.fromClient("Yana bir rasm");
  assert.ok(!s.toClient().some((c) => /ish vaqtidan tashqari/.test(c.body.text)), "bir kechada bir marta");
  s.clear();
  s.clock.t = new Date(NIGHT.getTime() + 2 * 3600 * 1000); await s.bot.tick();
  assert.equal(s.toOwner().length, 0, "kechasi eslatma yo'q");
  const s2 = setup({ hours: { ...hours, externalAway: () => true } }); s2.clock.t = NIGHT; await s2.connect(); s2.clear();
  await s2.fromClient("Narxi qancha?");
  assert.equal(s2.toClient().length, 1);
  const s3 = setup({ hours, db: { "uvix:telegramContacts": { [CLIENT]: { name: "Aziz" } } }, lastContact: { [CLIENT]: T0.getTime() - 2 * DAY } });
  s3.clock.t = NIGHT; await s3.connect(); s3.clear();
  await s3.fromClient("Narxi qancha?");
  assert.equal(s3.toClient().length, 1);
  assert.equal(s3.toClient()[0].body.text, "Assalomu alaykum! Xabaringiz uchun rahmat. Bugungi ish kunimiz yakunlandi. Fikr va istaklaringizni bemalol yozib qoldiring, ertaga soat 10:00 da ishni boshlashimiz bilan albatta ko'rib chiqib, sizga javob beramiz. Xayrli kech!\n<blockquote>🤖 <i>UVIX AI yordamchi</i></blockquote>");
  s3.clear();
  await s3.fromClient("Yana bir savol");
  assert.equal(s3.toClient().length, 0, "bir kechada bir marta");
  s3.clock.t = new Date(NIGHT.getTime() + 13 * 3600 * 1000); // ertasi kun, ish vaqti
  s3.clear();
  await s3.fromClient("Narxi qancha?");
  assert.equal(s3.toClient().length, 0, "ish vaqtida eski mijozga bot jim");
});

test("bot o'zi boshlagan xabar bitta mijozga kuniga bitta: salomdan keyin uzr ketmaydi, savollarga javob beriladi", async () => {
  const s = setup(); await s.connect();
  await s.fromClient("Assalomu alaykum");
  s.clear();
  await s.fromClient("Salom");
  assert.equal(s.toClient().length, 0, "qayta salomga javob yo'q");
  await s.fromClient("Akril harf qilasizlarmi?");
  assert.equal(s.toClient().length, 1, "savolga javob — chegaraga kirmaydi");
  s.clear();
  s.clock.t = new Date(T0.getTime() + 31 * 60 * 1000); await s.bot.tick();
  assert.equal(s.toClient().length, 0, "uzr bugun yuborilmaydi — salom allaqachon ketgan");
  assert.equal(s.toOwner().filter((c) => /Eslatma/.test(c.body.text || "")).length, 1, "sizga eslatma baribir keladi");
});

test("bot faqat egasiga: begona ulasa ham, siz uzib qo'ysangiz ham ishlamaydi; botga yozgan begonaga javob yo'q", async () => {
  const s = setup(); await s.connect();
  await s.bot.handleUpdate({ business_connection: { id: CONN, user: { id: OWNER }, user_chat_id: OWNER, is_enabled: false, rights: { can_reply: true } } });
  s.clear();
  await s.bot.handleUpdate({ business_connection: { id: "bc-x", user: { id: 999 }, user_chat_id: 999, is_enabled: true, rights: { can_reply: true } } });
  assert.equal(s.calls.length, 0, "begona ulanishga hech narsa yozilmaydi");
  await s.bot.handleUpdate({ business_message: { business_connection_id: "bc-x", chat: { id: 4242, type: "private" }, from: { id: 4242, first_name: "X" }, text: "Salom" } });
  assert.equal(s.calls.filter((c) => c.method !== "getBusinessConnection").length, 0, "begonaning chatida bot jim");
  assert.equal(s.bot.owner(), String(OWNER), "egasi o'zgarmadi");
  await s.bot.handleUpdate({ message: { chat: { id: 4242, type: "private" }, from: { id: 4242 }, text: "/start" } });
  await s.bot.handleUpdate({ message: { chat: { id: 4242, type: "private" }, from: { id: 4242 }, text: "/holat" } });
  assert.equal(s.calls.filter((c) => c.method === "sendMessage").length, 0, "botga yozgan begonaga javob yo'q");
  await s.connect();
  s.clear();
  await s.fromClient("Assalomu alaykum");
  assert.equal(s.toClient().length, 1, "siz qayta ulasangiz — ishlaydi");
});

test("egasi hali saqlanmagan bo'lsa: faqat CRM admini (UVIX botiga ulangan) qabul qilinadi; o'zgartirish faqat CRM orqali", async () => {
  const s = setup({ owner: "", admins: [String(OWNER)] });
  await s.bot.handleUpdate({ business_connection: { id: "bc-x", user: { id: 999 }, user_chat_id: 999, is_enabled: true, rights: { can_reply: true } } });
  assert.equal(s.bot.owner(), "", "birinchi ulagan begona egasi bo'lmaydi");
  await s.connect();
  assert.equal(s.bot.owner(), String(OWNER));
  const s2 = setup({ owner: "" });
  await s2.connect();
  assert.equal(s2.bot.owner(), "", "admin ham, eski ulanish ham yo'q — qabul qilinmaydi");
  assert.equal(s.bot.setOwner("abc"), false);
  assert.equal(s.bot.setOwner("777000"), true);
  assert.equal(s.bot.owner(), "777000");
  s.clear();
  await s.fromClient("Assalomu alaykum");
  assert.equal(s.calls.filter((c) => c.method !== "getBusinessConnection").length, 0, "egasi o'zgardi — eski ulanish bekor");
});

test("har bildirishnoma mijozning doimiy tegi bilan boshlanadi (#Aziz_0555), bitta chatda", async () => {
  const s = setup(); await s.connect(); s.clear();
  await s.fromClient("Narxi qancha?");
  await s.fromClient("Narxi qancha?", {}, 99887766, "Ali Valiyev");
  const n = s.toOwner().map((c) => c.body.text);
  assert.match(n[0], /^#Aziz_555 <b>Yangi xabar · Aziz<\/b>/);
  assert.match(n[1], /^#Ali_Valiyev_7766 <b>Yangi xabar/);
  assert.ok(s.toOwner().every((c) => String(c.body.chat_id) === String(OWNER)), "faqat sizga, guruhga emas");
});

test("Business ulanishi kelmagan bo'lsa ham egasining /start'iga javob bor (ulanish yo'qligini aytadi); CRM akkaunti /start bilan egasi bo'ladi", async () => {
  const s = setup();
  await s.bot.handleUpdate({ message: { chat: { id: OWNER, type: "private" }, from: { id: OWNER }, text: "/start" } });
  assert.match(s.toOwner()[0].body.text, /Business ulanishi hali botga kelmadi/);
  const s2 = setup({ owner: "", admins: [String(OWNER)] });
  await s2.bot.handleUpdate({ message: { chat: { id: OWNER, type: "private" }, from: { id: OWNER }, text: "/start" } });
  assert.equal(s2.bot.owner(), String(OWNER));
  assert.equal(s2.toOwner().length, 1);
  const s3 = setup({ owner: "", admins: [String(OWNER)] });
  await s3.bot.handleUpdate({ message: { chat: { id: 4242, type: "private" }, from: { id: 4242 }, text: "/start" } });
  assert.equal(s3.bot.owner(), "");
  assert.equal(s3.calls.length, 0);
});

test("ulanish saqlangan, egasi hali yo'q bo'lsa — o'sha ulanish egasi bilan qulflanadi va ishlaydi", async () => {
  const s = setup({ owner: "", db: { "uvix:bizBot": { conn: { id: CONN, ownerId: String(OWNER), ownerChat: String(OWNER), canReply: true, enabled: true } } } });
  assert.equal(s.bot.owner(), String(OWNER));
  await s.fromClient("Assalomu alaykum");
  assert.equal(s.toClient().length, 1);
});

test("savollar yig'iladi: eng ko'p so'ralgani birinchi, /savollar bilan ko'rsatiladi; salom va raqamlar yozilmaydi", async () => {
  const s = setup(); await s.connect();
  await s.fromClient("Assalomu alaykum", {}, 1, "A");
  await s.fromClient("Banner narxi qancha?", {}, 1, "A");
  await s.fromClient("Qancha banner narxi", {}, 2, "B");
  await s.fromClient("banner narxi qancha!!", {}, 3, "C");
  await s.fromClient("Manzil qayerda?", {}, 4, "D");
  await s.fromClient("7", {}, 4, "D");
  const st = s.bot.questionStats(30);
  assert.equal(st.total, 4);
  assert.equal(st.top[0].clients, 3);
  assert.match(st.top[0].question, /banner narxi qancha/i);
  assert.deepEqual(st.topics.map((t) => t.topic), ["Narx", "Manzil"]);
  s.clear();
  await s.bot.handleUpdate({ message: { chat: { id: OWNER, type: "private" }, from: { id: OWNER }, text: "/savollar" } });
  assert.match(s.toOwner()[0].body.text, /Eng ko'p so'ralgan savollar[\s\S]*1\. «banner narxi qancha!!» — 3 mijoz/);
});

test("savollar statistikasiga CRM Chatlar'dagi o'tgan mijoz xabarlari ham qo'shiladi (takror sanalmaydi)", async () => {
  const D = breq("better-sqlite3");
  const db = new D(":memory:");
  db.exec("CREATE TABLE chat_messages (chat_id TEXT, id TEXT, date TEXT, out INTEGER, auto TEXT, channel TEXT, data TEXT)");
  const ins = db.prepare("INSERT INTO chat_messages VALUES (?,?,?,?,?,?,?)");
  const at = (h) => new Date(T0.getTime() - h * 3600 * 1000).toISOString();
  ins.run("900", "a", at(48), 0, null, "telegram", JSON.stringify({ text: "Banner narxi qancha?" }));
  ins.run("901", "b", at(30), 0, null, "telegram", JSON.stringify({ text: "Qancha banner narxi" }));
  ins.run("on:902", "c", at(20), 0, null, "telegram", JSON.stringify({ text: "Ish vaqtingiz qanday?" }));
  ins.run("900", "d", at(47), 1, null, "telegram", JSON.stringify({ text: "Narxi 50 ming" }));
  ins.run("-100", "e", at(10), 0, null, "telegram", JSON.stringify({ text: "guruh xabari narxi" }));
  ins.run("903", "f", at(24 * 40), 0, null, "telegram", JSON.stringify({ text: "eski savol narxi" }));
  ins.run(String(CLIENT), "g", T0.toISOString(), 0, null, "telegram", JSON.stringify({ text: "Banner narxi qancha?" }));
  const s = setup(); await s.connect();
  const crm = BB.createCrmLookup(() => ({}), db);
  const bot = BB.createBusinessBot({ read: (k, d) => (k in s.db ? s.db[k] : d), write: (k, v) => { s.db[k] = v; }, tg: async () => ({ message_id: 1 }), crm, now: () => T0 });
  await bot.handleUpdate({ business_message: { business_connection_id: CONN, chat: { id: CLIENT, type: "private" }, from: { id: CLIENT, first_name: "Aziz" }, text: "Banner narxi qancha?" } });
  const st = bot.questionStats(30);
  assert.equal(st.fromCrm, 3, "sizning javobingiz, guruh va 30 kundan eskisi kirmaydi; botdagi bilan bir xili bir marta");
  assert.equal(st.fromBot, 1);
  assert.equal(st.top[0].clients, 3);
});

test("ish vaqti 10:00–19:00; lokatsiya yuborsangiz saqlanadi va manzil so'ragan mijozga nuqta ketadi (har xil so'zlar)", async () => {
  const s = setup(); await s.connect();
  assert.equal(s.db["uvix:bizBotCfg"].workFrom, "10:00");
  assert.equal(s.db["uvix:bizBotCfg"].workTo, "19:00");
  await s.bot.handleUpdate({ message: { chat: { id: OWNER, type: "private" }, from: { id: OWNER }, location: { latitude: 41.31, longitude: 69.28 } } });
  assert.match(s.toOwner().pop().body.text, /Lokatsiya saqlandi/);
  const asks = ["Lokatsiya tashlang", "adres qayerda", "Qayerda joylashgansiz?", "Где вы находитесь?", "how to get there? location pls", "Mo'ljal nima?", "Как доехать?"];
  for (let i = 0; i < asks.length; i++) {
    s.clear();
    await s.fromClient(asks[i], {}, 7000 + i, "M" + i);
    const loc = s.calls.find((c) => c.method === "sendLocation");
    assert.ok(loc, asks[i]);
    assert.deepEqual([loc.body.latitude, loc.body.longitude], [41.31, 69.28]);
  }
  s.clock.t = new Date(T0.getTime() + 9.5 * 3600 * 1000); // 19:30
  s.clear();
  await s.fromClient("Narxi qancha?", {}, 8001, "Kech");
  assert.match(allText(s.toClient()), /Bugungi ish kunimiz yakunlandi\. .*ertaga soat 10:00 da ishni/);
});

test("ruscha yozgan mijozga — ruscha matnlar (tanishtiruv, narx, ish vaqtidan keyin, uzr)", async () => {
  const s = setup(); await s.connect(); s.clear();
  await s.fromClient("Здравствуйте, сколько стоит баннер 1х2?");
  assert.equal(s.toClient()[0].body.text, "Здравствуйте! Я ИИ-помощник UVIX. Цену сейчас уточним.");
  s.clear();
  await s.fromClient("Можно сделать буквы из акрила?");
  assert.equal(s.toClient()[0].body.text, "Да, сделаем. Сроки и цену сейчас уточню.");
  const s2 = setup(); await s2.connect(); s2.clear();
  await s2.fromClient("Привет");
  assert.equal(s2.toClient()[0].body.text, "Здравствуйте! Я ИИ-помощник UVIX. Добро пожаловать в UVIX Print. Что вас интересует?");
  assert.deepEqual(s2.toClient()[0].body.reply_markup.inline_keyboard.flat().map((b) => b.text), ["Узнать цену", "Наши работы", "Идеи дизайна", "Адрес", "Время работы"]);
  const s3 = setup(); await s3.connect(); s3.clear();
  await s3.fromClient("Салом, нарх қанча?");
  assert.match(s3.toClient()[0].body.text, /sun'iy intellekt yordamchisiman/, "o'zbekcha kirillcha — o'zbekcha javob");
});

test("statistikaga stiker, bo'sh xabar, salom-alik, «xop», «rahmat» kirmaydi; savollar kiradi", async () => {
  const s = setup(); await s.connect();
  const junk = ["🙂 Stiker", "[Bo'sh xabar]", "Ассаламу алейкум", "Assalomu Alekum", "Oka yaxshimisiz", "Xop", "Рахмат", "Boladi", "Хорошо", "📎 Media", "Mana aka"];
  for (let i = 0; i < junk.length; i++) await s.fromClient(junk[i], {}, 5000 + i, "J" + i);
  await s.fromClient("Peshtoqqa akril harf necha kunda tayyor bo'ladi", {}, 6001, "Q1");
  await s.fromClient("Ertaga ochiqmisiz", {}, 6002, "Q2");
  const st = s.bot.questionStats(30);
  assert.equal(st.total, 2);
});

const GROUP = -1001234;
const toGroup = (s) => s.calls.filter((c) => String(c.body?.chat_id) === String(GROUP));
async function bindGroup(s) {
  await s.bot.handleUpdate({ message: { chat: { id: GROUP, type: "supergroup", is_forum: true, title: "UVIX mijozlar" }, from: { id: OWNER }, text: "/guruh" } });
}

test("mijozlar guruhi: /guruh bilan ulanadi (faqat egasi, mavzular yoqilgan bo'lsa); har mijozga alohida mavzu", async () => {
  const s = setup(); await s.connect();
  await s.bot.handleUpdate({ message: { chat: { id: -999, type: "supergroup", is_forum: true }, from: { id: 4242 }, text: "/guruh" } });
  assert.equal(s.db["uvix:bizBotCfg"].group, undefined, "begona ulay olmaydi");
  await s.bot.handleUpdate({ message: { chat: { id: -998, type: "supergroup", is_forum: false }, from: { id: OWNER }, text: "/guruh" } });
  assert.equal(s.db["uvix:bizBotCfg"].group, undefined, "mavzularsiz guruh ulanmaydi");
  await bindGroup(s);
  assert.equal(s.db["uvix:bizBotCfg"].group.id, String(GROUP));
  s.clear();
  await s.fromClient("Narxi qancha?");
  await s.fromClient("Akril harf qilasizlarmi?", {}, 9001, "Aziz");
  const topics = s.calls.filter((c) => c.method === "createForumTopic").map((c) => c.body.name);
  assert.deepEqual(topics, ["Aziz", "Aziz · 9001"]);
  const n = toGroup(s).filter((c) => c.method === "sendMessage");
  assert.equal(n[0].body.message_thread_id, 77);
  assert.equal(n[1].body.message_thread_id, 78);
  assert.equal(s.toOwner().length, 0, "bot chatiga emas, guruhga");
});

test("mavzuda yozgan javobingiz mijozga ketadi; bot javob bergan xabarlar ham mavzuda ko'rinadi", async () => {
  const s = setup(); await s.connect(); await bindGroup(s); s.clear();
  await s.fromClient("Assalomu alaykum");
  const mirror = toGroup(s).find((c) => /Bot javob berdi/.test(c.body.text || ""));
  assert.ok(mirror, "salom va bot javobi mavzuda");
  s.clear();
  await s.bot.handleUpdate({ message: { chat: { id: GROUP, type: "supergroup", is_forum: true }, message_thread_id: 77, from: { id: OWNER }, text: "ertaga keling" } });
  assert.equal(s.toClient()[0].body.text, "Chiroyli: ertaga keling");
  assert.match(toGroup(s).pop().body.text, /nomingizdan ketdi/);
  s.clear();
  await s.bot.handleUpdate({ message: { chat: { id: GROUP, type: "supergroup", is_forum: true }, message_thread_id: 77, from: { id: 5555 }, text: "men ham yozaman" } });
  assert.equal(s.calls.length, 0, "guruhdagi begona xabari mijozga ketmaydi");
});

test("2 hafta yozmagan mijozning mavzusi yopiladi, qaytib yozsa qayta ochiladi", async () => {
  const s = setup(); await s.connect(); await bindGroup(s);
  await s.fromClient("Narxi qancha?");
  s.clear();
  s.clock.t = new Date(T0.getTime() + 15 * DAY);
  await s.bot.tick();
  assert.ok(s.calls.find((c) => c.method === "closeForumTopic" && c.body.message_thread_id === 77));
  s.clear();
  await s.fromClient("Yana savol bor, narxi qancha?");
  assert.ok(s.calls.find((c) => c.method === "reopenForumTopic" && c.body.message_thread_id === 77));
  assert.equal(s.calls.filter((c) => c.method === "createForumTopic").length, 0, "yangi mavzu ochilmaydi");
});

test("eski mijoz manzil so'rasa: imzoli iliq salom + lokatsiya; boshqa gapga jim", async () => {
  const s = setup({ db: { "uvix:telegramContacts": { [CLIENT]: { name: "Aziz" } } }, lastContact: { [CLIENT]: T0.getTime() - 2 * 24 * 3600 * 1000 } });
  await s.connect();
  await s.bot.handleUpdate({ message: { chat: { id: OWNER, type: "private" }, from: { id: OWNER }, location: { latitude: 41.31, longitude: 69.28 } } });
  s.clear();
  await s.fromClient("Lokatsiya");
  const msgs = s.toClient();
  assert.equal(msgs[0].body.text, "Assalomu alaykum! Sizni yana ko'rganimizdan xursandmiz. Mana manzilimiz, kelishingizni kutamiz.\n<blockquote>🤖 <i>UVIX AI yordamchi</i></blockquote>");
  assert.equal(msgs[0].body.parse_mode, "HTML");
  assert.ok(s.calls.find((c) => c.method === "sendLocation"));
  s.clock.t = new Date(T0.getTime() + 5 * 24 * 3600 * 1000); s.clear();
  await s.fromClient("Где вы?");
  assert.match(s.toClient()[0].body.text, /^Здравствуйте! Рады видеть вас снова\..*\n<blockquote>🤖 <i>UVIX AI ассистент<\/i><\/blockquote>$/s);
  s.clear();
  await s.fromClient("ish qachon tayyor?");
  assert.equal(s.toClient().length, 0);
});

test("manzil qayta so'ralsa: 10 daqiqada jim, 4 kun ichida avvalgi lokatsiya belgilanadi, keyin yana yuboriladi", async () => {
  const s = setup({ db: { "uvix:telegramContacts": { [CLIENT]: { name: "Aziz" } } }, lastContact: { [CLIENT]: T0.getTime() - 2 * 24 * 3600 * 1000 } });
  await s.connect();
  await s.bot.handleUpdate({ message: { chat: { id: OWNER, type: "private" }, from: { id: OWNER }, location: { latitude: 41.31, longitude: 69.28 } } });
  s.clear();
  await s.fromClient("Lokatsiya");
  const pin = s.calls.find((c) => c.method === "sendLocation");
  assert.ok(pin);
  s.clear();
  await s.fromClient("lokatsiya");
  assert.equal(s.toClient().length, 0, "10 daqiqa ichida — jim");
  assert.ok(!s.calls.find((c) => c.method === "sendLocation"));
  s.clock.t = new Date(T0.getTime() + 3600 * 1000); s.clear();
  await s.fromClient("lokatsiya tashlang");
  const again = s.toClient();
  assert.equal(again.length, 1);
  assert.equal(again[0].body.text, "Manzilimiz shu yerda 👆\n<blockquote>🤖 <i>UVIX AI yordamchi</i></blockquote>");
  assert.ok(again[0].body.reply_parameters?.message_id);
  assert.ok(!s.calls.find((c) => c.method === "sendLocation"));
  s.clock.t = new Date(T0.getTime() + 5 * 24 * 3600 * 1000); s.clear();
  await s.fromClient("Lokatsiya");
  assert.ok(s.calls.find((c) => c.method === "sendLocation"), "4 kundan keyin — yana yuboriladi");
});

test("ish vaqtidan tashqari matni: kechqurun «tugadi, ertaga», tongda «soat 10:00 da boshlanadi»; ruschasi ham", async () => {
  const hours = { isWork: () => false, externalAway: () => false };
  const EVE = new Date(T0.getTime() + 11 * 3600 * 1000); // 21:00
  const DAWN = new Date(T0.getTime() - 4 * 3600 * 1000 + 24 * 3600 * 1000); // ertasi 06:00
  const s = setup({ hours }); s.clock.t = DAWN; await s.connect(); s.clear();
  await s.fromClient("Narxi qancha?");
  assert.match(allText(s.toClient()), /Assalomu alaykum, xayrli tong! Xabaringiz uchun rahmat\. Ish kunimiz soat 10:00 da boshlanadi\. Fikr va istaklaringizni bemalol yozib qoldiring, ishni boshlashimiz bilan albatta ko'rib chiqib, sizga javob beramiz\./);
  const r = setup({ hours }); r.clock.t = EVE; await r.connect(); r.clear();
  await r.fromClient("Сколько стоит баннер?");
  assert.match(allText(r.toClient()), /Наш рабочий день завершён\..*завтра в 10:00, как только начнём работу.*Хорошего вечера!/s);
  const r2 = setup({ hours }); r2.clock.t = DAWN; await r2.connect(); r2.clear();
  await r2.fromClient("Сколько стоит баннер?");
  assert.match(allText(r2.toClient()), /Здравствуйте, доброе утро!.*Наш рабочий день начинается в 10:00/s);
});

test("yakshanba dam olish: kun bo'yi «bugun dam olish kunimiz», shanba kechqurun «dushanba kuni», eslatma yo'q", async () => {
  const SUN = new Date(T0.getTime() - 24 * 3600 * 1000 + 2 * 3600 * 1000); // yakshanba 12:00
  const SAT_EVE = new Date(T0.getTime() - 2 * 24 * 3600 * 1000 + 11 * 3600 * 1000); // shanba 21:00
  const s = setup(); s.clock.t = SUN; await s.connect(); s.clear();
  await s.fromClient("Narxi qancha?");
  assert.match(allText(s.toClient()), /Bugun dam olish kunimiz\. Fikr va istaklaringizni bemalol yozib qoldiring, dushanba kuni soat 10:00 da albatta ko'rib chiqib, sizga javob beramiz\. Yaxshi dam oling!/);
  s.clear(); s.clock.t = new Date(SUN.getTime() + 3600 * 1000); await s.bot.tick();
  assert.equal(s.toOwner().filter((m) => /Eslatma/.test(m.body.text || "")).length, 0, "yakshanba eslatma yo'q");
  const r = setup(); r.clock.t = SAT_EVE; await r.connect(); r.clear();
  await r.fromClient("Narxi qancha?");
  assert.match(allText(r.toClient()), /Bugungi ish kunimiz yakunlandi\..*dushanba kuni soat 10:00 da/);
  // shanba 19:00 — dushanba 10:00: bitta davr, yakshanba va dushanba tongida qayta yuborilmaydi
  for (const t of [T0.getTime() - 24 * 3600 * 1000 + 3600 * 1000, T0.getTime() - 3 * 3600 * 1000]) {
    r.clock.t = new Date(t); r.clear();
    await r.fromClient("Yana savol");
    assert.doesNotMatch(allText(r.toClient()), /Fikr va istaklaringizni/, new Date(t).toISOString());
  }
  r.clock.t = new Date(T0.getTime() + 11 * 3600 * 1000); r.clear(); // dushanba 21:00 — yangi davr
  await r.fromClient("Yana savol");
  assert.match(allText(r.toClient()), /ertaga soat 10:00/);
});

test("guruhga yuborishda tarmoq uzilsa — qayta urinadi va mavzuga yetkazadi", async () => {
  let fails = 2;
  const s = setup({ fail: (m, b) => m === "sendMessage" && String(b.chat_id) === String(GROUP) && fails-- > 0 });
  await s.connect(); await bindGroup(s); s.clear();
  await s.fromClient("Banner narxi qancha?");
  const ok = toGroup(s).filter((c) => c.method === "sendMessage" && c.body.message_thread_id);
  assert.ok(ok.length >= 1, "mavzuga yetdi");
  assert.equal(s.toOwner().filter((c) => c.method === "sendMessage").length, 0, "shaxsiy chatga tushmadi");
});

test("yopiq vaqtda yozgan mijozga soat 10:00 da uzr ketmaydi; kutish 10:00 dan sanaladi, 10:30 da faqat sizga eslatma", async () => {
  const s = setup({ db: { "uvix:telegramContacts": { [CLIENT]: { name: "Aziz" } } }, lastContact: { [CLIENT]: T0.getTime() - 2 * 24 * 3600 * 1000 } });
  s.clock.t = new Date(T0.getTime() - 2 * 3600 * 1000); // dushanba 08:00
  await s.connect(); s.clear();
  await s.fromClient("Assalomu alaykum, ish qachon tayyor?");
  assert.match(allText(s.toClient()), /xayrli tong/);
  s.clear(); s.clock.t = new Date(T0.getTime() + 60 * 1000); await s.bot.tick(); // 10:01
  assert.equal(s.toClient().length, 0, "10:00 da uzr yo'q");
  assert.equal(s.toOwner().filter((m) => /Eslatma/.test(m.body.text || "")).length, 0, "10:00 da eslatma ham yo'q");
  s.clear(); s.clock.t = new Date(T0.getTime() + 35 * 60 * 1000); await s.bot.tick(); // 10:35
  assert.equal(s.toClient().length, 0, "uzr yo'q");
  assert.equal(s.toOwner().filter((m) => /Eslatma/.test(m.body.text || "")).length, 1, "sizga eslatma bor");
});

const SGROUP = -1005555;
async function samplesSetup() {
  const s = setup(); await s.connect();
  await s.bot.handleUpdate({ message: { chat: { id: SGROUP, type: "supergroup", is_forum: true, title: "Namunalar" }, from: { id: OWNER }, text: "/namuna" } });
  const names = { 11: "Idish", 12: "Kartinka", 13: "MDF", 14: "Oyna kartinka", 15: "Kovrik" };
  for (const [tid, name] of Object.entries(names)) await s.bot.handleUpdate({ message: { chat: { id: SGROUP, type: "supergroup", is_forum: true }, from: { id: 777 }, message_thread_id: Number(tid), forum_topic_created: { name } } });
  let n = 0;
  const post = (tid, caption) => s.bot.handleUpdate({ message: { chat: { id: SGROUP, type: "supergroup", is_forum: true }, from: { id: 888 }, message_thread_id: tid, is_topic_message: true, photo: [{ file_id: "small" }, { file_id: `P${tid}_${++n}` }], caption } });
  for (let i = 0; i < 4; i++) await post(14, i === 0 ? "#manzara" : "");
  for (let i = 0; i < 2; i++) await post(12);
  await post(15); await post(11); await post(13);
  return s;
}

test("namunalar guruhi: /namuna bilan ulanadi, mavzular va rasmlar yig'iladi", async () => {
  const s = await samplesSetup();
  assert.equal(s.db["uvix:bizBotCfg"].samples.id, String(SGROUP));
  const topics = s.db["uvix:bizBot"].samples.topics;
  assert.equal(topics["14"].name, "Oyna kartinka");
  assert.equal(topics["14"].items.length, 4);
  assert.equal(topics["12"].items[0].fileId, "P12_5", "eng katta o'lchamdagi rasm saqlanadi");
});

test("namunalar: mijoz aniq yozsa — mos mavzudan 3 ta rasm, izohi mosi birinchi; umumiy yozsa — tugmalar", async () => {
  const s = await samplesSetup(); s.clear();
  await s.fromClient("Oyna kartina namunalaringiz bormi? manzara bo'lsa");
  const grp = s.calls.find((c) => c.method === "sendMediaGroup");
  assert.ok(grp);
  assert.equal(grp.body.media.length, 3);
  assert.equal(grp.body.media[0].media, "P14_1", "#manzara izohli rasm birinchi");
  const btn = s.toClient().filter((c) => c.method === "sendMessage").pop();
  assert.match(btn.body.text, /Oyna kartinka ishlaridan namunalar/);
  assert.deepEqual(btn.body.reply_markup.inline_keyboard.flat().map((b) => b.callback_data), ["bc:s:14:1", "bc:so"]);
  const s2 = await samplesSetup(); s2.clear();
  await s2.fromClient("Namunalaringizni ko'rsam bo'ladimi?", {}, 9101, "Nodira");
  const ask = s2.toClient()[0];
  assert.match(ask.body.text, /Qaysi ish turidan ko'rsatay/);
  assert.deepEqual(ask.body.reply_markup.inline_keyboard.flat().map((b) => b.text), ["Idish", "Kartinka", "MDF", "Oyna kartinka", "Kovrik"]);
  const s3 = await samplesSetup(); s3.clear();
  await s3.fromClient("kartinka namunasi bormi", {}, 9102, "Olim");
  assert.equal(s3.calls.find((c) => c.method === "sendMediaGroup").body.media[0].media, "P12_6", "Kartinka, Oyna kartinka emas");
});

test("namunalar: tugma bosilsa yana 3 ta; kuniga 3 martadan ko'p emas; /soz bilan yangi so'z", async () => {
  const s = await samplesSetup(); s.clear();
  const press = (data) => s.bot.handleUpdate({ callback_query: { id: "q", from: { id: CLIENT }, data, message: { business_connection_id: CONN, chat: { id: CLIENT } } } });
  await s.fromClient("Namuna ko'rsating");
  await press("bc:s:14:0");
  await press("bc:s:14:1");
  assert.equal(s.calls.filter((c) => c.method === "sendMediaGroup").length, 1);
  assert.equal(s.calls.filter((c) => c.method === "sendPhoto").length, 1, "ikkinchi sahifada 1 ta rasm qoldi");
  await press("bc:s:12:0");
  s.clear(); await press("bc:s:15:0");
  assert.match(allText(s.toClient()), /namunalarni ko'p ko'rdingiz/);
  await s.bot.handleUpdate({ message: { chat: { id: SGROUP, type: "supergroup", is_forum: true }, from: { id: OWNER }, message_thread_id: 15, is_topic_message: true, text: "/soz palas, poyandoz" } });
  const s2 = s; s2.clock.t = new Date(T0.getTime() + 24 * 3600 * 1000); s2.clear();
  await s2.fromClient("Palas namunalari bormi", {}, 9201, "Ra'no");
  assert.equal(s2.calls.find((c) => /send(Photo|MediaGroup)/.test(c.method))?.body.photo, "P15_7");
});

test("namunalar: rasmi yo'q mavzu mijozga ko'rsatilmaydi va yuborilmaydi", async () => {
  const s = setup(); await s.connect();
  await s.bot.handleUpdate({ message: { chat: { id: SGROUP, type: "supergroup", is_forum: true, title: "Namunalar" }, from: { id: OWNER }, text: "/namuna" } });
  for (const [tid, name] of [[21, "Idish"], [22, "Kovrik"]]) await s.bot.handleUpdate({ message: { chat: { id: SGROUP, type: "supergroup", is_forum: true }, from: { id: OWNER }, message_thread_id: tid, forum_topic_created: { name } } });
  await s.bot.handleUpdate({ message: { chat: { id: SGROUP, type: "supergroup", is_forum: true }, from: { id: OWNER }, message_thread_id: 21, is_topic_message: true, photo: [{ file_id: "I1" }] } });
  s.clear();
  await s.fromClient("Namunalaringiz bormi?");
  const btns = s.toClient()[0].body.reply_markup.inline_keyboard.flat().map((b) => b.text);
  assert.deepEqual(btns, ["Idish"], "bo'sh Kovrik yo'q");
  s.clear();
  await s.bot.handleUpdate({ callback_query: { id: "q", from: { id: CLIENT }, data: "bc:s:22:0", message: { business_connection_id: CONN, chat: { id: CLIENT } } } });
  assert.doesNotMatch(allText(s.toClient()), /Kovrik/, "bo'sh mavzu tugmasi bosilsa ham yuborilmaydi");
  assert.ok(!s.calls.find((c) => /sendPhoto|sendMediaGroup/.test(c.method)));
});

test("namunalar: /namuna standart mavzularni o'zi ochadi, borini qayta ochmaydi, ikkinchi marta ochmaydi", async () => {
  const s = setup(); await s.connect();
  const G = -1007777;
  await s.bot.handleUpdate({ message: { chat: { id: G, type: "supergroup", is_forum: true, title: "Namunalar" }, from: { id: OWNER }, text: "/namuna" } });
  // bot hali guruhda yo'q edi (birinchi /namuna), keyin «Kovrik»ni siz ochgansiz
  const made1 = s.calls.filter((c) => c.method === "createForumTopic").map((c) => c.body.name);
  assert.deepEqual(made1, ["Idish", "Kartinka", "MDF", "Oyna kartinka", "Kovrik"]);
  assert.match(s.calls.filter((c) => c.method === "sendMessage" && String(c.body.chat_id) === String(G)).pop().body.text, /Ochilgan mavzular: Idish, Kartinka, MDF, Oyna kartinka, Kovrik/);
  s.clear();
  await s.bot.handleUpdate({ message: { chat: { id: G, type: "supergroup", is_forum: true, title: "Namunalar" }, from: { id: OWNER }, text: "/namuna" } });
  assert.equal(s.calls.filter((c) => c.method === "createForumTopic").length, 0, "qayta ochilmaydi");
  const s2 = setup({ db: { "uvix:bizBotCfg": { ownerId: String(OWNER), samples: { id: String(G), title: "Namunalar" } } } }); await s2.connect(); // avvalgi versiyada ulangan
  await s2.bot.handleUpdate({ message: { chat: { id: G, type: "supergroup", is_forum: true }, from: { id: OWNER }, message_thread_id: 5, forum_topic_created: { name: "Kovrik" } } });
  await s2.bot.handleUpdate({ message: { chat: { id: G, type: "supergroup", is_forum: true, title: "Namunalar" }, from: { id: OWNER }, text: "/namuna" } });
  assert.ok(!s2.calls.filter((c) => c.method === "createForumTopic").some((c) => c.body.name === "Kovrik"), "bor mavzu qayta ochilmaydi");
});

test("namunalar: qayta so'rasa keyingilari ketadi, tugasa boshidan; /soni bilan son o'zgaradi", async () => {
  const s = await samplesSetup(); s.clear();
  const press = (data) => s.bot.handleUpdate({ callback_query: { id: "q", from: { id: CLIENT }, data, message: { business_connection_id: CONN, chat: { id: CLIENT } } } });
  const sent = () => s.calls.filter((c) => /sendPhoto|sendMediaGroup/.test(c.method)).flatMap((c) => c.body.media ? c.body.media.map((m) => m.media) : [c.body.photo]);
  await s.fromClient("Assalomu alaykum"); s.clear();
  await press("bc:s:14:0"); const a = sent(); s.clear();
  await press("bc:s:14:1"); const b = sent(); s.clear();
  assert.equal(a.length, 3); assert.equal(b.length, 1);
  assert.equal(new Set([...a, ...b]).size, 4, "takrorlanmadi");
  await s.bot.handleUpdate({ message: { chat: { id: SGROUP, type: "supergroup", is_forum: true }, from: { id: OWNER }, message_thread_id: 14, is_topic_message: true, text: "/soni 2" } });
  s.clear(); s.clock.t = new Date(T0.getTime() + 24 * 3600 * 1000);
  await press("bc:s:14:0");
  assert.equal(sent().length, 2, "hammasi ko'rilgan — boshidan, /soni 2 bo'yicha 2 ta");
});

test("namunalar: siz eski mijoz chatida /namuna yozasiz — buyruq o'chadi, rasmlar ketadi; xato yozsangiz mijozga hech narsa, sizga tugmalar", async () => {
  const s = await samplesSetup();
  const OLD = 5550;
  const own = (text) => s.bot.handleUpdate({ business_message: { business_connection_id: CONN, message_id: 901, chat: { id: OLD, type: "private", first_name: "Bobur" }, from: { id: OWNER, first_name: "Sherzod" }, text } });
  s.clear(); await own("/namuna kovrik");
  assert.ok(s.calls.find((c) => c.method === "sendPhoto" && String(c.body.chat_id) === String(OLD)), "kovrik rasmi ketdi");
  s.clear(); await own("/namuna Oyna kartinka 2");
  assert.equal(s.calls.find((c) => c.method === "sendMediaGroup").body.media.length, 2);
  s.clear(); await own("/namuna gilos");
  assert.equal(s.calls.filter((c) => String(c.body?.chat_id) === String(OLD) && /^send/.test(c.method)).length, 0, "mijozga hech narsa");
  const ask = s.toOwner().pop();
  assert.match(ask.body.text, /«gilos» degan namuna topilmadi/);
  const data = ask.body.reply_markup.inline_keyboard.flat().find((b) => b.text === "MDF").callback_data;
  s.clear();
  await s.bot.handleUpdate({ callback_query: { id: "q2", from: { id: OWNER }, data, message: { chat: { id: OWNER }, message_id: 5 } } });
  assert.ok(s.calls.find((c) => c.method === "sendPhoto" && String(c.body.chat_id) === String(OLD) && c.body.photo === "P13_9"), "tanlangan MDF ketdi");
});

test("namunalar: /namuna (tursiz) — tugmalar mijoz chatining o'zida; siz ham, eski mijoz ham bosadi; mijozga kunlik chegara", async () => {
  const s = await samplesSetup();
  const OLD = 5560;
  s.clear();
  await s.bot.handleUpdate({ business_message: { business_connection_id: CONN, message_id: 902, chat: { id: OLD, type: "private", first_name: "Dilnoza" }, from: { id: OWNER, first_name: "Sherzod" }, text: "/namuna" } });
  assert.equal(s.toOwner().length, 0, "bot chatingizga tugma kelmaydi");
  const ask = s.calls.find((c) => c.method === "sendMessage" && String(c.body.chat_id) === String(OLD));
  assert.match(ask.body.text, /Qaysi ish turidan ko'rsatay\?/);
  assert.match(ask.body.text, /UVIX AI yordamchi/);
  const btn = (msg, text) => msg.body.reply_markup.inline_keyboard.flat().find((b) => b.text === text).callback_data;
  const press = (from, data) => s.bot.handleUpdate({ callback_query: { id: "q" + Math.random(), from: { id: from }, data, message: { business_connection_id: CONN, chat: { id: OLD }, message_id: 7 } } });
  // siz bosasiz
  s.clear(); await press(OWNER, btn(ask, "MDF"));
  assert.ok(s.calls.find((c) => c.method === "sendPhoto" && String(c.body.chat_id) === String(OLD)), "MDF rasmi ketdi");
  const ans = s.calls.find((c) => c.method === "answerCallbackQuery");
  assert.match(ans.body.text, /MDF: 1 ta rasm yuborildi/);
  // eski mijoz bosadi: Boshqa tur -> Oyna kartinka
  const after = s.calls.find((c) => c.method === "sendMessage" && /MDF ishlaridan namunalar/.test(c.body.text || ""));
  s.clear(); await press(OLD, btn(after, "Boshqa tur"));
  const ask2 = s.calls.find((c) => c.method === "sendMessage" && String(c.body.chat_id) === String(OLD));
  s.clear(); await press(OLD, btn(ask2, "Oyna kartinka"));
  assert.equal(s.calls.find((c) => c.method === "sendMediaGroup").body.media.length, 3, "eski mijozga 3 ta ketdi");
  const more = s.calls.find((c) => c.method === "sendMessage" && /Oyna kartinka ishlaridan/.test(c.body.text || ""));
  await press(OLD, btn(more, "Yana ko'rsatish")); await press(OLD, btn(more, "Yana ko'rsatish"));
  s.clear(); await press(OLD, btn(more, "Yana ko'rsatish"));
  assert.match(allText(s.toClient()), /namunalarni ko'p ko'rdingiz/, "mijozga kuniga 3 marta");
  s.clear(); await press(OWNER, btn(more, "Yana ko'rsatish"));
  assert.ok(s.calls.find((c) => /^send(Photo|MediaGroup)$/.test(c.method)), "sizga chegara yo'q");
});

test("namunalar: bot o'zi chiqargan tur tugmalarini siz ham bosa olasiz", async () => {
  const s = await samplesSetup();
  await s.fromClient("Namunalaringizni ko'rsam bo'ladimi?");
  const menu = s.toClient().find((c) => c.body.reply_markup);
  const data = menu.body.reply_markup.inline_keyboard.flat().find((b) => b.text === "Kovrik").callback_data;
  s.clear();
  await s.bot.handleUpdate({ callback_query: { id: "qo", from: { id: OWNER }, data, message: { business_connection_id: CONN, chat: { id: CLIENT }, message_id: 8 } } });
  assert.ok(s.calls.find((c) => c.method === "sendPhoto" && String(c.body.chat_id) === String(CLIENT)), "kovrik ketdi");
});

test("mijoz chatidagi tugmalar qolib ketmaydi: bosilganda, yangisi chiqqanda va 10 daqiqadan keyin olib tashlanadi", async () => {
  const s = await samplesSetup();
  const OLD = 5570;
  const strip = () => s.calls.filter((c) => c.method === "editMessageReplyMarkup" && c.body.business_connection_id === CONN && String(c.body.chat_id) === String(OLD) && c.body.reply_markup.inline_keyboard.length === 0).map((c) => c.body.message_id);
  await s.bot.handleUpdate({ business_message: { business_connection_id: CONN, message_id: 903, chat: { id: OLD, type: "private", first_name: "Kamola" }, from: { id: OWNER, first_name: "Sherzod" }, text: "/namuna" } });
  // ikkinchi /namuna — birinchisining tugmalari olib tashlanadi
  s.clear();
  await s.bot.handleUpdate({ business_message: { business_connection_id: CONN, message_id: 904, chat: { id: OLD, type: "private", first_name: "Kamola" }, from: { id: OWNER, first_name: "Sherzod" }, text: "/namuna" } });
  assert.equal(strip().length, 1, "oldingi tugmalar olindi");
  // bosilganda — shu xabar tugmalari darrov olinadi
  const ask2 = s.calls.find((c) => c.method === "sendMessage" && String(c.body.chat_id) === String(OLD));
  const data = ask2.body.reply_markup.inline_keyboard.flat().find((b) => b.text === "Kovrik").callback_data;
  s.clear();
  await s.bot.handleUpdate({ callback_query: { id: "qk", from: { id: OLD }, data, message: { business_connection_id: CONN, chat: { id: OLD }, message_id: 4321 } } });
  assert.ok(strip().includes(4321), "bosilgan xabar tugmalari olindi");
  assert.ok(s.calls.find((c) => c.method === "sendPhoto" && String(c.body.chat_id) === String(OLD)), "rasm ketdi");
  // «Yana ko'rsatish / Boshqa tur» — hech kim bosmasa 10 daqiqadan keyin olinadi
  s.clear(); s.clock.t = new Date(s.clock.t.getTime() + 9 * 60 * 1000); await s.bot.tick();
  assert.equal(strip().length, 0, "9 daqiqada hali turadi");
  s.clock.t = new Date(s.clock.t.getTime() + 2 * 60 * 1000); await s.bot.tick();
  assert.equal(strip().length, 1, "10 daqiqadan keyin olindi");
  s.clear(); s.clock.t = new Date(s.clock.t.getTime() + 5 * 60 * 1000); await s.bot.tick();
  assert.equal(strip().length, 0, "ikkinchi marta olinmaydi");
});

test("ish vaqtidan tashqari: siz shu chatda 3 soat ichida yozgan bo'lsangiz — «yakunlandi» xabari ketmaydi", async () => {
  const NIGHT = new Date(T0.getTime() + 9.5 * 3600 * 1000); // 19:30
  const s = setup({ db: { "uvix:telegramContacts": { [CLIENT]: { name: "Aziz" } } }, lastContact: { [CLIENT]: T0.getTime() - 2 * 24 * 3600 * 1000 } });
  s.clock.t = new Date(NIGHT.getTime() - 2 * 3600 * 1000); await s.connect();
  await s.bot.handleUpdate({ business_message: { business_connection_id: CONN, message_id: 50, chat: { id: CLIENT, type: "private" }, from: { id: OWNER }, text: "Ertaga tayyor bo'ladi" } });
  s.clock.t = NIGHT; s.clear();
  await s.fromClient("Rahmat, kelaman");
  assert.equal(s.toClient().length, 0);
  s.clock.t = new Date(NIGHT.getTime() + 2 * 3600 * 1000); s.clear(); // 21:30, sizning xabaringizdan 4 soat o'tdi
  await s.fromClient("Yana bir savol bor edi");
  assert.match(allText(s.toClient()), /Bugungi ish kunimiz yakunlandi/);
});

test("ish vaqtidan tashqari: daqiqalik tekshiruv bir vaqtda ishlasa ham bitta mijozga bitta xabar", async () => {
  const NIGHT = new Date(T0.getTime() + 9.5 * 3600 * 1000);
  const s = setup({ db: { "uvix:telegramContacts": { [CLIENT]: { name: "Aziz" } } }, lastContact: { [CLIENT]: T0.getTime() - 2 * 24 * 3600 * 1000 } });
  s.clock.t = NIGHT; await s.connect(); s.clear();
  await Promise.all([s.fromClient("Salom"), s.bot.tick(), s.fromClient("Savol bor"), s.bot.tick(), s.fromClient("Javob kutaman")]);
  assert.equal(s.toClient().filter((c) => /yakunlandi/.test(c.body.text || "")).length, 1);
});

// ---------- mijozdan kelgan linklar ----------
const linkSetup = async (opts = {}, right = true) => {
  const s = setup(opts);
  await s.bot.handleUpdate({ business_connection: { id: CONN, user: { id: OWNER }, user_chat_id: OWNER, is_enabled: true, rights: { can_reply: true, can_delete_sent_messages: true, can_delete_all_messages: right } } });
  s.clear();
  s.link = (text, url, extra = {}, id = CLIENT) => s.fromClient(text, { message_id: 700, entities: url ? [{ type: "url", offset: text.indexOf(url), length: url.length }] : [], ...extra }, id);
  s.dels = () => s.calls.filter((c) => c.method === "deleteBusinessMessages");
  return s;
};

test("link: mijozdan kelgan linkli xabar o'chadi, avval nusxasi (matn va bosilmaydigan link) sizga boradi", async () => {
  const s = await linkSetup();
  await s.link("Shunaqasi qancha turadi? https://namuna.uz/abc?a=1&b=2 kutaman", "https://namuna.uz/abc?a=1&b=2");
  assert.deepEqual(s.dels().map((c) => c.body), [{ business_connection_id: CONN, message_ids: [700] }]);
  const copy = s.toOwner().filter((c) => /namuna\.uz/.test(c.body.text || ""));
  assert.equal(copy.length, 1, "bitta nusxa");
  assert.match(copy[0].body.text, /Shunaqasi qancha turadi\? 🔗 kutaman/);
  assert.match(copy[0].body.text, /<code>https:\/\/namuna\.uz\/abc\?a=1&amp;b=2<\/code>/);
  assert.ok(s.calls.indexOf(copy[0]) < s.calls.indexOf(s.dels()[0]), "avval nusxa, keyin o'chirish");
  assert.match(s.toClient()[0].body.text, /Narxini hozir aniqlab/, "bot odatdagidek javob beradi");
});

test("link: so'z ostidagi, rasm izohidagi va tugmadagi link ham; emoji oldidan kelsa ham to'g'ri topiladi", async () => {
  const s = await linkSetup();
  await s.link("shu yerga bosing", null, { entities: [{ type: "text_link", offset: 0, length: 3, url: "https://yashirin.uz" }] });
  assert.equal(s.dels().length, 1); assert.match(allText(s.toOwner()), /yashirin\.uz/);
  s.clear();
  await s.fromClient(undefined, { message_id: 701, caption: "😀 mana a.uz", caption_entities: [{ type: "url", offset: 8, length: 4 }], photo: [{ file_id: "big" }] }, 556);
  assert.equal(s.dels().length, 1);
  const ph = s.toOwner().find((c) => c.method === "sendPhoto");
  assert.equal(ph.body.photo, "big"); assert.match(ph.body.caption, /😀 mana 🔗/); assert.match(ph.body.caption, /<code>a\.uz<\/code>/);
  s.clear();
  await s.link("Aksiya", null, { reply_markup: { inline_keyboard: [[{ text: "Ochish", url: "https://tugma.uz" }]] } }, 557);
  assert.equal(s.dels().length, 1); assert.match(allText(s.toOwner()), /tugma\.uz/);
});

test("link: linksiz xabar, email, @username va «logo.ai» fayl nomi o'chmaydi; siz yozgan link ham", async () => {
  const s = await linkSetup();
  await s.link("logo.ai faylini yubordim", "logo.ai");
  await s.link("a@b.uz", null, { entities: [{ type: "email", offset: 0, length: 6 }] });
  await s.link("@uvix", null, { entities: [{ type: "mention", offset: 0, length: 5 }] });
  await s.link("oddiy xabar", null);
  await s.bot.handleUpdate({ business_message: { business_connection_id: CONN, message_id: 5, chat: { id: CLIENT, type: "private" }, from: { id: OWNER }, text: "https://uvix.uz", entities: [{ type: "url", offset: 0, length: 15 }] } });
  await s.bot.handleUpdate({ edited_business_message: { business_connection_id: CONN, message_id: 5, chat: { id: CLIENT, type: "private" }, from: { id: OWNER }, text: "https://uvix.uz", entities: [{ type: "url", offset: 0, length: 15 }] } });
  assert.equal(s.dels().length, 0);
});

test("link: eski mijozga bildirishnoma navbati kelmagan bo'lsa ham nusxa boradi; uzun matn to'liq", async () => {
  const s = await linkSetup({ db: { "uvix:telegramContacts": { [CLIENT]: { name: "Aziz" } } }, lastContact: { [CLIENT]: T0.getTime() - 3600e3 } });
  await s.link("birinchi xabar", null); s.clear();
  await s.link("mana t.me/x", "t.me/x");
  assert.equal(s.dels().length, 1); assert.match(allText(s.toOwner()), /<code>t\.me\/x<\/code>/);
  s.clear();
  const long = "so'z ".repeat(780) + "OXIRI t.me/y";
  await s.link(long, "t.me/y");
  assert.equal(s.dels().length, 1); assert.match(allText(s.toOwner()), /OXIRI 🔗/);
});

test("link: nusxa yetib bormasa — xabar o'chirilmaydi", async () => {
  const s = await linkSetup({ fail: (m, b) => /^send/.test(m) && String(b.chat_id) === String(OWNER) });
  await s.link("mana t.me/x", "t.me/x");
  assert.equal(s.dels().length, 0);
});

test("link: ruxsat yo'q bo'lsa — o'chirmaydi, sizga bir marta aytadi, xabar odatdagidek keladi; ruxsat yoqilsa ishlaydi", async () => {
  const s = await linkSetup({}, false);
  await s.link("mana t.me/x", "t.me/x"); await s.link("yana t.me/z", "t.me/z", {}, 556);
  assert.equal(s.dels().length, 0);
  assert.equal(s.toOwner().filter((c) => /ruxsat yo'q/.test(c.body.text || "")).length, 1);
  assert.match(allText(s.toOwner()), /mana t\.me\/x/);
  await s.bot.handleUpdate({ business_connection: { id: CONN, user: { id: OWNER }, user_chat_id: OWNER, is_enabled: true, rights: { can_reply: true, can_delete_all_messages: true } } });
  await s.link("mana t.me/x", "t.me/x");
  assert.equal(s.dels().length, 1);
});

test("link: mijoz xabarini tahrirlab link qo'shsa ham o'chadi, bot qayta javob bermaydi; guruhda mavzusiga nusxa", async () => {
  const s = await linkSetup({ db: { "uvix:bizBotCfg": { ownerId: String(OWNER), group: { id: "-100", title: "G" } } } });
  await s.link("salom", null); s.clear();
  await s.bot.handleUpdate({ edited_business_message: { business_connection_id: CONN, message_id: 700, chat: { id: CLIENT, type: "private" }, from: { id: CLIENT, first_name: "Aziz" }, text: "salom t.me/x", entities: [{ type: "url", offset: 6, length: 6 }] } });
  assert.equal(s.dels().length, 1); assert.equal(s.toClient().length, 0);
  assert.ok(s.calls.find((c) => c.body.chat_id === "-100" && c.body.message_thread_id && /t\.me\/x/.test(c.body.text || "")));
});

test("link: o'chirish xato bersa — sizga aytiladi", async () => {
  const s = await linkSetup({ fail: (m) => m === "deleteBusinessMessages" });
  await s.link("mana t.me/x", "t.me/x");
  assert.equal(s.dels().length, 3);
  assert.match(allText(s.toOwner()), /o'chirib bo'lmadi/);
});

test("link: faqat haqiqiy Instagram va Pinterest manzili ruxsatli, soxtasi emas", () => {
  for (const u of ["https://www.instagram.com/reel/abc/?igsh=1", "instagram.com/uvixprint.uz", "HTTPS://INSTAGRAM.COM/p/1", "http://m.instagram.com/x", "instagr.am/p/1", "https://pin.it/abc", "https://ru.pinterest.com/pin/1/", "https://www.pinterest.com/pin/1/", "https://pinterest.co.uk/pin/1"]) assert.equal(BB.linkAllowed(u), true, u);
  for (const u of ["https://instagram.com.example.ru/p/1", "https://example.ru/instagram.com", "https://example.ru/?u=https://instagram.com", "https://instagram.com@example.ru/p", "https://instagram.com:x@example.ru", "https://example.ru#instagram.com", "https://example.ru\\@instagram.com", "https://instagram.com\\.example.ru", "https://myinstagram.com", "https://instagram.com-login.ru", "https://instagram.ru", "https://lnstagram.com", "https://\u0456nstagram.com/p", "https://pinterest.com.evil.uz", "https://pinterest.evil.uz", "https://pin.it.evil.uz", "https://notpin.it", "https://l.instagram.com/?u=https%3A%2F%2Fevil.ru", "https://www.pinterest.com/offsite/?url=https://evil.ru", "https://instagram.com:8443/", "tg://resolve?domain=instagram", "javascript:alert(1)//instagram.com", "https://t.me/x", "https://drive.google.com/x", "", "https://"]) assert.equal(BB.linkAllowed(u), false, u);
});

test("link: Instagram va Pinterest linki chatda qoladi; ko'rinishi Instagram, aslida boshqa sayt bo'lsa — o'chadi; aralash xabar ham", async () => {
  const s = await linkSetup();
  await s.link("mana https://www.instagram.com/p/1", "https://www.instagram.com/p/1");
  await s.link("pin.it/abc", "pin.it/abc", {}, 556);
  assert.equal(s.dels().length, 0);
  assert.match(allText(s.toOwner()), /instagram\.com\/p\/1/, "xabar odatdagidek keladi");
  await s.link("https://instagram.com/p/1", null, { entities: [{ type: "text_link", offset: 0, length: 25, url: "https://evil.ru/login" }] }, 557);
  assert.equal(s.dels().length, 1); assert.match(allText(s.toOwner()), /<code>https:\/\/evil\.ru\/login<\/code>/);
  s.clear();
  await s.fromClient("pin.it/a va evil.ru", { message_id: 9, entities: [{ type: "url", offset: 0, length: 8 }, { type: "url", offset: 12, length: 7 }] }, 558);
  assert.equal(s.dels().length, 1); assert.match(allText(s.toOwner()), /pin\.it\/a va 🔗/);
});

test("link: juda uzun link nusxada kesilmaydi", async () => {
  const s = await linkSetup(); const u = "https://evil.ru/" + "a".repeat(900) + "OXIRI";
  await s.link(u, u);
  assert.equal(s.dels().length, 1); assert.match(allText(s.toOwner()), /aOXIRI<\/code>/);
});

test("link: haqiqiy Yandex va Google xarita linki ruxsatli; o'sha saytlarning boshqa sahifalari, ko'prik va soxtasi emas", () => {
  for (const u of ["https://yandex.uz/maps/-/CDabcXYZ", "yandex.ru/maps/?pt=69.24,41.31&z=16&l=map", "https://yandex.com/maps/org/navig/6922884739/", "https://yandex.uz/maps/10335/tashkent/?ll=69.2%2C41.3", "https://maps.yandex.ru/?ll=69,41", "https://yandex.com.tr/harita/", "https://maps.app.goo.gl/AbCdEfGh12", "https://maps.app.goo.gl/AbCdEfGh12?g_st=ic", "https://goo.gl/maps/AbC123", "https://www.google.com/maps/place/UVIX/@41.3,69.2,17z/data=!3m1", "https://www.google.com/maps/search/?api=1&query=41.3,69.2", "https://google.com/maps?q=41.3,69.2", "https://maps.google.com/?q=41.3,69.2", "https://maps.google.com/maps?q=loc:41.3,69.2", "https://www.google.co.uz/maps/dir/A/B"]) assert.equal(BB.linkAllowed(u), true, u);
  for (const u of ["https://yandex.ru/", "https://yandex.uz/search/?text=maps", "https://yandex.ru/clck/jsredir?url=evil.ru/maps", "https://yandex.uz/mapsx", "https://yandex.uz/maps/../clck/jsredir", "https://disk.yandex.ru/d/x", "https://forms.yandex.ru/maps/", "https://yandex.uz.evil.ru/maps/-/C", "https://evil.ru/yandex.uz/maps", "https://yandex.ru@evil.ru/maps", "https://google.com/", "https://www.google.com/url?q=https://evil.ru", "https://www.google.com/maps/url?q=https://evil.ru", "https://www.google.com/maps/%2e%2e/url?q=https://evil.ru", "https://maps.google.com/url?q=https://evil.ru", "https://docs.google.com/maps/", "https://sites.google.com/maps/x", "https://drive.google.com/file/d/1", "https://maps.app.goo.gl/?link=https%3A%2F%2Fevil.ru", "https://maps.app.goo.gl/Ab1?LINK=https://evil.ru", "https://goo.gl/AbC", "https://goo.gl/maps/", "https://google.com.evil.ru/maps", "https://maps.google.com.evil.ru/maps", "https://maps.app.goo.gl.evil.ru/Ab", "https://share.google/abc", "https://2gis.uz/tashkent", "https://go.2gis.com/abc"]) assert.equal(BB.linkAllowed(u), false, u);
});

test("link: xarita linki, Telegram lokatsiyasi, jonli lokatsiya va joy (venue) o'chmaydi; 2GIS o'chadi", async () => {
  const s = await linkSetup();
  await s.link("https://yandex.uz/maps/-/CDabc", "https://yandex.uz/maps/-/CDabc");
  await s.link("https://maps.app.goo.gl/AbC1", "https://maps.app.goo.gl/AbC1", {}, 556);
  const location = { latitude: 41.3, longitude: 69.2 };
  await s.fromClient(undefined, { message_id: 801, location }, 557);
  await s.fromClient(undefined, { message_id: 802, location: { ...location, live_period: 900 } }, 558);
  await s.fromClient(undefined, { message_id: 803, location, venue: { location, title: "Chorsu", address: "chorsu.uz", foursquare_id: "x" } }, 559);
  await s.bot.handleUpdate({ edited_business_message: { business_connection_id: CONN, message_id: 802, chat: { id: 558, type: "private" }, from: { id: 558 }, location } }); // jonli lokatsiya yangilanadi
  assert.equal(s.dels().length, 0);
  await s.link("2gis.uz/x", "2gis.uz/x", {}, 560);
  assert.equal(s.dels().length, 1);
});
