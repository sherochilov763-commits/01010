// ripClients.js — RIP Arxiv → Excel → «Mijozlar va to'lovlari»: rasmlarni tayyorlab, faylni yuklab beradi.
import { fetchChatAvatars, fetchCollect, fetchTelegramChats } from "../../storage.js";
import { avatarPng, pool, saveBlob, thumbPng } from "../../lib/xlsxImages.js";
import { clientReport, looseReport } from "./ripClientRows.js";
import { buildClientBook } from "./ripClientBook.js";

export async function exportClientReport(jobs, { orders = [], leads = [], profiles = [], admin = false, range = null, skipped = 0, file }) {
  // Mijozga bog'langan, lekin buyurtmasi hali yo'q pul (Pul → «Faqat mijozga») — server uni faqat rahbarga beradi
  const [got, chats] = await Promise.all([admin ? fetchCollect() : null, fetchTelegramChats().catch(() => [])]);
  const names = Object.fromEntries(chats.map((c) => [String(c.chatId), { name: c.name, username: c.username }]));
  const groups = clientReport(jobs, orders, leads, profiles, got?.clients || [], { range, names });
  const loose = looseReport(jobs, got && (got.open || []), range, skipped);
  if (!groups.length && !loose.files.length && !loose.pays?.length) throw new Error("Bu davrda ish ham, to'lov ham yo'q");
  const ids = groups.map((g) => g.chatId).filter(Boolean), urls = {};
  for (let i = 0; i < ids.length; i += 200) Object.assign(urls, (await fetchChatAvatars(ids.slice(i, i + 200)).catch(() => null))?.avatars || {});
  const rows = [...groups.flatMap((g) => g.files), ...loose.files];
  const [thumbs, faces] = await Promise.all([pool(rows, (r) => thumbPng(r.thumb)), pool(groups, (g) => avatarPng(g.name, urls[g.chatId]))]);
  const tb = new Map(rows.map((r, i) => [r, thumbs[i]])), fc = new Map(groups.map((g, i) => [g, faces[i]]));
  const ExcelJS = await (await import("exceljs")).default;
  const wb = buildClientBook(ExcelJS, groups, { thumb: (r) => tb.get(r), face: (g) => fc.get(g), heldKnown: admin, loose, range });
  saveBlob(await wb.xlsx.writeBuffer(), file);
}
