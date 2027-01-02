// server.js — UVIX moliyaviy tizimi uchun REST API server (autentifikatsiya bilan)
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const paidRule = require("./paid");
const express = require("express");
const compression = require("compression");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const excelPro = require("./excel-pro");
const telegramUserbot = require("./telegram-userbot");
const telegramLogin = require("./telegram-login");
const { TG_API } = require("./telegram-bot");
const multer = require("multer");
const db = require("./db");
const { registerTaskRoutes, mergeLeadTaskState } = require("./tasks");
const { guardLeadWorkStages } = require("./production");
const { mergeOrderState } = require("./production");
const { createLoginGuard, normName } = require("./login-guard");
const { validateKvValue } = require("./kv-validate");

// ==================== Rasm (foto hisobot) saqlash ====================
// Rasmlar bazaning o'zi bilan bir joyda (doimiy diskda) saqlanadi — Railway'da
// bu /data papkasi, DB_PATH orqali aniqlanadi, shuning uchun qayta ishga
// tushirilganda ham rasmlar yo'qolmaydi.
const UPLOADS_DIR = path.join(path.dirname(db.DB_PATH), "uploads");
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
telegramUserbot.setMediaDir(UPLOADS_DIR);
// Ikkinchi Telegram akkaunt — UVONYX yo'nalishi. Uning chatlari «on:<id>» ko'rinishida saqlanadi
// (xabarlar, lidlar, kontaktlar, chat sozlamalari) — birinchi akkaunt chatlari bilan aralashmaydi.
const ONYX = "on:";
const tgOnyx = telegramUserbot.createUserbot();
tgOnyx.setMediaDir(UPLOADS_DIR);
const telegramLoginOnyx = require("./telegram-login").createLogin();
const chatLineOf = (chatId) => (String(chatId || "").startsWith(ONYX) ? "UVONYX" : "UVIXPRINT");
const tgFor = (chatId) => (String(chatId || "").startsWith(ONYX) ? { bot: tgOnyx, id: String(chatId).slice(ONYX.length) } : { bot: telegramUserbot, id: chatId });
const tgByLine = (line) => (line === "UVONYX" ? tgOnyx : telegramUserbot);
// Xodim faqat o'z yo'nalishi chatlari bilan ishlaydi (rahbar va «Umumiy» — hammasi)
const chatAllowed = (req, chatId) => { if (req.can && !req.can("chats.view")) return false; const sc = req.scopeFor ? req.scopeFor("chats") : req.lineScope; return !sc || chatLineOf(chatId) === sc; };

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOADS_DIR),
    filename: (req, file, cb) => {
      const id = crypto.randomBytes(12).toString("hex");
      const ext = (path.extname(file.originalname) || ".jpg").toLowerCase().replace(/[^a-z0-9.]/g, "") || ".jpg";
      cb(null, `${id}${ext}`);
    },
  }),
  limits: { fileSize: 8 * 1024 * 1024, files: 10 }, // 8MB/rasm, bir so'rovda max 10 ta
  fileFilter: (req, file, cb) => {
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)) return cb(new Error("Faqat rasm fayllari (jpg, png, webp) qabul qilinadi"));
    cb(null, true);
  },
});

const PORT = process.env.PORT || 4000;
const app = express();
// Javoblarni siqib yuborish (JSON va JS fayllar 3–5 barobar kichrayadi — telefonda sezilarli tezlik)
app.use(compression({ threshold: 1024 }));

// CORS — standart holatda o'chiq (frontend shu serverning o'zidan beriladi).
// Frontend boshqa domenda bo'lsa: CORS_ORIGIN="https://a.uz,https://b.uz"
const CORS_ORIGINS = (process.env.CORS_ORIGIN || "").split(",").map((s) => s.trim()).filter(Boolean);
if (CORS_ORIGINS.length) app.use(cors({ origin: CORS_ORIGINS }));

app.set("trust proxy", 1); // Railway/Nginx ortida haqiqiy IP'ni olish uchun (rate limit to'g'ri ishlashi uchun)
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  // 188: Telegram mini-ilova sahifasi — Telegram Web ichida (iframe) ham ochiladi
  if (req.path.startsWith("/tg/")) res.setHeader("Content-Security-Policy", "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org");
  else res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  next();
});
app.use(express.json({ limit: "5mb", verify: (req, _res, buf) => { if (req.originalUrl.startsWith("/api/business-bot/instagram")) req.rawBody = buf; } }));

// ---- JWT sekret kaliti — birinchi ishga tushirilganda yaratiladi va faylga saqlanadi
// (server qayta ishga tushirilganda ham eski tokenlar amal qilishda davom etishi uchun) ----
// Ustuvorlik: JWT_SECRET env o'zgaruvchisi → doimiy diskdagi fayl (DB bilan bir joyda).
const SECRET_PATH = path.join(path.dirname(db.DB_PATH), "uvix.secret");
let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) try {
  JWT_SECRET = fs.readFileSync(SECRET_PATH, "utf8").trim();
  if (!JWT_SECRET) throw new Error("empty");
} catch {
  JWT_SECRET = crypto.randomBytes(48).toString("hex");
  fs.writeFileSync(SECRET_PATH, JWT_SECRET, { mode: 0o600 });
}
const TOKEN_TTL = "12h";
const SERVER_STARTED_AT = new Date().toISOString();
function issueToken(employee) {
  // jti — seans raqami: «Ochiq qurilmalar» ro'yxati va masofadan chiqarish uchun
  const token = jwt.sign({ sub: employee.id, role: employee.role, name: employee.name, jti: crypto.randomBytes(9).toString("hex") }, JWT_SECRET, { expiresIn: TOKEN_TTL });
  // mustChangePin — vaqtinchalik PIN bilan kirildi: ilova avval yangi PIN so'raydi
  return { token, employee: { id: employee.id, name: employee.name, role: employee.role, line: employee.line || null }, ...(employee.mustChangePin ? { mustChangePin: true } : {}) };
}
let passkeyApi = null; // pastda, requireAuth'dan keyin ulanadi
let sessionsApi = null; // ochiq seanslar (qurilmalar) — pastda ulanadi

app.get("/api/health", (req, res) => {
  // "persistent: false" — Railway'da Volume yo'q: deploy'da ma'lumotlar o'chadi
  res.json({ ok: true, time: new Date().toISOString(), storage: { persistent: db.STORAGE.persistent, problem: db.STORAGE.problem } });
});

// ==================== Ma'lumotlar bazasi bilan ishlash (kv_store) ====================
const getStmt = db.prepare("SELECT key, value FROM kv_store WHERE key = ?");
const upsertStmt = db.prepare(`
  INSERT INTO kv_store (key, value, updated_at, rev) VALUES (?, ?, datetime('now'), 1)
  ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now'), rev = kv_store.rev + 1
`);
const revStmt = db.prepare("SELECT rev FROM kv_store WHERE key = ?");
const revOf = (key) => revStmt.get(key)?.rev || 0;
const deleteStmt = db.prepare("DELETE FROM kv_store WHERE key = ?");
const settingsLog = require("./settings-log").createSettingsLog({ getStmt, upsertStmt });
// Chat xabarlari — alohida jadval (chat-store.js); eski KV yozuvi o'zi ko'chiriladi
const chatStore = require("./chat-store").createChatStore({ db, upsertStmt });
const listStmt = db.prepare("SELECT key FROM kv_store WHERE key LIKE ?");

function readEmployees() {
  const row = getStmt.get("uvix:employees");
  if (!row) return [];
  try {
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function writeEmployees(list) {
  upsertStmt.run("uvix:employees", JSON.stringify(list));
}
function isHashed(pin) {
  return typeof pin === "string" && pin.startsWith("$2");
}
// PIN'larni "sekin", vaqt-hujumidan himoyalangan usulda solishtiradi
function pinMatches(inputPin, storedPin) {
  if (isHashed(storedPin)) {
    try { return bcrypt.compareSync(String(inputPin), storedPin); } catch { return false; }
  }
  // Eski (hali hash qilinmagan) yozuvlar bilan orqaga moslik
  if (typeof storedPin !== "string" || typeof inputPin !== "string") return false;
  if (storedPin.length !== inputPin.length) return false;
  return crypto.timingSafeEqual(Buffer.from(storedPin), Buffer.from(inputPin));
}

// Standart admin avtomatik YARATILMAYDI — bo'sh tizimda birinchi administrator Kirish ekranida
// /api/auth/bootstrap orqali o'z ismi va PIN'i bilan yaratiladi (ochiq "0000" hech qachon bo'lmaydi).

// ==================== Login urinishlarini cheklash (brute-force himoyasi) ====================
const loginAttempts = new Map(); // ip -> { count, resetAt }
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 10 * 60 * 1000; // 10 daqiqa
function clearRateLimit(key) {
  loginAttempts.delete(key);
}
function checkRateLimit(ip) {
  const now = Date.now();
  const rec = loginAttempts.get(ip);
  if (!rec || now > rec.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  rec.count += 1;
  return rec.count <= MAX_ATTEMPTS;
}

// ==================== Auth endpointlari (ochiq — token talab qilinmaydi) ====================

// Faqat ism/rolni qaytaradi (PIN hech qachon qaytarilmaydi) — Kirish ekranida ro'yxat uchun
app.get("/api/auth/employees", (req, res) => {
  const list = readEmployees();
  const withPasskey = passkeyApi ? passkeyApi.employeeIdsWithPasskey() : new Set();
  res.json({ employees: list.map((e) => ({ id: e.id, name: e.name, role: e.role, hasPasskey: withPasskey.has(e.id) })) });
});

// Birinchi administratorni yaratish — FAQAT hali birorta xodim bo'lmaganda ishlaydi
app.post("/api/auth/bootstrap", (req, res) => {
  const existing = readEmployees();
  if (existing.length > 0) {
    return res.status(409).json({ error: "already_initialized" });
  }
  const { name, pin } = req.body || {};
  if (!name || typeof name !== "string" || !name.trim()) {
    return res.status(400).json({ error: "name_required" });
  }
  if (!/^\d{4,6}$/.test(String(pin || ""))) {
    return res.status(400).json({ error: "invalid_pin" });
  }
  const employee = {
    id: "admin_" + crypto.randomBytes(6).toString("hex"),
    name: name.trim(),
    role: "admin",
    pin: bcrypt.hashSync(String(pin), 10),
  };
  writeEmployees([employee]);
  res.json(issueToken(employee));
});

// Admin PIN'ini tiklash endi faqat server konsolidan: `node reset-admin-pin.js`
// (avval bu ochiq API edi — internetdagi har kim admin PIN'ini 0000 ga qaytara olardi).

// ==================== PIN tiklash ====================
// Email orqali tiklash olib tashlandi (2026-10). Endi: Telegram kodi yoki admin bergan vaqtinchalik PIN —
// pin-recovery.js (staffBot ulangandan keyin, pastda ro'yxatdan o'tadi).

// Kirish — PIN tekshiriladi, muvaffaqiyatli bo'lsa token beriladi.
// Cheklov HAQIQIY xodim bo'yicha (login-guard.js): ism qanday yozilganidan qat'i nazar bitta hisob.
const loginGuard = createLoginGuard({
  onDailyLock: (empId) => {
    const e = readEmployees().find((x) => x.id === empId);
    notify("system", `🚨 <b>PIN taxmin qilishga urinish</b>\nXodim: ${escHtml(e?.name || empId)}\n24 soatda 100 ta noto'g'ri PIN — akkaunt 24 soatga PIN bilan kirishdan qulflandi.\nFace ID va QR orqali kirish ishlayveradi.`).catch(() => {});
  },
});
app.post("/api/auth/login", (req, res) => {
  const { employeeId, name, pin } = req.body || {};
  if ((!employeeId && !name) || !pin) {
    return res.status(400).json({ error: "missing_fields" });
  }
  const employees = readEmployees();
  const employee = employeeId
    ? employees.find((e) => e.id === String(employeeId))
    : employees.find((e) => normName(e.name) === normName(name));
  const ip = req.ip || "unknown";
  const gate = loginGuard.check(ip, employee?.id);
  if (!gate.ok) {
    res.setHeader("Retry-After", String(gate.retryAfter));
    return res.status(429).json({ error: "too_many_attempts", message: gate.daily ? "Juda ko'p noto'g'ri urinish — PIN bilan kirish 24 soatga yopildi. Administratorga murojaat qiling." : "Juda ko'p urinish. 10 daqiqadan so'ng qayta urinib ko'ring." });
  }
  if (!employee || !pinMatches(String(pin), employee.pin)) {
    loginGuard.fail(ip, employee?.id);
    return res.status(401).json({ error: "invalid_credentials", message: "Foydalanuvchi yoki PIN noto'g'ri" });
  }
  if (employee.mustChangePin && employee.tempPinExp && Date.now() > new Date(employee.tempPinExp).getTime()) {
    return res.status(401).json({ error: "temp_pin_expired", message: "Vaqtinchalik PIN muddati tugagan — administratordan yangisini so'rang" });
  }
  // Agar hali hash qilinmagan (eski) PIN bo'lsa — shu yerda avtomatik hash'ga o'giramiz
  if (!isHashed(employee.pin)) {
    employee.pin = bcrypt.hashSync(String(pin), 10);
    writeEmployees(employees);
  }
  loginGuard.success(ip, employee.id);
  res.json(issueToken(employee));
});

// ==================== Middleware — bundan pastdagi HAMMA yo'l token talab qiladi ====================
function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "no_token" });
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: "invalid_token" });
  }
  // Rolni tokendan emas, bazadagi JORIY holatdan olamiz: xodim o'chirilsa yoki
  // admin huquqi olib tashlansa — bu darhol kuchga kiradi (12 soat kutmasdan).
  const employee = readEmployees().find((e) => e.id === payload.sub);
  if (!employee) return res.status(401).json({ error: "invalid_token" });
  // «Ochiq qurilmalar»dan chiqarilgan (yoki «Chiqish» bosilgan) seans — darhol yaroqsiz
  if (sessionsApi && !sessionsApi.check(payload, req)) return res.status(401).json({ error: "session_revoked" });
  req.auth = payload;
  req.user = { sub: employee.id, id: employee.id, name: employee.name, role: employee.role, line: employee.line };
  // Rollar va huquqlar: andoza → rahbar sozlamasi → xodimga istisno
  req.perms = permsApi.resolve(employee, readRolesCfg());
  req.user.perms = req.perms;
  req.can = (k, need) => permsApi.can(req.perms, k, need);
  const baseLine = linesApi.scopeOf(req.user, employee);
  // «Hammasi» — ikkala yo'nalish (buyurtma, rasxod, o'tkazmalar); lidlar va mijozlar — o'z huquqi bo'yicha
  const lineFor = (k) => (baseLine && req.perms[k] === "all" ? null : baseLine);
  req.scopeFor = (key) => (key === "chats" ? lineFor("chats.view") : key === "uvix:leads" ? lineFor("crm.view") : key === "uvix:customers" ? lineFor("customers.view") : key === "uvix:transfers" ? lineFor("kassa.view") : lineFor("orders.view"));
  req.lineScope = lineFor("orders.view");
  req.baseLine = baseLine; // xodimning asosiy yo'nalishi (rahbar/umumiy — null)
  // «Rol bo'lib ko'rish»: faqat ko'rish — hech narsa yozilmaydi
  if (payload.ro) {
    req.viewAs = { by: payload.va || null };
    const p = (req.originalUrl || "").split("?")[0];
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && !VIEW_AS_WRITE_OK.has(p)) return res.status(403).json({ error: "view_only", message: "Ko'rish rejimi — o'zgartirish yozilmaydi" });
  }
  next();
}
const VIEW_AS_WRITE_OK = new Set(["/api/auth/logout", "/api/client-errors", "/api/errors/report"]);
// Huquq bo'yicha ruxsat (rahbar — hamma narsa)
function requirePerm(key, need) {
  return (req, res, next) => (req.can && req.can(key, need) ? next() : res.status(403).json({ error: "forbidden", message: "Bu amal uchun ruxsat yo'q — rahbar «Rollar va huquqlar»da beradi" }));
}
function readRolesCfg() { try { return JSON.parse(getStmt.get("uvix:roles")?.value || "{}") || {}; } catch { return {}; } }
// Dizayner va Pechatchi — faqat o'z vazifalarini ko'radigan "ishchi" rollar (pul ma'lumotlarisiz)
const WORKER_ROLES = new Set(["designer", "printer", "installer"]);
const isWorker = (user) => WORKER_ROLES.has(user?.role);
const linesApi = require("./lines");
const permsApi = require("./permissions");
let jobsApi = null; // «Vazifalar» (pastda ro'yxatdan o'tadi) — bajarilgan ish statistikasi uchun
// Ishchi rollar o'qishi/yozishi mumkin bo'lgan KV kalitlari (qolgani — 403)
const WORKER_READ_KEYS = new Set(["uvix:employees", "uvix:appearance", "uvix:settings"]);
const WORKER_WRITE_KEYS = new Set(["uvix:employees"]); // faqat o'z PIN'ini o'zgartirish uchun
function requireStaff(req, res, next) {
  if (isWorker(req.user)) return res.status(403).json({ error: "forbidden", message: "Bu bo'lim sizning rolingiz uchun yopiq" });
  next();
}
function requireAdmin(req, res, next) {
  if (req.user?.role !== "admin") return res.status(403).json({ error: "forbidden", message: "Faqat administrator uchun" });
  next();
}
app.use("/api/kv", requireAuth);

// ==================== Rollar va huquqlar ====================
app.get("/api/me/perms", requireAuth, (req, res) => res.json({ perms: req.perms, viewAs: req.viewAs ? { ...req.viewAs, name: req.user.name, role: req.user.role } : null }));
app.get("/api/roles", requireAuth, requireAdmin, (req, res) => {
  const emps = readEmployees();
  const counts = Object.fromEntries(permsApi.ROLES.map((r) => [r, emps.filter((e) => e.role === r && !e.deletedAt).length]));
  res.json({ roles: readRolesCfg(), counts });
});
app.put("/api/roles", requireAuth, requireAdmin, (req, res) => {
  const role = String(req.body?.role || "");
  if (!permsApi.ROLES.includes(role) || role === "admin") return res.status(400).json({ error: "bad_role", message: "Rahbar rolini o'zgartirib bo'lmaydi" });
  const all = readRolesCfg();
  const prev = all[role] || {};
  // Faqat andozadan farqlar saqlanadi
  const clean = permsApi.cleanMap(req.body?.perms);
  const diff = Object.fromEntries(Object.entries(clean).filter(([k, v]) => permsApi.BY_KEY.get(k).def[role] !== v && !(permsApi.isWorkerRole(role) && !permsApi.BY_KEY.get(k).workers)));
  if (Object.keys(diff).length) all[role] = diff; else delete all[role];
  upsertStmt.run("uvix:roles", JSON.stringify(all));
  try { settingsLog.rolesChanged(req.user.name, role, prev, diff); } catch { /* ixtiyoriy */ }
  res.json({ roles: all });
});
// «Rol bo'lib ko'rish» — rahbar xodim (yoki rol) ko'zi bilan ko'radi; 1 soat, faqat ko'rish (yozish taqiqlangan)
app.post("/api/auth/view-as", requireAuth, requireAdmin, (req, res) => {
  if (req.viewAs) return res.status(400).json({ error: "already" });
  const emps = readEmployees();
  const t = req.body?.employeeId ? emps.find((e) => e.id === req.body.employeeId) : emps.find((e) => e.role === req.body?.role && !e.deletedAt);
  if (!t) return res.status(404).json({ error: "not_found", message: "Bu rolda xodim yo'q — avval xodim qo'shing" });
  if (t.role === "admin") return res.status(400).json({ error: "bad_target", message: "Rahbar sifatida ko'rish shart emas" });
  const token = jwt.sign({ sub: t.id, role: t.role, name: t.name, ro: 1, va: req.user.id }, JWT_SECRET, { expiresIn: "1h" });
  res.json({ token, employee: { id: t.id, name: t.name, role: t.role, line: t.line || null } });
});
// Seanslar: /api/auth/me (F5 dan keyin tiklash), /api/auth/unlock (qulf ekrani), /api/me/sessions (qurilmalar)
sessionsApi = require("./sessions")(app, { getStmt, upsertStmt, readEmployees, requireAuth, pinMatches, checkRateLimit, clearRateLimit });

// ==================== Face ID / barmoq izi (passkey) ====================
passkeyApi = require("./passkeys")(app, {
  secret: JWT_SECRET,
  getStmt, upsertStmt, readEmployees, requireAuth, issueToken,
  rateLimit: (key) => checkRateLimit(`passkey:${key}`),
});
// Kompyuterga telefon (QR + Face ID) orqali kirish
require("./qr-login").registerQrLogin(app, {
  requireAuth, readEmployees, issueToken, pinMatches, passkeyApi,
  onLogin: (emp, device) => {
    try {
      const list = JSON.parse(getStmt.get("uvix:audit")?.value || "[]");
      list.unshift({ id: crypto.randomBytes(6).toString("hex"), who: emp.name, what: `Kompyuterga telefon orqali kirdi (${device})`, when: new Date().toISOString() });
      upsertStmt.run("uvix:audit", JSON.stringify(list.slice(0, 500)));
    } catch { /* jurnal ixtiyoriy */ }
  },
});

