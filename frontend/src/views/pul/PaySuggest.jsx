// PaySuggest.jsx — 216: bog'lanmagan kirim ostidagi «mos buyurtma» taklifi (server: pay-suggest.js). «OK» — bog'laydi, «Boshqa» — hozirgi oyna.
import { useState } from "react";
import { THEME } from "../../theme.js";

export const suggestKey = (row) => (row.kind === "income" ? `cash:${row.src?.id}` : row.kind === "card" ? (row.card || row.src)?.id : null);

export function PaySuggest({ row, api }) {
  const [busy, setBusy] = useState("");
  const key = suggestKey(row);
  const list = (key && api?.suggestions?.[key]) || [];
  const c = row.card || row.src || {};
  if (!list.length || !api.acceptSuggest || (row.kind === "card" && (c.orderId || c.txId || c.personal))) return null;
  const btn = { minHeight: 34, borderRadius: 9, padding: "0 14px", fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer" };
  const go = async (s) => { setBusy(s.orderId); try { await api.acceptSuggest(row, s); } finally { setBusy(""); } };
  return (
    <div data-testid="pay-suggest" data-for={key} style={{ display: "flex", flexDirection: "column", gap: 6, padding: "0 14px 10px" }}>
      {list.map((s, i) => (
        <div key={s.orderId} data-suggest={s.orderId} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", border: `1px solid ${THEME.blue}55`, background: THEME.blueBg, borderRadius: 11, padding: "8px 10px" }}>
          <span style={{ flex: "1 1 220px", minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 13, fontWeight: 600, overflowWrap: "anywhere" }}>{[s.orderNumber, s.customer, s.title].filter(Boolean).join(" · ")}</span>
            <span style={{ display: "block", fontSize: 11.5, color: THEME.muted, marginTop: 1, overflowWrap: "anywhere" }}>{s.why}</span>
          </span>
          <button type="button" data-suggest-ok={s.orderId} disabled={!!busy} onClick={() => go(s)} style={{ ...btn, border: 0, background: THEME.blue, color: THEME.isDark ? "#06121E" : "#fff", opacity: busy ? 0.6 : 1 }}>{busy === s.orderId ? "…" : "OK"}</button>
          {i === list.length - 1 && <button type="button" data-suggest-other="" disabled={!!busy} onClick={() => (row.kind === "card" ? api.bindCard(c) : api.bindIncome(c))} style={{ ...btn, border: `1px solid ${THEME.border}`, background: THEME.card, color: THEME.text }}>Boshqa</button>}
        </div>
      ))}
    </div>
  );
}
