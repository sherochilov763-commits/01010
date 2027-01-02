// PaymeView.jsx — «Karta rasxodlari» (Payme Excel): har karta alohida; kalendar va Pul bilan sverka (tasdiqlangan chizma, 02.01.2027).
// Excel to'lovlari Pulga o'zicha qo'shilmaydi — faqat «Pulga qo'shish» bosilganda.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, FileSpreadsheet, Lock, Upload } from "lucide-react";
import { Button, Modal } from "../../components/ui.jsx";
import { fetchPayme, paymeReq } from "../../storage.js";
import { KINDS, isApart, kindOf, readPaymeFile } from "../../lib/payme.js";
import { ToPul, TP_CSS } from "./ToPul.jsx";
import { todayStr } from "../../lib/format.js";
import { THEME } from "../../theme.js";

const M = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"], W = ["dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba", "yakshanba"];
const WHO = [["me", "Faqat siz", "Boshqa xodimlarda menyuda ham chiqmaydi"], ["admins", "Hamma rahbarlar", "Administrator huquqi bor har kim"], ["managers", "Rahbar va menejerlar", "Katta menejer ham to'lovlarni ko'radi"]];
const ST = [["miss", "Xabari kelmagan"], ["diff", "Summasi boshqa"], ["pul", "Faqat Pulda"], ["ok", "Mos keldi"], ["add", "Pulga qo'shildi"]];
const grp = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
const som = (v) => { const c = Math.round(v * 100), r = Math.abs(c % 100); return grp((c - (c % 100)) / 100) + (r ? `,${String(r).padStart(2, "0")}` : ""); };
const ming = (v) => (v < 500 ? "<1" : grp(Math.round(v / 1000)));
const add = (l) => l.reduce((a, r) => a + Math.round(r.s * 100), 0) / 100;
const dl = (d) => `${Number(d.slice(8))}-${M[Number(d.slice(5, 7)) - 1].toLowerCase()}`;
const dow = (d) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7;
const shift = (m, n) => { const [y, k] = m.split("-").map(Number); return new Date(Date.UTC(y, k - 1 + n, 1)).toISOString().slice(0, 7); };
const split = (l) => { const o = l.filter((r) => !r.in); return { all: o, spend: o.filter((r) => !isApart(r.kd)), naqd: o.filter((r) => r.kd === "naqd"), konv: o.filter((r) => r.kd === "konv"), inc: l.filter((r) => r.in) }; };
const own = (r) => r.c && !/[а-яё]/i.test(r.c); // egasi yozgan izoh — nom o'rnida
const K_CARD = "uvix:paymeCard";

