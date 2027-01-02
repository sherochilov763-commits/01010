// ToPul.jsx — «Karta rasxodlari» → «Pulga o'tkazish»: mos kelgan to'lovlar izohi va kategoriyasi bilan Pulga rasxod bo'lib yoziladi (tasdiqlangan chizma, 02.01.2027).
// Hech narsa o'zicha o'tmaydi. O'tmay qolganlari sababi bo'yicha guruhlarda turadi; hammasi qo'shilsa — kartadan jami chiqqani.
import { useMemo, useState } from "react";
import { ArrowRight, Check, ChevronDown, ChevronRight } from "lucide-react";
import { Button, Modal } from "../../components/ui.jsx";
import { GROUPS, KINDS, catOfKind, groupOut, isApart } from "../../lib/payme.js";

const INFO = {
  go: ["O'tkazishga tayyor", "", "#1f7a4d"], type: ["Turi aniq emas", "Kategoriyasini tanlasangiz, tayyorlar qatoriga o'tadi", "#e0a800"],
  sim: ["Pulda o'xshashi bor", "Summasi teng rasxod oldin qo'lda yozilgan. O'shami yoki boshqami, ayting", "#e2502b"],
  miss: ["Karta xabari kelmagan", "Avval Pulga qo'shilsa, keyin o'tkazsa bo'ladi", "#d6247f"], diff: ["Summasi boshqa", "Bitta to'lov ekanini tasdiqlasangiz, Puldagi summa bilan yoziladi", "#8257e0"],
  busy: ["Shaxsiy, buyurtma yoki o'chirilgan", "Pulda boshqa joyga belgilangan", "#5f7387"], apart: ["Sarfga kirmaydi", "Naqd, konvertatsiya, qarz va boshqa yo'nalish puli: rasxod emas, o'tkazilmaydi", "#3c4f66"],
  sent: ["Shu yerdan o'tgan", "", "#1f5fd6"], had: ["Pulda oldin yozilgan", "Tegilmaydi", "#8793a3"],
};
const WHY = { personal: "Shaxsiy deb belgilangan", order: "Buyurtmaga bog'langan", deleted: "Rasxodi Pulda o'chirilgan" };
const LINES = [["common", "Umumiy"], ["UVIXPRINT", "UVIX"], ["UVONYX", "ONYX"]];
const LEFT = ["type", "sim", "miss", "diff", "busy", "apart"];
const name = (v) => [v?.category, v?.subcategory].filter(Boolean).join(" / ");
const SEP = "\u0001";

export const TP_CSS = `
.tp-bal{display:flex;flex-wrap:wrap;gap:8px 22px;align-items:baseline}.tp-bal b{font-weight:600}.tp-bal .eq{color:var(--mu);font-size:13px;flex-basis:100%}
.tp-r{display:grid;grid-template-columns:22px 52px minmax(0,1.3fr) minmax(0,1fr) auto;gap:4px 12px;align-items:center;padding:10px 0;border-top:1px solid var(--ln)}.tp-r input[type=checkbox]{width:18px;height:18px;margin:0;accent-color:var(--ac)}.tp-r time{color:var(--mu);font-size:13px;white-space:nowrap}.tp-r strong{font-weight:600;overflow-wrap:anywhere;display:block}.tp-r small{color:var(--mu);font-size:13px;display:block;overflow-wrap:anywhere}.tp-r .s{font-weight:600;white-space:nowrap;text-align:end}.tp-r .a{display:flex;flex-wrap:wrap;gap:6px}.tp-r.two{grid-template-columns:52px minmax(0,1.3fr) minmax(0,1fr) auto}
.tp-sel{min-height:36px;max-width:100%;width:100%;border:1px solid var(--ln);border-radius:8px;background:var(--cd);color:var(--tx);padding:0 8px;font-size:13px}.tp-sel.no{border-color:var(--am);background:var(--amb)}
.tp-g{border-top:1px solid var(--ln)}.tp-g:first-of-type{border-top:0}.tp-gh{display:grid!important;grid-template-columns:18px 10px minmax(0,1fr) auto;gap:2px 9px;align-items:center;width:100%;min-height:52px;padding:8px 0!important}.tp-gh small{grid-column:3/5;color:var(--mu);font-size:13px;font-weight:400}.tp-gh b{font-weight:600}.tp-in{padding-left:28px}
.tp-map{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:8px 18px;margin-top:10px}.tp-map label{display:grid;grid-template-columns:10px minmax(0,1fr) minmax(0,1.3fr);gap:9px;align-items:center;font-size:13.5px}
.tp-go{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center;position:sticky;bottom:0;background:var(--cd);padding:12px 0 4px;border-top:1px solid var(--ln)}
@container (max-width:640px){.tp-r,.tp-r.two{grid-template-columns:22px minmax(0,1fr) auto}.tp-r.two{grid-template-columns:minmax(0,1fr) auto}.tp-r time{grid-column:2/-1;grid-row:2}.tp-r.two time{grid-column:1/-1}.tp-r .c,.tp-r .a{grid-column:2/-1}.tp-r.two .c,.tp-r.two .a{grid-column:1/-1}.tp-r .s{grid-row:1;grid-column:-2/-1}.tp-in{padding-left:0}.tp-sel,.tp-gh{min-height:44px}.tp-go button{min-height:44px;flex:1 1 auto}}`;

