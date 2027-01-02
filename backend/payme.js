// payme.js — «Karta rasxodlari» (Payme Excel): alohida bo'lim (tasdiqlangan chizma, 02.01.2027).
//   GET  /api/payme/access    → { see } — menyuda ko'rinadimi
//   GET  /api/payme           → { cards, rows: [{…, st, pul}], only, who, edit, last } — har karta alohida, sverka shu yerda hisoblanadi
//   POST /api/payme/import    { card, rows, skipped } — takror to'lov ikki marta yozilmaydi;  POST /api/payme/import/undo — oxirgi yuklashni qaytarish
//   PUT  /api/payme/kind      { ids, kind, note?, who? } — who: pul oluvchi nomi, uning keyingi to'lovlari ham shu turda (o'zi aniqlanmaganlari);  PUT /api/payme/agree { id, on };  PUT /api/payme/who { who }
//   POST /api/payme/to-pul    { ids };  POST /api/payme/from-pul { id }
// Excel to'lovlari Pul, Rasxod va Hisobotga O'ZICHA qo'shilmaydi: Pulga faqat rahbar «Pulga qo'shish»ni bossa o'tadi (source: "payme").
//   POST /api/payme/to-expense { items: [{ id, category, subcategory, free }], line } — mos kelgan chiqimlar Pulga RASXOD bo'lib yoziladi (02.01.2027)
//   POST /api/payme/from-expense { ids } — qaytarish;  PUT /api/payme/link-expense { id, txId|null } — Pulda oldin yozilgan rasxod bilan bog'lash
//   PUT  /api/payme/cat       { kind | id, category, subcategory } — turga yoki bitta to'lovga kategoriya
// Har to'lov bir marta: karta yozuvi allaqachon rasxodga bog'langan bo'lsa yoki shu to'lovdan yozilgan rasxod bor bo'lsa — o'tkazilmaydi.
// Kalit «uvix:card…» bilan boshlanadi — KV orqali o'qib ham, yozib ham bo'lmaydi.
const crypto = require("crypto");
const KEY = "uvix:cardPayme", TX_KEY = "uvix:transactions", CARD_KEY = "uvix:cardTx", MAX_ROWS = 20000, MAX_TX = 5000;
const OWN = ["8313", "6305"]; // doim ko'rinadigan kartalar; boshqasi — Exceli yuklangan bo'lsa
const KINDS = ["kraska", "material", "oylik", "taksi", "ai", "reklama", "dokon", "boshqa", "naqd", "konv", "rahbar", "yon", "qarz", "bank"];
const NEEDS = ["rahbar", "yon", "qarz"]; // kim va nima uchunligi yozilmasa saqlanmaydi; odamga eslab ham qolinmaydi — har safar sababi boshqa
const APART = ["naqd", "konv", "yon", "qarz"]; // sarfga kirmaydi (frontend isApart bilan bir xil)
const NEAR = 15, DAY = 1440; // daqiqa
const clip = (v, n) => String(v ?? "").trim().slice(0, n);
const tash = (iso) => new Date(new Date(iso).getTime() + 5 * 3600e3).toISOString(); // Toshkent vaqti
const rowMin = (r) => Date.parse(`${r.d}T${r.t}:00Z`) / 6e4;
const txMin = (t) => Date.parse(tash(t.at)) / 6e4;
const txId = (id) => `payme:${id}`;

