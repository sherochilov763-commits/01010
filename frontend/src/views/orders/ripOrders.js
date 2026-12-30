// ripOrders.js — 218: buyurtmaga bog'langan RIP ishlari (rasm, o'lcham, m²) — server: /api/rip/by-order
import { useCallback, useEffect, useState } from "react";
import { fetchRipByOrder } from "../../storage.js";

export function useRipByOrder() {
  const [map, setMap] = useState({});
  const [chala, setChala] = useState({}); // hamma fayli hali chop etilmagan buyurtmalar
  const load = useCallback(() => fetchRipByOrder().then((d) => { setMap(d.orders || {}); setChala(d.chala || {}); }).catch(() => {}), []);
  useEffect(() => {
    load();
    const on = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, [load]);
  return [map, load, chala];
}
// Qilingan ish m²: Qayta RIP (chop etilmagan), brak va namuna kirmaydi — RIP Arxivdagi qoida bilan bir xil
export const ripArea = (jobs) => Math.round((jobs || []).reduce((a, j) => a + (j.qayta || j.brak || j.namuna ? 0 : Number(j.m2) || 0), 0) * 100) / 100;
export const ripCover = (jobs) => (jobs || []).find((j) => j.thumb && !j.brak && !j.namuna) || (jobs || []).find((j) => j.thumb) || null;
export const m2Text = (n) => `${String(Math.round((Number(n) || 0) * 100) / 100).replace(".", ",")} m²`;

// Hozir ish kimda: bosqichga qarab dizayner yoki pechatchi; tayinlanmagan bo'lsa — menejer
export function whoOf(o, stage, empById) {
  const n = (t) => (t?.assigneeId && empById?.get(t.assigneeId)?.name) || "";
  const d = n(o.design), p = n(o.print);
  const w = stage === "new" || stage === "design" ? d || p : p || d;
  return w ? { name: w, role: w === p && w !== d ? "Pechatchi" : "Dizayner" } : o.manager ? { name: o.manager, role: "Menejer" } : null;
}
