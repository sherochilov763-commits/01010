// RowActions.jsx — 214 (P-6): bitta «qator amallari» hamma Pul sahifalarida (Hamyonlar — naqd va karta, Kirimlar, Rasxodlar, Harakatlar).
// Qoida: amallar sahifaga emas, YOZUV TURIGA bog'lanadi. Har qatorda: «Bog'lash» (bog'lanmagan bo'lsa) + «⋯» menyu.
//   income   — Boshqa kirim:   Bog'lash · Tahrirlash · O'chirish
//   card     — Karta xabari:   Bog'lash / O'zgartirish · Shaxsiy · Ko'rildi · 🔒 bankdan (o'chirilmaydi)
//   pay      — Buyurtma to'lovi: Bog'lanishni o'zgartirish · Buyurtmani ochish · To'lovni o'chirish (rahbar)
//   tx       — Rasxod:         Bog'lash: materialda — buyurtmaga, oylik/avans/bonusda — xodimga; boshqasida kerak bo'lsa ⋯ ichida · Tahrirlash · O'chirish
//   transfer — O'tkazma:       O'chirish (rahbar)
// «Bog'lash» hamma joyda bitta oynani ochadi (BindChatModal) — kirim ham, rasxod ham.
// api — KassaView beradi (useRowApi); qaysi funksiya yo'q bo'lsa — o'sha amal ko'rinmaydi (huquq).
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Eye, Link2, Lock, MoreHorizontal, Pencil, ExternalLink, Trash2, User } from "lucide-react";
import { THEME } from "../../theme.js";
import { isMaterial } from "../../lib/catPics.js";
import { isWage } from "../../lib/wages.js";
import { WorkerDot } from "./Wages.jsx";

const menuItem = (danger) => ({ display: "flex", alignItems: "center", gap: 9, width: "100%", textAlign: "left", border: 0, background: "none", color: danger ? THEME.rose : THEME.text, borderRadius: 8, padding: "8px 10px", cursor: "pointer", fontFamily: THEME.font, fontSize: 13 });
const miniBtn = { border: `1px solid ${THEME.border}`, background: THEME.card, color: THEME.muted, borderRadius: 8, padding: "4px 8px", cursor: "pointer", fontFamily: "inherit", display: "inline-flex", alignItems: "center" };

// Qator uchun amallar ro'yxati (ko'rinish yo'q — test va qayta ishlatish uchun alohida)
export function rowActions(row, api = {}) {
  const s = row.src || {};
  const items = [];
  let bind = null, linked = false, worker = null;
  if (row.kind === "income") {
    // naqd «Boshqa kirim» — buyurtmaga bog'lash/taqsimlash (Kirimlardagi kabi)
    if (row.cashBind !== false && api.bindIncome) bind = () => api.bindIncome(s);
    if (api.editIncome) items.push({ k: "edit", label: "Tahrirlash", Icon: Pencil, fn: () => api.editIncome(s) });
    if (bind) items.push({ k: "bind", label: "Bog'lash / taqsimlash", Icon: Link2, fn: bind });
    if (api.delIncome) items.push({ k: "del", label: "O'chirish…", Icon: Trash2, fn: () => api.delIncome(s), danger: true });
  } else if (row.kind === "card") {
    const c = row.card || s;
    const open = !c.personal && !c.orderId && !c.txId;
    linked = !open && !c.personal && (c.dir === "in" ? !!c.orderId : !!c.txId);
    if ((open || linked) && api.bindCard) bind = () => api.bindCard(c);
    if (bind) items.push({ k: "bind", label: linked ? "Bog'lanishni o'zgartirish" : c.dir === "out" ? "Rasxodga yozish" : "Bog'lash / taqsimlash", Icon: Link2, fn: bind });
    if (open && api.personal) items.push({ k: "personal", label: "Shaxsiy", Icon: User, fn: () => api.personal(c) });
    if (open && !c.seen && api.seen) items.push({ k: "seen", label: "Ko'rildi", Icon: Eye, fn: () => api.seen(c) });
    if (c.orderId && !c.split?.length && api.openOrder) items.push({ k: "order", label: "Buyurtmani ochish", Icon: ExternalLink, fn: () => api.openOrder(c.orderId) });
    items.push({ k: "lock", label: "Bankdan kelgan — o'chirilmaydi", Icon: Lock, fn: null, note: true });
  } else if (row.kind === "pay") {
    const oid = row.orderId || s.orderId, ch = oid && api.payBind ? api.payBind(oid, row.paymentId || s.id) : null;
    if (ch) items.push({ k: "bind", label: "Bog'lanishni o'zgartirish", Icon: Link2, fn: ch });
    if (oid && api.openOrder) items.push({ k: "order", label: "Buyurtmani ochish", Icon: ExternalLink, fn: () => api.openOrder(oid) });
    if (oid && api.delPay) items.push({ k: "del", label: "To'lovni o'chirish…", Icon: Trash2, fn: () => api.delPay(oid, row.paymentId || s.id), danger: true });
  } else if (row.kind === "tx") {
    const wage = api.linkWorker && isWage(s);
    if (wage) { bind = () => api.linkWorker(s); if (s.employeeId) { linked = true; worker = { id: s.employeeId, name: api.workerName?.(s.employeeId) || "Xodim" }; } }
    else if (!s.relatedOrderId && api.linkTx && isMaterial(s.category)) bind = () => api.linkTx(s);
    if (api.editTx) items.push({ k: "edit", label: "Tahrirlash", Icon: Pencil, fn: () => api.editTx(s) });
    if (wage) items.push({ k: "worker", label: worker ? "Xodimni o'zgartirish" : "Xodimga bog'lash", Icon: User, fn: bind });
    if (api.linkTx && (!wage || s.relatedOrderId)) items.push({ k: "bind", label: s.relatedOrderId ? "Boshqa buyurtmaga bog'lash" : "Buyurtmaga bog'lash", Icon: Link2, fn: () => api.linkTx(s) });
    if (s.relatedOrderId && api.openOrder) items.push({ k: "order", label: "Buyurtmani ochish", Icon: ExternalLink, fn: () => api.openOrder(s.relatedOrderId) });
    if (api.delTx) items.push({ k: "del", label: "O'chirish…", Icon: Trash2, fn: () => api.delTx(s), danger: true });
  } else if (row.kind === "transfer") {
    if (api.delTransfer) items.push({ k: "del", label: "O'tkazmani o'chirish…", Icon: Trash2, fn: () => api.delTransfer(s), danger: true });
  }
  return { bind, linked, worker, items };
}

