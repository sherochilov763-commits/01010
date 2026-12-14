// cash-insights.js — 190: Naqd kalendarning aqlli belgilari (sof funksiyalar — test qilish oson).
//   ⚡ g'ayrioddiy kun  — kun chiqimi so'nggi 30 kunlik o'rtacha kunlik chiqimdan 2× ko'p (kamida 7 kunlik tarix)
//   🔁 takroriy farq     — sanashda farq 3 kun ketma-ket YOKI 7 kun ichida 2+ marta kamomad
//   📌 doimiy xarajat    — bir xil xarajat 3 oy ketma-ket, ±3 kun bir xil sanada, summa ±15% → taklif (o'zi yozilmaydi)
//   💰 va'da             — qisman to'lovdan keyin «qolgani qachon?»; to'lansa o'zi yopiladi
// Hech biri pulni o'zgartirmaydi — faqat ko'rsatadi.

const { payType } = require("./cash-calc");
const ANOMALY_X = 2;
const ANOMALY_WINDOW = 30;
const ANOMALY_MIN_DAYS = 7;

const addDays = (date, n) => { const x = new Date(`${date}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const ymOf = (d) => String(d).slice(0, 7);
const addMonth = (ym, n) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const daysIn = (ym) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const median = (a) => { const s = [...a].sort((x, y) => x - y); const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

// ⚡ outOf(date) → kun chiqimi. start — kassa hisobi boshlangan sana (undan oldingi kunlar hisobga olinmaydi).
function anomalyOf(date, outOf, start) {
  const out = outOf(date);
  if (!(out > 0)) return null;
  const prev = [];
  for (let i = 1; i <= ANOMALY_WINDOW; i++) {
    const d = addDays(date, -i);
    if (start && d < start) break;
    prev.push(outOf(d));
  }
  if (prev.length < ANOMALY_MIN_DAYS) return null;
  const avg = prev.reduce((a, b) => a + b, 0) / prev.length;
  if (!(avg > 0) || out < ANOMALY_X * avg) return null;
  return { ratio: Math.round((out / avg) * 10) / 10, avg: Math.round(avg), out };
}

// 🔁 counts: [{ date, diff }] (bir kassa). Natija: belgilanadigan kunlar va eng so'nggi faol ogohlantirish.
function diffAlerts(counts, today) {
  const byDate = new Map();
  for (const c of counts) if (c && c.date) byDate.set(c.date, c.diff || 0);
  const dates = [...byDate.keys()].sort();
  const marked = new Set();
  const alerts = [];
  // ketma-ket kalendar kunlarida farq (≥3)
  let run = [];
  const flush = () => {
    if (run.length >= 3) { run.forEach((d) => marked.add(d)); alerts.push({ kind: "streak", dates: [...run], total: run.reduce((a, d) => a + byDate.get(d), 0) }); }
    run = [];
  };
  for (const d of dates) {
    if (!byDate.get(d)) { flush(); continue; }
    if (run.length && addDays(run[run.length - 1], 1) !== d) flush();
    run.push(d);
  }
  flush();
  // 7 kun ichida 2+ kamomad
  const short = dates.filter((d) => byDate.get(d) < 0);
  for (let i = 0; i < short.length; i++) {
    const win = short.filter((d) => d >= short[i] && d <= addDays(short[i], 6));
    if (win.length >= 2) {
      win.forEach((d) => marked.add(d));
      const last = win[win.length - 1];
      if (!alerts.some((a) => a.kind === "week" && a.dates[a.dates.length - 1] === last)) alerts.push({ kind: "week", dates: win, total: win.reduce((a, d) => a + byDate.get(d), 0) });
    }
  }
  // faol — oxirgi kuni so'nggi 3 kun ichida bo'lsa; ketma-ketlik ustun
  const active = alerts.filter((a) => a.dates[a.dates.length - 1] >= addDays(today, -3))
    .sort((a, b) => b.dates[b.dates.length - 1].localeCompare(a.dates[a.dates.length - 1]) || (a.kind === "streak" ? -1 : 1))[0] || null;
  return { marked, alert: active ? { ...active, key: `${active.kind}:${active.dates[0]}:${active.dates[active.dates.length - 1]}` } : null };
}

// 📌 bir xil xarajatni tanish kaliti: turkum | bo'lim | izohning birinchi so'zi
const noteKey = (note) => String(note || "").toLowerCase().replace(/[‘’ʻʼ`´]/g, "'").split(/[^\p{L}']+/u).filter((w) => w.length >= 3)[0] || "";
const recKey = (t) => `${t.category || ""}|${t.subcategory || ""}|${noteKey(t.note)}`;
// lineOf — rasxod qaysi kassadan (cash-bot'dagi qoida: paidFrom → line → buyurtma → UVIX)
const isCashOut = (t, line, lineOf = (x) => x.line) => !!t && !t.deletedAt && t.type === "chiqim" && payType(t.paymentType) === "naqd" && (!line || lineOf(t) === line) && /^\d{4}-\d{2}-\d{2}$/.test(String(t.date || ""));

// Takrorlanuvchi xarajat takliflari (oxirgi 3 oy — joriy oy yoki o'tgan oy bilan tugaydi)
function findRecurring(txs, line, today, { items = [], declined = {} } = {}, lineOf) {
  const groups = new Map();
  for (const t of txs) {
    if (!isCashOut(t, line, lineOf) || !(t.amount > 0)) continue;
    const k = recKey(t);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  const have = new Set(items.filter((x) => !x.deletedAt).map((x) => `${x.line}|${x.key}`));
  const out = [];
  const cur = ymOf(today);
  for (const [key, list] of groups) {
    if (declined[`${line}|${key}`] || have.has(`${line}|${key}`)) continue;
    for (const end of [cur, addMonth(cur, -1)]) {
      const months = [addMonth(end, -2), addMonth(end, -1), end];
      const firsts = months.map((m) => list.filter((t) => ymOf(t.date) === m).sort((a, b) => a.date.localeCompare(b.date))[0]);
      if (firsts.some((f) => !f)) continue;
      const days = firsts.map((f) => Number(f.date.slice(8)));
      const amts = firsts.map((f) => f.amount);
      const md = median(amts);
      if (Math.max(...days) - Math.min(...days) > 6 || amts.some((a) => Math.abs(a - md) > md * 0.15)) continue;
      const last = firsts[2];
      out.push({ key, line, name: String(last.note || "").trim().slice(0, 40) || last.subcategory || last.category, category: last.category, subcategory: last.subcategory || last.category,
        note: String(last.note || "").trim().slice(0, 120), day: Math.round(median(days)), amount: Math.round(md / 1000) * 1000 || Math.round(md), months });
      break;
    }
  }
  return out.sort((a, b) => b.amount - a.amount);
}

// Doimiy xarajatning oydagi holati: to'langanmi, qaysi sanada kutiladi
function recurringStatus(item, txs, ym, today, lineOf) {
  const dueDay = Math.min(item.day, daysIn(ym));
  const due = `${ym}-${String(dueDay).padStart(2, "0")}`;
  const paid = txs.find((t) => isCashOut(t, item.line, lineOf) && ymOf(t.date) === ym && (t.recurringId === item.id || recKey(t) === item.key)) || null;
  // «Hali kerakmi?» — oldingi 2 oyda to'lanmagan (qo'shilganidan keyin)
  const created = ymOf(item.createdAt || today);
  const missed = [addMonth(ymOf(today), -1), addMonth(ymOf(today), -2)].filter((m) => m >= created && !txs.some((t) => isCashOut(t, item.line, lineOf) && ymOf(t.date) === m && (t.recurringId === item.id || recKey(t) === item.key)));
  return { due, paid: paid ? { date: paid.date, amount: paid.amount } : null, stale: missed.length >= 2 };
}

// 💰 va'da holati: to'lov qilinganmi (va'dadan keyingi to'lovlar summasi ≥ va'da), buyurtma qarzi
function promiseStatus(p, order, today) {
  if (p.dropped) return "dropped";
  if (!order || order.deletedAt) return "dropped";
  const due = Math.max(0, (order.agreementUzs || 0) - (order.payments || []).filter((x) => x && !x.deletedAt).reduce((a, x) => a + (x.amount || 0), 0));
  const base = new Set(p.baseIds || []);
  const after = (order.payments || []).filter((x) => x && !x.deletedAt && !base.has(x.id)).reduce((a, x) => a + (x.amount || 0), 0);
  if (due <= 0 || after >= p.amount) return "done";
  return p.date < today ? "late" : "open";
}

module.exports = { anomalyOf, diffAlerts, findRecurring, recurringStatus, promiseStatus, recKey, noteKey, addDays, ANOMALY_X };
