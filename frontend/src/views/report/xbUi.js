// xbUi.js — Excel konstruktorining ekrani: maydonlar, ustunlar tartibi, jonli jadval. Tasdiqlangan chizma (02.01.2027).
// React'dan tashqarida chiziladi: surish paytida minglab katak silliq siljishi va ushlangan tugma DOM'da qolishi kerak.
// Jadval matni faqat esc() dan o'tib chiqadi.
import { F, K, PER, ST, accNames, canRename, cleanConfig, defaultTemplates, isNum, model, rangeOf, sheetOf, toneOf, valueOf } from "../../lib/xbModel.js";
import { esc as E, fmtD, fmtM, fmtN } from "../../lib/xbUtil.js";

const I = { d: '<path d="M4 6l4 4 4-4"/>', x: '<path d="M4 4l8 8M12 4l-8 8"/>', k: '<path d="M3 8.5 6.5 12 13 4.5"/>', u: '<path d="M6 3 3 6l3 3M3 6h6.5a3.5 3.5 0 0 1 0 7H6"/>', r: '<path d="M10 3l3 3-3 3M13 6H6.5a3.5 3.5 0 0 0 0 7H10"/>', p: '<path d="M8 3v10M3 8h10"/>', dl: '<path d="M8 2v8M4.5 7 8 10.5 11.5 7M2.5 14h11"/>', c: '<path d="M2.5 3h11v10h-11zM6.2 3v10M9.8 3v10"/>', e: '<path d="M3 13l.7-3L10.8 2.9l2.3 2.3L6 12.3z"/>' };
const ic = (k, s = 16) => `<svg width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">${I[k]}</svg>`;
const J = JSON.stringify, cp = (o) => JSON.parse(J(o)), LIM = 150;
const GR = `<span class="ty"><svg width="8" height="14" viewBox="0 0 8 14" fill="currentColor">${[2, 7, 12].map((y) => `<circle cx="2" cy="${y}" r="1.2"/><circle cx="6" cy="${y}" r="1.2"/>`).join("")}</svg></span>`, CK = `<span class="ck">${ic("k", 12)}</span>`;
const tyi = (k) => `<span class="ty">${{ t: "A", r: "A", d: "▦" }[F[k][1]] || "#"}</span>`;
const letter = (i) => { let n = i + 1, s = ""; while (n) { s = String.fromCharCode(65 + ((n - 1) % 26)) + s; n = Math.floor((n - 1) / 26); } return s; };
const show = (k, v) => { const t = F[k][1]; return v === null || v === undefined || v === "" ? "" : t === "s" || t === "i" ? fmtN(v) : t === "m" ? fmtM(v) : t === "d" ? fmtD(v) : E(v); };
const row = (a, v, l, on, pre = "") => `<button class="r${on ? " on" : ""}" data-a="${a}" data-v="${E(v)}">${pre}<span>${l}</span>${on && !pre ? ic("k") : ""}</button>`;
const inside = (r, x, y) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

