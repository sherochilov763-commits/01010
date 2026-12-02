import { ArrowLeft, ChevronLeft, LogOut, Menu } from "lucide-react";
import { GlassLayer } from "./LiquidGlass.jsx";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { springTo, useSlidingPill } from "../lib/spring.js";

const MINI_KEY = "uvix:sideMini";
const readMini = () => { try { return localStorage.getItem(MINI_KEY) === "1"; } catch { return false; } };
import { NAV, NAV_GROUP, roleLabel } from "../constants.js";
import { EditNavButton, NavEditor } from "./Nav.jsx";
import { longDateUz } from "../lib/format.js";
import { THEME } from "../theme.js";
import { BrandMark, Avatar } from "./ui.jsx";
export { BrandMark, Avatar };

/* ---------------- LOGIN ---------------- */
/* ---------------- SIDEBAR / TOPBAR ---------------- */
export function Sidebar({ nav, navCfg, view, setView, user, onLogout, sidebarStyle, isOpen, onClose, top, badges }) {
  const style = sidebarStyle || "modern";
  const isClassic = style === "classic";
  const isMinimal = style === "minimal";
  // 157: shisha rejimida tanlangan bo'lim belgisi bo'limlar orasida prujinadek suriladi
  const listRef = useRef(null), pillRef = useRef(null), grouped = useRef(true);
  const glass = THEME.mode === "glass";
  const pillOn = glass && !navCfg?.editing;
  // 158: yig'iladigan yon panel (faqat shisha rejimi, kompyuterda) — kenglik prujina bilan o'zgaradi, tanlov eslab qolinadi
  const [miniPref, setMiniPref] = useState(readMini);
  const mini = glass && miniPref && !navCfg?.editing && !isOpen;
  const toggleMini = () => { const v = !miniPref; setMiniPref(v); try { localStorage.setItem(MINI_KEY, v ? "1" : "0"); } catch { /* */ } };
  const sideRef = useRef(null), widthNow = useRef(null);
  const fullW = navCfg?.editing ? 300 : isMinimal ? 212 : 232, miniW = 76;
  useLayoutEffect(() => {
    const el = sideRef.current; if (!el || !glass) { widthNow.current = null; return undefined; }
    const to = mini ? miniW : fullW;
    if (widthNow.current == null) { widthNow.current = to; el.style.width = `${to}px`; return undefined; }
    return springTo(widthNow.current, to, 0, (w) => { widthNow.current = w; el.style.width = `${w}px`; });
  }, [mini, fullW, glass]);
  useSlidingPill(listRef, pillRef, ".uvix-nav-active", `${view}|${mini}`, pillOn);
  // yig'ilgan holatda: belgining ustiga borilganda nom yonida chiqadi
  const [tip, setTip] = useState(null);
  useEffect(() => { if (!mini) setTip(null); }, [mini]);
  const showTip = (e, label) => { if (!mini) return; const r = e.currentTarget.getBoundingClientRect(); setTip({ label, x: r.right + 12, y: r.top + r.height / 2 }); };
  return (
    <>
      {isOpen && <div className="uvix-sidebar-backdrop no-print" onClick={onClose} />}
      <div ref={sideRef} data-mini={mini ? "1" : undefined} className={`uvix-sidebar uvix-glass-side no-print${isOpen ? " uvix-sidebar-open" : ""}${glass ? " uvix-lg" : ""}${mini ? " uvix-side-mini" : ""}`} style={{ ...(glass ? {} : { width: fullW, transition: "width .2s ease" }), background: THEME.navBg, borderRight: `1px solid ${THEME.navBorder}`, flexShrink: 0, display: "flex", flexDirection: "column", padding: "18px 12px 12px", position: "sticky", top: 0, height: "100vh" }}>
        <GlassLayer />
      <div className="uvix-side-head" style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 8px 18px" }}>
        <BrandMark />
        <div className="uvix-side-brand" style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden" }}>
          <div style={{ color: THEME.text, fontWeight: 600, fontSize: 15, lineHeight: 1.1, letterSpacing: -0.2 }}>UVIX</div>
          <div style={{ color: THEME.navDim, fontSize: 11.5 }}>Moliya tizimi</div>
        </div>
        {glass && !navCfg?.editing && (
          <button type="button" className="uvix-side-toggle" data-testid="side-toggle" onClick={toggleMini}
            aria-label={mini ? "Yon panelni yoyish" : "Yon panelni yig'ish"} title={mini ? "Yoyish" : "Yig'ish"} aria-expanded={!mini}>
            <ChevronLeft size={15} strokeWidth={2.4} />
          </button>
        )}
      </div>
      {!navCfg?.editing && !mini && top}
      {navCfg?.editing ? (
        <div style={{ overflowY: "auto", flex: 1, margin: "0 -4px", padding: "0 4px" }}><NavEditor nav={navCfg} /></div>
      ) : (
      <div ref={listRef} className={`uvix-scroll${pillOn ? " uvix-has-pill" : ""}`} style={{ display: "flex", flexDirection: "column", gap: isMinimal ? 0 : 2, overflowY: "auto", minHeight: 0, position: "relative" }}>
        {pillOn && <span ref={pillRef} className="uvix-nav-pill" data-testid="nav-pill" aria-hidden="true" />}
        {(() => {
          // Tartib o'zgartirilib, bir guruh bir necha joyga bo'linib ketsa — sarlavhalar takrorlanmasin (umuman ko'rsatilmaydi)
          const runs = []; nav.forEach((n) => { const g = NAV_GROUP[n.key] || null; if (runs[runs.length - 1] !== g) runs.push(g); });
          const named = runs.filter(Boolean);
          grouped.current = new Set(named).size === named.length;
          return null;
        })()}
        {nav.map((n, idx) => {
          const Icon = n.icon;
          const active = view === n.key;
          const badge = badges?.[n.key];
          // Guruh sarlavhasi: tartib o'zgartirilgan bo'lsa ham, guruh almashgan joyda chiqadi
          const grp = NAV_GROUP[n.key] || null;
          const prevGrp = idx ? NAV_GROUP[nav[idx - 1].key] || null : null;
          const header = !grouped.current ? null : grp && grp !== prevGrp
            ? <div key={`g-${n.key}`} className={`uvix-nav-group${idx ? " uvix-nav-group-sep" : ""}`} style={{ fontSize: 11.5, fontWeight: 500, color: THEME.navDim, padding: idx ? "14px 12px 4px" : "4px 12px 4px", flexShrink: 0 }}>{mini ? `${grp.slice(0, 3)}…` : grp}</div>
            : !grp && prevGrp ? <div key={`g-${n.key}`} style={{ height: 10, flexShrink: 0 }} /> : null;
          const itemStyle = {
            display: "flex", alignItems: "center", gap: 10, height: isMinimal ? 32 : 34, padding: "0 12px", flexShrink: 0,
            borderRadius: isClassic ? 4 : 8, border: "none", cursor: "pointer", textAlign: "left", fontSize: 13.5,
            fontWeight: active ? 600 : 500, color: active ? THEME.navActiveText : THEME.navText,
            background: active && !isMinimal ? (isClassic ? THEME.navHover : THEME.navActiveBg) : "transparent",
            boxShadow: isClassic && active ? `inset 2px 0 0 ${THEME.violet}` : "none",
          };
          return [header, (
            <button
              key={n.key}
              onClick={() => { setView(n.key); if (onClose) onClose(); }}
              className={`uvix-nav-item${active ? " uvix-nav-active" : ""}`}
              aria-current={active ? "page" : undefined}
              aria-label={mini ? n.label : undefined}
              onPointerEnter={(e) => showTip(e, n.label)} onPointerLeave={() => setTip(null)}
              style={itemStyle}
            >
              <Icon className="uvix-nav-ic" size={16} color={active ? THEME.violet : "currentColor"} style={{ flexShrink: 0 }} />
              <span className="uvix-nav-lb" style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{n.label}</span>
              {badge ? <span className="uvix-nav-badge" style={{ fontSize: 11, fontWeight: 700, color: THEME.rose, background: THEME.roseBg, padding: "0 7px", borderRadius: 10, lineHeight: "18px" }}>{badge > 99 ? "99+" : badge}</span> : null}
            </button>
          )];
        })}
      </div>
      )}
      {!navCfg?.editing && <div className="uvix-nav-spacer" style={{ flex: 1 }} />}
      {navCfg && !navCfg.editing && <div className="uvix-nav-edit" style={{ marginBottom: 4 }}><EditNavButton nav={navCfg} compact={mini} /></div>}
      <div className="uvix-side-foot" style={{ borderTop: `1px solid ${THEME.navBorder}`, display: "flex", alignItems: "center", gap: 9, padding: "12px 8px 2px" }}>
        <Avatar name={user.name} />
        <div className="uvix-side-user" style={{ minWidth: 0, flex: 1 }}>
          <div style={{ color: THEME.text, fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user.name}</div>
          <div style={{ color: THEME.navDim, fontSize: 11.5 }}>{roleLabel(user.role)}</div>
        </div>
        <button onClick={onLogout} title="Chiqish" aria-label="Chiqish" className="uvix-iconbtn" style={{ background: "none", border: "none", color: THEME.navDim, cursor: "pointer", padding: 6, borderRadius: 8, display: "flex" }}>
          <LogOut size={15} />
        </button>
      </div>
      </div>
      {tip && <div className="uvix-side-tip" role="tooltip" style={{ left: tip.x, top: tip.y }}>{tip.label}</div>}
    </>
  );
}


// phoneBack: { label, onClick } — telefonda iOS uslubidagi «‹ Yana» matnli orqaga tugmasi (o'q tugmasi o'rniga)
export function Topbar({ user, view, onLogout, onMenuClick, onBack, right, bare = false, phoneBack = null, sub = null }) {
  const title = NAV.find((n) => n.key === view)?.label || "";
  return (
    <div className="no-print uvix-topbar" style={{ padding: "18px 28px 0", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <button
          onClick={onMenuClick}
          className="uvix-hamburger uvix-iconbtn"
          style={{
            background: THEME.card, border: `1px solid ${THEME.border2}`, borderRadius: 8, cursor: "pointer",
            display: "none", alignItems: "center", justifyContent: "center", flexShrink: 0,
            width: 40, height: 40, minWidth: 40, minHeight: 40, position: "relative", zIndex: 50,
            WebkitTapHighlightColor: "transparent", touchAction: "manipulation",
          }}
        >
          <Menu size={19} color={THEME.text} />
        </button>
        {onBack && (
          <button type="button" onClick={onBack} aria-label="Orqaga" title="Orqaga" className="uvix-iconbtn uvix-desk-back"
            style={{
              background: THEME.card, border: `1px solid ${THEME.border2}`, borderRadius: 8, cursor: "pointer",
              width: 40, height: 40, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
              color: THEME.text, WebkitTapHighlightColor: "transparent", touchAction: "manipulation",
            }}>
            <ArrowLeft size={19} />
          </button>
        )}
        {!bare && <div className="uvix-ttl" style={{ minWidth: 0 }}>
          {phoneBack && (
            <button type="button" onClick={phoneBack.onClick} className="uvix-ios-back" data-testid="ios-back" style={{ color: THEME.violet }}>
              <ChevronLeft size={22} strokeWidth={2.3} />{phoneBack.label}
            </button>
          )}
          {sub && <div className="uvix-ttl-sub">{sub}</div>}
          <h1 style={{ margin: 0, fontSize: 21, fontWeight: 600, letterSpacing: -0.3, lineHeight: 1.2 }}>{title}</h1>
          <div className="uvix-ttl-date" style={{ fontSize: 12.5, color: THEME.dim, marginTop: 2 }}>
            {longDateUz()}
          </div>
        </div>}
      </div>
      {right && <div style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 8 }}>{right}</div>}
    </div>
  );
}
