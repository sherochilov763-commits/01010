// 218: RIP ishi ↔ buyurtma: karta uchun ro'yxat (yo'nalish bo'yicha), yozuvda mijoz/ish nomi doim buyurtmadagidek; m² qoidasi
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { byOrder, withOrders } = createRequire(new URL("../../backend/package.json", import.meta.url))("./rip-archive.js");
const O = [{ id: "a", orderNumber: "UV-1", customer: "Malika", title: "MDF panno", subcategory: "UVIXPRINT" }, { id: "b", orderNumber: "ON-1", customer: "Aziz", title: "Oniks", subcategory: "UVONYX" }, { id: "c", customer: "O'chgan", deletedAt: "x" }];
const J = (id, orderId, x) => ({ id, name: `${id}.prn`, at: "2026-12-26T10:00", w: 2000, h: 800, m2: 1.6, thumb: null, qayta: null, brak: false, namuna: false, note: "ichki", link: orderId ? { kind: "order", orderId, client: "eski", title: "eski", orderNumber: "eski" } : null, ...x });
test("byOrder: faqat bog'langan, ko'rinadigan buyurtmalar", () => {
  const r = byOrder([J(1, "a"), J(2, "a"), J(3, "b"), J(4, "c"), J(5), J(6, null, { link: { kind: "chat", chatId: "9" } })], O);
  assert.deepEqual(Object.keys(r).sort(), ["a", "b"]); assert.equal(r.a.length, 2); assert.equal(r.a[0].note, undefined);
  assert.deepEqual(Object.keys(byOrder([J(1, "a"), J(3, "b")], O, "UVONYX")), ["b"], "boshqa yo'nalish ko'rinmaydi");
});
test("withOrders: mijoz, ish nomi va raqam buyurtmadan yangilanadi; o'chgan buyurtmada eskisi qoladi", () => {
  const [x, y, z] = withOrders([J(1, "a"), J(2, "c"), J(3)], O);
  assert.deepEqual([x.link.client, x.link.title, x.link.orderNumber], ["Malika", "MDF panno", "UV-1"]); assert.equal(y.link.client, "eski"); assert.equal(z.link, null);
});

const R = await import("../../frontend/src/views/orders/ripFind.js");
test("qidiruv: o'lcham (tartibi muhim emas), nom, sana; buyurtma kunlari oynasi", () => {
  const j = { name: "kovrik_logo.prn", at: "2026-12-26T12:20", w: 600, h: 400 }, f = (q, x = j) => R.ripSearch(x, q);
  for (const q of ["600 400", "600x400", "400×600", "600", "kovrik", "26.12", "logo 600"]) assert.ok(f(q), q);
  for (const q of ["600 500", "60 40", "25.12", "mdf"]) assert.ok(!f(q), q);
  assert.ok(f("40x60", { ...j, name: "kovrik_40x60.prn" }), "nomida o'lcham bo'lsa");
  assert.ok(R.inOrderDays("2026-12-03", "2026-12-10") && R.inOrderDays("2026-12-24", "2026-12-10") && !R.inOrderDays("2026-12-02", "2026-12-10") && !R.inOrderDays("2026-12-25", "2026-12-10"));
  assert.equal(R.dayGap("2027-01-01", "2026-12-30"), 2);
});
