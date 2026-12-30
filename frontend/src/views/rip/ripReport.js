// ripReport.js — RIP Arxiv Excel'i (tasdiqlangan namuna, 2026-12-30): rasm, fayl, mijoz (Telegram rasmi, buyurtma raqami),
// buyurtma summasi, sana, o'lcham, m², DPI, yo'nalish, izoh. Kun tartibida; summa buyurtmaning faqat birinchi faylida —
// aks holda jami bir necha barobar ko'payadi. «Jami» formula bilan: Excel'dagi filtrga ergashadi.
import { buildCustomers, custKey } from "../../lib/customers.js";
import { avatarColor } from "../../components/Avatar.jsx";
import { fetchChatAvatars } from "../../storage.js";
import { reportRows } from "./ripReportRows.js";

const PX = 9525;
const FONT = "Calibri";
const line = { style: "thin", color: { argb: "FFD0D0D0" } };
const BORDER = { top: line, left: line, bottom: line, right: line };
const solid = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });

const loadImg = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
export async function thumbPng(src) {
  const i = src && (await loadImg(src));
  if (!i?.naturalWidth) return null;
  const k = Math.min(108 / i.naturalWidth, 84 / i.naturalHeight), w = Math.max(4, Math.round(i.naturalWidth * k)), h = Math.max(4, Math.round(i.naturalHeight * k));
  const c = canvas(w * 2, h * 2), x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, w * 2, h * 2); x.drawImage(i, 0, 0, w * 2, h * 2);
  return { base64: c.toDataURL("image/jpeg", 0.85), extension: "jpeg", w, h };
}
export async function avatarPng(name, src) {
  const i = src && (await loadImg(src)), c = canvas(96, 96), x = c.getContext("2d");
  x.beginPath(); x.arc(48, 48, 48, 0, Math.PI * 2); x.clip();
  if (i?.naturalWidth) { const s = Math.min(i.naturalWidth, i.naturalHeight); x.drawImage(i, (i.naturalWidth - s) / 2, (i.naturalHeight - s) / 2, s, s, 0, 0, 96, 96); }
  else {
    x.fillStyle = avatarColor(name); x.fillRect(0, 0, 96, 96);
    x.fillStyle = "#fff"; x.font = "700 46px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText((name || "?").trim().charAt(0).toUpperCase(), 48, 51);
  }
  return { base64: c.toDataURL("image/png"), extension: "png", w: 44, h: 44 };
}
export async function pool(list, fn, n = 8) {
  const out = new Array(list.length); let k = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (k < list.length) { const i = k++; out[i] = await fn(list[i]); } }));
  return out;
}

