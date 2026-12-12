// 181: mijozning Telegram profil rasmi — bir marta olinadi, kuniga bir yangilanadi, rasmi yo'qlar eslab qolinadi
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
const breq = createRequire(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../backend/package.json"));
const { createAvatars } = breq("./avatars.js");

function setup(photos, clock = { t: 1_000_000 }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "av-"));
  const kv = {};
  const calls = [];
  const av = createAvatars({
    dir, gapMs: 0, secret: "s", now: () => clock.t,
    read: (k, d) => (k in kv ? JSON.parse(kv[k]) : d),
    write: (k, v) => { kv[k] = JSON.stringify(v); },
    fetchPhoto: async (id) => { calls.push(id); const p = photos[id]; if (p instanceof Error) throw p; return p ?? null; },
  });
  const settle = async () => { for (let i = 0; i < 50 && !av.idle(); i++) await new Promise((r) => setTimeout(r, 5)); };
  return { av, dir, kv, calls, clock, settle };
}

test("birinchi so'rov — pending, keyin rasm URL; rasmi yo'q — null", async () => {
  const s = setup({ "111": Buffer.from("jpg1"), "222": null });
  const r1 = s.av.lookup(["111", "222", "bad id"]);
  assert.deepEqual(r1.avatars, { "111": null, "222": null });
  assert.deepEqual(r1.pending.sort(), ["111", "222"]);
  await s.settle();
  const r2 = s.av.lookup(["111", "222"]);
  assert.match(r2.avatars["111"], /^\/api\/avatars\/av[0-9a-f]{24}\.jpg\?v=/);
  assert.equal(r2.avatars["222"], null);
  assert.deepEqual(r2.pending, []);
  const f = r2.avatars["111"].split("/").pop().split("?")[0];
  assert.equal(fs.readFileSync(s.av.pathOf(f), "utf8"), "jpg1");
  assert.deepEqual(s.calls.sort(), ["111", "222"], "bir kunda qayta so'ralmaydi");
});

test("kuniga bir marta yangilanadi; rasmi o'chirilsa fayl ham o'chadi", async () => {
  const photos = { "on:5": Buffer.from("old") };
  const s = setup(photos);
  s.av.lookup(["on:5"]); await s.settle();
  const url1 = s.av.lookup(["on:5"]).avatars["on:5"];
  s.clock.t += 25 * 3600 * 1000;
  photos["on:5"] = null;
  assert.equal(s.av.lookup(["on:5"]).avatars["on:5"], url1, "yangilanguncha eskisi ko'rinadi");
  await s.settle();
  assert.equal(s.av.lookup(["on:5"]).avatars["on:5"], null);
  assert.equal(fs.readdirSync(s.dir).length, 0);
  assert.equal(s.calls.length, 2);
});

test("Telegram xatosi — 10 daqiqa qayta so'ralmaydi; fayl nomi taxmin qilinmaydi", async () => {
  const s = setup({ "9": new Error("offline") });
  s.av.lookup(["9"]); await s.settle();
  s.av.lookup(["9"]); await s.settle();
  assert.equal(s.calls.length, 1);
  s.clock.t += 11 * 60 * 1000;
  s.av.lookup(["9"]); await s.settle();
  assert.equal(s.calls.length, 2);
  assert.equal(s.av.pathOf("../x.jpg"), null);
  assert.equal(s.av.pathOf("av" + "0".repeat(24) + ".jpg"), null);
  assert.notEqual(s.av.fileOf("9"), createAvatars({ dir: s.dir, secret: "boshqa", read: () => ({}), write: () => {}, fetchPhoto: async () => null }).fileOf("9"));
});
