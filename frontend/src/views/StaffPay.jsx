// StaffPay.jsx — Xodimlar bo'limida «Olgan puli»: oylik, avans, bonus (naqd ham, karta ham) oy bo'yicha, xodim nomiga. Faqat rahbar ko'radi.
// Manba — rasxodlar (kategoriya «Xodimlar», employeeId): kassa boti va Pul → «Bog'lash» shu maydonga yozadi.
import { useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Card, getIconBtn } from "../components/ui.jsx";
import { fmt, todayStr } from "../lib/format.js";
import { THEME } from "../theme.js";

const OY = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const shift = (ym, n) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };

export function staffPay(transactions, employees, ym) {
  const by = new Map();
  for (const t of transactions || []) {
    if (!t || t.deletedAt || (t.type || "chiqim") !== "chiqim" || t.category !== "Xodimlar" || String(t.date || "").slice(0, 7) !== ym || !(Number(t.amount) > 0)) continue;
    const k = t.employeeId || "";
    if (!by.has(k)) by.set(k, { id: k, name: k ? employees.find((e) => e.id === k)?.name || "O'chirilgan xodim" : "Xodimi yozilmagan", total: 0, items: [] });
    const r = by.get(k); r.total += Math.round(Number(t.amount)); r.items.push(t);
  }
  for (const r of by.values()) r.items.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return [...by.values()].sort((a, b) => (a.id ? 0 : 1) - (b.id ? 0 : 1) || a.name.localeCompare(b.name));
}

export function StaffPay({ transactions, employees }) {
  const cur = todayStr().slice(0, 7);
  const [ym, setYm] = useState(cur);
  const [open, setOpen] = useState(null);
  const rows = useMemo(() => staffPay(transactions, employees, ym), [transactions, employees, ym]);
  const nav = (n, Icon, label, off) => <button type="button" className="uvix-iconbtn" onClick={() => { setYm(shift(ym, n)); setOpen(null); }} disabled={off} aria-label={label} style={{ ...getIconBtn(), width: 40, height: 40, padding: 0, display: "grid", placeItems: "center", opacity: off ? 0.35 : 1 }}><Icon size={17} /></button>;
  return (
    <Card style={{ padding: 0, overflow: "hidden", marginTop: 14 }} data-testid="staff-pay">
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "12px 16px" }}>
        <div style={{ flex: "1 1 150px", minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>Olgan puli</div>
          <div style={{ fontSize: 12.5, color: THEME.muted }}>Oylik, avans, bonus</div>
        </div>
        <b data-testid="staff-pay-total" style={{ fontVariantNumeric: "tabular-nums", fontSize: 16, whiteSpace: "nowrap", order: 0 }}>{fmt(rows.reduce((s, r) => s + r.total, 0))}</b>
        <div style={{ display: "flex", alignItems: "center", gap: 4, marginLeft: "auto" }}>
          {nav(-1, ChevronLeft, "Oldingi oy")}
          <span data-testid="staff-pay-month" style={{ minWidth: 100, textAlign: "center", fontWeight: 600, fontSize: 13.5 }}>{OY[Number(ym.slice(5)) - 1]} {ym.slice(0, 4)}</span>
          {nav(1, ChevronRight, "Keyingi oy", ym >= cur)}
        </div>
      </div>
      {rows.map((r) => {
        const on = open === r.id;
        return (
          <div key={r.id || "none"} style={{ borderTop: `1px solid ${THEME.border}` }}>
            <button type="button" className="uvix-row" onClick={() => setOpen(on ? null : r.id)} aria-expanded={on} data-staff-pay={r.id || "none"}
              style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 52, padding: "8px 16px", border: 0, background: "transparent", color: r.id ? THEME.text : THEME.amberText, fontFamily: "inherit", fontSize: 14, textAlign: "left", cursor: "pointer" }}>
              <span style={{ flex: 1, minWidth: 0 }}><b style={{ fontWeight: 600 }}>{r.name}</b><span style={{ display: "block", fontSize: 12.5, color: THEME.muted }}>{r.items.length} ta to'lov</span></span>
              <b style={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{fmt(r.total)}</b>
              <ChevronDown size={16} color={THEME.muted} style={{ transform: on ? "rotate(180deg)" : "none", flexShrink: 0 }} />
            </button>
            {on && (
              <div style={{ padding: "0 16px 10px" }}>
                {r.items.map((t) => (
                  <div key={t.id} style={{ display: "flex", gap: 10, padding: "7px 0", borderTop: `1px solid ${THEME.border}`, fontSize: 13.5 }}>
                    <span style={{ flex: 1, minWidth: 0 }}>{t.subcategory || "To'lov"}<span style={{ color: THEME.muted }}> · {Number(t.date.slice(8, 10))}-{OY[Number(t.date.slice(5, 7)) - 1].toLowerCase()} · {t.paymentType || "naqd"}</span></span>
                    <span style={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{fmt(t.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {!rows.length && <div style={{ padding: "4px 16px 16px", fontSize: 13, color: THEME.muted }}>Bu oyda xodimlarga berilgan pul yozilmagan.</div>}
    </Card>
  );
}
