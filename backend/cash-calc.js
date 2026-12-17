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
const lineOfOrder = (o) => (o?.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT");
function txLine(t, byId) {
  if (t?.line === COMMON || LINES.includes(t?.line)) return t.line;
  if (t?.relatedOrderId && byId?.has(t.relatedOrderId)) return byId.get(t.relatedOrderId);
  return COMMON;
}

// opts: { to } — shu sanagacha (shu kun ham), { from } — shu sanadan (shu kun ham)
function computeKassa(orders, txs, transfers, { from, to } = {}) {
  const k = {};
  for (const l of LINES) { k[l] = {}; for (const t of PAY_TYPES) k[l][t] = blank(); k[l].usd = blank(); } // 213 (B-14): usd — «Naqd $», dollarda (jamilarga kirmaydi)
  const ok = (d) => (!to || String(d || "") <= to) && (!from || String(d || "") >= from);
  const start = pulStart(transfers);
  const okS = (d) => !start || String(d || "") >= start;
  const byId = new Map((orders || []).filter(Boolean).map((o) => [o.id, lineOfOrder(o)]));
  for (const o of orders || []) {
    if (!o || o.deletedAt) continue;
    const l = lineOfOrder(o);
    for (const p of o.payments || []) if (isFactPay(p) && ok(p.date) && okS(p.date)) { if (isUsdCash(p)) k[l].usd.in += Number(p.usd) || 0; else k[l][payType(p.paymentType)].in += Number(p.amount) || 0; }
  }
  for (const t of txs || []) {
    if (!t || t.deletedAt || !ok(t.date) || !okS(t.date)) continue;
    // 171: pul qaysi kassadan chiqqani (paidFrom) — har doim ustun; bo'lmasa yo'nalish kassasi, umumiy — UVIX
    let l = LINES.includes(t.paidFrom) ? t.paidFrom : txLine(t, byId);
    if (l === COMMON) l = "UVIXPRINT";
    k[l][payType(t.paymentType)].out += Number(t.amount) || 0;
  }
  for (const r of transfers || []) {
    if (!r || r.deletedAt || !ok(r.date)) continue;
    if (r.kind === "opening") { if (r.date === start && LINES.includes(r.to?.line)) k[r.to.line][payType(r.to.type)].in += Number(r.amount) || 0; continue; }
    if (!okS(r.date)) continue;
    if (r.kind === "income") { if (LINES.includes(r.to?.line)) k[r.to.line][payType(r.to.type)].in += Number(r.amount) || 0; continue; }
    if (r.kind === "count") {
      const d = Number(r.diff) || 0;
      if (d && LINES.includes(r.line)) k[r.line][r.type === "usd" ? "usd" : payType(r.type)][d > 0 ? "in" : "out"] += Math.abs(d); // 213: Naqd $ sanash — dollarda
      continue;
    }
    // 213: dollarni almashtirish — Naqd $ dan chiqadi, Naqd so'mga kiradi
    if (r.kind === "fx") { if (LINES.includes(r.line)) { k[r.line].usd.out += Number(r.usd) || 0; k[r.line].naqd.in += Number(r.amount) || 0; } continue; }
    if (r.kind) continue;
    const a = Number(r.amount) || 0;
    if (LINES.includes(r.from?.line)) k[r.from.line][payType(r.from.type)].tout += a;
    if (LINES.includes(r.to?.line)) k[r.to.line][payType(r.to.type)].tin += a;
  }
  for (const l of LINES) for (const t of [...PAY_TYPES, "usd"]) { const x = k[l][t]; x.bal = Math.round((x.in - x.out + x.tin - x.tout) * 100) / 100; }
  return k;
}
function prevDay(d) { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); }

// Bir kunlik naqd hisobi: ertalab (kecha oxiridagi qoldiq) + kirim − chiqim ± o'tkazma (+ shu kungi oldingi sanash farqlari)
// = kassada bo'lishi kerak (expected). Yangi sanashda farq = sanalgan − expected.
function cashDay(orders, txs, transfers, line, date, type = "naqd") {
  const isCount = (r) => r && !r.deletedAt && r.kind === "count" && r.date === date && r.line === line && (r.type || "naqd") === type;
  const noCountToday = (transfers || []).filter((r) => !(r && r.kind === "count" && r.date === date));
  const open = computeKassa(orders, txs, transfers, { to: prevDay(date) })[line][type].bal;
  const day = computeKassa(orders, txs, noCountToday, { from: date, to: date })[line][type];
  const counts = (transfers || []).filter(isCount).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const diffs = counts.reduce((s, r) => s + (Number(r.diff) || 0), 0);
  return { open, in: day.in, out: day.out, tr: day.tin - day.tout, diffs, expected: open + day.in - day.out + day.tin - day.tout + diffs, count: counts[counts.length - 1] || null,
    pending: pendingPays(orders, transfers, { line, type, to: date }) };
}
// 174: fakti yo'q (CRM'ga yozilgan) to'lovlar — shu kassa turi, boshlang'ich sanadan shu kungacha. Naqd sanashda «kassada bormi?» deb so'raladi.
function pendingPays(orders, transfers, { line, type, to } = {}) {
  const start = pulStart(transfers);
  const out = [];
  for (const o of orders || []) {
    if (!o || o.deletedAt || (line && lineOfOrder(o) !== line)) continue;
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

module.exports = { LINES, PAY_TYPES, computeKassa, cashDay, prevDay, lineOfOrder, pulStart, isFactPay, pendingPays, confirmPays, payType };
