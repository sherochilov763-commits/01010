// OrdersViewCard.jsx — 142-eskiz: Sozlamalar → Ko'rinish → «Buyurtmalar ko'rinishi» (har xodimning o'zi uchun).
import { useState } from "react";
import { Card } from "../../components/ui.jsx";
import { THEME } from "../../theme.js";
import { OV_DETAILED, OV_SIMPLE, ovModeOf, saveOrdersView, useOrdersView } from "../../lib/ordersView.js";

const PARTS = [
  ["stages", "Ish bosqichlari", "Navbatda → Dizayn → Pechat → Tayyor → Topshirildi: holat ustuni, filtr va chiziq"],
  ["cost", "Xarajat va foyda", "Har buyurtmaga bog'langan material, transport, montaj; foyda ustuni"],
  ["debt", "To'langan / qarz", "To'langan va qarz ustunlari, oy jami"],
  ["people", "Mas'ul (menejer)", "Kim olib keldi"],
  ["line", "UVIX / ONYX belgisi", "Buyurtma yonida yo'nalish nomi"],
];

export function OrdersViewCard() {
  const p = useOrdersView();
  const [err, setErr] = useState("");
  const mode = ovModeOf(p);
  const save = (next) => { setErr(""); saveOrdersView(next).catch((e) => setErr(e.message)); };
  const modeBtn = (key, title, text, preset) => {
    const on = mode === key;
    return (
      <button type="button" onClick={() => save(preset)} aria-pressed={on} data-ovmode={key}
        style={{ textAlign: "left", padding: "10px 12px", borderRadius: 10, cursor: "pointer", fontFamily: "inherit", color: THEME.text,
          border: `1.5px solid ${on ? THEME.blue : THEME.border}`, background: on ? THEME.blueBg || THEME.navActiveBg : THEME.card }}>
        <b style={{ display: "block", fontSize: 14 }}>{title}</b>
        <span style={{ fontSize: 12.5, color: THEME.muted }}>{text}</span>
      </button>
    );
  };
  return (
    <Card data-testid="orders-view-card">
      <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 4 }}>Buyurtmalar ko'rinishi</div>
      <div style={{ fontSize: 12.5, color: THEME.muted, marginBottom: 12 }}>Faqat siz uchun — boshqa xodimlar o'zlarinikini tanlaydi.</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 8, marginBottom: 6 }}>
        {modeBtn("simple", "Oddiy", "Sana, mijoz, ish, summa, qarz. Oy bo'yicha jami.", OV_SIMPLE)}
        {modeBtn("detailed", "Batafsil", "Pastdagi hammasi yoqilgan.", OV_DETAILED)}
      </div>
      {PARTS.map(([k, title, text]) => (
        <label key={k} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderTop: `1px solid ${THEME.border}`, cursor: "pointer" }}>
          <input type="checkbox" checked={!!p[k]} onChange={(e) => save({ ...p, [k]: e.target.checked })} data-ovflag={k} id={`ov-${k}`}
            style={{ width: 18, height: 18, accentColor: THEME.blue, flexShrink: 0 }} />
          <span style={{ minWidth: 0 }}><b style={{ display: "block", fontSize: 13.5, fontWeight: 600 }}>{title}</b><span style={{ fontSize: 12.5, color: THEME.muted }}>{text}</span></span>
        </label>
      ))}
      {err && <div role="alert" style={{ fontSize: 12.5, color: THEME.rose, marginTop: 6 }}>{err}</div>}
    </Card>
  );
}
