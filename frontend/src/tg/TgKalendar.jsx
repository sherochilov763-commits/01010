// TgKalendar.jsx — 188: Telegram mini-ilova «Naqd kalendar» (/tg/kalendar).
// Kirish: Telegram initData → /api/tg-webapp/auth (parolsiz; token faqat xotirada). Faqat rahbar va menejer.
// Ekranlar (192-eskiz): oy kalendari (▲ kirim / ▼ chiqim ustunchalari, issiqlik foni, holat belgisi, haftalik jami),
// kun oynasi (vaqt chizig'i va har yozuvdan keyingi qoldiq), bir qatorli aqlli forma («−45k taksi»), «↩ Bekor».
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const API = import.meta.env.VITE_API_BASE || "/api";
let TOKEN = null;
async function call(path, { method = "GET", body } = {}) {
  const res = await fetch(`${API}${path}`, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(d.message || d.error || `Xato: ${res.status}`), { code: d.error });
  return d;
}

const tg = () => (typeof window !== "undefined" ? window.Telegram?.WebApp : null);
function loadTgScript() {
  return new Promise((resolve) => {
    if (tg()) return resolve(tg());
    // tg.html skriptni o'zi (async) yuklaydi — borini kutamiz, bo'lmasa qo'shamiz
    let s = document.querySelector('script[src*="telegram-web-app.js"]');
    if (!s) { s = document.createElement("script"); s.src = "https://telegram.org/js/telegram-web-app.js"; document.head.appendChild(s); }
    s.addEventListener("load", () => resolve(tg()));
    s.addEventListener("error", () => resolve(null));
    setTimeout(() => resolve(tg()), 2500);
  });
}
// Skript yuklanmasa ham — Telegram initData'ni URL fragmentida beradi
function initDataFromHash() {
  try { return new URLSearchParams(window.location.hash.slice(1)).get("tgWebAppData") || ""; } catch { return ""; }
}
const haptic = (k = "light") => { try { tg()?.HapticFeedback?.impactOccurred(k); } catch { /* */ } };

const fmt = (n) => Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const shortK = (n) => { const a = Math.abs(n); return a >= 1e6 ? short(n) : a ? `${Math.round(a / 1000)}k` : "0"; };
const short = (n) => { const a = Math.abs(n); return a >= 1e6 ? `${(a / 1e6).toFixed(1).replace(".", ",").replace(",0", "")}m` : `${Math.round(a / 1000)}`; };
const OY = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const HAFTA = ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"];
const NAME = { UVIXPRINT: "UVIX", UVONYX: "ONYX" };
const addMonth = (ym, n) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const dLabel = (date) => { const x = new Date(`${date}T12:00:00Z`); return { d: `${x.getUTCDate()}-${OY[x.getUTCMonth()].toLowerCase()}`, w: HAFTA[x.getUTCDay()] }; };

