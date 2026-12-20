// RipZoom.jsx — rasm va kalendar o'lchami: − · · · · · + (5 qadam), Google Photos / Lightroom'dagidek.
// Nuqtani bosish, −/+ tugmalari, fokusda ← → (Home / End), sahifada «-» va «+» tugmalari, Ctrl + g'ildirak.
import { Minus, Plus } from "lucide-react";
import { THEME } from "../../theme.js";

export const ZOOM_STEPS = 5;
export const ZOOM_NAMES = ["Eng kichik", "Kichik", "O'rtacha", "Katta", "Eng katta"];

export function RipZoom({ value, onChange }) {
  const set = (v) => onChange(Math.max(0, Math.min(ZOOM_STEPS - 1, v)));
  const key = (e) => {
    const m = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
    if (m) { e.preventDefault(); set(value + m); } else if (e.key === "Home") { e.preventDefault(); set(0); } else if (e.key === "End") { e.preventDefault(); set(ZOOM_STEPS - 1); }
  };
  const side = (dis) => ({ width: 28, height: 28, border: 0, borderRadius: 7, background: "transparent", color: dis ? THEME.dim : THEME.text, display: "grid", placeItems: "center", cursor: dis ? "default" : "pointer", opacity: dis ? 0.45 : 1, padding: 0 });
  const pct = (value / (ZOOM_STEPS - 1)) * 100;
  return (
    <div data-testid="rip-zoom" title={`O'lcham: ${ZOOM_NAMES[value]} · Ctrl + g'ildirak yoki «−» «+»`} style={{ display: "inline-flex", alignItems: "center", gap: 2, height: 34, padding: "0 3px", borderRadius: 10, border: `1px solid ${THEME.border}`, background: THEME.card, flexShrink: 0, userSelect: "none" }}>
      <button type="button" aria-label="Kichraytirish" disabled={value === 0} onClick={() => set(value - 1)} style={side(value === 0)}><Minus size={14} strokeWidth={2.4} /></button>
      <div role="slider" tabIndex={0} aria-label="Rasm o'lchami" aria-valuemin={1} aria-valuemax={ZOOM_STEPS} aria-valuenow={value + 1} aria-valuetext={ZOOM_NAMES[value]} onKeyDown={key}
        style={{ position: "relative", width: 92, height: 28, display: "flex", alignItems: "center", outline: "none", borderRadius: 6 }}
        onFocus={(e) => { e.currentTarget.style.boxShadow = `0 0 0 2px ${THEME.violet}33`; }} onBlur={(e) => { e.currentTarget.style.boxShadow = "none"; }}>
        <span style={{ position: "absolute", left: 6, right: 6, top: 13, height: 2, borderRadius: 1, background: THEME.border }} />
        <span style={{ position: "absolute", left: 6, top: 13, height: 2, borderRadius: 1, width: `calc((100% - 12px) * ${pct / 100})`, background: THEME.violet, transition: "width .15s" }} />
        <div style={{ position: "relative", display: "flex", justifyContent: "space-between", width: "100%", padding: "0 2px" }}>
          {Array.from({ length: ZOOM_STEPS }, (_, i) => {
            const on = i === value, past = i < value;
            return (
              <button key={i} type="button" tabIndex={-1} aria-label={ZOOM_NAMES[i]} onClick={() => set(i)}
                style={{ width: 16, height: 20, border: 0, padding: 0, background: "transparent", display: "grid", placeItems: "center", cursor: "pointer" }}>
                <i style={{ display: "block", width: on ? 12 : 6, height: on ? 12 : 6, borderRadius: 999, background: on ? THEME.card : past ? THEME.violet : THEME.border2 || THEME.border, border: on ? `2.5px solid ${THEME.violet}` : "none", boxShadow: on ? "0 1px 3px rgba(16,16,20,.18)" : "none", boxSizing: "border-box", transition: "all .15s" }} />
              </button>
            );
          })}
        </div>
      </div>
      <button type="button" aria-label="Kattalashtirish" disabled={value === ZOOM_STEPS - 1} onClick={() => set(value + 1)} style={side(value === ZOOM_STEPS - 1)}><Plus size={14} strokeWidth={2.4} /></button>
    </div>
  );
}
