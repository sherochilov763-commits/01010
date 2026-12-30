// RipLinkPicker.jsx — «Ishni bog'lash» oynasi: RIP ishini buyurtmaga yoki Telegram chatga qo'lda bog'lash.
// 2026-12-30: yo'nalish (UVIX / UVONYX) va izoh ham shu yerda; buyurtma tanlash shart emas.
// Bir nechta fayl birdan (jobs) va «Chala» (hamma fayli emas; kutilgan soni ixtiyoriy) — buyurtma tanlanganda.
// Yorliqlar: Buyurtmalar · Telegram. RIP sanasidan ±3 kun (±7, Hammasi) va mijoz qidiruvi. Rasm o'xshatish, foiz yo'q.
import { useEffect, useMemo, useState } from "react";
import { Send, X } from "lucide-react";
import { THEME } from "../../theme.js";
import { Avatar, useIsMobile } from "../../components/ui.jsx";
import { orderTitle } from "../../components/OrderVisual.jsx";
import { fetchActiveChats, fetchTelegramChats } from "../../storage.js";
import { lineColor, lineOfOrder } from "../../lib/lines.js";
import { dayDiff, dayOf, ddmm, hmOf, lineLabel, nf } from "./ripLib.js";

const RANGES = [["3", "RIP sanasi ±3 kun"], ["7", "±7 kun"], ["all", "Hammasi"]];
const addDays = (k, n) => { const d = new Date(`${k}T00:00:00`); d.setDate(d.getDate() + n); return d; };

