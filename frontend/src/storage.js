// storage.js — backend REST API bilan ishlash uchun kichik client.
// Claude artifact ichidagi `window.storage.get/set` bilan bir xil "shakl"da
// ishlaydi, shuning uchun App.jsx kodi deyarli o'zgarishsiz qoldi.
// Endi barcha /kv so'rovlari Authorization: Bearer <token> talab qiladi.

const API_BASE = import.meta.env.VITE_API_BASE || "/api";
const TOKEN_KEY = "uvix_auth_token";

// Token qurilmada saqlanadi (12 soat): sahifa yangilansa yoki ilova qayta ochilsa ham kirish tiklanadi.
// Uzoq harakatsizlikda ekran qulflanadi (lib/lock.js), «Chiqish» tokenni serverda ham bekor qiladi.
function lsGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function lsSet(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* private rejim */ } }
function ssGet(k) { try { return sessionStorage.getItem(k); } catch { return null; } }
function ssDel(k) { try { sessionStorage.removeItem(k); } catch { /* */ } }
export function getToken() {
  return lsGet(TOKEN_KEY) || ssGet(TOKEN_KEY) || "";
}
export function setToken(token) {
  lsSet(TOKEN_KEY, token || null);
  ssDel(TOKEN_KEY); // eski joy (sessionStorage) — bitta joyda saqlaymiz
}
export function clearToken() {
  const had = !!getToken();
  lsSet(TOKEN_KEY, null);
  ssDel(TOKEN_KEY);
  // Seans tugadi yoki boshqa qurilmadan «Chiqarish» bosildi — ilova kirish ekraniga qaytadi
  if (had && typeof window !== "undefined") window.dispatchEvent(new Event("uvix:auth-lost"));
}

function authHeaders() {
  const t = getToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
}

// ---- Auth (token talab qilinmaydi) ----
export async function authListEmployees() {
  const res = await fetch(`${API_BASE}/auth/employees`);
  if (!res.ok) throw new Error(`auth/employees failed: ${res.status}`);
  const data = await res.json();
  return data.employees || [];
}

export async function authBootstrap(name, pin) {
  const res = await fetch(`${API_BASE}/auth/bootstrap`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, pin }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || data.error || `bootstrap failed: ${res.status}`);
    err.status = res.status;
    throw err;
  }
  setToken(data.token);
  return data.employee;
}

export async function authLogin(employeeId, pin) {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ employeeId, pin }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || data.error || `login failed: ${res.status}`);
    err.status = res.status;
    throw err;
  }
  setToken(data.token);
  return data.mustChangePin ? { ...data.employee, mustChangePin: true } : data.employee;
}

export async function authLoginByName(name, pin) {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, pin }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || data.error || `login failed: ${res.status}`);
    err.status = res.status;
    throw err;
  }
  setToken(data.token);
  return data.mustChangePin ? { ...data.employee, mustChangePin: true } : data.employee;
}

export async function sendBackupNow() {
  const res = await fetch(`${API_BASE}/backup/send-now`, { method: "POST", headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `send failed: ${res.status}`);
  }
  return data;
}

// ---- PIN tiklash (Telegram kodi yoki admin bergan vaqtinchalik PIN) ----
async function publicPost(path, body) {
  const res = await fetch(`${API_BASE}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const err = new Error(data.message || data.error || `xato: ${res.status}`); err.status = res.status; err.code = data.error; throw err; }
  return data;
}
export const pinRecoveryOptions = (employeeId) => publicPost("/auth/pin-recovery/options", { employeeId });
export const pinRecoveryTelegram = (employeeId) => publicPost("/auth/pin-recovery/telegram", { employeeId });
export const pinRecoveryVerify = (employeeId, code, newPin) => publicPost("/auth/pin-recovery/verify", { employeeId, code, newPin });
export const pinAskAdmin = (employeeId) => publicPost("/auth/pin-recovery/ask-admin", { employeeId });

// ---- Kompyuterga telefon orqali kirish (QR) ----
export const qrStart = () => publicPost("/auth/qr/start", {});
export async function qrPoll(id, key) {
  const res = await fetch(`${API_BASE}/auth/qr/${encodeURIComponent(id)}?key=${encodeURIComponent(key)}`);
  const data = await res.json().catch(() => ({}));
  if (data.status === "approved" && data.token) setToken(data.token);
  return data;
}

async function postPhotos(files) {
  const form = new FormData();
  for (const f of files) form.append("photos", f);
  const res = await fetch(`${API_BASE}/photos/upload`, {
    method: "POST",
    headers: authHeaders(),
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `upload failed: ${res.status}`);
  }
  // Backend nisbiy manzil (masalan /api/photos/xxx.jpg) qaytaradi — <img src> orqali to'g'ridan-to'g'ri ishlaydi
  return data.photos || [];
}

// Rasm yuklashdan oldin brauzerda siqiladi (2400 px) va ro'yxat uchun kichik nusxa (360 px) ham yuklanadi:
// har rasm — { url, filename, thumbUrl, thumbFilename, size }
export async function uploadPhotos(orderId, files) {
  const { prepareImage } = await import("./lib/imageCompress.js");
  const prepared = [];
  for (const f of files) prepared.push(await prepareImage(f));
  const main = await postPhotos(prepared.map((p) => p.main));
  const withThumb = prepared.map((p, i) => (p.thumb ? i : -1)).filter((i) => i >= 0);
  let thumbs = [];
  if (withThumb.length) {
    try { thumbs = await postPhotos(withThumb.map((i) => prepared[i].thumb)); } catch { thumbs = []; } // kichik nusxa bo'lmasa — asosiy rasm ishlatiladi
  }
  return main.map((ph, i) => {
    const ti = withThumb.indexOf(i);
    const th = ti >= 0 ? thumbs[ti] : null;
    return { ...ph, size: prepared[i].main.size, ...(th ? { thumbUrl: th.url, thumbFilename: th.filename } : {}) };
  });
}

export async function deletePhoto(filename) {
  const res = await fetch(`${API_BASE}/photos/${encodeURIComponent(filename)}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || data.error || `delete failed: ${res.status}`);
  }
  return true;
}

// line = "UVONYX" — ikkinchi (UVONYX) akkaunt; bo'lmasa — asosiy
const lineQs = (line) => (line === "UVONYX" ? "?line=UVONYX" : "");
export async function fetchTelegramUserStatus(line) {
  const res = await fetch(`${API_BASE}/telegram-user/status${lineQs(line)}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `status failed: ${res.status}`);
  }
  return data;
}

// Ilovaning o'zidan Telegram'ga kirish: step = "qr" | "phone" | "code" | "password" | "cancel", yoki holatni olish (step yo'q)
export async function telegramLogin(step, body = {}, line) {
  const res = step
    ? await fetch(`${API_BASE}/telegram-user/login/${step}${lineQs(line)}`, { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify(body) })
    : await fetch(`${API_BASE}/telegram-user/login${lineQs(line)}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || data.error || `login failed: ${res.status}`);
  return data;
}

