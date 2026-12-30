// ripLib.js — RIP Arxiv: davrlar, jamlar, brak hisobi (sof funksiyalar — unit test bilan).
// Ish: { id, name, at: "YYYY-MM-DDTHH:MM" (mahalliy), w, h, m2, dpi, thumb, qayta: true|false|null, brak, link, suggestQayta, firstOf }

export const MON = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
export const WD = ["yakshanba", "dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba"];
const pad = (n) => String(n).padStart(2, "0");
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const dayOf = (j) => String(j.at).slice(0, 10);
export const hmOf = (j) => String(j.at).slice(11, 16);
export const ddmm = (k) => `${k.slice(8, 10)}.${k.slice(5, 7)}`;
export const nf = (v, d = 2) => Number(v || 0).toLocaleString("ru-RU", { minimumFractionDigits: d, maximumFractionDigits: d });

export const PERIODS = [["today", "Bugun"], ["yest", "Kecha"], ["week", "Shu hafta"], ["month", "Shu oy"], ["last", "O'tgan oy"], ["all", "Hammasi"], ["custom", "Oraliq"]];
// [dan, gacha] — ikkalasi ham kun (YYYY-MM-DD), ichiga oladi
export function periodRange(p, today, custom = {}) {
  const t = new Date(`${today}T12:00:00`);
  if (p === "today") return [today, today];
  if (p === "yest") { const y = new Date(t); y.setDate(t.getDate() - 1); return [isoDay(y), isoDay(y)]; }
  if (p === "week") { const f = new Date(t); f.setDate(t.getDate() - ((t.getDay() + 6) % 7)); return [isoDay(f), today]; }
  if (p === "month") return [`${today.slice(0, 8)}01`, today];
  if (p === "last") { const f = new Date(t.getFullYear(), t.getMonth() - 1, 1), e = new Date(t.getFullYear(), t.getMonth(), 0); return [isoDay(f), isoDay(e)]; }
  if (p === "custom") { const a = custom.from || today, b = custom.to || a; return a <= b ? [a, b] : [b, a]; }
  return ["0000-00-00", "9999-99-99"];
}
export const inRange = (j, [a, b]) => { const d = dayOf(j); return d >= a && d <= b; };

// Fayl turi nomidan: «x.prn.bmp» — PRN'ning BMP nusxasi (oq, lak qatlamlari ko'rinadi); TIF/JPG/PNG — rasm; qolgani — PRN
export const kindOf = (j) => { const n = String(j?.name || "").toLowerCase(); return /\.bmp$/.test(n) ? "bmp" : /\.(tiff?|jpe?g|png|webp)$/.test(n) ? "img" : "prn"; };
export const FORMATS = [["all", "Hammasi"], ["prn", "PRN"], ["bmp", "BMP"], ["img", "Rasmlar"]];
export const fmtOk = (j, f) => !f || f === "all" || kindOf(j) === f;
// Jamiga faqat PRN ish kiradi; Qayta RIP (tasdiqlangan) — kirmaydi: bir fayl ikki marta hisoblanmasin
// printed — chop etilgan PRN (Qayta RIP emas). counted — asosiy m²: qilingan ish (brak va namuna alohida hisoblanadi)
export const printed = (j) => j.qayta !== true && kindOf(j) === "prn";
export const counted = (j) => printed(j) && !j.brak && !j.namuna;
export const sumM2 = (list) => list.reduce((s, j) => s + (Number(j.m2) || 0), 0);

export const MARKS = [["all", "Hammasi"], ["nolink", "Bog'lanmagan"], ["q", "Qayta RIP"], ["b", "Brak"], ["o", "Namuna (obrazets)"]];
// Yo'nalish: ishning o'z belgisi yoki bog'langan buyurtmaniki (server qo'yib beradi)
export const RIP_LINES = [["all", "Hammasi"], ["UVIXPRINT", "UVIX"], ["UVONYX", "UVONYX"], ["none", "Belgisiz"]];
export const lineLabel = (l) => (l === "UVONYX" ? "UVONYX" : l === "UVIXPRINT" ? "UVIX" : "");
export const lineOk = (j, ln) => !ln || ln === "all" || (ln === "none" ? !j.line : j.line === ln);
export function markOk(j, mk) {
  if (mk === "nolink") return !j.link && printed(j) && !j.namuna;
  if (mk === "q") return j.qayta === true || j.suggestQayta;
  if (mk === "b") return !!j.brak;
  if (mk === "o") return !!j.namuna;
  return true;
}

// Oylik brak: brak m² va jami chop etilgan m² dan foizi (Qayta RIP jamiga ham, brakka ham kirmaydi)
export function brakStats(jobs, monthKey) {
  const m = jobs.filter((j) => String(j.at).startsWith(monthKey));
  const base = m.filter(printed), b = base.filter((j) => j.brak), o = base.filter((j) => j.namuna && !j.brak);
  const total = sumM2(base), brak = sumM2(b);
  return { work: sumM2(m.filter(counted)), workCount: m.filter(counted).length, total, brak, pct: total ? (brak / total) * 100 : 0, brakCount: b.length, namuna: sumM2(o), namunaCount: o.length, qaytaCount: m.filter((j) => j.qayta === true).length };
}

export function byDay(list) {
  const m = new Map();
  for (const j of list) { const k = dayOf(j); const a = m.get(k) || { n: 0, m2: 0, list: [] }; a.n++; if (counted(j)) a.m2 += Number(j.m2) || 0; a.list.push(j); m.set(k, a); }
  return m;
}
export function byClient(list) {
  const m = new Map();
  for (const j of list) {
    if (!printed(j)) continue;
    const k = j.link?.client || "";
    const a = m.get(k) || { n: 0, m2: 0, brak: 0, namuna: 0 };
    const v = Number(j.m2) || 0;
    if (j.brak) a.brak += v; else if (j.namuna) a.namuna += v; else { a.n++; a.m2 += v; }
    m.set(k, a);
  }
  return [...m.entries()].sort((a, b) => (a[0] === "" ? 1 : b[0] === "" ? -1 : b[1].m2 - a[1].m2));
}
export function dayLabel(k, today) {
  const d = new Date(`${k}T12:00:00`);
  const b = `${d.getDate()}-${MON[d.getMonth()]}`;
  if (k === today) return `Bugun, ${b}`;
  const y = new Date(`${today}T12:00:00`); y.setDate(y.getDate() - 1);
  if (k === isoDay(y)) return `Kecha, ${b}`;
  return `${b}, ${WD[d.getDay()]}`;
}
export const dayDiff = (a, b) => Math.abs((new Date(`${a}T12:00:00`) - new Date(`${b}T12:00:00`)) / 86400000);