// ==================== Davomat (keldi-ketdi) ====================
// Davomat selfilari — bazaning yonida (Railway'da doimiy diskda): attendance-photos/YYYY-MM/<xodim>_<sana>_in.jpg
const ATT_PHOTO_DIR = path.join(path.dirname(db.DB_PATH), "attendance-photos");
const attPhotoStore = {
  save(empId, date, base64) {
    const buf = Buffer.from(base64, "base64");
    if (buf[0] !== 0xff || buf[1] !== 0xd8) return { error: "Selfi JPEG emas" };
    const dir = path.join(ATT_PHOTO_DIR, date.slice(0, 7));
    fs.mkdirSync(dir, { recursive: true });
    const file = `${empId}_${date}_in.jpg`;
    fs.writeFileSync(path.join(dir, file), buf);
    return { id: `${date.slice(0, 7)}/${file}` };
  },
  send(res, id) {
    const fp = path.join(ATT_PHOTO_DIR, id);
    if (!fp.startsWith(ATT_PHOTO_DIR) || !fs.existsSync(fp)) return res.status(404).json({ error: "not_found", message: "Rasm o'chirilgan (saqlash muddati tugagan)" });
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.sendFile(fp);
  },
  cleanup(cutoff) {
    if (!fs.existsSync(ATT_PHOTO_DIR)) return 0;
    let removed = 0;
    for (const month of fs.readdirSync(ATT_PHOTO_DIR)) {
      const dir = path.join(ATT_PHOTO_DIR, month);
      if (!/^\d{4}-\d{2}$/.test(month) || !fs.statSync(dir).isDirectory()) continue;
      for (const f of fs.readdirSync(dir)) {
        const d = (f.match(/_(\d{4}-\d{2}-\d{2})_/) || [])[1];
        if (d && d < cutoff) { fs.unlinkSync(path.join(dir, f)); removed++; }
      }
      if (!fs.readdirSync(dir).length) fs.rmdirSync(dir);
    }
    return removed;
  },
};
const staffBot = require("./telegram-bot")(app, { getStmt, upsertStmt, readEmployees, requireAuth, requireAdmin,
  onStuck: (n) => notifications.emit("system", { title: "Telegram bilan aloqa yo'q", body: `${n} ta xabar navbatda — aloqa tiklansa o'zi yuboriladi.`, view: "settings" }) });
// 188: Telegram mini-ilova (naqd kalendar) — Telegram imzosi bilan kirish (parolsiz). Faqat Telegram'i ulangan rahbar / katta menejer.
app.post("/api/tg-webapp/auth", (req, res) => {
  const ip = req.ip || "x";
  if (!checkRateLimit(`tgwa:${ip}`)) return res.status(429).json({ error: "too_many", message: "Ko'p urinish — birozdan keyin" });
  const v = staffBot.verifyWebApp(String(req.body?.initData || ""));
  if (!v) return res.status(401).json({ error: "bad_init", message: "Telegram tasdig'i yaroqsiz — mini-ilovani bot orqali qayta oching" });
  const empId = staffBot.empOfChat(v.userId);
  const emp = empId && readEmployees().find((e) => e.id === empId && e.active !== false && !e.deletedAt);
  if (!emp) return res.status(403).json({ error: "not_linked", message: "Bu Telegram UVIX xodimiga ulanmagan. Ilovada: Sozlamalar → Bildirishnomalar → «Telegram'ni ulash»" });
  if (!(emp.role === "admin" || emp.role === "manager")) return res.status(403).json({ error: "forbidden", message: "Naqd kalendar faqat rahbar va katta menejer uchun" });
  res.json(issueToken(emp));
});
require("./pin-recovery").registerPinRecovery(app, { getStmt, upsertStmt, deleteStmt, readEmployees, writeEmployees, requireAuth, requireAdmin: requirePerm("staff.manage"), staffBot, settingsLog });
// Sozlamalar → «Tizim holati»: nima sozlangan, nima e'tibor talab qiladi (faqat admin)
app.get("/api/system-status", requireAuth, requireAdmin, async (req, res) => {
  const st = (() => { try { return JSON.parse(getStmt.get("uvix:settings")?.value || "{}"); } catch { return {}; } })();
  const att = (() => { try { return JSON.parse(getStmt.get("uvix:attConfig")?.value || "{}"); } catch { return {}; } })();
  const lastBackup = (() => { const v = getStmt.get("uvix:lastBackupDate")?.value; try { return JSON.parse(v || "null"); } catch { return v || null; } })();
  const staffTg = (() => { try { return JSON.parse(getStmt.get("uvix:staffTg")?.value || "{}"); } catch { return {}; } })();
  const help = (() => { try { return JSON.parse(getStmt.get("uvix:pinHelp")?.value || "{}"); } catch { return {}; } })();
  const emps = readEmployees();
  // Kurs hali olinmagan bo'lsa cbu.uz javobini ko'pi bilan 1,5 soniya kutamiz — sahifa 6 soniya qotib qolmasin
  let fxInfo = null; try { fxInfo = await Promise.race([fx.current(), new Promise((r) => { const t = setTimeout(() => r(null), 1500); t.unref?.(); })]); } catch { /* ixtiyoriy */ }
  res.json({
    telegram: { bot: !!st.telegramBotToken, adminLinked: adminIds().some((id) => !!staffTg[id]), problem: staffBot.health().problem || "" },
    backup: { time: st.backupTime || "21:00", lastDate: lastBackup, configured: !!st.telegramBotToken },
    attendance: { enabled: att.enabled !== false, officeSet: !!att.office },
    staffTg: { missing: emps.filter((e) => !staffTg[e.id]).map((e) => e.name), total: emps.length },
    pinHelp: emps.filter((e) => help[e.id]).map((e) => e.name),
    fx: fxInfo,
    storage: { persistent: db.STORAGE.persistent },
    errors: (() => { try { const l = JSON.parse(getStmt.get("uvix:errors")?.value || "[]"); const day = Date.now() - 86400000; const recent = l.filter((e) => e.lastAt > day); return { count: recent.reduce((s, e) => s + e.count, 0), last: recent[0]?.message || "" }; } catch { return { count: 0, last: "" }; } })(),
    startedAt: SERVER_STARTED_AT,
  });
});
app.get("/api/settings-log", requireAuth, requireAdmin, (req, res) => res.json({ log: settingsLog.read().slice(0, Math.min(1000, Number(req.query.limit) || 300)) }));
// ==================== Telegram xabarlari: qaysi biri qayerga ====================
// group — xodimlar guruhi (Sozlamalardagi chat ID), admin — adminning shaxsiy Telegrami (UVIX botiga ulangan),
// both — ikkalasiga, off — yuborilmaydi. Shaxsiy Telegram ulanmagan bo'lsa, "admin" xabari guruhga ketadi (yo'qolmasin).
// ==================== Bildirishnomalar markazi + Web Push ====================
let webpushLib = null;
try { webpushLib = require("web-push"); } catch { console.warn("web-push o'rnatilmagan — push bildirishnomalar o'chiq"); }
const notifications = require("./notifications")(app, { getStmt, upsertStmt, readEmployees, requireAuth, webpush: webpushLib });
// Ilova va server xatolari: yig'iladi, adminga Telegram (bir xil xato — bitta xabar), «So'nggi xatolar» (A3)
require("./storage-stats")(app, { requireAuth, requireAdmin, dbPath: db.DB_PATH, uploadsDir: UPLOADS_DIR, attDir: ATT_PHOTO_DIR, getStmt });
const errorReports = require("./error-reports")(app, {
  getStmt, upsertStmt, requireAuth, requireAdmin,
  userOf: (req) => {
    const h = req.headers.authorization || "";
    if (!h.startsWith("Bearer ")) return null;
    try { const p = jwt.verify(h.slice(7), JWT_SECRET); return readEmployees().find((e) => e.id === p.sub) || null; } catch { return null; }
  },
  notify: (text) => notify("system", text),
});
// Pul ma'lumotlari himoyasi: operator qoidalari, tasdiqlash so'rovlari, server jurnali (A1)
const moneyGuard = require("./money-guard")(app, {
  rolesCfg: readRolesCfg, getStmt, upsertStmt, readEmployees, requireAuth, requireAdmin, requireStaff,
  sendToEmployee: (id, text) => staffBot.sendToEmployee(id, text),
  emit: (cat, item) => notifications.emit(cat, item),
});

// ==================== Chatlar: mas'ul, izohlar, tayyor javoblar, javobsiz ogohlantirish ====================
const chatTools = require("./chat-tools")(app, {
  getStmt, upsertStmt, readEmployees, requireAuth, requireAdmin: requirePerm("chats.templates"), requireStaff, chatStore,
  notify: ({ chatId, name, mins, to }) => notifications.emit("chats", { title: `Javobsiz: ${name}`, body: `${mins} daqiqadan beri mijozga javob berilmadi`, view: "chats", to: to || null }),
});
setInterval(() => { try { chatTools.slaTick(); } catch (e) { console.error("Javobsiz chat tekshiruvi:", e.message); } }, 60 * 1000);

// ==================== Chatlar: mijozlarning Telegram profil rasmi — avatars.js ====================
const avatars = require("./avatars").createAvatars({
  dir: path.join(path.dirname(db.DB_PATH), "avatars"),
  read: (k, def) => { try { const r = getStmt.get(k); return r ? JSON.parse(r.value) : def; } catch { return def; } },
  write: (k, v) => upsertStmt.run(k, JSON.stringify(v)),
  secret: JWT_SECRET,
  fetchPhoto: async (chatId) => { const t = tgFor(chatId); if (!t.bot.isConnected()) throw new Error("offline"); return t.bot.fetchAvatar(t.id); },
});
require("./avatars").registerAvatars(app, { avatars, requireAuth, requireStaff });

// ==================== Chatlar: avtojavoblar (AI'siz, tayyor matn) — auto-reply.js ====================
const AUTO_DELAY_MS = Math.max(0, Number(process.env.UVIX_AUTO_DELAY_MS) || 4000);
const autoReply = require("./auto-reply").createAutoReply({
  read: (k, def) => { try { const r = getStmt.get(k); return r ? JSON.parse(r.value) : def; } catch { return def; } },
  write: (k, v) => upsertStmt.run(k, JSON.stringify(v)),
  chatTools,
  send: (chatId, text) => { const t = tgFor(chatId); return t.bot.sendMessage(t.id, text); },
  store: (chatId, msg) => storeOutgoing(String(chatId), msg),
  recentOut: (chatId, since) => chatStore.recentOut(chatId, since),
  // Yangi mijozmi: Telegram'dagi oxirgi xabarlar soni (ulanmagan bo'lsa — noma'lum)
  historyCount: async (chatId) => { const t = tgFor(chatId); if (!t.bot.isConnected()) return null; return (await t.bot.getRecentMessages(peerNum(t.id), 3)).length; },
});
const peerNum = (id) => (isNaN(Number(id)) ? id : Number(id));
require("./auto-reply").registerAutoReply(app, {
  requireAuth, requireStaff, requireEdit: requirePerm("chats.templates"), upsertStmt, autoReply, chatAllowed: (req, id) => chatAllowed(req, id),
  sendTest: (line, text) => tgByLine(line).sendMessage("me", text),
});
setInterval(() => { autoReply.tick().catch((e) => console.error("Avtojavob tekshiruvi:", e.message)); }, 60 * 1000);

// ==================== Chat fayllari: tozalash, saqlash muddati, ochilganda yuklash — chat-files.js ====================
const chatFiles = require("./chat-files").createChatFiles({
  db, getStmt, upsertStmt, store: chatStore, uploadsDir: UPLOADS_DIR, dbPath: db.DB_PATH,
  onPolicy: (p) => { telegramUserbot.setMediaPolicy(p); tgOnyx.setMediaPolicy(p); },
  loadMedia: (chatId, tgId) => { const t = tgFor(chatId); return t.bot.loadMedia(peerNum(t.id), tgId); },
  notify: ({ title, body }) => notifications.emit("system", { title, body, view: "settings" }),
});
require("./chat-files").registerChatFiles(app, { requireAuth, requireAdmin, requireStaff, upsertStmt, chatFiles, chatAllowed: (req, id) => chatAllowed(req, id) });
const runChatFilesDaily = () => { try { const r = chatFiles.daily(); if (r.old.count || r.disk.count) console.log(`Chat fayllari: ${r.old.count + r.disk.count} ta eski fayl o'chirildi`); } catch (e) { console.error("Chat fayllari tozalash:", e.message); } };
setTimeout(runChatFilesDaily, 10 * 60 * 1000);
setInterval(runChatFilesDaily, 24 * 60 * 60 * 1000);

// ==================== «💡 Taklif» — rahbarning kamchilik/taklif ro'yxati (feedback.js, 120-eskiz) ====================
require("./feedback").registerFeedback(app, { requireAuth, requireAdmin, feedback: require("./feedback").createFeedback({ getStmt, upsertStmt, uploadsDir: UPLOADS_DIR }) });

// ==================== Chat tarixi: 30 kun, buyurtmali chatlar to'liq, uzilgan akkaunt — chat-history.js ====================
const chatHistory = require("./chat-history").createChatHistory({
  store: chatStore, getStmt, upsertStmt, chatFiles,
  isConnected: (line) => tgByLine(line).isConnected(),
  notify: ({ title, body }) => notifications.emit("system", { title, body, view: "settings" }),
});
require("./chat-history").registerChatHistory(app, { requireAuth, requireAdmin, upsertStmt, getStmt, history: chatHistory });
const runChatHistoryHourly = () => {
  try {
    const r = chatHistory.hourly();
    if (r.pruned) console.log(`Chat tarixi: ${r.pruned} ta eski xabar o'chirildi`);
    for (const l of r.lines) console.log(`Chat tarixi: ${l.line} (uzilgan) — ${l.chats} chat, ${l.count} xabar tozalandi`);
  } catch (e) { console.error("Chat tarixi tozalash:", e.message); }
};
setTimeout(runChatHistoryHourly, 2 * 60 * 1000);
setInterval(runChatHistoryHourly, 60 * 60 * 1000);

