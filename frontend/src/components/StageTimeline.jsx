// StageTimeline.jsx — buyurtma bosqichlari vaqt chizig'i (Buyurtmalar oynasi va 159: CRM lid paneli)
import { THEME } from "../theme.js";
import { prodColors, prodLabel, stagesFor } from "../lib/production.js";

// Buyurtma bosqichlari vaqt chizig'i (Amazon/Uzum «buyurtmam qayerda»): o'tilgan bosqichlar va sanasi
const dd = (iso) => { if (!iso) return ""; const d = new Date(iso); return isNaN(d) ? "" : `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, "0")}`; };
export function StageTimeline({ order, stage }) {
  const list = stagesFor(order.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT");
  const idx = list.indexOf(stage);
  if (idx < 0) return null;
  const at = (k) => order.stageAt?.[k] || (k === "new" ? order.createdAt : k === "ready" ? order.readyAt : k === "delivered" ? order.deliveredAt : k === stage ? order.prodAt : null);
  const c = stage === "delivered" ? THEME.muted : prodColors(stage).color;
  return (
    <div data-testid="stage-timeline" style={{ display: "flex", position: "relative", margin: "12px 0 2px" }}>
      <span style={{ position: "absolute", left: `${50 / list.length}%`, right: `${50 / list.length}%`, top: 5, height: 2, background: THEME.border }} />
      <span style={{ position: "absolute", left: `${50 / list.length}%`, width: `${(idx / list.length) * 100}%`, top: 5, height: 2, background: c }} />
      {list.map((k, i) => (
        <div key={k} data-tl-stage={k} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 3, position: "relative", minWidth: 0 }}>
          <span style={{ width: i === idx ? 13 : 9, height: i === idx ? 13 : 9, marginTop: i === idx ? -1 : 1, borderRadius: "50%", background: i <= idx ? c : THEME.card, border: i <= idx ? 0 : `2px solid ${THEME.border2}`, boxShadow: i === idx ? `0 0 0 3px ${c}33` : "none" }} />
          <span style={{ fontSize: 10, fontWeight: i === idx ? 800 : 500, color: i === idx ? c : i < idx ? THEME.mutedDark || THEME.text : THEME.dim, textAlign: "center", lineHeight: 1.15 }}>{prodLabel(k, order.subcategory)}</span>
          <span style={{ fontSize: 9.5, color: THEME.dim, minHeight: 11 }}>{i <= idx ? dd(at(k)) : ""}</span>
        </div>
      ))}
    </div>
  );
}
