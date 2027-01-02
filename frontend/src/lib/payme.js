// payme.js — Payme Excel ko'chirmasini o'qish va to'lovlarni turlarga ajratish («Karta rasxodlari»)
export const KINDS = { kraska: ["Kraska", "#d6247f"], material: ["Material", "#96602f"], oylik: ["Oylik", "#2f6fdc"], taksi: ["Taksi va yetkazish", "#e0a800"], ai: ["AI va xizmatlar", "#8257e0"], reklama: ["Reklama", "#e2502b"], dokon: ["Do'kon va ovqat", "#239a5b"], boshqa: ["Boshqa", "#8793a3"], naqd: ["Naqd pul", "#5f7387"], konv: ["Konvertatsiya", "#3c4f66"], rahbar: ["Rahbar topshirig'i", "#2f9aab"], bank: ["Bank yechgan", "#c98a3a"], yon: ["Boshqa yo'nalish puli", "#6f86c9"], qarz: ["Qarz", "#a06cc0"] };
export const SUB = ["rahbar", "bank", "boshqa"]; // «Boshqa» ichidagilar; "boshqa"ning o'zi — hali aniqlanmagan
export const isApart = (k) => ["naqd", "konv", "yon", "qarz"].includes(k); // sarfga qo'shilmaydi

// Egasining izohi bank toifasidan ustun
export function kindOf(r) {
  const c = (r.c || "").toLowerCase(), n = (r.n || "").toLowerCase(), k = (r.k || "").toLowerCase(), has = (x) => x.test(c);
  if (k === "конвертация") return "konv";
  if (k === "наличные" || has(/\bnaqd/)) return "naqd";
  if (has(/\bqarz/)) return "qarz";
  if (k === "кредит" || /avtospisanie/.test(n)) return "bank"; // bank o'zi yechgan
  if (has(/\boylik/)) return "oylik";
  if (has(/\breklama/)) return "reklama";
  if (has(/\b(taxi|taksi|taks)\b|\byand/)) return "taksi";
  if (has(/\bai\b|gemini|cl[ao]u?ude|\bgpt|higgsfield/)) return "ai";
  if (has(/\bka?ra?ska?\b/)) return "kraska";
  if (has(/\bmat\b|material|xolst|akril|latta|galovka/)) return "material";
  if (/\batto\b/.test(n) || k === "транспорт") return "taksi";
  if (k === "интернет" || k === "услуги") return "ai";
  if ((k === "прочее" || k === "магазин") && !/\boplata\b/.test(n)) return "dokon";
  return "boshqa";
}

// Umumiy nomlar — orqasida har xil odam bo'lishi mumkin, shuning uchun ularga tur eslab qolinmaydi
export const isCommon = (n) => !n || /перевод|visa direct|mastercard|bankomat|oplata/i.test(n);
// Qo'lda belgilangani → izoh/toifadan aniqlangani → shu odam uchun eslab qolingani. Eslab qolingani faqat aniqlanmaganiga qo'yiladi
export function typeOf(r, rules = {}) {
  if (r.kind) return r.kind;
  const k = kindOf(r);
  return k === "boshqa" && !isCommon(r.n) && Object.hasOwn(rules, r.n) ? rules[r.n] : k;
}

const fail = (t) => new Error(t);
const p2 = (n) => String(n).padStart(2, "0");
function hash(s) { let a = 0x811c9dc5, b = 0x1000193; for (const ch of s) { const c = ch.codePointAt(0); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 2246822519); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }
// Excelda sana yoki vaqt son bo'lib kelishi mumkin (46022 = 31.12.2025; 0.5 = 12:00)
const dayOf = (v) => { if (typeof v === "number" && v > 20000) return new Date(Math.round((Math.floor(v) - 25569) * 864e5)).toISOString().slice(0, 10); const m = /^(\d\d)[-./](\d\d)[-./](\d{4})/.exec(String(v).trim()); return m ? `${m[3]}-${m[2]}-${m[1]}` : ""; };
const timeOf = (v) => { if (typeof v === "number") { const s = Math.round((v % 1) * 86400); return `${p2(Math.floor(s / 3600) % 24)}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}`; } const m = /(\d{1,2}):(\d\d)(?::(\d\d))?/.exec(String(v)); return m ? `${p2(m[1])}:${m[2]}:${m[3] || "00"}` : ""; };

