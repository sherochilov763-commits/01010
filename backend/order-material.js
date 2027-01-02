// order-material.js — «Materiali bormi?»: bitta qoida, kassa boti (cash-ask.js) ham, CRM ham shu yerdan yozadi (02.01.2027).
//   PUT /api/orders/:id/material { state: "has" | "none" | "sum" | "wait", amount? }
//     has  — bor, summasi hali noma'lum (o.matHas): «kutilyapti» bo'lib turadi, bot keyin summasini so'raydi
//     none — bizning material yo'q (o.matNone)
//     sum  — summasi yozildi (o.materialSum). Pulda chiqim YOZILMAYDI: shu ishga haqiqiy «Material» rasxodi bog'lansa, hisobda uning summasi turadi — ikki marta sanalmaydi
//     wait — javob olib tashlandi
// matAt — eskirgan nusxa javobni bosib ketmasin (production.js mergeOrderState)
const arr = (v) => (Array.isArray(v) ? v : []);
const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("ru-RU").replace(/[\s\u00a0\u202f,]/g, " ");
const linkedOf = (order, txs) => arr(txs).filter((t) => t && !t.deletedAt && t.category === "Material" && t.relatedOrderId === order.id);

// "set" — summasi ma'lum (bog'langan «Material» rasxodi yoki buyurtmadagi summa), "none" — bizning material yo'q, "wait" — kutilyapti.
// has — «bor» deyilgan; typed — summa qo'lda yozilgan, xarid hali bog'lanmagan
function materialOf(order, txs) {
  const linked = linkedOf(order, txs), sum = linked.length ? linked.reduce((a, t) => a + (Number(t.amount) || 0), 0) : Number(order.materialSum) || 0;
  const state = sum > 0 ? "set" : order.matNone ? "none" : "wait";
  return { state, sum: Math.round(sum), has: !!order.matHas, typed: state === "set" && !linked.length && !!order.matHas };
}
// Javob qayerda berilsa ham — bitta asos. since — savol qachon berilgani: undan keyin boshqa joyda javob berilgan bo'lsa matni qaytadi, aks holda "".
// «Bor, summasi keyin»dan keyin kechki eslatma summani so'raydi — u savol javobdan keyin berilgan, shuning uchun eskirgan emas
function answered(o, txs, since = "") {
  const m = materialOf(o, txs);
  if (m.state === "set") return `material ${fmt(m.sum)}`;
  if (m.state === "none") return "material kerak emas";
  return m.has && String(o.matAt || "") > String(since || "") ? "material bor, summasi keyin" : "";
}
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const FIELDS = ["matNone", "matHas", "materialSum"];
// Buyurtmani joyida o'zgartiradi, jurnal matnini qaytaradi
function setMaterial(o, { state, amount } = {}, { by = "", at, txs = [] } = {}) {
  const mark = { at, by }, sum = Math.round(Number(amount) || 0);
  if (!["has", "none", "sum", "wait"].includes(state)) fail("Noto'g'ri javob");
  if (state === "sum" && (!(sum > 0) || sum > 1e12)) fail("Material summasini yozing");
  const linked = linkedOf(o, txs);
  if (linked.length) fail(`Bu zakazga material rasxodi bog'langan: ${fmt(materialOf(o, txs).sum)}`, 409);
  delete o.matNone; delete o.matHas; o.materialSum = state === "sum" ? sum : 0;
  if (state === "none") o.matNone = mark; else if (state !== "wait") o.matHas = mark;
  o.matAt = at;
  return { none: "material kerak emas", has: "material bor, summasi keyin", sum: `material ${fmt(sum)}`, wait: "material javobi olindi" }[state];
}
const snapshot = (o) => Object.fromEntries(FIELDS.map((f) => [f, o[f]]));
const restore = (o, was, at) => { for (const f of FIELDS) if (was?.[f] === undefined || was[f] === null) delete o[f]; else o[f] = was[f]; o.matAt = at; };

module.exports = function registerOrderMaterial(app, { atomic, getStmt, upsertStmt, requireAuth, requireStaff }) {
  const read = (k) => { try { return arr(JSON.parse(getStmt.get(k)?.value || "[]")); } catch { return []; } };
  app.put("/api/orders/:id/material", requireAuth, requireStaff, atomic.route((req, res) => {
    const os = read("uvix:orders"), o = os.find((x) => x && x.id === req.params.id && !x.deletedAt && (!req.lineScope || (x.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT") === req.lineScope)), at = new Date().toISOString(), who = req.user.name || "Xodim";
    if (!o) return res.status(404).json({ error: "not_found", message: "Buyurtma topilmadi" });
    // ask — savol kartasidan kelgan javob, seen — «Bekor qilish»: bu orada botda yoki ilovada javob berilgan bo'lsa, o'sha asos bo'lib qoladi
    const b = req.body || {}, old = b.ask ? answered(o, read("uvix:transactions")) : b.seen && b.seen !== o.matAt ? answered(o, read("uvix:transactions")) || "javob o'zgartirilgan" : "";
    if (old) return res.json({ order: o, answered: old });
    let what;
    try { what = setMaterial(o, req.body || {}, { by: who, at, txs: read("uvix:transactions") }); } catch (e) { if (!e.status) throw e; return res.status(e.status).json({ error: "bad_material", message: e.message }); }
    upsertStmt.run("uvix:orders", JSON.stringify(os));
    upsertStmt.run("uvix:audit", JSON.stringify([{ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, who, what: `${o.customer} (${o.orderNumber}): ${what}`, when: at }, ...read("uvix:audit")].slice(0, 500)));
    res.json({ order: o });
  }));
};
Object.assign(module.exports, { materialOf, answered, setMaterial, snapshot, restore });
