// DeskCalendar.jsx — Buyurtmalar kalendari, stol kalendari ko'rinishida (tasdiqlangan chizma, 31.12.2026).
// Chapda katta sana yoki tanlangan ish, o'ngda oy, pastda kunning ishlari. Asosi — to'lov tushgan kun; kartada faqat faktlar
// (to'langan, chop etilgan kun yoki «To'lovsiz»). Ranglar CRM mavzusiga ergashadi.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Plus } from "lucide-react";
import { Avatar } from "../../components/ui.jsx";
import { orderTitle } from "../../components/OrderVisual.jsx";
import { PhotoViewer } from "../../components/PhotoViewer.jsx";
import { THEME } from "../../theme.js";
import { fmt, todayStr } from "../../lib/format.js";
import { orderDebt, orderTotalPaid } from "../../lib/finance.js";
import { BY, dayMoney, factDays, orderFacts } from "../../lib/orderFacts.js";
import { prodColors, prodLabel, stagesFor } from "../../lib/production.js";
import { ChalaTag } from "./OrderBits.jsx";
import { m2Text } from "./ripOrders.js";

const M = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const W = ["Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba", "Yakshanba"], WS = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];
const KEY = "uvix:ordersCalBy";
const readBy = () => { try { const v = localStorage.getItem(KEY); return BY.some(([k]) => k === v) ? v : "pay"; } catch { return "pay"; } };
const dow = (d) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7;
const dm = (d) => (d ? `${Number(d.slice(8, 10))}-${M[Number(d.slice(5, 7)) - 1].toLowerCase()}` : "");
const dd = (d) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}` : "");
const shift = (m, n) => { const [y, k] = m.split("-").map(Number), t = new Date(Date.UTC(y, k - 1 + n, 1)); return t.toISOString().slice(0, 7); };
const few = (l) => (l.length > 2 ? `${l[0]}, ${l[1]} +${l.length - 2}` : l.join(", "));

const CSS = `
.dk{container-type:inline-size;--e:cubic-bezier(.22,1,.36,1);color:var(--tx);font-variant-numeric:tabular-nums}
.dk button,.dk select{font:inherit;color:inherit;border:0;background:none;padding:0;cursor:pointer}.dk h2,.dk h3,.dk p,.dk dl,.dk dd,.dk ul{margin:0;padding:0;list-style:none}
.dk :focus-visible{outline:2px solid var(--ac);outline-offset:3px}
.dk-box{background:var(--box);border-radius:34px;padding:clamp(12px,1.6cqw,22px)}.dk-two{display:grid;grid-template-columns:minmax(0,1fr) minmax(262px,26%);gap:12px}.dk-pn{background:var(--pan);border-radius:20px;min-width:0}
.dk-stg{padding:20px 24px;min-height:470px;display:grid;overflow:hidden}.dk-mu{color:var(--mu)}
.dk-day{display:grid;grid-template-columns:minmax(170px,38%) minmax(0,1fr);gap:14px;animation:dk-in .3s var(--e) both}.dk-day>div:first-child{display:flex;flex-direction:column;justify-content:space-between;gap:20px}
.dk h2{font:700 clamp(23px,2.7cqw,34px)/1.1 "Helvetica Neue",Inter,Arial,sans-serif;letter-spacing:-.035em;text-wrap:balance;overflow-wrap:anywhere}
.dk-big{text-align:center;align-self:center;font:700 20px "Helvetica Neue",Inter,Arial,sans-serif;letter-spacing:-.02em}.dk-big b{display:block;font:800 clamp(130px,21cqw,262px)/.88 "Helvetica Neue",Inter,Arial,sans-serif;letter-spacing:-.075em;padding-right:.075em;margin-bottom:.08em}
.dk-tot{display:grid;gap:7px;font-size:14px}.dk-tot strong{font:700 clamp(20px,2.1cqw,27px)/1.15 "Helvetica Neue",Inter,Arial,sans-serif;letter-spacing:-.03em}.dk-tot div{display:flex;gap:4px 18px;flex-wrap:wrap}
.dk-ord{display:grid;grid-template-columns:minmax(330px,56%) minmax(0,1fr);gap:22px}.dk-inf{display:flex;flex-direction:column;gap:10px;min-width:0;animation:dk-side .4s var(--e) both}
.dk-bk{display:inline-flex!important;align-items:center;gap:7px;align-self:start;font-weight:600!important;min-height:32px}.dk-tt{display:flex;justify-content:space-between;align-items:end;gap:8px 12px;flex-wrap:wrap}.dk-st{display:inline-flex;align-items:center;gap:7px;font-weight:600;font-size:13px;padding-bottom:4px}.dk-dot{width:8px;height:8px;border-radius:50%;background:var(--c);flex:none}
.dk-dl{display:grid;grid-template-columns:repeat(3,minmax(0,auto));justify-content:space-between;gap:7px 14px;font-size:14px}.dk-dl dt{font-size:12px;color:var(--mu)}.dk-dl dd{font-weight:600;overflow-wrap:anywhere}
.dk-fx{border-top:1px solid var(--ln);font-size:13.5px}.dk-fx li{display:grid;grid-template-columns:112px 1fr auto;gap:8px;padding:5px 0;border-bottom:1px solid var(--ln)}.dk-fx span{color:var(--mu)}.dk-fx b{font-weight:600}.dk-fx em{font-style:normal;font-weight:600;color:var(--gr);white-space:nowrap}.dk-fx .w b,.dk-fx .w em{color:var(--am)}.dk-fx .n b{color:var(--mu);font-weight:400}
.dk-mn{display:flex;gap:6px 24px;flex-wrap:wrap}.dk-mn small{display:block;font-size:12px;color:var(--mu)}.dk-mn b{font-size:18px;letter-spacing:-.02em;white-space:nowrap}
.dk-act{display:flex;flex-wrap:wrap;gap:7px;margin-top:auto}.dk-act button,.dk-act select{min-height:40px;border-radius:11px;padding:0 13px;background:var(--box);font-weight:600;font-size:13px}.dk-act .p,.dk-new{background:var(--ac)!important;color:#fff!important}.dk select option{color:#111;background:#fff}
.dk-pic{display:flex;flex-direction:column;gap:10px;min-width:0;animation:dk-pic .4s var(--e) both}.dk-pic>button{flex:1;min-height:230px;display:grid;place-items:center;cursor:zoom-in}.dk-pic>button img{max-width:100%;max-height:360px;min-width:min(100%,240px);object-fit:contain;border-radius:6px;display:block}.dk-no{flex:1;display:grid;place-items:center;align-content:center;gap:10px;color:var(--mu);font-size:13px}
.dk-ths{display:flex;gap:7px;justify-content:center;flex-wrap:wrap}.dk-ths button{width:56px;height:44px;border-radius:10px;overflow:hidden;background:var(--box);border:2px solid transparent}.dk-ths [aria-pressed=true]{border-color:var(--ac)}.dk-ths img{width:100%;height:100%;object-fit:cover;display:block}
.dk-cal{padding:20px 18px 18px;display:flex;flex-direction:column;gap:13px}.dk-cal h3{font-size:17px;font-weight:700;letter-spacing:-.02em}.dk-cal select{min-height:38px;border-radius:10px;background:var(--box);padding:0 9px;font-size:13px;font-weight:600;width:100%}
.dk-gd{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));text-align:center;gap:3px 0}.dk-gd i{font-style:normal;font-size:12px;font-weight:600;color:var(--mu);padding-bottom:7px}.dk-gd button{aspect-ratio:1;max-height:52px;width:100%;justify-self:center;max-width:52px;border-radius:50%;font-weight:700;font-size:13.5px;position:relative;line-height:1;transition:background .2s}.dk-gd button:hover{background:var(--hov)}.dk-gd small{position:absolute;left:0;right:0;bottom:12%;font-size:10px;font-weight:600;color:var(--mu)}.dk-gd .has{padding-bottom:9px}.dk-gd .now{box-shadow:inset 0 0 0 1.5px var(--tx)}.dk-gd .on,.dk-gd .on:hover{background:var(--ac);color:#fff;box-shadow:none}.dk-gd .on small{color:#fff}
.dk-mon{margin-top:auto;border-top:1px solid var(--ln);padding-top:11px;display:grid;gap:3px;font-size:13px}.dk-mon div{display:flex;justify-content:space-between;gap:8px}.dk-mon b{white-space:nowrap}
.dk-nv{display:flex;gap:7px;align-items:center}.dk-nv button{height:40px;width:40px;border-radius:50%;background:var(--tx);color:var(--box);display:grid;place-items:center}.dk-nv button:first-child{margin-right:auto;width:auto;background:none;color:var(--tx);font-weight:700}
.dk-rw{position:relative;margin-top:12px}.dk-cds{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(176px,calc((100% - 60px)/6));gap:12px;overflow-x:auto;scroll-snap-type:x proximity;scrollbar-width:none;padding:6px 3px 8px;margin:-6px -3px -8px}.dk-cds::-webkit-scrollbar{display:none}
.dk-cd{background:var(--pan)!important;border-radius:20px;padding:12px 13px 11px!important;text-align:center;scroll-snap-align:start;box-shadow:inset 0 0 0 0 var(--ac);transition:transform .3s var(--e),box-shadow .3s var(--e),background .3s;animation:dk-up .35s var(--e) both;animation-delay:calc(min(var(--i),8)*70ms);min-width:0;font-size:14px!important}
.dk-cd>b,.dk-cd>small,.dk-cd>span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dk-cd>small{font-size:12px;color:var(--mu)}.dk-cd figure{margin:8px 0;height:86px;display:grid;place-items:center;transition:transform .35s var(--e)}.dk-cd figure img{max-width:100%;height:86px;object-fit:contain;border-radius:5px}
.dk-cd:hover{transform:translateY(-4px);box-shadow:0 8px 18px #0003}.dk-cd:hover figure{transform:scale(1.04)}.dk-cd[aria-pressed=true]{background:var(--soft)!important;box-shadow:inset 0 0 0 2px var(--ac)}.dk-cd .pr{display:flex;justify-content:center;align-items:center;gap:7px;font-weight:700;margin-top:2px}
.dk-cf{margin-top:7px!important;padding-top:7px!important;border-top:1px solid var(--ln);font-size:12.5px;display:grid;gap:2px}.dk-cf li{display:flex;justify-content:space-between;gap:6px;color:var(--mu);white-space:nowrap}.dk-cf b{color:var(--tx);overflow:hidden;text-overflow:ellipsis}.dk-cf .w b{color:var(--am)}.dk-cf .w.c{justify-content:center}.dk-cf .n b{color:var(--mu);font-weight:400}
.dk-ar{position:absolute!important;top:50%;margin-top:-21px;width:42px;height:42px;border-radius:50%;background:var(--tx)!important;color:var(--box)!important;display:grid;place-items:center;z-index:2}.dk-ar.l{left:-8px}.dk-ar.r{right:-8px}
.dk-emp{padding:34px 20px;text-align:center;border-radius:20px;background:var(--pan);display:grid;gap:14px;justify-items:center;font-weight:600}.dk-new{min-height:44px;border-radius:12px;padding:0 16px!important;font-weight:600!important;display:inline-flex!important;align-items:center;gap:7px}.dk-q{font-weight:600;font-size:13.5px;padding:0 4px 10px}
@keyframes dk-in{from{opacity:0;transform:translateY(16px)}}@keyframes dk-up{from{opacity:0;transform:translateY(20px)}}@keyframes dk-side{from{opacity:0;transform:translateX(-14px)}}@keyframes dk-pic{from{opacity:0;transform:scale(.96)}}
@container (max-width:980px){.dk-ord{grid-template-columns:minmax(0,1fr)}.dk-pic{order:-1}.dk-pic>button{min-height:190px}.dk-pic>button img{max-height:220px}}
@container (max-width:760px){.dk-box{border-radius:24px}.dk-two{grid-template-columns:minmax(0,1fr)}.dk-cal{order:-1;padding:14px}.dk-gd button{aspect-ratio:auto;height:44px;max-width:none;border-radius:14px}.dk-stg{min-height:0;padding:16px}.dk-day{grid-template-columns:minmax(0,1.05fr) minmax(0,1fr)}.dk-big b{font-size:33cqw}.dk-dl{grid-template-columns:1fr 1fr}.dk-cds{grid-auto-columns:58%}.dk-ar{display:none!important}.dk-act button,.dk-act select{min-height:44px}}
@media (prefers-reduced-motion:reduce){.dk *{animation:none!important;transition:none!important}}`;

const imagesOf = (o, rip) => [...(rip || []).filter((j) => j.thumb && !j.brak && !j.namuna).map((j) => ({ id: `r${j.id}`, url: j.thumb, thumbUrl: j.thumb })), ...(o.photos || []).filter((p) => p && (p.url || p.thumbUrl)).map((p) => ({ id: p.id || p.url, url: p.url || p.thumbUrl, thumbUrl: p.thumbUrl || p.url }))];

export function DeskCalendar({ orders, ripBy, chalaBy, splitIdx, search, month, setMonth, focus, stageOf, whoOf, contactOf, chatOf, areaOf, canFixStage, canEdit, canFiles, canCreate, onNew, onPay, onEdit, onMore, onFiles, onStage, crmOf = () => null }) {
  const today = todayStr();
  const [by, setByRaw] = useState(readBy);
  const [day, setDay] = useState(() => (month && !today.startsWith(month) ? `${month}-01` : today));
  const [sel, setSel] = useState(null), [pic, setPic] = useState(0), [zoom, setZoom] = useState(false);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const all = useMemo(() => orders.map((o) => ({ o, f: orderFacts(o, ripBy[o.id], splitIdx) })), [orders, ripBy, splitIdx]);
  const byDay = useMemo(() => { const m = new Map(); for (const x of all) for (const d of factDays(x.f, by)) { if (!m.has(d)) m.set(d, []); m.get(d).push(x); } return m; }, [all, by]);
  const find = search.trim(), m = day.slice(0, 7);
  const rows = useMemo(() => (find ? [...all].sort((a, b) => String(b.o.date).localeCompare(String(a.o.date))).slice(0, 60) : [...(byDay.get(day) || [])].sort((a, b) => String(a.o.orderNumber).localeCompare(String(b.o.orderNumber)))), [find, all, byDay, day]);
  const cur = sel ? all.find((x) => x.o.id === sel) || null : null; // to'lov yozilib kuni o'zgarsa ham ochiq turadi
  const stageRef = useRef(null), rowRef = useRef(null);
  const [edge, setEdge] = useState([true, true]);

  const go = (d) => { setDay(d); setSel(null); setErr(""); if (d.slice(0, 7) !== month) setMonth(d.slice(0, 7)); };
  const bestDay = (k, map = byDay) => (today.startsWith(k) ? today : [...map.keys()].filter((d) => d.startsWith(k)).sort().pop() || `${k}-01`);
  const setBy = (v) => { setByRaw(v); setSel(null); try { localStorage.setItem(KEY, v); } catch { /* shart emas */ } };
  const pick = (id) => { setSel(id === sel ? null : id); setPic(0); setErr(""); };
  // Boshqa ko'rinishda oy almashtirilgan bo'lsa — kalendar ham o'sha oyda
  useEffect(() => { if (month && month !== day.slice(0, 7)) { setDay(bestDay(month)); setSel(null); } }, [month]); // eslint-disable-line react-hooks/exhaustive-deps
  // Hozirgina ochilgan buyurtma o'z kunida tanlangan holda ko'rinadi
  useEffect(() => {
    if (!focus?.id) return;
    const x = all.find((y) => y.o.id === focus.id); if (!x) return;
    const d = factDays(x.f, by).pop() || x.f.opened; if (d) { setDay(d); if (d.slice(0, 7) !== month) setMonth(d.slice(0, 7)); }
    setSel(focus.id); setPic(0);
  }, [focus?.n, focus?.id && all.some((y) => y.o.id === focus.id)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!cur) return undefined;
    const k = (e) => { if (e.key === "Escape" && !document.querySelector(".uvix-modal-backdrop,.uvix-order-panel,.uvix-order-sheet,.uvix-pv")) setSel(null); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [!!cur]); // eslint-disable-line react-hooks/exhaustive-deps
  // Telefonda karta bosilsa — tafsilot ko'rinadigan joyga suriladi
  useEffect(() => { if (cur && window.innerWidth <= 760) stageRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [cur?.o.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const measure = () => { const c = rowRef.current; if (!c) return; const x = c.scrollWidth - c.clientWidth, n = [c.scrollLeft < 4, c.scrollLeft > x - 4]; setEdge((p) => (p[0] === n[0] && p[1] === n[1] ? p : n)); };
  useLayoutEffect(() => {
    const c = rowRef.current; if (!c) return undefined;
    c.scrollLeft = 0; measure();
    const wheel = (e) => { const x = c.scrollWidth - c.clientWidth; if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && x > 4 && (e.deltaY < 0 ? c.scrollLeft > 0 : c.scrollLeft < x - 1)) { e.preventDefault(); c.scrollLeft += e.deltaY; } };
    c.addEventListener("wheel", wheel, { passive: false });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure); ro?.observe(c);
    return () => { c.removeEventListener("wheel", wheel); ro?.disconnect(); };
  }, [day, by, find, rows.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const dark = THEME.isDark;
  const vars = { "--box": dark ? THEME.card : "#FFFFFF", "--pan": dark ? THEME.chip : "#F6F6F6", "--hov": dark ? THEME.border2 : "#E9E9EB", "--tx": dark ? THEME.text : "#101116", "--mu": dark ? THEME.muted : "#5D5F65", "--ac": "#2953DC", "--soft": dark ? "rgba(41,83,220,.3)" : "#EEF2FF", "--ln": dark ? THEME.border2 : "#D9DADD", "--red": dark ? "#FF8A8A" : "#B4232C", "--gr": dark ? "#58CF97" : "#0B7048", "--am": dark ? "#F0C277" : "#8A5200", fontFamily: THEME.font };
  const stageColor = (o) => { const s = stageOf(o); return !s ? "var(--mu)" : s === "delivered" ? "var(--gr)" : prodColors(s).color; };
  const stageName = (o) => { const s = stageOf(o); return s ? prodLabel(s, o.subcategory) : "Navbatda"; };
  const money = dayMoney(byDay.get(day) || [], day), n = (byDay.get(day) || []).length;
  const mon = useMemo(() => { let inn = 0, debt = 0, cnt = 0; for (const { o, f } of all) { for (const p of f.paid) if (p.date.startsWith(m)) inn += p.amount; if (factDays(f, by).some((d) => d.startsWith(m))) { cnt++; debt += orderDebt(o); } } return { inn, debt, cnt }; }, [all, by, m]);
  const [y, mo] = m.split("-").map(Number), lead = dow(`${m}-01`), len = new Date(y, mo, 0).getDate();
  const run = async (fn) => { setBusy(true); setErr(""); try { await fn(); } catch (e) { setErr(e.message || "Saqlanmadi"); } setBusy(false); };

  function dayView() {
    const debt = (byDay.get(day) || []).reduce((a, x) => a + orderDebt(x.o), 0), m2 = (byDay.get(day) || []).reduce((a, x) => a + areaOf(x.o), 0);
    return (
      <div className="dk-day" key={`${day}${by}`} data-testid="dk-day">
        <div>
          <div><h2>{W[dow(day)]}</h2><p className="dk-mu" style={{ marginTop: 4 }}>{y}-yil · {n} ta buyurtma</p></div>
          <div className="dk-tot">
            <span className="dk-mu">{by === "pay" ? "Shu kuni tushgan pul" : "Kun summasi"}</span>
            <strong data-testid="dk-sum">{fmt(by === "pay" ? money.in : money.sum)} so'm</strong>
            {by === "pay" ? <div>{["Karta", "Naqd", "Bank"].filter((k) => money[k]).map((k) => <span key={k}>{k} <b>{fmt(money[k])}</b></span>)}</div>
              : <div><span>Qarz <b style={{ color: debt ? "var(--red)" : "var(--gr)" }}>{debt ? fmt(debt) : "yo'q"}</b></span>{m2 > 0 && <span>Ish <b>{m2Text(m2)}</b></span>}</div>}
            {money.free > 0 && <div data-testid="dk-free" style={{ color: "var(--am)" }}><span><b>{money.free} ta to'lovsiz ish</b> · {fmt(money.freeSum)}</span></div>}
          </div>
        </div>
        <div className="dk-big"><b data-testid="dk-num">{Number(day.slice(8))}</b>{M[mo - 1]}</div>
      </div>);
  }
  function orderView({ o, f }) {
    const debt = orderDebt(o), ct = contactOf(o), who = whoOf(o), rip = (ripBy[o.id] || []).filter((j) => !j.qayta && !j.brak && !j.namuna), pics = imagesOf(o, ripBy[o.id]), st = stageOf(o), area = areaOf(o);
    const sizes = [...new Set(rip.filter((j) => j.w).map((j) => `${j.w} × ${j.h}`))];
    const mats = [...new Set([...(o.materialLines || []).map((l) => l.materialType), o.materialType].filter(Boolean))].join(", ");
    const info = [["Mijoz", o.customer], ["Telefon", ct.phone && (ct.phoneHref ? <a href={ct.phoneHref} style={{ color: "inherit" }}>{ct.phone}</a> : ct.phone)], ["Material", mats], ["O'lchami, mm", sizes.length ? few(sizes) : ""], ["Fayllar", rip.length ? `${rip.length} ta` : ""], ["Maydoni", area > 0 ? m2Text(area) : ""], [who?.role || "Mas'ul", who?.name || o.manager]].filter(([, v]) => v);
    const facts = [["Ochilgan", f.opened ? dm(f.opened) : "—", ""], ...f.pays.map((p) => [`To'lov · ${p.name}`, `${dm(p.date)}${p.waiting ? " · tasdiqlanmagan" : ""}`, fmt(p.amount), p.waiting ? "w" : ""]), ...(f.free && !f.waiting.length ? [["To'lov", "To'lovsiz qilingan", "", "w"]] : []),
      ...(f.prints.length ? f.prints.map((p) => ["Chop etilgan", dm(p.date), `${p.n} ta fayl`]) : [["Chop etilgan", "Fayl bog'lanmagan", "", "n"]]), ...(f.due ? [["Topshirish kuni", dm(f.due), ""]] : []), ...(f.delivered ? [["Topshirilgan", dm(f.delivered), ""]] : [])];
    return (
      <div className="dk-ord" key={o.id} data-testid="dk-order" data-dk-order={o.orderNumber}>
        <div className="dk-inf">
          <button type="button" className="dk-bk" data-testid="dk-back" onClick={() => setSel(null)}><ArrowLeft size={16} /> {dm(day)}</button>
          <div className="dk-tt"><div style={{ minWidth: 0 }}><p className="dk-mu" style={{ fontSize: 13 }}>{o.orderNumber}</p><h2>{orderTitle(o)}</h2></div><span className="dk-st" style={{ "--c": stageColor(o) }}><i className="dk-dot" />{stageName(o)}<ChalaTag c={chalaBy[o.id]} /></span></div>
          <dl className="dk-dl">{info.map(([a, b]) => <div key={a} style={{ minWidth: 0 }}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
          <ul className="dk-fx" data-testid="dk-facts">{facts.map(([a, b, c, t], i) => <li key={i} className={t || ""}><span>{a}</span><b>{b}</b><em>{c}</em></li>)}</ul>
          <div className="dk-mn"><span><small>Summa</small><b>{fmt(o.agreementUzs || 0)}</b></span><span><small>To'langan</small><b style={{ color: "var(--gr)" }}>{fmt(orderTotalPaid(o))}</b></span><span><small>Qoldi</small><b data-testid="dk-debt" style={{ color: debt ? "var(--red)" : "var(--gr)" }}>{fmt(debt)}</b></span></div>
          {err && <div role="alert" style={{ color: "var(--red)", fontWeight: 600, fontSize: 13 }}>{err}</div>}
          <div className="dk-act">
            {debt > 0 && <button type="button" className="p" data-testid="dk-pay" onClick={() => onPay(o)}>To'lov olish</button>}
            {(st === "ready" || (st && st !== "delivered" && Number(o.agreementUzs) > 0 && debt <= 0 && rip.length > 0)) && <button type="button" data-testid="dk-deliver" disabled={busy} onClick={() => run(() => onStage(o, "delivered"))}>Mijozga topshirildi</button>}
            {canEdit(o) && <button type="button" data-testid="dk-edit" onClick={() => onEdit(o)}>Tahrirlash</button>}
            {crmOf(o) && <button type="button" data-testid="dk-crm" title="Holat CRMdagi kartadan olinadi" onClick={crmOf(o)}>CRMda ochish</button>}
            <button type="button" data-testid="dk-more" onClick={() => onMore(o)}>Batafsil</button>
            {canFiles && <button type="button" data-testid="dk-files" onClick={() => onFiles(o)}>Fayllar{rip.length ? ` · ${rip.length}` : ""}</button>}
            {canFixStage && <select aria-label="Holatini o'zgartirish" data-testid="dk-stage" disabled={busy} value={st || ""} onChange={(e) => { const v = e.target.value; if (v) run(() => onStage(o, v)); }}>{!st && <option value="">Holati</option>}{stagesFor(o.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT").map((s) => <option key={s} value={s}>{prodLabel(s, o.subcategory)}</option>)}</select>}
          </div>
        </div>
        <div className="dk-pic">
          {pics.length ? <button type="button" data-testid="dk-zoom" aria-label="Rasmni to'liq ekranda ochish" onClick={() => setZoom(true)}><img key={pic} src={pics[Math.min(pic, pics.length - 1)].url} alt={orderTitle(o)} /></button>
            : <div className="dk-no"><Avatar name={o.customer || orderTitle(o)} size={96} chatId={chatOf(o.customer)} /><span>Rasm yo'q</span></div>}
          {pics.length > 1 && <div className="dk-ths">{pics.slice(0, 6).map((p, i) => <button key={p.id} type="button" aria-pressed={i === pic} aria-label={`${i + 1}-rasm`} onClick={() => setPic(i)}><img src={p.thumbUrl} alt="" loading="lazy" /></button>)}</div>}
        </div>
        {zoom && pics.length > 0 && <PhotoViewer photos={pics} index={pic} title={orderTitle(o)} onClose={() => setZoom(false)} />}
      </div>);
  }
  const card = ({ o, f }, i) => {
    const im = imagesOf(o, ripBy[o.id])[0], paid = [...new Set(f.paid.map((p) => dd(p.date)))], pr = f.prints.map((p) => dd(p.date));
    return (
      <button key={o.id} type="button" className="dk-cd" data-order-row={o.orderNumber} aria-pressed={sel === o.id} onClick={() => pick(o.id)} style={{ "--i": i }}>
        <b title={orderTitle(o)}>{orderTitle(o)}</b><small>{o.orderNumber}{chalaBy[o.id] ? <> <ChalaTag c={chalaBy[o.id]} /></> : null}</small>
        <figure data-thumb={im ? (im.id[0] === "r" && ripBy[o.id]?.length ? "rip" : "photo") : "avatar"}>{im ? <img src={im.thumbUrl} alt="" loading="lazy" /> : <Avatar name={o.customer || orderTitle(o)} size={62} chatId={chatOf(o.customer)} />}</figure>
        <span>{o.customer || "—"}</span><span className="pr" title={stageName(o)}><i className="dk-dot" style={{ "--c": stageColor(o) }} />{fmt(o.agreementUzs || 0)}</span>
        <ul className="dk-cf">
          {paid.length > 0 && <li data-fact="pay"><span>To'lov</span><b>{few(paid)}</b></li>}
          {f.waiting.length > 0 && <li data-fact="wait" className="w"><span>To'lov</span><b>tasdiqlanmagan</b></li>}
          {!paid.length && !f.waiting.length && <li data-fact="free" className="w c"><b>To'lovsiz</b></li>}
          <li data-fact="print" className={pr.length ? "" : "n"}><span>Chop</span><b>{pr.length ? few(pr) : "hali yo'q"}</b></li>
        </ul>
      </button>);
  };
  const scroll = (k) => rowRef.current?.scrollBy({ left: k * rowRef.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <div className="dk" style={vars} data-testid="orders-calendar">
      <style>{CSS}</style>
      <div className="dk-box">
        <div className="dk-two">
          <article className="dk-pn dk-stg" ref={stageRef} aria-live="polite">{cur ? orderView(cur) : dayView()}</article>
          <aside className="dk-pn dk-cal">
            <h3 data-testid="dk-month">{M[mo - 1]} {y}</h3>
            <select value={by} onChange={(e) => setBy(e.target.value)} aria-label="Qaysi kun bo'yicha" data-testid="dk-by">{BY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <div className="dk-gd">
              {WS.map((w) => <i key={w}>{w}</i>)}{Array.from({ length: lead }, (_, i) => <span key={`e${i}`} />)}
              {Array.from({ length: len }, (_, i) => { const d = `${m}-${String(i + 1).padStart(2, "0")}`, c = byDay.get(d)?.length || 0; return (
                <button key={d} type="button" data-cal-day={d} data-n={c} className={`${c ? "has" : ""}${d === today ? " now" : ""}${d === day ? " on" : ""}`} aria-pressed={d === day} aria-label={`${dm(d)}, ${c} ta buyurtma`} onClick={() => go(d)}>{i + 1}{c > 0 && <small>{c}</small>}</button>); })}
            </div>
            <div className="dk-mon" data-testid="dk-mon"><div><span className="dk-mu">Oyda tushgan</span><b>{fmt(mon.inn)}</b></div><div><span className="dk-mu">{mon.cnt} ta buyurtma, qarzi</span><b style={{ color: mon.debt ? "var(--red)" : "var(--gr)" }}>{fmt(mon.debt)}</b></div></div>
            <div className="dk-nv"><button type="button" data-testid="dk-today" onClick={() => go(today)}>Bugun</button><button type="button" aria-label="Oldingi oy" data-month-nav="prev" onClick={() => go(bestDay(shift(m, -1)))}><ArrowLeft size={18} /></button><button type="button" aria-label="Keyingi oy" data-month-nav="next" onClick={() => go(bestDay(shift(m, 1)))}><ArrowRight size={18} /></button></div>
          </aside>
        </div>
        <div className="dk-rw">
          {find && <div className="dk-q" data-testid="dk-found">Topildi: {all.length} ta{all.length > 60 ? ", oxirgi 60 tasi ko'rinib turibdi" : ""}</div>}
          {rows.length ? <>
            {!edge[0] && <button type="button" className="dk-ar l" aria-label="Chapga" onClick={() => scroll(-1)}><ArrowLeft size={18} /></button>}
            <div className="dk-cds" ref={rowRef} onScroll={measure} key={`${day}${by}${find}`} data-testid="dk-cards">{rows.map(card)}</div>
            {!edge[1] && <button type="button" className="dk-ar r" aria-label="O'ngga" onClick={() => scroll(1)}><ArrowRight size={18} /></button>}
          </> : <div className="dk-emp" data-testid="dk-empty">{find ? "Hech narsa topilmadi" : "Ushbu kunda buyurtmalar mavjud emas"}{canCreate && !find && <button type="button" className="dk-new" onClick={onNew}><Plus size={16} /> Yangi buyurtma</button>}</div>}
        </div>
      </div>
    </div>);
}
