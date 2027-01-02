// cash-app.js — kassa mini-ilovasi (/tg/kassa) uchun yo'llar (tasdiqlangan chizma, 02.01.2027).
// Alohida qoida yo'q: kirim, material, mijoz va «Bekor» — botning o'z yadrosi (cash-ask.js core), rasxod — recordExpense.
// Shuning uchun botda yozilgani ham, ilovada yozilgani ham bir xil; bir joyda javob berilgan savol ikkinchisida yopiladi.
//   GET  /api/kassa/app?line=          bosh ekran: qoldiq, bugungi yozuvlar, ochiq qolganlar
//   GET  /api/kassa/app/who|works|staff tanlash ro'yxatlari
//   POST /api/kassa/app/income|has|material|wage|expense|skip|undo
const TYPES = { Taksi: "taksi", Benzin: "benzin", "Bo'yoq": "kraska", Ovqat: "ovqat", Ijara: "ijara", Boshqa: "" };
const FOOD = /ovqat|obed|tushlik|oziq/i;
const plain = new Set([...Object.keys(TYPES), ...Object.values(TYPES), "material"].map((x) => x.toLowerCase())); // turining o'zi izoh bo'lib yozilgan — takror ko'rsatilmaydi
const arr = (v) => (Array.isArray(v) ? v : []);
const digits = (v) => String(v || "").replace(/\D/g, "");
const str = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const fail = (code, message, error = "bad_request") => { throw Object.assign(new Error(message), { status: code, error }); };

// Yozuv qaysi rasm bilan ko'rinadi (ilovadagi «Nimaga ketdi?» turlari)
function picOf(category, sub) {
  if (category === "Material" || category === "Xodimlar" || category === "Ijara") return category === "Xodimlar" ? "Xodimga" : category;
  if (category === "Kraska") return "Bo'yoq";
  if (FOOD.test(`${category} ${sub}`)) return "Ovqat";
  if (category === "Logistika") return /tax|taks/i.test(sub) ? "Taksi" : /transport|benzin/i.test(sub) ? "Benzin" : "Boshqa";
  return "Boshqa";
}

