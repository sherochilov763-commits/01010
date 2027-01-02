// kassa.js — yo'nalishlar bo'yicha alohida kassalar: UVIXPRINT / UVONYX × naqd / karta / bank.
//   Kirim — buyurtma to'lovlari (buyurtma yo'nalishi kassasiga).
//   Chiqim — rasxodlar: yo'nalish rasxodi — o'z kassasidan; umumiy rasxod — tx.paidFrom kassasidan
//   (belgilanmagan eski umumiy rasxod — UVIXPRINT). Foyda hisobida umumiy rasxod baribir ulush bo'yicha bo'linadi.
//   O'tkazma — uvix:transfers: [{ id, date, from: { line, type }, to: { line, type }, amount, note, createdBy, createdAt }]
//   Shu ro'yxatda (166): kind "income" — buyurtmasiz kirim (to: { line, type }, amount, note) — kassa boti;
//                        kind "count" — naqd sanash ({ line, type, expected, counted, diff, note, via }): farq — «Hisobsiz farq»
//   Server nusxasi: backend/cash-calc.js (bir xil natija — tests/unit/cash-bot.test.mjs)
import { COMMON, LINES, lineOfOrder, txLine } from "./lines.js";

export const PAY_TYPES = ["naqd", "karta", "bank"];
export const PAY_LABEL = { naqd: "Naqd", karta: "Karta", bank: "Bank" };
const payType = (v) => (v === "perechisleniye" ? "bank" : PAY_TYPES.includes(v) ? v : "naqd");
const blank = () => ({ in: 0, out: 0, tin: 0, tout: 0, bal: 0 });

// 174: Pul — haqiqat manbai. To'lov kassaga faqat fakt bilan (p.fact: karta xabari / sanalgan naqd / bank / rahbar tasdig'i) kiradi;
// CRM'ga yozilgan, fakti yo'q to'lov — «kutilmoqda» (buyurtmada ko'rinadi, kassada yo'q).
// Boshlang'ich qoldiq — uvix:transfers ichida kind "opening" ({ date, to: { line, type }, amount }); eng oxirgi sanadagilari amal qiladi,
// undan oldingi barcha yozuvlar kassaga ta'sir qilmaydi (qoldiq ichida).
export const isFactPay = (p) => !!p && !p.deletedAt && !!p.fact;
// 213 (B-14): dollarda olingan naqd — alohida «Naqd $» hamyoniga (p.usd — dollar, p.amount — o'sha kungi kurs bilan so'm, qarz uchun)
const isUsdCash = (p) => p.cur === "usd" && Number(p.usd) > 0 && payType(p.paymentType) === "naqd";
export function pulStart(transfers) {
  let s = "";
  for (const r of transfers || []) if (r && !r.deletedAt && r.kind === "opening" && String(r.date || "") > s) s = String(r.date);
  return s;
}

