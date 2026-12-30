// RowActions.jsx — 214 (P-6): bitta «qator amallari» hamma Pul sahifalarida (Hamyonlar — naqd va karta, Kirimlar, Rasxodlar, Harakatlar).
// Qoida: amallar sahifaga emas, YOZUV TURIGA bog'lanadi. Har qatorda: «Bog'lash» (bog'lanmagan bo'lsa) + «⋯» menyu.
//   income   — Boshqa kirim:   Bog'lash (bitta buyurtmaga / taqsimlash) · Tahrirlash · O'chirish
//   card     — Karta xabari:   Bog'lash — chat orqali · Shaxsiy · Ko'rildi · 🔒 bankdan (o'chirilmaydi)
//   pay      — Buyurtma to'lovi: Buyurtmani ochish · To'lovni o'chirish (rahbar)
//   tx       — Rasxod:         Bog'lash (buyurtmaga) · Tahrirlash · O'chirish
//   transfer — O'tkazma:       O'chirish (rahbar)
// api — KassaView beradi (useRowApi); qaysi funksiya yo'q bo'lsa — o'sha amal ko'rinmaydi (huquq).
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Eye, Link2, Lock, MoreHorizontal, Pencil, ExternalLink, Trash2, User } from "lucide-react";
import { THEME } from "../../theme.js";

const menuItem = (danger) => ({ display: "flex", alignItems: "center", gap: 9, width: "100%", textAlign: "left", border: 0, background: "none", color: danger ? THEME.rose : THEME.text, borderRadius: 8, padding: "8px 10px", cursor: "pointer", fontFamily: THEME.font, fontSize: 13 });
const miniBtn = { border: `1px solid ${THEME.border}`, background: THEME.card, color: THEME.muted, borderRadius: 8, padding: "4px 8px", cursor: "pointer", fontFamily: "inherit", display: "inline-flex", alignItems: "center" };

// Qator uchun amallar ro'yxati (ko'rinish yo'q — test va qayta ishlatish uchun alohida)
export function rowActions(row, api = {}) {
  const s = row.src || {};
  const items = [];
  let bind = null, split = null;
  if (row.kind === "income") {
    // naqd «Boshqa kirim» — buyurtmaga bog'lash/taqsimlash (Kirimlardagi kabi)
    if (row.cashBind !== false && api.bindIncome) { bind = () => api.bindIncome(s); if (api.splitIncome) split = () => api.splitIncome(s); }
    if (api.editIncome) items.push({ k: "edit", label: "Tahrirlash", Icon: Pencil, fn: () => api.editIncome(s) });
    if (bind) items.push({ k: "bind", label: split ? "Bog'lash / taqsimlash" : "Buyurtmaga bog'lash", Icon: Link2, fn: "bind" });
    if (api.delIncome) items.push({ k: "del", label: "O'chirish…", Icon: Trash2, fn: () => api.delIncome(s), danger: true });
  } else if (row.kind === "card") {
    const c = row.card || s;
    const open = !c.personal && !c.orderId && !c.txId;
    if (open && api.bindCard) bind = () => api.bindCard(c);
    if (c.dir === "in" && api.splitCard) { if (open && bind) split = () => api.splitCard(c); else if (c.split?.length) bind = () => api.splitCard(c); }
    if (bind) items.push({ k: "bind", label: c.split?.length ? "Taqsimotni o'zgartirish" : c.dir === "out" ? "Bog'lash / rasxodga yozish" : split ? "Bog'lash / taqsimlash" : "Bog'lash — chat orqali", Icon: Link2, fn: split ? "bind" : bind });
    if (open && api.personal) items.push({ k: "personal", label: "Shaxsiy", Icon: User, fn: () => api.personal(c) });
    if (open && !c.seen && api.seen) items.push({ k: "seen", label: "Ko'rildi", Icon: Eye, fn: () => api.seen(c) });
    if (c.orderId && !c.split?.length && api.openOrder) items.push({ k: "order", label: "Buyurtmani ochish", Icon: ExternalLink, fn: () => api.openOrder(c.orderId) });
    items.push({ k: "lock", label: "Bankdan kelgan — o'chirilmaydi", Icon: Lock, fn: null, note: true });
  } else if (row.kind === "pay") {
    const oid = row.orderId || s.orderId;
    if (oid && api.openOrder) items.push({ k: "order", label: "Buyurtmani ochish", Icon: ExternalLink, fn: () => api.openOrder(oid) });
    if (oid && api.delPay) items.push({ k: "del", label: "To'lovni o'chirish…", Icon: Trash2, fn: () => api.delPay(oid, row.paymentId || s.id), danger: true });
  } else if (row.kind === "tx") {
    if (!s.relatedOrderId && api.linkTx) bind = () => api.linkTx(s);
    if (api.editTx) items.push({ k: "edit", label: "Tahrirlash", Icon: Pencil, fn: () => api.editTx(s) });
    if (api.linkTx) items.push({ k: "bind", label: s.relatedOrderId ? "Boshqa buyurtmaga bog'lash" : "Buyurtmaga bog'lash", Icon: Link2, fn: () => api.linkTx(s) });
    if (s.relatedOrderId && api.openOrder) items.push({ k: "order", label: "Buyurtmani ochish", Icon: ExternalLink, fn: () => api.openOrder(s.relatedOrderId) });
    if (api.delTx) items.push({ k: "del", label: "O'chirish…", Icon: Trash2, fn: () => api.delTx(s), danger: true });
  } else if (row.kind === "transfer") {
    if (api.delTransfer) items.push({ k: "del", label: "O'tkazmani o'chirish…", Icon: Trash2, fn: () => api.delTransfer(s), danger: true });
  }
  return { bind, split, items };
}

