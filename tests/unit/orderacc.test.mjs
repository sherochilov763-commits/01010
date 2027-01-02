// Akkaunt ichidagi zakaz: nomi, nechanchiligi, puli nimadan iborat; narx yozish va eskirgan nusxadan himoya
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { autoName, fileWord, nthInMonth, orderLabel } from "../../frontend/src/lib/orderName.js";
import { orderMoney } from "../../frontend/src/lib/orderMoney.js";
const breq = createRequire(new URL("../../backend/package.json", import.meta.url));
const { plain } = breq("./atomic.js"), { mergeOrderState } = breq("./production.js");

test("PRN nomidan ish nomi: texnik so'z va raqam tashlanadi, so'z qolmasa — nom yo'q", () => {
  assert.deepEqual(["oshxona_panel_1.prn", "Vagon  MAT.prn.bmp", "kovrik_40x60.prn", "peshtaxta_old.prn"].map(fileWord), ["oshxona panel", "vagon mat", "kovrik", "peshtaxta"]);
  assert.deepEqual(["1.prn", "m318.prn", "test 2.prn", "parsed.prn", "", "600х400.prn"].map(fileWord), ["", "", "", "", "", ""]);
  assert.equal(autoName([{ name: "kichik.prn", m2: 1 }, { name: "1.prn", m2: 9 }, { name: "katta_panno.prn", m2: 3 }, { name: "brak_ish.prn", m2: 20, brak: true }]), "katta panno");
});
test("zakaz nomi: qo'lda yozilgani ustun, keyin fayldan, bo'lmasa raqami va sanasi", () => {
  const o = { date: "2027-01-04" }, j = [{ name: "vitraj_eshik.prn", m2: 2 }];
  assert.equal(orderLabel(o, j, { nth: 1 }), "4-yanvar, vitraj eshik");
  assert.equal(orderLabel({ ...o, title: "Zina oynasi" }, j, { nth: 1 }), "4-yanvar, Zina oynasi");
  assert.equal(orderLabel(o, [{ name: "1.prn" }], { nth: 2, day: "2027-01-15" }), "2-zakaz, 15-yanvar");
});
test("nechanchi zakaz: har oyda qaytadan, sana bo'yicha", () => {
  const O = [["c", "2027-02-01", "3"], ["b", "2027-01-09", "2"], ["a", "2027-01-04", "1"], ["d", "2027-01-09", "4"]].map(([id, date, orderNumber]) => ({ id, date, orderNumber }));
  assert.deepEqual(nthInMonth(O, (o) => o.date), { a: 1, b: 2, d: 3, c: 1 });
});
test("pul uchga bo'linadi: print, material, qo'shimcha; material yo'q bo'lsa — kutilyapti", () => {
  const o = { id: "a", agreementUzs: 5200000, printRate: 20, printUsd: 12000, payments: [] }, tx = [{ category: "Material", relatedOrderId: "a", amount: 1250000 }, { category: "Logistika", relatedOrderId: "a", amount: 90000 }];
  const m = orderMoney(o, { area: 5.76, transactions: tx });
  assert.deepEqual([m.print, m.material, m.rest, m.mat, m.done], [1382400, 1250000, 2567600, "set", true]);
  const w = orderMoney(o, { area: 5.76 }); assert.deepEqual([w.mat, w.known, w.done], ["wait", true, false]);
  assert.equal(orderMoney({ ...o, matNone: { at: "x" } }, { area: 5.76 }).done, true);
  assert.equal(orderMoney({ ...o, printRate: 0 }, { area: 5.76, transactions: tx }).known, false); assert.equal(orderMoney(o, {}).known, false);
});
function setup() {
  const kv = new Map([["uvix:orders", JSON.stringify([{ id: "a", orderNumber: "UV-1", customer: "G", title: "Zal", agreementUzs: 3000000, payments: [{ id: "p", amount: 1000000 }, { id: "x", amount: 9000000, deletedAt: "1" }] }])], ["uvix:audit", "[]"]]);
  const h = {}; breq("./order-money.js")({ put: (p, ...f) => { h[p] = f.at(-1); } }, { atomic: plain, getStmt: { get: (k) => (kv.has(k) ? { value: kv.get(k) } : undefined) }, upsertStmt: { run: (k, v) => kv.set(k, v) }, requireAuth: () => {}, requireAdmin: () => {}, getFx: async () => ({ rate: 12000 }) });
  const put = (body, id = "a") => new Promise((ok) => { const r = { code: 200, status(c) { this.code = c; return this; }, json(d) { ok({ code: this.code, data: d }); } }; h["/api/orders/:id/money"]({ body, params: { id }, user: { name: "Admin" } }, r); });
  return { put, order: () => JSON.parse(kv.get("uvix:orders"))[0], audit: () => JSON.parse(kv.get("uvix:audit")) };
}
test("nom, narx va print narxi: faqat yuborilgani o'zgaradi, kurs yozilgan kuni qotadi, jurnalga tushadi", async () => {
  const t = setup(); let r = await t.put({ rate: 32.5 });
  assert.deepEqual([r.code, r.data.order.printRate, r.data.order.printUsd, r.data.order.title, r.data.order.agreementUzs], [200, 32.5, 12000, "Zal", 3000000]);
  await t.put({ price: 4000000 }); await t.put({ title: "  Yangi   nom " });
  assert.deepEqual([t.order().agreementUzs, t.order().title, t.audit().length], [4000000, "Yangi nom", 3]); assert.ok(t.order().totalAt);
  await t.put({ rate: null }); assert.equal(t.order().printUsd, undefined); await t.put({ title: "" }); assert.equal(t.order().title, "");
  const n = t.audit().length; await t.put({ price: 4000000 }); assert.equal(t.audit().length, n);
  for (const b of [{ price: 0 }, { price: 900000 }, { rate: -1 }, { rate: "abc" }]) assert.equal((await t.put(b)).code, 400);
  assert.equal((await t.put({ price: 1 }, "yo'q")).code, 404); assert.equal(t.order().agreementUzs, 4000000);
});
test("eskirgan nusxa yangi narx va nomni bosib ketmaydi, yangisi o'tadi", () => {
  const db = [{ id: "a", title: "Yangi", agreementUzs: 4, printRate: 20, printUsd: 12000, moneyAt: "2027-01-05", totalAt: "2027-01-05" }];
  const [s] = mergeOrderState([{ id: "a", title: "Eski", agreementUzs: 3, note: "n", totalAt: "2027-01-06" }], db);
  assert.deepEqual([s.title, s.agreementUzs, s.printRate, s.totalAt, s.note], ["Yangi", 4, 20, "2027-01-05", "n"]);
  const [n] = mergeOrderState([{ ...db[0], title: "Formada", agreementUzs: 5 }], db); assert.deepEqual([n.title, n.agreementUzs], ["Formada", 5]);
});