// Har yozuv bir marta: avval Exceldan qo'shilgani, keyin summa teng va vaqti eng yaqini, oxirida vaqti yaqin, summasi sal boshqa.
// Faqat Excel qamragan kunlar solishtiriladi — aks holda keyingi kunlar yolg'on farq beradi.
// spans: yuklangan fayllar qamragan oraliqlar [[dan, gacha]]; berilmasa — to'lovlarning birinchi va oxirgi kuni
function compare(rows, txs, agreed = {}, spans = null) {
  const st = new Map(), P = new Set(rows), days = rows.map((r) => r.d).sort();
  const sp = spans?.length ? spans : days.length ? [[days[0], days.at(-1)]] : [];
  const Q = new Set(txs.filter((t) => { const d = tash(t.at).slice(0, 10); return sp.some(([a, b]) => d >= a && d <= b); }));
  const byId = new Map(txs.map((t) => [t.id, t]));
  const set = (r, t, k) => { P.delete(r); Q.delete(t); st.set(r.id, { st: k, t }); };
  for (const r of rows) { const t = byId.get(txId(r.id)); if (t) set(r, t, "add"); }
  for (const r of rows) { const t = P.has(r) && byId.get(agreed[r.id]); if (t && Q.has(t)) set(r, t, "ok"); }
  const pass = (ok, k) => {
    const c = [], by = new Map();
    for (const t of Q) { const key = k === "ok" ? `${t.dir}|${Math.round(t.amount)}` : t.dir; if (!by.has(key)) by.set(key, []); by.get(key).push(t); }
    for (const r of P) for (const t of by.get(k === "ok" ? `${r.in ? "in" : "out"}|${Math.round(r.s)}` : r.in ? "in" : "out") || []) { const g = Math.abs(rowMin(r) - txMin(t)); if (ok(r, t, g)) c.push([g, r, t]); }
    c.sort((a, b) => a[0] - b[0]);
    for (const [, r, t] of c) if (P.has(r) && Q.has(t)) set(r, t, k);
  };
  pass((r, t, g) => g <= DAY, "ok");
  pass((r, t, g) => g <= NEAR && Math.abs(r.s - t.amount) <= r.s * 0.03, "diff");
  for (const r of P) st.set(r.id, { st: "miss", t: null });
  return { st, only: [...Q] };
}

