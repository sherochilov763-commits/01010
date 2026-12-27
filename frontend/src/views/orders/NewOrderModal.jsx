// NewOrderModal.jsx — 218: «Yangi buyurtma» — mijoz (Telegram chatdan), ish, summa va asos: To'lov bilan / To'lovsiz.
// O'lcham so'ralmaydi — PRN bog'langanda RIP Arxivdan tushadi. Pozitsiyalab hisoblash — «Smeta bilan ochish».
import { useEffect, useMemo, useState } from "react";
import { FileText } from "lucide-react";
import { Avatar, Button, Modal, getInputStyle } from "../../components/ui.jsx";
import { convertQuote, fetchTelegramChats, requestQuoteOrder } from "../../storage.js";
import { fmt } from "../../lib/format.js";
import { THEME } from "../../theme.js";

const num = (v) => Number(String(v ?? "").replace(/\D/g, "")) || 0;
const pretty = (v) => (num(v) ? fmt(num(v)) : "");
const WALLETS = [["naqd", "Naqd"], ["karta", "Karta"], ["bank", "Bank"]];

export function NewOrderModal({ line = "all", canPickLine, customers = [], leads = [], isAdmin, onClose, onSmeta, onCreated, onRequested }) {
  const [chats, setChats] = useState(null);
  const [name, setName] = useState("");
  const [chat, setChat] = useState(null); // { chatId, name, username, lead }
  const [title, setTitle] = useState("");
  const [sum, setSum] = useState("");
  const [basis, setBasis] = useState(null); // "paid" | "free"
  const [got, setGot] = useState("");
  const [w, setW] = useState("naqd");
  const [ln, setLn] = useState(line === "UVONYX" ? "UVONYX" : "UVIXPRINT");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ask, setAsk] = useState(null); // avans kam: { need, body }
  useEffect(() => { fetchTelegramChats().then((d) => setChats(Array.isArray(d) ? d : [])).catch(() => setChats([])); }, []);

  useEffect(() => { setErr(""); setAsk(null); }, [name, title, sum, basis, got, w, ln]); // tuzatilgach eski xato turmaydi

  const leadOf = useMemo(() => { const m = new Map(); for (const l of leads || []) if (l && !l.deletedAt && l.telegramChatId && !m.has(String(l.telegramChatId))) m.set(String(l.telegramChatId), l); return m; }, [leads]);
  const s = name.trim().toLowerCase();
  const chatList = useMemo(() => (chats || []).filter((c) => c.channel !== "instagram").map((c) => ({ chatId: String(c.chatId), lead: leadOf.get(String(c.chatId)) || null, name: leadOf.get(String(c.chatId))?.customer || c.name || "", username: String(c.username || "").replace(/^@/, ""), last: c.lastDate || "" }))
    .filter((c) => c.name && (!s || chat || `${c.name} ${c.username}`.toLowerCase().includes(s)))
    .sort((a, b) => String(b.last).localeCompare(String(a.last))).slice(0, 6), [chats, leadOf, s, chat]);
  const known = useMemo(() => (s && !chat ? customers.filter((c) => c.name.toLowerCase().includes(s) && !chatList.some((x) => x.name === c.name)).slice(0, 4) : []), [customers, s, chat, chatList]);

  async function save() {
    if (busy) return;
    const total = num(sum), paid = basis === "paid" ? num(got) : 0;
    const e = !name.trim() ? "Mijozni tanlang yoki ismini yozing" : !title.trim() ? "Ish nomini yozing" : !total ? "Kelishilgan summani yozing" : !basis ? "Asosni tanlang: to'lov bilanmi yoki to'lovsizmi" : basis === "paid" && !paid ? "Olingan pulni yozing" : paid > total ? "Olingan pul summadan ko'p" : "";
    if (e) { setErr(e); return; }
    setBusy(true); setErr(""); setAsk(null);
    const cust = !chat && customers.find((c) => c.name.toLowerCase() === s);
    const body = {
      ...(chat?.lead ? { leadId: chat.lead.id } : { customer: name.trim(), phone: cust?.phone || "", ...(chat ? { telegramChatId: chat.chatId, telegramUsername: chat.username } : {}) }),
      subcategory: ln, title: title.trim(), items: [{ id: "i1", kind: "ish", name: title.trim(), calc: "lump", cur: "uzs", price: total }],
      payments: paid ? [{ amount: paid, paymentType: w }] : [], source: chat ? "Telegram" : "Ustaxona",
      // Naqd va bank — darhol Pul'ga fakt; karta — karta xabari kelganda bog'lanadi
      ...(isAdmin ? { force: true, ...(paid && w !== "karta" ? { fact: { by: w === "bank" ? "bank" : "cash" } } : {}) } : {}),
    };
    try { const r = await convertQuote(body); onCreated(r); }
    catch (x) { if (/^Avans kamida/.test(x.message || "")) setAsk(body); setErr(x.message || "Saqlanmadi"); setBusy(false); }
  }
  async function request() { setBusy(true); setErr(""); try { const r = await requestQuoteOrder(ask); onRequested(r); } catch (x) { setErr(x.message); setBusy(false); } }

  const box = { border: `1px solid ${THEME.border}`, borderRadius: 12, padding: "12px 13px" };
  const lab = { display: "block", fontSize: 12.5, color: THEME.muted };
  const inp = { ...getInputStyle(), height: 44, marginTop: 4, fontSize: 15 };
  const opt = (on) => ({ minHeight: 44, borderRadius: 10, border: `1px solid ${on ? THEME.text : THEME.border2}`, background: on ? THEME.text : THEME.card, color: on ? THEME.card : THEME.text, fontFamily: "inherit", fontSize: 13.5, fontWeight: 600, cursor: "pointer", padding: "0 12px" });
  const chip = (on) => ({ minHeight: 38, borderRadius: 19, border: `1px solid ${on ? THEME.blue : THEME.border2}`, background: on ? THEME.blueBg : THEME.card, color: on ? THEME.blueText : THEME.text, fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", padding: "0 13px 0 6px", display: "inline-flex", alignItems: "center", gap: 7, maxWidth: "100%" });
  return (
    <Modal title="Yangi buyurtma" onClose={onClose} width={520}>
      <form data-testid="new-order-form" onSubmit={(e) => { e.preventDefault(); save(); }} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {canPickLine && line === "all" && <div role="group" aria-label="Korxona" style={{ display: "flex", gap: 6 }}>{[["UVIXPRINT", "UVIX"], ["UVONYX", "ONYX"]].map(([k, l]) => <button key={k} type="button" data-no-line={k} aria-pressed={ln === k} onClick={() => setLn(k)} style={{ ...opt(ln === k), minHeight: 38 }}>{l}</button>)}</div>}
        <div style={box}>
          <label style={lab}>Mijoz<input autoFocus value={name} onChange={(e) => { setName(e.target.value); setChat(null); }} placeholder="Ismini yozing yoki chatini tanlang" data-testid="no-name" style={inp} /></label>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 9 }}>
            {chats === null && <span style={{ fontSize: 12.5, color: THEME.muted }}>Chatlar yuklanmoqda…</span>}
            {chatList.map((c) => <button key={c.chatId} type="button" data-no-chat={c.chatId} aria-pressed={chat?.chatId === c.chatId} onClick={() => { setChat(c); setName(c.name); }} style={chip(chat?.chatId === c.chatId)}><Avatar name={c.name} size={26} chatId={c.chatId} /><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</span></button>)}
            {known.map((c) => <button key={c.id} type="button" data-no-cust={c.name} onClick={() => { setName(c.name); const l = c.chatLead; setChat(l ? { chatId: String(l.telegramChatId), name: c.name, username: l.telegramUsername || "", lead: l } : null); }} style={{ ...chip(false), padding: "0 13px" }}>{c.name}</button>)}
          </div>
          {chat && <div data-testid="no-tg" style={{ fontSize: 12.5, color: THEME.greenText, fontWeight: 600, marginTop: 8 }}>✈ Telegram chati ulanadi{chat.username ? ` · @${chat.username}` : ""}</div>}
        </div>
        <div style={{ ...box, display: "flex", flexDirection: "column", gap: 10 }}>
          <label style={lab}>Ish nomi<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Masalan: MDF panno" maxLength={100} data-testid="no-title" style={inp} /></label>
          <label style={lab}>Kelishilgan summa, so'm<input value={sum} onChange={(e) => setSum(pretty(e.target.value))} inputMode="numeric" placeholder="0" data-testid="no-sum" style={{ ...inp, fontWeight: 700 }} /></label>
        </div>
        <div style={box}>
          <div style={{ ...lab, marginBottom: 7 }}>Asos</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <button type="button" data-no-basis="paid" aria-pressed={basis === "paid"} onClick={() => { setBasis("paid"); setGot((g) => g || sum); }} style={opt(basis === "paid")}>To'lov bilan</button>
            <button type="button" data-no-basis="free" aria-pressed={basis === "free"} onClick={() => setBasis("free")} style={opt(basis === "free")}>To'lovsiz</button>
          </div>
          {basis === "paid" && <>
            <label style={{ ...lab, marginTop: 10 }}>Olingan pul, so'm<input value={got} onChange={(e) => setGot(pretty(e.target.value))} inputMode="numeric" placeholder="0" data-testid="no-got" style={inp} /></label>
            <div role="group" aria-label="Qayerga" style={{ display: "flex", gap: 6, marginTop: 8 }}>{WALLETS.map(([k, l]) => <button key={k} type="button" data-no-w={k} aria-pressed={w === k} onClick={() => setW(k)} style={{ ...opt(w === k), minHeight: 38, flex: 1 }}>{l}</button>)}</div>
            {w === "karta" && <div style={{ fontSize: 12.5, color: THEME.muted, marginTop: 7 }}>Karta puli Pul bo'limida karta xabari bilan bog'lanadi.</div>}
          </>}
        </div>
        <div style={{ fontSize: 12.5, color: THEME.muted }}>O'lcham so'ralmaydi: PRN bog'langanda o'zi tushadi.</div>
        {err && <div role="alert" data-testid="no-err" style={{ color: THEME.rose, fontSize: 13, fontWeight: 600 }}>{err}</div>}
        {ask && <Button type="button" onClick={request} disabled={busy} data-testid="no-ask">Rahbarga so'rov yuborish</Button>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Button type="button" variant="ghost" onClick={() => onSmeta({ customer: name.trim(), lead: chat?.lead || null })} data-testid="no-smeta"><FileText size={14} /> Smeta bilan ochish</Button>
          <span style={{ flex: 1 }} />
          <Button type="submit" disabled={busy} data-testid="no-save">{busy ? "Ochilmoqda…" : "Buyurtma ochish"}</Button>
        </div>
      </form>
    </Modal>
  );
}
