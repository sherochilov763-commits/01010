// TgKassa.jsx — Telegram mini-ilova «UVIX kassa» (/tg/kassa, /tg/kalendar): naqd kirim, rasxod, ochiq qolganlar va kalendar.
// Yozish qoidalari serverda, bot bilan bitta (backend/cash-app.js). Bu yerda faqat ekranlar. Hech narsa oxirgi bosishsiz yozilmaydi.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { call, haptic, initDataFromHash, loadTgScript, setToken, tg } from "./tgApi.js";
import CSS from "./kassaCss.js";
import { Av, I } from "./kassaPics.jsx";
import KassaKalendar from "./KassaKalendar.jsx";
import { NAME, addDays, dayName, fmt, m2, sgn } from "./kassaFmt.js";

const num = (v) => Number(String(v ?? "").replace(/\D/g, "")) || 0;
const norm = (s) => String(s || "").toLowerCase().replace(/[‘’ʻʼ`´']/g, "").replace(/\s+/g, " ").trim();
const buzz = (k) => { try { tg()?.HapticFeedback?.notificationOccurred(k); } catch { /* */ } };
const opId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
const UNDO_MS = 5 * 60 * 1000;
const CHIPS = { in: ["avans", "qolgan puli", "to'liq to'ladi"], Taksi: ["yetkazish", "ustaga", "montajga"], Benzin: ["mashinaga"], "Bo'yoq": ["oq", "lak", "rangli"], Ovqat: ["jamoaga", "mehmonga"], Ijara: ["sex", "ofis"], Boshqa: ["asbob", "pochta"] };
const OTHER = ["Taksi", "Benzin", "Bo'yoq", "Ovqat", "Ijara", "Boshqa"];
// Kvadratga qarab bo'lish (serverdagi splitByArea bilan bir xil): birortasiniki noma'lum bo'lsa — teng, jami aynan
export function splitByArea(total, areas) {
  const sum = areas.reduce((a, x) => a + (x > 0 ? x : 0), 0), by = areas.every((x) => x > 0), step = total >= areas.length * 10000 ? 1000 : 1;
  let used = 0;
  return areas.map((x, i) => { const v = i === areas.length - 1 ? total - used : Math.max(1, Math.round((total * (by ? x / sum : 1 / areas.length)) / step) * step); used += v; return v; });
}
const hit = (x, q) => { const t = norm(q), d = q.replace(/\D/g, ""); return !t || (!/\p{L}/u.test(q) && d.length >= 2 ? x.s.replace(/\s/g, "").includes(d) : norm(x.s).includes(t)); };

function Curve({ days }) {
  const v = days.filter((d) => !d.future && !d.before).map((d) => d.close);
  if (v.length === 1) v.unshift(v[0]);
  if (v.length < 2) return null;
  const lo = Math.min(...v), hi = Math.max(...v), p = v.map((y, i) => [(i / (v.length - 1)) * 392, hi === lo ? 84 : 128 - ((y - lo) / (hi - lo)) * 88]);
  let s = `M${p[0]}`;
  for (let i = 1; i < p.length; i++) { const m = (p[i - 1][0] + p[i][0]) / 2; s += ` C${m} ${p[i - 1][1]} ${m} ${p[i][1]} ${p[i]}`; }
  const e = p[p.length - 1][1];
  return (
    <svg className="ch" viewBox="0 0 400 150" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="ksg" x2="0" y2="1"><stop stopColor="#35c98a" stopOpacity=".55" /><stop offset="1" stopColor="#35c98a" stopOpacity="0" /></linearGradient></defs>
      <path d={`${s} L400 ${e} V150 H0Z`} fill="url(#ksg)" /><path d={`${s} L400 ${e}`} fill="none" stroke="#7ff0b5" strokeWidth="3" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
export const Row = ({ e }) => (
  <div className="ks-r" data-entry={e.kind}>
    <Av name={e.title} src={e.avatar} pic={e.pic} />
    <span><b>{e.title}</b><small>{[e.hm, e.sub].filter(Boolean).join(" · ")}</small></span>
    <span className={`s n ${e.amount > 0 ? "a" : "z"}`}>{sgn(e.amount)}</span>
  </div>
);

export default function TgKassa() {
  const [gate, setGate] = useState("init"); // "init" | "" (tayyor) | matn
  const [light, setLight] = useState(false);
  const [d, setD] = useState(null); // bosh ekran
  const [cal, setCal] = useState(null); // shu oy
  const [tab, setTab] = useState(() => (/^\/tg\/kalendar/.test(window.location.pathname) ? "cal" : "home"));
  const [steps, setSteps] = useState([]); // ochiq qadamlar: oxirgisi ekranda
  const [c, setC] = useState(null); // yozilayotgan amal
  const [ls, setLs] = useState(null); // tanlash ro'yxati
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null); // natija ekrani
  const [undos, setUndos] = useState([]); // [{ id, text, at }] — oxirgisi birinchi qaytariladi
  const [ver, setVer] = useState(0);
  const undo = undos[undos.length - 1] || null, addUndo = (u) => setUndos((l) => [...l, { at: Date.now(), ...u }].slice(-5));
  const lock = useRef(false), lineRef = useRef(null), want = useRef(0);

  const load = useCallback(async (line) => {
    const n = ++want.current, l = line || lineRef.current, qs = l ? `?line=${l}` : "";
    const [a, b] = await Promise.all([call(`/kassa/app${qs}`), call(`/kassa/calendar${qs}`)]);
    if (n !== want.current) return; // kassa almashib ketgan — eski javob
    lineRef.current = a.line; setD(a); setCal(b); setVer((v) => v + 1);
  }, []);
  const refresh = useCallback((l) => load(l).then(() => setErr("")).catch((e) => setErr(e.message)), [load]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const ui = (w) => {
        if (!alive || !w) return;
        const theme = () => { const l = (w.colorScheme || "dark") === "light"; setLight(l); try { w.setHeaderColor?.(l ? "#123a4c" : "#0f2a3b"); w.setBackgroundColor?.(l ? "#f2f5f7" : "#0d151e"); } catch { /* */ } };
        try { w.ready(); w.expand(); w.disableVerticalSwipes?.(); w.onEvent?.("themeChanged", theme); } catch { /* */ }
        theme();
      };
      let init = tg()?.initData || initDataFromHash();
      if (init) loadTgScript().then(ui); else { const w = await loadTgScript(); ui(w); init = w?.initData; }
      if (!init) { if (alive) setGate("Bu sahifa Telegramda, UVIX boti orqali ochiladi: botdagi «UVIX kassa» tugmasini bosing."); return; }
      try { setToken((await call("/tg-webapp/auth", { method: "POST", body: { initData: init } })).token); await load(); if (alive) setGate(""); } catch (e) { if (alive) setGate(e.message); }
    })();
    return () => { alive = false; };
  }, [load]);
  // Botda javob berilgan savol bu yerda ham yopilsin: ilovaga qaytilganda yangilanadi
  const idle = !steps.length && !done;
  useEffect(() => {
    if (gate || !idle) return undefined;
    const f = () => { if (!document.hidden) refresh(); };
    document.addEventListener("visibilitychange", f);
    const t = setInterval(f, 60000);
    return () => { document.removeEventListener("visibilitychange", f); clearInterval(t); };
  }, [gate, idle, refresh]);
  useEffect(() => { if (!undos.length) return undefined; const t = setTimeout(() => setUndos((l) => l.slice(1)), Math.max(0, UNDO_MS - 3000 - (Date.now() - undos[0].at))); return () => clearTimeout(t); }, [undos]);

  const v = done ? "ok" : steps[steps.length - 1] || tab;
  const go = (s, x) => { haptic(); setErr(""); setQ(""); if (x) setC((o) => ({ ...o, ...x })); setSteps((o) => [...o, s]); };
  const close = () => { setSteps([]); setC(null); setDone(null); setLs(null); setErr(""); setQ(""); };
  const back = useCallback(() => {
    haptic(); setErr(""); setQ("");
    if (done) { setDone(null); setSteps([]); setC(null); return; }
    setSteps((o) => { const n = o.slice(0, -1); if (!n.length) setC(null); return n; });
  }, [done]);
  useEffect(() => { // Telegramning o'z «orqaga» tugmasi
    const b = tg()?.BackButton; if (!b) return undefined;
    try { if (steps.length || done) { b.show(); b.onClick(back); } else b.hide(); } catch { /* */ }
    return () => { try { b.offClick(back); } catch { /* */ } };
  }, [steps.length, done, back]);

  const begin = (k, x = {}) => { setLs(null); setC({ k, s: 0, d: d.today, line: d.line, op: opId(), ...x }); setErr(""); setQ(""); setDone(null); haptic("medium"); };
  const start = (k, date) => { begin(k, date ? { d: date } : {}); setSteps(["sum"]); };
  const fetchList = async (path) => { setLs(null); try { setLs(await call(path)); } catch (e) { setErr(e.message); } };
  const openWho = (x) => { fetchList(`/kassa/app/who?amount=${x.s}`); };
  const openWorks = (x) => { fetchList(`/kassa/app/works?date=${x.d}`); };
  const next = () => { if (c.k === "in") { openWho(c); go("who"); } else go("type"); };

  async function save(path, body, view, then) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setErr("");
    try {
      const r = await call(`/kassa/app/${path}`, { method: "POST", body: { amount: c?.s, line: c?.line, date: c?.d, op: c?.op, ...(c?.ask ? { ask: c.ask } : {}), ...body } });
      buzz("success");
      addUndo({ id: r.id, text: path === "has" ? r.text : r.amount ? `Yozildi: ${c?.k === "in" ? "+" : "−"}${fmt(r.amount)}` : r.title === "Hech narsa yozilmadi" ? "Yopildi" : "Saqlandi" });
      if (view) setDone({ ...r, k: c.k, fromOpen: !!c.ask, ...view(r) });
      then?.();
      await refresh();
    } catch (e) {
      buzz("error");
      if (e.code === "answered") { close(); setTab("open"); await refresh(); setErr("Bu savolga boshqa joyda javob berilgan."); } else { setErr(e.message); if (e.code === "exists") setC((o) => ({ ...o, exists: true })); }
    }
    lock.current = false; setBusy(false);
  }
  async function doUndo() {
    if (lock.current || !undo) return;
    lock.current = true; setBusy(true);
    try { await call(`/kassa/${undo.path || "app/undo"}`, { method: "POST", body: { id: undo.id } }); haptic(); close(); setUndos((l) => l.slice(0, -1)); await refresh(); } catch (e) { close(); setUndos((l) => l.slice(0, -1)); await refresh(); setErr(e.message); }
    lock.current = false; setBusy(false);
  }
  const face = (x) => ({ name: x.name, src: x.avatar });
  // Mijoz tanlandi: ishi aniq bo'lsa — izoh, bir nechta qarzi bo'lsa — qaysi ishining puli
  const pickWho = (x) => go(x.which ? "which" : "note", { acc: x, nu: null, orderIds: x.which ? null : undefined });
  const income = (note) => save("income", c.nu ? { name: c.nu.name, phone: c.nu.phone, force: !!c.nu.force, note } : { key: c.acc.key, note, ...(c.orderIds ? { orderIds: c.orderIds } : {}) }, () => ({ face: c.nu ? { name: c.nu.name } : face(c.acc) }));
  const material = (parts) => save("material", { parts }, () => ({ face: parts.length === 1 ? face([...ls.wait, ...ls.rest].find((o) => o.id === parts[0].id)) : { pic: "Material" } }));

  // «Materiali bormi?» — pul buyurtmaga yozilgach, botdagi va CRMdagi savolning o'zi
  const askMat = (list, step, fromOpen) => { begin("out", { mat: list, fromOpen }); setSteps([step]); };
  const finish = () => { const { fromOpen, has } = done; haptic(); if (has?.length) return askMat(has, "has", fromOpen); if (fromOpen) setTab("open"); close(); };
  const matNext = () => { const rest = c.mat.slice(1); if (rest.length) return askMat(rest, "has", c.fromOpen); if (c.fromOpen) setTab("open"); close(); };
  const matSay = (state) => save("has", { id: c.mat[0].id, had: !!c.mat[0].has, state, amount: c.s, op: `${c.op}${state}` }, null, matNext);

  const cls = `ks${light ? " light" : ""}`;
  if (gate) return <div className={cls}><style>{CSS}</style><div className="ks-gate" data-testid="tk-gate" role="status">{gate === "init" ? "Yuklanmoqda…" : <div><b>UVIX kassa</b>{gate}</div>}</div></div>;
  const isIn = c?.k === "in", io = isIn ? "i" : "o";
  const bar = (t) => (
    <div className={`ks-bar ${io}`}>
      <button type="button" className="ks-bk" aria-label="Orqaga" onClick={back}>{I.back}</button>
      <span className="n">{isIn ? "+" : "−"}{fmt(c.s)}<small>{t}{c.d !== d.today ? ` · ${dayName(c.d, d.today)}` : ""}</small></span>
      {!c.ask && <button type="button" className="ed" onClick={() => { haptic(); setSteps(["sum"]); setErr(""); setQ(""); }}>Summa</button>}
    </div>
  );
  const oops = err ? <div className="ks-er" role="alert">{err}</div> : null;
  const search = (ph) => <input className="ks-in" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={ph} aria-label="Qidirish" autoComplete="off" />;
  const loading = <p className="ks-nt" role="status">{err ? "" : "Yuklanmoqda…"}</p>;
  const grid = (title, items, card) => (items.length ? <section key={title}><h2>{title}</h2><div className="ks-g">{items.map(card)}</div></section> : null);
  const empty = (b, t) => <div className="ks-em"><b>{b}</b>{t}</div>;

  const V = {
    home: () => (
      <div className="ks-sc">
        <div className="ks-hero">
          {cal && <Curve days={cal.days} />}
          <div className="ks-ht"><b>UVIX kassa</b>{d.lines.length > 1 && <div className="ks-sw" role="group" aria-label="Kassa">{d.lines.map((l) => <button key={l} type="button" aria-pressed={l === d.line} onClick={() => { haptic(); refresh(l); }}>{NAME[l]}</button>)}</div>}</div>
          <small>Hozir kassada, naqd{d.lines.length > 1 ? "" : ` · ${NAME[d.line]}`}</small><div className="ks-bal n" data-testid="tk-now">{fmt(d.now)}</div>
          <div className="ks-io n"><span className="a">+{fmt(d.in)} <i>kirdi</i></span><span className="z">−{fmt(d.out)} <i>chiqdi</i></span></div>
        </div>
        <div className="ks-act"><button type="button" className="G" onClick={() => start("in")}>{I.in}Kirim</button><button type="button" className="R" onClick={() => start("out")}>{I.out}Rasxod</button></div>
        {d.open.length > 0 && <button type="button" className="ks-op" data-testid="ks-open" onClick={() => { haptic(); setTab("open"); }}><span className="ks-st" style={{ flex: "none" }}>{d.open.slice(0, 3).map((o) => <Av key={o.id} name={o.title} src={o.avatar} pic={o.pic} />)}</span><span><b>{d.open.length} ta ish ochiq qolgan</b><small>Bosib, bog'lab qo'ying</small></span>{I.next}</button>}
        {d.prev && <div className="ks-cd" data-testid="tk-prev" data-closed={d.prev.closed ? "1" : "0"}><div className="ln" style={{ marginTop: 0 }}><span><b>{d.prev.name}</b><small>{d.prev.text}</small></span><b className="n">{fmt(d.prev.sum)}</b></div></div>}
        <h2>{dayName(d.today, d.today, true)}</h2>
        {d.entries.map((e, i) => <Row key={`${e.id}${i}`} e={e} />)}
        {!d.entries.length && <p className="ks-nt">Bugun hali yozuv yo'q.</p>}
      </div>),
    open: () => (
      <div className="ks-sc">
        <div className="ks-q">Ochiq qolganlar</div>
        {d.open.map((o) => (
          <div key={o.id} className="ks-oc" data-open={o.kind}>
            <div className="ks-r"><Av name={o.title} src={o.avatar} pic={o.pic} /><span><b>{o.title}</b><small>{o.text}</small><small>{o.when}</small></span>{o.sum > 0 && <span className={`s n ${o.kind === "in" ? "a" : o.kind === "mat" ? "z" : ""}`}>{o.kind === "in" ? "+" : o.kind === "mat" ? "−" : ""}{fmt(o.sum)}</span>}</div>
            <div className="two">
              {o.kind === "wait" && <button type="button" className="p" onClick={() => askMat([{ id: o.id, name: o.title, avatar: o.avatar }], "hasSum", true)}>{o.has ? "Summasini yozish" : "Bor"}</button>}
              {o.kind === "wait" && !o.has && <button type="button" disabled={busy} onClick={() => { setC(null); save("has", { id: o.id, had: !!o.has, state: "none", op: opId() }); }}>Material kerak emas</button>}
              {(o.kind === "in" || o.kind === "what") && <button type="button" className="p" onClick={() => { const x = { s: o.sum, ask: o.id, d: o.date || d.today, line: o.line }; begin("in", x); openWho(x); setSteps(["who"]); }}>{o.kind === "in" ? "Kimdanligini tanlash" : "Pul oldim"}</button>}
              {o.kind === "mat" && <button type="button" className="p" onClick={() => { const x = { s: o.sum, ask: o.id, d: o.date || d.today, line: o.line, t: "Material" }; begin("out", x); openWorks(x); setSteps(["mat"]); }}>Buyurtmasini tanlash</button>}
              {o.kind === "what" && <><button type="button" className="p" onClick={() => { begin("out", { s: o.sum, ask: o.id, line: o.line }); setSteps(["type"]); }}>Rasxod</button><button type="button" disabled={busy} onClick={() => { setC(null); save("skip", { ask: o.id, op: opId() }); }}>Hech narsa</button></>}
            </div>
          </div>))}
        {d.open.length ? <p className="ks-nt">Taksi, ijara kabilar bu yerga tushmaydi.</p> : <div className="ks-em"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" fill="#17945a" /><path d="M36 62l17 17 32-36" fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" /></svg><b>Hammasi joyida</b>Ochiq qolgan pul yo'q.</div>}
      </div>),
    cal: () => cal && <KassaKalendar line={d.line} first={cal} ver={ver} admin={d.admin} onAdd={start} onPaid={({ record: r }) => { addUndo({ id: r.id, path: "entry/undo", text: `Yozildi: −${fmt(r.amount)}` }); refresh(); }} />,
    sum: () => <Sum c={c} io={io} today={d.today} onBack={back} onKey={(f) => setC((o) => ({ ...o, s: f(o.s) }))} onNext={next} />,
    who: () => {
      const card = (x) => <button key={x.key} type="button" data-v={x.key} onClick={() => pickWho(x)}>{x.match && <span className="m">Summasi mos</span>}<Av {...face(x)} /><b>{x.name}</b><small className={x.due ? "z n" : ""}>{x.due ? `qarzi ${fmt(x.due)}` : x.sub}</small></button>;
      const a = ls?.debt?.filter((x) => hit(x, q)), b = ls?.rest?.filter((x) => hit(x, q));
      return <>{bar("Naqd kirim")}<div className="ks-sc"><div className="ks-q">Kimdan oldingiz?</div>{search("Ism yoki telefon raqami")}{!ls?.debt ? loading : <>{grid("Qarzi bor", a, card)}{grid("Boshqalar", b, card)}{!a.length && !b.length && empty("Topilmadi", "Pastdagi tugma bilan yangi mijoz qo'shing.")}</>}</div>{oops}<div className="ks-ft"><button type="button" className="sec" onClick={() => go("newc", { nu: { name: /\p{L}/u.test(q) ? q.trim() : "", phone: "" }, exists: false })}>Yangi mijoz</button></div></>;
    },
    has: () => {
      const o = c.mat[0], b = (t, sub, f) => <button type="button" className="ks-op2" disabled={busy} onClick={f}><span><b>{t}</b><small>{sub}</small></span></button>;
      return <><div className="ks-sc" data-testid="ks-has" style={{ paddingTop: 12 }}><div className="ks-wh"><Av {...face(o)} /><span><b>{o.name}</b><small>{[o.title, o.when, m2(o.area)].filter(Boolean).join(", ")}</small></span></div><div className="ks-q">Materiali bormi?</div>
        {b("Bor", "Nechi pulligini yozasiz", () => go("hasSum", { s: 0 }))}{b("Yo'q", "Bu ishda bizning material yo'q", () => matSay("none"))}{b("Keyin aytaman", "3 kunda yozilmasa, kechqurun eslatiladi", () => { haptic(); matNext(); })}</div>{oops}</>;
    },
    hasSum: () => <><Sum c={c} io="o" today={d.today} title={`Material, ${c.mat[0].name}`} sub="Materialga nechi pul?" cta="Yozish" busy={busy} extra={<button type="button" className="sec w" disabled={busy} onClick={() => matSay("has")}>Hali bilmayman</button>} onBack={back} onKey={(f) => setC((o) => ({ ...o, s: f(o.s) }))} onNext={() => matSay("sum")} />{oops}</>,
    which: () => (
      <>{bar("Naqd kirim")}<div className="ks-sc"><div className="ks-wh"><Av {...face(c.acc)} /><span><b>{c.acc.name}</b><small className="n">Jami qarzi {fmt(c.acc.due)}</small></span></div><div className="ks-q">Qaysi ishining puli?</div>
        {c.acc.which.map((o) => <button key={o.id} type="button" className="ks-op2" data-order={o.id} onClick={() => go("note", { orderIds: [o.id] })}><span><b>{o.title || "Nomsiz ish"}</b><small>{[o.when, m2(o.area)].filter(Boolean).join(", ")}</small></span><em className="z n">{o.due ? fmt(o.due) : ""}</em></button>)}
        {c.acc.all && <button type="button" className="ks-op2" onClick={() => go("note", { orderIds: c.acc.which.map((o) => o.id) })}><span><b>Hammasiga</b><small>Hamma qarzi yopiladi</small></span><em className="n">{fmt(c.acc.due)}</em></button>}
        <button type="button" className="ks-op2" onClick={() => go("note", { orderIds: [] })}><span><b>Hisobida tursin</b><small>Keyin ishiga bog'laysiz</small></span></button></div></>),
    newc: () => {
      const ok = /\p{L}/u.test(c.nu.name), set = (x) => setC((o) => ({ ...o, exists: false, nu: { ...o.nu, force: false, ...x } })), ph = num(c.nu.phone) ? String(c.nu.phone).replace(/\D/g, "").length : 0, bad = ph > 0 && (ph < 9 || ph > 15);
      return <>{bar("Naqd kirim")}<form className="ks-vw" style={{ animation: "none" }} onSubmit={(e) => { e.preventDefault(); if (ok && !bad) go("note", { acc: null }); }}><div className="ks-sc"><div className="ks-q">Yangi mijoz</div><input className="ks-in" value={c.nu.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ismi" aria-label="Ismi" autoComplete="off" autoFocus /><input className="ks-in" value={c.nu.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="Telefoni, bo'lmasa bo'sh qoldiring" aria-label="Telefoni" inputMode="tel" autoComplete="off" /><p className="ks-nt l">{bad ? "Raqam to'liq emas. Masalan: 90 123 45 67" : "Keyin shu odam Telegramdan yozsa, bot «o'shami?» deb so'raydi va bog'laydi."}</p></div><div className="ks-ft"><button type="submit" className="cta i" disabled={!ok || bad}>Davom etish</button></div></form></>;
    },
    type: () => {
      const b = (n, s, w) => <button key={n} type="button" className={w ? "w" : ""} data-v={n} onClick={() => { if (n === "Material") { openWorks(c); go("mat", { t: n, split: null }); } else if (n === "Xodimga") { fetchList("/kassa/app/staff"); go("emp", { t: n }); } else go("note", { t: n }); }}><Av pic={n} name={n} /><span><b>{n}</b>{s && <small>{s}</small>}</span></button>;
      return <>{bar("Naqd rasxod")}<div className="ks-sc"><div className="ks-q">Nimaga ketdi?</div><div className="ks-g ks-ty">{b("Material", "Qaysi buyurtmaga ekanini tanlaysiz", 1)}{b("Xodimga", "Oylik, avans yoki bonus", 1)}{OTHER.map((x) => b(x))}</div></div></>;
    },
    mat: () => {
      const sp = c.split, on = (o) => sp?.includes(o.id);
      const card = (o) => <button key={o.id} type="button" data-v={o.id} disabled={busy} aria-pressed={sp ? on(o) : undefined} onClick={() => { haptic(); if (sp) setC((x) => ({ ...x, split: on(o) ? sp.filter((i) => i !== o.id) : [...sp, o.id] })); else material([{ id: o.id, amount: c.s }]); }}>{on(o) && <span className="m">Tanlandi</span>}<Av {...face(o)} /><b>{o.name}</b>{o.title && <small>{o.title}</small>}<small>{[o.when, m2(o.area)].filter(Boolean).join(", ")}</small></button>;
      const a = ls?.wait?.filter((x) => hit(x, q)), b = ls?.rest?.filter((x) => hit(x, q));
      const share = () => { const os = sp.map((i) => [...ls.wait, ...ls.rest].find((o) => o.id === i)), areas = os.map((o) => o.area); go("al", { al: splitByArea(c.s, areas).map((n, i) => ({ o: os[i], n })), byArea: areas.every((x) => x > 0) }); };
      return <>{bar("Material")}<div className="ks-sc"><div className="ks-q">{sp ? "Qaysilariga?" : "Qaysi buyurtmaga?"}</div>{search("Akkaunt nomi")}{!ls?.wait ? loading : <>{grid("Material kutyapti", a, card)}{grid("Boshqa ishlar", b, card)}{!a.length && !b.length && empty("Topilmadi", q ? "Ismini boshqacha yozib ko'ring." : "Hozircha buyurtma yo'q.")}</>}</div>{oops}
        <div className="ks-ft">{sp ? <><button type="button" className="sec" style={{ flex: "none" }} onClick={() => { haptic(); setC((x) => ({ ...x, split: null })); }}>Bitta ishga</button><button type="button" className="cta o" disabled={sp.length < 2} onClick={share}>{sp.length < 2 ? "Kamida 2 tasini tanlang" : `${sp.length} ta ishga bo'lish`}</button></> : <><button type="button" className="sec" onClick={() => { haptic(); setC((x) => ({ ...x, split: [] })); }}>Bo'lib yozish</button><button type="button" className="sec" disabled={busy} onClick={() => material([])}>Umumiy material</button></>}</div></>;
    },
    al: () => {
      const last = c.al.length - 1, bad = c.al.some((x) => x.n <= 0);
      const set = (i, n) => setC((x) => { const al = x.al.map((y, j) => (j === i ? { ...y, n } : y)); al[last] = { ...al[last], n: x.s - al.slice(0, -1).reduce((s, y) => s + y.n, 0) }; return { ...x, al }; });
      return <>{bar("Material")}<div className="ks-sc"><div className="ks-q">{c.byArea ? "Kvadratiga qarab bo'ldim" : "Teng bo'ldim"}</div>{c.al.map((x, i) => <label key={x.o.id} className="ks-al"><Av {...face(x.o)} /><span><b>{x.o.name}</b><small>{m2(x.o.area) || "kvadrati yo'q"}</small></span><input inputMode="numeric" aria-label={`${x.o.name} summasi`} value={x.n < 0 ? `−${fmt(-x.n)}` : fmt(x.n)} readOnly={i === last} onChange={(e) => set(i, num(e.target.value))} /></label>)}<p className="ks-nt l">{bad ? "Jami chiqimdan oshib ketdi yoki nol qoldi." : "Summani o'zgartirsangiz, qolgani oxirgisiga tushadi."}</p></div>{oops}<div className="ks-ft"><button type="button" className="cta o" disabled={bad || busy} onClick={() => material(c.al.map((x) => ({ id: x.o.id, amount: x.n })))}>Shunday yozish</button></div></>;
    },
    emp: () => <>{bar("Xodimga")}<div className="ks-sc"><div className="ks-q">Kimga berdingiz?</div>{!ls?.items ? loading : ls.items.length ? <div className="ks-g">{ls.items.map((x) => <button key={x.id} type="button" data-v={x.id} onClick={() => go("ek", { emp: x })}><Av name={x.name} /><b>{x.name}</b>{x.total !== null && <small className="n">{x.total ? `shu oyda ${fmt(x.total)}` : "shu oyda olmagan"}</small>}</button>)}</div> : empty("Xodim yo'q", "Xodimlar bo'limida qo'shiladi.")}</div>{oops}</>,
    ek: () => <>{bar("Xodimga")}<div className="ks-sc"><div className="ks-wh"><Av name={c.emp.name} /><span><b>{c.emp.name}</b>{c.emp.total !== null && <small className="n">Shu oyda oldi: {fmt(c.emp.total)}</small>}</span></div><div className="ks-q">Bu nima?</div><div className="ks-k3">{["Oylik", "Avans", "Bonus"].map((x) => <button key={x} type="button" disabled={busy} onClick={() => save("wage", { empId: c.emp.id, sub: x }, (r) => ({ face: { name: r.name } }))}>{x}</button>)}</div></div>{oops}</>,
    note: () => <Note key={c.op} c={c} bar={bar(isIn ? "Naqd kirim" : "Naqd rasxod")} oops={oops} busy={busy} io={io}
      onForce={() => setC((o) => ({ ...o, exists: false, nu: { ...o.nu, force: true } }))} onSame={() => { const p = c.nu.phone; openWho(c); setC((o) => ({ ...o, exists: false, nu: null })); setSteps(["sum", "who"]); setErr(""); setQ(p); }}
      onSave={(n) => (isIn ? income(n) : save("expense", { type: c.t, note: n }, () => ({ face: { pic: c.t } })))} />,
    ok: () => (
      <div className={`ks-ok ${done.k === "in" ? "i" : "o"}`} data-testid="ks-ok">
        <div><Av {...done.face} /><div className="ks-tk">{I.ok}</div><strong className="n">{done.k === "in" ? "+" : "−"}{fmt(done.amount)}</strong><h3>{done.title}</h3><p className="n">{done.text}</p></div>
        {done.promise && <Promise0 p={done.promise} today={d.today} />}
        <div className="two">{undo?.id === done.id ? <button type="button" disabled={busy} data-testid="tk-undo" onClick={doUndo}>Bekor qilish</button> : <span />}<button type="button" className="p" onClick={finish}>{done.has?.length ? "Davom etish" : "Tayyor"}</button></div>
      </div>),
  };
  const isTab = ["home", "open", "cal"].includes(v);
  return (
    <div className={cls} data-testid="tk-app">
      <style>{CSS}</style>
      <div key={v} className="ks-vw">{V[v]()}</div>
      {isTab && oops}
      {isTab && undo && <div className="ks-un" role="status" data-testid="tk-toast"><span className="n">{undo.text}</span><button type="button" disabled={busy} data-testid="tk-undo" onClick={doUndo}>Bekor qilish</button></div>}
      {isTab && <nav aria-label="Bo'limlar">{[["home", "Bugun", I.home], ["open", "Ochiq qolgan", I.list], ["cal", "Kalendar", I.cal]].map(([a, t, i]) => <button key={a} type="button" aria-current={a === v ? "page" : undefined} onClick={() => { haptic(); setErr(""); setTab(a); }}>{i}{t}{a === "open" && d.open.length > 0 && <em>{d.open.length}</em>}</button>)}</nav>}
    </div>
  );
}

