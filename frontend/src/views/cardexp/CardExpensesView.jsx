// CardExpensesView.jsx — «Karta rasxodlari» (tasdiqlangan eskiz, 02.01.2027): Payme Excel ko'chirmasi kalendarda va Pul bilan sverka.
// Bu yerdagi summalar o'zicha Pul, Rasxod va Hisobotga qo'shilmaydi; Pulga faqat «Pulga qo'shish» bosilgani o'tadi.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, FileSpreadsheet, Lock, Upload } from "lucide-react";
import { Button, Card, Modal } from "../../components/ui.jsx";
import { SectionTabs } from "../../components/SectionTabs.jsx";
import { THEME } from "../../theme.js";
import { localDateStr } from "../../lib/format.js";
import { KINDS, kindOf, parsePayme } from "../../lib/paymeExcel.js";
import { addCardExp, agreeCardExp, fetchCardExp, importCardExp, setCardExpAccess, setCardExpKind, undoCardExp } from "../../storage.js";

const OY = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const HK = ["yakshanba", "dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba"], WD = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];
const WHO = { me: ["Faqat siz", "Boshqa xodimlarda, rahbarlarda ham, menyuda chiqmaydi"], admins: ["Hamma rahbarlar", "Administrator huquqi bor har kim"], managers: ["Rahbar va menejerlar", "Menejer to'lovlarni ko'radi, o'zgartira olmaydi"] };
const ST = { miss: "Xabari kelmagan", diff: "Tekshirish kerak", pul: "Faqat Pulda", ok: "Mos keldi", add: "Pulga qo'shildi" };
const grp = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
const som = (v) => { const c = Math.round(v * 100), r = c % 100; return grp((c - r) / 100) + (r ? `,${String(r).padStart(2, "0")}` : ""); };
const ming = (v) => (v < 500 ? "<1" : grp(Math.round(v / 1000)));
const add = (l) => l.reduce((a, r) => a + Math.round(r.s * 100), 0) / 100;
const apart = (k) => k === "naqd" || k === "konv";
const dl = (d) => `${Number(d.slice(8))}-${OY[Number(d.slice(5, 7)) - 1].toLowerCase()}`;
const wk = (d) => HK[new Date(`${d}T00:00:00Z`).getUTCDay()];
const own = (r) => r.c && !/[а-яё]/i.test(r.c); // o'zi yozgan izoh (bankning tayyor izohlari ruscha)
const split = (l) => { const o = l.filter((r) => !r.in); return { all: o, spend: o.filter((r) => !apart(r.kd)), naqd: o.filter((r) => r.kd === "naqd"), konv: o.filter((r) => r.kd === "konv"), inc: l.filter((r) => r.in) }; };
const atParts = (iso) => { const d = new Date(iso); return [localDateStr(d), `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`]; };