// Telegram xabarlari — guruh yo'q: har biri shaxsan, xodim o'zi «Telegram'ni ulash»ni bosgan bo'lsa.
//   admin — faqat admin(lar)ga · staff — admin + operatorlarga · off — yuborilmaydi
// Pul/baza ma'lumotlari (to'lov, rasxod, hisobot, zaxira) faqat adminga — «staff» ruxsat etilmaydi.
const TG_ROUTE_DEFAULTS = {
  orders: "staff", payments: "admin", expenses: "admin", dailyReport: "admin", backup: "admin",
  attendanceDaily: "admin", attendanceAbsent: "admin", attendanceReports: "admin",
  paint: "admin", debts: "admin", system: "admin", monthlyReport: "admin",
};
const TG_STAFF_ALLOWED = new Set(["orders", "paint"]);
const TG_STAFF_ROLES = new Set(["admin", "manager", "operator"]);
function tgRoute(cat) {
  let s = {};
  try { s = JSON.parse(getStmt.get("uvix:settings")?.value || "{}"); } catch {}
  let r = (s.tgRoutes || {})[cat];
  if (r === "group" || r === "both") r = TG_ROUTE_DEFAULTS[cat]; // eski (guruhli) sozlama
  if (r === "staff" && !TG_STAFF_ALLOWED.has(cat)) r = "admin";
  return ["admin", "staff", "off"].includes(r) ? r : TG_ROUTE_DEFAULTS[cat] || "admin";
}
const adminIds = () => readEmployees().filter((x) => x.role === "admin").map((x) => x.id);
// Xodim o'zi o'chirgan turlar: uvix:tgPrefs — { [empId]: { [cat]: false } }
const tgPrefs = () => { try { return JSON.parse(getStmt.get("uvix:tgPrefs")?.value || "{}") || {}; } catch { return {}; } };
const tgAllowed = (empId, cat) => tgPrefs()[empId]?.[cat] !== false;
function tgRecipients(cat) {
  const r = tgRoute(cat);
  if (r === "off") return [];
  const list = r === "staff" ? readEmployees().filter((e) => TG_STAFF_ROLES.has(e.role)).map((e) => e.id) : adminIds();
  return list.filter((id) => tgAllowed(id, cat));
}
// 172: mavzuli guruh («UVIX Ish») ulangan bo'lsa — rahbarga ketadigan turlar guruhga (yig'ma / jim vaqt), shaxsiy chatga emas
const tgGroup = require("./tg-group").createTgGroup({ getStmt, upsertStmt, staffBot, readEmployees, nowTashkent: () => tashkentNow() });
tgGroup.register(app, { requireAuth, requireAdmin });
setInterval(() => { tgGroup.tick().catch((e) => console.error("Guruh navbati:", e.message)); }, 20 * 1000);
async function notify(cat, text) {
  // Ilova ichidagi bildirishnoma (va push) — Telegram yo'nalishidan qat'i nazar
  try { notifications.fromTelegram(cat, text); } catch (e) { console.error("Bildirishnoma xatosi:", e.message); }
  if (tgGroup.takes(cat)) { try { return await tgGroup.post(cat, text); } catch (e) { console.error("Guruhga:", e.message); } }
  let sent = false;
  for (const id of tgRecipients(cat)) if (await staffBot.sendToEmployee(id, text)) sent = true;
  return sent;
}
async function notifyDoc(cat, buffer, filename, caption) {
  if (tgGroup.takes(cat)) { try { if (await tgGroup.postDoc(cat, buffer, filename, caption)) return true; } catch (e) { console.error("Guruhga fayl:", e.message); } if (cat !== "backup") return false; }
  let sent = false;
  for (const id of tgRecipients(cat)) if (await staffBot.sendDocumentToEmployee(id, buffer, filename, caption)) sent = true;
  return sent;
}
const notifyAdmins = (text) => notify("system", text);
// Hisobot va tahlil (foyda/zarar, pul oqimi, menejerlar) + oylik PDF (har oyning 1-kuni Telegram'ga)
const analyticsApi = require("./analytics")(app, {
  getStmt, upsertStmt, requireAuth, requireAdmin: requirePerm("report.view"), requireExport: requirePerm("report.export"),
  makePdf: require("./analytics-pdf"),
  sendMonthlyPdf: (buf, name, caption) => notifyDoc("monthlyReport", buf, name, caption),
});
app.get("/api/telegram-routes", requireAuth, requireAdmin, (req, res) => {
  let st = {};
  try { st = JSON.parse(getStmt.get("uvix:settings")?.value || "{}"); } catch {}
  const routes = Object.fromEntries(Object.keys(TG_ROUTE_DEFAULTS).map((k) => [k, tgRoute(k)]));
  const emps = readEmployees();
  res.json({ routes, defaults: TG_ROUTE_DEFAULTS, staffAllowed: [...TG_STAFF_ALLOWED], botConfigured: !!st.telegramBotToken, adminLinked: adminIds().some((id) => staffBot.isLinked(id)),
    linked: emps.filter((e) => staffBot.isLinked(e.id)).length, total: emps.length,
    missing: emps.filter((e) => !staffBot.isLinked(e.id)).map((e) => e.name),
    onboard: { offer: st.tgOnboardOffer !== false, required: !!st.tgOnboardRequired } });
});
const paintApi = require("./paint")(app, { getStmt, upsertStmt, requireAuth, requireAdmin: requirePerm("paint.edit"), notifyAdmins: (t) => notify("paint", t) });
// Shaxsiy karta kirim-chiqimi (CardXabar bot xabarlaridan) — faqat rahbar
const tgCard = telegramUserbot.createUserbot(); // karta uchun alohida shaxsiy akkaunt (faqat CardXabar o'qiladi)
const telegramLoginCard = require("./telegram-login").createLogin();
// 171: ikkinchi karta akkaunti (sherik / boshqa Telegram)
const tgCard2 = telegramUserbot.createUserbot();
const telegramLoginCard2 = require("./telegram-login").createLogin();
const cardFeed = require("./card-feed")(app, {
  getStmt, upsertStmt, deleteKey: (k) => deleteStmt.run(k), requireAuth, requireAdmin,
  bots: [{ line: "UVIXPRINT", bot: telegramUserbot }, { line: "UVONYX", bot: tgOnyx }],
  cardSlots: [{ id: "CARD", bot: tgCard, login: telegramLoginCard }, { id: "CARD2", bot: tgCard2, login: telegramLoginCard2 }],
  onOut: (it) => cashBotApi.onCardOut(it), // jonli xabar — server to'liq ishga tushgandan keyin keladi
  readCreds: () => { const st = readSettings(); return { apiId: st.telegramUserApiId || "", apiHash: st.telegramUserApiHash || "" }; },
});
// RIP Arxiv: RIP kompyuteridagi «RIP hisobot» Excel'dan PRN ishlar, buyurtma/Telegram bilan qo'lda bog'lash, Qayta RIP va Brak belgilari
const ripArchive = require("./rip-archive").createRipArchive({ db, uploadsDir: UPLOADS_DIR });
require("./rip-archive").registerRipArchive(app, {
  rip: ripArchive,
  requireAuth, requirePerm,
  readOrders: () => { try { const v = JSON.parse(getStmt.get("uvix:orders")?.value || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } },
});
const debtsApi = require("./debts")(app, { getStmt, upsertStmt, requireAuth, requireAdmin: requirePerm("custmsg.config"), notifyAdmins: (t) => notify("debts", t) });
// Mijozga xabarlar (hisob-faktura, to'lov kvitansiyasi, qarz eslatmasi) — sizning Telegram akkauntingiz orqali
const customerMsg = require("./customer-msg")(app, {
  getStmt, upsertStmt, requireAuth, requireAdmin: requirePerm("custmsg.config"),
  sender: {
    isConnected: () => telegramUserbot.isConnected() || tgOnyx.isConnected(),
    sendText: (peer, text) => { const t = tgFor(peer); return t.bot.sendMessage(t.id, text); },
    sendImage: async (peer, base64, caption, ext = "png") => {
      const file = path.join(require("os").tmpdir(), `uvix-invoice-${crypto.randomBytes(6).toString("hex")}.${ext === "jpeg" ? "jpg" : "png"}`);
      fs.writeFileSync(file, Buffer.from(base64, "base64"));
      try { const t = tgFor(peer); return await t.bot.sendPhoto(t.id, file, { caption }); } finally { fs.unlink(file, () => {}); }
    },
  },
});
let geoApi = null; // vazifa joylari va ish vaqtidagi kuzatuv (pastda ro'yxatdan o'tadi)
const attendanceApi = require("./attendance")(app, { getStmt, upsertStmt, readEmployees, requireAuth, requireAdmin, requireView: requirePerm("att.view"), requireManage: requirePerm("att.manage"), sendTelegram: (text, _chatId, kind) => notify(kind === "daily" ? "attendanceDaily" : kind === "absent" ? "attendanceAbsent" : "attendanceReports", text), photoStore: attPhotoStore, notifyEmployee: staffBot.sendToEmployee, bio: passkeyApi, onConfigChanged: (who, prev, next) => { try { settingsLog.attendanceChanged(who, prev, next); } catch { /* ixtiyoriy */ } }, onChecked: (id, type) => { geoApi?.onCheck(id, type).catch?.(() => {}); } });
// «🗓 Kunlik hisobot» — har kuni ertalab guruhning o'z mavzusiga bitta qisqa xabar (daily-brief.js)
const dailyBrief = require("./daily-brief").createDailyBrief({ getStmt, upsertStmt, tgGroup, attendanceReport: (d) => attendanceApi.report(d, d), nowTashkent: () => tashkentNow() });
setInterval(() => { dailyBrief.tick().catch((e) => console.error("Kunlik hisobot:", e.message)); }, 60 * 1000);
app.post("/api/tg-group/brief/test", requireAuth, requireAdmin, async (req, res) => {
  if (!tgGroup.briefCfg().ready) return res.status(400).json({ error: "not_connected", message: "Guruh yoki «Kunlik hisobot» mavzusi hali yo'q" });
  const text = dailyBrief.text();
  res.json({ ok: await tgGroup.sendBrief(text), text });
});
// Xodim o'zi uchun Telegram turlarini tanlaydi (faqat o'ziga keladiganlari)
const TG_CAT_LABELS = { orders: "Yangi buyurtmalar", payments: "To'lovlar", expenses: "Rasxodlar", debts: "Qarzlar", paint: "Bo'yoq ombori", dailyReport: "Kunlik hisobot (Excel)", backup: "Baza zaxirasi", monthlyReport: "Oylik hisobot (PDF)", attendanceDaily: "Kunlik davomat", attendanceAbsent: "«Hali kelmadi»", attendanceReports: "Haftalik/oylik davomat", system: "Tizim ogohlantirishlari", tasks: "Menga berilgan vazifalar" };
app.get("/api/me/tg-prefs", requireAuth, (req, res) => {
  const me = readEmployees().find((e) => e.id === req.user.id);
  const cats = Object.keys(TG_ROUTE_DEFAULTS).filter((c) => { const r = tgRoute(c); return r === "admin" ? me?.role === "admin" : r === "staff" ? TG_STAFF_ROLES.has(me?.role) : false; });
  if (me && (me.role === "designer" || me.role === "printer")) cats.push("tasks");
  const p = tgPrefs()[req.user.id] || {};
  res.json({ linked: staffBot.isLinked(req.user.id), items: cats.map((c) => ({ cat: c, label: TG_CAT_LABELS[c] || c, on: p[c] !== false })) });
});
app.put("/api/me/tg-prefs", requireAuth, (req, res) => {
  const all = tgPrefs();
  const mine = { ...(all[req.user.id] || {}) };
  for (const [k, v] of Object.entries(req.body?.prefs || {})) if (TG_CAT_LABELS[k]) { if (v === false) mine[k] = false; else delete mine[k]; }
  all[req.user.id] = mine;
  upsertStmt.run("uvix:tgPrefs", JSON.stringify(all));
  res.json({ ok: true });
});
// Dizayner/pechatchiga yangi vazifa — shaxsiy Telegram
require("./task-notify").createTaskNotifier({
  getStmt, upsertStmt, readEmployees,
  sendToEmployee: (id, text, extra) => (tgAllowed(id, "tasks") ? staffBot.sendToEmployee(id, text, extra) : Promise.resolve(false)),
  appUrl: () => { try { return JSON.parse(getStmt.get("uvix:attConfig")?.value || "{}").appUrl || ""; } catch { return ""; } },
  interval: process.env.UVIX_TASK_NOTIFY_MS ? Number(process.env.UVIX_TASK_NOTIFY_MS) : 20000,
});

// «Buyurtma yo'li»: to'lovga bog'langan buyurtma — mas'ul menejer va rahbarga 3 xabar (boshlandi, ertaga muddat, kechikyapti)
require("./order-remind").createOrderReminder({
  app, requireAuth, getStmt, upsertStmt, readEmployees, nowTashkent: () => tashkentNow(),
  isLinked: (id) => { try { return !!JSON.parse(getStmt.get("uvix:staffTg")?.value || "{}")[id]?.chatId && tgAllowed(id, "tasks"); } catch { return false; } },
  sendToEmployee: (id, text, extra) => (tgAllowed(id, "tasks") ? staffBot.sendToEmployee(id, text, extra) : Promise.resolve(false)),
  appUrl: () => { try { return JSON.parse(getStmt.get("uvix:attConfig")?.value || "{}").appUrl || ""; } catch { return ""; } },
  interval: process.env.UVIX_ORDER_REMIND_MS ? Number(process.env.UVIX_ORDER_REMIND_MS) : 60000,
});

// ==================== Dizayner / Pechatchi vazifalari ====================
const onOrderReady = (order) => customerMsg.sendReady(order).catch((e) => console.error("Mijozga «tayyor» xabari:", e.message));
// Jamoa «Muhokama» chati (128-eskiz): lid/buyurtma bo'yicha ichki chat, mijoz ko'rmaydi
const teamChat = require("./team-chat").registerTeamChat(app, { db, getStmt, upsertStmt, readEmployees, requireAuth, isWorker, uploadsDir: UPLOADS_DIR, multer, notifyEmployee: (id, text) => staffBot.sendToEmployee(id, text) });
const taskButtonsApi = registerTaskRoutes(app, { getStmt, upsertStmt, readEmployees, requireAuth, isWorker, onOrderReady, onTaskEvent: (thread, text) => { teamChat.system(thread, text); if (tgGroup.takes("tasks")) tgGroup.post("tasks", escHtml(text)).catch(() => {}); } });

// ==================== Vazifalar (o'lchov, montaj, yetkazish) ====================
jobsApi = require("./jobs")(app, {
  getStmt, upsertStmt, readEmployees, requireAuth, isWorker, upload,
  sendToEmployee: (id, text, extra) => (tgAllowed(id, "tasks") ? staffBot.sendToEmployee(id, text, extra) : Promise.resolve(false)),
  appUrl: () => { try { return JSON.parse(getStmt.get("uvix:attConfig")?.value || "{}").appUrl || ""; } catch { return ""; } },
  interval: process.env.UVIX_JOBS_MS ? Number(process.env.UVIX_JOBS_MS) : 20000,
});

// Vazifani Telegram tugmasi bilan belgilash — «Boshladim» / «Tugatdim» (task-buttons.js). Foydalanuvchi requireAuth'dagidek: joriy rol va huquqlar bilan
const botUser = (e) => { const u = { sub: e.id, id: e.id, name: e.name, role: e.role, line: e.line }; u.perms = permsApi.resolve(e, readRolesCfg()); const base = linesApi.scopeOf(u, e); u.lineScope = base && u.perms["orders.view"] === "all" ? null : base; return u; };
const asUser = (src) => ({ get: src.get, set: (id, emp, state) => src.set(id, botUser(emp), state) });
staffBot.onMessage(require("./task-buttons").createTaskButtons({
  bot: staffBot, readEmployees, sources: { t: asUser(taskButtonsApi), j: asUser(jobsApi.buttons) }, hm: () => tashkentNow().hm,
  appUrl: () => { try { return JSON.parse(getStmt.get("uvix:attConfig")?.value || "{}").appUrl || ""; } catch { return ""; } },
}).handle, true); // ovozli ish jurnalidan oldin

// ==================== Kuzatuv (faqat ish vaqtida) va vazifa joylari ====================
geoApi = require("./geo")(app, {
  getStmt, upsertStmt, deleteStmt, readEmployees, requireAuth, isWorker,
  sendToEmployee: (id, text) => staffBot.sendToEmployee(id, text),
  onShift: (id, t) => attendanceApi.onShift(id, t),
  workshop: () => attendanceApi.office(),
  localDate: (t) => attendanceApi.local(t).date,
  interval: process.env.UVIX_GEO_MS ? Number(process.env.UVIX_GEO_MS) : 60000,
});
staffBot.onLocation((empId, loc) => geoApi.onTelegramLocation(empId, loc));

// ==================== Ovozli ish jurnali (faqat rahbar, mavjud bot orqali) ====================
const voiceAi = require("./voice-ai").createAi();
const voiceLog = require("./voice-log")(app, {
  getStmt, upsertStmt, readEmployees, requireAuth, requireAdmin,
  bot: staffBot, ai: voiceAi, buildWorkbook: excelPro.buildWorkbook,
  interval: process.env.UVIX_WORKLOG_MS ? Number(process.env.UVIX_WORKLOG_MS) : 30000,
});
staffBot.onMessage((m) => voiceLog.handle(m));
// Mijozlarga javob boti (Telegram Business + Instagram Direct): token — BUSINESS_BOT_TOKEN (Railway o'zgaruvchisi)
require("./business-bot").registerBusinessBot(app, { getStmt, upsertStmt, requireAuth, requireAdmin, ai: voiceAi, db, chatTools, readEmployees, crmTgAccounts: () => [telegramUserbot.getStatus()?.me?.id, tgOnyx.getStatus?.()?.me?.id] });
// CRM ichidagi mikrofon: gap → to'ldirilgan forma (server hech narsa saqlamaydi)
require("./voice-command")(app, { getStmt, upsertStmt, readEmployees, requireAuth, ai: voiceAi });

// ==================== Smeta → buyurtmalar, holatlar, umumiy to'lov ====================
const fx = require("./fx").createFx({ getStmt, upsertStmt });
const atomic = require("./atomic").createAtomic(db); // pul amallari: yo hammasi, yo hech biri
// Ishlarni vaqtida yopish: o'tgan oy ro'yxati, CRM bosqichi = buyurtma holati, botdan «Mijozga topshirildimi?»
const closeAskApi = require("./close-ask")(app, {
  atomic, getStmt, upsertStmt, requireAuth, requireStaff, readEmployees, ripJobs: () => ripArchive.list(), onOrderReady, nowTashkent: () => tashkentNow(), bot: staffBot,
  canSend: (id) => { try { return !!JSON.parse(getStmt.get("uvix:staffTg")?.value || "{}")[id]?.chatId && tgAllowed(id, "tasks"); } catch { return false; } },
  appUrl: () => { try { return JSON.parse(getStmt.get("uvix:attConfig")?.value || "{}").appUrl || ""; } catch { return ""; } },
  interval: process.env.UVIX_CLOSE_MS ? Number(process.env.UVIX_CLOSE_MS) : 60000,
});
staffBot.onMessage(closeAskApi.handle, true);
const quotesApi = require("./quotes")(app, {
  atomic,
  getStmt, upsertStmt, readEmployees, requireAuth, requireAdmin: requirePerm("sys.sales"), requireStaff, onOrderReady, getFx: fx.current,
  orderInUse: (id) => ripArchive.linkedTo(id) > 0, closeDate: (l, o) => closeAskApi.closeDate(l, o),
  bot: staffBot, emit: (cat, item) => notifications.emit(cat, item),
  onSalesChanged: (who, prev, next) => { try { settingsLog.salesChanged(who, prev, next); } catch { /* ixtiyoriy */ } },
  onOrdersWritten: (oldValue, newValue) => {
    atomic.afterCommit(() => {
      notifyOrdersDiff(oldValue, newValue);
      customerMsg.onOrdersChanged(oldValue, newValue).catch((e) => console.error("Mijozga kvitansiya:", e.message));
    });
  },
});

// ==================== Kassalar (166): kassa boti va kechki naqd sanash ====================
// ==================== 184: mijozni Telegram chatiga bog'lash — chat-link.js ====================
const chatLink = require("./chat-link").createChatLink({
  read: (k, def) => { try { const r = getStmt.get(k); return r ? JSON.parse(r.value) : def; } catch { return def; } },
  write: (k, v) => upsertStmt.run(k, JSON.stringify(v)),
  summaries: () => chatStore.summaries(),
  onLinked: (lead) => cashBotApi.onLeadLinked(lead),
  audit: (who, what) => { try { const a = JSON.parse(getStmt.get("uvix:audit")?.value || "[]"); a.unshift({ id: crypto.randomBytes(6).toString("hex"), who, what, when: new Date().toISOString() }); upsertStmt.run("uvix:audit", JSON.stringify(a.slice(0, 500))); } catch { /* jurnal ixtiyoriy */ } },
  // @username → chat ID (UVIX akkaunti — raqam, ONYX — «on:raqam»)
  resolveUsername: async (u, lines) => {
    for (const [line, bot, pre] of [["UVIXPRINT", telegramUserbot, ""], ["UVONYX", tgOnyx, ONYX]]) {
      if (lines && !lines.includes(line)) continue;
      if (!bot.isConnected()) continue;
      const id = await bot.resolveUsername(u).catch(() => null);
      if (id) return `${pre}${id}`;
    }
    return null;
  },
});
require("./chat-link").registerChatLink(app, { chatLink, requireAuth, requireStaff, chatAllowed });
// Kartaga tushgan bitta kirimni bir nechta buyurtmaga taqsimlash
// Pul hisobi qaysi sanadan (tasdiqlanmagan to'lov qoidasi) — hamma xodimga bir xil, kassani ko'rmasa ham (faqat sana)
app.get("/api/pul-start", requireAuth, (req, res) => res.json({ start: paidRule.startFrom(getStmt) }));
const cardSplitApi = require("./card-split")(app, { atomic, getStmt, upsertStmt, requireAuth, requireAdmin, quotes: quotesApi });
const expenseLink = require("./expense-link")(app, { atomic, getStmt, upsertStmt, requireAuth, requireAdmin, onExpensesWritten: (a, b) => atomic.afterCommit(() => notifyExpensesDiff(a, b)) });
const monthClose = require("./month-close");
const cashBotApi = require("./cash-bot")(app, { atomic, getStmt, upsertStmt, readEmployees, requireAuth, bot: staffBot, quotes: quotesApi, chatLink, webAppUrl: () => process.env.PUBLIC_URL || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : null), onExpensesWritten: (a, b) => atomic.afterCommit(() => notifyExpensesDiff(a, b)),
  // Savollar (cash-ask.js): akkauntlar, rasmlar, buyurtma kvadrati (RIP), ovozli izoh, karta egasi
  expenseBind: expenseLink.bind, chats: () => chatStore.summaries(), avatars: (ids) => avatars.lookup(ids).avatars,
  ripAreas: () => { const m = new Map(); for (const j of ripArchive.list()) if (j.link?.kind === "order" && j.qayta !== true && !j.brak && !j.namuna && j.m2 > 0) m.set(j.link.orderId, (m.get(j.link.orderId) || 0) + j.m2); return m; },
  transcribe: !voiceAi.status().voice ? null : async (f) => { if (f.file_size > 20 * 1024 * 1024) return ""; return String(await voiceAi.transcribe(await staffBot.downloadFile(f.file_id), f.mime_type || "audio/ogg") || "").trim(); },
  chatOfEmp: (id) => { try { return JSON.parse(getStmt.get("uvix:staffTg")?.value || "{}")[id]?.chatId || null; } catch { return null; } },
  cardChat: (slot) => { try { const k = slot === "CARD" ? "uvix:cardTgSession" : slot === "CARD2" ? "uvix:cardTgSession:CARD2" : null; return k ? JSON.parse(getStmt.get(k)?.value || "null")?.user?.id || null : tgByLine(slot).getStatus()?.me?.id || null; } catch { return null; } } });
// «Karta rasxodlari» (Payme Excel) — alohida bo'lim, Pul bilan faqat solishtiriladi
require("./payme")(app, { atomic, getStmt, upsertStmt, requireAuth, requireAdmin, readEmployees });
// Buyurtmalar «Mijoz bo'yicha»: ish nomi, kelishilgan narx va 1 m² print narxini joyida yozish
require("./order-material")(app, { atomic, getStmt, upsertStmt, requireAuth, requireStaff });
require("./order-money")(app, { atomic, getStmt, upsertStmt, requireAuth, requireAdmin, getFx: fx.current });
// Buyurtmalar «Mijoz bo'yicha»: mijozga bog'langan fayl va pullar, ulardan buyurtma ochish
require("./collect")(app, { atomic, getStmt, upsertStmt, requireAuth, requireAdmin, quotes: quotesApi, rip: ripArchive, splitCard: cardSplitApi.split, splitCash: cashBotApi.splitIncome });

// ==================== KV kirish huquqlari ====================
// Sozlamalardagi maxfiy maydonlar — faqat admin ko'radi/o'zgartiradi
const SECRET_SETTING_FIELDS = ["telegramBotToken", "telegramChatId", "gmailUser", "gmailAppPassword", "telegramUserApiHash", "telegramUserSession", "telegramUserApiId", "telegramUserPhone"];
// Oddiy xodim yozishi mumkin bo'lgan kalitlar (qolganlari — faqat admin)
// "uvix:appearance" — kompaniya standarti, faqat admin yozadi (har bir xodimning o'zi — /api/me/appearance)
// Huquq bilan yoziladigan kalitlar va sozlamalar maydonlari
const PERM_WRITE_KEYS = { "uvix:transfers": "kassa.transfer" };
const SETTINGS_FIELDS_BY_PERM = { "sys.sales": ["lineProfiles", "usdRate", "usdRateAuto"], "expense.big": ["bigExpenseLimit"], "categories.manage": ["categoryLines"] };
const USER_WRITABLE_KEYS = new Set(["uvix:orders", "uvix:transactions", "uvix:leads", "uvix:audit", "uvix:customers", "uvix:categories", "uvix:settings", "uvix:employees"]);
// Hech kim KV orqali o'qiy/yoza olmaydigan ichki kalitlar
function isInternalKey(key) {
  return key === "uvix:paySent" || key.startsWith("uvix:bizBot") || key.startsWith("uvix:pinReset:") || key === "uvix:pinHelp" || key === "uvix:passkeys" || key.startsWith("uvix:dash:") || key.startsWith("uvix:ordview:") || key.startsWith("uvix:nav:") || key.startsWith("uvix:tgSession") || key.startsWith("uvix:att") || key === "uvix:staffTg" || key.startsWith("uvix:tgGroup") || key === "uvix:tgLinkTokens" || key.startsWith("uvix:worklog") || key.startsWith("uvix:paint") || key.startsWith("uvix:geo") || key.startsWith("uvix:card") || key === "uvix:incomeHold" || key === "uvix:debtConfig" || key === "uvix:debtSent" || key === "uvix:cashCountSent" || key === "uvix:cashAsk" || key === "uvix:cashAskSent" || key === "uvix:cashTemplates" || key === "uvix:catKeywords" || key === "uvix:cashBotState" || key.startsWith("uvix:custMsg") || key.startsWith("uvix:custRemind") || key.startsWith("uvix:notif") || key === "uvix:pushSubs" || key === "uvix:vapid" || key.startsWith("uvix:bg:") || key.startsWith("uvix:apr:") || key.startsWith("uvix:voicepref:") || key === "uvix:avatars" || key === "uvix:autoReply" || key === "uvix:autoReplyState" || key === "uvix:chatFiles" || key === "uvix:chatFilesLog" || key.startsWith("uvix:telegramMessages") || key === "uvix:chatStoreMeta" || key.startsWith("uvix:chatHistory") || key === "uvix:tgLineDown" || key === "uvix:teamReads" || key === "uvix:feedback" || key === "uvix:approvals" || key === "uvix:orderRequests" || key === "uvix:sessions" || key === "uvix:backupState" || key === "uvix:photoArchive" || key === "uvix:tgOutbox" || key === "uvix:errors" || ["uvix:chatMeta", "uvix:chatNotes", "uvix:quickReplies", "uvix:chatConfig", "uvix:chatSlaSent", "uvix:sales", "uvix:quoteSeq", "uvix:fx", "uvix:settingsLog", "uvix:tgPrefs", "uvix:taskNotified", "uvix:tgOnboard", "uvix:jobs", "uvix:jobsAutoSeen", "uvix:jobsReminded", "uvix:jobsConfig", "uvix:jobsPrefs", "uvix:roles"].includes(key);
}
function sanitizeEmployeesForClient(list, user) {
  // PIN (hatto hash ham) hech qachon brauzerga yuborilmaydi; boshqalarning email'ini faqat admin ko'radi
  const isAdmin = !user || user.role === "admin";
  return list.map(({ pin, ...rest }) => {
    if (!isAdmin && rest.id !== user.id) delete rest.email;
    return rest;
  });
}
function sanitizeSettingsForClient(settings, isAdmin, user) {
  if (isWorker(user) && settings && typeof settings === "object") {
    // Ishchilarga faqat ko'rinishga oid sozlamalar (kurs, summa formatlari va h.k. emas)
    return {};
  }
  if (isAdmin || !settings || typeof settings !== "object") return settings;
  const copy = { ...settings };
  SECRET_SETTING_FIELDS.forEach((f) => delete copy[f]);
  return copy;
}

