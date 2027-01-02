// card-expenses.js — «Karta rasxodlari» bo'limi (tasdiqlangan eskiz, 02.01.2027): Payme Excel ko'chirmasi va Pul bilan sverka.
//   GET  /api/card-exp/access → { allowed, mode, isOwner, owner }
//   GET  /api/card-exp        → { rows, pul, kinds, history, ... } (sverka — faqat rahbarga)
//   POST /api/card-exp/import { rows: [{ d, t, s, n, c, k, in, card }] }
//   PUT  /api/card-exp/kind   { id, k }            — to'lov turi
//   PUT  /api/card-exp/agree  { id, cardId|null }  — «bitta to'lov» deb bog'lash
//   POST /api/card-exp/add    { ids }              — karta xabari kelmagan to'lovni Pulga qo'shish
//   POST /api/card-exp/undo   { id }               — qo'shilganini qaytarish (hali hech narsaga bog'lanmagan bo'lsa)
//   PUT  /api/card-exp/access { mode: "me"|"admins"|"managers" } — faqat egasi
// Bu yerdagi to'lovlar o'zicha Pul, Rasxod va Hisobotga kirmaydi: Pulga faqat «add» yozadi, u ham rasxod yaratmaydi.
// Egasi — birinchi bo'lib Excel yuklagan rahbar; undan keyin (mode "me") boshqa hech kimga, rahbarga ham, ochilmaydi.
const crypto = require("crypto");
const { holders } = require("./card-link");
const KEY = "uvix:cardExp", CARD_KEY = "uvix:cardTx", HOLD_KEY = "uvix:incomeHold";
const KINDS = ["kraska", "material", "oylik", "taksi", "ai", "reklama", "dokon", "boshqa", "naqd", "konv"];
const MODES = ["me", "admins", "managers"];
const MAX_ROWS = 20000, MAX_IMPORT = 5000, MAX_CARD = 5000;
const NEAR = 30 * 60e3, DAY = 24 * 3600e3;
const PFX = "PAYME:";
const arr = (v) => (Array.isArray(v) ? v : []);
const clip = (v, n) => String(v ?? "").trim().slice(0, n);
const ms = (r) => Date.parse(`${r.d}T${r.t.length === 5 ? `${r.t}:00` : r.t}+05:00`);
const tashDay = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

