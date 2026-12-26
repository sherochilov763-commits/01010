// Haqiqiy server + soxta Telegram: uzilishda xabar yo'qolmaydi, tugma bilan vazifa belgilanadi, xodimga ortiqcha ma'lumot bormaydi
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const Database = createRequire(path.join(ROOT, "backend/package.json"))("better-sqlite3");
const PORT = 4800 + Math.floor(Math.random() * 45), TG = PORT + 50, B = `http://127.0.0.1:${PORT}`;
let srv, fake, dir, admin, op, des; const tg = { down: false, sent: [], updates: [], other: [], n: 0 };
const call = async (m, u, b, t) => { const r = await fetch(B + u, { method: m, headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: b === undefined ? undefined : JSON.stringify(b) }); let d = null; try { d = await r.json(); } catch { /* */ } return { status: r.status, data: d }; };
const kv = async (k, t) => JSON.parse((await call("GET", `/api/kv/${k}`, undefined, t)).data.value || "[]");
const put = (k, v) => call("PUT", `/api/kv/${k}`, { value: JSON.stringify(v) }, admin);
const until = async (fn, ms = 26000) => { const e = Date.now() + ms; while (Date.now() < e) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 200)); } return null; };
before(async () => {
  fake = http.createServer((q, r) => { let s = ""; q.on("data", (c) => { s += c; }); q.on("end", () => {
    const m = q.url.split("/").pop(), b = (() => { try { return JSON.parse(s); } catch { return {}; } })();
    if (m === "sendMessage" && tg.down) { q.socket.destroy(); return; }
    let result = true;
    if (m === "sendMessage") { tg.sent.push(b); result = { message_id: tg.sent.length }; } else if (m === "getUpdates") { result = tg.updates.splice(0); } else if (m === "getMe") result = { username: "x_bot" }; else tg.other.push([m, b]);
    setTimeout(() => { r.setHeader("content-type", "application/json"); r.end(JSON.stringify({ ok: true, result })); }, m === "getUpdates" && !result.length ? 200 : 0);
  }); }).listen(TG);
  dir = mkdtempSync(path.join(tmpdir(), "uvix-tg-"));
  srv = spawn(process.execPath, ["server.js"], { cwd: path.join(ROOT, "backend"), env: { ...process.env, PORT: String(PORT), DB_PATH: path.join(dir, "uvix.db"), TELEGRAM_API_BASE: `http://127.0.0.1:${TG}`, UVIX_TASK_NOTIFY_MS: "400", UVIX_JOBS_MS: "0", BUSINESS_BOT_DISABLED: "1" }, stdio: "ignore" });
  await until(async () => { try { return (await fetch(`${B}/api/health`)).ok; } catch { return false; } });
  const a = await call("POST", "/api/auth/bootstrap", { name: "Rahbar", pin: "482193" }); admin = a.data.token;
  await put("uvix:employees", [{ id: a.data.employee.id, name: "Rahbar", role: "admin" }, { id: "op1", name: "Ali", role: "operator", pin: "5555" }, { id: "ds1", name: "Kamola", role: "designer", pin: "6666" }]);
  op = (await call("POST", "/api/auth/login", { employeeId: "op1", pin: "5555" })).data.token; des = (await call("POST", "/api/auth/login", { employeeId: "ds1", pin: "6666" })).data.token;
  await put("uvix:settings", { telegramBotToken: "1:x" });
  const db = new Database(path.join(dir, "uvix.db")); db.prepare("INSERT OR REPLACE INTO kv_store (key, value) VALUES ('uvix:staffTg', ?)").run(JSON.stringify({ ds1: { chatId: "77" } })); db.close();
  await put("uvix:orders", [{ id: "o1", orderNumber: "UV-1", customer: "Mijoz", subcategory: "UVIXPRINT", date: "2026-12-20", agreementUzs: 1000000, payments: [], createdBy: "Ali", prodStage: "design", photos: [{ id: "p", filename: "aaaaaaaaaaaaaaaaaaaaaaaa.jpg", uploadedBy: "Ali" }, { id: "q", filename: "bbbbbbbbbbbbbbbbbbbbbbbb.jpg", uploadedBy: "Rahbar" }] }]);
  await new Promise((r) => setTimeout(r, 900)); // birinchi tekshiruv — eski vazifalar «yuborilgan»
});
after(() => { srv?.kill(); fake?.close(); fake?.closeAllConnections?.(); try { rmSync(dir, { recursive: true, force: true }); } catch { /* */ } });

