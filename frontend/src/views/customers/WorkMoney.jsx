// WorkMoney.jsx — mijoz kartasi: chapda ishlar, o'ngda to'lovlar (tasdiqlangan chizma, B ko'rinishi, 31.12.2026).
// Ish yoki to'lov bosilsa unga tegishlisi yonadi, qaysi ishga qancha tushgani yoziladi. Tasdiqlanmagan to'lov belgilanadi, qarzdan ayrilmaydi.
import { useMemo, useState } from "react";
import { FileText, Wallet } from "lucide-react";
import { Button, useIsMobile } from "../../components/ui.jsx";
import { payGroups } from "../../lib/custMoney.js";
import { orderDebt } from "../../lib/finance.js";
import { fmt, shortDateUz } from "../../lib/format.js";
import { THEME } from "../../theme.js";
import { WorkThumb } from "../orders/OrderBits.jsx";
import { useRipByOrder } from "../orders/ripOrders.js";

const TYPE = { naqd: "Naqd", karta: "Karta", bank: "Bank" };
const LIM = 8;
const nameOf = (o) => o?.title || o?.materialType || o?.orderNumber || "Buyurtma";
export const WaitTag = ({ children = "Tasdiqlanmagan" }) => <span data-wait style={{ display: "inline-block", borderRadius: 6, padding: "1px 7px", fontSize: 12, fontWeight: 600, background: THEME.amberBg, color: THEME.amberText || THEME.amber, whiteSpace: "nowrap" }}>{children}</span>;

