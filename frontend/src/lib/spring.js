// spring.js — 157-eskiz: iOS uslubidagi prujina harakati (shisha rejimi uchun).
// Barmoq/sichqoncha qo'yib yuborilgan tezlikdan davom etib, nishonga silliq «o'tirib» qoladi.
import { useLayoutEffect, useRef } from "react";

// 157: uch xil tezlik (eskizda tasdiqlangan). Tanlov shu qurilmada saqlanadi.
export const SPRINGS = { soft: { k: 120, c: 18, label: "Yumshoq" }, ios: { k: 220, c: 26, label: "iOS" }, snappy: { k: 380, c: 32, label: "Tez" } };
const KEY = "uvix:spring";
export const getSpringKind = () => { try { const v = localStorage.getItem(KEY); return SPRINGS[v] ? v : "ios"; } catch { return "ios"; } };
export const setSpringKind = (v) => { try { localStorage.setItem(KEY, v); } catch { /* */ } };
export const currentSpring = () => SPRINGS[getSpringKind()];
export const reducedMotion = () => {
  try { return !!(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || navigator.webdriver); } catch { return false; }
};

// from → to; v0 — boshlang'ich tezlik (birlik/sek). onUpdate(pos, vel). Qaytaradi: to'xtatish funksiyasi.
export function springTo(from, to, v0, onUpdate, done, sp) {
  const { k, c } = sp || currentSpring();
  if (reducedMotion()) { onUpdate(to, 0); done?.(); return () => {}; }
  let pos = from, vel = v0 || 0, last = performance.now(), raf = 0;
  const span = Math.max(1, Math.abs(to - from));
  const loop = (now) => {
    const dt = Math.min(0.032, (now - last) / 1000); last = now;
    vel += (-k * (pos - to) - c * vel) * dt; pos += vel * dt;
    if (Math.abs(vel) < 0.002 * span && Math.abs(pos - to) < 0.0005 * span) { onUpdate(to, 0); done?.(); return; }
    onUpdate(pos, vel); raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => cancelAnimationFrame(raf);
}

// Ro'yxatdagi tanlangan element ostida suriluvchi «pill» (yon panel, pastki menyu).
// containerRef ichida pillRef (position:absolute) va activeSelector bo'yicha topiladigan element bo'ladi.
export function useSlidingPill(containerRef, pillRef, activeSelector, key, enabled) {
  const cur = useRef(null);
  const stop = useRef(() => {});
  useLayoutEffect(() => {
    const box = containerRef.current, pill = pillRef.current;
    if (!enabled || !box || !pill) return undefined;
    const place = (r) => {
      pill.style.transform = `translate3d(${r.x}px, ${r.y}px, 0)`;
      pill.style.width = `${r.w}px`; pill.style.height = `${r.h}px`;
    };
    const measure = () => {
      const el = box.querySelector(activeSelector);
      if (!el) return null;
      return { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
    };
    const to = measure();
    if (!to) { pill.style.opacity = "0"; return undefined; }
    pill.style.opacity = "1";
    const from = cur.current;
    stop.current();
    if (!from) { cur.current = to; place(to); }
    else {
      const f = { ...from };
      stop.current = springTo(0, 1, 0, (t, v) => {
        // yo'nalish bo'yicha cho'zilish: harakat paytida pill biroz uzayadi (suyuqlik hissi)
        const r = { x: f.x + (to.x - f.x) * t, y: f.y + (to.y - f.y) * t, w: f.w + (to.w - f.w) * t, h: f.h + (to.h - f.h) * t };
        const s = Math.min(0.18, Math.abs(v) * 0.05);
        const horiz = Math.abs(to.x - f.x) > Math.abs(to.y - f.y);
        pill.style.transform = `translate3d(${r.x}px, ${r.y}px, 0) scale(${horiz ? 1 + s : 1}, ${horiz ? 1 : 1 + s})`;
        pill.style.width = `${r.w}px`; pill.style.height = `${r.h}px`;
        cur.current = r;
      });
    }
    const onResize = () => { const r = measure(); if (r) { stop.current(); cur.current = r; place(r); } };
    window.addEventListener("resize", onResize);
    // 158: konteyner kengligi o'zgarsa (yon panel yig'ilsa/yoyilsa) — pill ham ergashadi
    let ro = null, lastW = box.offsetWidth;
    if (typeof ResizeObserver !== "undefined") { ro = new ResizeObserver(() => { if (box.offsetWidth !== lastW) { lastW = box.offsetWidth; onResize(); } }); ro.observe(box); }
    return () => { window.removeEventListener("resize", onResize); ro?.disconnect(); };
  }, [key, enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => () => stop.current(), []);
}
