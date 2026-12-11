// CardsManager.jsx — 171: «Pul» → Kartalar. CardXabar o'qiladigan Telegram akkauntlar (asosiy + ikkinchi, masalan
// sherik akkaunti) va har karta: ko'rinish (yashirilgan karta «Pul»da ham, navbatda ham chiqmaydi), nom, korxona.
import { useCallback, useEffect, useState } from "react";
import { CreditCard, Eye, EyeOff, LogOut, RefreshCw, Send } from "lucide-react";
import { Button, Card, getInputStyle } from "../../components/ui.jsx";
import { cardAccountLogin, disconnectCardAccount, fetchCardAccounts, saveCardCfg, syncCardTx } from "../../storage.js";
import { TelegramLoginModal } from "../settings/TelegramAccountSection.jsx";
import { KORXONA } from "./QuickExpense.jsx";
import { fmt } from "../../lib/format.js";
import { THEME } from "../../theme.js";

const SLOT_LABEL = { CARD: "Asosiy akkaunt", CARD2: "Ikkinchi akkaunt" };
const STATUS = { connected: ["Ulangan", "green"], connecting: ["Ulanmoqda…", "amber"], expired: ["Sessiya tugagan", "amber"], error: ["Xato", "rose"], disconnected: ["Ulanmagan", "muted"] };

