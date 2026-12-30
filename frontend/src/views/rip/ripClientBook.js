// ripClientBook.js — «Mijozlar va to'lovlari» Excel varag'i (brauzersiz ham ishlaydi — test haqiqiy fayl chiqaradi).
// Har mijoz: ko'k sarlavha (avatar, nomi, jami) → RIP fayllari → fayli yo'q buyurtmalar → to'lovlar (yashil).
// Jamlar SUBTOTAL(9) formula: umumiy «Jami» mijoz jamlarini qayta qo'shmaydi, filtrga ergashadi.
const PX = 9525, FONT = "Calibri";
const line = { style: "thin", color: { argb: "FFD0D0D0" } };
const BORDER = { top: line, left: line, bottom: line, right: line };
const solid = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const spaced = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, " ");
const m2Of = (r) => (r.w && r.h ? Math.round(r.w * r.h / 1000) / 1000 : r.m2);
const COLS = [["n", "№", 6], ["who", "Mijoz", 32], ["img", "Rasm", 16], ["name", "Fayl nomi", 28], ["at", "Sana", 18], ["w", "Eni, mm", 10], ["h", "Bo'yi, mm", 10], ["m2", "Maydon, m²", 11], ["dpi", "DPI", 11], ["line", "Yo'nalish", 13], ["note", "Izoh", 32], ["sum", "Buyurtma summasi, so'm", 20], ["paid", "To'langan, so'm", 20]];
const LEFT = ["who", "name", "note"], MONEY = ["sum", "paid"];
const at = Object.fromEntries(COLS.map(([k], i) => [k, i + 1])), L = (k) => String.fromCharCode(64 + at[k]);

