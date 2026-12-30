// business-bot.js — mijozlarga Telegram Business orqali (Sherzod akkauntidan, uning nomidan) javob beruvchi bot
// + Instagram Direct (Meta rasmiy API). 2026-12-20 eskizi (ma'qullangan) bo'yicha:
//  • Salom va menyu faqat BIRINCHI marta yozgan mijozga. Oldin yozgan, CRM'da bor yoki ochiq buyurtmasi bor
//    mijozga bot hech narsa yozmaydi — xabar to'g'ri sizga (bot chatiga) keladi.
//  • Bot «Ha, qilib beramiz» deyishi mumkin, lekin MUDDAT va NARXni hech qachon o'zi aytmaydi: «hozir aniqlab aytaman».
//  • «Qila olmaymiz» hech qachon demaydi: bilmagan narsasiga «aniqlab aytaman» deydi va sizga yuboradi.
//  • Mavzular: Narx bilish, Qilgan ishlarimiz, Dizayn g'oyalari, Manzil, Ish vaqti.
//  • Qilgan ishlar — yopiq kanalingizdan (kanalga rasm qo'ysangiz, bot bo'limini so'raydi).
//  • Dizayn: 5 uslub + «O'z fikringiz bormi?»; variantlar Adobe Stock / Shutterstock (suv belgili) va Pinterest (g'oya).
//  • Mijoz xabari → sizga bildirishnoma (Javob berish / Keyinroq). Javobingiz (matn yoki ovoz) chiroyli qilib
//    mijozga sizning nomingizdan ketadi; «Qaytarib olish» bilan o'chirsa bo'ladi.
//  • Ertalab 08:30 — xulosa: kim yozdi, kim javob kutyapti, kim narx so'radi.
// Token: Railway o'zgaruvchisi BUSINESS_BOT_TOKEN (chatga hech qachon yozilmaydi).
// Saqlash: uvix:bizBot (holat), uvix:bizBotCfg (manzil, ish vaqti, bo'limlar).

const crypto = require("crypto");

const KEY = "uvix:bizBot";
const KEY_CFG = "uvix:bizBotCfg";
const KEY_QS = "uvix:bizBotQs"; // mijoz savollari (bilim varag'i uchun): faqat matn, teg, sana; 90 kun, ko'pi 5000 ta
const QS_MAX = 5000, QS_DAYS = 90;
const STOP = new Set(["assalom", "assalomalekum", "alekum", "aleykum", "алейкум", "алайкум", "ассаламу", "ассалому", "ассалом", "салом", "oka", "yaxshimisz", "яхшимисиз", "xop", "hop", "хоп", "rahmat", "raxmat", "рахмат", "раҳмат", "boladi", "bo'ladi", "хорошо", "вот", "mana", "ладно", "понятно", "stiker", "media", "xabar", "bo'sh", "assalomu", "alaykum", "salom", "salam", "aka", "opa", "uka", "ham", "va", "bu", "shu", "uchun", "bilan", "men", "siz", "sizlar", "biz", "bor", "edi", "ekan", "kerak", "iltimos", "rahmat", "yaxshimisiz", "qalaysiz", "здравствуйте", "привет", "пожалуйста", "спасибо"]);
const TOPICS = [["Narx", "price"], ["Manzil", "addr"], ["Ish vaqti", "hours"], ["Qila olasizmi", "can"], ["Dizayn", "design"], ["Qilgan ishlar", "works"]];
const PIN_REPEAT_MS = 4 * 24 * 3600 * 1000; // shu vaqt ichida manzil qayta so'ralsa — avvalgi lokatsiya belgilanadi
const PIN_QUIET_MS = 10 * 60 * 1000; // manzilga javobdan keyin shu vaqt ichida qayta so'rasa — bot jim
const OWNER_ACTIVE_MS = 3 * 3600 * 1000; // siz shu chatda shu vaqt ichida yozgan bo'lsangiz — «ish kunimiz yakunlandi» yuborilmaydi
const OWNER_RECENT_MS = 10 * 60 * 1000; // siz shu chatda yaqinda yozgan bo'lsangiz, bot eski mijozga aralashmaydi
const SESSION_MS = 24 * 3600 * 1000; // yangi mijoz bilan bot shuncha vaqt gaplashadi, keyin «oldin yozgan» bo'ladi
const AUTO_DAILY_MAX = 8; // bitta mijozga kuniga ko'pi bilan shuncha avtojavob
const QUIET_NOTIFY_MS = 3 * 3600 * 1000; // eski mijoz suhbati davom etsa — bildirishnoma 3 soatda 1 marta
const PENDING_MS = 30 * 60 * 1000;
const REMIND_MS = 30 * 60 * 1000; // mijoz sizdan shuncha kutsa — bir marta eslatma
const AWAY_REPEAT_MS = 12 * 3600 * 1000; // «ertalab javob beramiz» — bitta mijozga bir kechada bir marta
const MAX_NOTIF = 300, MAX_ITEMS = 400, MAX_SENT = 200;

const DEFAULT_CATS = ["Shisha", "Akril harflar", "Banner", "Lazer kesish", "Vivyeska", "UV pechat"];
const STYLES = [
  { label: "Abstrakt", q: "abstract wall art" },
  { label: "Tabiat", q: "nature landscape wall art" },
  { label: "Shahar", q: "city skyline wall art" },
  { label: "Minimalizm", q: "minimalist wall art" },
  { label: "Bolalar uchun", q: "kids cartoon wall art" },
];
// Bot «Ha, qilib beramiz» deyishi mumkin bo'lgan ishlar (so'z boshlari). Qolganiga — «aniqlab aytaman».
// «Namunalar» guruhi: mavzu nomiga qarab tayyor so'zlar (siz /soz bilan qo'shib borasiz)
const SAMPLE_WORDS = {
  "idish": ["idish", "krujka", "kruzhka", "chashka", "piyola", "likopcha", "tarelka", "kosa", "кружк", "посуд", "тарелк", "чашк"],
  "kartinka": ["kartinka", "kartina", "xolst", "holst", "холст", "картин"],
  "mdf": ["mdf", "мдф", "yog'och", "дерев"],
  "oyna kartinka": ["oyna", "shisha", "kartina", "ойна", "стекл", "зеркал"],
  "kovrik": ["kovrik", "gilamcha", "gilam", "коврик", "ковер", "ковёр"],
};
const DEFAULT_SAMPLE_TOPICS = ["Idish", "Kartinka", "MDF", "Oyna kartinka", "Kovrik"];
const KB_TTL_MS = 10 * 60 * 1000; // mijoz chatidagi tugmalar 10 daqiqa turadi
const SAMPLES_PER_SEND = 3, SAMPLE_SENDS_DAILY = 3, MAX_SAMPLE_ITEMS = 300;
const DEFAULT_PRODUCTS = ["akril", "harf", "yozuv", "peshtoq", "vivyeska", "viveska", "lazer", "shisha", "uv", "pechat", "stiker", "nakleyka", "tablichka", "laytboks", "lightbox", "orgsteklo", "pvx", "forex", "logotip", "oyna", "вывеск", "букв", "акрил", "стекл", "лазер", "наклейк", "табличк"];

// Mijozga botning birinchi xabari shu bilan boshlanadi (bot ekanini bilsin). Siz yozgan xabarlarga hech narsa qo'shilmaydi.
const INTRO = "Assalomu alaykum! Men UVIX'ning sun'iy intellekt yordamchisiman.";
// Imzo: Telegram'da alohida qatorda, qiya harflar bilan (CRM'dagi «Menejer: ...» kabi) chiqadi — say() ichida.
const SIGN = "\n\n— UVIX AI yordamchi";
const T = {
  greet: "Va alaykum assalom! UVIX Print'ga xush kelibsiz. Sizni nima qiziqtiryapti?",
  hello: "Assalomu alaykum! UVIX Print'ga xush kelibsiz. Sizni nima qiziqtiryapti?",
  can: "Ha, qilib beramiz. Muddati va narxini hozir aniqlab aytaman.",
  unknown: "Buni hozir aniqlab aytaman.",
  price: "Narxini hozir aniqlab aytamiz.",
  priceAsk: "Qaysi ish narxini bilmoqchisiz? O'lchamini yozib, rasm yuborsangiz, hozir aniqlab aytamiz.",
  gotPhoto: "Rasmni oldim, ko'rib chiqib hozir javob beraman.",
  got: "Xabaringizni oldim, hozir javob beraman.",
  welcomeBack: "Yaxshimisiz? Xabaringizni oldim, hozir javob beraman.",
  pinAgain: "Manzilimiz shu yerda 👆" + SIGN,
  oldAddr: (addr) => `Assalomu alaykum! Sizni yana ko'rganimizdan xursandmiz. Mana manzilimiz, kelishingizni kutamiz.${addr ? `\nManzil: ${addr}` : ""}${SIGN}`,
  // when: "evening" (ish tugagach, yarim tungacha), "morning" (yarim tundan ish boshlanguncha), "sunday" (yakshanba, dam olish);
  // monday: ertasi dam olish kuni bo'lsa (shanba kechqurun) — «ertaga» o'rniga «dushanba kuni»
  away: (from, when, monday) => ({
    evening: `Assalomu alaykum! Xabaringiz uchun rahmat. Bugungi ish kunimiz yakunlandi. Fikr va istaklaringizni bemalol yozib qoldiring, ${monday ? "dushanba kuni" : "ertaga"} soat ${from} da ishni boshlashimiz bilan albatta ko'rib chiqib, sizga javob beramiz. Xayrli kech!`,
    morning: `Assalomu alaykum, xayrli tong! Xabaringiz uchun rahmat. Ish kunimiz soat ${from} da boshlanadi. Fikr va istaklaringizni bemalol yozib qoldiring, ishni boshlashimiz bilan albatta ko'rib chiqib, sizga javob beramiz.`,
    sunday: `Assalomu alaykum! Xabaringiz uchun rahmat. Bugun dam olish kunimiz. Fikr va istaklaringizni bemalol yozib qoldiring, dushanba kuni soat ${from} da albatta ko'rib chiqib, sizga javob beramiz. Yaxshi dam oling!`,
  }[when]) + SIGN,
  sorry: "Kutib qolganingiz uchun uzr! Ustalarimiz hozir ish bilan band, bo'shashlari bilan o'zlari javob berishadi. Sabr qilganingiz uchun rahmat!" + SIGN,
  addrLater: "Manzilni hozir aniqlab aytaman.",
  hoursLater: "Ish vaqtini hozir aniqlab aytaman.",
  fileLine: "Fayl yoki rasmni shu chatga tashlab yuborsangiz bo'ladi.",
  worksAsk: "Qaysi turdagi ishlarni ko'rmoqchisiz?",
  worksLater: "Namunalarni hozir yuborib beraman.",
  worksEmpty: "Bu bo'limda boshqa namuna qolmadi. Boshqa turni ko'rasizmi?",
  styleAsk: "Qaysi uslub yoqadi?",
  ownIdea: "O'z fikringiz bormi? Yozib yuboring, shunga qarab aniqlashtirib taklif beramiz.",
  variantsLater: "Zo'r, shunga qarab variantlarni tayyorlab yuboramiz.",
  pickLine: "Yoqqanining raqamini yozing. Stock rasmlarda suv belgisi bor, tanlaganingizni toza holda olib beramiz. Pinterest rasmlari faqat g'oya uchun.",
  picked: (n) => `Zo'r, ${n}-variantni tanladingiz. O'lchamini kelishib, hozir aniqlab aytamiz.`,
  addr: (v) => `Manzil: ${v}`, hours: (v) => `Ish vaqti: ${v}`, map: "Joylashuvimiz xaritada:",
  works: (name) => `${name} ishlaridan namunalar.`, more: "Yana ko'rsatish", other: "Boshqa tur",
  samplesAsk: "Albatta! Qaysi ish turidan ko'rsatay?", samplesPick: "Qaysi ish turidan ko'rsatay?", samplesLimit: "Bugun namunalarni ko'p ko'rdingiz. Qolganini ertaga yoki ustamizdan so'rasangiz bo'ladi.",
  menu: ["Narx bilish", "Qilgan ishlarimiz", "Dizayn g'oyalari", "Manzil", "Ish vaqti"],
  styles: ["Abstrakt", "Tabiat", "Shahar", "Minimalizm", "Bolalar uchun"],
};

