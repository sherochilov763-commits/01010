// MonthClose.jsx — Pul: oyni yopish (tasdiqlangan chizma, 02.01.2027). Qoida va yozish — serverda (backend/month-close.js).
// Yopishdan oldin har kassaning oy oxiridagi summasi ko'rinadi; rahbar «Yopish»ni bosmaguncha hech narsa o'zgarmaydi.
import { useEffect, useMemo, useState } from "react";
import { CreditCard, DollarSign, Landmark, Lock, Wallet } from "lucide-react";
import { Button, ConfirmDialog, Modal, getInputStyle } from "../../components/ui.jsx";
import { activeCloses, closedTill, nextMonth1, pulStart } from "../../lib/kassa.js";
import { fetchMonthClose, closeMonth, reopenMonth, setMonthRest } from "../../storage.js";
import { setTransfersLocal, useTransfers } from "../../lib/transfers.js";
import { fmt, todayStr } from "../../lib/format.js";
import { THEME } from "../../theme.js";

const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const SH = { UVIXPRINT: "UVIX", UVONYX: "ONYX" };
const LINES = ["UVIXPRINT", "UVONYX"];
const WALLETS = [["naqd", "Naqd", Wallet], ["bank", "Bank", Landmark], ["karta", "Karta", CreditCard], ["usd", "Naqd $", DollarSign]];
export const monthName = (ym) => MONTHS[Number(String(ym).slice(5, 7)) - 1] || "";
export const prevMonth = (ym) => { const [y, m] = ym.split("-").map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`; };
const show = (v, t) => (v < 0 ? "−" : "") + (t === "usd" ? `$${String(Math.abs(v)).replace(".", ",")}` : fmt(Math.abs(Math.round(v))));
const toNum = (v, t) => (t === "usd" ? Number(String(v || "").replace(",", ".")) || 0 : Number(String(v || "").replace(/\D/g, "")) || 0);
const dot = (iso) => (iso ? new Date(iso).toLocaleDateString("ru-RU") : "");

const REST = [["stay", (m) => `${m}da qoladi`, "Keyingi oy noldan boshlanadi"], ["hand", () => "Rahbariyatga topshirildi", "Shunday belgilanadi, keyingi oy noldan"], ["move", (m, n) => `${n}ga o'tkaziladi`, "Faqat siz yozgan summa"]];

// Yopish oynasi va yopilgandan keyin qoldiqni belgilash (rest)
function CloseModal({ month, rest, onClose, showToast }) {
  const [d, setD] = useState(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const [mode, setMode] = useState("stay"), [carry, setCarry] = useState({});
  const name = monthName(month), next = monthName(nextMonth1(month));
  useEffect(() => {
    let on = true;
    fetchMonthClose(month).then((x) => {
      if (!on) return;
      setD(x);
      if (x.closed) { setMode(x.mode); setCarry(Object.fromEntries(LINES.flatMap((l) => Object.entries(x.carry?.[l] || {}).map(([t, v]) => [`${l}:${t}`, show(v, t).replace("$", "")])))); }
    }).catch((e) => on && setErr(e.message));
    return () => { on = false; };
  }, [month]);
  const rows = d ? WALLETS.flatMap(([t, l, I]) => LINES.map((ln) => ({ k: `${ln}:${t}`, ln, t, I, label: `${l} ${SH[ln]}`, v: d.sums[ln][t] })).filter((r) => r.v || t === "naqd")) : [];
  const sum = rows.filter((r) => r.t !== "usd").reduce((a, r) => a + r.v, 0);
  async function save() {
    setBusy(true); setErr("");
    const c = {}; for (const r of rows) { const v = toNum(carry[r.k], r.t); if (v) (c[r.ln] = c[r.ln] || {})[r.t] = v; }
    try {
      const r = rest ? await setMonthRest({ month, mode, carry: c }) : await closeMonth({ month, mode, carry: c, sums: d.sums });
      setTransfersLocal(r.transfers);
      showToast?.(rest ? "Qoldiq belgilandi" : `${name} yopildi`);
      onClose(true);
    } catch (e) { setErr(e.message); setBusy(false); }
  }
  const line = { display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", borderTop: `1px solid ${THEME.border}`, fontSize: 13.5 };
  return (
    <Modal title={rest ? `${name} qoldig'i` : `${name}ni yopish`} onClose={() => onClose(false)} width={470}>
      <div data-testid="close-modal" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {!rest && <div style={{ fontSize: 13, color: THEME.muted, lineHeight: 1.5 }}>Har kassa shu summa bilan yopiladi. {name} yozuvlari o'chmaydi va o'zgarmaydi.</div>}
        {!d && !err && <div style={{ fontSize: 13, color: THEME.muted }}>Yuklanmoqda…</div>}
        {d && <>
          <div style={{ border: `1px solid ${THEME.border}`, borderRadius: 14, overflow: "hidden" }}>
            {rows.map((r, i) => <div key={r.k} data-close-row={r.k} style={{ ...line, borderTop: i ? line.borderTop : 0 }}><r.I size={15} color={THEME.muted} /><span style={{ flex: 1 }}>{r.label}{r.t === "karta" && <span style={{ display: "block", fontSize: 12, color: THEME.muted }}>CRM hisobi bo'yicha, puli kartaning o'zida turadi</span>}</span><b style={{ fontVariantNumeric: "tabular-nums", color: r.v < 0 ? THEME.rose : THEME.text }}>{show(r.v, r.t)}</b></div>)}
            <div style={{ ...line, background: THEME.chip }}><b style={{ flex: 1 }}>{name} jami</b><b data-testid="close-total" style={{ fontVariantNumeric: "tabular-nums", fontSize: 15 }}>{show(sum)}</b></div>
          </div>
          <b style={{ fontSize: 14 }}>Qoldiq nima bo'ladi?</b>
          <div role="radiogroup" aria-label="Qoldiq nima bo'ladi" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {REST.filter(([k]) => k !== "move" || d.canCarry).map(([k, t, h]) => (
              <button key={k} type="button" role="radio" aria-checked={mode === k} data-rest={k} onClick={() => setMode(k)}
                style={{ textAlign: "left", border: `1.5px solid ${mode === k ? THEME.blue : THEME.border}`, background: mode === k ? THEME.blueBg : THEME.card, color: THEME.text, borderRadius: 12, padding: "10px 13px", cursor: "pointer", fontFamily: "inherit", minHeight: 44 }}>
                <b style={{ display: "block", fontSize: 14 }}>{t(name, next)}</b><span style={{ fontSize: 12.5, color: THEME.muted }}>{h}</span>
              </button>
            ))}
          </div>
          {mode === "move" && <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {rows.filter((r) => r.v > 0).map((r) => (
              <label key={r.k} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13.5 }}><span style={{ flex: 1 }}>{r.label}</span>
                <input value={carry[r.k] || ""} inputMode="decimal" placeholder="0" data-carry={r.k} onChange={(e) => { const x = e.target.value; setCarry({ ...carry, [r.k]: r.t === "usd" ? x.replace(/[^\d.,]/g, "") : toNum(x) ? fmt(Math.min(toNum(x), r.v)) : "" }); }}
                  style={{ ...getInputStyle(), width: 160, textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }} /></label>
            ))}
          </div>}
        </>}
        {err && <div role="alert" style={{ color: THEME.rose, fontSize: 13 }}>{err}</div>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Button variant="ghost" onClick={() => onClose(false)}>Bekor qilish</Button>
          <Button disabled={!d || busy} onClick={save} data-testid="close-save">{rest ? "Saqlash" : "Yopish"}</Button>
        </div>
      </div>
    </Modal>
  );
}

// «Pul» → Hamyonlar tepasi. month — ekranda tanlangan oy; rep — shu oy hisobi (kassaReport)
export function useMonthClose({ transfers, raw, isAdmin, showToast, month }) {
  const [dlg, setDlg] = useState(null); // { kind: "close" | "rest" | "open", month }
  const cur = todayStr().slice(0, 7), prev = prevMonth(cur);
  const closes = useMemo(() => activeCloses(transfers), [transfers]);
  const last = closes[closes.length - 1] || null;
  const at = (m) => closes.filter((c) => c.month === m);
  const prevClosed = at(prev).length > 0;
  const start = pulStart(transfers);
  // Hisob boshi shu oyga ko'chirilgan (avvalgisi almashtirilgan) — oldingi oy ko'rinmay turibdi
  const hidden = start >= nextMonth1(prev) && (raw || []).some((r) => r?.kind === "opening" && r.deletedAt && String(r.date || "") < nextMonth1(prev));
  const modal = !dlg ? null : dlg.kind === "open"
    ? <ConfirmDialog title={`${monthName(dlg.month)}ni qayta ochish`} message={`${monthName(dlg.month)} puli yana ${monthName(nextMonth1(dlg.month)).toLowerCase()} qoldig'iga qo'shiladi. Yozuvlar o'zgarmaydi.`} confirmLabel="Qayta ochish" tone="ok" onCancel={() => setDlg(null)}
        onConfirm={async () => { const m = dlg.month; setDlg(null); try { setTransfersLocal((await reopenMonth(m)).transfers); showToast?.(`${monthName(m)} qayta ochildi`); } catch (e) { showToast?.(e.message); } }} />
    : <CloseModal key={dlg.month + dlg.kind} month={dlg.month} rest={dlg.kind === "rest"} onClose={() => setDlg(null)} showToast={showToast} />;
  return { cur, prev, prevClosed, closed: at(month), prevRecs: at(prev), last, hidden, canClose: isAdmin && !prevClosed && (!last || last.month < prev), open: (kind, m) => setDlg({ kind, month: m }), modal };
}

export function CloseBanner({ mc, left }) {
  if (!mc.canClose) return null;
  const name = monthName(mc.prev), next = monthName(mc.cur).toLowerCase();
  if (!mc.hidden && !left) return null;
  return (
    <div data-testid="close-banner" style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 14px", borderRadius: 14, background: THEME.amberBg, color: THEME.amber, flexWrap: "wrap" }}>
      <span style={{ flex: 1, minWidth: 220, fontSize: 13.5 }}><b>{name} hali yopilmagan.</b> {mc.hidden ? `Hisob boshi ${next}ga qo'yilgan, shuning uchun ${name.toLowerCase()} puli ko'rinmay turibdi. Yopsangiz, o'z summasi bilan saqlanadi.` : `Shuning uchun uning ${fmt(Math.round(left))} so'mi ${next}ga qo'shilib turibdi.`}</span>
      <Button onClick={() => mc.open("close", mc.prev)} data-testid="close-open">{name}ni yopish</Button>
    </div>
  );
}

// Yopilgan oy ochilganda: nima bilan yopilgani, puli nima bo'lgani, amallar. live — shu oyning hozirgi summasi (kassalar bo'yicha)
export function ClosedCard({ mc, live, lines, isAdmin, onBack }) {
  if (!mc.closed.length) return null;
  const recs = mc.closed.filter((c) => lines.includes(c.line)), c = recs[0] || mc.closed[0], name = monthName(c.month), next = monthName(nextMonth1(c.month));
  const types = ["naqd", "karta", "bank"], of = (f) => recs.reduce((a, r) => a + types.reduce((x, t) => x + (Number(f(r)?.[t]) || 0), 0), 0);
  const was = of((r) => r.sums), moved = of((r) => r.carry), diff = Math.round(live - was);
  const isLast = mc.last?.month === c.month;
  return (
    <div data-testid="closed-card" data-mode={c.mode} style={{ display: "flex", flexDirection: "column", gap: 10, padding: "13px 15px", borderRadius: 16, border: `1px solid ${THEME.border}`, background: THEME.card }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <Lock size={16} color={THEME.greenText} />
        <span style={{ flex: 1, minWidth: 200, fontSize: 14 }}><b>{name} {fmt(Math.round(live))} so'm bilan yopilgan.</b> {c.mode === "hand" ? "Pul rahbariyatga topshirildi." : c.mode === "move" && moved ? `${next}ga ${fmt(Math.round(moved))} o'tkazildi, qolgani ${name.toLowerCase()}da.` : `Pul ${name.toLowerCase()}da qoldi.`}
          <span style={{ display: "block", fontSize: 12.5, color: THEME.muted }}>{dot(c.closedAt || c.createdAt)}, {c.closedBy || c.createdBy} yopdi{diff ? `. Yopilgandan keyin ${diff > 0 ? "+" : "−"}${fmt(Math.abs(diff))} o'zgardi, ${next.toLowerCase()}ga tegmadi` : ""}</span></span>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {isAdmin && isLast && <><Button onClick={() => mc.open("rest", c.month)} data-testid="close-rest">Qoldiqni belgilash</Button><Button variant="ghost" onClick={() => mc.open("open", c.month)} data-testid="close-reopen">Qayta ochish</Button></>}
        {onBack && <Button variant="ghost" onClick={onBack} data-testid="close-back">{monthName(mc.cur)}ga qaytish</Button>}
      </div>
    </div>
  );
}

// Yopilgan oy sanasi bilan yozuv kiritilganda: xodimga — yo'l yo'q, rahbardan qaysi oyga yozilishi so'raladi.
// const late = useLateEntry(isAdmin); late.ask(date, (sana) => saqlash) — sana o'zgarmasa darhol saqlaydi; late.modal — oyna.
export function useLateEntry(isAdmin, onDenied) {
  const transfers = useTransfers();
  const [q, setQ] = useState(null);
  const ask = (date, save) => {
    if (!date || date >= closedTill(transfers)) return save(date);
    if (!isAdmin) return onDenied?.(`${monthName(date)} yopilgan. Bu oyga faqat rahbar yozadi`);
    return setQ({ date, save });
  };
  const today = todayStr(), pick = (date) => { const s = q.save; setQ(null); s(date); };
  const opt = (date, title, hint, k) => <button type="button" data-late={k} onClick={() => pick(date)} style={{ flex: "1 1 180px", textAlign: "left", border: `1.5px solid ${THEME.border}`, background: THEME.card, color: THEME.text, borderRadius: 12, padding: "11px 13px", cursor: "pointer", fontFamily: "inherit" }}><b style={{ display: "block", fontSize: 14 }}>{title}</b><span style={{ fontSize: 12.5, color: THEME.muted }}>{hint}</span></button>;
  const modal = q ? (
    <Modal title={`${monthName(q.date)} yopilgan`} onClose={() => setQ(null)} width={440}>
      <div data-testid="late-modal" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ fontSize: 13.5 }}>Yozuv sanasi {q.date.split("-").reverse().join(".")}. Qaysi oyga yozilsin?</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {opt(today, `${monthName(today)}ga`, "Bugungi sana bilan yoziladi", "now")}
          {opt(q.date, `${monthName(q.date)}ga`, `${monthName(q.date)} summasi o'zgaradi, keyingi oy o'zgarmaydi`, "keep")}
        </div>
      </div>
    </Modal>
  ) : null;
  return { ask, modal };
}