export async function exportRipReport(jobs, { orders = [], leads = [], sums = true, file = "RIP_arxiv.xlsx" }) {
  const chatBy = new Map();
  for (const c of buildCustomers(orders, leads, [])) if (c.chatLead) for (const k of c.keys) chatBy.set(k, String(c.chatLead.telegramChatId));
  const rows = reportRows(jobs, orders, (name) => chatBy.get(custKey(name)) || null);
  const ids = [...new Set(rows.map((r) => r.chatId).filter(Boolean))];
  const urls = {};
  for (let i = 0; i < ids.length; i += 200) Object.assign(urls, (await fetchChatAvatars(ids.slice(i, i + 200)).catch(() => null))?.avatars || {});
  const people = new Map();
  for (const r of rows) if (r.client) people.set(r.chatId || r.client, r);
  const keys = [...people.keys()];
  const [thumbs, faces] = await Promise.all([pool(rows, (r) => thumbPng(r.thumb)), pool(keys, (k) => avatarPng(people.get(k).client, urls[people.get(k).chatId]))]);

  const ExcelJS = await (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "UVIX"; wb.created = new Date();
  const ws = wb.addWorksheet("RIP Arxiv", { views: [{ state: "frozen", xSplit: 3, ySplit: 1 }], pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:1" } });
  const cols = [["n", "№", 6], ["img", "Rasm", 16], ["name", "Fayl nomi", 28], ["who", "Mijoz", 30], ...(sums ? [["sum", "Buyurtma summasi, so'm", 20]] : []), ["at", "Sana", 18], ["w", "Eni, mm", 10], ["h", "Bo'yi, mm", 10], ["m2", "Maydon, m²", 11], ["dpi", "DPI", 11], ["line", "Yo'nalish", 13], ["note", "Izoh", 30]];
  const at = Object.fromEntries(cols.map(([k], i) => [k, i + 1])), L = (k) => String.fromCharCode(64 + at[k]);
  cols.forEach(([, label, width], i) => {
    ws.getColumn(i + 1).width = width;
    Object.assign(ws.getCell(1, i + 1), { value: label, font: { name: FONT, bold: true, color: { argb: "FFFFFFFF" } }, fill: solid("FF1E7145"), border: BORDER, alignment: { vertical: "middle", horizontal: "center", wrapText: true } });
  });
  ws.getRow(1).height = 34;
  // Rasm katakka bog'lanadi (twoCell — «katak bilan siljisin va o'lchami o'zgarsin»): filtr qatorni yashirsa, rasm ham yashirinadi
  const put = (img, col, r, x) => {
    if (!img) return;
    const y = (93 - img.h) / 2, pt = (dx, dy) => ({ nativeCol: at[col] - 1, nativeColOff: Math.round(dx * PX), nativeRow: r - 1, nativeRowOff: Math.round(dy * PX) });
    ws.addImage(img.id, { tl: pt(x, y), br: pt(x + img.w, y + img.h), editAs: "twoCell" });
  };
  const reg = (i) => (i ? { ...i, id: wb.addImage({ base64: i.base64, extension: i.extension }) } : null);
  const face = new Map(keys.map((k, i) => [k, reg(faces[i])]));
  rows.forEach((r, i) => {
    const n = i + 2;
    ws.getRow(n).height = 70;
    for (const [k] of cols) {
      const c = ws.getCell(n, at[k]);
      c.font = { name: FONT }; c.border = BORDER;
      c.alignment = { vertical: "middle", horizontal: k === "sum" ? "right" : ["name", "who", "note"].includes(k) ? "left" : "center", wrapText: true, ...(k === "who" && r.client ? { indent: 6 } : {}) };
    }
    const v = (k, x) => { ws.getCell(n, at[k]).value = x; };
    v("n", i + 1); v("name", r.name); v("w", r.w || null); v("h", r.h || null); v("dpi", r.dpi || null); v("note", r.note || null);
    if (r.client) v("who", { richText: [{ text: r.client, font: { name: FONT, bold: true } }, { text: `\n${r.ref}`, font: { name: FONT, size: 10, color: { argb: "FF555555" } } }] });
    if (sums) {
      const c = ws.getCell(n, at.sum);
      if (r.sum != null) { c.value = r.sum; c.numFmt = "#,##0"; c.font = { name: FONT, bold: true }; }
      else { c.value = r.sumText; c.font = { name: FONT, color: { argb: "FF767676" } }; }
    }
    v("at", r.at); ws.getCell(n, at.at).numFmt = "dd.mm.yyyy hh:mm";
    v("m2", r.w && r.h ? { formula: `ROUND(${L("w")}${n}*${L("h")}${n}/1000000,3)`, result: Math.round(r.w * r.h / 1000) / 1000 } : r.m2); ws.getCell(n, at.m2).numFmt = "0.000";
    v("line", r.line || null);
    if (r.line === "UVONYX") Object.assign(ws.getCell(n, at.line), { fill: solid("FFFFEB9C"), font: { name: FONT, bold: true, color: { argb: "FF7A4400" } } });
    const t = reg(thumbs[i]);
    put(t, "img", n, t ? (117 - t.w) / 2 : 0);
    if (r.client) put(face.get(r.chatId || r.client), "who", n, 8);
  });
  const last = rows.length + 1, T = last + 1;
  for (const [k] of cols) Object.assign(ws.getCell(T, at[k]), { font: { name: FONT, bold: true }, fill: solid("FFE2EFDA"), border: BORDER, alignment: { vertical: "middle", horizontal: k === "sum" ? "right" : k === "name" ? "left" : "center" } });
  ws.getRow(T).height = 26;
  ws.getCell(T, at.name).value = "Jami";
  const total = (k, fmt, result) => { const c = ws.getCell(T, at[k]); c.value = { formula: `SUBTOTAL(109,${L(k)}2:${L(k)}${last})`, result }; c.numFmt = fmt; };
  if (sums) total("sum", "#,##0", rows.reduce((a, r) => a + (r.sum || 0), 0));
  total("m2", "0.000", Math.round(rows.reduce((a, r) => a + (r.w && r.h ? Math.round(r.w * r.h / 1000) / 1000 : r.m2), 0) * 1000) / 1000);
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: last, column: cols.length } };

  saveBook(await wb.xlsx.writeBuffer(), file);
}
export function saveBook(buffer, file) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = file;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