// ==================== Foto hisobot (buyurtma rasmlari) ====================
// Kim yuklagani — o'chirish huquqi uchun (photo_uploads); eski rasmlarda buyurtmadagi uploadedBy qaraladi
db.exec("CREATE TABLE IF NOT EXISTS photo_uploads (name TEXT PRIMARY KEY, by_id TEXT NOT NULL, at TEXT NOT NULL)");
const photoOwner = {
  set: (name, user) => db.prepare("INSERT OR REPLACE INTO photo_uploads (name, by_id, at) VALUES (?, ?, ?)").run(name, String(user.id), new Date().toISOString()),
  get: (name) => db.prepare("SELECT by_id FROM photo_uploads WHERE name = ?").get(name)?.by_id || null,
};
app.post("/api/photos/upload", requireAuth, requireStaff, (req, res) => {
  upload.array("photos", 10)(req, res, (err) => {
    if (err) return res.status(400).json({ error: "upload_failed", message: err.message });
    const files = req.files || [];
    if (files.length === 0) return res.status(400).json({ error: "no_files" });
    for (const f of files) photoOwner.set(f.filename, req.user);
    const results = files.map((f) => ({
      id: path.parse(f.filename).name,
      filename: f.filename,
      url: `/api/photos/${f.filename}`,
      uploadedBy: req.user?.name || "Noma'lum",
      uploadedAt: new Date().toISOString(),
    }));
    res.json({ ok: true, photos: results });
  });
});

// Rasmni ko'rish — auth headersiz (chunki <img> tegi Authorization header yubora olmaydi).
// Xavfsizlik — fayl nomi 24 xonali tasodifiy hex kod (taxmin qilib bo'lmaydi), shuning uchun
// bu odatiy "unguessable URL" himoyasi bilan yetarli darajada xavfsiz.
app.get("/api/photos/:filename", (req, res) => {
  const filename = req.params.filename.replace(/[^a-zA-Z0-9.]/g, "");
  const filePath = path.join(UPLOADS_DIR, filename);
  if (!filePath.startsWith(UPLOADS_DIR) || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: "not_found" });
  }
  // Faqat rasm/video/ovoz/PDF brauzerda ochiladi. Qolgan hamma narsa (HTML, SVG, exe, zip...) —
  // faqat yuklab olinadi: mijoz yuborgan zararli fayl sahifamiz ichida ishga tushib ketmasligi uchun.
  const ext = path.extname(filename).toLowerCase();
  const INLINE = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".mp4", ".webm", ".mov", ".m4a", ".ogg", ".mp3", ".pdf"]);
  const wantName = typeof req.query.name === "string" ? req.query.name.replace(/[\r\n"\\/]/g, "").slice(0, 150) : "";
  if (!INLINE.has(ext) || req.query.dl) {
    res.setHeader("Content-Type", INLINE.has(ext) ? (ext === ".pdf" ? "application/pdf" : "application/octet-stream") : "application/octet-stream");
    return res.download(filePath, wantName || filename);
  }
  res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox");
  res.sendFile(filePath);
});

app.delete("/api/photos/:filename", requireAuth, requireStaff, (req, res) => {
  const filename = req.params.filename.replace(/[^a-zA-Z0-9.]/g, "");
  const filePath = path.join(UPLOADS_DIR, filename);
  if (!filename || !filePath.startsWith(UPLOADS_DIR) || !fs.existsSync(filePath)) return res.json({ ok: true });
  // RIP Arxiv rasmlari hech qachon o'chirilmaydi (rahbar ham)
  if (db.prepare("SELECT 1 FROM rip_jobs WHERE thumb = ?").get(filename)) return res.status(403).json({ error: "rip_photo", message: "RIP Arxiv rasmini o'chirib bo'lmaydi" });
  let order = null, photo = null;
  try { for (const o of JSON.parse(getStmt.get("uvix:orders")?.value || "[]")) { const p = (o?.photos || []).find((x) => x && (x.filename === filename || x.thumbFilename === filename)); if (p) { order = o; photo = p; break; } } } catch { /* buyurtmasiz */ }
  const owner = photoOwner.get(filename);
  const mine = owner ? owner === String(req.user.id) : !!photo?.uploadedBy && photo.uploadedBy === req.user.name;
  if (req.user.role !== "admin" && !mine) return res.status(403).json({ error: "forbidden", message: "Bu rasmni faqat yuklagan xodim yoki rahbar o'chira oladi" });
  fs.unlinkSync(filePath);
  // Jurnal: buyurtma rasmi (kichik nusxasi alohida yozilmaydi) yoki boshqa odamniki; o'zining hali saqlanmagan rasmi — yozilmaydi
  if (photo ? photo.thumbFilename !== filename : !mine) {
    try {
      const a = JSON.parse(getStmt.get("uvix:audit")?.value || "[]");
      a.unshift({ id: crypto.randomBytes(6).toString("hex"), who: req.user.name, what: `Rasm o'chirildi: ${order ? `${order.orderNumber} · ${order.customer || ""}` : `fayl ${filename}`}`, when: new Date().toISOString() });
      upsertStmt.run("uvix:audit", JSON.stringify(a.slice(0, 500)));
    } catch (e) { console.error("Jurnal:", e.message); }
  }
  res.json({ ok: true });
});

app.get("/api/kv/:key", (req, res) => {
  const key = req.params.key;
  if (isInternalKey(key)) return res.status(403).json({ error: "forbidden" });
  if (isWorker(req.user) && !WORKER_READ_KEYS.has(key)) return res.status(403).json({ error: "forbidden" });
  const row = getStmt.get(key);
  if (!row) return res.status(404).json({ error: "not_found" });
  const rev = revOf(key);
  // ?rev=N — brauzerdagi nusxa hali eskirmagan bo'lsa, ma'lumotni qayta yubormaymiz
  if (req.query.rev != null && Number(req.query.rev) === rev) return res.json({ key, unchanged: true, rev });
  const isAdmin = req.user.role === "admin";
  if (key === "uvix:employees") {
    return res.json({ key, rev, value: JSON.stringify(sanitizeEmployeesForClient(readEmployees(), req.user)) });
  }
  if (key === "uvix:settings") {
    try {
      return res.json({ key, rev, value: JSON.stringify(sanitizeSettingsForClient(JSON.parse(row.value), isAdmin, req.user)) });
    } catch { /* buzilgan JSON — pastda xom holda qaytaramiz */ }
  }
  if (hiddenByPerm(req, key)) return res.json({ key, rev, value: "[]" });
  if (RESTRICTED_KEYS.has(key)) return res.json({ key, rev, value: scopedValue(req, key, row.value) });
  const gsc = req.scopeFor(key);
  if (gsc && linesApi.SCOPED_KEYS.has(key)) {
    try {
      const allOrders = key === "uvix:orders" ? JSON.parse(row.value) : JSON.parse(getStmt.get("uvix:orders")?.value || "[]");
      return res.json({ key, rev, value: JSON.stringify(linesApi.filterForClient(key, JSON.parse(row.value), gsc, allOrders, jobsApi?.workStats())) });
    } catch { return res.status(500).json({ error: "read_failed" }); }
  }
  res.json({ key: row.key, rev, value: row.value });
});
// Mijozning mas'ul menejerini faqat rahbar yoki katta menejer o'zgartiradi
function keepCustomerManager(user, items, oldList) {
  if (!Array.isArray(items) || user?.role === "admin" || (user?.perms && permsApi.can(user.perms, "customers.assign"))) return items;
  const old = new Map((Array.isArray(oldList) ? oldList : []).filter(Boolean).map((x) => [String(x.id), x]));
  return items.map((it) => {
    if (!it || typeof it !== "object") return it;
    const o = old.get(String(it.id));
    const { managerId, ...rest } = it; // eslint-disable-line no-unused-vars
    return o?.managerId ? { ...rest, managerId: o.managerId } : rest;
  });
}
// Yo'nalish bo'yicha javob: xodimga faqat o'z yo'nalishi ko'rinadi
// Rasxod: kiritish va tahrirlash/o'chirish huquqi (o'ziniki / yo'nalishi / hammasi; yo'nalish — lineScope bilan)
function guardTx(req, next, old) {
  if (req.user.role === "admin" || !Array.isArray(next)) return next;
  const add = req.can("expense.add"), ed = req.perms["expense.edit"];
  const oldMap = new Map((Array.isArray(old) ? old : []).filter(Boolean).map((x) => [String(x.id), x]));
  const okEdit = (o) => ed !== "none" && (ed !== "own" || o.createdBy === req.user.name);
  const seen = new Set();
  const out = [];
  for (const it of next) {
    if (!it || typeof it !== "object") continue;
    const id = String(it.id); seen.add(id);
    const o = oldMap.get(id);
    if (!o) { if (add) out.push(it); continue; }
    out.push(JSON.stringify(o) === JSON.stringify(it) || okEdit(o) ? it : o);
  }
  for (const [id, o] of oldMap) if (!seen.has(id) && !okEdit(o)) out.push(o); // o'chirish huquqi yo'q — qoladi
  return out;
}
// Ko'rish huquqi umuman yo'q bo'lgan ro'yxatlar — bo'sh qaytadi
// Rasxod va jurnal: moliyani ko'rish huquqi yo'q xodimning brauzeriga boshqalarning yozuvi YUBORILMAYDI (faqat ekranda yashirish emas).
//   rasxod  — o'zi kiritgani; buyurtmaga bog'langan brak (qarz hisobi uchun) va material (summasiz belgi — ikkinchi marta yozilmasin)
//   jurnal  — o'zi qilgan amallar (hammasi — xodimlar bo'limini ko'radiganlarga)
const seesFinance = (req) => !req.can || req.user?.role === "admin" || ["report.view", "kassa.view", "orders.profit"].some((k) => req.can(k)) || req.can("expense.edit", "line");
function ownRowsOnly(req, key, list) {
  if (!Array.isArray(list)) return list;
  if (key === "uvix:audit") return !req.can || req.user?.role === "admin" || req.can("staff.view") ? list : list.filter((x) => x && x.who === req.user.name);
  if (key !== "uvix:transactions" || seesFinance(req)) return list;
  return list.flatMap((t) => {
    if (!t) return [];
    if (t.createdBy === req.user.name) return [t];
    if (!t.relatedOrderId || (t.category !== "Brak" && t.category !== "Material")) return [];
    const { id, type, date, category, relatedOrderId, line, deletedAt } = t;
    return [{ id, type, date, category, relatedOrderId, ...(line ? { line } : {}), ...(deletedAt ? { deletedAt } : {}), amount: category === "Brak" ? t.amount || 0 : 0, limited: true }];
  });
}
const RESTRICTED_KEYS = new Set(["uvix:transactions", "uvix:audit"]);
const VIEW_PERM_OF = { "uvix:orders": "orders.view", "uvix:leads": "crm.view", "uvix:customers": "customers.view", "uvix:transfers": "kassa.view" };
function hiddenByPerm(req, key) { const k = VIEW_PERM_OF[key]; return !!(k && req.can && !req.can(k)); }
function scopedValue(req, key, value) {
  if (hiddenByPerm(req, key)) return "[]";
  if (RESTRICTED_KEYS.has(key)) { try { value = JSON.stringify(ownRowsOnly(req, key, JSON.parse(value))); } catch { return "[]"; } }
  const sc = req.scopeFor ? req.scopeFor(key) : req.lineScope;
  if (!sc || !linesApi.SCOPED_KEYS.has(key)) return value;
  try {
    const list = JSON.parse(value);
    const allOrders = key === "uvix:orders" ? list : JSON.parse(getStmt.get("uvix:orders")?.value || "[]");
    return JSON.stringify(linesApi.filterForClient(key, list, sc, allOrders, jobsApi?.workStats()));
  } catch { return value; }
}

// ==================== Telegram xabarnomalari ====================
function escHtml(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function fmtMoney(n) {
  return Number(n || 0).toLocaleString("ru-RU").replace(/,/g, " ") + " so'm";
}
// Joriy ma'lumotlar asosida Excel hisobot (Buyurtmalar + To'lovlar + Rasxodlar) — professional ko'rinishda (excel-pro.js)
async function buildDailyExcelBuffer() {
  const orders = (JSON.parse(getStmt.get("uvix:orders")?.value || "[]") || []).filter((o) => o && !o.deletedAt);
  const transactions = (JSON.parse(getStmt.get("uvix:transactions")?.value || "[]") || []).filter((t) => t && !t.deletedAt && t.type === "chiqim");
  const lineOf = (o) => (o.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT");
  const linkedMat = new Map();
  for (const t of transactions) if (t.category === "Material" && t.relatedOrderId) linkedMat.set(t.relatedOrderId, (linkedMat.get(t.relatedOrderId) || 0) + (t.amount || 0));
  const pulFrom = paidRule.startFrom(getStmt);
  const grouped = (rows, key) => ["UVIXPRINT", "UVONYX"].flatMap((l) => { const x = rows.filter((r) => r[key] === l); return x.length ? [{ __group: l }, ...x] : []; });
  const orderRows = grouped(orders.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).map((o) => {
    const paid = paidRule.paidOf(o, pulFrom);
    return { line: lineOf(o), no: o.orderNumber, date: o.date, customer: o.customer, sum: o.agreementUzs || 0, paid, debt: Math.max(0, (o.agreementUzs || 0) - paid), kraska: o.kraskaSum || 0, material: linkedMat.has(o.id) ? linkedMat.get(o.id) : o.materialSum || 0 };
  }), "line");
  const payRows = [];
  for (const o of orders) for (const p of o.payments || []) if (!p.deletedAt) payRows.push({ line: lineOf(o), date: p.date, no: o.orderNumber, customer: o.customer, amount: p.amount || 0, type: p.paymentType === "karta" ? "Karta" : p.paymentType === "bank" || p.paymentType === "perechisleniye" ? "Bank" : "Naqd", who: p.createdBy || "" });
  payRows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const expenseRows = transactions.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).map((t) => ({ date: t.date, cat: t.category, sub: t.subcategory || "", amount: t.amount || 0, type: t.paymentType === "karta" ? "Karta" : t.paymentType === "bank" ? "Bank" : "Naqd", note: t.note || "" }));
  let d = new Date().toISOString().slice(0, 10);
  try { d = attendanceApi.local(new Date()).date; } catch { /* ixtiyoriy */ }
  return excelPro.buildWorkbook({
    title: "Kunlik hisobot", meta: [`Sana: ${d}`, `Buyurtmalar: ${orders.length}`, `Rasxodlar: ${transactions.length}`],
    sheets: [
      { name: "Buyurtmalar", columns: [{ key: "no", label: "Buyurtma" }, { key: "date", label: "Sana", type: "date" }, { key: "customer", label: "Mijoz" }, { key: "sum", label: "Summa", type: "money", total: 1 }, { key: "paid", label: "To'langan", type: "money", total: 1 }, { key: "debt", label: "Qarz", type: "money", total: 1 }, { key: "kraska", label: "Kraska", type: "money", total: 1 }, { key: "material", label: "Material", type: "money", total: 1 }], rows: orderRows },
      { name: "To'lovlar", columns: [{ key: "date", label: "Sana", type: "date" }, { key: "no", label: "Buyurtma" }, { key: "customer", label: "Mijoz" }, { key: "type", label: "Turi" }, { key: "who", label: "Kim" }, { key: "amount", label: "Summa", type: "money", total: 1 }], rows: grouped(payRows, "line") },
      { name: "Rasxodlar", columns: [{ key: "date", label: "Sana", type: "date" }, { key: "cat", label: "Kategoriya" }, { key: "sub", label: "Subkategoriya" }, { key: "type", label: "Turi" }, { key: "note", label: "Izoh" }, { key: "amount", label: "Summa", type: "money", total: 1 }], rows: expenseRows },
    ],
  });
}

// Toshkent vaqti (server UTC'da ishlaydi — Railway)
function tashkentNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` };
}
const parseKv = (k, d) => { const v = getStmt.get(k)?.value; if (v == null) return d; try { return JSON.parse(v); } catch { return v; } }; // eski lastBackupDate JSON'siz yozilgan
const backup = require("./backup").createBackup({
  read: parseKv, write: (k, v) => upsertStmt.run(k, JSON.stringify(v)), clock: tashkentNow,
  // serialize() — WAL jurnalidagi eng so'nggi o'zgarishlar ham kiradi (faylni to'g'ridan-to'g'ri o'qish ularni tushirib qoldirardi)
  dbBuffer: () => db.serialize(), buildExcel: buildDailyExcelBuffer,
  sendExcel: (buf, name, cap) => notifyDoc("dailyReport", buf, name, cap),
  sendDb: (buf, name, cap) => notifyDoc("backup", buf, name, cap),
  isOff: (cat) => tgRoute(cat) === "off", hasRecipient: () => tgRecipients("backup").some((id) => staffBot.isLinked(id)),
  onSaved: (size) => tgGroup.backupSaved(size), alert: (text) => notify("system", text),
});
require("./pay-suggest").registerPaySuggest(app, { read: parseKv, requireAuth, chatStore }); // 216: kirimga mos buyurtma taklifi
// Rasmlar arxivi: baza zaxirasidan keyin yangi rasmlar shaxsiy Telegram'ga .zip bo'lib (photo-archive.js)
const photoArchive = require("./photo-archive").createPhotoArchive({
  db, uploadsDir: UPLOADS_DIR, attached: () => chatFiles.attached(), clock: tashkentNow,
  read: parseKv, write: (k, v) => upsertStmt.run(k, JSON.stringify(v)),
  send: (buf, name, cap) => notifyDoc("backup", buf, name, cap), // zaxira kabi — guruhga chiqmaydi
  canSend: () => tgRoute("backup") !== "off" && tgRecipients("backup").some((id) => staffBot.isLinked(id)),
  alert: (text) => notify("system", text),
});
// Har 5 daqiqada tekshiradi: sozlamalardagi "backupTime" (masalan "21:00") vaqti kelganmi va zaxira yetib borganmi (backup.js)
setInterval(() => {
  const st = parseKv("uvix:settings", {}) || {};
  if (!st.telegramBotToken) return;
  const at = st.backupTime || "21:00";
  backup.tick(at).catch((e) => console.error("Zaxira tekshiruvi xatosi:", e.message))
    .then(() => photoArchive.tick(at)).catch((e) => console.error("Rasmlar arxivi xatosi:", e.message));
}, 5 * 60 * 1000);

// Lid «Shoshilinch» qilinsa — mas'ul menejerga Telegram'da eslatma (o'zi qo'ygan bo'lsa yubormaymiz)
function notifyUrgentLeads(oldLeads, newLeads, actor) {
  try {
    const was = new Map((oldLeads || []).map((l) => [l.id, l.priority]));
    const emps = readEmployees();
    for (const l of newLeads || []) {
      if (l.priority !== "urgent" || was.get(l.id) === "urgent" || !l.manager) continue;
      const emp = emps.find((e) => e.name === l.manager && !e.deletedAt);
      if (!emp || emp.name === actor?.name) continue;
      const esc = (x) => String(x || "").replace(/[<>&]/g, "");
      const sum = Number(l.estimatedValue) > 0 ? ` · ${Math.round(l.estimatedValue).toLocaleString("ru-RU")} so'm` : "";
      Promise.resolve(staffBot.sendToEmployee(emp.id, `❗ <b>Shoshilinch lid</b>: ${esc(l.customer)}${sum}${l.phone ? `\n📞 ${esc(l.phone)}` : ""}\n${esc(actor?.name)} muhimlikni «Shoshilinch» qildi — CRM'da tepada turibdi.`)).catch(() => {});
    }
  } catch { /* eslatma ixtiyoriy */ }
}