const css = () => `
.cx{display:flex;flex-direction:column;gap:14px;font-variant-numeric:tabular-nums;color:${THEME.text};font-size:14px}
.cx button,.cx select{font:inherit;color:inherit}.cx h2,.cx p{margin:0}.cx h2{font-size:16px;font-weight:600}
.cx-row{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;justify-content:space-between}
.cx-mon{display:flex;align-items:center;gap:4px}.cx-mon b{font-size:16px;min-width:8.2em;text-align:center}.cx-mon button{width:38px;height:38px;border:1px solid ${THEME.border2};border-radius:8px;background:${THEME.card};display:grid;place-items:center;cursor:pointer}.cx-mon button:disabled{opacity:.35;cursor:default}
.cx-tg{display:flex;gap:8px;align-items:center;min-height:38px;color:${THEME.muted};font-weight:500;cursor:pointer}.cx-tg input{width:18px;height:18px;margin:0;accent-color:${THEME.violet}}
.cx-figs{display:grid;grid-template-columns:1.35fr 1fr 1fr 1fr;background:${THEME.card};border:1px solid ${THEME.border};border-radius:${THEME.radius}px}.cx-figs>div{padding:14px 18px;min-width:0}.cx-figs>div+div{border-left:1px solid ${THEME.border}}.cx-figs span,.cx-figs small{color:${THEME.muted};font-size:13px;display:block}.cx-figs b{display:block;font-size:19px;font-weight:600;letter-spacing:-.4px;margin-top:3px}.cx-figs>div:first-child b{font-size:25px;line-height:1.15;font-weight:700}
.cx-cols{display:grid;grid-template-columns:minmax(0,1.75fr) minmax(300px,1fr);gap:14px;align-items:start}
.cx-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px}.cx-wd{text-align:center;color:${THEME.muted};font-size:13px}
.cx-dy{min-height:88px;border:1px solid ${THEME.border};border-radius:8px;padding:7px 8px;display:flex;flex-direction:column;align-items:flex-start;gap:3px;overflow:hidden;text-align:left;cursor:pointer;background:${THEME.card}}.cx-dy:hover:not(:disabled){border-color:${THEME.violet}}.cx-dy:disabled{cursor:default;border-color:transparent;background:${THEME.surface}}.cx-dy.on{border-color:${THEME.violet};box-shadow:0 0 0 1px ${THEME.violet}}
.cx-dy i{font-style:normal;font-size:13px;color:${THEME.muted};line-height:1.2}.cx-dy.now i{color:${THEME.violet};font-weight:700}.cx-dy b{font-size:15.5px;font-weight:600;line-height:1.25;white-space:nowrap;letter-spacing:-.3px}.cx-dy em{font-style:normal;font-size:13px;line-height:1.3;white-space:nowrap;color:${THEME.muted}}.cx-dy em.in{color:${THEME.greenText}}
.cx-ds{display:flex;gap:4px;margin-top:auto;flex-wrap:wrap}.cx-dt{width:8px;height:8px;border-radius:50%;flex:none;display:inline-block}
.cx-nt{color:${THEME.muted};font-size:13px;line-height:1.5;max-width:84ch}.cx-lk{border:0;background:none;color:${THEME.violet}!important;font-weight:600!important;font-size:13px!important;min-height:32px;cursor:pointer}
.cx-list{max-height:520px;overflow-y:auto}.cx-dh{font-weight:600;font-size:13px;padding-top:12px}
.cx-py{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:0 8px;padding:9px 0;border-bottom:1px solid ${THEME.border}}.cx-py time{color:${THEME.muted};font-size:13px;line-height:20px}.cx-py strong{font-weight:600;overflow-wrap:anywhere}.cx-py .a{font-weight:600;white-space:nowrap}.cx-py .a.in{color:${THEME.greenText}}.cx-py small{grid-column:2/4;color:${THEME.muted};font-size:13px;overflow-wrap:anywhere}
.cx-py label{grid-column:2/4;justify-self:start;display:flex;align-items:center;gap:7px;margin-top:4px;padding:0 9px;border-radius:7px;background:${THEME.chip}}.cx-py select{border:0;background:transparent;min-height:30px;font-size:13px!important;font-weight:500}.cx-py option{background:${THEME.isDark ? "#161618" : "#fff"};color:${THEME.text}}
.cx-tag{display:inline-block;border-radius:5px;padding:0 6px;background:${THEME.amberBg};color:${THEME.amberText};font-weight:600;font-size:13px}
.cx-kn{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:2px 26px;margin-top:8px}.cx-kd{display:grid;grid-template-columns:10px minmax(0,1fr) auto;gap:5px 9px;align-items:center;padding:8px;border:0;border-radius:8px;min-height:46px;background:transparent;text-align:left;cursor:pointer}.cx-kd:hover{background:${THEME.hover}}.cx-kd[aria-pressed=true]{background:${THEME.violetSoft};box-shadow:inset 0 0 0 1px ${THEME.violet}}.cx-kd small{color:${THEME.muted};font-size:13px}.cx-kd b{font-weight:600}.cx-br{grid-column:2/4;height:5px;border-radius:3px;background:${THEME.chip};overflow:hidden}.cx-br i{display:block;height:100%}
.cx-seg{display:flex;flex-wrap:wrap;gap:4px;background:${THEME.chip};border-radius:10px;padding:4px}.cx-seg button{min-height:34px;padding:0 12px;border:0;border-radius:7px;background:transparent;color:${THEME.muted};font-weight:600;font-size:13.5px;cursor:pointer}.cx-seg [aria-pressed=true]{background:${THEME.card};color:${THEME.text};box-shadow:${THEME.shadowSm}}
.cx-sv{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) 172px;gap:10px;align-items:center;padding:8px 0;border-top:1px solid ${THEME.border}}.cx-sv.hd{border:0;color:${THEME.muted};font-size:13px;font-weight:600;padding:4px 0}
.cx-bx{border:1px solid ${THEME.border};border-radius:9px;padding:8px 11px;background:${THEME.surface};display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 10px;min-height:56px;align-content:center}.cx-bx b{font-weight:600;overflow-wrap:anywhere}.cx-bx span{font-weight:600;white-space:nowrap}.cx-bx span.in{color:${THEME.greenText}}.cx-bx small{grid-column:1/3;color:${THEME.muted};font-size:13px}.cx-bx.no{border:1px dashed ${THEME.amber};background:${THEME.amberBg};color:${THEME.amberText};font-weight:600}.cx-bx.nn{border-style:dashed;background:transparent;color:${THEME.muted}}
.cx-act{display:flex;flex-direction:column;gap:6px}
.cx-drop{display:flex;flex-direction:column;align-items:center;gap:8px;border:1.5px dashed ${THEME.border2};border-radius:12px;padding:24px 14px;text-align:center;cursor:pointer}.cx-drop:hover,.cx-drop.ov{border-color:${THEME.violet};background:${THEME.violetSoft}}.cx-file{position:absolute;opacity:0;width:1px;height:1px}.cx-file:focus-visible+.cx-drop{outline:2px solid ${THEME.violet}}
.cx-who{display:grid;grid-template-columns:20px 1fr;gap:2px 8px;width:100%;padding:11px;border:0;border-radius:8px;background:transparent;text-align:left;cursor:pointer}.cx-who:hover{background:${THEME.hover}}.cx-who[aria-checked=true]{background:${THEME.violetSoft}}.cx-who small{grid-column:2;color:${THEME.muted};font-size:13px}
@media(max-width:1180px){.cx-cols{grid-template-columns:minmax(0,1fr)}.cx-list{max-height:none}}
@media(max-width:700px){.cx-figs{grid-template-columns:1fr 1fr}.cx-figs>div{padding:10px 12px}.cx-figs>div+div{border:0}.cx-figs b,.cx-figs>div:first-child b{font-size:16px}.cx-cal{gap:3px}.cx-dy{padding:4px;min-height:64px}.cx-dy b{font-size:12.5px}.cx-dy em{display:none}.cx-ds{gap:2px}.cx-ds .cx-dt{width:6px;height:6px}.cx-sv{grid-template-columns:minmax(0,1fr)}.cx-sv.hd{display:none}}
`;

