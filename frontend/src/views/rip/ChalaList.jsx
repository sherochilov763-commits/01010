// ChalaList.jsx — RIP Arxiv tepasida «Chala buyurtmalar» (tasdiqlangan eskiz, 2026-12-30): necha kundan beri, nechta fayl keldi,
// «Fayl qo'shish» va «To'liq bo'ldi». Son to'lsa ham o'zi yopilmaydi — oxirgi so'z foydalanuvchida.
import { useState } from "react";
import { THEME } from "../../theme.js";

const agoDays = (iso) => { const d = new Date(iso), a = new Date(d.getFullYear(), d.getMonth(), d.getDate()), n = new Date(); return Math.max(0, Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - a) / 86400000)); };

export function ChalaList({ chala, active, canEdit, phone, onAdd, onFull }) {
  const [open, setOpen] = useState(false);
  const list = Object.entries(chala).sort((a, b) => String(a[1].since).localeCompare(String(b[1].since)));
  if (!list.length) return null;
  const max = phone ? 2 : 4, shown = open ? list : list.slice(0, max);
  const btn = (bg, on) => ({ minHeight: phone ? 40 : 34, padding: "0 12px", borderRadius: 9, border: `1px solid ${on ? bg : THEME.border2}`, background: on ? bg : THEME.card, color: on ? "#fff" : THEME.text, font: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" });
  return (
    <section data-testid="rip-chala-list" aria-label="Chala buyurtmalar" style={{ background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 12, padding: "11px 14px 4px", color: THEME.text }}>
      <b style={{ fontSize: 14 }}>Chala buyurtmalar · {list.length}</b>
      {shown.map(([id, c]) => {
        const all = c.total && c.have >= c.total, n = agoDays(c.since);
        return (
          <div key={id} data-chala-order={id} style={{ display: "flex", flexWrap: "wrap", gap: "8px 10px", alignItems: "center", padding: "9px 0", borderTop: `1px solid ${THEME.border}`, marginTop: 6 }}>
            <span style={{ flex: "1 1 190px", minWidth: 0 }}>
              <b style={{ display: "block", fontSize: 13.5, overflowWrap: "anywhere" }}>{c.client || "Mijoz"}{c.title ? ` · ${c.title}` : ""}</b>
              <span style={{ fontSize: 12.5, color: THEME.muted }}>{c.orderNumber} · {n ? `${n} kundan beri` : "bugundan"}</span>
            </span>
            <span style={{ fontSize: 12.5, fontWeight: 700, borderRadius: 6, padding: "3px 9px", background: all ? THEME.greenBg : n >= 3 ? THEME.amberBg : THEME.chip, color: all ? THEME.greenText : n >= 3 ? THEME.amberText : THEME.muted }}>{c.total ? `${c.have} / ${c.total} fayl` : `${c.have} ta fayl`}{all ? " · hammasi keldi" : ""}</span>
            {canEdit && <span style={{ display: "flex", gap: 8 }}>
              <button type="button" data-chala-add={id} aria-pressed={active === id} onClick={() => onAdd(id)} style={btn(THEME.primarySolid, active === id)}>Fayl qo'shish</button>
              <button type="button" data-chala-full={id} onClick={() => onFull(id)} style={btn(THEME.greenSolid, all)}>To'liq bo'ldi</button>
            </span>}
          </div>
        );
      })}
      {list.length > max && <button type="button" onClick={() => setOpen(!open)} style={{ border: 0, background: "none", color: THEME.violet, font: "inherit", fontSize: 13, fontWeight: 600, minHeight: 36, padding: 0, cursor: "pointer" }}>{open ? "Yig'ish" : `Yana ${list.length - max} ta`}</button>}
    </section>
  );
}
