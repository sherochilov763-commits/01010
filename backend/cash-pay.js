// cash-pay.js — oylik, avans, bonus xodim nomiga (tasdiqlangan chizma, 02.01.2027):
//   • Naqd berilsa bot «Kimga?» → «Bu nima?» deb so'raydi, rasxod employeeId bilan yoziladi (Pul → «Bog'lash» ham shu maydonga yozadi — jami bitta).
//   • Oy yakuni (faqat rahbar, shaxsiy chatda): har kimning jami → xabar matni → rahbar bosgandagina yuboriladi. O'zidan o'zi hech kimga ketmaydi.
const crypto = require("crypto");
const CAT = "Xodimlar", SUBS = ["Oylik", "Avans", "Bonus"], SENT = "uvix:paySent";
const OY = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const norm = (s) => String(s || "").toLowerCase().replace(/[‘’ʻʼ`´']/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
const monthName = (ym) => OY[Number(ym.slice(5, 7)) - 1] || ym;
const shift = (ym, n) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const dayOf = (d) => `${Number(String(d).slice(8, 10))}-${monthName(String(d)).toLowerCase()}`;
const hash = (s) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 6);

// Shu oyda xodimlarga berilgani: naqd ham, karta ham. Xodimi yozilmaganlari — alohida
function monthPay(txs, ym) {
  const by = new Map(), none = [];
  for (const t of Array.isArray(txs) ? txs : []) {
    if (!t || t.deletedAt || (t.type || "chiqim") !== "chiqim" || t.category !== CAT || String(t.date || "").slice(0, 7) !== ym || !(Number(t.amount) > 0)) continue;
    if (!t.employeeId) { none.push(t); continue; }
    if (!by.has(t.employeeId)) by.set(t.employeeId, { total: 0, items: [] });
    const r = by.get(t.employeeId); r.total += Math.round(Number(t.amount)); r.items.push(t);
  }
  for (const r of by.values()) r.items.sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
  return { by, none };
}

function createCashPay({ list, readJson, write, now, today, btn, say, setSess, sessions, sess, fmt, esc, activeEmps, readEmployees, bot, audit, quickSave, parseAmount }) {
  const pairs = (b, n = 2) => { const out = []; for (let i = 0; i < b.length; i += n) out.push(b.slice(i, i + n)); return out; };
  const isStaff = (g) => g?.category === CAT && SUBS.includes(g.subcategory);
  // «oylik 2 000 000 Sardor» — izohda ismi yozilgan yagona xodim
  function named(note) {
    const w = norm(note).split(" ").filter((x) => x.length > 2);
    const hit = activeEmps().filter((e) => { const n = norm(e.name).split(" ")[0]; return n.length > 2 && w.some((x) => x === n || x === `${n}ga` || x === `${n}ning`); });
    return hit.length === 1 ? hit[0] : null;
  }
  const save = (chatId, emp, d) => quickSave(chatId, emp, { kind: "expense", amount: d.amount, category: CAT, subcategory: d.sub || "Avans", note: d.note || d.empName || "", ...(d.empId ? { employeeId: d.empId } : {}), ...(d.date ? { date: d.date } : {}), ...(d.line ? { line: d.line } : {}) });
  async function start(chatId, emp, d) {
    if (d.empId && d.sub) return save(chatId, emp, d);
    if (!d.empId) {
      const es = activeEmps().filter((e) => e.id !== emp.id).slice(0, 40);
      d.ids = es.map((e) => e.id); setSess(chatId, { step: "wage", draft: d });
      return say(chatId, `${d.sub || "Xodimga"} <b>${fmt(d.amount)}</b>. <b>Kimga?</b>`, [...pairs(es.map((e, i) => btn(e.name.slice(0, 30), `cb:p:e:${i}`))), [btn("Xodimsiz yozish", "cb:p:e:x"), btn("Bekor", "cb:no")]]);
    }
    setSess(chatId, { step: "wage", draft: d });
    return say(chatId, `${esc(d.empName)} · <b>${fmt(d.amount)}</b>. <b>Bu nima?</b>`, [SUBS.map((s) => btn(s, `cb:p:k:${s}`)), [btn("Bekor", "cb:no")]]);
  }
  // Yozilgandan keyingi qator — xodimning shu oydagi jami. Faqat rahbarga va faqat shaxsiy chatda
  function afterText(chatId, emp, d) {
    if (!d.employeeId || emp.role !== "admin" || String(chatId).startsWith("g:")) return "";
    const ym = String(d.date || today()).slice(0, 7), r = monthPay(list("uvix:transactions"), ym).by.get(d.employeeId);
    const e = (readEmployees() || []).find((x) => x.id === d.employeeId);
    return r ? `\n👷 ${esc(e?.name || "")} ${monthName(ym).toLowerCase()}da jami oldi: <b>${fmt(r.total)}</b>` : "";
  }

  // ---------- Oy yakuni ----------
  const nameOf = (id) => (readEmployees() || []).find((x) => x.id === id)?.name || "O'chirilgan xodim";
  const slip = (id, r, ym) => `Assalomu alaykum, ${esc(nameOf(id))}. ${monthName(ym)}da olgan pullaringiz:\n\n${r.items.map((t) => `${dayOf(t.date)}, ${esc(String(t.subcategory || "to'lov").toLowerCase())}: ${fmt(t.amount)}`).join("\n")}\n\nJami: <b>${fmt(r.total)}</b> so'm\nXato bo'lsa, rahbarga yozing.`;
  function rowsOf(ym) {
    const { by, none } = monthPay(list("uvix:transactions"), ym), sent = (readJson(SENT, {}) || {})[ym] || {}, act = new Set(activeEmps().map((e) => e.id));
    const rows = [...by].map(([id, r]) => { const text = slip(id, r, ym), h = hash(text); return { id, r, text, h, name: nameOf(id), tg: act.has(id) && !!bot?.isLinked?.(id), sent: sent[id] === h, changed: !!sent[id] && sent[id] !== h }; }).sort((a, b) => a.name.localeCompare(b.name));
    return { rows, none };
  }
  const allow = (chatId, emp) => emp.role === "admin" && !String(chatId).startsWith("g:");
  async function monthList(chatId, emp, ym) {
    if (!allow(chatId, emp)) return say(chatId, "Oylik ro'yxati faqat rahbarga, bot bilan shaxsiy chatda ochiladi.");
    const { rows, none } = rowsOf(ym), ready = rows.filter((x) => x.tg && !x.sent);
    const nav = [btn(`‹ ${monthName(shift(ym, -1))}`, `cb:p:l:${shift(ym, -1)}`), ...(ym < today().slice(0, 7) ? [btn(`${monthName(shift(ym, 1))} ›`, `cb:p:l:${shift(ym, 1)}`)] : [])];
    if (!rows.length && !none.length) return say(chatId, `👷 <b>${monthName(ym)}</b>: xodimlarga berilgan pul yozilmagan.`, [nav]);
    const t = rows.map((x) => `${esc(x.name)}: <b>${fmt(x.r.total)}</b>${x.sent ? " ✓ yuborilgan" : x.changed ? " · yuborilgandan keyin o'zgargan" : x.tg ? "" : " · Telegrami ulanmagan"}`);
    return say(chatId, `👷 <b>${monthName(ym)}da xodimlarga berilgani</b>\n\n${t.join("\n")}\n\nJami: <b>${fmt(rows.reduce((s, x) => s + x.r.total, 0))}</b>${none.length ? `\nXodimi yozilmagan: ${none.length} ta, ${fmt(none.reduce((s, x) => s + Number(x.amount), 0))}` : ""}`,
      [...pairs(ready.slice(0, 30).map((x) => btn(`✉️ ${x.name.slice(0, 26)}`, `cb:p:v:${ym}:${x.id}`))), ...(ready.length > 1 ? [[btn("✉️ Hammasiga, har biriga o'zinikini", `cb:p:v:${ym}:*`)]] : []), nav]);
  }
  const pickRows = (ym, who) => rowsOf(ym).rows.filter((x) => x.tg && !x.sent && (who === "*" || x.id === who));
  async function preview(chatId, ym, who, lead = "") {
    const xs = pickRows(ym, who);
    if (!xs.length) return say(chatId, "Yuboradigan xabar yo'q.", [[btn("‹ Ro'yxat", `cb:p:l:${ym}`)]]);
    const h = hash(xs.map((x) => x.h).join()), head = xs.length > 1 ? `${xs.length} ta xabar, har kimga faqat o'ziniki:` : `<b>${esc(xs[0].name)}</b>ga shu xabar boradi:`;
    const parts = []; let cur = `${lead}${head}`; // Telegram xabari 4096 belgidan oshmasin
    for (const x of xs) { const b = `\n\n«${x.text}»`; if (cur.length + b.length > 3800) { parts.push(cur); cur = ""; } cur += b; }
    for (const p of parts) await say(chatId, p.trim());
    return say(chatId, cur.trim(), [[btn(xs.length > 1 ? `Yuborish, ${xs.length} ta` : "Yuborish", `cb:p:s:${ym}:${who}:${h}`), btn("‹ Ro'yxat", `cb:p:l:${ym}`)]]);
  }
  async function send(chatId, emp, ym, who, h) {
    const xs = pickRows(ym, who);
    if (!xs.length || hash(xs.map((x) => x.h).join()) !== h) return preview(chatId, ym, who, xs.length ? "Summalar o'zgargan, qaytadan qarang.\n" : "");
    const ok = [], bad = [];
    for (const x of xs) {
      const st = readJson(SENT, {}) || {}; st[ym] = { ...(st[ym] || {}), [x.id]: x.h }; write(SENT, st); // avval belgi — ikki marta bosilsa ikkita ketmasin
      const r = await Promise.resolve(bot.sendToEmployee(x.id, x.text, undefined, { now: true })).catch(() => false);
      if (r) ok.push(x.name); else { bad.push(x.name); const s2 = readJson(SENT, {}) || {}; if (s2[ym]) { delete s2[ym][x.id]; write(SENT, s2); } }
    }
    if (ok.length) audit(emp.name, `Kassa boti: ${monthName(ym).toLowerCase()} oyligi xabari yuborildi — ${ok.join(", ")}`);
    return say(chatId, [ok.length && `✅ Yuborildi: ${esc(ok.join(", "))}`, bad.length && `❌ Yetib bormadi: ${esc(bad.join(", "))}`].filter(Boolean).join("\n"), [[btn("‹ Ro'yxat", `cb:p:l:${ym}`)]]);
  }

  async function onCallback(chatId, emp, data) {
    const [, , act, a1, a2, a3] = data.split(":"), s = sess(chatId);
    if (act === "e" || act === "k") {
      if (s?.step !== "wage") return say(chatId, "Bu savol eskirgan. Summani qaytadan yozing, masalan: <b>avans 500 000</b>");
      const d = { ...s.draft };
      if (act === "k") { if (!SUBS.includes(a1)) return; d.sub = a1; return start(chatId, emp, d); }
      if (a1 === "x") { d.empId = null; return save(chatId, emp, { ...d, note: d.note || (d.sub || "xodimga").toLowerCase() }); }
      const e = activeEmps().find((x) => x.id === (d.ids || [])[Number(a1)]); if (!e) return;
      d.empId = e.id; d.empName = e.name; return start(chatId, emp, d);
    }
    if (!allow(chatId, emp) || !/^\d{4}-\d{2}$/.test(a1 || "")) return say(chatId, "Oylik ro'yxati faqat rahbarga, bot bilan shaxsiy chatda ochiladi.");
    if (act === "l") return monthList(chatId, emp, a1);
    if (act === "v") return preview(chatId, a1, a2);
    if (act === "s") return send(chatId, emp, a1, a2, a3);
  }
  // «Kimga?» savoliga ismini yozib javob berish
  async function onText(chatId, emp, s, text) {
    if (s.draft.empId) return false;
    const q = norm(text), hit = q.length > 1 ? activeEmps().filter((e) => e.id !== emp.id && norm(e.name).split(" ").some((w) => w.startsWith(q.split(" ")[0]))) : [];
    if (hit.length !== 1) return false;
    await start(chatId, emp, { ...s.draft, empId: hit[0].id, empName: hit[0].name }); return true;
  }
  // «avans 500 000», «oylik 2 000 000 Sardor» — belgisiz ham bo'ladi
  function parseText(text) {
    const m = /^(oylik|avans|bonus)\s+(.+)$/i.exec(String(text || "").trim()); if (!m) return null;
    const r = /^([\d.,\s]+(?:mln|million|ming|k)?)(?:\s*so['‘’ʻ]?m)?(?:\s+|$)(.*)$/i.exec(m[2]) || null;
    const amount = r ? parseAmount(r[1].trim()) : 0; if (!(amount >= 1000)) return null;
    return { amount, sub: m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(), note: r[2].trim().slice(0, 160) };
  }
  // Oyning oxirgi kuni kechqurun rahbarga ro'yxat (pul yozilgan bo'lsa)
  const lastDay = (date) => new Date(Date.parse(`${date}T12:00:00Z`) + 86400000).toISOString().slice(0, 7) !== date.slice(0, 7);
  function monthEnd(emp, date) {
    if (emp.role !== "admin" || !lastDay(date)) return null;
    const { rows } = rowsOf(date.slice(0, 7)); if (!rows.length) return null;
    return { text: `👷 <b>${monthName(date)} tugadi.</b> ${rows.length} xodimga jami <b>${fmt(rows.reduce((s, x) => s + x.r.total, 0))}</b> berilgan. Ko'rib, har kimga o'zinikini yuborishingiz mumkin.`, rows: [[btn("Ro'yxatni ochish", `cb:p:l:${date.slice(0, 7)}`)]] };
  }
  return { isStaff, named, start, afterText, monthList, onCallback, onText, parseText, monthEnd };
}
module.exports = { createCashPay, monthPay, monthName, SENT };
