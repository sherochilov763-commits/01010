// CloseReview.jsx — «Dekabrdagi bu ishlar yopildimi?»: o'tgan oydan ochiq qolgan lidlarni bitta oynada ko'rib chiqish
// (tasdiqlangan chizma, 02.01.2027). Dalil va yopilgan kunni server beradi; hech narsa o'zicha yopilmaydi.
import { useEffect, useMemo, useState } from "react";
import { Button, Modal } from "../../components/ui.jsx";
import { closeReq } from "../../storage.js";
import { fmt } from "../../lib/format.js";
import { THEME } from "../../theme.js";

const M = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const dl = (d) => `${Number(d.slice(8, 10))}-${M[Number(d.slice(5, 7)) - 1].toLowerCase()}`;
const plus = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const GROUPS = [["ok", "Yopilganga o'xshaydi", "won", "Hammasi yopildi"], ["paid", "Puli to'langan, chop etilgani ko'rinmaydi", "won", "Hammasi yopildi"], ["debt", "Qarzi bor", "won", "Hammasi yopildi"], ["quiet", "Buyurtma ochilmagan", "lost", "Hammasi yo'qotildi"]];
const WHY = ["Narx", "Javob bermadi", "Boshqada qildirdi"], STEP = 30;
const monthsOf = (items) => [...new Set(items.map((x) => x.born.slice(0, 7)))].sort();

export function closeTitle(items, ending) {
  const m = monthsOf(items), name = m.length === 1 ? M[Number(m[0].slice(5)) - 1] : "";
  return ending ? `Oy tugayapti: ${items.length} ta ish hali ochiq` : name ? `${name}dan ${items.length} ta ish ochiq qoldi` : `O'tgan oylardan ${items.length} ta ish ochiq qoldi`;
}
export function CloseStrip({ items, ending, onOpen }) {
  if (!items.length) return null;
  const k = items.filter((x) => x.g === "ok").length;
  return <div data-testid="close-strip" style={{ display: "flex", flexWrap: "wrap", gap: "10px 16px", alignItems: "center", background: THEME.amberBg, color: THEME.amberText || THEME.amber, borderRadius: 12, padding: "12px 16px", marginBottom: 14 }}>
    <div style={{ flex: "1 1 260px", minWidth: 0 }}><b style={{ display: "block", fontSize: 15, fontWeight: 650 }}>{closeTitle(items, ending)}</b><span style={{ fontSize: 13 }}>{k ? `${k} tasi yopilganga o'xshaydi: puli to'langan va tayyor` : "Yopildimi yoki davom etyaptimi, belgilang"}</span></div>
    <Button data-testid="close-open" onClick={onOpen}>Ko'rib chiqish</Button>
  </div>;
}

