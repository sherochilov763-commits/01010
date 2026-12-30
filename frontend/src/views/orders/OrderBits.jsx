// OrderBits.jsx — 218: buyurtma qatori va kartasi bo'laklari: ish rasmi, mas'ul belgisi, «Chop etilgan ish» (RIP Arxivdan)
import { useState } from "react";
import { Link2, X } from "lucide-react";
import { Avatar } from "../../components/ui.jsx";
import { OrderThumb, coverOf, orderTitle } from "../../components/OrderVisual.jsx";
import { setRipChala, unlinkRipJob } from "../../storage.js";
import { THEME } from "../../theme.js";
import { RipPicker } from "./RipPicker.jsx";
import { m2Text, ripArea, ripCover } from "./ripOrders.js";

// Rasm tartibi: RIP Arxivdagi haqiqiy ish → buyurtma fotosi → mijozning Telegram rasmi (tone — material rangi, jadval uchun)
export function WorkThumb({ order, rip, chatId, size = 44, tone = false }) {
  const c = ripCover(rip);
  const [bad, setBad] = useState(null);
  if (c && bad !== c.thumb) return (
    <span data-thumb="rip" style={{ width: size, height: size, borderRadius: Math.round(size * 0.24), flexShrink: 0, overflow: "hidden", background: THEME.chip, display: "block" }}>
      <img src={c.thumb} alt="" loading="lazy" decoding="async" onError={() => setBad(c.thumb)} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
    </span>
  );
  if (tone || coverOf(order)) return <OrderThumb order={order} size={size} />;
  return <Avatar name={order.customer || orderTitle(order)} size={size} chatId={chatId} />;
}
export function WhoDot({ who, size = 26 }) {
  const t = who ? `${who.role}: ${who.name}` : "Mas'ul yo'q";
  return <span data-who={who?.name || ""} title={t} aria-label={t} role="img" style={{ width: size, height: size, borderRadius: "50%", flexShrink: 0, display: "grid", placeItems: "center", fontSize: size < 24 ? 9 : 10.5, fontWeight: 700, background: who ? THEME.chip : "transparent", color: THEME.muted, border: who ? 0 : `1px dashed ${THEME.border2}` }}>{who ? who.name.split(/\s+/).map((x) => x[0]).join("").slice(0, 2).toUpperCase() : "?"}</span>;
}

// «Chala» — hamma fayli hali chop etilmagan: soni ma'lum bo'lsa «Chala 3/5»
export const ChalaTag = ({ c }) => (c ? <span data-chala title="Hamma fayli hali chop etilmagan" style={{ fontSize: 11, fontWeight: 700, padding: "1px 7px", borderRadius: 6, background: THEME.amberBg, color: THEME.amberText || THEME.amber, whiteSpace: "nowrap", flexShrink: 0 }}>Chala{c.total ? ` ${c.have}/${c.total}` : ""}</span> : null);

const when = (j) => `${String(j.at).slice(8, 10)}.${String(j.at).slice(5, 7)} ${String(j.at).slice(11, 16)}`;
const size = (j) => (j.w ? `${j.w} × ${j.h} mm` : "o'lchamsiz");
const mark = (j) => (j.qayta ? "Qayta RIP" : j.brak ? "Brak" : j.namuna ? "Namuna" : "");
export const cardS = (tone) => ({ border: `1px solid ${tone === "warn" ? `${THEME.amber}66` : tone === "ok" ? `${THEME.green}55` : THEME.border}`, borderRadius: 12, padding: "12px 13px", marginTop: 12 });
export const cardH = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 13, fontWeight: 600, color: THEME.muted };
export const tagS = (tone) => ({ fontSize: 11.5, fontWeight: 700, borderRadius: 99, padding: "2px 9px", whiteSpace: "nowrap", background: tone === "ok" ? THEME.greenBg : THEME.amberBg, color: tone === "ok" ? THEME.greenText : THEME.amberText || THEME.amber });
export const wideBtn = (tone) => ({ width: "100%", minHeight: 38, marginTop: 10, borderRadius: 10, border: `1px solid ${tone === "warn" ? `${THEME.amber}66` : THEME.border2}`, background: tone === "warn" ? THEME.amberBg : THEME.card, color: tone === "warn" ? THEME.amberText || THEME.amber : THEME.text, fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 7 });

