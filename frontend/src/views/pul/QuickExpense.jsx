// QuickExpense.jsx — 171: hamyon ichidagi «tez rasxod» qatori (eskiz 171).
// Summa → izoh → korxona → kategoriya chipi → Enter. Oxirgi ishlatilgan 3 kategoriya ★ bilan birinchi.
// «Batafsil» (yopiq): sana, buyurtma, xodim, ichki tur. Pul shu hamyondan chiqadi (paymentType + paidFrom).
import { useMemo, useRef, useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { Button, Card, getInputStyle } from "../../components/ui.jsx";
import { fmt, todayStr, uid } from "../../lib/format.js";
import { THEME } from "../../theme.js";

export const KORXONA = [["UVIXPRINT", "UVIX"], ["UVONYX", "ONYX"], ["common", "Umumiy"]];
const WALLET_LABEL = { naqd: "Naqd", karta: "Karta", bank: "Bank" };

export function recentCats(transactions, n = 3) {
  const out = [];
  const list = [...(transactions || [])].filter((t) => t && !t.deletedAt && t.type === "chiqim" && t.category)
    .sort((a, b) => String(b.createdAt || b.date).localeCompare(String(a.createdAt || a.date)));
  for (const t of list) { if (!out.includes(t.category)) out.push(t.category); if (out.length >= n) break; }
  return out;
}

export function QuickExpense({ wallet, categories = {}, transactions = [], orders = [], employees = [], currentUser, onSave }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [korxona, setKorxona] = useState(wallet.line);
  const [cat, setCat] = useState("");
  const [more, setMore] = useState(false);
  const [date, setDate] = useState(todayStr());
  const [orderId, setOrderId] = useState("");
  const [empId, setEmpId] = useState("");
  const [sub, setSub] = useState("");
  const [err, setErr] = useState("");
  const [allCats, setAllCats] = useState(false);
  const amtRef = useRef(null);
  const recent = useMemo(() => recentCats(transactions), [transactions]);
  const all = Object.keys(categories || {});
  const chips = [...recent,...all.filter((c) => !recent.includes(c))];
  const n = Number(String(amount).replace(/\D/g, "")) || 0;
  const subs = (categories || {})[cat] || [];
  const openOrders = useMemo(() => (orders || []).filter((o) => !o.deletedAt).slice(0, 300), [orders]);

  function save() {
    if (!n) { setErr("Summani kiriting"); amtRef.current?.focus(); return; }
    if (!cat) { setErr("Kategoriyani tanlang"); return; }
    const tx = {
      id: uid(), type: "chiqim", date: date || todayStr(), amount: n, paymentType: wallet.type, note: note.trim(),
      category: cat, subcategory: sub || "", line: korxona, paidFrom: wallet.line, source: "pul",
      ...(orderId ? { relatedOrderId: orderId } : {}), ...(empId ? { employeeId: empId } : {}),
      createdBy: currentUser?.name || "", createdAt: new Date().toISOString(),
    };
    onSave(tx);
    setAmount(""); setNote(""); setSub(""); setOrderId(""); setEmpId(""); setErr(""); setDate(todayStr());
    amtRef.current?.focus();
  }
  const onKey = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); save(); } };
  const chip = (on, onClick, children, extra = {}) => (
    <button type="button" onClick={onClick} aria-pressed={on} {...extra}
      style={{ padding: "6px 11px", borderRadius: 999, border: `1px solid ${on ? THEME.text : THEME.border}`, background: on ? THEME.text : THEME.card, color: on ? THEME.card : THEME.text, fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>{children}</button>
  );
  const inp = { ...getInputStyle(), height: 40 };
  return (
    <Card data-testid="quick-expense" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <b style={{ fontSize: 14 }}>Tez rasxod</b>
        <span style={{ fontSize: 12, color: THEME.muted }}>· {WALLET_LABEL[wallet.type]} {wallet.short} dan</span>
        <span style={{ marginLeft: "auto", fontSize: 11.5, color: THEME.muted }}>Enter — saqlash</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(110px, 160px) minmax(0, 1fr)", gap: 8 }}>
        <input ref={amtRef} value={amount} onKeyDown={onKey} onChange={(e) => { const x = e.target.value.replace(/\D/g, ""); setAmount(x ? fmt(Number(x)) : ""); setErr(""); }}
          inputMode="numeric" placeholder="Summa" aria-label="Summa" data-testid="qe-amount" style={{ ...inp, fontWeight: 700, textAlign: "right", fontVariantNumeric: "tabular-nums" }} />
        <input value={note} onKeyDown={onKey} onChange={(e) => setNote(e.target.value)} placeholder="Izoh — nima uchun" aria-label="Izoh" data-testid="qe-note" style={inp} />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }} data-testid="qe-korxona">
        <span style={{ fontSize: 12, color: THEME.muted, marginRight: 2 }}>Korxona</span>
        {KORXONA.map(([k, l]) => chip(korxona === k, () => setKorxona(k), l, { key: k, "data-k": k }))}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} data-testid="qe-cats">
        {(allCats ? chips : chips.slice(0, 9).concat(cat && chips.indexOf(cat) >= 9 ? [cat] : [])).map((c) => chip(cat === c, () => { setCat(cat === c ? "" : c); setSub(""); setErr(""); }, <>{recent.includes(c) ? "★ " : ""}{c}</>, { key: c, "data-cat": c }))}
        {chips.length > 9 && <button type="button" onClick={() => setAllCats(!allCats)} data-testid="qe-cats-more"
          style={{ padding: "6px 11px", borderRadius: 999, border: `1px dashed ${THEME.border}`, background: "transparent", color: THEME.muted, fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>{allCats ? "Kamroq" : `Yana ${chips.length - 9}`}</button>}
      </div>
      {more && (
        <div data-testid="qe-more" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Sana" style={inp} data-testid="qe-date" />
          <select value={sub} onChange={(e) => setSub(e.target.value)} aria-label="Ichki tur" style={inp} disabled={!subs.length} data-testid="qe-sub">
            <option value="">{subs.length ? "Ichki tur" : "Ichki tur yo'q"}</option>{subs.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={orderId} onChange={(e) => setOrderId(e.target.value)} aria-label="Buyurtma" style={inp} data-testid="qe-order">
            <option value="">Buyurtmaga bog'lanmagan</option>{openOrders.map((o) => <option key={o.id} value={o.id}>{o.orderNumber || ""} · {o.customer || ""}</option>)}
          </select>
          <select value={empId} onChange={(e) => setEmpId(e.target.value)} aria-label="Xodim" style={inp} data-testid="qe-emp">
            <option value="">Xodim —</option>{(employees || []).filter((e) => !e.deletedAt && !e.archived).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button type="button" onClick={() => setMore(!more)} data-testid="qe-more-toggle" aria-expanded={more}
          style={{ border: 0, background: "none", color: THEME.muted, fontFamily: "inherit", fontSize: 12.5, fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4, padding: 0 }}>
          Batafsil <ChevronDown size={14} style={{ transform: more ? "rotate(180deg)" : "none" }} />
        </button>
        {err && <span data-testid="qe-err" style={{ fontSize: 12.5, color: THEME.rose }}>{err}</span>}
        <Button onClick={save} data-testid="qe-save" style={{ marginLeft: "auto" }}><Plus size={14} /> Rasxod</Button>
      </div>
    </Card>
  );
}
