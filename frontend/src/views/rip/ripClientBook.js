// ripClientBook.js — «Mijozlar va to'lovlari» Excel varag'i (brauzersiz ham ishlaydi — test haqiqiy fayl chiqaradi).
// Har mijoz: ko'k sarlavha (avatar, nomi, jami) → RIP fayllari → fayli yo'q buyurtmalar → to'lovlar (yashil).
// Jamlar SUBTOTAL(9) formula: umumiy «Jami» mijoz jamlarini qayta qo'shmaydi, filtrga ergashadi.
import { picBook } from "./ripPics.js";

const FONT = "Calibri";
const line = { style: "thin", color: { argb: "FFD0D0D0" } };
const BORDER = { top: line, left: line, bottom: line, right: line };
const solid = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const spaced = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, " ");
const m2Of = (r) => (r.w && r.h ? Math.round(r.w * r.h / 1000) / 1000 : r.m2);
const COLS = [["n", "№", 6], ["who", "Mijoz", 32], ["ref", "Buyurtma", 18], ["img", "Rasm", 16], ["name", "Fayl nomi", 28], ["at", "Sana", 18], ["w", "Eni, mm", 10], ["h", "Bo'yi, mm", 10], ["m2", "Maydon, m²", 11], ["dpi", "DPI", 11], ["line", "Yo'nalish", 13], ["note", "Izoh", 32], ["sum", "Buyurtma summasi, so'm", 20], ["paid", "To'langan, so'm", 20]];
const LEFT = ["who", "name", "note"], MONEY = ["sum", "paid"];
const at = Object.fromEntries(COLS.map(([k], i) => [k, i + 1])), L = (k) => String.fromCharCode(64 + at[k]);

