// RIP Arxiv: import (takrorlanmaydi, o'chirilmaydi), Qayta RIP taklifi, Brak, bog'lash; brauzerdagi jamlar va oylik brak
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";

const here = path.dirname(fileURLToPath(import.meta.url));
const breq = createRequire(path.resolve(here, "../../backend/package.json"));
const { createRipArchive } = breq("./rip-archive.js");
const Database = breq("better-sqlite3");
const L = await import("../../frontend/src/views/rip/ripLib.js");
const X = await import("../../frontend/src/views/rip/ripExcel.js");

// Eng kichik haqiqiy JPEG (1×1)
const JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rip-"));
  const db = new Database(":memory:");
  return { dir, db, rip: createRipArchive({ db, uploadsDir: dir }) };
}
const row = (name, at, w = 1000, h = 500, extra = {}) => ({ name, at, w, h, dpi: "960×600", ...extra });

test("import: yangi qatorlar qo'shiladi, takrori o'tkaziladi, m² serverda hisoblanadi", () => {
  const { rip } = setup();
  const { importId } = rip.startImport({ file: "a.xlsx", total: 3, by: "Sherzod" });
  const r = rip.addRows(importId, [row("a.prn", "2026-12-19T10:00"), row("b.prn", "2026-12-19T11:00", 905, 603, { m2: 999 }), row("a.prn", "2026-12-19T10:00")]);
  assert.deepEqual(r, { added: 2, skipped: 1 });
  const f = rip.finishImport(importId);
  assert.equal(f.added, 2);
  const jobs = rip.list();
  assert.equal(jobs.length, 2);
  assert.equal(jobs.find((j) => j.name === "b.prn").m2, 0.5457);
  // ikkinchi import — hammasi avval bor
  const i2 = rip.startImport({ file: "a.xlsx", total: 2 }).importId;
  assert.deepEqual(rip.addRows(i2, [row("a.prn", "2026-12-19T10:00"), row("b.prn", "2026-12-19T11:00", 905, 603)]), { added: 0, skipped: 2 });
  assert.equal(rip.list().length, 2);
  assert.equal(rip.lastImport().id, importId, "tugallanmagan import «oxirgi yuklash» emas");
});

test("check: yangi / oldin yuklangan / Qayta RIP gumoni", () => {
  const { rip } = setup();
  const id = rip.startImport({}).importId;
  rip.addRows(id, [row("vagon mat.prn", "2026-12-18T14:11", 490, 222)]);
  const st = rip.check([row("vagon mat.prn", "2026-12-18T14:11", 490, 222), row("Vagon  MAT.prn", "2026-12-19T09:00", 490, 222), row("x.prn", "2026-12-19T09:00"), row("x.prn", "2026-12-19T09:30"), { name: "y", at: "19.12" }]);
  assert.deepEqual(st.map((s) => s.state), ["dup", "new", "new", "new", "bad"]);
  assert.deepEqual(st.map((s) => !!s.qayta), [false, true, false, true, false]);
});

test("Qayta RIP taklifi: birinchisi emas, hal qilinmagan; Ha / Yo'q dan keyin taklif yo'q", () => {
  const { rip } = setup();
  const id = rip.startImport({}).importId;
  rip.addRows(id, [row("bismillah.prn", "2026-12-18T16:26", 745, 615), row("bismillah.prn", "2026-12-19T17:05", 745, 615), row("bismillah.prn", "2026-12-19T18:00", 745, 600)]);
  let jobs = rip.list();
  const [second] = jobs.filter((j) => j.at === "2026-12-19T17:05");
  assert.equal(second.suggestQayta, true);
  assert.equal(second.firstOf.at, "2026-12-18T16:26");
  assert.equal(jobs.find((j) => j.at === "2026-12-18T16:26").suggestQayta, false);
  assert.equal(jobs.find((j) => j.h === 600).suggestQayta, false, "o'lcham boshqa — taklif yo'q");
  rip.setMark(second.id, { qayta: false });
  jobs = rip.list();
  assert.equal(jobs.find((j) => j.id === second.id).suggestQayta, false);
  const b = rip.setMark(second.id, { brak: true });
  assert.equal(b.brak, true);
  assert.equal(b.qayta, false);
});