export function CardExpensesView({ isAdmin, showToast }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState("cal");
  const [ym, setYm] = useState(null);
  const [day, setDay] = useState(null);
  const [kind, setKind] = useState(null);
  const [inc, setInc] = useState(false);
  const [f, setF] = useState("miss");
  const [up, setUp] = useState(false);
  const [who, setWho] = useState(false);
  const [res, setRes] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const panelRef = useRef(null);
  const load = useCallback(() => fetchCardExp().then((d) => { setData(d); setErr(""); }).catch((e) => setErr(e.message || "Yuklab bo'lmadi")), []);
  useEffect(() => { load(); }, [load]);

  const kinds = data?.kinds || {};
  const rows = useMemo(() => (data?.rows || []).map((r) => ({ ...r, kd: r.in ? "kirim" : kinds[r.id] || kindOf(r) })), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const months = useMemo(() => [...new Set(rows.map((r) => r.d.slice(0, 7)))].sort(), [rows]);
  const cur = months.includes(ym) ? ym : months[months.length - 1] || null;
  const all = useMemo(() => rows.filter((r) => r.d.slice(0, 7) === cur), [rows, cur]);
  const p = useMemo(() => split(all), [all]);
  const pul = useMemo(() => (data?.pul || []).map((x) => { const [d, t] = atParts(x.at); return { ...x, d, t }; }).filter((x) => x.d.slice(0, 7) === cur), [data, cur]);
  const go = (n) => { const m = months[months.indexOf(cur) + n]; if (m) { setYm(m); setDay(null); setKind(null); } };

  async function run(fn, msg) {
    if (busy) return;
    setBusy(true);
    try { const d = await fn(); setData(d); if (msg) showToast?.(typeof msg === "function" ? msg(d) : msg); } catch (e) { showToast?.(e.message || "Saqlanmadi"); if (e.status === 409) load(); }
    setBusy(false);
  }
  async function take(file) {
    if (!file || busy) return;
    setBusy(true); setRes("Fayl o'qilyapti…");
    try {
      const got = await parsePayme(await file.arrayBuffer());
      const d = await importCardExp(got.rows);
      setData(d); setYm(d.month); setDay(null); setKind(null); setF("miss");
      setRes((d.fresh ? `${d.fresh} ta to'lov yuklandi${d.same ? `, ${d.same} tasi oldin bor edi` : ""}.` : "Yangi to'lov yo'q, hammasi oldin yuklangan.") + (got.skipped ? ` Bekor qilingan ${got.skipped} tasi olinmadi.` : ""));
    } catch (e) { setRes(e.uz || e.message || "Fayl o'qilmadi. Payme'dan olingan .xlsx ekanini tekshiring."); }
    setBusy(false);
  }
  async function saveKind(id, k) {
    const old = data;
    setData((d) => ({ ...d, kinds: { ...d.kinds, [id]: k } }));
    try { await setCardExpKind(id, k); } catch (e) { setData(old); showToast?.(e.message || "Tur saqlanmadi"); }
  }

  const acc = data?.access || {};
  const uploadBtn = isAdmin && <Button onClick={() => { setRes(""); setUp(true); }} data-testid="cx-upload"><Upload size={15} /> Payme Excel yuklash</Button>;
  const modal = up && (
    <Modal title="Payme Excel yuklash" onClose={() => setUp(false)} width={500}>
      <div className="cx">
        <div>
          <input className="cx-file" id="cx-file" data-testid="cx-file" type="file" accept=".xlsx" onChange={(e) => { const x = e.target.files[0]; e.target.value = ""; take(x); }} />
          <label className={`cx-drop${over ? " ov" : ""}`} htmlFor="cx-file" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}>
            <FileSpreadsheet size={30} color={THEME.violet} /><b>Excel faylni tanlang yoki shu yerga tashlang</b>
          </label>
        </div>
        <p className="cx-nt">To'lovlar o'z kuniga tushadi. Oldin yuklangani ikki marta qo'shilmaydi. Karta raqamining faqat oxirgi to'rttasi olinadi, sverka uchun.</p>
        {!acc.owner && <p className="cx-nt">Yuklaganingizdan keyin bu bo'limni faqat siz ko'rasiz.</p>}
        {res && <p role="status" data-testid="cx-res" style={{ fontWeight: 600 }}>{res}</p>}
      </div>
    </Modal>
  );
  if (!data) return <div className="cx"><style>{css()}</style><Card>{err ? <>{err} <Button variant="ghost" onClick={load}>Qayta urinish</Button></> : "Yuklanmoqda…"}</Card></div>;
  // Oyna (modal) ikkala holatda ham bir joyda turadi: birinchi yuklashdan keyin o'zi yopilib ketmasin
  const page = (body, extra = null) => <div className="cx" data-testid="cardexp"><style>{css()}</style><div className="cx" key="body">{body}</div>{modal}{extra}</div>;
  if (!cur) return page(
      <Card style={{ padding: 32, display: "flex", flexDirection: "column", alignItems: "center", gap: 12, textAlign: "center" }}>
        <FileSpreadsheet size={34} color={THEME.violet} /><h2>Hali to'lov yo'q</h2>
        <p className="cx-nt">Payme ilovasidan to'lovlar tarixini Excel qilib oling va shu yerga yuklang. To'lovlar kalendarga tushadi va Pul bo'limidagi karta xabarlari bilan solishtiriladi.</p>
        {uploadBtn}
      </Card>
  );

  const miss = all.filter((r) => r.st === "miss"), sverka = !!data.sverka;
  const fig = (n, v, sub, warn) => <div key={n}><span>{n}</span><b style={warn ? { color: THEME.amberText } : undefined}>{v}</b>{sub && <small>{sub}</small>}</div>;
  const money = (l) => `${som(add(l))} so'm`;
  const head = (
    <>
      {sverka && <SectionTabs value={tab} onChange={(t) => { setTab(t); if (t === "sv") load(); /* Pulga shu orada xabar kelgan bo'lishi mumkin */ }} tabs={[["cal", "Kalendar"], ["sv", `Pul bilan sverka${miss.length ? ` (${miss.length})` : ""}`]]} />}
      <div className="cx-row">
        <div className="cx-row" style={{ justifyContent: "flex-start" }}>
          <div className="cx-mon"><button type="button" onClick={() => go(-1)} disabled={months.indexOf(cur) < 1} aria-label="Oldingi oy"><ChevronLeft size={16} /></button><b data-testid="cx-month">{OY[Number(cur.slice(5)) - 1]} {cur.slice(0, 4)}</b><button type="button" onClick={() => go(1)} disabled={months.indexOf(cur) >= months.length - 1} aria-label="Keyingi oy"><ChevronRight size={16} /></button></div>
          {(tab === "cal" || !sverka) && <label className="cx-tg"><input type="checkbox" checked={inc} onChange={(e) => setInc(e.target.checked)} />Kirim ham ko'rinsin</label>}
        </div>
        <div className="cx-row">
          {acc.isOwner && <Button variant="ghost" onClick={() => setWho(true)} data-testid="cx-who"><Lock size={14} /> {acc.mode === "me" ? "Faqat siz ko'rasiz" : WHO[acc.mode][0]}</Button>}
          {uploadBtn}
        </div>
      </div>
    </>
  );

  return page(
    <>{head}{tab === "sv" && sverka ? drawSverka() : drawCal()}</>,
      who && (
        <Modal title="Karta rasxodlarini kim ko'radi" onClose={() => setWho(false)} width={400}>
          <div className="cx" role="radiogroup" style={{ gap: 4 }}>{Object.entries(WHO).map(([k, [a, b]]) => (
            <button key={k} type="button" role="radio" aria-checked={acc.mode === k} data-who={k} className="cx-who" onClick={async () => { try { const a2 = await setCardExpAccess(k); setData((d) => ({ ...d, access: a2 })); setWho(false); } catch (e) { showToast?.(e.message); } }}>
              {acc.mode === k ? <Check size={16} color={THEME.violet} /> : <span />}<b style={{ fontWeight: 600 }}>{a}</b><small>{b}</small>
            </button>))}</div>
        </Modal>
      ),
  );

  // Oddiy funksiyalar (komponent emas): har renderda qayta o'rnatilmaydi, ro'yxat joyidan sakramaydi
  function drawCal() {
    const [y, m] = cur.split("-").map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate(), off = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7, today = localDateStr(new Date());
    const by = {}; all.forEach((r) => (by[r.d] ??= []).push(r));
    const mx = Math.max(1, ...Object.values(by).map((l) => add(split(l).spend)));
    const tot = add(p.spend) || 1, ds = all.map((r) => r.d).sort();
    const list = all.filter((r) => (inc || !r.in) && (!day || r.d === day) && (!kind || r.kd === kind)).sort((a, b) => (b.d + b.t).localeCompare(a.d + a.t)), z = split(list);
    const parts = kind ? [[z.all, "jami"]] : [[z.spend, "sarf"], [z.naqd, "naqd"], [z.konv, "konvertatsiya"], [z.inc, "kirim"]].filter((x) => x[0].length);
    const pick = (fn) => { fn(); setTimeout(() => { const r = panelRef.current?.getBoundingClientRect(); if (r && (r.top > window.innerHeight * 0.7 || r.bottom < 0)) panelRef.current.scrollIntoView({ block: "start", behavior: "smooth" }); }, 60); };
    return (
      <>
        <div className="cx-figs" data-testid="cx-figs">{fig("Sarflangan", money(p.spend))}{fig("Naqdga olingan", money(p.naqd))}{fig("Konvertatsiya", money(p.konv))}{inc ? fig("Kirim", money(p.inc)) : fig("Kartadan jami chiqqan", money(p.all))}</div>
        <div className="cx-cols">
          <Card>
            <div className="cx-cal">
              {WD.map((w) => <div key={w} className="cx-wd">{w}</div>)}
              {Array.from({ length: off }, (_, i) => <div key={`o${i}`} />)}
              {Array.from({ length: n }, (_, i) => {
                const id = `${cur}-${String(i + 1).padStart(2, "0")}`, q = split((by[id] || []).filter((r) => !kind || r.in || r.kd === kind)), s = add(q.spend), c = add(q.naqd), v = add(q.konv), g = inc ? add(q.inc) : 0;
                return (
                  <button key={id} type="button" className={`cx-dy${day === id ? " on" : ""}${today === id ? " now" : ""}`} data-cx-day={id} aria-pressed={day === id} aria-label={`${dl(id)}${s ? `, sarf ${som(s)} so'm` : ""}`} disabled={!q.all.length && !g}
                    style={s ? { background: `color-mix(in srgb, ${THEME.violet} ${Math.round(5 + 17 * Math.sqrt(s / mx))}%, ${THEME.card})` } : undefined} onClick={() => pick(() => setDay(id))}>
                    <i>{i + 1}</i>{s > 0 && <b>{ming(s)}</b>}{c > 0 && <em>naqd {ming(c)}</em>}{v > 0 && <em>konv {ming(v)}</em>}{g > 0 && <em className="in">+{ming(g)}</em>}
                    <span className="cx-ds">{Object.keys(KINDS).filter((k) => q.all.some((r) => r.kd === k)).map((k) => <span key={k} className="cx-dt" style={{ background: KINDS[k][1] }} />)}</span>
                  </button>
                );
              })}
            </div>
            <p className="cx-nt" style={{ marginTop: 12 }}>Kataklarda ming so'm. Naqd va konvertatsiya kun sarfiga qo'shilmaydi. Excelda {dl(ds[0])}dan {dl(ds[ds.length - 1])}gacha bor.</p>
          </Card>
          <Card>
            <div ref={panelRef} data-testid="cx-panel">
              <div className="cx-row"><h2>{day ? `${dl(day)}, ${wk(day)}` : kind ? KINDS[kind][0] : "Butun oy to'lovlari"}</h2>
                {kind ? <button type="button" className="cx-lk" onClick={() => setKind(null)}>Hamma turlar</button> : day ? <button type="button" className="cx-lk" onClick={() => setDay(null)}>Butun oy</button> : null}</div>
              <p className="cx-nt">{parts.map(([l, t], i) => <span key={t}>{i ? " · " : ""}<b style={{ color: THEME.text }}>{som(add(l))}</b> {t}</span>)}</p>
              <div className="cx-list uvix-scroll">
                {list.length === 0 && <p className="cx-nt" style={{ padding: "14px 0" }}>Bu tanlovda to'lov yo'q.</p>}
                {list.map((r, i) => (
                  <div key={r.id}>
                    {!day && r.d !== list[i - 1]?.d && <p className="cx-dh">{dl(r.d)}, {wk(r.d)}</p>}
                    <div className="cx-py" data-cx-row={r.id}>
                      <time>{r.t.slice(0, 5)}</time><strong>{own(r) ? r.c : r.n}</strong><span className={`a${r.in ? " in" : ""}`}>{r.in ? "+" : ""}{som(r.s)}</span>
                      <small>{own(r) ? r.n : r.in ? "Kirim" : "Izohsiz"} {sverka && r.st === "miss" && <span className="cx-tag">Pulda yo'q</span>}</small>
                      {!r.in && <label><span className="cx-dt" style={{ background: KINDS[r.kd][1] }} /><select aria-label="Turi" value={r.kd} disabled={!isAdmin} onChange={(e) => saveKind(r.id, e.target.value)}>{Object.entries(KINDS).map(([k, x]) => <option key={k} value={k}>{x[0]}</option>)}</select></label>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </div>
        <Card>
          <h2>Nimaga ketdi</h2>
          <div className="cx-kn" data-testid="cx-kinds">
            {Object.keys(KINDS).map((k) => ({ k, l: p.all.filter((r) => r.kd === k) })).filter((x) => x.l.length).map((x) => ({ ...x, s: add(x.l) })).sort((a, b) => apart(a.k) - apart(b.k) || b.s - a.s).map((x) => (
              <button key={x.k} type="button" className="cx-kd" data-cx-kind={x.k} aria-pressed={kind === x.k} onClick={() => pick(() => { setKind(kind === x.k ? null : x.k); setDay(null); })}>
                <span className="cx-dt" style={{ background: KINDS[x.k][1] }} /><span>{KINDS[x.k][0]} <small>{x.l.length} ta</small></span><b>{som(x.s)}</b>
                {!apart(x.k) && <span className="cx-br"><i style={{ width: `${Math.max(1, (x.s / tot) * 100)}%`, background: KINDS[x.k][1] }} /></span>}
              </button>
            ))}
          </div>
        </Card>
        <p className="cx-nt">Bu yerdagi to'lovlar o'zicha Pul, Rasxod va Hisobotga qo'shilmaydi. Pulga faqat sverkada o'zingiz qo'shganingiz o'tadi.</p>
      </>
    );
  }

  function drawSverka() {
    const g = { miss, diff: all.filter((r) => r.st === "diff"), pul, ok: all.filter((r) => r.st === "ok"), add: all.filter((r) => r.st === "add") };
    const show = g[f] || [], out = miss.filter((r) => !r.in), inn = miss.filter((r) => r.in);
    const hist = (data.history || []).map((h) => h.oldest).filter(Boolean).sort()[0];
    const box = (r, payme) => { const [d, t] = r.at ? atParts(r.at) : [r.d, r.t.slice(0, 5)]; return <div className="cx-bx"><b>{payme && own(r) ? r.c : r.n || "Karta"}</b><span className={r.in ? "in" : ""}>{r.in ? "+" : ""}{som(r.s)}</span><small>{dl(d)}, {t}{r.card ? ` · ••${r.card}` : ""}</small></div>; };
    const act = (r) => {
      const b = (label, fn, v = "ghost") => <Button key={label} variant={v} disabled={busy} onClick={fn}>{label}</Button>;
      if (f === "miss") return b("Pulga qo'shish", () => run(() => addCardExp([r.id]), "Pulga qo'shildi"));
      if (f === "diff") return [b("Bitta to'lov", () => run(() => agreeCardExp(r.id, r.b.id), "Bitta to'lov deb bog'landi")), b("Boshqa, qo'shish", () => run(() => addCardExp([r.id]), "Pulga qo'shildi"))];
      if (f === "add") return b("Qaytarish", () => run(() => undoCardExp(r.id), "Puldan olib tashlandi"));
      if (f === "ok" && r.hand) return b("Ajratish", () => run(() => agreeCardExp(r.id, null), "Ajratildi"));
      return f === "ok" ? <span style={{ color: THEME.greenText, fontWeight: 600 }}>Mos</span> : null;
    };
    const LIM = 300;
    return (
      <>
        <div className="cx-figs" data-testid="cx-svfigs">{fig("Karta xabari kelmagan", `${miss.length} ta to'lov`, null, miss.length > 0)}{fig("Shundan chiqim", money(out), `${out.length} ta`)}{fig("Shundan kirim", money(inn), `${inn.length} ta`)}{fig("Mos keldi", `${g.ok.length} ta`, `Excelda jami ${all.length} ta`)}</div>
        <Card>
          <div className="cx-row" style={{ marginBottom: 8 }}>
            <div className="cx-seg">{Object.keys(ST).filter((k) => k !== "add" || g.add.length || f === "add").map((k) => <button key={k} type="button" data-cx-f={k} aria-pressed={f === k} onClick={() => setF(k)}>{ST[k]} {g[k].length}</button>)}</div>
            {f === "miss" && miss.length > 1 && <Button disabled={busy} data-testid="cx-addall" onClick={() => run(() => addCardExp(miss.slice(0, 1000).map((r) => r.id)), (d) => `${d.added} ta to'lov Pulga qo'shildi`)}>Hammasini Pulga qo'shish</Button>}
          </div>
          {show.length === 0 ? <p className="cx-nt" style={{ padding: "14px 0" }}>{f === "miss" ? "Bu oyda yetishmagan to'lov yo'q." : "Bu yerda yozuv yo'q."}</p> : (
            <div data-testid="cx-svlist">
              <div className="cx-sv hd"><span>Payme Excel</span><span>Pul bo'limi (karta xabarlari)</span><span /></div>
              {show.slice(0, LIM).map((r) => (
                <div key={r.id} className="cx-sv" data-cx-sv={r.id}>
                  {f === "pul" ? <div className="cx-bx nn">Payme'da yo'q</div> : box(r, true)}
                  {f === "pul" ? box(r) : f === "miss" ? <div className="cx-bx no">Karta xabari yo'q</div> : box(r.b)}
                  <div className="cx-act">{act(r)}</div>
                </div>
              ))}
              {show.length > LIM && <p className="cx-nt">Birinchi {LIM} tasi ko'rsatildi.</p>}
            </div>
          )}
          {f === "pul" && show.length > 0 && <p className="cx-nt" style={{ marginTop: 10 }}>Bular karta bilan Payme'dan tashqarida to'langan bo'lishi mumkin, masalan do'kon terminalida.</p>}
          {f === "diff" && show.length > 0 && <p className="cx-nt" style={{ marginTop: 10 }}>Summasi yoki vaqti to'liq mos emas. Farq komissiyadan bo'lishi mumkin.</p>}
        </Card>
        <p className="cx-nt">Solishtirish yo'nalish, karta, summa va vaqt bo'yicha, faqat Excel qamragan kunlarda qilinadi.{hist ? ` Karta xabarlari ${dl(localDateStr(new Date(hist)))} ${hist.slice(0, 4)}dan beri o'qilgan.` : ""}</p>
        <p className="cx-nt">Pulga qo'shilgan to'lovda «Payme Excel» belgisi turadi. Keyin karta xabari kelsa, ikkinchi marta sanalmaydi. Buyurtma yoki rasxodga bog'lash Pulning o'zida qilinadi.</p>
      </>
    );
  }
}
