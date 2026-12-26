// OrderRemindCard.jsx — «Buyurtma yo'li» sozlamasi (26.12): to'lovdan necha kunda topshiriladi va Telegram eslatmalari yoqilganmi.
import { useState } from "react";
import { Button, Card, getInputStyle } from "../../components/ui.jsx";
import { THEME } from "../../theme.js";

export function OrderRemindCard({ settings, onPatch }) {
  const [days, setDays] = useState(String(settings?.orderDueDays || 4));
  const off = !!settings?.orderRemindOff;
  const n = Math.round(Number(days));
  const valid = n >= 1 && n <= 60;
  const changed = valid && n !== (settings?.orderDueDays || 4);
  return (
    <Card data-testid="order-remind-card">
      <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 4 }}>Buyurtma muddati va eslatmalar</div>
      <div style={{ fontSize: 12.5, color: THEME.muted, marginBottom: 12 }}>
        To'lov tushgan buyurtma ishga tushadi. Mas'ul menejer va rahbarga Telegram'da uchta xabar boradi: boshlandi, muddatdan bir kun oldin va kechiksa.
        Xabarlar ish vaqtida (10:00–19:00) yuboriladi, yakshanba yuborilmaydi. Buyurtmada muddat qo'lda qo'yilsa, o'sha olinadi.
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13.5 }}>
        To'lovdan keyin topshirish:
        <input type="number" min={1} max={60} value={days} onChange={(e) => setDays(e.target.value)} data-testid="order-due-days" style={{ ...getInputStyle(), width: 80 }} />
        kun
        {changed && <Button onClick={() => onPatch({ orderDueDays: n })} data-testid="order-due-save">Saqlash</Button>}
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12, paddingTop: 10, borderTop: `1px solid ${THEME.border}`, cursor: "pointer", fontSize: 13.5 }}>
        <input type="checkbox" checked={!off} onChange={(e) => onPatch({ orderRemindOff: !e.target.checked })} data-testid="order-remind-on" />
        Telegram eslatmalari yoqilgan
      </label>
    </Card>
  );
}