// Summa terish
function Sum({ c, io, today, title, sub, cta, extra, busy, onBack, onKey, onNext }) {
  const press = (k) => { haptic(); onKey((s) => { const t = k === "<" ? String(s || "").slice(0, -1) : String(s || "") + k; return t.length <= 10 ? Number(t) || 0 : s; }); };
  useEffect(() => { // kompyuterdagi Telegramda klaviatura bilan
    const f = (e) => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === "Backspace") press("<"); else if (e.key === "Enter" && e.target.tagName !== "BUTTON" && c.s >= 100 && !busy) onNext(); };
    document.addEventListener("keydown", f); return () => document.removeEventListener("keydown", f);
  });
  const s = fmt(c.s);
  return (
    <div className={`ks-sum ${io}`}>
      <div className="ks-hd"><button type="button" className="ks-bk" aria-label="Orqaga" onClick={onBack}>{I.back}</button><b>{title || `${c.k === "in" ? "Kirim" : "Rasxod"}${c.d !== today ? `, ${dayName(c.d, today)}` : ""}`}</b></div>
      <div className="ks-big"><div className={`n${s.length > 10 ? " l" : ""}`} data-testid="ks-sum">{s}</div><p>{sub || `${NAME[c.line]} naqd, so'm`}</p></div>
      <div className="ks-kp">{["1", "2", "3", "4", "5", "6", "7", "8", "9", "000", "0"].map((x) => <button key={x} type="button" onClick={() => press(x)}>{x}</button>)}<button type="button" className="f" aria-label="O'chirish" onClick={() => press("<")}>{I.del}</button><button type="button" className={`cta ${io}`} disabled={busy || c.s < 100} onClick={onNext}>{cta || (c.k === "in" ? "Kimdan?" : "Nimaga?")}</button>{extra}</div>
    </div>
  );
}
// Izoh — oxirgi qadam
function Note({ c, bar, oops, busy, io, onSave, onForce, onSame }) {
  const [t, setT] = useState("");
  const inp = useRef(null), isIn = c.k === "in";
  const info = useMemo(() => {
    if (!isIn) return "Umumiy rasxod";
    if (c.nu || !c.acc) return "Yangi mijoz. Puli hisobida turadi";
    const ids = c.orderIds || (c.acc.one ? [c.acc.one.id] : []), os = c.acc.one ? [c.acc.one] : (c.acc.which || []).filter((o) => ids.includes(o.id));
    if (!os.length) return "Puli hisobida turadi";
    if (os[0].pend) return "CRMda kutilayotgan to'lovi tasdiqlanadi";
    const due = os.reduce((s, o) => s + o.due, 0);
    return `${due > c.s ? `Qarzi qoladi: ${fmt(due - c.s)}` : "Qarzi yopiladi"}${c.s > due ? `\nHisobida turadi: ${fmt(c.s - due)}` : ""}`;
  }, [c, isIn]);
  return (
    <form className="ks-vw" style={{ animation: "none" }} onSubmit={(e) => { e.preventDefault(); if (!busy && !c.exists) onSave(t.trim()); }}>
      {bar}
      <div className="ks-sc"><div className="ks-wh">{isIn ? <Av name={c.nu ? c.nu.name : c.acc.name} src={c.nu ? null : c.acc.avatar} /> : <Av pic={c.t} name={c.t} />}<span><b>{isIn ? (c.nu ? c.nu.name : c.acc.name) : c.t}</b><small className="n">{info}</small></span></div>
        <div className="ks-q">Izoh</div><input ref={inp} className="ks-in" value={t} maxLength={160} onChange={(e) => setT(e.target.value)} placeholder="Yozmasangiz ham bo'ladi" aria-label="Izoh" autoComplete="off" />
        <div className="ks-ch">{CHIPS[isIn ? "in" : c.t].map((x) => <button key={x} type="button" onClick={() => { haptic(); setT(x); }}>{x}</button>)}</div></div>
      {oops}
      <div className="ks-ft">{c.exists ? <><button type="button" className="sec" onClick={onForce}>Yo'q, yangi mijoz</button><button type="button" className="cta i" onClick={onSame}>O'sha mijoz</button></> : <button type="submit" className={`cta ${io}`} disabled={busy}>{busy ? "Yozilyapti…" : isIn ? "Kirimni yozish" : "Rasxodni yozish"}</button>}</div>
    </form>
  );
}
// Qisman to'lovdan keyin: «Qolgani qachon beriladi?» — kalendarda va ertalabki eslatmada chiqadi
function Promise0({ p, today }) {
  const [st, setSt] = useState("");
  const set = async (date) => { haptic(); setSt("…"); try { await call("/kassa/promise", { method: "POST", body: { orderId: p.orderId, date, amount: p.due } }); setSt(`Kalendarga yozildi: ${dayName(date, today)}, ${fmt(p.due)}`); } catch (e) { setSt(e.message); } };
  return (
    <div className="ks-pr" data-testid="tk-promise"><b>{st && st !== "…" ? st : "Qolgani qachon beriladi?"}</b>
      {(!st || st === "…") && <div>{[["Ertaga", 1], ["3 kunda", 3], ["Bir haftada", 7]].map(([t, n]) => <button key={n} type="button" disabled={!!st} onClick={() => set(addDays(today, n))}>{t}</button>)}<label>Sana<input type="date" min={today} max={addDays(today, 90)} aria-label="Sana" onChange={(e) => { if (e.target.value >= today) set(e.target.value); }} /></label></div>}
    </div>
  );
}
