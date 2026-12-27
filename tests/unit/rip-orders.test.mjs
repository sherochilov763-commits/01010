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
