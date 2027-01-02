// pulExcel.js — Pul → Rasxodlar: rasmli Excel hisobot (tasdiqlangan namuna, 02.01.2027).
// 1-varaq «Hisobot»: kategoriyalar rasmi bilan, ulushi va doira diagramma. 2-varaq «Rasxodlar»: kategoriya → subkategoriya → rasxodlar, guruh bo'lib ochiladi.
// Summalar formula bilan; jami — ekrandagi ro'yxat jamiga teng (o'sha qatorlardan yasaladi).
// ExcelJS diagramma yoza olmaydi — tayyor faylga JSZip bilan haqiqiy Excel diagrammasi qo'shiladi.
import { catLooks } from "./catPics.js";

const NOCAT = "Kategoriyasiz", NOSUB = "Subkategoriyasiz", N = "#,##0", PC = "0.0%";
const sum = (l) => l.reduce((a, r) => a + r.amount, 0);
const argb = (c) => `FF${c.replace("#", "").toUpperCase()}`;
const fill = (c) => ({ type: "pattern", pattern: "solid", fgColor: { argb: argb(c) } });
const edge = { bottom: { style: "thin", color: { argb: "FFDFE3E8" } } };
const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]);
const subOf = (r) => (r.sub && r.sub !== "Umumiy" ? r.sub : "");

