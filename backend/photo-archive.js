// photo-archive.js — rasmlar arxivi: har kecha baza zaxirasidan keyin serverdagi YANGI rasm/fayllar rahbarning
// shaxsiy Telegram'iga .zip bo'lib boradi (birinchi safar — eskilarining hammasi, bo'laklab).
//   • Kiradi: buyurtma rasmlari, RIP Arxiv rasmlari, vazifa va jamoa muhokamasi fayllari, to'lov dalillari (bazaga biriktirilganlar).
//   • Kirmaydi: mijozlar chatining biriktirilmagan fayllari (Telegram'ning o'zida bor), davomat rasmlari, yetim fayllar.
//   • Fayl «arxivlandi» deb faqat bo'lak HAQIQATAN yetib borgach belgilanadi; ketmasa 30 daqiqadan keyin qayta urinadi.
//   • Tiklash: .zip shu yerdan qaytariladi — faqat yo'q fayllar yoziladi, borining ustiga yozilmaydi.
// Jadval: photo_archive (name, size, at). Holat: uvix:photoArchive.
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const KEY = "uvix:photoArchive";
const PART_MAX = 40 * 1048576;  // bir bo'lak (Telegram botda chegara 50 MB)
const FILE_MAX = 48 * 1048576;  // bundan kattasi botga sig'maydi
const PARTS_PER_RUN = 6;        // qolgani 5 daqiqadan keyin davom etadi
const RETRY_MIN = 30;
const NAME_OK = /^[A-Za-z0-9_-]{6,80}\.[A-Za-z0-9]{2,5}$/;

// ---------- ZIP (siqmasdan: rasmlar allaqachon siqilgan) ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function makeZip(files, when = new Date()) {
  const time = (when.getUTCHours() << 11) | (when.getUTCMinutes() << 5) | (when.getUTCSeconds() >> 1);
  const day = ((when.getUTCFullYear() - 1980) << 9) | ((when.getUTCMonth() + 1) << 5) | when.getUTCDate();
  const out = [], dir = [];
  let at = 0;
  for (const { name, data } of files) {
    const nm = Buffer.from(name), h = Buffer.alloc(26);
    h.writeUInt16LE(20, 0); h.writeUInt16LE(time, 6); h.writeUInt16LE(day, 8);
    h.writeUInt32LE(crc32(data), 10); h.writeUInt32LE(data.length, 14); h.writeUInt32LE(data.length, 18); h.writeUInt16LE(nm.length, 22);
    out.push(Buffer.from("PK\x03\x04", "latin1"), h, nm, data);
    const tail = Buffer.alloc(14); tail.writeUInt32LE(at, 10);
    dir.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), h, tail, nm);
    at += 30 + nm.length + data.length;
  }
  const cd = Buffer.concat(dir), end = Buffer.alloc(22);
  end.write("PK\x05\x06", 0, "latin1"); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...out, cd, end]);
}
function* readZip(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("Arxiv buzilgan yoki to'liq yuklanmagan");
  let p = buf.readUInt32LE(e + 16);
  for (let n = buf.readUInt16LE(e + 10); n > 0; n--) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("Arxiv buzilgan");
    const method = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16), csize = buf.readUInt32LE(p + 20), size = buf.readUInt32LE(p + 24);
    const nl = buf.readUInt16LE(p + 28), skip = buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32), at = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nl);
    p += 46 + nl + skip;
    if (name.endsWith("/")) continue;
    yield { name: name.split("/").pop(), get data() { // kompyuterda qayta siqilgan arxiv ham bo'laveradi
      if (size > FILE_MAX * 2) throw new Error(`${name}: juda katta`);
      const s = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), raw = buf.subarray(s, s + csize);
      const d = method === 0 ? raw : method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: size || 1 }) : null;
      if (!d || d.length !== size || crc32(d) !== crc) throw new Error(`${name}: fayl buzilgan`);
      return d;
    } };
  }
}
const isZip = (head) => head[0] === 0x50 && head[1] === 0x4b && head[2] === 3 && head[3] === 4;

