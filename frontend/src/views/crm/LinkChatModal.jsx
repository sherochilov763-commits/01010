// LinkChatModal.jsx — 184: mijoz ↔ Telegram chat bog'lash oynasi.
//  mode="chat": ochiq chat uchun — chatga bog'lanmagan mijozlar ro'yxati (ismi mosi tepada)
//  mode="customer": mijoz kartasidan — bog'lanmagan chatlar (ismi mos, keyin so'nggi yozishganlar)
// Pulga tegmaydi: faqat lid.telegramChatId yoziladi (server: /api/chat-link).
import { useEffect, useMemo, useState } from "react";
import { Link2, Search } from "lucide-react";
import { Button, Modal } from "../../components/ui.jsx";
import Avatar from "../../components/Avatar.jsx";
import { buildCustomers } from "../../lib/customers.js";
import { orderDebt } from "../../lib/finance.js";
import { fmt } from "../../lib/format.js";
import { fetchTelegramChats, linkChatToCustomer } from "../../storage.js";
import { THEME } from "../../theme.js";

const norm = (s) => String(s || "").toLowerCase().replace(/[‘’ʻʼ`´']/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
export function nameScore(a, b) {
  const x = norm(a), y = norm(b);
  if (!x || !y) return 0;
  if (x === y) return 3;
  const xs = x.split(" "), ys = y.split(" ");
  if (xs.some((w) => w.length >= 3 && ys.includes(w))) return 2;
  if (xs.some((w) => w.length >= 3 && ys.some((v) => v.startsWith(w) || w.startsWith(v)))) return 1;
  return 0;
}
const hm = (d) => { try { const x = new Date(d); return Date.now() - x < 86400000 ? x.toLocaleTimeString("uz", { hour: "2-digit", minute: "2-digit" }) : x.toLocaleDateString("uz", { day: "numeric", month: "short" }); } catch { return ""; } };

export function LinkChatModal({ mode, chat, customer, orders, leads, profiles, onLinked, onClose }) {
  const [q, setQ] = useState("");
  const [pick, setPick] = useState(null);
  const [chats, setChats] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { if (mode === "customer") fetchTelegramChats().then(setChats).catch(() => setChats([])); }, [mode]);
  const taken = useMemo(() => new Set((leads || []).filter((l) => l && !l.deletedAt && l.telegramChatId).map((l) => String(l.telegramChatId))), [leads]);

  const list = useMemo(() => {
    const s = norm(q);
    if (mode === "chat") {
      const all = buildCustomers(orders || [], leads || [], profiles || []);
      const inCust = new Set(all.flatMap((c) => c.leads.map((l) => l.id)));
      // CRM voronkasidagi (hali buyurtmasiz) lidlar ham
      const loose = (leads || []).filter((l) => l && !l.deletedAt && !l.telegramChatId && !inCust.has(l.id)).map((l) => ({ id: `l:${l.id}`, name: l.customer || "Mijoz", phone: l.phone || "", orders: [], leads: [l] }));
      const cs = [...all.filter((c) => !c.chatLead), ...loose];
      const rows = cs.map((c) => ({ id: c.id, c, score: nameScore(chat?.name, c.name), last: c.orders[0]?.date || c.leads[0]?.createdAt || "" }))
        .filter((r) => !s || norm(`${r.c.name} ${r.c.phone} ${r.c.orders.map((o) => o.orderNumber).join(" ")}`).includes(s));
      return rows.sort((a, b) => b.score - a.score || String(b.last).localeCompare(String(a.last))).slice(0, 30);
    }
    const rows = (chats || []).filter((x) => !taken.has(String(x.chatId)) && x.channel !== "instagram")
      .map((x) => ({ id: String(x.chatId), x, score: nameScore(customer?.name, x.name) }))
      .filter((r) => !s || norm(`${r.x.name} ${r.x.username || ""} ${r.x.phone || ""}`).includes(s));
    return rows.sort((a, b) => b.score - a.score || String(b.x.lastDate || "").localeCompare(String(a.x.lastDate || ""))).slice(0, 30);
  }, [mode, q, orders, leads, profiles, chats, chat?.name, customer?.name, taken]);
  useEffect(() => { if (!pick && list[0] && list[0].score > 0) setPick(list[0].id); }, [list]); // eslint-disable-line react-hooks/exhaustive-deps

  async function go() {
    const r = list.find((x) => x.id === pick);
    if (!r) return;
    setBusy(true); setErr("");
    try {
      let lead;
      if (mode === "chat") {
        const c = r.c, l = c.leads.find((x) => !x.deletedAt);
        lead = await linkChatToCustomer(l ? { chatId: chat.chatId, leadId: l.id } : { chatId: chat.chatId, customer: c.name, orderId: c.orders[0]?.id, phone: c.phone || "" });
      } else {
        const l = customer.leads.find((x) => !x.deletedAt);
        lead = await linkChatToCustomer(l ? { chatId: r.id, leadId: l.id } : { chatId: r.id, customer: customer.name, orderId: customer.orders[0]?.id, phone: customer.phone || "" });
      }
      onLinked?.(lead);
      onClose();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  return (
    <Modal title={mode === "chat" ? `«${chat?.name || "Chat"}» — qaysi mijozga bog'laymiz?` : `${customer?.name} — qaysi Telegram chati?`} onClose={onClose} width={560}>
      <div data-testid="link-chat-modal" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ position: "relative" }}>
          <Search size={15} style={{ position: "absolute", left: 11, top: 11, color: THEME.muted }} />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={mode === "chat" ? "Ism, telefon yoki buyurtma raqami" : "Ism, @username yoki telefon"} data-testid="link-q"
            style={{ width: "100%", boxSizing: "border-box", padding: "9px 12px 9px 32px", borderRadius: 10, border: `1px solid ${THEME.border}`, background: THEME.surface, color: THEME.text, fontSize: 14, fontFamily: "inherit" }} />
        </div>
        <div style={{ fontSize: 12, color: THEME.muted }}>{mode === "chat" ? "Telegram chatiga hali bog'lanmagan mijozlar · ismi mosi tepada" : "Hali hech kimga bog'lanmagan chatlar · ismi mosi, keyin so'nggi yozganlar"}</div>
        <div style={{ maxHeight: 360, overflowY: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
          {mode === "customer" && chats === null && <div style={{ color: THEME.muted, fontSize: 13, padding: 8 }}>Yuklanmoqda…</div>}
          {list.length === 0 && (mode === "chat" || chats) && <div style={{ color: THEME.muted, fontSize: 13, padding: 8 }}>Topilmadi</div>}
          {list.map((r) => {
            const on = pick === r.id;
            const title = mode === "chat" ? r.c.name : r.x.name || `Chat ${r.id}`;
            const sub = mode === "chat"
              ? [r.c.orders[0] ? `${r.c.orders[0].orderNumber}${orderDebt(r.c.orders[0]) > 0 ? ` · qarz ${fmt(orderDebt(r.c.orders[0]))}` : " · to'langan"}` : "buyurtmasi yo'q", r.c.leads.some((l) => l.source === "Kassa boti") ? "Kassa botida ochilgan" : "", r.c.phone].filter(Boolean).join(" · ")
              : [r.x.username ? `@${r.x.username}` : "", r.x.lastDate ? hm(r.x.lastDate) : "", r.x.lastText ? String(r.x.lastText).slice(0, 40) : ""].filter(Boolean).join(" · ");
            return (
              <button key={r.id} type="button" data-link-opt={r.id} aria-pressed={on} onClick={() => setPick(r.id)} onDoubleClick={go}
                style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", borderRadius: 10, border: 0, background: on ? THEME.blueBg : "transparent", color: THEME.text, cursor: "pointer", textAlign: "left", fontFamily: "inherit" }}>
                <Avatar chatId={mode === "chat" ? null : r.id} name={title} size={34} fontSize={13} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ display: "block", fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</b>
                  <span style={{ display: "block", fontSize: 12, color: THEME.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sub}</span>
                </span>
                {r.score >= 2 && <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: THEME.amberBg, color: THEME.amber, whiteSpace: "nowrap" }}>ismi mos</span>}
              </button>
            );
          })}
        </div>
        {err && <div style={{ color: THEME.rose, fontSize: 13 }}>{err}</div>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Button variant="ghost" onClick={onClose}>Bekor</Button>
          <Button onClick={go} disabled={!pick || busy} data-testid="link-go"><Link2 size={14} style={{ verticalAlign: -2 }} /> Bog'lash</Button>
        </div>
      </div>
    </Modal>
  );
}
