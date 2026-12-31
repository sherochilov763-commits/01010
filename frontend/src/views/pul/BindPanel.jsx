// BindPanel.jsx — bog'lash oynasining pastki qismi: buyurtmalarni belgilash (bittasi — bog'lash, bir nechtasi — taqsimot),
// yangi buyurtma, chiqimda kategoriya. Kirim va rasxod uchun BITTA panel: o'zgartirish ikkalasida birga chiqadi.
import { Check, Plus, X } from "lucide-react";
import { C } from "../crm/chatPalette.js";
import { fmt } from "../../lib/format.js";

const num = (s) => Number(String(s ?? "").replace(/\D/g, "").slice(0, 12)) || 0;
const NAME = { UVIXPRINT: "UVIX", UVONYX: "ONYX" };

export function BindPanel({ t, isIn, rows, parts, rest, amtOf, toggle, typeAmt, search, setSearch, searching, setSearching, nf, setNf, newOpen, setNewOpen, addNew, dropNew, similar, takeSimilar, clientName,
  cats, cat, setCat, starred, proof, setProof, onZoom, summary, canGo, goLabel, go, clear, personal, busy, err, phone, hold, toClient, canHold }) {
  const btn = (on, extra = {}) => ({ border: `1px solid ${on ? C.blue : C.border}`, background: on ? `${C.blue}33` : C.hover, color: C.text, borderRadius: 9, padding: "7px 11px", minHeight: phone ? 40 : 34, fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", ...extra });
  const inp = { border: `1px solid ${C.border}`, background: C.bg, color: C.text, borderRadius: 8, padding: "8px 10px", fontSize: phone ? 16 : 13, fontFamily: "inherit", minWidth: 0, boxSizing: "border-box" };
  const total = t.amount || 1;
  return (
    <div data-testid="bind-actions" style={{ background: C.panel, borderTop: `1px solid ${C.border}`, display: "flex", flexDirection: "column", minHeight: 0, maxHeight: phone ? "none" : "62%", flexShrink: 0 }}>
      <div className="uvix-scroll" style={{ overflowY: phone ? "visible" : "auto", padding: "10px 14px 8px", display: "flex", flexDirection: "column", gap: 7 }}>
        {t.linked && (
          <div data-testid="bind-saved" style={{ display: "flex", alignItems: "center", gap: 10, background: `${C.green}26`, borderRadius: 10, padding: "6px 8px 6px 12px", fontSize: 13, fontWeight: 600 }}>
            <Check size={15} color={C.green} style={{ flexShrink: 0 }} /><span style={{ flex: 1, minWidth: 0 }}>Saqlangan{t.linked.parts.length ? ` · ${t.linked.parts.length} ta buyurtma` : " · umumiy rasxod"}{t.linked.cat ? ` · ${t.linked.cat}` : ""}</span>
            {(isIn || t.src === "card" || t.linked.parts.length > 0) && <button type="button" data-testid="bind-clear" onClick={clear} disabled={busy} style={btn(false)}>Yechish</button>}
          </div>
        )}
        {hold && (
          <div data-testid="bind-held" style={{ display: "flex", alignItems: "center", gap: 10, background: C.noteBg, borderRadius: 10, padding: "6px 8px 6px 12px", fontSize: 13 }}>
            <span style={{ flex: 1, minWidth: 0 }}><b>{hold.name}</b> mijozga bog'langan. Buyurtmalar → «Mijoz bo'yicha»da buyurtma kutmoqda.</span>
            <button type="button" data-testid="bind-held-off" onClick={() => toClient(true)} disabled={busy} style={btn(false)}>Yechish</button>
          </div>
        )}
        <div data-testid="bind-left" style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 12.5 }}>
          <b>{isIn ? "Qaysi buyurtmalarga" : "Qaysi buyurtmalar uchun"}</b>
          <span>{rest > 0 ? (isIn ? <b style={{ color: C.noteHead }}>Qoldi: {fmt(rest)}</b> : <>Umumiyga: <b>{fmt(rest)}</b></>) : <b style={{ color: C.green }}>To'liq bo'lindi</b>}</span>
        </div>
        <div aria-hidden="true" style={{ display: "flex", gap: 2, height: 7, borderRadius: 5, overflow: "hidden", background: C.hover, flexShrink: 0 }}>{parts.map((p, i) => <i key={p.id} style={{ width: `${(p.amount / total) * 100}%`, background: C.blue, opacity: i % 2 ? 0.6 : 1 }} />)}</div>
        {rows.map((r) => {
          const a = amtOf(r.id), on = a != null, off = !on && rest <= 0;
          return (
            <div key={r.id} data-bind-order={r.id} data-on={on ? "1" : "0"} style={{ display: "flex", alignItems: "center", gap: 10, border: `1px solid ${on ? C.blue : C.border}`, background: on ? `${C.blue}22` : "transparent", borderRadius: 10, padding: "6px 10px" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0, cursor: off ? "default" : "pointer", opacity: off ? 0.5 : 1 }}>
                <input type="checkbox" checked={on} disabled={off} onChange={() => (r.isNew ? dropNew(r.id) : toggle(r.id))} style={{ width: 18, height: 18, flexShrink: 0, margin: 0, accentColor: C.blue }} />
                <span style={{ minWidth: 0 }}><b style={{ display: "block", fontSize: 13, overflowWrap: "anywhere" }}>{r.title}</b><span style={{ display: "block", fontSize: 12, color: C.muted, overflowWrap: "anywhere" }}>{r.sub}</span></span>
              </label>
              {on && <input data-bind-amt={r.id} aria-label="Summa" inputMode="numeric" value={a ? fmt(a) : ""} onFocus={(e) => e.target.select()} onChange={(e) => typeAmt(r.id, num(e.target.value))} style={{ ...inp, width: 118, flexShrink: 0, textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }} />}
            </div>
          );
        })}
        {!rows.length && <span style={{ fontSize: 12.5, color: C.muted }}>{searching && search.trim().length > 1 ? "Topilmadi" : isIn ? "Qarzi bor buyurtma yo'q" : "Buyurtma tanlanmasa — «Umumiy» rasxod bo'ladi"}</span>}
        {searching && <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buyurtma raqami, mijoz yoki ish nomi" aria-label="Buyurtma qidirish" data-testid="bind-other-q" style={inp} />}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" data-testid="bind-other" aria-pressed={searching} onClick={() => { setSearching(!searching); setSearch(""); }} style={btn(searching)}>{isIn ? "Boshqa…" : "Buyurtma qo'shish…"}</button>
          {isIn && <button type="button" data-testid="bind-new-btn" aria-pressed={newOpen} disabled={rest <= 0} onClick={() => setNewOpen(!newOpen)} style={btn(newOpen, { borderStyle: "dashed", opacity: rest > 0 ? 1 : 0.45, cursor: rest > 0 ? "pointer" : "default" })}><Plus size={13} style={{ verticalAlign: -2 }} /> Yangi buyurtma</button>}
        </div>
        {isIn && newOpen && rest > 0 && (
          <div data-testid="bind-new" style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            {!clientName && <input value={nf.customer} onChange={(e) => setNf({ ...nf, customer: e.target.value })} placeholder="Mijoz ismi" aria-label="Mijoz ismi" style={{ ...inp, flex: "1 1 130px" }} data-testid="bind-new-customer" />}
            <input value={nf.title} onChange={(e) => setNf({ ...nf, title: e.target.value })} placeholder="Nima? masalan: Shisha fartuk 3 m" aria-label="Ish nomi" style={{ ...inp, flex: "2 1 170px" }} data-testid="bind-new-title" />
            <input value={nf.price} onChange={(e) => { const n = num(e.target.value); setNf({ ...nf, price: n ? fmt(n) : "" }); }} inputMode="numeric" placeholder="Narx" aria-label="Narx" style={{ ...inp, flex: "1 1 100px", textAlign: "right", fontWeight: 700 }} data-testid="bind-new-price" />
            <span style={{ display: "inline-flex", gap: 4 }}>{["UVIXPRINT", "UVONYX"].filter((k) => t.src !== "cash" || k === t.line).map((k) => <button key={k} type="button" data-line={k} aria-pressed={nf.line === k} onClick={() => setNf({ ...nf, line: k })} style={btn(nf.line === k)}>{NAME[k]}</button>)}</span>
            <button type="button" data-testid="bind-new-add" onClick={addNew} style={btn(false)}>Qo'shish</button>
            {similar.map((o) => (
              <div key={o.id} data-testid="bind-similar" role="status" style={{ flexBasis: "100%", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", background: C.noteBg, borderRadius: 9, padding: "7px 10px", fontSize: 12.5 }}>
                <span style={{ flex: "1 1 180px", minWidth: 0 }}><b>O'xshashi bor:</b> {o.orderNumber} · {o.customer} · {o.title || o.materialType || "buyurtma"} · {fmt(o.agreementUzs)}</span>
                <button type="button" onClick={() => takeSimilar(o)} style={btn(false)}>Shunga bog'lash</button>
              </div>
            ))}
          </div>
        )}
        {!isIn && <>
          {proof && (
            <div data-testid="bind-proof" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: C.green }}>
              <img src={proof} alt="Dalil" style={{ width: 34, height: 34, objectFit: "cover", borderRadius: 6, cursor: "zoom-in" }} onClick={() => onZoom(proof)} />
              🧾 Dalil sifatida biriktiriladi
              <button type="button" aria-label="Dalilni olib tashlash" onClick={() => setProof(null)} style={{ border: 0, background: "none", color: C.muted, cursor: "pointer", padding: 4 }}><X size={14} /></button>
            </div>
          )}
          <b style={{ fontSize: 12.5 }}>Nima uchun</b>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{cats.map((c) => <button key={c} type="button" data-bind-cat={c} aria-pressed={cat === c} onClick={() => setCat(c)} style={btn(cat === c)}>{starred(c) ? "★ " : ""}{c}</button>)}</div>
        </>}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "9px 14px", borderTop: `1px solid ${C.border}`, ...(phone ? { position: "sticky", bottom: 0, background: C.panel, paddingBottom: "calc(9px + env(safe-area-inset-bottom, 0px))" } : {}) }}>
        <span data-testid="bind-summary" style={{ flex: "1 1 200px", minWidth: 0, fontSize: 13 }}><b style={{ color: isIn ? C.green : C.red }}>{isIn ? "+" : "−"}{fmt(t.amount)}</b> <span style={{ color: C.muted }}>{summary}</span></span>
        {canHold && <button type="button" data-testid="bind-client" onClick={() => toClient(false)} disabled={busy} title="Buyurtma keyin ochiladi" style={btn(false)}>Faqat mijozga</button>}
        {t.src === "card" && !t.linked && <button type="button" data-testid="bind-personal" onClick={personal} disabled={busy} style={btn(false)}>Shaxsiy</button>}
        <button type="button" data-testid="bind-go" onClick={go} disabled={!canGo} style={btn(false, { background: C.blue, borderColor: C.blue, color: "#fff", padding: "10px 18px", fontSize: 14, opacity: canGo ? 1 : 0.45, cursor: canGo ? "pointer" : "default" })}>{busy ? "Saqlanmoqda…" : goLabel}</button>
        {err && <div role="alert" style={{ flexBasis: "100%", color: C.red, fontSize: 12.5 }}>{err}</div>}
      </div>
    </div>
  );
}
