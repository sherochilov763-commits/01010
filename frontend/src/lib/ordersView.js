// ordersView.js — 142-eskiz: Buyurtmalar bo'limining ko'rinishi, har xodimning o'zi uchun (server: /api/me/orders-view).
// «Oddiy» (standart) — sana, mijoz, ish, summa, qarz. «Batafsil» — hammasi. Har qism alohida yoqiladi:
//   stages — ish bosqichlari (holat ustuni, bosqich filtrlari, metro chiziq)
//   cost   — xarajat va foyda (buyurtmaga bog'langan rasxodlar), material/maydon ustuni
//   debt   — to'langan / qarz ustunlari
//   people — mas'ul (menejer)
//   line   — UVIX / ONYX belgisi
import { useEffect, useState } from "react";
import { fetchOrdersView, putOrdersView } from "../storage.js";

export const OV_FLAGS = ["stages", "cost", "debt", "people", "line"];
export const OV_SIMPLE = { stages: false, cost: false, debt: true, people: false, line: false };
export const OV_DETAILED = { stages: true, cost: true, debt: true, people: true, line: true };
export const ovModeOf = (p) => (OV_FLAGS.every((k) => !!p[k] === OV_SIMPLE[k]) ? "simple" : OV_FLAGS.every((k) => !!p[k]) ? "detailed" : "custom");

let cache = null;
let loading = null;
const subs = new Set();
const LS = "uvix:ordview";
function readLocal() { try { const v = JSON.parse(localStorage.getItem(LS) || "null"); return v && typeof v === "object" ? v : null; } catch { return null; } }
function clean(p) { const o = {}; OV_FLAGS.forEach((k) => { o[k] = !!p?.[k]; }); return o; }
function publish(p) { cache = clean(p); try { localStorage.setItem(LS, JSON.stringify(cache)); } catch { /* brauzer xotirasi yopiq */ } subs.forEach((fn) => fn(cache)); }

function load() {
  if (loading) return loading;
  loading = fetchOrdersView()
    .then((d) => { if (d) publish(d.prefs || OV_SIMPLE); })
    .catch(() => {})
    .finally(() => { loading = null; });
  return loading;
}

export function useOrdersView() {
  const [p, setP] = useState(() => cache || clean(readLocal() || OV_SIMPLE));
  useEffect(() => {
    subs.add(setP);
    if (!cache) load();
    return () => { subs.delete(setP); };
  }, []);
  return p;
}

export async function saveOrdersView(next) {
  const p = clean(next);
  publish(p); // darhol ko'rinadi; server javobi kelgach tasdiqlanadi
  const d = await putOrdersView(p);
  publish(d?.prefs || p);
  return d?.prefs || p;
}

// Buyurtmaga bog'langan rasxodlar (har qanday kategoriya): turlar bo'yicha va jami. Foyda = summa − xarajat.
// Eski buyurtmalarda bog'langan Material rasxodi bo'lmasa — buyurtmadagi «Material summasi» olinadi.
export function orderCosts(order, transactions) {
  const by = {};
  for (const t of transactions || []) {
    if (!t || t.deletedAt || t.relatedOrderId !== order.id || t.type === "kirim") continue;
    const k = t.category || "Boshqa";
    by[k] = (by[k] || 0) + (t._fullAmount ?? t.amount ?? 0);
  }
  if (!by.Material && Number(order.materialSum) > 0) by.Material = Number(order.materialSum);
  const total = Object.values(by).reduce((s, v) => s + v, 0);
  return { by, total, profit: (order.agreementUzs || 0) - total };
}
