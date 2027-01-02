// CustomerBlocks.jsx — Buyurtmalar «Mijoz bo'yicha» (tasdiqlangan chizma, 31.12.2026): har mijoz alohida blok.
// Yopiq holda: soni, m², jami, to'langani, qarzi. Ochiq: har buyurtma bitta qator, to'lovlari bitta ustunda.
// Sariq qism — RIP Arxiv va Pul'da shu mijozga bog'langan, hali buyurtma bo'lmagan fayl va pul: «Buyurtma qilish» (faqat rahbar).
import { useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, Wallet } from "lucide-react";
import { Avatar } from "../../components/ui.jsx";
import { orderTitle } from "../../components/OrderVisual.jsx";
import { THEME } from "../../theme.js";
import { fmt } from "../../lib/format.js";
import { orderDebt, orderTotalPaid } from "../../lib/finance.js";
import { payLines } from "../../lib/orderPays.js";
import { orderFromCollected } from "../../storage.js";
import { ChalaTag, WorkThumb } from "./OrderBits.jsx";
import { m2Text } from "./ripOrders.js";

const num = (s) => Number(String(s ?? "").replace(/\D/g, "").slice(0, 12)) || 0;
const dm = (d) => { const s = String(d || ""); return s.length >= 10 ? `${s.slice(8, 10)}.${s.slice(5, 7)}` : ""; };
const m2 = (n) => m2Text(n).replace(" m²", "");
const amber = () => THEME.amberText || THEME.amber;
const pk = (p) => `${p.src}:${p.id}`;

export function PayList({ lines }) {
  if (!lines.length) return <span style={{ color: amber(), fontWeight: 600 }}>To'lov yo'q</span>;
  return lines.map((p, i) => (
    <span key={p.id} data-pay-line={p.waiting ? "wait" : "ok"} style={{ display: "grid", gridTemplateColumns: "62px 42px 1fr", gap: "0 6px", fontSize: 13, fontWeight: 600, color: p.waiting ? amber() : THEME.greenText, fontVariantNumeric: "tabular-nums", ...(i ? { borderTop: `1px solid ${THEME.border}`, marginTop: 4, paddingTop: 4 } : {}) }}>
      <span>{p.waiting ? "!" : "✓"} {p.name}</span><span>{p.day}</span><b style={{ textAlign: "right", whiteSpace: "nowrap" }}>{fmt(p.amount)}</b>
      {(p.waiting || p.split) && <span style={{ gridColumn: "1 / -1", fontWeight: 400, fontSize: 12, color: THEME.muted }}>{p.waiting ? "tasdiqlanmagan" : `${fmt(p.split.total)} ${p.split.n} ta buyurtmaga bo'lingan`}</span>}
    </span>
  ));
}

