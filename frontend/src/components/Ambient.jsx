// Ambient.jsx — 143-eskiz: «tirik» qatlam.
//  • SeasonFx    — fasl animatsiyasi fon ustida (qor, gul barglari, quyosh nuri, barglar). Faqat kompyuterda, fon yoqilganda.
//  • useSpotlight — sichqoncha ostidagi kartochkada yumshoq nur (CSS o'zgaruvchilari --mx/--my).
//  • CountUp     — raqam ochilganda 0 dan sanab chiqadi (avtotestlarda va «harakatni kamaytirish»da — darhol).
//  • LiveMoneyToast — boshqa xodim kirim kiritganda pastki burchakda qisqa xabar.
import { useEffect, useRef, useState } from "react";
import { THEME, withAlpha } from "../theme.js";
import { fmt } from "../lib/format.js";

const reduced = () => typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || navigator.webdriver);

/* ---------------- Fasl animatsiyasi ---------------- */
const COUNT = { qish: 70, bahor: 26, yoz: 14, kuz: 24 };
const PETAL = { bahor: ["255,190,215", "255,225,236", "250,170,200"], kuz: ["230,120,50", "200,80,40", "240,170,70", "180,90,40"] };

export function SeasonFx({ season, enabled }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !enabled || reduced()) return undefined;
    const c = cv.getContext("2d");
    if (!c) return undefined;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    let W = 0, H = 0, raf = 0, last = 0;
    const size = () => { W = cv.width = Math.round(innerWidth * dpr); H = cv.height = Math.round(innerHeight * dpr); };
    size();
    const mk = (top) => {
      const big = season === "yoz";
      return {
        x: Math.random() * W, y: top ? -20 * dpr : Math.random() * H,
        r: (season === "qish" ? 0.8 + Math.random() * 2 : big ? 30 + Math.random() * 70 : 4 + Math.random() * 4.5) * dpr,
        vy: (season === "qish" ? 0.35 + Math.random() * 0.7 : big ? -0.06 : 0.45 + Math.random() * 0.6) * dpr,
        vx: (Math.random() - 0.5) * 0.35 * dpr, a: Math.random() * 6.28, va: (Math.random() - 0.5) * 0.03,
        o: 0.2 + Math.random() * 0.45, k: Math.floor(Math.random() * 4),
      };
    };
    const narrow = window.matchMedia?.("(max-width: 640px), (hover: none) and (pointer: coarse)").matches;
    let P = Array.from({ length: Math.round((COUNT[season] || 40) * (narrow ? 0.3 : 1)) }, () => mk(false));
    const draw = (t) => {
      raf = requestAnimationFrame(draw);
      if (document.visibilityState !== "visible" || t - last < 30) return; // ~30 kadr/s yetarli, protsessorni ayaymiz
      last = t;
      c.clearRect(0, 0, W, H);
      for (const p of P) {
        p.a += p.va; p.x += p.vx + Math.sin(p.a) * 0.3 * dpr; p.y += p.vy;
        if (p.y > H + 30 || p.y < -H || p.x < -80 || p.x > W + 80) Object.assign(p, mk(season !== "yoz"), season === "yoz" ? { y: H + 60 } : {});
        c.save(); c.translate(p.x, p.y); c.globalAlpha = p.o;
        if (season === "qish") { c.fillStyle = "#fff"; c.beginPath(); c.arc(0, 0, p.r, 0, 6.28); c.fill(); }
        else if (season === "yoz") {
          const g = c.createRadialGradient(0, 0, 0, 0, 0, p.r);
          g.addColorStop(0, "rgba(255,220,140,.16)"); g.addColorStop(1, "rgba(255,220,140,0)");
          c.fillStyle = g; c.beginPath(); c.arc(0, 0, p.r, 0, 6.28); c.fill();
        } else {
          const pal = PETAL[season]; c.rotate(p.a); c.fillStyle = `rgb(${pal[p.k % pal.length]})`;
          c.beginPath(); c.ellipse(0, 0, p.r, p.r * (season === "kuz" ? 0.55 : 0.7), 0, 0, 6.28); c.fill();
        }
        c.restore();
      }
    };
    raf = requestAnimationFrame(draw);
    addEventListener("resize", size);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", size); P = []; c.clearRect(0, 0, W, H); };
  }, [season, enabled]);
  if (!enabled) return null;
  return <canvas ref={ref} className="uvix-season-fx no-print" aria-hidden="true" data-testid="season-fx" data-season={season}
    style={{ position: "fixed", inset: 0, width: "100vw", height: "100vh", zIndex: -1, pointerEvents: "none" }} />;
}