const CSS = `
.tk{--bg:#0f1823;--card:#16222e;--card2:#17232f;--line:rgba(255,255,255,.07);--fg:#ECF3FA;--muted:#8DA0B3;--p:#7FE0A8;--n:#FF8A7A;--y:#FFC266;--v:#C9B5FF;--blue:#6CB4F5;--sel:#26415d;--fut:#111b25;--ok:#4fcb7a;--bad:#ff6b5b;
  min-height:100vh;background:var(--bg);color:var(--fg);font:14px/1.45 Onest,Inter,system-ui,sans-serif;padding:10px 12px 90px;box-sizing:border-box;-webkit-tap-highlight-color:transparent}
.tk.light{--bg:#f3f6f9;--card:#fff;--card2:#eef2f6;--line:rgba(0,0,0,.08);--fg:#14202b;--muted:#5d7083;--p:#14834a;--n:#c4412f;--y:#a86500;--v:#6d4bd1;--blue:#1e6fb8;--sel:#d6e6f7;--fut:#f6f8fa;--ok:#22a35a;--bad:#d64535}
.tk *{box-sizing:border-box}
.tk button{font:inherit;color:inherit;border:0;background:none;cursor:pointer;padding:0}
.tk-hero{display:flex;gap:10px;align-items:flex-end;justify-content:space-between;padding:12px;border-radius:16px;background:var(--card);border:1px solid var(--line)}
.tk-lab{font-size:11px;color:var(--muted)}
.tk-big{font-size:28px;font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums;line-height:1.15}
.tk-kpis{display:flex;gap:10px;flex-wrap:wrap;font-size:11.5px;color:var(--muted);margin-top:3px}.tk-kpis b{color:var(--fg);font-variant-numeric:tabular-nums}
.tk-sq{display:inline-block;width:7px;height:7px;border-radius:2px;margin-right:4px}
.tk-spark{width:112px;height:48px;flex-shrink:0}
.tk-ctrl{display:flex;align-items:center;justify-content:space-between;gap:6px;margin:12px 0 8px}
.tk-ctrl .mg{display:flex;align-items:center;gap:2px}.tk-ctrl .m{font-size:17px;font-weight:800;min-width:118px;text-align:center}
.tk-nav{color:var(--blue);font-size:22px;width:32px;height:32px;border-radius:9px}.tk-nav:disabled{opacity:.25}
.tk-seg{display:inline-flex;background:var(--card2);border-radius:9px;padding:2px}.tk-seg button{padding:5px 10px;border-radius:7px;font-size:12px;color:var(--muted);font-weight:600}.tk-seg button[aria-pressed=true]{background:var(--sel);color:var(--fg)}
.tk-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr)) 40px;gap:4px}
.tk-wd{font-size:10px;color:var(--muted);text-align:center;padding-bottom:2px}
.tk .tk-cl{position:relative;background:var(--card);border-radius:10px;min-height:60px;padding:5px 5px 4px;display:flex;flex-direction:column;overflow:hidden;text-align:left}
.tk-cl.e{background:none}.tk-cl.fut{background:var(--fut);cursor:default}.tk-cl.today{box-shadow:inset 0 0 0 1.5px var(--blue)}.tk-cl:active{transform:scale(.96)}
.tk-dn{font-size:11.5px;font-weight:700;display:flex;justify-content:space-between;align-items:center}.tk-cl.fut .tk-dn{color:var(--muted);opacity:.6}
.tk-st{display:inline-block;width:6px;height:6px;border-radius:50%}
.tk-bars{display:flex;align-items:flex-end;gap:2px;height:22px;margin-top:auto}.tk-bars i{width:6px;border-radius:2px 2px 0 0;display:block}
.tk-net{font-size:10px;font-weight:700;font-variant-numeric:tabular-nums;margin-top:2px;white-space:nowrap}
.tk-rail{display:flex;flex-direction:column;justify-content:center;align-items:flex-end;gap:2px;font-size:9.5px;font-variant-numeric:tabular-nums;font-weight:700}
.tk-legend{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:10.5px;color:var(--muted);margin:8px 2px 0}.tk-legend span{display:inline-flex;align-items:center;gap:4px}
.tk-chart{display:flex;align-items:flex-end;gap:2px;height:44px;margin:12px 2px 0}.tk-chart i{flex:1;border-radius:2px 2px 0 0;display:block;min-height:1px}
.tk-note{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:9px 11px;font-size:12.5px;margin-top:10px;color:var(--muted)}
.tk .tk-fab{position:fixed;left:12px;right:12px;bottom:12px;padding:15px;border-radius:14px;background:#2f9c5f;color:#fff!important;font-weight:800!important;font-size:15px!important;box-shadow:0 10px 30px rgba(0,0,0,.35);z-index:5}
.tk-back{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:10}
.tk-sheet{position:fixed;left:0;right:0;bottom:0;max-height:88vh;overflow-y:auto;background:var(--bg);border-radius:22px 22px 0 0;border-top:1px solid var(--line);padding:8px 14px 18px;z-index:11;box-shadow:0 -12px 40px rgba(0,0,0,.45)}
.tk-grab{width:40px;height:4px;border-radius:2px;background:var(--line);margin:0 auto 10px;background:#3a4b5c}
.tk-dt{font-size:22px;font-weight:800}
.tk-ds{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:10px 0}.tk-ds div{background:var(--card2);border-radius:10px;padding:7px 8px}.tk-ds span{display:block;font-size:10.5px;color:var(--muted)}.tk-ds b{font-size:13px;font-variant-numeric:tabular-nums}
.tk-tl{position:relative}.tk-tl:before{content:"";position:absolute;left:47px;top:10px;bottom:10px;width:2px;background:var(--line)}
.tk-tr{display:grid;grid-template-columns:38px 20px minmax(0,1fr) auto;gap:4px;align-items:center;padding:6px 0}
.tk-tt{font-size:11px;color:var(--muted);font-variant-numeric:tabular-nums}
.tk-tn{width:10px;height:10px;border-radius:50%;justify-self:center;z-index:1;border:2px solid var(--bg)}
.tk-tx b{display:block;font-size:12.8px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tk-tx small{font-size:10.5px;color:var(--muted)}
.tk-ta{text-align:right;font-weight:700;font-size:12.8px;font-variant-numeric:tabular-nums;white-space:nowrap}.tk-ta small{display:block;font-weight:500;font-size:10px;color:var(--muted)}
.tk-count{display:flex;justify-content:space-between;align-items:center;gap:8px;border-radius:12px;padding:9px 11px;margin-top:8px;border:1px solid var(--line);background:var(--card)}
.tk-count span{display:block;font-size:11px;color:var(--muted)}
.tk-acts{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:12px}.tk-acts button{background:var(--card2);border-radius:11px;padding:11px;font-weight:700;font-size:13px}
.tk-nl{display:flex;align-items:center;gap:8px;background:var(--card2);border:1.5px solid var(--blue);border-radius:14px;padding:4px 6px 4px 12px}
.tk-nl input{flex:1;min-width:0;background:none;border:0;outline:0;color:var(--fg);font:600 19px Onest,Inter,system-ui,sans-serif;padding:9px 0}
.tk-parse{display:flex;flex-wrap:wrap;gap:5px;margin:9px 0 4px}
.tk-tok{font-size:12px;font-weight:600;border-radius:8px;padding:5px 9px;background:var(--card2);border:1px solid var(--line)}
.tk-fl{font-size:10.5px;color:var(--muted);letter-spacing:.04em;text-transform:uppercase;margin:12px 0 6px}
.tk-tpls{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}.tk-tpls button{background:var(--card2);border-radius:10px;padding:8px 4px;text-align:center;font-size:12px;font-weight:600}.tk-tpls small{display:block;font-size:10px;color:var(--muted);font-weight:500}
.tk-row{display:flex;justify-content:space-between;align-items:center;gap:8px;background:var(--card2);border-radius:10px;padding:9px 11px;margin-bottom:5px;font-size:12.8px;width:100%;text-align:left}
.tk-row small{display:block;font-size:10.5px;color:var(--muted)}
.tk-row[aria-pressed=true]{box-shadow:inset 0 0 0 1.5px var(--blue)}
.tk .tk-save{width:100%;margin-top:14px;padding:15px;border-radius:14px;background:#2f9c5f;color:#fff!important;font-weight:800!important;font-size:15px!important}.tk .tk-save:disabled{opacity:.45}
.tk-toast{position:fixed;left:12px;right:12px;bottom:78px;z-index:20;display:flex;justify-content:space-between;align-items:center;gap:10px;background:#1e3a2a;color:#e9fff1;border:1px solid #2b6a45;border-radius:12px;padding:10px 12px;font-size:13px;box-shadow:0 10px 30px rgba(0,0,0,.4)}
.tk-toast button{color:#8fd0ff;font-weight:800}
.tk-err{color:var(--n);font-size:12.5px;margin-top:8px}
.tk-center{min-height:70vh;display:grid;place-items:center;text-align:center;color:var(--muted);padding:20px}
.tk-sel{background:var(--card2);color:var(--fg);border:1px solid var(--line);border-radius:9px;padding:7px 9px;font:inherit;font-size:12.5px;max-width:100%}
@media (prefers-reduced-motion:reduce){.tk-cl:active{transform:none}}
`;

