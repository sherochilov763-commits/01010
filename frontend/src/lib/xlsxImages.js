// xlsxImages.js — Excel uchun rasmlar (RIP Arxiv va Buyurtmalar hisobotlari): kichik ish rasmi, dumaloq avatar
import { avatarColor } from "../components/Avatar.jsx";
const loadImg = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
// box — [eni, bo'yi]: rasm shu o'lchamli oq katak o'rtasiga chiziladi (katakni to'liq to'ldiradigan rasm uchun)
export async function thumbPng(src, maxW = 108, maxH = 84, box = null) {
  const i = src && (await loadImg(src));
  if (!i?.naturalWidth) return null;
  const k = Math.min(maxW / i.naturalWidth, maxH / i.naturalHeight), w = Math.max(4, Math.round(i.naturalWidth * k)), h = Math.max(4, Math.round(i.naturalHeight * k));
  const [W, H] = box || [w, h], c = canvas(W * 2, H * 2), x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, W * 2, H * 2); x.drawImage(i, W - w, H - h, w * 2, h * 2);
  return { base64: c.toDataURL("image/jpeg", 0.85), extension: "jpeg", w: W, h: H };
}
export async function avatarPng(name, src) {
  const i = src && (await loadImg(src)), c = canvas(96, 96), x = c.getContext("2d");
  x.beginPath(); x.arc(48, 48, 48, 0, Math.PI * 2); x.clip();
  if (i?.naturalWidth) { const s = Math.min(i.naturalWidth, i.naturalHeight); x.drawImage(i, (i.naturalWidth - s) / 2, (i.naturalHeight - s) / 2, s, s, 0, 0, 96, 96); }
  else {
    x.fillStyle = avatarColor(name); x.fillRect(0, 0, 96, 96);
    x.fillStyle = "#fff"; x.font = "700 46px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText((name || "?").trim().charAt(0).toUpperCase(), 48, 51);
  }
  return { base64: c.toDataURL("image/png"), extension: "png", w: 44, h: 44 };
}
export async function pool(list, fn, n = 8) {
  const out = new Array(list.length); let k = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (k < list.length) { const i = k++; out[i] = await fn(list[i]); } }));
  return out;
}
export function saveBlob(buf, file) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = file;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
// ExcelJS xatosi: bitta rasm ketma-ket ikki marta qo'yilsa, ikkinchisida BOSHQA rasm chiqadi (qo'shni qatorda birovning avatari).
// Shuning uchun har rasm ikki nusxada ro'yxatga olinadi va navbat bilan ishlatiladi — ketma-ket bir xil id bo'lmaydi.
export function imageUser(wb, img) {
  if (!img) return () => null;
  const add = () => wb.addImage({ base64: img.base64, extension: img.extension }), ids = [];
  let k = 0;
  return () => { const i = k++ % 2; if (ids[i] === undefined) ids[i] = add(); return { ...img, id: ids[i] }; };
}
