// tg-outbox.js — Telegram uzilganda xabar yo'qolmasin: navbatga yoziladi va qayta yuboriladi.
//   • Faqat vaqtinchalik xato (tarmoq, 429, 5xx) navbatga tushadi. 400/403 — qayta urinishdan foyda yo'q.
//   • Urinishlar: 10 s, 30 s, 2, 5, 15, 30 daqiqa, keyin har soatda; 12 soatdan eskisi tashlanadi (logda qoladi).
//   • 3 urinishda ham ketmasa — ilovada bitta ogohlantirish (har uzilishga bitta).
// Saqlash: uvix:tgOutbox — server qayta ishga tushsa ham turadi.
const crypto = require("crypto");
const KEY = "uvix:tgOutbox";
const WAIT = [10, 30, 120, 300, 900, 1800, 3600];
const TTL = 12 * 3600 * 1000, LATE = 10 * 60 * 1000, MAX = 500;

// Telegram javob bermadi yoki «keyinroq» dedi (Telegram xatosida code — son; tarmoq xatosida kod yo'q)
function isTransient(e) {
  if (!e || e.message === "no_token") return false;
  if (e.name === "TimeoutError" || e.name === "AbortError" || e instanceof TypeError) return true;
  if (typeof e.code === "number") return e.code === 429 || e.code >= 500;
  return true;
}
const hm = (ms) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", hour: "2-digit", minute: "2-digit" }).format(new Date(ms));

function createOutbox({ read, write, send, now = () => Date.now(), onStuck = () => {}, onForbidden = () => {} }) {
  const list = () => { const v = read(KEY, []); return Array.isArray(v) ? v : []; };
  let busy = false, warned = false;
  function add(body, err) {
    const l = list();
    const wait = Math.max(WAIT[0], Number(err?.retryAfter) || 0) * 1000;
    l.push({ id: crypto.randomBytes(6).toString("hex"), body, at: now(), tries: 1, nextAt: now() + wait });
    if (l.length > MAX) console.error(`Telegram navbati to'ldi: ${l.length - MAX} ta eski xabar tashlandi`);
    write(KEY, l.slice(-MAX));
    console.error(`Telegram xabari navbatga qo'yildi: ${err?.message || "aloqa yo'q"}`);
  }
  // Yuborish paytida yangi xabar qo'shilishi mumkin — har safar joriy ro'yxat o'zgartiriladi
  const patch = (id, fn) => write(KEY, list().flatMap((x) => (x.id === id ? fn(x) : [x])));
  async function flush() {
    if (busy) return 0;
    busy = true;
    let sent = 0;
    try {
      for (const it of list()) {
        if (it.nextAt > now()) continue;
        if (now() - it.at > TTL) { patch(it.id, () => []); console.error("Telegram xabari 12 soatda ham ketmadi — tashlandi"); continue; }
        const late = now() - it.at > LATE && it.body.parse_mode === "HTML" && String(it.body.text || "").length < 3900;
        try {
          await send(late ? { ...it.body, text: `${it.body.text}\n\n🕓 <i>${hm(it.at)} dagi xabar, aloqa uzilgani uchun kechikdi</i>` } : it.body);
          patch(it.id, () => []); sent++;
        } catch (e) {
          if (!isTransient(e)) { patch(it.id, () => []); console.error("Telegram xabari qabul qilinmadi:", e.message); if (e.code === 403) onForbidden(it.body.chat_id); continue; }
          const tries = it.tries + 1, wait = Math.max(WAIT[Math.min(tries, WAIT.length) - 1], Number(e.retryAfter) || 0) * 1000;
          patch(it.id, (x) => [{ ...x, tries, nextAt: now() + wait }]);
          if (tries >= 3 && !warned) { warned = true; try { onStuck(list().length); } catch { /* ixtiyoriy */ } }
          if (e.code !== 429) break; // aloqa yo'q — qolganlarini ham hozir urinmaymiz
        }
      }
      if (!list().length) warned = false;
    } finally { busy = false; }
    return sent;
  }
  return { add, flush, size: () => list().length };
}
module.exports = { createOutbox, isTransient, KEY };