// Qo'lda yozilgan o'xshash rasxod: summa teng, sana ±1 kun, hech bir karta yozuviga bog'lanmagan. Bitta rasxod — bitta to'lovga.
function similar(list, txs, items) {
  const used = new Set(items.flatMap((t) => [t.txId, ...(t.txIds || [])]).filter(Boolean)), by = new Map(), c = [], out = new Map(), took = new Set();
  for (const t of txs) if (t && !t.deletedAt && (t.type || "chiqim") === "chiqim" && !t.paymeId && !used.has(t.id)) { const k = Math.round(Number(t.amount) || 0); if (!by.has(k)) by.set(k, []); by.get(k).push(t); }
  for (const t of list) for (const x of by.get(Math.round(t.amount)) || []) { const g = Math.abs(Date.parse(`${x.date}T00:00:00Z`) - Date.parse(`${tash(t.at).slice(0, 10)}T00:00:00Z`)) / 864e5; if (g <= 1) c.push([g + (x.paymentType === "karta" ? 0 : 0.5), t, x]); }
  c.sort((a, b) => a[0] - b[0]);
  for (const [, t, x] of c) if (!out.has(t.id) && !took.has(x.id)) { out.set(t.id, x); took.add(x.id); }
  return out;
}
const next = (d) => new Date(Date.parse(`${d}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
// Yuklangan oraliqlar birlashtiriladi; orasi ochiq qolsa — o'sha kunlar yuklanmagan
function spansOf(loads, no) {
  const out = [];
  for (const [a, b] of loads.flatMap((l) => (l.spans?.[no] ? [l.spans[no]] : [])).sort((x, y) => x[0].localeCompare(y[0]))) { const z = out.at(-1); if (z && a <= next(z[1])) { if (b > z[1]) z[1] = b; } else out.push([a, b]); }
  return out;
}

function registerPayme(app, { atomic, getStmt, upsertStmt, requireAuth, requireAdmin, readEmployees }) {
  const json = (k, fb) => { try { return JSON.parse(getStmt.get(k)?.value || "null") ?? fb; } catch { return fb; } };
  const read = () => { const v = json(KEY, {}) || {}; return { rows: Array.isArray(v.rows) ? v.rows : [], skipped: Array.isArray(v.skipped) ? v.skipped : [], kinds: v.kinds || {}, agreed: v.agreed || {}, map: v.map || {}, cats: v.cats || {}, rules: v.rules || {}, notes: v.notes || {}, who: v.who || "me", owner: v.owner || null, loads: Array.isArray(v.loads) ? v.loads : [] }; };
  const write = (s) => upsertStmt.run(KEY, JSON.stringify(s));
  const card = () => { const v = json(CARD_KEY, {}) || {}; return { ...v, items: Array.isArray(v.items) ? v.items : [], cards: v.cards || {} }; };
  const sees = (u, s = read()) => {
    if (u?.role === "manager") return s.who === "managers";
    if (u?.role !== "admin") return false;
    return s.who !== "me" || !s.owner || s.owner === u.id || !readEmployees().some((e) => e.id === s.owner && e.role === "admin"); // egasi ishdan ketgan bo'lsa — yopilib qolmasin
  };
  const view = (req, res, next) => (sees(req.user) ? next() : res.status(403).json({ error: "forbidden", message: "Bu bo'lim siz uchun yopiq" }));
  const edit = [requireAuth, requireAdmin, view];
  const known = (c) => [...new Set([...OWN, ...c.items.map((t) => t.card).filter(Boolean), ...Object.keys(c.cards)])];
  const lite = (t) => ({ id: t.id, d: tash(t.at).slice(0, 10), t: tash(t.at).slice(11, 16), s: t.amount, in: t.dir === "in" ? 1 : 0, n: t.merchant || t.kind || "", msg: !!t.tgId });
  const txList = () => { const v = json(TX_KEY, []); return Array.isArray(v) ? v : []; };
  const inCard = (c, no) => c.items.filter((t) => t.card === no && (!t.currency || t.currency === "UZS") && t.at);
  // Karta chiqimining Puldagi holati: sent — shu bo'limdan yozilgan, link — shu yerda bog'langan, had — oldin yozilgan, busy — shaxsiy yoki buyurtmaga, free — bo'sh
  function expState(t, r, live, own) {
    const ids = [t.txId, ...(t.txIds || [])].filter(Boolean), x = ids.map((i) => live.get(i)).find(Boolean) || own.get(r.id) || null;
    const as = x ? { id: x.id, cat: x.category || "", sub: x.subcategory || "", note: x.note || "", d: x.date } : null;
    if (t.personal) return { k: "busy", why: "personal" };
    if (t.orderId) return { k: "busy", why: "order" };
    if (x?.paymeId) return { k: "sent", tx: as };
    if (ids.length && !x) return { k: "busy", why: "deleted" }; // rasxodi Pulda o'chirilgan — o'zicha qayta yozilmaydi
    if (ids.length) return { k: t.paymeLink ? "link" : "had", tx: as };
    return as ? { k: "sent", tx: as } : { k: "free" };
  }
  function full(s, c, req) {
    const admin = req.user.role === "admin", txs = admin ? txList() : [], live = new Map(txs.filter((t) => t && !t.deletedAt).map((t) => [t.id, t])), own = new Map([...live.values()].filter((t) => t.paymeId).map((t) => [t.paymeId, t])), open = [];
    const out = [], only = [], shown = [...new Set([...OWN, ...s.rows.map((r) => r.card)])];
    const cards = shown.map((no) => {
      const rows = s.rows.filter((r) => r.card === no), list = inCard(c, no);
      const spans = spansOf(s.loads, no), r = compare(rows, list, s.agreed, spans); let miss = 0;
      for (const x of rows) { const q = r.st.get(x.id); if (q.st === "miss") miss++; const e = admin && q.t && !x.in ? expState(q.t, x, live, own) : null; if (e?.k === "free" && q.st !== "diff") open.push(q.t); out.push({ ...x, kind: s.kinds[x.id] || null, note: s.notes[x.id] || "", st: q.st, pul: q.t ? lite(q.t) : null, ...(e ? { exp: e } : {}), ...(s.cats[x.id] ? { cat: s.cats[x.id] } : {}) }); }
      for (const t of r.only) only.push({ ...lite(t), card: no });
      return { card: no, name: c.cards[no]?.name || "", n: rows.length, miss, spans };
    });
    const sim = similar(open, [...live.values()], c.items);
    for (const x of out) { const t = x.exp?.k === "free" && sim.get(x.pul.id); if (t) x.exp.sim = { id: t.id, cat: t.category || "", sub: t.subcategory || "", note: t.note || "", d: t.date, pay: t.paymentType || "naqd" }; }
    return { cards, known: known(c), map: s.map, rows: out, only, skipped: s.skipped, rules: s.rules, who: s.who, edit: req.user.role === "admin", last: s.loads.length ? { at: s.loads.at(-1).at, n: s.loads.at(-1).n } : null };
  }
  const send = (req, res, extra) => res.json({ ...full(read(), card(), req), ...extra });
  const bad = (res, message, code = 400) => res.status(code).json({ error: "bad_request", message });

  app.get("/api/payme/access", requireAuth, (req, res) => res.json({ see: sees(req.user) }));
  app.get("/api/payme", requireAuth, view, (req, res) => send(req, res));

  app.post("/api/payme/import", ...edit, atomic.route((req, res) => {
    const b = req.body || {}, s = read(), c = card(), ok = new Set(known(c)), main = String(b.card || "");
    if (!ok.has(main)) return bad(res, "Fayl qaysi kartaniki ekanini tanlang");
    const list = Array.isArray(b.rows) ? b.rows : [];
    if (!list.length || list.length > 5000) return bad(res, list.length ? "Fayl juda katta: 5000 tagacha to'lov" : "Faylda to'lov topilmadi");
    const have = new Set(s.rows.map((r) => r.id)), batch = `${Date.now().toString(36)}${s.loads.length}`, spans = {}; let fresh = 0;
    for (const r of list) {
      const amount = Number(r?.s);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(r?.d) || !/^\d{2}:\d{2}$/.test(r?.t) || !Number.isFinite(rowMin(r)) || !(amount >= 0) || !/^[\w-]{4,40}$/.test(String(r?.id || ""))) return bad(res, "Faylda o'qilmagan qator bor, hech narsa qo'shilmadi");
      const no = ok.has(String(r.card || "")) ? String(r.card) : main, id = `${no}-${r.id}`;
      const z = (spans[no] ||= [r.d, r.d]); if (r.d < z[0]) z[0] = r.d; if (r.d > z[1]) z[1] = r.d;
      if (have.has(id)) continue;
      have.add(id); fresh++;
      s.rows.push({ id, card: no, d: r.d, t: r.t, s: Math.round(amount * 100) / 100, n: clip(r.n, 120), c: clip(r.c, 200), k: clip(r.k, 60), ...(r.in ? { in: 1 } : {}), b: batch });
    }
    if (s.rows.length > MAX_ROWS) return bad(res, "Joy to'ldi: 20 000 tadan ko'p to'lov saqlanmaydi");
    for (const x of Array.isArray(b.skipped) ? b.skipped.slice(0, 200) : []) { const y = { card: main, m: clip(x?.m, 7), n: clip(x?.n, 120), s: Number(x?.s) || 0 }; if (!s.skipped.some((z) => z.card === y.card && z.m === y.m && z.n === y.n && z.s === y.s)) s.skipped.push(y); }
    if (fresh) s.loads.push({ b: batch, at: new Date().toISOString(), n: fresh, spans });
    s.owner ||= req.user.id;
    write(s); send(req, res, { fresh, same: list.length - fresh });
  }));
  app.post("/api/payme/import/undo", ...edit, atomic.route((req, res) => {
    const s = read(), c = card(), l = s.loads.at(-1); if (!l) return bad(res, "Qaytaradigan yuklash yo'q");
    const gone = s.rows.filter((r) => r.b === l.b), ids = new Set(c.items.map((t) => t.id));
    if (gone.some((r) => ids.has(txId(r.id)))) return bad(res, "Bu fayldan Pulga qo'shilgan to'lov bor. Avval ularni Puldan qaytaring", 409);
    s.rows = s.rows.filter((r) => r.b !== l.b); for (const r of gone) { delete s.kinds[r.id]; delete s.agreed[r.id]; delete s.cats[r.id]; delete s.notes[r.id]; }
    s.loads.pop(); write(s); send(req, res, { removed: gone.length });
  }));
  app.put("/api/payme/kind", ...edit, atomic.route((req, res) => {
    const s = read(), { kind, who } = req.body || {}, ids = new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).slice(0, 2000).map(String)), rows = s.rows.filter((r) => ids.has(r.id) && !r.in);
    if (!KINDS.includes(kind) || !rows.length || rows.length !== ids.size || (who != null && !rows.every((r) => r.n === who))) return bad(res, "To'lov yoki tur topilmadi");
    const note = clip(req.body?.note, 200);
    if (NEEDS.includes(kind) && (!note || who)) return bad(res, note ? "Bu tur odamga eslab qolinmaydi" : "Avval izoh yozing: kim va nima uchun");
    for (const r of rows) { s.kinds[r.id] = kind; if (note) s.notes[r.id] = note; else delete s.notes[r.id]; }
    if (who) { const m = new Map(Object.entries(s.rules)); m.delete(who); if (kind !== "boshqa") m.set(who, kind); s.rules = Object.fromEntries(m); }
    write(s); send(req, res, { marked: rows.length });
  }));
  app.put("/api/payme/agree", ...edit, atomic.route((req, res) => {
    const s = read(), { id, on } = req.body || {}, r = s.rows.find((x) => x.id === id); if (!r) return bad(res, "To'lov topilmadi", 404);
    if (on === false) delete s.agreed[id];
    else { const q = compare(s.rows.filter((x) => x.card === r.card), card().items.filter((t) => t.card === r.card && t.at && (!t.currency || t.currency === "UZS")), s.agreed, spansOf(s.loads, r.card)).st.get(id); if (q?.st !== "diff") return bad(res, "Bu to'lov allaqachon o'zgargan, sahifani yangilang", 409); s.agreed[id] = q.t.id; }
    write(s); send(req, res);
  }));
  app.put("/api/payme/who", ...edit, atomic.route((req, res) => {
    const s = read(), who = req.body?.who; if (!["me", "admins", "managers"].includes(who)) return bad(res, "Noto'g'ri tanlov");
    s.who = who; if (who === "me") s.owner = req.user.id; write(s); res.json({ who });
  }));

  app.post("/api/payme/to-pul", ...edit, atomic.route((req, res) => {
    const s = read(), c = card(), want = new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).slice(0, 2000).map(String)), now = new Date().toISOString(); let added = 0;
    for (const no of new Set(s.rows.filter((r) => want.has(r.id)).map((r) => r.card))) {
      const rows = s.rows.filter((r) => r.card === no), { st } = compare(rows, c.items.filter((t) => t.card === no && t.at && (!t.currency || t.currency === "UZS")), s.agreed, spansOf(s.loads, no));
      for (const r of rows) if (want.has(r.id) && st.get(r.id).st === "miss") { // shu orada xabari kelgan bo'lsa — qo'shilmaydi
        c.items.push({ id: txId(r.id), line: "PAYME", tgId: null, kind: "Payme Excel", dir: r.in ? "in" : "out", amount: r.s, currency: "UZS", card: no, merchant: [r.n, r.c].filter(Boolean).join(" · ").slice(0, 120), at: new Date(`${r.d}T${r.t}:00+05:00`).toISOString(), balance: null, sig: `payme|${r.id}`, source: "payme", receivedAt: now, addedBy: clip(req.user.name, 80) });
        added++;
      }
    }
    if (!added) return bad(res, "Qo'shadigan to'lov yo'q: hammasi Pulda bor", 409);
    if (c.items.length > MAX_TX) return bad(res, "Pul bo'limida karta yozuvlari uchun joy to'ldi", 409);
    c.items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    upsertStmt.run(CARD_KEY, JSON.stringify(c)); send(req, res, { added });
  }));
  app.post("/api/payme/from-pul", ...edit, atomic.route((req, res) => {
    const c = card(), id = txId(String(req.body?.id || "")), t = c.items.find((x) => x.id === id);
    if (!t) return bad(res, "Pulda bunday yozuv yo'q", 404);
    if (t.txId || t.orderId || t.personal || t.tgId || t.split || (json("uvix:incomeHold", {}) || {})[`card:${id}`]) return bad(res, "Bu yozuv Pulda ishlatilgan. Avval Pul bo'limida bog'lanishini yeching", 409);
    c.items = c.items.filter((x) => x !== t); upsertStmt.run(CARD_KEY, JSON.stringify(c)); send(req, res);
  }));

  // ---- Mos kelgan chiqimlarni Pulga rasxod qilib yozish ----
  const catOk = (b) => ({ category: clip(b?.category, 60), subcategory: clip(b?.subcategory, 60) });
  app.put("/api/payme/cat", ...edit, atomic.route((req, res) => {
    const s = read(), { kind, id } = req.body || {}, v = catOk(req.body);
    if (kind != null ? !KINDS.includes(kind) : !s.rows.some((r) => r.id === id && !r.in)) return bad(res, "Tur yoki to'lov topilmadi");
    const at = kind != null ? s.map : s.cats, k = kind != null ? kind : id;
    if (v.category || kind != null) at[k] = v; else delete at[k]; // turda bo'sh kategoriya — «har birini o'zim tanlayman»
    write(s); res.json({ ok: true, map: s.map });
  }));
  app.post("/api/payme/to-expense", ...edit, atomic.route((req, res) => {
    const b = req.body || {}, s = read(), c = card(), txs = txList(), live = new Map(txs.filter((t) => t && !t.deletedAt).map((t) => [t.id, t])), own = new Map([...live.values()].filter((t) => t.paymeId).map((t) => [t.paymeId, t]));
    const want = new Map((Array.isArray(b.items) ? b.items.slice(0, 2000) : []).map((x) => [String(x?.id || ""), x])), line = ["common", "UVIXPRINT", "UVONYX"].includes(b.line) ? b.line : "common";
    const at = new Date().toISOString(), who = clip(req.user.name, 80), made = [], go = [];
    for (const no of new Set(s.rows.filter((r) => want.has(r.id)).map((r) => r.card))) {
      const rows = s.rows.filter((r) => r.card === no), { st } = compare(rows, inCard(c, no), s.agreed, spansOf(s.loads, no));
      for (const r of rows) {
        const w = want.get(r.id), q = st.get(r.id); if (!w || r.in || !q.t || q.st === "diff" || expState(q.t, r, live, own).k !== "free") continue;
        const k = String(r.k || "").toLowerCase(), kind = s.kinds[r.id]; if (kind ? APART.includes(kind) : k === "наличные" || k === "конвертация" || /\bqarz/i.test(r.c || "")) continue; // naqdga olingan, qarz va boshqa yo'nalish puli rasxod emas
        const v = catOk(w); if (v.category) go.push({ r, t: q.t, w, v });
      }
    }
    const sim = similar(go.map((x) => x.t), [...live.values()], c.items);
    for (const { r, t, w, v } of go) {
      if (sim.has(t.id) && w.free !== true) continue; // Pulda o'xshashi bor — «boshqa rasxod» demaguncha yozilmaydi
      const tx = { id: crypto.randomUUID(), createdBy: who, createdAt: at, type: "chiqim", date: tash(t.at).slice(0, 10), paymentType: "karta", paidFrom: "UVIXPRINT", source: "payme", paymeId: r.id, ...v, line, amount: Math.round(t.amount),
        note: `${[s.notes[r.id] || r.c, r.n || t.merchant].filter(Boolean).join(" · ") || "Karta"}${t.card ? ` · karta ••${t.card}` : ""}` };
      Object.assign(t, { txId: tx.id, txIds: [tx.id], label: [v.category, v.subcategory].filter(Boolean).join(" / "), updatedAt: at, updatedBy: who }); made.push(tx);
    }
    if (!made.length) return bad(res, "O'tkazadigan to'lov yo'q: hammasi Pulda yozilgan yoki holati o'zgargan", 409);
    // Ommaviy ko'chirish (o'tgan to'lovlar, rahbarning o'zi bosadi) — har biriga alohida «Yangi rasxod» xabari yuborilmaydi
    upsertStmt.run(TX_KEY, JSON.stringify([...made.sort((a, b) => b.date.localeCompare(a.date)), ...txs])); upsertStmt.run(CARD_KEY, JSON.stringify(c));
    send(req, res, { added: made.length, sum: made.reduce((a, t) => a + t.amount, 0), ids: made.map((t) => t.paymeId), left: want.size - made.length });
  }));
  app.post("/api/payme/from-expense", ...edit, atomic.route((req, res) => {
    const ids = new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).slice(0, 2000).map(String)), c = card(), txs = txList(), at = new Date().toISOString(), who = clip(req.user.name, 80); let n = 0, kept = 0;
    for (const x of txs) if (x && !x.deletedAt && ids.has(x.paymeId)) {
      if (x.relatedOrderId || x.splitGroup) { kept++; continue; } // keyin buyurtmaga bog'langan — Pulning o'zida yechiladi
      x.deletedAt = at; x.deletedBy = who; n++;
      for (const t of c.items) if (t.txId === x.id || t.txIds?.includes(x.id)) Object.assign(t, { txId: null, txIds: null, label: null, updatedAt: at, updatedBy: who });
    }
    if (!n) return bad(res, kept ? "Bu rasxod buyurtmaga bog'langan. Avval Pul bo'limida bog'lanishini yeching" : "Qaytaradigan rasxod yo'q", 409);
    upsertStmt.run(TX_KEY, JSON.stringify(txs)); upsertStmt.run(CARD_KEY, JSON.stringify(c)); send(req, res, { removed: n, kept });
  }));
  app.put("/api/payme/link-expense", ...edit, atomic.route((req, res) => {
    const s = read(), c = card(), r = s.rows.find((x) => x.id === req.body?.id), txs = txList(); if (!r || r.in) return bad(res, "To'lov topilmadi", 404);
    const t = compare(s.rows.filter((x) => x.card === r.card), inCard(c, r.card), s.agreed, spansOf(s.loads, r.card)).st.get(r.id)?.t; if (!t) return bad(res, "Bu to'lov Pulda yo'q", 409);
    const mark = { updatedAt: new Date().toISOString(), updatedBy: clip(req.user.name, 80) };
    if (!req.body.txId) { const dead = [t.txId, ...(t.txIds || [])].filter(Boolean); if (!t.paymeLink && !(dead.length && !txs.some((y) => y && !y.deletedAt && dead.includes(y.id)))) return bad(res, "Bu bog'lanish Pul bo'limida yechiladi", 409); Object.assign(t, { txId: null, txIds: null, label: null, paymeLink: null }, mark); }
    else {
      const x = txs.find((y) => y && y.id === req.body.txId && !y.deletedAt);
      if (!x || t.txId || t.orderId || t.personal || !similar([t], [x], c.items).size) return bad(res, "Bu rasxod endi mos emas, sahifani yangilang", 409);
      Object.assign(t, { txId: x.id, txIds: [x.id], label: [x.category, x.subcategory].filter(Boolean).join(" / "), paymeLink: true }, mark);
    }
    upsertStmt.run(CARD_KEY, JSON.stringify(c)); send(req, res);
  }));
}
module.exports = registerPayme;
module.exports.similar = similar;
module.exports.compare = compare;