const CSS = `
.pm{container-type:inline-size;color:var(--tx);font-size:14px;font-variant-numeric:tabular-nums}.pm button,.pm select{font:inherit;color:inherit;cursor:pointer}.pm :where(button){border:0;background:none;padding:0;text-align:start}.pm p,.pm h2{margin:0}.pm h2{font-size:16px;font-weight:600}.pm :focus-visible{outline:2px solid var(--ac);outline-offset:2px}
.pm-top{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center}.pm-seg{display:flex;flex-wrap:wrap;gap:4px;background:var(--ch);border-radius:10px;padding:4px}.pm-seg button{min-height:36px;padding:0 13px!important;border-radius:7px;color:var(--mu);font-weight:600;font-size:13.5px;display:flex;gap:7px;align-items:center}.pm-seg [aria-pressed=true]{background:var(--on);color:var(--tx);box-shadow:0 1px 3px #0002}
.pm-n{font-size:12px;font-weight:700;border-radius:6px;padding:0 6px;background:var(--amb);color:var(--am)}.pm-act{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.pm-tabs{display:flex;gap:22px;border-bottom:1px solid var(--ln);margin-top:12px}.pm-tabs button{padding:10px 2px!important;min-height:44px;margin-bottom:-1px;border-bottom:2.5px solid transparent!important;color:var(--mu);font-weight:600;font-size:14.5px;display:flex;gap:7px;align-items:center}.pm-tabs [aria-selected=true]{color:var(--tx);border-color:var(--tx)!important}
.pm-bar{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;margin:14px 0 12px}.pm-mon{display:flex;align-items:center;gap:4px}.pm-mon b{font-size:16px;min-width:8.4em;text-align:center}.pm-mon button{width:38px;height:38px;border:1px solid var(--ln)!important;border-radius:8px;background:var(--cd)!important;display:grid;place-items:center}.pm-tg{display:flex;gap:8px;align-items:center;min-height:38px;color:var(--mu);font-weight:500;cursor:pointer}.pm-tg input{width:18px;height:18px;margin:0;accent-color:var(--ac)}
.pm-warn{background:var(--amb);color:var(--am);border-radius:10px;padding:10px 14px;font-weight:600;font-size:13.5px;margin-bottom:12px}
.pm-fig{display:grid;grid-template-columns:1.35fr 1fr 1fr 1fr;background:var(--cd);border:1px solid var(--ln);border-radius:12px;margin-bottom:14px}.pm-fig div{padding:13px 18px;min-width:0}.pm-fig div+div{border-left:1px solid var(--ln)}.pm-fig span,.pm-fig small{display:block;color:var(--mu);font-size:13px}.pm-fig b{display:block;font-size:19px;font-weight:600;letter-spacing:-.4px;margin-top:2px}.pm-fig div:first-child b{font-size:24px;font-weight:700}
.pm-two{display:grid;grid-template-columns:minmax(0,1.75fr) minmax(290px,1fr);gap:14px;align-items:start}.pm-c{background:var(--cd);border:1px solid var(--ln);border-radius:12px;padding:16px;min-width:0}
.pm-g{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px}.pm-g>i{font-style:normal;text-align:center;color:var(--mu);font-size:13px}.pm-d{min-height:84px;border:1px solid var(--ln)!important;border-radius:8px;padding:7px 8px!important;display:flex!important;flex-direction:column;gap:2px;overflow:hidden;min-width:0}.pm-d:hover:not(:disabled){border-color:var(--ac)!important}.pm-d:disabled{cursor:default!important;border-color:transparent!important;background:var(--sf)!important}.pm-d.on{border-color:var(--ac)!important;box-shadow:0 0 0 1px var(--ac)}.pm-d i{font-style:normal;font-size:13px;color:var(--mu);line-height:1.2}.pm-d.now i{color:var(--acx);font-weight:700}.pm-d b{font-size:15px;font-weight:600;line-height:1.25;white-space:nowrap;letter-spacing:-.3px}.pm-d em{font:500 12.5px/1.3 inherit;font-style:normal;font-size:12.5px;white-space:nowrap;color:var(--mu)}.pm-d em.in{color:var(--gr)}.pm-ds{display:flex;gap:4px;margin-top:auto;flex-wrap:wrap}.pm-dt{width:8px;height:8px;border-radius:50%;background:var(--c);flex:none}
.pm-nt{color:var(--mu);font-size:13px;margin-top:12px!important;max-width:80ch}.pm-h{display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:32px}.pm-lk{color:var(--acx)!important;font-weight:600;font-size:13px;min-height:32px}.pm-ls{max-height:520px;overflow-y:auto}.pm-dh{font-weight:600;font-size:13px;padding-top:12px}
.pm-p{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:0 8px;padding:9px 0;border-bottom:1px solid var(--ln)}.pm-p time{color:var(--mu);font-size:13px;line-height:20px}.pm-p strong{font-weight:600;overflow-wrap:anywhere}.pm-p .a{font-weight:600;white-space:nowrap}.pm .gr{color:var(--gr)}.pm-p small{grid-column:2/4;color:var(--mu);font-size:13px}.pm-p label{grid-column:2/4;justify-self:start;display:flex;align-items:center;gap:7px;margin-top:4px;padding-left:9px;border-radius:7px;background:var(--ch)}.pm-p select{border:0;background:transparent;min-height:30px;font-size:13px}.pm-p option{background:var(--cd);color:var(--tx)}.pm-t{border-radius:5px;padding:0 6px;background:var(--amb);color:var(--am);font-weight:600}
.pm-k{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:2px 26px;margin-top:8px}.pm-k button{display:grid;grid-template-columns:10px minmax(0,1fr) auto;gap:5px 9px;align-items:center;padding:8px!important;border-radius:8px;min-height:46px}.pm-k button:hover{background:var(--ch)}.pm-k [aria-pressed=true]{background:var(--ch);box-shadow:inset 0 0 0 1px var(--ac)}.pm-k small{color:var(--mu);font-size:13px}.pm-k u{grid-column:2/4;height:5px;border-radius:3px;background:var(--ch);overflow:hidden}.pm-k u i{display:block;height:100%;background:var(--c)}
.pm-sv{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) 150px;gap:10px;align-items:center;padding:8px 0;border-top:1px solid var(--ln)}.pm-sv.hd{border:0;color:var(--mu);font-size:13px;font-weight:600;padding:12px 0 4px}.pm-x{border:1px solid var(--ln);border-radius:9px;padding:8px 11px;background:var(--sf);display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 10px;min-height:56px;align-content:center}.pm-x b{font-weight:600;overflow-wrap:anywhere}.pm-x span{font-weight:600;white-space:nowrap}.pm-x small{grid-column:1/3;color:var(--mu);font-size:13px}.pm-x.no{border:1px dashed var(--am);background:var(--amb);color:var(--am);font-weight:600}.pm-x.nn{border-style:dashed;background:transparent;color:var(--mu)}
.pm-em{padding:34px 18px;text-align:center;display:grid;gap:12px;justify-items:center}
@container (max-width:900px){.pm-two{grid-template-columns:minmax(0,1fr)}.pm-ls{max-height:none}}
@container (max-width:640px){.pm-fig{grid-template-columns:1fr 1fr}.pm-fig div{padding:10px 12px}.pm-fig div+div{border:0}.pm-fig b{font-size:16px}.pm-fig div:first-child b{font-size:18px}.pm-c{padding:10px}.pm-g{gap:3px}.pm-d{min-height:64px;padding:4px!important}.pm-d b{font-size:12.5px}.pm-d em{display:none}.pm-sv{grid-template-columns:minmax(0,1fr)}.pm-sv.hd{display:none}.pm-seg button{min-height:42px}}`;