export function RowActions({ row, api, compact = false }) {
  const [open, setOpen] = useState(null); // "more" | "bind"
  const [anchor, setAnchor] = useState(null);
  const { bind, split, items } = rowActions(row, api || {});
  const place = (el) => { const b = el.getBoundingClientRect(); const up = window.innerHeight - b.bottom < 240; setAnchor({ right: Math.max(8, window.innerWidth - b.right), ...(up ? { bottom: window.innerHeight - b.top + 4 } : { top: b.bottom + 4 }) }); };
  useEffect(() => {
    if (!open) return undefined;
    const close = () => setOpen(null);
    const down = (e) => { if (!e.target.closest?.("[data-an-menu], [data-an-menu-btn]")) close(); };
    window.addEventListener("scroll", close, true); window.addEventListener("resize", close); document.addEventListener("mousedown", down);
    return () => { window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); document.removeEventListener("mousedown", down); };
  }, [open]);
  const real = items.filter((x) => !x.note);
  if (!bind && !real.length) return null;
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
  const doBind = (e) => { stop(e); if (split) { place(e.currentTarget); setOpen(open === "bind" ? null : "bind"); } else bind(); };
  const box = { position: "fixed", ...anchor, zIndex: 2000, fontFamily: THEME.font, color: THEME.text, background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 12, padding: 5, boxShadow: "0 16px 36px rgba(0,0,0,.28)" };
  return (
    <span data-row-actions={row.kind} style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }} onClick={stop}>
      {bind && <button type="button" data-testid="an-row-bind" data-an-menu-btn="" data-bind-kind={row.kind} onClick={doBind}
        style={{ border: `1px solid ${THEME.blue}`, background: THEME.blueBg, color: THEME.blueText, borderRadius: 8, padding: compact ? "3px 8px" : "4px 9px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>{row.kind === "card" && (row.card || row.src)?.split?.length ? "Taqsimot" : "Bog'lash"}</button>}
      {real.length > 0 && <button type="button" data-testid="an-row-more" data-an-menu-btn="" aria-label="Amallar" onClick={(e) => { stop(e); place(e.currentTarget); setOpen(open === "more" ? null : "more"); }} style={{ ...miniBtn, padding: compact ? "3px 7px" : "4px 8px" }}><MoreHorizontal size={15} /></button>}
      {open === "bind" && split && createPortal(
        <span data-testid="an-bind-menu" data-an-menu="" onClick={stop} style={{ ...box, width: 270 }}>
          <button type="button" data-bind-opt="one" onClick={() => { setOpen(null); bind(); }} style={{ ...menuItem(), display: "block" }}><b style={{ fontSize: 13 }}>🔗 Bitta buyurtmaga</b><span style={{ display: "block", fontSize: 11.5, color: THEME.muted }}>chat orqali, mos qarzdor yoki yangi buyurtma</span></button>
          <button type="button" data-bind-opt="split" onClick={() => { setOpen(null); split(); }} style={{ ...menuItem(), display: "block" }}><b style={{ fontSize: 13 }}>➗ Bir nechta buyurtmaga taqsimlash</b><span style={{ display: "block", fontSize: 11.5, color: THEME.muted }}>bor buyurtmalar yoki eslab yangi ochib</span></button>
        </span>, document.body)}
      {open === "more" && createPortal(
        <span data-testid="an-more-menu" data-an-menu="" onClick={stop} style={{ ...box, width: 240 }}>
          {items.map((it, i) => {
            const prevDanger = i > 0 && it.danger && !items[i - 1].danger;
            if (it.note) return <span key={it.k} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 10px", fontSize: 11.5, color: THEME.muted, borderTop: `1px solid ${THEME.border}`, marginTop: 4 }}><it.Icon size={13} /> {it.label}</span>;
            return (
              <span key={it.k} style={{ display: "block" }}>
                {prevDanger && <span style={{ display: "block", borderTop: `1px solid ${THEME.border}`, margin: "4px 0" }} />}
                <button type="button" data-more={it.k} onClick={() => { setOpen(null); if (it.fn === "bind") { if (split) { setOpen("bind"); } else bind(); } else it.fn?.(); }} style={menuItem(it.danger)}><it.Icon size={14} /> {it.label}</button>
              </span>
            );
          })}
        </span>, document.body)}
    </span>
  );
}
