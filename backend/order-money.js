// order-money.js — buyurtmani «Mijoz bo'yicha» ichida tahrirlash: ish nomi, kelishilgan narx, 1 m² print narxi (tasdiqlangan chizma, 02.01.2027).
//   PUT /api/orders/:id/money { title?, price?, rate?, area? }  — faqat yuborilgan maydon o'zgaradi; faqat rahbar
//     title: "" — qo'lda yozilgan nom olinadi (ko'rinishda sana va PRN faylidan nom chiqadi)
//     rate:  dollarda, 1 m² uchun; har buyurtmada qo'lda yoziladi, standart narx yo'q. null — olib tashlash. Kurs yozilgan kuni qotiriladi (o.printUsd)
//     area:  taxminiy m² (o.areaEst) — PRN bog'lanmaguncha print shundan hisoblanadi; PRN bog'lansa o'z kvadrati ustun, taxmin saqlanib qoladi. null — olib tashlash
// moneyAt — eskirgan nusxa shu maydonlarni bosib ketmasin (production.js mergeOrderState)
const int = (v) => Math.round(Number(v) || 0);
const fmt = (n) => int(n).toLocaleString("ru-RU").replace(/[\s\u00a0\u202f,]/g, " ");

module.exports = function registerOrderMoney(app, { atomic, getStmt, upsertStmt, requireAuth, requireAdmin, getFx }) {
  const read = (k, fb) => { try { const r = getStmt.get(k); return r ? JSON.parse(r.value) ?? fb : fb; } catch { return fb; } };
  const write = atomic.route((req, res) => {
    const b = req.body || {}, bad = (error, message, code = 400) => res.status(code).json({ error, message });
    const os = read("uvix:orders", []), o = Array.isArray(os) && os.find((x) => x && x.id === req.params.id && !x.deletedAt);
    if (!o) return bad("not_found", "Buyurtma topilmadi", 404);
    const at = new Date().toISOString(), log = [];
    if ("title" in b) {
      const t = String(b.title ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
      if (t !== (o.title || "")) { o.title = t; log.push(t ? `nomi «${t}»` : "nomi olindi"); }
    }
    if ("price" in b) {
      const p = int(b.price), got = (o.payments || []).reduce((a, x) => a + (x && !x.deletedAt ? int(x.amount) : 0), 0);
      if (!(p > 0) || p > 1e12) return bad("bad_price", "Kelishilgan narxni yozing");
      if (p < got) return bad("under_paid", `Yozilgan to'lovlar ${fmt(got)}, narx undan kam bo'lmasin`);
      if (p !== int(o.agreementUzs)) { log.push(`narxi ${fmt(o.agreementUzs)} → ${fmt(p)}`); Object.assign(o, { prevAgreementUzs: o.agreementUzs || 0, agreementUzs: p, totalAt: at }); }
    }
    if ("rate" in b) {
      if (b.rate === null || b.rate === "") { if (o.printRate) log.push("print narxi olindi"); delete o.printRate; delete o.printUsd; }
      else {
        const r = Math.round(Number(b.rate) * 100) / 100;
        if (!(r > 0) || r > 10000) return bad("bad_rate", "1 m² narxini dollarda yozing");
        if (r !== o.printRate) {
          if (!(req.usdNow > 0)) return bad("no_fx", "Dollar kursi topilmadi", 503);
          Object.assign(o, { printRate: r, printUsd: req.usdNow }); log.push(`1 m² print ${r}$`);
        }
      }
    }
    if ("area" in b) {
      const v = Math.round((Number(b.area) || 0) * 100) / 100;
      if (b.area !== null && b.area !== "" && !(v > 0 && v <= 100000)) return bad("bad_area", "Taxminiy kvadratni m² da yozing");
      if (v !== (o.areaEst || 0)) { if (v) o.areaEst = v; else delete o.areaEst; log.push(v ? `taxminiy ${String(v).replace(".", ",")} m²` : "taxminiy m² olindi"); }
    }
    if (log.length) {
      o.moneyAt = at;
      upsertStmt.run("uvix:orders", JSON.stringify(os));
      const a = read("uvix:audit", []);
      if (Array.isArray(a)) upsertStmt.run("uvix:audit", JSON.stringify([{ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, who: req.user.name || "Rahbar", what: `${o.customer} (${o.orderNumber}): ${log.join(", ")}`, when: at }, ...a].slice(0, 500)));
    }
    res.json({ order: o });
  });
  app.put("/api/orders/:id/money", requireAuth, requireAdmin, async (req, res, next) => {
    req.usdNow = 0;
    if (Number(req.body?.rate) > 0) { try { req.usdNow = Number((await getFx())?.rate) || 0; } catch { /* kurs yo'q — xato qaytadi */ } }
    return write(req, res, next);
  });
};
