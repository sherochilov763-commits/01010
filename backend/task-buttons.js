// task-buttons.js — vazifani Telegram xabaridagi tugma bilan belgilash: «▶️ Boshladim» → «✅ Tugatdim» → «Ha, tugadi».
//   • Dizayn / pechat vazifasi (tasks.js) va «Vazifalar» (jobs.js: o'lchov, montaj, yetkazish) — bir xil ishlaydi.
//   • Holatni saytdagi bilan AYNAN bir xil yo'l o'zgartiradi (huquq, bosqich, jurnal, xabarlar — o'sha yerda).
//   • Faqat vazifa egasi bosa oladi; saytda allaqachon o'zgargan bo'lsa — tugma joriy holatga moslanadi.
// callback_data: «tb:<t|j>:<amal>:<id>» — amal: s boshladim, q tugadimi?, d ha tugadi, n yo'q. Telegram chegarasi 64 bayt.
const DATA_RE = /^tb:([tj]):([sqdn]):(.+)$/;
const MARK_RE = /\n\n(▶️ Boshlandi|✅ Tugadi) · \d{2}:\d{2}$/;

function keyboard(type, id, state, link = "") {
  const b = (text, a) => ({ text, callback_data: `tb:${type}:${a}:${id}` });
  const rows = [];
  if (Buffer.byteLength(`tb:${type}:s:${id}`) <= 64) {
    if (state === "new") rows.push([b("▶️ Boshladim", "s")]);
    else if (state === "doing") rows.push([b("✅ Tugatdim", "q")]);
    else if (state === "ask") rows.push([b("✅ Ha, tugadi", "d"), b("Yo'q", "n")]);
  }
  if (/^https:\/\//.test(link)) rows.push([{ text: "Vazifani ochish", url: link }]);
  return { inline_keyboard: rows };
}

// sources: { t: { get(id, emp) → "new"|"doing"|"done"|null, set(id, emp, "doing"|"done") → { ok, message } }, j: … }
function createTaskButtons({ bot, readEmployees, sources, appUrl = () => "", hm }) {
  async function handle({ empId, chatId, callback }) {
    const m = DATA_RE.exec(String(callback?.data || ""));
    if (!m) return false;
    const [, type, act, id] = m;
    const answer = (text, alert = false) => bot.api("answerCallbackQuery", { callback_query_id: callback.id, ...(text ? { text, show_alert: alert } : {}) }).catch(() => {});
    const emp = (readEmployees() || []).find((e) => e.id === empId && !e.deletedAt && e.active !== false);
    if (!emp) { await answer("Telegram'ingiz UVIX'ga ulanmagan", true); return true; }
    const src = sources[type], msg = callback.message;
    const show = async (state, mark) => {
      if (!msg?.message_id) return;
      const base = { chat_id: chatId, message_id: msg.message_id, reply_markup: keyboard(type, id, state, appUrl()) };
      if (!mark || !msg.text) return bot.api("editMessageReplyMarkup", base).catch(() => {});
      return bot.api("editMessageText", { ...base, text: `${msg.text.replace(MARK_RE, "")}\n\n${mark} · ${hm()}`, ...(msg.entities ? { entities: msg.entities } : {}), disable_web_page_preview: true }).catch(() => {});
    };
    const cur = src.get(id, emp);
    if (!cur) { await answer("Vazifa sizda emas yoki o'chirilgan", true); await show("gone"); return true; }
    if (cur === "done") { await answer("Bu vazifa allaqachon tugagan"); await show("done", "✅ Tugadi"); return true; }
    if (act === "n") { await answer(); await show(cur); return true; }
    if (act === "q") { await answer(); await show(cur === "doing" ? "ask" : cur); return true; }
    if (act === "s" && cur === "doing") { await answer("Allaqachon boshlangan"); await show("doing"); return true; }
    if (act === "d" && cur !== "doing") { await answer("Avval «Boshladim»ni bosing"); await show(cur); return true; }
    let r;
    try { r = src.set(id, emp, act === "s" ? "doing" : "done"); } catch (e) { console.error("Vazifa tugmasi:", e.message); r = { ok: false }; }
    if (!r.ok) { await answer(r.message || "Belgilab bo'lmadi — saytda urinib ko'ring", true); await show(src.get(id, emp) || "gone"); return true; }
    await answer(act === "s" ? "Boshlandi" : "Barakalla, tugadi!");
    await show(act === "s" ? "doing" : "done", act === "s" ? "▶️ Boshlandi" : "✅ Tugadi");
    return true;
  }
  return { handle };
}
// Mavjud so'rov ishlovchisini ichkaridan chaqirish (HTTP'siz)
function callRoute(handler, req) {
  const out = { code: 200, body: null };
  const res = { status(c) { out.code = c; return res; }, json(b) { out.body = b; return res; } };
  handler(req, res);
  return { ok: out.code < 400, message: out.body?.message || "", body: out.body };
}
module.exports = { createTaskButtons, keyboard, callRoute };