function notifyOrdersDiff(oldValue, newValue) {
  try {
    const oldOrders = oldValue ? JSON.parse(oldValue) : [];
    const newOrders = JSON.parse(newValue);
    if (!Array.isArray(newOrders)) return;
    const oldById = new Map(oldOrders.map((o) => [o.id, o]));
    // Smetadan birga yaratilgan buyurtmalar va bitta umumiy to'lov — bitta xabar bo'lib boradi
    const groups = new Map(); // groupId -> [orders]
    const batches = new Map(); // batchId -> [{ o, p }]
    const payMsg = (o, p) => notify("payments",
      `💰 <b>Yangi to'lov</b>\nMijoz: ${escHtml(o.customer)} (${escHtml(o.orderNumber)})\nSumma: ${fmtMoney(p.amount)}\nTuri: ${escHtml(p.paymentType)}`);
    const onPay = (o, p) => {
      if (p.batchId) { const b = batches.get(p.batchId) || []; b.push({ o, p }); batches.set(p.batchId, b); }
      else payMsg(o, p);
    };
    newOrders.forEach((o) => {
      const old = oldById.get(o.id);
      if (!old) {
        if (o.groupId) { const g = groups.get(o.groupId) || []; g.push(o); groups.set(o.groupId, g); }
        else notify("orders", `🆕 <b>Yangi buyurtma</b>\nMijoz: ${escHtml(o.customer)}\nBuyurtma №: ${escHtml(o.orderNumber)}\nSumma: ${fmtMoney(o.agreementUzs)}`);
        (o.payments || []).forEach((p) => onPay(o, p));
      } else {
        const oldPayIds = new Set((old.payments || []).map((p) => p.id));
        (o.payments || []).forEach((p) => { if (!oldPayIds.has(p.id)) onPay(o, p); });
      }
    });
    groups.forEach((list) => {
      const sum = list.reduce((s, o) => s + (o.agreementUzs || 0), 0);
      const rows = list.map((o) => `• ${escHtml(o.orderNumber)} — ${escHtml(o.title || o.materialType || "")}: ${fmtMoney(o.agreementUzs)}`).join("\n");
      notify("orders", list.length > 1
        ? `🆕 <b>Yangi buyurtmalar (${list.length} ta, ${escHtml(list[0].quoteNo || list[0].groupId)})</b>\nMijoz: ${escHtml(list[0].customer)}\n${rows}\nJami: ${fmtMoney(sum)}`
        : `🆕 <b>Yangi buyurtma</b>\nMijoz: ${escHtml(list[0].customer)}\nBuyurtma №: ${escHtml(list[0].orderNumber)}\nSumma: ${fmtMoney(sum)}`);
    });
    batches.forEach((list) => {
      if (list.length === 1) return payMsg(list[0].o, list[0].p);
      const sum = list.reduce((s, x) => s + (x.p.amount || 0), 0);
      const types = [...new Set(list.map((x) => x.p.paymentType))].join(", ");
      const nums = [...new Set(list.map((x) => x.o.orderNumber))].join(", ");
      notify("payments", `💰 <b>Yangi to'lov</b>\nMijoz: ${escHtml(list[0].o.customer)}\nSumma: ${fmtMoney(sum)}\nTuri: ${escHtml(types)}\nBuyurtmalar: ${escHtml(nums)}`);
    });
  } catch (e) {
    console.error("Buyurtma xabarnomasi xatosi:", e.message);
  }
}
function notifyExpensesDiff(oldValue, newValue) {
  try {
    const oldTx = oldValue ? JSON.parse(oldValue) : [];
    const newTx = JSON.parse(newValue);
    if (!Array.isArray(newTx)) return;
    const oldIds = new Set(oldTx.map((t) => t.id));
    let st = {};
    try { st = JSON.parse(getStmt.get("uvix:settings")?.value || "{}") || {}; } catch { st = {}; }
    const bigLimit = Math.max(0, Number(st.bigExpenseLimit) || 0);
    newTx.forEach((t) => {
      if (!oldIds.has(t.id) && t.type === "chiqim" && bigLimit > 0 && (Number(t.amount) || 0) >= bigLimit) {
        // Yirik rasxod — rahbarga alohida (Telegram yo'nalishi sozlamasidan qat'i nazar), ilovada ham
        const ln = t.line === "common" ? "Umumiy" : t.line === "UVONYX" ? "UVONYX" : t.line === "UVIXPRINT" ? "UVIXPRINT" : "";
        const text = `🔴 <b>Yirik rasxod</b>${ln ? ` · ${ln}` : ""}\nSumma: <b>${fmtMoney(t.amount)}</b>\nKategoriya: ${escHtml(t.category)}${t.subcategory ? " / " + escHtml(t.subcategory) : ""}\nKiritdi: ${escHtml(t.createdBy || "—")}${t.note ? `\nIzoh: ${escHtml(t.note)}` : ""}`;
        for (const id of adminIds()) {
          try { notifications.emit("expenses", { title: `Yirik rasxod: ${fmtMoney(t.amount)}`, body: `${t.category}${ln ? ` · ${ln}` : ""} · ${t.createdBy || ""}`, view: "dashboard", to: id }); } catch { /* ixtiyoriy */ }
          Promise.resolve(staffBot.sendToEmployee(id, text)).catch(() => false);
        }
        return;
      }
      if (!oldIds.has(t.id) && t.type === "chiqim") {
        notify("expenses",
          `💸 <b>Yangi rasxod</b>\nKategoriya: ${escHtml(t.category)}${t.subcategory ? " / " + escHtml(t.subcategory) : ""}\nSumma: ${fmtMoney(t.amount)}${t.note ? `\nIzoh: ${escHtml(t.note)}` : ""}`
        );
      }
    });
  } catch (e) {
    console.error("Rasxod xabarnomasi xatosi:", e.message);
  }
}

// Xodimlar ro'yxatini saqlash — server tomonda qat'iy tekshiruv bilan.
// Admin: qo'shish/o'chirish/rol/PIN o'zgartirishi mumkin (lekin oxirgi adminni o'chira olmaydi).
// Oddiy xodim: faqat O'ZINING PIN'ini o'zgartira oladi, qolgan hamma narsa e'tiborsiz qoldiriladi.
function mergeEmployees(incoming, user) {
  const existing = readEmployees();
  const byId = new Map(existing.map((e) => [e.id, e]));
  const isAdmin = user.role === "admin";
  // «Xodim qo'shish, rol berish, PIN tiklash» huquqi bor (rahbar emas) — rahbarlarga tegolmaydi, rahbar qila olmaydi, huquqlarni o'zgartira olmaydi
  if (!isAdmin && user.perms && permsApi.can(user.perms, "staff.manage")) {
    const safe = [];
    const seenIds = new Set();
    for (const e of incoming) {
      if (!e || typeof e.id !== "string" || seenIds.has(e.id)) continue;
      seenIds.add(e.id);
      const old = byId.get(e.id);
      if (old?.role === "admin") { safe.push(old); continue; }
      const { perm: _p, permOver: _po, ...rest } = e;
      safe.push({ ...rest, role: e.role === "admin" ? old?.role || "operator" : e.role, ...(old?.perm ? { perm: old.perm } : {}), ...(old?.permOver ? { permOver: old.permOver } : {}) });
    }
    for (const old of existing) if (old.role === "admin" && !seenIds.has(old.id)) safe.push(old);
    return mergeEmployees(safe, { ...user, role: "admin", _staffManager: true });
  }
  const validPin = (p) => typeof p === "string" && /^\d{4,6}$/.test(p);

  if (!isAdmin) {
    const mine = incoming.find((e) => e && e.id === user.id);
    const result = existing.map((e) => {
      if (e.id === user.id && mine && validPin(mine.pin) && !pinMatches(mine.pin, e.pin)) {
        const { mustChangePin: _mc, tempPinExp: _te, ...keep } = e;
        return { ...keep, pin: bcrypt.hashSync(mine.pin, 10) };
      }
      return e;
    });
    return { list: result };
  }

  const result = [];
  const seen = new Set();
  for (const e of incoming) {
    if (!e || typeof e.id !== "string" || seen.has(e.id)) continue;
    seen.add(e.id);
    const old = byId.get(e.id);
    const name = String(e.name || old?.name || "").trim();
    if (!name) continue;
    const role = e.role === "admin" ? "admin" : (typeof e.role === "string" ? e.role : old?.role || "operator");
    let pin = old?.pin;
    if (validPin(e.pin) && !(old && pinMatches(e.pin, old.pin))) pin = bcrypt.hashSync(e.pin, 10);
    if (!pin) return { error: "Yangi xodim uchun 4-6 xonali PIN kerak" };
    // Yuborilmagan maydonlar (masalan email) eskisidan saqlanadi — tasodifan o'chib ketmasligi uchun
    // mustChangePin / tempPinExp — faqat server boshqaradi (brauzer o'zgartira olmaydi)
    const { pin: _ignored, hasPasskey: _hp, mustChangePin: _mc, tempPinExp: _te, ...rest } = e;
    const { pin: _oldPin, ...oldRest } = old || {};
    const next = { ...oldRest, ...rest, name, role, pin };
    const ln = linesApi.cleanEmpLine(rest.line !== undefined ? rest.line : old?.line);
    if (ln) next.line = ln; else delete next.line;
    // Huquqlar (rahbar beradi): kassa qoldig'ini ko'rish, foydani ko'rish, tasdiqlash chegarasi (so'm)
    const pr = rest.perm !== undefined ? rest.perm : old?.perm;
    if (pr && typeof pr === "object" && role !== "admin") next.perm = { cash: pr.cash !== false, profit: pr.profit !== false, approveLimit: Math.max(0, Math.min(1e12, Math.round(Number(pr.approveLimit) || 0))) };
    else delete next.perm;
    // Xodimga istisno (Rollar va huquqlar): faqat rahbar o'zgartiradi
    const po = user._staffManager ? old?.permOver : rest.permOver !== undefined ? rest.permOver : old?.permOver;
    const poc = role !== "admin" ? permsApi.cleanMap(po) : {};
    if (Object.keys(poc).length) next.permOver = poc; else delete next.permOver;
    if (old && pin !== old.pin) { delete next.mustChangePin; delete next.tempPinExp; } // admin PIN'ni qo'lda o'zgartirdi
    result.push(next);
  }
  if (!result.some((e) => e.role === "admin")) return { error: "Kamida bitta administrator qolishi shart" };
  return { list: result };
}

