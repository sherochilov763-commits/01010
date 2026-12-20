// daily-brief.js — «🗓 Kunlik hisobot»: har kuni ertalab (standart 09:00, Toshkent) «UVIX Ish» guruhining o'z mavzusiga bitta qisqa xabar:
//   kechagi kassa kirim-chiqimi, bugun topshiriladigan buyurtmalar, kim ishga keldi (shu vaqtdagi holat), kechikkan vazifalar.
// Mavjud mavzular (Pul, Buyurtmalar, Vazifalar, Davomat, Hisobotlar) o'zgarmaydi — bu alohida, kuniga bitta xabar.
// Yuborish oynasi: briefAt … briefAt + 3 soat va jim vaqtdan tashqarida; server kech yonsa (masalan kechqurun deploy) — o'sha kuni yuborilmaydi.
// Yuborilgan kun: uvix:tgBriefSent = { date, at }
const { computeKassa, prevDay, PAY_TYPES } = require("./cash-calc");

const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const DAY_NAMES = ["yakshanba", "dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba"];
const TYPE_L = { naqd: "naqd", karta: "karta", bank: "bank" };
const WINDOW_MIN = 180;
const RETRY_MS = 10 * 60 * 1000;

const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("ru-RU").replace(/[,\u00a0\u202f]/g, " ");
const io = (a, b, cur = "") => [a ? `+${cur}${fmt(a)}` : "", b ? `−${cur}${fmt(b)}` : ""].filter(Boolean).join(" / ");
const toMin = (hm) => { const [h, m] = String(hm || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const dayLabel = (date) => { const [, m, d] = date.split("-").map(Number); return `${d}-${MONTHS[m - 1]}, ${DAY_NAMES[new Date(`${date}T00:00:00Z`).getUTCDay()]}`; };
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || "");
const arr = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);
const more = (n, shown) => (n > shown ? `\n   … yana ${n - shown} ta` : "");

// ---- 1. Kechagi kassa: kirim / chiqim (o'tkazmalar hamyonlar orasida — sanalmaydi) ----
function cashLine(orders, txs, transfers, day) {
  // Boshlang'ich qoldiq kirim emas — o'sha kunning «opening» yozuvi chiqarib tashlanadi
  const tr = arr(transfers).filter((r) => !(r.kind === "opening" && r.date === day));
  const k = computeKassa(arr(orders), arr(txs), tr, { from: day, to: day });
  const by = {};
  let inS = 0, outS = 0, usdIn = 0, usdOut = 0;
  for (const l of Object.keys(k)) {
    for (const t of PAY_TYPES) { const x = k[l][t]; by[t] = by[t] || { in: 0, out: 0 }; by[t].in += x.in; by[t].out += x.out; inS += x.in; outS += x.out; }
    usdIn += k[l].usd.in; usdOut += k[l].usd.out;
  }
  if (!inS && !outS && !usdIn && !usdOut) return "💰 <b>Kecha kassa:</b> harakat yo'q";
  const parts = PAY_TYPES.filter((t) => by[t].in || by[t].out).map((t) => `${TYPE_L[t]} ${io(by[t].in, by[t].out)}`);
  if (usdIn || usdOut) parts.push(`naqd ${io(usdIn, usdOut, "$")}`);
  return `💰 <b>Kecha kassa:</b> ${io(inS, outS) || "0"}${parts.length > 1 || usdIn || usdOut ? `\n   ${parts.join(" · ")}` : ""}`;
}

// Buyurtma muddati: pechat / dizayn vazifasidagi muddat, bo'lmasa lid (mijozga va'da qilingan) muddati
function orderDue(o, leadOf) {
  const d = o.print?.deadline || o.design?.deadline || leadOf(o)?.deadline || "";
  return isDate(d) ? d : "";
}

// ---- 2. Bugun topshiriladigan buyurtmalar (+ bugungi yetkazish/montaj vazifalari soni) ----
function dueLines(orders, leads, jobs, today) {
  const leadById = new Map(arr(leads).map((l) => [l.id, l]));
  const leadByOrder = new Map();
  for (const l of arr(leads)) for (const id of [l.orderId, ...arr(l.orderIds)]) if (id && !leadByOrder.has(id)) leadByOrder.set(id, l);
  const leadOf = (o) => (o.leadId && leadById.get(o.leadId)) || leadByOrder.get(o.id) || null;
  const due = arr(orders).filter((o) => !o.deletedAt && o.prodStage !== "delivered" && orderDue(o, leadOf) === today);
  const out = [];
  if (!due.length) out.push("📦 <b>Bugun topshiriladi:</b> yo'q");
  else {
    out.push(`📦 <b>Bugun topshiriladi:</b> ${due.length} ta`);
    out.push(...due.slice(0, 5).map((o) => `   • ${esc(o.orderNumber || "")} · ${esc(o.customer || o.title || "")}${o.prodStage === "ready" ? " · tayyor ✓" : ""}`));
    if (due.length > 5) out[out.length - 1] += more(due.length, 5);
  }
  const trips = arr(jobs).filter((j) => (j.kind === "deliver" || j.kind === "install") && j.date === today && j.status !== "done" && j.status !== "cancelled").length;
  if (trips) out.push(`🚚 Bugun yetkazish / montaj: ${trips} ta`);
  return { lines: out, leadOf };
}