function Spark({ days }) {
  const vals = days.filter((d) => d.close != null).map((d) => d.close);
  if (vals.length < 2) return <svg className="tk-spark" aria-hidden="true" />;
  const mn = Math.min(...vals), mx = Math.max(...vals), w = 112, h = 44;
  const pts = vals.map((v, i) => [(i / (vals.length - 1)) * (w - 6) + 3, h - 3 - ((v - mn) / (mx - mn || 1)) * (h - 8)]);
  return (
    <svg className="tk-spark" viewBox={`0 0 ${w} ${h + 4}`} aria-label="Kassa qoldig'i oy bo'yicha">
      <path d={`M${pts.map((p) => p.join(",")).join(" L")}`} fill="none" stroke="var(--p)" strokeWidth="2" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="3.2" fill="var(--p)" />
    </svg>
  );
}

const MARK = { ok: ["var(--ok)", "mos"], diff: ["var(--bad)", "farq"], wait: ["var(--y)", "sanalmagan"] };

function Month({ cal, onDay }) {
  const max = Math.max(1, ...cal.days.map((d) => Math.max(d.in || 0, d.out || 0)));
  const first = (new Date(`${cal.ym}-01T12:00:00Z`).getUTCDay() + 6) % 7;
  const cells = [...Array(first).fill(null), ...cal.days];
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return (
    <div className="tk-cal" role="grid" aria-label={`${cal.ym} naqd kalendari`}>
      {["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya", "hafta"].map((w) => <div key={w} className="tk-wd">{w}</div>)}
      {weeks.map((w, wi) => {
        const si = w.reduce((a, d) => a + (d?.in || 0), 0), so = w.reduce((a, d) => a + (d?.out || 0), 0);
        return [
          ...w.map((d, di) => {
            if (!d) return <div key={`e${wi}${di}`} className="tk-cl e" />;
            const n = Number(d.date.slice(8));
            if (d.future || d.before) return <div key={d.date} className="tk-cl fut" aria-disabled="true"><div className="tk-dn">{n}</div></div>;
            const net = d.net || 0, t = d.in || d.out ? Math.min(1, Math.abs(net) / Math.max(max * 0.8, 1)) : 0;
            const bg = t ? `linear-gradient(180deg, ${net >= 0 ? "rgba(79,203,122," : "rgba(255,107,91,"}${(0.06 + 0.24 * t).toFixed(2)}), transparent 85%), var(--card)` : undefined;
            return (
              <button key={d.date} type="button" className={`tk-cl${d.date === cal.today ? " today" : ""}`} style={{ background: bg }} data-day={d.date} data-mark={d.mark || ""}
                onClick={() => { haptic(); onDay(d.date); }} aria-label={`${n}: kirim ${fmt(d.in)}, chiqim ${fmt(d.out)}${MARK[d.mark] ? `, ${MARK[d.mark][1]}` : ""}`}>
                <div className="tk-dn">{n}{MARK[d.mark] && <span className="tk-st" style={{ background: MARK[d.mark][0] }} />}</div>
                {(d.in || d.out) ? (
                  <>
                    <div className="tk-bars"><i style={{ height: Math.max(d.in ? 2 : 0, (d.in / max) * 22), background: "var(--p)" }} /><i style={{ height: Math.max(d.out ? 2 : 0, (d.out / max) * 22), background: "var(--n)" }} /></div>
                    <div className="tk-net" style={{ color: net >= 0 ? "var(--p)" : "var(--n)" }}>{net >= 0 ? "+" : "−"}{short(net)}</div>
                  </>
                ) : null}
              </button>
            );
          }),
          <div key={`r${wi}`} className="tk-rail">{si ? <span style={{ color: "var(--p)" }}>+{short(si)}</span> : null}{so ? <span style={{ color: "var(--n)" }}>−{short(so)}</span> : null}</div>,
        ];
      })}
    </div>
  );
}

