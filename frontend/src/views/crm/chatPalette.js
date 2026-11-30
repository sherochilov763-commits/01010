// chatPalette.js — Chatlar bo'limi ranglari (Telegram tuzilishi saqlanadi).
// Yorug'/Kulrang → LIGHT, Grafit/Shisha → DARK; yangi mavzularda (Qog'oz, Tun ko'k, OLED...) joriy mavzu ranglaridan hisoblanadi.
// Obyekt joyida yangilanadi, shuning uchun barcha komponentlar keyingi chizishda yangi qiymatni ko'radi.
import { mixColors, withAlpha } from "../../theme.js";

// 152-eskiz: «Telegram tun» — Telegram tungi rejimi ranglari (qop-qora emas, ko'zga yumshoq)
const DARK = {
  bg: "#0E1621", panel: "#17212B", hover: "#202B36", border: "#101921", text: "#F5F5F5", muted: "#7F91A4", soft: "#B7C3CF",
  blue: "#5288C1", blueHover: "#6096CC", link: "#71BAFA", selected: "#2B5278", outBubble: "#2B5278", inBubble: "#182533",
  red: "#F26464", redText: "#FCA5A5", green: "#4FAE4E", greenSolid: "#15803D", dayBg: "rgba(30,44,58,0.9)", overlay: "rgba(255,255,255,0.06)", overlay2: "rgba(255,255,255,0.12)",
  outMuted: "rgba(255,255,255,0.6)", shadow: "0 16px 40px rgba(0,0,0,0.45)", tg: "#5EB8F0", tgSolid: "#176FA3",
  noteBg: "rgba(224,162,58,0.12)", noteBorder: "rgba(224,162,58,0.45)", noteText: "#F3D9A8", noteHead: "#E0A23A",
  keepBg: "rgba(245,158,11,0.14)", keepText: "#FCD58A",
};
const LIGHT = {
  bg: "#F1F1F3", panel: "#FFFFFF", hover: "#F4F4F5", border: "#E7E7EA", text: "#18181B", muted: "#62626B", soft: "#3F3F46",
  blue: "#1F5FD6", blueHover: "#1A52B8", link: "#1F5FD6", selected: "#EAF1FC", outBubble: "#DCE8FB", inBubble: "#FFFFFF",
  red: "#DC2626", redText: "#991B1B", green: "#15803D", greenSolid: "#15803D", dayBg: "rgba(255,255,255,0.92)", overlay: "rgba(24,24,27,0.05)", overlay2: "rgba(24,24,27,0.09)",
  outMuted: "rgba(24,24,27,0.6)", shadow: "0 12px 32px rgba(16,16,20,0.14)", tg: "#176FA3", tgSolid: "#176FA3",
  noteBg: "#FFF7E6", noteBorder: "#E8C27A", noteText: "#7A4B00", noteHead: "#9A6200",
  keepBg: "#FEF3C7", keepText: "#92400E",
};
export const C = { ...DARK };

// Mavzu ranglaridan chat palitrasi (Qog'oz, CMYK, Yuqori kontrast, Tun ko'k, Iliq tun, OLED qora)
function derived(T) {
  const base = T.isDark ? DARK : LIGHT;
  return {
    ...base,
    bg: T.surface, panel: T.card, hover: T.hover, border: T.border, text: T.text, muted: T.muted, soft: T.mutedDark,
    blue: T.primarySolid, blueHover: mixColors(T.primarySolid, "#000000", 0.12), link: T.violet,
    selected: T.navActiveBg, outBubble: mixColors(T.violet, T.card, T.isDark ? 0.72 : 0.86), inBubble: T.isDark ? T.hover : T.card,
    red: T.rose, redText: T.roseText, green: T.green,
    dayBg: withAlpha(T.card, 0.92), shadow: T.shadowLg,
  };
}
export function applyChatPalette(T) {
  // eski chaqiruv: applyChatPalette(isDark)
  if (typeof T === "boolean" || !T) { Object.assign(C, T ? DARK : LIGHT); return; }
  if (T.mode === "light" || T.mode === "soft") Object.assign(C, LIGHT);
  else if (T.mode === "dark" || T.mode === "glass" || T.mode === "tgnight") Object.assign(C, DARK);
  else Object.assign(C, derived(T));
}
