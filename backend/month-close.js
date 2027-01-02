// month-close.js — Pul: oyni yopish (tasdiqlangan chizma, 02.01.2027).
// Oy o'z puli bilan yopiladi, keyingi oy noldan boshlanadi. Hech narsa o'zidan o'zi yopilmaydi: faqat rahbar bosganda.
// Yozuvlar (to'lov, rasxod, sanash, o'tkazma, hisob boshi) o'zgarmaydi — faqat uvix:transfers'ga «close» yozuvi qo'shiladi (hisob: cash-calc.js).
// Qoldiq: "stay" — o'sha oyda qoladi, "hand" — rahbariyatga topshirildi, "move" — rahbar yozgan summa keyingi oyga o'tadi.
// Qayta ochish — yozuvga deletedAt qo'yiladi, hisob aynan avvalgi holatiga qaytadi.
const { LINES, PAY_TYPES, computeKassa, activeCloses, closedTill, nextMonth1, prevDay, pulStart, payType } = require("./cash-calc");
const WALLETS = [...PAY_TYPES, "usd"];
const MODES = ["stay", "hand", "move"];
const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const monthName = (ym) => MONTHS[Number(String(ym).slice(5, 7)) - 1] || "";
const arr = (v) => (Array.isArray(v) ? v : []);
const bad = (message, status = 400, error = "bad_request") => Object.assign(new Error(message), { status, error });

// Xodim yopilgan oyga yoza olmaydi, faqat rahbar
const lockedFor = (transfers, user, date) => user?.role !== "admin" && !!date && String(date) < closedTill(transfers);
const lockText = (date) => `${monthName(date)} yopilgan. Bu oyga faqat rahbar yozadi`;

// Yopish paytidagi hisob boshi. Hisob boshi yopilayotgan oydan keyinga qo'yilgan bo'lsa (masalan 01.01 ga) — undan oldingi, almashtirilgani
function histOf(transfers, month, line) {
  const B = nextMonth1(month), S = pulStart(transfers);
  const pick = (rows) => { const open = {}; for (const r of rows) if (r.to?.line === line) open[payType(r.to.type)] = (open[payType(r.to.type)] || 0) + (Number(r.amount) || 0); return open; };
  const ops = arr(transfers).filter((r) => r && r.kind === "opening");
  if (!S || S < B) return { start: S, open: pick(ops.filter((r) => !r.deletedAt && r.date === S)) };
  const gone = ops.filter((r) => r.deletedAt && String(r.date || "") < B).sort((a, b) => String(a.deletedAt).localeCompare(String(b.deletedAt)));
  const last = gone[gone.length - 1];
  if (!last) return { start: "", open: {} };
  return { start: String(last.date), open: pick(gone.filter((r) => r.deletedAt === last.deletedAt && r.date === last.date)) };
}
const recsFor = (transfers, month, extra, rid) => LINES.map((line) => ({ id: rid(line), kind: "close", line, month, mode: "stay", carry: {}, hist: histOf(transfers, month, line), ...extra }));
function sumsOf(data, month, draft) {
  const k = computeKassa(data.orders, data.txs, [...data.transfers, ...draft], { to: prevDay(nextMonth1(month)) });
  return Object.fromEntries(LINES.map((l) => [l, Object.fromEntries(WALLETS.map((t) => [t, k[l][t].bal]))]));
}
function cleanCarry(mode, carry, sums, canCarry) {
  const out = Object.fromEntries(LINES.map((l) => [l, {}]));
  if (mode !== "move") return out;
  let n = 0;
  for (const l of LINES) for (const t of WALLETS) {
    const raw = Number(carry?.[l]?.[t]) || 0, v = t === "usd" ? Math.round(raw * 100) / 100 : Math.round(raw);
    if (!v) continue;
    if (v < 0 || v > Math.max(0, sums[l][t])) throw bad("O'tkaziladigan summa oy oxiridagi qoldiqdan ko'p");
    out[l][t] = v; n++;
  }
  if (!n) throw bad("Keyingi oyga qancha o'tishini yozing");
  if (!canCarry) throw bad("Keyingi oyning hisob boshi alohida sanab kiritilgan, unga pul o'tkazib bo'lmaydi");
  return out;
}