/* ---------------- Sichqoncha nuri ---------------- */
export function useSpotlight() {
  useEffect(() => {
    if (!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return undefined;
    let raf = 0, ev = null;
    const run = () => {
      raf = 0;
      const card = ev?.target?.closest?.(".uvix-card");
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${ev.clientX - r.left}px`);
      card.style.setProperty("--my", `${ev.clientY - r.top}px`);
    };
    const on = (e) => { ev = e; if (!raf) raf = requestAnimationFrame(run); };
    document.addEventListener("pointermove", on, { passive: true });
    return () => { document.removeEventListener("pointermove", on); cancelAnimationFrame(raf); };
  }, []);
}

/* ---------------- Sanovchi raqam ---------------- */
// Matndagi birinchi sonni topib (masalan «12 450 000 so'm», «84,6 mln»), 0 dan sanab chiqaradi; qolgan matn o'zgarmaydi.
const NUM = /-?\d{1,3}(?:[\s  ]\d{3})+(?:[.,]\d+)?|-?\d+(?:[.,]\d+)?/;
function parseNum(text) {
  if (typeof text !== "string") return null;
  const m = NUM.exec(text);
  if (!m) return null;
  const raw = m[0];
  const target = Number(raw.replace(/[\s  ]/g, "").replace(",", "."));
  if (!Number.isFinite(target) || target === 0) return null;
  const sep = /\d[\s  ]\d/.test(raw) ? raw.match(/[\s  ]/)[0] : "";
  const dec = raw.includes(",") ? "," : ".";
  const digits = (raw.split(/[.,]/)[1] || "").length;
  const at = (v) => {
    const [i, d] = Math.abs(v).toFixed(digits).split(".");
    return text.slice(0, m.index) + (v < 0 ? "-" : "") + i.replace(/\B(?=(\d{3})+(?!\d))/g, sep) + (d ? dec + d : "") + text.slice(m.index + raw.length);
  };
  return { target, at };
}
export function CountUp({ value }) {
  const text = typeof value === "number" ? fmt(value) : value;
  const plan = useRef(undefined);
  if (plan.current === undefined) plan.current = reduced() ? null : parseNum(text); // faqat birinchi ko'rinishda sanaladi
  const [shown, setShown] = useState(() => (plan.current ? plan.current.at(0) : text));
  const done = useRef(!plan.current);
  useEffect(() => {
    if (done.current) { setShown(text); return undefined; }
    const p = plan.current;
    let raf = 0;
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / 900);
      if (k < 1) { setShown(p.at(p.target * (1 - Math.pow(1 - k, 3)))); raf = requestAnimationFrame(step); }
      else { done.current = true; setShown(text); }
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); if (!done.current) { done.current = true; setShown(text); } };
  }, [text]);
  return <>{shown}</>;
}

/* ---------------- Jonli kirim xabari ---------------- */
// transactions o'zgarganda yangi kirimlarni topadi (o'zim kiritganlarim va birinchi yuklanish hisobga olinmaydi)
export function LiveMoneyToast({ transactions, me, enabled }) {
  const seen = useRef(null);
  const [items, setItems] = useState([]);
  useEffect(() => {
    if (!enabled || !Array.isArray(transactions)) return;
    const ids = new Set(transactions.map((t) => t?.id));
    if (!seen.current) { seen.current = ids; return; }
    const fresh = transactions.filter((t) => t && !seen.current.has(t.id) && t.type === "kirim" && !t.deletedAt && t.createdBy && t.createdBy !== me);
    seen.current = ids;
    if (!fresh.length) return;
    const add = fresh.slice(-3).map((t) => ({ id: t.id, amount: t.amount || 0, who: t.createdBy, pay: t.paymentType, note: t.orderNumber || t.customer || t.category || "" }));
    setItems((x) => [...x, ...add].slice(-3));
    add.forEach((a) => setTimeout(() => setItems((x) => x.filter((y) => y.id !== a.id)), 5000));
  }, [transactions, me, enabled]);
  if (!items.length) return null;
  return (
    <div className="no-print" role="status" aria-live="polite" style={{ position: "fixed", right: "max(16px, env(safe-area-inset-right, 0px))", bottom: "calc(84px + env(safe-area-inset-bottom, 0px))", zIndex: 900, display: "flex", flexDirection: "column", gap: 8, pointerEvents: "none" }}>
      {items.map((t) => (
        <div key={t.id} className="uvix-card uvix-live-toast" data-testid="live-money-toast"
          style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 16px", borderRadius: 14, background: THEME.card, border: `1px solid ${THEME.border}`, boxShadow: THEME.shadowLg, minWidth: 240, maxWidth: "calc(100vw - 32px)" }}>
          <span style={{ width: 32, height: 32, borderRadius: "50%", background: withAlpha(THEME.green, 0.16), color: THEME.green, display: "grid", placeItems: "center", fontWeight: 700, flexShrink: 0 }}>+</span>
          <span style={{ minWidth: 0 }}>
            <b style={{ display: "block", fontSize: 13.5, fontVariantNumeric: "tabular-nums" }}>Kirim: +{fmt(t.amount)} so'm</b>
            <span style={{ fontSize: 12, color: THEME.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", display: "block" }}>{[t.note, t.pay, t.who].filter(Boolean).join(" · ")}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
