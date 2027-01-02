// OrderPanel.jsx — buyurtma tafsiloti o'ng panelda (jadvaldan chiqmasdan ko'rish).
// Faqat ko'rinish: barcha amallar avvalgi oynalar orqali (To'lovlar, Hisob-faktura, Tahrirlash).
import { useEffect, useRef, useState } from "react";
import { Check, CreditCard, FileText, MoreHorizontal, Pencil, Phone, QrCode, Send, Trash2, X } from "lucide-react";
import { Button } from "../../components/ui.jsx";
import { RipCard, WorkThumb, cardH, cardS, tagS } from "./OrderBits.jsx";
import { m2Text, ripArea } from "./ripOrders.js";
import { PlaceTag, orderTitle } from "../../components/OrderVisual.jsx";
import { PhotoGrid } from "../../components/PhotoViewer.jsx";
import { orderAddedValue, orderBrakSum, orderDebt, orderWaiting, orderMaterialSum, orderOverpaid, orderTotalPaid } from "../../lib/finance.js";
import { fmt, money, paymentTypeLabel, shortDateUz, usd } from "../../lib/format.js";
import { THEME } from "../../theme.js";
import { PROD_LABEL, PROD_STAGES, prodColors, prodLabel, stageHint, stagesFor } from "../../lib/production.js";
import { StageTimeline } from "../../components/StageTimeline.jsx";
import { useBackToClose } from "../../lib/history.js";
import { KIND_LABEL } from "../../lib/quoteCalc.js";
import { PENDING_LABEL } from "../../lib/approvals.jsx";
import { useSheetDrag } from "../../lib/sheetDrag.js";
import { orderCosts } from "../../lib/ordersView.js";

const TASK_STATUS = { new: "navbatda", in_progress: "jarayonda", done: "tugadi", unassigned: "tayinlanmagan" };

const fmtTime = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString("uz-UZ", { hour: "2-digit", minute: "2-digit" });
};