export function CloseReview({ data, items, onClose, onSaved, onOpenLead }) {
  const [v, setV] = useState(() => Object.fromEntries(items.map((x) => [x.id, { act: x.g === "ok" ? "won" : "", date: x.date, days: 3, why: "" }])));
  const [show, setShow] = useState({}), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const set = (id, p) => setV((s) => ({ ...s, [id]: { ...s[id], ...p } }));
  const sel = useMemo(() => items.filter((x) => v[x.id]?.act), [items, v]), cnt = (a) => sel.filter((x) => v[x.id].act === a).length;
  const sums = useMemo(() => { const m = {}; for (const x of sel) if (v[x.id].act === "won") { const k = v[x.id].date.slice(0, 7); m[k] = (m[k] || 0) + x.sum; } return Object.entries(m).sort(); }, [sel, v]);
  async function save() {
    setBusy(true); setErr("");
    try { const r = await closeReq("save", { items: sel.map((x) => { const s = v[x.id]; return s.act === "go" ? { id: x.id, act: "go", until: plus(data.today, s.days) } : { id: x.id, act: s.act, date: s.date, ...(s.act === "lost" && s.why ? { reason: s.why } : {}) }; }) }); await onSaved(r); }
    catch (e) { setErr(e.message); setBusy(false); }
  }
  const mu = { color: THEME.mutedDark || THEME.muted, fontSize: 13 };
  const chip = (t, good) => <span key={t} style={{ borderRadius: 6, padding: "2px 8px", fontSize: 12.5, whiteSpace: "nowrap", background: good ? THEME.greenBg : THEME.amberBg, color: good ? THEME.greenText || THEME.green : THEME.amberText || THEME.amber }}>{t}</span>;
  const opt = (on, c) => ({ minHeight: 38, padding: "0 12px", borderRadius: 8, border: `1.5px solid ${on ? c || THEME.violet : "transparent"}`, background: on ? THEME.card : THEME.chip, color: on && c ? c : THEME.text, font: "inherit", fontSize: 13.5, fontWeight: on ? 650 : 500, cursor: "pointer" });
  const lk = { border: 0, background: "none", color: THEME.blue, font: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", minHeight: 36, padding: 0 };
  return <Modal title={data.ending ? "Oy tugashidan oldin: bu ishlar yopildimi?" : monthsOf(items).length === 1 ? `${M[Number(monthsOf(items)[0].slice(5)) - 1]}dagi bu ishlar yopildimi?` : "O'tgan oylardagi bu ishlar yopildimi?"} onClose={onClose} width={900}>
    <div data-testid="close-review" style={{ color: THEME.text, fontSize: 14, fontVariantNumeric: "tabular-nums" }}>
      <div style={mu}>Aniqlari oldindan belgilangan, xatosini o'zgartiring. Ish yopilgan kuni qaysi oyda bo'lsa, o'sha oy natijasiga yoziladi.</div>
      {GROUPS.map(([g, name, bulk, all]) => {
        const l = items.filter((x) => x.g === g); if (!l.length) return null;
        const on = l.every((x) => v[x.id].act === bulk), n = show[g] || STEP;
        return <section key={g} data-close-group={g} style={{ marginTop: 18 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8, paddingBottom: 4 }}><b style={{ fontSize: 15, fontWeight: 650 }}>{name} <span style={{ ...mu, fontWeight: 500 }}>{l.length} ta</span></b>{l.length > 1 && <button type="button" data-testid={`close-all-${g}`} style={lk} onClick={() => setV((s) => ({ ...s, ...Object.fromEntries(l.map((x) => [x.id, { ...s[x.id], act: on ? "" : bulk }])) }))}>{on ? "Belgini olish" : all}</button>}</div>
          {l.slice(0, n).map((x) => { const s = v[x.id]; return <div key={x.id} data-close-row={x.id} style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px", alignItems: "center", justifyContent: "space-between", padding: "11px 0", borderTop: `1px solid ${THEME.border}` }}>
            <div style={{ flex: "1 1 280px", minWidth: 0 }}><div style={{ overflowWrap: "anywhere" }}><b style={{ fontWeight: 650 }}>{x.name || "Nomsiz"}</b> <span style={mu}>{[x.title, x.sum ? `${fmt(x.sum)} so'm` : "", x.manager].filter(Boolean).join(" · ")}</span></div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 6 }}>{x.n ? <>{x.debt > 0 ? chip(`Qarz ${fmt(x.debt)}`) : x.g === "debt" ? chip("Summasi yozilmagan") : chip(`To'liq to'langan${x.pay ? `, ${dl(x.pay)}` : ""}`, true)}{x.print ? chip(`Chop etilgan, ${dl(x.print)}`, true) : x.ready ? chip(`Tayyor, ${dl(x.ready)}`, true) : chip("Chop etilgani ko'rinmaydi")}</> : <>{chip("Buyurtma yo'q")}{x.seen && chip(`Oxirgi harakat ${dl(x.seen)}`)}</>}</div></div>
            <div role="group" aria-label={x.name} style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {x.n ? <button type="button" data-act="won" aria-pressed={s.act === "won"} style={opt(s.act === "won", THEME.greenText || THEME.green)} onClick={() => set(x.id, { act: s.act === "won" ? "" : "won" })}>Yopildi</button> : <button type="button" data-act="open" style={opt(false)} onClick={() => onOpenLead(x.id)}>Buyurtma ochish</button>}
              <button type="button" data-act="go" aria-pressed={s.act === "go"} style={opt(s.act === "go")} onClick={() => set(x.id, { act: s.act === "go" ? "" : "go" })}>Davom etyapti</button>
              {x.g !== "ok" && x.g !== "paid" && <button type="button" data-act="lost" aria-pressed={s.act === "lost"} style={opt(s.act === "lost", THEME.rose)} onClick={() => set(x.id, { act: s.act === "lost" ? "" : "lost" })}>Yo'qotildi</button>}</div>
            {s.act === "won" && <label style={{ ...mu, flexBasis: "100%", display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>Yopilgan kun<input type="date" data-close-date value={s.date} max={data.today} onChange={(e) => e.target.value && set(x.id, { date: e.target.value })} style={{ font: "inherit", fontSize: 14, height: 36, padding: "0 9px", borderRadius: 8, border: `1px solid ${THEME.border2 || THEME.border}`, background: THEME.bg, color: THEME.text, colorScheme: THEME.isDark ? "dark" : "light" }} />{x.debt > 0 ? `Qarz ${fmt(x.debt)} mijozda qoladi` : `${M[Number(s.date.slice(5, 7)) - 1]} natijasiga yoziladi`}</label>}
            {s.act === "go" && <div style={{ ...mu, flexBasis: "100%", display: "flex", flexWrap: "wrap", gap: 7, alignItems: "center" }}>Qachon yana so'ralsin?{[[3, "3 kundan keyin"], [7, "Bir haftadan keyin"]].map(([d, t]) => <button key={d} type="button" aria-pressed={s.days === d} style={opt(s.days === d)} onClick={() => set(x.id, { days: d })}>{t}</button>)}</div>}
            {s.act === "lost" && <div style={{ ...mu, flexBasis: "100%", display: "flex", flexWrap: "wrap", gap: 7, alignItems: "center" }}>Sababi{WHY.map((t) => <button key={t} type="button" aria-pressed={s.why === t} style={opt(s.why === t)} onClick={() => set(x.id, { why: s.why === t ? "" : t })}>{t}</button>)}</div>}
          </div>; })}
          {l.length > n && <button type="button" style={lk} onClick={() => setShow((s) => ({ ...s, [g]: n + STEP }))}>Yana {Math.min(STEP, l.length - n)} ta ko'rsatish</button>}
        </section>;
      })}
      <div style={{ position: "sticky", bottom: 0, margin: "16px -20px -20px", padding: "13px 20px", background: THEME.card, borderTop: `1px solid ${THEME.border}`, display: "flex", flexWrap: "wrap", gap: "10px 16px", alignItems: "center", justifyContent: "space-between" }}>
        <div data-testid="close-sum" style={{ flex: "1 1 240px" }}><b>{cnt("won")} ta yopiladi</b><span style={mu}>, {cnt("go")} ta davom etadi, {cnt("lost")} ta yo'qotildi, {items.length - sel.length} ta belgilanmagan</span>{sums.length > 0 && <div style={mu}>{sums.map(([k, s]) => `${M[Number(k.slice(5)) - 1]} +${fmt(s)}`).join(" · ")} so'm</div>}{err && <div role="alert" style={{ color: THEME.rose, fontWeight: 600, fontSize: 13 }}>{err}</div>}</div>
        <Button data-testid="close-save" disabled={busy || !sel.length} onClick={save}>{busy ? "Saqlanyapti…" : "Saqlash"}</Button></div>
    </div></Modal>;
}

// Server ro'yxati: lid yoki buyurtma o'zgarsa va sahifaga qaytilganda yangilanadi
export function useCloseList(leads, orders) {
  const [data, setData] = useState({ items: [], now: [], today: "", ending: false });
  useEffect(() => {
    let off = false; const load = () => document.visibilityState !== "hidden" && closeReq().then((d) => { if (!off && Array.isArray(d?.items)) setData(d); }).catch(() => {});
    const t = setTimeout(load, 700); document.addEventListener("visibilitychange", load);
    return () => { off = true; clearTimeout(t); document.removeEventListener("visibilitychange", load); };
  }, [leads, orders]);
  return data;
}