function CollectBox({ client, name, leadId, phone, line, canPickLine, lastLine, onDone, cards }) {
  const [offF, setOffF] = useState(() => new Set()), [offP, setOffP] = useState(() => new Set());
  const [title, setTitle] = useState(""), [sum, setSum] = useState("");
  const files = client.files.filter((f) => !offF.has(f.id)), pays = client.pays.filter((p) => !offP.has(pk(p)));
  const auto = pays.find((p) => p.line)?.line || files.find((f) => f.line)?.line || lastLine || "UVIXPRINT";
  const [ln, setLn] = useState(null);
  const use = canPickLine ? ln || auto : line;
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const flip = (set) => (k) => { setErr(""); set((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; }); };
  const got = pays.reduce((a, p) => a + p.amount, 0), price = num(sum);
  async function save(e) {
    e.preventDefault(); if (busy) return;
    const bad = !files.length && !pays.length ? "Kamida bitta fayl yoki pulni belgilang" : !title.trim() ? "Ish nomini yozing" : !price ? "Kelishilgan summani yozing" : price < got ? `Belgilangan pul ${fmt(got)}, summa undan kam bo'lmasin` : "";
    if (bad) { setErr(bad); return; }
    setBusy(true); setErr("");
    try { await onDone(await orderFromCollected({ chatId: client.chatId, customer: name, title: title.trim(), price, line: use, leadId, phone, files: files.map((f) => f.id), pays: pays.map(({ src, id }) => ({ src, id })) })); setTitle(""); setSum(""); }
    catch (x) { setErr(x.message || "Saqlanmadi"); }
    setBusy(false);
  }
  const tick = (on) => ({ width: 20, height: 20, borderRadius: 6, flexShrink: 0, display: "grid", placeItems: "center", border: `1.5px solid ${on ? THEME.blue : THEME.border2}`, background: on ? THEME.blue : THEME.card, color: THEME.isDark ? "#06121E" : "#fff" });
  const inp = { height: 42, borderRadius: 9, border: `1px solid ${THEME.amber}66`, background: THEME.card, color: THEME.text, padding: "0 11px", fontFamily: "inherit", fontSize: cards ? 16 : 14, minWidth: 0, boxSizing: "border-box" };
  return (
    <form data-testid="collect" data-collect={client.chatId} onSubmit={save} style={{ background: THEME.amberBg, borderTop: `1px solid ${THEME.amber}55`, padding: cards ? "12px 14px" : "14px 18px", display: "grid", gap: 12 }}>
      <div style={{ fontSize: 13.5, color: amber() }}><b>Hali buyurtma emas</b> · {[client.files.length ? `${files.length} / ${client.files.length} fayl · ${m2Text(files.reduce((a, f) => a + (Number(f.m2) || 0), 0))}` : "", client.pays.length ? `pul ${fmt(got)}` : ""].filter(Boolean).join(" · ")}</div>
      <div style={{ display: "grid", gridTemplateColumns: cards || !client.pays.length || !client.files.length ? "minmax(0, 1fr)" : "minmax(0, 1.6fr) minmax(220px, 1fr)", gap: 14, alignItems: "start" }}>
        {client.files.length > 0 && <div className="uvix-scroll" style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${cards ? 96 : 104}px, 1fr))`, gap: 8, maxHeight: 250, overflowY: "auto" }}>
          {client.files.map((j) => { const on = !offF.has(j.id); return (
            <button key={j.id} type="button" data-col-file={j.id} aria-pressed={on} onClick={() => flip(setOffF)(j.id)} title={j.name} style={{ position: "relative", padding: 0, border: `1px solid ${on ? THEME.blue : THEME.border}`, borderRadius: 10, overflow: "hidden", background: THEME.card, color: THEME.text, fontFamily: "inherit", textAlign: "left", cursor: "pointer", opacity: on ? 1 : 0.6 }}>
              <span style={{ display: "block", height: 62, background: `${THEME.chip} center/contain no-repeat`, backgroundImage: j.thumb ? `url("${j.thumb}")` : undefined }} />
              <span style={{ ...tick(on), position: "absolute", top: 5, right: 5 }}>{on && <Check size={13} strokeWidth={3} />}</span>
              <span style={{ display: "block", padding: "5px 8px 6px", fontSize: 12, color: THEME.muted }}><b style={{ display: "block", color: THEME.text }}>{j.w ? `${j.w} × ${j.h}` : "o'lchamsiz"}</b>{dm(j.at)}</span>
            </button>); })}
        </div>}
        {client.pays.length > 0 && <div style={{ display: "grid", gap: 6 }}>
          {client.pays.map((p) => { const on = !offP.has(pk(p)); return (
            <button key={pk(p)} type="button" data-col-pay={pk(p)} aria-pressed={on} onClick={() => flip(setOffP)(pk(p))} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 44, padding: "0 12px", borderRadius: 10, border: `1px solid ${on ? THEME.blue : THEME.border}`, background: THEME.card, color: THEME.text, fontFamily: "inherit", fontSize: 13.5, textAlign: "left", cursor: "pointer", opacity: on ? 1 : 0.65 }}>
              <span style={tick(on)}>{on && <Check size={13} strokeWidth={3} />}</span><span style={{ flex: 1, minWidth: 0 }}>{p.type === "karta" ? `Karta${p.card ? ` ••${p.card}` : ""}` : "Naqd"} · {dm(p.date)}</span><b style={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{fmt(p.amount)}</b>
            </button>); })}
        </div>}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <input value={title} onChange={(e) => { setTitle(e.target.value); setErr(""); }} maxLength={100} placeholder="Ish nomi" aria-label="Ish nomi" data-testid="col-title" style={{ ...inp, flex: "2 1 150px" }} />
        <input value={sum} onChange={(e) => { const n = num(e.target.value); setSum(n ? fmt(n) : ""); setErr(""); }} inputMode="numeric" placeholder="Kelishilgan summa" aria-label="Kelishilgan summa" data-testid="col-sum" style={{ ...inp, flex: "1 1 130px", fontWeight: 700 }} />
        {canPickLine && <span role="group" aria-label="Korxona" style={{ display: "inline-flex", gap: 4 }}>{[["UVIXPRINT", "UVIX"], ["UVONYX", "ONYX"]].map(([k, l]) => <button key={k} type="button" data-col-line={k} aria-pressed={use === k} onClick={() => setLn(k)} style={{ height: 42, padding: "0 12px", borderRadius: 9, border: `1px solid ${use === k ? THEME.text : THEME.border2}`, background: use === k ? THEME.text : THEME.card, color: use === k ? THEME.card : THEME.text, fontFamily: "inherit", fontWeight: 600, fontSize: 13, cursor: "pointer" }}>{l}</button>)}</span>}
        <button type="submit" disabled={busy} data-testid="col-save" style={{ height: 42, padding: "0 18px", border: 0, borderRadius: 9, background: THEME.isDark ? "#F0C277" : THEME.amberSolid, color: THEME.isDark ? "#221700" : "#fff", fontFamily: "inherit", fontWeight: 700, fontSize: 14, cursor: "pointer", flex: cards ? "1 1 100%" : undefined }}>{busy ? "Ochilmoqda…" : "Buyurtma qilish"}</button>
      </div>
      {err ? <div role="alert" data-testid="col-err" style={{ color: THEME.roseText, fontWeight: 600, fontSize: 13 }}>{err}</div> : price > 0 && price >= got ? <div data-testid="col-rest" style={{ fontSize: 13, color: THEME.muted }}>To'langan {fmt(got)} · qarz <b style={{ color: price > got ? THEME.rose : THEME.green }}>{fmt(price - got)}</b></div> : null}
    </form>
  );
}

export function CustomerBlocks({ groups, width, isMobile, isAdmin, line, canPickLine, expanded, setExpanded, forceOpen, sort, setSort, boxRef, chatOf, stageOf, stageLabel, ripBy, chalaBy, areaOf, splitIdx, selectedId, onOpen, onBatch, onCreated }) {
  const mode = isMobile || width < 720 ? "cards" : width < 1000 ? "compact" : "full";
  const cards = mode === "cards", full = mode === "full";
  const GRID = full ? "minmax(150px,1.5fr) 108px 52px 104px 56px 108px minmax(200px,1.5fr) 108px" : "minmax(130px,1.3fr) 56px 96px minmax(180px,1.4fr) 100px";
  const allOpen = groups.length > 0 && groups.every((g) => expanded.has(g.id));
  const T = useMemo(() => groups.reduce((a, g) => ({ n: a.n + g.orders.length, m2: a.m2 + g.m2, sum: a.sum + g.total, paid: a.paid + g.paid, debt: a.debt + g.debtShown }), { n: 0, m2: 0, sum: 0, paid: 0, debt: 0 }), [groups]);
  const st = (l, v, color, key) => <span data-st={key} style={{ textAlign: "right", minWidth: cards ? 0 : key === "m2" ? 48 : 96, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", fontWeight: 700, fontSize: cards ? 14 : 15, color }}><small style={{ display: "block", fontWeight: 400, fontSize: 12, color: THEME.muted }}>{l}</small>{v}</span>;
  const box = { background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 14, overflow: "hidden", marginBottom: 10 };
  const head = { display: "flex", alignItems: "center", gap: cards ? 10 : 14, minHeight: 64, padding: cards ? "9px 12px" : "9px 18px 9px 14px", background: THEME.isDark ? THEME.hover : THEME.surface };
  const cell = { minWidth: 0 }, right = { ...cell, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
  const toggle = (id) => setExpanded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const pics = (o) => {
    const l = (ripBy[o.id] || []).filter((j) => j.thumb && !j.brak && !j.namuna && !j.qayta);
    if (l.length < 2 || cards || !full) return <WorkThumb order={o} rip={ripBy[o.id]} chatId={chatOf(o.customer)} size={44} />;
    return <span style={{ display: "flex", gap: 4, alignItems: "center" }}>{l.slice(0, 2).map((j) => <img key={j.id} src={j.thumb} alt="" loading="lazy" style={{ width: 42, height: 42, borderRadius: 9, objectFit: "cover", background: THEME.chip }} />)}{l.length > 2 && <small style={{ color: THEME.muted }}>+{l.length - 2}</small>}</span>;
  };
  const row = (o) => {
    const d = orderDebt(o), s = stageOf(o), lines = payLines(o, splitIdx), on = selectedId === o.id;
    const base = { role: "button", tabIndex: 0, "data-order-row": o.orderNumber, className: "uvix-row", onClick: () => onOpen(o), onKeyDown: (e) => { if (e.key === "Enter") onOpen(o); } };
    const debt = d > 0 ? <b style={{ color: THEME.rose }}>{fmt(d)}</b> : <b style={{ color: THEME.green }}>to'langan</b>;
    const nameBox = <span style={cell}><b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 600 }}>{orderTitle(o)}</b><span style={{ fontSize: 12, color: THEME.muted, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>{o.orderNumber}{chalaBy[o.id] && <ChalaTag c={chalaBy[o.id]} />}</span></span>;
    if (cards) return (
      <div key={o.id} {...base} style={{ display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", gap: "4px 12px", alignItems: "center", padding: "12px 14px", borderTop: `1px solid ${THEME.border}`, cursor: "pointer" }}>
        {pics(o)}{nameBox}<b style={right}>{fmt(o.agreementUzs || 0)}</b>
        <span style={{ gridColumn: "1 / 3", fontSize: 12.5, color: THEME.muted }}>{[dm(o.date), stageLabel(o, s)].filter(Boolean).join(" · ")}</span><span style={{ ...right, fontSize: 13 }}>{debt}</span>
        <span style={{ gridColumn: "1 / -1" }}><PayList lines={lines} /></span>
      </div>);
    return (
      <div key={o.id} {...base} style={{ display: "grid", gridTemplateColumns: GRID, gap: 12, alignItems: "center", padding: "9px 18px 9px 62px", borderTop: `1px solid ${THEME.border}`, cursor: "pointer", background: on ? THEME.navActiveBg : undefined, fontSize: 13.5 }}>
        {nameBox}<span style={cell}>{pics(o)}</span>
        {full && <><span>{dm(o.date)}</span><span style={{ ...cell, overflow: "hidden", textOverflow: "ellipsis" }}>{stageLabel(o, s) || "—"}</span><span style={{ fontVariantNumeric: "tabular-nums" }}>{areaOf(o) ? m2(areaOf(o)) : "—"}</span></>}
        <b style={right}>{fmt(o.agreementUzs || 0)}</b><span style={cell}><PayList lines={lines} /></span><span style={right}>{debt}</span>
      </div>);
  };
  return (
    <div data-testid="customer-groups" data-mode={mode} ref={boxRef} style={{ maxWidth: 1600, margin: "0 auto", paddingBottom: 76 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "2px 4px 8px", flexWrap: "wrap" }}>
        <button type="button" data-testid="expand-all" aria-expanded={allOpen} onClick={() => setExpanded(allOpen ? new Set() : new Set(groups.map((g) => g.id)))} style={{ display: "inline-flex", alignItems: "center", gap: 9, minHeight: 40, border: 0, background: "none", color: THEME.muted, fontWeight: 600, fontSize: 13.5, cursor: "pointer", fontFamily: "inherit", padding: "0 10px" }}><ChevronRight size={18} style={{ transform: allOpen ? "rotate(90deg)" : "none", transition: "transform .16s" }} />{allOpen ? "Hammasini yopish" : "Hammasini ochish"}</button>
        <span style={{ flex: 1 }} />
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Saralash" data-testid="cust-sort" style={{ height: 36, borderRadius: 9, border: `1px solid ${THEME.border2}`, background: THEME.card, color: THEME.text, padding: "0 8px", fontFamily: "inherit", fontSize: 13 }}>
          <option value="last">Oxirgi buyurtma</option><option value="debt">Qarz ↓</option><option value="sum">Summa ↓</option>
        </select>
      </div>
      {groups.map((g) => {
        const open = expanded.has(g.id) || forceOpen;
        return (
          <section key={g.id} style={box}>
            <div role="button" tabIndex={0} aria-expanded={open} data-customer={g.name} className="uvix-row" onClick={() => toggle(g.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(g.id); } }} style={{ ...head, cursor: "pointer", flexWrap: cards ? "wrap" : "nowrap" }}>
              <ChevronRight size={19} color={THEME.muted} style={{ flexShrink: 0, transform: open ? "rotate(90deg)" : "none", transition: "transform .16s" }} />
              <Avatar name={g.name} size={36} chatId={g.chatId} />
              <span style={{ flex: cards ? "1 1 80px" : 1, minWidth: 0 }}><b style={{ display: "block", fontWeight: 600, fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.name}</b><span style={{ display: "block", fontSize: 12.5, color: THEME.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{cards ? `${g.orders.length} ta buyurtma` : g.sub}{g.otherDebt > 0 && <span style={{ color: THEME.rose }}> · boshqa oylarda qarz {fmt(g.otherDebt)}</span>}</span></span>
              {g.client && <span data-new-mark style={{ order: cards ? 9 : 0, marginLeft: cards ? 29 : 0, borderRadius: 8, padding: "4px 10px", fontWeight: 600, fontSize: 12.5, whiteSpace: "nowrap", background: THEME.amberBg, color: amber() }}>yangi yig'ilgan · {g.client.files.length + g.client.pays.length}</span>}
              {!cards && <span style={{ borderRadius: 8, padding: "4px 10px", fontWeight: 600, fontSize: 12.5, whiteSpace: "nowrap", background: THEME.chip }}>{g.orders.length} ta{full ? " buyurtma" : ""}</span>}
              {full && st("m²", g.m2 ? m2(g.m2) : "—", undefined, "m2")}
              {st("Jami", g.total ? fmt(g.total) : "—", undefined, "sum")}
              {full && st("To'langan", g.paid ? fmt(g.paid) : "—", THEME.green, "paid")}
              {st("Qarz", g.debtShown ? fmt(g.debtShown) : "—", g.debtShown ? THEME.rose : THEME.green, "debt")}
            </div>
            {open && <>
              {g.client && isAdmin && <CollectBox client={g.client} name={g.name} leadId={g.leadId} phone={g.phone} line={line} canPickLine={canPickLine} lastLine={g.orders[0]?.subcategory} cards={cards} onDone={onCreated} />}
              {!cards && g.orders.length > 0 && <div style={{ display: "grid", gridTemplateColumns: GRID, gap: 12, padding: "9px 18px 9px 62px", borderTop: `1px solid ${THEME.border}`, fontSize: 12.5, color: THEME.muted }}>
                <span>Ish</span><span>Rasm</span>{full && <><span>Sana</span><span>Bosqich</span><span>m²</span></>}<span style={{ textAlign: "right" }}>Summa</span><span>To'lovlar</span><span style={{ textAlign: "right" }}>Qarz</span></div>}
              {g.orders.map(row)}
              {g.debt > 0 && <div style={{ display: "flex", justifyContent: "flex-end", padding: cards ? "10px 14px" : "10px 18px", borderTop: `1px solid ${THEME.border}` }}>
                <button type="button" data-testid="batch-open" className="uvix-batch-btn" onClick={() => onBatch(g)} aria-label={`${g.name}: umumiy to'lov`} style={{ minHeight: cards ? 44 : 36, width: cards ? "100%" : "auto", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, padding: "0 14px", borderRadius: 9, border: 0, background: THEME.greenSolid, color: "#fff", fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer" }}><Wallet size={15} /> To'lov olish</button></div>}
            </>}
          </section>
        );
      })}
      {groups.length > 0 && <div data-testid="cust-total" style={{ ...box, ...head, marginBottom: 0 }}>
        <span style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 15 }}>Jami</b><span style={{ display: "block", fontSize: 12.5, color: THEME.muted }}>{groups.length} ta mijoz, {T.n} ta buyurtma</span></span>
        {full && st("m²", m2(T.m2), undefined, "m2")}{st("Jami", fmt(T.sum), undefined, "sum")}{full && st("To'langan", fmt(T.paid), THEME.green, "paid")}{st("Qarz", fmt(T.debt), THEME.rose, "debt")}
      </div>}
    </div>
  );
}

