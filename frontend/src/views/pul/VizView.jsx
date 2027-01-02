// VizView.jsx — Pul → Kirimlar / Rasxodlar → «Vizual» (tasdiqlangan chizma, 02.01.2027; eski «Kalendar» o'rnida).
// To'rt raqam (jami, naqd, karta, bank) · kalendar rasmlar bilan · kun yoki oy ro'yxati · halqa diagramma.
// Rasxodda — kategoriyalar; kirimda — mijozning Telegram akkauntlari, bog'lanmagan pul esa ogohlantirish tugmasi bilan.
// Qatorlar AnalysisView'dan tayyor keladi (o'sha filtrlar), shuning uchun jami «Ro'yxat»dagi bilan bir xil. Yangi bog'lash usuli yo'q — mavjud oyna ochiladi.
import { useMemo } from "react";
import { AlertTriangle, Download } from "lucide-react";
import Avatar, { avatarColor } from "../../components/Avatar.jsx";
import { RowActions } from "./RowActions.jsx";
import { catLooks } from "../../lib/catPics.js";
import { accountGroups } from "../../lib/incomeAcc.js";
import { fmt, todayStr } from "../../lib/format.js";
import { THEME } from "../../theme.js";

const M = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const PAYS = [["naqd", "Naqd"], ["karta", "Karta"], ["bank", "Bank"]], LINE = { UVIXPRINT: "UVIX", UVONYX: "ONYX" };
const RING = ["#2f6fdc", "#0f9d76", "#8257e0", "#d6247f", "#e2702b"], OTHER = "#8a93a3", OPEN = "#c98a00";
const sum = (l) => l.reduce((a, r) => a + r.amount, 0);
const dl = (d) => `${Number(String(d).slice(8, 10))}-${M[Number(String(d).slice(5, 7)) - 1]}`;
const short = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1).replace(".0", "").replace(".", ",")} mln` : v >= 1000 ? `${fmt(Math.round(v / 1000))} ming` : fmt(v));
const pct = (v) => `${v.toFixed(1).replace(".", ",")}%`;

const CSS = `
.vz{container-type:inline-size;display:grid;gap:14px;color:var(--tx);font-size:14px;font-variant-numeric:tabular-nums}.vz button{font:inherit;color:inherit;cursor:pointer}.vz :where(button){border:0;background:none;padding:0;text-align:start}.vz h2{font-size:16px;font-weight:600;margin:0}.vz p{margin:0}.vz :focus-visible{outline:2px solid var(--ac);outline-offset:2px}
.vz-c{background:var(--cd);border:1px solid var(--ln);border-radius:12px;padding:16px;min-width:0}.vz-mu{color:var(--mu);font-size:13px}
.vz-f{display:grid;grid-template-columns:1.35fr 1fr 1fr 1fr;background:var(--cd);border:1px solid var(--ln);border-radius:12px;overflow:hidden}.vz-f>*{padding:13px 18px!important;min-width:0}.vz-f>*+*{border-left:1px solid var(--ln)!important}.vz-f span,.vz-f small{display:block;color:var(--mu);font-size:13px}.vz-f b{display:block;font-size:19px;font-weight:600;letter-spacing:-.4px;margin-top:2px;white-space:nowrap}.vz-f>div b{font-size:24px;font-weight:700}.vz-f button:hover{background:var(--ch)}.vz-f [aria-pressed=true]{background:var(--acs)}.vz-f small em{font-style:normal;color:var(--tr)}
.vz-two{display:grid;grid-template-columns:minmax(0,1.75fr) minmax(290px,1fr);gap:14px;align-items:start}
.vz-g{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px}.vz-g>i{font-style:normal;text-align:center;color:var(--mu);font-size:13px}.vz-d{position:relative;min-height:92px;border:1px solid var(--ln)!important;border-radius:8px;padding:7px 8px!important;display:flex!important;flex-direction:column;gap:2px;overflow:hidden;min-width:0}.vz-d:hover:not(:disabled){border-color:var(--ac)!important}.vz-d:disabled{cursor:default!important;border-color:transparent!important;background:var(--sf)}.vz-d.open{border-color:var(--amL)!important}.vz-d.on{border-color:var(--ac)!important;box-shadow:0 0 0 1px var(--ac)}.vz-d i{font-style:normal;font-size:13px;color:var(--mu);line-height:1.2}.vz-d.now i{color:var(--acx);font-weight:700}.vz-d b{font-size:15px;font-weight:600;line-height:1.25;white-space:nowrap;letter-spacing:-.3px;color:var(--vt)}
.vz-ds{display:flex;gap:4px;margin-top:auto;align-items:center}.vz-ds svg{width:20px;height:20px;display:block}.vz-ds u{display:none;width:8px;height:8px;border-radius:50%;background:var(--c)}.vz-ds s{text-decoration:none;font-size:12px;color:var(--mu)}.vz-um{position:absolute;top:6px;right:6px;display:inline-flex;gap:2px;align-items:center;font-size:12px;font-weight:700;color:var(--am)}
.vz-h{display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:32px;flex-wrap:wrap}.vz-lk{color:var(--acx)!important;font-weight:600;font-size:13px;min-height:32px}.vz-ls{max-height:560px;overflow-y:auto;margin:6px -6px 0;padding:0 6px}
.vz-r{display:grid;grid-template-columns:36px minmax(0,1fr) auto;gap:0 10px;align-items:center;padding:9px 0;border-bottom:1px solid var(--ln)}.vz-r>.p{grid-row:1/3;align-self:start;margin-top:2px}.vz-r>.p svg{width:36px;height:36px;display:block}.vz-r strong{font-weight:600;overflow-wrap:anywhere}.vz-r>b{font-weight:600;white-space:nowrap;text-align:end}.vz-r small{color:var(--mu);font-size:13px;overflow-wrap:anywhere;grid-column:2}.vz-r .x{justify-self:end;grid-column:3}.vz-r.open{background:var(--amb);border-radius:10px;padding:10px;border-bottom:0;margin:4px 0}
.vz-w{display:inline-flex!important;align-items:center;gap:6px;min-height:36px;padding:0 12px!important;border-radius:8px;background:var(--wb)!important;color:var(--wf)!important;font-weight:600;font-size:13px;grid-column:2/-1;justify-self:start;margin-top:7px}.vz-w:hover{filter:brightness(1.07)}.vz-q{width:36px;height:36px;border-radius:50%;background:#c98a00;color:#fff;display:grid;place-items:center;font-weight:700}
.vz-n{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center;background:var(--amb);color:var(--am);border-radius:10px;padding:8px 14px;font-weight:600}.vz-n .vz-w{margin:0}
.vz-wh{display:grid;grid-template-columns:230px minmax(0,1fr);gap:20px;align-items:center;margin-top:8px}.vz-wh>svg{max-width:210px;width:100%;margin:auto}.vz-ct{display:grid;grid-template-columns:repeat(auto-fill,minmax(235px,1fr));gap:8px}.vz-k{display:grid!important;grid-template-columns:44px minmax(0,1fr) auto;gap:3px 11px;align-items:center;padding:9px 11px!important;border:1px solid var(--ln)!important;border-radius:10px}.vz-k:hover{border-color:var(--ac)!important}.vz-k[aria-pressed=true]{border-color:var(--ac)!important;background:var(--acs)}.vz-k>.p{grid-row:1/3}.vz-k>.p svg{width:42px;height:42px;display:block}.vz-k b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.vz-k small,.vz-k em{color:var(--mu);font-size:13px;font-style:normal}.vz-k em{text-align:end}.vz-k u{grid-column:1/-1;height:5px;border-radius:3px;background:var(--ch);overflow:hidden;text-decoration:none}.vz-k u i{display:block;height:100%;background:var(--c)}
.vz-un{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:10px}.vz-un .vz-r{margin:0;align-content:start}
.vz-x{display:inline-flex!important;gap:7px;align-items:center;min-height:36px;padding:0 14px!important;border:1px solid var(--ln)!important;border-radius:8px;background:var(--cd)!important;font-weight:600;font-size:13px}
@container (max-width:900px){.vz-two{grid-template-columns:minmax(0,1fr)}.vz-ls{max-height:none}}
@container (max-width:640px){.vz-f{grid-template-columns:1fr 1fr}.vz-f>*{padding:10px 12px!important}.vz-f>*+*{border-left:0!important}.vz-f b{font-size:16px}.vz-f>div b{font-size:18px}.vz-c{padding:10px}.vz-g{gap:3px}.vz-d{min-height:64px;padding:4px!important}.vz-d b{font-size:12px;letter-spacing:-.5px}.vz-ds svg,.vz-ds .av,.vz-ds s{display:none!important}.vz-ds u{display:block}.vz-um{top:3px;right:3px;font-size:11px}.vz-um svg{width:11px;height:11px}.vz-wh,.vz-ct{grid-template-columns:minmax(0,1fr)}.vz-w,.vz-x{min-height:44px}}`;

function Ring({ parts, label }) {
  const T = parts.reduce((a, p) => a + p.v, 0) || 1, pt = (r, d) => `${(130 + r * Math.cos((d * Math.PI) / 180)).toFixed(2)} ${(130 + r * Math.sin((d * Math.PI) / 180)).toFixed(2)}`; let a = -90;
  return <svg viewBox="0 0 260 260" role="img" aria-label={label}>{parts.map((p) => {
    const k = p.v / T, w = Math.min(k * 360, 359.99), b = a + w, big = w > 180 ? 1 : 0, [x, y] = pt(95, (a + b) / 2).split(" "), d = `M${pt(124, a)}A124 124 0 ${big} 1 ${pt(124, b)}L${pt(68, b)}A68 68 0 ${big} 0 ${pt(68, a)}Z`; a = b;
    return <g key={p.k}><path d={d} fill={p.c} stroke="var(--cd)" strokeWidth="2"><title>{`${p.l}: ${pct(k * 100)}`}</title></path>{k >= 0.07 && <text x={x} y={y} fill="#fff" fontSize="14" fontWeight="700" textAnchor="middle" dominantBaseline="central">{Math.round(k * 100)}%</text>}</g>;
  })}</svg>;
}

// rows — oy bo'yicha (kun va kategoriya tanlovisiz); pay/day/pick — tanlovlar; prev — o'tgan oy jami (bo'lmasa null)
export function VizView({ isIn, rows, month, day, setDay, pay, setPay, pick: pick0, setPick, prev, prevLabel, openOut = null, onBind = null, rowApi = null, onExcel = null, only = null }) {
  const dark = THEME.isDark, vars = { "--tx": THEME.text, "--mu": THEME.mutedDark || THEME.muted, "--cd": THEME.card, "--sf": THEME.bg, "--ch": THEME.chip, "--ln": THEME.border, "--ac": dark ? "#3b7bea" : "#1f5fd6", "--acx": dark ? "#8DB8FF" : "#1f5fd6", "--acs": dark ? "#1b2538" : "#eef3fc", "--gr": THEME.greenText, "--am": dark ? "#F0C277" : "#8A4B00", "--amL": dark ? "#b8842f" : "#d08a1d", "--amb": dark ? "rgba(224,162,58,.16)" : "#FDF3E3", "--wb": dark ? "#f0b04a" : "#b45309", "--wf": dark ? "#231804" : "#fff", "--vt": isIn ? THEME.greenText : THEME.text, fontFamily: THEME.font };
  const k = useMemo(() => (pay ? rows.filter((r) => r.pay === pay) : rows), [rows, pay]), T = sum(k);
  const looks = useMemo(() => (isIn ? null : catLooks(rows.map((r) => r.cat || "Kategoriyasiz"))), [isIn, rows]);
  const keyOf = (r) => (isIn ? r.acc?.id || "" : r.cat || "Kategoriyasiz");
  const { groups, none } = useMemo(() => {
    if (isIn) { const g = accountGroups(k); return { groups: g.list.map((x, i) => ({ k: x.id, l: x.name, v: x.sum, rows: x.rows, c: RING[i] || OTHER })), none: g.none }; }
    const m = new Map(); for (const r of k) { const n = r.cat || "Kategoriyasiz"; if (!m.has(n)) m.set(n, []); m.get(n).push(r); }
    return { groups: [...m].map(([n, l]) => ({ k: n, l: n, v: sum(l), rows: l, c: looks.get(n).color })).sort((a, b) => b.v - a.v), none: [] };
  }, [k, isIn, looks]);
  const pick = groups.some((g) => g.k === pick0) ? pick0 : ""; // boshqa oyda yo'q bo'lsa — hammasi
  const f = k.filter((r) => (!pick || keyOf(r) === pick) && (!only || only.test(r))), by = {}; for (const r of f) (by[String(r.date).slice(0, 10)] ||= []).push(r);
  const mx = Math.max(1, ...Object.values(by).map(sum)), [y, mo] = month.split("-").map(Number), lead = (new Date(y, mo - 1, 1).getDay() + 6) % 7;
  const list = [...(day ? by[day] || [] : f)].sort((a, b) => (day && isIn ? !!a.acc - !!b.acc : 0) || String(b.date).localeCompare(String(a.date)) || b.amount - a.amount);
  const word = isIn ? "kirim" : "rasxod", d = prev ? Math.round(((T - prev) / prev) * 100) : null, pickL = groups.find((g) => g.k === pick)?.l;

  const pic = (r, size) => (isIn ? (r.acc ? <span className="av"><Avatar chatId={r.acc.id} name={r.acc.name} size={size} /></span> : <span className="vz-q" style={{ width: size, height: size, fontSize: size * 0.45 }}>?</span>) : <span dangerouslySetInnerHTML={{ __html: looks.get(keyOf(r)).svg }} />);
  const meta = (r) => (isIn
    ? [r.order && `${r.order.orderNumber || ""} ${r.order.title || r.order.materialType || ""}`.trim(), r.pay === "karta" ? "Karta" : r.pay === "bank" ? "Bank" : "Naqd", LINE[r.korxona]]
    : [[r.cat || "Kategoriyasiz", r.sub && r.sub !== "Umumiy" ? r.sub : ""].filter(Boolean).join(" / "), r.pay === "karta" ? "Karta" : r.pay === "bank" ? "Bank" : "Naqd", LINE[r.korxona]]).filter(Boolean).join(" · ");
  const why = (r) => (r.order ? "Buyurtmasi bor, mijozning akkaunti ulanmagan" : r.kind === "card" ? "Kartaga tushgan, hali bog'lanmagan" : r.cashBind ? "Naqd olingan, hali bog'lanmagan" : "Buyurtmasiz kirim");
  const row = (r, dt) => { const open = isIn && !r.acc, go = open && onBind ? onBind(r) : null; return <div key={r.id} className={`vz-r${open ? " open" : ""}`} data-vz-row={r.id}>
    <span className="p">{pic(r, 36)}</span><strong>{isIn ? (r.acc ? r.acc.name : r.order ? r.order.customer || r.title : r.title) : r.title}</strong><b>{fmt(r.amount)}</b>
    <small>{dt ? `${dl(r.date)} · ` : ""}{meta(r)}{r.split && r.split.amount ? ` · ${fmt(r.split.amount)} dan bo'lingan` : ""}{r.held ? " · buyurtmasi hali yo'q" : ""}{open ? <><br />{why(r)}</> : ""}</small>{rowApi && !open && !(r.split && r.kind === "card") ? <span className="x"><RowActions row={r} api={rowApi} compact /></span> : null}
    {go && <button type="button" className="vz-w" data-testid={go.open ? "vz-order" : "vz-bind"} onClick={go.fn}><AlertTriangle size={15} /> {go.label}</button>}</div>; };

  const ring = isIn ? [...groups.slice(0, 5), ...(groups.length > 5 ? [{ k: "__o", l: "Boshqa mijozlar", v: groups.slice(5).reduce((a, g) => a + g.v, 0), c: OTHER }] : []), ...(none.length ? [{ k: "__n", l: "Bog'lanmagan", v: sum(none), c: OPEN }] : [])] : groups;
  return <div className="vz" style={vars} data-testid="vz"><style>{CSS}</style>
    <div className="vz-f" data-testid="vz-figs"><div><span>{pay ? `${PAYS.find((p) => p[0] === pay)[1]} ${word}i` : `Jami ${word}`}</span><b data-testid="vz-total">{fmt(T)} so'm</b><small>{k.length} ta {word}{d != null && !pay ? <>, <em style={{ "--tr": d > 0 === isIn ? THEME.greenText : THEME.rose }}>{prevLabel} {d === 0 ? "teng" : `${Math.abs(d)}% ${d > 0 ? "ko'p" : "kam"}`}</em></> : null}</small></div>
      {PAYS.map(([p, l]) => { const q = rows.filter((r) => r.pay === p); return <button key={p} type="button" data-vz-pay={p} aria-pressed={pay === p} onClick={() => { setPay(pay === p ? "" : p); setPick(""); setDay(""); }}><span>{l}</span><b>{fmt(sum(q))} so'm</b><small>{q.length} ta {word}</small></button>; })}</div>
    {isIn && none.length > 0 && <div className="vz-n" data-testid="vz-open"><span>{none.length} ta kirim akkauntga bog'lanmagan, {fmt(sum(none))} so'm</span><button type="button" className="vz-w" onClick={() => document.getElementById("vz-unlinked")?.scrollIntoView({ behavior: "smooth", block: "start" })}><AlertTriangle size={15} /> Ko'rib, bog'lash</button></div>}
    <div className="vz-two">
      <section className="vz-c" data-testid="an-calendar" aria-label="Kalendar"><div className="vz-g">
        {["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"].map((w) => <i key={w}>{w}</i>)}{Array.from({ length: lead }, (_, i) => <span key={i} />)}
        {Array.from({ length: new Date(y, mo, 0).getDate() }, (_, i) => {
          const dd = `${month}-${String(i + 1).padStart(2, "0")}`, l = by[dd] || [], s = sum(l), out = openOut?.get(dd)?.out || 0, u = isIn ? l.filter((r) => !r.acc).length : out, seen = new Map();
          for (const r of [...l].sort((a, b) => b.amount - a.amount)) if (!isIn || r.acc) if (!seen.has(keyOf(r))) seen.set(keyOf(r), r);
          const ps = [...seen.values()];
          return <button key={dd} type="button" data-day={dd} data-sum={s || undefined} className={`vz-d${dd === day ? " on" : ""}${dd === todayStr() ? " now" : ""}${u ? " open" : ""}`} aria-pressed={dd === day} disabled={!l.length && !u} onClick={() => setDay(dd === day ? "" : dd)}
            aria-label={`${dl(dd)}${s ? `, ${fmt(s)} so'm` : ""}${u ? `, ${u} ta ${isIn ? "bog'lanmagan" : "yozilmagan"}` : ""}`} style={s ? { background: `color-mix(in srgb, var(${isIn ? "--gr" : "--ac"}) ${Math.round(4 + 16 * Math.sqrt(s / mx))}%, var(--cd))` } : undefined}>
            <i>{i + 1}</i>{u > 0 && <span className="vz-um" data-vz-open={u}><AlertTriangle size={13} />{u}</span>}{s > 0 && <b>{short(s)}</b>}
            <span className="vz-ds">{ps.slice(0, 3).map((r) => <span key={keyOf(r)} style={{ display: "contents" }}>{pic(r, 20)}<u style={{ "--c": isIn ? avatarColor(r.acc.name) : looks.get(keyOf(r)).color }} /></span>)}{ps.length > 3 && <s>+{ps.length - 3}</s>}</span></button>;
        })}</div>
        <p className="vz-mu" style={{ marginTop: 12 }}>Rang to'q bo'lsa, o'sha kuni ko'p {isIn ? "pul kirgan" : "sarflangan"}. {isIn ? "Sariq belgi: o'sha kuni akkauntga bog'lanmagan kirim bor." : `Kassalar orasidagi o'tkazma rasxodga kirmaydi.${openOut ? " Sariq belgi: o'sha kuni rasxodga yozilmagan karta chiqimi bor." : ""}`}</p></section>
      <section className="vz-c" data-testid="vz-panel" aria-live="polite"><div className="vz-h"><h2>{day ? dl(day) : only ? only.label : pick ? pickL : `Butun oy ${word}lari`}</h2>{(day || pick || only) && <button type="button" className="vz-lk" data-testid="vz-clear" onClick={() => { setDay(""); setPick(""); only?.clear(); }}>Hammasi</button>}</div>
        <p className="vz-mu"><b style={{ color: "var(--tx)" }}>{fmt(sum(list))} so'm</b>, {list.length} ta</p><div className="vz-ls">{list.slice(0, 300).map((r) => row(r, !day))}{list.length > 300 && <p className="vz-mu" style={{ padding: "10px 0" }}>Yana {list.length - 300} ta. Hammasi «Ro'yxat»da.</p>}{!list.length && <p className="vz-mu" style={{ padding: "10px 0" }}>Bu tanlovda yozuv yo'q.</p>}</div></section>
    </div>
    {groups.length > 0 && <section className="vz-c"><div className="vz-h"><h2>{isIn ? "Kim ko'p to'ladi" : "Nimaga ketdi"}</h2>{onExcel && <button type="button" className="vz-x" data-testid="vz-excel" onClick={onExcel}><Download size={15} /> Excel hisobot</button>}</div>
      <div className="vz-wh"><Ring parts={ring} label={isIn ? "Mijozlar ulushi" : "Rasxodlar ulushi"} /><div className="vz-ct">{groups.slice(0, isIn ? 24 : 60).map((g) => { const p = T ? (g.v / T) * 100 : 0, n = new Set(g.rows.map((r) => r.orderId).filter(Boolean)).size; return <button key={g.k} type="button" className="vz-k" data-vz-pick={g.k} aria-pressed={pick === g.k} style={{ "--c": g.c }} onClick={() => { setPick(pick === g.k ? "" : g.k); setDay(""); }}>
        <span className="p">{pic(g.rows[0], 42)}</span><b>{g.l}</b><b>{fmt(g.v)}</b><small>{isIn ? (n ? `${n} ta buyurtma` : "buyurtmasiz") : `${g.rows.length} ta`}</small><em>{pct(p)}</em><u><i style={{ width: `${Math.max(2, p)}%` }} /></u></button>; })}</div></div>
      {isIn && groups.length > 24 && <p className="vz-mu" style={{ marginTop: 10 }}>Eng ko'p to'lagan 24 ta akkaunt, jami {groups.length} ta.</p>}</section>}
    {isIn && none.length > 0 && <section className="vz-c" id="vz-unlinked" data-testid="vz-unlinked"><div className="vz-h"><h2>Akkauntga bog'lanmagan kirimlar</h2><b>{fmt(sum(none))} so'm</b></div><p className="vz-mu" style={{ margin: "0 0 10px" }}>{none.length} ta kirim. Jami kirimga qo'shilgan, lekin qaysi mijoz akkaunti to'lagani belgilanmagan.</p><div className="vz-un">{[...none].sort((a, b) => String(b.date).localeCompare(String(a.date))).map((r) => row(r, true))}</div></section>}
  </div>;
}