// grid: [[sarlavha…], [qator…]] → { rows, skipped }. Karta raqamining faqat oxirgi to'rttasi olinadi
export function parseGrid(grid) {
  const need = ["Дата платежа", "Время платежа", "Тип операции", "Имя поставщика", "Сумма платежа", "Состояние чека"];
  const at = grid.findIndex((r) => { const h = (r || []).map((x) => String(x ?? "").trim()); return need.every((n) => h.includes(n)); });
  if (at < 0) throw fail("Bu Payme ko'chirmasiga o'xshamaydi: kerakli ustunlar topilmadi");
  const head = grid[at].map((x) => String(x ?? "").trim()), col = Object.fromEntries(head.map((h, i) => [h, i]));
  const cardCols = head.map((h, i) => [h, i]).filter(([h]) => /карт/i.test(h) && !/получ|назнач|тип|банк|имя/i.test(h)).map(([, i]) => i);
  const rows = [], skipped = [], seen = {};
  for (const r of grid.slice(at + 1)) {
    const raw = (n) => r?.[col[n]] ?? "", g = (n) => String(raw(n)).trim();
    const sum = typeof raw("Сумма платежа") === "number" ? raw("Сумма платежа") : parseFloat(g("Сумма платежа").replace(/\s/g, "").replace(",", ".")), n = g("Имя поставщика");
    if (!n && !sum) continue;
    const d = dayOf(raw("Дата платежа")), type = g("Тип операции");
    if (g("Состояние чека") !== "Оплачен") { skipped.push({ n, s: sum || 0, m: d.slice(0, 7) }); continue; }
    const t = timeOf(raw("Время платежа"));
    if (!d || !t || !(sum >= 0) || !/^(Списание|Поступление)$/.test(type)) throw fail(`Bitta qator o'qilmadi (${n || "nomsiz"}), hech narsa qo'shilmadi`);
    const key = [d, t, sum, n, type].join("|"); seen[key] = (seen[key] || 0) + 1;
    const card = cardCols.map((i) => (/(\d{4})\D*$/.exec(String(r[i] ?? "")) || [])[1]).find(Boolean) || "";
    rows.push({ id: hash(key) + (seen[key] > 1 ? `-${seen[key]}` : ""), d, t: t.slice(0, 5), s: sum, n, c: g("Комментарий к платежу"), k: g("Категория"), card, ...(type === "Поступление" ? { in: 1 } : {}) });
  }
  if (!rows.length) throw fail("Faylda to'lov topilmadi");
  return { rows, skipped };
}
export async function readPaymeFile(file) {
  const X = await (await import("./excel.js")).loadXLSX(); let wb;
  const lib = X.default?.read ? X.default : X;
  try { wb = lib.read(new Uint8Array(await file.arrayBuffer()), { type: "array" }); } catch { throw fail("Fayl ochilmadi. Payme'dan Excel (.xlsx) ko'rinishida yuklab oling"); }
  return parseGrid(lib.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" }));
}

// ---- Pulga rasxod qilib o'tkazish ----
// Tur → Puldagi kategoriya (birinchi taklif). Do'kon va Boshqa — har safar o'zi tanlaydi.
const GUESS = { kraska: [["Kraska"], ["UV kraska"]], material: [["Material"], []], oylik: [["Xodimlar"], ["Oylik"]], taksi: [["Logistika"], ["Taxi", "Taksi"]], ai: [["Dastur va servislar"], ["AI"]], reklama: [["Marketing"], ["Reklama"]] };
const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
export function catOfKind(kind, map, categories) {
  const live = (v) => (v?.category && categories[v.category] ? { category: v.category, subcategory: (categories[v.category] || []).includes(v.subcategory) ? v.subcategory : "" } : null);
  if (map?.[kind]) return live(map[kind]);
  const g = GUESS[kind]; if (!g) return null;
  const c = Object.keys(categories).find((x) => g[0].some((y) => same(x, y))); if (!c) return null;
  return { category: c, subcategory: (categories[c] || []).find((x) => g[1].some((y) => same(x, y))) || "" };
}
// Har chiqim bitta guruhda: guruhlar yig'indisi doim kartadan jami chiqqanga teng
//   go tayyor · type turi aniq emas · sim Pulda o'xshashi bor · miss xabari kelmagan · diff summasi boshqa · busy shaxsiy/buyurtma · apart naqd/konvertatsiya · had Pulda yozilgan · sent shu yerdan o'tgan
export const GROUPS = ["go", "type", "sim", "miss", "diff", "busy", "apart", "sent", "had"];
export function groupOut(rows, { map = {}, categories = {}, free = new Set() } = {}) {
  const g = Object.fromEntries(GROUPS.map((k) => [k, []]));
  for (const r of rows) {
    if (r.in) continue;
    const cat = r.cat && categories[r.cat.category] ? r.cat : catOfKind(r.kd, map, categories), e = r.exp || { k: "free" }, x = { ...r, cat };
    const k = e.k === "sent" || e.k === "link" ? "sent" : e.k === "had" ? "had" : e.k === "busy" ? "busy" : isApart(r.kd) ? "apart" : r.st === "miss" ? "miss" : r.st === "diff" ? "diff" : e.sim && !free.has(r.id) ? "sim" : !cat ? "type" : "go";
    g[k].push(x);
  }
  return g;
}
