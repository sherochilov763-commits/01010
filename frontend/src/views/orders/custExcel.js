// custExcel.js — Buyurtmalar Exceli, mijoz bo'yicha (tasdiqlangan chizma, 31.12.2026): mijoz qatori [+]/[−] bilan ochiladi,
// har buyurtma bitta qator, to'lovlari bitta ustunda. Jamilar formula bilan: guruh yopilsa ham o'zgarmaydi, filtrga ergashadi.
import { avatarPng, imageUser, pool, saveBlob, thumbPng } from "../../lib/xlsxImages.js";
import { fetchChatAvatars } from "../../storage.js";
import { custExcelRows } from "./custExcelRows.js";
const PX = 9525, FONT = "Calibri";
const line = { style: "thin", color: { argb: "FFD0D0D0" } }, BORDER = { top: line, left: line, bottom: line, right: line };
const solid = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const TONE = { ok: { bold: true, color: { argb: "FF166534" } }, warn: { bold: true, color: { argb: "FF7A4400" } }, note: { size: 10, color: { argb: "FF555555" } } };
const COLS = [["n", "№", 6], ["who", "Mijoz", 30], ["num", "Buyurtma", 17], ["img", "Rasm", 14], ["title", "Ish", 26], ["date", "Sana", 13], ["stage", "Bosqich", 14], ["m2", "Kv/m", 9], ["sum", "Summa, so'm", 16], ["pays", "To'lovlar", 34], ["paid", "To'langan, so'm", 16], ["debt", "Qarz, so'm", 16]];
const at = Object.fromEntries(COLS.map(([k], i) => [k, i + 1])), L = (k) => String.fromCharCode(64 + at[k]);
const MONEY = '#,##0;-#,##0;"—"';

