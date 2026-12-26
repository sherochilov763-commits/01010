// transfers.js — ichki o'tkazmalar (uvix:transfers) uchun umumiy hook: Kassalar va Dashboard bir xil ro'yxatni ko'radi.
import { useEffect, useState } from "react";
import { rememberServer, storageGet, storageRefresh, storageSet, subscribeRemote } from "./kv.js";

const KEY = "uvix:transfers";
const EVT = "uvix:transfers-changed";
let cache = null;

export async function loadTransfers() {
  const v = await storageGet(KEY, true, []);
  cache = Array.isArray(v) ? v : [];
  return cache;
}
export async function saveTransfers(next) {
  cache = next;
  window.dispatchEvent(new Event(EVT));
  await storageSet(KEY, true, next);
}
// Server yozgan ro'yxat (masalan naqd sanash) — keshni yangilaymiz, qayta saqlamaymiz
export function setTransfersLocal(next) {
  if (Array.isArray(next)) { cache = next; rememberServer(KEY, next); }
  window.dispatchEvent(new Event(EVT));
}
// Saqlashda server boshqalar (bot, ikkinchi kompyuter) yozganini ham qaytaradi — ekran shu holatga o'tadi
subscribeRemote((key, value) => { if (key === KEY && Array.isArray(value)) { cache = value; window.dispatchEvent(new Event(EVT)); } });
// Vaqti-vaqti bilan (App): ochiq sahifa ham bot yozganini ko'rib tursin
export async function refreshTransfers() {
  if (!cache) return;
  const v = await storageRefresh(KEY);
  if (Array.isArray(v)) { cache = v; window.dispatchEvent(new Event(EVT)); }
}
export function useTransfers() {
  const [list, setList] = useState(cache);
  useEffect(() => {
    let alive = true;
    loadTransfers().then((v) => alive && setList(v)).catch(() => alive && setList([]));
    const on = () => setList(cache);
    window.addEventListener(EVT, on);
    return () => { alive = false; window.removeEventListener(EVT, on); };
  }, []);
  return list;
}
