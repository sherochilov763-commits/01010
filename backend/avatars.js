// avatars.js — mijozlarning Telegram profil rasmi (kichik, ~160px).
//  • Rasm Telegram akkaunt (userbot) orqali bir marta olinadi va diskda saqlanadi (bazaning yonida, avatars/).
//  • Kuniga bir marta yangilanadi; rasmi yo'q / yashirilganlar ham bir kunga eslab qolinadi (bekorga so'ramaslik uchun).
//  • Olish navbat bilan, bittadan (Telegram cheklovi — FLOOD — tushmasligi uchun).
//  • Fayl nomi chatId'dan maxfiy kalit bilan yasaladi — taxmin qilib bo'lmaydi (<img> header yubora olmaydi).
// Jadval: uvix:avatars = { [chatId]: { f: "av….jpg" | null, at: ms } }

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const KEY = "uvix:avatars";
const DAY = 24 * 60 * 60 * 1000;
const okChat = (id) => /^(on:)?-?\d{1,20}$/.test(String(id || ""));

function createAvatars({ dir, read, write, fetchPhoto, secret = "uvix", now = () => Date.now(), gapMs = 400, retryMs = 10 * 60 * 1000 }) {
  const fileOf = (chatId) => `av${crypto.createHmac("sha1", String(secret)).update(String(chatId)).digest("hex").slice(0, 24)}.jpg`;
  const urlOf = (rec) => (rec && rec.f ? `/api/avatars/${rec.f}?v=${Math.floor(rec.at / 1000).toString(36)}` : null);
  let meta = null;
  const load = () => (meta || (meta = read(KEY, {}) || {}));
  const save = () => write(KEY, meta);

  const queue = [];
  const queued = new Set();
  const failed = new Map(); // chatId -> vaqt (xato bo'lsa birozdan keyin qayta)
  let busy = false;
  let pauseUntil = 0;

  async function fetchOne(chatId) {
    let buf = null;
    try {
      buf = await fetchPhoto(chatId);
    } catch (e) {
      const m = String(e?.errorMessage || e?.message || "");
      const flood = m.match(/FLOOD_WAIT_?(\d+)|wait of (\d+) seconds/i);
      if (flood) pauseUntil = now() + (Number(flood[1] || flood[2]) + 1) * 1000;
      failed.set(chatId, now());
      return;
    }
    const m = load();
    if (buf && buf.length) {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const f = fileOf(chatId);
      fs.writeFileSync(path.join(dir, f), buf);
      m[chatId] = { f, at: now() };
    } else {
      const old = m[chatId];
      if (old && old.f) { try { fs.unlinkSync(path.join(dir, old.f)); } catch { /* yo'q */ } }
      m[chatId] = { f: null, at: now() };
    }
    save();
  }

  async function pump() {
    if (busy) return;
    busy = true;
    try {
      while (queue.length) {
        const wait = pauseUntil - now();
        if (wait > 0) await new Promise((r) => setTimeout(r, Math.min(wait, 60000)));
        const id = queue.shift();
        queued.delete(id);
        await fetchOne(id);
        if (gapMs) await new Promise((r) => setTimeout(r, gapMs));
      }
    } finally {
      busy = false;
    }
  }

  function enqueue(id) {
    if (queued.has(id)) return;
    const f = failed.get(id);
    if (f && now() - f < retryMs) return;
    queued.add(id);
    queue.push(id);
  }

  // ids → { id: url | null }; yangilash kerak bo'lganlar navbatga qo'yiladi, `pending` — hali so'ralmaganlar
  function lookup(ids) {
    const m = load();
    const out = {};
    const pending = [];
    for (const raw of ids) {
      const id = String(raw);
      if (!okChat(id)) continue;
      const rec = m[id];
      if (rec && rec.f && !fs.existsSync(path.join(dir, rec.f))) { delete m[id]; }
      const r = m[id];
      out[id] = urlOf(r);
      if (!r || now() - r.at > DAY) {
        enqueue(id);
        if (!r) pending.push(id);
      }
    }
    if (queue.length) pump().catch(() => {});
    return { avatars: out, pending };
  }

  const pathOf = (file) => {
    const f = String(file || "");
    if (!/^av[0-9a-f]{24}\.jpg$/.test(f)) return null;
    const p = path.join(dir, f);
    return fs.existsSync(p) ? p : null;
  };

  const idle = () => !busy && !queue.length;
  return { lookup, pathOf, fileOf, idle, pump };
}

function registerAvatars(app, { avatars, requireAuth, requireStaff }) {
  const lineOk = (req, id) => !req.lineScope || (String(id).startsWith("on:") ? "UVONYX" : "UVIXPRINT") === req.lineScope;
  app.post("/api/chat-avatars", requireAuth, requireStaff, (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 300).map(String).filter((id) => okChat(id) && lineOk(req, id)) : [];
    res.json(avatars.lookup(ids));
  });
  // <img> uchun — header'siz; nom taxmin qilib bo'lmaydi
  app.get("/api/avatars/:file", (req, res) => {
    const p = avatars.pathOf(req.params.file);
    if (!p) return res.status(404).json({ error: "not_found" });
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "private, max-age=604800, immutable");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.sendFile(p);
  });
}

module.exports = { createAvatars, registerAvatars, KEY };
