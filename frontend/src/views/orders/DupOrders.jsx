// DupOrders.jsx — «O'xshash buyurtmalar»: ehtimol ikki marta ochilganlari. Dastur faqat ko'rsatadi, qaysi biri ortiqchaligini rahbar tanlaydi.
import { useMemo, useState } from "react";
import { Copy } from "lucide-react";
import { Button, Modal, useIsMobile } from "../../components/ui.jsx";
import { dupGroups } from "../../lib/dupOrders.js";
import { orderDebt } from "../../lib/finance.js";
import { fmt } from "../../lib/format.js";
import { THEME } from "../../theme.js";

export function DupOrders({ orders, onDelete, onNotDup }) {
  const phone = useIsMobile();
  const [open, setOpen] = useState(false);
  const groups = useMemo(() => dupGroups(orders), [orders]);
  if (!groups.length && !open) return null;
  return (
    <>
      <Button variant="ghost" data-testid="orders-dup" aria-label={`O'xshash buyurtmalar: ${groups.length}`} title="Ikki marta ochilgan bo'lishi mumkin" onClick={() => setOpen(true)} style={{ minHeight: phone ? 44 : 38, borderColor: `${THEME.amber}88`, color: THEME.amberText }}><Copy size={14} /> {phone ? groups.length : `O'xshash · ${groups.length}`}</Button>
      {open && (
        <Modal title="O'xshash buyurtmalar" onClose={() => setOpen(false)} width={620}>
          <div data-testid="dup-modal" style={{ display: "flex", flexDirection: "column", gap: 14, color: THEME.text }}>
            {!groups.length && <span style={{ color: THEME.muted, fontSize: 14 }}>Boshqa o'xshash buyurtma yo'q</span>}
            {groups.slice(0, 40).map((g) => (
              <section key={g.key} data-dup={g.key} style={{ border: `1px solid ${THEME.border}`, borderRadius: 12, overflow: "hidden" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", background: THEME.chip, padding: "8px 12px", fontSize: 13 }}>
                  <span style={{ flex: "1 1 220px", minWidth: 0 }}>{g.reason === "same" ? "Mijozi va narxi bir xil" : <>{g.orders[0].orderNumber} narxi qolgan ikkitasining yig'indisiga teng</>}</span>
                  <Button variant="ghost" data-testid="dup-keep" onClick={() => onNotDup(g.orders.map((o) => o.id))}>Dublikat emas</Button>
                </div>
                {g.orders.map((o) => {
                  const live = (o.payments || []).filter((p) => p && !p.deletedAt), paid = Math.round((Number(o.agreementUzs) || 0) - orderDebt(o));
                  const hard = live.filter((p) => p.fact && p.fact.by !== "card"), card = live.filter((p) => p.fact?.by === "card").reduce((a, p) => a + (Number(p.amount) || 0), 0);
                  return (
                    <div key={o.id} data-dup-order={o.id} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "10px 12px", borderTop: `1px solid ${THEME.border}` }}>
                      <span style={{ flex: "1 1 240px", minWidth: 0 }}>
                        <b style={{ display: "block", fontSize: 14, overflowWrap: "anywhere" }}>{o.title || o.materialType || "Nomi yozilmagan"}</b>
                        <span style={{ display: "block", fontSize: 12.5, color: THEME.muted, overflowWrap: "anywhere" }}>{o.orderNumber} · {o.customer} · {fmt(o.agreementUzs)} · {paid > 0 ? `to'langan ${fmt(paid)}` : "to'lanmagan"}</span>
                        {hard.length > 0 ? <span style={{ display: "block", fontSize: 12, color: THEME.amberText }}>Naqd yoki bank puli bor: avval Pul bo'limida yeching</span> : card > 0 && <span style={{ display: "block", fontSize: 12, color: THEME.muted }}>O'chirilsa {fmt(card)} karta puli «bog'lanmagan»ga qaytadi</span>}
                      </span>
                      <Button variant="ghost" data-testid="dup-del" disabled={hard.length > 0} onClick={() => onDelete(o)} style={{ color: hard.length ? THEME.dim : THEME.rose }}>Chiqindiga</Button>
                    </div>
                  );
                })}
              </section>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