// images: thumb(row) va face(group) → { base64, extension, w, h } | null
export function buildClientBook(ExcelJS, groups, { thumb = () => null, face = () => null } = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "UVIX"; wb.created = new Date();
  const ws = wb.addWorksheet("Mijozlar", { views: [{ state: "frozen", xSplit: 2, ySplit: 1 }], pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:1" } });
  COLS.forEach(([, label, width], i) => {
    ws.getColumn(i + 1).width = width;
    Object.assign(ws.getCell(1, i + 1), { value: label, font: { name: FONT, bold: true, color: { argb: "FFFFFFFF" } }, fill: solid("FF1E7145"), border: BORDER, alignment: { vertical: "middle", horizontal: "center", wrapText: true } });
  });
  ws.getRow(1).height = 34;
  const reg = (i) => (i ? { ...i, id: wb.addImage({ base64: i.base64, extension: i.extension }) } : null);
  // exceljs xatosi: ketma-ket BIR XIL rasm qo'yilsa, boshqa rasmga ulanib qoladi — avatar ikki nusxada, navbat bilan qo'yiladi
  let prev = null;
  // Rasm katakka bog'lanadi: filtr qatorni yashirsa, rasm ham yashirinadi
  const put = (img, col, r, x, rowPx, size) => {
    if (!img) return;
    const w = size || img.w, h = size || img.h, y = (rowPx - h) / 2;
    const pt = (dx, dy) => ({ nativeCol: at[col] - 1, nativeColOff: Math.round(dx * PX), nativeRow: r - 1, nativeRowOff: Math.round(dy * PX) });
    prev = img.alt && prev === img.id ? img.alt.id : img.id;
    ws.addImage(prev, { tl: pt(x, y), br: pt(x + w, y + h), editAs: "twoCell" });
  };
  let r = 1, no = 0;
  const row = (height, { fill, bold, color } = {}) => {
    r++; ws.getRow(r).height = height;
    for (const [k] of COLS) Object.assign(ws.getCell(r, at[k]), { font: { name: FONT, ...(bold ? { bold } : {}), ...(color ? { color: { argb: color } } : {}) }, border: BORDER, ...(fill ? { fill: solid(fill) } : {}), alignment: { vertical: "middle", horizontal: MONEY.includes(k) ? "right" : LEFT.includes(k) ? "left" : "center", wrapText: !MONEY.includes(k), ...(k === "who" ? { indent: 6 } : {}) } });
    for (const k of MONEY) ws.getCell(r, at[k]).numFmt = "#,##0";
    ws.getCell(r, at.m2).numFmt = "0.000";
    return r;
  };
  const v = (k, x) => { ws.getCell(r, at[k]).value = x ?? null; };
  const who = (g, sub, size = 11) => v("who", { richText: [{ text: g.name, font: { name: FONT, bold: true, size } }, { text: `\n${sub}`, font: { name: FONT, size: 10, color: { argb: "FF555555" } } }] });
  const date = (x, fmt) => { v("at", x); ws.getCell(r, at.at).numFmt = fmt; };
  const heads = [];
  for (const g of groups) {
    const pic = face(g), f = reg(pic);
    if (f) f.alt = reg(pic);
    row(48, { fill: "FFDFE9F8", bold: true });
    const head = r, tg = g.username ? `@${g.username}` : g.chatId ? "Telegram" : "Telegram bog'lanmagan";
    who(g, `${tg} · ${g.files.length} ta fayl`, 13); put(f, "who", r, 6, 64, 44);
    for (const x of g.files) {
      row(70); no++;
      who(g, x.ref || "Buyurtma topilmadi"); put(f, "who", r, 10, 93, 34);
      const t = reg(thumb(x)); put(t, "img", r, t ? (117 - t.w) / 2 : 0, 93);
      v("n", no); v("name", x.name); v("w", x.w || null); v("h", x.h || null); v("dpi", x.dpi || null); v("note", x.note || null); v("line", x.line || null);
      date(x.at, "dd.mm.yyyy hh:mm");
      v("m2", x.w && x.h ? { formula: `ROUND(${L("w")}${r}*${L("h")}${r}/1000000,3)`, result: m2Of(x) } : x.m2);
      if (x.sum != null) { v("sum", x.sum); ws.getCell(r, at.sum).font = { name: FONT, bold: true }; }
      else { v("sum", x.sumText); ws.getCell(r, at.sum).font = { name: FONT, color: { argb: "FF767676" } }; }
      if (x.line === "UVONYX") Object.assign(ws.getCell(r, at.line), { fill: solid("FFFFEB9C"), font: { name: FONT, bold: true, color: { argb: "FF7A4400" } } });
    }
    for (const x of g.bare) {
      row(36);
      who(g, x.ref); put(f, "who", r, 13, 48, 28);
      v("name", x.title); date(x.at, "dd.mm.yyyy"); v("note", ["Bu ro'yxatda RIP fayli yo'q", x.note].filter(Boolean).join(" · ")); v("sum", x.sum ?? "—");
      if (x.sum) ws.getCell(r, at.sum).font = { name: FONT, bold: true };
    }
    for (const p of g.pays) {
      row(36, p.ok ? { fill: "FFEAF5E3" } : { fill: "FFFFF4D6", color: "FF7A4400" });
      who(g, p.ref); put(f, "who", r, 13, 48, 28);
      v("name", p.ok ? `${p.type}: to'langan` : `${p.type}: hali tasdiqlanmagan`); date(p.at, "dd.mm.yyyy");
      v("note", [p.ok ? "" : `${spaced(p.amount)} so'm, jamiga kirmaydi`, p.note].filter(Boolean).join(" · ") || null);
      if (p.ok) { v("n", "✓"); v("paid", p.amount); for (const k of ["n", "name", "paid"]) ws.getCell(r, at[k]).font = { name: FONT, bold: true, color: { argb: "FF166534" } }; }
    }
    if (!g.pays.length) { row(26, { fill: "FFFFF4D6", color: "FF7A4400" }); who(g, "to'lov topilmadi"); ws.getRow(r).height = 36; put(f, "who", r, 13, 48, 28); v("name", "To'lov topilmadi"); v("note", g.orders ? "Buyurtmasiga hali to'lov bog'lanmagan" : "Bu mijozga buyurtma bog'lanmagan"); }
    const last = r, back = r; r = head;
    v("note", !g.orders ? null : g.debt ? `Qoldi: ${spaced(g.debt)} so'm` : g.over ? `Ortiqcha to'langan: ${spaced(g.over)} so'm` : g.sum ? "To'liq to'langan" : null);
    const sub = (k, result) => v(k, { formula: `SUBTOTAL(9,${L(k)}${head + 1}:${L(k)}${last})`, result });
    sub("m2", Math.round(g.files.reduce((a, x) => a + m2Of(x), 0) * 1000) / 1000); sub("sum", g.sum); sub("paid", g.paid);
    ws.getCell(r, at.paid).font = { name: FONT, bold: true, size: 13, color: { argb: "FF14532D" } };
    r = back; heads.push(head);
  }
  const end = r;
  row(28, { fill: "FFE2EFDA", bold: true });
  v("who", "Jami"); ws.getCell(r, at.who).alignment = { vertical: "middle", horizontal: "left" };
  v("name", `${groups.length} ta mijoz, ${no} ta fayl`);
  const all = (k, result) => v(k, { formula: `SUBTOTAL(9,${L(k)}2:${L(k)}${end})`, result });
  all("m2", Math.round(groups.reduce((a, g) => a + g.files.reduce((s, x) => s + m2Of(x), 0), 0) * 1000) / 1000);
  all("sum", groups.reduce((a, g) => a + g.sum, 0)); all("paid", groups.reduce((a, g) => a + g.paid, 0));
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: end, column: COLS.length } };
  return wb;
}
