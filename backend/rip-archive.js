// rip-archive.js — «RIP Arxiv» bo'limi: RIP kompyuteridagi «UVIX RIP Arxiv» dasturining «RIP hisobot» Excel fayli
// CRM'ga yuklanadi; har bir PRN ish (nomi, kichik rasmi, eni × bo'yi mm, m², sana, DPI) shu yerda saqlanadi.
//
// Qoidalar (tasdiqlangan eskiz, 2026-12-20):
//   • Excel faylni brauzer o'qiydi (rasmlarni kichraytiradi), server faqat tayyor qatorlarni qabul qiladi.
//   • Bir ish ikki marta qo'shilmaydi: kalit — nomi + sana (daqiqagacha) + eni + bo'yi.
//   • Yuklangan ish HECH QACHON o'chirilmaydi (o'chirish yo'li yo'q).
//   • «Bog'lash» — qo'lda: buyurtmaga yoki Telegram chatga. Rasm o'xshatish, foizlar yo'q.
//   • Belgilar: «Qayta RIP» (bir xil nom + o'lcham takrorlansa — taklif, foydalanuvchi tasdiqlaydi) va «Brak» (qo'lda).
//     Oylik brak m² va % — jami chop etilgan m² dan; Qayta RIP jamiga qo'shilmaydi.
//     Namuna (obrazets) — alohida belgi: asosiy m² ga kirmaydi, o'z m² bilan ko'rinadi (brak ham shunday).
//
// Jadvallar: rip_jobs, rip_imports. Rasmlar — uploads/rip<24 hex>.jpg (/api/photos orqali ko'rinadi;
// fayl nomi rip_jobs jadvalida turgani uchun «Chat fayllari» tozalashida «biriktirilgan» hisoblanadi).
// Huquqlar: rip.view — ko'rish, rip.edit — yuklash, bog'lash, belgilash.

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const MAX_ROWS_PER_CALL = 60;
const MAX_THUMB = 400 * 1024;
const NAME_MAX = 200;