export function PaymeView({ showToast, categories = {}, onTxRefresh = null }) {
  const [data, setData] = useState(null), [err, setErr] = useState(""), [busy, setBusy] = useState("");
  const [card, setCardRaw] = useState(() => { try { return localStorage.getItem(K_CARD) || ""; } catch { return ""; } });
  const [tab, setTab] = useState("cal"), [f, setF] = useState("miss"), [inc, setInc] = useState(false), [ask, setAsk] = useState("");
  const [month, setMonth] = useState(todayStr().slice(0, 7)), [day, setDay] = useState(null), [kind, setKind] = useState(null);
  const placed = useRef("");
  const load = useCallback(() => fetchPayme().then((d) => { setData(d); setErr(""); }).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); const v = () => document.visibilityState === "visible" && load(); document.addEventListener("visibilitychange", v); return () => document.removeEventListener("visibilitychange", v); }, [load]);
  const cur = data?.cards.find((c) => c.card === card) || data?.cards[0], no = cur?.card;
  const setCard = (c) => { setCardRaw(c); setDay(null); setKind(null); try { localStorage.setItem(K_CARD, c); } catch { /* shart emas */ } };
  const mine = useMemo(() => (data?.rows || []).filter((r) => r.card === no).map((r) => ({ ...r, kd: r.in ? "kirim" : r.kind || kindOf(r) })), [data, no]);
  // Karta ochilganda — to'lovi bor oxirgi oy
  useEffect(() => { if (!data || !no || placed.current === no) return; placed.current = no; const l = mine.map((r) => r.d.slice(0, 7)).sort().at(-1); setMonth(l || todayStr().slice(0, 7)); }, [data, no, mine]);
  const rows = useMemo(() => mine.filter((r) => r.d.startsWith(month)), [mine, month]), only = useMemo(() => (data?.only || []).filter((t) => t.card === no && t.d.startsWith(month)), [data, no, month]);
  const act = async (key, path, method, body, done) => { setBusy(key); setErr(""); try { const r = await paymeReq(path, method, body); if (r.rows) setData(r); done?.(r); } catch (e) { setErr(e.message); } setBusy(""); };

  // Kategoriya: turga yoki bitta to'lovga. Ekranda darhol, serverda saqlanadi
  const setCat = (v) => { const val = v.category ? { category: v.category, subcategory: v.subcategory } : null; setData((d) => (v.kind ? { ...d, map: { ...d.map, [v.kind]: val || { category: "", subcategory: "" } } } : { ...d, rows: d.rows.map((x) => (x.id === v.id ? { ...x, cat: val } : x)) })); paymeReq("cat", "PUT", v).catch((e) => { setErr(e.message); load(); }); };

  const dark = THEME.isDark, vars = { "--tx": THEME.text, "--mu": THEME.mutedDark || THEME.muted, "--cd": THEME.card, "--sf": THEME.bg, "--ch": THEME.chip, "--on": dark ? "#4A4A50" : THEME.card, "--ln": THEME.border, "--ac": dark ? "#3b7bea" : "#1f5fd6", "--acx": dark ? "#8DB8FF" : "#1f5fd6", "--gr": THEME.greenText, "--am": dark ? "#F0C277" : "#8A4B00", "--amb": dark ? "rgba(224,162,58,.16)" : "#FDF3E3", fontFamily: THEME.font };
  if (!data) return <div className="pm" style={vars}><style>{CSS}</style><div className="pm-c pm-em" role="status">{err || "Yuklanmoqda…"}{err && <Button onClick={load}>Qayta urinish</Button>}</div></div>;

  const edit = data.edit, p = split(rows), of = (k) => (k === "pul" ? only : rows.filter((r) => r.st === k)), miss = of("miss"), [y, mo] = month.split("-").map(Number);
  const spans = cur.spans, end = spans.at(-1)?.[1], ago = end ? Math.round((Date.parse(todayStr()) - Date.parse(end)) / 864e5) : 0;
  const gaps = spans.slice(1).map((s, i) => [spans[i][1], s[0]]);
  const warn = gaps.length ? `${gaps.map(([a, b]) => `${dl(a)} bilan ${dl(b)}`).join(", ")} orasidagi kunlar yuklanmagan.` : ago >= 7 ? `Oxirgi yuklangan kun: ${dl(end)}. Yangi Excel yuklash vaqti keldi.` : "";
  const name = (c) => `••${c.card}${c.name ? ` ${c.name}` : ""}`;
  const go = (n) => { setMonth(shift(month, n)); setDay(null); setKind(null); };

  const figs = tab === "cal"
    ? [["Sarflangan", `${som(add(p.spend))} so'm`], ["Naqdga olingan", `${som(add(p.naqd))} so'm`], ["Konvertatsiya", `${som(add(p.konv))} so'm`], inc ? ["Kirim", `${som(add(p.inc))} so'm`] : ["Kartadan jami chiqqan", `${som(add(p.all))} so'm`]]
    : [["Karta xabari kelmagan", `${miss.length} ta to'lov`], ["Shundan chiqim", `${som(add(miss.filter((r) => !r.in)))} so'm`], ["Shundan kirim", `${som(add(miss.filter((r) => r.in)))} so'm`], ["Mos keldi", `${of("ok").length} ta`, `Excelda jami ${rows.length} ta`]];

  function calendar() {
    const by = {}; rows.forEach((r) => (by[r.d] ||= []).push(r));
    const mx = Math.max(1, ...Object.values(by).map((l) => add(split(l).spend))), tot = add(p.spend) || 1;
    const list = rows.filter((r) => (inc || !r.in) && (!day || r.d === day) && (!kind || r.kd === kind)).sort((a, b) => (b.d + b.t).localeCompare(a.d + a.t)), z = split(list);
    const sub = kind ? [[z.all, "jami"]] : [[z.spend, "sarf"], [z.naqd, "naqd"], [z.konv, "konvertatsiya"], [z.inc, "kirim"]].filter(([l]) => l.length);
    const sk = data.skipped.filter((x) => x.card === no && x.m === month);
    return <>
      <div className="pm-two">
        <section className="pm-c" aria-label="Kalendar">
          <div className="pm-g">
            {["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"].map((w) => <i key={w}>{w}</i>)}{Array.from({ length: dow(`${month}-01`) }, (_, i) => <span key={i} />)}
            {Array.from({ length: new Date(y, mo, 0).getDate() }, (_, i) => {
              const d = `${month}-${String(i + 1).padStart(2, "0")}`, q = split((by[d] || []).filter((r) => !kind || r.in || r.kd === kind)), s = add(q.spend), n = add(q.naqd), v = add(q.konv), k = inc ? add(q.inc) : 0;
              return <button key={d} type="button" data-pm-day={d} className={`pm-d${d === day ? " on" : ""}${d === todayStr() ? " now" : ""}`} aria-pressed={d === day} disabled={!q.all.length && !k} aria-label={`${dl(d)}${s ? `, sarf ${som(s)} so'm` : ""}`} onClick={() => setDay(d === day ? null : d)}
                style={s ? { background: `color-mix(in srgb, var(--ac) ${Math.round(5 + 17 * Math.sqrt(s / mx))}%, var(--cd))` } : undefined}><i>{i + 1}</i>{s > 0 && <b>{ming(s)}</b>}{n > 0 && <em>naqd {ming(n)}</em>}{v > 0 && <em>konv {ming(v)}</em>}{k > 0 && <em className="in">+{ming(k)}</em>}
                <span className="pm-ds">{Object.keys(KINDS).filter((x) => q.all.some((r) => r.kd === x)).map((x) => <span key={x} className="pm-dt" style={{ "--c": KINDS[x][1] }} />)}</span></button>;
            })}
          </div>
          <p className="pm-nt">Kataklarda ming so'm. Naqd va konvertatsiya kun sarfiga qo'shilmaydi.{spans.length ? ` Yuklangan: ${spans.map(([a, b]) => `${dl(a)}dan ${dl(b)}gacha`).join(", ")}.` : ""}{sk.length ? ` Bekor bo'lgan ${sk.length} ta to'lov hisobga kirmagan.` : ""}</p>
        </section>
        <section className="pm-c" data-testid="pm-panel" aria-live="polite">
          <div className="pm-h"><h2>{day ? `${dl(day)}, ${W[dow(day)]}` : kind ? KINDS[kind][0] : "Butun oy to'lovlari"}</h2>{kind ? <button type="button" className="pm-lk" onClick={() => setKind(null)}>Hamma turlar</button> : day ? <button type="button" className="pm-lk" onClick={() => setDay(null)}>Butun oy</button> : null}</div>
          <p style={{ color: "var(--mu)", fontSize: 13 }}>{sub.map(([l, t], i) => <span key={t}>{i ? " · " : ""}<b style={{ color: "var(--tx)" }}>{som(add(l))}</b> {t}</span>)}</p>
          <div className="pm-ls">{list.map((r, i) => <div key={r.id}>
            {!day && r.d !== list[i - 1]?.d && <p className="pm-dh">{dl(r.d)}, {W[dow(r.d)]}</p>}
            <div className="pm-p" data-pm-row={r.id}><time>{r.t}</time><strong>{own(r) ? r.c : r.n}</strong><span className={`a${r.in ? " gr" : ""}`}>{r.in ? "+" : ""}{som(r.s)}</span>
              <small>{own(r) ? r.n : r.in ? "Kirim" : "Izohsiz"} {r.st === "miss" && <span className="pm-t">Pulda yo'q</span>}</small>
              {!r.in && <label style={{ "--c": KINDS[r.kd][1] }}><span className="pm-dt" /><select aria-label="Turi" disabled={!edit} value={r.kd} onChange={(e) => { const k = e.target.value; setData((d) => ({ ...d, rows: d.rows.map((x) => (x.id === r.id ? { ...x, kind: k } : x)) })); paymeReq("kind", "PUT", { id: r.id, kind: k }).catch((x) => { setErr(x.message); load(); }); }}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select></label>}</div></div>)}
            {!list.length && <p className="pm-nt">Bu tanlovda to'lov yo'q.</p>}</div>
        </section>
      </div>
      <section className="pm-c" style={{ marginTop: 14 }}><h2>Nimaga ketdi</h2><div className="pm-k">{Object.keys(KINDS).map((k) => [k, p.all.filter((r) => r.kd === k)]).filter(([, l]) => l.length).map(([k, l]) => [k, l, add(l)]).sort((a, b) => isApart(a[0]) - isApart(b[0]) || b[2] - a[2]).map(([k, l, s]) =>
        <button key={k} type="button" data-pm-kind={k} aria-pressed={kind === k} style={{ "--c": KINDS[k][1] }} onClick={() => { setKind(kind === k ? null : k); setDay(null); }}><span className="pm-dt" /><span>{KINDS[k][0]} <small>{l.length} ta</small></span><b>{som(s)}</b>{!isApart(k) && <u><i style={{ width: `${Math.max(1, (s / tot) * 100)}%` }} /></u>}</button>)}</div></section>
    </>;
  }
  function sverka() {
    const g = [...of(f)].sort((a, b) => (b.d + b.t).localeCompare(a.d + a.t));
    const box = (r, excel) => <div className="pm-x"><b>{excel && own(r) ? r.c : r.n || "Karta"}</b><span className={r.in ? "gr" : ""}>{r.in ? "+" : ""}{som(r.s)}</span><small>{dl(r.d)}, {r.t}{!excel && f === "add" ? (r.msg ? " · xabari ham keldi" : " · Exceldan qo'shildi") : ""}</small></div>;
    return <section className="pm-c">
      <div className="pm-top"><div className="pm-seg" role="group" aria-label="Sverka holati">{ST.filter(([k]) => k !== "add" || of(k).length).map(([k, l]) => <button key={k} type="button" data-pm-f={k} aria-pressed={f === k} onClick={() => setF(k)}>{l} {of(k).length}</button>)}</div>
        {f === "miss" && miss.length > 0 && edit && <Button data-testid="pm-all" disabled={!!busy} onClick={() => setAsk("all")}>Hammasini Pulga qo'shish</Button>}</div>
      {g.length > 0 && <div className="pm-sv hd"><span>Payme Excel</span><span>Pul bo'limi (karta xabarlari)</span><span /></div>}
      {g.map((r) => <div key={r.id} className="pm-sv" data-pm-sv={r.id}>
        {f === "pul" ? <div className="pm-x nn">Payme'da yo'q</div> : box(r, true)}
        {f === "pul" ? box(r) : r.pul ? box(r.pul) : <div className="pm-x no">Karta xabari yo'q</div>}
        <div>{edit && f === "miss" ? <Button variant="ghost" disabled={!!busy} onClick={() => act(r.id, "to-pul", "POST", { ids: [r.id] }, () => showToast?.("Pulga qo'shildi"))}>Pulga qo'shish</Button>
          : edit && f === "diff" ? <Button variant="ghost" disabled={!!busy} onClick={() => act(r.id, "agree", "PUT", { id: r.id }, () => showToast?.("Bitta to'lov deb belgilandi"))}>Bitta to'lov</Button>
          : edit && f === "add" && !r.pul?.msg ? <Button variant="ghost" disabled={!!busy} onClick={() => act(r.id, "from-pul", "POST", { id: r.id }, () => showToast?.("Puldan qaytarildi"))}>Qaytarish</Button> : f === "ok" ? <span className="gr" style={{ fontWeight: 600 }}>Mos</span> : null}</div></div>)}
      {!g.length && <p className="pm-nt">{!mine.length ? "Avval shu kartaning Payme Excelini yuklang." : f === "miss" ? "Bu oyda yetishmagan to'lov yo'q." : "Bu yerda yozuv yo'q."}</p>}
      {f === "pul" && g.length > 0 && <p className="pm-nt">Bular karta bilan Payme'dan tashqarida to'langan bo'lishi mumkin, masalan do'kon terminalida.</p>}
      {f === "diff" && g.length > 0 && <p className="pm-nt">Farq komissiyadan bo'lishi mumkin. «Bitta to'lov» bosilsa, ikkalasi mos deb belgilanadi, summalar o'zgarmaydi.</p>}
      <p className="pm-nt">Solishtirish shu karta ichida: kirim yoki chiqim, summa va vaqt bo'yicha, faqat Excel qamragan kunlarda. Pulga qo'shilgan to'lovning xabari keyin kelsa, ikkinchi marta sanalmaydi.</p>
    </section>;
  }

  return <div className="pm" style={vars} data-testid="payme-view"><style>{CSS + TP_CSS}</style>
    <div className="pm-top">
      <div className="pm-seg" role="group" aria-label="Karta" data-testid="pm-cards">{data.cards.map((c) => <button key={c.card} type="button" data-pm-card={c.card} aria-pressed={c.card === no} onClick={() => setCard(c.card)}>{name(c)}{c.miss > 0 && <span className="pm-n" title="Xabari kelmagan to'lovlar">{c.miss}</span>}</button>)}</div>
      {edit && <div className="pm-act"><Button variant="ghost" data-testid="pm-who" onClick={() => setAsk("who")}><Lock size={15} /> {data.who === "me" ? "Faqat siz ko'rasiz" : WHO.find((w) => w[0] === data.who)[1]}</Button><Button data-testid="pm-up" onClick={() => setAsk("up")}><Upload size={15} /> Payme Excel yuklash</Button></div>}
    </div>
    <div className="pm-tabs" role="tablist">{[["cal", "Kalendar"], ["sv", "Pul bilan sverka"], ...(edit ? [["tp", "Pulga o'tkazish"]] : [])].map(([k, l]) => <button key={k} type="button" role="tab" data-pm-tab={k} aria-selected={tab === k} onClick={() => setTab(k)}>{l}{k === "sv" && cur.miss > 0 && <span className="pm-n">{cur.miss}</span>}</button>)}</div>
    {err && <div role="alert" className="pm-warn" style={{ marginTop: 12, marginBottom: 0 }}>{err}</div>}
    {!mine.length ? <div className="pm-c pm-em" style={{ marginTop: 14 }} data-testid="pm-empty"><FileSpreadsheet size={30} /><b>{name(cur)} uchun hali Payme Excel yuklanmagan</b>{edit && <Button onClick={() => setAsk("up")}><Upload size={15} /> Payme Excel yuklash</Button>}</div> : <>
      <div className="pm-bar"><div className="pm-mon"><button type="button" aria-label="Oldingi oy" data-pm-nav="-1" onClick={() => go(-1)}><ChevronLeft size={17} /></button><b data-testid="pm-month">{M[mo - 1]} {y}</b><button type="button" aria-label="Keyingi oy" data-pm-nav="1" onClick={() => go(1)}><ChevronRight size={17} /></button></div>
        {tab === "cal" && <label className="pm-tg"><input type="checkbox" checked={inc} onChange={(e) => setInc(e.target.checked)} />Kirim ham ko'rinsin</label>}</div>
      {warn && <div className="pm-warn" data-testid="pm-warn">{warn}</div>}
      {tab === "tp" ? <ToPul key={`${no}|${month}`} rows={rows} data={data} categories={categories} busy={busy} act={act} setCat={setCat} som={som} add={add} dl={dl} showToast={showToast} onTxRefresh={onTxRefresh} period={`${M[mo - 1]} ${y}, karta ••${no}`} /> : <>
      <div className="pm-fig" data-testid="pm-figs">{figs.map(([a, b, c]) => <div key={a}><span>{a}</span><b>{b}</b>{c && <small>{c}</small>}</div>)}</div>
      {tab === "cal" ? calendar() : sverka()}</>}</>}
    {ask === "up" && <UploadModal data={data} card={no} onClose={() => setAsk("")} onData={(d, c) => { setData(d); setCard(c); placed.current = ""; }} />}
    {ask === "who" && <Modal title="Bu bo'limni kim ko'radi" onClose={() => setAsk("")} width={400}><div role="radiogroup" style={{ display: "grid", gap: 6 }}>{WHO.map(([k, l, h]) => <button key={k} type="button" role="radio" aria-checked={data.who === k} data-pm-who={k} disabled={!!busy} onClick={() => act("who", "who", "PUT", { who: k }, () => { setData((d) => ({ ...d, who: k })); setAsk(""); })}
      style={{ display: "grid", gridTemplateColumns: "20px 1fr", gap: "2px 8px", textAlign: "left", padding: 11, borderRadius: 9, border: `1px solid ${data.who === k ? THEME.violet : THEME.border}`, background: "none", color: THEME.text, font: "inherit", cursor: "pointer" }}><Check size={16} style={{ visibility: data.who === k ? "visible" : "hidden" }} /><b>{l}</b><small style={{ gridColumn: 2, color: THEME.muted, fontSize: 13 }}>{h}</small></button>)}</div></Modal>}
    {ask === "all" && <Modal title="Pulga qo'shish" onClose={() => setAsk("")} width={400}><p style={{ margin: "0 0 16px", fontSize: 14, lineHeight: 1.5 }}>{M[mo - 1]} oyidagi {miss.length} ta to'lov ••{no} kartasi bo'yicha Pul bo'limiga qo'shiladi: chiqim {som(add(miss.filter((r) => !r.in)))} so'm, kirim {som(add(miss.filter((r) => r.in)))} so'm.</p><div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}><Button variant="ghost" onClick={() => setAsk("")}>Bekor qilish</Button><Button data-testid="pm-all-ok" disabled={!!busy} onClick={() => act("all", "to-pul", "POST", { ids: miss.map((r) => r.id) }, (r) => { setAsk(""); showToast?.(`${r.added} ta to'lov Pulga qo'shildi`); })}>Qo'shish</Button></div></Modal>}
  </div>;
}

function UploadModal({ data, card, onClose, onData }) {
  const [to, setTo] = useState(card), [msg, setMsg] = useState(""), [bad, setBad] = useState(false), [busy, setBusy] = useState(false), [over, setOver] = useState(false), inp = useRef(null);
  const say = (t, b = false) => { setMsg(t); setBad(b); };
  async function take(file) {
    if (!file || busy) return; setBusy(true); say("Fayl o'qilyapti…");
    try {
      const got = await readPaymeFile(file), other = got.rows.filter((r) => r.card && r.card !== to && data.known.includes(r.card)).length;
      const r = await paymeReq("import", "POST", { card: to, ...got }); onData(r, to);
      say(`${r.fresh ? `${r.fresh} ta to'lov yuklandi${r.same ? `, ${r.same} tasi oldin bor edi` : ""}.` : "Yangi to'lov yo'q, hammasi oldin yuklangan."}${other ? ` ${other} tasi faylda boshqa karta raqami bilan turgani uchun o'sha kartaga yozildi.` : ""}`);
    } catch (e) { say(e.message, true); }
    setBusy(false);
  }
  const chip = (on) => ({ minHeight: 42, padding: "0 16px", borderRadius: 9, border: `1px solid ${on ? THEME.violet : THEME.border}`, background: on ? THEME.violetSoft : "none", color: THEME.text, font: "inherit", fontWeight: 600, cursor: "pointer" });
  return <Modal title="Payme Excel yuklash" onClose={onClose} width={480}><div style={{ display: "grid", gap: 13, fontSize: 14, color: THEME.text }}>
    <div><div style={{ marginBottom: 7, fontWeight: 600 }}>Fayl qaysi kartaniki?</div><div role="radiogroup" aria-label="Karta" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{data.cards.map((c) => <button key={c.card} type="button" role="radio" aria-checked={to === c.card} data-pm-to={c.card} onClick={() => { setTo(c.card); say(""); }} style={chip(to === c.card)}>••{c.card}</button>)}</div></div>
    <input ref={inp} type="file" accept=".xlsx,.xls" data-testid="pm-file" hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ""; take(f); }} />
    <button type="button" disabled={busy} onClick={() => inp.current.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}
      style={{ display: "grid", justifyItems: "center", gap: 8, padding: "24px 14px", borderRadius: 12, border: `1.5px dashed ${over ? THEME.violet : THEME.border2 || THEME.border}`, background: over ? THEME.violetSoft : "none", color: THEME.text, font: "inherit", cursor: "pointer" }}><FileSpreadsheet size={28} color={THEME.violet} /><b>Excel faylni tanlang yoki shu yerga tashlang</b></button>
    <div style={{ color: THEME.mutedDark || THEME.muted, fontSize: 13, lineHeight: 1.5 }}>Oldin yuklangan to'lov ikki marta qo'shilmaydi. Karta raqamining faqat oxirgi to'rttasi olinadi. Pul bo'limiga hech narsa o'zicha qo'shilmaydi.</div>
    {msg && <div role="status" data-testid="pm-msg" style={{ fontWeight: 600, color: bad ? THEME.rose : THEME.text }}>{msg}</div>}
    <div style={{ display: "flex", gap: 8, justifyContent: "space-between", flexWrap: "wrap" }}>{data.last ? <Button variant="ghost" data-testid="pm-undo" disabled={busy} onClick={async () => { setBusy(true); try { const r = await paymeReq("import/undo", "POST", {}); onData(r, to); say(`Oxirgi yuklash qaytarildi: ${r.removed} ta to'lov olindi.`); } catch (e) { say(e.message, true); } setBusy(false); }}>Oxirgi yuklashni qaytarish</Button> : <span />}<Button variant="ghost" onClick={onClose}>Yopish</Button></div>
  </div></Modal>;
}
