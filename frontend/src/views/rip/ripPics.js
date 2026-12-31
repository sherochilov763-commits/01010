// ripPics.js — Mijozlar Excel'idagi rasmlar (brauzersiz ham ishlaydi). Rasm to'liq bitta katak ichida turadi va unga bog'lanadi
// (twoCell — «katak bilan siljisin va o'lchami o'zgarsin»): filtr qatorni yashirsa, rasm ham yashirinadi, boshqa qatorga o'tmaydi.
const PX = 9525;
export function picBook(wb, ws) {
  let prev = null; // exceljs xatosi: ketma-ket BIR XIL rasm qo'yilsa, boshqa rasmga ulanib qoladi
  const add = (i) => wb.addImage({ base64: i.base64, extension: i.extension });
  return {
    // twice — bir necha qatorda takrorlanadigan rasm (avatar): ikki nusxada, navbat bilan qo'yiladi
    reg: (i, twice = false) => (i ? { ...i, id: add(i), alt: twice ? add(i) : null } : null),
    // col — ustun raqami (1 dan), r — qator, x — chapdan, rowPx — qator bo'yi, size — kvadrat o'lcham (bo'lmasa rasmniki)
    put(img, col, r, x, rowPx, size) {
      if (!img) return;
      const w = size || img.w, h = size || img.h, y = (rowPx - h) / 2;
      const pt = (dx, dy) => ({ nativeCol: col - 1, nativeColOff: Math.round(dx * PX), nativeRow: r - 1, nativeRowOff: Math.round(dy * PX) });
      prev = prev === img.id && img.alt != null ? img.alt : img.id;
      ws.addImage(prev, { tl: pt(x, y), br: pt(x + w, y + h), editAs: "twoCell" });
    },
  };
}
