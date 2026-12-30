// SplitModal.jsx — bitta kirimni (karta yoki naqd) bir nechta buyurtmaga taqsimlash (tasdiqlangan chizma, 2026-12-30).
// Buyurtmani belgilash → summa qarziga qarab o'zi yoziladi, o'zgartirsa bo'ladi; qarzdan ham, kirimdan ham ko'p bo'lmaydi.
// Qolgani bog'lanmagan bo'lib qoladi. Naqdda faqat shu kassaning (UVIX / UVONYX) buyurtmalari.
import { useMemo, useState } from "react";
import { MessageCircle, Plus } from "lucide-react";
import { Button, Modal, getInputStyle, useIsMobile } from "../../components/ui.jsx";
import { orderDebt } from "../../lib/finance.js";
import { fmt, localDateStr } from "../../lib/format.js";
import { lineColor, lineOfOrder } from "../../lib/lines.js";
import { THEME } from "../../theme.js";

const num = (s) => Number(String(s ?? "").replace(/\D/g, "").slice(0, 12)) || 0;
const NAME = { UVIXPRINT: "UVIX", UVONYX: "UVONYX" };
const LIMIT = 30;

export function SplitModal({ item, orders, hint = "", onSave, onChat, onClose }) {
  const phone = useIsMobile();
  const card = item.src === "card";
  const was = useMemo(() => new Map((item.parts || []).map((p) => [p.orderId, p.amount])), [item]);
  const [amt, setAmt] = useState(() => Object.fromEntries(was)); // { [orderId | "new:1"]: summa }
  const [news, setNews] = useState([]); // shu oynada ochilayotgan yangi buyurtmalar
  const [form, setForm] = useState(null);
  const [q, setQ] = useState(hint);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const used = Object.values(amt).reduce((a, n) => a + n, 0), rest = item.amount - used;
  // CRM'da kutilayotgan (fakti yo'q) karta to'lovi — xuddi shu summa yozilsa, yangi to'lov emas, o'sha tasdiqlanadi
  const pendOf = (o) => (card ? Math.round(Number((o.payments || []).find((p) => p && !p.deletedAt && !p.fact && p.paymentType === "karta")?.amount) || 0) : 0);
  const debtOf = (o) => orderDebt(o) + (was.get(o.id) || 0);
  const capOf = (o) => Math.max(debtOf(o), pendOf(o));
  const s = q.trim().toLowerCase();
  const pool = (orders || []).filter((o) => o && !o.deletedAt && (card || lineOfOrder(o) === item.line));
  const hits = pool.filter((o) => amt[o.id] == null && (s ? `${o.customer || ""} ${o.orderNumber || ""} ${o.title || ""}`.toLowerCase().includes(s) : true) && capOf(o) > 0)
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  const chosen = pool.filter((o) => amt[o.id] != null);
  const rows = [...chosen, ...hits.slice(0, LIMIT)];

  const put = (id, n) => setAmt((m) => { const x = { ...m }; if (n == null) delete x[id]; else x[id] = n; return x; });
  const pick = (o) => (amt[o.id] != null ? put(o.id, null) : rest > 0 && put(o.id, Math.min(pendOf(o) || debtOf(o), rest)));
  const type = (id, cap, v) => put(id, Math.min(num(v), cap, rest + (amt[id] || 0)));

  const lastCustomer = chosen[chosen.length - 1]?.customer || "";
  function addNew() {
    const f = { ...form, customer: form.customer.trim(), title: form.title.trim(), price: num(form.price) };
    if (!f.customer || !f.title || !f.price || !f.line) return setErr("Mijoz, ish nomi, narx va yo'nalishni to'ldiring");
    const id = `new:${news.length + 1}`;
    const old = pool.find((o) => o.customer === f.customer && o.leadId);
    setNews([...news, { ...f, id, leadId: old?.leadId || "" }]); put(id, Math.min(f.price, rest)); setForm(null); setErr("");
    return undefined;
  }
  const same = used === [...was.values()].reduce((a, n) => a + n, 0) && Object.keys(amt).length === was.size && [...was].every(([k, v]) => amt[k] === v);
  const zero = Object.values(amt).some((n) => !n);
  async function save() {
    if (busy || same || zero) return;
    setBusy(true); setErr("");
    const parts = [...chosen.map((o) => ({ orderId: o.id, amount: amt[o.id] })),
      ...news.filter((n) => amt[n.id] != null).map((n) => ({ new: { customer: n.customer, title: n.title, price: n.price, line: n.line, leadId: n.leadId, date: localDateStr(new Date(item.at)) }, amount: amt[n.id] }))];
    try { await onSave(parts); } catch (e) { setErr(e.message || "Saqlab bo'lmadi"); setBusy(false); }
  }

  const input = { ...getInputStyle(), minHeight: 42, fontSize: phone ? 16 : 14 };
  const row = (id, on, title, sub, cap, toggle, line) => (
    <div key={id} data-split-order={id} data-on={on ? "1" : "0"} style={{ display: "flex", alignItems: "center", gap: 10, border: `1px solid ${on ? THEME.violet : THEME.border}`, background: on ? THEME.blueBg : THEME.card, borderRadius: 11, padding: "8px 11px" }}>
      <label style={{ display: "flex", alignItems: "center", gap: 11, flex: 1, minWidth: 0, cursor: on || rest > 0 ? "pointer" : "default", opacity: on || rest > 0 ? 1 : 0.5 }}>
        <input type="checkbox" checked={on} disabled={!on && rest <= 0} onChange={toggle} style={{ width: 20, height: 20, flexShrink: 0, margin: 0 }} />
        <span style={{ minWidth: 0 }}>
          <b style={{ display: "block", fontSize: 14, overflowWrap: "anywhere" }}>{title}</b>
          <span style={{ display: "block", fontSize: 12.5, color: THEME.muted }}>{sub}{line && <b style={{ color: lineColor(line, THEME.isDark), fontSize: 11.5 }}> · {NAME[line]}</b>}</span>
        </span>
      </label>
      {on && <input data-split-amt={id} aria-label="Summa" inputMode="numeric" value={amt[id] ? fmt(amt[id]) : ""} onChange={(e) => type(id, cap, e.target.value)} style={{ ...input, width: 124, flexShrink: 0, textAlign: "right", fontWeight: 600, fontVariantNumeric: "tabular-nums" }} />}
    </div>
  );
  return (
    <Modal title="Kirimni taqsimlash" onClose={onClose} width={560}>
      <div data-testid="split-modal" style={{ display: "flex", flexDirection: "column", gap: 10, color: THEME.text }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
          <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: THEME.muted }}>{item.label} · {localDateStr(new Date(item.at)).split("-").reverse().slice(0, 2).join(".")}</span>
          <b style={{ fontSize: 22, color: THEME.greenText, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{fmt(item.amount)}</b>
        </div>
        <div aria-hidden="true" style={{ display: "flex", gap: 2, height: 9, borderRadius: 6, overflow: "hidden", background: THEME.chip }}>
          {Object.entries(amt).map(([id, n], i) => <i key={id} style={{ width: `${(n / item.amount) * 100}%`, background: THEME.primarySolid, opacity: i % 2 ? 0.6 : 1 }} />)}
        </div>
        <div data-testid="split-left" style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13 }}>
          <span>Taqsimlandi: {fmt(used)}</span><b style={{ color: rest ? THEME.amberText : THEME.greenText }}>{rest ? `Qoldi: ${fmt(rest)}` : "To'liq taqsimlandi"}</b>
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} data-testid="split-q" aria-label="Qidirish" placeholder="Mijoz yoki buyurtma raqami" style={input} />
        <div style={{ display: "flex", flexDirection: "column", gap: 7, maxHeight: phone ? "none" : 320, overflowY: phone ? "visible" : "auto" }}>
          {news.filter((n) => amt[n.id] != null).map((n) => row(n.id, true, n.title, `${n.customer} · yangi buyurtma · narxi ${fmt(n.price)}`, n.price, () => put(n.id, null), n.line))}
          {rows.map((o) => { const p = pendOf(o), d = debtOf(o); return row(o.id, amt[o.id] != null, o.title || o.materialType || o.orderNumber, `${o.customer || "Mijoz"} · ${o.orderNumber || ""} · ${d > 0 ? `qarzi ${fmt(d)}` : `kutilayotgan to'lov ${fmt(p)}`}`, capOf(o), () => pick(o), card ? lineOfOrder(o) : null); })}
          {!rows.length && <span style={{ fontSize: 13, color: THEME.muted, padding: "8px 2px" }}>{s ? "Bunday qarzi bor buyurtma topilmadi" : "Qarzi bor buyurtma yo'q"}</span>}
          {hits.length > LIMIT && <span style={{ fontSize: 12.5, color: THEME.muted }}>Yana {hits.length - LIMIT} ta bor, mijoz nomini yozing</span>}
        </div>
        {form ? (
          <div data-testid="split-new-form" style={{ display: "flex", flexDirection: "column", gap: 8, border: `1px solid ${THEME.border}`, borderRadius: 11, padding: 11 }}>
            <input value={form.customer} onChange={(e) => setForm({ ...form, customer: e.target.value })} data-testid="split-new-customer" aria-label="Mijoz" placeholder="Mijoz" style={input} />
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} data-testid="split-new-title" aria-label="Ish nomi" placeholder="Ish nomi" style={input} />
            <input value={form.price ? fmt(num(form.price)) : ""} onChange={(e) => setForm({ ...form, price: e.target.value })} data-testid="split-new-price" aria-label="Narxi" placeholder="Narxi, so'm" inputMode="numeric" style={input} />
            {card && <div role="group" aria-label="Yo'nalish" style={{ display: "flex", gap: 8 }}>{["UVIXPRINT", "UVONYX"].map((l) => { const on = form.line === l, c = lineColor(l, THEME.isDark); return <button key={l} type="button" data-new-line={l} aria-pressed={on} onClick={() => setForm({ ...form, line: l })} style={{ flex: 1, height: 40, borderRadius: 9, border: `${on ? 2 : 1}px solid ${on ? c : THEME.border}`, background: on ? `${c}1F` : THEME.card, color: on ? c : THEME.muted, font: "inherit", fontWeight: 700, fontSize: 13.5, cursor: "pointer" }}>{NAME[l]}</button>; })}</div>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}><Button variant="ghost" onClick={() => { setForm(null); setErr(""); }}>Bekor</Button><Button onClick={addNew} data-testid="split-new-add">Qo'shish</Button></div>
          </div>
        ) : <button type="button" data-testid="split-new" disabled={rest <= 0} onClick={() => setForm({ customer: lastCustomer || q.trim(), title: "", price: "", line: card ? (["UVIXPRINT", "UVONYX"].includes(item.line) ? item.line : "") : item.line })}
          style={{ minHeight: 40, border: `1px dashed ${THEME.border2}`, borderRadius: 11, background: "none", color: rest > 0 ? THEME.violet : THEME.dim, font: "inherit", fontSize: 13.5, fontWeight: 600, cursor: rest > 0 ? "pointer" : "default", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}><Plus size={15} /> Yangi buyurtma</button>}
        {err && <div role="alert" style={{ fontSize: 13, color: THEME.rose }}>{err}</div>}
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", position: "sticky", bottom: -20, background: THEME.card, padding: "10px 0 20px", marginBottom: -20 }}>
          {onChat && <button type="button" data-testid="split-chat" onClick={onChat} style={{ border: 0, background: "none", color: THEME.muted, font: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 0" }}><MessageCircle size={15} /> Suhbatni ko'rish</button>}
          <span style={{ flex: 1 }} />
          <Button variant="ghost" onClick={onClose}>Yopish</Button>
          <Button onClick={save} disabled={busy || same || zero || !!form} data-testid="split-save">{busy ? "Saqlanmoqda…" : was.size && !Object.keys(amt).length ? "Taqsimotni yechish" : "Saqlash"}</Button>
        </div>
      </div>
    </Modal>
  );
}
