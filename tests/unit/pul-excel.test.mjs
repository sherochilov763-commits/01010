// Pul → Rasxodlar: rasmli Excel — jami ekrandagiga teng, guruhlar ochiladi, formula va diagramma joyida
import test from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { buildPulBook, catTree } from "../../frontend/src/lib/pulExcel.js";
import { catLooks, isMaterial } from "../../frontend/src/lib/catPics.js";
const rq = createRequire(new URL("../../frontend/package.json", import.meta.url)), ExcelJS = rq("exceljs"), JSZip = rq("jszip");
const R = (date, cat, sub, amount, title = "x", wallet = "Naqd UVIX") => ({ date, cat, sub, amount, title, wallet });
export const ROWS = [R("2026-12-03", "Material", "Xolst", 1480000), R("2026-12-10", "Material", "Akril", 930000), R("2026-12-22", "Material", "", 310000), R("2026-12-07", "Logistika", "Taxi", 64000, "Taksi <&>", "Karta UVIX"), R("2026-12-21", "Logistika", "Taxi", 48000), R("2026-12-05", "Ijara", "", 4000000, "Sex", "Bank UVIX"), R("2026-12-24", "", "", 230000), R("2026-12-29", "O'zimning turim", "Umumiy", 555)];
const PNG = { base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", extension: "png" };

test("kategoriya → subkategoriya → rasxod; jami va guruhlar", async () => {
  const buf = await buildPulBook(ExcelJS, JSZip, ROWS, { title: "Rasxodlar, dekabr 2026", sub: "Sinov", pics: () => PNG }), T = ROWS.reduce((a, r) => a + r.amount, 0);
  if (process.env.PUL_XLSX) writeFileSync(process.env.PUL_XLSX, buf);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf); const w = wb.getWorksheet("Rasxodlar"), q = wb.getWorksheet("Hisobot"), val = (c) => c.value?.result ?? c.value;
  assert.deepEqual(wb.worksheets.map((s) => s.name), ["Hisobot", "Rasxodlar"]);
  assert.equal(val(q.getCell("B6")), T); assert.equal(val(q.getCell("E6")), ROWS.length); assert.equal(val(q.getCell("H6")), "Ijara");
  const lev = { 0: 0, 1: 0, 2: 0 }; let pays = 0; w.eachRow((r, i) => { if (i > 4) { lev[r.outlineLevel || 0]++; if (typeof r.getCell(5).value === "number") pays += r.getCell(5).value; assert.equal(!!r.hidden, (r.outlineLevel || 0) > 0); } });
  assert.equal(pays, T); assert.deepEqual(lev, { 0: 6, 1: 7, 2: 5 }); // 5 kategoriya + jami; 4 subkategoriya + 3 to'g'ridan-to'g'ri rasxod; 5 ichki rasxod
  const tree = catTree(ROWS); assert.deepEqual(tree.map((c) => c.name), ["Ijara", "Material", "Kategoriyasiz", "Logistika", "O'zimning turim"]); assert.deepEqual(tree[1].subs.map((s) => s.name), ["Xolst", "Akril", "Subkategoriyasiz"]); assert.equal(tree[4].subs[0].name, null);
  const z = await JSZip.loadAsync(buf), x = async (p) => z.file(p).async("string"), chart = await x("xl/charts/chart1.xml");
  assert.ok(!/<c:dLbl>\s*<\/c:dLbl>/.test(chart)); assert.ok(chart.includes("$E$9:$E$13")); assert.ok(!(await x("xl/drawings/drawing1.xml")).includes("oneCellAnchor editAs"), "sxemada yo'q belgi — Excel faylni tuzatishga majbur bo'lmasin"); assert.equal((chart.match(/<c:dPt>/g) || []).length, 5); assert.ok((await x("xl/worksheets/sheet2.xml")).includes('summaryBelow="0"'));
  assert.equal((await x("[Content_Types].xml")).match(/chart1\.xml/g).length, 1); assert.equal(Object.values(z.files).filter((f) => f.dir).length, 0, "papka yozuvlari Excelni chalg'itmasin");
});
test("ranglar takrorlanmaydi, boshqacha yozilgan nomga ham rasm topiladi", () => {
  const l = catLooks(["Kraska", "Taksi", "Logistika", "A", "B", "Kategoriyasiz"]); assert.equal(new Set([...l.values()].map((x) => x.color)).size, 6); assert.equal(l.get("Taksi").key, "Logistika"); assert.equal(l.get("Kraska").color, "#d6247f");
});
test("mijozga faqat material rasxodi bog'lanadi", () => { assert.deepEqual(["Material", "Materiallar", "Ijara", "Logistika", "Xodimlar", "Kraska", "Boshqa", ""].map(isMaterial), [true, true, false, false, false, false, false, false]); });