function registerMonthClose(app, { atomic = require("./atomic").plain, getStmt, upsertStmt, requireAuth, requireAdmin, today, now = () => new Date(), audit = () => {} }) {
  const list = (k) => { try { return arr(JSON.parse(getStmt.get(k)?.value || "[]")); } catch { return []; } };
  const write = (v) => upsertStmt.run("uvix:transfers", JSON.stringify(v));
  const data = () => ({ orders: list("uvix:orders"), txs: list("uvix:transactions"), transfers: list("uvix:transfers") });
  const rid = () => `cl${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const fmt = (n) => Math.round(n).toLocaleString("ru-RU").replace(/[\u00a0\u202f,]/g, " ");
  const total = (s) => LINES.reduce((a, l) => a + PAY_TYPES.reduce((x, t) => x + s[l][t], 0), 0);
  // Hisob boshi keyingi oyning 1-sanasidan keyin bo'lsa — pul o'tkazilmaydi (kassa o'sha kuni qaytadan sanalgan)
  const canCarry = (transfers, month) => !(pulStart(transfers) > nextMonth1(month));
  const check = (month, transfers) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ""))) throw bad("Oy noto'g'ri");
    if (month >= today().slice(0, 7)) throw bad("Oy hali tugamagan, uni keyingi oyda yopasiz");
    const last = activeCloses(transfers).pop();
    if (last && month <= last.month) throw bad(month === last.month ? `${monthName(month)} allaqachon yopilgan` : `${monthName(last.month)} yopilgan, undan oldingi oyni yopib bo'lmaydi`, 409, "closed");
  };
  const route = (fn) => (req, res) => {
    if (req.method !== "GET" && req.user?.ro) return res.status(403).json({ error: "readonly", message: "Ko'rish rejimida saqlab bo'lmaydi" });
    try { res.json(fn(req)); } catch (e) { if (!e.status) console.error("Oyni yopish:", e.message); res.status(e.status || 500).json({ error: e.error || "failed", message: e.status ? e.message : "Serverda xato. Hech narsa o'zgarmadi" }); }
  };
  // Oldindan ko'rish: hech narsa yozilmaydi
  app.get("/api/kassa/close", requireAuth, requireAdmin, route((req) => {
    const month = String(req.query.month || ""), d = data(), rows = activeCloses(d.transfers).filter((r) => r.month === month);
    if (rows.length) return { month, closed: true, sums: sumsOf(d, month, []), canCarry: canCarry(d.transfers, month), mode: rows[0].mode, carry: Object.fromEntries(rows.map((r) => [r.line, r.carry || {}])) };
    check(month, d.transfers);
    return { month, closed: false, sums: sumsOf(d, month, recsFor(d.transfers, month, {}, () => "draft")), canCarry: canCarry(d.transfers, month) };
  }));
  app.post("/api/kassa/close", requireAuth, requireAdmin, route((req) => atomic.run(() => {
    const b = req.body || {}, month = String(b.month || ""), mode = MODES.includes(b.mode) ? b.mode : "stay", d = data(), at = now().toISOString();
    check(month, d.transfers);
    const draft = recsFor(d.transfers, month, {}, rid), sums = sumsOf(d, month, draft);
    // U ko'rgan summa bilan yopiladi: shu orada yozuv qo'shilgan bo'lsa — qayta ko'rsin
    if (JSON.stringify(b.sums) !== JSON.stringify(sums)) throw bad("Shu orada summa o'zgardi. Oynani yopib, qaytadan oching", 409, "changed");
    const carry = cleanCarry(mode, b.carry, sums, canCarry(d.transfers, month));
    const recs = draft.map((r) => ({ ...r, date: prevDay(nextMonth1(month)), mode, carry: carry[r.line], sums: sums[r.line], createdBy: req.user.name, createdAt: at }));
    write([...recs, ...d.transfers]);
    audit(req.user.name, `Pul: ${monthName(month)} ${month.slice(0, 4)} yopildi — ${fmt(total(sums))} so'm${mode === "hand" ? ", rahbariyatga topshirildi" : mode === "move" ? `, keyingi oyga o'tdi ${fmt(total(Object.fromEntries(LINES.map((l) => [l, Object.fromEntries(PAY_TYPES.map((t) => [t, carry[l][t] || 0]))]))))}` : ""}`);
    return { ok: true, transfers: list("uvix:transfers") };
  })));
  // Yopilgandan keyin qoldiq belgisini o'zgartirish. Eski yozuv o'chiriladi, yangisi yoziladi (sanash farqi o'sha paytdagi holatga qarab hisoblanadi)
  app.post("/api/kassa/close/rest", requireAuth, requireAdmin, route((req) => atomic.run(() => {
    const b = req.body || {}, month = String(b.month || ""), d = data(), rows = activeCloses(d.transfers).filter((r) => r.month === month), at = now().toISOString();
    if (!rows.length || activeCloses(d.transfers).pop().month !== month) throw bad("Faqat oxirgi yopilgan oyning qoldig'i belgilanadi", 409, "closed");
    if (!MODES.includes(b.mode)) throw bad("Qoldiq nima bo'lishini tanlang");
    const carry = cleanCarry(b.mode, b.carry, sumsOf(d, month, []), canCarry(d.transfers, month));
    const ids = new Set(rows.map((r) => r.id));
    const fresh = rows.map((r) => ({ ...r, id: rid(), mode: b.mode, carry: carry[r.line], closedAt: r.closedAt || r.createdAt, closedBy: r.closedBy || r.createdBy, createdBy: req.user.name, createdAt: at }));
    write([...fresh, ...d.transfers.map((r) => (r && ids.has(r.id) ? { ...r, deletedAt: at, deletedBy: req.user.name } : r))]);
    audit(req.user.name, `Pul: ${monthName(month)} qoldig'i — ${{ stay: "oyda qoladi", hand: "rahbariyatga topshirildi", move: "keyingi oyga o'tkazildi" }[b.mode]}`);
    return { ok: true, transfers: list("uvix:transfers") };
  })));
  app.post("/api/kassa/close/reopen", requireAuth, requireAdmin, route((req) => atomic.run(() => {
    const month = String(req.body?.month || ""), d = data(), last = activeCloses(d.transfers).pop(), at = now().toISOString();
    if (!last || last.month !== month) throw bad("Faqat oxirgi yopilgan oy qayta ochiladi", 409, "closed");
    write(d.transfers.map((r) => (r && r.kind === "close" && !r.deletedAt && r.month === month ? { ...r, deletedAt: at, deletedBy: req.user.name } : r)));
    audit(req.user.name, `Pul: ${monthName(month)} qayta ochildi`);
    return { ok: true, transfers: list("uvix:transfers") };
  })));
}