// ---- Har bir xodimning o'z dashboard ko'rinishi (tartib, o'lcham, ranglar) ----
// Umumiy ko'rinishni administrator belgilaydi (settings.dashboardLayout), xodim uni o'zi uchun moslashtirsa — shu yerda saqlanadi.
app.get("/api/me/dashboard", requireAuth, (req, res) => {
  const row = getStmt.get(`uvix:dash:${req.user.id}`);
  let prefs = null;
  try { prefs = row ? JSON.parse(row.value) : null; } catch { prefs = null; }
  res.json({ prefs });
});
app.put("/api/me/dashboard", requireAuth, (req, res) => {
  const prefs = req.body?.prefs;
  const key = `uvix:dash:${req.user.id}`;
  if (prefs === null) { deleteStmt.run(key); return res.json({ prefs: null }); }
  if (!prefs || typeof prefs !== "object" || !Array.isArray(prefs.layout)) return res.status(400).json({ error: "invalid_prefs" });
  const layout = prefs.layout.slice(0, 100).filter((w) => w && typeof w.id === "string").map((w) => ({ id: w.id.slice(0, 60), visible: !!w.visible, size: ["sm", "md", "lg", "full"].includes(w.size) ? w.size : "md" }));
  const cardStyles = {};
  Object.entries(prefs.cardStyles || {}).slice(0, 100).forEach(([id, st]) => {
    if (st && typeof st === "object" && (!st.color || /^#[0-9A-Fa-f]{6}$/.test(st.color))) cardStyles[id.slice(0, 60)] = { filled: !!st.filled, color: st.color || null };
  });
  const clean = { layout, cardStyles };
  upsertStmt.run(key, JSON.stringify(clean));
  res.json({ prefs: clean });
});

// ---- 142-eskiz: Buyurtmalar ko'rinishi — har xodimning o'zi uchun («Oddiy» standart) ----
// flags: stages (ish bosqichlari), cost (xarajat va foyda), debt (to'langan/qarz), people (mas'ul), line (UVIX/ONYX)
const ORDVIEW_FLAGS = ["stages", "cost", "debt", "people", "line"];
app.get("/api/me/orders-view", requireAuth, (req, res) => {
  const row = getStmt.get(`uvix:ordview:${req.user.id}`);
  let prefs = null;
  try { prefs = row ? JSON.parse(row.value) : null; } catch { prefs = null; }
  res.json({ prefs });
});
app.put("/api/me/orders-view", requireAuth, (req, res) => {
  const key = `uvix:ordview:${req.user.id}`;
  const p = req.body?.prefs;
  if (p === null) { deleteStmt.run(key); return res.json({ prefs: null }); }
  if (!p || typeof p !== "object") return res.status(400).json({ error: "invalid_prefs" });
  const clean = {};
  ORDVIEW_FLAGS.forEach((k) => { clean[k] = !!p[k]; });
  upsertStmt.run(key, JSON.stringify(clean));
  res.json({ prefs: clean });
});

// ---- Har xodimning o'z menyusi (joylashuv, tartib, yashirilganlar, telefon paneli) ----
const NAV_LAYOUTS = ["side", "rail", "top"];
function sanitizeNavPrefs(p) {
  if (!p || typeof p !== "object") return null;
  const keys = (arr, max) => (Array.isArray(arr) ? arr : []).filter((k) => typeof k === "string" && /^[a-z_]{2,30}$/.test(k)).slice(0, max);
  return {
    layout: NAV_LAYOUTS.includes(p.layout) ? p.layout : "side",
    order: keys(p.order, 40),
    hidden: keys(p.hidden, 40).filter((k) => k !== "settings"), // Sozlamalarni yashirib bo'lmaydi — aks holda qaytib bo'lmaydi
    mobileBar: keys(p.mobileBar, 4),
    ...(p.barSet === true ? { barSet: true } : {}), // pastki panel qo'lda tanlangan (rol standarti qo'llanmaydi)
  };
}
app.get("/api/me/nav", requireAuth, (req, res) => {
  const row = getStmt.get(`uvix:nav:${req.user.id}`);
  let prefs = null;
  try { prefs = row ? JSON.parse(row.value) : null; } catch { prefs = null; }
  res.json({ prefs });
});
app.put("/api/me/nav", requireAuth, (req, res) => {
  const key = `uvix:nav:${req.user.id}`;
  if (req.body?.prefs === null) { deleteStmt.run(key); return res.json({ prefs: null }); }
  const clean = sanitizeNavPrefs(req.body?.prefs);
  if (!clean) return res.status(400).json({ error: "invalid_prefs" });
  upsertStmt.run(key, JSON.stringify(clean));
  res.json({ prefs: clean });
});

// ---- Shaxsiy fon (oboi) va shisha rejimi — har xodimning o'zi uchun ----
const BG_KINDS = new Set(["none", "preset", "dynamic", "custom", "season"]);
const BG_SEASONS = new Set(["auto", "qish", "bahor", "yoz", "kuz"]);
const BG_PRESETS = new Set(["mesh", "land"]);
// Shaxsiy ko'rinish (mavzu) — har bir xodim uchun alohida
const { registerAppearance, cleanRoleDefaults } = require("./appearance");
registerAppearance(app, { requireAuth, getStmt, upsertStmt, deleteStmt });
app.get("/api/me/background", requireAuth, (req, res) => {
  const row = getStmt.get(`uvix:bg:${req.user.id}`);
  let bg = null;
  try { bg = row ? JSON.parse(row.value) : null; } catch { bg = null; }
  res.json({ bg });
});
app.put("/api/me/background", requireAuth, (req, res) => {
  const key = `uvix:bg:${req.user.id}`;
  const b = req.body?.bg;
  if (b === null) { deleteStmt.run(key); return res.json({ bg: null }); }
  if (!b || typeof b !== "object" || !BG_KINDS.has(b.kind)) return res.status(400).json({ error: "invalid_bg" });
  const clean = { kind: b.kind, preset: BG_PRESETS.has(b.preset) ? b.preset : "mesh", glass: !!b.glass, nightDark: !!b.nightDark, dim: Math.max(0, Math.min(0.8, Number(b.dim) || 0)),
    season: BG_SEASONS.has(b.season) ? b.season : "auto", anim: b.anim !== false };
  if (b.kind === "custom") {
    const img = String(b.image || "");
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(img) || img.length > 2_500_000) return res.status(400).json({ error: "invalid_image", message: "Rasm JPG/PNG/WebP va 1.8 MB dan kichik bo'lishi kerak" });
    clean.image = img;
  }
  upsertStmt.run(key, JSON.stringify(clean));
  res.json({ bg: clean });
});

// ---- Birlashtirib saqlash: faqat o'zgargan yozuvlar yuboriladi ----
// Ikki xodim bir vaqtda ishlasa ham bir-birining o'zgarishini o'chirib yubormaydi:
// server hozirgi ro'yxatga faqat shu xodim qo'shgan/o'zgartirgan/o'chirgan yozuvlarni qo'llaydi.
const MERGE_KEYS = new Set(["uvix:orders", "uvix:transactions", "uvix:leads", "uvix:audit", "uvix:customers", "uvix:transfers"]);
const { guardTransfers } = require("./transfers-guard");
const transfersNow = () => { try { return JSON.parse(getStmt.get("uvix:transfers")?.value || "[]"); } catch { return []; } };
const shutFor = (user) => { const tr = transfersNow(); return (date) => monthClose.lockedFor(tr, user, date); };
const MAX_ITEMS = { "uvix:audit": 500 };
app.post("/api/kv/:key/merge", (req, res) => {
  const key = req.params.key;
  if (!MERGE_KEYS.has(key)) return res.status(400).json({ error: "merge_not_supported" });
  if (isWorker(req.user)) return res.status(403).json({ error: "forbidden" });
  if (key === "uvix:leads" && req.user.role !== "admin" && !req.can("crm.edit")) { const r0 = getStmt.get(key); return res.json({ key, rev: revOf(key), value: scopedValue(req, key, r0 ? r0.value : "[]") }); }
  if (PERM_WRITE_KEYS[key] && req.user.role !== "admin" && !req.can(PERM_WRITE_KEYS[key])) return res.status(403).json({ error: "forbidden", message: "Faqat administrator uchun" });
  const { upserts = [], deletes = [] } = req.body || {};
  if (!Array.isArray(upserts) || !Array.isArray(deletes) || upserts.length > 20000 || deletes.length > 20000) {
    return res.status(400).json({ error: "invalid_patch" });
  }
  if (upserts.some((u) => !u || typeof u.item !== "object" || u.item === null || typeof u.item.id !== "string" && typeof u.item.id !== "number")) {
    return res.status(400).json({ error: "invalid_item", message: "Har bir yozuvda id bo'lishi kerak" });
  }
  const isAdminUser = req.user.role === "admin";
  const dev = moneyGuard.deviceOf(req);
  let violations = [];
  const tx = db.transaction(() => {
    const oldRow = getStmt.get(key);
    const oldValue = oldRow ? oldRow.value : null;
    let list = [];
    try { list = oldValue ? JSON.parse(oldValue) : []; } catch { list = []; }
    if (!Array.isArray(list)) list = [];
    if (key === "uvix:audit") {
      // Jurnal faqat qo'shiladi: eski yozuvlar o'zgarmaydi va o'chmaydi, kim/qachon — serverdan
      const value = JSON.stringify(moneyGuard.guardAudit(upserts.map((u) => u.item), list, req.user, dev));
      upsertStmt.run(key, value);
      return { oldValue, value };
    }
    const oldList = list;
    let scopedUpserts = upserts;
    let scopedDeletes = deletes;
    const msc = req.scopeFor(key);
    if (msc && linesApi.SCOPED_KEYS.has(key)) {
      // Boshqa yo'nalish (yoki umumiy rasxod) yozuvlarini xodim o'zgartira/o'chira olmaydi
      const lm = linesApi.lineMap(key === "uvix:orders" ? oldList : JSON.parse(getStmt.get("uvix:orders")?.value || "[]"));
      const byId = new Map(oldList.filter(Boolean).map((x) => [String(x.id), x]));
      const allOrd = key === "uvix:orders" ? oldList : JSON.parse(getStmt.get("uvix:orders")?.value || "[]");
      scopedDeletes = deletes.filter((id) => { const o = byId.get(String(id)); return !o || linesApi.editable(key, o, msc, lm, allOrd); });
      scopedUpserts = upserts.map((u) => { const it = linesApi.prepareUpsert(key, u.item, byId.get(String(u.item.id)), msc, lm, allOrd); return it ? { ...u, item: it } : null; }).filter(Boolean);
    }
    // Operator buyurtmani o'chira olmaydi (faqat admin tasdig'i bilan) — o'chirish so'rovi e'tiborsiz qoladi
    const blocked = key === "uvix:orders" && !isAdminUser && !req.can("orders.delete", "direct") ? oldList.filter((x) => scopedDeletes.map(String).includes(String(x?.id))) : [];
    const del = new Set(scopedDeletes.map(String).filter((id) => !blocked.some((x) => String(x.id) === id)));
    list = list.filter((x) => !del.has(String(x?.id)));
    const pos = new Map(list.map((x, i) => [String(x?.id), i]));
    const toStart = [];
    const toEnd = [];
    if (key === "uvix:customers") scopedUpserts = keepCustomerManager(req.user, scopedUpserts.map((u) => u.item), oldList).map((item, i) => ({ ...scopedUpserts[i], item }));
    for (const u of scopedUpserts) {
      const id = String(u.item.id);
      if (pos.has(id)) list[pos.get(id)] = u.item;
      else (u.at === "start" ? toStart : toEnd).push(u.item);
    }
    let next = [...toStart, ...list, ...toEnd];
    if (key === "uvix:leads") next = guardLeadWorkStages(mergeLeadTaskState(next, oldValue ? JSON.parse(oldValue) : []), oldValue ? JSON.parse(oldValue) : [], JSON.parse(getStmt.get("uvix:orders")?.value || "[]"));
    if (key === "uvix:transactions") next = monthClose.guardClosedTxs(guardTx(req, next, oldList), oldList, transfersNow(), req.user);
    if (key === "uvix:transfers") next = monthClose.guardClosedTransfers(guardTransfers(next, oldList), oldList, req.user);
    if (key === "uvix:orders") {
      const g = moneyGuard.guardOrders(next, oldList, req.user, undefined, shutFor(req.user));
      violations = [...blocked.map((o) => ({ kind: "order_delete", order: o })), ...g.violations];
      next = mergeOrderState(g.list, oldList);
    }
    if (MAX_ITEMS[key] && next.length > MAX_ITEMS[key]) next = next.slice(0, MAX_ITEMS[key]);
    const value = JSON.stringify(next);
    upsertStmt.run(key, value);
    return { oldValue, value };
  });
  let result;
  try {
    result = tx();
  } catch (e) {
    console.error("Birlashtirib saqlashda xato:", e.message);
    return res.status(500).json({ error: "merge_failed" });
  }
  res.json({ key, rev: revOf(key), value: scopedValue(req, key, result.value) });
  if (violations.length) moneyGuard.report(req.user, violations, dev);
  if (key === "uvix:orders") { notifyOrdersDiff(result.oldValue, result.value); customerMsg.onOrdersChanged(result.oldValue, result.value).catch((e) => console.error("Mijozga kvitansiya:", e.message)); }
  else if (key === "uvix:transactions") notifyExpensesDiff(result.oldValue, result.value);
});

app.put("/api/kv/:key", (req, res) => {
  const key = req.params.key;
  let { value } = req.body || {};
  if (typeof value !== "string") {
    return res.status(400).json({ error: "value_must_be_string" });
  }
  if (key.length > 200) {
    return res.status(400).json({ error: "key_too_long" });
  }
  if (isInternalKey(key)) return res.status(403).json({ error: "forbidden" });
  // Buzilgan yoki noto'g'ri turdagi qiymat hech qachon bazaga yozilmaydi (kv-validate.js)
  const valid = validateKvValue(key, value);
  if (!valid.ok) return res.status(400).json({ error: valid.error, message: valid.message });
  const isAdmin = req.user.role === "admin";
  if (isWorker(req.user) && !WORKER_WRITE_KEYS.has(key)) return res.status(403).json({ error: "forbidden" });
  if (!isAdmin && !USER_WRITABLE_KEYS.has(key) && !(PERM_WRITE_KEYS[key] && req.can(PERM_WRITE_KEYS[key]))) {
    return res.status(403).json({ error: "forbidden", message: "Faqat administrator uchun" });
  }
  if (key === "uvix:appearance") {
    // Kompaniya standarti: rollar bo'yicha mavzu faqat ma'lum qiymatlardan
    try {
      const a = JSON.parse(value);
      if (a && typeof a === "object") { const rd = cleanRoleDefaults(a.roleDefaults); if (rd) a.roleDefaults = rd; else delete a.roleDefaults; delete a.personal; value = JSON.stringify(a); }
    } catch { return res.status(400).json({ error: "invalid_json" }); }
  }
  const oldRow = getStmt.get(key);
  const oldValue = oldRow ? oldRow.value : null;
  // Huquq yo'q — yozilmaydi, joriy holat qaytadi (brauzer xato ko'rsatmasdan server qiymatini oladi)
  const noWrite = !isAdmin && oldRow && ((key === "uvix:categories" && !req.can("categories.manage")) || (key === "uvix:leads" && !req.can("crm.edit")));
  if (noWrite) return res.json({ key, rev: revOf(key), value: scopedValue(req, key, oldValue) });

  if (key === "uvix:employees") {
    let list;
    try { list = JSON.parse(value); } catch { return res.status(400).json({ error: "invalid_json" }); }
    if (!Array.isArray(list)) return res.status(400).json({ error: "must_be_array" });
    const merged = mergeEmployees(list, req.user);
    if (merged.error) return res.status(400).json({ error: "invalid_employees", message: merged.error });
    try { const prevById = new Map(readEmployees().map((e) => [e.id, e])); for (const e of merged.list) { const o = prevById.get(e.id); if (JSON.stringify(o?.permOver || {}) !== JSON.stringify(e.permOver || {})) settingsLog.empPermsChanged(req.user.name, e.name, e.role, o?.permOver || {}, e.permOver || {}); } } catch { /* ixtiyoriy */ }
    writeEmployees(merged.list);
    passkeyApi.removeForMissingEmployees(new Set(merged.list.map((e) => e.id)));
    return res.json({ key, rev: revOf(key), value: JSON.stringify(sanitizeEmployeesForClient(merged.list, req.user)) });
  }

  if (key === "uvix:settings" && !isAdmin) {
    // Sozlamalarni faqat admin o'zgartiradi. Aks holda xodim telegramChatId/tgRoutes'ni o'z chatiga
    // burib, kunlik to'liq baza zaxirasini (Telegram sessiyasi, parollar bilan) o'ziga oqizishi mumkin edi.
    // 403 o'rniga joriy holat qaytariladi — frontend xato ko'rsatmasdan server qiymatini qabul qiladi.
    // Yagona istisno: sozlamalar hali umuman yo'q bo'lsa — faqat valyuta kursi yoziladi.
    let current = oldValue ? JSON.parse(oldValue) : null;
    if (!current) {
      let next = {};
      try { next = JSON.parse(value) || {}; } catch { return res.status(400).json({ error: "invalid_json" }); }
      const rate = Number(next.usdRate);
      current = Number.isFinite(rate) && rate > 0 ? { usdRate: rate } : {};
      upsertStmt.run(key, JSON.stringify(current));
    } else {
      // Rollar va huquqlar: ruxsat berilgan maydonlarnigina yozadi (maxfiy maydonlar — hech qachon)
      const fields = Object.entries(SETTINGS_FIELDS_BY_PERM).filter(([k]) => req.can(k)).flatMap(([, f]) => f);
      if (fields.length) {
        let next = {};
        try { next = JSON.parse(value) || {}; } catch { return res.status(400).json({ error: "invalid_json" }); }
        const merged = { ...current };
        let changed = false;
        for (const f of fields) if (next[f] !== undefined && JSON.stringify(next[f]) !== JSON.stringify(current[f])) { merged[f] = next[f]; changed = true; }
        if (changed) {
          try { settingsLog.settingsChanged(req.user.name, current, merged); } catch { /* ixtiyoriy */ }
          upsertStmt.run(key, JSON.stringify(merged));
          current = merged;
        }
      }
    }
    return res.json({ key, rev: revOf(key), value: JSON.stringify(sanitizeSettingsForClient(current, false, req.user)) });
  }

  if (key === "uvix:leads") {
    // Dizayner/pechatchi vazifa holatini o'zgartirgan bo'lsa, menejerning eskirgan nusxasi uni bosib ketmasin
    try {
      const oldLeads = oldValue ? JSON.parse(oldValue) : [];
      const incomingLeads = linesApi.mergeScopedPut(key, JSON.parse(value), oldLeads, req.scopeFor(key), JSON.parse(getStmt.get("uvix:orders")?.value || "[]"));
      const merged = guardLeadWorkStages(mergeLeadTaskState(incomingLeads, oldLeads), oldLeads, JSON.parse(getStmt.get("uvix:orders")?.value || "[]"));
      upsertStmt.run(key, JSON.stringify(merged));
      res.json({ key, rev: revOf(key), value: scopedValue(req, key, JSON.stringify(merged)) });
      notifyUrgentLeads(oldLeads, merged, req.user);
      return;
    } catch { /* JSON emas — pastda oddiy saqlanadi */ }
  }
  if (key === "uvix:audit") {
    // Jurnal faqat qo'shiladi (hatto admin ham eski yozuvni o'zgartira olmaydi)
    try {
      const merged = JSON.stringify(moneyGuard.guardAudit(JSON.parse(value), oldValue ? JSON.parse(oldValue) : [], req.user, moneyGuard.deviceOf(req)));
      upsertStmt.run(key, merged);
      return res.json({ key, rev: revOf(key), value: merged });
    } catch { return res.status(400).json({ error: "invalid_json" }); }
  }
  if (key === "uvix:orders") {
    // Dizayner/pechatchi holati va server kiritgan to'lovlar eskirgan nusxa bilan yo'qolmasin
    try {
      const oldList = oldValue ? JSON.parse(oldValue) : [];
      const incoming = linesApi.mergeScopedPut(key, JSON.parse(value), oldList, req.scopeFor(key), oldList);
      const g = moneyGuard.guardOrders(incoming, oldList, req.user, undefined, shutFor(req.user));
      const merged = JSON.stringify(mergeOrderState(g.list, oldList));
      upsertStmt.run(key, merged);
      res.json({ key, rev: revOf(key), value: scopedValue(req, key, merged) });
      if (g.violations.length) moneyGuard.report(req.user, g.violations, moneyGuard.deviceOf(req));
      notifyOrdersDiff(oldValue, merged);
      customerMsg.onOrdersChanged(oldValue, merged).catch((e) => console.error("Mijozga kvitansiya:", e.message));
      return;
    } catch { /* JSON emas — pastda oddiy saqlanadi */ }
  }
  if (req.params.key === "uvix:settings") {
    try { settingsLog.settingsChanged(req.user.name, oldValue ? JSON.parse(oldValue) : {}, JSON.parse(value)); } catch { /* jurnal ixtiyoriy */ }
  }
  if (key === "uvix:customers") {
    try { value = JSON.stringify(keepCustomerManager(req.user, JSON.parse(value), oldValue ? JSON.parse(oldValue) : [])); } catch { return res.status(400).json({ error: "invalid_json" }); }
  }
  if ((key === "uvix:transactions" || key === "uvix:customers") && req.scopeFor(key)) {
    try {
      value = JSON.stringify(linesApi.mergeScopedPut(key, JSON.parse(value), oldValue ? JSON.parse(oldValue) : [], req.scopeFor(key), JSON.parse(getStmt.get("uvix:orders")?.value || "[]")));
    } catch { return res.status(400).json({ error: "invalid_json" }); }
  }
  if (key === "uvix:transfers") {
    // Butun ro'yxat (eski ochiq sahifa) — server/bot yozganlari o'chib ketmasin
    try {
      const old = oldValue ? JSON.parse(oldValue) : [];
      value = JSON.stringify(monthClose.guardClosedTransfers(guardTransfers(linesApi.mergeScopedPut(key, JSON.parse(value), old, req.scopeFor(key), []), old), old, req.user));
    } catch { return res.status(400).json({ error: "invalid_json" }); }
  }
  if (key === "uvix:transactions" && !isAdmin) {
    try { const was = oldValue ? JSON.parse(oldValue) : []; value = JSON.stringify(monthClose.guardClosedTxs(guardTx(req, JSON.parse(value), was), was, transfersNow(), req.user)); } catch { return res.status(400).json({ error: "invalid_json" }); }
  }
  upsertStmt.run(req.params.key, value);
  res.json({ key: req.params.key, rev: revOf(req.params.key), value: scopedValue(req, req.params.key, value) });

  // Telegram xabarnomalari — javob yuborilgandan keyin, orqa fonda (foydalanuvchini kutdirmasdan)
  if (req.params.key === "uvix:orders") {
    notifyOrdersDiff(oldValue, value);
    customerMsg.onOrdersChanged(oldValue, value).catch((e) => console.error("Mijozga kvitansiya:", e.message));
  } else if (req.params.key === "uvix:transactions") {
    notifyExpensesDiff(oldValue, value);
  }
});


app.delete("/api/kv/:key", requireAdmin, (req, res) => {
  if (isInternalKey(req.params.key) || req.params.key === "uvix:employees") return res.status(403).json({ error: "forbidden" });
  deleteStmt.run(req.params.key);
  res.json({ key: req.params.key, deleted: true });
});

app.get("/api/kv", (req, res) => {
  const prefix = req.query.prefix || "";
  const rows = listStmt.all(`${prefix}%`);
  const keys = rows.map((r) => r.key).filter((k) => !isInternalKey(k) && (!isWorker(req.user) || WORKER_READ_KEYS.has(k)));
  res.json({ keys });
});

// Qo'lda "Hoziroq yubor" — Sozlamalar sahifasidagi tugma shu yerni chaqiradi (faqat tizimga kirgan foydalanuvchi uchun)
app.post("/api/backup/send-now", requireAuth, requireAdmin, (req, res) => {
  const st = (() => { try { return JSON.parse(getStmt.get("uvix:settings")?.value || "{}"); } catch { return {}; } })();
  if (!st.telegramBotToken) return res.status(400).json({ error: "telegram_not_configured" });
  backup.sendNow()
    .then((r) => (r.off ? res.status(400).json({ error: "backup_off", message: "Zaxira xabarnomasi o'chirilgan — Sozlamalarda yoqing" }) : r.ok ? res.json({ ok: true }) : res.status(502).json({ error: "send_failed", message: `Zaxira ketmadi: ${r.error}` })))
    .catch((e) => res.status(500).json({ error: "send_failed", message: e.message }));
});

// ---- Tizim holati (faqat admin): baza qayerda, doimiy diskdami, nechta yozuv bor ----
function countKey(key) {
  try {
    const v = JSON.parse(getStmt.get(key)?.value || "[]");
    return Array.isArray(v) ? v.filter((x) => !x?.deletedAt).length : 0;
  } catch { return 0; }
}
function dataCounts() {
  return { orders: countKey("uvix:orders"), transactions: countKey("uvix:transactions"), leads: countKey("uvix:leads"), employees: countKey("uvix:employees") };
}
app.get("/api/system/status", requireAuth, requireAdmin, (req, res) => {
  const lastBackup = (() => { const v = getStmt.get("uvix:lastBackupDate")?.value; try { return JSON.parse(v || "null"); } catch { return v || null; } })();
  res.json({ storage: db.STORAGE, dbPath: db.DB_PATH, counts: dataCounts(), lastBackup, backupError: backup.status().error, photos: photoArchive.status(), backupConfigured: (() => { try { return !!JSON.parse(getStmt.get("uvix:settings")?.value || "{}").telegramBotToken; } catch { return false; } })() });
});

// ---- Zaxiradan tiklash: Telegram'ga kelgan uvix_backup_YYYY-MM-DD.db faylini yuklash ----
const restoreUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, require("os").tmpdir()),
    filename: (req, file, cb) => cb(null, `uvix-restore-${crypto.randomBytes(8).toString("hex")}.db`),
  }),
  limits: { fileSize: 300 * 1024 * 1024, files: 1 },
});
// Katta baza .gz bo'lib keladi (backup.js) — o'sha joyida ochiladi
function unzipBackup(file) {
  const fd = fs.openSync(file, "r");
  const head = Buffer.alloc(2);
  try { fs.readSync(fd, head, 0, 2, 0); } finally { fs.closeSync(fd); }
  if (require("./backup").isGzip(head)) fs.writeFileSync(file, require("zlib").gunzipSync(fs.readFileSync(file), { maxOutputLength: 1024 * 1024 * 1024 }));
}
function readBackupFile(file) {
  const fd = fs.openSync(file, "r");
  const head = Buffer.alloc(16);
  fs.readSync(fd, head, 0, 16, 0);
  fs.closeSync(fd);
  if (head.toString("latin1") !== "SQLite format 3\u0000") throw new Error("Bu fayl UVIX zaxirasi emas (SQLite bazasi emas)");
  const Database = require("better-sqlite3");
  const src = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const hasTable = src.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='kv_store'").get();
    if (!hasTable) throw new Error("Faylda UVIX ma'lumotlari topilmadi");
    const rows = src.prepare("SELECT key, value, updated_at FROM kv_store").all();
    if (!rows.some((r) => r.key === "uvix:employees")) throw new Error("Zaxirada xodimlar ro'yxati yo'q — bu to'liq UVIX zaxirasi emas");
    // Yangi zaxiralarda chat xabarlari alohida jadvalda (eskilarida — uvix:telegramMessages kalitida, o'zi ko'chiriladi)
    const hasChat = src.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='chat_messages'").get();
    rows.chat = hasChat ? src.prepare("SELECT chat_id, data FROM chat_messages").all() : null;
    const hasTeam = src.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='team_messages'").get();
    rows.team = hasTeam ? src.prepare("SELECT id, thread, at, author_id, author, kind, text, file FROM team_messages").all() : null;
    rows.rip = require("./rip-archive").readBackup(src); // eski zaxiralarda yo'q — null
    return rows;
  } finally {
    src.close();
  }
}
function countsOf(rows) {
  const get = (k) => { try { const v = JSON.parse(rows.find((r) => r.key === k)?.value || "[]"); return Array.isArray(v) ? v.filter((x) => !x?.deletedAt).length : 0; } catch { return 0; } };
  return { orders: get("uvix:orders"), transactions: get("uvix:transactions"), leads: get("uvix:leads"), employees: get("uvix:employees") };
}
// 1-qadam: tekshirish (hech narsa o'zgarmaydi) · 2-qadam: ?apply=1 bilan haqiqiy tiklash
app.post("/api/backup/restore", requireAuth, requireAdmin, restoreUpload.single("file"), (req, res) => {
  const file = req.file?.path;
  if (!file) return res.status(400).json({ error: "no_file", message: "Zaxira fayli tanlanmadi" });
  try {
    // Rasmlar arxivi (.zip) — bazaga tegmaydi, faqat yo'q rasmlarni qaytaradi
    const buf4 = Buffer.alloc(4), fd4 = fs.openSync(file, "r");
    try { fs.readSync(fd4, buf4, 0, 4, 0); } finally { fs.closeSync(fd4); }
    if (require("./photo-archive").isZip(buf4)) {
      const apply = req.query.apply === "1";
      return res.json({ ok: true, preview: !apply, photos: photoArchive.restore(fs.readFileSync(file), { apply }) });
    }
    unzipBackup(file);
    const rows = readBackupFile(file);
    const incoming = countsOf(rows);
    if (req.query.apply !== "1") return res.json({ ok: true, preview: true, incoming, current: dataCounts() });
    // Hozirgi holatni ham saqlab qo'yamiz — xato fayl tanlansa, orqaga qaytish mumkin bo'lsin
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const safety = path.join(path.dirname(db.DB_PATH), `uvix.before-restore-${stamp}.db`);
    fs.writeFileSync(safety, db.serialize());
    const insert = db.prepare("INSERT INTO kv_store (key, value, updated_at) VALUES (?, ?, ?)");
    db.transaction(() => {
      // Versiya raqamlari oldingilaridan katta bo'lsin — ochiq brauzerlar o'zgarishni sezsin
      const maxRev = db.prepare("SELECT COALESCE(MAX(rev), 0) AS m FROM kv_store").get().m;
      db.prepare("DELETE FROM kv_store").run();
      for (const r of rows) insert.run(r.key, r.value, r.updated_at || new Date().toISOString());
      db.prepare("UPDATE kv_store SET rev = ?").run(maxRev + 1);
      if (rows.chat) chatStore.replaceAll(rows.chat);
      if (rows.rip) ripArchive.restore(rows.rip); // yo'qlari qaytadi, borlari o'chmaydi
      // Jamoa muhokamasi (eski zaxiralarda yo'q — u holda tegilmaydi)
      if (rows.team) {
        db.prepare("DELETE FROM team_messages").run();
        const ins = db.prepare("INSERT INTO team_messages (id, thread, at, author_id, author, kind, text, file) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
        for (const t of rows.team) ins.run(t.id, t.thread, t.at, t.author_id, t.author, t.kind, t.text, t.file);
      }
    })();
    chatStore.sync();
    dialogsCaches.UVIXPRINT = { at: 0, list: [] }; dialogsCaches.UVONYX = { at: 0, list: [] };
    historySyncedAt.clear();
    const auditRow = getStmt.get("uvix:audit");
    try {
      const audit = auditRow ? JSON.parse(auditRow.value) : [];
      audit.unshift({ id: crypto.randomBytes(6).toString("hex"), who: req.user?.name || "Admin", what: `Baza zaxiradan tiklandi (${req.file.originalname || "fayl"})`, when: new Date().toISOString() });
      upsertStmt.run("uvix:audit", JSON.stringify(audit.slice(0, 500)));
    } catch { /* jurnal ixtiyoriy */ }
    console.log(`Baza zaxiradan tiklandi: ${req.file.originalname}. Oldingi holat: ${safety}`);
    res.json({ ok: true, restored: true, counts: dataCounts() });
  } catch (e) {
    res.status(400).json({ error: "restore_failed", message: e.message });
  } finally {
    fs.unlink(file, () => {});
  }
});

// ---- Android ilova (TWA / PWABuilder) uchun Digital Asset Links ----
// Railway'da: ANDROID_PACKAGE=uz.uvix.app, ANDROID_SHA256=AA:BB:...(bir nechta bo'lsa vergul bilan)
// Shu fayl bo'lmasa, APK ichida yuqorida manzil satri ko'rinib turadi.
app.get("/.well-known/assetlinks.json", (req, res) => {
  const pkg = (process.env.ANDROID_PACKAGE || "").trim();
  const fingerprints = (process.env.ANDROID_SHA256 || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!pkg || !fingerprints.length) return res.status(404).json([]);
  res.json([{
    relation: ["delegate_permission/common.handle_all_urls"],
    target: { namespace: "android_app", package_name: pkg, sha256_cert_fingerprints: fingerprints },
  }]);
});

// ---- (ixtiyoriy) frontend build'ini shu serverdan ham berish uchun ----
const FRONTEND_DIST = path.join(__dirname, "..", "frontend", "dist");
// /assets/ ichidagi fayllar nomida xesh bor (index-AbC123.js) — ular hech qachon o'zgarmaydi,
// shuning uchun brauzer ularni 1 yil keshda saqlaydi. index.html esa har doim yangisi olinadi.
app.use("/assets", express.static(path.join(FRONTEND_DIST, "assets"), { immutable: true, maxAge: "1y", fallthrough: false }));
app.use(express.static(FRONTEND_DIST, {
  setHeaders(res, filePath) {
    if (filePath.endsWith(".html")) res.setHeader("Cache-Control", "no-cache");
  },
}));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.setHeader("Cache-Control", "no-cache");
  // 188: Telegram mini-ilova — alohida yengil sahifa (CRM bundle'siz)
  const page = req.path.startsWith("/tg/") ? "tg.html" : "index.html";
  res.sendFile(path.join(FRONTEND_DIST, page), (err) => {
    if (err) res.status(404).send("Frontend build topilmadi. Avval `npm run build` qiling.");
  });
});

