// ripClients.js — RIP Arxiv → Excel → «Mijozlar va to'lovlari»: rasmlarni tayyorlab, faylni yuklab beradi.
import { fetchChatAvatars } from "../../storage.js";
import { avatarPng, pool, saveBook, thumbPng } from "./ripReport.js";
import { clientReport } from "./ripClientRows.js";
import { buildClientBook } from "./ripClientBook.js";

export async function exportClientReport(jobs, { orders = [], leads = [], profiles = [], file }) {
  const groups = clientReport(jobs, orders, leads, profiles);
  if (!groups.length) throw new Error("Bog'langan ish yo'q");
  const ids = groups.map((g) => g.chatId).filter(Boolean), urls = {};
  for (let i = 0; i < ids.length; i += 200) Object.assign(urls, (await fetchChatAvatars(ids.slice(i, i + 200)).catch(() => null))?.avatars || {});
  const rows = groups.flatMap((g) => g.files);
  const [thumbs, faces] = await Promise.all([pool(rows, (r) => thumbPng(r.thumb)), pool(groups, (g) => avatarPng(g.name, urls[g.chatId]))]);
  const tb = new Map(rows.map((r, i) => [r, thumbs[i]])), fc = new Map(groups.map((g, i) => [g, faces[i]]));
  const ExcelJS = await (await import("exceljs")).default;
  const wb = buildClientBook(ExcelJS, groups, { thumb: (r) => tb.get(r), face: (g) => fc.get(g) });
  saveBook(await wb.xlsx.writeBuffer(), file);
}
