// RIP Arxiv → Excel → «Mijozlar va to'lovlari»: mijozni chat bo'yicha ajratish, to'lov bir marta, haqiqiy .xlsx
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ExcelJS = createRequire(path.join(root, "frontend/package.json"))("exceljs");
const { clientReport, looseReport } = await import("../../frontend/src/views/rip/ripClientRows.js");
const { setPaidSince } = await import("../../frontend/src/lib/finance.js");
setPaidSince("2026-12-01"); // Pul hisobi boshlangan kun: undan keyingi belgisiz to'lov — tasdiqlanmagan
const { buildClientBook } = await import("../../frontend/src/views/rip/ripClientBook.js");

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

test("ismi bir xil ikki mijoz chat bo'yicha ajraladi, puli qo'shilmaydi", () => {
  const g = Object.fromEntries(clientReport(jobs, orders, leads).map((x) => [x.key, x]));
  assert.deepEqual(Object.keys(g).sort(), ["c:111", "c:222", "c:333", "c:444"]);
  assert.deepEqual([g["c:111"].paid, g["c:111"].sum, g["c:111"].debt, g["c:111"].pending], [6200000, 7000000, 800000, 500000]);
  assert.deepEqual([g["c:222"].paid, g["c:222"].files.length], [700000, 1]);
  assert.deepEqual([g["c:111"].username, g["c:222"].username], ["namuna_aziz", "namuna_aziz2"]);
});
test("to'lov har qanday sanada; bo'lingani belgilanadi; o'chirilgani yo'q; fayli yo'q buyurtma ko'rinadi", () => {
  const g = clientReport(jobs, orders, leads).find((x) => x.key === "c:111");
  assert.deepEqual(g.pays.map((p) => [p.day, p.amount, p.ok]), [["2026-03-02", 3000000, true], ["2026-03-02", 2000000, true], ["2026-12-18", 1200000, true], ["2026-12-20", 500000, false]]);
  assert.match(g.pays[0].note, /bo'lingan/); assert.equal(g.pays[2].note, "");
  assert.deepEqual(g.bare.map((b) => [b.ref, b.sum]), [["O2", 2800000]]);
  assert.deepEqual(g.files.map((f) => f.sum), [4200000, null]);
});
test("chati yo'q buyurtma: yagona ismga qo'shiladi va belgilanadi; ism ikkitada bo'lsa yoki telefon boshqa bo'lsa — alohida", () => {
  const gz = clientReport(jobs, orders, leads).find((x) => x.key === "c:333");
  assert.deepEqual([gz.paid, gz.pays[0].type, gz.pays[0].note], [100000, "Bank", "Ism bo'yicha qo'shildi"]);
  const amb = [...orders, { id: "o5", orderNumber: "O5", customer: "Aziz", date: "2026-12-12", agreementUzs: 50000, payments: [pay("p8", 50000, "2026-12-12", card("k5"))] }];
  const a = clientReport([...jobs, job(7, "20", ord("o5", "Aziz"))], amb, leads);
  assert.equal(a.find((x) => x.key === "n:aziz").paid, 50000);
  assert.equal(a.find((x) => x.key === "c:111").paid, 6200000);
  assert.equal(clientReport([jobs[2]], [{ ...amb[4], phone: "90 222-22-22" }], leads)[0].paid, 50000);
  const l = [{ ...leads[2], phone: "901234567" }], o = [{ ...orders[3], phone: "907654321" }];
  assert.equal(clientReport([jobs[3]], o, l)[0].paid, 0);
});
test("Pul hisobidan oldingi belgisiz to'lov tasdiqlangan hisoblanadi — qarz CRM'dagidek", () => {
  const o = [{ ...orders[3], agreementUzs: 300000, payments: [pay("a", 100000, "2026-11-20", null, "naqd"), pay("b", 50000, "2026-12-05", null, "naqd")] }];
  const g = clientReport([jobs[3]], o, leads)[0];
  assert.deepEqual([g.paid, g.pending, g.debt, g.pays.map((p) => p.ok)], [100000, 50000, 200000, [true, false]]);
});
test("buyurtmasiz mijozga bog'langan pul: to'langanga kiradi, qarzni kamaytirmaydi", () => {
  const held = [{ chatId: "111", pays: [{ src: "card", id: "h1", amount: 500000, date: "2026-12-30", type: "karta" }] }, { chatId: "999", pays: [{ amount: 1, date: "2026-12-30", type: "naqd" }] }];
  const a = clientReport(jobs, orders, leads).find((x) => x.key === "c:111"), b = clientReport(jobs, orders, leads, [], held).find((x) => x.key === "c:111");
  assert.deepEqual([b.paid - a.paid, b.held, b.debt - a.debt], [500000, 500000, 0]);
  assert.equal(b.pays.filter((p) => p.held).length, 1);
});
test("guruhli Buyurtmalar Excel'i bilan bir xil pul: summa, to'langan, qarz", async () => {
  const { custExcelRows } = await import("../../frontend/src/views/orders/custExcelRows.js");
  const { splitIndex } = await import("../../frontend/src/lib/orderPays.js");
  const rows = custExcelRows([{ name: "x", orders }], { idx: splitIndex(orders), stage: () => "", area: () => 0, title: () => "" }).filter((r) => r.kind === "order");
  const g = clientReport(jobs, orders, leads), sum = (l, k) => l.reduce((a, x) => a + x[k], 0);
  assert.deepEqual([sum(g, "sum"), sum(g, "paid"), sum(g, "debt")], [sum(rows, "sum"), sum(rows, "paid"), sum(rows, "debt")]);
});
test("birlashtirilgan nomlar (Mijozlar bazasi) bitta mijoz", () => {
  const o = [{ ...orders[3], customer: "Gulzor kafe" }];
  assert.equal(clientReport([jobs[3]], o, leads)[0].paid, 0);
  assert.equal(clientReport([jobs[3]], o, leads, [{ id: "c", key: "gulzor", aliases: ["gulzor kafe"] }])[0].paid, 100000);
});
test("haqiqiy .xlsx: rasm va avatarlar joyida, jamlar to'g'ri", async () => {
  const dir = process.env.RIP_XLSX_IMG, b = (f) => fs.readFileSync(path.join(dir, f)).toString("base64");
  const one = (tag) => Buffer.concat([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"), Buffer.from(tag)]).toString("base64");
  const groups = clientReport(jobs, orders, leads);
  const wb = buildClientBook(ExcelJS, groups, { thumb: () => ({ base64: dir ? b("thumb.png") : one("ish"), extension: "png", w: 108, h: 60 }), face: (g) => ({ base64: dir ? b(`face${g.chatId}.png`) : one(g.key), extension: "png", w: 44, h: 44 }) });
  const buf = await wb.xlsx.writeBuffer();
  if (process.env.RIP_XLSX_OUT) fs.writeFileSync(process.env.RIP_XLSX_OUT, Buffer.from(buf));
  const r = new ExcelJS.Workbook(); await r.xlsx.load(buf);
  const ws = r.getWorksheet("Mijozlar"), T = ws.rowCount, sum = (g, k) => g.reduce((a, x) => a + x[k], 0);
  assert.deepEqual([ws.getCell(T, 13).result, ws.getCell(T, 14).result, ws.getCell(T, 9).result], [sum(groups, "sum"), 7000000, 14.4]);
  let paid = 0; for (let i = 2; i < T; i++) if (typeof ws.getCell(i, 14).value === "number") paid += ws.getCell(i, 14).value;
  assert.equal(paid, 7000000); // har to'lov varaqda bir marta
  assert.equal(ws.getImages().filter((i) => i.range.tl.nativeCol === 1).length, T - 2); // avatar har qatorda
  assert.equal(ws.getImages().filter((i) => i.range.tl.nativeCol === 3).length, 5);
  // har qatordagi avatar — aynan shu mijozniki (sarlavha qatoridan boshlab)
  let k = -1;
  const own = groups.map((g) => (dir ? b(`face${g.chatId}.png`) : one(g.key)));
  const at = new Map(ws.getImages().filter((i) => i.range.tl.nativeCol === 1).map((i) => [i.range.tl.nativeRow + 1, Buffer.from(r.getImage(Number(i.imageId)).buffer).toString("base64")]));
  for (let i = 2; i < T; i++) { if (/ta fayl/.test(ws.getCell(i, 5).text)) k++; assert.equal(at.get(i), own[k], `${i}-qator avatari`); }
  assert.equal(k, groups.length - 1);
  // filtr: mijozning hamma qatorida bir xil matn, har mijozniki boshqacha; saralash yopiq, filtr ochiq
  const names = new Map();
  for (let i = 2, c = -1; i < T; i++) { if (/ta fayl/.test(ws.getCell(i, 5).text)) c++; const t = ws.getCell(i, 2).text; assert.equal(names.get(t) ?? c, c); names.set(t, c); }
  assert.equal(names.size, groups.length);
  assert.deepEqual([ws.sheetProtection.sheet, ws.sheetProtection.autoFilter, ws.sheetProtection.sort], [true, true, undefined]);
  assert.equal(ws.getCell(3, 5).protection.locked, false);
});
test("rasmlar: har biri bitta qator ichida; ketma-ket bir xil avatar o'ziniki bo'lib qoladi", async () => {
  const { picBook } = await import("../../frontend/src/views/rip/ripPics.js");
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

const D = ["2026-12-01", "2026-12-31"], by = (l) => Object.fromEntries(l.map((g) => [g.key, g]));
const tg = (p, chatId) => ({ ...p, chatId });
test("akkaunt asos: buyurtmada qanday nom yozilganidan qat'i nazar pul va RIP bitta akkauntda", () => {
  const o = [{ id: "a", orderNumber: "A", customer: "banner 3x2", date: "2026-12-05", agreementUzs: 900000, payments: [tg(pay("1", 900000, "2026-12-05", card("x")), "444")] },
    { id: "b", orderNumber: "B", customer: "stiker zakaz", date: "2026-11-05", agreementUzs: 100000, payments: [tg(pay("2", 100000, "2026-11-05", card("y")), "444")] }];
  const l = clientReport([jobs[4], job(8, "21", ord("a", "banner 3x2"))], o, leads, [], [], { range: D }), g = by(l)["c:444"];
  assert.equal(l.length, 1);
  assert.deepEqual([g.name, g.files.length, g.pays.length, g.paid, g.sum, g.debt, g.inRange], ["Orzu", 2, 2, 1000000, 1000000, 0, 900000]);
});
test("puli bor, RIP fayli yo'q akkaunt ham chiqadi; davrdan tashqaridagisi chiqmaydi", () => {
  const o = [{ id: "a", orderNumber: "A", customer: "x", date: "2026-12-05", agreementUzs: 5, payments: [tg(pay("1", 5, "2026-12-05", card("x")), "801")] }, { id: "b", orderNumber: "B", customer: "y", date: "2026-10-05", agreementUzs: 7, payments: [tg(pay("2", 7, "2026-10-05", card("y")), "802")] },
    { id: "c", orderNumber: "C", customer: "chatsiz", date: "2026-12-05", agreementUzs: 9, payments: [pay("3", 9, "2026-12-09", card("z"))] }];
  const held = [{ chatId: "803", name: "Nodira", pays: [{ amount: 11, date: "2026-12-30", type: "naqd" }] }];
  const g = by(clientReport([jobs[4]], o, leads, [], held, { range: D, names: { 801: { name: "Sardor", username: "sardor_x" } } }));
  assert.deepEqual(Object.keys(g).sort(), ["c:444", "c:801", "c:803", "n:chatsiz"]);
  assert.deepEqual([g["c:801"].name, g["c:801"].username, g["c:801"].paid, g["c:803"].name, g["c:803"].paid, g["n:chatsiz"].paid], ["Sardor", "sardor_x", 5, "Nodira", 11, 9]);
});
test("bitta buyurtmaga ikki akkauntdan to'lov: har pul o'z akkauntida bir marta, qarz bitta", () => {
  const o = [{ id: "a", orderNumber: "A", customer: "Gulzor", leadId: "l3", date: "2026-12-05", agreementUzs: 1000, payments: [tg(pay("1", 600, "2026-12-05", card("x")), "333"), tg(pay("2", 300, "2026-11-06", card("y")), "901")] }];
  const g = by(clientReport([job(9, "10", ord("a", "Gulzor"))], o, leads, [], [], { range: D }));
  assert.deepEqual([g["c:333"].paid, g["c:333"].debt, g["c:901"].paid, g["c:901"].debt, g["c:901"].inRange], [600, 100, 300, 0, 0]);
  assert.match(g["c:901"].pays[0].note, /Boshqa mijoz/);
});
test("bog'lanmaganlar varaqda ko'rinadi, mijozlar jamiga kirmaydi", async () => {
  const open = [{ src: "card", id: "q", amount: 450000, date: "2026-12-07", type: "karta", card: "8421", text: "=1+1" }, { src: "cash", id: "w", amount: 1, date: "2026-11-01", type: "naqd" }];
  const groups = clientReport(jobs, [...orders, { id: "z", orderNumber: "Z", customer: "z", date: "2026-12-05", agreementUzs: 5, payments: [tg(pay("1", 5, "2026-12-05", card("x")), "801")] }], leads, [], [], { range: D });
  const loose = looseReport(jobs, open, D, 3), wb = buildClientBook(ExcelJS, groups, { loose, range: D });
  const r = new ExcelJS.Workbook(); await r.xlsx.load(await wb.xlsx.writeBuffer());
  const ws = r.getWorksheet("Mijozlar"), T = []; for (let i = 1; i <= ws.rowCount; i++) T.push([2, 5, 12, 14].map((c) => ws.getCell(i, c).text));
  const J = T.findIndex((x) => x[0] === "Jami"), all = T.map((x) => x.join("|")).join("\n");
  assert.equal(ws.getCell(J + 1, 14).result, groups.reduce((a, g) => a + g.paid, 0));
  assert.match(T[1][0], /01\.12\.2026–31\.12\.2026.*1 ta RIP fayl, 1 ta kirim \(450 000 so'm\)/);
  assert.ok(T.slice(J).some((x) => x[1] === "f6.prn" && x[0] === "Bog'lanmagan") && T.slice(J).some((x) => x[2] === "=1+1" && x[3] === "450000"));
  assert.match(all, /RIP fayl bog'lanmagan/); assert.match(all, /To'lov bog'lanmagan/); assert.match(all, /kirmagan fayllar: 3 ta/);
  assert.equal(ws.autoFilter.to?.row ?? Number(String(ws.autoFilter).match(/(\d+)$/)[1]), J);
  const no = buildClientBook(ExcelJS, groups, { loose: looseReport(jobs, null, D), range: D, heldKnown: false }); let t = ""; no.getWorksheet("Mijozlar").eachRow((x) => { t += x.getCell(2).text; });
  assert.match(t, /faqat rahbar ko'radi/);
  if (process.env.RIP_LOOSE_OUT) fs.writeFileSync(process.env.RIP_LOOSE_OUT, Buffer.from(await wb.xlsx.writeBuffer()));
});