export function CardsManager({ settings, data, onData }) {
  const [accounts, setAccounts] = useState(null);
  const [linking, setLinking] = useState(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const loadAcc = useCallback(() => fetchCardAccounts().then(setAccounts).catch((e) => setErr(e.message)), []);
  useEffect(() => { loadAcc(); }, [loadAcc]);

  const items = data?.items || [];
  const cfg = data?.cards || {};
  const nums = [...new Set([...items.map((t) => t.card).filter(Boolean), ...Object.keys(cfg)])];
  const stat = (c) => {
    const list = items.filter((t) => t.card === c);
    return { n: list.length, bal: list.find((t) => t.balance != null)?.balance, last: list[0]?.at };
  };
  async function patch(card, p) {
    setErr("");
    try { const cards = await saveCardCfg(card, p); onData?.({ ...(data || {}), cards }); } catch (e) { setErr(e.message); }
  }
  async function sync() {
    setBusy("sync");
    try { onData?.(await syncCardTx()); } catch (e) { setErr(e.message); }
    setBusy("");
  }
  const tone = (k) => ({ green: [THEME.greenBg, THEME.greenText], amber: [THEME.amberBg, THEME.amber], rose: [THEME.roseBg, THEME.rose], muted: [THEME.chip, THEME.muted] }[k]);

  return (
    <div data-testid="cards-manager" style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 860 }}>
      {err && <Card><div style={{ color: THEME.rose, fontSize: 13 }}>{err}</div></Card>}
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "12px 14px", borderBottom: `1px solid ${THEME.border}`, display: "flex", alignItems: "center", gap: 8 }}>
          <Send size={15} /><b style={{ fontSize: 14 }}>Telegram akkauntlar</b>
          <span style={{ fontSize: 12, color: THEME.muted }}>· CardXabar xabarlari shulardan o'qiladi</span>
          <Button variant="ghost" onClick={sync} disabled={busy === "sync"} style={{ marginLeft: "auto" }} data-testid="cards-sync"><RefreshCw size={14} /> {busy === "sync" ? "…" : "Yangilash"}</Button>
        </div>
        {!accounts && <div style={{ padding: 14, fontSize: 13, color: THEME.muted }}>Yuklanmoqda…</div>}
        {(accounts || []).map((a) => {
          const [label, t] = STATUS[a.status] || STATUS.disconnected;
          const [bg, fg] = tone(t);
          const on = a.status === "connected" || a.status === "connecting";
          const name = a.user ? a.user.name || a.user.username || "Telegram" : "";
          return (
            <div key={a.slot} data-acc={a.slot} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderTop: `1px solid ${THEME.border}`, flexWrap: "wrap" }}>
              <span style={{ width: 34, height: 34, borderRadius: 10, background: THEME.blueBg, color: THEME.blueText, display: "grid", placeItems: "center", flexShrink: 0 }}><Send size={16} /></span>
              <span style={{ flex: 1, minWidth: 160 }}>
                <b style={{ fontSize: 13.5 }}>{SLOT_LABEL[a.slot] || a.slot}</b>
                <div style={{ fontSize: 12, color: THEME.muted }}>{name ? `${name}${a.user?.phone ? ` · +${String(a.user.phone).replace(/^\+/, "")}` : ""}` : a.slot === "CARD2" ? "Sherik yoki boshqa Telegram — undagi CardXabar kartalari ham shu yerga tushadi" : "CardXabar ulangan shaxsiy Telegram"}</div>
              </span>
              <span data-acc-status={a.status} style={{ fontSize: 11.5, fontWeight: 700, padding: "3px 8px", borderRadius: 7, background: bg, color: fg }}>{label}</span>
              {on
                ? <Button variant="ghost" data-testid={`acc-off-${a.slot}`} onClick={async () => { if (!window.confirm("Akkaunt uzilsinmi? Yozilgan karta yozuvlari qoladi.")) return; setBusy(a.slot); try { await disconnectCardAccount(a.slot); } catch (e) { setErr(e.message); } setBusy(""); loadAcc(); }}><LogOut size={14} /> Uzish</Button>
                : <Button data-testid={`acc-on-${a.slot}`} onClick={() => setLinking(a.slot)}><Send size={14} /> {a.status === "expired" ? "Qayta ulash" : "Ulash"}</Button>}
            </div>
          );
        })}
      </Card>

      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "12px 14px", borderBottom: `1px solid ${THEME.border}` }}>
          <b style={{ fontSize: 14 }}>Kartalar</b>
          <div style={{ fontSize: 12, color: THEME.muted, marginTop: 2 }}>Qaysi kartalar «Pul» bo'limida ko'rinadi. Yashirilgan karta hisobga ham, «Belgilash kerak» navbatiga ham tushmaydi.</div>
        </div>
        {nums.length === 0 && <div style={{ padding: 16, fontSize: 13, color: THEME.muted }}>Hali karta topilmadi — akkauntni ulang, CardXabar xabarlari kelgach kartalar shu yerda chiqadi.</div>}
        {nums.map((c) => {
          const x = cfg[c] || {}, s = stat(c);
          return (
            <div key={c} data-card-cfg={c} data-hidden={x.hidden ? "1" : "0"} style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 14px", borderTop: `1px solid ${THEME.border}`, flexWrap: "wrap", opacity: x.hidden ? 0.6 : 1 }}>
              <span style={{ width: 34, height: 34, borderRadius: 10, background: THEME.chip, display: "grid", placeItems: "center", flexShrink: 0 }}><CreditCard size={16} /></span>
              <span style={{ minWidth: 110 }}>
                <b style={{ fontSize: 13.5, fontVariantNumeric: "tabular-nums" }}>••{c}</b>
                <div style={{ fontSize: 11.5, color: THEME.muted }}>{s.n} ta yozuv{s.bal != null ? ` · ${fmt(s.bal)}` : ""}</div>
              </span>
              <input defaultValue={x.name || ""} key={`${c}:${x.name || ""}`} onBlur={(e) => { const v = e.target.value.trim(); if (v !== (x.name || "")) patch(c, { name: v }); }} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                placeholder="Nom (masalan: Sherik kartasi)" aria-label="Karta nomi" data-testid="card-name" style={{ ...getInputStyle(), flex: "1 1 160px", minWidth: 140, height: 36 }} />
              <select value={x.line || "UVIXPRINT"} onChange={(e) => patch(c, { line: e.target.value })} aria-label="Korxona" data-testid="card-line" style={{ ...getInputStyle(), width: "auto", height: 36 }}>
                {KORXONA.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <button type="button" role="switch" aria-checked={!x.hidden} onClick={() => patch(c, { hidden: !x.hidden })} data-testid="card-vis"
                style={{ border: `1px solid ${THEME.border}`, background: x.hidden ? THEME.card : THEME.greenBg, color: x.hidden ? THEME.muted : THEME.greenText, borderRadius: 10, height: 36, padding: "0 12px", fontFamily: "inherit", fontWeight: 600, fontSize: 12.5, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}>
                {x.hidden ? <><EyeOff size={14} /> Yashirin</> : <><Eye size={14} /> Ko'rinadi</>}
              </button>
            </div>
          );
        })}
      </Card>

      {linking && (
        <TelegramLoginModal settings={{ ...(settings || {}), telegramUserPhone: "" }} loginFn={(s, b) => cardAccountLogin(s, b, linking)}
          title={`${SLOT_LABEL[linking] || linking} — karta uchun Telegram`}
          onClose={() => { setLinking(null); loadAcc(); }}
          onDone={() => { loadAcc(); setTimeout(sync, 2500); }} />
      )}
    </div>
  );
}