// ==================== Telegram shaxsiy akkaunt (CRM chat) ====================
// ---- Telegram xabarlarini saqlash (takrorlanishsiz) ----
function normalizeTgMessage(m, out) {
  return {
    id: crypto.randomUUID(),
    text: m.text || "", mediaUrl: m.mediaUrl || null, mediaUrlAlt: m.mediaUrlAlt || null, mediaType: m.mediaType || null,
    fileName: m.fileName || null, fileSize: m.fileSize || null,
    lat: m.lat ?? null, lng: m.lng ?? null,
    tgId: m.tgId ?? null, replyToTgId: m.replyToTgId ?? null,
    ...(m.lazy ? { lazy: true } : {}),
    out: !!out, date: m.date || new Date().toISOString(),
  };
}
// Xabarlarni suhbatga qo'shadi (takrorlar — Telegram ID yoki matn+vaqt bo'yicha — tashlanadi); qaytaradi: qo'shilganlar soni
function mergeTgMessages(chatId, incoming) {
  return chatStore.merge(String(chatId), incoming, (m) => normalizeTgMessage(m, m.out));
}

// Lidi yo'q suhbatlar uchun ism/username/telefon (Chatlar ro'yxatida ko'rsatish uchun)
function rememberTgContact(chatId, { name, username, phone }) {
  if (!name || String(name).startsWith("Noma'lum")) return;
  const all = JSON.parse(getStmt.get("uvix:telegramContacts")?.value || "{}");
  const prev = all[chatId] || {};
  const next = { name, username: username || prev.username || "", phone: phone || prev.phone || "" };
  if (prev.name === next.name && prev.username === next.username && prev.phone === next.phone) return;
  all[chatId] = next;
  upsertStmt.run("uvix:telegramContacts", JSON.stringify(all));
}

function handleIncomingTelegramMessage(data) {
  const { chatId, out, fromName, username, phone } = data;
  if (out) {
    // Telefondagi Telegram'dan o'zingiz yozgan xabar. CRM'dan yuborilganlar ham shu yerga keladi —
    // ular avval saqlanib ulgurishi uchun biroz kutamiz, keyin Telegram ID bo'yicha takrorini tashlaymiz.
    setTimeout(async () => {
      try {
        // CRM'dan yuborilgan bo'lsa — allaqachon saqlangan: mazmuni (va fayli) qayta yuklanmaydi
        if (data.tgId != null && chatStore.byTg(String(chatId), data.tgId)) return;
        const content = data.loadContent ? await data.loadContent() : data;
        // Chatlar bo'limi barcha shaxsiy suhbatlarni ko'rsatadi — telefondan yozganingiz ham saqlanadi
        mergeTgMessages(String(chatId), [{ ...content, out: true }]);
      } catch (e) {
        console.error("Chiquvchi Telegram xabarini saqlashda xato:", e.message);
      }
    }, 2500);
    return;
  }
  try {
    mergeTgMessages(String(chatId), [{ ...data, out: false }]);
    try { notifications.fromChat(data); } catch (e) { console.error("Bildirishnoma xatosi:", e.message); }
    // Avtojavob — biroz kutib (menejer o'zi javob berib ulgursa, yuborilmaydi)
    setTimeout(() => { autoReply.onIncoming(String(chatId)).catch((e) => console.error("Avtojavob:", e.message)); }, AUTO_DELAY_MS);

    rememberTgContact(String(chatId), { name: fromName, username, phone });
    // Lid bor bo'lsa — ism hali "Noma'lum" yoki telefon/username bo'sh bo'lsa, yangi ma'lumot bilan to'ldiramiz.
    const leadsRow = getStmt.get("uvix:leads");
    const leads = leadsRow ? JSON.parse(leadsRow.value) : [];
    const existing = leads.find((l) => l.telegramChatId === String(chatId));
    // Yangi odam yozsa lid AVTOMATIK ochilmaydi — suhbat Chatlar bo'limida ko'rinadi,
    // kerak bo'lsa xodim "CRM'ga qo'shish" tugmasi bilan qo'shadi.
    // 184: kassa botida / CRM'da @username yoki telefon bilan ochilgan mijoz kutib turgan bo'lsa — shu yerda bog'lanadi
    if (!existing) { try { if (!chatLink.onIncoming(String(chatId), { username, phone })) cashBotApi.onUnknownChat(String(chatId), { name: fromName }).catch((e) => console.error("Mijozni so'rash:", e.message)); } catch (e) { console.error("Chatga bog'lash:", e.message); } return; }
    {
      let changed = false;
      if ((!existing.customer || existing.customer.startsWith("Noma'lum")) && fromName && !fromName.startsWith("Noma'lum")) {
        existing.customer = fromName;
        changed = true;
      }
      if (!existing.phone && phone) {
        existing.phone = `+${phone}`;
        changed = true;
      }
      if (!existing.telegramUsername && username) {
        existing.telegramUsername = username;
        if (!existing.notes) existing.notes = `Telegram: @${username}`;
        changed = true;
      }
      if (changed) upsertStmt.run("uvix:leads", JSON.stringify(leads));
    }
  } catch (e) {
    console.error("Kiruvchi Telegram xabarini saqlashda xato:", e.message);
  }
}

// "Noma'lum (ID)" bo'lib qolgan lidlarga Telegram'dan haqiqiy ism, username va telefonni yozadi
// Botlar (CardXabar kabi), kanallar va Telegram xizmati bilan yozishmalarni CRM'dan olib tashlaydi.
// Lid faqat avtomatik ochilgan va hech kim tegmagan bo'lsa o'chiriladi.
async function removeBotChats() {
  if (!telegramUserbot.isConnected() && !tgOnyx.isConnected()) return { removedChats: 0, removedLeads: 0 };
  const leads = JSON.parse(getStmt.get("uvix:leads")?.value || "[]");
  const ids = new Set([...chatStore.chatIds(), ...leads.filter((l) => l.telegramChatId).map((l) => String(l.telegramChatId))]);
  const bots = new Set();
  for (const id of ids) {
    try { const t = tgFor(id); if (t.bot.isConnected() && (await t.bot.isBotChat(t.id)) === true) bots.add(id); } catch { /* aniqlab bo'lmadi — tegmaymiz */ }
  }
  if (!bots.size) return { removedChats: 0, removedLeads: 0 };
  const removedChats = chatStore.removeChats((id) => bots.has(id)).chats;
  const freshLeads = JSON.parse(getStmt.get("uvix:leads")?.value || "[]");
  const untouched = (l) => l.createdBy === "Telegram (avtomatik)" && (l.stage || "new") === "new" && !l.orderId && !l.design && !l.print
    && !Number(l.estimatedValue) && !l.manager;
  const kept = freshLeads.filter((l) => !(l.telegramChatId && bots.has(String(l.telegramChatId)) && untouched(l)));
  const removedLeads = freshLeads.length - kept.length;
  if (removedLeads) upsertStmt.run("uvix:leads", JSON.stringify(kept));
  return { removedChats, removedLeads };
}

async function repairUnknownTelegramNames() {
  if (!telegramUserbot.isConnected() && !tgOnyx.isConnected()) return { fixed: 0 };
  const cleaned = await removeBotChats().catch((e) => { console.error("Botlarni tozalashda xato:", e.message); return {}; });
  if (cleaned.removedChats || cleaned.removedLeads) console.log(`Telegram: ${cleaned.removedChats} ta bot suhbati va ${cleaned.removedLeads} ta avtomatik lid olib tashlandi`);
  const leadsRow = getStmt.get("uvix:leads");
  const leads = leadsRow ? JSON.parse(leadsRow.value) : [];
  const targets = leads.filter((l) => l.telegramChatId && (!l.customer || l.customer.startsWith("Noma'lum") || !l.telegramUsername || !l.phone));
  if (!targets.length) return { fixed: 0 };
  const ids = [...new Set(targets.map((l) => String(l.telegramChatId)))];
  const names = {};
  if (telegramUserbot.isConnected()) Object.assign(names, await telegramUserbot.resolveChatNames(ids.filter((i) => !i.startsWith(ONYX))).catch(() => ({})));
  if (tgOnyx.isConnected()) {
    const on = await tgOnyx.resolveChatNames(ids.filter((i) => i.startsWith(ONYX)).map((i) => i.slice(ONYX.length))).catch(() => ({}));
    for (const [k, v] of Object.entries(on)) names[ONYX + k] = v;
  }
  // Oraliqda boshqa o'zgarish bo'lgan bo'lishi mumkin — yangidan o'qib, faqat kerakli maydonlarni yozamiz
  const freshRow = getStmt.get("uvix:leads");
  const fresh = freshRow ? JSON.parse(freshRow.value) : [];
  let fixed = 0;
  for (const l of fresh) {
    const info = l.telegramChatId && names[String(l.telegramChatId)];
    if (!info) continue;
    let changed = false;
    if (!l.customer || l.customer.startsWith("Noma'lum")) { l.customer = info.name; changed = true; }
    if (!l.telegramUsername && info.username) {
      l.telegramUsername = info.username;
      if (!l.notes) l.notes = `Telegram: @${info.username}`;
      changed = true;
    }
    if (!l.phone && info.phone) { l.phone = `+${info.phone}`; changed = true; }
    if (changed) fixed++;
  }
  if (fixed) upsertStmt.run("uvix:leads", JSON.stringify(fresh));
  return { fixed };
}

app.post("/api/telegram-user/refresh-names", requireAuth, requireStaff, async (req, res) => {
  try {
    res.json({ ok: true, ...(await repairUnknownTelegramNames()) });
  } catch (e) {
    res.status(500).json({ error: "refresh_failed", message: e.message });
  }
});

// ---- Telegram sessiyasi: alohida ichki kalitda saqlanadi ----
// Sozlamalar (uvix:settings) brauzerdan butunligicha yoziladi — agar sessiya o'sha yerda tursa, eski ochiq
// sahifa yangi sessiyani eskisi bilan ustidan yozib yuborishi mumkin edi. Shuning uchun uni faqat server yozadi.
const sessionHash = (s) => crypto.createHash("sha256").update(String(s || "")).digest("hex").slice(0, 16);
const tgKeys = (line) => (line === "UVONYX" ? { session: "uvix:tgSession:UVONYX", state: "uvix:tgSessionState:UVONYX" } : { session: "uvix:tgSession", state: "uvix:tgSessionState" });
function readTgState(line) {
  try { return JSON.parse(getStmt.get(tgKeys(line).state)?.value || "{}"); } catch { return {}; }
}
function currentTgSession(settings, line) {
  let stored = null;
  try { stored = JSON.parse(getStmt.get(tgKeys(line).session)?.value || "null"); } catch { /* */ }
  if (stored?.session) return stored.session;
  if (line === "UVONYX") return null;
  // Eski usul: sozlamalarga qo'lda qo'yilgan session string (o'lganligi ma'lum bo'lsa — ishlatmaymiz)
  const legacy = settings?.telegramUserSession;
  if (legacy && readTgState().deadHash !== sessionHash(legacy)) return legacy;
  return null;
}
function readSettings() {
  try { return JSON.parse(getStmt.get("uvix:settings")?.value || "{}"); } catch { return {}; }
}
const tgDeadNotifiedHash = {};
function onTelegramSessionDead(info, line) {
  const settings = readSettings();
  const dead = currentTgSession(settings, line);
  const deadHash = sessionHash(dead);
  upsertStmt.run(tgKeys(line).state, JSON.stringify({ expired: info, deadHash }));
  db.prepare("DELETE FROM kv_store WHERE key = ?").run(tgKeys(line).session);
  if (tgDeadNotifiedHash[line || "UVIXPRINT"] !== deadHash) {
    tgDeadNotifiedHash[line || "UVIXPRINT"] = deadHash;
    notify("system", `⚠️ <b>UVIX: ${line === "UVONYX" ? "UVONYX " : ""}Telegram akkaunt uzildi</b>\n${info.message}\n\nCRM chatlar ishlashi uchun: Sozlamalar → Telegram akkaunt → «Qayta ulash» (QR kod yoki telefon kodi).`);
  }
}
function connectTelegramUserbot(line) {
  const settings = readSettings();
  const session = currentTgSession(settings, line);
  if (!settings?.telegramUserApiId || !settings?.telegramUserApiHash || !session) return Promise.resolve({ ok: false, error: "Telegram akkaunt ulanmagan" });
  const onyx = line === "UVONYX";
  const handler = onyx ? (d) => handleIncomingTelegramMessage({ ...d, chatId: ONYX + d.chatId }) : handleIncomingTelegramMessage;
  return tgByLine(line).connectFromSettings(settings, handler, { session, onSessionDead: (info) => onTelegramSessionDead(info, line), onBotMessage: cardFeed.onBotMessage(onyx ? "UVONYX" : "UVIXPRINT") }).then((r) => {
    if (r.ok) repairUnknownTelegramNames().catch((e) => console.error("Ismlarni tiklashda xato:", e.message));
    if (r.ok) cardFeed.sync(onyx ? "UVONYX" : "UVIXPRINT").catch((e) => console.error("CardXabar tarixini o'qishda xato:", e.message));
    return r;
  });
}

const lineQ = (req) => (req.query?.line === "UVONYX" || req.body?.line === "UVONYX" ? "UVONYX" : null);
app.get("/api/telegram-user/status", requireAuth, requireStaff, (req, res) => {
  // Xodim — o'z yo'nalishi akkaunti; rahbar — ?line=UVONYX bilan ikkinchisi
  const line = req.lineScope === "UVONYX" ? "UVONYX" : req.lineScope ? null : lineQ(req);
  const st = tgByLine(line).getStatus();
  // Server qayta ishga tushgan bo'lsa ham «sessiya tugagan» holati yo'qolmasin
  if ((st.status === "disconnected" || st.status === "error") && !currentTgSession(readSettings(), line)) {
    const { expired } = readTgState(line);
    if (expired) return res.json({ status: "expired", ...expired });
  }
  res.json(st);
});

// ---- Ilovaning o'zidan kirish (QR kod / telefon kodi / 2FA) ----
async function saveLoggedInSession({ session, apiId, apiHash, user }, line) {
  upsertStmt.run(tgKeys(line).session, JSON.stringify({ session, savedAt: new Date().toISOString(), user }));
  upsertStmt.run(tgKeys(line).state, JSON.stringify({}));
  tgDeadNotifiedHash[line || "UVIXPRINT"] = null;
  const settings = readSettings();
  const next = { ...settings, telegramUserApiId: String(apiId), telegramUserApiHash: apiHash, ...(line === "UVONYX" ? {} : { telegramUserPhone: user?.phone || settings.telegramUserPhone || "" }) };
  if (line !== "UVONYX") delete next.telegramUserSession; // endi alohida kalitda
  upsertStmt.run("uvix:settings", JSON.stringify(next));
  const r = await connectTelegramUserbot(line);
  if (!r.ok) throw new Error(r.error || "Ulanib bo'lmadi");
}
function loginCreds(body) {
  const settings = readSettings();
  return { apiId: body?.apiId || settings.telegramUserApiId, apiHash: body?.apiHash || settings.telegramUserApiHash };
}
const loginRoute = (fn) => async (req, res) => {
  try { res.json(await fn(req)); } catch (e) { res.status(400).json({ error: "login_failed", message: e.message }); }
};
// ?line=UVONYX — ikkinchi (UVONYX) akkaunt; aks holda asosiy
const loginOf = (req) => (lineQ(req) === "UVONYX" ? telegramLoginOnyx : telegramLogin);
const onLogin = (req) => { const line = lineQ(req); return (info) => saveLoggedInSession(info, line); };
app.get("/api/telegram-user/login", requireAuth, requireAdmin, (req, res) => res.json(loginOf(req).getState()));
app.post("/api/telegram-user/login/qr", requireAuth, requireAdmin, loginRoute((req) => loginOf(req).startQr({ ...loginCreds(req.body), onSuccess: onLogin(req) })));
app.post("/api/telegram-user/login/phone", requireAuth, requireAdmin, loginRoute((req) => loginOf(req).startPhone({ ...loginCreds(req.body), phone: req.body?.phone, onSuccess: onLogin(req) })));
app.post("/api/telegram-user/login/code", requireAuth, requireAdmin, loginRoute((req) => loginOf(req).submitCode(req.body?.code)));
app.post("/api/telegram-user/login/password", requireAuth, requireAdmin, loginRoute((req) => loginOf(req).submitPassword(req.body?.password)));
app.post("/api/telegram-user/login/cancel", requireAuth, requireAdmin, loginRoute((req) => loginOf(req).cancel()));

// Telegram'dagi shaxsiy suhbatlar ro'yxati — daqiqasiga bir marta yangilanadi (Telegram cheklovlari)
const dialogsCaches = { UVIXPRINT: { at: 0, list: [] }, UVONYX: { at: 0, list: [] } };
async function getDialogsOf(line) {
  const bot = tgByLine(line);
  const cache = dialogsCaches[line];
  if (!bot.isConnected()) return [];
  if (Date.now() - cache.at < 60 * 1000) return cache.list;
  cache.at = Date.now();
  try {
    const raw = await bot.listPrivateDialogs(300);
    cache.list = line === "UVONYX" ? raw.map((d) => ({ ...d, chatId: ONYX + d.chatId })) : raw;
    // Ismlarni eslab qolamiz — Telegram uzilib qolsa ham ro'yxatda ism turadi
    const contacts = JSON.parse(getStmt.get("uvix:telegramContacts")?.value || "{}");
    let changed = false;
    for (const d of cache.list) {
      if (!d.name || d.name.startsWith("Noma'lum")) continue;
      const c = contacts[d.chatId];
      if (!c || c.name !== d.name || c.username !== d.username || c.phone !== d.phone) {
        contacts[d.chatId] = { name: d.name, username: d.username, phone: d.phone };
        changed = true;
      }
    }
    if (changed) upsertStmt.run("uvix:telegramContacts", JSON.stringify(contacts));
  } catch (e) {
    console.error("Telegram suhbatlar ro'yxatini olishda xato:", e.message);
    cache.at = Date.now() - 45 * 1000; // 15 soniyadan keyin qayta urinamiz
  }
  return cache.list;
}
// Papkalar uchun — faqat asosiy akkaunt
const getPrivateDialogs = () => getDialogsOf("UVIXPRINT");
async function getAllDialogs() {
  const [a, b] = await Promise.all([getDialogsOf("UVIXPRINT"), getDialogsOf("UVONYX")]);
  return [...a, ...b];
}

// Telegram papkalari (chap panel) — Telegram'dagidek; daqiqasiga bir marta yangilanadi
require("./tg-folders").registerTgFolders(app, { requireAuth, requireStaff, userbot: telegramUserbot, getDialogs: getPrivateDialogs });

app.get("/api/telegram-user/chats", requireAuth, requireStaff, async (req, res) => {
  let dialogs = [];
  try {
    dialogs = await Promise.race([getAllDialogs(), new Promise((r) => setTimeout(() => r([...dialogsCaches.UVIXPRINT.list, ...dialogsCaches.UVONYX.list]), 8000))]);
  } catch { /* saqlangan xabarlar bilan davom etamiz */ }
  const summaries = chatStore.summaries();
  const lastSeen = JSON.parse(getStmt.get("uvix:telegramLastSeen")?.value || "{}");
  const contacts = JSON.parse(getStmt.get("uvix:telegramContacts")?.value || "{}");
  const chatMeta = JSON.parse(getStmt.get("uvix:chatMeta")?.value || "{}");
  const byId = new Map();
  for (const [chatId, { recent: msgs, lastIn }] of summaries) {
    if (!msgs.length) continue;
    const last = msgs[msgs.length - 1];
    const unread = !!(lastIn && (!lastSeen[chatId] || new Date(lastIn) > new Date(lastSeen[chatId])));
    // Avtojavob «javob berildi» deb hisoblanmaydi: holat oxirgi haqiqiy xabardan, matn — «🤖 …»
    const real = require("./auto-reply").lastReal(msgs) || last;
    byId.set(chatId, last?.auto
      ? { chatId, lastText: `🤖 ${previewText(last)}`, lastOut: !!real.out, lastDate: real.date || null, autoReplied: last.auto, autoDate: last.date, unread }
      : { chatId, lastText: previewText(last), lastOut: !!last?.out, lastDate: last?.date || null, unread });
  }
  for (const d of dialogs) {
    const cur = byId.get(d.chatId);
    // Avtojavobning o'zi Telegram'da «oxirgi xabar» bo'lib turadi — undan keyingisi bo'lsagina yangi deb olamiz
    const dialogNewer = !cur || new Date(d.lastDate || 0) > new Date((cur.autoDate ? Math.max(Date.parse(cur.autoDate), Date.parse(cur.lastDate || 0)) + 5000 : Date.parse(cur.lastDate || 0)) || 0);
    const seen = lastSeen[d.chatId];
    const dialogUnread = d.unreadCount > 0 && !d.lastOut && (!seen || new Date(d.lastDate || 0) > new Date(seen));
    byId.set(d.chatId, {
      chatId: d.chatId,
      lastText: dialogNewer ? d.lastText : cur.lastText,
      lastOut: dialogNewer ? d.lastOut : cur.lastOut,
      lastDate: dialogNewer ? d.lastDate : cur.lastDate,
      unread: cur ? cur.unread || dialogUnread : dialogUnread,
      ...(!dialogNewer && cur?.autoReplied ? { autoReplied: cur.autoReplied } : {}),
    });
  }
  const chats = [...byId.values()].map((c) => {
    const info = contacts[c.chatId];
    const out = info ? { ...c, name: info.name, username: info.username || "", phone: info.phone || "" } : c;
    const withLine = { ...out, line: chatLineOf(c.chatId), channel: "telegram" };
    return !out.lastOut && require("./chat-tools").noReplyCovers(chatMeta[c.chatId], out.lastDate) ? { ...withLine, noReply: true } : withLine;
  }).filter((c) => chatAllowed(req, c.chatId));
  chats.sort((a, b) => new Date(b.lastDate || 0) - new Date(a.lastDate || 0));
  res.json({ chats });
});

