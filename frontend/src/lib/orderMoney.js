// orderMoney.js — buyurtma puli nimadan iborat: print (m² × 1 m² narxi × kurs) + material + qolgani qo'shimcha pul (tasdiqlangan chizma, 02.01.2027)
// Material holati kassa boti bilan bir xil (backend/cash-ask.js materialOf): set — summasi ma'lum, none — bizniki emas, wait — kutilyapti
import { orderBrakSum, orderMaterialSum } from "./finance.js";
export function orderMoney(o, { area = 0, transactions = [] } = {}) {
  const sum = Number(o.agreementUzs) || 0, rate = Number(o.printRate) || 0, usd = Number(o.printUsd) || 0;
  const print = rate && usd && area ? Math.round(area * rate * usd) : 0, material = Math.round(orderMaterialSum(o, transactions)), brak = orderBrakSum(o, transactions);
  const mat = material > 0 ? "set" : o.matNone ? "none" : "wait", known = sum > 0 && print > 0; // known — ayirmani hisoblasa bo'ladi
  const rest = sum - print - material - brak;
  return { sum, rate, usd, area, print, material, brak, mat, known, done: known && mat !== "wait", rest };
}