function CatSelect({ value, categories, onChange, label, blank = "Kategoriyani tanlang", disabled }) {
  const v = value?.category ? `${value.category}${SEP}${value.subcategory || ""}` : "";
  return <select className={`tp-sel${v ? "" : " no"}`} aria-label={label} value={v} disabled={disabled} onChange={(e) => { const [category, subcategory] = e.target.value.split(SEP); onChange({ category: category || "", subcategory: subcategory || "" }); }}>
    <option value="">{blank}</option>
    {Object.entries(categories).map(([c, subs]) => <optgroup key={c} label={c}><option value={`${c}${SEP}`}>{c}</option>{(subs || []).filter((x) => x !== "Umumiy").map((x) => <option key={x} value={`${c}${SEP}${x}`}>{c} / {x}</option>)}</optgroup>)}
  </select>;
}

export function ToPul({ rows, data, categories, busy, act, setCat, som, add, dl, showToast, onTxRefresh, period }) {
  const [free, setFree] = useState(() => new Set()), [off, setOff] = useState(() => new Set()), [open, setOpen] = useState(() => new Set(["type", "sim"])), [line, setLine] = useState("common"), [ask, setAsk] = useState(false), [last, setLast] = useState(null);
  const g = useMemo(() => groupOut(rows, { map: data.map, categories, free }), [rows, data.map, categories, free]);
  const all = GROUPS.flatMap((k) => g[k]), pick = g.go.filter((r) => !off.has(r.id)), kinds = Object.keys(KINDS).filter((k) => !isApart(k) && rows.some((r) => !r.in && r.kd === k));
  const flip = (set, v) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n; };
  const sorted = (l) => [...l].sort((a, b) => (b.d + b.t).localeCompare(a.d + a.t));
  const title = (r) => r.note || r.c || r.n || "Izohsiz", under = (r) => [r.note || r.c ? r.n : "", KINDS[r.kd]?.[0]].filter(Boolean).join(" · ");
  const go = () => act("exp", "to-expense", "POST", { line, items: pick.map((r) => ({ id: r.id, ...r.cat, ...(free.has(r.id) ? { free: true } : {}) })) }, (x) => { setAsk(false); setLast(x.ids); onTxRefresh?.(); showToast?.(`${x.added} ta rasxod Pulga yozildi`); });
  const undo = (ids) => act("undo", "from-expense", "POST", { ids }, (x) => { setLast(null); onTxRefresh?.(); showToast?.(`${x.removed} ta rasxod Puldan qaytarildi`); });
  const link = (r, txId) => act(r.id, "link-expense", "PUT", { id: r.id, txId }, () => showToast?.(txId ? "O'sha rasxod bilan bog'landi" : "Qayta ochildi"));
  const small = (txt, fn, extra = {}) => <Button variant="ghost" disabled={!!busy} onClick={fn} {...extra}>{txt}</Button>;

  const line1 = (r, k) => <div key={r.id} className={`tp-r${k === "go" ? "" : " two"}`} data-tp-row={r.id}>
    {k === "go" && <input type="checkbox" aria-label={`${title(r)}, o'tkazilsin`} checked={!off.has(r.id)} onChange={() => setOff(flip(off, r.id))} />}
    <time>{dl(r.d)}</time><span><strong>{title(r)}</strong><small>{under(r)}</small></span>
    {k === "go" || k === "type" ? <span className="c"><CatSelect value={r.cat} categories={categories} label={`${title(r)} kategoriyasi`} disabled={!!busy} onChange={(v) => setCat({ id: r.id, ...v })} /></span>
      : k === "sim" ? <span className="a"><small style={{ flexBasis: "100%" }}>Pulda: {dl(r.exp.sim.d)}, {name({ category: r.exp.sim.cat, subcategory: r.exp.sim.sub }) || "kategoriyasiz"}{r.exp.sim.note ? `, ${r.exp.sim.note}` : ""}</small>{small("O'sha rasxod", () => link(r, r.exp.sim.id), { "data-testid": "tp-same" })}{small("Boshqa rasxod", () => setFree(flip(free, r.id)), { "data-testid": "tp-other" })}</span>
      : k === "miss" ? <span className="a">{small("Pulga qo'shish", () => act(r.id, "to-pul", "POST", { ids: [r.id] }, () => showToast?.("Pulga qo'shildi, endi o'tkazsa bo'ladi")))}</span>
      : k === "diff" ? <span className="a"><small style={{ flexBasis: "100%" }}>Pulda {som(r.pul.s)}</small>{small("Bitta to'lov", () => act(r.id, "agree", "PUT", { id: r.id }))}</span>
      : k === "busy" ? <span className="a"><small>{WHY[r.exp.why]}</small>{r.exp.why === "deleted" && small("Qayta ochish", () => link(r, null))}</span>
      : k === "apart" ? <span className="a"><small>{KINDS[r.kd][0]}</small></span>
      : <span className="a"><small style={{ flexBasis: "100%" }}>{r.exp.tx ? name({ category: r.exp.tx.cat, subcategory: r.exp.tx.sub }) || "Kategoriyasiz" : ""}{r.exp.k === "link" ? " · oldin qo'lda yozilgan" : ""}</small>{k === "sent" && small("Qaytarish", () => (r.exp.k === "link" ? link(r, null) : undo([r.id])))}</span>}
    <span className="s">{som(r.s)}</span>
  </div>;
  const group = (k) => { const l = g[k], on = open.has(k); return l.length > 0 && <div key={k} className="tp-g" data-tp-group={k}>
    <button type="button" className="tp-gh" aria-expanded={on} onClick={() => setOpen(flip(open, k))}>{on ? <ChevronDown size={16} /> : <ChevronRight size={16} />}<span className="pm-dt" style={{ "--c": INFO[k][2] }} /><b>{INFO[k][0]} <span data-tp-n={k} style={{ color: "var(--mu)", fontWeight: 500 }}>{l.length} ta</span></b><b>{som(add(l))}</b>{INFO[k][1] && <small>{INFO[k][1]}</small>}</button>
    {on && <div className="tp-in">{k === "miss" && l.length > 1 && <div style={{ padding: "4px 0 10px" }}>{small(`Hammasini Pulga qo'shish, ${l.length} ta`, () => act("miss", "to-pul", "POST", { ids: l.map((r) => r.id) }, (x) => showToast?.(`${x.added} ta to'lov Pulga qo'shildi`)))}</div>}{sorted(l).map((r) => line1(r, k))}</div>}</div>; };
  const left = LEFT.flatMap((k) => g[k]), done = [...g.sent, ...g.had];

  return <div data-testid="tp" style={{ display: "grid", gap: 14 }}>
    <section className="pm-c tp-bal" data-testid="tp-bal"><span>Kartadan jami chiqqan <b>{som(add(all))}</b></span><span>Tayyor <b className="gr">{som(add(g.go))}</b></span><span>Pulda bor <b>{som(add(done))}</b></span><span>O'tmay turgan <b style={{ color: "var(--am)" }}>{som(add(left))}</b></span><span className="eq">{g.go.length} ta tayyor, {done.length} ta Pulda, {left.length} ta qolgan. Hammasi {all.length} ta to'lov, summalar so'mda.</span></section>
    {last && <div className="pm-warn" role="status" style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "space-between", alignItems: "center", margin: 0 }}><span><Check size={15} style={{ verticalAlign: -3 }} /> {last.length} ta rasxod Pulga yozildi.</span>{small("Hammasini qaytarish", () => undo(last), { "data-testid": "tp-undo" })}</div>}
    {kinds.length > 0 && <section className="pm-c"><h2>Qaysi tur Pulda qaysi kategoriyaga yozilsin</h2><div className="tp-map">{kinds.map((k) => <label key={k}><span className="pm-dt" style={{ "--c": KINDS[k][1] }} /><span>{KINDS[k][0]}</span><CatSelect value={catOfKind(k, data.map, categories)} categories={categories} label={`${KINDS[k][0]} turi`} blank="Har birini o'zim tanlayman" disabled={!!busy} onChange={(v) => setCat({ kind: k, ...v })} /></label>)}</div></section>}
    <section className="pm-c" data-tp-group="go"><div className="pm-h"><h2>{INFO.go[0]} <span data-tp-n="go" style={{ color: "var(--mu)", fontWeight: 500 }}>{g.go.length} ta</span></h2><b>{som(add(g.go))}</b></div>
      {g.go.length ? <>{sorted(g.go).map((r) => line1(r, "go"))}<div className="tp-go"><div className="pm-seg" role="group" aria-label="Qaysi korxona rasxodi">{LINES.map(([k, l]) => <button key={k} type="button" aria-pressed={line === k} onClick={() => setLine(k)}>{l}</button>)}</div><Button data-testid="tp-go" disabled={!pick.length || !!busy} onClick={() => setAsk(true)}>{pick.length} tasini Pulga o'tkazish <ArrowRight size={15} /></Button></div></>
        : <p className="pm-nt">{left.length ? "Hozircha tayyor to'lov yo'q. Pastdagi guruhlarni ko'rib chiqing." : "Bu oyda o'tkaziladigan to'lov qolmadi."}</p>}</section>
    {left.length > 0 && <section className="pm-c" data-testid="tp-left"><div className="pm-h"><h2>O'tmay qolganlari</h2><b>{som(add(left))}</b></div>{LEFT.map(group)}</section>}
    {done.length > 0 && <section className="pm-c" data-testid="tp-done"><div className="pm-h"><h2>Pulda yozilgan</h2><b>{som(add(done))}</b></div>{["sent", "had"].map(group)}</section>}
    {ask && <Modal title="Pulga o'tkazish" onClose={() => setAsk(false)} width={420}><p style={{ margin: "0 0 16px", fontSize: 14, lineHeight: 1.5 }}>{period}: {pick.length} ta to'lov, {som(add(pick))} so'm Pulga rasxod bo'lib yoziladi, izohi va kategoriyasi bilan, {LINES.find((x) => x[0] === line)[1]} rasxodi sifatida. Keyin qaytarsa bo'ladi.</p><div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}><Button variant="ghost" onClick={() => setAsk(false)}>Bekor qilish</Button><Button data-testid="tp-ok" disabled={!!busy} onClick={go}>O'tkazish</Button></div></Modal>}
  </div>;
}