export function RipLinkPicker({ jobs, chala = {}, orders = [], leads = [], onPick, onClose }) {
  const phone = useIsMobile();
  // Hammasida bir xil bo'lgan qiymatlar; har xil bo'lsa — bo'sh (o'zgartirilmasa, tegilmaydi)
  const same = (f) => (jobs.every((j) => f(j) === f(jobs[0])) ? f(jobs[0]) : null);
  const many = jobs.length > 1;
  const linkKey = (j) => (j.link ? `${j.link.kind}:${j.link.orderId || j.link.chatId}` : "");
  const [job] = useState(() => ({ ...jobs[0], line: same((j) => j.line || null), note: same((j) => j.note || "") || "", link: same(linkKey) ? jobs[0].link : null }));
  const [tab, setTab] = useState("o");
  const [rg, setRg] = useState("3");
  const [q, setQ] = useState("");
  const was = job.link ? { kind: job.link.kind, id: String(job.link.orderId || job.link.chatId), name: job.link.client, username: job.link.username, label: `${job.link.client || "Mijoz"} · ${job.link.orderNumber ? `#${job.link.orderNumber}` : "Telegram"}` } : null;
  const [pick, setPickRaw] = useState(was);
  const [line, setLine] = useState(job.line || null);
  const [note, setNote] = useState(job.note || "");
  const [ch, setCh] = useState({}); // { [orderId]: { on, total } } — shu oynada o'zgartirilgani
  const oid = pick?.kind === "order" ? String(pick.id) : null;
  const chWas = { on: !!(oid && chala[oid]), total: oid && chala[oid]?.total ? String(chala[oid].total) : "" };
  const chNow = (oid && ch[oid]) || chWas;
  const setChala = (p) => setCh((m) => ({ ...m, [oid]: { ...chNow, ...p } }));
  const chDirty = !!oid && (chNow.on !== chWas.on || (chNow.on && chNow.total !== chWas.total));
  // Tanlangan qator yana bosilsa — tanlov olinadi; buyurtma tanlansa yo'nalish o'shaniki bo'ladi (o'zgartirsa bo'ladi)
  const setPick = (p, l) => { const off = pick && p && pick.kind === p.kind && String(pick.id) === String(p.id); setPickRaw(off ? null : p); if (!off && l) setLine(l); };
  const [chats, setChats] = useState(null);
  const [active, setActive] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const rd = dayOf(job);

  useEffect(() => { const k = (e) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  useEffect(() => { if (tab === "t" && !chats) fetchTelegramChats().then(setChats).catch(() => setChats([])); }, [tab, chats]);
  useEffect(() => {
    if (tab !== "t" || rg === "all") return;
    setActive(null);
    const n = Number(rg);
    fetchActiveChats(addDays(rd, -n).toISOString(), addDays(rd, n + 1).toISOString()).then(setActive).catch(() => setActive([]));
  }, [tab, rg, rd]);

  const s = q.trim().toLowerCase();
  const okDay = (d) => rg === "all" || (d && dayDiff(String(d).slice(0, 10), rd) <= Number(rg));
  const orderRows = useMemo(() => orders
    .filter((o) => o && !o.deletedAt && okDay(o.date) && (!s || `${o.customer || ""} ${o.orderNumber || ""} ${orderTitle(o)} ${o.place || ""}`.toLowerCase().includes(s)))
    .sort((a, b) => dayDiff(String(a.date || "").slice(0, 10) || rd, rd) - dayDiff(String(b.date || "").slice(0, 10) || rd, rd))
    .slice(0, 80), [orders, rg, s, rd]); // eslint-disable-line react-hooks/exhaustive-deps

  const leadByChat = useMemo(() => { const m = new Map(); for (const l of leads || []) if (l?.telegramChatId && !m.has(String(l.telegramChatId))) m.set(String(l.telegramChatId), l); return m; }, [leads]);
  const chatRows = useMemo(() => {
    if (!chats) return null;
    const info = (c) => { const l = leadByChat.get(String(c.chatId)); return { chatId: String(c.chatId), name: l?.customer || c.name || "Noma'lum", username: (l?.telegramUsername || c.username || "").replace(/^@/, ""), last: c.lastDate, text: c.lastText || "" }; };
    let base;
    if (rg === "all") base = [...chats].sort((a, b) => String(b.lastDate || "").localeCompare(String(a.lastDate || ""))).map(info);
    else {
      if (!active) return null;
      const byId = new Map(chats.map((c) => [String(c.chatId), c]));
      base = active.map((a) => { const c = byId.get(String(a.chatId)) || { chatId: a.chatId }; return { ...info(c), last: (typeof a.last === "string" ? a.last : a.last?.date) || c.lastDate }; })
        .sort((a, b) => dayDiff(localDay(a.last) || rd, rd) - dayDiff(localDay(b.last) || rd, rd) || String(b.last || "").localeCompare(String(a.last || "")));
    }
    return base.filter((c) => !s || `${c.name} ${c.username}`.toLowerCase().includes(s)).slice(0, 80);
  }, [chats, active, rg, s, leadByChat]);

  const linkChanged = (pick ? `${pick.kind}:${pick.id}` : "") !== (was ? `${was.kind}:${was.id}` : "");
  const dirty = linkChanged || chDirty || line !== (job.line || null) || note.trim() !== (job.note || "");
  // Yo'nalish belgisiz ketmasin: saqlashda so'raladi (aralash belgilangan bir nechta faylda — hammasida bor bo'lsa, so'ralmaydi)
  const [ask, setAsk] = useState(false);
  const noLine = !line && !(many && jobs.every((j) => j.line));
  async function confirm(l) {
    if (!dirty || busy) return;
    if (!l && noLine) { setAsk(true); return; }
    const ln = l || line;
    if (l) setLine(l);
    setAsk(false);
    setBusy(true); setErr("");
    const link = !linkChanged ? undefined : !pick ? null : pick.kind === "order" ? { kind: "order", orderId: pick.id } : { kind: "chat", chatId: pick.id, chatName: pick.name, username: pick.username };
    try { await onPick({ ...(ln !== (job.line || null) || (linkChanged && ln) ? { line: ln } : {}), ...(note.trim() !== (job.note || "") ? { note: note.trim() } : {}), ...(link !== undefined ? { link } : {}), ...(chDirty ? { chala: chNow.on ? { total: Number(chNow.total) || null } : null } : {}) }); }
    catch (e) { setErr(e.message || "Saqlab bo'lmadi"); setBusy(false); }
  }

  const row = (on) => ({ display: "flex", alignItems: "center", gap: 11, width: "100%", padding: "9px 11px", border: `1px solid ${on ? THEME.violet : THEME.border}`, borderRadius: 10, background: on ? THEME.violetSoft : THEME.card, textAlign: "left", cursor: "pointer", color: THEME.text, font: "inherit" });
  const radio = (on) => <span aria-hidden="true" style={{ width: 16, height: 16, borderRadius: "50%", border: on ? `5px solid ${THEME.violet}` : `1.5px solid ${THEME.dim}`, flexShrink: 0, boxSizing: "border-box" }} />;
  const chip = (on) => ({ height: 30, padding: "0 12px", borderRadius: 8, border: `1px solid ${on ? THEME.text : THEME.border}`, background: on ? THEME.text : THEME.card, color: on ? THEME.card : THEME.muted, fontSize: 13, fontWeight: 500, cursor: "pointer", whiteSpace: "nowrap" });
  const list = tab === "o" ? orderRows : chatRows;

  return (
    <div role="presentation" onClick={onClose} style={{ position: "fixed", inset: 0, background: THEME.isDark ? "rgba(0,0,0,0.6)" : "rgba(9,9,11,0.42)", zIndex: 320, display: "flex", justifyContent: "center", alignItems: phone ? "flex-end" : "flex-start", padding: phone ? 0 : "48px 16px", overflowY: "auto" }}>
      <div role="dialog" aria-modal="true" aria-label="Ishni bog'lash" data-testid="rip-picker" onClick={(e) => e.stopPropagation()}
        style={{ width: "100%", maxWidth: 620, background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: phone ? "16px 16px 0 0" : 14, boxShadow: THEME.shadowLg, display: "flex", flexDirection: "column", maxHeight: phone ? "92vh" : "none", overflow: "hidden" }}>
        <div style={{ padding: "14px 16px 12px", borderBottom: `1px solid ${THEME.border}`, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 17, flex: 1, color: THEME.text }}>{many ? `${jobs.length} ta faylni bog'lash` : "Ishni bog'lash"}</h3>
            <button type="button" onClick={onClose} aria-label="Yopish" style={{ border: `1px solid ${THEME.border}`, background: THEME.card, borderRadius: 8, padding: 6, display: "flex", cursor: "pointer", color: THEME.muted }}><X size={15} /></button>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", background: THEME.surface, borderRadius: 10, padding: 8 }}>
            {jobs.slice(0, phone ? 4 : 6).map((j) => <div key={j.id} style={{ width: many ? 44 : 52, height: many ? 44 : 52, borderRadius: 6, flexShrink: 0, background: `${THEME.chip} center/cover no-repeat`, backgroundImage: j.thumb ? `url('${j.thumb}')` : undefined }} />)}
            <div style={{ minWidth: 0 }}>
              <b style={{ wordBreak: "break-word", color: THEME.text }}>{many ? `${nf(jobs.reduce((a, j) => a + (Number(j.m2) || 0), 0))} m²` : job.name}</b>
              <div style={{ fontSize: 12.5, color: THEME.muted }}>{many ? `${jobs.length} ta fayl` : <>{job.w ? `${job.w} × ${job.h} mm · ` : ""}{nf(job.m2)} m² · RIP {ddmm(rd)} {hmOf(job)}</>}</div>
            </div>
          </div>
          <div role="group" aria-label="Yo'nalish" style={{ display: "flex", gap: 8 }}>
            {["UVIXPRINT", "UVONYX"].map((l) => {
              const on = line === l, c = lineColor(l, THEME.isDark);
              return <button key={l} type="button" data-pick-line={l} aria-pressed={on} onClick={() => setLine(on ? null : l)} style={{ flex: 1, height: phone ? 44 : 38, borderRadius: 10, border: on ? `2px solid ${c}` : `1px solid ${THEME.border}`, background: on ? `${c}1F` : THEME.card, color: on ? c : THEME.muted, font: "inherit", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>{lineLabel(l)}</button>;
            })}
          </div>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} aria-label="Izoh" data-testid="rip-note" placeholder="Izoh (ixtiyoriy), masalan: zal devori"
            style={{ height: phone ? 42 : 36, border: `1px solid ${THEME.border}`, borderRadius: 9, padding: "0 10px", font: "inherit", fontSize: phone ? 16 : 13.5, background: THEME.card, color: THEME.text, width: "100%", boxSizing: "border-box" }} />
          <div role="tablist" style={{ display: "flex", gap: 4, padding: 3, borderRadius: 9, background: THEME.chip }}>
            {[["o", "Buyurtmalar"], ["t", "Telegram"]].map(([k, t]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} data-testid={`rip-picker-tab-${k}`} onClick={() => { setTab(k); setQ(""); }}
                style={{ flex: 1, border: 0, borderRadius: 7, padding: "6px 10px", fontSize: 13, fontWeight: 600, cursor: "pointer", background: tab === k ? THEME.card : "transparent", color: tab === k ? THEME.text : THEME.muted, boxShadow: tab === k ? THEME.shadowSm : "none" }}>{t}</button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus={!phone} aria-label="Qidirish" data-testid="rip-picker-search"
              placeholder={tab === "o" ? "Mijoz yoki buyurtma raqami" : "Telegram nomi yoki @username"}
              style={{ flex: "1 1 200px", height: 32, border: `1px solid ${THEME.border}`, borderRadius: 8, padding: "0 10px", font: "inherit", fontSize: 13, background: THEME.card, color: THEME.text }} />
            {RANGES.map(([k, t]) => <button key={k} type="button" style={chip(rg === k)} onClick={() => setRg(k)}>{t}</button>)}
          </div>
        </div>
        <div style={{ padding: "10px 12px", display: "flex", flexDirection: "column", gap: 6, maxHeight: phone ? "none" : 360, overflowY: "auto", flex: 1 }}>
          {list === null && <div style={{ padding: 20, textAlign: "center", color: THEME.muted }}>Yuklanmoqda…</div>}
          {list && !list.length && <div style={{ padding: 20, textAlign: "center", color: THEME.muted, border: `1px dashed ${THEME.border}`, borderRadius: 10 }}>Bu oraliqda topilmadi — «Hammasi»ni bosing</div>}
          {tab === "o" && orderRows.map((o) => {
            const on = pick?.kind === "order" && String(pick.id) === String(o.id);
            return (
              <button key={o.id} type="button" data-testid="rip-pick-order" style={row(on)} onClick={() => setPick({ kind: "order", id: o.id, label: `${o.customer || "Mijoz"} · #${o.orderNumber || ""}` }, lineOfOrder(o))}>
                {radio(on)}
                <span style={{ minWidth: 0, flex: 1 }}>
                  <b style={{ display: "block", fontSize: 13.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{orderTitle(o)}</b>
                  <span style={{ fontSize: 12, color: THEME.muted }}>{o.orderNumber} · {o.customer || "—"}{o.place ? ` · ${o.place}` : ""}</span>
                </span>
                <span style={{ fontSize: 11, fontWeight: 700, color: lineColor(lineOfOrder(o), THEME.isDark) }}>{lineLabel(lineOfOrder(o))}</span>
                <em style={{ fontStyle: "normal", fontSize: 12, color: THEME.dim, whiteSpace: "nowrap" }}>{o.date ? ddmm(String(o.date).slice(0, 10)) : ""}</em>
              </button>
            );
          })}
          {tab === "t" && (chatRows || []).map((c) => {
            const on = pick?.kind === "chat" && pick.id === c.chatId;
            return (
              <button key={c.chatId} type="button" data-testid="rip-pick-chat" style={row(on)} onClick={() => setPick({ kind: "chat", id: c.chatId, name: c.name, username: c.username, label: `${c.name} · Telegram` })}>
                {radio(on)}
                <Avatar name={c.name} size={34} chatId={c.chatId} />
                <span style={{ minWidth: 0, flex: 1 }}>
                  <b style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 13.5, whiteSpace: "nowrap", overflow: "hidden" }}><Send size={12} color="#2AABEE" aria-hidden="true" />{c.name} {c.username && <span style={{ fontWeight: 400, fontSize: 12, color: THEME.muted }}>@{c.username}</span>}</b>
                  <span style={{ fontSize: 12, color: THEME.muted, display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.text}</span>
                </span>
                <em style={{ fontStyle: "normal", fontSize: 12, color: THEME.dim, whiteSpace: "nowrap" }}>{localDay(c.last) ? ddmm(localDay(c.last)) : ""}</em>
              </button>
            );
          })}
        </div>
        {oid && (
          <div style={{ padding: "0 12px 10px" }}>
            <label htmlFor="rip-chala" style={{ display: "flex", gap: 11, alignItems: "center", padding: "9px 11px", borderRadius: 10, background: THEME.amberBg, color: THEME.amberText, cursor: "pointer" }}>
              <input id="rip-chala" type="checkbox" data-testid="rip-chala" checked={chNow.on} onChange={(e) => setChala({ on: e.target.checked })} style={{ width: 20, height: 20, flexShrink: 0, margin: 0 }} />
              <span style={{ flex: 1, minWidth: 0, fontSize: 12.5 }}><b style={{ fontSize: 13.5 }}>Chala</b> · hamma fayli emas, qolgani boshqa kuni</span>
            </label>
            {chNow.on && (
              <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 8 }}>
                <label htmlFor="rip-chala-n" style={{ flex: 1, fontSize: 13, color: THEME.text }}>Jami nechta fayl bo'lishi kerak? <span style={{ color: THEME.muted }}>(bilmasangiz, bo'sh qoldiring)</span></label>
                <input id="rip-chala-n" data-testid="rip-chala-total" inputMode="numeric" value={chNow.total} onChange={(e) => setChala({ total: e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 4) })}
                  style={{ width: 72, height: 40, boxSizing: "border-box", textAlign: "center", border: `1px solid ${THEME.border2}`, borderRadius: 9, font: "inherit", fontSize: 16, fontWeight: 600, background: THEME.card, color: THEME.text }} />
              </div>
            )}
          </div>
        )}
        {ask && noLine ? (
          <div role="alertdialog" aria-label="Yo'nalishni tanlang" data-testid="rip-ask-line" style={{ padding: "12px 16px 14px", borderTop: `1px solid ${THEME.border}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
              <b style={{ flex: 1, fontSize: 14.5, color: THEME.text }}>{many ? `Bu ${jobs.length} ta fayl` : "Bu ish"} UVIX'nikimi yoki UVONYX'nikimi?</b>
              <button type="button" onClick={() => setAsk(false)} style={{ minHeight: 32, border: 0, background: "none", color: THEME.muted, font: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Orqaga</button>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              {["UVIXPRINT", "UVONYX"].map((l) => { const c = lineColor(l, THEME.isDark); return <button key={l} type="button" data-ask-line={l} autoFocus={l === "UVIXPRINT"} onClick={() => confirm(l)} style={{ flex: 1, height: 46, borderRadius: 10, border: `2px solid ${c}`, background: `${c}1F`, color: c, font: "inherit", fontSize: 15, fontWeight: 700, cursor: "pointer" }}>{lineLabel(l)}</button>; })}
            </div>
          </div>
        ) : <div style={{ padding: "11px 16px", borderTop: `1px solid ${THEME.border}`, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <p style={{ flex: phone ? "1 1 80px" : "1 1 200px", margin: 0, fontSize: 12.5, color: err ? THEME.roseText : THEME.muted }}>{err || [lineLabel(line), pick?.label].filter(Boolean).join(" · ") || "Yo'nalishni belgilang; buyurtma bo'lmasa, tanlamang"}</p>
          <button type="button" onClick={onClose} style={{ height: 36, border: `1px solid ${THEME.border}`, background: THEME.card, color: THEME.text, borderRadius: 10, padding: "0 12px", fontSize: 13, fontWeight: 500, cursor: "pointer" }}>Bekor qilish</button>
          <button type="button" data-testid="rip-picker-confirm" disabled={!dirty || busy} onClick={() => confirm()}
            style={{ height: 36, border: 0, borderRadius: 10, background: dirty ? THEME.primarySolid : THEME.chip, color: dirty ? "#fff" : THEME.muted, fontWeight: 600, fontSize: 13, padding: "0 14px", cursor: dirty ? "pointer" : "default" }}>{busy ? "Saqlanmoqda…" : "Saqlash"}</button>
        </div>}
      </div>
    </div>
  );
}

function localDay(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