// ---- 3. Kim ishga keldi (xabar vaqtidagi holat) ----
function attendanceLine(att, hm) {
  const rows = arr(att?.rows).map((r) => ({ name: r.employee?.name || "", d: r.days?.[0] })).filter((r) => r.d && r.d.workday);
  if (!rows.length) return att && arr(att.rows).length ? "🕒 <b>Davomat:</b> bugun dam olish kuni" : null;
  const came = rows.filter((r) => r.d.in).sort((a, b) => String(a.d.in).localeCompare(String(b.d.in)));
  const notYet = rows.filter((r) => !r.d.in);
  const list = came.map((r) => `${esc(r.name)} ${r.d.in}${r.d.status === "late" ? " ⏰" : ""}`);
  return `🕒 <b>Ishga keldi</b> (${hm} holati): ${came.length}/${rows.length}${list.length ? ` — ${list.join(", ")}` : ""}${notYet.length ? `\n   hali yo'q: ${notYet.map((r) => esc(r.name)).join(", ")}` : ""}`;
}

// ---- 4. Kechikkan vazifalar: dizayn / pechat (muddati o'tgan, tugallanmagan) va O'lchov / Montaj / Yetkazish (sanasi o'tgan) ----
const KIND_L = { design: "Dizayn", print: "Pechat", measure: "O'lchov", install: "Montaj", deliver: "Yetkazish", other: "Vazifa" };
function overdueLines(orders, leads, jobs, today) {
  const items = [];
  const open = (t) => t && isDate(t.deadline) && t.deadline < today && (t.status === "new" || t.status === "in_progress");
  const orderIds = new Set();
  for (const o of arr(orders)) {
    if (o.deletedAt || o.prodStage === "delivered") continue;
    orderIds.add(o.id);
    for (const k of ["design", "print"]) if (open(o[k])) items.push({ due: o[k].deadline, text: `${KIND_L[k]} · ${o.orderNumber || ""} ${o.customer || ""}` });
  }
  for (const l of arr(leads)) {
    if (l.deletedAt || l.stage === "lost" || l.stage === "won") continue;
    for (const k of ["design", "print"]) if (open(l[k])) items.push({ due: l[k].deadline, text: `${KIND_L[k]} · ${l.customer || ""}` });
  }
  for (const j of arr(jobs)) {
    if (!isDate(j.date) || j.date >= today || (j.status !== "new" && j.status !== "doing")) continue;
    if (j.orderId && !orderIds.has(j.orderId) && arr(orders).some((o) => o.id === j.orderId)) continue; // buyurtma topshirilgan
    items.push({ due: j.date, text: `${KIND_L[j.kind] || "Vazifa"} · ${j.title || ""}` });
  }
  if (!items.length) return ["✅ <b>Kechikkan vazifa:</b> yo'q"];
  items.sort((a, b) => a.due.localeCompare(b.due));
  const out = [`⚠️ <b>Kechikkan vazifalar:</b> ${items.length} ta`, ...items.slice(0, 5).map((x) => `   • ${esc(x.text.trim())} · ${daysBetween(x.due, today)} kun`)];
  if (items.length > 5) out[out.length - 1] += more(items.length, 5);
  return out;
}

function buildBrief({ date, hm, orders, txs, transfers, leads, jobs, attendance }) {
  const due = dueLines(orders, leads, jobs, date);
  const lines = [
    `🗓 <b>Kunlik hisobot · ${dayLabel(date)}</b>`,
    cashLine(orders, txs, transfers, prevDay(date)),
    ...due.lines,
    attendanceLine(attendance, hm),
    ...overdueLines(orders, leads, jobs, date),
  ].filter(Boolean);
  return `${lines.join("\n")}\n#kunlik`;
}

// Yuborish vaqti keldimi: briefAt … briefAt + 3 soat, jim vaqtdan tashqarida
function isDue(hm, at, quiet) {
  const m = toMin(hm), a = toMin(at);
  return m >= a && m < a + WINDOW_MIN && !quiet;
}

function createDailyBrief({ getStmt, upsertStmt, tgGroup, attendanceReport, nowTashkent, nowMs = () => Date.now() }) {
  const read = (k, fb) => { try { const r = getStmt.get(k); return r ? JSON.parse(r.value) ?? fb : fb; } catch { return fb; } };
  let lastTry = 0;
  function text(t = nowTashkent()) {
    let attendance = null;
    try { attendance = attendanceReport ? attendanceReport(t.date) : null; } catch (e) { console.error("Kunlik hisobot (davomat):", e.message); }
    return buildBrief({ date: t.date, hm: t.hm, orders: read("uvix:orders", []), txs: read("uvix:transactions", []), transfers: read("uvix:transfers", []), leads: read("uvix:leads", []), jobs: read("uvix:jobs", []), attendance });
  }
  async function send(t = nowTashkent()) {
    const ok = await tgGroup.sendBrief(text(t));
    if (ok) upsertStmt.run("uvix:tgBriefSent", JSON.stringify({ date: t.date, at: new Date(nowMs()).toISOString() }));
    return ok;
  }
  async function tick() {
    const b = tgGroup.briefCfg();
    if (!b.ready || !b.on) return false;
    const t = nowTashkent();
    if (!isDue(t.hm, b.at, b.quiet(t.hm)) || read("uvix:tgBriefSent", {})?.date === t.date) return false;
    if (nowMs() - lastTry < RETRY_MS) return false;
    lastTry = nowMs();
    return send(t);
  }
  return { tick, text, send };
}

module.exports = { createDailyBrief, buildBrief, cashLine, attendanceLine, overdueLines, dueLines, isDue };
