// KassaKalendar.jsx — kassa mini-ilovasining «Kalendar» ekrani: oy, kun yozuvlari, sanash farqi, doimiy xarajat, va'dalar, belgilar.
import { useCallback, useEffect, useState } from "react";
import { call, haptic } from "./tgApi.js";
import { I } from "./kassaPics.jsx";
import { Row } from "./TgKassa.jsx";
import { OY, addMonth, clean, dayName, fmt, sgn } from "./kassaFmt.js";

const nb = (n) => fmt(n).replace(/ /g, "\u00a0"); // matn ichida summa ikki qatorga bo'linmasin
const Lg = ({ c, r, children }) => <span><i className={`${c}${r ? " c" : ""}`} />{children}</span>;

export default function KassaKalendar({ line, first, ver, onAdd, onPaid }) {
  const [cal, setCal] = useState(first);
  const [date, setDate] = useState(first.today);
  const [day, setDay] = useState(null);
  const [err, setErr] = useState("");
  const [rec, setRec] = useState(null); // doimiy xarajatlar ro'yxati
  const ym = cal.ym;
  const load = useCallback((m) => call(`/kassa/calendar?line=${line}&ym=${m}`).then((x) => { setCal(x); setErr(""); return x; }).catch((e) => { setErr(e.message); return null; }), [line]);
  useEffect(() => { if (ym === first.ym) setCal(first); else load(ym); }, [first, ver]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { let on = true; call(`/kassa/day?line=${line}&date=${date}`).then((x) => on && setDay(x)).catch((e) => on && setErr(e.message)); return () => { on = false; }; }, [line, date, ver]);
  const month = async (n) => { haptic(); const x = await load(addMonth(ym, n)); if (x) setDate(x.ym === x.today.slice(0, 7) ? x.today : `${x.ym}-01`); };
  const act = async (path, body, after) => { setErr(""); try { const r = await call(path, { method: "POST", body }); haptic(); await load(ym); setDay(await call(`/kassa/day?line=${line}&date=${date}`)); after?.(r); } catch (e) { setErr(e.message); } };
  const openRec = async () => { haptic(); if (rec) { setRec(null); return; } try { setRec((await call("/kassa/recurring")).items); } catch (e) { setErr(e.message); } };

  const days = cal.days, mx = Math.max(1, ...days.map((x) => Math.max(x.in || 0, x.out || 0))), h = (v) => (v ? Math.max(4, (v / mx) * 25) : 0);
  const pad = (new Date(`${ym}-01T12:00:00Z`).getUTCDay() + 6) % 7, has = (f) => days.some(f), ins = cal.insights || {}, sg = ins.suggest, ex = ins.expected, D = day?.date === date ? day : null, net = D ? D.in - D.out + D.tr : 0;
  return (
    <div className="ks-sc">
      <div className="ks-mh"><b>{OY[Number(ym.slice(5)) - 1]} {ym.slice(0, 4)}</b><button type="button" className="ks-bk" aria-label="Oldingi oy" onClick={() => month(-1)}>{I.back}</button><button type="button" className="ks-bk" aria-label="Keyingi oy" disabled={addMonth(ym, 1) > cal.today.slice(0, 7)} onClick={() => month(1)}>{I.next}</button></div>
      <div className="ks-ms n"><span className="a">+{fmt(cal.month.in)}<small>oyda kirdi</small></span><span className="z">−{fmt(cal.month.out)}<small>oyda chiqdi</small></span></div>
      {cal.closed && <div className="ks-cd" data-testid="tk-closed"><div className="ln" style={{ marginTop: 0 }}><span><b>{cal.closed.name} yopilgan</b><small>{cal.closed.text}</small></span><b className="n">{fmt(cal.closed.sum)}</b></div></div>}
      <div className="ks-cal">
        {["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"].map((x) => <span key={x}>{x}</span>)}
        {Array.from({ length: pad }, (_, i) => <span key={`p${i}`} />)}
        {days.map((x) => {
          const plan = x.pins || x.proms, late = (x.pins || []).some((p) => p.late) || (x.proms || []).some((p) => p.late);
          return (
            <button key={x.date} type="button" data-day={x.date} data-mark={x.mark || ""} data-ax={x.ax ? "1" : undefined} className={x.date === cal.today ? "t" : x.future && plan ? "fu" : ""} disabled={x.before || (x.future && !plan)} aria-pressed={x.date === date}
              aria-label={`${dayName(x.date, cal.today)}${x.in || x.out ? `: kirim ${fmt(x.in)}, rasxod ${fmt(x.out)}` : ""}${x.mark === "diff" ? ", sanashda farq" : x.mark === "wait" ? ", sanalmagan" : ""}${x.ax ? ", rasxod odatdagidan ko'p" : ""}${x.pins ? ", doimiy xarajat" : ""}${x.proms ? ", va'da qilingan pul" : ""}`} onClick={() => { haptic(); setDate(x.date); }}>
              {Number(x.date.slice(8))}{(x.ax || x.rep || late) && <q>!</q>}
              {x.mark === "diff" ? <s className="ro" /> : x.mark === "wait" ? <s className="ye" /> : null}{x.pins && <s className="pu" />}{x.proms && <s className="bl" />}
              <i>{x.in > 0 && <u className="gi" style={{ height: h(x.in) }} />}{x.out > 0 && <u className="ro" style={{ height: h(x.out) }} />}</i>
            </button>
          );
        })}
      </div>
      <div className="ks-lg"><Lg c="gi">kirim</Lg><Lg c="ro">rasxod</Lg>{has((x) => x.mark === "wait") && <Lg c="ye" r>sanalmagan kun</Lg>}{has((x) => x.mark === "diff") && <Lg c="ro" r>sanashda farq</Lg>}{has((x) => x.pins) && <Lg c="pu" r>doimiy xarajat</Lg>}{has((x) => x.proms) && <Lg c="bl" r>va'da qilingan pul</Lg>}</div>
      {err && <div className="ks-er" role="alert" style={{ marginTop: 12 }}>{err}</div>}

      <div className="ks-dy" data-testid="tk-day"><h2>{dayName(date, cal.today, true)}</h2>{net !== 0 && <span className={`n ${net < 0 ? "z" : "a"}`}>{sgn(net)}</span>}</div>
      {D && <>
        {D.ax && <div className="ks-cd" data-testid="tk-ax"><b>Rasxod odatdagidan {String(D.ax.ratio).replace(".", ",")} barobar ko'p</b><p>Bu kun {nb(D.ax.out)}, 30 kunlik o'rtachasi {nb(D.ax.avg)}.{D.ax.top ? ` Eng kattasi: ${D.ax.top.label}, ${nb(D.ax.top.amount)}.` : ""}</p>{!cal.ro && <div className="bt"><button type="button" data-testid="tk-ax-ok" onClick={() => act("/kassa/insight/dismiss", { line, date })}>Hammasi joyida, belgini ol</button></div>}</div>}
        {D.rep && <div className="ks-cd" data-testid="tk-rep"><b>Sanashda farq takrorlanyapti</b><p>{clean(D.rep)}</p></div>}
        {D.pins.length > 0 && <div className="ks-cd" data-testid="tk-pins"><b>Doimiy xarajat</b>{D.pins.map((x) => <div key={x.id} className="ln"><span>{x.name}<small className="n">{fmt(x.amount)}{x.stale ? ", 2 oydan beri to'lanmagan" : x.late ? ", muddati o'tdi" : ""}</small></span>{!D.future && D.canAdd && <button type="button" data-testid="tk-pin-pay" onClick={() => act("/kassa/recurring/pay", { id: x.id, date }, onPaid)}>To'landi</button>}</div>)}</div>}
        {D.proms.length > 0 && <div className="ks-cd" data-testid="tk-proms"><b>Pul berishga va'da qilganlar</b>{D.proms.map((x) => <div key={x.id} className="ln"><span>{x.customer}<small className="n">{fmt(x.amount)}{x.late ? ", muddati o'tdi" : ""}</small></span>{!cal.ro && <button type="button" onClick={() => act("/kassa/promise/drop", { id: x.id })}>Olib tashlash</button>}</div>)}</div>}
        {D.entries.slice().reverse().map((e, i) => <Row key={i} e={e} />)}
        {!D.entries.length && !D.future && <p className="ks-nt l">Bu kunda pul harakati yo'q.</p>}
        {!D.future && (D.entries.length > 0 || D.count) && <p className="ks-nt l n">Ertalab {nb(D.open)}, oxirida {nb(D.count ? D.count.expected : D.expected)} bo'lishi kerak. {D.count ? `Sanalgani ${nb(D.count.counted)}${D.count.diff ? `, farqi ${sgn(D.count.diff)}${D.count.note ? ` (${D.count.note})` : ""}` : ", to'g'ri chiqqan"}.` : "Hali sanalmagan."}</p>}
        {D.closed && !D.future && <p className="ks-nt l" data-testid="tk-day-closed">{D.closed} yopilgan. {D.canAdd ? "Yozuv shu oyga tushadi, keyingi oy o'zgarmaydi." : cal.ro ? "" : "Bu oyga faqat rahbar yozadi."}</p>}
        {D.canAdd ? <div className="ks-ft" style={{ border: 0, background: "none", paddingBottom: 4 }}><button type="button" className="sec" data-testid="tk-add-in" onClick={() => onAdd("in", date)}>Shu kunga kirim</button><button type="button" className="sec" data-testid="tk-add-out" onClick={() => onAdd("out", date)}>Shu kunga rasxod</button></div> : !D.future && !cal.ro && !D.closed && <p className="ks-nt l">{cal.backDays} kundan eski. Yozuvni CRMda qo'shasiz.</p>}
      </>}

      {ins.alert && <div className="ks-cd" data-testid="tk-alert"><p style={{ color: "inherit" }}>{clean(ins.alert.text)}</p></div>}
      {sg && !cal.ro && <div className="ks-cd" data-testid="tk-suggest"><b>Doimiy xarajatga qo'shaymi?</b><p>{sg.name}: har oy {sg.day}-sanada {nb(sg.amount)}</p><div className="bt"><button type="button" data-testid="tk-suggest-add" onClick={() => act("/kassa/recurring/add", { line, key: sg.key })}>Qo'shish</button><button type="button" onClick={() => act("/kassa/recurring/decline", { line, key: sg.key })}>Yo'q</button></div></div>}
      {ex && (ex.nIn > 0 || ex.nOut > 0) && <div className="ks-cd" data-testid="tk-expected"><b>Oy oxirigacha</b><p className="n">{[ex.nIn > 0 && `${ex.nIn} ta va'dadan ${nb(ex.in)} kirishi kerak`, ex.nOut > 0 && `doimiy xarajatga ${nb(ex.out)} ketadi`].filter(Boolean).join("\n")}</p></div>}
      <div className="ks-cd" data-testid="tk-rec"><div className="ln" style={{ marginTop: 0 }}><span><b>Doimiy xarajatlar</b></span><button type="button" aria-expanded={!!rec} onClick={openRec}>{rec ? "Yopish" : "Ko'rish"}</button></div>
        {rec && !rec.length && <p>Hali yo'q. Uch oy bir xil sanada takrorlangan xarajatni ilova o'zi taklif qiladi.</p>}
        {rec?.map((x) => <div key={x.id} className="ln"><span>{x.name}<small className="n">har oy {x.day}-sanada {fmt(x.amount)}{x.status.paid ? ", bu oy to'landi" : ""}{x.status.stale ? ", 2 oydan beri to'lanmagan" : ""}</small></span>{!cal.ro && <button type="button" onClick={() => act("/kassa/recurring/delete", { id: x.id }, () => setRec((r) => r.filter((y) => y.id !== x.id)))}>O'chirish</button>}</div>)}
      </div>
    </div>
  );
}
