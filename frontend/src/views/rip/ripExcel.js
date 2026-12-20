// ripExcel.js — «UVIX RIP Arxiv» dasturining «RIP hisobot» Excel faylini brauzerda o'qish.
// Fayl tuzilishi (RIP-hisobot_2026-12-20.xlsx): 1-varaq, sarlavha 3-qatorda, ma'lumot 4-qatordan;
// ustunlar: № · Rasm · Fayl nomi · Sana · Eni (mm) · Bo'yi (mm) · Maydon · DPI · Izoh. Rasmlar katakka joylangan.
// Ustunlar sarlavha matnidan topiladi (o'zbek / rus / ingliz), topilmasa — yuqoridagi tartib.
// «x.prn.bmp» qatorlari — PRN'ning BMP nusxasi: «BMP» format filtri uchun saqlanadi (m² jamiga kirmaydi);
// rasmi «x.prn» ishiga ham beriladi (o'zida rasm bo'lmasa).

const HEAD = [
  ["name", /fayl|nomi|name|файл|имя/i],
  ["date", /sana|date|дата|vaqt|время/i],
  ["w", /\beni\b|^en\b|width|шир/i],
  ["h", /bo.?yi|balandl|height|выс/i],
  ["dpi", /dpi|ruxsat|разреш/i],
  ["note", /izoh|note|прим|коммент/i],
];
const FALLBACK = { name: 3, date: 4, w: 5, h: 6, dpi: 8, note: 9 };
const pad = (n) => String(n).padStart(2, "0");

function cellText(v) {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    if (Array.isArray(v.richText)) return v.richText.map((x) => x.text || "").join("");
    if ("result" in v) return cellText(v.result);
    if ("text" in v) return cellText(v.text);
    return "";
  }
  return String(v);
}
function cellNum(v) {
  if (v && typeof v === "object" && "result" in v) v = v.result;
  if (typeof v === "number") return v;
  const n = Number(String(v ?? "").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}
// Excel sanasi — devordagi soat (exceljs uni UTC sifatida beradi) → «YYYY-MM-DDTHH:MM»
export function cellDate(v) {
  if (v && typeof v === "object" && !(v instanceof Date) && "result" in v) v = v.result;
  if (v instanceof Date && !Number.isNaN(v.getTime())) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}T${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}`;
  if (typeof v === "number" && v > 20000 && v < 80000) return cellDate(new Date(Math.round((v - 25569) * 86400000)));
  const s = cellText(v).trim();
  let m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})(?:[ T,]+(\d{1,2}):(\d{2}))?/.exec(s);
  if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${pad(m[2])}-${pad(m[1])}T${pad(m[4] || 0)}:${pad(m[5] || 0)}`; }
  m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}T${pad(m[4] || 0)}:${pad(m[5] || 0)}`;
  return "";
}
const normName = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");

export async function parseRipExcel(file) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("Faylda varaq yo'q");
  // Sarlavha qatori
  let head = 0, cols = null;
  for (let r = 1; r <= Math.min(12, ws.rowCount); r++) {
    const map = {};
    ws.getRow(r).eachCell((c, ci) => {
      const t = cellText(c.value).trim();
      if (!t || t.length > 40) return;
      for (const [k, re] of HEAD) if (!map[k] && re.test(t)) { map[k] = ci; break; }
    });
    if (map.name && (map.date || map.w)) { head = r; cols = { ...FALLBACK, ...map }; break; }
  }
  if (!cols) { head = 3; cols = FALLBACK; }
  // Rasmlar: qator raqami → rasm
  const imgByRow = new Map();
  for (const im of ws.getImages()) {
    const row = (im.range?.tl?.nativeRow ?? im.range?.tl?.row ?? -1) + 1;
    if (row <= head || imgByRow.has(Math.floor(row))) continue;
    const media = wb.getImage(Number(im.imageId));
    if (media?.buffer) imgByRow.set(Math.floor(row), { buffer: media.buffer, ext: media.extension || "png" });
  }
  const jobs = [], bmpImg = new Map();
  let bmp = 0, bad = 0;
  for (let r = head + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const name = cellText(row.getCell(cols.name).value).trim();
    if (!name) continue;
    if (/\.bmp$/i.test(name)) {
      bmp++;
      const img = imgByRow.get(r);
      if (img) bmpImg.set(normName(name.replace(/\.bmp$/i, "")), img);
    }
    const at = cellDate(row.getCell(cols.date).value);
    if (!at) { bad++; continue; }
    const w = Math.round(cellNum(row.getCell(cols.w).value)), h = Math.round(cellNum(row.getCell(cols.h).value));
    jobs.push({
      name: name.slice(0, 200), at, w: w > 0 ? w : 0, h: h > 0 ? h : 0,
      dpi: cellText(row.getCell(cols.dpi).value).trim().slice(0, 30),
      note: cols.note ? cellText(row.getCell(cols.note).value).trim().slice(0, 300) : "",
      img: imgByRow.get(r) || null,
    });
  }
  for (const j of jobs) if (!j.img && !/\.bmp$/i.test(j.name)) j.img = bmpImg.get(normName(j.name)) || null;
  const prn = jobs.filter((j) => !/\.(bmp|tiff?|jpe?g|png|webp)$/i.test(j.name));
  jobs.sort((a, b) => a.at.localeCompare(b.at));
  return {
    jobs, bmp, bad,
    from: jobs[0]?.at || null, to: jobs[jobs.length - 1]?.at || null,
    prn: prn.length,
    noSize: prn.filter((j) => !j.w || !j.h).length,
    withImg: prn.filter((j) => j.img).length,
  };
}

// Rasm → kichik JPEG (uzun tomoni 400 px) data URL
export async function thumbOf(img, max = 400) {
  if (!img?.buffer) return null;
  try {
    const type = /jpe?g/i.test(img.ext) ? "image/jpeg" : `image/${String(img.ext).toLowerCase()}`;
    const blob = new Blob([img.buffer], { type });
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, 0, 0, w, h);
    try { bmp.close?.(); } catch { /* */ }
    return c.toDataURL("image/jpeg", 0.82);
  } catch {
    return null;
  }
}
