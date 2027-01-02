// xbUtil.js — Excel konstruktori uchun kichik yordamchilar
const p2 = (n) => String(n).padStart(2, "0");
export const ymdOf = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const num = (v) => Math.round(Number(v) || 0);
export const fmtN = (n) => (n < 0 ? "−" : "") + String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+$)/g, "\u00a0");
export const fmtM = (n) => n.toFixed(2).replace(".", ",");
export const fmtD = (d) => (/^\d{4}-\d{2}-\d{2}/.test(d || "") ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : "");
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
