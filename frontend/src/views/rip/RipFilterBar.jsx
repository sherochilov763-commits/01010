// RipFilterBar.jsx — RIP Arxiv filtrlari bitta joyda (tasdiqlangan eskiz, 2026-12-20).
// Kompyuterda bitta qator: qidiruv · davr (ochiladigan ro'yxat, ichida «Oraliq») · belgi (sonlari bilan) · format · o'ngda natija.
// Tanlangan belgi/format ostida kichik yorliq bo'lib turadi (× — olib tashlash, «Tozalash»).
// Telefonda: qidiruv, «davr» va «Filtr» tugmalari; «Filtr» pastdan bitta oyna ochadi.
import { useEffect, useState } from "react";
import { CalendarDays, ChevronDown, Search, SlidersHorizontal, X } from "lucide-react";
import { THEME } from "../../theme.js";
import { FORMATS, MARKS, PERIODS, RIP_LINES, ddmm, nf } from "./ripLib.js";

const MARK_TONE = { nolink: ["amberBg", "amberText"], q: ["#F1EBFC", "#6D28D9"], b: ["roseBg", "roseText"], o: ["#E6F4F1", "#0F766E"] };
const tone = (k) => { const t = MARK_TONE[k]; if (!t) return [THEME.chip, THEME.mutedDark]; return t.map((x) => (x.startsWith("#") ? x : THEME[x])); };

export function periodLabel(per, custom) {
  if (per === "custom") return custom.from === custom.to ? ddmm(custom.from) : `${ddmm(custom.from)} – ${ddmm(custom.to)}`;
  return PERIODS.find((p) => p[0] === per)?.[1] || "";
}

