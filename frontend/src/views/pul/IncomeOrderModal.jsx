// IncomeOrderModal.jsx — 213 (B-13, B-9, B-16, B-15): «Kirim» — bitta oyna.
// Yangi buyurtma: razmerlar (material · eni × bo'yi × dona) → m² → × narx ($ yoki so'm) → summa; olingan pul darhol kassaga (fakt).
// Mavjud buyurtma: faqat summa (qarz bilan to'ldirilgan) → fakt to'lov.
// Kassaga doim haqiqiy olingan pul yoziladi; kichik farq «Kurs farqi» bo'lib yopiladi (buyurtma summasi tuzatiladi, kassa emas).
import { useEffect, useMemo, useState } from "react";
import { Button, Modal, getInputStyle, useIsMobile } from "../../components/ui.jsx";
import { THEME } from "../../theme.js";
import { fmt, uid } from "../../lib/format.js";
import { orderDebt } from "../../lib/finance.js";
import { convertQuote, fetchSalesConfig } from "../../storage.js";

const WALLETS = [["naqd", "Naqd so'm"], ["usd", "Naqd $"], ["karta", "Karta"], ["bank", "Bank"]];
const num = (v) => Number(String(v ?? "").replace(/\s/g, "").replace(",", ".")) || 0;
const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
const m2s = (x) => String(r2(x)).replace(".", ",");
const lineOf = (o) => (o?.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT");
// Kurs farqi chegarasi: Sozlamalardagi foiz yoki so'm (qaysi katta); sukut — 2% / 20 000
const diffLimit = (total, cfg) => Math.max(Math.round((total * (cfg?.fxDiffPct ?? 2)) / 100), cfg?.fxDiffMin ?? 20000);

export function IncomeOrderModal({ line = "UVIXPRINT", wallet = "naqd", order: fixedOrder = null, orders = [], materials = [], onAddMaterial, onClose, onServerChange, onPay, onMore, onOther, showToast }) {
  const [mode, setMode] = useState(fixedOrder ? "old" : "new");
  const [w, setW] = useState(wallet);
  const [customer, setCustomer] = useState("");
  const [rows, setRows] = useState([{ id: uid(), m: "", w: "", h: "", n: "1" }]);
  const phone = useIsMobile();
  const [cur, setCur] = useState("usd");
  const [price, setPrice] = useState("");
  const [rate, setRate] = useState("");
  const [paid, setPaid] = useState("");
  const [orderId, setOrderId] = useState(fixedOrder?.id || "");
  const [q, setQ] = useState("");
  const [closeDiff, setCloseDiff] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [newMat, setNewMat] = useState(null); // { rowId, name }
  const [cfg, setCfg] = useState(null);
  const [actRow, setActRow] = useState(null); // material chipi shu qatorga qo'yiladi
  const [moreMat, setMoreMat] = useState(false);
  // 213 (B-16): eng ko'p ishlatiladigan materiallar birinchi
  const mats = useMemo(() => { const cnt = new Map(materials.map((m) => [m, 0])); for (const o of orders || []) { const t = String(o?.materialType || "").toLowerCase(); for (const m of materials) if (t && t.includes(m.toLowerCase())) cnt.set(m, cnt.get(m) + 1); } return [...materials].sort((a, b) => cnt.get(b) - cnt.get(a)); }, [materials, orders]);

  useEffect(() => { fetchSalesConfig().then((c) => { setCfg(c || null); if (c?.fx?.rate) setRate((r) => r || fmt(Math.round(c.fx.rate))); }).catch(() => {}); }, []);

  const area = useMemo(() => r2(rows.reduce((s, r) => s + (num(r.w) * num(r.h) * (num(r.n) || 1)) / 1e6, 0)), [rows]);
  const rt = num(rate) || 0;
  const pr = num(price);
  const totalUsd = cur === "usd" ? r2(area * pr) : 0;
  const totalUzs = cur === "usd" ? Math.round((area * pr * rt) / 1000) * 1000 : Math.round(area * pr);

  const lineOrders = useMemo(() => (orders || []).filter((o) => !o.deletedAt && lineOf(o) === line && orderDebt(o) > 0)
    .filter((o) => !q.trim() || `${o.orderNumber} ${o.customer} ${o.title || ""}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 40), [orders, line, q]);
  const sel = fixedOrder || (orders || []).find((o) => o.id === orderId) || null;
  const due = mode === "old" ? (sel ? orderDebt(sel) : 0) : totalUzs;
  useEffect(() => { if (mode === "old" && sel) { setW((x) => (x === "usd" ? "naqd" : x)); setPaid(fmt(orderDebt(sel))); } }, [mode, sel?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const isUsdW = w === "usd";
  const p = isUsdW ? Math.round(num(paid) * rt) : num(paid); // kassaga — so'mdagi qiymati (qarz uchun); $ — alohida hamyonda
  const usdExtra = isUsdW ? { cur: "usd", usd: r2(num(paid)), rate: rt } : null;
  const diff = due - p; // >0 — kam berdi, <0 — ko'p berdi
  const small = p > 0 && diff !== 0 && Math.abs(diff) <= diffLimit(due, cfg) && Math.abs(diff) >= 100;
  const canDiff = mode === "new" ? small : small && diff > 0; // mavjud buyurtmada ortiqchani hozircha yozmaymiz

  const setRow = (id, k, v) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [k]: v } : r)));
  const addRow = () => { const id = uid(); setRows((rs) => [...rs, { id, m: rs[rs.length - 1]?.m || "", w: "", h: "", n: "1" }]); setActRow(id); };

  async function save() {
    setErr(""); setBusy(true);
    try {
      if (mode === "old") {
        if (!sel) throw new Error("Buyurtmani tanlang");
        if (!(p > 0)) throw new Error("Summani kiriting");
        const amt = Math.min(p, orderDebt(sel));
        if (isUsdW && !(rt > 0)) throw new Error("Kursni kiriting");
        await onPay(sel, amt, isUsdW ? "naqd" : w, canDiff && closeDiff && diff > 0 ? diff : 0, usdExtra);
        showToast?.(`Kirim: ${fmt(p)} so'm → ${sel.orderNumber}`);
        onClose();
        return;
      }
      if (!customer.trim()) throw new Error("Mijoz ismini kiriting");
      if (!(area > 0)) throw new Error("Razmerlarni kiriting");
      if (!(pr > 0)) throw new Error("1 m² narxini kiriting");
      if ((cur === "usd" || isUsdW) && !(rt > 0)) throw new Error("Kursni kiriting");
      // Material bo'yicha guruhlab — har biri bitta «pechat» pozitsiyasi
      const groups = new Map();
      for (const r of rows) { const a = num(r.w), b = num(r.h); if (!(a > 0 && b > 0)) continue; const k = r.m || ""; if (!groups.has(k)) groups.set(k, []); groups.get(k).push({ w: Math.round(a), h: Math.round(b), n: Math.max(1, Math.round(num(r.n) || 1)) }); }
      const items = [...groups.entries()].map(([m, parts], i) => ({ id: `i${i + 1}`, kind: "pechat", name: m, calc: "m2", parts, cur, price: cur === "usd" ? r2(pr) : Math.round(pr) }));
      // Kassaga — haqiqiy summa. Kichik farq yopilsa — kelishilgan narx = olingan pul (farq buyurtmada «Kurs farqi» bo'lib ko'rinadi)
      const close = canDiff && closeDiff;
      const agreed = close ? { amount: p, cur: "uzs" } : undefined;
      const body = { customer: customer.trim(), subcategory: line, items, rate: cur === "usd" ? rt : undefined, agreed, materialTypeName: [...groups.keys()].filter(Boolean).join(", "),
        payments: p > 0 ? [{ amount: Math.min(p, close ? p : totalUzs), paymentType: isUsdW ? "naqd" : w, ...(usdExtra || {}) }] : [], fact: { by: w === "bank" ? "bank" : "cash" }, force: true, source: "Pul · Kirim",
        ...(close ? { fxDiff: -diff, note: `Kurs farqi ${diff > 0 ? "−" : "+"}${fmt(Math.abs(diff))} so'm (${cur === "usd" ? `$${String(totalUsd).replace(".", ",")} × ${fmt(rt)}` : "yaxlitlash"})` } : {}) };
      const r = await convertQuote(body);
      const o = r.order || r.orders?.[0];
      await onServerChange?.({ lead: r.lead, orders: o ? [o] : [] });
      showToast?.(`Buyurtma ${o?.orderNumber || ""} · kirim ${fmt(p)} so'm`);
      onClose();
    } catch (e) { setErr(e.message || "Saqlanmadi"); } finally { setBusy(false); }
  }

  const seg = (on, onClick, label, extra = {}) => (
    <button type="button" onClick={onClick} {...extra} style={{ border: 0, borderRadius: 8, padding: "6px 12px", fontFamily: "inherit", fontWeight: 600, fontSize: 13, cursor: "pointer", background: on ? THEME.card : "transparent", color: on ? THEME.text : THEME.muted, boxShadow: on ? THEME.shadowSm : "none" }}>{label}</button>
  );
  const chipS = (on) => ({ border: `1px solid ${on ? THEME.blue || THEME.violet : THEME.border2}`, background: on ? THEME.navActiveBg : THEME.card, color: on ? THEME.text : THEME.muted, borderRadius: 16, padding: "6px 12px", fontSize: 12.5, fontWeight: on ? 700 : 500, cursor: "pointer", fontFamily: "inherit" });
  const inp = { ...getInputStyle(), height: 36, minHeight: 36, padding: "0 8px", textAlign: "right", fontVariantNumeric: "tabular-nums" };
  const lbl = { fontSize: 11.5, fontWeight: 700, color: THEME.muted, letterSpacing: ".05em", margin: "14px 0 8px", display: "flex", justifyContent: "space-between" };

  return (
    <Modal title={fixedOrder ? `To'lov qabul qilish · ${fixedOrder.orderNumber}` : "Kirim"} onClose={onClose} width={540}>
      <div data-testid="income-order" style={{ display: "flex", flexDirection: "column" }}>
        {!fixedOrder && (
          <div style={{ display: "inline-flex", background: THEME.chip, borderRadius: 10, padding: 3, alignSelf: "flex-start" }}>
            {seg(mode === "new", () => setMode("new"), "Yangi buyurtma", { "data-io-mode": "new" })}
            {seg(mode === "old", () => setMode("old"), "Mavjud buyurtma", { "data-io-mode": "old" })}
            {onOther && seg(false, onOther, "Buyurtmasiz kirim", { "data-io-mode": "other" })}
          </div>
        )}

        {mode === "new" ? <>
          <div style={lbl}>MIJOZ</div>
          <input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Mijoz ismi" data-testid="io-customer" style={getInputStyle()} autoFocus />
          <div style={lbl}>PECHAT RAZMERLARI <span style={{ letterSpacing: 0, fontWeight: 500 }}>{rows.length} o'lcham · {m2s(area)} m²</span></div>
          {rows.map((r, i) => {
            const a = (num(r.w) * num(r.h) * (num(r.n) || 1)) / 1e6;
            const act = (actRow || rows[rows.length - 1].id) === r.id;
            const del = () => rows.length > 1 && setRows((rs) => rs.filter((x) => x.id !== r.id));
            if (phone) {
              // Telefon (yangi ko'rinish): o'lcham ikki qatorda — tepada material, pastda eni × bo'yi × soni
              const lab = (t) => <span style={{ display: "block", fontSize: 10.5, color: THEME.muted, margin: "0 0 3px 2px", whiteSpace: "nowrap" }}>{t}</span>;
              const pin = { ...inp, height: 42, fontSize: 15, padding: "0 9px" };
              return (
                <div key={r.id} data-io-row={i} style={{ border: `1px solid ${act ? THEME.blue || THEME.violet : THEME.border}`, borderRadius: 16, padding: "10px 11px", marginBottom: 8, background: THEME.card }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <button type="button" onClick={() => setActRow(r.id)} data-testid="io-mat" title="Material — pastdagi chipdan tanlang"
                      style={{ flex: 1, minWidth: 0, height: 40, borderRadius: 11, border: 0, background: THEME.chip, color: r.m ? THEME.text : THEME.muted, fontSize: 14, fontWeight: 700, fontFamily: "inherit", padding: "0 11px", cursor: "pointer", textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.m || "Material tanlang"}</button>
                    {i > 0 && r.m && r.m === rows[i - 1].m && <span style={{ fontSize: 10.5, fontWeight: 700, color: THEME.blue || THEME.violet, background: THEME.blueBg || THEME.chip, borderRadius: 6, padding: "2px 6px", whiteSpace: "nowrap" }}>oldingisidan</span>}
                    <button type="button" aria-label="O'chirish" onClick={del} disabled={rows.length < 2} style={{ width: 40, height: 40, borderRadius: 11, border: `1px solid ${THEME.border}`, background: "none", color: THEME.muted, cursor: rows.length > 1 ? "pointer" : "default", opacity: rows.length > 1 ? 1 : 0.4, flexShrink: 0 }}>✕</button>
                  </div>
                  <div style={{ display: "flex", alignItems: "flex-end", gap: 5, marginTop: 8 }}>
                    <label style={{ flex: 1, minWidth: 0 }}>{lab("Eni, mm")}<input value={r.w} onChange={(e) => setRow(r.id, "w", e.target.value.replace(/\D/g, ""))} placeholder="0" inputMode="numeric" data-testid="io-w" style={pin} /></label>
                    <span style={{ color: THEME.dim, paddingBottom: 12 }}>×</span>
                    <label style={{ flex: 1, minWidth: 0 }}>{lab("Bo'yi, mm")}<input value={r.h} onChange={(e) => setRow(r.id, "h", e.target.value.replace(/\D/g, ""))} placeholder="0" inputMode="numeric" data-testid="io-h" style={pin} /></label>
                    <span style={{ color: THEME.dim, paddingBottom: 12 }}>×</span>
                    <label style={{ flex: 0.6, minWidth: 0 }}>{lab("Soni")}<input value={r.n} onChange={(e) => setRow(r.id, "n", e.target.value.replace(/\D/g, ""))} inputMode="numeric" data-testid="io-n" style={pin} /></label>
                    <span style={{ flex: 0.75, minWidth: 0, textAlign: "right" }}>{lab("m²")}<b style={{ display: "block", height: 42, lineHeight: "42px", fontSize: 15, color: THEME.blue || THEME.violet, fontVariantNumeric: "tabular-nums" }}>{a > 0 ? m2s(a) : "—"}</b></span>
                  </div>
                </div>
              );
            }
            return (
              <div key={r.id} data-io-row={i} style={{ display: "grid", gridTemplateColumns: "104px 1fr 10px 1fr 10px 54px 62px 20px", gap: 6, alignItems: "center", marginBottom: 6, fontSize: 13 }}>
                <button type="button" onClick={() => setActRow(r.id)} data-testid="io-mat" title="Material — pastdagi chipdan tanlang"
                  style={{ height: 34, borderRadius: 8, border: `1px solid ${(actRow || rows[rows.length - 1].id) === r.id ? THEME.blue || THEME.violet : THEME.border2}`, background: THEME.navActiveBg, color: r.m ? THEME.text : THEME.muted, fontSize: 12.5, fontFamily: "inherit", padding: "0 6px", cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.m || "material"}</button>
                <input value={r.w} onChange={(e) => setRow(r.id, "w", e.target.value.replace(/\D/g, ""))} placeholder="Eni mm" inputMode="numeric" data-testid="io-w" style={inp} />
                <span style={{ color: THEME.dim, textAlign: "center" }}>×</span>
                <input value={r.h} onChange={(e) => setRow(r.id, "h", e.target.value.replace(/\D/g, ""))} placeholder="Bo'yi mm" inputMode="numeric" data-testid="io-h" style={inp} />
                <span style={{ color: THEME.dim, textAlign: "center" }}>×</span>
                <input value={r.n} onChange={(e) => setRow(r.id, "n", e.target.value.replace(/\D/g, ""))} inputMode="numeric" data-testid="io-n" style={inp} />
                <span style={{ color: THEME.muted, textAlign: "right", fontSize: 12, fontVariantNumeric: "tabular-nums" }}>{a > 0 ? `${m2s(a)} m²` : ""}</span>
                <button type="button" aria-label="O'chirish" onClick={() => rows.length > 1 && setRows((rs) => rs.filter((x) => x.id !== r.id))} style={{ border: 0, background: "none", color: THEME.dim, cursor: "pointer" }}>✕</button>
              </div>
            );
          })}
          <div data-testid="io-mats" style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", margin: "4px 0 6px" }}>
            <span style={{ fontSize: 11.5, color: THEME.muted }}>{rows.length > 1 ? `${rows.findIndex((x) => x.id === (actRow || rows[rows.length - 1].id)) + 1}-qator:` : "Material:"}</span>
            {(moreMat ? mats : mats.slice(0, 5)).map((m) => { const rr = rows.find((x) => x.id === (actRow || rows[rows.length - 1].id)); const on = rr?.m === m; return (
              <button key={m} type="button" data-io-matchip={m} onClick={() => rr && setRow(rr.id, "m", m)} style={chipS(on)}>{m}</button>); })}
            {mats.length > 5 && <button type="button" onClick={() => setMoreMat((v) => !v)} style={{ ...chipS(false), borderStyle: "dashed" }}>{moreMat ? "Kamroq" : `Yana ${mats.length - 5}…`}</button>}
            {onAddMaterial && (newMat ? (
              <input autoFocus value={newMat.name} onChange={(e) => setNewMat({ ...newMat, name: e.target.value })} placeholder="Yangi material, Enter" data-testid="io-newmat"
                onKeyDown={async (e) => { if (e.key === "Enter" && newMat.name.trim()) { const nm = newMat.name.trim(); try { await onAddMaterial(nm); } catch { /* keyin */ } const rid = actRow || rows[rows.length - 1].id; setRow(rid, "m", nm); setNewMat(null); } if (e.key === "Escape") setNewMat(null); }}
                onBlur={() => setNewMat(null)} style={{ ...getInputStyle(), height: 30, minHeight: 30, width: 170, padding: "0 8px", fontSize: 12.5 }} />
            ) : <button type="button" onClick={() => setNewMat({ name: "" })} data-testid="io-newmat-btn" style={{ ...chipS(false), borderStyle: "dashed" }}>＋ Yangi</button>)}
          </div>
          <button type="button" onClick={addRow} data-testid="io-add" style={phone ? { alignSelf: "stretch", height: 46, borderRadius: 14, border: `1.5px dashed ${THEME.border2 || THEME.border}`, background: "none", color: THEME.blue || THEME.violet, fontWeight: 700, fontSize: 14, cursor: "pointer", fontFamily: "inherit" } : { alignSelf: "flex-start", border: 0, background: "none", color: THEME.blue || THEME.violet, fontWeight: 600, fontSize: 13, cursor: "pointer", fontFamily: "inherit", padding: "2px 0" }}>＋ O'lcham{phone ? " qo'shish" : ""}</button>

          <div style={{ marginTop: 10, border: `1px solid ${THEME.border}`, borderRadius: 12, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8, fontSize: 13 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ color: THEME.muted }}>Narx 1 m²</span>
              <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.,\s]/g, ""))} placeholder={cur === "usd" ? "12" : "150 000"} inputMode="decimal" data-testid="io-price" style={{ ...inp, width: 110 }} />
                <span style={{ display: "inline-flex", background: THEME.chip, borderRadius: 9, padding: 3 }}>{seg(cur === "usd", () => setCur("usd"), "$", { "data-io-cur": "usd" })}{seg(cur === "uzs", () => setCur("uzs"), "so'm", { "data-io-cur": "uzs" })}</span>
              </span>
            </div>
            {(cur === "usd" || isUsdW) && (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ color: THEME.muted }}>Kurs <span style={{ color: THEME.green, fontSize: 11.5 }}>· Markaziy bank</span></span>
                <input value={rate} onChange={(e) => setRate(e.target.value.replace(/[^\d\s]/g, ""))} inputMode="numeric" data-testid="io-rate" style={{ ...inp, width: 110 }} />
              </div>
            )}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: `1px dashed ${THEME.border}`, paddingTop: 8 }}>
              <span style={{ color: THEME.muted }}>Buyurtma summasi</span>
              <span style={{ textAlign: "right" }}>
                <b data-testid="io-total" style={{ fontSize: 19, fontVariantNumeric: "tabular-nums" }}>{cur === "usd" ? `$${String(totalUsd).replace(".", ",")}` : `${fmt(totalUzs)} so'm`}</b>
                {cur === "usd" && <div style={{ fontSize: 12, color: THEME.muted, fontVariantNumeric: "tabular-nums" }}>{fmt(totalUzs)} so'm</div>}
              </span>
            </div>
          </div>
        </> : !fixedOrder && <>
          <div style={lbl}>BUYURTMA</div>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Qidirish: mijoz, raqam…" data-testid="io-q" style={getInputStyle()} />
          <div style={{ maxHeight: 200, overflowY: "auto", marginTop: 6, border: `1px solid ${THEME.border}`, borderRadius: 10 }}>
            {lineOrders.length === 0 ? <div style={{ padding: 12, color: THEME.muted, fontSize: 13 }}>Qarzi bor buyurtma topilmadi</div> : lineOrders.map((o) => (
              <button key={o.id} type="button" onClick={() => setOrderId(o.id)} data-io-order={o.orderNumber}
                style={{ width: "100%", display: "flex", justifyContent: "space-between", gap: 8, padding: "8px 12px", border: 0, borderTop: `1px solid ${THEME.border}`, background: o.id === orderId ? THEME.navActiveBg : "transparent", color: THEME.text, cursor: "pointer", fontFamily: "inherit", fontSize: 13, textAlign: "left" }}>
                <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}><b style={{ fontWeight: 600 }}>{o.customer}</b> <span style={{ color: THEME.muted }}>· {o.orderNumber}</span></span>
                <span style={{ color: THEME.rose, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{fmt(orderDebt(o))}</span>
              </button>
            ))}
          </div>
        </>}

        <div style={lbl}>OLINGAN PUL {mode === "old" && sel && <span style={{ letterSpacing: 0, fontWeight: 500 }}>qarz {fmt(orderDebt(sel))}</span>}</div>
        <input value={paid} onChange={(e) => { if (isUsdW) { setPaid(e.target.value.replace(/[^\d.,]/g, "")); return; } const x = e.target.value.replace(/\D/g, ""); setPaid(x ? fmt(Number(x)) : ""); }} inputMode={isUsdW ? "decimal" : "numeric"} placeholder={isUsdW ? "$0" : "0"} data-testid="io-paid"
          style={{ ...getInputStyle(), fontSize: 20, fontWeight: 800, textAlign: "right", fontVariantNumeric: "tabular-nums" }} />
        <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
          {WALLETS.map(([k, l]) => <button key={k} type="button" onClick={() => { if ((k === "usd") !== isUsdW) setPaid(""); setW(k); }} data-io-wallet={k} style={chipS(w === k)}>{l}</button>)}
          <span style={{ fontSize: 12, color: THEME.dim, alignSelf: "center" }}>{w === "karta" ? "karta xabari bilan o'zi bog'lanadi" : isUsdW ? (rt > 0 && num(paid) > 0 ? `= ${fmt(p)} so'm · Naqd $ hamyoniga` : "Naqd $ hamyoniga") : "kassaga darhol tushadi"}</span>
        </div>

        {mode === "old" && isUsdW && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 8, fontSize: 13 }}>
            <span style={{ color: THEME.muted }}>Kurs <span style={{ color: THEME.green, fontSize: 11.5 }}>· Markaziy bank</span></span>
            <input value={rate} onChange={(e) => setRate(e.target.value.replace(/[^\d\s]/g, ""))} inputMode="numeric" data-testid="io-rate2" style={{ ...inp, width: 110 }} />
          </div>
        )}
        {canDiff && (
          <div data-testid="io-diff" style={{ marginTop: 12, background: THEME.amberBg, borderRadius: 12, padding: "10px 12px", fontSize: 13 }}>
            Mijoz <b style={{ color: THEME.amber }}>{fmt(Math.abs(diff))} so'm {diff > 0 ? "kam" : "ko'p"}</b> berdi — kurs / yaxlitlash farqi.
            <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
              <button type="button" onClick={() => setCloseDiff(true)} data-io-diff="close" style={chipS(closeDiff)}>{diff > 0 ? "Farqni yopish — qarz 0" : "Summaga qo'shish"}</button>
              <button type="button" onClick={() => setCloseDiff(false)} data-io-diff="keep" style={chipS(!closeDiff)}>{diff > 0 ? "Qarz bo'lib qolsin" : "Bekor"}</button>
            </div>
          </div>
        )}
        {mode === "new" && p > totalUzs && !canDiff && totalUzs > 0 && <div style={{ marginTop: 8, fontSize: 12.5, color: THEME.rose }}>Olingan pul summadan ko'p — summani tekshiring</div>}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 6, marginTop: 12 }}>
          {[["Summa", fmt(mode === "new" && canDiff && closeDiff ? p : due), THEME.text], ["Olindi", fmt(p), THEME.green], ["Qarz", fmt(Math.max(0, (mode === "new" && canDiff && closeDiff) || (mode === "old" && canDiff && closeDiff) ? 0 : diff)), THEME.rose]].map(([l, v, c]) => (
            <div key={l} style={{ background: THEME.chip, borderRadius: 10, padding: "8px 10px" }}><div style={{ fontSize: 11, color: THEME.muted }}>{l}</div><b style={{ color: c, fontVariantNumeric: "tabular-nums" }}>{v}</b></div>
          ))}
        </div>
        {err && <div role="alert" style={{ color: THEME.rose, fontSize: 13, marginTop: 10 }}>{err}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
          {fixedOrder && onMore && <button type="button" onClick={onMore} style={{ marginRight: "auto", border: 0, background: "none", color: THEME.muted, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit", textDecoration: "underline" }}>Batafsil (bir nechta to'lov, sana)</button>}
          <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
          <Button onClick={save} disabled={busy} data-testid="io-save">{mode === "new" ? "Saqlash — buyurtma + kirim" : "Qabul qilindi"}</Button>
        </div>
      </div>
    </Modal>
  );
}
