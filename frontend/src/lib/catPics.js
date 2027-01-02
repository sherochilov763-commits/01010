// catPics.js — rasxod kategoriyalarining rasmi va rangi (o'zimiz chizganmiz): «Vizual» ko'rinish va rasmli Excel uchun bitta manba.
// Kalit → [rang, fon, chizma (64×64)]
const P = {
  "Logistika": ["#e0a800", "#fff4cf", '<path d="M9 38c0-4 3-6 7-7l5-9c1-2 3-3 5-3h14c2 0 4 1 5 3l5 9c4 1 6 3 6 7v7c0 2-1 3-3 3H12c-2 0-3-1-3-3z" fill="#f2b90c"/><path d="M22 30l4-7h6v7zM35 23h5l5 7H35z" fill="#dff1fb"/><rect x="26" y="12" width="13" height="7" rx="2" fill="#2b2f36"/><path d="M29 14h3v3h-3zM35 14h2v3h-2z" fill="#f2b90c"/><path d="M9 36h6v4H9zM50 36h6v4h-6z" fill="#fff"/><g fill="#2b2f36"><circle cx="19" cy="48" r="6"/><circle cx="46" cy="48" r="6"/></g><g fill="#c9ced6"><circle cx="19" cy="48" r="2.5"/><circle cx="46" cy="48" r="2.5"/></g>'],
  "Material": ["#b8713a", "#fbeadd", '<g fill="#c9733d"><path d="M8 42h15v8H8zM25 42h15v8H25zM42 42h14v8H42zM8 24h15v7H8zM25 24h9v7h-9z"/></g><g fill="#a95a2b"><path d="M8 33h7v7H8zM17 33h15v7H17zM34 33h14v7H34z"/></g><path d="M50 9l6 6-13 13-9 3 3-9z" fill="#8a94a3"/><path d="M50 9l6 6-4 4-6-6z" fill="#3c4653"/>'],
  "Kraska": ["#d6247f", "#fde5f0", '<path d="M14 24h30v26c0 3-3 5-6 5H20c-3 0-6-2-6-5z" fill="#4b5563"/><ellipse cx="29" cy="24" rx="15" ry="5" fill="#8f98a5"/><ellipse cx="29" cy="24" rx="12" ry="3.6" fill="#d6247f"/><path d="M18 26c0 6 1 12 4 12s2-5 4-5 2 11 5 11 3-10 3-17c-4 2-12 2-16-1z" fill="#d6247f"/><path d="M14 24c2-18 28-18 30 0" fill="none" stroke="#6b7482" stroke-width="2.5"/><path d="M53 30c4 6 5 8 5 10a5 5 0 0 1-10 0c0-2 1-4 5-10z" fill="#1f9fd6"/>'],
  "Xodimlar": ["#2f6fdc", "#e4edfc", '<circle cx="44" cy="23" r="7" fill="#f0c19c"/><path d="M33 50c0-10 4-16 11-16s12 6 12 16z" fill="#7ba6ee"/><circle cx="25" cy="22" r="9" fill="#f7cfae"/><path d="M16 20c0-9 18-10 18 0-5 0-8-2-10-4-2 3-5 4-8 4z" fill="#3a2e28"/><path d="M9 52c0-12 6-18 16-18s16 6 16 18z" fill="#2f6fdc"/><path d="M21 34h8l-4 7z" fill="#fff"/>'],
  "Marketing": ["#e2502b", "#fde8e2", '<path d="M10 27h12v14H10c-2 0-3-2-3-4v-6c0-2 1-4 3-4z" fill="#b83a1a"/><path d="M22 27l24-12v38L22 41z" fill="#ef6a45"/><path d="M14 41h7l3 12h-7z" fill="#7c2a15"/><path d="M46 28c5 1 5 11 0 12z" fill="#b83a1a"/><g stroke="#f0a63a" stroke-width="3" stroke-linecap="round"><path d="M53 24l5-4M55 34h5M53 44l5 4"/></g>'],
  "Dastur va servislar": ["#8257e0", "#eee8fc", '<rect x="7" y="14" width="50" height="33" rx="4" fill="#3b3357"/><rect x="11" y="18" width="42" height="25" rx="2" fill="#8257e0"/><path d="M25 47h14l2 7H23z" fill="#9a93b3"/><path d="M32 20l2.6 7.4L42 30l-7.4 2.6L32 40l-2.6-7.4L22 30l7.4-2.6z" fill="#fff"/><circle cx="45" cy="23" r="2" fill="#ffd66b"/>'],
  "Ijara": ["#239a5b", "#e0f4e9", '<path d="M12 30l20-17 20 17v23H12z" fill="#fff"/><path d="M6 32L32 9l26 23-4 4L32 17 10 36z" fill="#239a5b"/><path d="M27 38h10v15H27z" fill="#8a5a33"/><path d="M17 36h7v7h-7zM40 36h7v7h-7z" fill="#8fd0ef"/>'],
  "Kommunal": ["#1795a8", "#def3f6", '<path d="M36 6L15 36h13l-4 22 23-32H33z" fill="#f2b90c"/>'],
  "Ta'mirlash": ["#7a8b2f", "#f0f3dc", '<path d="M50 12c-6-3-14 1-13 9L14 44c-3 3-3 6 0 8s6 2 8-1l22-23c8 1 12-6 10-13l-7 6-5-2-1-5z" fill="#7d8794"/>'],
  "Asbob-uskunalar": ["#3c4f66", "#e6ebf1", '<path d="M10 14h28c6 0 9 4 9 10H10z" fill="#5b6b80"/><path d="M22 24h9v28c0 4-9 4-9 0z" fill="#c9833f"/>'],
  "Shaxsiy": ["#c2569b", "#fae7f3", '<path d="M12 24h40v28c0 2-2 4-4 4H16c-2 0-4-2-4-4z" fill="#c2569b"/><path d="M22 28v-8c0-13 20-13 20 0v8" fill="none" stroke="#7a2f5f" stroke-width="3"/>'],
  "Boshqa": ["#5f7387", "#e9eef2", '<path d="M10 24l22-10 22 10v24L32 58 10 48z" fill="#d9a768"/><path d="M10 24l22 10v24L10 48z" fill="#c08a4a"/><path d="M21 19l22 10v8l-5-2v-4L16 21z" fill="#f3dfc2"/>'],
  "Brak": ["#b3261e", "#fbe4e2", '<path d="M14 14h36v36H14z" fill="#fff" stroke="#b3261e" stroke-width="3"/><path d="M33 14l-5 12 8 6-7 9 4 9" fill="none" stroke="#b3261e" stroke-width="3.5" stroke-linejoin="round"/>'],
  "Ishlab chiqarish": ["#0e7490", "#dff1f5", '<path d="M8 52V28l14 9v-9l14 9v-9l14 9V12h6v40z" fill="#0e7490"/><path d="M15 43h7v5h-7zM29 43h7v5h-7zM43 43h7v5h-7z" fill="#fff4cf"/>'],
  "Bank": ["#1f5fd6", "#e3ecfc", '<path d="M32 9l24 13v4H8v-4z" fill="#1f5fd6"/><path d="M13 29h6v18h-6zM24 29h6v18h-6zM35 29h6v18h-6zM46 29h6v18h-6zM8 49h48v6H8z" fill="#5f8fe6"/>'],
  "Soliq": ["#8a5a33", "#f4ebe2", '<path d="M15 7h34v50l-6-4-5 4-6-4-6 4-5-4-6 4z" fill="#fff" stroke="#8a5a33" stroke-width="2.5"/><path d="M25 38l14-16" stroke="#8a5a33" stroke-width="3.5" stroke-linecap="round"/><circle cx="26" cy="23" r="3.6" fill="#8a5a33"/><circle cx="38" cy="37" r="3.6" fill="#8a5a33"/>'],
  __none: ["#9aa3ad", "#f0f2f4", '<path d="M16 8h24l10 10v38H16z" fill="#fff" stroke="#9aa3ad" stroke-width="2"/><path d="M27 28c0-8 12-8 12 0 0 5-6 5-6 10" fill="none" stroke="#e0a800" stroke-width="4" stroke-linecap="round"/><circle cx="33" cy="46" r="2.8" fill="#e0a800"/>'],
};
// Kategoriya nomi boshqacha yozilgan bo'lsa ham (Kraskalar, Taksi, Oylik…) rasmi topiladi
const WORDS = [["Kraska", /krask|bo'?yoq|siyoh|краск/], ["Material", /material|orakal|xolst|akril|материал/], ["Xodimlar", /xodim|oylik|ish haqi|avans|зарплат/], ["Logistika", /logist|taxi|taksi|dostavka|transport|yetkaz|benzin|такси|достав/], ["Marketing", /marketing|reklam|smm|instagram|реклам/], ["Dastur va servislar", /dastur|servis|obuna|hosting|internet|програм/], ["Ijara", /ijara|аренд/], ["Kommunal", /kommunal|elektr|svet|gaz|коммун/], ["Ta'mirlash", /ta'?mir|remont|ремонт/], ["Asbob-uskunalar", /asbob|uskuna|stanok|instrument/], ["Shaxsiy", /shaxsiy|личн/], ["Brak", /\bbrak/], ["Ishlab chiqarish", /ishlab chiqar|kesish|frezer/], ["Bank", /\bbank|komissiya/], ["Soliq", /soliq|налог/]];
const SPARE = ["#5f7387", "#0f766e", "#9333ea", "#be185d", "#4d7c0f", "#b45309", "#4338ca", "#0369a1", "#a16207", "#9f1239"];
const norm = (s) => String(s || "").toLowerCase().replace(/[‘’ʻʼ`]/g, "'");
const keyOf = (name) => (P[name] ? name : WORDS.find(([, re]) => re.test(norm(name)))?.[0] || (name ? "Boshqa" : "__none"));
// Egasining qoidasi (02.01.2027): mijozga faqat MATERIAL rasxodi bog'lanadi (buyurtma orqali); taksi, ijara, oylik kabilarga turi va izohi yetadi
export const isMaterial = (cat) => !!cat && keyOf(cat) === "Material";
export const catSvg = (key, s = 64, bg = null) => `<svg viewBox="0 0 64 64" width="${s}" height="${s}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect width="64" height="64" rx="14" fill="${bg || P[key][1]}"/><g transform="translate(4.5 4) scale(.86)">${P[key][2]}</g></svg>`;
// Nomlar ro'yxati → Map(nom → { key, color, svg }): ranglar takrorlanmaydi, diagrammada adashmaydi
export function catLooks(names) {
  const out = new Map(), used = new Set(), all = [...new Set(names)];
  const exact = (n) => (P[n] ? 0 : 1);
  for (const n of [...all].sort((a, b) => exact(a) - exact(b) || String(a).localeCompare(String(b)))) {
    const key = n === "Kategoriyasiz" ? "__none" : keyOf(n); let color = P[key][0];
    if (used.has(color)) color = SPARE.find((c) => !used.has(c)) || color;
    used.add(color); out.set(n, { key, color, svg: catSvg(key, 42) });
  }
  return out;
}