export function RipCard({ order, jobs = [], canLink, chatId, onChanged, chala = null }) {
  const [pick, setPick] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(0);
  if (!jobs.length && !canLink) return null;
  const mini = (tone) => ({ minHeight: 32, borderRadius: 9, padding: "0 11px", border: tone ? 0 : `1px solid ${THEME.border2}`, background: tone ? THEME.greenSolid : THEME.card, color: tone ? "#fff" : THEME.text, font: "inherit", fontSize: 12.5, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" });
  const all = chala?.total && chala.have >= chala.total;
  async function setCh(v) { setBusy(-1); setErr(""); try { await setRipChala(order.id, v); await onChanged?.(); } catch (e) { setErr(e.message); } setBusy(0); }
  async function off(id) { setBusy(id); setErr(""); try { await unlinkRipJob(id); await onChanged?.(); } catch (e) { setErr(e.message); } setBusy(0); }
  return (
    <div data-testid="order-rip" style={cardS(jobs.length ? "ok" : "warn")}>
      <div style={cardH}><span>Chop etilgan ish</span><span data-testid="order-rip-sum" style={{ fontWeight: 600, fontSize: 12.5 }}>{jobs.length ? `${jobs.length} ta fayl · ${m2Text(ripArea(jobs))}` : "RIP Arxivdan"}</span></div>
      {jobs.map((j) => (
        <div key={j.id} data-rip-job={j.id} style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
          <span style={{ width: 64, height: 48, borderRadius: 8, flexShrink: 0, background: `${THEME.chip} center/cover no-repeat`, backgroundImage: j.thumb ? `url("${j.thumb}")` : undefined }} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <b style={{ display: "block", fontSize: 13.5, fontVariantNumeric: "tabular-nums" }}>{size(j)}</b>
            <span title={j.name} style={{ display: "block", fontSize: 12, color: THEME.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m2Text(j.m2)} · {when(j)}{mark(j) ? ` · ${mark(j)}` : ""}</span>
          </span>
          {canLink && <button type="button" onClick={() => off(j.id)} disabled={!!busy} data-rip-off={j.id} aria-label="Bog'lashni bekor qilish" title="Bog'lashni bekor qilish" className="uvix-iconbtn" style={{ width: 34, height: 34, borderRadius: 9, border: `1px solid ${THEME.border}`, background: THEME.card, color: THEME.muted, display: "grid", placeItems: "center", cursor: "pointer", flexShrink: 0 }}><X size={14} /></button>}
        </div>
      ))}
      {chala && <div data-testid="order-chala" style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, flexWrap: "wrap" }}><ChalaTag c={chala} /><span style={{ flex: "1 1 90px", fontSize: 12.5, color: all ? THEME.greenText : THEME.muted }}>{all ? "Hammasi keldi" : "Yana fayl keladi"}</span>{canLink && <button type="button" data-testid="order-chala-done" disabled={!!busy} onClick={() => setCh(null)} style={mini(all)}>To'liq bo'ldi</button>}</div>}
      {!chala && canLink && jobs.length > 0 && <button type="button" data-testid="order-chala-set" disabled={!!busy} onClick={() => setCh({ total: null })} style={{ ...mini(false), marginTop: 10 }}>Chala deb belgilash</button>}
      {canLink && <button type="button" onClick={() => setPick(true)} data-testid="order-rip-link" style={wideBtn(jobs.length ? "" : "warn")}><Link2 size={14} /> {jobs.length ? "Yana PRN qo'shish" : "PRN bog'lash"}</button>}
      {err && <div role="alert" style={{ color: THEME.rose, fontSize: 12.5, marginTop: 6 }}>{err}</div>}
      {pick && <RipPicker order={order} chatId={chatId} onClose={() => setPick(false)} onDone={async () => { await onChanged?.(); setPick(false); }} />}
    </div>
  );
}
