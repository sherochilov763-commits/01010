// custKeys.js — mijozni tanish kalitlari (nom, telefon). Alohida fayl: importlari yo'q, unit testda ham ochiladi.
export const custKey = (name) => String(name || "").toLowerCase().replace(/[‘’ʻʼ`´]/g, "'").replace(/\s+/g, " ").trim();
export const phoneKey = (p) => { const d = String(p || "").replace(/\D/g, ""); return d.length >= 7 ? d.slice(-9) : ""; };
