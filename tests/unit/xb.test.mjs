// Hisobot → «Excel» konstruktori: qatorlar «Akkauntlar va PRN» hisoboti bilan bir xil, har pul bir marta, haqiqiy .xlsx formulalari to'g'ri
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ExcelJS = createRequire(path.join(root, "frontend/package.json"))("exceljs");
const { accReport } = await import("../../frontend/src/lib/accRows.js");
const { K, cleanConfig, defaultTemplates, model, rangeOf, rowsOf, sheetOf } = await import("../../frontend/src/lib/xbModel.js");
const { buildXb } = await import("../../frontend/src/lib/xbBook.js");

const D = ["2026-12-01", "2026-12-31"], fact = { by: "cash" };
const job = (id, d, link, x = {}) => ({ id, name: `f${id}.prn`, at: `2026-12-${d}T11:20`, w: 2400, h: 1200, m2: 2.88, line: "UVIXPRINT", link, ...x }), toOrd = (orderId) => ({ kind: "order", orderId, client: "x" });
const pay = (id, amount, date, x = {}) => ({ id, amount, date, paymentType: "naqd", fact, ...x });
const leads = [{ id: "l1", customer: "Aziz", telegramChatId: "111", telegramUsername: "aziz_1" }, { id: "l2", customer: "Aziz", telegramChatId: "222", telegramUsername: "aziz_2" }];
const orders = [
  { id: "o1", orderNumber: "O1", customer: "Aziz", leadId: "l1", title: "Panel", manager: "Behruz", date: "2026-12-04", agreementUzs: 5000000, printRate: 10, printUsd: 12000, areaEst: 6, payments: [pay("p1", 3000000, "2026-11-28"), pay("p2", 2000000, "2026-12-15")] },
  { id: "o2", orderNumber: "O2", customer: "Aziz", leadId: "l1", title: "Eshik", date: "2026-12-12", agreementUzs: 3000000, payments: [pay("p3", 1000000, "2026-12-12")] },
  { id: "o3", orderNumber: "O3", customer: "Aziz", leadId: "l2", title: "Fon", date: "2026-12-20", agreementUzs: 700000, printRate: 10, printUsd: 12000, areaEst: 2.5, matNone: true, payments: [pay("p4", 200000, "2026-12-20", { chatId: "222" }), pay("p5", 500000, "2026-12-21", { chatId: "111" })] },
];
const transactions = [
  { id: "t1", type: "chiqim", date: "2026-12-05", category: "Material", subcategory: "Oyna", note: "4 mm", amount: 1000000, paymentType: "karta", relatedOrderId: "o1" },
  { id: "t2", type: "chiqim", date: "2026-12-06", category: "Ijara", amount: 400000, _fullAmount: 800000, paymentType: "bank" }, { id: "t3", type: "chiqim", date: "2026-11-06", category: "Ijara", amount: 1, paymentType: "naqd" }, { id: "t4", type: "chiqim", date: "2026-12-07", category: "X", amount: 9, deletedAt: "x" }];
const jobs = [job(1, "05", toOrd("o1")), job(2, "06", toOrd("o1")), job(3, "13", toOrd("o2")), job(4, "14", null), job(5, "15", { kind: "chat", chatId: "222", client: "Aziz" })];
const open = [{ id: "w1", type: "naqd", date: "2026-12-09", amount: 330000, text: "egasi noma'lum" }, { id: "w2", type: "karta", date: "2026-10-09", amount: 5 }];
const rep = accReport({ jobs, orders, transactions, leads, open, range: D }), src = { transactions, orders };
const conf = (x = {}) => ({ sh: [sheetOf("acc")], per: "own", from: D[0], to: D[1], st: "all", acc: [], ...x }), rows = (k, x, s) => rowsOf({ ...sheetOf(k), ...s }, conf(x), rep, src);
const sum = (l, k) => l.reduce((a, r) => a + (r[k] || 0), 0);