// Guruhga qo'shimcha hisoblar va yig'ilganlar (chat → mijoz). clients — /api/collect
export function withCollected(groups, clients, { customers, leads, chatOf, areaOf, search = "", inView = null }) {
  const out = groups.map((g) => { const ds = g.orders.reduce((a, o) => a + orderDebt(o), 0); return { ...g, chatId: chatOf(g.name), sub: g.customer?.telegram ? `@${g.customer.telegram}` : g.phone || "", m2: g.orders.reduce((a, o) => a + areaOf(o), 0), paid: g.orders.reduce((a, o) => a + orderTotalPaid(o), 0), debtShown: ds, otherDebt: Math.max(0, g.debt - ds) }; });
  const s = search.trim().toLowerCase(), extra = [];
  for (const c of clients || []) {
    const cid = String(c.chatId), un = String(c.username || "").toLowerCase();
    const lead = (leads || []).find((l) => l && !l.deletedAt && String(l.telegramChatId || "") === cid);
    const cust = customers.find((x) => x.leads.some((l) => String(l.telegramChatId || "") === cid)) || (un && customers.find((x) => x.telegram === un)) || null;
    const id = cust?.id || `chat:${cid}`, g = out.find((x) => x.id === id && !x.client);
    if (g) { Object.assign(g, { client: c, leadId: lead?.id || "", chatId: g.chatId || cid }); continue; }
    const name = cust?.name || lead?.customer || c.name || "Telegram";
    if (s && !`${name} ${c.username}`.toLowerCase().includes(s)) continue;
    extra.push({ id: out.some((x) => x.id === id) ? `chat:${cid}` : id, name, phone: cust?.phone || lead?.phone || "", customer: cust, orders: [], stages: {}, total: 0, debt: 0, payable: [], last: "", chatId: cid, sub: c.username ? `@${c.username}` : "", m2: 0, paid: 0, debtShown: 0, otherDebt: inView ? (cust?.orders || []).filter((o) => !o.deletedAt && inView(o)).reduce((a, o) => a + orderDebt(o), 0) : cust?.debt || 0, client: c, leadId: lead?.id || "" });
  }
  return [...out.filter((g) => g.client), ...extra, ...out.filter((g) => !g.client)];
}
