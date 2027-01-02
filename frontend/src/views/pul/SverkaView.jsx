// SverkaView.jsx — 174: Pul → Kirimlar → Sverka. CRM'ga yozilgan, fakti yo'q to'lovlar (chap) ↔ faktlar (o'ng):
// karta xabari (summa + sana ±3 kun — tizim TAKLIF qiladi, tasdiqni rahbar bosadi), naqd / bank — rahbar tasdig'i.
// Fakt topilmasa — «Asossiz — o'chirish» (chiqindi qutisiga, qaytarsa bo'ladi). CRM'da yozuvi yo'q karta kirimlari — pastda.
import { useMemo, useState } from "react";
import { Check, CreditCard, Landmark, Link2, Trash2, User, Wallet } from "lucide-react";
import { Button, Card, Modal, useIsMobile } from "../../components/ui.jsx";
import { lineOfOrder } from "../../lib/lines.js";
import { fmt, localDateStr } from "../../lib/format.js";
import { THEME } from "../../theme.js";
import { LinkOrderModal } from "./AnalysisView.jsx";

const MONTHS = ["yan", "fev", "mar", "apr", "may", "iyun", "iyul", "avg", "sen", "okt", "noy", "dek"];
const dm = (d) => { const [, m, dd] = String(d || "").split("-").map(Number); return dd ? `${dd}-${MONTHS[m - 1]}` : "—"; };
const PT = (v) => (v === "perechisleniye" ? "bank" : ["naqd", "karta", "bank"].includes(v) ? v : "naqd");
const PT_LABEL = { naqd: "Naqd", karta: "Karta", bank: "Bank" };
const dayDiff = (a, b) => Math.abs((new Date(`${a}T12:00:00`) - new Date(`${b}T12:00:00`)) / 86400000);
const SHORT = { UVIXPRINT: "UVIX", UVONYX: "ONYX" };

// Fakti yo'q to'lovlar + karta xabarlaridan taklif (har karta yozuvi bir marta)
export function sverkaRows(orders, cardItems, cardsCfg = {}, start = "") {
  const free = (cardItems || []).filter((t) => t && t.dir === "in" && !t.personal && !t.orderId && !t.txId && !(t.card && cardsCfg[t.card]?.hidden))
    .map((t) => ({ ...t, day: localDateStr(new Date(t.at)) }));
  const used = new Set();
  const pend = [];
  for (const o of orders || []) {
    if (!o || o.deletedAt) continue;
    for (const p of o.payments || []) {
      if (!p || p.deletedAt || p.fact) continue;
      pend.push({ o, p, type: PT(p.paymentType), old: !!start && String(p.date || "") < start });
    }
  }
  pend.sort((a, b) => String(b.p.date).localeCompare(String(a.p.date)));
  for (const r of pend) {
    if (r.type !== "karta") continue;
    const amt = Math.round(Number(r.p.amount) || 0);
    const c = free.filter((t) => !used.has(t.id) && Math.round(t.amount) === amt && dayDiff(t.day, r.p.date) <= 3)
      .sort((a, b) => dayDiff(a.day, r.p.date) - dayDiff(b.day, r.p.date))[0];
    if (c) { used.add(c.id); r.match = c; }
  }
  return { pend, freeCards: free.filter((t) => !t.old && !used.has(t.id)) };
}