function DaySheet({ line, date, onClose, onAdd }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => { call(`/kassa/day?line=${line}&date=${date}`).then(setD).catch((e) => setErr(e.message)); }, [line, date]);
  const l = dLabel(date);
  return (
    <>
      <div className="tk-back" onClick={onClose} />
      <div className="tk-sheet" role="dialog" aria-label={`${l.d} yozuvlari`} data-testid="tk-day">
        <div className="tk-grab" />
        <div className="tk-lab">{l.w} · {NAME[line]} naqd</div>
        <div className="tk-dt">{l.d}</div>
        {err && <div className="tk-err">{err}</div>}
        {!d ? <div className="tk-lab" style={{ padding: 20 }}>Yuklanmoqda…</div> : (
          <>
            <div className="tk-ds"><div><span>Ertalab</span><b>{fmt(d.open)}</b></div><div><span>▲ Kirim</span><b style={{ color: "var(--p)" }}>+{fmt(d.in)}</b></div><div><span>▼ Chiqim</span><b style={{ color: "var(--n)" }}>−{fmt(d.out)}</b></div></div>
            {d.entries.length === 0 && <div className="tk-lab" style={{ padding: "8px 0" }}>Bu kunda naqd harakat yo'q.</div>}
            <div className="tk-tl">
              {d.entries.map((e, i) => (
                <div key={i} className="tk-tr" data-entry={e.kind}>
                  <span className="tk-tt">{e.hm || "--:--"}</span>
                  <span className="tk-tn" style={{ background: e.amount >= 0 ? "var(--p)" : "var(--n)" }} />
                  <div className="tk-tx"><b>{e.label}</b><small>{[e.via === "mini" ? "mini-ilova" : e.via, e.who].filter(Boolean).join(" · ")}{e.proof ? " · 🧾" : ""}</small></div>
                  <div className="tk-ta" style={{ color: e.amount >= 0 ? "var(--p)" : "var(--n)" }}>{e.amount >= 0 ? "+" : "−"}{fmt(Math.abs(e.amount))}<small>{fmt(e.bal)}</small></div>
                </div>
              ))}
            </div>
            {d.count ? (
              <div className="tk-count" style={d.count.diff ? { borderColor: "rgba(255,107,91,.4)" } : { borderColor: "rgba(79,203,122,.4)" }}>
                <div><b>Sanaldi {fmt(d.count.counted)}</b><span>kerak {fmt(d.count.expected)}{d.count.note ? ` · «${d.count.note}»` : ""}{d.count.by ? ` · ${d.count.by}` : ""}</span></div>
                <b style={{ color: d.count.diff ? "var(--n)" : "var(--p)" }}>{d.count.diff ? `${d.count.diff > 0 ? "+" : "−"}${fmt(Math.abs(d.count.diff))}` : "mos ✓"}</b>
              </div>
            ) : d.entries.length ? <div className="tk-count"><div><b>Kerak {fmt(d.expected)}</b><span>hali sanalmagan</span></div><span className="tk-st" style={{ background: "var(--y)" }} /></div> : null}
            {d.canAdd ? (
              <div className="tk-acts"><button type="button" data-testid="tk-add-out" onClick={() => onAdd(date, "out")}>▼ Chiqim shu kunga</button><button type="button" data-testid="tk-add-in" onClick={() => onAdd(date, "in")}>▲ Kirim shu kunga</button></div>
            ) : <div className="tk-note">Eski kun — yozuvni UVIX ilovasidan qo'shasiz.</div>}
          </>
        )}
      </div>
    </>
  );
}

function FormSheet({ line, lines, date, today, kind0, categories, onClose, onSaved }) {
  const [text, setText] = useState(kind0 === "in" ? "+" : "-");
  const [p, setP] = useState(null);
  const [kind, setKind] = useState(kind0 === "in" ? "income" : "expense");
  const [amount, setAmount] = useState(0);
  const [cat, setCat] = useState({ category: "", subcategory: "" });
  const [orderId, setOrderId] = useState(null);
  const [ln, setLn] = useState(line);
  const [tpls, setTpls] = useState([]);
  const [debtors, setDebtors] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const inp = useRef(null);
  useEffect(() => {
    call("/kassa/templates").then((d) => setTpls(d.items || [])).catch(() => {});
    call("/kassa/debtors").then((d) => setDebtors(d.debtors || [])).catch(() => {});
    setTimeout(() => inp.current?.focus(), 250);
  }, []);
  // Matn o'zgarganda — server tushunadi (summa, kategoriya, buyurtmalar)
  useEffect(() => {
    const t = text.trim();
    if (!/\d/.test(t)) { setP(null); setAmount(0); return undefined; }
    const h = setTimeout(() => {
      call("/kassa/parse", { method: "POST", body: { text: t } }).then((r) => {
        setP(r);
        if (!r.ok) return;
        setAmount(r.amount);
        if (r.kind === "expense") { setKind("expense"); setCat({ category: r.category, subcategory: r.subcategory }); setOrderId(null); }
        else { setKind(r.kind === "pay" ? "pay" : "income"); setOrderId(r.kind === "pay" && r.orders?.length === 1 ? r.orders[0].id : null); }
      }).catch(() => {});
    }, 250);
    return () => clearTimeout(h);
  }, [text]);
  const isIn = kind !== "expense";
  const orders = p?.orders?.length ? p.orders : debtors;
  const chosen = orders.find((o) => o.id === orderId);
  const can = amount > 0 && (kind !== "pay" || chosen) && (kind !== "expense" || cat.category);
  async function save() {
    setBusy(true); setErr("");
    try {
      const k = isIn ? (orderId ? "pay" : "income") : "expense";
      const r = await call("/kassa/entry", { method: "POST", body: { kind: k, amount, note: p?.note || "", category: cat.category, subcategory: cat.subcategory, line: ln, date, orderId } });
      try { tg()?.HapticFeedback?.notificationOccurred("success"); } catch { /* */ }
      onSaved(r.record);
    } catch (e) { setErr(e.message); try { tg()?.HapticFeedback?.notificationOccurred("error"); } catch { /* */ } }
    setBusy(false);
  }
  const l = dLabel(date);
  const catNames = Object.keys(categories || {});
  return (
    <>
      <div className="tk-back" onClick={onClose} />
      <div className="tk-sheet" role="dialog" aria-label="Yangi yozuv" data-testid="tk-form">
        <div className="tk-grab" />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <div className="tk-dt" style={{ fontSize: 18 }}>Yangi yozuv</div>
          <span className="tk-lab">{date === today ? "bugun" : `📅 ${l.d}`}</span>
        </div>
        <div className="tk-nl" style={{ marginTop: 10 }}>
          <input ref={inp} value={text} onChange={(e) => setText(e.target.value)} inputMode="text" autoComplete="off" placeholder="−45k taksi  ·  +250 000 Jahongir" aria-label="Yozuv: summa va izoh" data-testid="tk-input"
            onKeyDown={(e) => { if (e.key === "Enter" && can && !busy) save(); }} />
        </div>
        <div className="tk-parse" data-testid="tk-parse">
          <button type="button" className="tk-tok" onClick={() => { setKind(isIn ? "expense" : "income"); setText((t) => (t.trim().startsWith("+") ? t.replace("+", "-") : t.replace(/^[-−]/, "+"))); }}
            style={{ color: isIn ? "var(--p)" : "var(--n)" }}>{isIn ? "▲ Kirim" : "▼ Chiqim"}</button>
          {amount > 0 && <span className="tk-tok" style={{ background: "var(--sel)" }}>{fmt(amount)}</span>}
          {!isIn && (
            <select className="tk-sel" value={cat.category} aria-label="Kategoriya" onChange={(e) => setCat({ category: e.target.value, subcategory: (categories[e.target.value] || [])[0] || e.target.value })}>
              {!cat.category && <option value="">Kategoriya…</option>}
              {cat.category && !catNames.includes(cat.category) && <option value={cat.category}>{cat.category}</option>}
              {catNames.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
          {!isIn && cat.category && (categories[cat.category] || []).length > 0 && (
            <select className="tk-sel" value={cat.subcategory} aria-label="Bo'lim" onChange={(e) => setCat({ ...cat, subcategory: e.target.value })}>
              {(categories[cat.category] || []).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
          {lines.length > 1 && kind !== "pay" && !orderId && <button type="button" className="tk-tok" onClick={() => setLn(ln === lines[0] ? lines[1] : lines[0])}>{NAME[ln]} naqd ⇄</button>}
          {p?.note && <span className="tk-tok" style={{ color: "var(--muted)" }}>izoh: {p.note}</span>}
        </div>
        {!isIn && tpls.some((t) => t.kind === "out") && (
          <>
            <div className="tk-fl">Tez tanlash</div>
            <div className="tk-tpls">
              {tpls.filter((t) => t.kind === "out").slice(0, 8).map((t) => (
                <button key={t.id} type="button" data-tpl={t.id} onClick={() => { haptic(); setCat({ category: t.category, subcategory: t.subcategory || t.category }); if (t.amount) { setText(`-${t.amount} ${t.name.toLowerCase()}`); } else setText(`-${amount || ""} ${t.name.toLowerCase()}`.replace("- ", "-")); inp.current?.focus(); }}>
                  {t.emoji} {t.name}{t.amount ? <small>{fmt(t.amount)}</small> : null}
                </button>
              ))}
            </div>
          </>
        )}
        {isIn && (
          <>
            <div className="tk-fl">{p?.orders?.length ? "Topilgan buyurtmalar" : "Qarzdorlar"} — tanlang yoki «boshqa kirim»</div>
            {orders.slice(0, 5).map((o) => (
              <button key={o.id} type="button" className="tk-row" aria-pressed={orderId === o.id} data-order={o.id} onClick={() => { haptic(); setOrderId(orderId === o.id ? null : o.id); setKind(orderId === o.id ? "income" : "pay"); if (!amount) setText(`+${o.due} ${o.customer}`); }}>
                <span><b>{o.customer}</b> · {o.orderNumber}<small>qarz {fmt(o.due)}</small></span>
                <span style={{ color: "var(--p)", fontWeight: 700, fontSize: 12 }}>{orderId === o.id ? "✓" : ""}</span>
              </button>
            ))}
            {chosen && amount !== chosen.due && <button type="button" className="tk-row" onClick={() => setText(`+${chosen.due} ${chosen.customer}`)}><span>To'liq qarz: <b>{fmt(chosen.due)}</b></span><span style={{ color: "var(--blue)", fontWeight: 700 }}>›</span></button>}
          </>
        )}
        {err && <div className="tk-err" role="alert">{err}</div>}
        <button type="button" className="tk-save" disabled={!can || busy} onClick={save} data-testid="tk-save">
          {busy ? "Saqlanmoqda…" : amount > 0 ? `Saqlash · ${isIn ? "+" : "−"}${fmt(amount)}` : "Summani yozing"}
        </button>
      </div>
    </>
  );
}

export default function TgKalendar() {
  const [st, setSt] = useState({ phase: "init", msg: "" });
  const [line, setLine] = useState(null);
  const [ym, setYm] = useState(null);
  const [cal, setCal] = useState(null);
  const [day, setDay] = useState(null);
  const [form, setForm] = useState(null); // { date, kind }
  const [toast, setToast] = useState(null);
  const [light, setLight] = useState(false);

  const load = useCallback(async (l, m) => {
    const q = new URLSearchParams();
    if (l) q.set("line", l);
    if (m) q.set("ym", m);
    const d = await call(`/kassa/calendar?${q}`);
    setCal(d); setLine(d.line); setYm(d.ym);
    return d;
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      // initData URL fragmentida darhol bor — Telegram skriptini kutmasdan kiramiz (telegram.org sekin bo'lsa ham)
      const ui = (w) => { try { w?.ready(); w?.expand(); } catch { /* */ } if (alive && w) setLight((w.colorScheme || "dark") === "light"); };
      let init = tg()?.initData || initDataFromHash();
      if (init) loadTgScript().then(ui);
      else { const w = await loadTgScript(); ui(w); init = w?.initData; }
      if (!init) { if (alive) setSt({ phase: "out", msg: "Bu sahifa Telegram'da, UVIX boti orqali ochiladi: botda /kalendar yoki «📅 Kalendar» tugmasi." }); return; }
      try {
        const a = await call("/tg-webapp/auth", { method: "POST", body: { initData: init } });
        TOKEN = a.token;
        await load(null, null);
        if (alive) setSt({ phase: "ready" });
      } catch (e) { if (alive) setSt({ phase: "out", msg: e.message }); }
    })();
    return () => { alive = false; };
  }, [load]);

  // Telegram «orqaga» tugmasi — ochiq oynani yopadi
  useEffect(() => {
    const w = tg();
    const open = !!(day || form);
    try {
      if (!w?.BackButton) return undefined;
      const h = () => { if (form) setForm(null); else setDay(null); };
      if (open) { w.BackButton.show(); w.BackButton.onClick(h); } else w.BackButton.hide();
      return () => { try { w.BackButton.offClick(h); } catch { /* */ } };
    } catch { return undefined; }
  }, [day, form]);

  const month = useMemo(() => {
    if (!cal) return null;
    const [y, m] = cal.ym.split("-").map(Number);
    return `${OY[m - 1]} ${y}`;
  }, [cal]);

  if (st.phase !== "ready" || !cal) {
    return (
      <div className={`tk${light ? " light" : ""}`}>
        <style>{CSS}</style>
        <div className="tk-center" data-testid="tk-gate">{st.phase === "out" ? <div><div style={{ fontSize: 34 }}>📅</div><b style={{ color: "var(--fg)" }}>Naqd kalendar</b><div style={{ marginTop: 6 }}>{st.msg}</div></div> : "Yuklanmoqda…"}</div>
      </div>
    );
  }
  const now = cal.now;
  const canNext = addMonth(cal.ym, 1) <= cal.today.slice(0, 7);
  const days = cal.days.filter((d) => !d.future && !d.before);
  return (
    <div className={`tk${light ? " light" : ""}`} data-testid="tk-app">
      <style>{CSS}</style>
      <div className="tk-hero">
        <div>
          <div className="tk-lab">Kassada hozir · {NAME[line]} naqd</div>
          <div className="tk-big" data-testid="tk-now">{fmt(now.counted ?? now.expected)}</div>
          <div className="tk-kpis">
            <span><i className="tk-sq" style={{ background: "var(--p)" }} />Kirim <b>{shortK(cal.month.in)}</b></span>
            <span><i className="tk-sq" style={{ background: "var(--n)" }} />Chiqim <b>{shortK(cal.month.out)}</b></span>
            {cal.month.diffs ? <span>Farqlar <b style={{ color: cal.month.diffs < 0 ? "var(--n)" : "var(--p)" }}>{cal.month.diffs < 0 ? "−" : "+"}{short(cal.month.diffs)}</b></span> : null}
            {cal.month.uncounted ? <span style={{ color: "var(--y)" }}>{cal.month.uncounted} kun sanalmagan</span> : null}
          </div>
        </div>
        <Spark days={days} />
      </div>
      <div className="tk-ctrl">
        <span className="mg">
          <button type="button" className="tk-nav" aria-label="Oldingi oy" onClick={() => { haptic(); load(line, addMonth(ym, -1)); }}>‹</button>
          <span className="m">{month}</span>
          <button type="button" className="tk-nav" aria-label="Keyingi oy" disabled={!canNext} onClick={() => { haptic(); load(line, addMonth(ym, 1)); }}>›</button>
        </span>
        {cal.lines.length > 1 && (
          <span className="tk-seg">{cal.lines.map((l) => <button key={l} type="button" aria-pressed={l === line} onClick={() => { haptic(); load(l, ym); }}>{NAME[l]}</button>)}</span>
        )}
      </div>
      <Month cal={cal} onDay={setDay} />
      <div className="tk-legend">
        <span><i className="tk-sq" style={{ background: "var(--p)" }} />kirim</span><span><i className="tk-sq" style={{ background: "var(--n)" }} />chiqim</span>
        <span><i className="tk-st" style={{ background: "var(--ok)" }} />mos</span><span><i className="tk-st" style={{ background: "var(--bad)" }} />farq</span><span><i className="tk-st" style={{ background: "var(--y)" }} />sanalmagan</span>
        <span>raqam — kun natijasi, ming so'm</span>
      </div>
      <div className="tk-chart" aria-label="Kunlik kirim va chiqim">
        {days.map((d) => {
          const mx = Math.max(1, ...days.map((x) => Math.max(x.in || 0, x.out || 0)));
          return [<i key={`i${d.date}`} style={{ height: `${((d.in || 0) / mx) * 100}%`, background: "var(--p)" }} />, <i key={`o${d.date}`} style={{ height: `${((d.out || 0) / mx) * 100}%`, background: "var(--n)", opacity: 0.85 }} />];
        })}
      </div>
      {!cal.ro && <button type="button" className="tk-fab" data-testid="tk-fab" onClick={() => { haptic("medium"); setForm({ date: cal.today, kind: "out" }); }}>＋ Yozuv qo'shish</button>}
      {day && !form && <DaySheet line={line} date={day} onClose={() => setDay(null)} onAdd={(date, kind) => setForm({ date, kind })} />}
      {form && (
        <FormSheet line={line} lines={cal.lines} date={form.date} today={cal.today} kind0={form.kind} categories={cal.categories || {}} onClose={() => setForm(null)}
          onSaved={(r) => {
            setForm(null);
            setToast(r);
            load(line, ym);
            setTimeout(() => setToast((t) => (t === r ? null : t)), 9000);
          }} />
      )}
      {toast && (
        <div className="tk-toast" role="status" data-testid="tk-toast">
          <span>✅ {toast.kind === "exp" ? "−" : "+"}{fmt(toast.amount)} · {toast.label}{toast.date !== cal.today ? ` · 📅 ${dLabel(toast.date).d}` : ""}</span>
          <button type="button" data-testid="tk-undo" onClick={async () => { try { await call("/kassa/entry/undo", { method: "POST", body: { id: toast.id } }); setToast(null); load(line, ym); haptic(); } catch (e) { setToast(null); alert(e.message); } }}>↩ Bekor</button>
        </div>
      )}
    </div>
  );
}