export async function fetchTelegramChats() {
  const res = await fetch(`${API_BASE}/telegram-user/chats`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `fetch failed: ${res.status}`);
  }
  return data.chats || [];
}

// Telegram papkalari (Все чаты, Личные, …) — Telegram'dagidek tartibda, har biri ichidagi chatlar bilan
export async function fetchTelegramFolders() {
  const res = await fetch(`${API_BASE}/telegram-user/folders`, { headers: authHeaders() });
  if (!res.ok) return [];
  const data = await res.json().catch(() => ({}));
  return Array.isArray(data.folders) ? data.folders : [];
}

export async function markTelegramChatRead(chatId) {
  const res = await fetch(`${API_BASE}/telegram-user/mark-read`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ chatId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `mark-read failed: ${res.status}`);
  }
  return data;
}

export async function connectTelegramUser(line) {
  const res = await fetch(`${API_BASE}/telegram-user/connect${lineQs(line)}`, { method: "POST", headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `connect failed: ${res.status}`);
  }
  return data;
}

export async function disconnectTelegramUser(line) {
  const res = await fetch(`${API_BASE}/telegram-user/disconnect${lineQs(line)}`, { method: "POST", headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `disconnect failed: ${res.status}`);
  }
  return data;
}

export async function fetchTelegramMessages(chatId) {
  const res = await fetch(`${API_BASE}/telegram-user/messages/${encodeURIComponent(chatId)}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `fetch failed: ${res.status}`);
  }
  return data.messages || [];
}

export async function sendTelegramUserMessage(chatId, text, replyToTgId) {
  const res = await fetch(`${API_BASE}/telegram-user/send`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ chatId, text, replyToTgId: replyToTgId || undefined }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `send failed: ${res.status}`);
  }
  return data;
}


export function authLogout() {
  // Serverda ham seansni yopamiz (javobni kutmaymiz — internet bo'lmasa ham chiqiladi)
  const t = getToken();
  if (t) fetch(`${API_BASE}/auth/logout`, { method: "POST", headers: { Authorization: `Bearer ${t}` }, keepalive: true }).catch(() => {});
  clearToken();
  // Umumiy kompyuterda keyingi odamga saqlanmay qolgan ma'lumot qolmasin
  try { Object.keys(localStorage).filter((k) => k.startsWith("uvix-pending:")).forEach((k) => localStorage.removeItem(k)); } catch { /* */ }
}

// ---- Himoyalangan kv API (token talab qiladi) ----
function httpError(msg, status) { const e = new Error(msg); e.status = status; return e; }
export async function apiGet(key, rev) {
  const q = rev != null ? `?rev=${encodeURIComponent(rev)}` : "";
  const res = await fetch(`${API_BASE}/kv/${encodeURIComponent(key)}${q}`, { headers: authHeaders() });
  if (res.status === 404) return null;
  if (res.status === 401) { clearToken(); throw httpError("unauthorized", 401); }
  if (!res.ok) throw httpError(`GET ${key} failed: ${res.status}`, res.status);
  return res.json(); // { key, value, rev } yoki { unchanged: true, rev }
}

export async function apiSet(key, value) {
  const res = await fetch(`${API_BASE}/kv/${encodeURIComponent(key)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ value }),
  });
  if (res.status === 401) { clearToken(); throw httpError("unauthorized", 401); }
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw httpError(d.message || `PUT ${key} failed: ${res.status}`, res.status);
  }
  return res.json();
}

// Faqat o'zgargan yozuvlarni yuborish — server ularni hozirgi ro'yxatga qo'llaydi
export async function apiMerge(key, patch) {
  const res = await fetch(`${API_BASE}/kv/${encodeURIComponent(key)}/merge`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(patch),
  });
  if (res.status === 401) { clearToken(); throw httpError("unauthorized", 401); }
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw httpError(d.message || `MERGE ${key} failed: ${res.status}`, res.status);
  }
  return res.json();
}

export async function apiDelete(key) {
  const res = await fetch(`${API_BASE}/kv/${encodeURIComponent(key)}`, { method: "DELETE", headers: authHeaders() });
  if (res.status === 401) { clearToken(); throw new Error("unauthorized"); }
  if (!res.ok) throw new Error(`DELETE ${key} failed: ${res.status}`);
  return res.json();
}

