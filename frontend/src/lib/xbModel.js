// xbModel.js — Hisobot → «Excel»: bitta Excel konstruktori (sof funksiya — unit test bilan). Tasdiqlangan chizma, 02.01.2027.
// Ma'lumot «Akkauntlar va PRN» hisobotining o'zidan (accRows.js accReport) olinadi — ikkinchi hisob yo'q: asos Telegram akkaunt,
// bog'lanmagan pul va PRN ham «Bog'lanmagan» deb ko'rinadi. Ekrandagi jadval ham, Excel fayl ham shu model()dan chiqadi.
import { num, ymdOf } from "./xbUtil.js";
import { orderLabel } from "./orderName.js";
import { PAY_NAME } from "./orderPays.js";
import { payTypeOf } from "./finance.js";

// Maydonlar: [nomi, tur, eni px, rangi]; tur: t matn, s so'm, i son, m kvadrat, d sana, r o'lcham
export const F = {
  who: ["Akkaunt", "t", 196], jobs: ["Ishlar soni", "i", 96], date: ["Sana", "d", 110], no: ["Buyurtma raqami", "t", 146], job: ["Ish nomi", "t", 196], man: ["Mas'ul", "t", 104],
  sum: ["Kelishilgan narx", "s", 142], print: ["Print", "s", 108], mat: ["Material", "s", 108], rest: ["Qo'shimcha pul", "s", 134], paid: ["To'langan", "s", 116, "gr"], left: ["Qoldi", "s", 112, "ro"],
  pdate: ["Oxirgi to'lov", "d", 118], ptype: ["To'lov turi", "t", 100], amt: ["Summa", "s", 116], prn: ["PRN soni", "i", 88], m2: ["PRN, m²", "m", 94], hm: ["Qo'lda, m²", "m", 106],
  name: ["Fayl", "t", 186], size: ["O'lchami, mm", "r", 124], st: ["Puli", "t", 116], cat: ["Kategoriya", "t", 130], note: ["Izoh", "t", 180],
};
// Varaqlar: [nomi, { guruh: maydonlar }, standart ustunlar]
export const K = {
  acc: ["Akkauntlar", { Akkaunt: ["who", "jobs"], Buyurtma: ["sum", "print", "mat", "rest"], "To'lov": ["paid", "left", "pdate"], PRN: ["prn", "m2", "hm"] }, "who sum paid left print mat rest prn m2 hm"],
  ord: ["Buyurtmalar", { Buyurtma: ["date", "no", "job", "man", "sum", "print", "mat", "rest"], Akkaunt: ["who"], "To'lov": ["paid", "left", "pdate", "ptype"], PRN: ["prn", "m2", "hm"] }, "date no who job sum paid left man"],
  pay: ["To'lovlar", { "To'lov": ["date", "ptype", "amt"], Buyurtma: ["no", "job", "man"], Akkaunt: ["who"] }, "date who job ptype amt"],
  exp: ["Rasxodlar", { Rasxod: ["date", "cat", "note", "ptype", "amt"], Buyurtma: ["job"], Akkaunt: ["who"] }, "date cat note ptype who amt"],
  prn: ["PRN fayllar", { PRN: ["name", "date", "size", "m2", "st"], Buyurtma: ["no", "job", "man"], Akkaunt: ["who"] }, "name date size m2 who st"],
};
export const ST = { all: "Hammasi", paid: "To'liq to'langan", debt: "Qarzi bor" };
export const PER = { now: "Shu oy", last: "O'tgan oy", q: "Oxirgi 3 oy" };
export const NONE = "Bog'lanmagan";
export const isNum = (k) => "simr".includes(F[k][1]), isSum = (k) => "sim".includes(F[k][1]);
export const sheetOf = (k, cols) => ({ k, c: (cols || K[k][2]).split(" "), w: {}, s: null });
const cfg = (per, ...sh) => ({ sh, per, from: "", to: "", st: "all", acc: [] });

