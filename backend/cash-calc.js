// cash-calc.js — kassa qoldig'i serverda (kassa boti, kechki sanash). frontend/src/lib/kassa.js computeKassa bilan
// aynan bir xil natija beradi (test: tests/unit/cash-calc.test.mjs).
//   Kirim — buyurtma to'lovlari; Chiqim — rasxodlar; uvix:transfers ichida:
//     o'tkazma (kind yo'q) — tin/tout; kind "income" — buyurtmasiz kirim (to); kind "count" — sanashdagi farq (diff: + kirim, − chiqim).
const LINES = ["UVIXPRINT", "UVONYX"];
const PAY_TYPES = ["naqd", "karta", "bank"];
const COMMON = "common";
const payType = (v) => (v === "perechisleniye" ? "bank" : PAY_TYPES.includes(v) ? v : "naqd");
const blank = () => ({ in: 0, out: 0, tin: 0, tout: 0, bal: 0 });
const lineOfOrder = (o) => (o?.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT");
function txLine(t, byId) {
  if (t?.line === COMMON || LINES.includes(t?.line)) return t.line;
  if (t?.relatedOrderId && byId?.has(t.relatedOrderId)) return byId.get(t.relatedOrderId);
  return COMMON;
}

// opts: { to } — shu sanagacha (shu kun ham), { from } — shu sanadan (shu kun ham)
function computeKassa(orders, txs, transfers, { from, to } = {}) {
  const k = {};
  for (const l of LINES) { k[l] = {}; for (const t of PAY_TYPES) k[l][t] = blank(); }
  const ok = (d) => (!to || String(d || "") <= to) && (!from || String(d || "") >= from);
  const byId = new Map((orders || []).filter(Boolean).map((o) => [o.id, lineOfOrder(o)]));
  for (const o of orders || []) {
    if (!o || o.deletedAt) continue;
    const l = lineOfOrder(o);
    for (const p of o.payments || []) if (p && !p.deletedAt && ok(p.date)) k[l][payType(p.paymentType)].in += Number(p.amount) || 0;
  }
  for (const t of txs || []) {
    if (!t || t.deletedAt || !ok(t.date)) continue;
    // 171: pul qaysi kassadan chiqqani (paidFrom) — har doim ustun; bo'lmasa yo'nalish kassasi, umumiy — UVIX
    let l = LINES.includes(t.paidFrom) ? t.paidFrom : txLine(t, byId);
    if (l === COMMON) l = "UVIXPRINT";
    k[l][payType(t.paymentType)].out += Number(t.amount) || 0;
  }
  for (const r of transfers || []) {
    if (!r || r.deletedAt || !ok(r.date)) continue;
    if (r.kind === "income") { if (LINES.includes(r.to?.line)) k[r.to.line][payType(r.to.type)].in += Number(r.amount) || 0; continue; }
    if (r.kind === "count") {
      const d = Number(r.diff) || 0;
      if (d && LINES.includes(r.line)) k[r.line][payType(r.type)][d > 0 ? "in" : "out"] += Math.abs(d);
      continue;
    }
    if (r.kind) continue;
    const a = Number(r.amount) || 0;
    if (LINES.includes(r.from?.line)) k[r.from.line][payType(r.from.type)].tout += a;
    if (LINES.includes(r.to?.line)) k[r.to.line][payType(r.to.type)].tin += a;
  }
  for (const l of LINES) for (const t of PAY_TYPES) { const x = k[l][t]; x.bal = x.in - x.out + x.tin - x.tout; }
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
  return { open, in: day.in, out: day.out, tr: day.tin - day.tout, diffs, expected: open + day.in - day.out + day.tin - day.tout + diffs, count: counts[counts.length - 1] || null };
}

module.exports = { LINES, PAY_TYPES, computeKassa, cashDay, prevDay, lineOfOrder };
