// ripFind.js — 219: PRN bog'lash oynasi — buyurtma kuni atrofi va o'lcham bilan qidiruv
export const dayGap = (d, od) => Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${od}T00:00:00Z`)) / 864e5);
export const inOrderDays = (d, od) => { const g = dayGap(d, od); return g >= -7 && g <= 14; };
// «600 400», «600x400», «400×600» — bir xil: ikkita son eni va bo'yi (tartibi muhim emas); qolgan so'zlar fayl nomidan yoki sanadan (26.12)
export function ripSearch(j, q) {
  const words = String(q).toLowerCase().replace(/(\d)\s*[x×*х]\s*(?=\d)/g, "$1 ").split(/\s+/).filter(Boolean);
  const nums = words.filter((w) => /^\d+$/.test(w)), name = String(j.name).toLowerCase(), date = `${String(j.at).slice(8, 10)}.${String(j.at).slice(5, 7)}`;
  const rest = words.filter((w) => !/^\d+$/.test(w)).every((w) => name.includes(w) || date === w);
  if (!rest) return false;
  const [w, h] = [String(j.w), String(j.h)];
  if (nums.length === 2 && ((nums[0] === w && nums[1] === h) || (nums[0] === h && nums[1] === w))) return true;
  return nums.length === 2 && !nums.every((n) => name.includes(n)) ? false : nums.every((n) => w === n || h === n || name.includes(n));
}