test("CRMdagi material javobi: bor, summa, kerak emas, qaytarish; xarid bog'langan bo'lsa rad; eskirgan nusxa bosmaydi", () => {
  const kv = new Map([["uvix:orders", JSON.stringify([{ id: "a", orderNumber: "1", customer: "G" }, { id: "b", customer: "H" }])], ["uvix:transactions", JSON.stringify([{ category: "Material", relatedOrderId: "b", amount: 5 }])]]);
  let h; breq("./order-material.js")({ put: (p, ...f) => { h = f.at(-1); } }, { atomic: plain, getStmt: { get: (k) => (kv.has(k) ? { value: kv.get(k) } : undefined) }, upsertStmt: { run: (k, v) => kv.set(k, v) }, requireAuth() {}, requireStaff() {} });
  const put = (body, id = "a") => { const r = { code: 200, status(c) { this.code = c; return this; }, json(d) { this.d = d; } }; h({ body, params: { id }, user: { name: "Admin" } }, r); return r; }, o = () => JSON.parse(kv.get("uvix:orders"))[0], mat = () => orderMoney(o(), {});
  put({ state: "has" }); assert.deepEqual([mat().mat, mat().has], ["wait", true]); put({ state: "sum", amount: 600000 }); assert.deepEqual([mat().mat, mat().material, mat().linked], ["set", 600000, false]);
  put({ state: "none" }); assert.deepEqual([mat().mat, mat().material], ["none", 0]); put({ state: "wait" }); assert.deepEqual([mat().mat, mat().has], ["wait", false]);
  assert.deepEqual([put({ state: "sum", amount: 0 }).code, put({ state: "x" }).code, put({ state: "none" }, "b").code, put({ state: "none" }, "yo'q").code], [400, 400, 409, 404]);
  // Savol kartasi: bu orada botda javob berilgan bo'lsa bosmaydi; «Bekor» ham keyingi javobni o'chirmaydi
  put({ state: "sum", amount: 9 }); const late = put({ state: "none", ask: true }); assert.deepEqual([late.code, late.d.answered, o().materialSum, !!o().matNone], [200, "material 9", 9, false]);
  assert.ok(put({ state: "wait", seen: "eski" }).d.answered); assert.equal(o().materialSum, 9); assert.ok(!put({ state: "wait", seen: o().matAt }).d.answered); assert.equal(o().materialSum, 0);
  assert.equal(put({ state: "none", ask: true }).d.answered, undefined); assert.ok(o().matNone); put({ state: "wait" });
  const [s] = mergeOrderState([{ id: "a", materialSum: 0, note: "n" }], [{ id: "a", materialSum: 7, matHas: { at: "1" }, matAt: "2" }]); assert.deepEqual([s.materialSum, s.matHas, s.note], [7, { at: "1" }, "n"]);
});

test("taxminiy kvadrat: PRN yo'q payt «taxminan», PRN bog'lansa aniq va farqi; uzilsa taxmin qaytadi", async () => {
  const o = { id: "a", agreementUzs: 2000000, printRate: 10, printUsd: 12000, matNone: { at: "x" }, area: 9, areaEst: 5 };
  const e = orderMoney(o, {}); assert.deepEqual([e.area, e.approx, e.print, e.done, e.diff], [5, true, 600000, false, null]);
  const r = orderMoney(o, { area: 6 }); assert.deepEqual([r.area, r.approx, r.print, r.done, r.diff], [6, false, 720000, true, 1]);
  const own = orderMoney({ ...o, areaEst: undefined }, {}); assert.deepEqual([own.area, own.approx], [9, true]); assert.equal(orderMoney({ ...o, areaEst: undefined }, { area: 6 }).diff, null);
  const t = setup(); await t.put({ area: 5.456 }); assert.equal(t.order().areaEst, 5.46); assert.equal((await t.put({ area: -1 })).code, 400); await t.put({ area: null }); assert.equal(t.order().areaEst, undefined);
});
