// SplitCashModal.jsx — 193: bitta naqd «Boshqa kirim»ni bir nechta buyurtmaga taqsimlash.
// Bor buyurtmalar (shu kassaning qarzdorlari) yoki shu yerda eslab ochiladigan yangi buyurtma. Qolgani «Boshqa kirim» bo'lib qoladi.
// Server bitta so'rovda: kirim o'chadi, har ulush o'z buyurtmasiga naqd to'lov (fakt, kirim sanasida) — kassa summasi o'zgarmaydi.
import { useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button, Modal, getInputStyle } from "../../components/ui.jsx";
import { orderDebt } from "../../lib/finance.js";
import { lineOfOrder } from "../../lib/lines.js";
import { fmt, todayStr } from "../../lib/format.js";
import { splitCashIncome, unlinkCashIncome } from "../../storage.js";
import { THEME } from "../../theme.js";

const num = (v) => Number(String(v || "").replace(/\D/g, "")) || 0;
const fmtIn = (v) => { const n = num(v); return n ? fmt(n) : ""; };
let seq = 0;
const key = () => `r${++seq}`;

export function SplitCashModal({ income, orders = [], onClose, onDone }) {
  const line = income?.to?.line || "UVIXPRINT";
  const total = Math.round(Number(income?.amount) || 0);
  const debtors = useMemo(() => (orders || []).filter((o) => o && !o.deletedAt && lineOfOrder(o) === line && orderDebt(o) > 0)
    .sort((a, b) => String(b.date).localeCompare(String(a.date))), [orders, line]);
  const names = useMemo(() => [...new Set((orders || []).filter((o) => o && !o.deletedAt).map((o) => o.customer).filter(Boolean))].slice(0, 400), [orders]);
  const [rows, setRows] = useState(() => [{ k: key(), orderId: "", amount: "" }]);
  const [q, setQ] = useState({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(null);
  const sum = rows.reduce((a, r) => a + num(r.amount), 0);
  const rest = total - sum;
  const set = (k, patch) => setRows((rs) => rs.map((r) => (r.k === k ? { ...r, ...patch } : r)));
  const del = (k) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.k !== k) : rs));
  const usedIds = new Set(rows.map((r) => r.orderId).filter(Boolean));
  const rowErr = (r) => {
    const a = num(r.amount);
    if (r.isNew) { if (!(r.customer || "").trim()) return "mijoz?"; if (!num(r.price)) return "narx?"; if (a > num(r.price)) return "narxdan ko'p"; return a ? "" : "summa?"; }
    const o = debtors.find((x) => x.id === r.orderId);
    if (!o) return "buyurtma?"; if (!a) return "summa?"; if (a > orderDebt(o)) return `qarz ${fmt(orderDebt(o))}`; return "";
  };
  const ready = rows.length > 0 && rows.every((r) => !rowErr(r)) && rest >= 0 && sum > 0;
  const inp = { ...getInputStyle(), padding: "8px 10px", fontSize: 13.5 };
  async function save() {
    setBusy(true); setErr("");
    try {
      const parts = rows.map((r) => (r.isNew ? { new: { customer: r.customer.trim(), title: (r.title || "").trim(), price: num(r.price), date: r.date || todayStr() }, amount: num(r.amount) } : { orderId: r.orderId, amount: num(r.amount) }));
      const res = await splitCashIncome(income.id, parts);
      setDone(res); onDone?.(res);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  async function undo() {
    setBusy(true); setErr("");
    try { const res = await unlinkCashIncome(income.id); onDone?.(res); onClose(); } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  const C = { muted: THEME.muted, border: THEME.border, chip: THEME.chip, green: THEME.green };
  if (done) {
    return (
      <Modal title="➗ Taqsimlandi" onClose={onClose} width={560}>
        <div data-testid="split-done" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {done.split.map((d) => <div key={d.paymentId} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 14 }}><span>{d.orderNumber} · {d.customer}{d.created ? <span style={{ fontSize: 11, color: THEME.blue || "#3B7BEA", marginLeft: 6 }}>yangi</span> : null}</span><b>+{fmt(d.amount)}</b></div>)}
          {done.rest && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5, color: C.muted }}><span>Qoldi — «Boshqa kirim»</span><b>{fmt(done.rest.amount)}</b></div>}
          <div style={{ fontSize: 12.5, color: C.muted }}>Kassa summasi o'zgarmadi. Buyurtmalarning qarzi kamaydi.</div>
          {err && <div style={{ color: THEME.rose, fontSize: 13 }}>{err}</div>}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
            <Button variant="ghost" onClick={undo} disabled={busy} data-testid="split-undo">↩ Bekor qilish</Button>
            <Button onClick={onClose} data-testid="split-close">Yopish</Button>
          </div>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title={`➗ Taqsimlash · Naqd ${line === "UVONYX" ? "ONYX" : "UVIX"}`} onClose={onClose} width={760}>
      <div data-testid="split-modal" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
          <span style={{ fontSize: 13, color: C.muted, flex: 1 }}>{income.date} · «{income.note || "Boshqa kirim"}»</span>
          <b style={{ fontSize: 22, color: THEME.green, fontVariantNumeric: "tabular-nums" }}>{fmt(total)}</b>
        </div>
        <div style={{ height: 10, borderRadius: 6, background: C.chip, overflow: "hidden" }}><i style={{ display: "block", height: "100%", width: `${Math.min(100, (sum / (total || 1)) * 100)}%`, background: rest < 0 ? THEME.rose : THEME.green }} /></div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: C.muted }} data-testid="split-sum">
          <span>Taqsimlandi <b style={{ color: THEME.green }}>{fmt(sum)}</b></span>
          <span>{rest < 0 ? <b style={{ color: THEME.rose }}>Ortiqcha {fmt(-rest)}</b> : <>Qoldi <b style={{ color: rest ? THEME.amber : THEME.green }}>{fmt(rest)}</b></>}</span>
        </div>
        {rows.map((r, i) => {
          const e = rowErr(r);
          if (r.isNew) return (
            <div key={r.k} data-split-row={i} data-new="1" style={{ border: `1px dashed ${THEME.blue || "#3B7BEA"}`, borderRadius: 12, padding: 10, display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}><b style={{ fontSize: 12.5, color: THEME.blue, flex: 1 }}>＋ Yangi buyurtma — eslab ochish</b><button type="button" aria-label="O'chirish" onClick={() => del(r.k)} style={{ border: 0, background: "none", color: C.muted, cursor: "pointer" }}><X size={15} /></button></div>
              <div style={{ display: "grid", gridTemplateColumns: "130px minmax(0,1fr) minmax(0,1fr) 120px 130px", gap: 6 }}>
                <input type="date" value={r.date || todayStr()} max={todayStr()} onChange={(ev) => set(r.k, { date: ev.target.value })} style={inp} aria-label="Sana" data-split-date />
                <input list="split-names" value={r.customer || ""} onChange={(ev) => set(r.k, { customer: ev.target.value })} placeholder="Mijoz" style={inp} data-split-customer />
                <input value={r.title || ""} onChange={(ev) => set(r.k, { title: ev.target.value })} placeholder="Nima? (banner…)" style={inp} data-split-title />
                <input value={fmtIn(r.price)} onChange={(ev) => set(r.k, { price: ev.target.value })} inputMode="numeric" placeholder="Narx" style={{ ...inp, textAlign: "right" }} data-split-price />
                <input value={fmtIn(r.amount)} onChange={(ev) => set(r.k, { amount: ev.target.value })} inputMode="numeric" placeholder="To'lov" style={{ ...inp, textAlign: "right", fontWeight: 700 }} data-split-amount />
              </div>
              <div style={{ fontSize: 11.5, color: e && e !== "summa?" ? THEME.rose : C.muted }}>{e || (num(r.price) > num(r.amount) ? `Qarz qoladi: ${fmt(num(r.price) - num(r.amount))}` : "To'liq to'langan")}</div>
            </div>
          );
          const s = (q[r.k] || "").toLowerCase();
          const list = debtors.filter((o) => (o.id === r.orderId || !usedIds.has(o.id)) && (!s || `${o.orderNumber} ${o.customer}`.toLowerCase().includes(s))).slice(0, 60);
          const o = debtors.find((x) => x.id === r.orderId);
          return (
            <div key={r.k} data-split-row={i} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 150px 26px", gap: 8, alignItems: "center" }}>
              <div style={{ display: "flex", gap: 6, minWidth: 0 }}>
                <input value={q[r.k] || ""} onChange={(ev) => setQ({ ...q, [r.k]: ev.target.value })} placeholder="🔎" style={{ ...inp, width: 90, flexShrink: 0 }} aria-label="Qidirish" data-split-q />
                <select value={r.orderId} onChange={(ev) => { const x = debtors.find((y) => y.id === ev.target.value); set(r.k, { orderId: ev.target.value, amount: r.amount || (x ? String(Math.min(orderDebt(x), Math.max(0, rest))) : "") }); }} style={{ ...inp, flex: 1, minWidth: 0 }} data-split-order>
                  <option value="">— Buyurtma tanlang ({list.length})</option>
                  {list.map((x) => <option key={x.id} value={x.id}>{x.orderNumber} · {x.customer} · qarz {fmt(orderDebt(x))}</option>)}
                </select>
              </div>
              <input value={fmtIn(r.amount)} onChange={(ev) => set(r.k, { amount: ev.target.value })} inputMode="numeric" placeholder="Summa" style={{ ...inp, textAlign: "right", fontWeight: 700, borderColor: e && r.orderId && num(r.amount) ? THEME.rose : undefined }} data-split-amount title={o ? `qarz ${fmt(orderDebt(o))}` : ""} />
              <button type="button" aria-label="O'chirish" onClick={() => del(r.k)} style={{ border: 0, background: "none", color: C.muted, cursor: "pointer" }}><X size={15} /></button>
            </div>
          );
        })}
        <datalist id="split-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
        <div style={{ display: "flex", gap: 14 }}>
          <button type="button" data-testid="split-add" onClick={() => setRows((rs) => [...rs, { k: key(), orderId: "", amount: "" }])} style={{ border: 0, background: "none", color: THEME.blue, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", fontSize: 13, padding: 0, display: "inline-flex", alignItems: "center", gap: 4 }}><Plus size={14} />Buyurtma qo'shish</button>
          <button type="button" data-testid="split-add-new" onClick={() => setRows((rs) => [...rs, { k: key(), isNew: true, date: todayStr(), amount: rest > 0 ? String(rest) : "" }])} style={{ border: 0, background: "none", color: THEME.blue, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", fontSize: 13, padding: 0, display: "inline-flex", alignItems: "center", gap: 4 }}><Plus size={14} />Yangi buyurtma</button>
        </div>
        {err && <div style={{ color: THEME.rose, fontSize: 13 }} role="alert">{err}</div>}
        <div style={{ display: "flex", alignItems: "center", gap: 10, borderTop: `1px solid ${C.border}`, paddingTop: 10 }}>
          <span style={{ flex: 1, fontSize: 12.5, color: C.muted }}>{rest > 0 ? `Qolgan ${fmt(rest)} — «Boshqa kirim» bo'lib qoladi, keyin davom ettirasiz` : rest === 0 ? "Hammasi taqsimlandi" : "Taqsimlangan summa kirimdan ko'p"}</span>
          <Button variant="ghost" onClick={onClose}>Bekor</Button>
          <Button onClick={save} disabled={!ready || busy} data-testid="split-save">✓ Taqsimlash ({rows.length} ta)</Button>
        </div>
      </div>
    </Modal>
  );
}
