// Kassa mini-ilovasi: son, sana va nomlar
export const NAME = { UVIXPRINT: "UVIX", UVONYX: "ONYX" };
export const OY = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
export const fmt = (n) => Math.round(Math.abs(Number(n) || 0)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ").replace(/^/, Number(n) < 0 ? "−" : "");
export const sgn = (n) => (n > 0 ? `+${fmt(n)}` : fmt(n));
export const m2 = (v) => (v > 0 ? `${String(Math.round(v * 100) / 100).replace(".", ",")} m²` : "");
export const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const addMonth = (ym, n) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const dm = (d) => `${Number(d.slice(8))}-${OY[Number(d.slice(5, 7)) - 1].toLowerCase()}`;
// «bugun», «kecha», «18-yanvar»; full — «Bugun, 20-yanvar»
export const dayName = (d, today, full) => { const w = d === today ? "bugun" : d === addDays(today, -1) ? "kecha" : ""; return !w ? dm(d) : full ? `${w[0].toUpperCase()}${w.slice(1)}, ${dm(d)}` : w; };
export const clean = (t) => String(t || "").replace(/[\p{Extended_Pictographic}\u{FE0F}]/gu, "").trim();