// ---- Dizayner / Pechatchi vazifalari ----
export async function fetchTasks() {
  const res = await fetch(`${API_BASE}/tasks`, { headers: authHeaders() });
  if (res.status === 401) { clearToken(); throw new Error("unauthorized"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Vazifalarni olib bo'lmadi");
  return data.tasks || [];
}
export async function setTaskStatus(leadId, kind, status) {
  const res = await fetch(`${API_BASE}/tasks/${encodeURIComponent(leadId)}/${kind}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ status }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Holatni o'zgartirib bo'lmadi");
  return data.task;
}

// "Noma'lum" Telegram mijozlarining ismini Telegram'dan qayta so'rash
export async function refreshTelegramNames() {
  const res = await fetch(`${API_BASE}/telegram-user/refresh-names`, { method: "POST", headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Ismlarni yangilab bo'lmadi");
  return data;
}

// ---- Chat: rasm, ovozli xabar, joylashuv, reaksiya ----
async function tgJson(res, fallback) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || fallback);
  return data;
}
// kind: "photo" | "voice"; file: File yoki Blob
export async function sendTelegramMedia(chatId, kind, file, { caption, replyToTgId, filename } = {}) {
  const form = new FormData();
  form.append("chatId", chatId);
  form.append("kind", kind);
  if (caption) form.append("caption", caption);
  if (replyToTgId) form.append("replyToTgId", String(replyToTgId));
  form.append("file", file, filename || file.name || (kind === "voice" ? "voice.webm" : "photo.jpg"));
  const res = await fetch(`${API_BASE}/telegram-user/send-media`, { method: "POST", headers: authHeaders(), body: form });
  return (await tgJson(res, kind === "voice" ? "Ovozli xabar yuborilmadi" : "Rasm yuborilmadi")).message;
}
export async function sendTelegramLocation(chatId, lat, lng, replyToTgId) {
  const res = await fetch(`${API_BASE}/telegram-user/send-location`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ chatId, lat, lng, replyToTgId: replyToTgId || undefined }),
  });
  return (await tgJson(res, "Joylashuv yuborilmadi")).message;
}
export async function reactTelegramMessage(chatId, messageId, emoji) {
  const res = await fetch(`${API_BASE}/telegram-user/react`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ chatId, messageId, emoji: emoji || null }),
  });
  return tgJson(res, "Reaksiya qo'yib bo'lmadi");
}

// Suhbat: so'nggi 50 ta xabar. hasOlder — serverda yana bor; peek — eskisini Telegram'dan faqat ko'rish mumkin;
// keep — { keepDays, linked, reason }: buyurtmali chat tarixi to'liq saqlanadi
export async function fetchTelegramThread(chatId) {
  const res = await fetch(`${API_BASE}/telegram-user/messages/${encodeURIComponent(chatId)}`, { headers: authHeaders() });
  const data = await tgJson(res, "Xabarlarni yuklab bo'lmadi");
  return { messages: data.messages || [], hasOlder: !!data.hasOlder, peek: !!data.peek, keep: data.keep || null };
}
// Eskiroq bo'lak (faqat yangi qism, eskisi birinchi). src="tg" — Telegram'dan ko'rish («↑ Eskisini ko'rish»)
export async function fetchOlderTelegramMessages(chatId, { beforeDate, beforeId, beforeTg, src } = {}) {
  const p = new URLSearchParams();
  if (beforeDate) p.set("beforeDate", beforeDate);
  if (beforeId) p.set("beforeId", beforeId);
  if (beforeTg) p.set("beforeTg", String(beforeTg));
  if (src) p.set("src", src);
  const q = p.toString() ? `?${p}` : "";
  const res = await fetch(`${API_BASE}/telegram-user/messages/${encodeURIComponent(chatId)}/older${q}`, { headers: authHeaders() });
  const data = await tgJson(res, "Eski xabarlarni yuklab bo'lmadi");
  return { messages: data.messages || [], hasMore: !!data.hasMore, peek: !!data.peek };
}
export async function createLeadFromChat(chatId) {
  const res = await fetch(`${API_BASE}/telegram-user/create-lead`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ chatId }),
  });
  return (await tgJson(res, "CRM'ga qo'shib bo'lmadi")).lead;
}

// ---- Tizim holati va zaxiradan tiklash (admin) ----
export async function fetchHealth() {
  const res = await fetch(`${API_BASE}/health`);
  return res.json().catch(() => ({}));
}
export async function fetchSystemStatus() {
  const res = await fetch(`${API_BASE}/system/status`, { headers: authHeaders() });
  return tgJson(res, "Tizim holatini olib bo'lmadi");
}
// apply=false — faqat tekshiradi (nechta buyurtma/lid borligini ko'rsatadi), true — tiklaydi
export async function restoreBackup(file, apply) {
  const form = new FormData();
  form.append("file", file, file.name || "backup.db");
  const res = await fetch(`${API_BASE}/backup/restore${apply ? "?apply=1" : ""}`, { method: "POST", headers: authHeaders(), body: form });
  return tgJson(res, "Zaxirani tiklab bo'lmadi");
}

// ---- Xodimning o'z dashboard ko'rinishi ----
export async function fetchMyDashboard() {
  const res = await fetch(`${API_BASE}/me/dashboard`, { headers: authHeaders() });
  if (!res.ok) return null;
  return (await res.json().catch(() => ({}))).prefs || null;
}
export async function saveMyDashboard(prefs) {
  const res = await fetch(`${API_BASE}/me/dashboard`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ prefs }),
  });
  if (!res.ok) throw new Error("Ko'rinishni saqlab bo'lmadi");
  return (await res.json()).prefs;
}

// Shaxsiy menyu sozlamasi (joylashuv, tartib, yashirilganlar, telefon paneli)
export async function fetchMyNav() {
  const res = await fetch(`${API_BASE}/me/nav`, { headers: authHeaders() });
  if (!res.ok) return null;
  return (await res.json().catch(() => ({}))).prefs || null;
}
export async function saveMyNav(prefs) {
  const res = await fetch(`${API_BASE}/me/nav`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ prefs }),
  });
  if (!res.ok) throw new Error("Menyuni saqlab bo'lmadi");
  return (await res.json()).prefs;
}

// ---- Davomat (keldi-ketdi) ----
async function attReq(path, opts = {}) {
  const res = await fetch(`${API_BASE}/attendance${path}`, { ...opts, headers: { "Content-Type": "application/json", ...authHeaders(), ...(opts.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || data.error || `Xato: ${res.status}`), { status: res.status, data });
  return data;
}
export const fetchMyAttendance = (month) => attReq(`/me${month ? `?month=${month}` : ""}`);
export const checkAttendance = (type, pos) => attReq("/check", { method: "POST", body: JSON.stringify({ type, ...pos }) });
export const fetchAttendanceConfig = () => attReq("/config").then((d) => d.config);
export const saveAttendanceConfig = (config) => attReq("/config", { method: "PUT", body: JSON.stringify({ config }) }).then((d) => d.config);
export const fetchAttendanceReport = (from, to) => attReq(`/report?from=${from}&to=${to}`);
export const saveAttendanceManual = (payload) => attReq("/manual", { method: "POST", body: JSON.stringify(payload) });
export const sendAttendanceReport = (type) => attReq("/send-report", { method: "POST", body: JSON.stringify({ type }) });
// Selfi rasmini (faqat admin) avtorizatsiya bilan olib, brauzerda ko'rsatish uchun manzil qaytaradi
export async function fetchAttendancePhoto(id) {
  const res = await fetch(`${API_BASE}/attendance/photo/${id}`, { headers: authHeaders() });
  if (!res.ok) throw new Error(res.status === 404 ? "Rasm o'chirilgan (saqlash muddati tugagan)" : "Rasmni olib bo'lmadi");
  return URL.createObjectURL(await res.blob());
}

// ---- Xodimning Telegram'i (UVIX boti orqali shaxsiy eslatmalar) ----
async function meTg(method = "GET", sub = "") {
  const res = await fetch(`${API_BASE}/me/telegram${sub}`, { method, headers: { "Content-Type": "application/json", ...authHeaders() } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || data.error || `Xato: ${res.status}`);
  return data;
}
export const fetchMyTelegram = () => meTg();
export const linkMyTelegram = () => meTg("POST", "/link");
export const unlinkMyTelegram = () => meTg("DELETE");
export const skipMyTelegram = () => meTg("POST", "/skip");
export async function checkBotToken(token) {
  const res = await fetch(`${API_BASE}/telegram/check-token`, { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify({ token }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Xato: ${res.status}`);
  return data;
}
export async function fetchStaffTelegram() {
  const res = await fetch(`${API_BASE}/staff-telegram`, { headers: authHeaders() });
  if (!res.ok) return {};
  return (await res.json()).linked || {};
}

// ---- Bo'yoq ombori ----
async function paintReq(path, opts = {}) {
  const res = await fetch(`${API_BASE}/paint${path}`, { ...opts, headers: { "Content-Type": "application/json", ...authHeaders(), ...(opts.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || data.error || `Xato: ${res.status}`), { status: res.status, data });
  return data;
}
// «Buyurtma yo'li» eslatmalari holati (rahbar uchun): kimga boradi, Telegram ulanganmi, muammoli buyurtmalar
export async function fetchOrderRemindStatus() {
  const res = await fetch(`${API_BASE}/order-remind/status`, { headers: { "Content-Type": "application/json", ...authHeaders() } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || data.error || `Xato: ${res.status}`);
  return data;
}
export const fetchPaint = () => paintReq("");
export const fetchPaintMonth = (ym) => paintReq(`/month?ym=${ym}`);
export const fetchPaintCounts = () => paintReq("/counts").then((d) => d.counts || []);
export const savePaintCount = (payload) => paintReq("/count", { method: "POST", body: JSON.stringify(payload) });
export const deletePaintCount = (id) => paintReq(`/count/${encodeURIComponent(id)}`, { method: "DELETE" });
export const savePaintConfig = (cfg) => paintReq("/config", { method: "PUT", body: JSON.stringify(cfg) });
export const sendPaintTest = () => paintReq("/test-alert", { method: "POST" });

// ---- Qarz eslatmalari (admin) ----
async function debtReq(path, opts = {}) {
  const res = await fetch(`${API_BASE}/debts${path}`, { ...opts, headers: { "Content-Type": "application/json", ...authHeaders(), ...(opts.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || data.error || `Xato: ${res.status}`), { status: res.status, data });
  return data;
}
export const fetchDebtConfig = () => debtReq("/config").then((d) => d.config);
export const saveDebtConfig = (cfg) => debtReq("/config", { method: "PUT", body: JSON.stringify(cfg) }).then((d) => d.config);
export const sendDebtDigest = () => debtReq("/send", { method: "POST" });

// ---- Mijozga Telegram xabarlari (hisob-faktura, kvitansiya, qarz eslatmasi) ----
async function cmReq(path, opts = {}) {
  const res = await fetch(`${API_BASE}/customer-msg${path}`, { ...opts, headers: { "Content-Type": "application/json", ...authHeaders(), ...(opts.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || data.error || `Xato: ${res.status}`), { status: res.status, data });
  return data;
}
export const fetchCustMsgConfig = () => cmReq("/config");
export const saveCustMsgConfig = (cfg) => cmReq("/config", { method: "PUT", body: JSON.stringify(cfg) });
export const fetchInvoiceRecipient = (orderId) => cmReq("/recipient", { method: "POST", body: JSON.stringify({ orderId }) });
export const sendInvoice = (orderId, image, caption) => cmReq("/invoice", { method: "POST", body: JSON.stringify({ orderId, image, caption }) });
export const fetchCustMsgLog = () => cmReq("/log").then((d) => d.log || []);
export const fetchRemindPreview = () => cmReq("/preview-remind");

// ---- Telegram xabarlari yo'nalishi (guruh / admin shaxsiy) ----
export async function fetchTelegramRoutes() {
  const res = await fetch(`${API_BASE}/telegram-routes`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Holatni olib bo'lmadi");
  return res.json();
}

// ---- Hisobot va tahlil (admin) ----
const qs = (o) => Object.entries(o).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
export async function fetchAnalytics(from, to, cmp, line) {
  const res = await fetch(`${API_BASE}/analytics?${qs({ from, to, cmp, ...(line && line !== "all" ? { line } : {}) })}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || data.error || `Xato: ${res.status}`);
  return data;
}
export async function downloadAnalyticsPdf(from, to, cmp, line) {
  const res = await fetch(`${API_BASE}/analytics/pdf?${qs({ from, to, cmp, ...(line && line !== "all" ? { line } : {}) })}`, { headers: authHeaders() });
  if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.message || "PDF yaratib bo'lmadi"); }
  return res.blob();
}
export async function sendAnalyticsPdf(from, to, cmp, line) {
  const res = await fetch(`${API_BASE}/analytics/send-pdf`, { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify({ from, to, cmp, line: line && line !== "all" ? line : undefined }) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.message || "Yuborib bo'lmadi");
  return d;
}

// ---- Bildirishnomalar markazi va Web Push ----
async function nReq(path, method = "GET", body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...authHeaders() }, body: body ? JSON.stringify(body) : undefined,
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.message || d.error || `Xato: ${res.status}`);
  return d;
}
export const fetchNotifications = () => nReq("/notifications");
export const markNotificationsRead = (ids) => nReq("/notifications/read", "POST", ids === "all" ? { all: true } : { ids });
export const saveNotifyPrefs = (prefs) => nReq("/notifications/prefs", "PUT", prefs);
export const sendTestNotification = (cat) => nReq("/notifications/test", "POST", { cat });
export const savePushSubscription = (subscription) => nReq("/push/subscribe", "POST", { subscription });
export const removePushSubscription = (endpoint) => nReq("/push/unsubscribe", "POST", { endpoint });

// ---- Shaxsiy fon (oboi) va shisha rejimi ----
// Shaxsiy ko'rinish (mavzu, rang, zichlik, avtomatik tun). null — kompaniya standartiga ergashadi
export async function fetchMyAppearance() {
  const res = await fetch(`${API_BASE}/me/appearance`, { headers: authHeaders() });
  if (!res.ok) return null;
  return (await res.json().catch(() => ({}))).appearance || null;
}
export async function saveMyAppearance(appearance) {
  const res = await fetch(`${API_BASE}/me/appearance`, { method: "PUT", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify({ appearance }) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.message || "Ko'rinishni saqlab bo'lmadi");
  return d.appearance || null;
}
export async function fetchMyBackground() {
  const res = await fetch(`${API_BASE}/me/background`, { headers: authHeaders() });
  if (!res.ok) return null;
  return (await res.json().catch(() => ({}))).bg || null;
}
export async function saveMyBackground(bg) {
  const res = await fetch(`${API_BASE}/me/background`, { method: "PUT", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify({ bg }) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.message || "Fonni saqlab bo'lmadi");
  return d.bg || null;
}

// ---- Chatlar: mas'ul, mahkamlash, arxiv, ichki izohlar, tayyor javoblar ----
async function ctReq(path, method = "GET", body) {
  const res = await fetch(`${API_BASE}/chat-tools${path}`, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...authHeaders() }, body: body ? JSON.stringify(body) : undefined });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.message || d.error || `Xato: ${res.status}`);
  return d;
}
export const fetchChatTools = () => ctReq("/state");
export const saveChatMeta = (chatId, patch) => ctReq(`/meta/${encodeURIComponent(chatId)}`, "PUT", patch);
export const fetchChatNotes = (chatId) => ctReq(`/notes/${encodeURIComponent(chatId)}`).then((d) => d.notes || []);
export const addChatNote = (chatId, text) => ctReq(`/notes/${encodeURIComponent(chatId)}`, "POST", { text }).then((d) => d.note);
export const deleteChatNote = (chatId, id) => ctReq(`/notes/${encodeURIComponent(chatId)}/${encodeURIComponent(id)}`, "DELETE");
export const sendChatTyping = (chatId, stop) => ctReq("/typing", "POST", { chatId, stop: !!stop });
export const searchChatMessages = (q) => ctReq(`/search?q=${encodeURIComponent(q)}`).then((d) => d.results || []);
export const saveQuickReplies = (replies) => ctReq("/replies", "PUT", { replies }).then((d) => d.replies);
export const saveChatConfig = (config) => ctReq("/config", "PUT", config).then((d) => d.config);
// ---- Avtojavoblar (auto-reply.js) ----
export const fetchAutoReply = () => apiReq("/auto-reply");
export const saveAutoReply = (config) => apiReq("/auto-reply", "PUT", { config });
export const fetchChatAutoOff = (chatId) => apiReq(`/auto-reply/chat/${encodeURIComponent(chatId)}`).then((d) => !!d.off);
export const setChatAutoOff = (chatId, off) => apiReq(`/auto-reply/chat/${encodeURIComponent(chatId)}`, "PUT", { off }).then((d) => !!d.off);
export const testAutoReply = (rule, line, text) => apiReq("/auto-reply/test", "POST", { rule, line, text });

// ---- Smeta → buyurtmalar, narxlar, buyurtma holati, umumiy to'lov ----
async function apiReq(path, method = "GET", body) {
  const res = await fetch(`${API_BASE}${path}`, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...authHeaders() }, body: body ? JSON.stringify(body) : undefined });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(d.message || d.error || `Xato: ${res.status}`); e.status = res.status; e.data = d; throw e; }
  return d;
}
export const qrInfo = (id) => apiReq(`/auth/qr/${encodeURIComponent(id)}/info`);
export const qrApprove = (id, body) => apiReq(`/auth/qr/${encodeURIComponent(id)}/approve`, "POST", body);
export const qrReject = (id) => apiReq(`/auth/qr/${encodeURIComponent(id)}/reject`, "POST", {});
export const fetchTgPrefs = () => apiReq("/me/tg-prefs");
export const saveTgPrefs = (prefs) => apiReq("/me/tg-prefs", "PUT", { prefs });
export const fetchSettingsHealth = () => apiReq("/system-status");
export const fetchSettingsLog = () => apiReq("/settings-log").then((d) => d.log || []);
export const setMyPin = (newPin) => apiReq("/me/pin", "POST", { newPin });
export const fetchPinHelp = () => apiReq("/pin-help").then((d) => d.requests || {});
export const giveTempPin = (employeeId) => apiReq(`/employees/${encodeURIComponent(employeeId)}/temp-pin`, "POST", {});
export const fetchSalesConfig = () => apiReq("/sales/config").then((d) => (d.config ? { ...d.config, fx: d.fx || null } : d.config));
export const saveSalesConfig = (cfg) => apiReq("/sales/config", "PUT", cfg).then((d) => (d.config ? { ...d.config, fx: d.fx || null } : d.config));
export const saveQuote = (leadId, body) => apiReq(`/quotes/${encodeURIComponent(leadId)}`, "PUT", body);
export const createQuote = (body) => apiReq("/quotes", "POST", body);
// Zakaz puli bilan birga ochilsa ham «Materiali bormi?» so'raladi
export const convertQuote = (body) => thenAsk(apiReq("/quotes/convert", "POST", body), paidOrders);
// 191: naqd «Boshqa kirim» → buyurtma to'lovi (va bekor qilish)
// 197: davrda yozishgan chatlar — [{ chatId, last, n }]
export const fetchActiveChats = (from, to) => apiReq(`/chat-tools/active?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`).then((d) => d.chats || []);
// «Materiali bormi?» — to'lov buyurtmaga bog'langach so'raladi (components/MaterialAsk.jsx). Javobni o'zi o'zgartirmaydi
export const askMaterial = (ids) => { const l = [...new Set((ids || []).filter(Boolean).map(String))]; if (l.length) window.dispatchEvent(new CustomEvent("uvix:mat-ask", { detail: l })); };
export const holdMaterialAsk = (n) => window.dispatchEvent(new CustomEvent("uvix:mat-hold", { detail: n }));
const paidOrders = (r) => (r?.orders || [r?.order]).filter((o) => (o?.payments || []).some((p) => p && !p.deletedAt && Number(p.amount) > 0)).map((o) => o.id);
const thenAsk = (p, ids) => p.then((r) => { askMaterial(ids(r)); return r; });
export const saveOrderMaterial = (id, body) => apiReq(`/orders/${encodeURIComponent(id)}/material`, "PUT", body);
export const linkCashIncome = (incomeId, orderId) => thenAsk(apiReq("/kassa/income/link", "POST", { incomeId, orderId }), () => [orderId]);
export const unlinkCashIncome = (incomeId) => apiReq("/kassa/income/unlink", "POST", { incomeId });
// 193: bitta naqd kirimni bir nechta buyurtmaga taqsimlash
export const splitCardTx = (id, parts) => thenAsk(apiReq(`/card-tx/${encodeURIComponent(id)}/split`, "PUT", { parts }), (r) => (r.item?.split || []).map((s) => s.orderId));
export const splitCashIncome = (incomeId, parts, relink = false) => thenAsk(apiReq("/kassa/income/split", "POST", { incomeId, parts, relink }), (r) => (r.split || []).map((s) => s.orderId));
export const fetchPulStart = () => apiReq("/pul-start", "GET").then((r) => String(r?.start || ""));
export const bindExpense = (body) => apiReq("/expense-bind", "PUT", body);
// 198: «Boshqa kirim»ni tuzatish (faqat rahbar)
export const editIncome = (id, patch, reason) => apiReq("/kassa/income/edit", "POST", { id, ...patch, reason });
export const deleteIncome = (id, reason) => apiReq("/kassa/income/delete", "POST", { id, reason });
// Oyni yopish (backend/month-close.js) — faqat rahbar
export const fetchMonthClose = (month) => apiReq(`/kassa/close?month=${encodeURIComponent(month)}`);
export const closeMonth = (body) => apiReq("/kassa/close", "POST", body);
export const setMonthRest = (body) => apiReq("/kassa/close/rest", "POST", body);
export const reopenMonth = (month) => apiReq("/kassa/close/reopen", "POST", { month });
export const restoreIncome = (id) => apiReq("/kassa/income/restore", "POST", { id });
// 142-eskiz: Buyurtmalar ko'rinishi (har xodim o'zi uchun)
export const fetchOrdersView = () => apiReq("/me/orders-view");
export const putOrdersView = (prefs) => apiReq("/me/orders-view", "PUT", { prefs });
// Avans kam — rahbarga so'rov (Telegram'da tasdiqlanadi)
export const requestQuoteOrder = (body) => apiReq("/quotes/request", "POST", body);
export const fetchQuoteRequests = () => apiReq("/quotes/requests");
export const decideQuoteRequest = (id, action) => thenAsk(apiReq(`/quotes/requests/${encodeURIComponent(id)}/${action}`, "POST", {}), paidOrders);
export const payOrdersBatch = (body) => thenAsk(apiReq("/orders/pay-batch", "POST", body), (r) => (r.orders || []).map((o) => o.id));
export const setOrderStage = (id, stage) => apiReq(`/orders/${encodeURIComponent(id)}/stage`, "POST", { stage });
export const assignOrderTask = (id, body) => apiReq(`/orders/${encodeURIComponent(id)}/task`, "POST", body);

// ---- Tasdiqlash so'rovlari (pul ma'lumotlari himoyasi) ----
async function approvalsReq(path, method = "GET", body) {
  const res = await fetch(`${API_BASE}/approvals${path}`, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...authHeaders() },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (res.status === 401) { clearToken(); throw new Error("unauthorized"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "So'rovni bajarib bo'lmadi");
  return data;
}
export const fetchApprovals = () => approvalsReq("");
export const createApproval = (body) => approvalsReq("", "POST", body);
export const cancelApproval = (id) => approvalsReq(`/${encodeURIComponent(id)}`, "DELETE");
export const decideApproval = (id, action, note) => approvalsReq(`/${encodeURIComponent(id)}/${action}`, "POST", note ? { note } : {});

// ---- Seans: tiklash, qulf ekrani, ochiq qurilmalar ----
export async function authMe() {
  const t = getToken();
  if (!t) return null;
  const res = await fetch(`${API_BASE}/auth/me`, { headers: { Authorization: `Bearer ${t}` } });
  if (res.status === 401 || res.status === 403) { clearToken(); return null; }
  if (!res.ok) throw new Error("server");
  return res.json();
}
export async function authUnlock(pin) {
  const res = await fetch(`${API_BASE}/auth/unlock`, { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify({ pin }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.message || "PIN noto'g'ri"); e.status = res.status; e.code = data.error; throw e; }
  return true;
}
export async function fetchSessions(all = false) {
  const res = await fetch(`${API_BASE}/me/sessions${all ? "?all=1" : ""}`, { headers: authHeaders() });
  if (!res.ok) throw new Error("Qurilmalar ro'yxatini olib bo'lmadi");
  return (await res.json()).sessions || [];
}
export async function revokeSession(id) {
  const res = await fetch(`${API_BASE}/me/sessions/${encodeURIComponent(id)}`, { method: "DELETE", headers: authHeaders() });
  if (!res.ok) throw new Error("Chiqarib bo'lmadi");
  return true;
}
// ---- So'nggi xatolar (admin) ----
export const fetchSystemErrors = () => apiReq("/system/errors");
export const clearSystemErrors = () => apiReq("/system/errors", "DELETE");
export const fetchStorageStats = (fresh) => apiReq(`/system/storage${fresh ? "?fresh=1" : ""}`);
// ---- Chat fayllari (chat-files.js) ----
export const fetchChatFiles = () => apiReq("/system/chat-files");
export const saveChatFilesConfig = (config) => apiReq("/system/chat-files/config", "PUT", { config });
export const cleanChatFiles = (opts) => apiReq("/system/chat-files/clean", "POST", opts);
export const fetchTgMedia = (chatId, tgId, peek = false) => apiReq(`/telegram-user/media/${encodeURIComponent(chatId)}/${encodeURIComponent(tgId)}${peek ? "?peek=1" : ""}`, "POST", {});
// Chat tarixi (118-eskiz): saqlash muddati, tozalash; uzilgan akkaunt ma'lumotlari
export const fetchChatHistory = () => apiReq("/system/chat-history");
export const saveChatHistoryConfig = (config) => apiReq("/system/chat-history/config", "PUT", { config });
export const pruneChatHistory = () => apiReq("/system/chat-history/prune", "POST", {});
export const fetchLineData = (line) => apiReq(`/telegram-user/line-data?line=${encodeURIComponent(line || "UVIXPRINT")}`);
export const purgeLineData = (line) => apiReq(`/telegram-user/line-data/purge?line=${encodeURIComponent(line || "UVIXPRINT")}`, "POST", { confirm: true });

// ---------- Vazifalar (o'lchov, montaj, yetkazish) ----------
async function jobsCall(path, method = "GET", body) {
  const res = await fetch(`${API_BASE}/jobs${path}`, { method, headers: { ...authHeaders(), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 401) { clearToken(); throw new Error("unauthorized"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Vazifani saqlab bo'lmadi");
  return data;
}
export const fetchJobs = () => jobsCall("");
export const createJob = (job) => jobsCall("", "POST", job);
export const updateJob = (id, patch) => jobsCall(`/${encodeURIComponent(id)}`, "PATCH", patch);
export const deleteJob = (id) => jobsCall(`/${encodeURIComponent(id)}`, "DELETE");
// ---------- Kuzatuv (faqat ish vaqtida) va vazifa joylari ----------
export const fetchGeoMe = () => apiReq("/geo/me");
export const geoConsent = (agree = true) => apiReq("/geo/consent", "POST", { agree });
export const geoPing = (p) => apiReq("/geo/ping", "POST", p);
export const fetchGeoLive = () => apiReq("/geo/live");
export const fetchGeoTrail = (emp, date) => apiReq(`/geo/trail?emp=${encodeURIComponent(emp)}${date ? `&date=${date}` : ""}`).then((d) => d.points || []);
export const fetchGeoConfig = () => apiReq("/geo/config");
export const saveGeoConfig = (c) => apiReq("/geo/config", "PUT", c).then((d) => d.config);
export const resolveMapLink = (url) => apiReq("/geo/resolve-link", "POST", { url });
export const saveJobsConfig = (cfg) => jobsCall("/config", "PUT", cfg).then((d) => d.config);
export const saveJobsPrefs = (prefs) => jobsCall("/prefs", "PUT", { prefs }).then((d) => d.prefs);
export async function uploadJobPhotos(id, files) {
  const form = new FormData();
  for (const f of files) form.append("photos", f);
  const res = await fetch(`${API_BASE}/jobs/${encodeURIComponent(id)}/photos`, { method: "POST", headers: authHeaders(), body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Rasmni yuklab bo'lmadi");
  return data.job;
}
export async function fetchWorkStats() {
  const res = await fetch(`${API_BASE}/work-stats`, { headers: authHeaders() });
  if (!res.ok) return null;
  const data = await res.json().catch(() => ({}));
  return data.stats || null;
}
// ---- Rollar va huquqlar ----
export const fetchMyPerms = () => apiReq("/me/perms");
export const fetchRoles = () => apiReq("/roles");
export const saveRolePerms = (role, perms) => apiReq("/roles", "PUT", { role, perms }).then((d) => d.roles);
// «Rol bo'lib ko'rish»: rahbar tokeni chetga olinadi, 1 soatlik «faqat ko'rish» tokeni qo'yiladi; «Chiqish» — qaytaradi
const VIEW_BACK = "uvix_viewas_back";
export async function startViewAs(target) {
  const d = await apiReq("/auth/view-as", "POST", target);
  try { localStorage.setItem(VIEW_BACK, getToken()); } catch { /* */ }
  setToken(d.token);
  return d;
}
export function exitViewAs() {
  let back = null;
  try { back = localStorage.getItem(VIEW_BACK); localStorage.removeItem(VIEW_BACK); } catch { /* */ }
  if (back) setToken(back);
  return !!back;
}
export const viewAsActive = () => { try { return !!localStorage.getItem(VIEW_BACK); } catch { return false; } };
// Navbat: mijozga xabarlar faqat xodim tasdiqlagandan keyin ketadi
export const fetchCustMsgQueue = () => cmReq("/queue");
export const sendQueuedMsg = (id, text) => cmReq(`/queue/${encodeURIComponent(id)}/send`, { method: "POST", body: JSON.stringify({ text }) });
export const cancelQueuedMsg = (id, reason) => cmReq(`/queue/${encodeURIComponent(id)}/cancel`, { method: "POST", body: JSON.stringify({ reason }) });
export const queueDebtReminder = (customer) => cmReq("/queue/remind", { method: "POST", body: JSON.stringify({ customer }) });

// ---- Ovozli yordamchi (faqat rahbar): gap → to'ldirilgan forma ----
export const fetchVoiceStatus = () => apiReq("/voice/status");
export const saveVoicePrefs = (prefs) => apiReq("/voice/prefs", "PUT", { prefs });
export async function voiceCommand({ audio, text }) {
  if (!audio) return apiReq("/voice/command", "POST", { text });
  const form = new FormData();
  const ext = /mp4|m4a|aac/.test(audio.type || "") ? "m4a" : /ogg/.test(audio.type || "") ? "ogg" : "webm";
  form.append("audio", audio, `voice.${ext}`);
  const res = await fetch(`${API_BASE}/voice/command`, { method: "POST", headers: authHeaders(), body: form });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(d.message || d.error || `Xato: ${res.status}`); e.status = res.status; throw e; }
  return d;
}

export async function voiceTranscribe(audio) {
  const form = new FormData();
  const ext = /mp4|m4a|aac/.test(audio.type || "") ? "m4a" : /ogg/.test(audio.type || "") ? "ogg" : "webm";
  form.append("audio", audio, `voice.${ext}`);
  const res = await fetch(`${API_BASE}/voice/transcribe`, { method: "POST", headers: authHeaders(), body: form });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(d.message || d.error || `Xato: ${res.status}`); e.status = res.status; throw e; }
  return d.transcript || "";
}

// ---- «💡 Taklif» — kamchilik va takliflar ro'yxati (faqat rahbar) ----
export const fetchFeedback = () => apiReq("/feedback").then((d) => d.items || []);
export const addFeedback = (item) => apiReq("/feedback", "POST", item).then((d) => d.item);
export const patchFeedback = (id, patch) => apiReq(`/feedback/${encodeURIComponent(id)}`, "PATCH", patch).then((d) => d.item);
export const deleteFeedback = (id) => apiReq(`/feedback/${encodeURIComponent(id)}`, "DELETE");

// ---- Karta (CardXabar) — shaxsiy karta kirim-chiqimi, faqat rahbar ----
async function cardReq(path, opts = {}) {
  const res = await fetch(`${API_BASE}/card-tx${path}`, { ...opts, headers: { "Content-Type": "application/json", ...authHeaders(), ...(opts.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || data.error || `Xato: ${res.status}`), { status: res.status, data });
  return data;
}
export const fetchCardTx = () => cardReq("");
export const syncCardTx = () => cardReq("/sync", { method: "POST" });
export const markCardTx = (id, patch) => cardReq(`/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) }).then((d) => d.item);
// 169: ommaviy belgilash va avto-qoidalar
export const bulkMarkCardTx = (items) => cardReq("/bulk", { method: "POST", body: JSON.stringify({ items }) }).then((d) => d.items || []);
export const saveCardRule = (rule) => cardReq("/rules", { method: "POST", body: JSON.stringify(rule) });
export const deleteCardRule = (id) => cardReq(`/rules/${encodeURIComponent(id)}`, { method: "DELETE" });
// Karta uchun alohida shaxsiy Telegram akkaunt (faqat CardXabar o'qiladi)
// 171: karta akkauntlari slot bilan — "CARD" (asosiy), "CARD2" (boshqa Telegram)
const slotQ = (slot) => (slot && slot !== "CARD" ? `?slot=${encodeURIComponent(slot)}` : "");
export const fetchCardAccount = (slot) => cardReq(`/account${slotQ(slot)}`);
export const fetchCardAccounts = () => cardReq("/accounts").then((d) => d.accounts || []);
export const disconnectCardAccount = (slot) => cardReq(`/account/disconnect${slotQ(slot)}`, { method: "POST" });
export const cardAccountLogin = (step, body = {}, slot) => (step ? cardReq(`/account/login/${step}${slotQ(slot)}`, { method: "POST", body: JSON.stringify(body) }) : cardReq(`/account/login${slotQ(slot)}`));
export const saveCardCfg = (card, patch) => cardReq(`/cards/${encodeURIComponent(card)}`, { method: "PATCH", body: JSON.stringify(patch) }).then((d) => d.cards || {});

// ---- Jamoa «Muhokama» chati (128-eskiz): lid/buyurtma bo'yicha ichki chat ----
export const fetchTeamThreads = (threads) => (threads.length ? apiReq(`/team-chat?threads=${encodeURIComponent(threads.join(","))}`).then((d) => d.threads || {}) : Promise.resolve({}));
export const fetchTeamChat = (thread) => apiReq(`/team-chat/${encodeURIComponent(thread)}`);
export const sendTeamChat = (thread, text, sys = false) => apiReq(`/team-chat/${encodeURIComponent(thread)}`, "POST", { text, ...(sys ? { sys: true } : {}) });
export async function sendTeamFile(thread, file, text = "") {
  const form = new FormData();
  form.append("file", file, file.name || "fayl");
  if (text) form.append("text", text);
  const res = await fetch(`${API_BASE}/team-chat/${encodeURIComponent(thread)}/file`, { method: "POST", headers: authHeaders(), body: form });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.message || "Faylni yuborib bo'lmadi");
  return d;
}

// ---- Kassalar (166): naqd sanash ----
export async function fetchCashDay(line) {
  const res = await fetch(`${API_BASE}/kassa/cash-day?line=${encodeURIComponent(line)}`, { headers: authHeaders() });
  if (res.status === 401) { clearToken(); throw new Error("unauthorized"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Kassa hisobini olib bo'lmadi");
  return data;
}
export async function saveCashCount(line, counted, note, confirm = []) {
  const res = await fetch(`${API_BASE}/kassa/count`, { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify({ line, counted, note, confirm }) });
  if (res.status === 401) { clearToken(); throw new Error("unauthorized"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Sanashni saqlab bo'lmadi");
  return data;
}

// ---- 172: Telegram mavzuli guruh («UVIX Ish») ----
async function tgGroupReq(path = "", opts = {}) {
  const res = await fetch(`${API_BASE}/tg-group${path}`, { ...opts, headers: { "Content-Type": "application/json", ...authHeaders() } });
  if (res.status === 401) { clearToken(); throw new Error("unauthorized"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Xato ${res.status}`);
  return data;
}
export const fetchTgGroup = () => tgGroupReq();
export const saveTgGroup = (patch) => tgGroupReq("", { method: "PATCH", body: JSON.stringify(patch) });
export const disconnectTgGroup = () => tgGroupReq("/disconnect", { method: "POST" });
export const testTgGroup = () => tgGroupReq("/test", { method: "POST" });

// ---- 178: Pul → «Bog'lash» → chat oynasi ----
const rangeQ = (r) => (r?.from && r?.to ? `&from=${encodeURIComponent(r.from)}&to=${encodeURIComponent(r.to)}` : "");
export const fetchPayCandidates = (at, amount, span = 2, range = null, dir = "in") => ctReq(`/pay-candidates?at=${encodeURIComponent(at)}&amount=${Math.round(amount || 0)}&span=${span}${rangeQ(range)}${dir === "out" ? "&dir=out" : ""}`).then((d) => d.chats || []);
// 216: bog'lanmagan kirimlarga mos buyurtma takliflari — { "cash:<id>" | kartaId: [{ orderId, why, paymentId? }] }
export async function fetchPaySuggest() {
  const res = await fetch(`${API_BASE}/kassa/suggest`, { headers: authHeaders() });
  if (!res.ok) return {};
  return (await res.json().catch(() => ({}))).suggestions || {};
}
export const fetchChatAround = (chatId, at, range = null) => ctReq(`/around?chatId=${encodeURIComponent(chatId)}&at=${encodeURIComponent(at)}${rangeQ(range)}`).then((d) => d.messages || []);

// 181: mijozlarning Telegram profil rasmi — { avatars: {chatId: url|null}, pending: [chatId] }
export async function fetchChatAvatars(ids) {
  const res = await fetch(`${API_BASE}/chat-avatars`, { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify({ ids }) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.message || d.error || `Xato: ${res.status}`);
  return d;
}

// 183: kassa boti shablonlari — { items: [{ id, emoji, name, kind, category, subcategory, amount, who }], confirmOver, use }
async function kassaTplReq(method = "GET", body) {
  const res = await fetch(`${API_BASE}/kassa/templates`, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...authHeaders() }, body: body ? JSON.stringify(body) : undefined });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.message || d.error || `Xato: ${res.status}`);
  return d;
}
export const fetchCashTemplates = () => kassaTplReq();
export const saveCashTemplates = (cfg) => kassaTplReq("PUT", cfg);

// 184: mijozni Telegram chatiga bog'lash / uzish
async function chatLinkReq(path, body) {
  const res = await fetch(`${API_BASE}/chat-link/${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify(body) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.message || d.error || `Xato: ${res.status}`);
  return d.lead;
}
export const linkChatToCustomer = (body) => chatLinkReq("link", body); // { chatId, leadId } | { chatId, customer, orderId, phone }
export const unlinkChatCustomer = (leadId) => chatLinkReq("unlink", { leadId });

// Kategoriya kalit so'zlari (bot erkin yozuvda kategoriyani shu so'zlardan topadi) — { "Kategoriya|Bo'lim": ["so'z"] }
async function kwReq(method = "GET", body) {
  const res = await fetch(`${API_BASE}/kassa/keywords`, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...authHeaders() }, body: body ? JSON.stringify(body) : undefined });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.message || d.error || `Xato: ${res.status}`);
  return d.keywords || {};
}
export const fetchCatKeywords = () => kwReq();
export const saveCatKeywords = (keywords) => kwReq("PUT", { keywords });
// 201: Naqd hamyon — server kalendari (sanash belgisi, doimiy xarajatlar, va'dalar)
export const fetchKassaCalendar = (line, ym) => apiReq(`/kassa/calendar?line=${encodeURIComponent(line)}&ym=${encodeURIComponent(ym)}`);

// ---- RIP Arxiv: RIP hisobot Excel'dan ishlar, bog'lash, Qayta RIP / Brak ----
export const fetchRipByOrder = () => apiReq("/rip/by-order");
export const fetchRipJobs = () => apiReq("/rip/jobs");
export const checkRipRows = (rows) => apiReq("/rip/import/check", "POST", { rows }).then((d) => d.rows || []);
export const startRipImport = (body) => apiReq("/rip/import/start", "POST", body);
export const addRipRows = (importId, rows) => apiReq(`/rip/import/${importId}/rows`, "POST", { rows });
export const finishRipImport = (importId) => apiReq(`/rip/import/${importId}/finish`, "POST", {});
export const markRipJob = (id, patch) => apiReq(`/rip/jobs/${id}/mark`, "PUT", patch).then((d) => d.job);
export const linkRipJob = (id, body) => apiReq(`/rip/jobs/${id}/link`, "PUT", body).then((d) => d.job);
// Server birdan 300 tagacha oladi — ko'pi bo'lib yuboriladi
export async function saveRipMany(ids, body) {
  const out = [];
  for (let i = 0; i < ids.length; i += 300) out.push(...((await apiReq("/rip/jobs-many", "PUT", { ids: ids.slice(i, i + 300), ...body })).jobs || []));
  return out;
}
export const setRipChala = (orderId, chala) => apiReq(`/rip/chala/${encodeURIComponent(orderId)}`, "PUT", { chala });
export const unlinkRipJob = (id) => apiReq(`/rip/jobs/${id}/link`, "DELETE").then((d) => d.job);
// Buyurtmalar «Mijoz bo'yicha»: mijozga bog'langan, hali buyurtma bo'lmagan fayl va pullar
export const fetchCollect = () => apiReq("/collect");
export const holdIncome = (src, id, chat) => apiReq("/collect/hold", "PUT", { src, id, chat });
export const saveOrderMoney = (id, body) => apiReq(`/orders/${encodeURIComponent(id)}/money`, "PUT", body);
export const orderFromCollected = (body) => thenAsk(apiReq("/collect/order", "POST", body), (r) => [r.order?.id]);
// Ishlarni vaqtida yopish (close-ask.js): ro'yxat, saqlash, qaytarish, CRM bosqichi = buyurtma holati
export const closeReq = (path, body) => (path ? apiReq(`/close/${path}`, "POST", body) : apiReq("/close"));
// «Karta rasxodlari» (Payme Excel) — alohida bo'lim
export const fetchPaymeAccess = () => apiReq("/payme/access");
export const fetchPayme = () => apiReq("/payme");
export const paymeReq = (path, method, body) => apiReq(`/payme/${path}`, method, body);