export async function exportCustomers(groups, { idx, stage, area, title, thumbOf, file }) {
  const rows = custExcelRows(groups, { idx, stage, area, title });
  if (!rows.length) throw new Error("Excel uchun buyurtma yo'q");
  const ids = [...new Set(rows.map((r) => r.chatId).filter(Boolean).map(String))], urls = {};
  for (let i = 0; i < ids.length; i += 200) Object.assign(urls, (await fetchChatAvatars(ids.slice(i, i + 200)).catch(() => null))?.avatars || {});
  const heads = rows.filter((r) => r.kind === "client"), orders = rows.filter((r) => r.kind === "order");
  const [faces, thumbs] = await Promise.all([pool(heads, (r) => avatarPng(r.name, urls[r.chatId])), pool(orders, (r) => thumbPng(thumbOf(r.id), 88, 56))]);
  const ExcelJS = await (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "UVIX"; wb.created = new Date();
  const ws = wb.addWorksheet("Mijozlar", { properties: { outlineLevelRow: 1 }, views: [{ state: "frozen", xSplit: 2, ySplit: 1, showGridLines: false }], pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:1" } });
  ws.properties.outlineProperties = { summaryBelow: false, summaryRight: false }; // [+]/[−] mijoz qatorining yonida
  COLS.forEach(([, label, w], i) => { ws.getColumn(i + 1).width = w; Object.assign(ws.getCell(1, i + 1), { value: label, font: { name: FONT, bold: true, color: { argb: "FFFFFFFF" } }, fill: solid("FF1E7145"), border: BORDER, alignment: { vertical: "middle", horizontal: "center", wrapText: true } }); });
  ws.getRow(1).height = 28;
  const put = (img, col, r, x, ht) => { // rasm katakka bog'lanadi: guruh yopilsa yoki filtrlansa, qatori bilan yashirinadi
    if (!img) return;
    const y = Math.max(0, (ht * 4 / 3 - img.h) / 2), pt = (dx, dy) => ({ nativeCol: at[col] - 1, nativeColOff: Math.round(dx * PX), nativeRow: r - 1, nativeRowOff: Math.round(dy * PX) });
    ws.addImage(img.id, { tl: pt(x, y), br: pt(x + img.w, y + img.h), editAs: "twoCell" });
  };
  const reg = (i) => (i ? { ...i, id: wb.addImage({ base64: i.base64, extension: i.extension }) } : null);
  const face = new Map(heads.map((r, i) => [r.name, imageUser(wb, faces[i])])), small = (i) => (i ? { ...i, w: 34, h: 34 } : null);
  const style = (r, fill) => { for (const [k] of COLS) { const c = ws.getCell(r, at[k]); c.font = { name: FONT }; c.border = BORDER; if (fill) c.fill = solid(fill); c.alignment = { vertical: "middle", wrapText: true, horizontal: ["sum", "paid", "debt"].includes(k) ? "right" : ["who", "title", "pays"].includes(k) ? "left" : "center", ...(k === "who" ? { indent: 6 } : k === "pays" ? { indent: 1 } : {}) }; } };
  const who = (r, bold) => ({ richText: [{ text: r.name, font: { name: FONT, bold: true, size: bold ? 13 : 11 } }, ...(r.sub ? [{ text: `\n${r.sub}`, font: { name: FONT, size: 10, color: { argb: "FF555555" } } }] : [])] });
  const ROSE = { argb: "FFB4233C" }, GREEN = { argb: "FF166534" };
  let i = 0, oi = 0;
  while (i < rows.length) {
    const h = rows[i], r = i + 2, last = r + h.count, mine = rows.slice(i + 1, i + 1 + h.count), add = (k) => mine.reduce((a, x) => a + x[k], 0);
    style(r, "FFDFE9F8"); ws.getRow(r).height = 42;
    ws.getCell(r, at.who).value = who(h, true); put(face.get(h.name)(), "who", r, 6, 42);
    ws.mergeCells(r, at.num, r, at.stage);
    Object.assign(ws.getCell(r, at.num), { value: `${h.count} ta buyurtma`, font: { name: FONT, bold: true }, alignment: { vertical: "middle", horizontal: "left", indent: 1 } });
    Object.assign(ws.getCell(r, at.pays), { value: h.pays ? `${h.pays} ta to'lov` : "To'lov yo'q", font: { name: FONT, bold: true } });
    for (const [k, fmt, color] of [["m2", "0.00"], ["sum", MONEY], ["paid", MONEY, GREEN], ["debt", MONEY, ROSE]]) Object.assign(ws.getCell(r, at[k]), { value: { formula: `SUBTOTAL(9,${L(k)}${r + 1}:${L(k)}${last})`, result: add(k) }, numFmt: fmt, font: { name: FONT, bold: true, ...(color ? { color } : {}) } });
    mine.forEach((o, j) => {
      const n = r + 1 + j, ht = Math.max(48, o.pays.length * 15.5 + 8);
      style(n); Object.assign(ws.getRow(n), { height: ht, outlineLevel: 1 });
      const v = (k, x, more) => Object.assign(ws.getCell(n, at[k]), { value: x, ...more });
      v("n", o.n); v("who", who(o)); put(small(face.get(o.name)()), "who", n, 10, ht); v("num", o.number);
      const t = reg(thumbs[oi++]); put(t, "img", n, t ? Math.max(2, (103 - t.w) / 2) : 0, ht);
      v("title", o.title, { font: { name: FONT, bold: true } });
      if (/^\d{4}-\d{2}-\d{2}$/.test(o.date)) v("date", new Date(`${o.date}T00:00:00Z`), { numFmt: "dd.mm.yyyy" });
      v("stage", o.stage || null); v("m2", o.m2 || null, { numFmt: "0.00" });
      v("sum", o.sum, { numFmt: MONEY, font: { name: FONT, bold: true } });
      v("pays", { richText: o.pays.map((p, z) => ({ text: `${z ? "\n" : ""}${p.t}`, font: { name: FONT, ...TONE[p.tone] } })) }, { fill: solid("FFF3FAEF") });
      v("paid", o.paid, { numFmt: MONEY, font: { name: FONT, color: GREEN } });
      v("debt", { formula: `MAX(0,${L("sum")}${n}-${L("paid")}${n})`, result: o.debt }, { numFmt: MONEY, font: { name: FONT, bold: true, color: ROSE } });
    });
    i += 1 + h.count;
  }
  const end = rows.length + 1, T = end + 1, all = (k) => orders.reduce((a, x) => a + x[k], 0);
  style(T, "FFE2EFDA"); ws.getRow(T).height = 28;
  Object.assign(ws.getCell(T, at.who), { value: "Jami", font: { name: FONT, bold: true, size: 12 }, alignment: { vertical: "middle", indent: 1 } });
  ws.mergeCells(T, at.num, T, at.stage);
  Object.assign(ws.getCell(T, at.num), { value: `${heads.length} ta mijoz, ${orders.length} ta buyurtma`, font: { name: FONT, bold: true }, alignment: { vertical: "middle", horizontal: "left", indent: 1 } });
  for (const [k, fmt, color] of [["m2", "0.00"], ["sum", MONEY], ["paid", MONEY, GREEN], ["debt", MONEY, ROSE]]) Object.assign(ws.getCell(T, at[k]), { value: { formula: `SUBTOTAL(9,${L(k)}2:${L(k)}${end})`, result: all(k) }, numFmt: fmt, font: { name: FONT, bold: true, size: 12, ...(color ? { color } : {}) } });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: end, column: COLS.length } };
  saveBlob(await wb.xlsx.writeBuffer(), file);
}