// host: { data() → { report(range), transactions, orders, error }, own: saqlangan shablonlar, draft, save(list), keep(draft), download(config, opened), retry(), vars() }
export function mountBuilder(root, host) {
  const RM = matchMedia("(prefers-reduced-motion:reduce)").matches;
  const T = [...defaultTemplates(), ...(host.own || []).map((t) => ({ n: String(t?.n || "Shablon").slice(0, 40), c: cleanConfig(t?.c), own: 1 })).filter((t) => t.c)];
  const draft = host.draft && cleanConfig(host.draft.c);
  let cur = draft ? Math.max(0, T.findIndex((t) => t.n === host.draft.n)) : 0, C = draft || cp(T[0].c), on = 0, H = [], R = [], open = null, lim = LIM, pop = "", cfg = false, fq = "", aq = "", M = null, rep = null, busy = false;
  let dg = null, hold = 0, jd = 0, fin = null, ft = 0, tm = 0, dead = false, stale = false;
  root.innerHTML = `<div class="bar tb"></div><div class="bar fr"></div><div class="main"><div class="side"><section class="pn fl" aria-label="Maydonlar"><div class="ph">Maydonlar</div><div class="q"><input data-id="q" type="search" placeholder="Qidirish" aria-label="Maydon qidirish"></div><div class="ls fls"></div></section><section class="pn cp" aria-label="Ustunlar"></section></div><section class="xs" aria-label="Excel"></section></div><div class="toast" role="status"></div>`;
  const $ = (s) => root.querySelector(s), id = (i) => root.querySelector(`[data-id="${CSS.escape(i)}"]`), SC = () => $(".sc"), WL = () => $(".wl");
  const S = () => C.sh[on], range = () => rangeOf(C), changed = () => J(C) !== J(T[cur].c), fieldsOf = () => Object.values(K[S().k][1]).flat();
  const act = (fn) => { const b = J(C); fn(); if (J(C) !== b) { H.push(b); if (H.length > 60) H.shift(); R = []; host.keep?.({ n: T[cur].n, c: C }); } on = Math.min(on, C.sh.length - 1); };
  const say = (s) => { $(".toast").textContent = s; clearTimeout(tm); tm = setTimeout(() => { $(".toast").textContent = ""; }, 2600); };
  const isOpen = (r, i) => (open ? open.has(r.a) : i === 0), openSet = () => new Set((M?.rows || []).filter((r, i) => r.l && isOpen(r, i)).map((r) => r.a));
  const keepOpen = () => { if (!open) open = openSet(); };
  const drop = (i, l, body, c = "", wc = "") => `<div class="pw ${wc}"><button class="b ${c}" data-id="p-${i}" data-a="pop" data-v="${i}" aria-expanded="${pop === i}">${l}</button>${pop === i ? `<div class="pop">${body}</div>` : ""}</div>`, cv = `<span class="cv">${ic("d", 14)}</span>`;

  // ---- jadval qatorlari (ekrandagi)
  const jn = (k, r, kid) => { const old = r.old, v = valueOf(k, r, kid); return `<span class="jn${old ? " rn" : ""}"><button data-a="ed" data-v="${E(r.oid)}" title="${old ? `Asl nomi: ${E(old)}` : "Nomini o'zgartirish"}"><span>${E(v)}</span>${ic("e", 13)}</button>${old ? `<button class="bk" data-a="rs" data-v="${E(r.oid)}" aria-label="Asl nomiga qaytarish: ${E(old)}" title="Asl nomiga qaytarish: ${E(old)}">${ic("u", 14)}</button>` : ""}</span>`; };
  const cellOf = (k, i, q) => { const { r, kid, o } = q; return { h: (i === 0 && o !== undefined ? `<span class="pm">${o ? "−" : "+"}</span>` : "") + (canRename(k, r, kid) ? jn(k, r, kid) : show(k, valueOf(k, r, kid))), c: `${isNum(k) ? "n " : ""}${toneOf(k, r)}`, p: i === 0 && kid ? 34 : 9 }; };
  const visible = () => { const out = []; for (const [i, r] of M.rows.entries()) { if (out.length >= lim) break; const o = r.l ? isOpen(r, i) : undefined; out.push({ r, o }); if (o) for (const x of r.l) out.push({ r: x, kid: 1 }); } return out; };
  const sumCells = (c) => c.map((k, i) => (M.sum[k] != null ? show(k, M.sum[k]) : i === 0 ? "Jami" : ""));

  function fields() {
    const s = S(), q = fq.toLowerCase();
    $(".fls").innerHTML = Object.entries(K[s.k][1]).map(([g, l]) => { const v = l.filter((k) => (F[k][0] + g).toLowerCase().includes(q)); return v.length ? `<div class="gt">${g}</div>${v.map((k) => { const i = s.c.includes(k); return `<button class="f${i ? " in" : ""}" data-id="f-${k}" data-a="tog" data-v="${k}" data-d="f" aria-pressed="${i}">${tyi(k)}<span>${F[k][0]}</span>${i ? `<span class="tk">${ic("k", 14)}</span>` : ""}</button>`; }).join("")}` : ""; }).join("") || '<div class="em">Topilmadi</div>';
  }
  function accList() {
    const names = rep ? [...accNames(rep)] : [], q = aq.toLowerCase();
    return names.filter(([k, n]) => C.acc.includes(k) || n.toLowerCase().includes(q)).sort((a, b) => C.acc.includes(b[0]) - C.acc.includes(a[0]) || a[1].localeCompare(b[1])).slice(0, 80).map(([k, n]) => row("acc", k, E(n), C.acc.includes(k), CK)).join("") || '<div class="em">Topilmadi</div>';
  }
  function table() {
    const s = S(), L = visible(), rest = M.rows.length - L.filter((q) => !q.kid).length; let n = 1;
    const tr = (q) => `<tr class="${q.o !== undefined ? "A" : q.kid ? "J" : ""}"${q.o !== undefined ? ` data-a="open" data-v="${E(q.r.a)}"` : ""}><td class="c0">${++n}</td>${s.c.map((k, i) => { const x = cellOf(k, i, q); return `<td class="${x.c}" style="--pl:${x.p}px">${x.h}</td>`; }).join("")}<td></td></tr>`;
    const body = L.map(tr).join("") + (rest > 0 ? `<tr class="more"><td class="c0"></td><td colspan="${s.c.length + 1}"><button data-a="more">Yana ${fmtN(rest)} qator (Excelda hammasi chiqadi)</button></td></tr>` : "")
      + (M.rows.length ? `<tr class="S"><td class="c0">${++n}</td>${sumCells(s.c).map((x, i) => `<td class="${M.heads[i].n ? "n" : ""}">${x}</td>`).join("")}<td></td></tr>` : "");
    const blank = Array.from({ length: Math.max(2, 26 - n) }, () => `<tr><td class="c0">${++n}</td>${s.c.map(() => "<td></td>").join("")}<td></td></tr>`).join("");
    return `<div class="sc" tabindex="0" role="region" aria-label="Excel jadvali"><table style="width:${M.heads.reduce((a, h) => a + h.w, 42)}px"><colgroup><col style="width:42px">${M.heads.map((h) => `<col style="width:${h.w}px">`).join("")}<col></colgroup><thead><tr class="L"><th class="c0"></th>${M.heads.map((_, i) => `<th>${letter(i)}</th>`).join("")}<th></th></tr><tr class="H"><th class="c0">1</th>${M.heads.map((h) => `<th class="${h.n ? "n" : ""}" data-k="${h.k}"><button class="hb" data-id="h-${h.k}" data-d="h" data-v="${h.k}" data-a="sort" title="${h.t}"><span>${h.t}</span>${s.s?.[0] === h.k ? (s.s[1] > 0 ? "↑" : "↓") : ""}</button><i class="rs" data-r="${h.k}"></i></th>`).join("")}<th></th></tr></thead><tbody>${body}${blank}</tbody></table></div>`;
  }
  function draw() {
    if (dead) return;
    stale = false;
    const d = host.data(), s = S(), fid = root.contains(document.activeElement) ? document.activeElement.dataset.id : "", sc = SC(), sx = sc?.scrollLeft || 0, sy = sc?.scrollTop || 0, cy = WL()?.scrollTop || 0, fx = $(".fr").scrollLeft, py = $(".pop")?.scrollTop || 0, ch = changed(), t = T[cur], [x, y] = range();
    rep = d.report(range()); M = rep ? model(s, C, rep, d) : null;
    for (const [k, v] of Object.entries(host.vars())) root.style.setProperty(k, v);
    const w = root.clientWidth; root.classList.toggle("mob", w > 0 && w <= 680); root.classList.toggle("nar", w > 680 && w <= 980);
    $(".tb").innerHTML = drop("tpl", `<b>${E(t.n)}</b>${cv}`, `${T.map((q, i) => `<div class="rw">${row("tpl", i, E(q.n), i === cur)}${q.own ? `<button class="x" data-a="del" data-v="${i}" aria-label="${E(q.n)}: shablonni o'chirish">${ic("x", 14)}</button>` : ""}</div>`).join("")}<hr><button class="r" data-a="pop" data-v="save">${ic("p")}<span>Yangi shablon qilib saqlash</span></button>`, "o", "tpl")
      + `${ch ? '<span class="chg">o\'zgartirildi</span>' : ""}<div class="pw">${ch || pop === "save" ? '<button class="b sv" data-id="sv" data-a="save">Saqlash</button>' : ""}${pop === "save" ? '<div class="pop"><form class="nm"><input data-id="nm" maxlength="40" placeholder="Shablon nomi" aria-label="Shablon nomi"><button class="b p">Saqlash</button></form></div>' : ""}</div><span class="sp"></span><button class="b i" data-id="un" data-a="undo" aria-label="Bekor qilish" title="Bekor qilish" ${H.length ? "" : "disabled"}>${ic("u")}</button><button class="b i" data-id="re" data-a="redo" aria-label="Qaytarish" title="Qaytarish" ${R.length ? "" : "disabled"}>${ic("r")}</button><button class="b p dl" data-id="dl" data-a="dl" aria-label="Yuklab olish" ${rep && !busy && C.sh.some((q) => q.c.length) ? "" : "disabled"}>${ic("dl")}<span>${busy ? "Tayyorlanmoqda…" : "Yuklab olish"}</span></button>`;
    const al = !C.acc.length ? "hammasi" : C.acc.length === 1 ? E((rep && accNames(rep).get(C.acc[0])) || "1 ta") : `${C.acc.length} ta`;
    $(".fr").innerHTML = `<button class="b o mb" data-id="cfg" data-a="cfg">${ic("c")}Ustunlar</button>${drop("per", `Davr: <b>${PER[C.per] || `${fmtD(x)} – ${fmtD(y)}`}</b>${cv}`, `${Object.entries(PER).map(([k, v]) => row("per", k, v, C.per === k)).join("")}<hr><div class="dt"><input type="date" data-id="d1" aria-label="Boshlanishi" value="${x}"><input type="date" data-id="d2" aria-label="Tugashi" value="${y}"></div>`)}${drop("st", `To'lov: <b>${ST[C.st].toLowerCase()}</b>${cv}`, Object.entries(ST).map(([k, v]) => row("st", k, v, C.st === k)).join(""), C.st !== "all" ? "act" : "")}${drop("acc", `Akkaunt: <b>${al}</b>${cv}`, `<div class="q" style="padding:3px"><input data-id="aq" type="search" placeholder="Akkaunt qidirish" aria-label="Akkaunt qidirish" value="${E(aq)}"></div>${row("acc", "", "Hammasi", !C.acc.length)}<hr><div class="al">${accList()}</div>`, C.acc.length ? "act" : "")}${C.st !== "all" || C.acc.length ? '<button class="b cv" data-id="clr" data-a="clr">Tozalash</button>' : ""}`;
    fields();
    $(".cp").innerHTML = `<div class="ph">Ustunlar <small>${s.c.length}</small></div><div class="ls wl">${s.c.map((k) => `<div class="it" data-k="${k}"><button class="f" data-id="c-${k}" data-d="c" data-v="${k}">${GR}<span>${F[k][0]}</span></button><button class="x" data-a="tog" data-v="${k}" aria-label="${E(F[k][0])}: olib tashlash">${ic("x", 14)}</button></div>`).join("") || '<div class="em">Maydonni shu yerga suring</div>'}</div>`;
    const big = M ? s.c.filter((k) => M.sum[k] != null && ["sum", "paid", "left", "amt", "m2"].includes(k)).slice(0, 3) : [];
    $(".xs").innerHTML = `${M ? table() : `<div class="wait">${d.error ? `<span>${E(d.error)}</span><button class="b o" data-a="retry">Qayta urinish</button>` : "Ma'lumot yuklanmoqda…"}</div>`}<div class="ft"><div class="tabs">${C.sh.map((q, i) => `<div class="tab${i === on ? " on" : ""}"><button data-id="tab-${i}" data-a="tab" data-v="${i}" data-d="tab">${K[q.k][0]}</button>${i === on && C.sh.length > 1 ? `<button class="x" data-a="rm" data-v="${i}" aria-label="${K[q.k][0]} varag'ini olib tashlash">${ic("x", 12)}</button>` : ""}</div>`).join("")}</div>${drop("add", ic("p"), Object.keys(K).map((k) => row("add", k, K[k][0])).join(""), "i")}<div class="st">${M ? `<span>${fmtN(M.rows.length)} qator</span>${big.map((k) => `<span class="o">${F[k][0]}: <b>${show(k, M.sum[k])}</b></span>`).join("")}` : ""}</div></div>`;
    id("p-add").setAttribute("aria-label", "Varaq qo'shish");
    if (SC()) { SC().scrollLeft = sx; SC().scrollTop = sy; } WL().scrollTop = cy; $(".fr").scrollLeft = fx; if ($(".pop")) $(".pop").scrollTop = py;
    $(".side").classList.toggle("open", cfg); $(".dim")?.remove(); if (cfg || pop) { const q = document.createElement("div"); q.className = "dim"; q.dataset.a = "close"; root.append(q); }
    if (fid && id(fid)) { const e = id(fid); e.focus({ preventScroll: true }); if (fid === "aq") e.setSelectionRange(aq.length, aq.length); }
  }
  // ---- ustunlar va ish nomi
  const rem = (k) => { const s = S(); s.c = s.c.filter((q) => q !== k); if (s.s?.[0] === k) s.s = null; };
  const place = (k, i) => { const s = S(); s.c = s.c.filter((q) => q !== k); s.c.splice(i, 0, k); };
  const asl = (o) => { for (const r of M?.rows || []) for (const q of [r, ...(r.l || [])]) if (q.oid === o) return q.old || q.job; return ""; };
  const rename = (o, v) => { keepOpen(); const was = asl(o); act(() => { const n = { ...C.nm }; v = v.trim(); if (v && v !== was) n[o] = v; else delete n[o]; if (Object.keys(n).length) C.nm = n; else delete C.nm; }); };
  function edit(b, o) {
    const td = b.closest("td"), q = document.createElement("input"); let done = false;
    q.className = "ni"; q.maxLength = 80; q.value = C.nm?.[o] || asl(o); q.setAttribute("aria-label", "Ish nomi"); td.classList.add("edg"); td.replaceChildren(q); q.focus({ preventScroll: true }); q.select();
    const end = (ok, now) => { if (done || dead) return; done = true; if (ok) rename(o, q.value); if (now) draw(); else { td.textContent = q.value; setTimeout(() => { if (!dg && !fin && !$(".ni")) draw(); }, 260); } };
    q.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); end(e.key === "Enter", true); } };
    q.onblur = () => end(true);
  }
  const store = async (ok) => { try { await host.save(T.filter((t) => t.own).map((t) => ({ n: t.n, c: t.c }))); say(ok); } catch (e) { say(e?.message || "Shablon serverga saqlanmadi"); } };
  const jump = (v) => { cur = v; C = cp(T[v].c); on = 0; H = []; R = []; open = null; lim = LIM; host.keep?.(null); };
  const A = {
    pop: (v) => { pop = pop === v ? "" : v; aq = ""; if (pop === "save") { draw(); id("nm").focus(); return 1; } if (pop === "acc" && !root.classList.contains("mob")) { draw(); id("aq").focus(); return 1; } }, close: () => { if (pop) pop = ""; else cfg = false; }, cfg: () => { cfg = !cfg; },
    tpl: (v) => { jump(+v); pop = ""; }, del: (v) => { v = +v; T.splice(v, 1); if (cur === v) jump(0); else if (cur > v) cur--; store("Shablon o'chirildi"); },
    save: () => { const t = T[cur]; if (!t.own) return A.pop("save"); t.c = cp(C); host.keep?.(null); store("Saqlandi"); },
    undo: () => { if (H.length) { R.push(J(C)); C = JSON.parse(H.pop()); on = Math.min(on, C.sh.length - 1); host.keep?.({ n: T[cur].n, c: C }); } }, redo: () => { if (R.length) { H.push(J(C)); C = JSON.parse(R.pop()); on = Math.min(on, C.sh.length - 1); host.keep?.({ n: T[cur].n, c: C }); } },
    dl: () => { busy = true; Promise.resolve(host.download(cp(C), openSet())).then(() => say("Excel yuklandi"), (e) => say(e?.message || "Excel chiqmadi")).finally(() => { busy = false; draw(); }); }, retry: () => { host.retry(); },
    per: (v) => { act(() => { C.per = v; }); pop = ""; lim = LIM; }, st: (v) => { act(() => { C.st = v; }); pop = ""; }, acc: (v) => act(() => { C.acc = !v ? [] : C.acc.includes(v) ? C.acc.filter((a) => a !== v) : [...C.acc, v]; }), clr: () => act(() => { C.st = "all"; C.acc = []; }),
    tog: (v) => act(() => { S().c.includes(v) ? rem(v) : S().c.push(v); }), sort: (v) => { keepOpen(); act(() => { const s = S(), o = s.s; s.s = o?.[0] !== v ? [v, 1] : o[1] > 0 ? [v, -1] : null; }); },
    tab: (v) => { on = +v; lim = LIM; }, rm: (v) => act(() => C.sh.splice(+v, 1)), add: (v) => { act(() => C.sh.push(sheetOf(v))); on = C.sh.length - 1; pop = ""; }, more: () => { lim += LIM; },
    open: (v) => { keepOpen(); open.has(v) ? open.delete(v) : open.add(v); }, rs: (v) => rename(v, ""),
  };
  // ---- surish: tartib bitta (ord), ro'yxat ham, jadval ham shunga qarab suriladi
  const unpick = () => root.querySelectorAll(".pk").forEach((e) => e.classList.remove("pk"));
  const colCells = (i) => [...(SC()?.querySelectorAll("tr:not(.more)") || [])].map((r) => r.cells[i + 1]);
  function pick(k, scroll) { const i = S().c.indexOf(k), q = SC(); if (i < 0 || !q) return; colCells(i).forEach((c) => c?.classList.add("pk")); WL().children[i]?.classList.add("pk"); if (scroll && !cfg) { const a = q.getBoundingClientRect(), b = q.querySelector(".H").cells[i + 1].getBoundingClientRect(); if (b.left < a.left + 42 || b.right > a.right) q.scrollBy({ left: b.left < a.left + 42 ? b.left - a.left - 42 : b.right - a.right + 4, behavior: RM ? "auto" : "smooth" }); } }
  const ghost = (c) => { const g = document.createElement("div"); g.className = c; for (const [k, v] of Object.entries(host.vars())) g.style.setProperty(k, v); document.body.append(g); return g; };
  function lift() {
    if (!dg || dead) return;
    dg.go = true; document.body.classList.add("xb-drag"); dg.l = ghost("xb-ln"); dg.l.style.display = "none"; dg.g = ghost("xb-gh");
    if (dg.t === "tab") { dg.g.style.cssText += "height:32px"; dg.g.innerHTML = `<span>${K[C.sh[dg.i].k][0]}</span>`; $(".tabs").children[dg.i].classList.add("mv"); dg.ox = -12; dg.oy = -10; return move(dg.x, dg.y); }
    liveOn(dg.b); move(dg.x, dg.y);
  }
  function liveOn(b) {
    const s = S(), k = dg.k, t = SC()?.querySelector("table"), wl = WL(), dom = [...s.c], nw = !dom.includes(k), L = { dom, nw, cells: {}, it: {}, W: {}, nx: {}, ny: {}, tx: {}, key: null, q: M ? visible() : [] };
    L.src = dg.t === "f" ? b : b.parentNode; const r = L.src.getBoundingClientRect(); L.r0 = r; dg.ox = Math.min(Math.max(dg.sx - r.left, 0), r.width); dg.oy = Math.min(Math.max(dg.sy - r.top, 0), r.height);
    if (nw) {
      dom.push(k); const w = s.w[k] || F[k][2];
      if (t) { const c = document.createElement("col"); c.style.width = `${w}px`; t.querySelector("colgroup").lastElementChild.before(c); t.style.width = `${parseFloat(t.style.width) + w}px`; [...t.rows].filter((q) => q.className !== "more").forEach((q, i) => { const e = document.createElement(i < 2 ? "th" : "td"); if (i === 1) e.innerHTML = `<span class="hb"><span>${F[k][0]}</span></span>`; if (isNum(k)) e.className = "n"; q.lastElementChild.before(e); }); }
      wl.querySelector(".em")?.remove(); const e = document.createElement("div"); e.className = "it"; e.dataset.k = k; e.innerHTML = `<span class="f">${GR}<span>${F[k][0]}</span></span>`; wl.append(e);
    }
    unpick(); let x = 0; const first = wl.querySelector(".it").offsetTop;
    dom.forEach((q, i) => { L.W[q] = s.w[q] || F[q][2]; L.nx[q] = x; x += L.W[q]; L.cells[q] = t ? colCells(i) : []; L.it[q] = wl.children[i]; L.ny[q] = L.it[q].offsetTop - first; });
    L.h = L.it[k].offsetHeight; dg.lv = L; L.first = dom[0]; if (nw) paint(dom);
    for (const e of [...L.cells[k], L.it[k]]) { e.style.transition = "none"; e.classList.add("lv"); }
    order(nw ? null : dom.indexOf(k), true); void wl.offsetWidth; for (const e of [...L.cells[k], L.it[k]]) e.style.transition = ""; t?.classList.add("live"); wl.classList.add("live");
    const g = dg.g, gw = dg.t === "h" ? Math.min(r.width, 230) : Math.min(r.width, 300); g.innerHTML = `${dg.t === "c" ? GR : ""}<span>${F[k][0]}</span>`; g.style.width = `${gw}px`; g.style.height = `${r.height}px`; if (dg.t === "h") g.classList.add("hd"); dg.ox = Math.min(dg.ox, gw - 10);
    dg.tick = setInterval(() => { const d = dg; if (!d?.lv) return; const q = SC(); let m = 0; if (d.over === "x" && q) { const a = q.getBoundingClientRect(); m = d.x > a.right - 40 ? 10 : d.x < a.left + 74 ? -10 : 0; if (m && !(m < 0 && !q.scrollLeft)) { q.scrollLeft += m; move(d.x, d.y); } } else if (d.over === "l") { const w = WL(), a = w.getBoundingClientRect(); m = d.y > a.bottom - 22 ? 6 : d.y < a.top + 18 ? -6 : 0; if (m) { w.scrollTop += m; move(d.x, d.y); } } }, 16);
  }
  function paint(c) { const L = dg.lv, sm = M?.rows.length ? sumCells(c) : null; c.forEach((k, i) => { L.q.forEach((q, n) => { const e = L.cells[k][n + 2], x = cellOf(k, i, q); if (!e) return; e.innerHTML = x.h; e.className = x.c + (k === dg.k ? " lv" : ""); e.style.setProperty("--pl", `${x.p}px`); }); const e = sm && L.cells[k][L.q.length + 2]; if (e) e.textContent = k === dg.k && L.nw ? (c.length && isNum(k) ? show(k, model({ ...S(), c: [k] }, C, rep, host.data()).sum[k]) : "") : sm[i]; }); L.first = c[0]; }
  function order(at, quiet) {
    const d = dg, L = d.lv, k = d.k, oth = L.dom.filter((q) => q !== k), ord = at === null ? oth : [...oth.slice(0, at), k, ...oth.slice(at)], key = ord.join(); if (key === L.key) return;
    L.key = key; const jumpIn = at !== null && (L.tx[k] === undefined || L.hid), mine = [...L.cells[k], L.it[k]]; let x = 0; if (jumpIn) for (const e of mine) e.style.transition = "none";
    ord.forEach((q, i) => { for (const c of L.cells[q]) c.style.transform = `translateX(${x - L.nx[q]}px)`; L.tx[q] = x; L.it[q].style.transform = `translateY(${i * L.h - L.ny[q]}px)`; if (L.cells[q][0]) L.cells[q][0].textContent = letter(i); if (q === k) L.x = x; x += L.W[q]; });
    if (jumpIn) { void root.offsetWidth; for (const e of mine) e.style.transition = ""; }
    L.hid = at === null; for (const e of mine) e.classList.toggle("off", L.hid); if (ord[0] && ord[0] !== L.first && M) paint(ord);
    const sm = $(".cp small"), q = SC(); if (sm) sm.textContent = ord.length;
    if (!quiet && at !== null && d.over !== "x" && q) { const v = q.clientWidth - 42; if (L.x < q.scrollLeft || L.x + L.W[k] > q.scrollLeft + v) q.scrollTo({ left: Math.max(0, L.x - (v - L.W[k]) / 2), behavior: RM ? "auto" : "smooth" }); }
  }
  function move(x, y) {
    const d = dg, g = d.g; d.x = x; d.y = y; const gx = x - d.ox, gy = y - d.oy; g.style.left = `${gx}px`; g.style.top = `${gy}px`; d.at = null;
    if (d.t === "tab") { const b = $(".tabs"), r = b.getBoundingClientRect(), L = [...b.children]; d.l.style.display = "none"; if (x > r.left - 40 && x < r.right + 40 && y > r.top - 40 && y < r.bottom + 40) { d.at = L.filter((e) => { const q = e.getBoundingClientRect(); return x > q.left + q.width / 2; }).length; const q = L[Math.min(d.at, L.length - 1)].getBoundingClientRect(); Object.assign(d.l.style, { display: "block", left: `${(d.at < L.length ? q.left : q.right) - 1}px`, top: `${r.top}px`, width: "3px", height: `${r.height}px` }); } return; }
    const L = d.lv, oth = L.dom.filter((q) => q !== d.k), q = SC(), wl = WL(), wr = wl.getBoundingClientRect(); d.over = "";
    if (wr.width && inside(wr, x, y)) { d.over = "l"; d.at = Math.max(0, Math.min(oth.length, Math.floor((y - wr.top + wl.scrollTop) / L.h))); }
    else if (!cfg && q && inside(q.getBoundingClientRect(), x, y)) { d.over = "x"; const c = (d.t === "h" ? gx + L.W[d.k] / 2 : x) - q.getBoundingClientRect().left - 42 + q.scrollLeft; let a = 0, best = Infinity; for (let i = 0; i <= oth.length; i++) { const m = Math.abs(a + L.W[d.k] / 2 - c); if (m < best) { best = m; d.at = i; } a += L.W[oth[i]] || 0; } }
    g.classList.toggle("out", d.at === null && d.t !== "f"); order(d.at);
  }
  function end(ok) {
    clearTimeout(hold); const d = dg; if (!d) return;
    if (d.rz) { dg = null; document.body.classList.remove("xb-rz"); if (d.b !== J(C)) { H.push(d.b); R = []; host.keep?.({ n: T[cur].n, c: C }); } jd = Date.now(); return draw(); }
    if (!d.go) { dg = null; unpick(); if (stale) draw(); return; }
    jd = Date.now(); document.body.classList.remove("xb-drag");
    if (d.t === "tab") { dg = null; d.g.remove(); d.l.remove(); if (ok && d.at !== null) act(() => { const a = C.sh[on], [q] = C.sh.splice(d.i, 1); C.sh.splice(d.at > d.i ? d.at - 1 : d.at, 0, q); on = C.sh.indexOf(a); }); return draw(); }
    clearInterval(d.tick); const L = d.lv, g = d.g, k = d.k, keep = ok && d.at !== null, back = !keep && (!ok || d.t === "f"); if (!ok) order(L.nw ? null : L.dom.indexOf(k), true); dg = null;
    let r = back ? L.src.getBoundingClientRect() : null; if (keep) { const e = d.over === "x" ? L.cells[k][1] : L.it[k]; e.style.transition = "none"; r = e.getBoundingClientRect(); e.style.transition = ""; }
    g.classList.add("go"); if (r) Object.assign(g.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${Math.min(r.width, 300)}px`, height: `${r.height}px` }); else g.classList.add("bye");
    fin = () => { fin = null; clearTimeout(ft); g.remove(); d.l.remove(); if (ok) act(() => { if (keep) place(k, d.at); else if (!L.nw) rem(k); }); draw(); if (keep) { const i = S().c.indexOf(k); colCells(i).slice(1).forEach((c) => c?.classList.add("js")); id(`c-${k}`)?.parentNode.classList.add("js"); } };
    ft = setTimeout(() => fin?.(), RM ? 0 : 190);
  }
  // ---- hodisalar
  const onClick = (e) => { if (Date.now() - jd < 250 && root.contains(e.target)) { e.preventDefault(); e.stopPropagation(); return; } fin?.(); const b = root.contains(e.target) ? e.target.closest("[data-a]") : null; if (b?.dataset.a === "ed") { pop = ""; return edit(b, b.dataset.v); } if (!b) { if (pop && !e.target.closest?.(".xb .pop")) { pop = ""; draw(); } return; } if (b.disabled) return; const a = b.dataset.a; if (pop && !b.closest(".pw") && a !== "close") pop = ""; if (!A[a](b.dataset.v)) draw(); };
  const onInput = (e) => { const i = e.target.dataset.id; if (i === "q") { fq = e.target.value.trim(); fields(); } else if (i === "aq") { aq = e.target.value.trim(); $(".al").innerHTML = accList(); } };
  const onChange = (e) => { const v = e.target.value, i = e.target.dataset.id; if (!v || (i !== "d1" && i !== "d2")) return; act(() => { const [x, y] = range(); C.per = "own"; C.from = i === "d1" ? v : x; C.to = i === "d2" ? v : y; if (C.to < C.from) { if (i === "d1") C.to = v; else C.from = v; } }); draw(); };
  const onSubmit = (e) => { e.preventDefault(); const n = id("nm").value.trim(); if (!n) return; T.push({ n, c: cp(C), own: 1 }); cur = T.length - 1; pop = ""; host.keep?.(null); draw(); store("Shablon saqlandi"); };
  const onKey = (e) => {
    if (e.key === "Escape" && (dg || pop || cfg)) { e.stopPropagation(); if (dg) return end(false); A.close(); return draw(); }
    if (!root.contains(e.target) && e.target !== document.body) return;
    fin?.(); const z = (e.ctrlKey || e.metaKey) && e.key.toLowerCase(); if (z === "z" || z === "y") { if (e.target.tagName === "INPUT") return; e.preventDefault(); A[z === "y" || e.shiftKey ? "redo" : "undo"](); return draw(); }
    const b = e.target.closest?.("[data-d=c]"); if (!b) return; const k = b.dataset.v; if (e.key === "Delete") { act(() => rem(k)); return draw(); }
    const m = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (!m || !e.altKey) return; e.preventDefault(); const j = S().c.indexOf(k) + m; if (j < 0 || j >= S().c.length) return; act(() => place(k, j)); draw();
  };
  const onDown = (e) => {
    if (e.button || dg || !root.contains(e.target)) return; let t = e.target; if (fin) { fin(); t = document.elementFromPoint(e.clientX, e.clientY); }
    const r = t?.closest?.("[data-r]"); if (r) { dg = { rz: 1, k: r.dataset.r, x: e.clientX, b: J(C), id: e.pointerId }; dg.i = S().c.indexOf(dg.k); dg.ws = M.heads[dg.i].w; document.body.classList.add("xb-rz"); e.preventDefault(); return; }
    const b = t?.closest?.("[data-d]"); if (!b) return; dg = { b, t: b.dataset.d, k: b.dataset.v, i: +b.dataset.v, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, tc: e.pointerType === "touch", id: e.pointerId };
    if (dg.tc) hold = setTimeout(lift, 220); else if (dg.t !== "tab") pick(dg.k, dg.t !== "h");
  };
  const onMove = (e) => {
    if (!dg || e.pointerId !== dg.id) return;
    if (dg.rz) { const w = Math.max(56, Math.round(dg.ws + e.clientX - dg.x)), t = SC().querySelector("table"); S().w[dg.k] = w; M.heads[dg.i].w = w; t.querySelectorAll("col")[dg.i + 1].style.width = `${w}px`; t.style.width = `${M.heads.reduce((a, h) => a + h.w, 42)}px`; return; }
    if (!dg.go) { if (Math.hypot(e.clientX - dg.sx, e.clientY - dg.sy) < 5) return; if (dg.tc) { clearTimeout(hold); dg = null; return; } dg.x = e.clientX; dg.y = e.clientY; return lift(); }
    move(e.clientX, e.clientY);
  };
  const onUp = () => end(true), onCancel = () => end(false), onTouch = (e) => { if (dg?.go || dg?.rz) e.preventDefault(); }, onMenu = (e) => { if (e.target.closest?.("[data-d]")) e.preventDefault(); };
  const on_ = [[document, "click", onClick], [root, "input", onInput], [root, "change", onChange], [root, "submit", onSubmit], [document, "keydown", onKey], [document, "pointerdown", onDown], [document, "pointermove", onMove], [document, "pointerup", onUp], [document, "pointercancel", onCancel], [document, "touchmove", onTouch, { passive: false }], [root, "contextmenu", onMenu]];
  for (const [t, n, f, o] of on_) t.addEventListener(n, f, o);
  const idle = () => !dg && !fin && !$(".ni") && !(pop && root.contains(document.activeElement) && document.activeElement.tagName === "INPUT");
  let lastW = 0; const ro = new ResizeObserver(() => { const w = root.clientWidth; if (w === lastW) return; lastW = w; if (idle()) draw(); else stale = true; }); ro.observe(root);
  draw();
  return {
    refresh() { if (idle()) draw(); else stale = true; },
    destroy() { dead = true; ro.disconnect(); clearTimeout(hold); clearTimeout(ft); clearTimeout(tm); clearInterval(dg?.tick); dg?.g?.remove(); dg?.l?.remove(); document.querySelectorAll(".xb-gh,.xb-ln").forEach((e) => e.remove()); document.body.classList.remove("xb-drag", "xb-rz"); for (const [t, n, f, o] of on_) t.removeEventListener(n, f, o); root.innerHTML = ""; },
  };
}
