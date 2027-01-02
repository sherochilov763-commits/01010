// cash-calc.js — kassa qoldig'i serverda (kassa boti, kechki sanash). frontend/src/lib/kassa.js computeKassa bilan
// aynan bir xil natija beradi (test: tests/unit/cash-calc.test.mjs).
//   Kirim — buyurtma to'lovlari; Chiqim — rasxodlar; uvix:transfers ichida:
//     o'tkazma (kind yo'q) — tin/tout; kind "income" — buyurtmasiz kirim (to); kind "count" — sanashdagi farq (diff: + kirim, − chiqim).
const LINES = ["UVIXPRINT", "UVONYX"];
const PAY_TYPES = ["naqd", "karta", "bank"];
const COMMON = "common";
const payType = (v) => (v === "perechisleniye" ? "bank" : PAY_TYPES.includes(v) ? v : "naqd");
const blank = () => ({ in: 0, out: 0, tin: 0, tout: 0, bal: 0 });

// 174: Pul — haqiqat manbai. To'lov kassaga faqat fakt bilan (p.fact: karta xabari / sanalgan naqd / bank / rahbar tasdig'i) kiradi;
// CRM'ga yozilgan, fakti yo'q to'lov — «kutilmoqda» (buyurtmada ko'rinadi, kassada yo'q).
// Boshlang'ich qoldiq — uvix:transfers ichida kind "opening" ({ date, to: { line, type }, amount }); eng oxirgi sanadagilari amal qiladi,
// undan oldingi barcha yozuvlar kassaga ta'sir qilmaydi (qoldiq ichida).
const isFactPay = (p) => !!p && !p.deletedAt && !!p.fact;
// 213 (B-14): dollarda olingan naqd — alohida «Naqd $» hamyoniga (p.usd — dollar, p.amount — o'sha kungi kurs bilan so'm, qarz uchun)
const isUsdCash = (p) => p.cur === "usd" && Number(p.usd) > 0 && payType(p.paymentType) === "naqd";
function pulStart(transfers) {
  let s = "";
  for (const r of transfers || []) if (r && !r.deletedAt && r.kind === "opening" && String(r.date || "") > s) s = String(r.date);
  return s;
}
// ---- Oyni yopish (02.01.2027) ----
// uvix:transfers ichida kind "close" — har yo'nalishga bittadan: { line, month: "2026-12", mode: "stay"|"hand"|"move", carry: { naqd, karta, bank, usd },
//   sums — yopilgan paytdagi summalar (faqat «keyin o'zgardi»ni ko'rsatish uchun), hist: { start, open } — o'sha paytdagi hisob boshi }.
// Yopilgan oydan keyingi 1-sanadan kassa noldan (yoki rahbar o'zi yozgan carry'dan) boshlanadi. Yozuvlarning birortasi ham o'zgarmaydi:
// qoldiq yozuvlardan hisoblanadi, yopish yozuvi olib tashlansa (qayta ochish) — hisob aynan avvalgi holatiga qaytadi.
const nextMonth1 = (ym) => { const [y, m] = String(ym).split("-").map(Number); return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`; };
const activeCloses = (transfers, line) => (transfers || []).filter((r) => r && r.kind === "close" && !r.deletedAt && /^\d{4}-\d{2}$/.test(String(r.month || "")) && (!line || r.line === line)).sort((a, b) => a.month.localeCompare(b.month));
// Shu sanadan oldingi kunlar yopilgan ("" — yopilgan oy yo'q)
const closedTill = (transfers, line) => { const c = activeCloses(transfers, line).pop(); return c ? nextMonth1(c.month) : ""; };
// Bir yo'nalish hisobi qayerdan boshlanadi. at — shu kunga kuchga kirgan yopishlar; epoch — hisob boshi shu kun uchun tanlanadi.
function baseOf(transfers, line, at, epoch = at) {
  const S = pulStart(transfers), cl = activeCloses(transfers, line);
  // Hisob boshi yopilgan oydan keyinga qo'yilgan bo'lsa, yopilgan oy o'z paytidagi hisob boshi bilan ko'rinadi
  const h = epoch && S && epoch < S ? cl.find((c) => c.hist && nextMonth1(c.month) > epoch) : null;
  const start = h ? String(h.hist.start || "") : S;
  const openAt = h ? "" : (transfers || []).reduce((m, r) => (r && !r.deletedAt && r.kind === "opening" && r.date === S && String(r.createdAt || "") > m ? String(r.createdAt) : m), "");
  const c = cl.filter((x) => { const b = nextMonth1(x.month); return (!at || b <= at) && (b > start || (b === start && String(x.createdAt || "") > openAt)); }).pop();
  return { start, hist: h ? h.hist.open || {} : null, from: c ? nextMonth1(c.month) : "", carry: (c && c.carry) || {} };
}
const lineOfOrder = (o) => (o?.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT");
function txLine(t, byId) {
  if (t?.line === COMMON || LINES.includes(t?.line)) return t.line;
  if (t?.relatedOrderId && byId?.has(t.relatedOrderId)) return byId.get(t.relatedOrderId);
  return COMMON;
}

// opts: { to } — shu sanagacha (shu kun ham), { from } — shu sanadan (shu kun ham; faqat shu oraliq harakati, yopish hisobga olinmaydi)
//       { at } — qoldiq shu kun BOSHIDAGI holatda (1-sana bo'lsa, oldingi oy yopilgani ham hisobda)
function computeKassa(orders, txs, transfers, { from, to, at, epoch } = {}) {
  const k = {}, past = {}, base = {};
  for (const l of LINES) {
    k[l] = {}; past[l] = {}; for (const t of PAY_TYPES) k[l][t] = blank(); k[l].usd = blank(); // 213 (B-14): usd — «Naqd $», dollarda (jamilarga kirmaydi)
    base[l] = baseOf(transfers, l, at || to, epoch || at || to);
    if (from) base[l].from = "";
  }
  const ok = (d) => (!to || String(d || "") <= to) && (!from || String(d || "") >= from);
  // f: in / out / tin / tout. past — yopilgan oylardagi sof harakat: oy yopilganda shuncha pul o'sha oyda qoladi
  const add = (l, t, f, a, d) => {
    const b = base[l], day = String(d || "");
    if (b.start && day < b.start) return;
    k[l][t][f] += a;
    if (b.from && day < b.from) past[l][t] = (past[l][t] || 0) + (f === "in" || f === "tin" ? a : -a);
  };
  const start = pulStart(transfers);
  const byId = new Map((orders || []).filter(Boolean).map((o) => [o.id, lineOfOrder(o)]));
  for (const o of orders || []) {
    if (!o || o.deletedAt) continue;
    const l = lineOfOrder(o);
    for (const p of o.payments || []) if (isFactPay(p) && ok(p.date)) { if (isUsdCash(p)) add(l, "usd", "in", Number(p.usd) || 0, p.date); else add(l, payType(p.paymentType), "in", Number(p.amount) || 0, p.date); }
  }
  for (const t of txs || []) {
    if (!t || t.deletedAt || !ok(t.date)) continue;
    // 171: pul qaysi kassadan chiqqani (paidFrom) — har doim ustun; bo'lmasa yo'nalish kassasi, umumiy — UVIX
    let l = LINES.includes(t.paidFrom) ? t.paidFrom : txLine(t, byId);
    if (l === COMMON) l = "UVIXPRINT";
    add(l, payType(t.paymentType), "out", Number(t.amount) || 0, t.date);
  }
  for (const l of LINES) if (base[l].hist && ok(base[l].start)) for (const t of PAY_TYPES) add(l, t, "in", Number(base[l].hist[t]) || 0, base[l].start);
  for (const r of transfers || []) {
    if (!r || r.deletedAt || !ok(r.date)) continue;
    if (r.kind === "opening") { if (r.date === start && LINES.includes(r.to?.line) && !base[r.to.line].hist) add(r.to.line, payType(r.to.type), "in", Number(r.amount) || 0, r.date); continue; }
    if (r.kind === "income") { if (LINES.includes(r.to?.line)) add(r.to.line, payType(r.to.type), "in", Number(r.amount) || 0, r.date); continue; }
    if (r.kind === "count") {
      const d = Number(r.diff) || 0;
      if (d && LINES.includes(r.line)) add(r.line, r.type === "usd" ? "usd" : payType(r.type), d > 0 ? "in" : "out", Math.abs(d), r.date); // 213: Naqd $ sanash — dollarda
      continue;
    }
    // 213: dollarni almashtirish — Naqd $ dan chiqadi, Naqd so'mga kiradi
    if (r.kind === "fx") { if (LINES.includes(r.line)) { add(r.line, "usd", "out", Number(r.usd) || 0, r.date); add(r.line, "naqd", "in", Number(r.amount) || 0, r.date); } continue; }
    if (r.kind) continue;
    const a = Number(r.amount) || 0;
    if (LINES.includes(r.from?.line)) add(r.from.line, payType(r.from.type), "tout", a, r.date);
    if (LINES.includes(r.to?.line)) add(r.to.line, payType(r.to.type), "tin", a, r.date);
  }
  for (const l of LINES) for (const t of [...PAY_TYPES, "usd"]) {
    const x = k[l][t], b = base[l];
    if (b.from) { const left = (past[l][t] || 0) - (Number(b.carry[t]) || 0); if (left > 0) x.tout += left; else if (left < 0) x.tin -= left; }
    x.bal = Math.round((x.in - x.out + x.tin - x.tout) * 100) / 100;
  }
  return k;
}
function prevDay(d) { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); }

// Bir kunlik naqd hisobi: ertalab (kecha oxiridagi qoldiq) + kirim − chiqim ± o'tkazma (+ shu kungi oldingi sanash farqlari)
// = kassada bo'lishi kerak (expected). Yangi sanashda farq = sanalgan − expected.
function cashDay(orders, txs, transfers, line, date, type = "naqd") {
  const isCount = (r) => r && !r.deletedAt && r.kind === "count" && r.date === date && r.line === line && (r.type || "naqd") === type;
  const noCountToday = (transfers || []).filter((r) => !(r && r.kind === "count" && r.date === date));
  const open = computeKassa(orders, txs, transfers, { to: prevDay(date), at: date })[line][type].bal;
  const day = computeKassa(orders, txs, noCountToday, { from: date, to: date })[line][type];
  const counts = (transfers || []).filter(isCount).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const diffs = counts.reduce((s, r) => s + (Number(r.diff) || 0), 0);
  return { open, in: day.in, out: day.out, tr: day.tin - day.tout, diffs, expected: open + day.in - day.out + day.tin - day.tout + diffs, count: counts[counts.length - 1] || null,
    pending: pendingPays(orders, transfers, { line, type, to: date }) };
}
// 174: fakti yo'q (CRM'ga yozilgan) to'lovlar — shu kassa turi, boshlang'ich sanadan shu kungacha. Naqd sanashda «kassada bormi?» deb so'raladi.
function pendingPays(orders, transfers, { line, type, to } = {}) {
  const out = [];
  const sinceOf = (l) => { const b = baseOf(transfers, l, to); return b.from > b.start ? b.from : b.start; }; // yopilgan oydagisi sanashda so'ralmaydi («Sverka»da turadi)
  const since = Object.fromEntries(LINES.map((l) => [l, sinceOf(l)]));
  for (const o of orders || []) {
    if (!o || o.deletedAt || (line && lineOfOrder(o) !== line)) continue;
    const start = since[lineOfOrder(o)];
    for (const p of o.payments || []) {
      if (!p || p.deletedAt || p.fact || (type && payType(p.paymentType) !== type)) continue;
      const d = String(p.date || "");
      if ((to && d > to) || (start && d < start)) continue;
      out.push({ orderId: o.id, paymentId: p.id, orderNumber: o.orderNumber || "", customer: o.customer || "", amount: Number(p.amount) || 0, date: d, who: p.createdBy || "", type: payType(p.paymentType) });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
// Buyurtmalar ro'yxatida to'lovlarga fakt belgisini qo'yish (o'zgarmaydigan nusxa qaytaradi)
function confirmPays(orders, ids, fact) {
  const set = new Set(ids || []);
  let n = 0;
  const next = (orders || []).map((o) => {
    if (!o || !(o.payments || []).some((p) => p && set.has(p.id) && !p.fact)) return o;
    return { ...o, payments: o.payments.map((p) => (p && set.has(p.id) && !p.fact ? (n++, { ...p, fact: { ...fact } }) : p)) };
  });
  return { orders: next, n };
}

// Yopishlar o'sha paytda (iso) qanday bo'lgan bo'lsa — shunday ro'yxat. Sanash farqini qayta hisoblashga: sanalgan summada o'sha paytdagi kassa bor edi
const asOf = (transfers, iso) => (transfers || []).flatMap((r) => {
  if (!r || r.kind !== "close") return [r];
  if (String(r.createdAt || "") > iso || (r.deletedAt && String(r.deletedAt) <= iso)) return [];
  const { deletedAt, ...x } = r; return [x]; // eslint-disable-line no-unused-vars
});
// Kalendar uchun: shu sanada hisob qaysi kundan boshlangan
const startFor = (transfers, line, date) => baseOf(transfers, line, date).start;

module.exports = { nextMonth1, activeCloses, closedTill, baseOf, asOf, startFor, LINES, PAY_TYPES, computeKassa, cashDay, prevDay, lineOfOrder, pulStart, isFactPay, pendingPays, confirmPays, payType };
