import { ArrowLeft, ChevronLeft, LogOut, Menu } from "lucide-react";
import { GlassLayer } from "./LiquidGlass.jsx";
import { useRef } from "react";
import { useSlidingPill } from "../lib/spring.js";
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
  const listRef = useRef(null), pillRef = useRef(null);
  const pillOn = THEME.mode === "glass" && !navCfg?.editing;
  useSlidingPill(listRef, pillRef, ".uvix-nav-active", view, pillOn);
  return (
    <>
      {isOpen && <div className="uvix-sidebar-backdrop no-print" onClick={onClose} />}
      <div className={`uvix-sidebar uvix-glass-side no-print${isOpen ? " uvix-sidebar-open" : ""}${THEME.mode === "glass" ? " uvix-lg" : ""}`} style={{ width: navCfg?.editing ? 300 : isMinimal ? 212 : 232, transition: "width .2s ease", background: THEME.navBg, borderRight: `1px solid ${THEME.navBorder}`, flexShrink: 0, display: "flex", flexDirection: "column", padding: "18px 12px 12px", position: "sticky", top: 0, height: "100vh" }}>
        <GlassLayer />
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 8px 18px" }}>
        <BrandMark />
        <div>
          <div style={{ color: THEME.text, fontWeight: 600, fontSize: 15, lineHeight: 1.1, letterSpacing: -0.2 }}>UVIX</div>
          <div style={{ color: THEME.navDim, fontSize: 11.5 }}>Moliya tizimi</div>
        </div>
      </div>
      {!navCfg?.editing && top}
      {navCfg?.editing ? (
        <div style={{ overflowY: "auto", flex: 1, margin: "0 -4px", padding: "0 4px" }}><NavEditor nav={navCfg} /></div>
      ) : (
      <div ref={listRef} className={`uvix-scroll${pillOn ? " uvix-has-pill" : ""}`} style={{ display: "flex", flexDirection: "column", gap: isMinimal ? 0 : 2, overflowY: "auto", minHeight: 0, position: "relative" }}>
        {pillOn && <span ref={pillRef} className="uvix-nav-pill" data-testid="nav-pill" aria-hidden="true" />}
        {nav.map((n, idx) => {
          const Icon = n.icon;
          const active = view === n.key;
          const badge = badges?.[n.key];
          // Guruh sarlavhasi: tartib o'zgartirilgan bo'lsa ham, guruh almashgan joyda chiqadi
          const grp = NAV_GROUP[n.key] || null;
          const prevGrp = idx ? NAV_GROUP[nav[idx - 1].key] || null : null;
          const header = grp && grp !== prevGrp
            ? <div key={`g-${n.key}`} className="uvix-nav-group" style={{ fontSize: 11.5, fontWeight: 500, color: THEME.navDim, padding: idx ? "14px 12px 4px" : "4px 12px 4px", flexShrink: 0 }}>{grp}</div>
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
              style={itemStyle}
            >
              <Icon className="uvix-nav-ic" size={16} color={active ? THEME.violet : "currentColor"} style={{ flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{n.label}</span>
              {badge ? <span style={{ fontSize: 11, fontWeight: 700, color: THEME.rose, background: THEME.roseBg, padding: "0 7px", borderRadius: 10, lineHeight: "18px" }}>{badge > 99 ? "99+" : badge}</span> : null}
            </button>
          )];
        })}
      </div>
      )}
      {!navCfg?.editing && <div className="uvix-nav-spacer" style={{ flex: 1 }} />}
      {navCfg && !navCfg.editing && <div className="uvix-nav-edit" style={{ marginBottom: 4 }}><EditNavButton nav={navCfg} /></div>}
      <div style={{ borderTop: `1px solid ${THEME.navBorder}`, display: "flex", alignItems: "center", gap: 9, padding: "12px 8px 2px" }}>
        <Avatar name={user.name} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ color: THEME.text, fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user.name}</div>
          <div style={{ color: THEME.navDim, fontSize: 11.5 }}>{roleLabel(user.role)}</div>
        </div>
        <button onClick={onLogout} title="Chiqish" aria-label="Chiqish" className="uvix-iconbtn" style={{ background: "none", border: "none", color: THEME.navDim, cursor: "pointer", padding: 6, borderRadius: 8, display: "flex" }}>
          <LogOut size={15} />
        </button>
      </div>
      </div>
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
