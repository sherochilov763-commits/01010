// ripReportRows.js — RIP Excel qatorlari (sof funksiya — unit test bilan)
const lineText = (l) => (l === "UVONYX" ? "UVONYX" : l === "UVIXPRINT" ? "UVIX" : "");
// Excel sanasi: ExcelJS UTC yozadi — mahalliy soat o'zgarmasin
const excelDate = (at) => new Date(`${String(at).slice(0, 16)}:00Z`);

export function reportRows(jobs, orders, chatOf = () => null) {
  const byId = new Map((orders || []).filter((o) => o && !o.deletedAt).map((o) => [String(o.id), o]));
  const groups = new Map();
  for (const j of [...jobs].sort((a, b) => String(a.at).localeCompare(String(b.at)) || a.id - b.id)) {
    const k = j.link?.kind === "order" ? `o${j.link.orderId}` : `j${j.id}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(j);
  }
  return [...groups.values()].flatMap((list) => list.map((j, i) => {
    const isOrder = j.link?.kind === "order";
    const o = isOrder ? byId.get(String(j.link.orderId)) : null;
    const total = Number(o?.agreementUzs) || 0;
    const sum = i === 0 && total > 0 ? total : null;
    const marks = [j.brak && "Brak", j.namuna && "Namuna", j.qayta === true && "Qayta RIP"].filter(Boolean).join(", ");
    return {
      name: j.name, thumb: j.thumb, at: excelDate(j.at), w: j.w, h: j.h, m2: Number(j.m2) || 0, dpi: j.dpi || "", line: lineText(j.line), note: [marks, j.note].filter(Boolean).join(" · "),
      client: j.link?.client || "", ref: isOrder ? j.link.orderNumber || "" : j.link ? "Telegram chat" : "",
      chatId: j.link?.kind === "chat" ? String(j.link.chatId) : isOrder ? chatOf(j.link.client) : null,
      sum, sumText: sum != null ? "" : i > 0 && total > 0 ? "shu buyurtma" : "—",
    };
  }));
}
