// RipArchiveView.jsx — «RIP Arxiv» bo'limi (tasdiqlangan eskiz, 2026-12-20).
// RIP kompyuteridagi UVIX RIP Arxiv dasturining «RIP hisobot» Excel fayli yuklanadi; har PRN ish — rasm, mm o'lcham, m², sana, DPI.
// Davr tugmalari, ko'rsatkichlar, oylik brak, Ishlar / Kalendar / Kunlar / Mijozlar, ish tafsiloti (kompyuterda o'ngda, telefonda pastdan).
// Bog'lash — qo'lda (buyurtma yoki Telegram chat). Belgilar: Qayta RIP (taklif → tasdiq), Brak (qo'lda). Buyurtma kartasiga hech narsa qo'shilmaydi.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronLeft, ChevronRight, Download, Link2, Upload, X } from "lucide-react";
import { THEME } from "../../theme.js";
import { useIsMobile } from "../../components/ui.jsx";
import { usePerms } from "../../lib/perms.jsx";
import { lineColor } from "../../lib/lines.js";
import { fetchRipJobs, markRipJob, saveRipMany, setRipChala, unlinkRipJob } from "../../storage.js";
import { RipLinkPicker } from "./RipLinkPicker.jsx";
import { RipImportModal } from "./RipImportModal.jsx";
import { ChalaList } from "./ChalaList.jsx";
import { RipFilterBar, periodLabel } from "./RipFilterBar.jsx";
import { exportRipReport } from "./ripReport.js";
import { exportClientReport } from "./ripClients.js";
import { RipZoom, ZOOM_STEPS } from "./RipZoom.jsx";
import { MON, brakStats, byClient, byDay, counted, dayLabel, dayOf, ddmm, fmtOk, hmOf, inRange, isoDay, lineLabel, lineOk, markOk, nf, periodRange, printed, sumM2 } from "./ripLib.js";

const TABS = ["Ishlar", "Kalendar", "Kunlar", "Mijozlar"];
const Q_COLOR = { bg: "#F1EBFC", fg: "#6D28D9", line: "#E4D8FB" };
const STEP = 60;
const N_COLOR = { bg: "#E6F4F1", fg: "#0F766E" };
// Zichlik: rasm va kalendar o'lchami; tanlov keyingi safar ham eslab qolinadi
// O'lcham (5 qadam): kartochka eni, kalendar eni, telefonda qator rasmi. Tanlov eslab qolinadi.
const DCARD = [96, 120, 150, 190, 240], DCAL = [460, 580, 720, 880, 1080], DROW = [36, 44, 52, 64, 80];
const DKEY = "uvix.rip.zoom";

