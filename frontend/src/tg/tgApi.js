// tgApi.js — Telegram mini-ilovalarning umumiy qismi: skript, initData bilan kirish, API chaqiruvi (token faqat xotirada)
const API = import.meta.env.VITE_API_BASE || "/api";
let TOKEN = null;
export const setToken = (t) => { TOKEN = t; };
export async function call(path, { method = "GET", body } = {}) {
  const res = await fetch(`${API}${path}`, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(d.message || d.error || `Xato: ${res.status}`), { code: d.error });
  return d;
}
export const tg = () => (typeof window !== "undefined" ? window.Telegram?.WebApp : null);
export function loadTgScript() {
  return new Promise((resolve) => {
    if (tg()) return resolve(tg());
    // tg.html skriptni o'zi (async) yuklaydi — borini kutamiz, bo'lmasa qo'shamiz
    let s = document.querySelector('script[src*="telegram-web-app.js"]');
    if (!s) { s = document.createElement("script"); s.src = "https://telegram.org/js/telegram-web-app.js"; document.head.appendChild(s); }
    s.addEventListener("load", () => resolve(tg()));
    s.addEventListener("error", () => resolve(null));
    setTimeout(() => resolve(tg()), 2500);
  });
}
// Skript yuklanmasa ham — Telegram initData'ni URL fragmentida beradi
export function initDataFromHash() {
  try { return new URLSearchParams(window.location.hash.slice(1)).get("tgWebAppData") || ""; } catch { return ""; }
}
export const haptic = (k = "light") => { try { tg()?.HapticFeedback?.impactOccurred(k); } catch { /* */ } };
