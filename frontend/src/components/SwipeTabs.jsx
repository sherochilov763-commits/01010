// SwipeTabs.jsx — 157-eskiz: iPhone'dagidek sudrab o'tiladigan bo'limlar.
// Kontent barmoqqa ergashadi, tepadagi tanlagich bilan birga siljiydi; tez «chertish» keyingi sahifaga o'tkazadi,
// chekkada rezinadek tortiladi, qo'yib yuborilganda prujina bilan o'tiradi. Tanlagich tugmachasini ham sudrasa bo'ladi.
import { Children, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { springTo } from "../lib/spring.js";

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// tabs: [{ value, label }], value, onChange(value); children — har bir tab uchun bitta sahifa (tartib bo'yicha)
export function SwipeTabs({ tabs, value, onChange, label, testId, children, tabWidth }) {
  const n = tabs.length;
  const found = tabs.findIndex((t) => t.value === value);
  const idx = Math.max(0, found);
  const foundRef = useRef(found); foundRef.current = found;
  const pagerRef = useRef(null), trackRef = useRef(null), segRef = useRef(null), thumbRef = useRef(null);
  const pos = useRef(idx), vel = useRef(0), lift = useRef(false), stop = useRef(() => {}), pendingVel = useRef(0);
  const drag = useRef(null), moved = useRef(false);
  const pages = Children.toArray(children);

  const render = useCallback(() => {
    const pager = pagerRef.current, track = trackRef.current, seg = segRef.current, thumb = thumbRef.current;
    if (!seg || !thumb) return;
    const p = pos.current, v = vel.current;
    if (pager && track) track.style.transform = `translate3d(${-p * pager.clientWidth}px,0,0)`;
    const sw = (seg.clientWidth - 6) / n;
    const s = 1 + Math.min(0.12, Math.abs(v) * 0.02) + (lift.current ? 0.06 : 0);
    thumb.style.transform = `translate3d(${clamp(p, -0.15, n - 0.85) * sw}px,0,0) scale(${s},${lift.current ? 1.08 : 1})`;
    const on = foundRef.current < 0 && !drag.current ? -1 : Math.round(clamp(p, 0, n - 1));
    thumb.style.opacity = on < 0 ? "0" : "1";
    seg.querySelectorAll("[data-swtab]").forEach((b, i) => b.classList.toggle("on", i === on));
    // balandlik ikki sahifa orasida silliq o'zgaradi (bo'sh joy sakramaydi)
    if (!pager || !track) return;
    const kids = track.children, a = clamp(Math.floor(p), 0, n - 1), b = clamp(Math.ceil(p), 0, n - 1);
    const ha = kids[a]?.offsetHeight || 0, hb = kids[b]?.offsetHeight || 0, t = clamp(p - a, 0, 1);
    pager.style.height = `${ha + (hb - ha) * t}px`;
  }, [n]);

  const settle = useCallback(() => {
    const track = trackRef.current; if (!track) return;
    [...track.children].forEach((el, i) => { if (i === Math.round(pos.current)) el.removeAttribute("inert"); else el.setAttribute("inert", ""); });
  }, []);

  const animateTo = useCallback((target, v0) => {
    stop.current();
    stop.current = springTo(pos.current, target, v0, (p, v) => { pos.current = p; vel.current = v; render(); }, () => { vel.current = 0; render(); settle(); });
  }, [render, settle]);

  // tashqaridan (yoki bosish orqali) qiymat o'zgarsa — prujina bilan o'tish
  useLayoutEffect(() => {
    if (drag.current) return;
    if (Math.abs(pos.current - idx) < 0.001) { render(); settle(); return; }
    const v = pendingVel.current; pendingVel.current = 0;
    animateTo(idx, v);
  }, [idx]); // eslint-disable-line react-hooks/exhaustive-deps

  // sahifa ichidagi kontent o'zgarsa (ro'yxat yangilandi) — balandlikni qayta hisoblash
  useEffect(() => {
    const track = trackRef.current; if (!track || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => { if (!drag.current) render(); });
    [...track.children].forEach((el) => ro.observe(el));
    const onR = () => render();
    window.addEventListener("resize", onR);
    return () => { ro.disconnect(); window.removeEventListener("resize", onR); };
  }, [render, pages.length]);
  useEffect(() => () => stop.current(), []);

  const rubber = (x) => (x < 0 ? -(1 - 1 / (-x * 3 + 1)) / 3 : x > n - 1 ? n - 1 + (1 - 1 / ((x - n + 1) * 3 + 1)) / 3 : x);

  const start = (e, mode) => {
    stop.current();
    drag.current = { mode, id: e.pointerId, x0: e.clientX, y0: e.clientY, p0: pos.current, hist: [[performance.now(), pos.current]], locked: mode === "thumb" };
    moved.current = false;
    if (mode === "thumb") { lift.current = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* */ } render(); }
  };
  const move = (e) => {
    const d = drag.current; if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    if (!d.locked) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) { drag.current = null; return; } // vertikal — sahifani aylantirish
      d.locked = true; moved.current = true;
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* */ }
    }
    moved.current = true;
    const seg = segRef.current, W = pagerRef.current?.clientWidth || 1;
    const raw = d.mode === "thumb" ? d.p0 + dx / ((seg.clientWidth - 6) / n) : d.p0 - dx / W;
    pos.current = rubber(raw);
    const now = performance.now(); d.hist.push([now, pos.current]); while (d.hist.length > 5) d.hist.shift();
    const [t1, p1] = d.hist[0]; vel.current = (pos.current - p1) / Math.max(0.016, (now - t1) / 1000);
    render();
  };
  const end = (e) => {
    const d = drag.current; if (!d || (e && e.pointerId !== d.id)) return;
    drag.current = null; lift.current = false;
    if (!d.locked) { render(); return; }
    const v = vel.current, p = pos.current;
    let next = Math.round(p);
    if (Math.abs(v) > 0.8) next = v > 0 ? Math.ceil(p - 0.02) : Math.floor(p + 0.02);
    next = clamp(next, 0, n - 1);
    if (next === idx) animateTo(next, v);
    else { pendingVel.current = v; onChange(tabs[next].value); }
  };

  return (
    <div className="uvix-swipe" style={{ display: pages.length ? "flex" : "inline-flex", flexDirection: "column", gap: 10 }}>
      <div ref={segRef} role="tablist" aria-label={label} data-testid={testId} className={`uvix-swseg${pages.length ? "" : " uvix-swseg-inline"}`}
        style={tabWidth ? { width: tabWidth * n + 6 } : undefined}
        onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const hit = clamp(Math.floor(((e.clientX - r.left) / r.width) * n), 0, n - 1);
          if (hit === Math.round(pos.current)) start(e, "thumb");
        }}
        onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
        <span ref={thumbRef} className="uvix-swthumb" aria-hidden="true" style={{ width: `calc((100% - 6px) / ${n})`, opacity: found < 0 ? 0 : 1 }} />
        {tabs.map((t, i) => (
          <button key={t.value} type="button" role="tab" data-swtab={t.value} data-phtab={t.value} aria-selected={i === found}
            className={i === found ? "on" : ""}
            onClick={() => { if (moved.current) { moved.current = false; return; } if (t.value !== value) onChange(t.value); }}>
            {t.label}
          </button>
        ))}
      </div>
      {pages.length > 0 && <div ref={pagerRef} className="uvix-swpager" style={{ overflow: "hidden", touchAction: "pan-y", position: "relative" }}
        onPointerDown={(e) => { if (e.pointerType === "mouse" && e.button !== 0) return; start(e, "page"); }}
        onPointerMove={move} onPointerUp={end} onPointerCancel={end}
        onClickCapture={(e) => { if (moved.current) { e.stopPropagation(); e.preventDefault(); moved.current = false; } }}>
        <div ref={trackRef} style={{ display: "flex", alignItems: "flex-start", willChange: "transform" }}>
          {pages.map((pg, i) => (
            <div key={i} style={{ flex: "0 0 100%", minWidth: 0 }}>{pg}</div>
          ))}
        </div>
      </div>}
    </div>
  );
}
