// QuickEntry.jsx — 201: Pul → «＋ Kirim» / «− Rasxod» ixcham oynasi (o'ngdan chiqadi).
// Doim ochiq «Tez rasxod» paneli o'rniga. Naqd hamyon uchun: hamyon tanlangan keladi, oxirgi kategoriyalar,
// rasxodni ixtiyoriy ravishda buyurtmaga (xarajati) bog'lash; kirimda — qarzdor buyurtmalar (summasi mos kelgani tepada) yoki «Boshqa kirim».
// Saqlash ilovaning odatdagi yo'llari bilan (onSaveTx / onAddPayment / onIncome) — holat darhol yangilanadi, «↩ Bekor qilish» bor.
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Link2, Search, X } from "lucide-react";
import { THEME } from "../../theme.js";
import { fmt } from "../../lib/format.js";
import { orderDebt } from "../../lib/finance.js";
import { recentCats } from "./QuickExpense.jsx";

const SH = { UVIXPRINT: "UVIX", UVONYX: "ONYX" };
const lineOf = (o) => (o?.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT");
const num = (v) => Number(String(v || "").replace(/[^\d]/g, "")) || 0;
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export function QuickEntry({ mode: mode0 = "out", line: line0, lines = ["UVIXPRINT"], categories = {}, transactions = [], orders = [], currentUser, onClose, onSaved,
  onSaveTx, onAddPayment, onIncome }) {
  const [mode, setMode] = useState(mode0);
  const [line, setLine] = useState(lines.includes(line0) ? line0 : lines[0]);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [cat, setCat] = useState("");
  const [sub, setSub] = useState("");
  const [common, setCommon] = useState(false); // umumiy xarajat (qaysi kassadan to'langani — shu hamyon)
  const [q, setQ] = useState("");
  const [orderId, setOrderId] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const amtRef = useRef(null);
  useEffect(() => { amtRef.current?.focus(); }, [mode]);
  useEffect(() => { setOrderId(""); setQ(""); setErr(""); }, [mode]);
  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") { e.preventDefault(); onClose(); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [onClose]);

  const n = num(amount);
  const isOut = mode === "out";
  const recent = useMemo(() => recentCats(transactions, 5), [transactions]);
  const allCats = Object.keys(categories || {}).filter((c) => c !== "Shaxsiy");
  const chips = [...recent, ...allCats.filter((c) => !recent.includes(c))].slice(0, 6);
  const subs = (categories?.[cat] || []).filter(Boolean);
  useEffect(() => { setSub(subs[0] || ""); }, [cat]); // eslint-disable-line react-hooks/exhaustive-deps

  // Buyurtmalar: kirimda — shu kassaning qarzdorlari (summasi aynan teng — tepada); rasxodda — qidiruv bo'yicha
  const pool = useMemo(() => (orders || []).filter((o) => o && !o.deletedAt && lineOf(o) === line), [orders, line]);
  const debtors = useMemo(() => pool.map((o) => ({ o, due: Math.round(orderDebt(o)) })).filter((x) => x.due > 0), [pool]);
  const ql = q.trim().toLowerCase();
  const match = (o) => !ql || `${o.orderNumber || ""} ${o.customer || ""} ${o.title || ""}`.toLowerCase().includes(ql);
  const inList = useMemo(() => debtors.filter((x) => match(x.o))
    .sort((a, b) => (n && (a.due === n) !== (b.due === n) ? (a.due === n ? -1 : 1) : String(b.o.date || "").localeCompare(String(a.o.date || "")))).slice(0, 6), [debtors, ql, n]); // eslint-disable-line react-hooks/exhaustive-deps
  const outList = useMemo(() => (ql ? pool.filter(match).slice(0, 5) : []), [pool, ql]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = orderId ? pool.find((o) => o.id === orderId) : null;
  const chosenDue = chosen ? Math.round(orderDebt(chosen)) : 0;

  const canSave = n > 0 && !busy && (isOut ? !!cat : true) && !(mode === "in" && chosen && n > chosenDue);
  async function save() {
    if (!canSave) return;
    setBusy(true); setErr("");
    const who = currentUser?.name || "";
    const at = new Date().toISOString();
    try {
      if (isOut) {
        const tx = { id: uid(), type: "chiqim", date: todayStr(), amount: n, paymentType: "naqd", category: cat, subcategory: sub || cat,
          line: chosen ? lineOf(chosen) : common ? "common" : line, ...(common && !chosen ? { paidFrom: line } : {}), ...(chosen ? { relatedOrderId: chosen.id, paidFrom: line } : {}),
          note: note.trim(), createdBy: who, createdAt: at, source: "pul" };
        await onSaveTx(tx);
        onSaved({ kind: "out", id: tx.id, amount: n, label: `${[cat, sub && sub !== cat ? sub : ""].filter(Boolean).join(" / ")}${chosen ? ` · ${chosen.orderNumber}` : ""}` });
      } else if (chosen) {
        const p = { id: uid(), amount: n, date: todayStr(), paymentType: "naqd", comment: note.trim() || "Pul · Naqd", createdBy: who, createdAt: at, fact: { by: "cash", via: "pul", at, who } };
        await onAddPayment(chosen.id, [p]);
        onSaved({ kind: "pay", id: p.id, orderId: chosen.id, amount: n, label: `${chosen.orderNumber} · ${chosen.customer || ""}` });
      } else {
        const rec = { id: uid(), kind: "income", date: todayStr(), to: { line, type: "naqd" }, amount: n, note: note.trim() || "Boshqa kirim", via: "app", createdBy: who, createdAt: at };
        await onIncome(rec);
        onSaved({ kind: "inc", id: rec.id, amount: n, label: rec.note });
      }
    } catch (e) { setErr(e?.message || "Saqlanmadi"); setBusy(false); }
  }

  const accent = isOut ? THEME.rose : THEME.greenText;
  const lab = { fontSize: 11.5, fontWeight: 600, color: THEME.muted, margin: "12px 0 6px" };
  const chip = (on, extra = {}) => ({ border: `1px solid ${on ? THEME.text : THEME.border}`, background: on ? THEME.text : "transparent", color: on ? THEME.card : THEME.text, borderRadius: 999, padding: "5px 11px", fontFamily: "inherit", fontSize: 12.5, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap", ...extra });
  const inp = { width: "100%", boxSizing: "border-box", background: THEME.isDark ? "rgba(0,0,0,.25)" : THEME.surface, border: `1px solid ${THEME.border}`, borderRadius: 10, padding: "9px 11px", color: THEME.text, fontFamily: "inherit", fontSize: 14, outline: "none" };
  const row = (o, right, on) => (
    <button key={o.id} type="button" onClick={() => setOrderId(on ? "" : o.id)} data-qe-order={o.id} aria-pressed={on}
      style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", textAlign: "left", border: `1px solid ${on ? THEME.blue : THEME.border}`, background: on ? THEME.blueBg : "transparent", borderRadius: 10, padding: "7px 10px", fontFamily: "inherit", color: THEME.text, cursor: "pointer", fontSize: 13 }}>
      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}><b style={{ fontWeight: 600 }}>{o.orderNumber}</b> · {o.customer}</span>
      {right}
    </button>
  );

  return (
    <div data-testid="quick-entry" role="dialog" aria-label={isOut ? "Rasxod" : "Kirim"}
      onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && e.target.tagName !== "TEXTAREA") { e.preventDefault(); save(); } }}
      style={{ position: "fixed", top: 84, right: 20, zIndex: 70, width: 380, maxWidth: "calc(100vw - 24px)", maxHeight: "calc(100vh - 104px)", overflowY: "auto",
        background: THEME.isDark ? "#172133" : THEME.card, border: `1px solid ${THEME.isDark ? "#33456a" : THEME.border}`, borderRadius: 18, padding: 16, boxShadow: "0 24px 60px rgba(0,0,0,.35)", fontFamily: THEME.font, color: THEME.text }} className="uvix-scroll">
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div role="tablist" style={{ display: "inline-flex", background: THEME.chip, borderRadius: 11, padding: 3 }}>
          {[["out", "Rasxod", ArrowUpRight, THEME.rose], ["in", "Kirim", ArrowDownLeft, THEME.greenText]].map(([k, l, I, c]) => (
            <button key={k} type="button" role="tab" aria-selected={mode === k} data-qe-mode={k} onClick={() => setMode(k)}
              style={{ border: 0, borderRadius: 9, padding: "6px 13px", display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer", background: mode === k ? THEME.card : "transparent", color: mode === k ? c : THEME.muted, boxShadow: mode === k ? THEME.shadowSm : "none" }}>
              <I size={14} strokeWidth={2.4} />{l}
            </button>
          ))}
        </div>
        <span style={{ flex: 1 }} />
        <button type="button" onClick={onClose} aria-label="Yopish" data-testid="qe-close" style={{ width: 32, height: 32, borderRadius: 9, border: `1px solid ${THEME.border}`, background: "transparent", color: THEME.muted, display: "grid", placeItems: "center", cursor: "pointer" }}><X size={16} /></button>
      </div>

      <div style={lab}>Hamyon</div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {lines.map((l) => <button key={l} type="button" data-qe-line={l} onClick={() => { setLine(l); setOrderId(""); }} style={chip(line === l)}>💵 Naqd {SH[l]}</button>)}
      </div>

      <div style={lab}>Summa</div>
      <input ref={amtRef} data-testid="qe-amount" inputMode="numeric" value={amount} placeholder="0" onChange={(e) => { const x = num(e.target.value); setAmount(x ? fmt(x) : ""); }}
        style={{ ...inp, fontSize: 24, fontWeight: 800, textAlign: "right", color: n ? accent : THEME.text, fontVariantNumeric: "tabular-nums" }} />
      <input data-testid="qe-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={isOut ? "Izoh — nima uchun" : "Izoh (ixtiyoriy)"} style={{ ...inp, marginTop: 8 }} />

      {isOut ? <>
        <div style={lab}>Kategoriya{recent.length ? " · oxirgilar" : ""}</div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {chips.map((c) => <button key={c} type="button" data-qe-cat={c} onClick={() => setCat(c)} style={chip(cat === c)}>{c}</button>)}
          {allCats.length > chips.length && (
            <select value={chips.includes(cat) ? "" : cat} onChange={(e) => e.target.value && setCat(e.target.value)} data-testid="qe-cat-more" style={{ ...chip(!!cat && !chips.includes(cat)), appearance: "auto", paddingRight: 6 }}>
              <option value="">Yana…</option>{allCats.filter((c) => !chips.includes(c)).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
        </div>
        {subs.length > 1 && <select value={sub} onChange={(e) => setSub(e.target.value)} data-testid="qe-sub" style={{ ...inp, marginTop: 8 }}>{subs.map((s) => <option key={s} value={s}>{s}</option>)}</select>}
        {!chosen && <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, fontSize: 12.5, color: THEME.muted, cursor: "pointer" }}>
          <input type="checkbox" checked={common} onChange={(e) => setCommon(e.target.checked)} data-testid="qe-common" style={{ accentColor: THEME.blue }} /> Umumiy xarajat (ikkala korxonaga)
        </label>}
        <div style={lab}><Link2 size={11} style={{ verticalAlign: -1 }} /> Buyurtmaga (ixtiyoriy) — uning xarajati bo'ladi</div>
        {chosen ? row(chosen, <X size={14} color={THEME.muted} />, true) : <>
          <div style={{ position: "relative" }}><Search size={14} style={{ position: "absolute", left: 10, top: 11, color: THEME.muted }} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="UV-… yoki mijoz" data-testid="qe-order-q" style={{ ...inp, paddingLeft: 30 }} /></div>
          {outList.length > 0 && <div style={{ display: "flex", flexDirection: "column", gap: 5, marginTop: 6 }}>{outList.map((o) => row(o, null, false))}</div>}
        </>}
      </> : <>
        <div style={lab}>Kimdan · qarzdor buyurtmalar{n ? " (summasi mos — tepada)" : ""}</div>
        <div style={{ position: "relative", marginBottom: 6 }}><Search size={14} style={{ position: "absolute", left: 10, top: 11, color: THEME.muted }} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Qidirish: UV-… yoki mijoz" data-testid="qe-order-q" style={{ ...inp, paddingLeft: 30 }} /></div>
        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          {inList.map(({ o, due }) => row(o, <span style={{ fontSize: 12, fontWeight: 700, color: n && due === n ? THEME.greenText : THEME.muted, whiteSpace: "nowrap" }}>{n && due === n ? "✓ " : ""}qarz {fmt(due)}</span>, orderId === o.id))}
          {inList.length === 0 && <div style={{ fontSize: 12.5, color: THEME.muted }}>{ql ? "Topilmadi" : "Qarzdor buyurtma yo'q"}</div>}
        </div>
        <div style={{ fontSize: 12, color: THEME.muted, marginTop: 8 }}>{chosen ? "Buyurtma to'lovi bo'lib yoziladi (kassaga fakt bilan)." : "Buyurtma tanlanmasa — «Boshqa kirim»; keyin «Bog'lash» bilan joyiga qo'yasiz."}</div>
        {chosen && n > chosenDue && <div style={{ fontSize: 12.5, color: THEME.rose, marginTop: 6 }}>Summa qarzdan ({fmt(chosenDue)}) ko'p</div>}
      </>}

      {err && <div style={{ fontSize: 12.5, color: THEME.rose, marginTop: 10 }}>{err}</div>}
      <button type="button" onClick={save} disabled={!canSave} data-testid="qe-save"
        style={{ marginTop: 14, width: "100%", height: 42, border: 0, borderRadius: 12, fontFamily: "inherit", fontSize: 14, fontWeight: 800, cursor: canSave ? "pointer" : "default",
          background: canSave ? accent : THEME.chip, color: canSave ? "#fff" : THEME.muted, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
        {isOut ? `Rasxodni saqlash${n ? ` · −${fmt(n)}` : ""}` : `Kirimni saqlash${n ? ` · +${fmt(n)}` : ""}`}<span style={{ fontSize: 11, opacity: 0.75, fontWeight: 600 }}>↵</span>
      </button>
      <div style={{ fontSize: 11, color: THEME.muted, textAlign: "center", marginTop: 8 }}>Enter — saqlash · Esc — yopish</div>
    </div>
  );
}