// variant="sheet" — telefonda pastki varaq: tutqichdan pastga tortib, fonni bosib yoki «orqaga» bilan yopiladi
export function OrderPanel({ chatId, order, transactions, phone, canDelete, onClose, onPayments, onInvoice, onEdit, onDelete, stage, employees, siblings, onStage, onAssign, onSelectOrder, variant = "panel", onTelegram, rip = [], chala = null, canLinkRip = false, onRipChanged, onLinkTelegram = null, tgName = "", who = null, phoneHref, pending, onLabel, canFixStage = false, canSeeProfit = false, onCrm = null }) {
  const [fixStage, setFixStage] = useState(false);
  const [more, setMore] = useState(false); // 218: «Batafsil» — har buyurtmada yopiq ochiladi
  useEffect(() => { setMore(false); setFixStage(false); }, [order?.id]);
  const [showProfit, setShowProfit] = useState(false);
  // 213 (B-12): foyda — yonidagi odam ko'rmasin: 30 soniyadan keyin o'zi yopiladi
  useEffect(() => { if (!showProfit) return undefined; const t = setTimeout(() => setShowProfit(false), 30000); return () => clearTimeout(t); }, [showProfit]);
  useEffect(() => { setShowProfit(false); }, [order?.id]);
  const sheet = variant === "sheet";
  const sheetRef = useRef(null);
  const drag = useSheetDrag(onClose, sheetRef);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef(false);
  menuRef.current = menu;
  useBackToClose(sheet, onClose);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const run = async (fn) => { setBusy(true); setErr(""); try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape" && !document.querySelector(".uvix-modal-backdrop")) { if (menuRef.current) setMenu(false); else onClose(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const paid = orderTotalPaid(order);
  const debt = orderDebt(order), waiting = orderWaiting(order);
  const brak = orderBrakSum(order, transactions);
  const total = Math.max(0, (order.agreementUzs || 0) - brak);
  const pct = total > 0 ? Math.min(100, (paid / total) * 100) : 0;
  const added = orderAddedValue(order, transactions);
  const pays = (order.payments || []).filter((p) => !p.deletedAt).slice().sort((a, b) => ((a.createdAt || a.date) < (b.createdAt || b.date) ? 1 : -1));
  const ripM2 = ripArea(rip);
  const area = ripM2 ? m2Text(ripM2) : order.area ? `${String(order.area).replace(".", ",")} m²` : "";

  const row = (l, v, strong) => v || v === 0 ? (
    <div style={{ display: "grid", gridTemplateColumns: "120px 1fr", gap: 10, padding: "5px 0", fontSize: 13 }}>
      <span style={{ color: THEME.muted }}>{l}</span>
      <span style={{ color: THEME.text, fontWeight: strong ? 600 : 500, fontVariantNumeric: "tabular-nums", minWidth: 0, overflowWrap: "anywhere" }}>{v}</span>
    </div>
  ) : null;

  const aside = (
    <aside ref={sheetRef} className={sheet ? "uvix-order-sheet" : "uvix-order-panel"} aria-label={`Buyurtma ${order.orderNumber}`} data-testid={sheet ? "order-sheet" : "order-panel"}
      role={sheet ? "dialog" : undefined} aria-modal={sheet ? "true" : undefined}
      style={sheet
        ? { position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 210, maxHeight: "calc(100dvh - 48px)", background: THEME.card, borderTop: `1px solid ${THEME.border}`, borderRadius: "22px 22px 0 0", boxShadow: "0 -12px 40px rgba(0,0,0,0.22)", display: "flex", flexDirection: "column", overflow: "hidden", animation: "uvixSheetUp .26s cubic-bezier(.16,1,.3,1)", color: THEME.text }
        : { background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: THEME.radius + 2, display: "flex", flexDirection: "column", minHeight: 0, overflow: "hidden" }}>
      <div {...(sheet ? drag : {})} style={{ padding: sheet ? "8px 18px 14px" : "16px 18px 14px", borderBottom: `1px solid ${THEME.border}`, ...(sheet ? { touchAction: "none" } : {}) }}>
        {sheet && <div aria-hidden="true" data-testid="sheet-handle" style={{ width: 40, height: 5, borderRadius: 3, background: THEME.border2, margin: "0 auto 10px" }} />}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 12.5, color: THEME.dim, fontVariantNumeric: "tabular-nums" }}>{order.orderNumber} · {shortDateUz(order.date)}</span>
          {order.smetaPending && order.quoteV !== 2 && <span data-testid="smeta-pending" title="Bot orqali ochilgan — xizmatlarni smetada kiriting (Tahrirlash)" style={{ fontSize: 11, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: THEME.amberBg, color: THEME.amber, whiteSpace: "nowrap" }}>⚠ Smeta to'ldirilmagan</span>}
          <div style={{ flex: 1 }} />
          {!sheet && onLabel && (
            <button type="button" onClick={onLabel} title="QR yorliq chop etish" aria-label="QR yorliq" data-testid="order-label" className="uvix-iconbtn"
              style={{ background: "none", border: 0, padding: 5, borderRadius: 6, cursor: "pointer", color: THEME.muted, display: "flex" }}><QrCode size={16} /></button>
          )}
          <button type="button" onClick={onClose} aria-label="Panelni yopish" className="uvix-iconbtn" style={{ background: "none", border: 0, padding: 5, borderRadius: 6, cursor: "pointer", color: THEME.muted, display: "flex" }}><X size={16} /></button>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 11, marginTop: 6 }}>
          <WorkThumb order={order} rip={rip} chatId={chatId} size={52} />
          <div style={{ minWidth: 0 }}>
            <div data-testid="panel-title" style={{ fontSize: 17, fontWeight: 650, letterSpacing: -0.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{orderTitle(order)}</div>
            <div style={{ fontSize: 13, color: THEME.mutedDark, display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>{chatId && <span title="Telegram chat bog'langan" style={{ color: "#2AABEE", fontSize: 12 }}>✈</span>}<span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{order.customer || "Mijoz ko'rsatilmagan"}</span></div>
            {phone && <div style={{ fontSize: 12.5, color: THEME.dim }}>{phone}</div>}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10, alignItems: "center" }}>
          {order.place && <PlaceTag place={order.place} />}
          {order.subcategory && <Tag>{order.subcategory}</Tag>}
          {(order.materialType || area) && <Tag>{[order.materialType, area].filter(Boolean).join(" · ")}</Tag>}
          {order.groupId && order.groupSize > 1 && <Tag>{order.groupId} · {order.groupIdx}/{order.groupSize}</Tag>}
        </div>
      </div>

      <div className="uvix-scroll" style={{ padding: "16px 18px", overflowY: "auto", flex: 1, minHeight: 0 }}>
        {pending?.length > 0 && (
          <div data-testid="order-pending" style={{ marginBottom: 12, padding: "9px 12px", borderRadius: 8, background: THEME.amberBg, color: THEME.amberText, fontSize: 12.5, fontWeight: 600, lineHeight: 1.4 }}>
            {pending.map((r) => <div key={r.id}>⏳ {PENDING_LABEL[r.kind]}</div>)}
          </div>
        )}
        <div data-testid="order-money" style={{ ...cardS(paid > 0 ? "ok" : "warn"), marginTop: 0 }}>
          <div style={cardH}><span>Pul</span><span style={{ display: "inline-flex", gap: 5, flexWrap: "wrap", justifyContent: "flex-end" }}>
            {waiting > 0 && <span data-testid="order-waiting" title="Pul bo'limida hali tasdiqlanmagan, qarzdan ayrilmagan" style={tagS("warn")}>{fmt(waiting)} tasdiqlanmagan</span>}
            <span data-testid="order-basis" style={tagS(paid > 0 ? "ok" : "warn")}>{paid <= 0 && waiting > 0 ? "Tasdiq kutilmoqda" : paid <= 0 ? "To'lovsiz boshlandi" : debt > 0 ? "Qisman to'langan" : "To'langan"}</span></span></div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", marginTop: 8 }}>
          {[
            { l: order.agreed ? "Kelishilgan narx" : "Summa", v: fmt(total), c: THEME.text },
            { l: "To'langan", v: fmt(paid), c: THEME.green },
            orderOverpaid(order) > 0
              ? { l: "Ortiqcha to'langan", v: fmt(orderOverpaid(order)), c: THEME.amber }
              : { l: "Qarz", v: debt > 0 ? fmt(debt) : "—", c: debt > 0 ? THEME.rose : THEME.dim },
          ].map((k, i) => (
            <div key={k.l} style={{ padding: "0 10px 0 0", minWidth: 0 }}>
              <div style={{ fontSize: 12, color: THEME.muted }}>{k.l}</div>
              <div style={{ fontSize: 15, fontWeight: 600, color: k.c, marginTop: 2, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={k.v}>{k.v}</div>
            </div>
          ))}
        </div>
        {Number(order.agreementUsd) > 0 && Number(order.exchangeRate) > 0 && (() => {
          // 213 (B-14): $ ga kelishilgan buyurtma — qarz $ da (kurs o'zgarsa ham o'zgarmaydi), so'mdagi qiymati — kurs bilan
          const pu = (order.payments || []).filter((x) => x && !x.deletedAt).reduce((a, x) => a + (Number(x.usd) > 0 ? Number(x.usd) : (Number(x.amount) || 0) / (Number(x.rate) || Number(order.exchangeRate))), 0);
          const du = debt > 0 ? Math.max(0, Math.round((Number(order.agreementUsd) - pu) * 100) / 100) : 0;
          return <div data-testid="order-usd" style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: THEME.muted, marginTop: 8 }}><span>Kelishilgan ${String(order.agreementUsd).replace(".", ",")} · kurs {fmt(order.exchangeRate)}</span><b style={{ color: du > 0 ? THEME.rose : THEME.green, fontVariantNumeric: "tabular-nums" }}>{du > 0 ? `qarz $${String(du).replace(".", ",")}` : "$ to'liq"}</b></div>;
        })()}
        {Number(order.fxDiff) ? <div data-testid="order-fxdiff" style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: THEME.amber, marginTop: 8 }}><span>Kurs farqi</span><b style={{ fontVariantNumeric: "tabular-nums" }}>{order.fxDiff > 0 ? "+" : "−"}{fmt(Math.abs(order.fxDiff))}</b></div> : null}
        <div style={{ height: 5, borderRadius: 3, background: THEME.chip, marginTop: 10, overflow: "hidden" }} aria-label={`${Math.round(pct)}% to'langan`}>
          <div style={{ width: `${pct}%`, height: "100%", background: debt > 0 ? THEME.violet : THEME.green }} />
        </div>
          {!sheet && debt > 0 && <Button onClick={onPayments} data-testid="panel-pay" style={{ width: "100%", marginTop: 11, minHeight: 40 }}>To'lov qabul qilish</Button>}
        </div>

        {onStage && (
          <div data-testid="order-production" style={cardS()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: THEME.muted }}>Ish holati</span>
              {/* B-8: bosqich vazifalardan o'zi suriladi — qo'lda tanlash faqat rahbar «Tuzatish» bossa */}
              {fixStage && canFixStage ? (
                <select value={stage || ""} disabled={busy} onChange={(e) => { if (e.target.value) { run(() => onStage(e.target.value)); setFixStage(false); } }} aria-label="Holat" data-testid="order-stage-select" autoFocus
                  style={{ height: 30, borderRadius: 15, border: 0, padding: "0 10px", fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", color: prodColors(stage).color, background: prodColors(stage).bg }}>
                  {!stage && <option value="">Holat belgilanmagan</option>}
                  {stagesFor(order.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT").map((s) => <option key={s} value={s}>{prodLabel(s, order.subcategory)}</option>)}
                </select>
              ) : (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  <span data-testid="order-stage-chip" style={{ height: 26, display: "inline-flex", alignItems: "center", padding: "0 10px", borderRadius: 13, fontSize: 12.5, fontWeight: 600, color: prodColors(stage).color, background: prodColors(stage).bg }}>{stage ? prodLabel(stage, order.subcategory) : "Navbatda"}</span>
                  {onCrm ? <button type="button" data-testid="order-crm" onClick={onCrm} title="Holat CRMdagi kartadan olinadi. Bosilsa, karta ochiladi" style={{ border: 0, background: "none", padding: 0, minHeight: 28, color: THEME.blue, fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>CRMda ochish</button> : <span style={{ fontSize: 11.5, color: THEME.dim }}>avtomatik</span>}
                  {canFixStage && <button type="button" onClick={() => setFixStage(true)} data-testid="order-stage-fix" title="Faqat xato bo'lsa — rahbar" style={{ border: 0, background: "none", color: THEME.muted, fontSize: 11.5, cursor: "pointer", fontFamily: "inherit", textDecoration: "underline" }}>tuzatish</button>}
                </span>
              )}
            </div>
            {!sheet && stage && <StageTimeline order={order} stage={stage} />}
            {sheet && stage && <ProdSteps order={order} stage={stage} employees={employees} />}
            <div data-testid="order-masul" style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13, marginTop: 10 }}><span style={{ color: THEME.muted }}>{who?.role || "Mas'ul"}</span><b style={{ fontWeight: 600, textAlign: "right", overflowWrap: "anywhere" }}>{who?.name || "Tayinlanmagan"}</b></div>
            {(stage === "ready" || (stage && stage !== "delivered" && Number(order.agreementUzs) > 0 && debt <= 0 && rip.some((j) => !j.qayta && !j.brak && !j.namuna))) && <Button onClick={() => run(() => onStage("delivered"))} disabled={busy} style={{ width: "100%", marginTop: 10 }} data-testid="order-deliver">Mijozga topshirildi</Button>}
            {err && <div role="alert" style={{ color: THEME.rose, fontSize: 12.5, marginTop: 6 }}>{err}</div>}
          </div>
        )}

        <RipCard order={order} jobs={rip} chala={chala} canLink={canLinkRip} chatId={chatId} onChanged={onRipChanged} />
        {(order.photos || []).length > 0 && (
          <div style={{ marginTop: 14 }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Rasmlar va chizmalar <span style={{ color: THEME.dim, fontWeight: 500 }}>· {order.photos.length} · bosing — kattalashadi</span></div>
            <PhotoGrid photos={order.photos} title={`${orderTitle(order)} · ${order.orderNumber}`} />
          </div>
        )}
        <div data-testid="order-tg" style={{ ...cardS(chatId || onTelegram ? "" : "warn"), display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 12.5, color: THEME.muted }}>Telegram</span><b style={{ display: "block", fontSize: 13.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{chatId ? tgName ? `@${tgName}` : "Chat ulangan" : tgName ? `@${tgName}` : "Ulanmagan"}</b></span>
          {onTelegram && <Button variant="ghost" onClick={onTelegram} data-testid="order-tg-open"><Send size={14} /> Chatni ochish</Button>}
          {!chatId && onLinkTelegram && <Button variant="ghost" onClick={onLinkTelegram} data-testid="order-tg-link" style={{ background: THEME.amberBg, color: THEME.amberText || THEME.amber, borderColor: `${THEME.amber}66` }}>Chatni ulash</Button>}
        </div>
        <details data-testid="order-more" open={more} onToggle={(e) => setMore(e.currentTarget.open)} style={{ ...cardS(), padding: 0 }}>
          <summary style={{ padding: "12px 13px", fontSize: 13.5, fontWeight: 600, cursor: "pointer", color: THEME.text }}>Batafsil <span style={{ color: THEME.muted, fontWeight: 500 }}>· xodimlar, xarajat, material, tarix</span></summary>
          <div style={{ padding: "0 13px 13px" }}>
        {onStage && <div>
            {[["design", "Dizayner", "designer"], ["print", "Pechatchi", "printer"]].map(([kind, label, role]) => {
              const t = order[kind];
              const people = (employees || []).filter((e) => e.role === role);
              if (!people.length) return null;
              return (
                <div key={kind} style={{ display: "grid", gridTemplateColumns: "84px 1fr", alignItems: "center", gap: 8, marginTop: 8, fontSize: 13 }}>
                  <span style={{ color: THEME.muted }}>{label}</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    {t?.assigneeId ? (
                      <span data-testid={`order-who-${kind}`} style={{ flex: 1, minWidth: 0, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{(people.find((p) => p.id === t.assigneeId) || {}).name || "—"}{t.status === "done" ? " ✓" : ""}</span>
                    ) : (
                    <select value={t?.assigneeId || ""} disabled={busy} onChange={(e) => e.target.value && run(() => onAssign(kind, e.target.value))} aria-label={label} data-testid={`order-assign-${kind}`}
                      style={{ height: 30, flex: 1, minWidth: 0, borderRadius: 7, border: `1px solid ${THEME.border2}`, background: THEME.card, color: THEME.text, fontSize: 12.5, padding: "0 6px", fontFamily: "inherit" }}>
                      <option value="">— tayinlash</option>
                      {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    )}
                    {t && <span style={{ fontSize: 11.5, color: t.status === "done" ? THEME.green : THEME.dim, whiteSpace: "nowrap" }}>{t.status ? TASK_STATUS[t.status] || t.status : "keyin"}</span>}
                  </div>
                </div>
              );
            })}
            {siblings?.length > 1 && (
              <div style={{ marginTop: 12, borderTop: `1px solid ${THEME.border}`, paddingTop: 10 }}>
                <div style={{ fontSize: 12, color: THEME.muted, marginBottom: 4 }}>Guruh {order.groupId}{order.quoteNo ? ` · smeta ${order.quoteNo}` : ""}</div>
                {siblings.map((o) => {
                  const c = prodColors(o.prodStage);
                  return (
                    <button key={o.id} type="button" onClick={() => onSelectOrder?.(o.id)} disabled={o.id === order.id}
                      style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, padding: "6px 0", border: 0, background: "none", cursor: o.id === order.id ? "default" : "pointer", fontFamily: "inherit", fontSize: 12.5, color: THEME.text, textAlign: "left" }}>
                      <span style={{ fontWeight: o.id === order.id ? 700 : 500, fontVariantNumeric: "tabular-nums" }}>{o.orderNumber}</span>
                      <span style={{ flex: 1, minWidth: 0, color: THEME.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.title || o.materialType}</span>
                      <span style={{ fontSize: 11, fontWeight: 600, color: c.color, background: c.bg, padding: "1px 7px", borderRadius: 8 }}>{PROD_LABEL[o.prodStage] || "—"}</span>
                    </button>
                  );
                })}
              </div>
            )}
        </div>}
        {canSeeProfit && (() => {
          const c = orderCosts(order, transactions);
          const rows = Object.entries(c.by).sort((a, b) => b[1] - a[1]);
          const pr = total ? Math.round((c.profit / total) * 100) : 0;
          return (
            <div data-testid="order-profit" style={{ marginTop: 14, border: `1px solid ${THEME.border}`, borderRadius: 10, padding: "10px 12px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: ".05em", color: THEME.muted }}>XARAJAT VA FOYDA</span>
                <button type="button" onClick={() => setShowProfit((v) => !v)} data-testid="profit-eye" style={{ border: 0, background: THEME.chip, color: THEME.blue || THEME.violet, borderRadius: 8, padding: "3px 10px", fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>{showProfit ? "🙈 Yopish" : "👁 Ko'rsatish"}</button>
              </div>
              <div style={{ filter: showProfit ? "none" : "blur(6px)", userSelect: showProfit ? "auto" : "none", transition: "filter .15s", marginTop: 8, fontSize: 13 }} aria-hidden={!showProfit}>
                {rows.length === 0 ? <div style={{ color: THEME.muted }}>Hali rasxod bog'lanmagan — Pul'da rasxodni shu buyurtmaga bog'lang</div> : rows.map(([k, v]) => (
                  <div key={k} style={{ display: "flex", justifyContent: "space-between", padding: "3px 0" }}><span style={{ color: THEME.muted }}>{k}</span><b style={{ fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{fmt(v)}</b></div>
                ))}
                <div style={{ display: "flex", justifyContent: "space-between", borderTop: `1px solid ${THEME.border}`, marginTop: 6, paddingTop: 6, fontWeight: 700 }}>
                  <span>Foyda</span><span data-testid="order-profit-sum" style={{ color: pr < 15 ? THEME.rose : THEME.green, fontVariantNumeric: "tabular-nums" }}>{fmt(c.profit)} · {pr}%</span>
                </div>
              </div>
            </div>
          );
        })()}

        {order.quoteV === 2 && Array.isArray(order.items) && order.items.length > 0 && (
          <div data-testid="order-items" style={{ marginTop: 14, border: `1px solid ${THEME.border}`, borderRadius: 10, overflow: "hidden" }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: ".05em", color: THEME.muted, padding: "8px 10px", background: THEME.surface }}>POZITSIYALAR{order.quoteNo ? ` · SMETA ${order.quoteNo}` : ""}</div>
            {order.items.map((it) => (
              <div key={it.id} style={{ display: "flex", gap: 8, padding: "7px 10px", borderTop: `1px solid ${THEME.border}`, fontSize: 12.5 }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ fontWeight: 600 }}>{it.name || KIND_LABEL[it.kind]}</b> <span style={{ color: THEME.muted }}>· {KIND_LABEL[it.kind]}</span>
                  <div style={{ color: THEME.muted }}>{it.calc === "m2" ? `${String(it.area).replace(".", ",")} m² × ${it.cur === "usd" ? `$${it.price}` : fmt(it.price)}` : it.calc === "pcs" ? `${it.qty} dona × ${it.cur === "usd" ? `$${it.price}` : fmt(it.price)}` : "kelishilgan summa"}{it.calc === "m2" && it.parts?.length ? ` · ${it.parts.map((p) => `${p.w}×${p.h}${p.n > 1 ? `×${p.n}` : ""}`).join(", ")} mm` : ""}</div>
                </span>
                <b style={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{fmt(it.total)}</b>
              </div>
            ))}
            {order.itemsTotal != null && order.agreed && (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "7px 10px", borderTop: `1px solid ${THEME.border}`, fontSize: 12.5 }}><span style={{ color: THEME.muted }}>Xizmatlar jami</span><b style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(order.itemsTotal)}</b></div>
                <div data-testid="order-ustama" style={{ display: "flex", justifyContent: "space-between", padding: "7px 10px", borderTop: `1px solid ${THEME.border}`, fontSize: 12.5, fontWeight: 700,
                  background: (order.ustama || 0) >= 0 ? THEME.amberBg : THEME.roseBg, color: (order.ustama || 0) >= 0 ? THEME.amberText || THEME.amber : THEME.rose }}>
                  <span>{(order.ustama || 0) >= 0 ? "Ustama" : "Chegirma"}</span>
                  <span style={{ fontVariantNumeric: "tabular-nums" }}>{(order.ustama || 0) >= 0 ? fmt(order.ustama || 0) : `−${fmt(-order.ustama)}`}{order.agreementUzs ? ` · ${String(Math.round((Math.abs(order.ustama || 0) / order.agreementUzs) * 1000) / 10).replace(".", ",")}%` : ""}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "7px 10px", borderTop: `1px solid ${THEME.border}`, fontSize: 12.5, fontWeight: 700 }}><span>Kelishilgan narx{order.agreed.cur === "usd" ? ` ($ ${String(order.agreed.amount).replace(".", ",")})` : ""}</span><span style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(order.agreementUzs)}</span></div>
              </>
            )}
            {order.exchangeRate > 0 && (order.items.some((it) => it.cur === "usd") || order.agreed?.cur === "usd") && <div style={{ fontSize: 11.5, color: THEME.muted, padding: "6px 10px", borderTop: `1px solid ${THEME.border}` }}>Kurs: 1 $ = {fmt(order.exchangeRate)} so'm</div>}
          </div>
        )}
        <div style={{ marginTop: 14 }}>
          {row("Menejer", order.manager)}
          {order.place ? row("Joy / obyekt", order.place) : null}
          {order.materialType ? row("Material turi", order.materialType) : null}
          {order.agreementUsd ? row("Kelishuv ($)", usd(order.agreementUsd)) : null}
          {brak > 0 && row("Asl summa", money(order.agreementUzs || 0))}
          {brak > 0 && row("Brak", `−${money(brak)}`)}
          {orderMaterialSum(order, transactions) ? row("Material", money(orderMaterialSum(order, transactions))) : null}
          {row("Qo'shilgan qiymat", money(added), true)}
          {row("Kiritgan", order.createdBy)}
          {order.note ? row("Kommentariya", order.note) : null}
        </div>

        <div style={{ fontSize: 13, fontWeight: 600, margin: "18px 0 8px" }}>To'lovlar va tarix</div>
        <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
          {pays.map((p) => (
            <li key={p.id} style={{ display: "flex", gap: 10, fontSize: 13 }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: THEME.green, marginTop: 6, flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div><b style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{money(p.amount)}</b> <span style={{ color: THEME.muted }}>· {paymentTypeLabel(p.paymentType)}</span></div>
                <div style={{ fontSize: 12, color: THEME.dim }}>{[shortDateUz(p.date), fmtTime(p.createdAt), p.createdBy, p.comment].filter(Boolean).join(" · ")}</div>
              </div>
            </li>
          ))}
          <li style={{ display: "flex", gap: 10, fontSize: 13 }}>
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: THEME.border2, marginTop: 6, flexShrink: 0 }} />
            <div>
              <div>Buyurtma yaratildi</div>
              <div style={{ fontSize: 12, color: THEME.dim }}>{[shortDateUz(order.date), fmtTime(order.createdAt), order.createdBy].filter(Boolean).join(" · ")}</div>
            </div>
          </li>
        </ol>
          </div>
        </details>
      </div>

      {sheet ? (
        <div style={{ position: "relative", padding: "12px 16px calc(12px + env(safe-area-inset-bottom, 0px))", borderTop: `1px solid ${THEME.border}`, display: "flex", gap: 10, background: THEME.card }}>
          <button type="button" onClick={onPayments} data-testid="sheet-pay"
            style={{ flex: 1, height: 50, borderRadius: 14, border: 0, background: THEME.primarySolid, color: "#fff", fontSize: 15.5, fontWeight: 700, fontFamily: "inherit", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, cursor: "pointer" }}>
            <CreditCard size={19} /> To'lov qabul qilish
          </button>
          {onTelegram && (
            <button type="button" onClick={onTelegram} aria-label="Telegram'da yozish" title="Telegram'da yozish" data-testid="sheet-tg" style={sqBtn()}><Send size={19} color="#176FA3" /></button>
          )}
          <button type="button" onClick={() => setMenu((v) => !v)} aria-label="Boshqa amallar" aria-expanded={menu} data-testid="sheet-more" style={sqBtn()}><MoreHorizontal size={20} /></button>
          {menu && (
            <>
              <div onClick={() => setMenu(false)} style={{ position: "fixed", inset: 0, zIndex: 1 }} />
              <div role="menu" data-testid="sheet-menu" style={{ position: "absolute", right: 16, bottom: "calc(100% + 8px)", zIndex: 2, minWidth: 220, padding: 6, borderRadius: 14, background: THEME.card, border: `1px solid ${THEME.border}`, boxShadow: THEME.shadowLg }}>
                {[
                  { k: "invoice", l: "Hisob-faktura", icon: FileText, on: onInvoice },
                  ...(onEdit ? [{ k: "edit", l: "Tahrirlash", icon: Pencil, on: onEdit }] : []),
                  onLabel ? { k: "label", l: "QR yorliq chop etish", icon: QrCode, on: onLabel } : null,
                  phoneHref ? { k: "call", l: `Qo'ng'iroq${phone ? ` · ${phone}` : ""}`, icon: Phone, href: phoneHref } : null,
                  canDelete ? { k: "delete", l: "O'chirish", icon: Trash2, on: onDelete, danger: true } : null,
                ].filter(Boolean).map((a) => {
                  const I = a.icon;
                  const st = { display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 46, padding: "0 12px", border: 0, borderRadius: 10, background: "none", color: a.danger ? THEME.rose : THEME.text, fontSize: 15, fontFamily: "inherit", cursor: "pointer", textDecoration: "none", textAlign: "left" };
                  return a.href
                    ? <a key={a.k} role="menuitem" href={a.href} onClick={() => setMenu(false)} data-testid={`sheet-${a.k}`} style={st}><I size={18} /> {a.l}</a>
                    : <button key={a.k} type="button" role="menuitem" onClick={() => { setMenu(false); a.on?.(); }} data-testid={`sheet-${a.k}`} style={st}><I size={18} /> {a.l}</button>;
                })}
              </div>
            </>
          )}
        </div>
      ) : (
      <div style={{ padding: "12px 18px", borderTop: `1px solid ${THEME.border}`, display: "flex", gap: 8, flexWrap: "wrap" }}>
        {debt <= 0 && <Button variant="ghost" onClick={onPayments} style={{ flex: 1 }}>To'lovlar</Button>}
        <Button variant="ghost" onClick={onInvoice} title="Hisob-faktura" style={{ flex: 1 }}><FileText size={14} /> Faktura</Button>
        {onEdit && <Button variant="ghost" onClick={onEdit} title="Tahrirlash" aria-label="Tahrirlash"><Pencil size={14} /></Button>}
        {canDelete && <Button variant="ghost" onClick={onDelete} title="O'chirish" aria-label="O'chirish"><Trash2 size={14} color={THEME.rose} /></Button>}
      </div>
      )}
    </aside>
  );
  if (!sheet) return aside;
  return (
    <>
      <div className="uvix-order-sheet-backdrop" onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 205, background: "rgba(9,9,11,0.38)", animation: "uvixFadeIn .18s ease" }} />
      {aside}
    </>
  );
}
const sqBtn = () => ({ width: 50, height: 50, flexShrink: 0, borderRadius: 14, border: `1px solid ${THEME.border2}`, background: THEME.card, color: THEME.text, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" });

// Ishlab chiqarish bosqichlari (telefondagi varaqda): Dizayn → Pechat → Tayyor → Topshirildi
function ProdSteps({ order, stage, employees }) {
  const empById = new Map((employees || []).map((e) => [e.id, e]));
  const cur = PROD_STAGES.indexOf(stage);
  const first = (t) => (t?.assigneeId && empById.get(t.assigneeId)?.name?.split(" ")[0]) || "";
  const steps = order.subcategory === "UVONYX" ? [
    { k: "design", l: "Dizayn", sub: first(order.design) },
    { k: "material", l: "Material", sub: "" },
    { k: "printing", l: "Ishlab ch.", sub: first(order.print) },
    { k: "ready", l: "Tayyor", sub: "" },
    { k: "install", l: "O'rnatish", sub: "" },
    { k: "delivered", l: "Topshirildi", sub: "" },
  ] : [
    { k: "design", l: "Dizayn", sub: first(order.design) },
    { k: "printing", l: "Pechat", sub: first(order.print) },
    { k: "ready", l: "Tayyor", sub: "" },
    { k: "delivered", l: "Topshirildi", sub: "" },
  ];
  const hint = stageHint(order, empById);
  return (
    <div data-testid="prod-steps" style={{ display: "flex", alignItems: "flex-start", marginTop: 12 }}>
      {steps.map((s, i) => {
        const idx = PROD_STAGES.indexOf(s.k);
        const done = cur > idx, now = cur === idx;
        const c = prodColors(s.k);
        const lineDone = cur > idx;
        return (
          <div key={s.k} data-step={s.k} data-state={done ? "done" : now ? "now" : "todo"} style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center" }}>
              <span style={{ width: 24, height: 24, borderRadius: "50%", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
                background: done ? THEME.greenSolid : now ? c.bg : "transparent", border: done ? 0 : `2px solid ${now ? c.color : THEME.border2}`, color: done ? "#fff" : c.color }}>
                {done ? <Check size={14} strokeWidth={3} /> : now ? <span style={{ width: 8, height: 8, borderRadius: "50%", background: c.color }} /> : null}
              </span>
              {i < steps.length - 1 && <span style={{ flex: 1, height: 2, margin: "0 4px", borderRadius: 1, background: lineDone ? THEME.green : THEME.border2 }} />}
            </div>
            <div style={{ fontSize: 12.5, fontWeight: now ? 700 : 600, marginTop: 6, color: done || now ? THEME.text : THEME.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", paddingRight: 4 }}>{s.l}</div>
            <div style={{ fontSize: 11.5, lineHeight: 1.3, color: THEME.dim, overflowWrap: "anywhere", paddingRight: 4 }}>{now && hint ? hint : s.sub || (done ? "✓" : "—")}</div>
          </div>
        );
      })}
    </div>
  );
}

function Tag({ children }) {
  return <span style={{ display: "inline-flex", alignItems: "center", height: 22, padding: "0 8px", borderRadius: 6, fontSize: 12, fontWeight: 600, background: THEME.chip, color: THEME.mutedDark }}>{children}</span>;
}