// Brauzerdan kelgan qatorni tekshirish; noto'g'ri bo'lsa — null
function cleanRow(r) {
  if (!r || typeof r !== "object") return null;
  const d = String(r.d || ""), t = String(r.t || ""), s = Math.round(Number(r.s) * 100) / 100;
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(d) || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(t) || !(s > 0 && s < 1e12)) return null;
  const day = new Date(`${d}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== d) return null;
  return { d, t, s, n: clip(r.n, 160), c: clip(r.c, 200), k: clip(r.k, 60), card: /^\d{4}$/.test(String(r.card || "")) ? String(r.card) : "", ...(r.in ? { in: 1 } : {}) };
}
// Takror: bitta ko'chirmada aynan bir xil ikki to'lov bo'lishi mumkin — shuning uchun tartib raqami ham kiradi
function withIds(rows) {
  const seen = new Map();
  return rows.map((r) => {
    const base = [r.d, r.t, r.s, r.in ? 1 : 0, r.n, r.card].join("|"), n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    return { id: crypto.createHash("sha256").update(`${base}|${n}`).digest("hex").slice(0, 20), ...r };
  });
}

// Solishtirish. Har yozuv bir marta: avval qo'lda bog'langanlar, keyin summasi teng va vaqti yaqin (30 daqiqa) — «ok»;
// summasi teng, lekin vaqti 1 kungacha farqli yoki vaqti yaqin, summasi 3% gacha farqli — «diff» (egasi hal qiladi).
function match(rows, items, agreed = {}) {
  const out = new Map(), used = new Set(), byId = new Map(items.map((x) => [x.id, x]));
  const live = items.filter((x) => x && x.at && (!x.currency || x.currency === "UZS"));
  for (const r of rows) {
    const own = byId.get(PFX + r.id);
    if (own) { used.add(own.id); out.set(r.id, { st: own.tgId ? "ok" : "add", b: own }); continue; }
    const a = agreed[r.id] && byId.get(agreed[r.id]);
    if (a && !used.has(a.id)) { used.add(a.id); out.set(r.id, { st: "ok", b: a, by: "hand" }); }
  }
  const groups = new Map();
  for (const x of live) { const k = x.dir; if (!groups.has(k)) groups.set(k, []); groups.get(k).push({ x, at: Date.parse(x.at), amt: Number(x.amount) || 0 }); }
  for (const g of groups.values()) g.sort((p, q) => p.at - q.at);
  const from = (g, t) => { let lo = 0, hi = g.length; while (lo < hi) { const m = (lo + hi) >> 1; if (g[m].at < t) lo = m + 1; else hi = m; } return lo; };
  const pass = (win, ok, st) => {
    const c = [];
    for (const r of rows) {
      if (out.has(r.id)) continue;
      const g = groups.get(r.in ? "in" : "out") || [], at = ms(r);
      for (let i = from(g, at - win); i < g.length && g[i].at <= at + win; i++) {
        const y = g[i];
        if (used.has(y.x.id) || (r.card && y.x.card && r.card !== y.x.card) || !ok(r.s, y.amt)) continue;
        c.push([Math.abs(y.at - at), r, y.x]);
      }
    }
    c.sort((p, q) => p[0] - q[0]);
    for (const [, r, x] of c) if (!out.has(r.id) && !used.has(x.id)) { used.add(x.id); out.set(r.id, { st, b: x }); }
  };
  const same = (a, b) => Math.round(a) === Math.round(b);
  pass(NEAR, same, "ok");
  pass(DAY, same, "diff");
  pass(NEAR, (a, b) => Math.abs(a - b) <= a * 0.03, "diff");
  return { by: out, used };
}
// Pulda bor, Payme Excelida yo'q: faqat Excel qamragan kunlar va kartalar
const onlyPul = (items, used, ranges) => items.filter((x) => {
  if (!x?.at || used.has(x.id) || x.source === "payme-excel" || (x.currency && x.currency !== "UZS")) return false;
  const d = tashDay(x.at);
  return ranges.some((r) => d >= r.from && d <= r.to && (!x.card || !r.cards.length || r.cards.includes(x.card)));
});
function addRange(ranges, rows) {
  const ds = rows.map((r) => r.d).sort();
  let n = { from: ds[0], to: ds[ds.length - 1], cards: [...new Set(rows.map((r) => r.card).filter(Boolean))].sort() };
  const keep = [];
  for (const r of ranges) {
    if (r.cards.join() === n.cards.join() && r.from <= n.to && r.to >= n.from) n = { ...n, from: r.from < n.from ? r.from : n.from, to: r.to > n.to ? r.to : n.to };
    else keep.push(r);
  }
  return [...keep, n].slice(-100);
}

module.exports = function registerCardExpenses(app, { atomic, getStmt, upsertStmt, requireAuth }) {
  const read = (k, fb) => { try { const r = getStmt.get(k); return r ? JSON.parse(r.value) ?? fb : fb; } catch { return fb; } };
  const write = (k, v) => upsertStmt.run(k, JSON.stringify(v));
  const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
  const load = () => { const v = obj(read(KEY, {})); return { owner: v.owner || null, mode: MODES.includes(v.mode) ? v.mode : "me", rows: arr(v.rows), kinds: obj(v.kinds), agreed: obj(v.agreed), ranges: arr(v.ranges), last: v.last || null }; };
  const cards = () => { const v = obj(read(CARD_KEY, {})); return { ...v, items: arr(v.items) }; };
  const now = () => new Date().toISOString();

  function access(st, req) {
    const role = req.user?.role, isOwner = !!st.owner && st.owner.id === req.user?.id && role === "admin";
    const allowed = !req.viewAs && (role === "admin" ? !st.owner || isOwner || st.mode !== "me" : role === "manager" && !!st.owner && st.mode === "managers");
    return { allowed, isOwner, mode: st.mode, owner: allowed ? st.owner?.name || null : null, claimed: !!st.owner };
  }
  const gate = (needAdmin, fn) => (req, res) => {
    const st = load(), a = access(st, req);
    if (!a.allowed || (needAdmin && req.user.role !== "admin")) return res.status(403).json({ error: "forbidden", message: "Karta rasxodlari sizga ochilmagan" });
    return fn(req, res, st, a);
  };
  const bad = (res, message, code = 400, error = "bad_request") => res.status(code).json({ error, message });
  const slim = (x) => ({ id: x.id, at: x.at, s: Number(x.amount) || 0, n: x.merchant || x.kind || "", in: x.dir === "in" ? 1 : undefined, card: x.card || "", linked: linked(x) });
  const linked = (x) => !!(x.orderId || x.txId || arr(x.txIds).length || x.personal || arr(x.split).length);

  function view(st, req) {
    const a = access(st, req), admin = req.user.role === "admin";
    const base = { access: a, kinds: st.kinds, last: st.last, total: st.rows.length };
    if (!admin) return { ...base, sverka: false, rows: st.rows, pul: [], history: [] }; // karta xabarlari — faqat rahbarga
    const c = cards(), m = match(st.rows, c.items, st.agreed);
    return { ...base, sverka: true,
      rows: st.rows.map((r) => { const x = m.by.get(r.id); return { ...r, st: x?.st || "miss", ...(x ? { b: slim(x.b), ...(x.by ? { hand: 1 } : {}) } : {}) }; }),
      pul: onlyPul(c.items, m.used, st.ranges).map(slim),
      history: Object.values(obj(c.meta)).map((x) => x?.history).filter(Boolean) };
  }

  app.get("/api/card-exp/access", requireAuth, (req, res) => { const { claimed, ...a } = access(load(), req); res.json(a.allowed ? { ...a, claimed } : { allowed: false }); });
  app.put("/api/card-exp/access", requireAuth, atomic.route(gate(true, (req, res, st, a) => {
    if (!a.isOwner) return bad(res, "Buni faqat bo'lim egasi o'zgartiradi", 403, "forbidden");
    if (!MODES.includes(req.body?.mode)) return bad(res, "Tanlov noto'g'ri");
    st.mode = req.body.mode; write(KEY, st);
    res.json(access(st, req));
  })));
  app.get("/api/card-exp", requireAuth, gate(false, (req, res, st) => res.json(view(st, req))));

  app.post("/api/card-exp/import", requireAuth, atomic.route(gate(true, (req, res, st) => {
    const raw = arr(req.body?.rows);
    if (!raw.length || raw.length > MAX_IMPORT) return bad(res, raw.length ? "Fayl juda katta, oylarga bo'lib yuklang" : "Faylda to'lov topilmadi");
    const rows = raw.map(cleanRow);
    if (rows.some((r) => !r)) return bad(res, "Bitta qator o'qilmadi, hech narsa qo'shilmadi");
    const list = withIds(rows), have = new Set(st.rows.map((r) => r.id)), fresh = list.filter((r) => !have.has(r.id));
    if (st.rows.length + fresh.length > MAX_ROWS) return bad(res, "Joy qolmadi: juda ko'p to'lov saqlangan", 409, "full");
    if (!st.owner) { st.owner = { id: req.user.id, name: clip(req.user.name, 80) }; st.mode = "me"; }
    st.rows = [...st.rows, ...fresh].sort((p, q) => (q.d + q.t).localeCompare(p.d + p.t));
    st.ranges = addRange(st.ranges, list);
    st.last = { at: now(), fresh: fresh.length };
    write(KEY, st);
    const months = list.map((r) => r.d.slice(0, 7)).sort();
    res.json({ fresh: fresh.length, same: list.length - fresh.length, month: months[months.length - 1], ...view(st, req) });
  })));

  const rowOf = (st, id) => st.rows.find((r) => r.id === String(id || ""));
  app.put("/api/card-exp/kind", requireAuth, atomic.route(gate(true, (req, res, st) => {
    const r = rowOf(st, req.body?.id);
    if (!r || r.in || !KINDS.includes(req.body?.k)) return bad(res, "Tur saqlanmadi");
    st.kinds[r.id] = req.body.k; write(KEY, st);
    res.json({ ok: true });
  })));
  app.put("/api/card-exp/agree", requireAuth, atomic.route(gate(true, (req, res, st) => {
    const r = rowOf(st, req.body?.id);
    if (!r) return bad(res, "To'lov topilmadi", 404, "not_found");
    if (req.body.cardId == null) delete st.agreed[r.id];
    else {
      const x = match(st.rows, cards().items, st.agreed).by.get(r.id);
      if (x?.st !== "diff" || x.b.id !== req.body.cardId) return bad(res, "Yozuvlar o'zgargan. Sahifani yangilang", 409, "changed");
      st.agreed[r.id] = x.b.id;
    }
    write(KEY, st);
    res.json(view(st, req));
  })));

  app.post("/api/card-exp/add", requireAuth, atomic.route(gate(true, (req, res, st) => {
    const ids = [...new Set(arr(req.body?.ids).map(String))];
    if (!ids.length || ids.length > 1000) return bad(res, "To'lov tanlanmagan");
    const c = cards(), m = match(st.rows, c.items, st.agreed), add = [];
    for (const id of ids) {
      const r = rowOf(st, id), s = m.by.get(id)?.st || "miss";
      if (!r || !["miss", "diff"].includes(s)) return bad(res, "Yozuvlar o'zgargan. Sahifani yangilang", 409, "changed");
      const at = new Date(ms(r)).toISOString();
      add.push({ id: PFX + r.id, line: "PAYME", tgId: null, kind: "Payme Excel", dir: r.in ? "in" : "out", amount: r.s, currency: "UZS", card: r.card, merchant: clip(r.n || "Payme", 120), at, msgAt: at, balance: null,
        sig: PFX + r.id, receivedAt: now(), source: "payme-excel", ...(r.c ? { note: clip(r.c, 300) } : {}), addedBy: clip(req.user.name, 80) });
    }
    if (c.items.length + add.length > MAX_CARD) return bad(res, "Pulda karta yozuvlari uchun joy qolmadi", 409, "full");
    c.items = [...c.items, ...add].sort((p, q) => String(q.at).localeCompare(String(p.at)));
    write(CARD_KEY, c);
    res.json({ added: add.length, ...view(st, req) });
  })));
  app.post("/api/card-exp/undo", requireAuth, atomic.route(gate(true, (req, res, st) => {
    const c = cards(), id = PFX + String(req.body?.id || ""), x = c.items.find((y) => y.id === id);
    if (!x) return bad(res, "Yozuv topilmadi", 404, "not_found");
    if (x.tgId) return bad(res, "Bu to'lovning karta xabari kelgan, u Pulda qoladi", 409, "has_msg");
    if (linked(x) || holders(arr(read("uvix:orders", [])), id).length || obj(read(HOLD_KEY, {}))[`card:${id}`]) return bad(res, "Bu to'lov Pulda bog'langan yoki belgilangan. Avval o'sha yerda yeching", 409, "linked");
    c.items = c.items.filter((y) => y.id !== id);
    write(CARD_KEY, c);
    res.json(view(st, req));
  })));
};
Object.assign(module.exports, { match, onlyPul, withIds, cleanRow, addRange, KEY, PFX, NEAR, KINDS });
