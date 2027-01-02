// orderMoney.js — buyurtma puli nimadan iborat: print (m² × 1 m² narxi × kurs) + material + qolgani qo'shimcha pul (tasdiqlangan chizma, 02.01.2027)
// Material holati kassa boti bilan bir xil (backend/order-material.js materialOf): set — summasi ma'lum, none — bizniki emas, wait — kutilyapti
import { orderBrakSum, orderMaterialSum } from "./finance.js";
// Kvadrat: area — bog'langan PRN'lardan (aniq). Bo'lmasa qo'lda yozilgan taxmin (o.areaEst), u ham bo'lmasa smetadagi o.area — ikkalasi ham «taxminan» (approx)
export function orderMoney(o, { area: prn = 0, transactions = [] } = {}) {
  const sum = Number(o.agreementUzs) || 0, rate = Number(o.printRate) || 0, usd = Number(o.printUsd) || 0, est = Number(o.areaEst) || 0;
  const real = prn > 0, area = real ? prn : est || Number(o.area) || 0, approx = !real && area > 0, diff = real && est ? Math.round((prn - est) * 100) / 100 : null;
  const print = rate && usd && area ? Math.round(area * rate * usd) : 0, material = Math.round(orderMaterialSum(o, transactions)), brak = orderBrakSum(o, transactions);
  const mat = material > 0 ? "set" : o.matNone ? "none" : "wait", known = sum > 0 && print > 0; // known — ayirmani hisoblasa bo'ladi
  const linked = (transactions || []).some((t) => t && !t.deletedAt && t.category === "Material" && t.relatedOrderId === o.id); // xarid bog'langan: summa rasxoddan
  const rest = sum - print - material - brak;
  return { sum, rate, usd, area, est, real, approx, diff, print, material, brak, mat, has: !!o.matHas, linked, known, done: known && mat !== "wait" && !approx, rest };
}
