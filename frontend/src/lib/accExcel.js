// accExcel.js — Pul → Kirimlar → «Akkauntlar va PRN»: ma'lumot va rasmlarni yig'ib, Excel faylni yuklab beradi (faqat rahbar).
import { fetchChatAvatars, fetchCollect, fetchRipJobs, fetchTelegramChats } from "../storage.js";
import { avatarPng, pool, saveBlob, thumbPng } from "./xlsxImages.js";
import { accReport } from "./accRows.js";
import { PIC_H, PIC_W, buildAccBook, picFiles } from "./accBook.js";

export async function exportAccounts({ range, orders, transactions, leads, profiles, file }) {
  const [rip, got, chats] = await Promise.all([fetchRipJobs(), fetchCollect(), fetchTelegramChats().catch(() => [])]); // Telegram uzilgan bo'lsa ham hisobot chiqadi
  const names = Object.fromEntries(chats.map((c) => [String(c.chatId), { name: c.name, username: c.username }]));
  const rep = accReport({ jobs: rip.jobs || [], orders, transactions, leads, profiles, held: got.clients || [], open: got.open || [], range, names });
  if (!rep.accounts.length && !rep.noAcc.length && !rep.open.length) throw new Error("Bu oyda pul ham, PRN ham yo'q");
  const ids = rep.accounts.map((a) => a.chatId).filter(Boolean), urls = {}, files = picFiles(rep);
  for (let i = 0; i < ids.length; i += 200) Object.assign(urls, (await fetchChatAvatars(ids.slice(i, i + 200)).catch(() => null))?.avatars || {});
  const [thumbs, faces] = await Promise.all([pool(files, (j) => thumbPng(j.thumb, PIC_W - 8, PIC_H - 8, [PIC_W, PIC_H])), pool(rep.accounts, (a) => avatarPng(a.name, urls[a.chatId]))]);
  const tb = new Map(files.map((j, i) => [j.id, thumbs[i]])), fc = new Map(rep.accounts.map((a, i) => [a.key, faces[i]]));
  const ExcelJS = await (await import("exceljs")).default;
  const wb = buildAccBook(ExcelJS, rep, { thumb: (j) => tb.get(j.id), face: (a) => fc.get(a.key) });
  saveBlob(await wb.xlsx.writeBuffer(), file);
}
