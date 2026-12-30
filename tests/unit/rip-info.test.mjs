// RIP Arxiv: yo'nalish + izoh saqlash, buyurtmadan yo'nalish olish, zaxira, Excel qatorlari
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import os from "node:os";
const breq = createRequire(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../backend/package.json"));
const { chalaMap, createRipArchive, withOrders } = breq("./rip-archive.js");
const Database = breq("better-sqlite3");
const { reportRows } = await import("../../frontend/src/views/rip/ripReportRows.js");
const make = () => { const db = new Database(":memory:"); const rip = createRipArchive({ db, uploadsDir: os.tmpdir() }); const id = rip.startImport({}).importId; rip.addRows(id, [{ name: "a.prn", at: "2026-12-07T14:36", w: 1007, h: 607, note: "Excel izohi" }]); return { db, rip, id: rip.list()[0].id }; };

test("yo'nalish va izoh: saqlanadi, berilmagani o'zgarmaydi, bo'sh izoh Excel izohini yopadi", () => {
  const { rip, id } = make();
  assert.deepEqual([rip.list()[0].line, rip.list()[0].note], [null, "Excel izohi"]);
  rip.setInfo(id, { line: "UVONYX" });
  assert.deepEqual([rip.list()[0].line, rip.list()[0].note], ["UVONYX", "Excel izohi"]);
  rip.setInfo(id, { note: "Zal devori" }); rip.setInfo(id, { link: { kind: "chat", chatId: "5" } });
  assert.deepEqual([rip.list()[0].line, rip.list()[0].note, rip.list()[0].link.chatId], ["UVONYX", "Zal devori", "5"]);
  rip.setInfo(id, { note: "", line: null, link: null });
  assert.deepEqual([rip.list()[0].line, rip.list()[0].note, rip.list()[0].link], [null, "", null]);
});
test("belgi yo'q bo'lsa buyurtmaniki, qo'lda qo'yilgani ustun", () => {
  const o = [{ id: "o1", subcategory: "UVONYX", customer: "Aziz" }], l = { kind: "order", orderId: "o1" };
  assert.equal(withOrders([{ line: null, link: l }], o)[0].line, "UVONYX");
  assert.equal(withOrders([{ line: "UVIXPRINT", link: l }], o)[0].line, "UVIXPRINT");
});
test("zaxiradan tiklash: yo'nalish va izoh qaytadi; eski zaxira ham o'qiladi", () => {
  const a = make(); a.rip.setInfo(a.id, { line: "UVONYX", note: "x" });
  const jobs = a.db.prepare("SELECT * FROM rip_jobs").all(), b = make();
  b.rip.restore({ jobs }); assert.deepEqual([b.rip.list()[0].line, b.rip.list()[0].note], ["UVONYX", "x"]);
  const c = make(); c.rip.restore({ jobs: jobs.map(({ line, izoh, ...j }) => j) }); assert.equal(c.rip.list()[0].note, "Excel izohi");
});
test("Excel: buyurtma summasi bir marta, fayllari yonma-yon", () => {
  const J = (id, at, link, x = {}) => ({ id, name: `${id}.prn`, at, w: 1000, h: 500, m2: 0.5, link, ...x });
  const o = { kind: "order", orderId: "o1", client: "Dilshod", orderNumber: "UV-1" };
  const r = reportRows([J(3, "2026-12-09T10:00", o), J(2, "2026-12-08T10:00", { kind: "chat", chatId: "9", client: "Sardor" }, { brak: true, note: "n" }), J(1, "2026-12-07T10:00", o)], [{ id: "o1", agreementUzs: 1850000 }], () => "77");
  assert.deepEqual(r.map((x) => [x.name, x.sum, x.sumText, x.chatId]), [["1.prn", 1850000, "", "77"], ["3.prn", null, "shu buyurtma", "77"], ["2.prn", null, "—", "9"]]);
  assert.equal(r[2].note, "Brak · n"); assert.equal(r[0].at.toISOString(), "2026-12-07T10:00:00.000Z");
});
test("chala: ko'p fayl birdan, soni, brak kirmaydi, birinchi sana saqlanadi, zaxira", () => {
  const { rip } = make(); const i = rip.startImport({}).importId;
  rip.addRows(i, ["b.prn", "c.prn", "b.prn.bmp"].map((name) => ({ name, at: "2026-12-08T10:00", w: 100, h: 100 })));
  const ids = rip.list().map((j) => j.id), orders = [{ id: "o1", customer: "Aziz", subcategory: "UVONYX", orderNumber: "ON-1" }];
  assert.throws(() => rip.setMany([...ids, 9999], { note: "z" })); assert.ok(rip.list().every((j) => j.note !== "z"), "hammasi yoki hech biri");
  rip.setMany(ids, { link: { kind: "order", orderId: "o1" } });
  rip.setMark(rip.list().find((j) => j.name === "c.prn").id, { brak: true });
  rip.setChala("o1", { total: 5 }, "A"); const since = rip.chalaRows()[0].since; rip.setChala("o1", { total: 3 }, "B");
  const m = chalaMap(rip.chalaRows(), rip.list(), orders);
  assert.deepEqual([m.o1.have, m.o1.total, m.o1.since, m.o1.by, m.o1.client], [2, 3, since, "A", "Aziz"]);
  assert.deepEqual(chalaMap(rip.chalaRows(), rip.list(), orders, "UVIXPRINT"), {});
  assert.deepEqual(chalaMap(rip.chalaRows(), rip.list(), [{ ...orders[0], deletedAt: "x" }]), {});
  const o = make(); o.rip.restore({ chala: rip.chalaRows() }); assert.equal(o.rip.chalaRows().length, 1); o.rip.restore({}); assert.equal(o.rip.chalaRows().length, 1);
  rip.setChala("o1", null); assert.equal(rip.chalaRows().length, 0);
});