// Oy boshida (5-kungacha) o'tgan oy bilan ochiladi — Hisobotning boshqa bo'limlari kabi
export function defaultTemplates(now = new Date()) {
  const p = now.getDate() <= 5 ? "last" : "now";
  return [
    { n: "Akkauntlar va PRN", c: cfg(p, sheetOf("acc"), sheetOf("prn")) },
    { n: "Hisobot", c: cfg(p, sheetOf("ord"), sheetOf("pay"), sheetOf("exp")) },
    { n: "Rasxodlar", c: cfg(p, sheetOf("exp")) },
    { n: "Buyurtmalar", c: cfg(p, sheetOf("ord", "date no who job sum print mat rest paid left man")) },
  ];
}
export function rangeOf(c, now = new Date()) {
  const y = now.getFullYear(), m = now.getMonth();
  if (c.per === "last") return [ymdOf(new Date(y, m - 1, 1)), ymdOf(new Date(y, m, 0))];
  if (c.per === "q") return [ymdOf(new Date(y, m - 2, 1)), ymdOf(new Date(y, m + 1, 0))];
  if (c.per === "own" && c.from && c.to) return [c.from, c.to];
  return [ymdOf(new Date(y, m, 1)), ymdOf(new Date(y, m + 1, 0))];
}
// Saqlangan shablon eski yoki buzilgan bo'lsa ham konstruktor ochilaveradi: noma'lum varaq va ustunlar tashlanadi
export function cleanConfig(c) {
  const sh = (Array.isArray(c?.sh) ? c.sh : []).filter((s) => s && K[s.k]).map((s) => {
    const all = new Set(Object.values(K[s.k][1]).flat()), cols = [...new Set(Array.isArray(s.c) ? s.c : [])].filter((k) => all.has(k));
    return { k: s.k, c: cols, w: s.w && typeof s.w === "object" ? { ...s.w } : {}, s: Array.isArray(s.s) && cols.includes(s.s[0]) ? [s.s[0], s.s[1] < 0 ? -1 : 1] : null };
  });
  if (!sh.length) return null;
  const d = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : ""), out = { sh, per: PER[c.per] || (c.per === "own" && d(c.from) && d(c.to)) ? c.per : "now", from: d(c.from), to: d(c.to), st: ST[c.st] ? c.st : "all", acc: Array.isArray(c.acc) ? c.acc.map(String) : [] };
  const nm = Object.fromEntries(Object.entries(c.nm && typeof c.nm === "object" ? c.nm : {}).filter(([, v]) => typeof v === "string" && v.trim()).map(([k, v]) => [k, v.slice(0, 80)]));
  if (Object.keys(nm).length) out.nm = nm;
  return out;
}

const day = (v) => String(v || "").slice(0, 10), area = (files) => Math.round(files.reduce((a, j) => a + (Number(j.m2) || 0), 0) * 100) / 100;
const total = (l, k) => { const v = l.map((r) => r[k]).filter((x) => typeof x === "number"); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) * 100) / 100 : null; };
// Bir xil ismli ikki akkaunt adashmasin: @username qo'shiladi
export function accNames(rep) {
  const n = new Map(); for (const a of rep.accounts) n.set(a.name, (n.get(a.name) || 0) + 1);
  return new Map(rep.accounts.map((a) => [a.key, n.get(a.name) > 1 && a.username ? `${a.name} @${a.username}` : a.name]));
}
const named = (c, id, label) => (id && c.nm?.[id] ? { job: c.nm[id], old: label } : { job: label });

