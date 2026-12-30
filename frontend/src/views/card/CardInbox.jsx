// CardInbox.jsx — 169-eskiz: «Belgilash kerak» navbati (Karta).
//   Rejimlar: Bittalab (taklif + klaviatura, telefonda surish) · Guruhlar (joy bo'yicha to'p) · Ro'yxat (ommaviy belgilash).
//   Taklif — eski belgilashlar va buyurtma qarzlaridan (AI emas). «Har doim … → shunday» — avto-qoida (server qo'llaydi).
//   Amallar CardView'dan keladi (act); har amaldan keyin u «Bekor qilish» beradi.
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, Link2, Package, Receipt, Trash2, User, X, Zap } from "lucide-react";
import { Button, Modal, getInputStyle } from "../../components/ui.jsx";
import { THEME } from "../../theme.js";
import { orderRoom } from "../../lib/finance.js";
import { LINE_META } from "../../lib/lines.js";

const sum = (n) => (Number(n) || 0).toLocaleString("ru-RU", { maximumFractionDigits: 2 }).replace(/,/g, ".");
const pad = (n) => String(n).padStart(2, "0");
const hm = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const MON = ["yan", "fev", "mar", "apr", "may", "iyun", "iyul", "avg", "sen", "okt", "noy", "dek"];
const when = (iso) => {
  const d = new Date(iso), t = new Date(); const y = new Date(); y.setDate(y.getDate() - 1);
  const same = (a, b) => a.toDateString() === b.toDateString();
  return `${same(d, t) ? "bugun" : same(d, y) ? "kecha" : `${d.getDate()}-${MON[d.getMonth()]}`} ${hm(iso)}`;
};
// Server bilan bir xil: «KORZINKA, UZ» = «korzinka» (backend/card-feed.js normMerchant)
export const normMerchant = (m) => String(m || "").toLowerCase().replace(/,?\s*(uz|uzb|uzbekistan)\s*$/i, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 80);
const titleOf = (t) => t.merchant || t.kind || "Karta";
const short = (t) => titleOf(t).replace(/,\s*UZ$/i, "");

// Yozuv uchun takliflar (eng ko'p takrorlangani birinchi)
export function suggestFor(t, items, transactions, orders, opts = {}) {
  const out = [];
  // 201: «Bog'lash» — chat oynasi orqali (kirim ham, chiqim ham); ochiladigan ro'yxat o'rniga
  const bind = opts.bind ? { kind: "bind", label: "Bog'lash — chat orqali", hint: t.dir === "in" ? "mijoz chatidan buyurtmaga" : "buyurtma xarajatiga (material, yetkazish)", icon: Link2 } : null;
  if (t.dir === "in") {
    (orders || []).filter((o) => !o.deletedAt && Math.round(orderRoom(o)) === Math.round(t.amount)).slice(0, 2)
      .forEach((o) => out.push({ kind: "link", order: o, label: `${o.orderNumber || ""} · ${o.customer || ""}`.trim(), hint: `qarz ${sum(orderRoom(o))} — aynan teng`, icon: Link2 }));
    out.push(bind || { kind: "linkPick", label: "Buyurtmaga bog'lash…", hint: "buyurtmani tanlash", icon: Link2 });
    out.push({ kind: "new", label: "Yangi buyurtma", hint: "smeta oynasi, summa avans bo'ladi", icon: Package });
    return out.slice(0, 3);
  }
  const key = normMerchant(t.merchant);
  const txById = new Map((transactions || []).map((x) => [x.id, x]));
  const tally = new Map();
  if (key) for (const x of items) {
    if (x.id === t.id || x.dir !== "out" || normMerchant(x.merchant) !== key) continue;
    if (x.personal) { const k = "personal"; tally.set(k, { ...(tally.get(k) || { kind: "personal" }), n: (tally.get(k)?.n || 0) + 1 }); continue; }
    if (x.txId) {
      const tx = txById.get(x.txId);
      const [c0, s0] = String(x.label || "").replace(/ · \d+ buyurtma$/, "").split(" / ");
      const category = tx?.category || c0, subcategory = tx?.subcategory || s0 || "";
      if (!category) continue;
      const k = `e|${category}|${subcategory}`;
      const prev = tally.get(k);
      tally.set(k, { kind: "expense", category, subcategory, line: tx?.line || prev?.line || "common", paidFrom: tx?.paidFrom || prev?.paidFrom || "", n: (prev?.n || 0) + 1 });
    }
  }
  [...tally.values()].sort((a, b) => b.n - a.n).forEach((s) => out.push(s.kind === "personal"
    ? { ...s, label: "Shaxsiy", hint: `oxirgi ${s.n} marta shunday`, icon: User }
    : { ...s, label: `Rasxod · ${[s.category, s.subcategory].filter(Boolean).join(" / ")}`, hint: `oxirgi ${s.n} marta shunday${s.line && s.line !== "common" ? ` · ${LINE_META[s.line]?.name || s.line}` : ""}`, icon: Receipt }));
  if (bind) out.splice(Math.min(out.length, 1), 0, bind);
  out.push({ kind: "expenseForm", label: "Rasxodga yozish…", hint: "turkum va yo'nalishni tanlash", icon: Receipt });
  if (!tally.has("personal")) out.push({ kind: "personal", label: "Shaxsiy", hint: "", icon: User });
  return out.slice(0, 3);
}