module.exports = function registerCashApp(app, c) {
  const { requireAuth, atomic, list, readJson, now, today, canBack, backDays, canCash, empOfReq, linesOf, lineFor, NAME, activeEmps, monthPay, day, dayEntries, guessCategory, keywords, recordExpense, dropTx, reconcile, closedNote = () => null, prevOpen = () => null, touch, audit, fmt, closeMsg, endSession, chatOfEmp, avatars, ask } = c;
  const k = ask.core;
  const ops = new Map(); // takror yuborilgan bosish (sekin internet) ikkinchi yozuv ochmasin: op → javob
  const route = (fn) => (req, res) => {
    const emp = empOfReq(req);
    if (!canCash(emp)) return res.status(403).json({ error: "forbidden", message: "Faqat rahbar va menejer" });
    const write = req.method ? req.method !== "GET" : !!req.body;
    if (write && req.user.ro) return res.status(403).json({ error: "readonly", message: "Ko'rish rejimida saqlab bo'lmaydi" });
    const op = write && str(req.body?.op, 40) ? `${emp.id}:${str(req.body.op, 40)}` : null;
    if (op && ops.has(op)) return res.json(ops.get(op));
    try {
      const after = [], out = write ? atomic.run(() => fn(req.body || {}, emp, after)) : fn(req.query || {}, emp);
      if (op) { ops.set(op, out); if (ops.size > 300) ops.delete(ops.keys().next().value); }
      for (const f of after) { try { f(); } catch (e) { console.error("Kassa ilovasi:", e.message); } }
      res.json(out);
    } catch (e) { if (!e.status) console.error("Kassa ilovasi:", e.message); res.status(e.status || 500).json({ error: e.error || "bad_request", message: e.status ? e.message : "Serverda xato. Hech narsa yozilmadi" }); }
  };
  const faces = (xs) => { const ids = [...new Set(xs.map((x) => x.chat).filter(Boolean))].slice(0, 300), av = ids.length && avatars ? avatars(ids) : {}; for (const x of xs) { x.avatar = (x.chat && av[x.chat]) || null; delete x.chat; } return xs; };
  const pickLine = (emp, l) => (linesOf(emp).includes(String(l)) ? String(l) : l ? fail(403, "Bu kassani ko'rish huquqi yo'q", "forbidden") : lineFor(emp));
  const sumOf = (v) => { const n = Math.round(Number(v) || 0); return n > 0 && n <= 10_000_000_000 ? n : fail(400, "Summani kiriting", "bad_amount"); };
  // Bugun — sanasiz (botdagi kabi); orqaga — ruxsat berilgan kunlar
  const dateOf = (v) => { const d = v ? String(v) : ""; if (!d || d === today()) return undefined; return /^\d{4}-\d{2}-\d{2}$/.test(d) && canBack(d) ? d : fail(400, `Faqat so'nggi ${backDays} kunga yozish mumkin`, "bad_date"); };

  // ---------- Ro'yxatlar ----------
  // Kun yozuvlari: kimning rasmi, nima uchun
  function look(entries, emp) {
    const of = new Map(k.book(emp).orders.map((o) => [o.id, o])), txs = new Map(list("uvix:transactions").filter(Boolean).map((t) => [t.id, t])), trs = new Map(list("uvix:transfers").filter(Boolean).map((t) => [t.id, t]));
    const holds = readJson("uvix:incomeHold", {}) || {};
    const tail = (s) => String(s || "").replace(/^Kassa (boti|ilovasi):?\s*/, "");
    return faces(entries.map((e) => {
      const base = { title: e.label || e.t, sub: "", pic: null, chat: null };
      if (e.kind === "pay") {
        const o = of.get(e.orderId), p = arr(list("uvix:orders").find((x) => x && x.id === e.orderId)?.payments).find((x) => x && x.id === e.id);
        return { ...base, title: o?.acc.name || e.label, chat: o?.acc.chatId, sub: tail(p?.comment || p?.note) || o?.title || "" };
      }
      if (e.kind === "inc") {
        const r = trs.get(e.id), w = r?.who || holds[`cash:${e.id}`]; // bo'lingan kirimning qoldig'i — mijoz hisobida turgan pul
        if (!w?.name) return { ...base, title: "Naqd kirim", pic: "?", sub: !r?.note || r.note === "Boshqa kirim" ? "kimdanligi yozilmagan" : r.note };
        return { ...base, title: w.name, chat: w.chatId, sub: String(r.note || "").startsWith(`${w.name}: `) ? r.note.slice(w.name.length + 2) : "" };
      }
      if (e.kind === "exp") {
        const t = txs.get(e.id) || {}, pic = picOf(t.category, t.subcategory), staff = t.employeeId && c.readEmployees().find((x) => x.id === t.employeeId), o = t.relatedOrderId && of.get(t.relatedOrderId);
        if (staff) return { ...base, title: staff.name, sub: t.subcategory || "" };
        return { ...base, pic, title: pic === "Boshqa" ? (t.subcategory && !/^Boshqa/i.test(t.subcategory) ? t.subcategory : t.category || "Rasxod") : pic === "Xodimga" ? t.subcategory || "Xodimga" : pic, sub: o ? o.acc.name : plain.has(String(t.note || "").toLowerCase()) ? "" : t.note || "" };
      }
      return { ...base, pic: "Boshqa" };
    }));
  }
  const when = (iso) => { const d = c.localDate(iso), w = k.dm(d); return [w, c.localHm(iso)].filter(Boolean).join(", "); };
  function openList(emp) {
    const out = k.openOf(emp).map(({ a }) => ({ id: a.id, kind: a.kind, sum: a.amount, line: a.line, date: a.date || null, when: when(a.at), card: a.src === "card",
      title: a.kind === "in" ? "Naqd kirim" : a.kind === "mat" ? "Material" : "Nomsiz summa", pic: a.kind === "mat" ? "Material" : "?",
      text: a.kind === "in" ? `Kimdanligi yozilmagan${a.incomeId ? "" : ", kassaga ham yozilmagan"}` : a.kind === "mat" ? `Buyurtmasi yo'q${a.src === "card" ? ", kartadan" : ""}` : "Nimaligi aytilmagan, yozilmagan" }));
    if (emp.role === "admin") for (const o of k.waitingLong(emp, true)) out.push({ id: o.id, kind: "wait", has: !!o.matHas, sum: 0, title: o.acc.name, chat: o.acc.chatId, pic: null, text: o.matHas ? "Materiali bor, summasi yozilmagan" : "Materiali 3 kundan beri kutilyapti", when: [o.title, k.m2(o.area)].filter(Boolean).join(", ") });
    return faces(out);
  }
  // Oldingi oy: yopilgan bo'lsa — qancha bilan va puli nima bo'lgani; yopilmagan bo'lsa (rahbarga) — shu oyga qo'shilib turgani
  const prevMonth = (line, emp) => {
    const [y, m] = today().split("-").map(Number), ym = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
    const c = closedNote(line, ym); if (c) return { name: c.name, sum: c.sum, closed: true, text: `yopilgan, ${c.text}` };
    const o = emp.role === "admin" ? prevOpen(line) : null;
    return o ? { name: o.name, sum: o.sum, closed: false, text: "yopilmagan, shu oyga qo'shilib turibdi" } : null;
  };
  app.get("/api/kassa/app", requireAuth, route((q, emp) => {
    const line = pickLine(emp, q.line), d = day(line), es = dayEntries(line, today()), seen = look(es, emp);
    return { line, lines: linesOf(emp), today: today(), now: d.expected, in: d.in, out: d.out, backDays, admin: emp.role === "admin", prev: prevMonth(line, emp),
      entries: es.map((e, i) => ({ id: e.id, hm: e.hm, amount: e.a, ...seen[i] })).reverse(), open: openList(emp) };
  }));
  const order = (o) => ({ id: o.id, title: o.title, when: k.dm(o.date), area: o.area || 0, due: o.due });
  app.get("/api/kassa/app/who", requireAuth, route((q, emp) => {
    const amount = sumOf(q.amount), accs = k.book(emp).accounts.sort((x, y) => k.recency(y).localeCompare(k.recency(x)));
    const card = (x) => {
      const r = k.routeOf(x, amount);
      return { key: x.key, name: x.name, chat: x.chatId, due: x.due, match: !!k.exact(x, amount), s: [x.name, x.customer, x.username, digits(x.phone)].filter(Boolean).join(" ").toLowerCase(),
        sub: x.due ? "" : x.orders[0] ? [k.dm(x.orders[0].date), k.m2(x.orders[0].area)].filter(Boolean).join(", ") : x.phone ? `••• ${digits(x.phone).slice(-4)}` : x.lastAt ? "yozgan" : "",
        ...(r.one ? { one: { ...order(r.one), pend: r.one.pend.includes(amount) } } : r.os.length ? { which: r.os.map(order), all: r.all } : {}) };
    };
    return { amount, debt: faces(accs.filter((x) => x.due > 0).sort((x, y) => k.exact(y, amount) - k.exact(x, amount)).slice(0, 150).map(card)), rest: faces(accs.filter((x) => !(x.due > 0)).slice(0, 400).map(card)) };
  }));
  app.get("/api/kassa/app/works", requireAuth, route((q, emp) => {
    const bk = k.book(emp), w = k.waiting(bk, { date: q.date && /^\d{4}-\d{2}-\d{2}$/.test(String(q.date)) ? String(q.date) : today() }), ids = new Set(w.map((o) => o.id));
    const card = (o) => ({ ...order(o), name: o.acc.name, chat: o.acc.chatId, s: [o.acc.name, o.acc.customer, o.acc.username, digits(o.acc.phone), o.title].filter(Boolean).join(" ").toLowerCase() });
    return { wait: faces(w.slice(0, 100).map(card)), rest: faces(bk.orders.filter((o) => !ids.has(o.id)).sort((x, y) => y.date.localeCompare(x.date)).slice(0, 200).map(card)) };
  }));
  // Oydagi jami — faqat rahbarga (botdagi kabi)
  app.get("/api/kassa/app/staff", requireAuth, route((q, emp) => {
    const by = emp.role === "admin" ? monthPay(list("uvix:transactions"), today().slice(0, 7)).by : null;
    return { items: activeEmps().filter((e) => e.id !== emp.id).slice(0, 60).map((e) => ({ id: e.id, name: e.name, total: by ? by.get(e.id)?.total || 0 : null })) };
  }));

  // ---------- Yozish ----------
  // Ochiq savolga javob: o'z turidagi savol o'zi davom etadi, «bu nima?» esa yopilib, o'rniga yangi yozuv ochiladi
  function take(b, emp, kind) {
    if (!b.ask) return { a: null, from: null };
    const a = ask.get(String(b.ask));
    if (!a || a.empId !== emp.id || !k.live(a) || !(a.kind === kind || a.kind === "what")) fail(409, "Bu savolga javob berib bo'lingan", "answered");
    return a.kind === kind ? { a, from: null } : { a: null, from: a };
  }
  const shut = (after, a, text) => after.push(() => { endSession(a.chatId, a.id); if (a.msgId) closeMsg(a.chatId, a.msgId, `${text}\nUVIX kassa ilovasida belgilandi.`); });
  function retire(from, after, text) { if (!from) return {}; const was = from.status; from.status = "done"; k.put(from); shut(after, from, text); return { from: from.id, was }; }
  const create = (emp, x) => k.make(emp, chatOfEmp?.(emp.id) || "app", { app: true, ...x });
  const signed = (kind, sum) => `${kind === "in" ? "+" : "−"}${fmt(sum)}`;

  app.post("/api/kassa/app/income", requireAuth, route((b, emp, after) => {
    const { a: open, from } = take(b, emp, "in"), amount = open?.amount || from?.amount || sumOf(b.amount), note = str(b.note, 160);
    const a = open || create(emp, { kind: "in", amount, line: from?.line || pickLine(emp, b.line), ...((d) => (d ? { date: d } : {}))(dateOf(b.date)) });
    if (b.name !== undefined) {
      const name = str(b.name, 80), d = digits(b.phone);
      if (!/\p{L}/u.test(name)) fail(400, "Mijozning ismini yozing");
      if (d && (d.length < 9 || d.length > 15)) fail(400, "Raqam to'liq emas. Masalan: 90 123 45 67");
      const hit = d && k.book(emp).accounts.find((x) => digits(x.phone).length >= 9 && digits(x.phone).slice(-9) === d.slice(-9));
      if (hit && !b.force) fail(409, `Bu raqam CRMda bor: ${hit.name}`, "exists");
      a.newName = name; k.leadCore(a, emp, d);
    } else {
      const x = k.book(emp).acc(String(b.key || "")); if (!x) fail(404, "Akkaunt topilmadi");
      const r = k.routeOf(x, amount), may = new Set(r.os.map((o) => o.id)), ids = arr(b.orderIds).map(String);
      if (r.os.length && !Array.isArray(b.orderIds)) fail(400, "Qaysi ishining puli? Tanlang");
      if (ids.some((i) => !may.has(i)) || (ids.length > 1 && !(r.all && ids.length === r.os.length))) fail(409, "Mijozning qarzi o'zgargan. Qaytadan tanlang");
      Object.assign(a, { acc: { key: x.key, name: x.name, chatId: x.chatId, leadId: x.leadId, username: x.username || "" }, orderIds: r.one ? [r.one.id] : ids });
    }
    a.stage = "note"; k.put(a);
    const done = k.incomeCore(a, emp, note, true), cur = done.cur;
    Object.assign(cur, { app: !open }, retire(from, after, `✅ ${signed("in", amount)}`)); k.put(cur);
    if (open) shut(after, open, `✅ ${signed("in", amount)} · ${c.esc(cur.acc.name)}`);
    after.push(() => touch(emp, done.line));
    const os = list("uvix:orders"), due = done.p.parts.map((x) => ({ id: x.o.id, due: k.dueOf(os.find((o) => o && o.id === x.o.id) || {}) })), left = due.reduce((s, x) => s + x.due, 0);
    const text = [due.length ? (left ? `Qarzi qoldi: ${fmt(left)}` : "Qarzi yopildi") : "", done.p.left ? `Hisobida turibdi: ${fmt(done.p.left)}` : ""].filter(Boolean).join("\n");
    const ords = new Map(k.book(emp).orders.map((o) => [o.id, o])), has = faces(done.p.parts.slice(0, 3).map((x) => ords.get(x.o.id)).filter(k.needHas).map((o) => ({ ...order(o), name: o.acc.name, chat: o.acc.chatId })));
    return { ok: true, id: cur.id, line: done.line, amount, title: cur.acc.name, text, has, ...(due.length === 1 && left ? { promise: { orderId: due[0].id, due: left } } : {}) };
  }));

  app.post("/api/kassa/app/material", requireAuth, route((b, emp, after) => {
    const { a: open, from } = take(b, emp, "mat"), amount = open?.amount || from?.amount || sumOf(b.amount);
    const parts = arr(b.parts).map((p) => ({ id: String(p?.id || ""), amount: Math.round(Number(p?.amount) || 0) }));
    if (parts.length && (parts.some((p) => !(p.amount > 0)) || parts.reduce((s, p) => s + p.amount, 0) !== amount)) fail(400, "Bo'lingan summalar jamiga teng emas");
    let a = open;
    if (!a) {
      const line = from?.line || pickLine(emp, b.line), date = dateOf(b.date);
      const tx = recordExpense({ line, amount, note: str(b.note, 160) || "material", category: "Material", subcategory: k.matSub({}), user: emp, date, via: "tgapp" });
      a = create(emp, { kind: "mat", src: "tx", ref: tx.id, amount, date: tx.date, line });
    }
    const cur = k.bindCore(a.id, emp, parts);
    Object.assign(cur, { app: !open }, retire(from, after, `✅ ${signed("out", amount)} · Material`)); k.put(cur);
    if (cur.app && cur.date !== today()) reconcile(cur.line, cur.date);
    const os = new Map(k.book(emp).orders.map((o) => [o.id, o])), name = (p) => os.get(p.id)?.acc.name || "";
    if (open) shut(after, open, `✅ Material ${fmt(amount)} · ${c.esc(parts.length ? parts.map(name).join(", ") : "umumiy")}`);
    after.push(() => touch(emp, cur.line));
    return { ok: true, id: cur.id, line: cur.line, amount, ...(parts.length > 1 ? { title: `${parts.length} ta ishga bo'lindi`, text: parts.map((p) => `${name(p)}: ${fmt(p.amount)}`).join("\n") }
      : parts.length ? { title: name(parts[0]), text: [[os.get(parts[0].id)?.title, k.m2(os.get(parts[0].id)?.area)].filter(Boolean).join(", "), "Material buyurtmaga bog'landi"].filter(Boolean).join("\n") } : { title: "Umumiy material", text: "Buyurtmaga bog'lanmadi" }) };
  }));

  function spend(b, emp, after, x) {
    const { from } = take(b, emp, "exp"), amount = from?.amount || sumOf(b.amount), line = from?.line || pickLine(emp, b.line), date = dateOf(b.date);
    const tx = recordExpense({ line, amount, user: emp, date, via: "tgapp", ...x });
    const a = create(emp, { kind: "exp", status: "done", doneAt: now().toISOString(), ref: tx.id, amount, line, date: tx.date, ...retire(from, after, `✅ ${signed("out", amount)}`) });
    if (date) reconcile(line, date);
    after.push(() => touch(emp, line));
    return { ok: true, id: a.id, line, amount, tx };
  }
  app.post("/api/kassa/app/wage", requireAuth, route((b, emp, after) => {
    const e = activeEmps().find((x) => x.id === String(b.empId || "") && x.id !== emp.id); if (!e) fail(404, "Xodim topilmadi");
    if (!["Oylik", "Avans", "Bonus"].includes(b.sub)) fail(400, "Oylik, avans yoki bonusni tanlang");
    const { tx, ...r } = spend(b, emp, after, { category: "Xodimlar", subcategory: b.sub, note: str(b.note, 160) || e.name, employeeId: e.id });
    return { ...r, title: `${b.sub}, ${e.name}`, name: e.name, text: emp.role === "admin" ? `${c.monthName(tx.date.slice(0, 7))}da jami oldi: ${fmt(monthPay(list("uvix:transactions"), tx.date.slice(0, 7)).by.get(e.id)?.total || 0)}` : "" };
  }));
  function kindOf(type, note) {
    const cats = readJson("uvix:categories", null), word = TYPES[type], ok = cats && typeof cats === "object" && !Array.isArray(cats);
    let g = guessCategory(word || note, cats, keywords());
    if (type === "Ovqat" && g.category === "Boshqa" && ok) for (const [cat, subs] of Object.entries(cats)) { const s = FOOD.test(cat) ? arr(subs)[0] || cat : arr(subs).find((x) => FOOD.test(x)); if (s) { g = { category: cat, subcategory: s }; break; } }
    const w = note.toLowerCase().split(/[^\p{L}\p{N}']+/u), sub = word && ok && arr(cats[g.category]).find((s) => w.includes(String(s).toLowerCase())); // «ijara, ofis» → Ijara / Ofis
    return sub ? { ...g, subcategory: sub } : g;
  }
  app.post("/api/kassa/app/expense", requireAuth, route((b, emp, after) => {
    const type = Object.prototype.hasOwnProperty.call(TYPES, b.type) ? b.type : fail(400, "Nimaga ketganini tanlang"), note = str(b.note, 160), g = kindOf(type, note), word = type === "Boshqa" ? "" : type.toLowerCase();
    const { tx, ...r } = spend(b, emp, after, { ...g, note: !note ? word : g.category === "Boshqa" && word ? `${word}, ${note}` : note });
    // Izohidan material ekani bilindi — botdagidek buyurtmasi so'raladi (ochiq qolganlarda turadi)
    if (g.category === "Material") { const a = ask.get(r.id); a.also = create(emp, { kind: "mat", status: "later", src: "tx", ref: tx.id, amount: r.amount, date: tx.date, line: r.line }).id; k.put(a); }
    return { ...r, title: type === "Boshqa" && g.category !== "Boshqa" ? g.subcategory || g.category : type, text: g.category === "Material" ? "Buyurtmasini Ochiq qolganlarda tanlaysiz" : note || "Izohsiz yozildi" };
  }));
  // «Materiali bormi?» — botdagi va CRMdagi savolning o'zi (order-material.js): none | has | sum
  app.post("/api/kassa/app/has", requireAuth, route((b, emp, after) => {
    const o = k.book(emp).orders.find((x) => x.id === String(b.id || "")); if (!o) fail(404, "Buyurtma topilmadi");
    if (!["none", "has", "sum"].includes(b.state)) fail(400, "Noto'g'ri javob");
    if (o.mat !== "wait" || (o.matHas && b.had === false)) fail(409, "Bu savolga boshqa joyda javob berilgan", "answered"); // botdagi yoki CRMdagi javob asos bo'lib qoladi
    const a = create(emp, { kind: "nomat", ref: o.id }), x = k.matCore(a, emp, { state: b.state, amount: b.amount });
    const t = { none: "Material kerak emas", has: "Material bor, summasi kutilyapti", sum: `Material: ${fmt(x.materialSum)}` }[b.state];
    for (const q of k.asking(o.id)) if (q.id !== a.id) { q.status = "done"; k.put(q); shut(after, q, `✅ ${c.esc(o.acc.name)}. ${t}`); }
    return { ok: true, id: a.id, amount: 0, title: o.acc.name, text: t };
  }));
  // «Bu nima?» savoli: hech narsa yozilmaydi
  app.post("/api/kassa/app/skip", requireAuth, route((b, emp, after) => {
    const a = ask.get(String(b.ask || "")); if (!a || a.empId !== emp.id || !k.live(a) || a.kind !== "what") fail(409, "Bu savolga javob berib bo'lingan", "answered");
    const id = create(emp, { kind: "exp", status: "done", doneAt: now().toISOString(), ...retire(a, after, "Hech narsa yozilmadi.") }).id;
    return { ok: true, id, amount: 0, title: "Hech narsa yozilmadi", text: "" };
  }));
  app.post("/api/kassa/app/undo", requireAuth, route((b, emp) => {
    const a = ask.get(String(b.id || ""));
    if (!a || a.empId !== emp.id) fail(404, "Yozuv topilmadi");
    if (!k.canUndo(a)) fail(409, "Bekor qilish vaqti o'tdi. CRMda o'zgartirasiz", "expired");
    const mine = a.app, { from, was, ref, also } = a; // nomat'da was — buyurtmaning oldingi holati, from bo'lmaydi
    if (a.kind === "exp") { if (ref) dropTx(ref, emp); } else k.undoCore(a, emp);
    if (mine) { // ilovaning o'zida ochilgan yozuv: butunlay yo'qoladi, ochiq savol bo'lib qolmaydi
      if (a.kind === "mat") dropTx(ref, emp);
      a.status = "done"; a.doneAt = null; k.put(a);
      if (a.kind !== "nomat" && a.kind !== "in" && ref && a.date !== today()) reconcile(a.line, a.date);
      if (a.kind === "exp" || a.kind === "mat") audit(emp.name, `Kassa ilovasi: bekor qilindi ${fmt(a.amount || 0)} so'm (rasxod)`);
    }
    const back = from && ask.get(from); if (back) { back.status = was || "open"; k.put(back); }
    const q = also && ask.get(also); if (q) { q.status = "done"; k.put(q); }
    return { ok: true };
  }));
  return { look };
};
Object.assign(module.exports, { picOf, TYPES });
