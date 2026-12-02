// LiquidGlass.jsx — 156-eskiz: glisse (Apple Liquid Glass, MIT) — faqat shisha (fasl) rejimida.
// Kutubxona alohida bo'lakda: oddiy mavzudagi xodim uni umuman yuklamaydi.
//  • GlassLayer — element orqasiga qo'yiladigan haqiqiy «suyuq shisha» qatlami (yon panel, kartochka, pastki menyu)
//  • LgSegmented — glisse SegmentedControl (linza bo'lib suriluvchi tanlagich); yuklanguncha oddiy tugmalar
import { lazy, Suspense } from "react";
import { THEME } from "../theme.js";

const Parts = lazy(() => import("./glisseParts.jsx"));

export const lgOn = () => THEME.mode === "glass";

export function GlassLayer() {
  if (!lgOn()) return null;
  return (
    <Suspense fallback={null}>
      <Parts kind="layer" />
    </Suspense>
  );
}

// items: [{ value, label }]; fallback — glisse yuklanguncha ko'rinadigan oddiy tugmalar
export function LgSegmented({ items, value, onValueChange, label, size, fallback, testId, full }) {
  return (
    <Suspense fallback={fallback || null}>
      <Parts kind="segmented" items={items} value={value} onValueChange={onValueChange} label={label} size={size} testId={testId} full={full} />
    </Suspense>
  );
}
