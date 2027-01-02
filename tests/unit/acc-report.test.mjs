// Pul → Kirimlar → «Akkauntlar va PRN» Exceli: Telegram akkaunt asos, har pul bir marta, hisob buyurtma oynasi bilan bir xil, haqiqiy .xlsx
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ExcelJS = createRequire(path.join(root, "frontend/package.json"))("exceljs");
const { accReport } = await import("../../frontend/src/lib/accRows.js");
const { setPaidSince } = await import("../../frontend/src/lib/finance.js");
setPaidSince("2026-12-01"); // Pul hisobi boshlangan kun: undan keyingi belgisiz to'lov — tasdiqlanmagan
const { buildAccBook, periodName } = await import("../../frontend/src/lib/accBook.js");
const { picBook } = await import("../../frontend/src/lib/xlsxPics.js");

const job = (id, day, link, x = {}) => ({ id, name: `f${id}.prn`, at: `2026-12-${day}T11:20`, w: 2400, h: 1200, m2: 2.88, dpi: "720x900", line: "UVIXPRINT", link, ...x });
const ord = (orderId, client) => ({ kind: "order", orderId, client, orderNumber: orderId.toUpperCase() });
const card = (ref) => ({ by: "card", ref }), pay = (id, amount, date, fact, paymentType = "karta") => ({ id, amount, date, paymentType, ...(fact ? { fact } : {}) });
const leads = [
  { id: "l1", customer: "Aziz", telegramChatId: "111", telegramUsername: "@namuna_aziz", phone: "+998 90 111 11 11" },
  { id: "l2", customer: "Aziz", telegramChatId: "222", telegramUsername: "namuna_aziz2", phone: "+998 90 222 22 22" },
  { id: "l3", customer: "Gulzor", telegramChatId: "333" },
];
const orders = [
  { id: "o1", orderNumber: "O1", customer: "Aziz", leadId: "l1", date: "2026-12-10", agreementUzs: 4200000, payments: [pay("p1", 3000000, "2026-03-02", card("k1")), pay("p2", 1200000, "2026-12-18", { by: "cash" }, "naqd")] },
  { id: "o2", orderNumber: "O2", customer: "Aziz", leadId: "l1", date: "2026-12-11", title: "Menyu", agreementUzs: 2800000, payments: [pay("p3", 2000000, "2026-03-02", card("k1")), pay("p4", 500000, "2026-12-20", null), { ...pay("p5", 9, "2026-12-20", card("k9")), deletedAt: "x" }] },
  { id: "o3", orderNumber: "O3", customer: "Aziz", leadId: "l2", date: "2026-12-12", agreementUzs: 700000, payments: [pay("p6", 700000, "2026-12-12", card("k2"))] },
  { id: "o4", orderNumber: "O4", customer: "gulzor", date: "2026-12-12", agreementUzs: 100000, payments: [pay("p7", 100000, "2026-12-12", { by: "bank" }, "bank")] },
];
const jobs = [job(1, "14", ord("o1", "Aziz")), job(2, "15", ord("o1", "Aziz")), job(3, "16", { kind: "chat", chatId: "222", client: "Aziz" }), job(4, "17", { kind: "chat", chatId: "333", client: "Gulzor" }), job(5, "18", { kind: "chat", chatId: "444", client: "Orzu", username: "namuna_orzu" }), job(6, "19", null)];

const D = ["2026-12-01", "2026-12-31"], tg = (p, chatId) => ({ ...p, chatId });
const rep = (x = {}) => accReport({ jobs, orders, leads, range: D, ...x }), by = (r) => Object.fromEntries(r.accounts.map((g) => [g.key, g]));

