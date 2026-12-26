// Kunlik zaxira: «saqlandi» faqat fayl yetib borganda; ketmasa qayta urinish va bitta ogohlantirish
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { gunzipSync } from "node:zlib";
const breq = createRequire(new URL("../../backend/package.json", import.meta.url));
const { createBackup, isGzip } = breq("./backup.js");

function setup(over = {}) {
  const kv = new Map(), log = { db: [], excel: 0, saved: 0, alerts: [] };
  const s = { t: Date.parse("2026-12-27T16:00:00Z"), date: "2026-12-27", hm: "21:00", ok: true, buf: Buffer.from("baza") };
  const b = createBackup({
    read: (k, d) => (kv.has(k) ? kv.get(k) : d), write: (k, v) => kv.set(k, structuredClone(v)), clock: () => ({ date: s.date, hm: s.hm }), now: () => s.t,
    dbBuffer: () => s.buf, buildExcel: async () => Buffer.from("x"), sendExcel: async () => { log.excel++; return true; },
    sendDb: async (buf, name) => { log.db.push({ buf, name }); return s.ok; }, isOff: () => false,
    onSaved: () => { log.saved++; }, alert: (t) => { log.alerts.push(t); }, ...over,
  });
  return { kv, log, s, tick: () => b.tick("21:00"), b };
}
test("zaxira yetib borsa — bir marta, sana va «✓» yoziladi", async () => {
  const t = setup();
  t.s.hm = "20:55"; await t.tick(); assert.equal(t.log.db.length, 0);
  t.s.hm = "21:00"; await t.tick(); await t.tick();
  assert.equal(t.log.db.length, 1); assert.equal(t.log.saved, 1); assert.equal(t.log.excel, 1);
  assert.equal(t.kv.get("uvix:lastBackupDate"), "2026-12-27");
});
test("ketmasa — «✓» ham, sana ham yo'q; qayta urinadi, 3-xatoda bitta ogohlantirish, tuzalsa saqlanadi", async () => {
  const t = setup(); t.s.ok = false;
  await t.tick(); await t.tick();
  assert.equal(t.log.db.length, 1, "kutish vaqti tugamaguncha urinmaydi");
  assert.equal(t.log.saved, 0); assert.equal(t.kv.has("uvix:lastBackupDate"), false);
  for (const m of [5, 15, 30, 60]) { t.s.t += m * 60000; await t.tick(); }
  assert.equal(t.log.db.length, 5); assert.equal(t.log.alerts.length, 1); assert.equal(t.log.excel, 1, "Excel qayta-qayta ketmaydi");
  assert.match(t.b.status().error, /aloqa uzildi/);
  // yarim tundan keyin ham kechagisini yuboradi
  t.s.date = "2026-12-28"; t.s.hm = "00:30"; t.s.ok = true; t.s.t += 3600e3; await t.tick();
  assert.equal(t.kv.get("uvix:lastBackupDate"), "2026-12-27"); assert.equal(t.b.status().error, null);
  await t.tick(); assert.equal(t.log.db.length, 6);
});
test("qabul qiluvchi yo'q yoki fayl juda katta — aniq sabab", async () => {
  const a = setup({ hasRecipient: () => false }); await a.tick();
  assert.match(a.b.status().error, /Qabul qiluvchi yo'q/); assert.equal(a.log.db.length, 0);
  const c = setup({ rawMax: 1, tgMax: 5 }); await c.tick(); assert.match(c.b.status().error, /juda katta/);
});
test("katta baza .gz bo'lib ketadi; «Hoziroq yubor» shu kuni qayta yuboradi", async () => {
  const t = setup({ rawMax: 3 }); await t.tick(); await t.b.sendNow();
  assert.equal(t.log.db.length, 2);
  assert.match(t.log.db[0].name, /\.db\.gz$/); assert.ok(isGzip(t.log.db[0].buf)); assert.equal(gunzipSync(t.log.db[0].buf).toString(), "baza");
});