// loose — { files, pays | null, skipped }: hech kimga bog'lanmaganlar, «Jami»dan pastda alohida (filtr va mijozlar jamiga kirmaydi)
// images: thumb(row) va face(group) → { base64, extension, w, h } | null
export function buildClientBook(ExcelJS, groups, { thumb = () => null, face = () => null, heldKnown = true, loose = null, range = null } = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "UVIX"; wb.created = new Date();
  const ws = wb.addWorksheet("Mijozlar", { views: [{ state: "frozen", xSplit: 2, ySplit: 1 }], pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:1" } });
  COLS.forEach(([, label, width], i) => {
    ws.getColumn(i + 1).width = width;
    Object.assign(ws.getCell(1, i + 1), { value: label, font: { name: FONT, bold: true, color: { argb: "FFFFFFFF" } }, fill: solid("FF1E7145"), border: BORDER, alignment: { vertical: "middle", horizontal: "center", wrapText: true } });
  });
  ws.getRow(1).height = 34;
  const { reg, put } = picBook(wb, ws);
  let r = 1, no = 0;
  const row = (height, { fill, bold, color } = {}) => {
    r++; ws.getRow(r).height = height;
    for (const [k] of COLS) Object.assign(ws.getCell(r, at[k]), { font: { name: FONT, ...(bold ? { bold } : {}), ...(color ? { color: { argb: color } } : {}) }, border: BORDER, ...(fill ? { fill: solid(fill) } : {}), alignment: { vertical: "middle", horizontal: MONEY.includes(k) ? "right" : LEFT.includes(k) ? "left" : "center", wrapText: !MONEY.includes(k), ...(k === "who" ? { indent: 6 } : {}) } });
    for (const k of MONEY) ws.getCell(r, at[k]).numFmt = "#,##0";
    ws.getCell(r, at.m2).numFmt = "0.000";
    return r;
  };
  const v = (k, x) => { ws.getCell(r, at[k]).value = x ?? null; };
  // «Mijoz» katagi mijozning HAMMA qatorida bir xil matn: filtrda bitta belgi butun mijozni (sarlavha, fayl, to'lov) ochadi
  const used = new Set(), label = new Map();
  for (const g of groups) {
    const base = g.username ? `@${g.username}` : g.chatId ? "Telegram" : "Telegram bog'lanmagan";
    let sub = base;
    for (let i = 2; used.has(`${g.name}\n${sub}`.toLowerCase()); i++) sub = `${base} (${i})`;
    used.add(`${g.name}\n${sub}`.toLowerCase()); label.set(g, sub);
  }
  const who = (g, ref, size = 11) => { v("who", { richText: [{ text: g.name, font: { name: FONT, bold: true, size } }, { text: `\n${label.get(g)}`, font: { name: FONT, size: 10, color: { argb: "FF555555" } } }] }); v("ref", ref || null); };
  const date = (x, fmt) => { v("at", x); ws.getCell(r, at.at).numFmt = fmt; };
  const heads = [], dd = (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
  const period = !range || range[0] === "0000-00-00" ? "hamma vaqt" : range[0] === range[1] ? dd(range[0]) : `${dd(range[0])}–${dd(range[1])}`;
  const band = (text, note = "", color = "FF7A4400", fill = "FFFFEB9C") => { row(note.length > 30 ? 50 : 32, { fill, bold: true, color }); v("who", text); v("note", note || null); ws.mergeCells(r, at.who, r, at.at); ws.getCell(r, at.who).alignment = { vertical: "middle", horizontal: "left", wrapText: true }; };
  const sumOf = (l, k) => l.reduce((a, x) => a + (x[k] || 0), 0);
  const fileRow = (x) => {
    const t = reg(thumb(x)); put(t, at.img, r, t ? (117 - t.w) / 2 : 0, 93);
    v("name", x.name); v("w", x.w || null); v("h", x.h || null); v("dpi", x.dpi || null); v("note", x.note || null); v("line", x.line || null);
    date(x.at, "dd.mm.yyyy hh:mm");
    v("m2", x.w && x.h ? { formula: `ROUND(${L("w")}${r}*${L("h")}${r}/1000000,3)`, result: m2Of(x) } : x.m2);
    if (x.line === "UVONYX") Object.assign(ws.getCell(r, at.line), { fill: solid("FFFFEB9C"), font: { name: FONT, bold: true, color: { argb: "FF7A4400" } } });
  };
  if (loose) {
    const has = loose.files.length || loose.pays?.length;
    band(`Davr: ${period}. ${has ? `Bog'lanmagan: ${loose.files.length} ta RIP fayl${loose.pays ? `, ${loose.pays.length} ta kirim (${spaced(sumOf(loose.pays, "amount"))} so'm)` : ""}. Ro'yxati eng pastda` : loose.pays ? "Bog'lanmagan RIP fayl ham, kirim ham yo'q" : "Bog'lanmagan RIP fayl yo'q"}`);
  }
  let noRip = false;
  for (const g of groups) {
    if (!g.files.length && !noRip) { noRip = true; band("Shu davrda puli bor, lekin RIP fayli bog'lanmagan mijozlar"); }
    const f = reg(face(g), true);
    row(48, { fill: "FFDFE9F8", bold: true });
    const head = r;
    who(g, "", 13); v("name", g.files.length ? `${g.files.length} ta fayl` : "RIP fayl bog'lanmagan"); put(f, at.who, r, 6, 64, 44);
    for (const x of g.files) {
      row(70); no++;
      who(g, x.ref || "Buyurtma topilmadi"); put(f, at.who, r, 10, 93, 34);
      fileRow(x); v("n", no);
      if (x.sum != null) { v("sum", x.sum); ws.getCell(r, at.sum).font = { name: FONT, bold: true }; }
      else { v("sum", x.sumText); ws.getCell(r, at.sum).font = { name: FONT, color: { argb: "FF767676" } }; }
    }
    for (const x of g.bare) {
      row(36);
      who(g, x.ref); put(f, at.who, r, 13, 48, 28);
      v("name", x.title); date(x.at, "dd.mm.yyyy"); v("note", ["Bu ro'yxatda RIP fayli yo'q", x.note].filter(Boolean).join(" · ")); v("sum", x.sum ?? "—");
      if (x.sum) ws.getCell(r, at.sum).font = { name: FONT, bold: true };
    }
    for (const p of g.pays) {
      row(36, p.ok ? { fill: "FFEAF5E3" } : { fill: "FFFFF4D6", color: "FF7A4400" });
      who(g, p.ref); put(f, at.who, r, 13, 48, 28);
      v("name", p.ok ? `${p.type}: to'langan` : `${p.type}: hali tasdiqlanmagan`); date(p.at, "dd.mm.yyyy");
      v("note", [p.ok ? "" : `${spaced(p.amount)} so'm, jamiga kirmaydi`, p.note].filter(Boolean).join(" · ") || null);
      if (p.ok) { v("n", "✓"); v("paid", p.amount); for (const k of ["n", "name", "paid"]) ws.getCell(r, at[k]).font = { name: FONT, bold: true, color: { argb: "FF166534" } }; }
    }
    if (!g.pays.length) { row(26, { fill: "FFFFF4D6", color: "FF7A4400" }); who(g, ""); ws.getRow(r).height = 36; put(f, at.who, r, 13, 48, 28); v("name", "To'lov bog'lanmagan"); v("note", g.payers?.length ? "To'lovi boshqa akkauntdan" : g.orders ? "Buyurtmasiga hali to'lov bog'lanmagan" : "Bu mijozga buyurtma ham, to'lov ham bog'lanmagan"); }
    const last = r, back = r; r = head;
    const state = !g.orders ? "" : g.debt ? `Qoldi: ${spaced(g.debt)} so'm` : g.over ? `Ortiqcha to'langan: ${spaced(g.over)} so'm` : g.sum ? "To'liq to'langan" : "";
    v("note", [state, g.held ? `Buyurtmasiz pul: ${spaced(g.held)} so'm` : ""].filter(Boolean).join(" · ") || null);
    const sub = (k, result) => v(k, { formula: `SUBTOTAL(9,${L(k)}${head + 1}:${L(k)}${last})`, result });
    sub("m2", Math.round(g.files.reduce((a, x) => a + m2Of(x), 0) * 1000) / 1000); sub("sum", g.sum); sub("paid", g.paid);
    ws.getCell(r, at.paid).font = { name: FONT, bold: true, size: 13, color: { argb: "FF14532D" } };
    r = back; heads.push(head);
  }
  const end = r;
  row(28, { fill: "FFE2EFDA", bold: true });
  v("who", "Jami"); ws.getCell(r, at.who).alignment = { vertical: "middle", horizontal: "left" };
  v("name", { formula: `SUBTOTAL(2,${L("n")}2:${L("n")}${end})`, result: no }); ws.getCell(r, at.name).numFmt = '0" ta fayl"'; // filtrda ko'rinib turganlari
  if (!heldKnown) v("note", "Buyurtmasiz pul ko'rsatilmagan (faqat rahbarga)");
  const all = (k, result) => v(k, { formula: `SUBTOTAL(9,${L(k)}2:${L(k)}${end})`, result });
  all("m2", Math.round(groups.reduce((a, g) => a + g.files.reduce((s, x) => s + m2Of(x), 0), 0) * 1000) / 1000);
  all("sum", groups.reduce((a, g) => a + g.sum, 0)); all("paid", groups.reduce((a, g) => a + g.paid, 0));
  if (range && range[0] !== "0000-00-00") {
    row(26, { fill: "FFF3F8F1" }); v("who", "Shundan tanlangan davrda tushgan pul"); v("note", `${period}. Filtrga ergashmaydi`); v("paid", sumOf(groups, "inRange")); ws.getCell(r, at.who).alignment = { vertical: "middle", horizontal: "left", wrapText: true };
  }
  if (loose) {
    row(14);
    band(`BOG'LANMAGAN RIP FAYLLAR: ${loose.files.length} ta`, `${period}. Mijozlar jamiga kirmaydi`);
    loose.files.forEach((x, i) => { row(70, { fill: "FFFFFBEF" }); v("who", "Bog'lanmagan"); v("ref", "Bog'lanmagan"); fileRow(x); v("n", i + 1); });
    if (loose.pays) {
      band(`BOG'LANMAGAN KIRIMLAR: ${loose.pays.length} ta, ${spaced(sumOf(loose.pays, "amount"))} so'm`, `${period}. Mijozlar jamiga kirmaydi`);
      loose.pays.forEach((p, i) => {
        row(30, { fill: "FFFFFBEF" }); v("n", i + 1); v("who", "Bog'lanmagan"); v("ref", "Bog'lanmagan"); v("name", `${p.type}${p.card ? ` ••${p.card}` : ""}: kirim`); date(p.at, "dd.mm.yyyy");
        v("note", [p.text, p.part ? "Bir qismi bog'langan, bu qoldig'i" : "", p.cur ? `${p.curAmount} ${p.cur}, so'm jamiga kirmaydi` : ""].filter(Boolean).join(" · ") || null);
        if (!p.cur) v("paid", p.amount);
      });
    } else band("BOG'LANMAGAN KIRIMLAR ko'rsatilmagan: ularni faqat rahbar ko'radi");
    if (loose.skipped) band(`Ro'yxatga kirmagan fayllar: ${loose.skipped} ta (brak, namuna, Qayta RIP, BMP va rasm fayllar)`, period);
  }
  // Filtr ishlaydi, saralash yopiq (parolsiz himoya): saralansa qatorlar mijozidan ajralib, mijoz jamlari noto'g'ri chiqardi.
  // Kataklar ochiq — yozish, o'zgartirish mumkin; himoyani «Снять защиту листа» bilan olsa bo'ladi.
  for (let i = 1; i <= r; i++) for (const [k] of COLS) ws.getCell(i, at[k]).protection = { locked: false };
  ws.sheetProtection = { sheet: true, autoFilter: true, ...Object.fromEntries(["formatCells", "formatColumns", "formatRows", "insertRows", "deleteRows", "insertColumns", "deleteColumns", "insertHyperlinks"].map((k) => [k, true])) };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: end, column: COLS.length } };
  return wb;
}