test("ismi bir xil ikki akkaunt chat bo'yicha ajraladi, puli qo'shilmaydi", () => {
  const g = by(rep());
  assert.deepEqual(Object.keys(g).sort(), ["c:111", "c:222", "c:333", "c:444"]);
  assert.deepEqual([g["c:111"].paid, g["c:111"].sum, g["c:111"].debt], [6200000, 7000000, 800000]);
  assert.deepEqual([g["c:222"].paid, g["c:222"].files.length], [700000, 1]);
  assert.deepEqual([g["c:111"].username, g["c:222"].username], ["namuna_aziz", "namuna_aziz2"]);
});
test("to'lov har qanday sanada; bo'lingani belgilanadi; tasdiqlanmagani sanalmaydi; o'chirilgani yo'q; PRN'i yo'q ish ham ko'rinadi", () => {
  const [a, b] = by(rep())["c:111"].list;
  assert.deepEqual([a.number, a.files.length, a.pays.map((p) => [p.date, p.amount, p.waiting])], ["O1", 2, [["2026-03-02", 3000000, false], ["2026-12-18", 1200000, false]]]);
  assert.deepEqual(a.pays[0].split, { total: 5000000, n: 2, ids: ["o1", "o2"] });
  assert.deepEqual([b.label, b.files.length, b.paid, b.pays.map((p) => p.waiting)], ["11-dekabr, Menyu", 0, 2000000, [false, true]]);
});
test("chati yo'q buyurtma: yagona ismga qo'shiladi va belgilanadi; ism ikkitada bo'lsa yoki telefon boshqa bo'lsa — alohida", () => {
  const gz = by(rep())["c:333"];
  assert.deepEqual([gz.paid, gz.list[0].guess, gz.list[0].pays[0].name], [100000, true, "Bank"]);
  const o5 = { id: "o5", orderNumber: "O5", customer: "Aziz", date: "2026-12-12", agreementUzs: 50000, payments: [pay("p8", 50000, "2026-12-12", card("k5"))] };
  const a = by(rep({ orders: [...orders, o5], jobs: [...jobs, job(7, "20", ord("o5", "Aziz"))] }));
  assert.deepEqual([a["n:aziz"].paid, a["c:111"].paid], [50000, 6200000]);
  assert.equal(by(rep({ jobs: [jobs[2]], orders: [{ ...o5, phone: "90 222-22-22" }] }))["c:222"].paid, 50000);
  assert.equal(by(rep({ jobs: [jobs[3]], orders: [{ ...orders[3], phone: "907654321" }], leads: [{ ...leads[2], phone: "901234567" }] }))["c:333"].paid, 0);
});
test("birlashtirilgan nomlar (Mijozlar bazasi) bitta akkaunt; Pul hisobidan oldingi belgisiz to'lov — tasdiqlangan", () => {
  const o = [{ ...orders[3], customer: "Gulzor kafe", agreementUzs: 300000, payments: [pay("a", 100000, "2026-11-20", null, "naqd"), pay("b", 50000, "2026-12-05", null, "naqd")] }];
  assert.equal(by(rep({ jobs: [jobs[3]], orders: o }))["c:333"].paid, 0);
  const g = by(rep({ jobs: [jobs[3]], orders: o, profiles: [{ id: "c", key: "gulzor", aliases: ["gulzor kafe"] }] }))["c:333"];
  assert.deepEqual([g.paid, g.debt], [100000, 200000]);
});
test("akkaunt asos: buyurtmada qanday nom yozilganidan qat'i nazar pul va PRN bitta akkauntda", () => {
  const o = [{ id: "a", orderNumber: "A", customer: "banner 3x2", date: "2026-12-05", agreementUzs: 900000, payments: [tg(pay("1", 900000, "2026-12-05", card("x")), "444")] },
    { id: "b", orderNumber: "B", customer: "stiker zakaz", date: "2026-12-06", agreementUzs: 100000, payments: [tg(pay("2", 100000, "2026-11-05", card("y")), "444")] }];
  const r = rep({ jobs: [jobs[4], job(8, "21", ord("a", "banner 3x2"))], orders: o }), g = r.accounts[0];
  assert.equal(r.accounts.length, 1);
  assert.deepEqual([g.name, g.files.length, g.list.length, g.paid, g.sum, g.debt, r.total.inRange], ["Orzu", 2, 3, 1000000, 1000000, 0, 900000]);
});
test("puli bor, PRN'i yo'q akkaunt ham chiqadi; davrdan tashqaridagisi chiqmaydi; eski qarz jim qolmaydi", () => {
  const mk = (id, c, date, sum, pays) => ({ id, orderNumber: id, customer: c, date, agreementUzs: sum, payments: pays });
  const o = [mk("a", "x", "2026-12-05", 5, [tg(pay("1", 5, "2026-12-05", card("x")), "801")]), mk("b", "y", "2026-10-05", 7, [tg(pay("2", 7, "2026-10-05", card("y")), "802")]), mk("c", "chatsiz", "2026-12-05", 9, [pay("3", 9, "2026-12-09", card("z"))]), mk("d", "x", "2026-10-01", 50, [tg(pay("4", 20, "2026-10-05", card("q")), "801")])];
  const held = [{ chatId: "803", name: "Nodira", pays: [{ id: "h", amount: 11, date: "2026-12-30", type: "naqd" }] }], r = rep({ jobs: [jobs[4]], orders: o, held, names: { 801: { name: "Sardor", username: "sardor_x" } } }), g = by(r);
  assert.deepEqual(Object.keys(g).sort(), ["c:444", "c:801", "c:803", "n:chatsiz"]);
  assert.deepEqual([g["c:801"].name, g["c:801"].username, g["c:801"].paid, g["c:801"].oldDebt, g["c:803"].name, g["c:803"].paid, r.total.free], ["Sardor", "sardor_x", 5, 30, "Nodira", 11, 11]);
  assert.deepEqual([r.noMoney.map((a) => a.key), r.noPrn.map((a) => a.key).sort()], [["c:444"], ["c:801", "c:803", "n:chatsiz"]]);
});
test("bitta buyurtmaga ikki akkauntdan to'lov: har pul o'z akkauntida bir marta, qarz bitta", () => {
  const o = [{ id: "a", orderNumber: "A", customer: "Gulzor", leadId: "l3", date: "2026-12-05", agreementUzs: 1000, payments: [tg(pay("1", 600, "2026-12-05", card("x")), "333"), tg(pay("2", 300, "2026-11-06", card("y")), "901")] }];
  const r = rep({ jobs: [job(9, "10", ord("a", "Gulzor"))], orders: o }), g = by(r);
  assert.deepEqual([g["c:333"].paid, g["c:333"].debt, g["c:333"].list[0].outside, g["c:901"].paid, g["c:901"].debt, r.total.paid], [600, 100, 300, 300, 0, 900]);
  assert.equal(g["c:901"].list[0].pays[0].other, "A");
});
test("guruhli Buyurtmalar Excel'i bilan bir xil pul; hisob buyurtma oynasidagidek", async () => {
  const { custExcelRows } = await import("../../frontend/src/views/orders/custExcelRows.js");
  const { splitIndex } = await import("../../frontend/src/lib/orderPays.js");
  const rows = custExcelRows([{ name: "x", orders }], { idx: splitIndex(orders), stage: () => "", area: () => 0, title: () => "" }).filter((r) => r.kind === "order"), sum = (k) => rows.reduce((a, x) => a + x[k], 0), t = rep().total;
  assert.deepEqual([t.sum, t.paid, t.debt], [sum("sum"), sum("paid"), sum("debt")]);
  const { orderMoney } = await import("../../frontend/src/lib/orderMoney.js");
  const o = [{ ...orders[0], printRate: 5, printUsd: 12000, areaEst: 5, matHas: { at: "x" } }, { ...orders[1], printRate: 5, printUsd: 12000, areaEst: 2, matNone: { at: "x" } }, { ...orders[2], printRate: 5, printUsd: 12000, areaEst: 1, materialSum: 90000, matHas: { at: "x" } }];
  const g = by(rep({ orders: o, jobs: [...jobs, job(9, "20", ord("o3", "Aziz"))] }));
  assert.deepEqual(g["c:111"].list[0].m, orderMoney(o[0], { area: 5.76 })); // aniq kvadrat, material kutilyapti
  assert.deepEqual([g["c:111"].list[0].m.diff, g["c:111"].list[1].m.approx, g["c:222"].list[0].m.done], [0.76, true, true]);
});
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", one = (tag) => Buffer.concat([Buffer.from(PNG, "base64"), Buffer.from(tag)]).toString("base64");
test("haqiqiy .xlsx: formulalar saqlangan natijaga teng, rasm o'z qatorida, bog'lanmaganlar ham bor", async () => {
  const o = [{ ...orders[0], printRate: 5, printUsd: 12000, areaEst: 5, materialSum: 300000, matHas: { at: "x" } }, { ...orders[1], printRate: 5, printUsd: 12000, areaEst: 2 }, { ...orders[2], printRate: 5, printUsd: 12000, matNone: { at: "x" } }, orders[3]];
  const open = [{ src: "card", id: "q", amount: 450000, date: "2026-12-07", type: "karta", card: "8421", text: "=1+1" }, { src: "cash", id: "w", amount: 1, date: "2026-11-01", type: "naqd" }, { src: "card", id: "v", amount: 0, cur: "USD", curAmount: 20, date: "2026-12-08", type: "karta" }];
  const held = [{ chatId: "222", pays: [{ id: "h", amount: 50000, date: "2026-12-30", type: "naqd" }] }];
  const r = rep({ orders: o, jobs: [...jobs, job(9, "20", ord("o3", "Aziz")), job(10, "20", null, { brak: true })], open, held, transactions: [{ id: "t", category: "Material", relatedOrderId: "o2", amount: 100000 }] });
  const wb = buildAccBook(ExcelJS, r, { thumb: (j) => ({ base64: one(`ish${j.id}`), extension: "png", w: 96, h: 56 }), face: (g) => ({ base64: one(g.key), extension: "png", w: 44, h: 44 }) });
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  if (process.env.ACC_XLSX_OUT) fs.writeFileSync(process.env.ACC_XLSX_OUT, buf);
  const back = new ExcelJS.Workbook(); await back.xlsx.load(buf);
  assert.deepEqual(back.worksheets.map((w) => w.name), ["Akkauntlar", "Puli bog'lanmagan PRN", "PRNi yo'q pul"]);
  // Har formulani o'zimiz hisoblaymiz: Excel qayta hisoblaganda ham shu son chiqadi
  let n = 0;
  for (const ws of back.worksheets) {
    const val = (a) => { const v = ws.getCell(a).value; return v && typeof v === "object" && "formula" in v ? ev(v.formula) : typeof v === "number" ? v : 0; };
    const ev = (fm) => {
      const SUM = (...l) => l.flat().reduce((a, x) => a + x, 0), N = (x) => x, ROUND = (x, d) => Math.round(x * 10 ** d + 1e-7) / 10 ** d, MAX = Math.max;
      const js = fm.replace(/([A-Z])(\d+):\1(\d+)/g, (_, c, a, b) => `[${Array.from({ length: b - a + 1 }, (_x, i) => val(c + (Number(a) + i))).join(",")}]`).replace(/\b([A-Z]\d+)\b/g, (_, a) => `(${val(a)})`);
      return new Function("SUM", "N", "ROUND", "MAX", `return ${js}`)(SUM, N, ROUND, MAX);
    };
    ws.eachRow((row) => row.eachCell((c) => { if (c.value?.formula) { n++; assert.ok(Math.abs(ev(c.value.formula) - (c.value.result || 0)) < 0.006, `${ws.name}!${c.address} =${c.value.formula}: ${ev(c.value.formula)} ≠ ${c.value.result}`); } }));
    for (const i of ws.getImages()) { const { tl, br } = i.range; assert.ok(tl.nativeRow === br.nativeRow || (br.nativeRow === tl.nativeRow + 1 && !br.nativeRowOff && !tl.nativeRowOff)); // o'z qatoridan chiqmaydi
      assert.equal(i.range.tl.nativeCol, i.range.br.nativeCol); }
  }
  assert.ok(n > 30);
  const text = (ws) => { const l = []; ws.eachRow((row, i) => l.push([i, ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((c) => row.getCell(c).text)].join("|"))); return l; };
  const A = back.worksheets[0], t1 = text(A), last = t1.find((x) => x.includes("|Jami: "));
  const R = Number(last.split("|")[0]);
  assert.deepEqual([6, 7, 8].map((c) => A.getCell(R, c).result), [r.total.sum, r.total.paid, r.total.debt]);
  assert.equal(A.getCell(R, 5).result, 25.92 - 8.64 + 0); // bog'langan 6 ta PRN: 17.28
  assert.match(t1.join("\n"), /material hali kutilyapti|kutilyapti/); assert.match(t1.join("\n"), /taxminan 2 m²/); assert.match(t1.join("\n"), /taxmin 5 edi, farqi \+0,76 m²/); assert.match(t1.join("\n"), /bog'langan rasxoddan/); assert.match(t1.join("\n"), /hali tasdiqlanmagan/);
  // har akkaunt avatari o'z qatorida, har PRN rasmi o'z fayli yonida
  const at = (col) => A.getImages().filter((i) => i.range.tl.nativeCol === col).map((i) => [A.getCell(i.range.tl.nativeRow + 1, 1).text, Buffer.from(back.getImage(Number(i.imageId)).buffer).subarray(Buffer.from(PNG, "base64").length).toString()]);
  const keyName = Object.fromEntries(r.accounts.map((g) => [g.key, g.name]));
  assert.equal(at(0).length, r.accounts.length); for (const [nm, k] of at(0)) assert.ok(nm.startsWith(keyName[k]), nm + k);
  for (const [nm, k] of at(1)) assert.equal(nm, `f${k.slice(3)}.prn`);
  const t2 = text(back.worksheets[1]).join("\n"), t3 = text(back.worksheets[2]).join("\n");
  assert.match(t2, /Orzu/); assert.match(t2, /Akkaunti noma'lum/); assert.match(t2, /f6\.prn/); assert.match(t2, /kirmagan: 1 ta fayl/); assert.doesNotMatch(t2, /Gulzor/);
  assert.match(t3, /Egasi noma'lum/); assert.match(t3, /=1\+1/); assert.match(t3, /20 USD, so'm jamiga kirmaydi/);
  assert.equal(periodName(D), "dekabr 2026");
});
test("rasmlar: har biri bitta qator ichida; ketma-ket bir xil avatar o'ziniki bo'lib qoladi", async () => {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("x"), { reg, put } = picBook(wb, ws);
  const px = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const pic = (tag) => ({ base64: Buffer.concat([Buffer.from(px, "base64"), Buffer.from(tag)]).toString("base64"), extension: "png", w: 44, h: 44 });
  const seq = ["A", "A", "A", "ish1", "B", "B", "ish2", "A", "B", "B", "B", "A"], faces = { A: reg(pic("A"), true), B: reg(pic("B"), true) };
  seq.forEach((k, i) => put(faces[k] || reg(pic(k)), 2, i + 2, 8, 93));
  const r = new ExcelJS.Workbook(); await r.xlsx.load(await wb.xlsx.writeBuffer());
  const got = r.getWorksheet("x").getImages().sort((a, b) => a.range.tl.nativeRow - b.range.tl.nativeRow);
  assert.deepEqual(got.map((i) => Buffer.from(r.getImage(Number(i.imageId)).buffer).subarray(Buffer.from(px, "base64").length).toString()), seq);
  for (const i of got) { assert.equal(i.range.tl.nativeRow, i.range.br.nativeRow); assert.equal(i.range.tl.nativeCol, i.range.br.nativeCol); assert.equal(i.range.editAs, "twoCell"); }
});

