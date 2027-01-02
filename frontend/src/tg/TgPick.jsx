// TgPick.jsx — Telegram mini-ilova «Rasmi bilan tanlash» (/tg/tanlash?ask=<savol>): kassa botidagi «Kimdan?» va «Bu qaysi buyurtmaga?» uchun.
// Karta bosilsa — javob botga o'tadi va oyna yopiladi; suhbat botda davom etadi.
import { useEffect, useMemo, useRef, useState } from "react";
import { call, haptic, initDataFromHash, loadTgScript, setToken, tg } from "./tgApi.js";

const fmt = (n) => Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const norm = (s) => String(s || "").toLowerCase().replace(/[‘’ʻʼ`´']/g, "").replace(/\s+/g, " ").trim();
const initials = (n) => String(n || "?").replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase() || "?";
const HUES = [214, 152, 28, 262, 340, 190, 92, 8];
const hue = (n) => HUES[[...String(n)].reduce((a, c) => (a * 31 + c.codePointAt(0)) >>> 0, 7) % HUES.length];

const CSS = `
.tp{--bg:#0f1823;--card:#16222e;--line:rgba(255,255,255,.1);--fg:#ECF3FA;--muted:#9DAFC1;--n:#FF8A7A;--blue:#6CB4F5;--av:38%;--avt:88%;
  min-height:100vh;background:var(--bg);color:var(--fg);font:15px/1.4 Onest,system-ui,sans-serif;padding:0 14px 96px;box-sizing:border-box;-webkit-tap-highlight-color:transparent}
.tp.light{--bg:#f3f6f9;--card:#fff;--line:rgba(0,0,0,.1);--fg:#14202b;--muted:#56697c;--n:#b93a26;--blue:#1e6fb8;--av:90%;--avt:28%}
.tp *{box-sizing:border-box;min-width:0}
.tp button,.tp input{font:inherit;color:inherit}
.tp-top{position:sticky;top:0;background:var(--bg);padding:14px 0 10px;z-index:2}
.tp h1{font-size:20px;line-height:1.2;font-weight:800;margin:0}
.tp-top p{margin:2px 0 10px;color:var(--muted)}
.tp-top input{width:100%;min-height:46px;border-radius:12px;border:1px solid var(--line);background:var(--card);padding:0 14px;font-size:16px;outline-offset:2px}
.tp h2{font-size:14px;font-weight:600;color:var(--muted);margin:12px 0 7px}
.tp-g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
@media(min-width:560px){.tp-g{grid-template-columns:repeat(4,minmax(0,1fr))}}
.tp-c{border:1px solid var(--line);background:var(--card);border-radius:15px;padding:13px 8px 11px;text-align:center;cursor:pointer}
.tp-c:active{transform:scale(.98)}.tp-c:disabled{opacity:.5}
.tp-c b{display:block;font-weight:600;margin-top:8px;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.tp-c span{display:block;font-size:13.5px;color:var(--muted);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tp-c .d{color:var(--n);font-weight:600;font-variant-numeric:tabular-nums}
.tp-a{width:64px;height:64px;border-radius:50%;margin:0 auto;display:grid;place-items:center;font-size:22px;font-weight:600;object-fit:cover}
.tp-f{position:fixed;left:0;right:0;bottom:0;padding:10px 14px calc(12px + env(safe-area-inset-bottom));background:var(--bg);border-top:1px solid var(--line)}
.tp-f button{width:100%;min-height:48px;border:0;border-radius:13px;background:#1f5fd6;color:#fff;font-weight:600;cursor:pointer}
.tp-m{min-height:80vh;display:grid;place-items:center;text-align:center;color:var(--muted);padding:20px}
.tp-e{color:var(--n);margin:8px 0}
@media(prefers-reduced-motion:reduce){.tp-c:active{transform:none}}
`;

function Ava({ name, src }) {
  const [bad, setBad] = useState(false);
  if (src && !bad) return <img className="tp-a" src={src} alt="" loading="lazy" onError={() => setBad(true)} />;
  const h = hue(name);
  return <div className="tp-a" aria-hidden="true" style={{ background: `hsl(${h} 45% var(--av))`, color: `hsl(${h} 60% var(--avt))` }}>{initials(name)}</div>;
}

export default function TgPick() {
  const id = useMemo(() => new URLSearchParams(window.location.search).get("ask") || "", []);
  const [st, setSt] = useState({ phase: "init", msg: "" });
  const [d, setD] = useState(null);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [light, setLight] = useState(false);
  const busy = useRef(false);
  const [wait, setWait] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const ui = (w) => { try { w?.ready(); w?.expand(); } catch { /* */ } if (alive && w) setLight((w.colorScheme || "dark") === "light"); };
      let init = tg()?.initData || initDataFromHash();
      if (init) loadTgScript().then(ui); else { const w = await loadTgScript(); ui(w); init = w?.initData; }
      if (!init) { if (alive) setSt({ phase: "out", msg: "Bu oyna Telegramda ochiladi: UVIX botidagi «Rasmi bilan tanlash» tugmasini bosing." }); return; }
      try {
        setToken((await call("/tg-webapp/auth", { method: "POST", body: { initData: init } })).token);
        const x = await call(`/kassa/ask/${encodeURIComponent(id)}`);
        if (alive) { setD(x); setSt({ phase: "ready" }); }
      } catch (e) { if (alive) setSt({ phase: "out", msg: e.message }); }
    })();
    return () => { alive = false; };
  }, [id]);

  async function pick(v) {
    if (busy.current) return;
    busy.current = true; setWait(true); setErr(""); haptic();
    try {
      await call(`/kassa/ask/${encodeURIComponent(id)}/pick`, { method: "POST", body: { v } });
      setSt({ phase: "out", msg: "Tanlandi. Davomi botda." });
      try { tg()?.close(); } catch { /* */ }
    } catch (e) { setErr(e.message); busy.current = false; setWait(false); }
  }

  const cls = `tp${light ? " light" : ""}`;
  if (st.phase !== "ready") return <div className={cls}><style>{CSS}</style><div className="tp-m" role="status">{st.phase === "init" ? "Yuklanmoqda…" : st.msg}</div></div>;
  const t = norm(q), num = q.replace(/\D/g, ""), onlyNum = num.length >= 2 && !/\p{L}/u.test(q);
  const groups = d.groups.map((g) => ({ ...g, items: !t ? g.items : g.items.filter((x) => norm(x.s).includes(onlyNum ? num : t)) })).filter((g) => g.items.length);
  const who = d.mode === "who";
  return (
    <div className={cls}>
      <style>{CSS}</style>
      <div className="tp-top">
        <h1>{who ? "Kimdan?" : "Qaysi buyurtmaga?"}</h1>
        <p>{who ? "Naqd kirim" : "Material"} {fmt(d.amount)} so'm</p>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ism yoki telefon raqami" aria-label="Qidirish" autoComplete="off" />
        {err && <div className="tp-e" role="alert">{err}</div>}
      </div>
      {groups.map((g) => (
        <section key={g.title}>
          <h2>{g.title}</h2>
          <div className="tp-g">
            {g.items.map((x) => (
              <button key={x.v} type="button" className="tp-c" disabled={wait} onClick={() => pick(x.v)} data-v={x.v}>
                <Ava name={x.name} src={x.avatar} />
                <b>{x.name}</b>
                {x.due > 0 && <span className="d">qarzi {fmt(x.due)}</span>}
                {x.sub && <span>{x.sub}</span>}
                {x.sub2 && <span>{x.sub2}</span>}
              </button>
            ))}
          </div>
        </section>
      ))}
      {!groups.length && <div className="tp-m" style={{ minHeight: "40vh" }}>{q ? "Topilmadi. Boshqacha yozib ko'ring yoki pastdagi tugmani bosing." : "Hozircha ro'yxat bo'sh."}</div>}
      <div className="tp-f"><button type="button" disabled={wait} onClick={() => pick(who ? "new" : "stock")}>{who ? "Yangi mijoz" : "Umumiy, buyurtmasiz yozish"}</button></div>
    </div>
  );
}
