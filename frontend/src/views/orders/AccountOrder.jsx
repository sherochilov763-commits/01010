// AccountOrder.jsx — «Mijoz bo'yicha»: akkaunt ichidagi bitta zakaz (tasdiqlangan chizma, 02.01.2027).
// Yopiq: rasm, sana va nom, pul bo'linishi, summa va qoldiq. Ochiq: to'lovlar, pul nimadan iborat, PRN fayllar — hammasi zakazga tortilgan.
// Nom, kelishilgan narx va 1 m² print narxi shu yerda yoziladi (faqat rahbar). Standart narx qo'yilmaydi.
import { useEffect, useRef, useState } from "react";
import { ChevronRight, Maximize2, Pencil } from "lucide-react";
import { THEME } from "../../theme.js";
import { fmt } from "../../lib/format.js";
import { orderDebt } from "../../lib/finance.js";
import { payLines } from "../../lib/orderPays.js";
import { autoName, isWork, orderLabel, workName } from "../../lib/orderName.js";
import { orderMoney } from "../../lib/orderMoney.js";
import { saveOrderMaterial, saveOrderMoney } from "../../storage.js";
import { ChalaTag, WorkThumb } from "./OrderBits.jsx";
import { m2Text, ripArea } from "./ripOrders.js";

export const PART = { print: "#1F5FD6", material: "#E08A1E", extra: "#1C9A50", over: "#DC2626" };
const WAIT = "repeating-linear-gradient(135deg, #EBC78F 0 5px, #FBF0DD 5px 10px)";
const amber = () => THEME.amberText || THEME.amber;
const dm = (d) => { const s = String(d || ""); return s.length >= 10 ? `${s.slice(8, 10)}.${s.slice(5, 7)}` : ""; };
const Tag = ({ children }) => <span style={{ borderRadius: 8, padding: "2px 9px", fontSize: 12.5, fontWeight: 600, background: THEME.amberBg, color: amber(), whiteSpace: "nowrap" }}>{children}</span>;
const Dot = ({ bg }) => <i style={{ display: "inline-block", width: 11, height: 11, borderRadius: 3, marginRight: 7, verticalAlign: -1, background: bg }} />;
const extraBg = (m) => (m.known && m.rest < 0 ? PART.over : m.done ? PART.extra : WAIT);

export function MoneyBar({ m, height = 10 }) {
  const l = [[m.print, PART.print], [m.material, PART.material], [m.brak, PART.over], [m.rest, extraBg(m)]].filter(([v]) => v > 0);
  return <span aria-hidden="true" data-money-bar style={{ display: "flex", gap: 2, height, borderRadius: height / 2, overflow: "hidden", background: THEME.chip }}>{l.map(([v, bg], i) => <i key={i} style={{ display: "block", flex: `${v} 0 0`, background: bg }} />)}</span>;
}

// Yozib, boshqa joyga o'tilsa yoki Enter bosilsa — saqlanadi; xato bo'lsa eski qiymat qaytadi
function NumBox({ value, onSave, label, decimal, width, testid }) {
  const show = (v) => (!v ? "" : decimal ? String(v).replace(".", ",") : fmt(v));
  const [t, setT] = useState(show(value)), [busy, setBusy] = useState(false), ref = useRef(null);
  useEffect(() => { setT(show(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const parse = (s) => (decimal ? Number(s.replace(",", ".").replace(/[^\d.]/g, "")) || 0 : Number(s.replace(/\D/g, "")) || 0);
  async function save() {
    const v = parse(t);
    if (v === (value || 0)) { setT(show(value)); return; }
    setBusy(true);
    if (!(await onSave(v))) setT(show(value));
    setBusy(false);
  }
  return <input ref={ref} value={t} disabled={busy} data-testid={testid} aria-label={label} placeholder="yozing" inputMode={decimal ? "decimal" : "numeric"} maxLength={16}
    onChange={(e) => { const v = e.target.value; setT(decimal ? v.replace(/[^\d.,]/g, "") : Number(v.replace(/\D/g, "")) ? fmt(Number(v.replace(/\D/g, ""))) : ""); }}
    onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); ref.current?.blur(); } if (e.key === "Escape") setT(show(value)); }}
    style={{ width, height: 42, boxSizing: "border-box", border: `1px solid ${THEME.border2}`, borderRadius: 9, background: THEME.card, color: THEME.text, padding: "0 10px", fontFamily: "inherit", fontSize: 16, fontWeight: 600, textAlign: "right", opacity: busy ? 0.6 : 1 }} />;
}