function createPhotoArchive({ db, uploadsDir, attached, read, write, clock, now = () => Date.now(), send, canSend = () => true, alert = () => {}, partMax = PART_MAX, fileMax = FILE_MAX, partsPerRun = PARTS_PER_RUN }) {
  db.exec("CREATE TABLE IF NOT EXISTS photo_archive (name TEXT PRIMARY KEY, size INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL)");
  const has = db.prepare("SELECT 1 FROM photo_archive WHERE name = ?");
  const add = db.prepare("INSERT OR IGNORE INTO photo_archive (name, size, at) VALUES (?, ?, ?)");
  const total = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS size FROM photo_archive");
  const mark = db.transaction((list) => { const at = new Date(now()).toISOString(); for (const f of list) add.run(f.name, f.size, at); });
  const state = () => read(KEY, null) || {};
  let running = null;

  function pending() {
    const list = attached().filter((f) => NAME_OK.test(f.name) && f.size > 0 && !has.get(f.name)).sort((a, b) => a.mtimeMs - b.mtimeMs);
    return { list: list.filter((f) => f.size <= fileMax), big: list.filter((f) => f.size > fileMax) };
  }
  function split(list) {
    const parts = [];
    let cur = null, size = 0;
    for (const f of list) {
      if (!cur || size + f.size > partMax) { cur = []; parts.push(cur); size = 0; }
      cur.push(f); size += f.size;
    }
    return parts;
  }
  async function attempt(date) {
    const old = state();
    const st = old.date === date ? { ...old } : { date, done: false, tries: 0, part: 0, last: old.last || null, lastCount: old.lastCount || 0 };
    const { list, big } = pending();
    st.big = big.length;
    const parts = split(list);
    let failed = "";
    for (const part of parts.slice(0, partsPerRun)) {
      const files = [];
      for (const f of part) { try { files.push({ name: f.name, data: await fs.promises.readFile(path.join(uploadsDir, f.name)) }); } catch { /* shu orada o'chirilgan */ } }
      if (!files.length) continue;
      const zip = makeZip(files, new Date(now()));
      const n = (st.part || 0) + 1;
      let ok = false;
      try { ok = await send(zip, `uvix_rasmlar_${date}_${n}.zip`, `🖼 Rasmlar arxivi — ${date} · ${n}-bo'lak · ${files.length} ta · ${(zip.length / 1048576).toFixed(1)} MB`); } catch (e) { failed = e.message; }
      if (!ok) { failed = failed || "Telegram faylni qabul qilmadi yoki aloqa uzildi"; break; }
      mark(files.map((f) => ({ name: f.name, size: f.data.length })));
      Object.assign(st, { part: n, last: date, lastCount: (old.date === date && st.last === date ? st.lastCount || 0 : 0) + files.length, tries: 0 });
      old.date = date; // keyingi bo'laklar shu kunga qo'shiladi
      write(KEY, st);
    }
    if (failed) {
      st.tries = (st.tries || 0) + 1; st.error = failed; st.nextAt = now() + RETRY_MIN * 60000;
      console.error(`Rasmlar arxivi ketmadi (${st.tries}-urinish): ${failed}`);
      if (st.tries >= 3 && !st.alerted) { st.alerted = true; try { await alert(`⚠️ <b>Rasmlar arxivi ketmadi</b> (${date})\n${failed}\nUVIX yana urinadi.`); } catch { /* ixtiyoriy */ } }
    } else { delete st.error; delete st.nextAt; st.done = parts.length <= partsPerRun; }
    write(KEY, st);
    return st;
  }
  const run = (date) => { if (!running) running = attempt(date).finally(() => { running = null; }); return running; };
  // Har 5 daqiqada: zaxira vaqtidan keyin; tugamagani yarim tundan keyin ham davom etadi
  async function tick(from) {
    if (!canSend()) return null;
    const { date: today, hm } = clock();
    const st = state();
    let date = today;
    if (hm < from) { if (!st.date || st.date === today || st.done) return null; date = st.date; }
    if (st.date === date && (st.done || (st.nextAt && now() < st.nextAt))) return null;
    return run(date);
  }
  function status() {
    const st = state(), t = total.get();
    return { archived: t.n, size: t.size, last: st.last || null, lastCount: st.lastCount || 0, error: st.error || null, big: st.big || 0, unfinished: !!st.date && !st.done };
  }
  // Arxivdan qaytarish: faqat serverda yo'q fayllar
  function restore(buf, { apply = true } = {}) {
    const res = { total: 0, added: 0, exists: 0, skipped: 0 };
    const list = [];
    for (const f of readZip(buf)) {
      res.total++;
      if (!NAME_OK.test(f.name)) { res.skipped++; continue; }
      const p = path.join(uploadsDir, f.name);
      if (fs.existsSync(p)) { res.exists++; continue; }
      const data = f.data;
      if (apply) fs.writeFileSync(p, data, { flag: "wx" });
      list.push({ name: f.name, size: data.length }); res.added++;
    }
    if (apply) mark(list); // qayta yuborilmasin
    return res;
  }
  return { tick, run, pending, status, restore };
}
module.exports = { createPhotoArchive, makeZip, readZip, isZip };