export function SverkaView({ orders, cardItems, cardsCfg, start, currentUser, onConfirm, onConfirmCard, onDeletePayment, onLinkCard, onPersonal, onBindChat = null }) {
  const isMobile = useIsMobile();
  const [scope, setScope] = useState("all");
  const [pick, setPick] = useState(null); // karta faktini qo'lda tanlash
  const [link, setLink] = useState(null);
  const { pend, freeCards } = useMemo(() => sverkaRows(orders, cardItems, cardsCfg, start), [orders, cardItems, cardsCfg, start]);
  const rows = pend.filter((r) => scope === "all" || (scope === "old" ? r.old : !r.old));
  const sum = (l) => l.reduce((s, r) => s + (Number(r.p?.amount ?? r.amount) || 0), 0);
  const matched = rows.filter((r) => r.match);
  const who = currentUser?.name || "";
  const fact = (by, extra = {}) => ({ by, at: new Date().toISOString(), who, ...extra });
  const confirmOne = (r, by) => onConfirm([{ orderId: r.o.id, paymentId: r.p.id, fact: fact(by, { manual: true }) }]);

  const pill = (bg, c, txt) => <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: bg, color: c, whiteSpace: "nowrap" }}>{txt}</span>;
  const box = { border: `1px solid ${THEME.border}`, borderRadius: 11, padding: "8px 10px", background: THEME.surface, minWidth: 0 };
  const sub = { display: "block", fontSize: 11.5, color: THEME.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
  const seg = (on, onClick, label, k) => (
    <button key={k} type="button" onClick={onClick} aria-pressed={on} data-scope={k}
      style={{ border: 0, borderRadius: 8, padding: "6px 11px", fontFamily: "inherit", fontSize: 12.5, fontWeight: 600, cursor: "pointer", background: on ? THEME.card : "transparent", color: on ? THEME.text : THEME.muted, boxShadow: on ? THEME.shadowSm : "none" }}>{label}</button>
  );
  return (
    <div data-testid="sverka" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 14px", borderBottom: `1px solid ${THEME.border}`, flexWrap: "wrap" }}>
          <b style={{ fontSize: 14 }}>Sverka</b>
          <span data-testid="sv-pending" style={{ fontSize: 11.5, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: THEME.amberBg, color: THEME.amber }}>{rows.length} ta CRM yozuvi tekshirilmagan · {fmt(sum(rows))}</span>
          {freeCards.length > 0 && pill(THEME.blueBg, THEME.blueText, `${freeCards.length} ta karta kirimi bog'lanmagan · ${fmt(sum(freeCards))}`)}
          <span role="group" style={{ marginLeft: "auto", display: "inline-flex", background: THEME.chip, borderRadius: 10, padding: 3 }}>
            {seg(scope === "all", () => setScope("all"), "Hammasi", "all")}
            {start ? seg(scope === "old", () => setScope("old"), `Eski (${dm(start)} gacha)`, "old") : null}
            {start ? seg(scope === "new", () => setScope("new"), "Yangi", "new") : null}
          </span>
        </div>
        {matched.length > 1 && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 14px", borderBottom: `1px solid ${THEME.border}`, background: THEME.greenBg }}>
            <span style={{ fontSize: 13, color: THEME.greenText, flex: 1 }}>{matched.length} ta to'lov karta xabari bilan mos keldi</span>
            <Button data-testid="sv-confirm-all" onClick={() => onConfirmCard(matched.map((r) => ({ orderId: r.o.id, paymentId: r.p.id, card: r.match, order: r.o })))}><Check size={14} /> Hammasini tasdiqlash</Button>
          </div>
        )}
        {rows.length === 0 && <div style={{ padding: 22, textAlign: "center", color: THEME.muted, fontSize: 13 }}>Tekshirilmagan to'lov yo'q — hammasi fakt bilan tasdiqlangan ✓</div>}
        {rows.slice(0, 300).map((r) => {
          const amt = Number(r.p.amount) || 0;
          return (
            <div key={r.p.id} data-sv-row={r.p.id} data-type={r.type} data-match={r.match ? "1" : "0"}
              style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(0,1fr) 96px minmax(0,1fr) auto", gap: 10, alignItems: "center", padding: "11px 14px", borderTop: `1px solid ${THEME.border}` }}>
              <div style={box}>
                <span style={sub}>CRM · {r.o.orderNumber} · {r.o.customer} · {dm(r.p.date)} · {r.p.createdBy || "—"}{r.old ? " · eski" : ""}</span>
                <b style={{ fontSize: 13, fontVariantNumeric: "tabular-nums" }}>+{fmt(amt)} · {PT_LABEL[r.type]} {SHORT[lineOfOrder(r.o)]}</b>
              </div>
              <div style={{ textAlign: isMobile ? "left" : "center" }}>
                {r.match ? pill(THEME.greenBg, THEME.greenText, "mos")
                  : r.type === "karta" ? pill(THEME.roseBg, THEME.rose, "fakt yo'q")
                  : pill(THEME.blueBg, THEME.blueText, r.type === "naqd" ? "naqd" : "bank")}
              </div>
              {r.match ? (
                <div style={box}><span style={sub}>Karta ••{r.match.card} · {dm(r.match.day)} · {r.match.merchant || r.match.kind}</span><b style={{ fontSize: 13, fontVariantNumeric: "tabular-nums" }}>+{fmt(r.match.amount)}</b></div>
              ) : r.type === "karta" ? (
                <div style={{ border: `1px dashed ${THEME.border}`, borderRadius: 11, padding: "8px 10px", color: THEME.muted, fontSize: 12 }}>Karta xabarlarida {fmt(amt)} topilmadi (±3 kun)</div>
              ) : (
                <div style={{ border: `1px dashed ${THEME.border}`, borderRadius: 11, padding: "8px 10px", color: THEME.muted, fontSize: 12 }}>{r.type === "naqd" ? "Naqd kassaga kirganmi? Kechki sanash ham tasdiqlaydi" : "Bank hisobiga tushganmi?"}</div>
              )}
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                {r.match && <Button data-testid="sv-ok" onClick={() => onConfirmCard([{ orderId: r.o.id, paymentId: r.p.id, card: r.match, order: r.o }])}><Check size={14} /> Tasdiqlash</Button>}
                {!r.match && r.type === "karta" && <Button variant="ghost" data-testid="sv-pick" onClick={() => setPick(r)}><CreditCard size={14} /> Faktni tanlash</Button>}
                {r.type === "naqd" && <Button data-testid="sv-cash" onClick={() => confirmOne(r, "cash")}><Wallet size={14} /> Kassada bor</Button>}
                {r.type === "bank" && <Button data-testid="sv-bank" onClick={() => confirmOne(r, "bank")}><Landmark size={14} /> Tushgan</Button>}
                <Button variant="ghost" data-testid="sv-del" onClick={() => onDeletePayment(r.o.id, r.p.id)} style={{ color: THEME.rose }}><Trash2 size={14} /> Asossiz</Button>
              </div>
            </div>
          );
        })}
        <div style={{ fontSize: 12, color: THEME.muted, padding: "10px 14px", borderTop: `1px solid ${THEME.border}`, lineHeight: 1.55 }}>
          Tizim faqat <b style={{ color: THEME.text }}>taklif</b> qiladi (summa, sana ±3 kun) — tasdiqni siz bosasiz. «Asossiz» to'lovni chiqindi qutisiga o'tkazadi (qaytarsa bo'ladi).
          Tasdiqlangan to'lov tushum va kassaga {start ? `(${dm(start)} dan keyingilari)` : ""} kiradi.
        </div>
      </Card>

      {freeCards.length > 0 && (
        <Card data-testid="sv-free" style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "11px 14px", borderBottom: `1px solid ${THEME.border}` }}><b style={{ fontSize: 14 }}>CRM'da yozuvi yo'q karta kirimlari</b></div>
          {freeCards.slice(0, 100).map((t) => (
            <div key={t.id} data-sv-card={t.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderTop: `1px solid ${THEME.border}`, flexWrap: "wrap" }}>
              <span style={{ flex: 1, minWidth: 160, fontSize: 13 }}>{t.merchant || t.kind} <span style={{ color: THEME.muted, fontSize: 12 }}>· ••{t.card} · {dm(t.day)}</span></span>
              <b style={{ color: THEME.greenText, fontVariantNumeric: "tabular-nums" }}>+{fmt(t.amount)}</b>
              <Button variant="ghost" data-testid="sv-link" onClick={() => (onBindChat ? onBindChat(t) : setLink(t))}><Link2 size={14} /> Buyurtmaga bog'lash</Button>
              <Button variant="ghost" onClick={() => onPersonal(t)}><User size={14} /> Shaxsiy</Button>
            </div>
          ))}
        </Card>
      )}

      {pick && (
        <Modal title={`Karta faktini tanlash · ${fmt(pick.p.amount)}`} onClose={() => setPick(null)} width={480}>
          <div data-testid="sv-pick-modal" style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 420, overflowY: "auto" }} className="uvix-scroll">
            {freeCards.length === 0 && <div style={{ color: THEME.muted, fontSize: 13 }}>Bog'lanmagan karta kirimi yo'q</div>}
            {[...freeCards].sort((a, b) => Math.abs(a.amount - pick.p.amount) - Math.abs(b.amount - pick.p.amount)).map((t) => (
              <button key={t.id} type="button" data-pick-card={t.id} onClick={() => { onConfirmCard([{ orderId: pick.o.id, paymentId: pick.p.id, card: t, order: pick.o }]); setPick(null); }}
                style={{ display: "flex", gap: 10, alignItems: "center", textAlign: "left", border: `1px solid ${THEME.border}`, borderRadius: 10, padding: "9px 11px", background: "transparent", color: THEME.text, cursor: "pointer", fontFamily: "inherit" }}>
                <span style={{ flex: 1, fontSize: 13 }}>{t.merchant || t.kind} <span style={{ color: THEME.muted, fontSize: 12 }}>· ••{t.card} · {dm(t.day)}</span></span>
                <b style={{ fontVariantNumeric: "tabular-nums", color: Math.round(t.amount) === Math.round(pick.p.amount) ? THEME.greenText : THEME.text }}>+{fmt(t.amount)}</b>
              </button>
            ))}
            <div style={{ fontSize: 12, color: THEME.muted, marginTop: 6 }}>Summasi farq qilsa ham tanlash mumkin — buyurtmadagi to'lov summasi o'zgarmaydi.</div>
          </div>
        </Modal>
      )}
      {link && <LinkOrderModal orders={orders} rows={[{ amount: t2n(link.amount) }]} onClose={() => setLink(null)} onPick={async (o) => { const t = link; setLink(null); await onLinkCard([t], o); }} />}
    </div>
  );
}
const t2n = (v) => Number(v) || 0;