const seg = (on, onClick, label, extra = {}) => (
  <button type="button" onClick={onClick} aria-pressed={on} {...extra}
    style={{ border: 0, borderRadius: 8, padding: "5px 11px", fontFamily: "inherit", fontSize: 12.5, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap", background: on ? THEME.card : "transparent", color: on ? THEME.text : THEME.muted, boxShadow: on ? "0 1px 2px rgba(0,0,0,.15)" : "none" }}>{label}</button>
);
const Kbd = ({ children }) => <kbd style={{ font: `600 10.5px ${THEME.font}`, border: `1px solid ${THEME.border}`, borderBottomWidth: 2, borderRadius: 5, padding: "0 5px", color: THEME.muted, background: THEME.chip }}>{children}</kbd>;
const Ico = ({ t, size = 36 }) => (
  <span style={{ width: size, height: size, borderRadius: 10, flexShrink: 0, display: "grid", placeItems: "center", background: t.dir === "in" ? THEME.greenBg : THEME.roseBg, color: t.dir === "in" ? THEME.greenText : THEME.roseText }}>
    {t.dir === "in" ? <ArrowDownLeft size={size / 2} /> : <ArrowUpRight size={size / 2} />}
  </span>
);
const Amt = ({ t, total, big }) => (
  <span style={{ fontSize: big ? 24 : 14, fontWeight: 700, whiteSpace: "nowrap", fontFamily: THEME.fontNum, color: t.dir === "in" ? THEME.greenText : THEME.roseText }}>{t.dir === "in" ? "+" : "−"}{sum(total ?? t.amount)}</span>
);

// act: { suggestion(t|list, s, {rule}), personal(list, {rule}), seen(list), expenseForm(t), bulkExpense(list, {category, subcategory, line, rule}), focus(t) }
export function CardInbox({ queue, items, transactions, orders, rules, categories, isMobile, act, onHide, onDeleteRule, suggestStrip = null, canBind = false }) {
  const [mode, setModeRaw] = useState(() => { try { return localStorage.getItem("uvix:cardInbox") || "one"; } catch { return "one"; } });
  const setMode = (m) => { setModeRaw(m); try { localStorage.setItem("uvix:cardInbox", m); } catch { /* */ } };
  const [curId, setCurId] = useState(null);
  const [sel, setSel] = useState(() => new Set());
  const [ruleOn, setRuleOn] = useState(true);
  const [confirmAll, setConfirmAll] = useState(false);
  const [bulkExp, setBulkExp] = useState(null); // list
  const idx = Math.max(0, queue.findIndex((t) => t.id === curId));
  const cur = queue[idx] || null;
  useEffect(() => { if (!cur && queue.length) setCurId(queue[0].id); }, [queue, cur]);
  useEffect(() => { setSel((s) => new Set([...s].filter((id) => queue.some((t) => t.id === id)))); }, [queue]);
  const sugg = useMemo(() => (cur ? suggestFor(cur, items, transactions, orders, { bind: canBind }) : []), [cur, items, transactions, orders, canBind]);
  const next = (d = 1) => queue.length && setCurId(queue[(idx + d + queue.length) % queue.length].id);
  const afterOne = () => { const n = queue[idx + 1] || queue[idx - 1]; setCurId(n ? n.id : null); };
  const pick = (s, t = cur) => { if (!t) return; afterOne(); act.suggestion([t], s, { rule: ruleOn && t.dir === "out" && (s.kind === "personal" || s.kind === "expense") }); };

  // Klaviatura (faqat kompyuterda, Bittalab rejimida, matn kiritilmayotganda va oyna ochiq bo'lmaganda)
  const keyRef = useRef(null);
  keyRef.current = (e) => {
    if (mode !== "one" || !cur || isMobile || e.metaKey || e.ctrlKey || e.altKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || document.querySelector("[role=dialog]")) return;
    const k = e.key.toLowerCase();
    if (k === "j") next(1); else if (k === "k") next(-1);
    else if (/^[1-3]$/.test(k) && sugg[+k - 1]) pick(sugg[+k - 1]);
    else if (k === "s") { afterOne(); act.personal([cur], { rule: ruleOn && cur.dir === "out" }); }
    else if (k === "e") { afterOne(); act.seen([cur]); }
    else return;
    e.preventDefault();
  };
  useEffect(() => { const h = (e) => keyRef.current?.(e); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);

  const groups = useMemo(() => {
    const m = new Map();
    queue.forEach((t) => { const k = `${t.dir}|${normMerchant(t.merchant) || t.id}`; if (!m.has(k)) m.set(k, []); m.get(k).push(t); });
    return [...m.entries()].map(([k, list]) => ({ k, list, total: list.reduce((s, t) => s + t.amount, 0), s0: suggestFor(list[0], items, transactions, orders, { bind: canBind })[0] })).sort((a, b) => b.list.length - a.list.length || b.total - a.total);
  }, [queue, items, transactions, orders, canBind]);
  const maxTot = Math.max(1, ...groups.map((g) => g.total));
  function applyGroup(g) {
    const t = g.list[0], k = g.s0.kind;
    if (k === "personal" || k === "expense") return act.suggestion(g.list, g.s0, { rule: t.dir === "out" });
    if (k === "expenseForm") return g.list.length > 1 ? setBulkExp(g.list) : act.expenseForm(t);
    setMode("one"); setCurId(t.id);
  }
  const selList = queue.filter((t) => sel.has(t.id));

  if (!queue.length) return (
    <div data-testid="card-queue" data-empty="1" style={box(isMobile)}>
      <b style={{ fontSize: 14 }}>Belgilash kerak</b>
      <div style={{ textAlign: "center", padding: "18px 0 6px", color: THEME.muted, fontSize: 13 }}><div style={{ fontSize: 26, color: THEME.greenText }}>✓</div>Navbat bo'sh — yangi pul tushsa, shu yerda paydo bo'ladi</div>
      <Rules rules={rules} onDelete={onDeleteRule} />
    </div>
  );

  return (
    <div data-testid="card-queue" style={box(isMobile)}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <b style={{ fontSize: 14 }}>Belgilash kerak · {queue.length}</b>
        <span data-testid="inbox-mode" style={{ display: "inline-flex", background: THEME.chip, borderRadius: 10, padding: 3, marginLeft: "auto" }}>
          {seg(mode === "one", () => setMode("one"), "Bittalab", { "data-m": "one" })}
          {seg(mode === "grp", () => setMode("grp"), "Guruhlar", { "data-m": "grp" })}
          {seg(mode === "list", () => setMode("list"), "Ro'yxat", { "data-m": "list" })}
        </span>
        <button type="button" onClick={onHide} data-testid="card-queue-close" aria-label="Yopish" title="Yopish — yangi pul tushganda yana chiqadi" style={{ border: 0, background: "none", color: THEME.muted, cursor: "pointer", width: 28, height: 28, borderRadius: 8, display: "grid", placeItems: "center", padding: 0 }}><X size={16} /></button>
      </div>
      <div style={{ marginBottom: 12 }}>
        {confirmAll
          ? <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}><span style={{ fontSize: 12.5, color: THEME.muted }}>{queue.length} ta yozuv belgilanmagan holda navbatdan chiqadi.</span><Button onClick={() => { setConfirmAll(false); act.seen(queue); }} data-testid="queue-allseen-ok" style={{ padding: "5px 10px", fontSize: 12.5 }}>Ha, ko'rildi</Button><Button variant="ghost" onClick={() => setConfirmAll(false)} style={{ padding: "5px 10px", fontSize: 12.5 }}>Bekor</Button></span>
          : <Button variant="ghost" onClick={() => setConfirmAll(true)} data-testid="queue-allseen" style={{ padding: "5px 10px", fontSize: 12.5 }}><Check size={13} /> Hammasini ko'rildi</Button>}
      </div>

      {mode === "one" && cur && (
        <Swipe key={cur.id} enabled={isMobile} onLeft={() => { afterOne(); act.personal([cur], { rule: ruleOn && cur.dir === "out" }); }} onRight={() => sugg[0] && pick(sugg[0])} onUp={() => { afterOne(); act.seen([cur]); }}>
          <div data-testid="inbox-one" data-id={cur.id} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <Ico t={cur} size={40} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div><Amt t={cur} big /> <span style={{ fontSize: 12.5, color: THEME.muted }}>so'm</span></div>
                <div style={{ fontSize: 12.5, color: THEME.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{titleOf(cur)} · {when(cur.at)}{cur.card ? ` · ••${cur.card}` : ""}</div>
              </div>
              <span style={{ fontSize: 12, color: THEME.muted }}>{idx + 1}/{queue.length}</span>
            </div>
            <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: ".06em", color: THEME.muted }}>TAKLIF</div>
            {cur.dir === "in" && suggestStrip && <div style={{ margin: "0 -14px -10px" }}>{suggestStrip(cur)}</div>}
            {sugg.map((s, i) => (
              <button key={i} type="button" onClick={() => pick(s)} data-sug={s.kind} data-idx={i} data-testid={{ linkPick: "q-link", bind: "q-bind", new: "q-new", expenseForm: "q-expense" }[s.kind] || `sug-${i}`}
                style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", border: `1px solid ${i === 0 ? THEME.blue : THEME.border}`, borderRadius: 12, background: i === 0 ? THEME.blueBg : "transparent", cursor: "pointer", textAlign: "left", fontFamily: "inherit", color: THEME.text, minWidth: 0 }}>
                <s.icon size={16} color={THEME.muted} style={{ flexShrink: 0 }} />
                <span style={{ flex: 1, minWidth: 0 }}><b style={{ fontWeight: 600, fontSize: 13.5, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.label}</b>{s.hint && <span style={{ fontSize: 12, color: THEME.muted }}>{s.hint}</span>}</span>
                {!isMobile && <Kbd>{i + 1}</Kbd>}
              </button>
            ))}
            {cur.dir === "out" && normMerchant(cur.merchant) && (
              <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5, color: THEME.muted, cursor: "pointer" }}>
                <input type="checkbox" checked={ruleOn} onChange={(e) => setRuleOn(e.target.checked)} data-testid="rule-on" style={{ accentColor: THEME.blue }} />
                Har doim {short(cur)} → shunday (avto-qoida)
              </label>
            )}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <Button variant="ghost" onClick={() => { afterOne(); act.personal([cur], { rule: ruleOn && cur.dir === "out" }); }} data-testid="q-personal" style={{ padding: "6px 11px", fontSize: 12.5 }}><User size={14} /> Shaxsiy {!isMobile && <Kbd>S</Kbd>}</Button>
              <Button variant="ghost" onClick={() => { afterOne(); act.seen([cur]); }} data-testid="q-seen" style={{ padding: "6px 11px", fontSize: 12.5 }}><Check size={14} /> Ko'rildi {!isMobile && <Kbd>E</Kbd>}</Button>
              {queue.length > 1 && <Button variant="ghost" onClick={() => next(1)} data-testid="card-queue-next" style={{ padding: "6px 11px", fontSize: 12.5, marginLeft: "auto" }}>Keyingisi {!isMobile && <Kbd>J</Kbd>}</Button>}
            </div>
            {isMobile
              ? <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: THEME.muted }}><span>← Shaxsiy</span><span>↑ Ko'rildi</span><span>Taklif →</span></div>
              : <div style={{ fontSize: 11.5, color: THEME.muted }}>Klaviatura: <Kbd>J</Kbd>/<Kbd>K</Kbd> · <Kbd>1</Kbd>–<Kbd>3</Kbd> taklif · <Kbd>S</Kbd> shaxsiy · <Kbd>E</Kbd> ko'rildi · <Kbd>Z</Kbd> bekor qilish</div>}
          </div>
        </Swipe>
      )}

      {mode === "grp" && (
        <div data-testid="inbox-groups" style={{ display: "flex", flexDirection: "column" }}>
          {groups.map((g) => { const t = g.list[0]; return (
            <div key={g.k} data-group={normMerchant(t.merchant)} style={{ padding: "10px 0", borderTop: `1px solid ${THEME.border}`, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Ico t={t} size={32} />
                <span style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 13.5, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{short(t)}</b><span style={{ fontSize: 12, color: THEME.muted }}>× {g.list.length}</span></span>
                <Amt t={t} total={g.total} />
              </div>
              <div style={{ height: 5, borderRadius: 4, background: THEME.chip, overflow: "hidden" }}><i style={{ display: "block", height: "100%", width: `${Math.round(g.total / maxTot * 100)}%`, background: t.dir === "in" ? THEME.greenText : THEME.roseText }} /></div>
              <div style={{ display: "flex", gap: 6 }}>
                {g.s0 && <Button onClick={() => applyGroup(g)} data-testid="grp-apply" style={{ flex: 1, justifyContent: "center", padding: "6px 10px", fontSize: 12.5, minWidth: 0 }}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.list.length > 1 && t.dir === "out" ? "Hammasi: " : ""}{g.s0.label}</span></Button>}
                <Button variant="ghost" onClick={() => act.seen(g.list)} data-testid="grp-seen" title="Ko'rildi" style={{ padding: "6px 10px" }}><Check size={14} /></Button>
                {g.list.length > 1 && <Button variant="ghost" onClick={() => { setMode("one"); setCurId(t.id); }} style={{ padding: "6px 10px", fontSize: 12.5 }}>Bittalab</Button>}
              </div>
            </div>
          ); })}
        </div>
      )}

      {mode === "list" && (
        <div data-testid="inbox-list">
          <label style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 2px", borderTop: `1px solid ${THEME.border}`, cursor: "pointer", fontSize: 13 }}>
            <input type="checkbox" data-testid="list-all" checked={selList.length === queue.length} onChange={(e) => setSel(e.target.checked ? new Set(queue.map((t) => t.id)) : new Set())} style={{ width: 17, height: 17, accentColor: THEME.blue }} />
            <b>Hammasi</b><span style={{ color: THEME.muted }}>({queue.length})</span>
          </label>
          <div style={{ maxHeight: isMobile ? "none" : 420, overflowY: "auto" }} className="uvix-scroll">
            {queue.map((t) => (
              <label key={t.id} data-row={t.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 2px", borderTop: `1px solid ${THEME.border}`, cursor: "pointer", background: sel.has(t.id) ? THEME.blueBg : "transparent" }}>
                <input type="checkbox" checked={sel.has(t.id)} onChange={() => setSel((s) => { const n = new Set(s); n.has(t.id) ? n.delete(t.id) : n.add(t.id); return n; })} style={{ width: 17, height: 17, accentColor: THEME.blue, flexShrink: 0 }} />
                <Ico t={t} size={30} />
                <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{short(t)}</span><span style={{ fontSize: 12, color: THEME.muted }}>{when(t.at)}</span></span>
                <Amt t={t} />
              </label>
            ))}
          </div>
          {selList.length > 0 && (
            <div data-testid="bulk-bar" style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 10, padding: "10px 12px", borderRadius: 12, background: THEME.surface, border: `1px solid ${THEME.border}` }}>
              <b style={{ fontSize: 13 }}>{selList.length} ta</b><span style={{ fontSize: 12, color: THEME.muted }}>{sum(selList.reduce((s, t) => s + t.amount, 0))} so'm</span>
              <span style={{ marginLeft: "auto", display: "flex", gap: 6, flexWrap: "wrap" }}>
                <Button variant="ghost" onClick={() => act.personal(selList, { rule: ruleOn })} data-testid="bulk-personal" style={{ padding: "5px 10px", fontSize: 12.5 }}><User size={13} /> Shaxsiy</Button>
                <Button variant="ghost" disabled={selList.some((t) => t.dir === "in")} onClick={() => setBulkExp(selList)} data-testid="bulk-expense" title={selList.some((t) => t.dir === "in") ? "Kirimni rasxod qilib bo'lmaydi" : ""} style={{ padding: "5px 10px", fontSize: 12.5 }}><Receipt size={13} /> Rasxod…</Button>
                <Button variant="ghost" onClick={() => act.seen(selList)} data-testid="bulk-seen" style={{ padding: "5px 10px", fontSize: 12.5 }}><Check size={13} /> Ko'rildi</Button>
              </span>
              <label style={{ width: "100%", display: "flex", gap: 8, alignItems: "center", fontSize: 12, color: THEME.muted }}><input type="checkbox" checked={ruleOn} onChange={(e) => setRuleOn(e.target.checked)} style={{ accentColor: THEME.blue }} /> Shu joylar uchun avto-qoida qo'shilsin</label>
            </div>
          )}
        </div>
      )}

      <Rules rules={rules} onDelete={onDeleteRule} />
      {bulkExp && <BulkExpense list={bulkExp} categories={categories} ruleOn={ruleOn} onClose={() => setBulkExp(null)} onSave={(o) => { const l = bulkExp; setBulkExp(null); act.bulkExpense(l, o); }} />}
    </div>
  );
}
const box = (isMobile) => ({ background: THEME.card, border: `2px solid ${THEME.blue}`, borderRadius: 16, padding: isMobile ? 14 : 16 });

function Rules({ rules, onDelete }) {
  const [open, setOpen] = useState(false);
  if (!rules?.length) return null;
  return (
    <div data-testid="card-rules" style={{ marginTop: 12, borderTop: `1px solid ${THEME.border}`, paddingTop: 10 }}>
      <button type="button" onClick={() => setOpen((o) => !o)} style={{ border: 0, background: "none", color: THEME.text, fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer", padding: 0, display: "flex", alignItems: "center", gap: 6 }}>
        <Zap size={14} color={THEME.blue} /> Avto-qoidalar · {rules.length} <span style={{ color: THEME.muted, fontWeight: 500 }}>{open ? "▴" : "▾"}</span>
      </button>
      {open && rules.map((r) => (
        <div key={r.id} data-rule={r.match} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 0", borderTop: `1px solid ${THEME.border}`, marginTop: 6, fontSize: 13 }}>
          <span style={{ flex: 1, minWidth: 0 }}><b>{String(r.title || r.match).replace(/,\s*UZ$/i, "")}</b> → {r.act === "personal" ? "Shaxsiy" : `Rasxod · ${[r.category, r.subcategory].filter(Boolean).join(" / ")}`}<div style={{ fontSize: 11.5, color: THEME.muted }}>{r.n || 0} marta qo'llangan</div></span>
          <button type="button" onClick={() => onDelete(r)} aria-label="Qoidani o'chirish" data-testid="rule-del" style={{ border: 0, background: "none", color: THEME.rose, cursor: "pointer", padding: 6 }}><Trash2 size={14} /></button>
        </div>
      ))}
    </div>
  );
}

function BulkExpense({ list, categories, ruleOn, onClose, onSave }) {
  const cats = Object.keys(categories || {}).filter((c) => c !== "Shaxsiy");
  const [category, setCategory] = useState(cats.includes("Material") ? "Material" : cats[0] || "Boshqa");
  const subs = (categories || {})[category] || [];
  const [subcategory, setSub] = useState(subs[0] || "");
  useEffect(() => { setSub(((categories || {})[category] || [])[0] || ""); }, [category]); // eslint-disable-line react-hooks/exhaustive-deps
  const [line, setLine] = useState("common");
  const [rule, setRule] = useState(ruleOn);
  return (
    <Modal title={`Rasxod · ${list.length} ta`} onClose={onClose} width={420}>
      <div data-testid="bulk-expense-modal" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ fontSize: 13, color: THEME.muted }}>Jami {sum(list.reduce((s, t) => s + t.amount, 0))} so'm · har biri alohida rasxod bo'lib yoziladi (karta orqali).</div>
        <div style={{ display: "flex", gap: 8 }}>
          <select value={category} onChange={(e) => setCategory(e.target.value)} style={getInputStyle()} aria-label="Turkum" data-testid="bulk-cat">{cats.map((c) => <option key={c}>{c}</option>)}</select>
          <select value={subcategory} onChange={(e) => setSub(e.target.value)} style={getInputStyle()} aria-label="Ichki turkum">{subs.map((c) => <option key={c}>{c}</option>)}</select>
        </div>
        <div style={{ display: "inline-flex", background: THEME.chip, borderRadius: 10, padding: 3, alignSelf: "flex-start" }}>
          {[["UVIXPRINT", "UVIX"], ["UVONYX", "ONYX"], ["common", "Umumiy"]].map(([k, l]) => seg(line === k, () => setLine(k), l, { key: k }))}
        </div>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5, color: THEME.muted }}><input type="checkbox" checked={rule} onChange={(e) => setRule(e.target.checked)} style={{ accentColor: THEME.blue }} /> Bundan keyin shu joylar → shu turkum (avto-qoida)</label>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
          <Button onClick={() => onSave({ category, subcategory, line, rule })} data-testid="bulk-expense-save">Saqlash</Button>
        </div>
      </div>
    </Modal>
  );
}

