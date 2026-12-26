// Telegram navbati va vazifa tugmalari
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const breq = createRequire(new URL("../../backend/package.json", import.meta.url));
const { createOutbox, isTransient } = breq("./tg-outbox.js");
const { createTaskButtons, keyboard } = breq("./task-buttons.js");

test("navbat: uzilishda turadi, tiklansa bir marta ketadi; 403 — tashlanadi; 12 soatdan eskisi — yo'q", async () => {
  const kv = {}, sent = [], stuck = [], forb = []; let t = Date.parse("2026-12-27T10:00:00Z"), fail = new TypeError("fetch failed");
  const o = createOutbox({ read: (k, d) => kv[k] ?? d, write: (k, v) => { kv[k] = structuredClone(v); }, now: () => t, onStuck: (n) => stuck.push(n), onForbidden: (c) => forb.push(c),
    send: async (b) => { if (fail) throw fail; sent.push(b); } });
  o.add({ chat_id: "1", text: "a", parse_mode: "HTML" }, fail); o.add({ chat_id: "2", text: "b", parse_mode: "HTML" }, fail);
  await o.flush(); assert.equal(sent.length, 0);
  for (let i = 0; i < 6; i++) { t += 6 * 60000; await o.flush(); }
  assert.equal(o.size(), 2); assert.equal(stuck.length, 1, "har uzilishga bitta ogohlantirish");
  fail = null; t += 3600e3; await o.flush(); await o.flush();
  assert.deepEqual(sent.map((x) => x.chat_id), ["1", "2"]); assert.match(sent[0].text, /15:00 dagi xabar/); assert.equal(o.size(), 0);
  o.add({ chat_id: "3", text: "c" }, new Error("x")); fail = Object.assign(new Error("Forbidden"), { code: 403 }); t += 60000; await o.flush();
  assert.deepEqual(forb, ["3"]); assert.equal(o.size(), 0);
  o.add({ chat_id: "4", text: "d" }, new Error("x")); fail = null; t += 13 * 3600e3; await o.flush(); assert.equal(sent.length, 2); assert.equal(o.size(), 0);
  assert.equal(isTransient(Object.assign(new Error("Bad Request"), { code: 400 })), false); assert.equal(isTransient(Object.assign(new Error("x"), { code: 502 })), true);
  assert.equal(isTransient(new Error("no_token")), false);
});
test("tugmalar: boshladim → tugatdim → tasdiq; begona bosa olmaydi; uzun id — tugmasiz", async () => {
  const calls = [], st = { v: "new", who: "e1" };
  const b = createTaskButtons({ bot: { api: async (m, p) => { calls.push([m, p]); } }, readEmployees: () => [{ id: "e1" }, { id: "e2" }], hm: () => "14:05",
    sources: { t: { get: (id, e) => (e.id === st.who ? st.v : null), set: (id, e, s) => { st.v = s; return { ok: true }; } } } });
  const press = async (a, empId = "e1", text = "🎨 Yangi vazifa") => { calls.length = 0; await b.handle({ empId, chatId: "9", callback: { id: "q", data: `tb:t:${a}:o:1:d`, message: { message_id: 5, text, entities: [{ type: "bold", offset: 0, length: 2 }] } } }); return calls; };
  assert.equal(await b.handle({ empId: "e1", chatId: "9", callback: { data: "vl:s:1" } }), false);
  await press("s", "e2"); assert.equal(st.v, "new"); assert.match(calls[0][1].text, /sizda emas/);
  await press("d"); assert.equal(st.v, "new", "boshlamasdan tugatib bo'lmaydi");
  await press("s"); assert.equal(st.v, "doing"); assert.equal(calls[1][1].text, "🎨 Yangi vazifa\n\n▶️ Boshlandi · 14:05"); assert.equal(calls[1][1].entities.length, 1);
  await press("q"); assert.equal(st.v, "doing", "avval tasdiq so'raydi"); assert.equal(calls[1][1].reply_markup.inline_keyboard[0].length, 2);
  await press("n"); assert.equal(st.v, "doing");
  await press("d", "e1", "🎨 Yangi vazifa\n\n▶️ Boshlandi · 14:05"); assert.equal(st.v, "done"); assert.equal(calls[1][1].text, "🎨 Yangi vazifa\n\n✅ Tugadi · 14:05"); assert.deepEqual(calls[1][1].reply_markup.inline_keyboard, []);
  assert.equal(keyboard("t", "o:" + "x".repeat(70), "new").inline_keyboard.length, 0);
});
