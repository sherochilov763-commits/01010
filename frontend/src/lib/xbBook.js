// xbBook.js — Excel konstruktori → .xlsx (brauzersiz ham ishlaydi — test haqiqiy fayl chiqaradi).
// Fayl ekrandagi jadvalning o'zi: ustunlar, tartib, saralash va ish nomlari bir xil; jamlar formula bilan.
import { F, K, canRename, isSum, model, toneOf, valueOf } from "./xbModel.js";

const argb = (c) => `FF${c.slice(1)}`, fill = (c) => ({ type: "pattern", pattern: "solid", fgColor: { argb: argb(c) } }), edge = { bottom: { style: "thin", color: { argb: "FFDFE3E8" } } };
const INK = "#1C2B45", MU = "#5A626C", TONE = { gr: "#166534", ro: "#B42318", am: "#8A4300" }, FMT = { s: "#,##0", i: "#,##0", m: "0.00", d: "dd.mm.yyyy" };
const col = (i) => { let n = i + 1, s = ""; while (n) { s = String.fromCharCode(65 + ((n - 1) % 26)) + s; n = Math.floor((n - 1) / 26); } return s; };
const plus = (c, rows) => { const l = rows.map((r) => `${c}${r}`), out = []; for (let i = 0; i < l.length; i += 200) out.push(`SUM(${l.slice(i, i + 200).join(",")})`); return out.join("+"); };
const date = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || "") ? new Date(`${d}T00:00:00Z`) : null);

// opened — ekranda ochiq turgan akkauntlar (faylda ham ochiq); qolgani chapdagi + bilan ochiladi
export function buildXb(ExcelJS, c, rep, src, { opened = new Set() } = {}) {
  const wb = new ExcelJS.Workbook(); wb.creator = "UVIX"; wb.created = new Date();
  const used = new Map();
  for (const s of c.sh) {
    if (!s.c.length) continue;
    const base = K[s.k][0], nth = (used.get(base) || 0) + 1; used.set(base, nth);
    const M = model(s, c, rep, src), acc = s.k === "acc";
    const ws = wb.addWorksheet(nth > 1 ? `${base} ${nth}` : base, { properties: { outlineLevelRow: acc ? 1 : 0, tabColor: { argb: "FF1F5FD6" } }, views: [{ state: "frozen", xSplit: 1, ySplit: 1, showGridLines: false }], pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:1" } });
    if (acc) ws.properties.outlineProperties = { summaryBelow: false };
    M.heads.forEach((h, i) => { ws.getColumn(i + 1).width = Math.max(9, Math.round(h.w / 6.6)); });
    const put = (r, i, v, k, { bold, fg = INK, bg, indent } = {}) => {
      const x = ws.getCell(r, i + 1), t = F[k][1]; if (v !== undefined && v !== null && v !== "") x.value = v;
      x.font = { name: "Calibri", size: 12, bold: !!bold, color: { argb: argb(fg) } }; if (bg) x.fill = fill(bg); x.border = edge;
      x.alignment = { vertical: "middle", horizontal: M.heads[i].n ? "right" : "left", ...(indent ? { indent } : {}) }; if (FMT[t]) x.numFmt = FMT[t];
    };
    ws.getRow(1).height = 24; M.heads.forEach((h, i) => put(1, i, h.t, h.k, { bold: true, fg: "#FFFFFF", bg: "#1F5FD6" }));
    let r = 1; const heads = [];
    const line = (row, kid, st, f) => { r++; ws.getRow(r).height = kid ? 20 : 22; s.c.forEach((k, i) => { const v = valueOf(k, row, kid), t = toneOf(k, row);
      put(r, i, f?.(k, i, v) ?? (F[k][1] === "d" ? date(v) : v), k, { ...st, fg: t ? TONE[t] : canRename(k, row, kid) || !kid ? INK : MU, ...(kid && i === 0 && !M.heads[0].n ? { indent: 2 } : {}) }); }); return r; };
    for (const row of M.rows) {
      if (!acc) { line(row); continue; }
      const h = r + 1, n = row.l.length;
      heads.push(line(row, false, { bold: true, bg: "#F1F5FD" }, (k, i, v) => (isSum(k) && k !== "jobs" && v !== null ? { formula: `SUM(${col(i)}${h + 1}:${col(i)}${h + n})`, result: v } : undefined)));
      for (const x of row.l) { line(x, true); const q = ws.getRow(r); q.outlineLevel = 1; q.hidden = !opened.has(row.a); }
    }
    const end = r; r++; ws.getRow(r).height = 24;
    if (M.rows.length) s.c.forEach((k, i) => { const v = M.sum[k], L = col(i); put(r, i, isSum(k) ? (v === null ? null : { formula: acc ? plus(L, heads) : `SUBTOTAL(109,${L}2:${L}${end})`, result: v }) : i === 0 ? "Jami" : null, k, { bold: true, fg: "#FFFFFF", bg: INK }); });
    else put(r, 0, "Bu davrda ma'lumot yo'q", "name", { fg: MU });
    if (!acc && M.rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: end, column: s.c.length } }; // jami filtrga qarab o'zgaradi (SUBTOTAL)
  }
  return wb;
}