export function RowActions({ row, api, compact = false }) {
  const [open, setOpen] = useState(null); // "more"
  const [anchor, setAnchor] = useState(null);
  const { bind, linked, worker, items } = rowActions(row, api || {});
  const place = (el) => { const b = el.getBoundingClientRect(); const up = window.innerHeight - b.bottom < 240; setAnchor({ right: Math.max(8, window.innerWidth - b.right), ...(up ? { bottom: window.innerHeight - b.top + 4 } : { top: b.bottom + 4 }) }); };
  useEffect(() => {
    if (!open) return undefined;
    const y0 = window.scrollY, close = (e) => { if (e?.type === "scroll" && e.target === document && window.scrollY === y0) return; setOpen(null); }; // ochilishdan oldingi surilishning kechikkan xabari menyuni yopmasin
    const down = (e) => { if (!e.target.closest?.("[data-an-menu], [data-an-menu-btn]")) close(); };
    window.addEventListener("scroll", close, true); window.addEventListener("resize", close); document.addEventListener("mousedown", down);
    return () => { window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); document.removeEventListener("mousedown", down); };
  }, [open]);
  const real = items.filter((x) => !x.note);
  if (!bind && !real.length) return null;
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
  const doBind = (e) => { stop(e); bind(); };
  const box = { position: "fixed", ...anchor, zIndex: 2000, fontFamily: THEME.font, color: THEME.text, background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 12, padding: 5, boxShadow: "0 16px 36px rgba(0,0,0,.28)" };
  return (
    <span data-row-actions={row.kind} style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }} onClick={stop}>
      {worker ? <button type="button" data-testid="an-row-worker" data-an-menu-btn="" title="Xodimni o'zgartirish" onClick={doBind}
        style={{ border: `1px solid ${THEME.border}`, background: THEME.card, color: THEME.text, borderRadius: 8, padding: "3px 9px 3px 4px", fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", display: "inline-flex", alignItems: "center", gap: 6, maxWidth: 160 }}><WorkerDot id={worker.id} name={worker.name} size={20} /><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{worker.name}</span></button>
        : bind && <button type="button" data-testid="an-row-bind" data-an-menu-btn="" data-bind-kind={row.kind} onClick={doBind}
        style={{ border: `1px solid ${linked ? THEME.border : THEME.blue}`, background: linked ? THEME.card : THEME.blueBg, color: linked ? THEME.muted : THEME.blueText, borderRadius: 8, padding: compact ? "3px 8px" : "4px 9px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>{linked ? "O'zgartirish" : row.kind === "card" && (row.card || row.src || {}).dir === "out" ? "Yozish" : "Bog'lash"}</button>}
      {real.length > 0 && <button type="button" data-testid="an-row-more" data-an-menu-btn="" aria-label="Amallar" onClick={(e) => { stop(e); place(e.currentTarget); setOpen(open === "more" ? null : "more"); }} style={{ ...miniBtn, padding: compact ? "3px 7px" : "4px 8px" }}><MoreHorizontal size={15} /></button>}
      {open === "more" && createPortal(
        <span data-testid="an-more-menu" data-an-menu="" onClick={stop} style={{ ...box, width: 240 }}>
          {items.map((it, i) => {
            const prevDanger = i > 0 && it.danger && !items[i - 1].danger;
            if (it.note) return <span key={it.k} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 10px", fontSize: 11.5, color: THEME.muted, borderTop: `1px solid ${THEME.border}`, marginTop: 4 }}><it.Icon size={13} /> {it.label}</span>;
            return (
              <span key={it.k} style={{ display: "block" }}>
                {prevDanger && <span style={{ display: "block", borderTop: `1px solid ${THEME.border}`, margin: "4px 0" }} />}
                <button type="button" data-more={it.k} onClick={() => { setOpen(null); it.fn?.(); }} style={menuItem(it.danger)}><it.Icon size={14} /> {it.label}</button>
              </span>
            );
          })}
        </span>, document.body)}
    </span>
  );
}