const clip = (s, n) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const num = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n < 100000 ? Math.round(n) : 0; };
// Sana — mahalliy (Toshkent) vaqt, «YYYY-MM-DDTHH:MM»
const AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const normName = (s) => clip(s, NAME_MAX).toLowerCase().replace(/\s+/g, " ");
const sizeKey = (name, w, h) => `${normName(name)}|${w}|${h}`;
const rowKey = (name, at, w, h) => `${normName(name)}|${at}|${w}|${h}`;
// PRN'ning «.prn.bmp» nusxasi va rasmlar ham saqlanadi (format filtri uchun), lekin Qayta RIP taklifi faqat PRN uchun
const isPrn = (name) => !/\.(bmp|tiff?|jpe?g|png|webp)$/i.test(String(name || "").trim());
const LINES = ["UVIXPRINT", "UVONYX"];
const orderLine = (o) => (o?.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT");
const m2Of = (w, h) => Math.round((w * h) / 1e6 * 10000) / 10000;

function createRipArchive({ db, uploadsDir, now = () => new Date() }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS rip_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ukey TEXT NOT NULL UNIQUE,
      skey TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      at TEXT NOT NULL,
      w INTEGER NOT NULL DEFAULT 0,
      h INTEGER NOT NULL DEFAULT 0,
      m2 REAL NOT NULL DEFAULT 0,
      dpi TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      thumb TEXT,
      import_id INTEGER,
      created_at TEXT NOT NULL,
      qayta INTEGER,
      brak INTEGER NOT NULL DEFAULT 0,
      link TEXT,
      updated_at TEXT
    );
    CREATE INDEX IF NOT EXISTS rip_jobs_at ON rip_jobs(at);
    CREATE INDEX IF NOT EXISTS rip_jobs_skey ON rip_jobs(skey);
    CREATE TABLE IF NOT EXISTS rip_imports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL,
      by TEXT,
      file TEXT,
      d_from TEXT,
      d_to TEXT,
      total INTEGER NOT NULL DEFAULT 0,
      added INTEGER NOT NULL DEFAULT 0,
      skipped INTEGER NOT NULL DEFAULT 0,
      done INTEGER NOT NULL DEFAULT 0
    );
  `);
  // 2026-12-30: «Chala» buyurtma — hamma fayli hali chop etilmagan. total — kutilgan fayllar soni (bilinmasa NULL)
  db.exec("CREATE TABLE IF NOT EXISTS rip_chala (order_id TEXT PRIMARY KEY, total INTEGER, since TEXT NOT NULL, by TEXT)");
  // 2026-12-20: «Namuna (obrazets)» belgisi — eski bazaga ustun qo'shiladi
  if (!db.prepare("PRAGMA table_info(rip_jobs)").all().some((c) => c.name === "namuna")) db.exec("ALTER TABLE rip_jobs ADD COLUMN namuna INTEGER NOT NULL DEFAULT 0");
  // 2026-12-30: yo'nalish (UVIXPRINT / UVONYX) va CRM'da yozilgan izoh. NULL izoh — Excel'dagi izoh ko'rinadi
  for (const c of ["line", "izoh"]) if (!db.prepare("PRAGMA table_info(rip_jobs)").all().some((x) => x.name === c)) db.exec(`ALTER TABLE rip_jobs ADD COLUMN ${c} TEXT`);
  const q = {
    all: db.prepare("SELECT * FROM rip_jobs ORDER BY at DESC, id DESC"),
    byId: db.prepare("SELECT * FROM rip_jobs WHERE id = ?"),
    hasKey: db.prepare("SELECT id FROM rip_jobs WHERE ukey = ?"),
    sizeFirst: db.prepare("SELECT id, at FROM rip_jobs WHERE skey = ? ORDER BY at, id LIMIT 1"),
    insert: db.prepare(`INSERT INTO rip_jobs (ukey, skey, name, at, w, h, m2, dpi, note, thumb, import_id, created_at)
      VALUES (@ukey, @skey, @name, @at, @w, @h, @m2, @dpi, @note, @thumb, @import_id, @created_at)`),
    mark: db.prepare("UPDATE rip_jobs SET qayta = @qayta, brak = @brak, namuna = @namuna, updated_at = @t WHERE id = @id"),
    link: db.prepare("UPDATE rip_jobs SET link = @link, updated_at = @t WHERE id = @id"),
    info: db.prepare("UPDATE rip_jobs SET line = @line, izoh = @izoh, link = @link, updated_at = @t WHERE id = @id"),
    thumb: db.prepare("UPDATE rip_jobs SET thumb = @thumb, updated_at = @t WHERE id = @id AND (thumb IS NULL OR thumb = '')"),
    chAll: db.prepare("SELECT * FROM rip_chala ORDER BY since, order_id"),
    chSet: db.prepare("INSERT INTO rip_chala (order_id, total, since, by) VALUES (?, ?, ?, ?) ON CONFLICT(order_id) DO UPDATE SET total = excluded.total"),
    chDel: db.prepare("DELETE FROM rip_chala WHERE order_id = ?"),
    impNew: db.prepare("INSERT INTO rip_imports (at, by, file, d_from, d_to, total) VALUES (?, ?, ?, ?, ?, ?)"),
    impGet: db.prepare("SELECT * FROM rip_imports WHERE id = ?"),
    impAdd: db.prepare("UPDATE rip_imports SET added = added + ?, skipped = skipped + ? WHERE id = ?"),
    impDone: db.prepare("UPDATE rip_imports SET done = 1 WHERE id = ?"),
    impLast: db.prepare("SELECT * FROM rip_imports WHERE done = 1 ORDER BY id DESC LIMIT 1"),
  };
  const iso = () => now().toISOString();

  function shape(r) {
    let link = null;
    try { link = r.link ? JSON.parse(r.link) : null; } catch { link = null; }
    return {
      id: r.id, name: r.name, at: r.at, w: r.w, h: r.h, m2: r.m2, dpi: r.dpi, note: r.izoh ?? r.note, line: LINES.includes(r.line) ? r.line : null,
      thumb: r.thumb ? `/api/photos/${r.thumb}` : null,
      qayta: r.qayta === null || r.qayta === undefined ? null : !!r.qayta, brak: !!r.brak, namuna: !!r.namuna, link,
      importId: r.import_id || null,
    };
  }
  // Qayta RIP taklifi: shu nom + o'lchamdagi eng birinchi ish emas va hali hal qilinmagan
  function list() {
    const rows = q.all.all().map(shape);
    const first = new Map();
    for (const r of [...rows].sort((a, b) => a.at.localeCompare(b.at) || a.id - b.id)) {
      if (!r.w || !r.h || !isPrn(r.name)) continue;
      const k = sizeKey(r.name, r.w, r.h);
      if (!first.has(k)) first.set(k, r);
    }
    for (const r of rows) {
      const f = r.w && r.h && isPrn(r.name) ? first.get(sizeKey(r.name, r.w, r.h)) : null;
      r.firstOf = f && f.id !== r.id ? { id: f.id, at: f.at } : null;
      r.suggestQayta = !!r.firstOf && r.qayta === null;
    }
    return rows;
  }
  function lastImport() {
    const r = q.impLast.get();
    return r ? { id: r.id, at: r.at, by: r.by, file: r.file, from: r.d_from, to: r.d_to, added: r.added, skipped: r.skipped } : null;
  }

  function cleanRow(x) {
    const name = clip(x?.name, NAME_MAX);
    const at = String(x?.at || "");
    if (!name || !AT_RE.test(at)) return null;
    const w = num(x.w), h = num(x.h);
    return { name, at, w, h, m2: m2Of(w, h), dpi: clip(x.dpi, 30), note: clip(x.note, 300) };
  }
  // Oldindan ko'rish: har qator — yangi / avval yuklangan / Qayta RIP gumoni
  function check(rows) {
    const seen = new Set(), sizes = new Set();
    return (Array.isArray(rows) ? rows : []).slice(0, 5000).map((x) => {
      const r = cleanRow(x);
      if (!r) return { state: "bad" };
      const k = rowKey(r.name, r.at, r.w, r.h);
      if (seen.has(k) || q.hasKey.get(k)) return { state: "dup" };
      seen.add(k);
      const sk = sizeKey(r.name, r.w, r.h);
      let qayta = false;
      if (r.w && r.h && isPrn(r.name)) {
        qayta = !!q.sizeFirst.get(sk) || sizes.has(sk);
        sizes.add(sk);
      }
      return { state: "new", qayta: !!qayta };
    });
  }

  function saveThumb(dataUrl) {
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
    if (!m) return null;
    const buf = Buffer.from(m[1], "base64");
    if (buf.length < 100 || buf.length > MAX_THUMB || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    const name = `rip${crypto.randomBytes(12).toString("hex")}.jpg`;
    fs.writeFileSync(path.join(uploadsDir, name), buf);
    return name;
  }

  function startImport({ file, from, to, total, by }) {
    const r = q.impNew.run(iso(), clip(by, 80), clip(file, 160), AT_RE.test(String(from || "")) ? from : null, AT_RE.test(String(to || "")) ? to : null, num(total));
    return { importId: Number(r.lastInsertRowid) };
  }
  function addRows(importId, rows) {
    const imp = q.impGet.get(importId);
    if (!imp || imp.done) return { error: "bad_import" };
    let added = 0, skipped = 0;
    const tx = db.transaction((list) => {
      for (const x of list) {
        const r = cleanRow(x);
        if (!r) { skipped++; continue; }
        const ukey = rowKey(r.name, r.at, r.w, r.h);
        const had = q.hasKey.get(ukey);
        if (had) {
          // Avval rasmsiz yuklangan bo'lsa — rasm qo'shiladi (boshqa hech narsa o'zgarmaydi)
          if (x.thumb) { const t = saveThumb(x.thumb); if (t && q.thumb.run({ thumb: t, t: iso(), id: had.id }).changes === 0) fs.rmSync(path.join(uploadsDir, t), { force: true }); }
          skipped++; continue;
        }
        q.insert.run({ ...r, ukey, skey: r.w && r.h && isPrn(r.name) ? sizeKey(r.name, r.w, r.h) : "", thumb: x.thumb ? saveThumb(x.thumb) : null, import_id: importId, created_at: iso() });
        added++;
      }
    });
    tx((Array.isArray(rows) ? rows : []).slice(0, MAX_ROWS_PER_CALL));
    q.impAdd.run(added, skipped, importId);
    return { added, skipped };
  }
  function finishImport(importId) {
    const imp = q.impGet.get(importId);
    if (!imp) return { error: "bad_import" };
    q.impDone.run(importId);
    return { ok: true, added: imp.added, skipped: imp.skipped, last: lastImport() };
  }

  function setMark(id, { qayta, brak, namuna }) {
    const r = q.byId.get(id);
    if (!r) return null;
    const nq = qayta === undefined ? r.qayta : qayta === null ? null : qayta ? 1 : 0;
    const nb = brak === undefined ? r.brak : brak ? 1 : 0;
    const nn = namuna === undefined ? r.namuna : namuna ? 1 : 0;
    q.mark.run({ qayta: nq, brak: nb, namuna: nn, t: iso(), id });
    return shape(q.byId.get(id));
  }
  function setLink(id, link) {
    const r = q.byId.get(id);
    if (!r) return null;
    q.link.run({ link: link ? JSON.stringify(link) : null, t: iso(), id });
    return shape(q.byId.get(id));
  }

  // Yo'nalish, izoh va bog'lanish — bitta saqlash; berilmagani (undefined) o'zgarmaydi
  function setInfo(id, { line, note, link }) {
    const r = q.byId.get(id);
    if (!r) return null;
    q.info.run({
      line: line === undefined ? r.line : LINES.includes(line) ? line : null,
      izoh: note === undefined ? r.izoh : clip(note, 300),
      link: link === undefined ? r.link : link ? JSON.stringify(link) : null, t: iso(), id,
    });
    return shape(q.byId.get(id));
  }

  // Bir nechta fayl birdan: hammasi yoki hech biri. chala: undefined — tegilmaydi, null — «To'liq bo'ldi», {total} — «Chala»
  const setMany = db.transaction((ids, patch) => ids.map((id) => {
    const j = setInfo(id, patch);
    if (!j) throw Object.assign(new Error("not_found"), { status: 404 });
    return j;
  }));
  const linkedTo = (orderId) => db.prepare("SELECT COUNT(*) n FROM rip_jobs WHERE json_extract(link, '$.orderId') = ?").get(String(orderId)).n;
  function setChala(orderId, v, by) {
    if (v) q.chSet.run(String(orderId), v.total || null, iso(), clip(by, 80));
    else q.chDel.run(String(orderId));
  }
  const chalaRows = () => q.chAll.all();

  // Zaxiradan tiklash: yo'q ishlar qaytadi, borlarining bog'lanishi va belgilari zaxiradagidek bo'ladi.
  // Zaxirada yo'q (keyin yuklangan) ishlar O'CHMAYDI. Chaqiruvchi tranzaksiya ichida.
  function restore({ jobs = [], imports = [], chala = null }) {
    if (chala) { db.prepare("DELETE FROM rip_chala").run(); for (const c of chala) q.chSet.run(c.order_id, c.total, c.since, c.by); }
    const cols = ["ukey", "skey", "name", "at", "w", "h", "m2", "dpi", "note", "thumb", "import_id", "created_at", "qayta", "brak", "namuna", "link", "updated_at", "line", "izoh"];
    const ins = db.prepare(`INSERT INTO rip_jobs (${cols.join(", ")}) VALUES (${cols.map((c) => `@${c}`).join(", ")})
      ON CONFLICT(ukey) DO UPDATE SET qayta = excluded.qayta, brak = excluded.brak, namuna = excluded.namuna, link = excluded.link, line = excluded.line, izoh = excluded.izoh, updated_at = excluded.updated_at`);
    const impSame = db.prepare("SELECT id FROM rip_imports WHERE at = ? AND total = ?");
    const impIns = db.prepare("INSERT INTO rip_imports (at, by, file, d_from, d_to, total, added, skipped, done) VALUES (@at, @by, @file, @d_from, @d_to, @total, @added, @skipped, @done)");
    const impId = new Map();
    for (const { id, ...i } of imports) impId.set(id, impSame.get(i.at, i.total)?.id ?? Number(impIns.run(i).lastInsertRowid));
    for (const j of jobs) ins.run({ ...Object.fromEntries(cols.map((c) => [c, j[c] ?? null])), brak: j.brak ? 1 : 0, namuna: j.namuna ? 1 : 0, import_id: impId.get(j.import_id) ?? null });
    return jobs.length;
  }

  return { restore, list, lastImport, check, startImport, addRows, finishImport, setMark, setLink, setInfo, setMany, setChala, linkedTo, chalaRows, cleanRow, MAX_ROWS_PER_CALL };
}

// 218: buyurtmaga bog'langan ishda mijoz, ish nomi va raqam doim buyurtmadagidek (keyin o'zgartirilsa ham)
function withOrders(jobs, orders) {
  const by = new Map((orders || []).filter((o) => o && !o.deletedAt).map((o) => [String(o.id), o]));
  return jobs.map((j) => {
    const o = j.link?.kind === "order" ? by.get(String(j.link.orderId)) : null;
    return o ? { ...j, line: j.line || orderLine(o), link: { ...j.link, orderNumber: clip(o.orderNumber, 40), client: clip(o.customer, 120), title: clip(o.title || o.materialType, 120) } } : j;
  });
}
// 218: buyurtma kartasi uchun — { [orderId]: [ishlar] }; faqat xodim ko'ra oladigan yo'nalish
function byOrder(jobs, orders, scope = null) {
  const ok = new Set((orders || []).filter((o) => o && !o.deletedAt && (!scope || (o.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT") === scope)).map((o) => String(o.id)));
  const out = {};
  for (const j of jobs) {
    const id = j.link?.kind === "order" ? String(j.link.orderId) : "";
    if (id && ok.has(id)) (out[id] = out[id] || []).push({ id: j.id, name: j.name, at: j.at, w: j.w, h: j.h, m2: j.m2, thumb: j.thumb, qayta: j.qayta === true, brak: j.brak, namuna: j.namuna });
  }
  return out;
}

// «Chala» buyurtmalar: { [orderId]: { total, since, by, have, client, title, orderNumber } }.
// have — bog'langan fayllar soni; brak, namuna, Qayta RIP va BMP nusxa kirmaydi. O'chirilgan buyurtma ko'rinmaydi
function chalaMap(rows, jobs, orders, scope = null) {
  const by = new Map((orders || []).filter((o) => o && !o.deletedAt && (!scope || orderLine(o) === scope)).map((o) => [String(o.id), o]));
  const have = new Map();
  for (const j of jobs) if (j.link?.kind === "order" && j.qayta !== true && !j.brak && !j.namuna && isPrn(j.name)) have.set(String(j.link.orderId), (have.get(String(j.link.orderId)) || 0) + 1);
  const out = {};
  for (const r of rows) {
    const o = by.get(String(r.order_id));
    if (o) out[r.order_id] = { total: r.total || null, since: r.since, by: r.by || "", have: have.get(String(r.order_id)) || 0, client: clip(o.customer, 120), title: clip(o.title || o.materialType, 120), orderNumber: clip(o.orderNumber, 40) };
  }
  return out;
}

function registerRipArchive(app, { rip, requireAuth, requirePerm, readOrders }) {
  const view = [requireAuth, requirePerm("rip.view")];
  const edit = [requireAuth, requirePerm("rip.edit")];
  const idOf = (req) => { const n = Number(req.params.id); return Number.isInteger(n) && n > 0 ? n : null; };

  const full = (job) => withOrders([job], readOrders())[0];

  app.get("/api/rip/jobs", ...view, (req, res) => { const jobs = rip.list(), orders = readOrders(); res.json({ jobs: withOrders(jobs, orders), chala: chalaMap(rip.chalaRows(), jobs, orders), lastImport: rip.lastImport() }); });
  app.get("/api/rip/by-order", requireAuth, requirePerm("orders.view"), (req, res) => { const jobs = rip.list(), orders = readOrders(), sc = req.lineScope || null; res.json({ orders: byOrder(jobs, orders, sc), chala: chalaMap(rip.chalaRows(), jobs, orders, sc) }); });
  app.post("/api/rip/import/check", ...edit, (req, res) => {
    const rows = req.body?.rows;
    if (!Array.isArray(rows)) return res.status(400).json({ error: "bad_rows" });
    res.json({ rows: rip.check(rows) });
  });
  app.post("/api/rip/import/start", ...edit, (req, res) => {
    const b = req.body || {};
    res.json(rip.startImport({ file: b.file, from: b.from, to: b.to, total: b.total, by: req.user?.name }));
  });
  app.post("/api/rip/import/:id/rows", ...edit, (req, res) => {
    const id = idOf(req);
    const rows = req.body?.rows;
    if (!id || !Array.isArray(rows) || rows.length > rip.MAX_ROWS_PER_CALL) return res.status(400).json({ error: "bad_rows" });
    const r = rip.addRows(id, rows);
    if (r.error) return res.status(400).json(r);
    res.json(r);
  });
  app.post("/api/rip/import/:id/finish", ...edit, (req, res) => {
    const id = idOf(req);
    const r = id ? rip.finishImport(id) : { error: "bad_import" };
    if (r.error) return res.status(400).json(r);
    res.json(r);
  });
  app.put("/api/rip/jobs/:id/mark", ...edit, (req, res) => {
    const id = idOf(req), b = req.body || {};
    const qayta = b.qayta === null ? null : typeof b.qayta === "boolean" ? b.qayta : undefined;
    const brak = typeof b.brak === "boolean" ? b.brak : undefined;
    const namuna = typeof b.namuna === "boolean" ? b.namuna : undefined;
    if (!id || (qayta === undefined && brak === undefined && namuna === undefined)) return res.status(400).json({ error: "bad_request" });
    const job = rip.setMark(id, { qayta, brak, namuna });
    if (!job) return res.status(404).json({ error: "not_found" });
    res.json({ job });
  });
  // Bog'lash: buyurtma — server o'zi bazadan topadi (raqam va mijoz brauzerdan olinmaydi); Telegram — chat ID va nomi
  app.put("/api/rip/jobs/:id/link", ...edit, (req, res) => {
    const id = idOf(req);
    const m = makeLink(req.body || {}, req);
    if (m.error) return res.status(400).json(m);
    const job = id ? rip.setLink(id, m.link) : null;
    if (!job) return res.status(404).json({ error: "not_found" });
    res.json({ job: full(job) });
  });
  // Bir nechta faylni bitta mijoz yoki buyurtmaga: { ids, line?, note?, link?, chala? }; link: null — bog'lash olib tashlanadi, berilmasa — tegilmaydi
  const MAX_MANY = 300;
  function chalaOf(v) { // undefined | null | { total } | false (xato)
    if (v === undefined || v === null) return v;
    const t = v.total;
    return typeof v === "object" && (t === undefined || t === null || (Number.isInteger(t) && t > 0 && t < 10000)) ? { total: t || null } : false;
  }
  app.put("/api/rip/jobs-many", ...edit, (req, res) => {
    const b = req.body || {}, p = {};
    const ids = Array.isArray(b.ids) ? [...new Set(b.ids)] : [];
    if (!ids.length || ids.length > MAX_MANY || !ids.every((n) => Number.isInteger(n) && n > 0)) return res.status(400).json({ error: "bad_ids", message: `Birdan ${MAX_MANY} tagacha fayl` });
    if (b.line !== undefined) { if (b.line !== null && !LINES.includes(b.line)) return res.status(400).json({ error: "bad_line" }); p.line = b.line; }
    if (b.note !== undefined) { if (typeof b.note !== "string") return res.status(400).json({ error: "bad_note" }); p.note = b.note; }
    if (b.link !== undefined) {
      const m = b.link === null ? { link: null } : makeLink(b.link, req);
      if (m.error) return res.status(400).json(m);
      p.link = m.link;
    }
    const ch = chalaOf(b.chala);
    if (ch === false) return res.status(400).json({ error: "bad_total" });
    if (!Object.keys(p).length && ch === undefined) return res.status(400).json({ error: "bad_request" });
    try {
      const jobs = rip.setMany(ids, p);
      const orderId = jobs[0].link?.kind === "order" ? jobs[0].link.orderId : null;
      if (ch !== undefined && orderId) rip.setChala(orderId, ch, req.user?.name);
      res.json({ jobs: withOrders(jobs, readOrders()) });
    } catch (e) { if (e.status !== 404) throw e; res.status(404).json({ error: "not_found", message: "Fayl topilmadi, sahifani yangilang" }); }
  });
  // «Chala» qo'yish / «To'liq bo'ldi»
  app.put("/api/rip/chala/:orderId", ...edit, (req, res) => {
    const o = (readOrders() || []).find((x) => x && !x.deletedAt && String(x.id) === String(req.params.orderId));
    const ch = chalaOf(req.body?.chala === undefined ? false : req.body.chala);
    if (!o) return res.status(404).json({ error: "no_order", message: "Buyurtma topilmadi" });
    if (ch === false) return res.status(400).json({ error: "bad_total" });
    rip.setChala(o.id, ch, req.user?.name);
    res.json({ ok: true });
  });
  function makeLink(b, req) {
    const base = { by: clip(req.user?.name, 80), at: new Date().toISOString() };
    if (b.kind === "order") {
      const o = (readOrders() || []).find((x) => x && !x.deletedAt && String(x.id) === String(b.orderId || ""));
      if (!o) return { error: "no_order", message: "Buyurtma topilmadi" };
      return { link: { kind: "order", orderId: String(o.id), orderNumber: clip(o.orderNumber, 40), client: clip(o.customer, 120), title: clip(o.title || o.materialType, 120), ...base } };
    }
    if (b.kind === "chat") {
      const chatId = clip(b.chatId, 60);
      if (!chatId || !/^[\w:.-]+$/.test(chatId)) return { error: "bad_chat" };
      return { link: { kind: "chat", chatId, client: clip(b.chatName, 120) || "Telegram", username: clip(b.username, 60).replace(/^@/, ""), ...base } };
    }
    return { error: "bad_kind" };
  }
  app.delete("/api/rip/jobs/:id/link", ...edit, (req, res) => {
    const id = idOf(req);
    const job = id ? rip.setLink(id, null) : null;
    if (!job) return res.status(404).json({ error: "not_found" });
    res.json({ job });
  });
}

// Zaxira faylidan RIP ishlari (jadval bo'lmagan eski zaxirada — null)
function readBackup(src) {
  const has = (t) => src.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
  if (!has("rip_jobs")) return null;
  return { jobs: src.prepare("SELECT * FROM rip_jobs").all(), imports: has("rip_imports") ? src.prepare("SELECT * FROM rip_imports").all() : [], chala: has("rip_chala") ? src.prepare("SELECT * FROM rip_chala").all() : null };
}
module.exports = { chalaMap, withOrders, byOrder, readBackup, createRipArchive, registerRipArchive, rowKey, sizeKey, m2Of, isPrn };