// Telefonda surish: chapga — Shaxsiy, o'ngga — taklif, tepaga — Ko'rildi
function Swipe({ enabled, onLeft, onRight, onUp, children }) {
  const ref = useRef(null);
  const st = useRef(null);
  if (!enabled) return children;
  const move = (dx, dy, anim) => { const el = ref.current; if (!el) return; el.style.transition = anim ? "transform .22s, opacity .22s" : "none"; el.style.transform = `translate(${dx}px, ${Math.min(dy, 0)}px) rotate(${dx / 22}deg)`; };
  return (
    <div ref={ref} data-testid="inbox-swipe" style={{ touchAction: "pan-y", userSelect: "none" }}
      onPointerDown={(e) => { if (e.target.closest("button,input,label")) return; st.current = { x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; }}
      onPointerMove={(e) => { const s = st.current; if (!s) return; s.dx = e.clientX - s.x; s.dy = e.clientY - s.y; if (Math.abs(s.dx) > 8 || s.dy < -8) move(s.dx, s.dy); }}
      onPointerUp={() => { const s = st.current; st.current = null; if (!s) return; const w = (ref.current?.offsetWidth || 300) * 0.3;
        if (s.dx > w) { move(600, 0, true); setTimeout(onRight, 180); } else if (s.dx < -w) { move(-600, 0, true); setTimeout(onLeft, 180); } else if (s.dy < -90) { move(0, -500, true); setTimeout(onUp, 180); } else move(0, 0, true); }}
      onPointerCancel={() => { st.current = null; move(0, 0, true); }}>
      {children}
    </div>
  );
}
