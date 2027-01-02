// accBook.js — «Akkauntlar va PRN» Excel fayli (brauzersiz ham ishlaydi — test haqiqiy fayl chiqaradi). Tasdiqlangan chizma, 02.01.2027.
// 1) «Akkauntlar»: akkaunt → ishi → to'lovlari, puli nimadan iborat, PRN fayllari (chapdagi + bilan ochiladi);
// 2) «Puli bog'lanmagan PRN» (qizil); 3) «PRNi yo'q pul». Jamlar formula bilan. Ko'rinishi — rasmli rasxod hisoboti (pulExcel.js) bilan bir xil.
import { isWork } from "./orderName.js";
import { picBook } from "./xlsxPics.js";

const argb = (c) => `FF${c.replace("#", "").toUpperCase()}`, fill = (c) => ({ type: "pattern", pattern: "solid", fgColor: { argb: argb(c) } });
const edge = { bottom: { style: "thin", color: { argb: "FFDFE3E8" } } };
export const PIC_W = 96, PIC_H = 56; // PRN rasmi katakni to'ldiradi, px
const N = "#,##0", M2 = "0.00", DAY = "dd.mm.yyyy";
const C = { ink: "#1C2B45", mu: "#5A626C", blue: "#1F5FD6", green: "#166534", red: "#B42318", amber: "#8A4300", print: "#1F5FD6", mat: "#E08A1E", extra: "#1C9A50" };
const MON = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const sp = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, " "), dec = (n) => String(Math.round(n * 100) / 100).replace(".", ",");
const dd = (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
const date = (d) => { const s = String(d || "").slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00Z`) : null; };
const f = (formula, result) => ({ formula, result });
export const periodName = ([a, b]) => (a.slice(0, 7) === b.slice(0, 7) && a.endsWith("-01") ? `${MON[Number(a.slice(5, 7)) - 1]} ${a.slice(0, 4)}` : `${dd(a)}–${dd(b)}`);
// «A1+A9+…» — ish yoki akkaunt qatorlari yig'indisi (ichidagi qatorlar ikki marta sanalmaydi); juda uzun bo'lsa Excel rad etadi — bo'laklab SUM
const plus = (col, rows) => { const l = rows.map((r) => `${col}${r}`), out = []; for (let i = 0; i < l.length; i += 200) out.push(`SUM(${l.slice(i, i + 200).join(",")})`); return out.join("+") || "0"; };

// thumb(ish) va face(akkaunt) → { base64, extension, w, h } | null
export function buildAccBook(ExcelJS, rep, { thumb = () => null, face = () => null } = {}) {
  const wb = new ExcelJS.Workbook(), per = periodName(rep.range), T = rep.total;
  wb.creator = "UVIX"; wb.created = new Date();
  const faces = new Map(), faceOf = (a) => { if (!faces.has(a.key)) faces.set(a.key, face(a)); return faces.get(a.key); };
  function sheet(name, tab, widths, cols, title, color, head) {
    const ws = wb.addWorksheet(name, { properties: { outlineLevelRow: 2, tabColor: { argb: argb(tab) } }, pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    ws.properties.outlineProperties = { summaryBelow: false };
    widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    const txt = (r, c, v, size, col, bold = false, fmt) => { const x = ws.getCell(r, c); x.value = v; x.font = { name: "Calibri", size, bold, color: { argb: argb(col) } }; x.alignment = { vertical: "middle", horizontal: "left" }; if (fmt) x.numFmt = fmt; };
    ws.getRow(1).height = 32; txt(1, 1, title, 20, color, true);
    const top = head(ws, txt) + 1;
    ws.getRow(top).height = 24;
    const put = (r, c, v, { bold, fg = C.ink, bg, fmt, right, indent, size = 12, wrap } = {}) => { const x = ws.getCell(r, c); if (v !== undefined) x.value = v; if (c === widths.length && c !== 5) indent = 1; // izoh yonidagi raqamga yopishmasin
      x.font = { name: "Calibri", size, bold: !!bold, color: { argb: argb(fg) } }; if (bg) x.fill = fill(bg); x.border = edge; x.alignment = { vertical: "middle", horizontal: right ? "right" : "left", ...(indent ? { indent } : {}), ...(wrap ? { wrapText: true } : {}) }; if (fmt) x.numFmt = fmt; };
    cols.forEach(([label, right], i) => put(top, i + 1, label, { bold: true, fg: "#FFFFFF", bg: tab, right }));
    ws.views = [{ state: "frozen", xSplit: 1, ySplit: top, showGridLines: false }];
    const pics = picBook(wb, ws), reg = new Map();
    let r = top;
    const row = (h, lev, st = {}) => { r++; const x = ws.getRow(r); x.height = h; if (lev) { x.outlineLevel = lev; x.hidden = true; } cols.forEach((_, i) => put(r, i + 1, undefined, st)); return r; };
    // Avatar va akkaunt nomi bitta katakda
    const who = (a, bg) => { if (a.key && !reg.has(a.key)) reg.set(a.key, pics.reg(faceOf(a), true)); pics.put(reg.get(a.key), 1, r, 6, 48, 36);
      put(r, 1, { richText: [{ text: a.name, font: { name: "Calibri", size: 13, bold: true, color: { argb: argb(C.ink) } } }, { text: `\n${a.username ? `@${a.username}` : a.chatId ? "Telegram" : a.key ? "Telegram bog'lanmagan" : a.sub}`, font: { name: "Calibri", size: 10, color: { argb: argb(C.mu) } } }] }, { bg, indent: 5, wrap: true }); };
    const pic = (j) => { const t = thumb(j); if (t) pics.fill(pics.reg(t), 2, r, 3); };
    return { ws, put, row, who, pic, txt, at: () => r, top };
  }
  const fileRow = (s, j, lev, cM, indent) => { s.row(PIC_H * 0.75, lev); s.put(s.at(), 1, j.name, { indent, fg: C.ink, wrap: true }); s.pic(j); s.put(s.at(), 3, date(j.at), { fmt: DAY, fg: C.mu }); s.put(s.at(), 4, j.w && j.h ? `${sp(j.w)} × ${sp(j.h)}` : "", { right: true, fg: C.mu }); s.put(s.at(), cM, Number(j.m2) || 0, { fmt: M2, right: true }); };

  // ---- 1. Akkauntlar ----
  {
    const s = sheet("Akkauntlar", C.blue, [46, 14, 13, 16, 10, 19, 19, 17, 74], [["Akkaunt va ishlari"], ["Rasm"], ["Sana"], ["O'lchami, mm", 1], ["m²", 1], ["Kelishilgan narx", 1], ["To'langan", 1], ["Qoldi", 1], ["Izoh"]], `Akkauntlar va PRN, ${per}`, C.ink, (ws, txt) => {
      txt(2, 1, "Chapdagi + ni bossangiz, ishlari, to'lovlari va PRNlari ochiladi. Summalar so'mda. Ish to'liq ko'rinadi: boshqa oydagi to'lovi va PRNi ham.", 11, C.mu);
      ws.getRow(4).height = 18; ws.getRow(5).height = 30; ws.getRow(7).height = 18; ws.getRow(8).height = 26;
      // Yorliq tepada, raqam ostida; sonlar ostidagi jadval bilan bog'langan (pastda to'ldiriladi)
      return 10;
    });
    const jobs = [], accs = [];
    for (const a of rep.accounts) {
      s.row(36, 0, { bg: "#EAF1FD" }); const head = s.at(), mine = [], st = { bold: true, bg: "#EAF1FD", right: true, size: 13 };
      s.who(a, "#EAF1FD"); accs.push(head);
      for (const x of a.list) {
        s.row(24, 1); const jr = s.at(), m = x.m, kids = []; mine.push(jr); if (x.order) jobs.push(jr);
        for (const p of x.pays) {
          s.row(20, 2, { bg: p.waiting ? "#FFF4D6" : "#F0F8F2" }); const bg = p.waiting ? "#FFF4D6" : "#F0F8F2";
          s.put(s.at(), 1, `${p.name}${p.waiting ? ": hali tasdiqlanmagan" : ""}`, { indent: 4, bg, fg: p.waiting ? C.amber : C.ink }); s.put(s.at(), 3, date(p.date), { fmt: DAY, fg: C.mu, bg });
          if (!p.waiting) s.put(s.at(), 7, Number(p.amount) || 0, { fmt: N, right: true, bold: true, fg: C.green, bg });
          s.put(s.at(), 9, [p.waiting ? `${sp(p.amount)} so'm, hisobga kirmaydi` : "", p.other ? `${p.other}: boshqa akkaunt buyurtmasi uchun` : "", p.held ? "Buyurtmasi hali ochilmagan" : "", p.split ? `${sp(p.split.total)} so'm ${p.split.n} ta ishga bo'lingan` : ""].filter(Boolean).join(" · ") || null, { bg, fg: C.mu });
        }
        if (x.order) {
          if (!x.pays.length) { s.row(20, 2, { bg: "#FFF4D6" }); s.put(s.at(), 1, x.outside ? "To'lovi boshqa akkauntdan" : "To'lov bog'lanmagan", { indent: 4, bg: "#FFF4D6", fg: C.amber }); }
          const part = (name, color, value, note, fg, label) => { s.row(20, 2); const r = s.at(); s.put(r, 1, { richText: [{ text: "■ ", font: { name: "Calibri", size: 13, color: { argb: argb(color) } } }, { text: name, font: { name: "Calibri", size: 12, color: { argb: argb(C.ink) } } }] }, { indent: 4 }); if (label) s.put(r, 6, label, { right: true, bold: true, fg: C.amber }); else s.put(r, 6, value, { fmt: N, right: true, fg: fg || C.ink, bold: !!fg }); s.put(r, 9, note || null, { fg: C.mu }); return r; };
          const sq = `${m.approx ? "taxminan " : ""}${dec(m.area)} m²`, known = m.rate && m.area > 0;
          const pr = part("Print", C.print, known ? f(`ROUND(${m.real ? `ROUND(E${jr},2)` : `E${jr}`}*${m.rate}*${m.usd},0)`, m.print) : null, [m.area ? (m.rate ? `${sq} × $${dec(m.rate)} × ${sp(m.usd)}` : sq) : "PRN bog'lansa yoki taxmin yozilsa hisoblanadi", m.diff != null ? `taxmin ${dec(m.est)} edi, farqi ${m.diff > 0 ? "+" : m.diff < 0 ? "−" : ""}${dec(Math.abs(m.diff))} m²` : ""].filter(Boolean).join(" · "), null, known ? "" : m.area ? "narx kerak" : "fayl kutilyapti");
          const mt = part("Material", C.mat, m.material, m.linked ? "bog'langan rasxoddan" : m.mat === "none" ? "bizniki kerak emas" : m.mat === "set" ? "qo'lda yozilgan" : m.has ? "bor, summasi kutilyapti" : "hali sotib olinmagan yoki bog'lanmagan", null, m.mat === "wait" ? "kutilyapti" : "");
          const br = m.brak > 0 ? part("Brak", C.red, m.brak, "", C.red) : 0;
          part("Qo'shimcha pul", m.done ? (m.rest < 0 ? C.red : C.extra) : "#EBC78F", m.known ? f(`F${jr}-N(F${pr})-N(F${mt})${br ? `-F${br}` : ""}`, m.rest) : null, ["narxdan print va material ayrilgani", !m.known ? "" : m.mat === "wait" ? "ko'pi bilan: material hali kutilyapti" : m.approx ? "taxminan: PRN hali yo'q" : ""].filter(Boolean).join(" · "), m.rest < 0 ? C.red : m.done ? C.green : C.ink, m.known ? "" : "hali aniq emas");
        }
        for (const j of x.files) { fileRow(s, j, 2, 5, 4); kids.push(s.at()); }
        const end = s.at(); const area = Math.round(x.files.reduce((q, j) => q + (Number(j.m2) || 0), 0) * 1000) / 1000, b = { bold: true };
        s.put(jr, 1, x.label, { ...b, indent: 2, wrap: true }); s.put(jr, 2, x.number || null, { fg: C.mu, size: 10 }); s.put(jr, 4, x.files.length ? `${x.files.length} ta PRN` : null, { right: true, fg: C.mu });
        if (kids.length) s.put(jr, 5, f(`SUM(E${kids[0]}:E${kids.at(-1)})`, area), { ...b, fmt: M2, right: true }); else if (m?.area) s.put(jr, 5, m.area, { fmt: M2, right: true, fg: C.amber });
        if (x.sum) s.put(jr, 6, x.sum, { ...b, fmt: N, right: true }); else s.put(jr, 6, "—", { right: true, fg: C.mu });
        s.put(jr, 7, end > jr ? f(`SUM(G${jr + 1}:G${end})`, x.paid) : 0, { ...b, fmt: N, right: true, fg: C.green });
        if (!x.order || !x.sum) s.put(jr, 8, "—", { right: true, fg: C.mu }); else s.put(jr, 8, f(`MAX(0,F${jr}-G${jr}${x.outside ? `-${x.outside}` : ""})`, x.debt), { ...b, fmt: N, right: true, fg: x.debt ? C.red : C.green });
        const over = x.order && x.sum ? x.paid + x.outside - x.sum : 0;
        s.put(jr, 9, [x.order && !x.sum ? "Narxi yozilmagan" : "", x.order && x.sum && !x.debt ? (over > 0 ? `Ortiqcha to'langan: ${sp(over)} so'm` : "To'langan") : "", x.outside ? `${sp(x.outside)} so'm boshqa akkauntdan to'langan` : "", x.order && !x.files.length ? (m.area ? "Kvadrati taxminan, PRN hali yo'q" : "PRN hali yo'q") : "", x.guess ? "Ism bo'yicha qo'shildi" : ""].filter(Boolean).join(" · ") || null, { fg: C.mu });
      }
      const area = a.files.reduce((q, j) => q + (Number(j.m2) || 0), 0);
      // m² — faqat bog'langan PRN'lar (taxminiy kvadrat jamiga kirmaydi)
      const real = mine.filter((_, i) => a.list[i].files.length);
      s.put(head, 4, `${a.files.length} ta PRN`, { bg: "#EAF1FD", right: true, fg: C.mu }); s.put(head, 5, f(plus("E", real), Math.round(area * 1000) / 1000), { ...st, fmt: M2 });
      s.put(head, 6, f(plus("F", mine), a.sum), { ...st, fmt: N }); s.put(head, 7, f(plus("G", mine), a.paid), { ...st, fmt: N, fg: C.green }); s.put(head, 8, f(plus("H", mine), a.debt), { ...st, fmt: N, fg: a.debt ? C.red : C.green });
      s.put(head, 9, [a.list.some((x) => x.order) ? `${a.list.filter((x) => x.order).length} ta ish` : "Buyurtmasi ochilmagan", !a.money ? "To'lov bog'lanmagan" : "", !a.anyFile ? "PRN bog'lanmagan" : "", a.oldDebt ? `Ro'yxatda yo'q eski ishlar qarzi: ${sp(a.oldDebt)} so'm` : ""].filter(Boolean).join(" · "), { bg: "#EAF1FD", fg: a.money && a.anyFile ? C.mu : C.amber, wrap: true });
    }
    const end = s.row(26, 0, { bg: C.ink }), w = { bold: true, fg: "#FFFFFF", bg: C.ink, right: true, size: 13 }, nFiles = rep.accounts.reduce((q, a) => q + a.files.length, 0), sqm = Math.round(rep.accounts.reduce((q, a) => q + a.files.reduce((p, j) => p + (Number(j.m2) || 0), 0), 0) * 1000) / 1000;
    s.put(end, 1, `Jami: ${rep.accounts.length} ta akkaunt`, { ...w, right: false }); s.put(end, 4, `${nFiles} ta PRN`, { ...w, size: 12 }); s.put(end, 5, f(plus("E", accs), sqm), { ...w, fmt: M2 });
    s.put(end, 6, f(plus("F", accs), T.sum), { ...w, fmt: N }); s.put(end, 7, f(plus("G", accs), T.paid), { ...w, fmt: N }); s.put(end, 8, f(plus("H", accs), T.debt), { ...w, fmt: N });
    const kpi = (r, c, label, value, color, size, lc = C.mu) => { s.txt(r, c, label, 11, lc); s.txt(r + 1, c, value, size, color, true, N); };
    kpi(4, 1, "Kelishilgan narx", f(`F${end}`, T.sum), C.ink, 20); kpi(4, 3, `To'langan${T.free ? `, shundan ${sp(T.free)} buyurtmasiz` : ""}`, f(`G${end}`, T.paid), C.green, 20); kpi(4, 6, "Qoldi", f(`H${end}`, T.debt), C.red, 20);
    kpi(4, 8, `Shundan ${per} ichida tushgan`, T.inRange, C.green, 16);
    kpi(7, 1, "■ Print", T.print, C.ink, 14, C.print); kpi(7, 3, "■ Material", T.material, C.ink, 14, C.mat); kpi(7, 6, "■ Qo'shimcha pul", T.rest, C.ink, 14, C.extra); kpi(7, 8, "■ Hali aniq emas (narx, material yoki PRN kutilyapti)", T.open, C.ink, 14, C.amber);
    for (const q of [5, 8]) for (const m of ["C$:E$", "F$:G$", "H$:I$"]) s.ws.mergeCells(m.replaceAll("$", q)); // katta raqam sig'sin
    if (T.brak) s.txt(9, 1, `Brak: ${sp(T.brak)} so'm`, 11, C.red);
    s.row(20); s.ws.getCell(s.at(), 1).border = {}; s.put(s.at(), 1, "Qo'shimcha pul sof foyda emas: kraska, ish haqi va boshqa rasxodlar alohida.", { fg: C.mu, size: 10 });
  }

  // ---- 2. Puli bog'lanmagan PRN ----
  {
    const list = [...rep.noMoney, ...(rep.noAcc.length ? [{ name: "Akkaunti noma'lum", sub: "RIP Arxivda hech kimga bog'lanmagan", files: rep.noAcc }] : [])], all = list.flatMap((a) => a.files), sqm = (l) => Math.round(l.reduce((q, j) => q + (Number(j.m2) || 0), 0) * 1000) / 1000;
    const s = sheet("Puli bog'lanmagan PRN", "#C0281C", [46, 14, 13, 18, 12], [["Akkaunt"], ["Rasm"], ["Sana"], ["O'lchami, mm", 1], ["m²", 1]], `Puli bog'lanmagan PRNlar, ${per}`, C.red, (ws, txt) => {
      txt(2, 1, "Chop etilgan, lekin Pulda bu akkauntga kirim bog'lanmagan. To'langan bo'lishi ham mumkin, tekshirib ko'ring.", 11, C.mu);
      if (rep.skipped) txt(3, 1, `Ro'yxatga kirmagan: ${rep.skipped} ta fayl (brak, namuna, Qayta RIP, BMP nusxa va rasmlar).`, 11, C.mu);
      return 4;
    });
    const heads = [];
    for (const a of list) {
      s.row(36, 0, { bg: "#FDECEA" }); const h = s.at(); heads.push(h); s.who(a, "#FDECEA");
      for (const j of a.files) fileRow(s, j, 1, 5, 2);
      const last = s.at();
      s.put(h, 4, `${a.files.length} ta PRN`, { bg: "#FDECEA", right: true, fg: C.mu }); s.put(h, 5, f(`SUM(E${h + 1}:E${last})`, sqm(a.files)), { bold: true, bg: "#FDECEA", fmt: M2, right: true, fg: C.red, size: 13 });
    }
    if (!list.length) { s.row(26); s.put(s.at(), 1, "Hammasining puli bog'langan", { fg: C.green, bold: true }); }
    const e = s.row(26, 0, { bg: C.ink }), w = { bold: true, fg: "#FFFFFF", bg: C.ink };
    s.put(e, 1, "Jami", w); s.put(e, 4, `${all.length} ta PRN`, { ...w, right: true }); s.put(e, 5, f(plus("E", heads), sqm(all)), { ...w, right: true, fmt: M2 });
  }

  // ---- 3. PRNi yo'q pul ----
  {
    const loose = rep.open || [], list = [...rep.noPrn, ...(loose.length ? [{ name: "Egasi noma'lum", sub: "Hech kimga bog'lanmagan", pays: loose, loose: true }] : [])], sum = (l) => l.reduce((q, p) => q + (Number(p.amount) || 0), 0);
    const s = sheet("PRNi yo'q pul", "#9A5200", [46, 13, 19, 60], [["Akkaunt"], ["Sana"], ["Summa", 1], ["Izoh"]], `PRNi yo'q pul, ${per}`, C.amber, (ws, txt) => { txt(2, 1, "Shu davrda pul kelgan, lekin akkauntga PRN bog'lanmagan. Akkaunti ma'lumlari birinchi varaqda ham bor.", 11, C.mu); return 3; });
    const heads = [];
    for (const a of list) {
      s.row(36, 0, { bg: "#FDF3E3" }); const h = s.at(); heads.push(h); s.who(a, "#FDF3E3");
      for (const p of a.pays) { s.row(20, 1); s.put(s.at(), 1, `${p.name}${p.card ? ` ••${p.card}` : ""}`, { indent: 2 }); s.put(s.at(), 2, date(p.date), { fmt: DAY, fg: C.mu }); if (!p.cur) s.put(s.at(), 3, Number(p.amount) || 0, { fmt: N, right: true });
        s.put(s.at(), 4, [p.text, p.part ? "bir qismi bog'langan, bu qoldig'i" : "", p.cur ? `${p.curAmount} ${p.cur}, so'm jamiga kirmaydi` : "", p.held ? "buyurtmasi hali ochilmagan" : ""].filter(Boolean).join(" · ") || null, { fg: C.mu }); }
      s.put(h, 2, `${a.pays.length} ta`, { bg: "#FDF3E3", fg: C.mu }); s.put(h, 3, f(`SUM(C${h + 1}:C${s.at()})`, sum(a.pays)), { bold: true, bg: "#FDF3E3", fmt: N, right: true, fg: C.amber, size: 13 });
    }
    if (!list.length) { s.row(26); s.put(s.at(), 1, "Hamma pulning PRNi bor", { fg: C.green, bold: true }); }
    const e = s.row(26, 0, { bg: C.ink }), w = { bold: true, fg: "#FFFFFF", bg: C.ink };
    s.put(e, 1, "Jami", w); s.put(e, 3, f(plus("C", heads), list.reduce((q, a) => q + sum(a.pays), 0)), { ...w, right: true, fmt: N });
  }
  return wb;
}
export const picFiles = (rep) => [...new Set([...rep.accounts.flatMap((a) => a.files), ...rep.noMoney.flatMap((a) => a.files), ...rep.noAcc])].filter(isWork);
