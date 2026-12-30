// paid.js — qarz qoidasi bitta joyda (31.12.2026): tasdiqlanmagan to'lov qarzdan AYRILMAYDI.
//   tasdiqlangan — fakti bor (karta xabari / sanalgan naqd / bank / rahbar) yoki Pul hisobi boshlanishidan oldingi (qoldiq ichida, belgisi yo'q);
//   kutilmoqda   — hisob boshlangandan keyin yozilgan, lekin Pul'da hali tasdiqlanmagan.
// Yangi to'lov yozish chegarasi (qarzdan ko'p bo'lmasin) — boshqa narsa: u yozilgan HAMMA to'lovni hisobga oladi (bitta pul ikki marta yozilmasin).
// Brauzer nusxasi: frontend/src/lib/finance.js (bir xil natija — tests/unit/paid.test.mjs)
const { pulStart } = require("./cash-calc");
const live = (o) => (o?.payments || []).filter((p) => p && !p.deletedAt);
const isWaiting = (p, start) => !!p && !p.deletedAt && !p.fact && !!start && String(p.date || "") >= start;
const sum = (l) => l.reduce((a, p) => a + (Number(p.amount) || 0), 0);
const paidOf = (o, start) => sum(live(o).filter((p) => !isWaiting(p, start)));
const waitOf = (o, start) => sum(live(o).filter((p) => isWaiting(p, start)));
const debtOf = (o, start) => Math.max(0, (Number(o?.agreementUzs) || 0) - paidOf(o, start));
const startFrom = (getStmt) => { try { return pulStart(JSON.parse(getStmt.get("uvix:transfers")?.value || "[]")); } catch { return ""; } };
module.exports = { isWaiting, paidOf, waitOf, debtOf, startFrom, pulStart };
