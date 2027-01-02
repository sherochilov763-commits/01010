// «Mijoz bo'yicha» faqat yanvardan: dekabr ko'rinmaydi, lekin puli dekabrda, fayli yanvarda bo'lgan ish yo'qolmaydi
import test from "node:test";
import assert from "node:assert/strict";
import { CUST_FROM, collectedFrom, custDay } from "../../frontend/src/views/orders/custFrom.js";
test("buyurtma kuni: yanvar ko'rinadi, dekabr yo'q, yanvarda fayli chiqqan dekabr buyurtmasi fayl kuni bilan", () => {
  assert.equal(CUST_FROM, "2027-01-01");
  assert.equal(custDay({ date: "2027-01-01" }, []), "2027-01-01");
  assert.equal(custDay({ date: "2026-12-31" }, []), ""); assert.equal(custDay({}, null), "");
  assert.equal(custDay({ date: "2026-12-28" }, [{ at: "2026-12-29T10:00" }, { at: "2027-02-03T10:00" }, { at: "2027-01-05T10:00" }]), "2027-01-05");
  assert.equal(custDay({ date: "2026-12-28" }, [{ at: "2027-01-05T10:00", brak: true }, { at: "2027-01-05T10:00", namuna: true }, { at: "2027-01-05T10:00", qayta: true }]), "");
});
test("yig'ilganlar: eski fayl yo'q; eski pul faqat yangi fayl bilan; asl ro'yxat o'zgarmaydi", () => {
  const f = (at) => ({ id: at, at }), p = (date) => ({ id: date, date });
  const src = [{ chatId: "1", files: [f("2026-12-30T10:00")], pays: [p("2026-12-30")] }, { chatId: "2", files: [f("2026-12-30T10:00"), f("2027-01-04T10:00")], pays: [p("2026-12-20")] }, { chatId: "3", files: [f("2026-12-31T10:00")], pays: [p("2026-12-31"), p("2027-01-02")] }], copy = structuredClone(src);
  const r = collectedFrom(src);
  assert.deepEqual(r.map((c) => [c.chatId, c.files.map((x) => x.at), c.pays.map((x) => x.date)]), [["2", ["2027-01-04T10:00"], ["2026-12-20"]], ["3", [], ["2027-01-02"]]]);
  assert.deepEqual(src, copy); assert.deepEqual(collectedFrom(null), []);
});