// Har mijozga doimiy teg (bitta chatda bosilsa, shu mijozning hamma xabari chiqadi): #Aziz_4821, #ig_Madina_0912
const tagOf = (ch, id, name, username) => {
  const base = String(username || name || "mijoz").replace(/^@/, "").replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "").slice(0, 24) || "mijoz";
  return `#${ch === "ig" ? "ig_" : ""}${/^\p{L}/u.test(base) ? base : "m" + base}_${String(id).replace(/\D/g, "").slice(-4) || "0"}`;
};
// Rus tilida yozgan mijozga — shu matnlarning ruscha nusxasi (yangi va'da yo'q). Sukut bo'yicha o'zbekcha.
const INTRO_RU = "Здравствуйте! Я ИИ-помощник UVIX.";
const SIGN_RU = "\n\n— UVIX AI ассистент";
const T_RU = {
  greet: "Здравствуйте! Добро пожаловать в UVIX Print. Что вас интересует?",
  can: "Да, сделаем. Сроки и цену сейчас уточню.",
  unknown: "Сейчас уточню и отвечу.",
  price: "Цену сейчас уточним.",
  priceAsk: "Цену какой работы хотите узнать? Напишите размер и пришлите фото, сейчас уточним.",
  gotPhoto: "Фото получил, посмотрю и сейчас отвечу.",
  got: "Сообщение получил, сейчас отвечу.",
  welcomeBack: "Как ваши дела? Сообщение получил, сейчас отвечу.",
  pinAgain: `Наш адрес здесь 👆${SIGN_RU}`,
  oldAddr: (addr) => `Здравствуйте! Рады видеть вас снова. Вот наш адрес, будем ждать вас.${addr ? `\nАдрес: ${addr}` : ""}${SIGN_RU}`,
  away: (from, when, monday) => ({
    evening: `Здравствуйте! Спасибо за сообщение. Наш рабочий день завершён. Смело оставляйте свои пожелания и вопросы: ${monday ? "в понедельник" : "завтра"} в ${from}, как только начнём работу, мы обязательно всё посмотрим и ответим вам. Хорошего вечера!`,
    morning: `Здравствуйте, доброе утро! Спасибо за сообщение. Наш рабочий день начинается в ${from}. Смело оставляйте свои пожелания и вопросы: как только начнём работу, мы обязательно всё посмотрим и ответим вам.`,
    sunday: `Здравствуйте! Спасибо за сообщение. Сегодня у нас выходной. Смело оставляйте свои пожелания и вопросы: в понедельник в ${from} мы обязательно всё посмотрим и ответим вам. Хорошего отдыха!`,
  }[when]) + SIGN_RU,
  sorry: `Извините за ожидание! Наши мастера сейчас заняты, как освободятся, ответят сами. Спасибо за терпение!${SIGN_RU}`,
  addrLater: "Адрес сейчас уточню.",
  hoursLater: "Время работы сейчас уточню.",
  fileLine: "Файл или фото можно отправить прямо в этот чат.",
  worksAsk: "Какие работы хотите посмотреть?",
  worksLater: "Примеры работ сейчас пришлю.",
  worksEmpty: "В этом разделе больше примеров нет. Посмотрите другой вид?",
  styleAsk: "Какой стиль нравится?",
  ownIdea: "Есть своя идея? Напишите, по ней уточним и предложим варианты.",
  variantsLater: "Отлично, по ней подготовим и пришлём варианты.",
  pickLine: "Напишите номер понравившегося. На стоковых картинках водяной знак, выбранную купим без него. Картинки Pinterest только для идеи.",
  picked: (n) => `Отлично, вы выбрали вариант ${n}. Уточним размер и сейчас ответим.`,
  addr: (v) => `Адрес: ${v}`, hours: (v) => `Время работы: ${v}`, map: "Мы на карте:",
  works: (name) => `Примеры работ: ${name}.`, more: "Ещё", other: "Другой вид",
  samplesAsk: "Конечно! Какой вид работ показать?", samplesPick: "Какой вид работ показать?", samplesLimit: "Сегодня вы уже посмотрели много примеров. Остальные можно завтра или спросить у мастера.",
  menu: ["Узнать цену", "Наши работы", "Идеи дизайна", "Адрес", "Время работы"],
  styles: ["Абстракция", "Природа", "Город", "Минимализм", "Для детей"],
};
const isRussian = (t) => {
  const s = String(t || "").toLowerCase();
  if (!/[а-яё]/.test(s) || /[ўқғҳ]/.test(s)) return false;
  if (/(салом|ассалом|рахмат|раҳмат|канча|нарх|манзил|керак|борми|қилас|киласиз|яхшимисиз)/.test(s)) return false;
  return /[ыэщъ]|(здравств|привет|сколько|можно|где |как |цена|адрес|спасибо|пожалуйста|добрый|хочу|нужно|нужен|делаете)/.test(s);
};
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const norm = (s) => String(s || "").toLowerCase().replace(/[‘’ʻʼ`´]/g, "'").replace(/\s+/g, " ").trim();
const RX = {
  greet: /(assalom|salom|salam|ассалом|салом|привет|здравствуй|добрый (день|вечер)|\bhello\b|\bhi\b)/,
  price: /(narx|нарх|qancha|necha pul|nechpul|qanchadan|qanchaga|цена|цены|стоимост|сколько|прайс|price)/,
  addr: /(manzil|манзил|adres|address|адрес|lokats|lakats|lokac|локац|location|geolok|joylash|жойлаш|qayerda|қаерда|каерда|qaerda|qanday bor|қандай бор|qanaqa bor|mo'ljal|moljal|мўлжал|orientir|ориентир|где вы|где наход|как доехать|как добраться|как проехать|where are you|how to get|xarita|карт[аеу])/,
  hours: /(ish vaqt|иш вақт|soat nech|qachongacha|nechagacha|qachon ochiq|ochiqmisiz|dam olish kun|график|до скольки|во сколько|режим работ|часы работ|working hours|open hours)/,
  can: /(qila olasiz|qilasiz|qilasizlar|qilib ber|qilsa bo'ladimi|qilish mumkin|tayyorlaysiz|chiqarasiz|bormi|делаете|можете|сделаете|можно сделать|сделать|изготов|do you make|can you)/,
  design: /(dizayn|g'oya|goya|chiroyli|дизайн|идея|красив)/,
  works: /(ishlaringiz|qilgan ish|namuna|portfolio|работы|пример)/,
};
const greetOnly = (t) => RX.greet.test(t) && norm(t).replace(RX.greet, "").replace(/(alaykum|aleykum|алейкум|алайкум|yaxshimisiz|qalaysiz)/g, "").replace(/[^\p{L}\p{N}]/gu, "").length < 4;
// Mijoz xabaridagi begona (oq ro'yxatda yo'q) linklar. Telegram ularni o'zi belgilab beradi: ochiq yozilgan (url), so'z ostiga yashirilgan (text_link),
// xabar tugmasidagi link. Email, @username va telefon — link emas. «logo.ai», «fayl.zip» kabi fayl nomini ham Telegram
// sayt deb belgilaydi — ular o'chirilmaydi. text — link o'rniga 🔗 qo'yilgan matn.
// Oq ro'yxat: shu saytlarning (va ularning ichki manzillarining: www., ru., m.) linki QOLADI, qolgan hammasi o'chadi.
// Yangi sayt qo'shish — shu ro'yxatga domenini yozish kifoya.
const LINK_ALLOW = [
  "instagram.com", "instagr.am",
  "pinterest.com", "pin.it", "pinterest.co.uk", "pinterest.de", "pinterest.fr", "pinterest.es", "pinterest.it", "pinterest.ca", "pinterest.com.au", "pinterest.com.mx", "pinterest.jp", "pinterest.co.kr",
];
// Xaritalar: butun Google yoki Yandex emas, faqat xarita sahifalari qoladi (host va yo'l birga tekshiriladi).
const LINK_ALLOW_PAGES = [
  // Yandex Xarita: yandex.uz/maps/..., qisqa yandex.uz/maps/-/..., Navigator, eski maps.yandex.ru
  { host: /^(www\.)?yandex\.(uz|ru|com|kz|by|com\.tr)$/, path: /^\/(maps|navi|harita)(\/|$)/i },
  { host: /^maps\.yandex\.(uz|ru|com|kz|by|com\.tr)$/, path: /^\/(maps(\/|$)|$)/i },
  // Google Xarita: google.com/maps/..., maps.google.com, qisqa maps.app.goo.gl/KOD va goo.gl/maps/KOD
  { host: /^(www\.)?google\.(com|co\.uz|ru|kz)$/, path: /^\/maps(\/(?!url(\/|$))|$)/i },
  { host: /^maps\.google\.(com|co\.uz|ru|kz)$/, path: /^\/(maps(\/(?!url(\/|$))|$)|$)/i },
  { host: /^maps\.app\.goo\.gl$/, path: /^\/[\w-]+\/?$/, noParam: "link" }, // ?link= begona saytga olib o'tishi mumkin
  { host: /^goo\.gl$/, path: /^\/maps\/[\w-]+\/?$/, noParam: "link" },
];
// Boshqa saytga olib o'tadigan «ko'prik» sahifalar: manzili Instagram/Pinterest, lekin begona saytni ochadi
const LINK_BRIDGE = (u) => u.hostname === "l.instagram.com" || /^\/+offsite(\/|$)/i.test(u.pathname);
// Linkning ko'rinishi emas, haqiqiy manzili (host) tekshiriladi: instagram.com.sayt.ru, sayt.ru/instagram.com,
// instagram.com@sayt.ru, o'xshash harfli nomlar — begona. Shubhali yozuv (\\, @, port) ham begona hisoblanadi.
function linkAllowed(raw) {
  const v = String(raw || "").trim();
  if (/[\\\s\u0000-\u001f]/.test(v)) return false;
  let u; try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`); } catch { return false; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port || LINK_BRIDGE(u)) return false;
  return LINK_ALLOW.some((d) => u.hostname === d || u.hostname.endsWith("." + d))
    || LINK_ALLOW_PAGES.some((x) => x.host.test(u.hostname) && x.path.test(u.pathname) && !(x.noParam && [...u.searchParams.keys()].some((k) => k.toLowerCase() === x.noParam)));
}
const FILE_NAME = /^[^\s/:?#]+\.(ai|ps|zip|mov)$/i;
function linksIn(m) {
  const src = String(m.text || m.caption || "");
  const links = [];
  let text = src;
  const ents = [...((m.text ? m.entities : m.caption_entities) || [])].sort((a, b) => b.offset - a.offset);
  for (const e of ents) {
    const part = src.slice(e.offset, e.offset + e.length);
    if (e.type === "text_link") { if (e.url && !linkAllowed(e.url)) links.unshift(e.url); }
    else if (e.type === "url" && !(FILE_NAME.test(part) && !/^www\./i.test(part)) && !linkAllowed(part)) { links.unshift(part); text = text.slice(0, e.offset) + "🔗" + text.slice(e.offset + e.length); }
  }
  for (const b of (m.reply_markup?.inline_keyboard || []).flat()) if (b?.url && !linkAllowed(b.url)) links.push(b.url);
  return { links: [...new Set(links)], text: links.length ? text : src };
}
const tashkent = (d, opts) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", ...opts }).format(d);
const tashHour = (d) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", hour: "2-digit", hourCycle: "h23" }).format(d));
const tashDow = (d) => ({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 })[new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", weekday: "short" }).format(d)];
const tashDay = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const hhmm = (d) => tashkent(d, { hour: "2-digit", minute: "2-digit", hour12: false });

// hours: CRM'dagi ish vaqti (Chatlar sozlamasi) — { isWork(), from(), externalAway() }; externalAway — Chatlar'ning
// «Ish vaqtidan tashqari» avtojavobi yoqilgan bo'lsa true (ikki marta yozilmasin).
// Egasi: uvix:bizBotCfg.ownerId (Telegram user id). U «birinchi ulagan» emas: qat'iy saqlanadi, bot uzilganda ham
// bo'shamaydi, faqat CRM admini o'zgartira oladi (PUT /api/business-bot/owner). Hali yo'q bo'lsa — CRM adminining
// UVIX botiga ulangan Telegram ID'si yoki bugungi (eski) ulanish egasi bilan qulflanadi. Boshqa ulanishlar e'tiborsiz.
function createBusinessBot({ read, write, tg, tgFile, ig, ai, search, crm = {}, hours = {}, adminTgIds = () => [], now = () => new Date(), log = () => {}, sleep = (t) => new Promise((r) => setTimeout(r, t)) }) {
  const L = (c) => (c?.lang === "ru" ? T_RU : T);
  // Ish vaqti: botning o'z sozlamasi (10:00–19:00 kabi) bo'lsa — shu, Toshkent vaqti; dam olish kunlari CRM Chatlar'dan
  const awayWhen = () => { const d = now(), dow = tashDow(d); if (dow === 0) return ["sunday", false]; return tashHour(d) >= 12 ? ["evening", dow === 6] : ["morning", false]; };
  // Yopiq davr: kechqurun 19:00 dan keyingi ish kuni 10:00 gacha (shanba kechqurun — dushanba ertalabgacha bitta davr).
  // Davr nomi = keyingi ochilish kunining sanasi; bitta mijozga bitta davrda bitta xabar.
  // Logda mijozni tanimasdan ajratish uchun: id'dan olingan 4 belgili belgi (ism yoki raqam emas)
  const mark = (c) => require("crypto").createHash("sha256").update(String(c.key)).digest("hex").slice(0, 4);
  const awayPeriod = () => { const d = now(), dow = tashDow(d), plus = dow === 0 ? 1 : tashHour(d) >= 12 ? (dow === 6 ? 2 : 1) : 0; return tashDay(new Date(d.getTime() + plus * 24 * 3600 * 1000)); };
  const isWork = () => {
    try {
      const c = read(KEY_CFG, {}) || {};
      if (/^\d\d:\d\d$/.test(c.workFrom || "") && /^\d\d:\d\d$/.test(c.workTo || "")) {
        const t = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", hour: "2-digit", minute: "2-digit", hour12: false }).format(now()).replace(/^24/, "00");
        // yakshanba — har doim dam olish kuni (eslatma va uzr ham yo'q)
        const day = tashDow(now()) !== 0 && (hours.isWorkDay ? hours.isWorkDay(now()) : true);
        return day && t >= c.workFrom && t < c.workTo;
      }
      return tashDow(now()) !== 0 && (hours.isWork ? !!hours.isWork() : true);
    } catch { return true; }
  };
  const workFrom = () => (read(KEY_CFG, {}) || {}).workFrom || hours.from?.() || "";
  // 2026-12-20: siz aytgan ish vaqti — 10:00 dan 19:00 gacha (bir marta yoziladi; /ishvaqti bilan o'zgaradi)
  { const c0 = read(KEY_CFG, {}) || {}; if (!c0.workFrom && !c0.hoursSetAt) write(KEY_CFG, { ...c0, workFrom: "10:00", workTo: "19:00", hours: c0.hours || "10:00 dan 19:00 gacha", hoursSetAt: new Date().toISOString() }); }
  const blank = () => ({ conn: null, clients: {}, notif: {}, topics: {}, pending: null, portfolio: { channelId: null, channelTitle: "", items: [], lastCat: null }, samples: { topics: {} }, sent: {}, igThread: null, lastSummaryDay: "" });
  const load = () => { const s = read(KEY, null); return s && typeof s === "object" ? { ...blank(), ...s, topics: s.topics || {}, portfolio: { ...blank().portfolio, ...(s.portfolio || {}) }, samples: { topics: {}, ...(s.samples || {}) } } : blank(); };
  let st = load();
  const save = () => write(KEY, st);
  const cfg = () => { const c = read(KEY_CFG, {}) || {}; return { location: c.location && Number.isFinite(c.location.lat) && Number.isFinite(c.location.lng) ? c.location : null, returnDays: Number.isFinite(Number(c.returnDays)) && Number(c.returnDays) > 0 ? Number(c.returnDays) : 14, address: c.address || "", hours: c.hours || "", cats: Array.isArray(c.cats) && c.cats.length ? c.cats : DEFAULT_CATS, products: Array.isArray(c.products) && c.products.length ? c.products : DEFAULT_PRODUCTS }; };
  const saveCfg = (patch) => write(KEY_CFG, { ...(read(KEY_CFG, {}) || {}), ...patch });
  const ms = () => now().getTime();
  const lockedOwner = () => { const v = (read(KEY_CFG, {}) || {}).ownerId; return v ? String(v) : ""; };
  const ownerId = () => lockedOwner() || null; // egasi — faqat saqlangan ID (ulanish bo'lmasa ham)
  const connOk = () => !!(st.conn?.id && st.conn.ownerId === lockedOwner());
  function acceptOwner(uid) {
    const locked = lockedOwner();
    if (locked) return uid === locked;
    let why = "";
    if (st.conn?.ownerId && st.conn.ownerId === uid) why = "bugungi ulanish";
    else { let admins = []; try { admins = (adminTgIds() || []).map(String); } catch { /* yo'q */ } if (admins.includes(uid)) why = "CRM'dagi akkaunt"; }
    if (!why) return false;
    saveCfg({ ownerId: uid }); log(`egasi qulflandi (${why}): user id ${uid}`);
    return true;
  }
  const ownerChat = () => (connOk() ? st.conn.ownerChat : null) || lockedOwner() || null;

  // ---------- kanallar: mijozga yozish ----------
  const kb = (rows) => (rows && rows.length ? { inline_keyboard: rows.map((r) => r.map((b) => ({ text: b.text, callback_data: b.data }))) } : undefined);
  async function say(c, text, rows, extra = {}) {
    if (c.ch === "ig") { if (!ig) return null; const r = await ig.send(c.id, { text, buttons: (rows || []).flat() }); remember(r?.mid); return r; }
    if (!st.conn?.id || !st.conn.canReply) return null;
    const sig = [SIGN, SIGN_RU].find((x) => String(text).endsWith(x));
    const payload = sig // asosiy matndan ajralib turishi uchun: imzo iqtibos ramkasi ichida, 🤖 va qiya harf
      ? { text: `${esc(String(text).slice(0, -sig.length))}\n<blockquote>🤖 <i>${esc(sig.replace(/^\s*— /, ""))}</i></blockquote>`, parse_mode: "HTML" }
      : { text };
    const hasKb = !!(rows && rows.length);
    if (hasKb) await dropButtons(c); // chatda faqat oxirgi tugmalar qoladi
    const r = await tg("sendMessage", { business_connection_id: st.conn.id, chat_id: c.id, ...payload, reply_markup: kb(rows), ...extra });
    if (hasKb && r?.message_id) c.kbMsg = { id: r.message_id, at: ms() };
    return r;
  }
  // Mijoz chatidagi tugmalar qolib ketmasin: bosilganda, yangisi chiqqanda yoki 10 daqiqadan keyin olib tashlanadi (xabar qoladi)
  async function dropButtons(c, messageId) {
    const id = messageId || c.kbMsg?.id;
    if (!id || !st.conn?.id) return;
    if (c.kbMsg?.id === id) delete c.kbMsg;
    await tg("editMessageReplyMarkup", { business_connection_id: st.conn.id, chat_id: c.id, message_id: id, reply_markup: { inline_keyboard: [] } }).catch((e) => log("tugma olinmadi:", e.message));
  }
  async function sayMedia(c, media) { // media: [{type:'photo'|'video', src, caption}]
    if (!media.length) return;
    if (c.ch === "ig") { if (!ig) return; for (const m of media) { if (/^https?:/.test(m.src)) { const r = await ig.send(c.id, { image: m.src }).catch(() => null); remember(r?.mid); } } return; }
    if (!st.conn?.id || !st.conn.canReply) return;
    const base = { business_connection_id: st.conn.id, chat_id: c.id };
    if (media.length > 1) {
      try { return await tg("sendMediaGroup", { ...base, media: media.slice(0, 10).map((m) => ({ type: m.type, media: m.src, caption: m.caption })) }); } catch (e) { log("mediaGroup:", e.message); }
    }
    for (const m of media) await tg(m.type === "video" ? "sendVideo" : "sendPhoto", { ...base, [m.type === "video" ? "video" : "photo"]: m.src, caption: m.caption }).catch((e) => log("media:", e.message));
  }
  const remember = (mid) => { if (!mid) return; st.sent[mid] = ms(); const k = Object.keys(st.sent); if (k.length > MAX_SENT) for (const x of k.slice(0, k.length - MAX_SENT)) delete st.sent[x]; };

  // ---------- sizga (bot chatiga) ----------
  async function toOwner(text, rows, extra = {}) {
    if (!ownerChat()) return null;
    return tg("sendMessage", { chat_id: ownerChat(), text, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: kb(rows), ...extra });
  }
  async function igThread() {
    if (st.igThread) return st.igThread;
    if (st.igThread === 0 && st.igThreadTriedDay === tashDay(now())) return null;
    try { const r = await tg("createForumTopic", { chat_id: ownerChat(), name: "Instagram Direct" }); st.igThread = r?.message_thread_id || 0; }
    catch { st.igThread = 0; st.igThreadTriedDay = tashDay(now()); }
    return st.igThread || null;
  }
  function trackNotif(msgId, key) {
    if (!msgId) return;
    st.notif[msgId] = key;
    const k = Object.keys(st.notif);
    if (k.length > MAX_NOTIF) for (const x of k.slice(0, k.length - MAX_NOTIF)) delete st.notif[x];
  }
  // ---------- mijozlar guruhi: har mijozga alohida mavzu ----------
  // Guruh: egasi o'z guruhida (mavzular yoqilgan, bot admin) /guruh yuborsa ulanadi. Ulanmagan bo'lsa yoki
  // guruhga yuborib bo'lmasa — eskicha, bot chatiga teg bilan.
  const group = () => { const g = (read(KEY_CFG, {}) || {}).group; return g?.id ? g : null; };
  async function topicFor(c) {
    const g = group(); if (!g) return null;
    if (c.topicId && c.topicGroup === g.id) {
      if (c.topicClosed) { await tg("reopenForumTopic", { chat_id: g.id, message_thread_id: c.topicId }).catch((e) => log("mavzu ochilmadi:", e.message)); c.topicClosed = false; log("mijoz qaytib yozdi — mavzu qayta ochildi"); }
      return c.topicId;
    }
    const base = `${c.ch === "ig" ? "IG · " : ""}${c.name || "Mijoz"}`.slice(0, 100);
    const clash = Object.values(st.clients).some((x) => x !== c && x.topicGroup === g.id && x.topicName === base);
    const name = clash ? `${base} · ${String(c.id).slice(-4)}` : base;
    const r = await tg("createForumTopic", { chat_id: g.id, name });
    c.topicId = r?.message_thread_id || null; c.topicGroup = g.id; c.topicName = name; c.topicClosed = false;
    if (c.topicId) st.topics[`${g.id}:${c.topicId}`] = c.key;
    return c.topicId;
  }
  // Mijozga oid xabarni joyiga yuborish: guruhdagi mavzusiga, bo'lmasa bot chatingizga
  async function sendPlace(c, method, body) {
    const g = group();
    if (g) {
      // Mavzu o'chgan bo'lsa — bir marta qayta ochiladi; tarmoq uzilsa (fetch failed) — 2 marta qayta urinadi (1 va 3 soniyadan keyin)
      let topicRetry = true, netRetry = 0;
      for (;;) {
        try { const th = await topicFor(c); if (th) return await tg(method, { chat_id: g.id, message_thread_id: th, ...body }); break; }
        catch (e) {
          if (topicRetry && c.topicId && /thread|topic/i.test(e.message)) { topicRetry = false; c.topicId = null; continue; }
          if (netRetry < 2 && /fetch failed|ETIMEDOUT|ECONNRESET|EAI_AGAIN|socket|network|timeout|50[234]/i.test(e.message)) { await sleep(netRetry ? 3000 : 1000); netRetry++; continue; }
          log("guruhga yuborilmadi:", e.message, netRetry ? `(${netRetry} marta qayta urinildi)` : ""); break;
        }
      }
    }
    if (!ownerChat()) return null;
    const extra = {};
    if (c.ch === "ig") { const th = await igThread(); if (th) extra.message_thread_id = th; }
    return tg(method, { chat_id: ownerChat(), ...body, ...extra });
  }
  async function bindGroup(m) {
    const chat = m.chat;
    const reply = (t) => tg("sendMessage", { chat_id: chat.id, message_thread_id: m.message_thread_id, text: t }).catch(() => {});
    if (!chat.is_forum) { await reply("Guruhda «Mavzular» (Темы) yoqilmagan. Yoqib, /guruh ni qayta yuboring."); return; }
    try {
      const me = await tg("getMe", {});
      const mb = await tg("getChatMember", { chat_id: chat.id, user_id: me.id });
      if (mb?.status !== "administrator" || mb.can_manage_topics === false) { await reply("Botni guruhga admin qiling va «Mavzularni boshqarish» ruxsatini bering, keyin /guruh ni qayta yuboring."); return; }
      const ow = await tg("getChatMember", { chat_id: chat.id, user_id: Number(ownerId()) });
      if (!["creator", "administrator", "member"].includes(ow?.status)) return;
    } catch (e) { log("guruh tekshirilmadi:", e.message); await reply("Guruhni tekshirib bo'lmadi. Bot admin ekanini tekshirib, /guruh ni qayta yuboring."); return; }
    saveCfg({ group: { id: String(chat.id), title: chat.title || "" } });
    log(`mijozlar guruhi ulandi: chat id ${chat.id}`);
    await reply("Guruh ulandi. Endi har mijoz o'z mavzusida bo'ladi. 2 hafta yozmagan mijozning mavzusi yopiladi, qaytib yozsa qayta ochiladi. Mavzuda yozgan javobingiz mijozga sizning nomingizdan ketadi.");
    await toOwner(`Mijozlar guruhi ulandi: <b>${esc(chat.title || "guruh")}</b>.`).catch(() => {});
  }

  // ---------- «Namunalar» guruhi: har mavzu bitta ish turi, rasmlar shu mavzuga tashlanadi ----------
  const samplesGroup = () => { const g = (read(KEY_CFG, {}) || {}).samples; return g?.id ? g : null; };
  const sampleTopics = () => Object.entries(st.samples.topics || {}).map(([tid, t]) => ({ tid, ...t })).filter((t) => (t.items || []).length);
  const wordsOf = (t) => { const n = norm(t.name); return [...new Set([...(SAMPLE_WORDS[n] || []), ...n.split(/[^\p{L}0-9']+/u).filter((w) => w.length >= 3), ...(t.words || [])].map(norm).filter(Boolean))]; };
  const hit = (t, w) => (w.length < 4 ? new RegExp(`(^|[^\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}]|$)`, "u").test(t) : t.includes(w));
  // Mijoz matni qaysi mavzuga mos: eng ko'p so'z mos kelgani; teng bo'lsa yoki hech biri — null (tugmalar chiqadi)
  function matchTopic(text) {
    const t = norm(text); if (!t) return null;
    // teng bo'lsa: nomidagi so'zlarning ko'prog'i mos kelgani («kartinka» → Kartinka, «oyna kartinka» emas)
    const nameFit = (x) => { const ws = norm(x.name).split(/[^\p{L}0-9']+/u).filter((w) => w.length >= 3); return ws.length ? ws.filter((w) => hit(t, w)).length / ws.length : 0; };
    const scored = sampleTopics().map((x) => ({ x, n: wordsOf(x).filter((w) => hit(t, w)).length, f: nameFit(x) })).filter((y) => y.n > 0).sort((a, b) => b.n - a.n || b.f - a.f);
    if (!scored.length || (scored[1] && scored[1].n === scored[0].n && scored[1].f === scored[0].f)) return null;
    return scored[0].x;
  }
  function topicRec(tid, name) {
    const T = st.samples.topics;
    if (!T[tid]) T[tid] = { name: name || "Mavzu", words: [], items: [] };
    else if (name && (!T[tid].name || T[tid].name === "Mavzu")) T[tid].name = name;
    return T[tid];
  }
  async function bindSamples(m) {
    const chat = m.chat;
    const reply = (t) => tg("sendMessage", { chat_id: chat.id, message_thread_id: m.message_thread_id, text: t }).catch(() => {});
    if (group()?.id === String(chat.id)) { await reply("Bu guruh mijozlar guruhi sifatida ulangan. Namunalar uchun alohida guruh oching."); return; }
    if (!chat.is_forum) { await reply("Guruhda «Mavzular» (Темы) yoqilmagan. Yoqib, /namuna ni qayta yuboring."); return; }
    try {
      const me = await tg("getMe", {});
      const mb = await tg("getChatMember", { chat_id: chat.id, user_id: me.id });
      if (mb?.status !== "administrator") { await reply("Botni guruhga admin qiling, keyin /namuna ni qayta yuboring."); return; }
    } catch (e) { log("namunalar guruhi tekshirilmadi:", e.message); await reply("Guruhni tekshirib bo'lmadi. Bot admin ekanini tekshirib, /namuna ni qayta yuboring."); return; }
    const prev = samplesGroup();
    saveCfg({ samples: { id: String(chat.id), title: chat.title || "", defaultsDone: prev?.id === String(chat.id) ? !!prev.defaultsDone : false } });
    log(`namunalar guruhi ulandi: chat id ${chat.id}`);
    // Standart mavzular: guruhda hali yo'qlarini bot o'zi ochadi (bir marta; o'chirsangiz, qayta ochmaydi)
    let made = [], failed = false;
    if (!samplesGroup().defaultsDone) {
      const have = new Set(Object.values(st.samples.topics || {}).map((t) => norm(t.name)));
      for (const name of DEFAULT_SAMPLE_TOPICS) {
        if (have.has(norm(name))) continue;
        try { const r = await tg("createForumTopic", { chat_id: chat.id, name }); if (r?.message_thread_id) { topicRec(String(r.message_thread_id), name); made.push(name); } }
        catch (e) { log("namuna mavzusi ochilmadi:", e.message); failed = true; break; }
      }
      if (!failed) saveCfg({ samples: { ...samplesGroup(), defaultsDone: true } });
      save();
    }
    await reply(`Namunalar guruhi ulandi.${made.length ? ` Ochilgan mavzular: ${made.join(", ")}.` : ""}${failed ? " Mavzularni ocholmadim: botga «Mavzularni boshqarish» ruxsatini bering va /namuna ni qayta yuboring." : ""} Rasmlarni o'z mavzusiga tashlang. Mavzuda /soz oyna, зеркало deb yozsangiz, bot shu so'zlarni ham taniydi.`);
  }
  // Namunalar guruhidagi xabar: yangi mavzu, nom o'zgarishi, rasm/video, /soz
  async function onSamplesMessage(m) {
    const tid = m.message_thread_id && (m.is_topic_message || m.forum_topic_created) ? String(m.message_thread_id) : null;
    if (m.forum_topic_created) { topicRec(String(m.message_thread_id), m.forum_topic_created.name); log("namunalar: yangi mavzu"); return save(); }
    if (m.forum_topic_edited?.name && tid) { topicRec(tid).name = m.forum_topic_edited.name; return save(); }
    if (/^\/soni(@\w+)?\b/.test(String(m.text || "")) && String(m.from?.id) === ownerId()) {
      const n = Number(String(m.text).replace(/^\/soni(@\w+)?\s*/, ""));
      const ok = Number.isInteger(n) && n >= 1 && n <= 10;
      if (ok) saveCfg({ samples: { ...samplesGroup(), per: n } });
      await tg("sendMessage", { chat_id: m.chat.id, message_thread_id: m.message_thread_id, text: ok ? `Endi mijozga bir martada ${n} ta namuna ketadi.` : "1 dan 10 gacha son yozing, masalan /soni 3" }).catch(() => {});
      return;
    }
    if (!tid) return;
    const rec = topicRec(tid, m.reply_to_message?.forum_topic_created?.name);
    const text = String(m.text || "");
    if (/^\/soz(@\w+)?\b/.test(text)) {
      if (String(m.from?.id) !== ownerId()) return save();
      const add = text.replace(/^\/soz(@\w+)?\s*/, "").split(/[,;\n]+/).map((w) => norm(w)).filter(Boolean);
      rec.words = [...new Set([...(rec.words || []), ...add])].slice(0, 60);
      await tg("sendMessage", { chat_id: m.chat.id, message_thread_id: m.message_thread_id, text: `«${rec.name}» so'zlari: ${wordsOf(rec).join(", ")}` }).catch(() => {});
      return save();
    }
    const media = m.photo?.length ? { type: "photo", fileId: m.photo[m.photo.length - 1].file_id } : m.video ? { type: "video", fileId: m.video.file_id } : null;
    if (!media) return save();
    rec.items = [...(rec.items || []), { ...media, cap: norm(m.caption || "").slice(0, 200), at: ms() }].slice(-MAX_SAMPLE_ITEMS);
    log(`namunalar: rasm qo'shildi (${rec.items.length} ta)`);
    return save();
  }
  // Mijozga namuna: mos mavzudan 3 tadan; izoh so'zlari mijoz so'ziga mos rasmlar oldinga
  async function samplesMenu(c, hi, text = "") {
    const list = sampleTopics();
    const t = text ? matchTopic(text) : null;
    if (t) return samplesPage(c, t.tid, 0, text);
    const rows = []; for (let k = 0; k < list.length; k += 2) rows.push(list.slice(k, k + 2).map((x) => ({ text: x.name.slice(0, 40), data: `bc:s:${x.tid}:0` })));
    await auto(c, hi && c.lang !== "ru" ? `Va alaykum assalom! ${L(c).samplesAsk}` : L(c).samplesAsk, rows);
  }
  // Bir martada nechta rasm: Namunalar guruhida /soni N (sukut bo'yicha 3)
  const samplesPer = () => { const n = Number(samplesGroup()?.per); return n >= 1 && n <= 10 ? n : SAMPLES_PER_SEND; };
  // Navbatdagi rasmlar: mijoz ko'rganlari qayta ketmaydi; hammasi ko'rilgan bo'lsa — boshidan
  function nextSamples(c, rec, tid, n, q = "") {
    const qw = norm(q).split(/[^\p{L}0-9'#]+/u).map((w) => w.replace(/^#/, "")).filter((w) => w.length >= 3);
    const score = (it) => qw.filter((w) => it.cap && it.cap.includes(w)).length;
    const items = rec.items.map((it, i) => ({ it, i })).sort((a, b) => score(b.it) - score(a.it) || b.i - a.i).map((x) => x.it);
    c.seen = c.seen || {};
    let seen = new Set(c.seen[tid] || []);
    let fresh = items.filter((x) => !seen.has(x.fileId));
    if (!fresh.length) { seen = new Set(); fresh = items; }
    const chunk = fresh.slice(0, n);
    c.seen[tid] = [...seen, ...chunk.map((x) => x.fileId)].slice(-MAX_SAMPLE_ITEMS);
    return { chunk, more: fresh.length > chunk.length };
  }
  async function samplesPage(c, tid, page, text) {
    const rec = st.samples.topics[tid];
    if (!rec || !(rec.items || []).length) return samplesMenu(c);
    if (text !== undefined) c.sampleQuery = norm(text).slice(0, 200);
    const d = tashDay(now());
    if (c.sampleDay !== d) { c.sampleDay = d; c.sampleSends = 0; }
    if (c.sampleSends >= SAMPLE_SENDS_DAILY) { await auto(c, L(c).samplesLimit); return; }
    if (!canAuto(c)) return;
    const { chunk } = nextSamples(c, rec, tid, samplesPer(), c.sampleQuery || "");
    c.autoCount++; c.sampleSends++;
    await sayMedia(c, chunk.map((x) => ({ type: x.type, src: x.fileId })));
    await say(c, L(c).works(rec.name), [[{ text: L(c).more, data: `bc:s:${tid}:1` }, { text: L(c).other, data: "bc:so" }]]);
    c.lastAuto = L(c).works(rec.name);
  }
  // Siz mijoz chatida /namuna [tur] [son] yozsangiz (eski mijozga ham). Tur aniq bo'lmasa — mijozga hech narsa,
  // sizga bot chatida tugmalar. Buyruq yozuvi mijoz chatidan o'chiriladi (ruxsat bo'lsa).
  async function ownerSamplesCommand(bm) {
    if (st.conn?.canDeleteAll) await tg("deleteBusinessMessages", { business_connection_id: st.conn.id, message_ids: [bm.message_id] }).catch((e) => log("buyruq o'chirilmadi:", e.message));
    const c = client("tg", bm.chat.id, { name: nameOf(bm.chat), username: bm.chat?.username });
    const args = String(bm.text || "").replace(/^\/namuna(@\w+)?\s*/i, "").trim();
    const m = args.match(/(?:^|\s)(\d{1,2})$/);
    const n = m ? Math.min(10, Math.max(1, Number(m[1]))) : samplesPer();
    const what = (m ? args.slice(0, m.index) : args).trim();
    const list = sampleTopics();
    if (!list.length) { await toOwner("Namunalar guruhida hali rasm yo'q. Avval rasmlarni mavzularga tashlang."); return save(); }
    const exact = what && list.find((x) => norm(x.name) === norm(what));
    const t = exact || (what ? matchTopic(what) : null);
    if (t) { await ownerSendSamples(c, t.tid, n); return save(); }
    if (!what) { await ownerAskInChat(c, n); return save(); } // tur aytilmadi — tugmalar mijoz chatining o'zida
    const rows = []; for (let k = 0; k < list.length; k += 2) rows.push(list.slice(k, k + 2).map((x) => ({ text: x.name.slice(0, 40), data: `bb:n:${x.tid}:${n}:${c.key}` })));
    await toOwner(`${what ? `«${esc(what)}» degan namuna topilmadi. ` : ""}${esc(c.name)} uchun qaysi namunani yuboray? Mijozga hali hech narsa ketmadi.`, rows);
    return save();
  }
  async function ownerSendSamples(c, tid, n) {
    const rec = st.samples.topics[tid];
    if (!rec || !(rec.items || []).length) return "Bu mavzuda rasm yo'q";
    const { chunk } = nextSamples(c, rec, tid, n);
    await sayMedia(c, chunk.map((x) => ({ type: x.type, src: x.fileId })));
    await say(c, L(c).works(rec.name), [[{ text: L(c).more, data: `bc:n:${tid}:${n}` }, { text: L(c).other, data: `bc:no:${n}` }]]);
    log(`siz chaqirgan namuna yuborildi: ${chunk.length} ta`);
    return `${rec.name}: ${chunk.length} ta rasm yuborildi`;
  }
  // /namuna (tur aytilmagan): mijoz chatida sizning nomingizdan tur tugmalari. Bosishni siz ham, mijoz ham qila oladi.
  async function ownerAskInChat(c, n) {
    const list = sampleTopics();
    const rows = []; for (let k = 0; k < list.length; k += 2) rows.push(list.slice(k, k + 2).map((x) => ({ text: x.name.slice(0, 40), data: `bc:n:${x.tid}:${n}` })));
    await say(c, L(c).samplesPick + (c.lang === "ru" ? SIGN_RU : SIGN), rows);
  }
  // Namuna tugmalari: bc:n / bc:no (/namuna dan keyin) — siz ham, mijoz ham, eski mijozda ham.
  // bc:s / bc:so (bot o'zi chiqargan) — siz bossangiz ham ishlaydi. Mijozga kuniga chegara bor, sizga yo'q.
  async function samplesButton(c, data, byOwner) {
    const [, kind, a, b] = String(data).split(":");
    if (!byOwner) c.lastAt = ms();
    if (kind === "no" || kind === "so") { await ownerAskInChat(c, Number(a) || samplesPer()); save(); return ""; }
    const tid = String(a), n = kind === "n" ? Number(b) || samplesPer() : samplesPer();
    if (!byOwner) {
      const d = tashDay(now());
      if (c.sampleDay !== d) { c.sampleDay = d; c.sampleSends = 0; }
      if (c.sampleSends >= SAMPLE_SENDS_DAILY) { await say(c, L(c).samplesLimit); save(); return ""; }
      c.sampleSends++;
    }
    const r = await ownerSendSamples(c, tid, n);
    save(); return byOwner ? r : "";
  }


  // ---------- mijozdan kelgan linklar o'chiriladi ----------
  // Telegram'da kelgan xabarni tahrirlab bo'lmaydi, shuning uchun linkli xabar BUTUNLAY o'chadi. O'chirish qaytarilmaydi:
  // avval matn, rasm va link (bosilmaydigan matn ko'rinishida) sizga nusxa bo'lib yetib boradi, faqat shundan keyin o'chiriladi.
  // Kerakli ruxsat: Telegram Business → Chatbotlar → kelgan xabarlarni o'chirish (can_delete_all_messages).
  let linkCtx = null; // hozir ishlanayotgan linkli xabar: { links, text, media, copied }
  const linkLines = () => (linkCtx ? `\n\n🔗 Link (mijoz chatidan olinadi):\n${linkCtx.links.map((u) => `<code>${esc(u.slice(0, 300))}</code>`).join("\n")}` : "");
  const linkFits = () => linkCtx.text.length <= 600 && linkCtx.links.every((u) => u.length <= 300); // oddiy bildirishnomada kesilmay sig'adi
  async function canDeleteIncoming(connId) {
    if (st.conn?.canDeleteAll) return true;
    // ruxsat keyin yoqilgan bo'lishi mumkin — yangisini so'raymiz
    try { await handleUpdate({ business_connection: await tg("getBusinessConnection", { business_connection_id: connId }), quiet: true }); } catch (e) { log("ruxsat tekshirilmadi:", e.message); }
    if (st.conn?.canDeleteAll) return true;
    if (!st.linkWarned) {
      st.linkWarned = true; save();
      await toOwner("Mijozdan link keldi, lekin uni o'chirolmadim: ruxsat yo'q. Telegram → Sozlamalar → Telegram Business → Chatbotlar'da botga <b>kelgan xabarlarni o'chirish</b> ruxsatini yoqing.").catch(() => {});
    }
    return false;
  }
  // Nusxa to'liq ketmagan bo'lsa (uzun matn, rasm yoki bildirishnoma navbati kelmagan) — alohida to'liq nusxa
  async function copyLinkMessage(c) {
    const m = linkCtx.media;
    const head = `${esc(c.tag || "")} <b>${esc(c.name)}:</b> `;
    try {
      let r = null;
      if (m) { const [method, field] = MEDIA_SEND[m.kind]; r = await sendPlace(c, method, { [field]: m.fileId }); if (!r) return false; }
      // Telegram chegarasi 4096 belgi: uzun matn bo'laklab ketadi
      const parts = linkCtx.text.match(/[\s\S]{1,3000}/gu) || [""];
      for (const [i, x] of parts.entries()) { r = await sendPlace(c, "sendMessage", { text: `${i ? "" : head}${esc(x)}`, parse_mode: "HTML", disable_web_page_preview: true }); if (!r) return false; }
      for (const u of linkCtx.links) { r = await sendPlace(c, "sendMessage", { text: `🔗 Link (mijoz chatidan olinadi):\n<code>${esc(u.slice(0, 3000))}</code>`, parse_mode: "HTML", disable_web_page_preview: true }); if (!r) return false; }
      trackNotif(r?.message_id, c.key);
      return true;
    } catch (e) { log("linkli xabar nusxasi ketmadi:", e.message); return false; }
  }
  async function removeLinkMessage(c, messageId) {
    if (!linkCtx.copied && !(await copyLinkMessage(c))) { log("nusxa yetib bormadi — linkli xabar o'chirilmadi"); return; }
    for (let i = 0; ; i++) {
      try { await tg("deleteBusinessMessages", { business_connection_id: st.conn.id, message_ids: [messageId] }); log("mijozdan kelgan linkli xabar o'chirildi"); return; }
      catch (e) {
        if (i < 2 && /fetch failed|ETIMEDOUT|ECONNRESET|EAI_AGAIN|socket|network|timeout|50[234]/i.test(e.message)) { await sleep(i ? 3000 : 1000); continue; }
        log("linkli xabar o'chirilmadi:", e.message);
        await sendPlace(c, "sendMessage", { text: "Mijozdan kelgan linkni o'chirib bo'lmadi, o'zingiz o'chiring." }).catch(() => {});
        return;
      }
    }
  }

  const MEDIA_SEND = { photo: ["sendPhoto", "photo"], video: ["sendVideo", "video"], document: ["sendDocument", "document"], voice: ["sendVoice", "voice"], audio: ["sendAudio", "audio"] };
  async function notify(c, { text = "", media = null, tags = [], sentToClient = "" } = {}) {
    const tagLine = [c.ch === "ig" ? "Instagram" : null, ...tags].filter(Boolean).map((t) => `[${esc(t)}]`).join(" ");
    let body = `${esc(c.tag || "")} <b>Yangi xabar · ${esc(c.name)}</b>${tagLine ? "  " + tagLine : ""}`.trim();
    if (text) body += `\n${esc(text).slice(0, 700)}`;
    else if (media) body += `\n<i>${media.kind === "voice" ? "Ovozli xabar" : media.kind === "document" ? "Fayl" : media.kind === "video" ? "Video" : "Rasm"}</i>`;
    body += linkLines();
    body += sentToClient ? `\n\nMijozga ketdi: «${esc(sentToClient)}»` : (c.mode === "silent" ? "\n\nBot mijozga hech narsa yozmadi. Javobni o'zingiz berasiz." : "");
    const rows = [[{ text: "Javob berish", data: `bb:r:${c.key}` }, { text: "Keyinroq", data: `bb:l:${c.key}` }]];
    let r = null;
    try {
      if (media?.fileId && c.ch === "tg") {
        const m = MEDIA_SEND[media.kind];
        if (m) r = await sendPlace(c, m[0], { [m[1]]: media.fileId, caption: body.slice(0, 1000), parse_mode: "HTML", reply_markup: kb(rows) });
      }
      if (!r) r = await sendPlace(c, "sendMessage", { text: media?.url ? `${body}\n${esc(media.url)}` : body, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: kb(rows) });
    } catch (e) { log("notify:", e.message); }
    if (linkCtx && r && linkFits() && (!linkCtx.media || (media?.fileId && body.length <= 1000))) linkCtx.copied = true;
    trackNotif(r?.message_id, c.key);
    c.lastNotifAt = ms(); c._n = true;
    if (!c.needsOwnerSince) { c.needsOwnerSince = ms(); c.reminded = false; c.offHours = !isWork(); }
    return r;
  }

  // ---------- mijozlar ----------
  function client(ch, id, info = {}) {
    const key = `${ch}:${id}`;
    let c = st.clients[key];
    if (!c) {
      const known = ch === "tg" ? !!crm.isKnown?.(id, info.username) : false;
      c = st.clients[key] = { key, ch, id: String(id), name: info.name || "Mijoz", username: info.username || "", firstAt: ms(), lastAt: 0, mode: known ? "silent" : "bot", human: false, waiting: false, price: false, stage: null, variants: [], autoDay: "", autoCount: 0, lastNotifAt: 0, lastText: "", known };
    }
    if (info.name && c.name === "Mijoz") c.name = info.name;
    if (info.username) c.username = info.username;
    if (!c.tag) c.tag = tagOf(ch, id, c.name, c.username);
    if (c.mode === "bot" && (c.human || ms() - c.firstAt > SESSION_MS)) c.mode = "silent";
    return c;
  }
  const openOrder = (c) => c.ch === "tg" && !!crm.hasOpenOrder?.(c.id, c.username);
  const silentTags = (c) => [openOrder(c) ? "Ochiq buyurtma" : "Eski mijoz"];
  function canAuto(c) {
    const d = tashDay(now());
    if (c.autoDay !== d) { c.autoDay = d; c.autoCount = 0; }
    return c.autoCount < AUTO_DAILY_MAX;
  }
  // Avtojavob. Mijozga botning birinchi xabari (va 2 haftadan keyingi iliq salom) INTRO bilan boshlanadi.
  // Bot o'zi boshlagan xabar (salom, iliq salom, «xabaringizni oldim», uzr, «ertalab javob beramiz»):
  // bitta mijozga kuniga ko'pi bilan BITTA. Mijozning savoli yoki tugmasiga javoblar bu chegaraga kirmaydi.
  async function initiate(c, text, rows, opts) {
    const d = tashDay(now());
    if (c.initDay === d) { c.lastAuto = ""; log("kunlik chegara: bot o'zi boshlagan xabar yuborilmadi"); return false; }
    const out = await auto(c, text, rows, opts);
    if (out) c.initDay = d;
    return out;
  }
  const withIntro = (text, c) => c?.lang === "ru" ? `${INTRO_RU} ${String(text).replace(/^Здравствуйте[!,.]?\s*/i, "")}` : `${INTRO} ${String(text).replace(/^(Va alaykum assalom|Assalomu alaykum)[!,.]?\s*/i, "")}`;
  async function auto(c, text, rows, { intro = false } = {}) {
    c.lastAuto = "";
    if (!canAuto(c)) return false;
    c.autoCount++;
    const signed = [SIGN, SIGN_RU].some((x) => String(text).endsWith(x)); // imzo bor — «men yordamchiman» shart emas
    const out = !signed && (intro || !c.introduced) ? withIntro(text, c) : text;
    c.introduced = true; c.lastAuto = out;
    await say(c, out, rows);
    return out;
  }
  const menuRows = (c) => { const m = L(c).menu; return [
    [{ text: m[0], data: "bc:m:price" }, { text: m[1], data: "bc:m:works" }],
    [{ text: m[2], data: "bc:m:design" }, { text: m[3], data: "bc:m:addr" }],
    [{ text: m[4], data: "bc:m:hours" }],
  ]; };
  const knownProduct = (t) => cfg().products.some((p) => { const w = String(p).toLowerCase(); return w.length < 4 ? new RegExp(`(^|[^\\p{L}])${w}([^\\p{L}]|$)`, "u").test(t) : t.includes(w); });

  // ---------- savollar statistikasi (bilim varag'i uchun) ----------
  const qKey = (t) => [...new Set(norm(t).replace(/\d+([.,]\d+)?/g, " N ").split(/[^\p{L}N']+/u).map((w) => w.replace(/^'+|'+$/g, "")).filter((w) => w.length >= 3 && !STOP.has(w)))].sort().join(" ");
  // Savolga o'xshaydimi: «?» bor, mavzu so'zi bor (narx, manzil...) yoki kamida 3 ta mazmunli so'z.
  // Stiker, bo'sh xabar, salom-alik, «xop», «rahmat» kabilar kirmaydi.
  const questionKey = (text) => {
    const t = String(text || "").trim();
    if (!t || /^\[[^\]]*\]$/.test(t) || /^(📎|🙂)/u.test(t) || greetOnly(norm(t)) || /^\d{1,3}$/.test(t)) return "";
    const key = qKey(t); if (!key) return "";
    const n = norm(t);
    const topical = TOPICS.some(([, k]) => RX[k].test(n));
    return t.includes("?") || topical || key.split(" ").length >= 3 ? key : "";
  };
  function logQuestion(c, text) {
    const t = String(text || "").trim();
    const key = questionKey(t); if (!key) return;
    const q = read(KEY_QS, null) || { items: [] };
    const from = ms() - QS_DAYS * 24 * 3600 * 1000;
    q.items = (q.items || []).filter((x) => x.at >= from);
    q.items.push({ at: ms(), ch: c.ch, id: String(c.id), tag: c.tag || "", text: t.slice(0, 300), key });
    if (q.items.length > QS_MAX) q.items = q.items.slice(-QS_MAX);
    write(KEY_QS, q);
  }
  // Manbalar: bot yig'gan savollar + CRM «Chatlar»da saqlangan mijoz xabarlari (shaxsiy chatlar, faqat kiruvchi).
  // Bir xabar ikkala joyda bo'lsa (bir mijoz, bir xil savol, 10 daqiqa ichida) — bir marta sanaladi.
  function questionStats(days = 30, top = 15) {
    const from = ms() - days * 24 * 3600 * 1000;
    const botItems = ((read(KEY_QS, null) || {}).items || []).filter((x) => x.at >= from).map((x) => ({ ...x, src: "bot" }));
    let crmItems = [];
    try {
      crmItems = (crm.clientMessages?.(from) || []).map((m) => {
        const t = String(m.text || "").trim();
        const key = questionKey(t); if (!key) return null;
        const id = String(m.chatId).replace(/^on:/, "");
        return { at: m.at, ch: "tg", id, tag: `crm:${m.chatId}`, text: t.slice(0, 300), key, src: "crm" };
      }).filter(Boolean);
    } catch (e) { log("CRM chatlari o'qilmadi:", e.message); }
    const seen = new Set();
    const items = [];
    for (const x of [...botItems, ...crmItems]) {
      const d = `${x.id || x.tag}|${x.key}|${Math.floor(x.at / 600000)}`;
      if (seen.has(d)) continue; seen.add(d); items.push(x);
    }
    const groups = new Map();
    for (const x of items) {
      const g = groups.get(x.key) || { count: 0, clients: new Set(), example: "", lastAt: 0 };
      g.count++; g.clients.add(x.id || x.tag); if (x.at >= g.lastAt) { g.lastAt = x.at; g.example = x.text; }
      groups.set(x.key, g);
    }
    const list = [...groups.values()].map((g) => ({ question: g.example, count: g.count, clients: g.clients.size, lastAt: new Date(g.lastAt).toISOString() }))
      .sort((a, b) => b.clients - a.clients || b.count - a.count).slice(0, top);
    const topics = TOPICS.map(([label, k]) => ({ topic: label, count: items.filter((x) => RX[k].test(norm(x.text))).length })).filter((x) => x.count).sort((a, b) => b.count - a.count);
    return { days, total: items.length, fromBot: items.filter((x) => x.src === "bot").length, fromCrm: items.filter((x) => x.src === "crm").length, clients: new Set(items.map((x) => x.id || x.tag)).size, topics, top: list };
  }
  function questionStatsText(s) {
    if (!s.total) return `So'nggi ${s.days} kunda mijozlardan savol yozilmadi. Bot yig'ib boryapti.`;
    const lines = [`<b>Eng ko'p so'ralgan savollar</b> (so'nggi ${s.days} kun: ${s.total} ta xabar, ${s.clients} mijoz; CRM chatlaridan ${s.fromCrm}, botdan ${s.fromBot})`];
    if (s.topics.length) lines.push("", "Mavzular: " + s.topics.map((t) => `${esc(t.topic)} ${t.count}`).join(", "));
    lines.push("");
    s.top.forEach((q, i) => lines.push(`${i + 1}. «${esc(q.question).slice(0, 120)}» — ${q.clients} mijoz${q.count > q.clients ? `, ${q.count} marta` : ""}`));
    return lines.join("\n");
  }

  // Mijozdan kelgan xabar (ikkala kanal uchun). Sizga yuborilgan bo'lsa va ish vaqtidan tashqari bo'lsa —
  // yangi (yoki uzoq vaqtdan keyin qaytgan) mijozga bir marta «ertalab javob beramiz».
  async function onClientMessage(c, msg) {
    if (msg?.text && /[a-zа-яё]/i.test(msg.text)) c.lang = isRussian(msg.text) ? "ru" : (/[a-z]{3,}/i.test(msg.text) || /[ўқғҳ]/i.test(msg.text) || /[а-яё]/i.test(msg.text) ? "uz" : c.lang);
    try { logQuestion(c, msg?.text); } catch (e) { log("savol yozilmadi:", e.message); }
    c._n = false; c._welcomed = false;
    await route(c, msg);
    const canTalk = c.ch === "ig" ? !!ig : !!st.conn?.canReply;
    // Eski mijozga ham (bot boshqa paytda jim turadi): ish vaqtidan tashqari yozsa — «ertalab javob beramiz».
    // Siz shu chatda oxirgi 3 soatda yozgan bo'lsangiz — yubormaydi (suhbat davom etyapti).
    const isNew = c.mode === "bot" || c._welcomed;
    if ((isNew ? c._n : true) && canTalk && !isWork() && !hours.externalAway?.() && ms() - (c.lastOwnerAt || 0) > OWNER_ACTIVE_MS && c.awayPeriod !== awayPeriod()) {
      if (await initiate(c, L(c).away(workFrom() || "10:00", ...awayWhen()))) { c.awaySentAt = ms(); c.awayPeriod = awayPeriod(); log(`ish vaqtidan tashqari — «ertalab javob beramiz» yuborildi (mijoz belgisi ${mark(c)})`); }
    }
    // Guruh ulangan bo'lsa: mijozning har xabari (bot o'zi javob bergan bo'lsa ham) uning mavzusida ko'rinadi
    if (group() && !c._n && (msg?.text || msg?.media)) {
      const body = `<b>${esc(c.name)}:</b> ${msg.text ? esc(msg.text).slice(0, 700) : "<i>rasm yoki fayl</i>"}${linkLines()}${c.lastAuto ? `\n\nBot javob berdi: «${esc(c.lastAuto)}»` : ""}`;
      const r = await sendPlace(c, "sendMessage", { text: body, parse_mode: "HTML", disable_web_page_preview: true }).catch((e) => log("mavzu:", e.message));
      if (linkCtx && r && !linkCtx.media && linkFits()) linkCtx.copied = true;
    }
    delete c._n; delete c._welcomed;
    return save();
  }
  async function route(c, { text = "", media = null }) {
    const first = !c.lastText && !c.lastMediaAt;
    const prevAt = Math.max(c.lastAt || 0, c.lastOwnerAt || 0, (c.ch === "tg" && crm.lastContactAt?.(c.id, ms() - 5 * 60 * 1000)) || 0);
    c.lastAt = ms(); c.waiting = true;
    if (text) c.lastText = text.slice(0, 300); if (media) c.lastMediaAt = ms();
    const t = norm(text);
    log(`mijoz xabari: ${c.ch}, ${c.mode === "bot" ? "yangi mijoz" : c.known ? "oldin yozgan (CRM/Telegram)" : c.human ? "siz yozgansiz" : "eski mijoz"}${c.ch === "tg" && !st.conn?.canReply ? ", javob ruxsati yo'q" : ""}`);
    if (c.mode !== "bot" || (c.ch === "tg" && !st.conn?.canReply)) {
      // Uzoq vaqt (sukut bo'yicha 14 kun) yozmagan eski mijoz: faqat iliq salom (menyusiz), xabar baribir sizga.
      // Ochiq buyurtmasi bo'lsa yoki yaqinda yozishgan bo'lsa — bot jim.
      // Eski mijoz manzil/lokatsiya so'rasa: qisqa salom + lokatsiya (bot boshqa hech narsa demaydi).
      // Siz shu chatda 10 daqiqa ichida yozgan bo'lsangiz — bot aralashmaydi.
      const canTalk = c.ch === "ig" ? !!ig : !!st.conn?.canReply;
      if (!media && RX.addr.test(t) && canTalk && (cfg().location || cfg().address) && ms() - (c.lastOwnerAt || 0) > OWNER_RECENT_MS) {
        log("eski mijoz manzil so'radi — lokatsiya yuborildi");
        await oldClientAddr(c);
        await notify(c, { text, tags: ["Manzil so'radi"], sentToClient: c.lastAuto || "" });
        return save();
      }
      const away = !prevAt || ms() - prevAt >= cfg().returnDays * 24 * 3600 * 1000;
      if (c.mode === "silent" && away && !openOrder(c) && (c.ch === "ig" ? !!ig : !!st.conn?.canReply)) {
        log("eski mijoz uzoq vaqtdan keyin yozdi — iliq salom");
        c._welcomed = true;
        const sent = await initiate(c, L(c).welcomeBack, undefined, { intro: true });
        await notify(c, { text, media, tags: ["Eski mijoz qaytdi"], sentToClient: sent || "" });
        return save();
      }
      if (group() || ms() - (c.lastNotifAt || 0) > QUIET_NOTIFY_MS) await notify(c, { text, media, tags: silentTags(c) });
      return save();
    }
    // 1) variant tanlash
    if (c.stage === "pick" && /^\d{1,2}$/.test(t)) {
      const v = c.variants.find((x) => x.n === Number(t));
      if (v) {
        c.stage = null;
        const said = L(c).picked(v.n);
        await auto(c, said);
        await notify(c, { text: `${v.n}-variantni tanladi · ${v.src}${v.page ? "\n" + v.page : ""}`, tags: ["Dizayn tanladi", v.src.startsWith("Pinterest") ? "G'oya" : "Sotib olish kerak"], sentToClient: c.lastAuto || said });
        return save();
      }
    }
    // 2) dizayn: mijozning o'z g'oyasi
    if (c.stage === "design" && t && !greetOnly(t)) { await designSearch(c, text, `Mijoz g'oyasi: ${text}`); return save(); }
    const hi = first && RX.greet.test(t);
    const pre = (s) => (hi && c.lang !== "ru" ? `Va alaykum assalom! ${s}` : s);
    // 3) faqat salom
    if (!media && t && greetOnly(t)) { if (first) await initiate(c, L(c).greet, menuRows(c)); return save(); }
    // 4) narx — hech qachon o'zi aytmaydi
    if (RX.price.test(t)) { c.price = true; const s = pre(L(c).price); await auto(c, s); await notify(c, { text, media, tags: ["Narx so'radi"], sentToClient: c.lastAuto || s }); return save(); }
    // 5) manzil / ish vaqti
    if (!media && (RX.addr.test(t) || RX.hours.test(t))) { await infoAnswer(c, RX.addr.test(t) ? "addr" : "hours", text, pre); return save(); }
    // 6a) namuna / qilgan ishlar («namunalaringiz bormi?» ham shu yerga, «qila olasizmi» emas)
    if (!media && RX.works.test(t)) { if (c.ch === "tg" && sampleTopics().length) await samplesMenu(c, hi, text); else await worksMenu(c, hi); return save(); }
    // 6) «qila olasizmi?» — ha (ma'lum ish) yoki «aniqlab aytaman»; «qila olmaymiz» yo'q
    if (RX.can.test(t)) { const s = pre(knownProduct(t) ? L(c).can : L(c).unknown); await auto(c, s); await notify(c, { text, media, tags: knownProduct(t) ? [] : ["Aniqlash kerak"], sentToClient: c.lastAuto || s }); return save(); }
    // 7) dizayn / qilgan ishlar so'zlari
    if (!media && RX.design.test(t)) { await designStart(c, hi); return save(); }
    // 8) boshqa hammasi: qisqa javob + sizga
    const s = pre(media && media.kind === "photo" ? L(c).gotPhoto : L(c).got);
    await initiate(c, s, first ? menuRows(c) : undefined);
    await notify(c, { text, media, sentToClient: c.lastAuto || "" });
    return save();
  }

  async function sendPin(c, loc) {
    if (c.ch === "ig") await say(c, `https://maps.google.com/?q=${loc.lat},${loc.lng}`);
    else if (st.conn?.id && st.conn.canReply) {
      const r = await tg("sendLocation", { business_connection_id: st.conn.id, chat_id: c.id, latitude: loc.lat, longitude: loc.lng }).catch((e) => { log("lokatsiya:", e.message); return null; });
      if (r?.message_id) c.pinMsgId = r.message_id;
    }
    c.pinAt = ms();
  }
  // Manzil qayta so'ralsa: 10 daqiqa ichida — jim; 4 kun ichida — avvalgi lokatsiyaga javob qilib «Manzilimiz shu yerda 👆»;
  // undan keyin (yoki avvalgisini belgilab bo'lmasa) — lokatsiya qaytadan. true = bu yerda hal bo'ldi.
  async function pinRepeat(c) {
    if (!c.pinAt || !cfg().location) return false;
    const ago = ms() - c.pinAt;
    if (ms() - (c.addrReplyAt || 0) < PIN_QUIET_MS) { c.lastAuto = ""; log("manzil qayta so'raldi — 10 daqiqa ichida, jim"); return true; }
    if (ago >= PIN_REPEAT_MS || c.ch !== "tg" || !c.pinMsgId) return false;
    c.lastAuto = "";
    if (!canAuto(c)) return true;
    try {
      await say(c, L(c).pinAgain, undefined, { reply_parameters: { message_id: c.pinMsgId } });
    } catch (e) { log("avvalgi lokatsiyani belgilab bo'lmadi:", e.message); c.pinMsgId = null; return false; }
    c.autoCount++; c.lastAuto = L(c).pinAgain; c.addrReplyAt = ms();
    log("manzil qayta so'raldi — avvalgi lokatsiya belgilandi");
    return true;
  }
  async function oldClientAddr(c) {
    const { location: loc, address: addr } = cfg();
    if (await pinRepeat(c)) return !!c.lastAuto;
    // imzo bilan keladi, shuning uchun «men sun'iy intellekt yordamchisiman» qo'shilmaydi
    c.lastAuto = "";
    if (!canAuto(c)) return false;
    c.autoCount++;
    c.lastAuto = L(c).oldAddr(addr);
    await say(c, c.lastAuto);
    c.addrReplyAt = ms();
    if (loc) await sendPin(c, loc);
    return true;
  }
  async function infoAnswer(c, which, text, pre = (s) => s) {
    const loc = which === "addr" ? cfg().location : null;
    if (loc) { // siz saqlagan lokatsiya: matn (manzil bo'lsa) + xaritadagi nuqta
      if (await pinRepeat(c)) return;
      const addr = cfg().address;
      const sent = await auto(c, pre(addr ? `${L(c).addr(addr)}\n${L(c).fileLine}` : L(c).map));
      if (sent) { c.addrReplyAt = ms(); await sendPin(c, loc); }
      return;
    }
    const v = cfg()[which === "addr" ? "address" : "hours"];
    if (v) { await auto(c, pre(which === "addr" ? `${L(c).addr(v)}\n${L(c).fileLine}` : L(c).hours(v))); return; }
    const s = pre(which === "addr" ? L(c).addrLater : L(c).hoursLater);
    await auto(c, s);
    await notify(c, { text: text || (which === "addr" ? "Manzilni so'radi" : "Ish vaqtini so'radi"), tags: ["Aniqlash kerak"], sentToClient: c.lastAuto || s });
  }

  // ---------- qilgan ishlar ----------
  const catsWithItems = () => { const cats = cfg().cats; return cats.map((name, i) => ({ name, i, n: st.portfolio.items.filter((x) => x.cat === name).length })).filter((x) => x.n > 0); };
  async function worksMenu(c, hi) {
    const list = catsWithItems();
    if (!list.length || c.ch === "ig") { const s = hi && c.lang !== "ru" ? `Va alaykum assalom! ${L(c).worksLater}` : L(c).worksLater; await auto(c, s); await notify(c, { text: "Qilgan ishlarimizni ko'rmoqchi", tags: ["Namuna so'radi"], sentToClient: c.lastAuto || s }); return; }
    const rows = []; for (let k = 0; k < list.length; k += 2) rows.push(list.slice(k, k + 2).map((x) => ({ text: x.name, data: `bc:w:${x.i}:0` })));
    await auto(c, hi && c.lang !== "ru" ? `Va alaykum assalom! ${L(c).worksAsk}` : L(c).worksAsk, rows);
  }
  async function worksPage(c, ci, page) {
    const name = cfg().cats[ci];
    const items = st.portfolio.items.filter((x) => x.cat === name).slice().reverse().slice(page * 3, page * 3 + 3);
    if (!items.length) { await auto(c, L(c).worksEmpty, [[{ text: L(c).other, data: "bc:wo" }]]); return; }
    if (!canAuto(c)) return; c.autoCount++;
    await sayMedia(c, items.map((x) => ({ type: x.type, src: x.fileId })));
    await say(c, L(c).works(name), [[{ text: L(c).more, data: `bc:w:${ci}:${page + 1}` }, { text: L(c).other, data: "bc:wo" }]]);
  }

  // ---------- dizayn ----------
  async function designStart(c, hi) {
    c.stage = "design";
    const rows = [[0, 1], [2, 3], [4]].map((r) => r.map((i) => ({ text: L(c).styles[i], data: `bc:d:${i}` })));
    await auto(c, hi && c.lang !== "ru" ? `Va alaykum assalom! ${L(c).styleAsk}` : L(c).styleAsk, rows);
    await say(c, L(c).ownIdea);
  }
  async function designSearch(c, query, note) {
    c.stage = null;
    let found = [];
    if (search) { try { found = await search(query, 10); } catch (e) { log("search:", e.message); } }
    if (!found.length) { await auto(c, L(c).variantsLater); await notify(c, { text: note, tags: ["Dizayn g'oyasi"], sentToClient: c.lastAuto || L(c).variantsLater }); return; }
    c.variants = found.slice(0, 10).map((v, i) => ({ n: i + 1, src: v.src, page: v.page || "", thumb: v.thumb }));
    if (!canAuto(c)) return; c.autoCount++;
    await sayMedia(c, c.variants.map((v) => ({ type: "photo", src: v.thumb, caption: `${v.n} · ${v.src}` })));
    await say(c, L(c).pickLine);
    c.stage = "pick";
    await notify(c, { text: `${note}\n${c.variants.length} ta variant yuborildi`, tags: ["Dizayn g'oyasi"] });
  }

  // Mijoz tugmani bosdi (Telegram callback yoki Instagram quick reply)
  async function onClientButton(c, data) {
    c.lastAt = ms();
    if (c.mode !== "bot") return save();
    const [, kind, a, b] = String(data).split(":");
    if (kind === "m") {
      if (a === "price") { c.price = true; await auto(c, L(c).priceAsk); }
      else if (a === "works") { if (c.ch === "tg" && sampleTopics().length) await samplesMenu(c); else await worksMenu(c); }
      else if (a === "design") await designStart(c);
      else if (a === "addr" || a === "hours") await infoAnswer(c, a);
    } else if (kind === "w") await worksPage(c, Number(a) || 0, Number(b) || 0);
    else if (kind === "wo") await worksMenu(c);
    else if (kind === "s") await samplesPage(c, String(a), Number(b) || 0);
    else if (kind === "so") await samplesMenu(c);
    else if (kind === "d" && STYLES[Number(a)]) await designSearch(c, STYLES[Number(a)].q, `Uslub tanladi: ${STYLES[Number(a)].label}`);
    return save();
  }

  // ---------- siz yozgan javob ----------
  async function polish(text, name) {
    if (!ai?.status?.().ready) return text;
    try {
      const j = await ai.extract(
        "Siz UVIX Print egasi Sherzodning mijozga yozadigan javobini chiroyli, xushmuomala va qisqa qilib qayta yozasiz. Mijoz qaysi tilda yozgan bo'lsa (o'zbek yoki rus), o'sha tilda. Narx, muddat, o'lcham, raqam va manzilni AYNAN saqlang. Yangi fakt, va'da, narx yoki muddat qo'shmang. Birinchi shaxsda (Sherzod nomidan). Emoji ishlatmang. Faqat JSON: {\"text\": \"...\"}",
        JSON.stringify({ mijoz: name, sherzod_aytdi: text }));
      const out = String(j?.text || "").trim();
      return out && out.length <= Math.max(400, text.length * 3) ? out : text;
    } catch { return text; }
  }
  async function sendAsOwner(c, text) {
    if (c.ch === "ig") { const r = await ig?.send(c.id, { text }); remember(r?.mid); return r ? { ok: true } : null; }
    if (!st.conn?.id || !st.conn.canReply) return null;
    const r = await tg("sendMessage", { business_connection_id: st.conn.id, chat_id: c.id, text });
    return { ok: true, messageId: r?.message_id };
  }
  // ctx — guruhdagi mavzudan yozilgan bo'lsa: { key, chat_id, thread }
  async function onOwnerMessage(m, ctx = null) {
    const text = String(m.text || "").trim();
    const back = (t, rows) => (ctx ? tg("sendMessage", { chat_id: ctx.chat_id, message_thread_id: ctx.thread, text: t, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: kb(rows) }) : toOwner(t, rows));
    if (ctx) return ownerReply(m, text, st.clients[ctx.key], back);
    if (/^\/start\b/.test(text)) {
      await toOwner(connOk() && st.conn.enabled ? HELP : `${HELP}\n\n<b>Diqqat:</b> Telegram Business ulanishi hali botga kelmadi. Telegram → Sozlamalar → Telegram Business → Chatbotlar'da aynan shu botni tanlang (qayta qo'shing).`);
      return;
    }
    if (/^\/manzil\b/.test(text)) { const v = text.replace(/^\/manzil\s*/, ""); saveCfg({ address: v }); await toOwner(v ? `Manzil saqlandi: ${esc(v)}` : "Manzil o'chirildi. Endi bot «aniqlab aytaman» deydi."); return; }
    if (/^\/ishvaqti\b/.test(text)) {
      const v = text.replace(/^\/ishvaqti\s*/, "");
      const mm = /(\d{1,2})(?::(\d\d))?\D+(\d{1,2})(?::(\d\d))?/.exec(v);
      const hm = (h, m2) => `${String(Number(h)).padStart(2, "0")}:${m2 || "00"}`;
      saveCfg({ hours: v, hoursSetAt: new Date().toISOString(), ...(mm && Number(mm[1]) < 24 && Number(mm[3]) <= 24 ? { workFrom: hm(mm[1], mm[2]), workTo: hm(mm[3], mm[4]) } : {}) }); await toOwner(v ? `Ish vaqti saqlandi: ${esc(v)}` : "Ish vaqti o'chirildi. Endi bot «aniqlab aytaman» deydi."); return; }
    if (/^\/xulosa\b/.test(text)) { await sendSummary(true); return; }
    if (/^\/savollar\b/.test(text)) { const d = Number(text.replace(/^\/savollar\s*/, "")) || 30; await toOwner(questionStatsText(questionStats(Math.min(Math.max(d, 1), 90)))); return; }
    if (/^\/qaytish\b/.test(text)) { const n = Math.round(Number(text.replace(/^\/qaytish\s*/, ""))); if (n > 0 && n <= 365) { saveCfg({ returnDays: n }); await toOwner(`Saqlandi: ${n} kun yozmagan eski mijozga iliq salom beraman.`); } else await toOwner(`Hozir: ${cfg().returnDays} kun. O'zgartirish: /qaytish 14`); return; }
    if (/^\/holat\b/.test(text)) { const n = Object.values(st.clients).length; await toOwner(`Ulanish: ${st.conn?.enabled ? "bor" : "yo'q"}, javob ruxsati: ${st.conn?.canReply ? "bor" : "yo'q"}.\nMijozlar: ${n}, shundan yangi (bot javob beradi): ${Object.values(st.clients).filter((c) => c.mode === "bot").length}.`); return; }
    if (m.location && !m.reply_to_message) {
      const lat = Number(m.location.latitude), lng = Number(m.location.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lng)) { saveCfg({ location: { lat, lng } }); await toOwner("Lokatsiya saqlandi. Mijoz manzil yoki lokatsiya so'rasa, shu nuqtani yuboraman."); }
      return;
    }
    const fo = m.forward_origin;
    if (fo?.type === "channel" && fo.chat?.id) {
      st.portfolio.channelId = String(fo.chat.id); st.portfolio.channelTitle = fo.chat.title || ""; save();
      await toOwner(`Ish rasmlari kanali ulandi: <b>${esc(fo.chat.title || "kanal")}</b>.\nBotni shu kanalga admin qilib qo'ying. Kanalga rasm qo'ysangiz, qaysi bo'limga qo'shishni so'rayman.`);
      return;
    }
    let key = m.reply_to_message ? st.notif[m.reply_to_message.message_id] : null;
    if (!key && st.pending && ms() - st.pending.at < PENDING_MS) key = st.pending.key;
    const c = key && st.clients[key];
    if (!c) { await toOwner("Kimga javob? Bildirishnomadagi «Javob berish»ni bosing yoki o'sha xabarga javob (reply) qilib yozing."); return; }
    return ownerReply(m, text, c, back);
  }
  async function ownerReply(m, text, c, back) {
    if (!c) return;
    let said = text || String(m.caption || "").trim();
    if (!said && m.voice) {
      if (!ai?.status?.().voice || !tgFile) { await back("Ovozni matnga o'girish sozlanmagan. Javobni matn bilan yozing."); return; }
      try { said = await ai.transcribe(await tgFile(m.voice.file_id), m.voice.mime_type || "audio/ogg"); } catch (e) { log("stt:", e.message); }
      if (!said) { await back("Ovozni tushuna olmadim. Matn bilan yozib yuboring."); return; }
    }
    if (!said) { await back("Hozircha faqat matn yoki ovozli javobni yubora olaman."); return; }
    const out = await polish(said, c.name);
    const r = await sendAsOwner(c, out).catch((e) => { log("send:", e.message); return null; });
    if (!r) { await back(`${esc(c.name)}'ga yuborib bo'lmadi. Telegram Business ulanishini tekshiring.`); return; }
    c.waiting = false; c.price = false; c.lastOwnerAt = ms(); c.needsOwnerSince = 0; st.pending = null;
    const rows = r.messageId ? [[{ text: "Qaytarib olish", data: `bb:u:${r.messageId}:${c.key}` }]] : undefined;
    await back(`${esc(c.tag || "")} <b>${esc(c.name)}'ga sizning nomingizdan ketdi:</b>\n${esc(out)}`, rows);
    save();
  }
  async function onOwnerButton(cq) {
    const [, kind, a, b] = String(cq.data).split(":");
    const rest = String(cq.data).split(":").slice(2).join(":");
    if (kind === "r") {
      const c = st.clients[rest]; if (!c) return "Mijoz topilmadi";
      st.pending = { key: c.key, at: ms() }; save();
      const inGroup = String(cq.message?.chat?.id || "") !== String(ownerChat() || "");
      const t = inGroup ? `${esc(c.name)} uchun javobingizni shu mavzuda yozing yoki ovoz yuboring. Men uni chiroyli qilib sizning nomingizdan yuboraman.` : `${esc(c.name)} uchun javobingizni yozing yoki ovoz yuboring. Men uni chiroyli qilib sizning nomingizdan yuboraman.`;
      if (inGroup) await tg("sendMessage", { chat_id: cq.message.chat.id, message_thread_id: cq.message.message_thread_id, text: t, parse_mode: "HTML" }).catch(() => {}); else await toOwner(t);
      return "";
    }
    if (kind === "n") { // bb:n:<tid>:<son>:<mijoz>
      const key = String(cq.data).split(":").slice(4).join(":");
      const c = st.clients[key]; if (!c) return "Mijoz topilmadi";
      const r = await ownerSendSamples(c, String(a), Number(b) || samplesPer());
      await tg("editMessageReplyMarkup", { chat_id: cq.message?.chat?.id || ownerChat(), message_id: cq.message?.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
      save(); return r;
    }
    if (kind === "l") { const c = st.clients[rest]; if (c) { c.later = ms(); save(); } return "Keyinroqqa qoldirildi. Ertalabki xulosada eslataman."; }
    if (kind === "u") {
      const key = String(cq.data).split(":").slice(3).join(":");
      const c = st.clients[key];
      try { await tg("deleteBusinessMessages", { business_connection_id: st.conn?.id, message_ids: [Number(a)] }); } catch (e) { return "O'chirib bo'lmadi"; }
      if (c) { c.waiting = true; save(); }
      await tg("editMessageReplyMarkup", { chat_id: cq.message?.chat?.id || ownerChat(), message_id: cq.message?.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
      return "Mijozdan o'chirildi";
    }
    if (kind === "p" || kind === "pc") {
      const it = st.portfolio.items.find((x) => x.id === a); if (!it) return "Rasm topilmadi";
      if (kind === "pc") { await tg("editMessageText", { chat_id: ownerChat(), message_id: cq.message?.message_id, text: "Qaysi bo'limga qo'shay?", reply_markup: kb(catRows(it.id, null)) }).catch(() => {}); return ""; }
      const name = cfg().cats[Number(b)]; if (!name) return "";
      it.cat = name; st.portfolio.lastCat = name; save();
      await tg("editMessageText", { chat_id: ownerChat(), message_id: cq.message?.message_id, text: `Saqlandi: ${name} bo'limiga qo'shildi. Mijoz so'rasa, shu bo'limdan ko'rsataman.`, reply_markup: kb([[{ text: "O'zgartirish", data: `bb:pc:${it.id}` }]]) }).catch(() => {});
      return "Saqlandi";
    }
    return "";
  }
  const catRows = (id, guess) => { const cats = cfg().cats; const rows = []; for (let i = 0; i < cats.length; i += 2) rows.push(cats.slice(i, i + 2).map((n, k) => ({ text: n === guess ? `${n} (taxmin)` : n, data: `bb:p:${id}:${i + k}` }))); return rows; };
  function guessCat(caption) {
    const t = norm(caption);
    const hints = { "Shisha": /(shisha|oyna|стекл)/, "Akril harflar": /(akril|harf|акрил|букв)/, "Banner": /(banner|баннер)/, "Lazer kesish": /(lazer|лазер|kesish)/, "Vivyeska": /(vivyesk|vivesk|peshtoq|вывеск)/, "UV pechat": /(\buv\b|pechat|печат)/ };
    for (const n of cfg().cats) if (hints[n]?.test(t) || t.includes(norm(n))) return n;
    return st.portfolio.lastCat || null;
  }
  async function onChannelPost(p) {
    if (!st.portfolio.channelId || String(p.chat?.id) !== st.portfolio.channelId) return;
    const photo = p.photo?.length ? p.photo[p.photo.length - 1].file_id : null;
    const video = p.video?.file_id || null;
    if (!photo && !video) return;
    const it = { id: crypto.randomBytes(4).toString("hex"), type: photo ? "photo" : "video", fileId: photo || video, caption: String(p.caption || "").slice(0, 200), at: ms(), cat: null };
    st.portfolio.items.push(it);
    if (st.portfolio.items.length > MAX_ITEMS) st.portfolio.items = st.portfolio.items.slice(-MAX_ITEMS);
    save();
    const g = guessCat(it.caption);
    await toOwner(`<b>Yopiq kanalga yangi ${it.type === "photo" ? "rasm" : "video"} qo'shildi.</b>\n${g ? `Bu ${esc(g.toLowerCase())} ishiga o'xshaydi. ` : ""}Qaysi bo'limga qo'shay?`, catRows(it.id, g));
  }

  // ---------- ertalabki xulosa ----------
  function summary(sinceMs = 36 * 3600 * 1000) {
    const from = ms() - sinceMs;
    const list = Object.values(st.clients).filter((c) => c.lastAt >= from).sort((a, b) => b.lastAt - a.lastAt);
    const row = (c) => ({ name: c.name, channel: c.ch === "ig" ? "Instagram" : "Telegram", what: c.lastText || (c.lastMediaAt ? "Rasm yoki fayl yubordi" : ""), at: new Date(c.lastAt).toISOString(), waiting: !!c.waiting, price: !!c.price, oldClient: c.mode === "silent" });
    return { total: list.length, waiting: list.filter((c) => c.waiting).map(row), answered: list.filter((c) => !c.waiting).map(row) };
  }
  function summaryText(s) {
    if (!s.total) return "";
    const when = (iso) => { const d = new Date(iso); return `${tashDay(d) === tashDay(now()) ? "bugun" : "kecha"} ${hhmm(d)}`; };
    const lines = [`<b>Xayrli tong!</b> Kecha va bugun ${s.total} kishi yozdi, ${s.waiting.length} tasi javob kutyapti.`];
    if (s.waiting.length) { lines.push("", "<b>Javob kutyapti:</b>"); for (const w of s.waiting) lines.push(`• ${esc(w.name)}${w.channel === "Instagram" ? " (Instagram)" : ""}: ${esc(w.what).slice(0, 90)} · ${when(w.at)}${w.price ? " [Narx so'radi]" : ""}`); }
    if (s.answered.length) lines.push("", `Javob berilgan: ${s.answered.length} kishi.`);
    return lines.join("\n");
  }
  async function sendSummary(force = false) {
    const d = tashDay(now());
    if (!force && st.lastSummaryDay === d) return false;
    const txt = summaryText(summary());
    st.lastSummaryDay = d; save();
    if (!txt) { if (force) await toOwner("Kecha va bugun hech kim yozmadi."); return false; }
    await toOwner(txt);
    return true;
  }
  async function tick() { // har daqiqada: 08:30 dan keyin kuniga bir marta xulosa; ish vaqtida 30 daqiqalik eslatma
    st = load();
    const t = hhmm(now());
    if (t >= "08:30" && t < "12:00" && st.lastSummaryDay !== tashDay(now())) await sendSummary();
    let changed = false;
    const g = group();
    if (g) for (const c of Object.values(st.clients)) {
      if (!c.topicId || c.topicClosed || c.topicGroup !== g.id) continue;
      const last = Math.max(c.lastAt || 0, c.lastOwnerAt || 0);
      if (!last || ms() - last < 14 * 24 * 3600 * 1000) continue;
      try { await tg("closeForumTopic", { chat_id: g.id, message_thread_id: c.topicId }); c.topicClosed = true; changed = true; log("2 hafta yozmagan mijozning mavzusi yopildi"); }
      catch (e) { log("mavzu yopilmadi:", e.message); c.topicClosed = true; changed = true; }
    }
    for (const c of Object.values(st.clients)) {
      if (c.ch !== "tg" || !c.kbMsg || ms() - c.kbMsg.at < KB_TTL_MS) continue;
      await dropButtons(c); changed = true;
    }
    if (changed) save();
    if (!isWork() || !ownerChat()) return;
    for (const c of Object.values(st.clients)) {
      // Yopiq vaqtda yozgan mijoz: kutish soati ish boshlanganda boshlanadi (soat 10:00 da darrov uzr/eslatma yo'q)
      if (c.needsOwnerSince && c.offHours && !c.reminded) { c.needsOwnerSince = ms(); c.offHours = false; c.noSorry = true; changed = true; continue; }
      const since = c.needsOwnerSince || 0;
      if (!since || c.reminded || ms() - since < REMIND_MS || ms() - since > AWAY_REPEAT_MS || (c.later && c.later > since)) continue;
      c.reminded = true; changed = true;
      // Bot avval gaplashgan mijozga bir marta uzr (kuniga ko'pi bilan bir marta); siz javob bergan bo'lsangiz — yo'q
      const canTalk = c.ch === "ig" ? !!ig : !!st.conn?.canReply;
      // yopiq vaqtda yozganga uzr yo'q: u «ertalab javob beramiz» xabarini olgan
      const noSorry = c.noSorry; c.noSorry = false;
      if (canTalk && !noSorry && c.introduced && (!c.sorryAt || ms() - c.sorryAt > 24 * 3600 * 1000)) {
        if (await initiate(c, L(c).sorry).catch((e) => { log("uzr:", e.message); return false; })) { c.sorryAt = ms(); log("30 daqiqa — mijozga uzr yuborildi"); if (group()) await sendPlace(c, "sendMessage", { text: "Mijozga bir marta uzr yuborildi (30 daqiqa javob bo'lmadi)." }).catch(() => {}); }
      }
      const mins = Math.round((ms() - since) / 60000);
      const r = await sendPlace(c, "sendMessage", { parse_mode: "HTML", text: `${esc(c.tag || "")} <b>Eslatma:</b> ${esc(c.name)}${c.ch === "ig" ? " (Instagram)" : ""} ${mins} daqiqadan beri javobingizni kutyapti.${c.lastText ? `\n«${esc(c.lastText).slice(0, 200)}»` : ""}`, reply_markup: kb([[{ text: "Javob berish", data: `bb:r:${c.key}` }, { text: "Keyinroq", data: `bb:l:${c.key}` }]]) }).catch((e) => { log("eslatma:", e.message); return null; });
      trackNotif(r?.message_id, c.key);
    }
    if (changed) save();
  }

  // Eski holat: ulanish saqlangan, lekin egasi hali qulflanmagan — bugungi ulanish egasi bilan qulflaymiz
  function migrateOwner() {
    if (lockedOwner() || !st.conn?.ownerId) return;
    saveCfg({ ownerId: String(st.conn.ownerId) });
    log(`egasi qulflandi (saqlangan ulanish): user id ${st.conn.ownerId}`);
  }
  migrateOwner();

  // ---------- Telegram yangilanishlari ----------
  const nameOf = (u) => [u?.first_name, u?.last_name].filter(Boolean).join(" ") || (u?.username ? "@" + u.username : "Mijoz");
  const mediaOf = (m) => {
    if (m.photo?.length) return { kind: "photo", fileId: m.photo[m.photo.length - 1].file_id };
    if (m.video) return { kind: "video", fileId: m.video.file_id };
    if (m.voice) return { kind: "voice", fileId: m.voice.file_id };
    if (m.document) return { kind: "document", fileId: m.document.file_id };
    if (m.audio) return { kind: "audio", fileId: m.audio.file_id };
    return null;
  };
  async function handleUpdate(u) {
    st = load();
    migrateOwner();
    if (u.business_connection) {
      const bc = u.business_connection;
      const uid = String(bc.user?.id || "");
      if (!acceptOwner(uid)) { log(`begona Business ulanish rad etildi: user id ${uid}`); return; }
      log(`Business ulanish: ${bc.is_enabled !== false ? "yoqilgan" : "o'chirilgan"}, javob ruxsati: ${bc.rights ? !!bc.rights.can_reply : bc.can_reply !== false}`);
      st.conn = { id: bc.id, ownerId: String(bc.user?.id || ""), ownerChat: String(bc.user_chat_id || bc.user?.id || ""), canReply: bc.is_enabled !== false && (bc.rights ? !!bc.rights.can_reply : bc.can_reply !== false), canDelete: !!bc.rights?.can_delete_sent_messages, canDeleteAll: !!bc.rights?.can_delete_all_messages, enabled: bc.is_enabled !== false, at: ms() };
      if (st.conn.canDeleteAll) delete st.linkWarned;
      save();
      if (u.quiet) return;
      await toOwner(st.conn.enabled ? (st.conn.canReply ? "Bot Telegram Business'ga ulandi. Endi yangi mijozlarga sizning nomingizdan javob beraman." : "Bot ulandi, lekin «xabarlarga javob berish» ruxsati yo'q. Telegram → Sozlamalar → Telegram Business → Chatbotlar'da ruxsatni yoqing.") : "Bot Telegram Business'dan uzildi.").catch(() => {});
      return;
    }
    // Mijoz xabarini keyin tahrirlab link qo'shsa — faqat link o'chirish ishlaydi (bot qayta javob bermaydi)
    if (u.edited_business_message) {
      const em = u.edited_business_message;
      if (String(em.from?.id) === ownerId() || !linksIn(em).links.length) return;
      return handleUpdate({ business_message: em, edited: true });
    }
    const bm = u.business_message;
    if (bm) {
      if (bm.chat?.type !== "private" || bm.sender_business_bot) return;
      if (!st.conn && bm.business_connection_id) { try { await handleUpdate({ business_connection: await tg("getBusinessConnection", { business_connection_id: bm.business_connection_id }), quiet: true }); } catch (e) { log("conn:", e.message); } st = load(); }
      if (!connOk() || bm.business_connection_id !== st.conn.id) return;
      if (String(bm.from?.id) === ownerId() && /^\/namuna(@\w+)?(\s|$)/i.test(String(bm.text || ""))) { await ownerSamplesCommand(bm); return; }
      // Siz yozdingiz: mijoz yozuvi bo'lmasa ham ochiladi — «siz suhbatdasiz» belgisi yo'qolmasin
      if (String(bm.from?.id) === ownerId()) { const c = st.clients[`tg:${bm.chat.id}`] || client("tg", bm.chat.id, { name: nameOf(bm.chat), username: bm.chat?.username }); if (c) { c.human = true; c.waiting = false; c.price = false; c.lastOwnerAt = ms(); c.needsOwnerSince = 0; save(); } return; }
      const found = linksIn(bm), media = mediaOf(bm);
      const del = found.links.length > 0 && !!bm.message_id && await canDeleteIncoming(bm.business_connection_id);
      const c = client("tg", bm.chat.id, { name: nameOf(bm.from), username: bm.from?.username });
      if (!del) { if (!u.edited) await onClientMessage(c, { text: bm.text || bm.caption || "", media }); return; }
      linkCtx = { ...found, media, copied: false };
      try {
        if (!u.edited) await onClientMessage(c, { text: found.text, media }).catch((e) => log("linkli xabar:", e.message));
        await removeLinkMessage(c, bm.message_id);
      } finally { linkCtx = null; }
      save();
      return;
    }
    const cq = u.callback_query;
    if (cq) {
      const data = String(cq.data || "");
      let answer = "";
      if (data.startsWith("bb:")) { if (String(cq.from?.id) === ownerId()) answer = await onOwnerButton(cq).catch((e) => { log("ownerBtn:", e.message); return ""; }); }
      else if (data.startsWith("bc:") && connOk() && cq.message?.business_connection_id === st.conn.id) {
        const chatId = cq.message?.chat?.id || cq.from?.id;
        const byOwner = String(cq.from?.id) === ownerId(), c = st.clients[`tg:${chatId}`];
        if (c && cq.message?.message_id) { await dropButtons(c, cq.message.message_id); save(); }
        if (c && (/^bc:(n|no):/.test(data) || (byOwner && /^bc:(s|so)(:|$)/.test(data)))) answer = await samplesButton(c, data, byOwner).catch((e) => { log("samplesBtn:", e.message); return ""; });
        else if (c && !byOwner) await onClientButton(c, data).catch((e) => log("clientBtn:", e.message));
      }
      await tg("answerCallbackQuery", { callback_query_id: cq.id, text: answer || undefined }).catch(() => {});
      return;
    }
    if (u.channel_post) { await onChannelPost(u.channel_post); return; }
    const m = u.message;
    if (m && (m.chat?.type === "supergroup" || m.chat?.type === "group")) {
      const fromOwner = !!ownerId() && String(m.from?.id) === ownerId();
      const sg = samplesGroup();
      if (fromOwner && /^\/namuna(@\w+)?\b/.test(String(m.text || ""))) { await bindSamples(m); return; }
      if (sg && String(m.chat.id) === sg.id) { await onSamplesMessage(m); return; } // guruh a'zolari namuna tashlashi mumkin
      if (!fromOwner) return; // guruhda begonalar — e'tiborsiz
      if (/^\/guruh(@\w+)?\b/.test(String(m.text || ""))) { await bindGroup(m); return; }
      const g = group();
      if (!g || String(m.chat.id) !== g.id || !m.message_thread_id || String(m.text || "").startsWith("/")) return;
      const key = st.topics[`${g.id}:${m.message_thread_id}`];
      if (key && st.clients[key]) await onOwnerMessage(m, { key, chat_id: m.chat.id, thread: m.message_thread_id });
      return;
    }
    if (m?.chat?.type === "private") {
      const uid = String(m.from?.id || "");
      if (!lockedOwner() && /^\/start\b/.test(String(m.text || ""))) acceptOwner(uid); // CRM'dagi akkauntingiz bo'lsa — egasi bo'ladi
      log(`botga shaxsiy xabar: user id ${uid}${ownerId() === uid ? " (egasi)" : ` (egasi: ${ownerId() || "hali yo'q"})`}`);
      if (ownerId() && uid === ownerId()) { await onOwnerMessage(m); return; }
      // Botga to'g'ridan-to'g'ri yozgan begonalarga — hech qanday javob yo'q
    }
  }

  // ---------- Instagram yangilanishlari (Meta webhook) ----------
  async function handleInstagram(ev) {
    st = load();
    const sid = String(ev.sender?.id || ""), rid = String(ev.recipient?.id || "");
    const msg = ev.message, pb = ev.postback;
    if (msg?.is_echo) { // sahifadan ketgan xabar: o'zimiznikimi yoki siz Instagram'da yozdingizmi
      if (st.sent[msg.mid]) return;
      const c = st.clients[`ig:${rid}`]; if (c) { c.human = true; c.waiting = false; c.price = false; c.lastOwnerAt = ms(); c.needsOwnerSince = 0; save(); }
      return;
    }
    if (!sid) return;
    const c = client("ig", sid, { name: ev.name || `Instagram mijoz ${sid.slice(-4)}` });
    const payload = msg?.quick_reply?.payload || pb?.payload;
    if (payload && String(payload).startsWith("bc:")) { await onClientButton(c, payload); return; }
    if (!msg) return;
    const att = (msg.attachments || [])[0];
    const media = att ? { kind: att.type === "image" ? "photo" : att.type === "audio" ? "voice" : att.type === "video" ? "video" : "document", url: att.payload?.url || "" } : null;
    await onClientMessage(c, { text: msg.text || "", media });
  }

  // Faqat CRM admini (server endpoint) chaqiradi
  function setOwner(id) {
    const v = String(id || "").trim();
    if (!/^\d{4,15}$/.test(v)) return false;
    saveCfg({ ownerId: v });
    st = load();
    if (st.conn && st.conn.ownerId !== v) { st.conn = null; save(); }
    log(`egasi CRM orqali o'zgartirildi: user id ${v}`);
    return true;
  }
  // Bitta-bitta: daqiqalik tekshiruv (tick) va yangilanishlar bir vaqtda ishlasa, biri ikkinchisining
  // o'zgarishini (masalan «bu davrda xabar yuborildi» belgisini) yo'qotib qo'yardi — shuning uchun navbat bilan.
  let queue = Promise.resolve();
  const serial = (fn) => (...a) => { const p = queue.then(() => fn(...a)); queue = p.catch(() => {}); return p; };
  return { handleUpdate: serial(handleUpdate), handleInstagram: serial(handleInstagram), tick: serial(tick), setOwner, owner: lockedOwner, questionStats, questionStatsText, summary, summaryText, sendSummary, state: () => load(), _norm: norm, _greetOnly: greetOnly };
}

const HELP = [
  "<b>UVIX javob boti</b>",
  "• Yangi mijozga salom va menyu beraman. Oldin yozgan yoki ochiq buyurtmasi bor mijozga yozmayman, xabarini sizga yuboraman.",
  "• Muddat va narxni o'zim aytmayman: «aniqlab aytaman» deyman va sizga yuboraman.",
  "• Bildirishnomadagi «Javob berish»ni bosing va matn yoki ovoz yuboring: chiroyli qilib sizning nomingizdan yuboraman.",
  "• /manzil matn — manzilni saqlash",
  "• /ishvaqti 10:00 dan 19:00 gacha — ish vaqtini saqlash",
  "• Lokatsiya (Joylashuv) yuborsangiz, saqlab qo'yaman va manzil so'ragan mijozga shuni yuboraman",
  "• /xulosa — hozirgi xulosa",
  "• /savollar — eng ko'p so'ralgan savollar (/savollar 7 — so'nggi 7 kun)",
  "• /qaytish 14 — necha kun yozmagan eski mijozga iliq salom berish",
  "• Mijozlar guruhi: guruhda Mavzular yoqilgan, bot admin bo'lsin; guruhga /guruh yuboring — har mijoz o'z mavzusida",
  "• Mijozdan kelgan linkli xabarni chatdan o'chiraman (Instagram, Pinterest, Yandex va Google xarita linki qoladi; lokatsiyaga tegmayman), matni va linkini avval sizga yuboraman (Telegram'da kelgan xabarlarni o'chirish ruxsati kerak).",
  "• Ish rasmlari kanalidan bitta postni shu yerga forward qiling: kanal ulanadi.",
  "• Namunalar guruhi: Mavzular yoqilgan guruhda botni admin qilib /namuna yuboring. Har ish turiga mavzu oching, rasmlarni o'sha mavzuga tashlang; mavzuda /soz oyna, зеркало — qo'shimcha so'zlar",
].join("\n");

// ---------- Dizayn variantlarini qidirish (kalit bo'lsa) ----------
function createDesignSearch({ env = process.env, fetchImpl = (...a) => fetch(...a), ai } = {}) {
  const F = fetchImpl;
  const providers = [];
  const getJson = async (url, headers) => { const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 15000); try { const r = await F(url, { headers, signal: ac.signal }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json(); } finally { clearTimeout(t); } };
  if (env.ADOBE_STOCK_API_KEY) providers.push(async (q, n) => {
    const u = new URL("https://stock.adobe.io/Rest/Media/1/Search/Files");
    u.searchParams.set("locale", "en_US"); u.searchParams.set("search_parameters[words]", q); u.searchParams.set("search_parameters[limit]", String(n));
    for (const c of ["id", "title", "thumbnail_url", "thumbnail_500_url"]) u.searchParams.append("result_columns[]", c);
    const j = await getJson(u, { "x-api-key": env.ADOBE_STOCK_API_KEY, "X-Product": env.ADOBE_STOCK_PRODUCT || "UVIX/1.0" });
    return (j.files || []).map((f) => ({ src: "Adobe Stock", thumb: f.thumbnail_500_url || f.thumbnail_url, page: `https://stock.adobe.com/images/${f.id}` }));
  });
  if (env.SHUTTERSTOCK_TOKEN) providers.push(async (q, n) => {
    const u = new URL("https://api.shutterstock.com/v2/images/search"); u.searchParams.set("query", q); u.searchParams.set("per_page", String(n));
    const j = await getJson(u, { Authorization: `Bearer ${env.SHUTTERSTOCK_TOKEN}` });
    return (j.data || []).map((d) => ({ src: "Shutterstock", thumb: d.assets?.preview_1000?.url || d.assets?.preview?.url, page: `https://www.shutterstock.com/image-photo/${d.id}` }));
  });
  if (env.GOOGLE_CSE_KEY && env.GOOGLE_CSE_ID) providers.push(async (q, n) => {
    const u = new URL("https://www.googleapis.com/customsearch/v1");
    u.searchParams.set("key", env.GOOGLE_CSE_KEY); u.searchParams.set("cx", env.GOOGLE_CSE_ID); u.searchParams.set("q", `${q} site:pinterest.com`); u.searchParams.set("searchType", "image"); u.searchParams.set("num", String(Math.min(n, 10)));
    const j = await getJson(u, {});
    return (j.items || []).map((it) => ({ src: "Pinterest (g'oya)", thumb: it.link, page: it.image?.contextLink || "" }));
  });
  if (!providers.length) return null;
  return async function search(query, total = 10) {
    let q = query;
    if (ai?.status?.().ready && /[^\x00-\x7f]|\b(va|uchun|bo'lsin|kerak)\b/i.test(query)) {
      try { const j = await ai.extract("Translate the client's wall-art/design request into short English stock photo search keywords (2-5 words). JSON only: {\"q\":\"...\"}", JSON.stringify({ request: query })); if (j?.q) q = String(j.q).slice(0, 80); } catch { /* xom so'z bilan qidiramiz */ }
    }
    const per = providers.map((_, i) => Math.floor(total / providers.length) + (i < total % providers.length ? 1 : 0));
    const lists = await Promise.all(providers.map((p, i) => p(q, per[i]).catch(() => [])));
    return lists.flat().filter((v) => v.thumb && /^https:\/\//.test(v.thumb)).slice(0, total);
  };
}

// ---------- Instagram yuborish (Meta Graph API) ----------
function createInstagramSender({ env = process.env, fetchImpl = (...a) => fetch(...a) } = {}) {
  if (!env.IG_ACCESS_TOKEN) return null;
  const base = (env.IG_API_BASE || "https://graph.instagram.com/v21.0").replace(/\/$/, "");
  const acct = env.IG_ACCOUNT_ID || "me";
  async function post(body) {
    const r = await fetchImpl(`${base}/${acct}/messages`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.IG_ACCESS_TOKEN}` }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j?.error?.message || `Instagram ${r.status}`);
    return { mid: j.message_id };
  }
  return {
    async send(id, { text, buttons = [], image } = {}) {
      if (image) return post({ recipient: { id }, message: { attachment: { type: "image", payload: { url: image } } } });
      const message = { text: String(text || "").slice(0, 1000) };
      if (buttons.length) message.quick_replies = buttons.slice(0, 13).map((b) => ({ content_type: "text", title: String(b.text).slice(0, 20), payload: b.data }));
      return post({ recipient: { id }, message });
    },
  };
}
function verifyMetaSignature(raw, header, secret) {
  if (!secret || !raw || !header) return false;
  const exp = "sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex");
  const a = Buffer.from(String(header)), b = Buffer.from(exp);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------- CRM'dan: oldin yozganmi, ochiq buyurtmasi bormi ----------
function createCrmLookup(read, db = null) {
  let lastQ = null, inQ = null;
  try { if (db) lastQ = db.prepare("SELECT MAX(date) AS d FROM chat_messages WHERE chat_id = ? AND date < ?"); } catch { lastQ = null; }
  try { if (db) inQ = db.prepare("SELECT chat_id, date, data FROM chat_messages WHERE out = 0 AND auto IS NULL AND date >= ? ORDER BY date DESC LIMIT 20000"); } catch { inQ = null; }
  const uname = (s) => String(s || "").replace(/^@/, "").toLowerCase();
  const leadsOf = (id, username) => {
    const ls = read("uvix:leads", []); if (!Array.isArray(ls)) return [];
    const u = uname(username);
    return ls.filter((l) => l && !l.deletedAt && ((l.telegramChatId && String(l.telegramChatId) === String(id)) || (u && uname(l.telegram || l.telegramUsername || l.username) === u)));
  };
  return {
    // Sizning shaxsiy akkauntingiz orqali saqlangan so'nggi yozishma vaqti (shu xabardan oldingisi)
    lastContactAt(id, beforeMs) {
      if (!lastQ) return 0;
      try { const r = lastQ.get(String(id), new Date(beforeMs).toISOString()); const t = Date.parse(r?.d || ""); return Number.isFinite(t) ? t : 0; } catch { return 0; }
    },
    // CRM «Chatlar»: shaxsiy chatlardagi mijozdan kelgan matnli xabarlar (guruh/kanal, sizning va avtojavob xabarlari — yo'q)
    clientMessages(fromMs) {
      if (!inQ) return [];
      const out = [];
      for (const r of inQ.all(new Date(fromMs).toISOString())) {
        if (!/^(on:)?\d{1,20}$/.test(String(r.chat_id))) continue;
        let m = null; try { m = JSON.parse(r.data); } catch { /* buzuq */ }
        const t = Date.parse(r.date);
        if (m?.text && Number.isFinite(t)) out.push({ chatId: String(r.chat_id), at: t, text: String(m.text) });
      }
      return out;
    },
    isKnown(id, username) {
      const contacts = read("uvix:telegramContacts", {}) || {};
      if (contacts[String(id)]) return true;
      return leadsOf(id, username).length > 0;
    },
    hasOpenOrder(id, username) {
      const ids = new Set(leadsOf(id, username).map((l) => l.id));
      if (!ids.size) return false;
      const orders = read("uvix:orders", []);
      return Array.isArray(orders) && orders.some((o) => o && !o.deletedAt && ids.has(o.leadId) && o.prodStage !== "delivered" && o.status !== "cancelled" && o.status !== "canceled");
    },
  };
}

// ---------- server'ga ulash ----------
function registerBusinessBot(app, { getStmt, upsertStmt, requireAuth, requireAdmin, ai, db = null, chatTools = null, readEmployees = () => [], crmTgAccounts = () => [], env = process.env, tgBase = "https://api.telegram.org", interval = 60000 }) {
  const read = (k, fb) => { try { const r = getStmt.get(k); return r ? JSON.parse(r.value) : fb; } catch { return fb; } };
  const write = (k, v) => upsertStmt.run(k, JSON.stringify(v));
  const token = () => String(env.BUSINESS_BOT_TOKEN || "").trim().replace(/^["']+|["']+$/g, "").replace(/\s+/g, "");
  async function tg(method, body, signal) {
    if (!token()) throw new Error("no_token");
    const r = await fetch(`${tgBase}/bot${token()}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}), signal });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw Object.assign(new Error(j.description || `Telegram ${r.status}`), { code: j.error_code || r.status });
    return j.result;
  }
  async function tgFile(fileId) {
    const f = await tg("getFile", { file_id: fileId });
    const r = await fetch(`${tgBase}/file/bot${token()}/${f.file_path}`);
    if (!r.ok) throw new Error(`file ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  }
  const bot = createBusinessBot({
    read, write, tg, tgFile, ai,
    ig: createInstagramSender({ env }),
    search: createDesignSearch({ env, ai }),
    crm: createCrmLookup(read, db),
    // Egasi bo'la oladiganlar: CRM'ga ulangan shaxsiy Telegram akkaunt(lar)ingiz va UVIX botiga ulangan adminlar
    adminTgIds: () => { const links = read("uvix:staffTg", {}) || {}; let own = []; try { own = (crmTgAccounts() || []).filter(Boolean).map(String); } catch { /* yo'q */ } return [...own, ...(readEmployees() || []).filter((e) => e && e.role === "admin" && links[e.id]?.chatId).map((e) => String(links[e.id].chatId))]; },
    hours: chatTools ? {
      isWork: () => chatTools.isWorkTime(chatTools.config()),
      isWorkDay: (d) => { const days = chatTools.config().workDays; if (!Array.isArray(days) || !days.length) return true; const dow = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", weekday: "short" }).format(d)]; return days.includes(dow); },
      from: () => chatTools.config().workFrom || "",
      externalAway: () => { const a = read("uvix:autoReply", null); return !!(a?.on && a?.rules?.away?.on); },
    } : {},
    log: (...a) => console.error("Javob boti:", ...a),
  });
  const say = (...a) => console.log("Javob boti:", ...a);

  // Telegram: long polling (webhook sozlash shart emas)
  let offset = 0, stopped = false, health = { ok: null, problem: "", at: 0 }, botName = "";
  const ALLOWED = ["message", "callback_query", "channel_post", "business_connection", "business_message", "edited_business_message"];
  const setHealth = (ok, problem = "") => {
    if (health.ok !== ok || health.problem !== problem) say(ok ? "Telegram'dan xabar olish ishlayapti" : `Telegram bilan muammo: ${problem}`);
    health = { ok, problem, at: Date.now() };
  };
  async function poll() {
    if (!token()) say("BUSINESS_BOT_TOKEN yo'q — bot o'chiq turadi");
    else {
      try { const me = await tg("getMe", {}); botName = me.username || ""; say(`ishga tushdi: @${botName}`); }
      catch (e) { say(`kalit ishlamadi (getMe): ${e.code || ""} ${e.message}`); }
      try { const wh = await tg("getWebhookInfo", {}); say(`webhook: ${wh?.url ? "bor (o'chiriladi)" : "yo'q"}, kutayotgan yangilanishlar: ${wh?.pending_update_count ?? "?"}`); if (wh?.url) await tg("deleteWebhook", {}); } catch { /* ixtiyoriy */ }
      // Ishga tushganda bir marta: so'nggi 30 kunlik savollar xulosasi (telefon, email, @username yashiriladi)
      try {
        const mask = (t) => String(t).replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]").replace(/@\w{3,}/g, "@…").replace(/\+?\d[\d\s()-]{6,}\d/g, "[raqam]");
        const q = bot.questionStats(30, 20);
        say("savollar xulosasi:", JSON.stringify({ days: q.days, total: q.total, fromCrm: q.fromCrm, fromBot: q.fromBot, clients: q.clients, topics: q.topics, top: q.top.map((x) => ({ q: mask(x.question).slice(0, 120), clients: x.clients, count: x.count })) }));
      } catch (e) { say("savollar xulosasi tuzilmadi:", e.message); }
      say(`egasi: ${bot.owner() || "hali yo'q"}; Business ulanishi: ${bot.state().conn?.id ? (bot.state().conn.enabled ? "bor" : "o'chirilgan") : "kelmagan"}`);
    }
    while (!stopped) {
      if (!token()) { health = { ok: false, problem: "no_token", at: Date.now() }; await new Promise((r) => setTimeout(r, 60000)); continue; }
      try {
        const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 65000);
        const ups = await tg("getUpdates", { offset, timeout: 50, allowed_updates: ALLOWED }, ac.signal).finally(() => clearTimeout(t));
        setHealth(true);
        for (const u of ups || []) {
          offset = u.update_id + 1;
          say("yangilanish:", Object.keys(u).filter((k) => k !== "update_id").join(","));
          await bot.handleUpdate(u).catch((e) => console.error("Javob boti:", e.message));
        }
      } catch (e) {
        setHealth(false, `${e.code || ""} ${String(e.message || e).slice(0, 200)}`.trim());
        await new Promise((r) => setTimeout(r, e.code === 401 ? 300000 : 5000));
      }
    }
  }
  if (env.NODE_ENV !== "test" && !env.BUSINESS_BOT_DISABLED) { poll(); setInterval(() => { if (token()) bot.tick().catch(() => {}); }, interval).unref?.(); }

  // Instagram webhook (Meta): tasdiqlash va xabarlar
  app.get("/api/business-bot/instagram", (req, res) => {
    if (env.IG_VERIFY_TOKEN && req.query["hub.mode"] === "subscribe" && req.query["hub.verify_token"] === env.IG_VERIFY_TOKEN) return res.status(200).send(String(req.query["hub.challenge"] || ""));
    res.sendStatus(403);
  });
  app.post("/api/business-bot/instagram", async (req, res) => {
    if (!verifyMetaSignature(req.rawBody, req.get("x-hub-signature-256"), env.IG_APP_SECRET)) return res.sendStatus(403);
    res.sendStatus(200);
    for (const e of req.body?.entry || []) for (const ev of e.messaging || []) await bot.handleInstagram(ev).catch((err) => console.error("Instagram:", err.message));
  });
  // CRM uchun: holat va ertalabki xulosa (keyin Claude Duet ham shundan o'qiydi)
  app.get("/api/business-bot/status", requireAuth, requireAdmin, (req, res) => {
    const s = bot.state();
    res.json({ token: !!token(), bot: botName ? "@" + botName : null, owner: bot.owner() || null, polling: health, connected: !!s.conn?.enabled, canReply: !!s.conn?.canReply, instagram: !!env.IG_ACCESS_TOKEN, portfolioChannel: s.portfolio.channelTitle || null, portfolioItems: s.portfolio.items.length });
  });
  app.get("/api/business-bot/summary", requireAuth, requireAdmin, (req, res) => res.json(bot.summary()));
  app.get("/api/business-bot/questions", requireAuth, requireAdmin, (req, res) => res.json(bot.questionStats(Math.min(Math.max(Number(req.query.days) || 30, 1), 90), 50)));
  // Bot egasini (Telegram ID) faqat CRM admini o'zgartiradi
  app.put("/api/business-bot/owner", requireAuth, requireAdmin, (req, res) => {
    if (!bot.setOwner(req.body?.telegramId)) return res.status(400).json({ error: "bad_id", message: "Telegram ID faqat raqamlardan iborat bo'lsin" });
    res.json({ ok: true, owner: bot.owner() });
  });
  return { bot, stop: () => { stopped = true; } };
}

module.exports = { linkAllowed, LINK_ALLOW, createBusinessBot, createDesignSearch, createInstagramSender, createCrmLookup, verifyMetaSignature, registerBusinessBot, STYLES, DEFAULT_CATS };