export function WorkMoney({ c, onPay, onInvoice }) {
  const phone = useIsMobile();
  const [ripBy] = useRipByOrder();
  const [sel, setSel] = useState(null); // { k: "o" | "p", id }
  const [allO, setAllO] = useState(false), [allP, setAllP] = useState(false);
  const pays = useMemo(() => payGroups(c.orders), [c.orders]);
  const byId = useMemo(() => new Map(c.orders.map((o) => [o.id, o])), [c.orders]);
  const cur = sel?.k === "p" ? pays.find((p) => p.key === sel.id) : null, curO = sel?.k === "o" ? byId.get(sel.id) : null;
  const active = !!(cur || curO);
  const partO = (o) => (cur ? cur.to.find((t) => t.orderId === o.id)?.amount || 0 : 0); // tanlangan to'lovdan shu ishga
  const partP = (p) => (curO ? p.to.find((t) => t.orderId === curO.id)?.amount || 0 : 0); // shu to'lovdan tanlangan ishga
  const onO = (o) => (cur ? partO(o) > 0 : curO?.id === o.id), onP = (p) => (curO ? partP(p) > 0 : cur?.key === p.key);
  const pick = (k, id) => setSel((s) => (s?.k === k && s.id === id ? null : { k, id }));
  const jobs = useMemo(() => [...c.orders].sort((a, b) => (orderDebt(b) > 0) - (orderDebt(a) > 0) || String(b.date).localeCompare(String(a.date))), [c.orders]);
  const cut = (list, all, on) => (all ? list : list.filter((x, i) => i < LIM || (active && on(x))));
  const box = (on, wait) => ({ display: "flex", alignItems: "center", gap: 11, width: "100%", minHeight: 62, textAlign: "left", fontFamily: "inherit", color: THEME.text, cursor: "pointer", borderRadius: 11, padding: 9,
    border: `1px ${wait ? "dashed" : "solid"} ${on ? THEME.blue : wait ? THEME.amber : THEME.border}`, background: on ? THEME.blueBg : THEME.card, opacity: active && !on ? 0.5 : 1 });
  const h = { margin: "0 0 8px", fontSize: 14, fontWeight: 600 }, two = { flex: 1, minWidth: 0 }, name = { display: "block", fontSize: 14, fontWeight: 600, overflowWrap: "anywhere" }, sub = { display: "block", fontSize: 12.5, color: THEME.muted }, num = { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
  const more = (n, on, id) => n > 0 && <button type="button" data-testid={id} onClick={on} style={{ border: 0, background: "none", color: THEME.blueText || THEME.blue, fontWeight: 600, fontSize: 13.5, fontFamily: "inherit", padding: "9px 4px", minHeight: 40, cursor: "pointer" }}>Yana {n} ta</button>;
  // Telefon: ikkinchi ro'yxat pastda qoladi — bog'lanish bosilgan qatorning o'zida ham yoziladi
  const links = (rows) => phone && <div data-testid="inline-links" style={{ padding: "4px 10px 2px 14px", fontSize: 13.5 }}>{rows.length ? rows.map(([k, l, a, w]) => <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderBottom: `1px dashed ${THEME.border}` }}><span style={{ minWidth: 0 }}>{l} {w && <WaitTag />}</span><b style={num}>{fmt(a)}</b></div>) : <span style={{ color: THEME.muted }}>Hali to'lov yo'q</span>}</div>;
  const jl = cut(jobs, allO, onO), pl = cut(pays, allP, onP);
  return (
    <div data-testid="work-money" style={{ display: "grid", gridTemplateColumns: phone ? "minmax(0,1fr)" : "minmax(0,1.15fr) minmax(0,1fr)", gap: phone ? 18 : 16, alignItems: "start" }}>
      <section aria-label="Ishlar">
        <h3 style={h}>Ishlar <span style={{ color: THEME.muted, fontWeight: 500 }}>{jobs.length}</span></h3>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {jl.map((o) => {
            const d = orderDebt(o), on = onO(o), x = partO(o);
            return (
              <div key={o.id}>
                <button type="button" data-job={o.id} aria-pressed={on} onClick={() => pick("o", o.id)} style={box(on)}>
                  <WorkThumb order={o} rip={ripBy[o.id]} size={46} tone />
                  <span style={two}><span style={name}>{nameOf(o)}</span><span style={sub}>{o.orderNumber} · {shortDateUz(o.date)} · {fmt(o.agreementUzs || 0)}</span>{x > 0 && <span style={{ ...sub, color: THEME.blueText || THEME.blue, fontWeight: 600 }}>shu to'lovdan {fmt(x)}</span>}</span>
                  <span style={{ textAlign: "right", flexShrink: 0 }}>{d > 0 ? <><span style={sub}>qarzi</span><b style={{ ...num, color: THEME.rose }}>{fmt(d)}</b></> : <b style={{ color: THEME.green, fontSize: 13 }}>✓ to'langan</b>}</span>
                </button>
                {curO?.id === o.id && links(pays.filter((p) => partP(p) > 0).map((p) => [p.key, `${shortDateUz(p.date)} · ${TYPE[p.type]}${p.card ? ` ••${p.card}` : ""}`, partP(p), p.waiting]))}
                {curO?.id === o.id && (
                  <div style={{ display: "flex", gap: 8, padding: "8px 0 2px", flexWrap: "wrap" }}>
                    {d > 0 && <Button data-testid="job-pay" onClick={() => onPay(o)} style={{ minHeight: 40, padding: "0 14px", display: "inline-flex", alignItems: "center", gap: 6 }}><Wallet size={14} /> To'lov olish</Button>}
                    <Button variant="ghost" onClick={() => onInvoice(o)} style={{ minHeight: 40, padding: "0 14px", display: "inline-flex", alignItems: "center", gap: 6 }}><FileText size={14} /> Hisob-faktura</Button>
                  </div>
                )}
              </div>
            );
          })}
          {more(jobs.length - jl.length, () => setAllO(true), "more-jobs")}
        </div>
      </section>
      <section aria-label="To'lovlar">
        <h3 style={h}>To'lovlar <span style={{ color: THEME.muted, fontWeight: 500 }}>{pays.length}</span></h3>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {pl.map((p) => {
            const on = onP(p), x = partP(p);
            return (
              <div key={p.key}>
              <button type="button" data-pay={p.key} data-waiting={p.waiting ? "1" : undefined} aria-pressed={on} onClick={() => pick("p", p.key)} style={box(on, p.waiting)}>
                <span style={two}><span style={name}>{TYPE[p.type]}{p.card ? ` ••${p.card}` : ""}</span><span style={sub}>{shortDateUz(p.date)} · {p.to.length > 1 ? `${p.to.length} ta ishga bo'lingan` : nameOf(byId.get(p.to[0].orderId))}</span>
                  {p.waiting && <WaitTag />}{x > 0 && p.to.length > 1 && <span style={{ ...sub, color: THEME.blueText || THEME.blue, fontWeight: 600 }}>shu ishga {fmt(x)}</span>}</span>
                <b style={{ ...num, flexShrink: 0, color: p.waiting ? THEME.amberText || THEME.amber : THEME.text }}>{fmt(p.amount)}</b>
              </button>
              {cur?.key === p.key && p.to.length > 1 && links(p.to.map((t) => [t.orderId, nameOf(byId.get(t.orderId)), t.amount]))}
              </div>
            );
          })}
          {!pays.length && <span style={{ fontSize: 13.5, color: THEME.muted }}>Hali to'lov yo'q</span>}
          {more(pays.length - pl.length, () => setAllP(true), "more-pays")}
        </div>
      </section>
    </div>
  );
}