// Suhbatni CRM'ga lid sifatida qo'lda qo'shish
app.post("/api/telegram-user/create-lead", requireAuth, requireStaff, async (req, res) => {
  const chatId = String(req.body?.chatId || "").slice(0, 64);
  if (!/^(on:)?-?\d+$/.test(chatId)) return res.status(400).json({ error: "missing_chatId" });
  if (!chatAllowed(req, chatId)) return res.status(404).json({ error: "not_found" });
  const leads = JSON.parse(getStmt.get("uvix:leads")?.value || "[]");
  const existing = leads.find((l) => String(l.telegramChatId) === chatId);
  if (existing) return res.json({ ok: true, lead: existing, existed: true });
  let info = JSON.parse(getStmt.get("uvix:telegramContacts")?.value || "{}")[chatId] || null;
  try {
    const tg = tgFor(chatId);
    const live = await tg.bot.describeChat(tg.id);
    if (live?.bot) return res.status(400).json({ error: "is_bot", message: "Botni CRM'ga qo'shib bo'lmaydi" });
    if (live?.known) info = { name: live.name, username: live.username, phone: live.phone };
  } catch { /* saqlangan ma'lumot bilan davom etamiz */ }
  const username = info?.username || "";
  const lead = {
    id: crypto.randomUUID(),
    customer: info?.name || `Noma'lum (${chatId})`,
    phone: info?.phone ? `+${String(info.phone).replace(/^\+/, "")}` : "",
    source: "Telegram",
    estimatedValue: 0,
    manager: "",
    notes: username ? `Telegram: @${username}` : "",
    stage: "new",
    orderId: null,
    telegramChatId: chatId,
    telegramUsername: username,
    line: chatLineOf(chatId),
    createdBy: req.user?.name || "Xodim",
    createdAt: new Date().toISOString(),
  };
  const fresh = JSON.parse(getStmt.get("uvix:leads")?.value || "[]");
  if (fresh.some((l) => String(l.telegramChatId) === chatId)) return res.json({ ok: true, lead: fresh.find((l) => String(l.telegramChatId) === chatId), existed: true });
  fresh.unshift(lead);
  upsertStmt.run("uvix:leads", JSON.stringify(fresh));
  res.json({ ok: true, lead });
});

app.post("/api/telegram-user/mark-read", requireAuth, requireStaff, (req, res) => {
  const { chatId } = req.body || {};
  if (!chatId) return res.status(400).json({ error: "missing_chatId" });
  if (!chatAllowed(req, chatId)) return res.status(404).json({ error: "not_found", message: "Suhbat topilmadi" });
  const seenRow = getStmt.get("uvix:telegramLastSeen");
  const lastSeen = seenRow ? JSON.parse(seenRow.value) : {};
  lastSeen[chatId] = new Date().toISOString();
  upsertStmt.run("uvix:telegramLastSeen", JSON.stringify(lastSeen));
  res.json({ ok: true });
});

app.post("/api/telegram-user/connect", requireAuth, requireAdmin, async (req, res) => {
  const result = await connectTelegramUserbot(lineQ(req));
  if (result.ok) res.json({ ok: true });
  else res.status(400).json({ error: "connect_failed", message: result.error });
});

app.post("/api/telegram-user/disconnect", requireAuth, requireAdmin, async (req, res) => {
  await tgByLine(lineQ(req)).disconnect();
  res.json({ ok: true });
});

// Suhbat ochilganda Telegram'dan so'nggi xabarlar tortib olinadi (telefondan yozganlaringiz ham).
// Bir suhbat uchun daqiqasiga ko'pi bilan bir marta — Telegram cheklovlariga rioya qilish uchun.
// Saqlash muddatidan (standart 30 kun) eskilari serverga YOZILMAYDI — buyurtmali chat bundan mustasno.
const historySyncedAt = new Map();
const PAGE = 50;
const keepable = (keep) => (m) => keep.linked || String(m.date || "") >= keep.cutoff;
async function syncChatHistory(chatId) {
  const tg = tgFor(chatId);
  if (!tg.bot.isConnected()) return;
  const known = chatStore.tgIds(chatId);
  const last = historySyncedAt.get(chatId) || 0;
  // Saqlangan xabar yo'q bo'lsa (yangi suhbat) — kutmasdan darhol olamiz
  if (known.size && Date.now() - last < 60 * 1000) return;
  historySyncedAt.set(chatId, Date.now());
  const { messages } = await tg.bot.fetchHistory(tg.id, { limit: 50, knownTgIds: known });
  const fresh = messages.filter(keepable(chatHistory.keepInfo(chatId)));
  if (fresh.length) mergeTgMessages(chatId, fresh);
}
// Chat ochilganda: so'nggi 50 ta xabar (butun tarix emas). hasOlder — serverda yana bor (yoki buyurtmali chat: Telegram'dan
// olib saqlanadi); peek — serverdagisi tugadi, eskisini Telegram'dan faqat KO'RISH mumkin («↑ Eskisini ko'rish»).
const canPeek = (chatId) => tgFor(chatId).bot.isConnected() && !noOlder.has(chatId);
function pageFlags(chatId, first, keep) {
  const more = first ? chatStore.countBefore(chatId, first) > 0 : false;
  const tg = canPeek(chatId) && (!first || !Number.isInteger(first.tgId) || first.tgId > 1);
  return { hasOlder: more || (keep.linked && tg), peek: !more && !keep.linked && tg };
}
app.get("/api/telegram-user/messages/:chatId", requireAuth, requireStaff, async (req, res) => {
  const chatId = String(req.params.chatId).slice(0, 64);
  if (!chatAllowed(req, chatId)) return res.status(404).json({ error: "not_found", message: "Suhbat topilmadi" });
  try {
    await Promise.race([syncChatHistory(chatId), new Promise((r) => setTimeout(r, 8000))]);
  } catch (e) {
    console.error("Suhbat tarixini olishda xato:", e.message);
  }
  const keep = chatHistory.keepInfo(chatId);
  const list = chatStore.list(chatId, { limit: PAGE });
  res.json({ messages: list, ...pageFlags(chatId, list[0], keep), keep });
});

// Yuqoriga aylantirganda — eskiroq xabarlar: avval serverdagisi (50 tadan), tugasa — Telegram'dan.
// Telegram'dagi muddatdan eski xabarlar faqat ko'rsatiladi (peek: true, fayllari bosilganda olinadi), saqlanmaydi.
// Javob — FAQAT yangi bo'lak (eskisi birinchi); brauzer uni ro'yxat boshiga qo'shadi.
const olderInFlight = new Map();
const noOlder = new Set(); // boshigacha yuklangan suhbatlar
app.get("/api/telegram-user/messages/:chatId/older", requireAuth, requireStaff, async (req, res) => {
  const chatId = String(req.params.chatId).slice(0, 64);
  const limit = Math.min(60, Math.max(10, parseInt(req.query.limit, 10) || 40));
  if (!chatAllowed(req, chatId)) return res.status(404).json({ error: "not_found", message: "Suhbat topilmadi" });
  const keep = chatHistory.keepInfo(chatId);
  const cursor = req.query.beforeDate ? { date: String(req.query.beforeDate), id: String(req.query.beforeId || "") } : null;
  if (cursor && req.query.src !== "tg") {
    const chunk = chatStore.list(chatId, { limit, before: cursor });
    if (chunk.length) { const f = pageFlags(chatId, chunk[0], keep); return res.json({ messages: chunk, hasMore: f.hasOlder, peek: f.peek }); }
  }
  const tg = tgFor(chatId);
  if (!tg.bot.isConnected()) return res.json({ messages: [], hasMore: false, peek: false });
  const ids = chatStore.tgIds(chatId);
  const known = [...ids].filter((x) => Number.isInteger(x) && x > 0);
  const before = parseInt(req.query.beforeTg, 10) || (known.length ? Math.min(...known) : 0);
  if (before === 1) { noOlder.add(chatId); return res.json({ messages: [], hasMore: false, peek: false }); }
  const key = `${chatId}:${before}:${keep.linked ? 1 : 0}`;
  try {
    if (!olderInFlight.has(key)) {
      olderInFlight.set(key, tg.bot.fetchHistory(tg.id, { limit, offsetId: before, knownTgIds: ids, noDownload: !keep.linked }).finally(() => olderInFlight.delete(key)));
    }
    const { messages, hasMore } = await olderInFlight.get(key);
    if (!hasMore) noOlder.add(chatId);
    const ok = keepable(keep);
    const out = messages.map((m) => {
      const n = normalizeTgMessage(m, m.out);
      return ok(n) ? n : { ...n, id: `peek-${n.tgId ?? n.id}`, peek: true };
    });
    const save = out.filter((m) => !m.peek);
    if (save.length) chatStore.merge(chatId, save);
    res.json({ messages: out, hasMore: keep.linked && hasMore, peek: !keep.linked && hasMore });
  } catch (e) {
    res.status(500).json({ error: "history_failed", message: e.message });
  }
});

// ---- Chatdan yuborish: matn, rasm, ovozli xabar, joylashuv, reaksiya ----
const tgAudio = require("./audio");
function previewText(m) {
  if (!m) return "";
  if (m.mediaType === "photo") return m.text ? `📷 ${m.text}` : "📷 Rasm";
  if (m.mediaType === "voice") return "🎤 Ovozli xabar";
  if (m.mediaType === "location") return "📍 Joylashuv";
  if (m.mediaType === "video") return m.text ? `🎥 ${m.text}` : "🎥 Video";
  if (m.mediaType === "document") return `📎 ${m.fileName || "Hujjat"}`;
  return m.text || "";
}
function storeOutgoing(chatId, msg) {
  // Telegram shu xabarni "yangi xabar" sifatida ham yuborgan bo'lishi mumkin — takrorlamaymiz
  const existing = msg.tgId != null ? chatStore.byTg(chatId, msg.tgId) : null;
  if (existing) return chatStore.update(chatId, existing.id, (m) => { Object.assign(m, msg, { id: existing.id, out: true }); });
  return chatStore.insert(chatId, { id: crypto.randomUUID(), out: true, date: new Date().toISOString(), text: "", mediaUrl: null, mediaType: null, ...msg });
}
const validChatId = (v) => typeof v === "string" || typeof v === "number" ? String(v).length > 0 && String(v).length < 64 : false;
const replyOpt = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : undefined);

app.post("/api/telegram-user/send", requireAuth, requireStaff, requirePerm("chats.reply"), async (req, res) => {
  const { chatId, text, replyToTgId } = req.body || {};
  if (!validChatId(chatId) || !text || typeof text !== "string") return res.status(400).json({ error: "missing_fields" });
  if (!chatAllowed(req, chatId)) return res.status(404).json({ error: "not_found", message: "Suhbat topilmadi" });
  try {
    const { tgId } = await tgFor(chatId).bot.sendMessage(tgFor(chatId).id, text, { replyTo: replyOpt(replyToTgId) });
    const message = storeOutgoing(String(chatId), { text, tgId, replyToTgId: replyOpt(replyToTgId) || null });
    res.json({ ok: true, message });
  } catch (e) {
    res.status(500).json({ error: "send_failed", message: e.message });
  }
});

// Rasm yoki ovozli xabar (multipart: file, chatId, kind=photo|voice, caption, replyToTgId)
const chatUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOADS_DIR),
    filename: (req, file, cb) => {
      const ext = (path.extname(file.originalname) || "").toLowerCase().replace(/[^a-z0-9.]/g, "");
      cb(null, `${crypto.randomBytes(12).toString("hex")}${ext || ".bin"}`);
    },
  }),
  limits: { fileSize: 50 * 1024 * 1024, files: 1 }, // video/hujjat 50 MB gacha (rasm va ovoz — 15 MB, pastda tekshiriladi)
});
app.post("/api/telegram-user/send-media", requireAuth, requireStaff, requirePerm("chats.reply"), (req, res) => {
  chatUpload.single("file")(req, res, async (err) => {
    if (err) return res.status(400).json({ error: "upload_failed", message: err.message });
    const f = req.file;
    const { chatId, kind, caption, replyToTgId } = req.body || {};
    if (!f || !validChatId(chatId) || !["photo", "video", "document", "voice"].includes(kind)) {
      if (f) fs.unlink(f.path, () => {});
      return res.status(400).json({ error: "missing_fields" });
    }
    if (!chatAllowed(req, chatId)) { fs.unlink(f.path, () => {}); return res.status(404).json({ error: "not_found", message: "Suhbat topilmadi" }); }
    const cleanup = [];
    try {
      const replyTo = replyOpt(replyToTgId);
      // Brauzer fayl nomini latin1 qilib yuboradi — o'zbekcha/ruscha nomlar buzilmasligi uchun tiklaymiz
      const originalName = Buffer.from(f.originalname || "fayl", "latin1").toString("utf8").replace(/[\r\n\\/]/g, "_").slice(0, 150);
      if ((kind === "photo" || kind === "voice") && f.size > 15 * 1024 * 1024) throw new Error("Fayl 15 MB dan katta");
      if (kind === "video") {
        if (!f.mimetype.startsWith("video/")) throw new Error("Video fayli kutilgan edi");
        const { tgId } = await tgFor(chatId).bot.sendVideo(tgFor(chatId).id, f.path, { caption, replyTo });
        const message = storeOutgoing(String(chatId), { text: caption || "", mediaType: "video", mediaUrl: `/api/photos/${f.filename}`, fileName: originalName, fileSize: f.size, tgId, replyToTgId: replyTo || null });
        return res.json({ ok: true, message });
      }
      if (kind === "document") {
        const { tgId } = await tgFor(chatId).bot.sendDocument(tgFor(chatId).id, f.path, { fileName: originalName, caption, replyTo });
        const message = storeOutgoing(String(chatId), { text: caption || "", mediaType: "document", mediaUrl: `/api/photos/${f.filename}`, fileName: originalName, fileSize: f.size, tgId, replyToTgId: replyTo || null });
        return res.json({ ok: true, message });
      }
      if (kind === "photo") {
        if (!f.mimetype.startsWith("image/")) throw new Error("Rasm fayli kutilgan edi");
        const { tgId } = await tgFor(chatId).bot.sendPhoto(tgFor(chatId).id, f.path, { caption, replyTo });
        const message = storeOutgoing(String(chatId), { text: caption || "", mediaType: "photo", mediaUrl: `/api/photos/${f.filename}`, tgId, replyToTgId: replyTo || null });
        return res.json({ ok: true, message });
      }
      // Ovoz: Telegram uchun OGG/Opus, CRM'da ijro uchun M4A
      const base = path.join(UPLOADS_DIR, path.parse(f.filename).name);
      let sendPath = f.path;
      const ogg = await tgAudio.toTelegramVoice(f.path, `${base}.ogg`).catch((e) => { console.error("Ovozni o'girishda xato:", e.message); return null; });
      if (ogg) sendPath = ogg; // OGG'ni o'chirmaymiz — CRM'da ham ijro uchun ishlatiladi
      const duration = tgAudio.probeDuration(sendPath);
      const { tgId } = await tgFor(chatId).bot.sendVoice(tgFor(chatId).id, sendPath, { replyTo, duration });
      // Ikki format: M4A (iPhone Safari) + OGG/asl yozuv (qolgan brauzerlar)
      const m4a = await tgAudio.toPlayableM4a(f.path, `${base}.m4a`).catch(() => null);
      const altName = ogg ? path.basename(ogg) : f.filename;
      if (ogg) cleanup.push(f.path);
      const message = storeOutgoing(String(chatId), {
        mediaType: "voice",
        mediaUrl: `/api/photos/${m4a ? path.basename(m4a) : altName}`,
        mediaUrlAlt: m4a ? `/api/photos/${altName}` : null,
        duration, tgId, replyToTgId: replyTo || null,
      });
      res.json({ ok: true, message });
    } catch (e) {
      fs.unlink(f.path, () => {});
      res.status(500).json({ error: "send_failed", message: e.message });
    } finally {
      cleanup.forEach((p) => fs.unlink(p, () => {}));
    }
  });
});

app.post("/api/telegram-user/send-location", requireAuth, requireStaff, requirePerm("chats.reply"), async (req, res) => {
  const { chatId, lat, lng, replyToTgId } = req.body || {};
  const la = Number(lat), lo = Number(lng);
  if (!validChatId(chatId) || !Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) {
    return res.status(400).json({ error: "bad_location", message: "Joylashuv noto'g'ri" });
  }
  if (!chatAllowed(req, chatId)) return res.status(404).json({ error: "not_found", message: "Suhbat topilmadi" });
  try {
    const { tgId } = await tgFor(chatId).bot.sendLocation(tgFor(chatId).id, la, lo, { replyTo: replyOpt(replyToTgId) });
    const message = storeOutgoing(String(chatId), { mediaType: "location", lat: la, lng: lo, tgId, replyToTgId: replyOpt(replyToTgId) || null });
    res.json({ ok: true, message });
  } catch (e) {
    res.status(500).json({ error: "send_failed", message: e.message });
  }
});

// Reaksiya: emoji — qo'yish, null — olib tashlash
const ALLOWED_REACTIONS = new Set(["👍", "❤", "🔥", "😁", "😢", "🙏", "👌"]);
app.post("/api/telegram-user/react", requireAuth, requireStaff, requirePerm("chats.reply"), async (req, res) => {
  const { chatId, messageId, emoji } = req.body || {};
  if (!validChatId(chatId) || !messageId || (emoji && !ALLOWED_REACTIONS.has(emoji))) return res.status(400).json({ error: "bad_request" });
  if (!chatAllowed(req, chatId)) return res.status(404).json({ error: "not_found", message: "Suhbat topilmadi" });
  const msg = chatStore.get(chatId, messageId);
  if (!msg) return res.status(404).json({ error: "not_found" });
  if (!msg.tgId) return res.status(409).json({ error: "no_tg_id", message: "Bu eski xabarga reaksiya qo'yib bo'lmaydi" });
  try {
    await tgFor(chatId).bot.sendReaction(tgFor(chatId).id, msg.tgId, emoji || null);
    // Yangidan o'qib yozamiz (oraliqda yangi xabar kelgan bo'lishi mumkin)
    chatStore.update(chatId, messageId, (m) => { m.myReaction = emoji || null; });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: "react_failed", message: e.message });
  }
});

// Server o'chirilayotganda (deploy, qayta ishga tushirish) Telegram'dan to'g'ri uzilamiz —
// eski va yangi server bir vaqtda bitta sessiyada o'tirib qolmasin (Telegram buni yoqtirmaydi va kalitni o'chiradi).
let shuttingDown = false;
function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} — server to'xtatilmoqda...`);
  const force = setTimeout(() => process.exit(0), 4000);
  force.unref?.();
  Promise.allSettled([telegramUserbot.disconnect(), tgOnyx.disconnect(), tgCard.disconnect(), telegramLogin.cancel(), telegramLoginOnyx.cancel(), telegramLoginCard.cancel()]).finally(() => process.exit(0));
}
// Ushlanmagan server xatolari ham «So'nggi xatolar»ga yoziladi va adminga xabar boradi
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err?.type === "entity.too.large") return res.status(413).json({ error: "too_large", message: "Ma'lumot juda katta" });
  if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "invalid_json" });
  console.error("Server xatosi:", req.method, req.path, err);
  try { errorReports.record({ message: `${err?.name || "Error"}: ${err?.message || err}`, stack: err?.stack, src: "server", url: `${req.method} ${req.path}`, user: req.user?.name || null }); } catch { /* */ }
  res.status(500).json({ error: "server_error", message: "Serverda xato — administrator xabardor qilindi" });
});
process.on("unhandledRejection", (e) => {
  console.error("Ushlanmagan xato (promise):", e);
  try { errorReports.record({ message: `${e?.name || "Error"}: ${e?.message || e}`, stack: e?.stack, src: "server", url: "promise" }); } catch { /* */ }
});
process.on("uncaughtException", (e) => {
  console.error("Ushlanmagan xato:", e);
  try { errorReports.record({ message: `${e?.name || "Error"}: ${e?.message || e}`, stack: e?.stack, src: "server", url: "process" }); } catch { /* */ }
  setTimeout(() => process.exit(1), 1500); // Telegram xabari ketib ulgursin; Railway qayta ishga tushiradi
});
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

app.listen(PORT, () => {
  console.log(`UVIX backend http://localhost:${PORT} da ishga tushdi`);
  console.log(`Baza fayli: ${db.DB_PATH}`);
  console.log(`Autentifikatsiya: YOQILGAN (barcha /api/kv/* yo'llari token talab qiladi)`);

  // Agar Telegram shaxsiy akkaunt sozlamalari saqlangan bo'lsa, server ishga tushganda
  // avtomatik ulanishga harakat qilamiz (qo'lda qayta ulash shart bo'lmasligi uchun)
  try {
    connectTelegramUserbot().then((r) => {
      if (r.ok) console.log("Telegram shaxsiy akkaunt: ulandi");
      else if (r.expired) console.log("Telegram shaxsiy akkaunt: sessiya tugagan — Sozlamalardan qayta ulang");
      else console.log("Telegram shaxsiy akkaunt:", r.error);
    });
    connectTelegramUserbot("UVONYX").then((r) => { if (r.ok) console.log("UVONYX Telegram akkaunt: ulandi"); });
    cardFeed.connectCard().then((r) => { if (r.ok) console.log("Karta uchun Telegram akkaunt: ulandi"); }).catch((e) => console.error("Karta akkaunti:", e.message));
  } catch (e) {
    console.error("Telegram avto-ulanish xatosi:", e.message);
  }
});
