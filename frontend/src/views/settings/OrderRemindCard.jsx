// OrderRemindCard.jsx — «Buyurtma yo'li» sozlamasi (26.12): to'lovdan necha kunda topshiriladi, eslatma kimga boradi,
// kimda Telegram ulanmagan va qaysi buyurtmaning xabari yetmay turibdi.
import { useEffect, useState } from "react";
import { Button, Card, getInputStyle } from "../../components/ui.jsx";
import { THEME } from "../../theme.js";
import { fetchOrderRemindStatus } from "../../storage.js";

const KIND = { start: "ishga tushdi", before: "muddat yaqin", late: "kechikyapti" };

export function OrderRemindCard({ settings, onPatch }) {
  const [days, setDays] = useState(String(settings?.orderDueDays || 4));
  const [st, setSt] = useState(null);
  const [err, setErr] = useState("");
  const load = () => fetchOrderRemindStatus().then(setSt).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [settings?.orderRemindTo]); // eslint-disable-line react-hooks/exhaustive-deps
  const off = !!settings?.orderRemindOff;
  const n = Math.round(Number(days));
  const valid = n >= 1 && n <= 60;
  const changed = valid && n !== (settings?.orderDueDays || 4);
  const bosses = new Set(st?.bosses || []);
  const toggleBoss = (id) => { const next = new Set(bosses); if (next.has(id)) next.delete(id); else next.add(id); onPatch({ orderRemindTo: [...next] }); };
  const row = { display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderTop: `1px solid ${THEME.border}`, fontSize: 13.5 };
  return (
    <Card data-testid="order-remind-card">
      <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 4 }}>Buyurtma muddati va eslatmalar</div>
      <div style={{ fontSize: 12.5, color: THEME.muted, marginBottom: 12 }}>
        To'lov tushgan buyurtma ishga tushadi. Mas'ul menejer va tanlangan rahbarga Telegram'da uchta xabar boradi: ishga tushdi, muddatdan oldingi oxirgi ish kuni va kechiksa.
        Xabarlar ish vaqtida (10:00–19:00) yuboriladi, yakshanba yuborilmaydi; muddat yakshanbaga tushsa, dushanba bo'ladi. Buyurtmada muddat qo'lda qo'yilsa, o'sha olinadi.
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13.5 }}>
        To'lovdan keyin topshirish:
        <input type="number" min={1} max={60} value={days} onChange={(e) => setDays(e.target.value)} data-testid="order-due-days" style={{ ...getInputStyle(), width: 80 }} />
        kun
        {changed && <Button onClick={() => onPatch({ orderDueDays: n })} data-testid="order-due-save">Saqlash</Button>}
      </label>
      <label style={{ ...row, marginTop: 12, cursor: "pointer" }}>
        <input type="checkbox" checked={!off} onChange={(e) => onPatch({ orderRemindOff: !e.target.checked })} data-testid="order-remind-on" />
        Telegram eslatmalari yoqilgan
      </label>
      {st && (
        <div data-testid="order-remind-to" style={{ marginTop: 6 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: THEME.muted, margin: "10px 0 2px" }}>Rahbar sifatida xabar oladi (buyurtmadagi mas'ul menejerga doim boradi)</div>
          {(st.candidates || []).map((c) => (
            <label key={c.id} style={{ ...row, cursor: "pointer" }} data-remind-boss={c.id}>
              <input type="checkbox" checked={bosses.has(c.id)} onChange={() => toggleBoss(c.id)} />
              <span style={{ flex: 1 }}>{c.name}<span style={{ color: THEME.muted, fontSize: 12 }}> · {c.role === "admin" ? "rahbar" : "menejer"}</span></span>
              <span data-linked={c.linked ? "1" : "0"} style={{ fontSize: 12, fontWeight: 600, color: c.linked ? THEME.greenText : THEME.rose }}>{c.linked ? "Telegram ulangan" : "Telegram ulanmagan"}</span>
            </label>
          ))}
        </div>
      )}
      {st?.issues?.length > 0 && (
        <div data-testid="order-remind-issues" style={{ marginTop: 10, padding: "10px 12px", borderRadius: 12, background: THEME.amberBg, color: THEME.amber, fontSize: 12.5 }}>
          <b style={{ display: "block", marginBottom: 4 }}>Xabari yetmay turgan buyurtmalar: {st.issues.length}</b>
          {st.issues.slice(0, 8).map((x) => <div key={x.orderId + x.kind}>{x.orderNumber}{x.customer ? ` · ${x.customer}` : ""} ({KIND[x.kind] || x.kind}): {x.notes.join("; ")}</div>)}
        </div>
      )}
      {err && <div style={{ marginTop: 8, fontSize: 12, color: THEME.rose }}>{err}</div>}
    </Card>
  );
}