test("akkauntlar varag'i: jamlar «Akkauntlar va PRN» hisoboti bilan bir xil, bir xil ismlar ajralib turadi", () => {
  const r = rows("acc");
  assert.deepEqual(r.map((x) => x.who).sort(), ["Aziz @aziz_1", "Aziz @aziz_2"]);
  assert.deepEqual(["sum", "paid", "left"].map((k) => sum(r, k)), [rep.total.sum, rep.total.paid, rep.total.debt]);
  for (const a of r) assert.equal(a.paid, sum(a.l, "paid"));
  const [o1, o2] = r.find((x) => x.a === "c:111").l;
  assert.deepEqual([o1.print, o1.mat, o1.rest, o1.prn, o1.m2, o1.hm, o1.soft], [Math.round(5.76 * 120000), 1000000, 5000000 - 691200 - 1000000, 2, 5.76, 6, false]);
  assert.deepEqual([o2.print, o2.mat, o2.rest, o2.hm], [null, null, null, null], "noma'lum narsa nol emas, bo'sh");
});
test("qo'lda yozilgan kvadrat PRN bog'lansa ham yozilganicha; PRN'i yo'q ishda faqat o'zi", () => {
  const o3 = rows("ord").find((x) => x.no === "O3");
  assert.deepEqual([o3.hm, o3.m2, o3.soft], [2.5, null, true]);
});
test("buyurtmalar varag'i: boshqa akkaunt to'lagani ham «To'langan»da, akkauntlarda esa bir marta", () => {
  const o3 = rows("ord").find((x) => x.no === "O3");
  assert.deepEqual([o3.paid, o3.left], [700000, 0]);
  assert.equal(sum(rows("acc"), "paid"), 6700000);
});
test("to'lovlar: faqat davrdagilari, har biri bir marta; bog'lanmagan pul ham ko'rinadi", () => {
  const r = rows("pay");
  assert.deepEqual(r.map((x) => [x.date, x.amt, x.who]).filter((x) => x[1] === 330000), [["2026-12-09", 330000, "Bog'lanmagan"]]);
  assert.equal(sum(r, "amt"), 2000000 + 1000000 + 200000 + 500000 + 330000);
  assert.equal(rows("pay", { acc: ["c:222"] }).length, 1, "akkaunt tanlansa — faqat o'shaniki");
});
test("rasxodlar: to'liq summa, o'chirilgani va boshqa oydagisi yo'q, bog'langan ishi yozilgan; PRN: bog'lanmagani ham bor", () => {
  const r = rows("exp");
  assert.deepEqual(r.map((x) => [x.cat, x.amt, x.note, x.who]), [["Material", 1000000, "Oyna, 4 mm", "Aziz @aziz_1"], ["Ijara", 800000, "", ""]]);
  const p = rows("prn");
  assert.deepEqual([p.length, p.find((x) => x.name === "f4.prn").who, p.find((x) => x.name === "f5.prn").st], [5, "Bog'lanmagan", "bog'lanmagan"]);
});
test("filtr va saralash: qarzi bor / to'liq to'langan; bo'sh qiymat doim oxirida", () => {
  assert.deepEqual(rows("ord", { st: "debt" }).map((x) => x.no), ["O2"]);
  assert.deepEqual(rows("ord", { st: "paid" }).map((x) => x.no).sort(), ["O1", "O3"]);
  for (const d of [1, -1]) assert.equal(rows("ord", {}, { c: ["hm"], s: ["hm", d] }).at(-1).no, "O2");
});
test("ish nomi faqat hisobotda o'zgaradi: hamma varaqda ko'rinadi, asl nomi saqlanadi, buyurtmaga tegilmaydi", () => {
  const nm = { o1: "Oshxona paneli" }, before = JSON.stringify(orders);
  for (const k of ["ord", "pay", "prn", "exp"]) { const x = rows(k, { nm }).find((q) => q.oid === "o1"); assert.deepEqual([k, x.job, x.old], [k, "Oshxona paneli", "4-dekabr, Panel"]); }
  assert.equal(JSON.stringify(orders), before);
});
test("saqlangan shablon: noma'lum varaq, ustun va qiymatlar tashlanadi; oy boshida o'tgan oy", () => {
  assert.deepEqual(cleanConfig({ sh: [{ k: "acc", c: ["who", "yoq", "who", "__proto__"], s: ["sum", 1] }, { k: "zz" }], per: "x", st: "y", nm: { a: " ", b: "Nom", c: 5 } }), { sh: [{ k: "acc", c: ["who"], w: {}, s: null }], per: "now", from: "", to: "", st: "all", acc: [], nm: { b: "Nom" } });
  assert.equal(cleanConfig({ sh: [] }), null);
  assert.deepEqual(rangeOf(defaultTemplates(new Date(2027, 0, 2))[0].c, new Date(2027, 0, 2)), ["2026-12-01", "2026-12-31"]);
  assert.deepEqual(rangeOf({ per: "q" }, new Date(2027, 0, 20)), ["2026-11-01", "2027-01-31"]);
  for (const t of defaultTemplates()) assert.deepEqual(cleanConfig(t.c), t.c);
});
test("haqiqiy .xlsx: ekrandagi ustunlar va nomlar, jamlar formula bilan va natijasi to'g'ri, guruhlar yopiq", async () => {
  const c = conf({ sh: [...Object.keys(K).map((k) => sheetOf(k)), sheetOf("ord", "paid job")], nm: { o1: "=1+1" } }), buf = await buildXb(ExcelJS, c, rep, src, { opened: new Set(["c:111"]) }).xlsx.writeBuffer();
  if (process.env.XB_OUT) fs.writeFileSync(process.env.XB_OUT, Buffer.from(buf));
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
  assert.deepEqual(wb.worksheets.map((w) => w.name), ["Akkauntlar", "Buyurtmalar", "To'lovlar", "Rasxodlar", "PRN fayllar", "Buyurtmalar 2"]);
  const ws = wb.getWorksheet("Akkauntlar"), M = model(c.sh[0], c, rep, src);
  assert.deepEqual(ws.getRow(1).values.slice(1), M.heads.map((h) => h.t));
  const names = []; ws.eachRow((r) => names.push(r.getCell(1).value)); assert.equal(names[2], "=1+1"); assert.equal(ws.getCell("A3").type, ExcelJS.ValueType.String, "matn formula bo'lib qolmaydi");
  let n = 0;
  wb.eachSheet((w) => { const val = (a) => { const v = w.getCell(a).value; return Number(v?.result ?? v) || 0; };
    w.eachRow((r) => r.eachCell((x) => { const q = x.value?.formula; if (!q) return; n++; const body = q.replace(/^SUBTOTAL\(109,(.*)\)$/, "SUM($1)"); let t = 0;
      for (const [, args] of body.matchAll(/SUM\(([^)]*)\)/g)) for (const a of args.split(",")) { const [f, l] = a.split(":"); if (!l) t += val(f); else for (let i = Number(f.replace(/\D/g, "")); i <= Number(l.replace(/\D/g, "")); i++) t += val(f.replace(/\d/g, "") + i); }
      assert.ok(Math.abs(t - (x.value.result || 0)) < 0.011, `${w.name} ${x.address}: ${q} = ${t}, yozilgani ${x.value.result}`); })); });
  assert.ok(n > 15, n);
  const lev = []; ws.eachRow((r) => lev.push([r.outlineLevel || 0, !!r.hidden])); assert.deepEqual(lev.filter((x) => x[0]).map((x) => x[1]), ws.getCell("A2").value === "Aziz @aziz_1" ? [false, false, false, true, true].slice(0, lev.filter((x) => x[0]).length) : lev.filter((x) => x[0]).map((x) => x[1]));
});