// Xodimning rasxod ro'yxati: yopilgan oydagi yozuv qo'shilmaydi, o'zgarmaydi, o'chmaydi
function guardClosedTxs(next, old, transfers, user) {
  const till = closedTill(transfers);
  if (!till || user?.role === "admin" || !Array.isArray(next)) return next;
  const shut = (t) => !!t && !t.deletedAt && !!t.date && String(t.date) < till;
  const money = (t) => JSON.stringify([t.date, Number(t.amount) || 0, t.paymentType || "", t.line || "", t.paidFrom || "", t.relatedOrderId || "", !!t.deletedAt]);
  const was = new Map(arr(old).filter(Boolean).map((t) => [String(t.id), t])), seen = new Set(), out = [];
  for (const t of next) {
    if (!t || typeof t !== "object") { out.push(t); continue; }
    seen.add(String(t.id));
    const o = was.get(String(t.id));
    if (!o) { if (!shut(t)) out.push(t); continue; }
    out.push((shut(o) || shut(t)) && money(o) !== money(t) ? o : t);
  }
  for (const [id, o] of was) if (!seen.has(id) && shut(o)) out.push(o);
  return out;
}
// Xodim qo'shgan o'tkazma / kirim yopilgan oyga tushmaydi
function guardClosedTransfers(next, old, user) {
  const till = closedTill(old);
  if (!till || user?.role === "admin" || !Array.isArray(next)) return next;
  const was = new Map(arr(old).filter(Boolean).map((r) => [String(r.id), r]));
  return next.flatMap((r) => {
    const o = r && was.get(String(r.id)), shut = (x) => !!x && !!x.date && String(x.date) < till;
    if (!o) return shut(r) ? [] : [r];
    return [(shut(o) || shut(r)) && JSON.stringify(o) !== JSON.stringify(r) ? o : r];
  });
}

module.exports = { registerMonthClose, lockedFor, lockText, monthName, histOf, guardClosedTxs, guardClosedTransfers, WALLETS };