test("rasm: faqat haqiqiy JPEG saqlanadi; rasmsiz ish keyin rasm oladi", () => {
  const { rip, dir } = setup();
  const id = rip.startImport({}).importId;
  rip.addRows(id, [row("a.prn", "2026-12-19T10:00", 100, 100, { thumb: "data:image/png;base64,AAAA" })]);
  assert.equal(rip.list()[0].thumb, null);
  const big = JPEG.replace("/9j/", "/9j/" + "A".repeat(200));
  const id2 = rip.startImport({}).importId;
  rip.addRows(id2, [row("a.prn", "2026-12-19T10:00", 100, 100, { thumb: big })]);
  const t = rip.list()[0].thumb;
  assert.match(t, /^\/api\/photos\/rip[0-9a-f]{24}\.jpg$/);
  assert.ok(fs.existsSync(path.join(dir, t.split("/").pop())));
});

test("bog'lash va bekor qilish; ish hech qachon o'chmaydi", () => {
  const { rip } = setup();
  const id = rip.startImport({}).importId;
  rip.addRows(id, [row("a.prn", "2026-12-19T10:00")]);
  const j = rip.list()[0];
  const l = rip.setLink(j.id, { kind: "order", orderId: "o1", orderNumber: "UV-1", client: "Zafar aka" });
  assert.equal(l.link.client, "Zafar aka");
  assert.equal(rip.setLink(j.id, null).link, null);
  assert.equal(rip.list().length, 1);
  assert.equal(rip.setLink(9999, null), null);
});

test("ripLib: davrlar, Qayta RIP jamiga qo'shilmaydi, oylik brak %", () => {
  assert.deepEqual(L.periodRange("week", "2026-12-19"), ["2026-12-14", "2026-12-19"]);
  assert.deepEqual(L.periodRange("last", "2026-12-19"), ["2026-11-01", "2026-11-30"]);
  assert.deepEqual(L.periodRange("yest", "2026-12-01"), ["2026-11-30", "2026-11-30"]);
  assert.deepEqual(L.periodRange("custom", "2026-12-19", { from: "2026-12-10", to: "2026-12-05" }), ["2026-12-05", "2026-12-10"]);
  const jobs = [
    { at: "2026-12-10T10:00", m2: 2, brak: true, qayta: null },
    { at: "2026-12-11T10:00", m2: 6, brak: false, qayta: null },
    { at: "2026-12-11T11:00", m2: 6, brak: true, qayta: true },
    { at: "2026-11-30T11:00", m2: 5, brak: true, qayta: null },
  ];
  const b = L.brakStats(jobs, "2026-12");
  assert.equal(b.total, 8);
  assert.equal(b.brak, 2);
  assert.equal(b.pct, 25);
  assert.equal(b.qaytaCount, 1);
  assert.equal(L.byDay(jobs).get("2026-12-11").m2, 6);
  assert.equal(L.markOk({ link: null, qayta: true }, "nolink"), false);
});

test("ripExcel: sana kataklari devordagi soat bo'yicha", () => {
  assert.equal(X.cellDate(new Date(Date.UTC(2026, 11, 19, 20, 31))), "2026-12-19T20:31");
  assert.equal(X.cellDate("19.12.2026 08:05"), "2026-12-19T08:05");
  assert.equal(X.cellDate("2026-12-19 8:05"), "2026-12-19T08:05");
  assert.equal(X.cellDate(46375.5), "2026-12-19T12:00");
  assert.equal(X.cellDate({ result: "01.12.26" }), "2026-12-01T00:00");
  assert.equal(X.cellDate("yo'q"), "");
});

