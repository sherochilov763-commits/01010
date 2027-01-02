// orderName.js — akkaunt ichidagi zakaz nomi: «4-yanvar, oshxona panel» yoki «2-zakaz, 15-yanvar» (tasdiqlangan chizma, 02.01.2027)
// Qo'lda yozilgan nom ustun. Bo'lmasa PRN fayli nomidan olinadi: raqam, o'lcham va texnik so'zlar tashlanadi; so'z qolmasa — nom yo'q.
const MON = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
export const dayName = (d) => { const s = String(d || ""); return /^\d{4}-\d{2}-\d{2}/.test(s) ? `${Number(s.slice(8, 10))}-${MON[Number(s.slice(5, 7)) - 1]}` : ""; };
const SKIP = /^(old|new|final|copy|kopiya|test|sinov|proba|mm|sm|cm|yangi|eski|untitled|parsed|prn|bmp|tif|tiff|rip|uv|cmyk|rgb|dpi|bez|imeni)$/i;
export function fileWord(name) {
  const s = String(name || "").replace(/(\.(prn|bmp|tiff?|jpe?g|png|pdf|cdr|ai|eps))+$/i, "").replace(/[_\-.,()[\]#+]+/g, " ").replace(/\d+\s*[x×х*]\s*\d+|\d+/gi, " ")
    .split(/\s+/).filter((w) => w.length > 1 && !SKIP.test(w)).join(" ");
  return s.replace(/[^\p{L}]/gu, "").length > 2 ? s.toLowerCase().slice(0, 60) : "";
}
export const isWork = (j) => !!j && !j.brak && !j.namuna && j.qayta !== true;
// Eng katta fayldan boshlab, birinchi tushunarli nom
export const autoName = (jobs) => [...(jobs || [])].filter(isWork).sort((a, b) => (Number(b.m2) || 0) - (Number(a.m2) || 0)).map((j) => fileWord(j.name)).find(Boolean) || "";
export const workName = (o, jobs) => String(o?.title || "").trim() || autoName(jobs);
export function orderLabel(o, jobs, { nth = 1, day } = {}) {
  const n = workName(o, jobs), d = dayName(day || o?.date);
  return n ? [d, n].filter(Boolean).join(", ") : [`${nth}-zakaz`, d].filter(Boolean).join(", ");
}
// Akkauntning shu oydagi nechanchi zakazi: { orderId: n }
export function nthInMonth(orders, dayOf) {
  const seen = {}, out = {};
  for (const o of [...(orders || [])].sort((a, b) => dayOf(a).localeCompare(dayOf(b)) || String(a.orderNumber || "").localeCompare(String(b.orderNumber || "")))) { const m = dayOf(o).slice(0, 7); out[o.id] = seen[m] = (seen[m] || 0) + 1; }
  return out;
}
