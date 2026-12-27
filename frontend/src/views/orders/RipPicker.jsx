// RipPicker.jsx — 219: buyurtmaga PRN bog'lash oynasi (tasdiqlangan chizma, 27-dekabr).
// Buyurtma sanasi atrofidan boshlanadi (7 kun oldin … 14 kun keyin, eng yaqini tepada); kalendardan istalgan kun; o'lcham bilan qidiruv — hamma oylardan.
// Bir nechta fayl birdan bog'lanadi. Dastur o'zi tanlamaydi. Oyna body'ga chiqariladi — «shisha» panel ichida qisilib qolmasin.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { Button, Modal, getInputStyle, useIsMobile } from "../../components/ui.jsx";
import { orderTitle } from "../../components/OrderVisual.jsx";
import { fetchRipJobs, linkRipJob } from "../../storage.js";
import { todayStr } from "../../lib/format.js";
import { THEME } from "../../theme.js";
import { dayGap, inOrderDays, ripSearch } from "./ripFind.js";
import { m2Text, ripArea } from "./ripOrders.js";

const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const dayOf = (j) => String(j.at).slice(0, 10);
const shift = (m, d) => { const [y, mo] = m.split("-").map(Number); const t = new Date(y, mo - 1 + d, 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`; };
const dayName = (d) => `${Number(d.slice(8))}-${MONTHS[Number(d.slice(5, 7)) - 1].toLowerCase()}`;
const gapText = (g) => (g === 0 ? "buyurtma kuni" : g > 0 ? `buyurtmadan ${g} kun keyin` : `${-g} kun oldin`);
const mark = (j) => (j.qayta === true ? "Qayta RIP" : j.brak ? "Brak" : j.namuna ? "Namuna" : "");

export function RipPicker({ order, chatId, onDone, onClose }) {
  const phone = useIsMobile();
  const od = /^\d{4}-\d{2}-\d{2}/.test(order.date || "") ? order.date.slice(0, 10) : todayStr();
  const [all, setAll] = useState(null);
  const [mode, setMode] = useState("near"); // near | mine | all
  const [month, setMonth] = useState(od.slice(0, 7));
  const [day, setDay] = useState("");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { fetchRipJobs().then((d) => setAll(d.jobs || [])).catch((e) => { setAll([]); setErr(e.message); }); }, []);

  const mine = (j) => !!chatId && j.link?.kind === "chat" && String(j.link.chatId) === String(chatId);
  const free = useMemo(() => (all || []).filter((j) => !j.link || mine(j)), [all, chatId]); // eslint-disable-line react-hooks/exhaustive-deps
  const perDay = useMemo(() => { const m = new Map(); for (const j of free) m.set(dayOf(j), (m.get(dayOf(j)) || 0) + 1); return m; }, [free]);
  const near = free.filter((j) => inOrderDays(dayOf(j), od)), ofMine = free.filter(mine);
  const s = q.trim();
  const list = s ? free.filter((j) => ripSearch(j, s)) : day ? free.filter((j) => dayOf(j) === day) : mode === "near" ? near : mode === "mine" ? ofMine : free.filter((j) => dayOf(j).startsWith(month));
  const groups = useMemo(() => {
    const m = new Map();
    for (const j of [...list].sort((a, b) => String(a.at).localeCompare(String(b.at)))) { if (!m.has(dayOf(j))) m.set(dayOf(j), []); m.get(dayOf(j)).push(j); }
    const byNear = mode === "near" && !day && !s;
    return [...m.entries()].sort(([a], [b]) => (byNear ? Math.abs(dayGap(a, od)) - Math.abs(dayGap(b, od)) || b.localeCompare(a) : b.localeCompare(a))).slice(0, 60);
  }, [list, mode, day, s, od]);
  const picked = free.filter((j) => sel.has(j.id));
  const toggle = (id) => setSel((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const goMonth = (d) => { setMonth((m) => shift(m, d)); setMode("all"); setDay(""); setQ(""); };

  async function save() {
    if (!picked.length || busy) return;
    setBusy(true); setErr("");
    const done = [];
    try { for (const j of picked) { await linkRipJob(j.id, { kind: "order", orderId: order.id }); done.push(j.id); } await onDone(picked.length); }
    catch (e) { setSel((x) => new Set([...x].filter((id) => !done.includes(id)))); setAll((a) => a.filter((j) => !done.includes(j.id))); setErr(`${done.length ? `${done.length} tasi bog'landi, qolgani yo'q: ` : ""}${e.message}`); setBusy(false); }
  }

  const [y, mo] = month.split("-").map(Number);
  const lead = (new Date(y, mo - 1, 1).getDay() + 6) % 7, days = new Date(y, mo, 0).getDate();
  const nav = { width: 38, height: 38, borderRadius: 10, border: `1px solid ${THEME.border}`, background: THEME.card, color: THEME.text, display: "grid", placeItems: "center", cursor: "pointer" };
  const seg = (k, l) => { const on = mode === k && !day && !s; return <button key={k} type="button" data-rp-mode={k} aria-pressed={on} onClick={() => { setMode(k); setDay(""); setQ(""); if (k === "near") setMonth(od.slice(0, 7)); }} style={{ flex: phone ? 1 : undefined, height: 36, border: 0, borderRadius: 8, padding: phone ? "0 6px" : "0 13px", fontFamily: "inherit", fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", cursor: "pointer", background: on ? THEME.card : "transparent", color: on ? THEME.text : THEME.muted, boxShadow: on ? THEME.shadowSm : "none" }}>{l}</button>; };
  const cal = (
    <div data-testid="rp-cal" style={{ minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <button type="button" aria-label="Oldingi oy" onClick={() => goMonth(-1)} style={nav}><ChevronLeft size={16} /></button>
        <b data-testid="rp-month" style={{ fontSize: 14 }}>{MONTHS[mo - 1]} {y}</b>
        <button type="button" aria-label="Keyingi oy" onClick={() => goMonth(1)} style={nav}><ChevronRight size={16} /></button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 3, textAlign: "center" }}>
        {["Du", "Se", "Cho", "Pa", "Ju", "Sha", "Ya"].map((w) => <span key={w} style={{ fontSize: 11.5, color: THEME.muted }}>{w}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`e${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const d = `${month}-${String(i + 1).padStart(2, "0")}`, n = perDay.get(d) || 0, on = day === d;
          return <button key={d} type="button" data-rp-day={d} disabled={!n} aria-pressed={on} title={d === od ? "Buyurtma ochilgan kun" : undefined} onClick={() => { setDay(on ? "" : d); setQ(""); }}
            style={{ height: phone ? 38 : 42, padding: 0, borderRadius: 9, border: `1px solid ${d === od ? THEME.amber : "transparent"}`, background: on ? THEME.blue : n ? THEME.chip : "transparent", color: on ? (THEME.isDark ? "#06121E" : "#fff") : n ? THEME.text : THEME.dim, fontFamily: "inherit", fontSize: 13, fontWeight: n ? 700 : 500, lineHeight: 1.2, cursor: n ? "pointer" : "default" }}>
            {i + 1}{n > 0 && <span style={{ display: "block", fontSize: 10.5, color: on ? "inherit" : THEME.greenText }}>{n} ta</span>}</button>;
        })}
      </div>
      <div style={{ fontSize: 12.5, color: THEME.muted, marginTop: 9 }}><span style={{ display: "inline-block", width: 11, height: 11, borderRadius: 4, border: `1px solid ${THEME.amber}`, marginRight: 6, verticalAlign: -1 }} />buyurtma ochilgan kun</div>
    </div>
  );
  return createPortal(
    <div style={{ fontFamily: THEME.font, color: THEME.text }}>
      <Modal title="PRN bog'lash" onClose={onClose} width={1040}>
        <div data-testid="rip-pick">
          <div style={{ marginBottom: 12 }}><b style={{ fontSize: 15 }}>{orderTitle(order)}</b><div style={{ fontSize: 12.5, color: THEME.muted }}>{[order.customer, order.orderNumber, `${dayName(od)}da ochilgan`].filter(Boolean).join(" · ")}</div></div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
            <div role="group" aria-label="Qaysi fayllar" style={{ display: "flex", background: THEME.chip, borderRadius: 11, padding: 3, ...(phone ? { width: "100%" } : {}) }}>{seg("near", "Buyurtma kunlari")}{chatId && seg("mine", `Shu mijoz${ofMine.length ? ` · ${ofMine.length}` : ""}`)}{seg("all", "Hammasi")}</div>
            <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setDay(""); }} placeholder="O'lcham yoki fayl nomi: 600 400" aria-label="Qidirish" data-testid="rip-pick-q" style={{ ...getInputStyle(), flex: "1 1 200px", width: "auto", height: 42, fontSize: phone ? 16 : 13.5 }} />
          </div>
          {all === null ? <div style={{ padding: 30, color: THEME.muted }}>Yuklanmoqda…</div> : (
            <div style={{ display: "grid", gridTemplateColumns: phone ? "minmax(0, 1fr)" : "270px minmax(0, 1fr)", gap: 18, alignItems: "start" }}>
              {(!phone || (mode === "all" && !s)) && cal}
              <div data-testid="rp-list" style={phone ? {} : { maxHeight: "50vh", minHeight: 320, overflowY: "auto", paddingRight: 6 }}>
                {!groups.length && <div data-testid="rp-empty" style={{ padding: "20px 0", color: THEME.muted, fontSize: 13.5, lineHeight: 1.5 }}>{!free.length ? "Bog'lanmagan ish yo'q. Yangi ishlar RIP Arxivga Excel yuklanganda tushadi." : s ? "Bunday o'lcham yoki nom topilmadi." : mode === "near" ? `Buyurtma kunlarida bog'lanmagan fayl yo'q. ${phone ? "«Hammasi»ni bosib, kalendardan kunni tanlang" : "Kalendardan boshqa kunni bosing"} yoki o'lchamini yozing.` : mode === "mine" ? "Shu mijoz chatiga bog'langan fayl yo'q." : "Bu oyda bog'lanmagan fayl yo'q."}</div>}
                {groups.map(([d, js]) => (
                  <section key={d} data-rp-group={d} style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: THEME.muted, marginBottom: 7 }}>{dayName(d)} <span style={{ color: THEME.amberText || THEME.amber }}>{gapText(dayGap(d, od))}</span></div>
                    <div style={{ display: "grid", gridTemplateColumns: phone ? "repeat(2, minmax(0, 1fr))" : "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 }}>
                      {js.map((j) => { const on = sel.has(j.id); return (
                        <button key={j.id} type="button" data-rip-pick={j.id} aria-pressed={on} disabled={busy} onClick={() => toggle(j.id)}
                          style={{ position: "relative", minWidth: 0, padding: 0, border: `1px solid ${on ? THEME.blue : THEME.border}`, boxShadow: on ? `0 0 0 1px ${THEME.blue}` : "none", borderRadius: 12, overflow: "hidden", background: THEME.card, color: THEME.text, textAlign: "left", fontFamily: "inherit", cursor: "pointer" }}>
                          <span style={{ display: "block", height: 100, background: `${THEME.chip} center/contain no-repeat`, backgroundImage: j.thumb ? `url("${j.thumb}")` : undefined }} />
                          {on && <span style={{ position: "absolute", top: 7, right: 7, width: 26, height: 26, borderRadius: "50%", background: THEME.blue, color: THEME.isDark ? "#06121E" : "#fff", display: "grid", placeItems: "center" }}><Check size={15} strokeWidth={3} /></span>}
                          <span style={{ display: "block", padding: "8px 10px 10px", fontSize: 12.5, color: THEME.muted }}>
                            <b style={{ display: "block", fontSize: 13.5, color: THEME.text }}>{j.w ? `${j.w} × ${j.h} mm` : "o'lchamsiz"}</b>
                            <span title={j.name} style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{j.name}</span>
                            {String(j.at).slice(11, 16)}{mark(j) ? ` · ${mark(j)}` : ""}{mine(j) ? <b style={{ color: THEME.blueText }}> · shu mijoz</b> : null}
                          </span>
                        </button>); })}
                    </div>
                  </section>
                ))}
              </div>
            </div>
          )}
          {err && <div role="alert" style={{ color: THEME.rose, fontSize: 13, marginTop: 10 }}>{err}</div>}
          <div style={{ display: "flex", alignItems: "center", gap: 10, position: "sticky", bottom: 0, margin: "14px -20px -20px", padding: "12px 20px", background: THEME.isDark ? "#17181C" : "#fff", borderTop: `1px solid ${THEME.border}` }}>
            <span data-testid="rp-sum" style={{ flex: 1, fontSize: 13, color: THEME.muted }}>{picked.length ? `${picked.length} ta tanlandi · ${m2Text(ripArea(picked))}` : "Faylni bosib belgilang"}</span>
            <Button onClick={save} disabled={!picked.length || busy} data-testid="rp-save" style={{ minHeight: 42, padding: "0 20px" }}>{busy ? "Bog'lanmoqda…" : "Bog'lash"}</Button>
          </div>
        </div>
      </Modal>
    </div>, document.body);
}