function ago(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function RipArchiveView({ orders = [], leads = [], profiles = [], admin = false, showToast, initial = null }) {
  const phone = useIsMobile();
  const { can } = usePerms();
  const canEdit = can("rip.edit");
  const [jobs, setJobs] = useState(initial?.jobs || null); // initial — faqat sinov uchun (serversiz chizish)
  const [last, setLast] = useState(null);
  const [err, setErr] = useState("");
  const [per, setPer] = useState(initial?.per || "week");
  const [custom, setCustom] = useState(() => { const t = isoDay(new Date()); return { from: `${t.slice(0, 8)}01`, to: t }; });
  const [mk, setMk] = useState("all");
  const [fmt, setFmt] = useState("all"); // Hammasi | PRN | BMP | Rasmlar
  const [ln, setLn] = useState("all"); // yo'nalish: Hammasi | UVIX | UVONYX | Belgisiz
  const [xl, setXl] = useState(""); // Excel menyusi: "" | "open" | "busy"
  const [tab, setTab] = useState(initial?.tab || "Ishlar");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(initial?.sel || null);
  const [lim, setLim] = useState(STEP);
  const [cal, setCal] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [pickFor, setPickFor] = useState(null); // bog'lash oynasi: fayl id'lari
  const [chala, setChala] = useState(initial?.chala || {}); // hamma fayli hali kelmagan buyurtmalar
  // Belgilash: bir nechta faylni birdan bog'lash; to — «Fayl qo'shish» bosilgan chala buyurtma; prev — qaytariladigan filtrlar
  const [ms, setMs] = useState(null); // { ids: Set, to, prev }
  const [importing, setImporting] = useState(false);
  const [dens, setDensRaw] = useState(() => { try { const v = Number(localStorage.getItem(DKEY)); return localStorage.getItem(DKEY) !== null && v >= 0 && v < ZOOM_STEPS ? v : 2; } catch { return 2; } });
  const setDens = useCallback((v) => { const n = Math.max(0, Math.min(ZOOM_STEPS - 1, v)); setDensRaw(n); try { localStorage.setItem(DKEY, String(n)); } catch { /* xotira yopiq */ } }, []);
  const paneRef = useRef(null);
  const zoomable = tab === "Ishlar" || tab === "Kalendar";
  // Ctrl + g'ildirak (rasmlar ustida) va «-» / «+» tugmalari (yozish maydonida emas)
  useEffect(() => {
    if (!zoomable) return undefined;
    const el = paneRef.current;
    let acc = 0;
    const wheel = (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); acc += e.deltaY; if (Math.abs(acc) >= 60) { setDensRaw((v) => { const n = Math.max(0, Math.min(ZOOM_STEPS - 1, v + (acc < 0 ? 1 : -1))); try { localStorage.setItem(DKEY, String(n)); } catch { /* */ } return n; }); acc = 0; } };
    const keys = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || "") || e.target?.isContentEditable) return;
      const m = e.key === "-" || e.key === "_" ? -1 : e.key === "+" || e.key === "=" ? 1 : 0;
      if (m) { e.preventDefault(); setDensRaw((v) => { const n = Math.max(0, Math.min(ZOOM_STEPS - 1, v + m)); try { localStorage.setItem(DKEY, String(n)); } catch { /* */ } return n; }); }
    };
    el?.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", keys);
    return () => { el?.removeEventListener("wheel", wheel); window.removeEventListener("keydown", keys); };
  }, [zoomable, jobs === null]); // eslint-disable-line react-hooks/exhaustive-deps
  const today = isoDay(new Date());
  const toast = useCallback((m) => (showToast ? showToast(m) : null), [showToast]);

  const load = useCallback(() => fetchRipJobs().then((d) => { setJobs(d.jobs || []); setChala(d.chala || {}); setLast(d.lastImport || null); setErr(""); }).catch((e) => { setErr(e.message || "Yuklab bo'lmadi"); setJobs((j) => j || []); }), []);
  useEffect(() => { load(); }, [load]);

  const all = jobs || [];
  const range = periodRange(per, today, custom);
  const s = q.trim().toLowerCase();
  // Davr + qidiruv + format — belgi sonlari shu ro'yxatdan; keyin belgi filtri
  const found = useMemo(() => all.filter((j) => inRange(j, range) && fmtOk(j, fmt) && (!s || j.name.toLowerCase().includes(s) || `${j.link?.client || ""} ${j.link?.title || ""} ${j.link?.orderNumber || ""} ${j.note || ""}`.toLowerCase().includes(s))), [all, range[0], range[1], s, fmt]); // eslint-disable-line react-hooks/exhaustive-deps
  const lineCounts = useMemo(() => Object.fromEntries(["all", "UVIXPRINT", "UVONYX", "none"].map((k) => [k, found.filter((j) => markOk(j, mk) && lineOk(j, k)).length])), [found, mk]);
  const base = useMemo(() => found.filter((j) => lineOk(j, ln)), [found, ln]);
  const cur = useMemo(() => base.filter((j) => markOk(j, mk)), [base, mk]);
  const markCounts = useMemo(() => ({ all: base.length, nolink: base.filter((j) => markOk(j, "nolink")).length, q: base.filter((j) => markOk(j, "q")).length, b: base.filter((j) => markOk(j, "b")).length, o: base.filter((j) => markOk(j, "o")).length }), [base]);
  const job = sel ? all.find((j) => j.id === sel) || null : null;

  // O'zgargan ishni ro'yxatga qo'yish (Qayta RIP taklifi boshqa ishlarga ham ta'sir qilishi mumkin — keyin to'liq yangilanadi)
  const put = (...js) => { const m = new Map(js.map((j) => [j.id, j])); setJobs((l) => (l || []).map((x) => (m.has(x.id) ? { ...x, ...m.get(x.id) } : x))); load(); };
  async function mark(id, patch) {
    try { put(await markRipJob(id, patch)); } catch (e) { toast(e.message || "Saqlab bo'lmadi"); }
  }
  async function unlink(id) {
    try { put(await unlinkRipJob(id)); toast("Bog'lash bekor qilindi"); } catch (e) { toast(e.message || "Bekor qilib bo'lmadi"); }
  }
  async function link(body) {
    const ids = pickFor, list = await saveRipMany(ids, body), j = list[0];
    put(...list); setPickFor(null); if (ms) stopPick();
    toast(`${ids.length > 1 ? `${ids.length} ta fayl. ` : ""}` + (j.link ? `Saqlandi: ${j.link.client || ""}${j.link.orderNumber ? ` · #${j.link.orderNumber}` : ""}` : `Saqlandi${j.line ? `: ${lineLabel(j.line)}` : ""}`));
  }
  const free = (j) => j.link?.kind !== "order"; // boshqa buyurtmadagi fayl tasodifan ko'chib ketmasin
  function startPick(orderId = null) {
    setSel(null); setTab("Ishlar"); setLim(STEP);
    const prev = ms?.prev || (orderId ? { per, custom, mk, fmt, ln, q } : null);
    // Chala buyurtmaga qo'shish: birinchi belgilangan kundan 7 kun oldin — bugungacha, faqat bog'lanmaganlar
    if (orderId) { const f = new Date(chala[orderId].since); f.setDate(f.getDate() - 7); setPer("custom"); setCustom({ from: isoDay(f), to: today }); setMk("nolink"); setFmt("all"); setLn("all"); setQ(""); }
    setMs({ ids: new Set(), to: orderId, prev });
  }
  function stopPick() {
    const p = ms?.prev;
    if (p) { setPer(p.per); setCustom(p.custom); setMk(p.mk); setFmt(p.fmt); setLn(p.ln); setQ(p.q); }
    setMs(null);
  }
  const toggle = (list) => setMs((m) => { if (!m) return m; const ids = new Set(m.ids), all = list.every((j) => ids.has(j.id)); list.forEach((j) => (all ? ids.delete(j.id) : ids.add(j.id))); return { ...m, ids, undo: null }; });
  const canPick = (j) => free(j) && (!j.link || !j.line); // «Kunni / hammasini belgilash»ga tushadigani
  // Shift + bosish: oxirgi bosilgan fayldan shu faylgacha hammasi (oddiy holatda ham belgilashni o'zi boshlaydi)
  const anchor = useRef(null);
  function tap(j, e) {
    const a = anchor.current ?? sel;
    if (canEdit && e?.shiftKey) {
      const i = cur.findIndex((x) => x.id === a), k = cur.findIndex((x) => x.id === j.id);
      const range = (i < 0 ? [j] : cur.slice(Math.min(i, k), Math.max(i, k) + 1)).filter(free);
      setMs((m) => ({ ids: new Set([...(m?.ids || []), ...range.map((x) => x.id)]), to: m?.to || null, prev: m?.prev || null }));
      setSel(null); anchor.current = j.id;
      return;
    }
    anchor.current = j.id;
    if (canEdit && !ms && (e?.ctrlKey || e?.metaKey)) { // Ctrl (Mac'da ⌘): bittalab; ochiq turgan ish ham belgilanganlarga kiradi
      setMs({ ids: new Set([all.find((x) => x.id === sel), j].filter((x) => x && free(x)).map((x) => x.id)), to: null, prev: null }); setSel(null);
      return;
    }
    if (!ms) return setSel(j.id);
    if (free(j)) toggle([j]); else toast("Bu fayl boshqa buyurtmaga bog'langan");
  }
  // Belgilanganlarga yo'nalish — oynasiz; adashsa «Qaytarish»
  const [busy, setBusy] = useState(false);
  async function lineMany(line, groups = null) {
    if (busy) return;
    setBusy(true);
    try {
      if (groups) { for (const [l, ids] of groups) put(...(await saveRipMany(ids, { line: l }))); setMs((m) => m && { ...m, undo: null }); toast("Qaytarildi"); }
      else {
        const ids = [...ms.ids], was = new Map();
        for (const j of all) if (ms.ids.has(j.id)) was.set(j.line || null, [...(was.get(j.line || null) || []), j.id]);
        put(...(await saveRipMany(ids, { line })));
        setMs((m) => m && { ...m, ids: new Set(), undo: { n: ids.length, line, groups: [...was] } });
      }
    } catch (e) { toast(e.message || "Saqlab bo'lmadi"); load(); }
    setBusy(false);
  }
  async function addToChala() {
    const id = ms.to, n = ms.ids.size, c = chala[id];
    try { put(...(await saveRipMany([...ms.ids], { link: { kind: "order", orderId: id } }))); stopPick(); toast(`${n} ta fayl qo'shildi: ${c?.client || ""} · ${c?.orderNumber || ""}`); }
    catch (e) { toast(e.message || "Saqlab bo'lmadi"); }
  }
  async function fullDone(id) {
    try { await setRipChala(id, null); await load(); if (ms?.to === id) stopPick(); toast(`To'liq: ${chala[id]?.client || ""} · ${chala[id]?.orderNumber || ""}`); } catch (e) { toast(e.message || "Saqlab bo'lmadi"); }
  }
  // Excel: belgi/format tanlanmagan bo'lsa faqat qilingan ish (brak, namuna, Qayta RIP va BMP nusxa kirmaydi) — jami m² ekrandagidek
  const forExcel = (linked) => cur.filter((j) => (!linked || j.link) && (mk === "q" || mk === "b" || mk === "o" || fmt !== "all" || counted(j)));
  const rangeText = range[0] === "0000-00-00" ? "hammasi" : `${range[0]}_${range[1]}`;
  // Mijozlar va to'lovlari: pul to'liq ko'rinsin — faqat hamma buyurtmani ko'radigan xodimga
  // Ekrandagi qidiruv va belgi filtrlari bunga ta'sir qilmaydi: tanlangan davrning hammasi chiqadi, hech narsa jim tushib qolmasin
  const canClients = can("orders.view", "all");
  const inPeriod = all.filter((j) => inRange(j, range));
  async function exportExcel(kind) {
    const linked = kind !== "all";
    setXl("busy");
    try {
      if (kind === "clients") await exportClientReport(inPeriod.filter(counted), { orders, leads, profiles, admin, range, skipped: inPeriod.filter((j) => !counted(j)).length, file: `Mijozlar_va_tolovlar_${rangeText}.xlsx` });
      else await exportRipReport(forExcel(linked), { orders, leads, sums: can("orders.view"), file: `RIP_arxiv_${rangeText}${ln === "all" ? "" : `_${lineLabel(ln) || "belgisiz"}`}.xlsx` });
    } catch (e) { toast(e.message || "Excel chiqmadi"); }
    setXl("");
  }

  // ---- ko'rinish yordamchilari ----
  const card = { background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 12 };
  const btn = { height: 34, border: `1px solid ${THEME.border}`, background: THEME.card, color: THEME.text, borderRadius: 10, padding: "0 12px", fontSize: 13, fontWeight: 500, display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" };
  const pbtn = { ...btn, border: 0, background: THEME.primarySolid, color: "#fff", fontWeight: 600 };
  const img = (j) => (j?.thumb ? { backgroundImage: `url('${j.thumb}')` } : {});
  const tagS = (bg, fg, dashed) => ({ fontSize: 10.5, fontWeight: 700, borderRadius: 5, padding: "1px 6px", whiteSpace: "nowrap", background: bg, color: fg, border: dashed ? `1px dashed #A78BFA` : "none" });
  const tags = (j) => (
    <>
      {j.qayta === true ? <span style={tagS(Q_COLOR.bg, Q_COLOR.fg)}>Qayta RIP</span> : j.suggestQayta ? <span style={tagS(THEME.card, Q_COLOR.fg, true)}>Qayta RIP?</span> : null}
      {j.link?.kind === "order" && chala[j.link.orderId] && <span data-rip-chala style={tagS(THEME.amberBg, THEME.amberText)}>Chala</span>}
      {j.brak && <span style={tagS(THEME.roseBg, THEME.roseText)}>Brak</span>}
      {j.namuna && <span style={tagS(N_COLOR.bg, N_COLOR.fg)}>Namuna</span>}
    </>
  );

  // ---- yuqori qism ----
  const perLabel = per === "custom" ? periodLabel(per, custom) : periodLabel(per, custom).toLowerCase();
  const tList = all.filter((j) => dayOf(j) === today);
  const mList = all.filter((j) => dayOf(j).startsWith(today.slice(0, 7)));
  const curCounted = cur.filter(counted);
  const noLink = cur.filter((j) => markOk(j, "nolink")).length;
  const bs = brakStats(all, today.slice(0, 7));
  const qaytaInCur = cur.filter((j) => j.qayta === true).length;

  const Metric = ({ label, value, sub, badge, onClick, testid }) => {
    const Tag = onClick ? "button" : "div";
    return (
      <Tag type={onClick ? "button" : undefined} onClick={onClick} data-testid={testid} style={{ ...card, padding: 14, display: "flex", flexDirection: "column", gap: 8, textAlign: "left", cursor: onClick ? "pointer" : "default", font: "inherit", color: THEME.text }}>
        <span style={{ fontSize: 12.5, color: THEME.muted, fontWeight: 500 }}>{label}</span>
        <span style={{ fontSize: 22, fontWeight: 600, letterSpacing: -0.4, fontVariantNumeric: "tabular-nums" }}>{value}</span>
        {badge || (sub && <span style={{ fontSize: 12, color: THEME.dim }}>{sub}</span>)}
      </Tag>
    );
  };
  const m2v = (v) => <>{nf(v)} <small style={{ fontSize: 13, color: THEME.muted, fontWeight: 500 }}>m²</small></>;

  // ---- Ishlar ----
  function Ishlar() {
    if (!cur.length) return <Empty text={all.length ? "Bu davrda chop etilgan ish yo'q" : "Hali hech narsa yuklanmagan — «Excel yuklash»ni bosing"} />;
    const shown = cur.slice(0, lim);
    const days = byDay(cur);
    const groups = [];
    for (const j of shown) { const d = dayOf(j); if (!groups.length || groups[groups.length - 1][0] !== d) groups.push([d, []]); groups[groups.length - 1][1].push(j); }
    if (phone) return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {groups.map(([d, list]) => (
          <div key={d} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: THEME.muted, marginTop: 4, display: "flex", alignItems: "center", gap: 4 }}>{dayLabel(d, today)} · {days.get(d).n} ta · {nf(days.get(d).m2)} m²{dayPick(d)}</div>
            {list.map((j) => (
              <button key={j.id} type="button" data-testid="rip-row" aria-pressed={ms ? ms.ids.has(j.id) : undefined} onMouseDown={(e) => e.shiftKey && e.preventDefault()} onClick={(e) => tap(j, e)} style={{ ...card, ...pickS(j), display: "grid", gridTemplateColumns: `${ms ? "26px " : ""}${DROW[dens]}px 1fr auto`, gap: 9, alignItems: "center", padding: 6, textAlign: "left", cursor: "pointer", font: "inherit", color: THEME.text, width: "100%" }}>
                {ms && box(j)}
                <div style={{ width: DROW[dens], height: DROW[dens], borderRadius: 8, background: `${THEME.chip} center/cover no-repeat`, ...img(j) }} />
                <div style={{ minWidth: 0 }}>
                  <b style={{ fontSize: 12.5, display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{j.name}</b>
                  <span style={{ fontSize: 11.5, color: THEME.muted }}>{j.w ? `${j.w}×${j.h} mm · ` : ""}{hmOf(j)}</span>
                  <div style={{ display: "flex", gap: 4, marginTop: 2, flexWrap: "wrap" }}>{tags(j)}{lineTag(j)}{linkLine(j)}</div>{noteLine(j)}
                </div>
                <em style={{ fontStyle: "normal", fontSize: 12, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{nf(j.m2)} m²</em>
              </button>
            ))}
          </div>
        ))}
        {cur.length > lim && <button type="button" style={{ ...btn, alignSelf: "center" }} onClick={() => setLim((n) => n + STEP)}>Yana ko'rsatish ({cur.length - lim} ta)</button>}
      </div>
    );
    return (
      <div>
        {groups.map(([d, list]) => (
          <div key={d}>
            <div style={{ fontSize: 13, fontWeight: 600, margin: "2px 0 8px", display: "flex", gap: 8, color: THEME.text }}>{dayLabel(d, today)} <span style={{ color: THEME.muted, fontWeight: 500 }}>{days.get(d).n} ta ish · {nf(days.get(d).m2)} m²</span>{dayPick(d)}</div>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill,minmax(${DCARD[dens]}px,1fr))`, gap: dens <= 1 ? 8 : 10, marginBottom: 14 }}>
              {list.map((j) => (
                <button key={j.id} type="button" data-testid="rip-card" aria-pressed={ms ? ms.ids.has(j.id) : undefined} onMouseDown={(e) => e.shiftKey && e.preventDefault()} onClick={(e) => tap(j, e)} style={{ ...card, borderColor: sel === j.id ? THEME.violet : THEME.border, ...pickS(j), overflow: "hidden", padding: 0, textAlign: "left", cursor: "pointer", position: "relative", font: "inherit", color: THEME.text }}>
                  <div style={{ aspectRatio: "4/3", background: `${THEME.chip} center/contain no-repeat`, ...img(j) }} />
                  <div style={{ position: "absolute", left: 6, top: 6, right: 6, display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>{ms && box(j)}{tags(j)}</div>
                  <div style={{ padding: dens <= 1 ? "5px 7px 6px" : "7px 9px 9px", fontSize: 12, lineHeight: 1.35 }}>
                    <b style={{ display: "block", fontSize: dens <= 1 ? 11.5 : 12.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{j.name}</b>
                    {dens >= 2 && <><span style={{ color: THEME.muted }}>{j.w ? `${j.w} × ${j.h} mm · ${nf(j.m2)} m²` : "o'lcham yo'q"}</span><br />
                    <span style={{ color: THEME.muted }}>{hmOf(j)}</span>
                    {j.line && <span style={{ display: "block", marginTop: 3 }}>{lineTag(j)}</span>}
                    <span style={{ display: "block", marginTop: 3 }}>{linkLine(j)}</span>{noteLine(j)}</>}
                  </div>
                </button>
              ))}
            </div>
          </div>
        ))}
        {cur.length > lim && <button type="button" style={{ ...btn, display: "flex", margin: "4px auto 10px" }} onClick={() => setLim((n) => n + STEP)}>Yana ko'rsatish ({cur.length - lim} ta)</button>}
      </div>
    );
  }
  const pickS = (j) => (!ms ? {} : ms.ids.has(j.id) ? { borderColor: THEME.violet, boxShadow: `0 0 0 1px ${THEME.violet}` } : free(j) ? {} : { opacity: 0.55 });
  const box = (j) => { const on = ms.ids.has(j.id); return <span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: 7, flexShrink: 0, boxSizing: "border-box", display: "grid", placeItems: "center", visibility: free(j) ? "visible" : "hidden", background: on ? THEME.primarySolid : THEME.card, border: `2px solid ${on ? THEME.primarySolid : THEME.dim}`, color: "#fff" }}>{on && <Check size={15} strokeWidth={3} />}</span>; };
  function dayPick(d) {
    const l = ms ? cur.filter((j) => dayOf(j) === d && canPick(j)) : [];
    return l.length ? <button type="button" data-day-pick={d} onClick={() => { toggle(l); }} style={{ marginLeft: "auto", border: 0, background: "none", color: THEME.violet, font: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", padding: "4px 2px", minHeight: 30 }}>{l.every((j) => ms.ids.has(j.id)) ? "Belgini olish" : "Kunni belgilash"}</button> : null;
  }
  function lineTag(j) {
    if (!j.line) return null;
    const c = lineColor(j.line, THEME.isDark);
    return <span data-rip-line={j.line} style={{ ...tagS(`${c}22`, c), fontSize: 11, display: "inline-block" }}>{lineLabel(j.line)}</span>;
  }
  const noteLine = (j) => (j.note ? <span title={j.note} style={{ display: "block", marginTop: 2, fontSize: 11.5, color: THEME.mutedDark, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{j.note}</span> : null);
  function linkLine(j) {
    if (j.link) return <span style={{ fontSize: 11.5, fontWeight: 600, color: THEME.greenText, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", display: "inline-block", maxWidth: "100%" }}>✓ {j.link.client}{j.link.orderNumber ? ` · ${j.link.orderNumber}` : j.link.kind === "chat" ? " · Telegram" : ""}</span>;
    if (j.qayta === true || j.namuna) return null;
    return <span style={{ fontSize: 11.5, fontWeight: 600, color: THEME.amberText }}>bog'lanmagan</span>;
  }

  // ---- Kalendar ----
  function Kalendar() {
    const by = byDay(all.filter((j) => markOk(j, mk) && lineOk(j, ln) && fmtOk(j, fmt) && (!s || j.name.toLowerCase().includes(s))));
    const f = new Date(cal.y, cal.m, 1), lead = (f.getDay() + 6) % 7, nd = new Date(cal.y, cal.m + 1, 0).getDate();
    let n = 0, a = 0;
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push(<div key={`o${i}`} />);
    for (let d = 1; d <= nd; d++) {
      const k = isoDay(new Date(cal.y, cal.m, d)), e = by.get(k);
      if (e) { n += e.n; a += e.m2; }
      cells.push(
        <button key={k} type="button" disabled={!e} data-day={e ? k : undefined} aria-label={`${d}-${MON[cal.m]}${e ? `, ${e.n} ta ish` : ""}`}
          onClick={() => { setPer("custom"); setCustom({ from: k, to: k }); setTab("Ishlar"); setSel(null); }}
          style={{ aspectRatio: "1/1", borderRadius: 10, border: `1px solid ${e ? "transparent" : THEME.border}`, background: THEME.card, position: "relative", overflow: "hidden", padding: 0, cursor: e ? "pointer" : "default", font: "inherit" }}>
          {e && <div style={{ position: "absolute", inset: 0, display: "grid", gridTemplateColumns: "1fr 1fr", gridTemplateRows: "1fr 1fr", gap: 1 }}>{e.list.slice(0, 4).map((j) => <i key={j.id} style={{ background: `${THEME.chip} center/cover no-repeat`, ...img(j) }} />)}</div>}
          {e && <div style={{ position: "absolute", inset: "auto 0 0", height: "45%", background: "linear-gradient(transparent,rgba(0,0,0,.55))" }} />}
          <span style={{ position: "absolute", left: 7, top: 4, fontWeight: 700, fontSize: 13, color: e ? "#fff" : THEME.muted, textShadow: e ? "0 1px 3px rgba(0,0,0,.7)" : "none" }}>{d}</span>
          {e && !phone && dens >= 2 && <span style={{ position: "absolute", left: 6, right: 6, bottom: 4, fontSize: 11, fontWeight: 600, display: "flex", justifyContent: "space-between", color: "#fff", textShadow: "0 1px 3px rgba(0,0,0,.7)" }}><span>{nf(e.m2)} m²</span><span>{e.n}</span></span>}
        </button>,
      );
    }
    const move = (k) => setCal(({ y, m }) => { const t = new Date(y, m + k, 1); return { y: t.getFullYear(), m: t.getMonth() }; });
    return (
      <div style={{ maxWidth: phone ? "none" : DCAL[dens], margin: "0 auto", transition: "max-width .2s" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
          <button type="button" style={btn} onClick={() => move(-1)} aria-label="Oldingi oy"><ChevronLeft size={15} /></button>
          <h3 style={{ margin: 0, fontSize: 18, minWidth: 150, color: THEME.text }}>{MON[cal.m][0].toUpperCase() + MON[cal.m].slice(1)} {cal.y}</h3>
          <button type="button" style={btn} onClick={() => move(1)} aria-label="Keyingi oy"><ChevronRight size={15} /></button>
          <span style={{ color: THEME.muted, fontSize: 13 }}>{n} ta ish · {nf(a)} m²</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7,minmax(0,1fr))", gap: phone ? 4 : dens <= 1 ? 4 : 6 }}>
          {["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"].map((w) => <div key={w} style={{ fontSize: 11.5, color: THEME.muted, textAlign: "center", fontWeight: 600 }}>{w}</div>)}
          {cells}
        </div>
        <p style={{ color: THEME.muted, fontSize: 12.5 }}>Kunni bossangiz — o'sha kunning ishlari ochiladi.</p>
      </div>
    );
  }

  // ---- Kunlar ----
  function Kunlar() {
    if (!cur.length) return <Empty text="Bu davrda ish yo'q" />;
    const by = byDay(cur), ks = [...by.keys()].sort(), mx = Math.max(...ks.map((k) => by.get(k).m2), 0.01);
    const open = (k) => { setPer("custom"); setCustom({ from: k, to: k }); setTab("Ishlar"); };
    const th = { textAlign: "left", fontWeight: 600, color: THEME.muted, fontSize: 12, padding: "8px 12px", borderBottom: `1px solid ${THEME.border}`, background: THEME.surface };
    const td = { padding: "7px 12px", borderBottom: `1px solid ${THEME.border}`, color: THEME.text };
    return (
      <div>
        <div style={{ ...card, overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "center", gap: 3, height: 170, padding: "14px 14px 0" }}>
            {ks.map((k) => <button key={k} type="button" onClick={() => open(k)} title={`${ddmm(k)}: ${by.get(k).n} ta ish · ${nf(by.get(k).m2)} m²`} aria-label={k} style={{ flex: 1, maxWidth: 46, height: `${Math.max(1, (by.get(k).m2 / mx) * 100)}%`, background: THEME.violet, opacity: 0.8, border: 0, borderRadius: "3px 3px 0 0", minHeight: 2, padding: 0, cursor: "pointer" }} />)}
          </div>
          <div style={{ display: "flex", justifyContent: "center", gap: 3, padding: "4px 14px 10px", fontSize: 9.5, color: THEME.muted }}>{ks.map((k) => <span key={k} style={{ flex: 1, maxWidth: 46, textAlign: "center", overflow: "hidden" }}>{ddmm(k)}</span>)}</div>
        </div>
        <div style={{ ...card, overflowX: "auto", marginTop: 12 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, fontVariantNumeric: "tabular-nums" }}>
            <thead><tr><th style={th}>Sana</th><th style={{ ...th, textAlign: "right" }}>Ishlar</th><th style={{ ...th, textAlign: "right" }}>Maydon, m²</th></tr></thead>
            <tbody>
              {ks.slice().reverse().map((k) => <tr key={k} onClick={() => open(k)} style={{ cursor: "pointer" }}><td style={td}>{dayLabel(k, today)}</td><td style={{ ...td, textAlign: "right" }}>{by.get(k).n}</td><td style={{ ...td, textAlign: "right" }}>{nf(by.get(k).m2)}</td></tr>)}
              <tr style={{ fontWeight: 700, background: THEME.surface }}><td style={td}>Jami</td><td style={{ ...td, textAlign: "right" }}>{cur.length}</td><td style={{ ...td, textAlign: "right" }}>{nf(sumM2(curCounted))}</td></tr>
            </tbody>
          </table>
        </div>
        <p style={{ color: THEME.muted, fontSize: 12.5 }}>M² — faqat qilingan ish: brak va namuna alohida hisoblanadi{qaytaInCur > 0 ? `, Qayta RIP (${qaytaInCur} ta) umuman qo'shilmaydi` : ""}.</p>
      </div>
    );
  }

  // ---- Mijozlar ----
  function Mijozlar() {
    const rows = byClient(cur);
    const th = { textAlign: "left", fontWeight: 600, color: THEME.muted, fontSize: 12, padding: "8px 12px", borderBottom: `1px solid ${THEME.border}`, background: THEME.surface };
    const td = { padding: "7px 12px", borderBottom: `1px solid ${THEME.border}`, color: THEME.text };
    const r = { textAlign: "right" };
    return (
      <div>
        <div style={{ ...card, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, fontVariantNumeric: "tabular-nums" }}>
            <thead><tr><th style={th}>Mijoz</th><th style={{ ...th, ...r }}>Ishlar</th><th style={{ ...th, ...r }}>Maydon, m²</th><th style={{ ...th, ...r }}>Brak, m²</th><th style={{ ...th, ...r }}>Namuna, m²</th></tr></thead>
            <tbody>
              {rows.map(([k, v]) => <tr key={k || "_"}><td style={{ ...td, color: k ? THEME.text : THEME.amberText }}>{k || "(bog'lanmagan)"}</td><td style={{ ...td, ...r }}>{v.n}</td><td style={{ ...td, ...r }}>{nf(v.m2)}</td><td style={{ ...td, ...r }}>{v.brak ? nf(v.brak) : "—"}</td><td style={{ ...td, ...r }}>{v.namuna ? nf(v.namuna) : "—"}</td></tr>)}
              <tr style={{ fontWeight: 700, background: THEME.surface }}><td style={td}>Jami</td><td style={{ ...td, ...r }}>{curCounted.length}</td><td style={{ ...td, ...r }}>{nf(sumM2(curCounted))}</td><td style={{ ...td, ...r }}>{nf(sumM2(cur.filter((j) => printed(j) && j.brak)))}</td><td style={{ ...td, ...r }}>{nf(sumM2(cur.filter((j) => printed(j) && j.namuna && !j.brak)))}</td></tr>
            </tbody>
          </table>
        </div>
        <p style={{ color: THEME.muted, fontSize: 12.5 }}>Ish buyurtmaga yoki Telegram chatga bog'langach, shu yerda mijoz bo'yicha chiqadi. Maydon — qilingan ish; brak va namuna alohida ustunda, Qayta RIP qo'shilmaydi.</p>
      </div>
    );
  }

  // ---- Tafsilot (drawer) ----
  function Detail({ j }) {
    if (!j) return <div style={{ ...card, borderStyle: "dashed", padding: "24px 10px", textAlign: "center", color: THEME.muted }}>Ishni bosing — tafsiloti shu yerda chiqadi</div>;
    const kv = [["O'lcham", j.w ? `${j.w} × ${j.h} mm` : "—"], ["Maydon", `${nf(j.m2, 4)} m²`], ["DPI", j.dpi || "—"], ["Sana", `${ddmm(dayOf(j))}.${dayOf(j).slice(0, 4)} ${hmOf(j)}`]];
    if (j.line) kv.push(["Yo'nalish", lineTag(j)]);
    if (j.note) kv.push(["Izoh", j.note]);
    const tgl = (on, tone) => ({ flex: 1, height: 32, borderRadius: 8, fontSize: 12.5, fontWeight: 600, cursor: canEdit ? "pointer" : "default", border: `1px solid ${on ? tone[1] : THEME.border}`, background: on ? tone[0] : THEME.card, color: on ? tone[1] : THEME.muted });
    return (
      <div data-testid="rip-detail" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ aspectRatio: "4/3", borderRadius: 8, background: `${THEME.chip} center/contain no-repeat`, ...img(j) }} />
        <h4 style={{ margin: 0, fontSize: 14, wordBreak: "break-word", color: THEME.text }}>{j.name}</h4>
        <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "4px 10px", fontSize: 12.5, fontVariantNumeric: "tabular-nums", margin: 0 }}>
          {kv.map(([k, v]) => [<dt key={`${k}t`} style={{ color: THEME.muted }}>{k}</dt>, <dd key={`${k}d`} style={{ margin: 0, color: THEME.text, fontWeight: k === "O'lcham" ? 700 : 400, wordBreak: "break-word" }}>{v}</dd>])}
        </dl>
        {j.link ? (
          <div data-testid="rip-linked" style={{ background: THEME.greenBg, borderRadius: 10, padding: "9px 10px", fontSize: 12.5, color: THEME.greenText, display: "flex", flexDirection: "column", gap: 6 }}>
            <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "3px 10px", margin: 0 }}>
              {[["Mijoz", j.link.client], ["Ish", j.link.title], ["Buyurtma", j.link.orderNumber || "Telegram chat"]].filter(([, v]) => v).map(([k, v]) => [<dt key={`${k}t`} style={{ opacity: 0.8 }}>{k}</dt>, <dd key={`${k}d`} style={{ margin: 0, fontWeight: 700, overflowWrap: "anywhere" }}>{v}</dd>])}
            </dl>
            {canEdit && <button type="button" data-testid="rip-unlink" onClick={() => unlink(j.id)} style={{ alignSelf: "flex-start", height: 28, border: `1px solid ${THEME.border}`, background: THEME.card, borderRadius: 8, padding: "0 10px", fontSize: 12, fontWeight: 600, color: THEME.greenText, cursor: "pointer" }}>Bekor qilish</button>}
          </div>
        ) : canEdit ? null : <div style={{ fontSize: 12.5, color: THEME.amberText }}>Bog'lanmagan</div>}
        {canEdit && <button type="button" data-testid="rip-link" style={{ ...(j.link || j.line ? btn : pbtn), justifyContent: "center", height: 36 }} onClick={() => setPickFor([j.id])}><Link2 size={15} /> {j.link || j.line ? "O'zgartirish" : "Bog'lash"}</button>}
        {j.suggestQayta && canEdit && (
          <div data-testid="rip-suggest" style={{ background: "#F7F3FE", border: `1px solid ${Q_COLOR.line}`, borderRadius: 10, padding: "9px 10px", fontSize: 12.5, color: "#4C1D95", display: "flex", flexDirection: "column", gap: 6 }}>
            <span>Shu nom va o'lcham {ddmm(j.firstOf.at.slice(0, 10))} {j.firstOf.at.slice(11, 16)} da ham bor. Qayta RIP deb belgilaymi?</span>
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" data-testid="rip-suggest-yes" onClick={() => mark(j.id, { qayta: true })} style={{ height: 28, borderRadius: 8, padding: "0 12px", fontSize: 12, fontWeight: 600, border: 0, background: Q_COLOR.fg, color: "#fff", cursor: "pointer" }}>Ha</button>
              <button type="button" data-testid="rip-suggest-no" onClick={() => mark(j.id, { qayta: false })} style={{ height: 28, borderRadius: 8, padding: "0 12px", fontSize: 12, fontWeight: 600, border: `1px solid ${THEME.border2}`, background: "#fff", color: "#18181B", cursor: "pointer" }}>Yo'q</button>
            </div>
          </div>
        )}
        <span style={{ fontSize: 12, color: THEME.muted, fontWeight: 600 }}>Belgilar</span>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" data-testid="rip-toggle-q" disabled={!canEdit} aria-pressed={j.qayta === true} onClick={() => mark(j.id, { qayta: j.qayta === true ? false : true })} style={tgl(j.qayta === true, [Q_COLOR.bg, Q_COLOR.fg])}>Qayta RIP</button>
          <button type="button" data-testid="rip-toggle-b" disabled={!canEdit} aria-pressed={!!j.brak} onClick={() => mark(j.id, { brak: !j.brak })} style={tgl(!!j.brak, [THEME.roseBg, THEME.roseText])}>Brak</button>
        </div>
        <button type="button" data-testid="rip-toggle-o" disabled={!canEdit} aria-pressed={!!j.namuna} onClick={() => mark(j.id, { namuna: !j.namuna })} style={{ ...tgl(!!j.namuna, [N_COLOR.bg, N_COLOR.fg]), flex: "none" }}>Namuna (obrazets)</button>
      </div>
    );
  }

  const pane = tab === "Ishlar" ? Ishlar() : tab === "Kalendar" ? Kalendar() : tab === "Kunlar" ? Kunlar() : Mijozlar();
  const allPick = ms ? cur.filter(canPick) : [];
  const showSide = !phone && !ms && !(tab === "Kalendar" && !job);

  return (
    <div data-testid="rip-view" style={{ display: "flex", flexDirection: "column", gap: 14, paddingBottom: ms ? 90 : 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        {!phone && <h2 style={{ margin: 0, fontSize: 22, letterSpacing: -0.3, color: THEME.text }}>RIP Arxiv</h2>}
        <span style={{ flex: 1 }} />
        {canEdit && <button type="button" style={ms ? { ...btn, borderColor: THEME.violet, color: THEME.violet } : btn} data-testid="rip-select" aria-pressed={!!ms} onClick={() => (ms ? stopPick() : startPick())}><Check size={15} /> {ms ? "Bekor qilish" : "Belgilash"}</button>}
        <div style={{ position: "relative" }}>
          <button type="button" style={btn} data-testid="rip-excel" aria-expanded={xl === "open"} onClick={() => setXl(xl ? "" : "open")} disabled={!cur.length || xl === "busy"}><Download size={15} /> {xl === "busy" ? "Tayyorlanmoqda…" : "Excel"}</button>
          {xl === "open" && <>
            <div aria-hidden="true" onClick={() => setXl("")} style={{ position: "fixed", inset: 0, zIndex: 55 }} />
            <div data-testid="rip-excel-menu" style={{ position: "absolute", [phone ? "left" : "right"]: 0, top: 40, zIndex: 60, width: 250, background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 12, boxShadow: THEME.shadowLg, padding: 6 }}>
              {[["linked", "Faqat bog'langanlar", forExcel(true).length], ["all", "Ko'rinib turgan hammasi", forExcel(false).length], ...(canClients ? [["clients", "Mijozlar va to'lovlari", inPeriod.filter(counted).length]] : [])].map(([k, t, n]) => (
                <button key={k} type="button" data-excel={k} disabled={!n && k !== "clients"} onClick={() => exportExcel(k)} style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", width: "100%", minHeight: phone ? 44 : 38, padding: "0 10px", border: 0, borderRadius: 8, background: "transparent", color: n || k === "clients" ? THEME.text : THEME.dim, font: "inherit", fontSize: 13.5, fontWeight: 600, textAlign: "left", cursor: n || k === "clients" ? "pointer" : "default" }}>{t}<span style={{ color: THEME.muted, fontWeight: 500 }}>{n}</span></button>
              ))}
            </div>
          </>}
        </div>
        {canEdit && <button type="button" style={pbtn} data-testid="rip-import-open" onClick={() => setImporting(true)}><Upload size={15} /> Excel yuklash</button>}
      </div>
      <div style={{ fontSize: 12, color: THEME.dim, marginTop: -6 }} data-testid="rip-last-import">
        {last ? `Oxirgi yuklash: ${ago(last.at)} · ${last.added} ta yangi fayl${last.skipped ? `, ${last.skipped} tasi o'tkazildi` : ""}${last.by ? ` · ${last.by}` : ""}` : "Hali Excel yuklanmagan"}
      </div>
      {err && <div role="alert" style={{ color: THEME.roseText, background: THEME.roseBg, borderRadius: 10, padding: "8px 10px", fontSize: 13 }}>{err}</div>}

      <ChalaList chala={chala} active={ms?.to} canEdit={canEdit} phone={phone} onAdd={startPick} onFull={fullDone} />

      <RipFilterBar phone={phone} q={q} onQ={(v) => { setQ(v); setLim(STEP); }} per={per} onPer={(k) => { setPer(k); setLim(STEP); }} custom={custom} onCustom={setCustom}
        mk={mk} onMk={(k) => { setMk(k); setLim(STEP); }} fmt={fmt} onFmt={(k) => { setFmt(k); setLim(STEP); }} ln={ln} onLn={(k) => { setLn(k); setLim(STEP); }} lineCounts={lineCounts} counts={markCounts} resultN={cur.length} resultM2={sumM2(curCounted)} />

      <div style={{ display: "grid", gridTemplateColumns: phone ? "repeat(2,minmax(0,1fr))" : "repeat(4,minmax(0,1fr))", gap: 12 }}>
        <Metric testid="rip-met-period" label={`Chop etildi · ${perLabel}`} value={m2v(sumM2(curCounted))} badge={<span style={{ fontSize: 11.5, fontWeight: 600, borderRadius: 6, padding: "2px 8px", width: "max-content", background: THEME.greenBg, color: THEME.greenText }}>{curCounted.length} ta ish</span>} />
        <Metric label={`Bugun · ${ddmm(today)}`} value={m2v(sumM2(tList.filter(counted)))} sub={`${tList.filter(counted).length} ta ish${tList[0] ? ` · oxirgisi ${hmOf(tList[0])}` : ""}`} onClick={() => { setPer("today"); setTab("Ishlar"); }} />
        <Metric label={`Shu oy · ${MON[Number(today.slice(5, 7)) - 1]}`} value={m2v(sumM2(mList.filter(counted)))} sub={`${mList.filter(counted).length} ta ish`} onClick={() => { setPer("month"); setTab("Ishlar"); }} />
        <Metric testid="rip-met-nolink" label="Bog'lanmagan" value={noLink} onClick={() => { setMk("nolink"); setTab("Ishlar"); }} badge={<span style={{ fontSize: 11.5, fontWeight: 600, borderRadius: 6, padding: "2px 8px", width: "max-content", background: THEME.amberBg, color: THEME.amberText }}>bog'lash kerak</span>} />
      </div>

      <div data-testid="rip-brak" style={{ display: "grid", gridTemplateColumns: phone ? "repeat(2,minmax(0,1fr))" : "1.4fr 1fr 1fr 1fr", gap: 10 }}>
        <div style={{ ...card, padding: "10px 14px" }}><span style={{ fontSize: 12.5, color: THEME.muted }}>{MON[Number(today.slice(5, 7)) - 1][0].toUpperCase() + MON[Number(today.slice(5, 7)) - 1].slice(1)} · qilingan ish</span><b style={{ display: "block", fontSize: 20, letterSpacing: -0.3, fontVariantNumeric: "tabular-nums", color: THEME.text }}>{nf(bs.work)} m²</b><span style={{ fontSize: 12, color: THEME.dim }}>{bs.workCount} ta · brak, namuna va Qayta RIP kirmaydi</span></div>
        <button type="button" onClick={() => { setMk("b"); setPer("month"); setTab("Ishlar"); }} style={{ ...card, padding: "10px 14px", textAlign: "left", cursor: "pointer", font: "inherit" }}><span style={{ fontSize: 12.5, color: THEME.roseText, fontWeight: 600 }}>Brak</span><b style={{ display: "block", fontSize: 18, fontVariantNumeric: "tabular-nums", color: THEME.text }}>{nf(bs.brak)} m²</b><span style={{ fontSize: 12, color: THEME.dim }}>{bs.brakCount} ta · {nf(bs.pct, 1)}%</span></button>
        <button type="button" onClick={() => { setMk("o"); setPer("month"); setTab("Ishlar"); }} style={{ ...card, padding: "10px 14px", textAlign: "left", cursor: "pointer", font: "inherit" }}><span style={{ fontSize: 12.5, color: N_COLOR.fg, fontWeight: 600 }}>Namuna (obrazets)</span><b style={{ display: "block", fontSize: 18, fontVariantNumeric: "tabular-nums", color: THEME.text }}>{nf(bs.namuna)} m²</b><span style={{ fontSize: 12, color: THEME.dim }}>{bs.namunaCount} ta</span></button>
        <button type="button" onClick={() => { setMk("q"); setPer("month"); setTab("Ishlar"); }} style={{ ...card, padding: "10px 14px", textAlign: "left", cursor: "pointer", font: "inherit" }}><span style={{ fontSize: 12.5, color: Q_COLOR.fg, fontWeight: 600 }}>Qayta RIP</span><b style={{ display: "block", fontSize: 18, fontVariantNumeric: "tabular-nums", color: THEME.text }}>{bs.qaytaCount} ta</b><span style={{ fontSize: 12, color: THEME.dim }}>m² hisobga olinmaydi</span></button>
      </div>

      <div role="tablist" style={{ display: "flex", gap: 2, borderBottom: `1px solid ${THEME.border}`, overflowX: "auto" }}>
        {TABS.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} data-tab={t} onClick={() => { setTab(t); if (t === "Kalendar") setSel(null); }}
          style={{ padding: "8px 12px", fontWeight: tab === t ? 600 : 500, color: tab === t ? THEME.text : THEME.muted, border: 0, background: "none", borderBottom: `2px solid ${tab === t ? THEME.violet : "transparent"}`, marginBottom: -1, cursor: "pointer", whiteSpace: "nowrap", font: "inherit" }}>{t}</button>)}
        {zoomable && <div style={{ marginLeft: "auto", alignSelf: "center", paddingBottom: 4 }}><RipZoom value={dens} onChange={setDens} /></div>}
      </div>

      {jobs === null ? <div style={{ color: THEME.muted, padding: 20 }}>Yuklanmoqda…</div> : (
        <div style={{ display: "grid", gridTemplateColumns: showSide ? "minmax(0,1fr) 280px" : "minmax(0,1fr)", gap: 14, alignItems: "start" }}>
          <div ref={paneRef}>{pane}</div>
          {showSide && <div style={{ ...card, padding: 12, position: "sticky", top: 10 }}><Detail j={job} /></div>}
        </div>
      )}

      {phone && job && (
        <div role="presentation" onClick={() => setSel(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)", zIndex: 310, display: "flex", alignItems: "flex-end" }}>
          <div role="dialog" aria-modal="true" aria-label={job.name} onClick={(e) => e.stopPropagation()} style={{ background: THEME.card, borderRadius: "18px 18px 0 0", padding: "12px 14px 18px", width: "100%", maxHeight: "88vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "flex-end" }}><button type="button" aria-label="Yopish" onClick={() => setSel(null)} style={{ border: 0, background: THEME.chip, borderRadius: 999, padding: 6, display: "flex", cursor: "pointer", color: THEME.muted }}><X size={15} /></button></div>
            <Detail j={job} />
          </div>
        </div>
      )}
      {ms && !pickFor && createPortal(
        <div data-testid="rip-bar" style={{ position: "fixed", zIndex: 290, left: phone ? 0 : "50%", right: phone ? 0 : "auto", bottom: phone ? 0 : 18, transform: phone ? "none" : "translateX(-50%)", width: phone ? "auto" : "min(720px, calc(100vw - 40px))", boxSizing: "border-box", background: THEME.card, color: THEME.text, fontFamily: THEME.font, border: `1px solid ${THEME.border2}`, borderRadius: phone ? "16px 16px 0 0" : 14, boxShadow: THEME.shadowLg, padding: phone ? "12px 14px calc(14px + env(safe-area-inset-bottom, 0px))" : "11px 14px", display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <span style={{ flex: phone ? "1 1 100%" : "1 1 150px", minWidth: 0, fontSize: 13.5 }}><b style={{ display: "block" }}>{ms.ids.size ? `${ms.ids.size} ta fayl · ${nf(sumM2(all.filter((j) => ms.ids.has(j.id))))} m²` : ms.undo ? <span data-testid="rip-undo-text">{ms.undo.n} ta fayl {lineLabel(ms.undo.line)} bo'ldi <button type="button" data-testid="rip-undo" disabled={busy} onClick={() => lineMany(null, ms.undo.groups)} style={{ border: 0, background: "none", color: THEME.violet, font: "inherit", cursor: "pointer", padding: "4px 6px" }}>Qaytarish</button></span> : "Fayllarni belgilang"}</b><span style={{ fontSize: 12.5, color: THEME.muted }}>{ms.to ? `${chala[ms.to]?.client || ""} · ${chala[ms.to]?.orderNumber || ""} ga qo'shiladi` : (phone ? "Boshqa kundagisini ham mumkin" : "Ctrl — bittalab, Shift — oraliqni belgilaydi")}</span></span>
          {!ms.to && allPick.length > 0 && <button type="button" data-testid="rip-all" onClick={() => toggle(allPick)} style={{ ...btn, height: 40 }}>{allPick.every((j) => ms.ids.has(j.id)) ? "Belgini olish" : `Hammasi (${allPick.length})`}</button>}
          {!ms.to && ["UVIXPRINT", "UVONYX"].map((l) => { const c = lineColor(l, THEME.isDark); return <button key={l} type="button" data-bar-line={l} title={`Belgilanganlar — ${lineLabel(l)}`} disabled={!ms.ids.size || busy} onClick={() => lineMany(l)} style={{ ...btn, height: 40, ...(phone ? { flex: 1, justifyContent: "center" } : {}), borderColor: c, color: c, background: `${c}1A`, fontWeight: 700, opacity: ms.ids.size && !busy ? 1 : 0.5 }}>{lineLabel(l)}</button>; })}
          <button type="button" onClick={stopPick} style={{ ...btn, height: 40 }}>{ms.undo ? "Tayyor" : "Bekor"}</button>
          <button type="button" data-testid="rip-bar-go" disabled={!ms.ids.size} onClick={() => (ms.to ? addToChala() : setPickFor([...ms.ids]))} style={{ ...pbtn, height: 40, opacity: ms.ids.size ? 1 : 0.5, ...(phone ? { flexGrow: 1, justifyContent: "center" } : {}) }}>{ms.to ? "Qo'shish" : "Bog'lash"}</button>
        </div>, document.body)}
      {pickFor && <RipLinkPicker jobs={all.filter((j) => pickFor.includes(j.id))} chala={chala} orders={orders} leads={leads} onPick={link} onClose={() => setPickFor(null)} />}
      {importing && <RipImportModal onClose={() => setImporting(false)} onDone={(r) => { load(); toast(`Yuklandi: ${r.added} ta yangi fayl`); }} />}
    </div>
  );
}

function Empty({ text }) {
  return <div style={{ background: THEME.card, border: `1px dashed ${THEME.border}`, borderRadius: 12, padding: "40px 16px", textAlign: "center", color: THEME.muted }}>{text}</div>;
}