test("format: .prn.bmp nusxa saqlanadi, lekin jamiga ham, Qayta RIP taklifiga ham kirmaydi", () => {
  const { rip } = setup();
  const id = rip.startImport({}).importId;
  assert.deepEqual(rip.addRows(id, [row("bismillah.prn", "2026-12-18T16:26", 745, 615), row("bismillah.prn.bmp", "2026-12-18T16:26", 745, 615), row("bismillah.prn.bmp", "2026-12-19T16:26", 745, 615)]), { added: 3, skipped: 0 });
  const jobs = rip.list();
  assert.equal(jobs.filter((j) => j.suggestQayta).length, 0);
  assert.deepEqual(rip.check([row("bismillah.prn.bmp", "2026-12-20T10:00", 745, 615)]).map((s) => !!s.qayta), [false]);
  assert.equal(L.kindOf({ name: "x.prn.bmp" }), "bmp");
  assert.equal(L.kindOf({ name: "x.TIF" }), "img");
  assert.equal(L.kindOf({ name: "x.prn" }), "prn");
  assert.equal(L.counted({ name: "x.prn.bmp", qayta: null }), false);
  assert.equal(L.fmtOk({ name: "x.prn" }, "bmp"), false);
  assert.equal(L.markOk({ name: "x.prn.bmp", link: null, qayta: null }, "nolink"), false);
  const st = L.brakStats([{ name: "a.prn", at: "2026-12-10T10:00", m2: 2, brak: false, qayta: null }, { name: "a.prn.bmp", at: "2026-12-10T10:00", m2: 2, brak: false, qayta: null }], "2026-12");
  assert.equal(st.total, 2);
});

test("Namuna (obrazets): eski bazaga ustun qo'shiladi; asosiy m² — faqat qilingan ish, brak va namuna alohida, Qayta RIP sanalmaydi", () => {
  // Eski baza: namuna ustunisiz jadval va unda bitta ish
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rip-"));
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE rip_jobs (id INTEGER PRIMARY KEY AUTOINCREMENT, ukey TEXT NOT NULL UNIQUE, skey TEXT NOT NULL DEFAULT '', name TEXT NOT NULL, at TEXT NOT NULL,
    w INTEGER NOT NULL DEFAULT 0, h INTEGER NOT NULL DEFAULT 0, m2 REAL NOT NULL DEFAULT 0, dpi TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', thumb TEXT,
    import_id INTEGER, created_at TEXT NOT NULL, qayta INTEGER, brak INTEGER NOT NULL DEFAULT 0, link TEXT, updated_at TEXT);
    INSERT INTO rip_jobs (ukey, name, at, m2, created_at, brak) VALUES ('old', 'old.prn', '2026-12-01T10:00', 1, '2026-12-01', 1);`);
  const rip = createRipArchive({ db, uploadsDir: dir });
  const old = rip.list()[0];
  assert.equal(old.namuna, false);
  assert.equal(old.brak, true, "eski belgi saqlanadi");
  const n = rip.setMark(old.id, { namuna: true });
  assert.equal(n.namuna, true);
  assert.equal(n.brak, true, "boshqa belgiga tegilmaydi");
  assert.equal(rip.setMark(old.id, { namuna: false }).namuna, false);
  createRipArchive({ db, uploadsDir: dir }); // qayta ishga tushganda xato bermaydi

  const jobs = [
    { name: "a.prn", at: "2026-12-10T10:00", m2: 10, qayta: null },
    { name: "b.prn", at: "2026-12-10T11:00", m2: 2, brak: true, qayta: null },
    { name: "c.prn", at: "2026-12-10T12:00", m2: 1, namuna: true, qayta: null },
    { name: "d.prn", at: "2026-12-10T13:00", m2: 5, qayta: true },
    { name: "e.prn.bmp", at: "2026-12-10T13:00", m2: 5, qayta: null },
  ];
  const st = L.brakStats(jobs, "2026-12");
  assert.equal(st.work, 10);
  assert.equal(st.brak, 2);
  assert.equal(st.namuna, 1);
  assert.equal(st.namunaCount, 1);
  assert.equal(st.qaytaCount, 1);
  assert.deepEqual(jobs.map(L.counted), [true, false, false, false, false]);
  assert.deepEqual(jobs.map((j) => L.markOk(j, "o")), [false, false, true, false, false]);
  assert.equal(L.markOk(jobs[2], "nolink"), false, "namuna bog'lanmaganlar ro'yxatiga kirmaydi");
  assert.equal(L.byDay(jobs).get("2026-12-10").m2, 10);
  const [[, cl]] = L.byClient(jobs);
  assert.deepEqual(cl, { n: 1, m2: 10, brak: 2, namuna: 1 });
});
