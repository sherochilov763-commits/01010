// Kassa mini-ilovasining rasmlari: belgilar, rasxod turlari, akkaunt rasmi (bo'lmasa — ism harflari)
import { useState } from "react";

const S = ({ children, w = 2.1 }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
export const I = {
  back: <S><path d="M15 5l-7 7 7 7" /></S>, next: <S w={2.4}><path d="M9 5l7 7-7 7" /></S>, del: <S><path d="M9 5h11v14H9l-6-7zM12.5 9.5l5 5M17.5 9.5l-5 5" /></S>, ok: <S w={3.4}><path d="M5 12.5l4.5 4.5L19 7" /></S>,
  in: <S w={2.6}><path d="M12 4v13M6 11.5l6 6 6-6" /></S>, out: <S w={2.6}><path d="M12 20V7M6 12.5l6-6 6 6" /></S>,
  home: <S><path d="M3.5 7.5h15a2 2 0 012 2v8a2 2 0 01-2 2h-13a2 2 0 01-2-2zM3.5 7.500l11-4v4M16.500 13.500h.01" /></S>, list: <S><path d="M12 8v4.500l3 1.800" /><circle cx="12" cy="12" r="8.500" /></S>, cal: <S><rect x="4" y="5.500" width="16" height="14.500" rx="3" /><path d="M4 10.500h16M8.500 3.500v4M15.500 3.500v4" /></S>,
};
const Y = {
  Material: ["#f0b25a", <><path d="M10 30l14 7 14-7-14-7z" fill="#fff" /><path d="M10 24l14 7 14-7-14-7z" fill="#ffe6bf" /><path d="M10 18l14 7 14-7-14-7z" fill="#8c5410" /></>],
  Xodimga: ["#4a90dd", <><circle cx="24" cy="18" r="7" fill="#fff" /><path d="M10 40c0-18 28-18 28 0z" fill="#d6e8fb" /></>],
  Taksi: ["#f4c534", <><path d="M9 26l5-10h20l5 10v9H9z" fill="#1d252c" /><path d="M16 19h7v6h-10zM25 19h7l3 6H25z" fill="#fff" /><circle cx="16" cy="35" r="4.5" fill="#fff" /><circle cx="32" cy="35" r="4.5" fill="#fff" /></>],
  Benzin: ["#dd6652", <><path d="M12 12h16v26H12z" fill="#fff" /><path d="M15 15h10v7H15z" fill="#8f2c1c" /><path d="M28 24c8 0 2 10 7 10s3-8 3-14l-5-5" stroke="#fff" strokeWidth="3" fill="none" /></>],
  "Bo'yoq": ["#8f6ad8", <><path d="M24 9c8 10 12 15 12 21a12 12 0 01-24 0c0-6 4-11 12-21z" fill="#fff" /><path d="M18 30a6 6 0 006 6" stroke="#8f6ad8" strokeWidth="3" fill="none" strokeLinecap="round" /></>],
  Ovqat: ["#5cb46e", <><path d="M9 24h30a15 13 0 01-30 0z" fill="#fff" /><path d="M18 19c-3-4 3-5 0-9M27 19c-3-4 3-5 0-9" stroke="#e1f5e4" strokeWidth="3" fill="none" strokeLinecap="round" /></>],
  Ijara: ["#3f9fae", <><path d="M8 25L24 11l16 14z" fill="#0d4853" /><path d="M13 24h22v14H13z" fill="#fff" /><path d="M21 29h6v9h-6z" fill="#3f9fae" /></>],
  Boshqa: ["#8294a5", <><circle cx="14" cy="24" r="4" fill="#fff" /><circle cx="24" cy="24" r="4" fill="#fff" /><circle cx="34" cy="24" r="4" fill="#fff" /></>],
};
const initials = (n) => String(n || "?").replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).slice(0, 2).map((w) => [...w][0] || "").join("").toUpperCase() || "?";
const HUES = [214, 158, 24, 262, 338, 190, 96, 8];
export function Av({ name, src, pic }) {
  const [bad, setBad] = useState(null);
  if (pic && Y[pic]) return <svg className="av ic" viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" fill={Y[pic][0]} />{Y[pic][1]}</svg>;
  if (pic === "?") return <svg className="av" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="#e5a02c" /><path d="M24 25c0-11 17-11 17 0 0 7-8.500 7-8.500 14M32.500 47v.5" stroke="#3b2602" strokeWidth="5.5" fill="none" strokeLinecap="round" /></svg>;
  if (src && bad !== src) return <img className="av" src={src} alt="" loading="lazy" onError={() => setBad(src)} />;
  return <span className="av" aria-hidden="true" style={{ background: `hsl(${HUES[[...String(name)].reduce((a, c) => (a * 31 + c.codePointAt(0)) >>> 0, 7) % HUES.length]} 42% 40%)` }}>{initials(name)}</span>;
}