// ---- Oyni yopish (02.01.2027) ----
// uvix:transfers ichida kind "close" — har yo'nalishga bittadan: { line, month: "2026-12", mode: "stay"|"hand"|"move", carry: { naqd, karta, bank, usd },
//   sums — yopilgan paytdagi summalar (faqat «keyin o'zgardi»ni ko'rsatish uchun), hist: { start, open } — o'sha paytdagi hisob boshi }.
// Yopilgan oydan keyingi 1-sanadan kassa noldan (yoki rahbar o'zi yozgan carry'dan) boshlanadi. Yozuvlarning birortasi ham o'zgarmaydi:
// qoldiq yozuvlardan hisoblanadi, yopish yozuvi olib tashlansa (qayta ochish) — hisob aynan avvalgi holatiga qaytadi.
export const nextMonth1 = (ym) => { const [y, m] = String(ym).split("-").map(Number); return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`; };
export const activeCloses = (transfers, line) => (transfers || []).filter((r) => r && r.kind === "close" && !r.deletedAt && /^\d{4}-\d{2}$/.test(String(r.month || "")) && (!line || r.line === line)).sort((a, b) => a.month.localeCompare(b.month));
// Shu sanadan oldingi kunlar yopilgan ("" — yopilgan oy yo'q)
export const closedTill = (transfers, line) => { const c = activeCloses(transfers, line).pop(); return c ? nextMonth1(c.month) : ""; };
// Bir yo'nalish hisobi qayerdan boshlanadi. at — shu kunga kuchga kirgan yopishlar; epoch — hisob boshi shu kun uchun tanlanadi.
export function baseOf(transfers, line, at, epoch = at) {
  const S = pulStart(transfers), cl = activeCloses(transfers, line);
  // Hisob boshi yopilgan oydan keyinga qo'yilgan bo'lsa, yopilgan oy o'z paytidagi hisob boshi bilan ko'rinadi
  const h = epoch && S && epoch < S ? cl.find((c) => c.hist && nextMonth1(c.month) > epoch) : null;
  const start = h ? String(h.hist.start || "") : S;
  const openAt = h ? "" : (transfers || []).reduce((m, r) => (r && !r.deletedAt && r.kind === "opening" && r.date === S && String(r.createdAt || "") > m ? String(r.createdAt) : m), "");
  const c = cl.filter((x) => { const b = nextMonth1(x.month); return (!at || b <= at) && (b > start || (b === start && String(x.createdAt || "") > openAt)); }).pop();
  return { start, hist: h ? h.hist.open || {} : null, from: c ? nextMonth1(c.month) : "", carry: (c && c.carry) || {} };
}

export function computeKassa(orders, txs, transfers, { to, at, epoch } = {}) {
  const k = {}, past = {}, base = {};
  for (const l of LINES) {
    k[l] = {}; past[l] = {}; for (const t of PAY_TYPES) k[l][t] = blank(); k[l].usd = blank(); // 213 (B-14): usd — «Naqd $», dollarda (jamilarga kirmaydi)
    base[l] = baseOf(transfers, l, at || to, epoch || at || to);
  }
  const ok = (d) => !to || String(d || "") <= to;
  // f: in / out / tin / tout. past — yopilgan oylardagi sof harakat: oy yopilganda shuncha pul o'sha oyda qoladi
  const add = (l, t, f, a, d) => {
    const b = base[l], day = String(d || "");
    if (b.start && day < b.start) return;
    k[l][t][f] += a;
    if (b.from && day < b.from) past[l][t] = (past[l][t] || 0) + (f === "in" || f === "tin" ? a : -a);
  };
  const start = pulStart(transfers);
  const lineById = new Map((orders || []).filter(Boolean).map((o) => [o.id, lineOfOrder(o)]));
  for (const o of orders || []) {
    if (!o || o.deletedAt) continue;
    const l = lineOfOrder(o);
    for (const p of o.payments || []) if (isFactPay(p) && ok(p.date)) { if (isUsdCash(p)) add(l, "usd", "in", Number(p.usd) || 0, p.date); else add(l, payType(p.paymentType), "in", Number(p.amount) || 0, p.date); }
  }
  for (const t of txs || []) {
    if (!t || t.deletedAt || !ok(t.date)) continue;
    // 171: pul qaysi kassadan chiqqani (paidFrom) — har doim ustun; bo'lmasa yo'nalish kassasi, umumiy — UVIX
    let l = LINES.includes(t.paidFrom) ? t.paidFrom : txLine(t, lineById);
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
  const total = (l) => PAY_TYPES.reduce((s, t) => s + k[l][t].bal, 0);
  return { ...k, totals: { UVIXPRINT: total("UVIXPRINT"), UVONYX: total("UVONYX"), all: total("UVIXPRINT") + total("UVONYX") } };
}

// Davr bo'yicha kassa hisoboti: boshlang'ich qoldiq (from dan oldin) → kirim / chiqim / o'tkazma (davr ichida) → yakuniy qoldiq.
// from bo'sh — boshidan; to bo'sh — bugungacha. Har kassa uchun: open + in − out + tin − tout = close.
// Davr ichida oy yopilgan bo'lsa, o'sha oyda qolgan pul «o'tkazma»da (tout) ko'rinadi.
export function kassaReport(orders, txs, transfers, { from, to } = {}) {
  const before = from ? computeKassa(orders, txs, transfers, { to: prevDay(from), at: from, epoch: to || undefined }) : null;
  const upto = computeKassa(orders, txs, transfers, { to });
  const rows = {};
  const tot = { open: 0, in: 0, out: 0, tin: 0, tout: 0, close: 0 };
  for (const l of LINES) {
    rows[l] = {};
    for (const t of PAY_TYPES) {
      const a = before ? before[l][t] : blank(), b = upto[l][t];
      const r = { open: a.bal, in: b.in - a.in, out: b.out - a.out, tin: b.tin - a.tin, tout: b.tout - a.tout, close: b.bal };
      rows[l][t] = r;
      for (const k of Object.keys(tot)) tot[k] += r[k];
    }
  }
  const lineTot = (l) => PAY_TYPES.reduce((acc, t) => { for (const k of Object.keys(acc)) acc[k] += rows[l][t][k]; return acc; }, { open: 0, in: 0, out: 0, tin: 0, tout: 0, close: 0 });
  return { rows, total: tot, lines: { UVIXPRINT: lineTot("UVIXPRINT"), UVONYX: lineTot("UVONYX") } };
}
function prevDay(d) { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); }

// Davrdagi barcha kassa harakatlari (vaqt bo'yicha) — «Harakatlar» yorlig'i va Excel uchun
export function kassaMoves(orders, txs, transfers, { from, to } = {}) {
  const start = pulStart(transfers), base = Object.fromEntries(LINES.map((l) => [l, baseOf(transfers, l, to, to)]));
  const inP = (d) => (!from || String(d || "") >= from) && (!to || String(d || "") <= to);
  const since = (m) => { const s = (l) => !base[l]?.start || String(m.date || "") >= base[l].start; return m.kind === "transfer" ? s(m.line) || s(m.toLine) : s(m.line); };
  const lineById = new Map((orders || []).filter(Boolean).map((o) => [o.id, lineOfOrder(o)]));
  const out = [];
  for (const o of orders || []) {
    if (!o || o.deletedAt) continue;
    for (const p of o.payments || []) if (isFactPay(p) && inP(p.date)) out.push({ ref: { kind: "pay", orderId: o.id, paymentId: p.id, src: p }, date: p.date, at: p.createdAt || "", kind: "in", line: lineOfOrder(o), type: isUsdCash(p) ? "usd" : payType(p.paymentType), amount: Number(p.amount) || 0, ...(isUsdCash(p) ? { usd: Number(p.usd) } : {}), title: `${o.orderNumber || ""} · ${o.customer || ""}${isUsdCash(p) ? ` · $${String(p.usd).replace(".", ",")}` : ""}`.trim(), who: p.createdBy || "", via: /Kassa boti/.test(p.comment || "") ? "bot" : "ilova" });
  }
  for (const t of txs || []) {
    if (!t || t.deletedAt || !inP(t.date)) continue;
    // 171: pul qaysi kassadan chiqqani (paidFrom) — har doim ustun; bo'lmasa yo'nalish kassasi, umumiy — UVIX
    let l = LINES.includes(t.paidFrom) ? t.paidFrom : txLine(t, lineById);
    if (l === COMMON) l = "UVIXPRINT";
    out.push({ ref: { kind: "tx", src: t }, date: t.date, at: t.createdAt || "", kind: "out", line: l, type: payType(t.paymentType), amount: Number(t.amount) || 0, title: [t.category, t.subcategory, t.note].filter(Boolean).join(" · "), who: t.createdBy || "", via: t.source === "bot" ? "bot" : t.source === "card-rule" ? "avto" : "ilova" });
  }
  for (const r of transfers || []) {
    if (!r || r.deletedAt || !inP(r.date)) continue;
    if (r.kind === "opening") { if (r.date === start && LINES.includes(r.to?.line) && !base[r.to.line].hist && Number(r.amount)) out.push({ date: r.date, at: r.createdAt || "", kind: "in", line: r.to.line, type: payType(r.to.type), amount: Number(r.amount) || 0, title: "Boshlang'ich qoldiq (sanab kiritilgan)", who: r.createdBy || "", via: "ilova" }); continue; }
    if (r.kind === "income") { if (LINES.includes(r.to?.line)) out.push({ ref: { kind: "income", src: r, cashBind: payType(r.to?.type) === "naqd" }, date: r.date, at: r.createdAt || "", kind: "in", line: r.to.line, type: payType(r.to.type), amount: Number(r.amount) || 0, title: `Boshqa kirim${r.note && r.note !== "Boshqa kirim" ? ` · ${r.note}` : ""}`, who: r.createdBy || "", via: r.via === "bot" ? "bot" : "ilova" }); continue; }
    if (r.kind === "count") { const d = Number(r.diff) || 0; if (d && LINES.includes(r.line)) out.push({ date: r.date, at: r.createdAt || "", kind: d > 0 ? "in" : "out", line: r.line, type: r.type === "usd" ? "usd" : payType(r.type), amount: Math.abs(d), title: `Hisobsiz farq (sanash)${r.note ? ` · ${r.note}` : ""}`, who: r.createdBy || "", via: r.via === "bot" ? "bot" : "ilova" }); continue; }
    if (r.kind === "fx") { if (LINES.includes(r.line)) out.push({ date: r.date, at: r.createdAt || "", kind: "in", line: r.line, type: "naqd", amount: Number(r.amount) || 0, title: `Dollar almashtirildi · $${String(r.usd).replace(".", ",")}`, who: r.createdBy || "", via: "ilova" }); continue; }
    if (r.kind) continue;
    out.push({ ref: { kind: "transfer", src: r }, date: r.date, at: r.createdAt || "", kind: "transfer", line: r.from?.line, type: payType(r.from?.type), toLine: r.to?.line, toType: payType(r.to?.type), amount: Number(r.amount) || 0, title: r.note || "Ichki o'tkazma", who: r.createdBy || "", via: "ilova" });
  }
  for (const l of LINES) {
    const h = base[l].hist;
    if (h) for (const t of PAY_TYPES) if (Number(h[t]) && inP(base[l].start)) out.push({ date: base[l].start, at: "", kind: "in", line: l, type: t, amount: Number(h[t]), title: "Boshlang'ich qoldiq (sanab kiritilgan)", who: "", via: "ilova" });
    // Davr ichida yopilgan oylar: o'sha oyda qolgan pul
    for (const c of activeCloses(transfers, l)) {
      const b = nextMonth1(c.month);
      if ((from && b <= from) || (to && b > to) || b < base[l].start) continue;
      const end = computeKassa(orders, txs, transfers, { to: prevDay(b), epoch: to || undefined })[l];
      const after = computeKassa(orders, txs, transfers, { to: prevDay(b), at: b, epoch: to || undefined })[l];
      for (const t of [...PAY_TYPES, "usd"]) {
        const left = Math.round((end[t].bal - after[t].bal) * 100) / 100;
        if (left) out.push({ date: prevDay(b), at: "~", close: c.month, kind: left > 0 ? "out" : "in", line: l, type: t, amount: Math.abs(left), title: "Oy yopildi, pul shu oyda qoldi", who: c.createdBy || "", via: "ilova" });
      }
    }
  }
  return out.filter(since).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.at).localeCompare(String(a.at)));
}

// Ichki o'tkazmalarmi (kind yo'q) — «Ichki o'tkazmalar» ro'yxati va o'tkazma formasi uchun
export const isTransfer = (r) => !!r && !r.kind;
// Bugungi oxirgi naqd sanash (yo'nalish bo'yicha)
export function lastCount(transfers, line, date, type = "naqd") {
  return (transfers || []).filter((r) => r && !r.deletedAt && r.kind === "count" && r.line === line && r.date === date && (r.type || "naqd") === type)
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).pop() || null;
}
