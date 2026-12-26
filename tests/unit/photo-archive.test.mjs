// Rasmlar arxivi: faqat yangi va biriktirilgan rasmlar, bo'laklab; yetib borgandagina belgilanadi; tiklash
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const breq = createRequire(new URL("../../backend/package.json", import.meta.url));
const Database = breq("better-sqlite3");
const { createPhotoArchive, makeZip, readZip, isZip } = breq("./photo-archive.js");

function setup(over = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uvix-ph-"));
  const kv = new Map(), sent = [], alerts = [], s = { ok: true, t: 1e12, date: "2026-12-27", hm: "21:00", names: [] };
  const put = (name, size = 10) => { fs.writeFileSync(path.join(dir, name), Buffer.alloc(size, name)); s.names.push(name); };
  const a = createPhotoArchive({ db: new Database(":memory:"), uploadsDir: dir, clock: () => ({ date: s.date, hm: s.hm }), now: () => s.t,
    attached: () => s.names.map((name, i) => ({ name, size: fs.statSync(path.join(dir, name)).size, mtimeMs: i })),
    read: (k, d) => (kv.has(k) ? kv.get(k) : d), write: (k, v) => kv.set(k, structuredClone(v)),
    send: async (buf, name) => { if (s.ok) sent.push({ buf, name }); return s.ok; }, alert: (x) => { alerts.push(x); }, ...over });
  return { dir, a, s, sent, alerts, put, tick: () => a.tick("21:00") };
}
const names = (x) => [...readZip(x.buf)].map((f) => f.name);
test("zip: oddiy dastur ham ochadi, buzilgani aniqlanadi", () => {
  const z = makeZip([{ name: "abcdef1.jpg", data: Buffer.from("salom") }, { name: "abcdef2.jpg", data: Buffer.alloc(0) }]);
  assert.ok(isZip(z));
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "z-")), "a.zip"); fs.writeFileSync(f, z);
  assert.equal(execFileSync("python3", ["-I", "-c", "import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(z.read('abcdef1.jpg').decode(),len(z.namelist()))", f]).toString().trim(), "salom 2");
  z[41] ^= 1; assert.throws(() => [...readZip(z)].map((x) => x.data), /buzilgan/);
});
test("birinchi safar hammasi bo'laklab, keyin faqat yangilari; yangi yo'q bo'lsa xabar yo'q", async () => {
  const t = setup({ partMax: 25, partsPerRun: 2 });
  for (let i = 0; i < 6; i++) t.put(`rasm00${i}.jpg`);
  t.s.hm = "20:00"; await t.tick(); assert.equal(t.sent.length, 0);
  t.s.hm = "21:00"; await t.tick(); assert.equal(t.sent.length, 2); assert.equal(t.a.status().unfinished, true);
  t.s.date = "2026-12-28"; t.s.hm = "00:10"; await t.tick(); // yarim tundan keyin davomi
  assert.deepEqual(t.sent.flatMap(names), [0, 1, 2, 3, 4, 5].map((i) => `rasm00${i}.jpg`));
  assert.equal(t.a.status().lastCount, 6); assert.match(t.sent[2].name, /2026-12-27_3\.zip/);
  await t.tick(); t.s.hm = "21:00"; await t.tick(); assert.equal(t.sent.length, 3);
  t.put("yangi01.jpg"); t.s.date = "2026-12-29"; await t.tick();
  assert.deepEqual(names(t.sent[3]), ["yangi01.jpg"]);
});
test("ketmasa — belgilanmaydi, 30 daqiqada qayta urinadi, 3-xatoda bitta ogohlantirish; katta fayl alohida sanaladi", async () => {
  const t = setup({ fileMax: 50 }); t.put("rasm001.jpg"); t.put("video01.mp4", 60); t.s.ok = false;
  await t.tick(); await t.tick(); assert.equal(t.a.status().archived, 0); assert.ok(t.a.status().error);
  for (let i = 0; i < 4; i++) { t.s.t += 30 * 60000; await t.tick(); }
  assert.equal(t.alerts.length, 1);
  t.s.ok = true; t.s.t += 30 * 60000; await t.tick();
  const st = t.a.status(); assert.equal(st.archived, 1); assert.equal(st.error, null); assert.equal(st.big, 1);
});
test("tiklash: yo'g'i qaytadi, bori o'zgarmaydi, begona nom va papkadan chiqish yo'q", async () => {
  const t = setup(); t.put("rasm001.jpg"); fs.writeFileSync(path.join(t.dir, "rasm002.jpg"), "eski");
  const z = makeZip([{ name: "rasm002.jpg", data: Buffer.from("boshqa") }, { name: "rasm003.jpg", data: Buffer.from("uch") }, { name: "../../qochoq1.js", data: Buffer.from("x") }, { name: "a.b.c", data: Buffer.from("x") }]);
  assert.equal(t.a.restore(z, { apply: false }).added, 2); assert.equal(fs.existsSync(path.join(t.dir, "rasm003.jpg")), false);
  t.a.restore(z);
  assert.equal(fs.readFileSync(path.join(t.dir, "rasm002.jpg"), "utf8"), "eski"); assert.equal(fs.readFileSync(path.join(t.dir, "rasm003.jpg"), "utf8"), "uch");
  assert.equal(fs.existsSync(path.join(t.dir, "../../qochoq1.js")), false);
  assert.equal(fs.existsSync(path.join(t.dir, "a.b.c")), false);
});