export function AccountOrder({ o, nth, day, nthOf, jobs, chala, chatId, splitIdx, transactions, mode, stage, selected, canMoney, canEdit, open, onToggle, onFull, onSaved, showToast }) {
  const cards = mode === "cards", m = orderMoney(o, { area: ripArea(jobs), transactions }), area = m.area, about = m.approx ? "taxminan " : "", debt = orderDebt(o), files = (jobs || []).filter(isWork), auto = autoName(jobs), name = workName(o, jobs);
  const [edit, setEdit] = useState(null);
  async function put(body) { try { onSaved((await saveOrderMoney(o.id, body)).order); return true; } catch (e) { showToast?.(e.message || "Saqlanmadi"); return false; } }
  async function mat(body) { try { onSaved((await saveOrderMaterial(o.id, body)).order); return true; } catch (e) { showToast?.(e.message || "Saqlanmadi"); return false; } }
  const link = { minHeight: 40, border: 0, background: "none", padding: "0 2px", color: THEME.blueText, fontFamily: "inherit", fontSize: 13.5, fontWeight: 600, cursor: "pointer" };
  const muted = { fontSize: 12.5, color: THEME.muted };
  const line = { display: "flex", gap: 8, alignItems: "baseline", justifyContent: "space-between", padding: "8px 0", borderTop: `1px solid ${THEME.border}`, fontSize: 14 };
  const sub = (t) => <small style={{ display: "block", ...muted }}>{t}</small>;
  const H = ({ children }) => <h3 style={{ margin: "4px 0 4px", fontSize: 13, fontWeight: 600, color: THEME.muted }}>{children}</h3>;
  const lines = payLines(o, splitIdx);
  // Bitta to'lov bir nechta zakazga bo'lingan: qolgani qaysi zakazga ketgani
  const others = (p) => { const l = p.split.ids.filter((id) => id !== o.id).map((id) => nthOf[id]); return l.length && l.every(Boolean) ? `${l.map((n) => `${n}-`).join(", ")}zakazga` : "boshqa zakazga"; };
  return (
    <div data-acc-order={o.orderNumber} style={{ borderTop: `1px solid ${THEME.border}`, background: selected ? THEME.navActiveBg : undefined }}>
      <div role="button" tabIndex={0} aria-expanded={open} data-order-row={o.orderNumber} className="uvix-row" onClick={onToggle} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(); } }}
        style={{ display: "grid", gridTemplateColumns: cards ? "16px 44px minmax(0, 1fr) auto" : mode === "compact" ? "18px 48px minmax(0, 1fr) 120px" : "18px 48px minmax(0, 1fr) 210px 130px", gap: cards ? 9 : 13, alignItems: "center", padding: cards ? "11px 12px" : "10px 18px 10px 30px", cursor: "pointer" }}>
        <ChevronRight size={16} color={THEME.muted} style={{ transform: open ? "rotate(90deg)" : "none", transition: "transform .16s" }} />
        <WorkThumb order={o} rip={jobs} chatId={chatId} size={cards ? 44 : 48} />
        <span style={{ minWidth: 0 }}>
          <b data-order-name style={{ display: "block", fontWeight: 600, fontSize: 15, lineHeight: 1.3, overflowWrap: "anywhere" }}>{orderLabel(o, jobs, { nth, day })}</b>
          <span style={{ ...muted, display: "flex", flexWrap: "wrap", gap: "2px 8px", alignItems: "center" }}>{[name ? `${nth}-zakaz` : "", files.length ? `${files.length} ta fayl` : "fayl hali chiqmagan", area ? about + m2Text(area) : "", stage].filter(Boolean).join(" · ")}{chala && <ChalaTag c={chala} />}</span>
        </span>
        {mode === "full" && (canMoney ? <MoneyBar m={m} /> : <span />)}
        <span style={{ textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}><b style={{ display: "block" }}>{m.sum ? fmt(m.sum) : "—"}</b><small data-order-debt style={{ fontSize: 12.5, color: !m.sum ? THEME.muted : debt > 0 ? THEME.rose : THEME.green }}>{!m.sum ? "narxi yo'q" : debt > 0 ? `qoldi ${fmt(debt)}` : "to'langan"}</small></span>
      </div>
      {open && <div data-order-body={o.orderNumber} style={{ padding: cards ? "2px 14px 16px" : "2px 18px 18px 48px" }}>
        {edit !== null ? (
          <form onSubmit={async (e) => { e.preventDefault(); const t = edit.trim(); if (await put({ title: t === auto ? "" : t })) setEdit(null); }} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", background: THEME.blueBg, borderRadius: 12, padding: 12, marginBottom: 8 }}>
            <input autoFocus value={edit} maxLength={100} onChange={(e) => setEdit(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setEdit(null); }} placeholder="Masalan: oshxona panel" aria-label="Ish nomi" data-testid="ao-name" style={{ flex: "1 1 200px", minWidth: 0, height: 42, boxSizing: "border-box", border: `1px solid ${THEME.border2}`, borderRadius: 9, background: THEME.card, color: THEME.text, padding: "0 11px", fontFamily: "inherit", fontSize: 16 }} />
            <button type="submit" data-testid="ao-name-save" style={{ height: 42, border: 0, borderRadius: 9, padding: "0 16px", background: THEME.blueSolid, color: "#fff", fontFamily: "inherit", fontWeight: 700, cursor: "pointer" }}>Saqlash</button>
            <button type="button" onClick={() => setEdit(null)} style={{ height: 42, border: 0, borderRadius: 9, padding: "0 14px", background: THEME.chip, color: THEME.text, fontFamily: "inherit", fontWeight: 600, cursor: "pointer" }}>Bekor</button>
            <span style={{ ...muted, flex: "1 1 100%" }}>Bo'sh qoldirsangiz, «{orderLabel({ ...o, title: "" }, jobs, { nth, day })}» turadi.</span>
          </form>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0 20px" }}>
            {canEdit && <button type="button" data-testid="ao-rename" onClick={() => setEdit(name)} style={{ minHeight: 42, border: 0, background: "none", padding: 0, color: THEME.blueText, fontFamily: "inherit", fontSize: 13.5, fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}><Pencil size={14} />{name ? "Nomini o'zgartirish" : "Nom berish"}</button>}
            <button type="button" data-open-order={o.orderNumber} onClick={onFull} style={{ minHeight: 42, border: 0, background: "none", padding: 0, color: THEME.blueText, fontFamily: "inherit", fontSize: 13.5, fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}><Maximize2 size={14} />To'liq ochish</button>
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: cards ? "minmax(0, 1fr)" : mode === "compact" || !canMoney ? "repeat(2, minmax(0, 1fr))" : "repeat(3, minmax(0, 1fr))", gap: "10px 26px", alignItems: "start" }}>
          <section data-ao="pays"><H>To'lovlar</H>
            {lines.length ? lines.map((p) => (
              <div key={p.id} data-pay-line={p.waiting ? "wait" : "ok"} style={line}><span>{p.name}{sub([p.day, p.waiting ? "tasdiqlanmagan, hisobga kirmaydi" : "", p.split ? `${fmt(p.split.total)} dan, qolgani ${others(p)}` : ""].filter(Boolean).join(" · "))}</span><b style={{ color: p.waiting ? amber() : THEME.greenText, whiteSpace: "nowrap" }}>{fmt(p.amount)}</b></div>
            )) : <div style={{ ...line, color: amber(), fontWeight: 600 }}>To'lov bog'lanmagan</div>}
            <div style={line}><span>Qoldi</span><b style={{ color: debt > 0 ? THEME.rose : THEME.green }}>{m.sum ? fmt(debt) : "—"}</b></div>
          </section>
          {canMoney && <section data-ao="money"><H>Pul nimadan iborat</H>
            <div style={{ ...line, alignItems: "center" }}><span>Kelishilgan narx</span>{canEdit ? <NumBox testid="ao-price" label="Kelishilgan narx, so'm" value={m.sum} width={142} onSave={(v) => put({ price: v })} /> : <b>{m.sum ? fmt(m.sum) : "—"}</b>}</div>
            <div style={{ ...line, alignItems: "center" }}><span>1 m² print narxi, $</span>{canEdit ? <NumBox testid="ao-rate" label="1 m² print narxi, dollar" decimal value={m.rate} width={92} onSave={(v) => put({ rate: v || null })} /> : <b>{m.rate ? String(m.rate).replace(".", ",") : "—"}</b>}</div>
            {(!m.real || m.est > 0) && <div style={{ ...line, alignItems: "center" }}><span>Taxminiy kvadrat, m²{sub(m.real ? <span data-ao-diff>taxmin {m2Text(m.est)}, aniq {m2Text(area)}, farqi {m.diff > 0 ? "+" : m.diff < 0 ? "−" : ""}{m2Text(Math.abs(m.diff))}</span> : "fayl bog'lansa, aniq kvadrati o'tadi")}</span>{canEdit ? <NumBox testid="ao-area" label="Taxminiy kvadrat, m²" decimal value={m.est} width={92} onSave={(v) => put({ area: v || null })} /> : <b>{m.est ? m2Text(m.est) : "—"}</b>}</div>}
            <div style={line}><span><Dot bg={PART.print} />Print{sub(!area ? "fayl bog'lansa yoki taxmin yozilsa hisoblanadi" : m.rate ? `${about}${m2Text(area)} × $${String(m.rate).replace(".", ",")} × ${fmt(m.usd)}` : about + m2Text(area))}</span>{!area ? <Tag>fayl kutilyapti</Tag> : !m.rate ? <Tag>narx kerak</Tag> : <b data-ao-print style={{ whiteSpace: "nowrap" }}>{about && <small style={{ ...muted, fontWeight: 400 }}>{about}</small>}{fmt(m.print)}</b>}</div>
            <div data-ao-mat={m.mat} style={{ ...line, flexWrap: "wrap", alignItems: canEdit && !m.linked ? "center" : "baseline" }}><span><Dot bg={PART.material} />Material{sub(m.linked ? "bog'langan rasxoddan" : m.mat === "none" ? "bizniki kerak emas" : m.mat === "set" ? "qo'lda yozilgan" : m.has ? "bor, summasi kutilyapti" : canEdit ? "bormi?" : "olinganda bot so'raydi")}</span>
              {m.linked || !canEdit ? (m.mat === "wait" ? <Tag>kutilyapti</Tag> : <b data-ao-material>{fmt(m.material)}</b>)
                : m.mat === "none" ? <button type="button" data-testid="ao-mat-wait" onClick={() => mat({ state: "wait" })} style={link}>Qaytarish</button>
                : m.has || m.mat === "set" ? <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}><button type="button" data-testid="ao-mat-no" onClick={() => mat({ state: "none" })} style={link}>Yo'q</button><NumBox testid="ao-mat-sum" label="Material summasi, so'm" value={m.material} width={126} onSave={(v) => mat(v ? { state: "sum", amount: v } : { state: "has" })} /></span>
                : <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}><Tag>kutilyapti</Tag><button type="button" data-testid="ao-mat-yes" onClick={() => mat({ state: "has" })} style={link}>Bor</button><button type="button" data-testid="ao-mat-no" onClick={() => mat({ state: "none" })} style={link}>Yo'q</button></span>}</div>
            {m.brak > 0 && <div style={line}><span><Dot bg={PART.over} />Brak</span><b style={{ color: THEME.rose }}>{fmt(m.brak)}</b></div>}
            <div style={line}><span><Dot bg={extraBg(m)} />Qo'shimcha pul</span>{m.known ? <b data-ao-extra style={{ color: m.rest < 0 ? THEME.rose : m.done ? THEME.greenText : THEME.text, whiteSpace: "nowrap" }}>{m.done ? "" : <small style={{ ...muted, fontWeight: 400 }}>{m.mat === "wait" ? "ko'pi bilan " : "taxminan "}</small>}{fmt(m.rest)}</b> : <small style={muted}>hali aniq emas</small>}</div>
          </section>}
          <section data-ao="files"><H>PRN fayllar</H>
            {files.length ? files.map((j) => (
              <div key={j.id} data-ao-file={j.id} style={{ ...line, alignItems: "center", justifyContent: "flex-start", gap: 10 }}>
                <span style={{ width: 42, height: 42, borderRadius: 8, flexShrink: 0, background: `${THEME.chip} center/cover no-repeat`, backgroundImage: j.thumb ? `url("${j.thumb}")` : undefined }} />
                <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere", fontSize: 13.5 }}>{j.name}{sub(`${dm(j.at)}${j.w ? `, ${fmt(j.w)} × ${fmt(j.h)} mm` : ""}`)}</span>{j.m2 > 0 && <b style={{ whiteSpace: "nowrap", fontSize: 13.5 }}>{m2Text(j.m2)}</b>}
              </div>
            )) : <div style={line}><span>Hali chiqmagan{sub("RIP Arxivda bog'lansa, shu yerga tushadi")}</span></div>}
          </section>
        </div>
      </div>}
    </div>
  );
}
