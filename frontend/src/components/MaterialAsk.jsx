// MaterialAsk.jsx — to'lov buyurtmaga bog'langach «Materiali bormi?» (02.01.2027). Kassa botidagi savolning o'zi, qoidasi ham bitta (backend/order-material.js).
// Bor → nechi pul (yoki «Hali bilmayman»), Yo'q, Keyin aytaman. Ish to'xtamaydi: kichik karta, javob berilmasa material «kutilyapti» bo'lib qoladi.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { THEME } from "../theme.js";
import { fmt } from "../lib/format.js";
import { orderMoney } from "../lib/orderMoney.js";
import { saveOrderMaterial } from "../storage.js";

const dm = (d) => { const s = String(d || ""); return s.length >= 10 ? `${s.slice(8, 10)}.${s.slice(5, 7)}` : ""; };
export function MaterialAsk({ orders, transactions, onSaved, showToast }) {
  const [hold, setHold] = useState(0); // bog'lash oynasi ochiq: pullar ketma-ket bog'lanadi, savollar oyna yopilgach chiqadi
  const [ids, setIds] = useState([]), [sum, setSum] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState(""), box = useRef(null);
  useEffect(() => {
    const on = (e) => setIds((l) => [...l, ...e.detail.filter((id) => !l.includes(id))]);
    const onHold = (e) => setHold((n) => Math.max(0, n + e.detail));
    window.addEventListener("uvix:mat-ask", on); window.addEventListener("uvix:mat-hold", onHold);
    return () => { window.removeEventListener("uvix:mat-ask", on); window.removeEventListener("uvix:mat-hold", onHold); };
  }, []);
  // Eski ishlarning qarzi to'lansa so'ralmaydi (bot bilan bir xil: 45 kun)
  const from = new Date(Date.now() - 45 * 86400000).toISOString().slice(0, 10);
  const need = (o) => { const m = o && !o.deletedAt && String(o.date || "") >= from && orderMoney(o, { transactions }); return !!m && m.mat === "wait" && !m.has; };
  const open = ids.map((id) => orders.find((o) => o.id === id)).filter(need), o = open[0], id = o?.id;
  // So'rash kerak bo'lmaganlari ro'yxatda qolib, keyin kutilmaganda chiqib qolmasin
  useEffect(() => { setIds((l) => { const n = l.filter((x) => { const y = orders.find((z) => z.id === x); return !y || need(y); }); return n.length === l.length ? l : n; }); }, [ids, orders, transactions]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setSum(null); setErr(""); }, [id]);
  if (!o || hold) return null;
  const skip = () => setIds((l) => l.filter((x) => x !== id));
  async function put(body, text) {
    if (busy) return;
    setBusy(true); setErr("");
    try {
      const r = await saveOrderMaterial(id, { ...body, ask: true }); onSaved(r.order); skip();
      if (r.answered) { showToast?.(`Javob berilgan: ${r.answered}`); setBusy(false); return; }
      showToast?.(text, async () => { try { const u = await saveOrderMaterial(id, { state: "wait", seen: r.order.matAt }); onSaved(u.order); if (u.answered) showToast?.(`Bekor qilinmadi: ${u.answered}`); } catch (e) { showToast?.(e.message); } });
    } catch (e) { setErr(e.message || "Saqlanmadi"); }
    setBusy(false);
  }
  const btn = (main) => ({ flex: "1 1 92px", minHeight: 44, border: main ? 0 : `1px solid ${THEME.border2}`, borderRadius: 10, padding: "0 12px", background: main ? THEME.blueSolid : THEME.card, color: main ? "#fff" : THEME.text, fontFamily: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer" });
  const v = Number(String(sum || "").replace(/\D/g, "")) || 0;
  return createPortal(
    <div ref={box} role="dialog" aria-label="Materiali bormi?" data-testid="mat-ask" data-mat-order={id} style={{ position: "fixed", zIndex: 1400, left: "50%", transform: "translateX(-50%)", bottom: "calc(84px + env(safe-area-inset-bottom, 0px))", width: "min(400px, calc(100vw - 24px))", boxSizing: "border-box", background: THEME.card, color: THEME.text, border: `1px solid ${THEME.border2}`, borderRadius: 16, padding: 16, boxShadow: "0 12px 40px rgba(0,0,0,.22)" }}>
      <b style={{ display: "block", fontSize: 16, lineHeight: 1.3 }}>{sum === null ? "Materiali bormi?" : "Materialga nechi pul?"}</b>
      <div style={{ fontSize: 13, color: THEME.muted, margin: "3px 0 12px", overflowWrap: "anywhere" }}>{[o.customer, dm(o.date), o.title].filter(Boolean).join(" · ")}{open.length > 1 ? ` · yana ${open.length - 1} ta` : ""}</div>
      {sum === null ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button type="button" data-testid="mat-yes" onClick={() => setSum("")} style={btn(true)}>Bor</button>
          <button type="button" data-testid="mat-no" disabled={busy} onClick={() => put({ state: "none" }, "Material kerak emas deb belgilandi")} style={btn()}>Yo'q</button>
          <button type="button" data-testid="mat-later" onClick={skip} style={btn()}>Keyin aytaman</button>
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); if (v) put({ state: "sum", amount: v }, `Material ${fmt(v)} yozildi`); else setErr("Summani yozing yoki «Hali bilmayman»ni bosing"); }} style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <input autoFocus value={sum} onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, "")); setSum(n ? fmt(n) : ""); setErr(""); }} inputMode="numeric" maxLength={16} placeholder="masalan: 600 000" aria-label="Material summasi, so'm" data-testid="mat-sum" style={{ flex: "1 1 100%", minWidth: 0, height: 44, boxSizing: "border-box", border: `1px solid ${THEME.border2}`, borderRadius: 10, background: THEME.card, color: THEME.text, padding: "0 12px", fontFamily: "inherit", fontSize: 16, fontWeight: 600 }} />
          <button type="submit" data-testid="mat-save" disabled={busy} style={btn(true)}>Saqlash</button>
          <button type="button" data-testid="mat-unknown" disabled={busy} onClick={() => put({ state: "has" }, "Material bor, summasi kutilyapti")} style={btn()}>Hali bilmayman</button>
        </form>
      )}
      {err && <div role="alert" style={{ color: THEME.roseText, fontSize: 13, fontWeight: 600, marginTop: 8 }}>{err}</div>}
    </div>, document.body);
}