test("uzilishda vazifa xabari navbatda turadi va tiklangach BIR marta boradi; tugma bilan boshlanib tugaydi", async () => {
  tg.down = true;
  const o = await kv("uvix:orders", admin);
  o[0].design = { status: "new", statusAt: new Date().toISOString(), assigneeId: "ds1" };
  await call("POST", "/api/kv/uvix:orders/merge", { upserts: [{ item: o[0] }] }, admin);
  await new Promise((r) => setTimeout(r, 1500)); assert.equal(tg.sent.length, 0);
  tg.down = false;
  const msg = await until(() => tg.sent.find((x) => /yangi vazifa/.test(x.text)));
  assert.ok(msg, "xabar yetib bordi"); assert.equal(msg.chat_id, "77");
  await new Promise((r) => setTimeout(r, 1200)); assert.equal(tg.sent.filter((x) => /yangi vazifa/.test(x.text)).length, 1);
  const data = msg.reply_markup.inline_keyboard[0][0].callback_data; assert.equal(data, "tb:t:s:o:o1:d");
  const press = (d, chat = 77) => tg.updates.push({ update_id: ++tg.n, callback_query: { id: `c${tg.n}`, from: { id: chat }, data: d, message: { message_id: 1, text: "Vazifa", chat: { id: chat, type: "private" } } } });
  const status = async () => (await kv("uvix:orders", admin))[0].design.status;
  press(data, 99); await until(() => tg.other.find(([m]) => m === "answerCallbackQuery"), 5000); assert.equal(await status(), "new", "ulanmagan odam belgilay olmaydi");
  press(data); assert.ok(await until(async () => (await status()) === "in_progress", 6000));
  press("tb:t:q:o:o1:d"); press("tb:t:d:o:o1:d"); assert.ok(await until(async () => (await status()) === "done", 6000));
  assert.ok((await kv("uvix:audit", admin)).some((x) => x.who === "Kamola" && /dizayn — Tugallandi/.test(x.what)));
});
test("operatorga boshqalarning rasxodi, oylik va jurnal bormaydi; yozganda ular o'chmaydi", async () => {
  const T = (id, category, x) => ({ id, type: "chiqim", date: "2026-12-20", category, amount: 1000, line: "UVIXPRINT", createdBy: "Rahbar", note: "sir", ...x });
  await put("uvix:transactions", [T("oylik", "Xodimlar", { subcategory: "Oylik" }), T("umumiy", "Ijara", { line: "common" }), T("mat", "Material", { relatedOrderId: "o1" }), T("brak", "Brak", { relatedOrderId: "o1", amount: 70 }), T("ozi", "Logistika", { createdBy: "Ali" })]);
  const see = await kv("uvix:transactions", op);
  assert.deepEqual(see.map((x) => [x.id, x.amount]), [["mat", 0], ["brak", 70], ["ozi", 1000]]); assert.ok(!JSON.stringify(see.slice(0, 2)).includes("sir"));
  const r = await call("POST", "/api/kv/uvix:transactions/merge", { upserts: [{ item: T("yangi", "Logistika", { createdBy: "Ali" }), at: "start" }, { item: { ...see[0], amount: 5 } }] }, op);
  assert.ok(!r.data.value.includes("oylik") && !r.data.value.includes("sir\",\"subcategory"));
  await call("PUT", "/api/kv/uvix:transactions", { value: JSON.stringify(await kv("uvix:transactions", op)) }, op);
  const all = Object.fromEntries((await kv("uvix:transactions", admin)).map((x) => [x.id, x]));
  assert.deepEqual(Object.keys(all).sort(), ["brak", "mat", "oylik", "ozi", "umumiy", "yangi"]); assert.equal(all.mat.amount, 1000); assert.equal(all.mat.note, "sir");
  assert.ok((await kv("uvix:audit", op)).every((x) => x.who === "Ali")); assert.equal((await call("GET", "/api/kv/uvix:transactions", undefined, des)).status, 403);
});
test("rasm: faqat yuklagan yoki rahbar o'chiradi, jurnalga yoziladi; RIP rasmi hech qachon", async () => {
  const up = path.join(dir, "uploads"), A = "aaaaaaaaaaaaaaaaaaaaaaaa.jpg", Q = "bbbbbbbbbbbbbbbbbbbbbbbb.jpg", R = "ripcccccccccccccccccccccccc.jpg";
  for (const n of [A, Q, R]) writeFileSync(path.join(up, n), "x");
  const db = new Database(path.join(dir, "uvix.db")); db.prepare("INSERT INTO rip_jobs (ukey, skey, name, at, created_at, thumb) VALUES ('u','s','n','t','c',?)").run(R); db.close();
  const del = (n, t) => call("DELETE", `/api/photos/${n}`, undefined, t).then((x) => x.status);
  assert.equal(await del(Q, op), 403); assert.equal(await del(R, op), 403); assert.equal(await del(R, admin), 403); assert.equal(await del(A, op), 200);
  assert.deepEqual([A, Q, R].map((n) => existsSync(path.join(up, n))), [false, true, true]);
  const f = new FormData(); f.append("photos", new Blob([Buffer.from("x")], { type: "image/jpeg" }), "a.jpg");
  const own = (await (await fetch(`${B}/api/photos/upload`, { method: "POST", headers: { authorization: `Bearer ${admin}` }, body: f })).json()).photos[0].filename;
  assert.equal(await del(own, op), 403); assert.equal(await del(own, admin), 200);
  const a = await kv("uvix:audit", admin); assert.equal(a.filter((x) => /Rasm o'chirildi: UV-1/.test(x.what) && x.who === "Ali").length, 1);
});