// Varaq qatorlari. rep — accReport natijasi, tx — rasxodlar, orders — buyurtmalar (rasxod bog'langan eski ish nomi uchun)
export function rowsOf(s, c, rep, { transactions = [], orders = [] } = {}) {
  const [a0, b0] = rep.range, inP = (d) => day(d) >= a0 && day(d) <= b0, names = accNames(rep), sel = new Set(c.acc), all = c.st === "all";
  const ok = (x) => all || (!!x.order && x.sum > 0 && (c.st === "debt" ? x.debt > 0 : !x.debt));
  const accs = rep.accounts.filter((a) => !sel.size || sel.has(a.key));
  const item = (a, x, full) => {
    const m = x.m, real = x.pays.filter((p) => !p.waiting), last = real[real.length - 1];
    return { a: a.key, oid: x.order ? String(x.order.id) : "", who: names.get(a.key), date: day(x.order?.date), no: x.number || "", man: x.order?.manager || "", ...named(c, x.order && String(x.order.id), x.label),
      sum: x.sum || null, print: m?.print || null, mat: m && m.mat !== "wait" ? m.material : null, rest: m?.known ? m.rest : null, soft: !!m?.known && !m.done,
      paid: x.paid + (full ? x.outside : 0), left: x.order && x.sum ? x.debt : null, pdate: day(last?.date), ptype: last?.name || "", prn: x.files.length, m2: x.files.length ? area(x.files) : null, hm: Number(x.order?.areaEst) || null };
  };
  let R;
  if (s.k === "acc") {
    R = accs.map((a) => {
      const l = a.list.filter(ok).map((x) => item(a, x)), r = { a: a.key, who: names.get(a.key), l, jobs: l.filter((x) => x.oid).length, pdate: l.map((x) => x.pdate).sort().pop() || "", soft: l.some((x) => x.soft) };
      for (const k of ["sum", "paid", "left", "print", "mat", "rest", "prn", "m2", "hm"]) r[k] = total(l, k);
      return r;
    }).filter((r) => r.l.length);
  } else if (s.k === "ord") R = accs.flatMap((a) => a.list.filter((x) => x.order && inP(x.order.date) && ok(x)).map((x) => item(a, x, true)));
  else if (s.k === "pay") {
    R = accs.flatMap((a) => a.list.filter(ok).flatMap((x) => { const i = item(a, x); return x.pays.filter((p) => !p.waiting && inP(p.date)).map((p) => ({ ...i, date: day(p.date), ptype: p.name, amt: num(p.amount), ...(p.other ? { no: p.other, job: "Boshqa akkaunt buyurtmasiga" } : {}) })); }));
    if (all && !sel.size) for (const p of rep.open || []) R.push({ a: "", oid: "", who: NONE, date: day(p.date), no: "", man: "", job: p.text || "", ptype: p.name, amt: p.cur ? null : num(p.amount), ...(p.cur ? { job: `${p.curAmount} ${p.cur}` } : {}) });
  } else if (s.k === "prn") {
    const file = (j, i, paid) => ({ ...i, name: j.name || "", date: day(j.at), size: j.w && j.h ? `${Math.round(j.w)} × ${Math.round(j.h)}` : "", m2: Number(j.m2) || 0, st: paid ? "bog'langan" : "bog'lanmagan" });
    R = accs.flatMap((a) => a.list.filter(ok).flatMap((x) => { const i = item(a, x); return x.files.filter((j) => inP(j.at)).map((j) => file(j, i, x.paid + x.outside > 0)); }));
    if (all && !sel.size) for (const j of rep.noAcc) R.push(file(j, { a: "", oid: "", who: NONE, no: "", job: "", man: "" }, false));
  } else {
    const at = new Map(rep.accounts.flatMap((a) => a.list.filter((x) => x.order).map((x) => [String(x.order.id), { a, x }]))), byId = new Map(orders.map((o) => [String(o.id), o]));
    R = transactions.filter((t) => t && !t.deletedAt && t.type === "chiqim" && inP(t.date)).map((t) => {
      const id = t.relatedOrderId ? String(t.relatedOrderId) : "", h = at.get(id), o = byId.get(id);
      return { a: h?.a.key || "", oid: h || o ? id : "", who: h ? names.get(h.a.key) : o?.customer || "", ...named(c, id, h ? h.x.label : o ? orderLabel(o, []) : ""), date: day(t.date), cat: t.category || "", note: [t.subcategory && t.subcategory !== "Umumiy" ? t.subcategory : "", t.note].filter(Boolean).join(", "), ptype: PAY_NAME[payTypeOf(t.paymentType)] || "", amt: num(t._fullAmount ?? t.amount) };
    }).filter((r) => !sel.size || sel.has(r.a));
  }
  const cmp = (k, d) => (x, y) => { const p = x[k], q = y[k]; if (p == null || p === "") return q == null || q === "" ? 0 : 1; if (q == null || q === "") return -1; return (typeof p === "number" && typeof q === "number" ? p - q : String(p).localeCompare(String(q))) * d; };
  if (s.k !== "acc") R.sort(cmp("date", 1)); // turg'un tartib: keyin tanlangan ustun bo'yicha
  if (s.s && s.c.includes(s.s[0])) R.sort(cmp(...s.s));
  return R;
}
// Jadval: qatorlar + jami. Akkauntlar varag'ida ishlar akkaunt ichida (l)
export function model(s, c, rep, src) {
  const rows = rowsOf(s, c, rep, src), sum = {};
  for (const k of s.c) if (isSum(k)) sum[k] = total(rows, k);
  return { rows, sum, heads: s.c.map((k) => ({ k, t: F[k][0], w: s.w[k] || F[k][2], n: isNum(k) })) };
}
// Akkauntlar varag'idagi ish qatorida «Akkaunt» ustunida ish nomi turadi
export const valueOf = (k, r, kid) => (kid && k === "who" ? r.job : r[k]);
export const canRename = (k, r, kid) => !!r.oid && (k === "job" || (kid && k === "who"));
export const toneOf = (k, r) => (k === "rest" && r.soft ? "am" : k === "st" ? (r.st === "bog'langan" ? "gr" : "ro") : F[k][3] && r[k] ? F[k][3] : "");