export function RipFilterBar({ phone, q, onQ, per, onPer, custom, onCustom, mk, onMk, fmt, onFmt, ln, onLn, lineCounts, counts, resultN, resultM2 }) {
  const [open, setOpen] = useState(null); // "per" | "fmt" | "sheet"
  const [range, setRange] = useState(custom);
  useEffect(() => { if (open === "per" || open === "sheet") setRange(custom); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return undefined;
    const k = (e) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open]);
  const pickPer = (k) => { onPer(k); if (open !== "sheet") setOpen(null); };
  const applyRange = () => { onCustom(range); onPer("custom"); if (open !== "sheet") setOpen(null); };
  const fmtLabel = FORMATS.find((f) => f[0] === fmt)?.[1] || "Hammasi";
  const pills = [ln !== "all" && { k: "ln", t: RIP_LINES.find((l) => l[0] === ln)?.[1], clear: () => onLn("all") }, mk !== "all" && { k: "mk", t: MARKS.find((m) => m[0] === mk)?.[1], clear: () => onMk("all") }, fmt !== "all" && { k: "fmt", t: `Format: ${fmtLabel}`, clear: () => onFmt("all") }].filter(Boolean);

  const ctl = { height: 36, display: "inline-flex", alignItems: "center", gap: 8, padding: "0 12px", borderRadius: 8, border: `1px solid ${THEME.border2}`, background: THEME.card, color: THEME.text, fontSize: 13, fontWeight: 600, cursor: "pointer", font: "inherit", whiteSpace: "nowrap" };
  const menu = { position: "absolute", left: 0, top: 42, zIndex: 60, background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 12, boxShadow: THEME.shadowLg, padding: 6, display: "flex", flexDirection: "column" };
  const item = (on) => ({ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, height: 36, padding: "0 10px", border: 0, borderRadius: 8, background: on ? THEME.violetSoft : "transparent", color: on ? THEME.violet : THEME.text, fontWeight: on ? 600 : 400, fontSize: 13.5, textAlign: "left", cursor: "pointer", font: "inherit" });
  const dateIn = { flex: 1, minWidth: 0, height: 34, border: `1px solid ${THEME.border}`, borderRadius: 8, padding: "0 6px", font: "inherit", fontSize: phone ? 16 : 12.5, background: THEME.card, color: THEME.text };
  const search = (
    <label style={{ display: "flex", alignItems: "center", gap: 8, height: phone ? 40 : 36, padding: "0 10px", borderRadius: 8, background: phone ? THEME.card : THEME.chip, border: phone ? `1px solid ${THEME.border}` : 0, width: phone ? "100%" : 230, boxSizing: "border-box", flexShrink: 0 }}>
      <Search size={15} color={THEME.dim} aria-hidden="true" />
      <input value={q} onChange={(e) => onQ(e.target.value)} placeholder="Fayl yoki mijoz" aria-label="Qidirish" data-testid="rip-search"
        style={{ border: 0, background: "none", outline: "none", font: "inherit", fontSize: phone ? 16 : 13, width: "100%", color: THEME.text }} />
    </label>
  );
  const rangeBox = (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: phone ? 0 : "4px 6px 6px" }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: THEME.muted }}>Oraliq</span>
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <input type="date" aria-label="Sanadan" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} style={dateIn} />
        <input type="date" aria-label="Sanagacha" value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} style={dateIn} />
      </div>
      <button type="button" data-testid="rip-range-apply" onClick={applyRange} disabled={!range.from || !range.to}
        style={{ height: phone ? 40 : 32, border: 0, borderRadius: 8, background: THEME.violetSoft, color: THEME.violet, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Oraliqni qo'llash</button>
    </div>
  );
  const result = <span data-testid="rip-result" style={{ fontSize: 13, color: THEME.muted, whiteSpace: "nowrap" }}><b style={{ color: THEME.text }}>{resultN} ta ish</b> · {nf(resultM2)} m²</span>;
  const pillRow = pills.length > 0 && (
    <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
      {pills.map((p) => (
        <button key={p.k} type="button" onClick={p.clear} aria-label={`Olib tashlash: ${p.t}`} data-testid={`rip-pill-${p.k}`}
          style={{ height: 28, display: "inline-flex", alignItems: "center", gap: 6, padding: "0 6px 0 10px", borderRadius: 999, border: 0, background: THEME.violetSoft, color: THEME.violet, fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>{p.t}<X size={13} aria-hidden="true" /></button>
      ))}
      <button type="button" onClick={() => { onMk("all"); onFmt("all"); onLn("all"); }} style={{ height: 28, border: 0, background: "none", color: THEME.muted, fontSize: 12.5, fontWeight: 600, textDecoration: "underline", cursor: "pointer" }}>Tozalash</button>
    </div>
  );
  const backdrop = open && <div aria-hidden="true" onClick={() => setOpen(null)} style={{ position: "fixed", inset: 0, zIndex: 55 }} />;

  if (phone) {
    const extra = (ln !== "all" ? 1 : 0) + (mk !== "all" ? 1 : 0) + (fmt !== "all" ? 1 : 0);
    const chip = (on) => ({ height: 40, borderRadius: 9, border: `1px solid ${on ? THEME.violet : THEME.border}`, background: on ? THEME.violetSoft : THEME.card, color: on ? THEME.violet : THEME.mutedDark, fontSize: 13, fontWeight: 600, cursor: "pointer", font: "inherit" });
    const head = { fontSize: 12, fontWeight: 600, color: THEME.muted };
    return (
      <div data-testid="rip-filters" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {search}
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" data-testid="rip-period" onClick={() => setOpen("sheet")} style={{ ...ctl, flex: 1, height: 44, justifyContent: "center", fontSize: 14 }}><CalendarDays size={16} aria-hidden="true" />{periodLabel(per, custom)}</button>
          <button type="button" data-testid="rip-filter-open" onClick={() => setOpen("sheet")} style={{ ...ctl, flex: 1, height: 44, justifyContent: "center", fontSize: 14, border: extra ? 0 : ctl.border, background: extra ? THEME.primarySolid : THEME.card, color: extra ? "#fff" : THEME.text }}>
            <SlidersHorizontal size={16} aria-hidden="true" />{extra ? `Filtr · ${extra}` : "Filtr"}
          </button>
        </div>
        {result}
        {pillRow}
        {open === "sheet" && (
          <div role="presentation" onClick={() => setOpen(null)} style={{ position: "fixed", inset: 0, background: "rgba(9,9,11,0.42)", zIndex: 320, display: "flex", alignItems: "flex-end" }}>
            <div role="dialog" aria-modal="true" aria-label="Filtrlar" data-testid="rip-filter-sheet" onClick={(e) => e.stopPropagation()} style={{ width: "100%", background: THEME.card, borderRadius: "18px 18px 0 0", padding: "10px 16px 18px", display: "flex", flexDirection: "column", gap: 14, maxHeight: "90vh", overflowY: "auto" }}>
              <div style={{ width: 38, height: 4, borderRadius: 2, background: THEME.border2, margin: "0 auto" }} />
              <div style={{ display: "flex", alignItems: "center" }}>
                <b style={{ fontSize: 17, flex: 1, color: THEME.text }}>Filtrlar</b>
                <button type="button" onClick={() => { onPer("week"); onMk("all"); onFmt("all"); onLn("all"); }} style={{ border: 0, background: "none", color: THEME.violet, fontSize: 14, fontWeight: 600, height: 44, cursor: "pointer" }}>Tozalash</button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <span style={head}>Davr</span>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 6 }}>
                  {PERIODS.filter((p) => p[0] !== "custom").map(([k, t]) => <button key={k} type="button" data-period={k} style={chip(per === k)} onClick={() => pickPer(k)}>{t}</button>)}
                </div>
                {rangeBox}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <span style={head}>Yo'nalish</span>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 6 }}>
                  {RIP_LINES.map(([k, t]) => <button key={k} type="button" data-line={k} style={{ ...chip(ln === k), display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 10px" }} onClick={() => onLn(k)}>{t}<span style={{ fontSize: 12, opacity: 0.8 }}>{lineCounts[k] ?? 0}</span></button>)}
                </div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <span style={head}>Belgi</span>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 6 }}>
                  {MARKS.map(([k, t]) => <button key={k} type="button" data-mark={k} style={{ ...chip(mk === k), display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 10px" }} onClick={() => onMk(k)}>{t}<span style={{ fontSize: 12, opacity: 0.8 }}>{counts[k] ?? 0}</span></button>)}
                </div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <span style={head}>Format</span>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 6 }}>
                  {FORMATS.map(([k, t]) => <button key={k} type="button" data-format={k} style={chip(fmt === k)} onClick={() => onFmt(k)}>{t}</button>)}
                </div>
              </div>
              <button type="button" data-testid="rip-filter-done" onClick={() => setOpen(null)} style={{ height: 48, border: 0, borderRadius: 12, background: THEME.primarySolid, color: "#fff", fontSize: 15, fontWeight: 600, cursor: "pointer" }}>{resultN} ta ishni ko'rsatish</button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div data-testid="rip-filters" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {backdrop}
      <div style={{ background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 12, padding: 8, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", position: "relative", zIndex: open ? 56 : "auto" }}>
        {search}
        <div style={{ position: "relative" }}>
          <button type="button" data-testid="rip-period" aria-expanded={open === "per"} onClick={() => setOpen(open === "per" ? null : "per")} style={ctl}>
            <CalendarDays size={15} color={THEME.muted} aria-hidden="true" />{periodLabel(per, custom)}<ChevronDown size={13} color={THEME.muted} aria-hidden="true" />
          </button>
          {open === "per" && (
            <div style={{ ...menu, width: 270 }} data-testid="rip-period-menu">
              {PERIODS.filter((p) => p[0] !== "custom").map(([k, t]) => <button key={k} type="button" data-period={k} style={item(per === k)} onClick={() => pickPer(k)}>{t}</button>)}
              <div style={{ height: 1, background: THEME.border, margin: "6px 4px" }} />
              {rangeBox}
            </div>
          )}
        </div>
        <div role="group" aria-label="Belgi" style={{ display: "flex", gap: 2, padding: 3, borderRadius: 9, background: THEME.chip }}>
          {MARKS.map(([k, t]) => {
            const on = mk === k, [cbg, cfg] = tone(k);
            return (
              <button key={k} type="button" data-mark={k} aria-pressed={on} onClick={() => onMk(k)}
                style={{ height: 30, padding: "0 10px", border: 0, borderRadius: 7, background: on ? THEME.card : "transparent", boxShadow: on ? THEME.shadowSm : "none", fontSize: 13, fontWeight: 600, color: on ? THEME.text : THEME.muted, display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer", whiteSpace: "nowrap" }}>
                {t}<span style={{ fontSize: 11, fontWeight: 700, borderRadius: 5, padding: "0 5px", background: cbg, color: cfg }}>{counts[k] ?? 0}</span>
              </button>
            );
          })}
        </div>
        <div role="group" aria-label="Yo'nalish" data-testid="rip-lines" style={{ display: "flex", gap: 2, padding: 3, borderRadius: 9, background: THEME.chip }}>
          {RIP_LINES.map(([k, t]) => (
            <button key={k} type="button" data-line={k} aria-pressed={ln === k} onClick={() => onLn(k)}
              style={{ height: 30, padding: "0 10px", border: 0, borderRadius: 7, background: ln === k ? THEME.card : "transparent", boxShadow: ln === k ? THEME.shadowSm : "none", fontSize: 13, fontWeight: 600, color: ln === k ? THEME.text : THEME.muted, display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer", whiteSpace: "nowrap" }}>
              {k === "all" ? "Yo'nalish: hammasi" : t}{k !== "all" && <span style={{ fontSize: 11, fontWeight: 700, color: THEME.muted }}>{lineCounts[k] ?? 0}</span>}
            </button>
          ))}
        </div>
        <div style={{ position: "relative" }}>
          <button type="button" data-testid="rip-format" aria-expanded={open === "fmt"} onClick={() => setOpen(open === "fmt" ? null : "fmt")} style={{ ...ctl, fontWeight: 500, color: THEME.muted }}>
            Format: <b style={{ color: THEME.text }}>{fmtLabel}</b><ChevronDown size={13} aria-hidden="true" />
          </button>
          {open === "fmt" && (
            <div style={{ ...menu, width: 220 }}>
              {FORMATS.map(([k, t]) => <button key={k} type="button" data-format={k} style={item(fmt === k)} onClick={() => { onFmt(k); setOpen(null); }}>{t}<span style={{ fontSize: 12, color: THEME.dim, fontWeight: 400 }}>{k === "bmp" ? "oq, lak qatlamlari" : k === "img" ? "TIF, JPG" : ""}</span></button>)}
            </div>
          )}
        </div>
        <span style={{ flex: 1 }} />
        {result}
      </div>
      {pillRow}
    </div>
  );
}