// [{ name, rows, subs: [{ name | null, rows }] }] — katta summadan kichikka; bitta nomsiz subkategoriya bo'lsa — to'g'ridan-to'g'ri rasxodlar
export function catTree(rows) {
  const by = new Map(); for (const r of rows) { const k = r.cat || NOCAT; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
  const day = (l) => [...l].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return [...by].map(([name, l]) => {
    const s = new Map(); for (const r of l) { const k = subOf(r); if (!s.has(k)) s.set(k, []); s.get(k).push(r); }
    const subs = s.size === 1 && s.has("") ? [{ name: null, rows: day(l) }] : [...s].map(([k, x]) => ({ name: k || NOSUB, rows: day(x) })).sort((a, b) => sum(b.rows) - sum(a.rows));
    return { name, rows: l, subs };
  }).sort((a, b) => sum(b.rows) - sum(a.rows));
}

const ST = { head: { bold: true, bg: "#1F5FD6", fg: "#FFFFFF" }, cat: { bold: true, bg: "#EAF1FD" }, warn: { bold: true, bg: "#FFF3CF" }, sub: { bold: true }, pay: { fg: "#4B535D" }, tot: { bold: true, bg: "#1C2B45", fg: "#FFFFFF" } };
function put(ws, r, c, value, st = {}, { fmt, right, indent, size = 12 } = {}) {
  const x = ws.getCell(r, c); if (value !== undefined) x.value = value;
  x.font = { name: "Calibri", size, bold: !!st.bold, color: { argb: argb(st.fg || "#1C2B45") } }; if (st.bg) x.fill = fill(st.bg);
  x.border = edge; x.alignment = { vertical: "middle", horizontal: right ? "right" : "left", ...(indent ? { indent } : {}) }; if (fmt) x.numFmt = fmt;
  return x;
}
const f = (formula, result) => ({ formula, result });

// rows: [{ date: "YYYY-MM-DD", title, cat, sub, wallet, amount }]; pics: (kategoriya nomi) → { base64, extension } | null
export async function buildPulBook(ExcelJS, JSZip, rows, { title, sub, pics = () => null }) {
  const tree = catTree(rows), T = sum(rows), looks = catLooks(tree.map((c) => c.name)), wb = new ExcelJS.Workbook();
  const q = wb.addWorksheet("Hisobot", { views: [{ showGridLines: false, zoomScale: 110 }], pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 1 } });
  const w = wb.addWorksheet("Rasxodlar", { properties: { outlineLevelRow: 2 }, views: [{ state: "frozen", xSplit: 1, ySplit: 4, showGridLines: false }], pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  w.properties.outlineProperties = { summaryBelow: false };

  // ---- Rasxodlar ----
  [40, 14, 18, 11, 17, 10].forEach((x, i) => { w.getColumn(i + 1).width = x; });
  w.getRow(1).height = 30; w.getCell("A1").value = title; w.getCell("A1").font = { name: "Calibri", size: 18, bold: true }; w.getCell("A1").alignment = { vertical: "middle" };
  w.getCell("A2").value = `Chapdagi + ni bossangiz, ichi ochiladi. Summalar so'mda. ${sub}`; w.getCell("A2").font = { name: "Calibri", size: 11, color: { argb: "FF5A626C" } };
  w.getRow(4).height = 24; ["Kategoriya", "Sana", "Hamyon", "Rasxodlar", "Summa", "Ulushi"].forEach((x, i) => put(w, 4, i + 1, x, ST.head, { right: i > 2 }));
  const size = (c) => c.subs.reduce((a, s) => a + s.rows.length + (s.name ? 1 : 0), 0), first = 5, TOT = first + tree.reduce((a, c) => a + 1 + size(c), 0);
  let r = first;
  const row = (lev, h) => { const x = w.getRow(r); x.height = h; if (lev) { x.outlineLevel = lev; x.hidden = true; } };
  const total = (st, name, l, a, b, lev, indent) => {
    row(lev, 21); put(w, r, 1, name, st, { indent }); put(w, r, 2, undefined, st); put(w, r, 3, undefined, st);
    put(w, r, 4, f(`SUBTOTAL(3,C${a}:C${b})`, l.length), st, { fmt: N, right: true }); put(w, r, 5, f(`SUBTOTAL(9,E${a}:E${b})`, sum(l)), st, { fmt: N, right: true });
    put(w, r, 6, f(`IF($E$${TOT}=0,0,E${r}/$E$${TOT})`, T ? sum(l) / T : 0), st, { fmt: PC, right: true });
  };
  const at = [];
  for (const c of tree) {
    total(c.name === NOCAT ? ST.warn : ST.cat, c.name, c.rows, r + 1, r + size(c), 0); at.push(r); r++;
    for (const s of c.subs) {
      if (s.name) { total(ST.sub, s.name, s.rows, r + 1, r + s.rows.length, 1, 2); r++; }
      for (const p of s.rows) {
        row(s.name ? 2 : 1, 19); put(w, r, 1, p.title || "Izohsiz", ST.pay, { indent: s.name ? 4 : 2 });
        put(w, r, 2, new Date(`${String(p.date).slice(0, 10)}T00:00:00Z`), ST.pay, { fmt: "dd.mm.yyyy" }); put(w, r, 3, p.wallet || "—", ST.pay); put(w, r, 4, undefined, ST.pay);
        put(w, r, 5, p.amount, ST.pay, { fmt: N, right: true }); put(w, r, 6, undefined, ST.pay); r++;
      }
    }
  }
  w.getRow(r).height = 24; put(w, r, 1, "Jami rasxod", ST.tot); put(w, r, 2, undefined, ST.tot); put(w, r, 3, undefined, ST.tot);
  put(w, r, 4, f(`SUBTOTAL(3,C${first}:C${r - 1})`, rows.length), ST.tot, { fmt: N, right: true }); put(w, r, 5, f(`SUBTOTAL(9,E${first}:E${r - 1})`, T), ST.tot, { fmt: N, right: true });
  put(w, r, 6, f(`IF(E${r}=0,0,1)`, T ? 1 : 0), ST.tot, { fmt: PC, right: true });
  const bar = (ws, ref, color) => ws.addConditionalFormatting({ ref, rules: [{ type: "dataBar", priority: 1, gradient: false, cfvo: [{ type: "num", value: 0 }, { type: "num", value: 1 }], color: { argb: argb(color) } }] });
  bar(w, `F${first}:F${r - 1}`, "#9DBDF2");

  // ---- Hisobot ----
  [2, 7.5, 27, 12, 19, 14, 3, 9, 9, 9, 9, 9, 9].forEach((x, i) => { q.getColumn(i + 1).width = x; });
  const txt = (cell, value, size, color, bold = false, fmt) => { const x = q.getCell(cell); x.value = value; x.font = { name: "Calibri", size, bold, color: { argb: argb(color) } }; x.alignment = { vertical: "middle", horizontal: "left" }; if (fmt) x.numFmt = fmt; };
  [[1, 12], [2, 34], [4, 10], [5, 20], [6, 38], [7, 12], [8, 24]].forEach(([i, h]) => { q.getRow(i).height = h; });
  txt("B2", title, 24, "#1C2B45", true); txt("B3", sub, 11, "#68707A");
  q.mergeCells("B6:D6"); q.mergeCells("H6:M6");
  txt("B5", "Jami rasxod", 12, "#68707A"); txt("B6", f(`Rasxodlar!E${TOT}`, T), 28, "#1F5FD6", true, N);
  txt("E5", "Rasxodlar soni", 12, "#68707A"); txt("E6", f(`Rasxodlar!D${TOT}`, rows.length), 22, "#1C2B45", true, N);
  txt("H5", "Eng katta rasxod", 12, "#68707A"); txt("H6", tree.length ? f("C9", tree[0].name) : "", 22, "#1C2B45", true);
  ["", "Kategoriya", "Rasxodlar", "Summa", "Ulushi"].forEach((x, i) => { put(q, 8, i + 2, x, { bold: true, fg: "#68707A" }, { right: i > 1 }).border = { bottom: { style: "medium", color: { argb: "FF1F5FD6" } } }; });
  tree.forEach((c, i) => {
    const k = 9 + i, s = at[i]; q.getRow(k).height = 39; put(q, k, 2, undefined); put(q, k, 3, f(`Rasxodlar!A${s}`, c.name), { bold: true }, { size: 13 });
    put(q, k, 4, f(`Rasxodlar!D${s}`, c.rows.length), {}, { fmt: N, right: true }); put(q, k, 5, f(`Rasxodlar!E${s}`, sum(c.rows)), { bold: true }, { fmt: N, right: true, size: 13 }); put(q, k, 6, f(`Rasxodlar!F${s}`, T ? sum(c.rows) / T : 0), {}, { fmt: PC, right: true });
    const p = pics(c.name); if (p) q.addImage(wb.addImage(p), { tl: { col: 1.12, row: k - 1 + 0.09 }, ext: { width: 42, height: 42 } }); // har kategoriyaga o'z nusxasi: ExcelJS bir xil rasmni ketma-ket qo'ysa adashadi
  });
  const e = 9 + tree.length; q.getRow(e).height = 28; put(q, e, 2, undefined, ST.tot); put(q, e, 3, "Jami rasxod", ST.tot, { size: 13 });
  [["D", rows.length, N], ["E", T, N], ["F", T ? 1 : 0, PC]].forEach(([c, v, m], i) => put(q, e, 4 + i, f(`SUM(${c}9:${c}${e - 1})`, v), ST.tot, { fmt: m, right: true, size: 13 }));
  bar(q, `F9:F${e - 1}`, "#BFD4F7");
  q.pageSetup.printArea = `A1:M${Math.max(e, 9) + 1}`;
  if (!q.getImages().length) q.addImage(wb.addImage({ base64: DOT, extension: "png" }), { tl: { col: 0, row: 0 }, ext: { width: 1, height: 1 } }); // diagramma uchun chizma qatlami kerak

  const z = await JSZip.loadAsync(await wb.xlsx.writeBuffer()), rd = (p) => z.file(p).async("string"), set = (p, s) => z.file(p, s, { createFolders: false });
  set("xl/charts/chart1.xml", chartXml(tree, T, looks, e - 1));
  set("[Content_Types].xml", (await rd("[Content_Types].xml")).replace("</Types>", '<Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>'));
  const rel = "xl/drawings/_rels/drawing1.xml.rels"; set(rel, (await rd(rel)).replace("</Relationships>", '<Relationship Id="rIdC1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart1.xml"/></Relationships>'));
  const cy = Math.round((32 + 52 * Math.max(tree.length, 4) + 36) * 9525), A = "http://schemas.openxmlformats.org/drawingml/2006/main";
  set("xl/drawings/drawing1.xml", (await rd("xl/drawings/drawing1.xml")).replace(/<xdr:oneCellAnchor editAs="\w+"/g, "<xdr:oneCellAnchor").replace("</xdr:wsDr>", `<xdr:oneCellAnchor><xdr:from><xdr:col>7</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>7</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="${430 * 9525}" cy="${cy}"/><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="9999" name="Diagramma" descr="Rasxodlar ulushi kategoriyalar bo'yicha"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off xmlns:a="${A}" x="0" y="0"/><a:ext xmlns:a="${A}" cx="0" cy="0"/></xdr:xfrm><a:graphic xmlns:a="${A}"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rIdC1"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`));
  for (const k of Object.keys(z.files)) if (z.files[k].dir) delete z.files[k]; // bo'sh papka yozuvlari kerak emas
  return z.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
const DOT = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

function chartXml(tree, T, looks, last) {
  const font = (sz, color, b) => `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}" b="${b}"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>`;
  const dPt = tree.map((c, i) => `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${looks.get(c.name).color.slice(1).toUpperCase()}"/></a:solidFill><a:ln w="25400"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:dPt>`).join("");
  const small = tree.map((c, i) => (T && sum(c.rows) / T >= 0.06 ? "" : `<c:dLbl><c:idx val="${i}"/><c:delete val="1"/></c:dLbl>`)).join(""); // tor bo'lakka foiz sig'maydi
  const pts = (fn) => `<c:ptCount val="${tree.length}"/>${tree.map((c, i) => `<c:pt idx="${i}"><c:v>${fn(c)}</c:v></c:pt>`).join("")}`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/><c:doughnutChart><c:varyColors val="1"/><c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>Rasxodlar</c:v></c:tx>${dPt}<c:dLbls>${small}<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${font(1200, "FFFFFF", 1)}<c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/><c:showLeaderLines val="0"/></c:dLbls><c:cat><c:strRef><c:f>Hisobot!$C$9:$C$${last}</c:f><c:strCache>${pts((c) => esc(c.name))}</c:strCache></c:strRef></c:cat><c:val><c:numRef><c:f>Hisobot!$E$9:$E$${last}</c:f><c:numCache><c:formatCode>#,##0</c:formatCode>${pts((c) => sum(c.rows))}</c:numCache></c:numRef></c:val></c:ser><c:firstSliceAng val="0"/><c:holeSize val="58"/></c:doughnutChart></c:plotArea><c:legend><c:legendPos val="b"/><c:overlay val="0"/>${font(1100, "4B535D", 0)}</c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:chartSpace>`;
}

// Brauzerda: rasmlarni PNG qilib, faylni yuklab beradi
export async function exportPulBook(rows, { title, sub, file }) {
  const { thumbPng, saveBlob } = await import("./xlsxImages.js"), looks = catLooks(catTree(rows).map((c) => c.name)), png = new Map();
  for (const [n, l] of looks) png.set(n, await thumbPng(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(l.svg.replace('width="42" height="42"', 'width="168" height="168"'))}`, 84, 84));
  const ExcelJS = await (await import("exceljs")).default, Z = await import("jszip"), JSZip = await (Z.default || Z);
  saveBlob(await buildPulBook(ExcelJS, JSZip, rows, { title, sub, pics: (n) => { const p = png.get(n); return p ? { base64: p.base64, extension: p.extension } : null; } }), file);
}
