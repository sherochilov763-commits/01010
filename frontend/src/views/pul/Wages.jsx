// Wages.jsx — Pul → Rasxodlar: oylik, avans, bonus kimga berilgani (tasdiqlangan chizma, 02.01.2027). Faqat rahbarga.
// WagePicker — «Bog'lash» bosilganda xodim tanlanadi; WageBox — «Kimga qancha berildi», belgilanmagani alohida.
import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Card, Modal, getInputStyle } from "../../components/ui.jsx";
import { avatarColor } from "../../components/Avatar.jsx";
import { PAY_LABEL } from "../../lib/kassa.js";
import { wageStaff } from "../../lib/wages.js";
import { fmt } from "../../lib/format.js";
import { THEME } from "../../theme.js";

const M = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const dl = (d) => `${Number(String(d).slice(8, 10))}-${M[Number(String(d).slice(5, 7)) - 1]}`;
export const WorkerDot = ({ name, id, size = 36 }) => <span aria-hidden="true" style={{ width: size, height: size, borderRadius: "50%", background: id ? avatarColor(id) : THEME.amberSolid, color: "#fff", display: "inline-grid", placeItems: "center", fontWeight: 600, fontSize: size * 0.42, flexShrink: 0 }}>{id ? String(name || "?").trim().slice(0, 1).toUpperCase() : "?"}</span>;
const line = (on, warn) => ({ display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 56, padding: "9px 10px", border: 0, borderTop: `1px solid ${THEME.border}`, background: warn ? THEME.amberBg : on ? THEME.blueBg : "transparent", color: warn ? THEME.amberText : THEME.text, font: "inherit", fontFamily: "inherit", fontSize: 14, textAlign: "left", cursor: "pointer" });
const sub = (warn) => ({ display: "block", fontSize: 13, color: warn ? "inherit" : THEME.muted });

export function WagePicker({ tx, employees, sums, onPick, onClose }) {
  const [q, setQ] = useState(""), all = wageStaff(employees, tx), ql = q.trim().toLowerCase(), list = all.filter((e) => String(e.name).toLowerCase().includes(ql));
  return <Modal title="Bu pul kimga berildi?" onClose={onClose} width={440}><div data-testid="wage-picker">
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, background: THEME.chip, borderRadius: 10, padding: "10px 12px", fontSize: 14 }}>
      <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{tx.note || tx.subcategory || "Xodimga"}<span style={sub()}>{[dl(tx.date), tx.subcategory, PAY_LABEL[tx.paymentType] || "Naqd"].filter(Boolean).join(" · ")}</span></span><b style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{fmt(tx.amount)}</b></div>
    {all.length > 7 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Xodim ismi" aria-label="Xodimni qidirish" style={{ ...getInputStyle(), marginTop: 12 }} />}
    <div style={{ marginTop: 10 }}>{list.map((e) => { const on = tx.employeeId === e.id, s = sums?.get(e.id) || 0; return <button key={e.id} type="button" data-wage-emp={e.id} aria-pressed={on} onClick={() => (on ? onClose() : onPick(e))} style={line(on)}>
      <WorkerDot id={e.id} name={e.name} /><span style={{ flex: 1, minWidth: 0 }}><b style={{ fontWeight: 600 }}>{e.name}</b><span style={sub()}>{on ? "Hozir shunga bog'langan" : e.named ? "Izohda shu ism yozilgan" : s ? `Shu oyda ${fmt(s)} so'm berilgan` : "Shu oyda yozilmagan"}</span></span></button>; })}
      {!list.length && <p style={{ fontSize: 13.5, color: THEME.muted }}>{all.length ? "Bunday xodim topilmadi" : "Xodimlar ro'yxati bo'sh"}</p>}</div>
    {tx.employeeId && <button type="button" data-testid="wage-off" onClick={() => onPick(null)} style={{ border: 0, background: "none", color: THEME.rose, font: "inherit", fontFamily: "inherit", fontSize: 13.5, fontWeight: 600, minHeight: 40, padding: "0 10px", marginTop: 6, cursor: "pointer" }}>Bog'lanishni olib tashlash</button>}
  </div></Modal>;
}

// g — wageGroups natijasi; who — tanlangan xodim id, "?" — belgilanmaganlari
export function WageBox({ g, month, who, setWho }) {
  const row = (id, name, s, small) => <button key={id} type="button" data-wage={id} aria-pressed={who === id} onClick={() => setWho(who === id ? "" : id)} style={line(who === id, id === "?")}>
    <WorkerDot id={id === "?" ? "" : id} name={name} /><span style={{ flex: 1, minWidth: 0 }}><b style={{ fontWeight: 600 }}>{name}</b><span style={sub(id === "?")}>{small}</span></span><b style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{fmt(s)}</b></button>;
  return <Card data-testid="wage-box" style={{ padding: 0, overflow: "hidden" }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "2px 12px", padding: "14px 16px 10px" }}><h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Kimga qancha berildi</h2><b data-testid="wage-total" style={{ fontSize: 15, fontVariantNumeric: "tabular-nums" }}>{fmt(g.total)} so'm</b>
      <span style={{ flexBasis: "100%", fontSize: 13, color: THEME.muted }}>Oylik, avans va bonus, {M[Number(month.slice(5)) - 1]}. Ismni bossangiz, faqat o'shaniki ko'rinadi.</span></div>
    {g.list.map((x) => row(x.id, x.name, x.sum, Object.entries(x.kinds).map(([k, v]) => `${k} ${fmt(v)}`).join(", ")))}
    {g.none.length > 0 && row("?", "Kimga ekani belgilanmagan", g.noneSum, `${g.none.length} ta to'lov`)}
  </Card>;
}
export const WageWarn = ({ g, on, onShow }) => <div data-testid="wage-warn" style={{ display: "flex", alignItems: "center", gap: "8px 10px", flexWrap: "wrap", border: `1px solid ${THEME.amber}66`, background: THEME.amberBg, borderRadius: 12, padding: "9px 10px 9px 14px", fontSize: 13.5 }}>
  <AlertTriangle size={16} color={THEME.amber} style={{ flexShrink: 0 }} /><span style={{ flex: "1 1 180px", minWidth: 0 }}><b>{g.none.length} ta oylik to'lovi xodimga bog'lanmagan</b><span style={{ display: "block", fontSize: 12, color: THEME.muted }}>{fmt(g.noneSum)} so'm</span></span>
  <button type="button" aria-pressed={on} onClick={onShow} style={{ border: `1px solid ${THEME.amber}66`, background: on ? THEME.text : "transparent", color: on ? THEME.card : THEME.text, borderRadius: 9, padding: "7px 12px", minHeight: 36, font: "inherit", fontFamily: "inherit", fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>{on ? "Hammasini ko'rsat" : "Faqat shular"}</button></div>;
