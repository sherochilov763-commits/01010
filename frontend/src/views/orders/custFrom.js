// custFrom.js — «Mijoz bo'yicha» faqat 2027-yil yanvardan ko'rsatadi (02.01.2027). Hech narsa o'chmaydi: oldingi buyurtmalar Kalendar va Ro'yxatda.
// Puli dekabrda tushib, fayli yanvarda chiqqan ish ham ko'rinadi — fayl chiqqan kuni bilan (mijoz avval to'laydi, RIP'i keyin keladi).
export const CUST_FROM = "2027-01-01";
// Avtotestlar 2026-oktabrda ishlaydi — ular boshlanish sanasini «uvix_cust_from» bilan suradi
export const readCustFrom = () => { try { const v = localStorage.getItem("uvix_cust_from") || ""; return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : CUST_FROM; } catch { return CUST_FROM; } };
const day = (v) => String(v || "").slice(0, 10);

// Buyurtma bu ko'rinishda qaysi kunga tushadi; "" — ko'rinmaydi
export function custDay(o, rips, from = CUST_FROM) {
  const d = day(o?.date);
  if (d >= from) return d;
  return (rips || []).filter((j) => !j.brak && !j.namuna && j.qayta !== true).map((j) => day(j.at)).filter((x) => x >= from).sort()[0] || "";
}
// Yig'ilganlar: eski fayl chiqmaydi; eski pul — faqat mijozning yanvardagi fayli yonida
export function collectedFrom(clients, from = CUST_FROM) {
  return (clients || []).map((c) => {
    const files = c.files.filter((f) => day(f.at) >= from);
    return { ...c, files, pays: files.length ? c.pays : c.pays.filter((p) => day(p.date) >= from) };
  }).filter((c) => c.files.length || c.pays.length);
}
