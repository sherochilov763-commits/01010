import { useEffect, useMemo, useState } from "react";
import { Droplet, Plus, Search, X } from "lucide-react";
import { guessPaintItem, loadPaintItems } from "../../lib/paintStore.js";
import { Button, Field, Modal, PaymentTypeSelector, getIconBtn, getInputStyle } from "../../components/ui.jsx";
import { fmt, todayStr, uid } from "../../lib/format.js";
import { THEME } from "../../theme.js";
import { LINE_META, lineColor, useLine } from "../../lib/lines.js";
import { useExpenseRules } from "../../lib/expenseRules.js";
import { useLateEntry } from "../kassa/MonthClose.jsx";

/* ---------------- RASXOD FORMASI (faqat chiqim uchun) ---------------- */
export function TransactionForm({ initial, preset, currentUser, categories, orders, employees, onAddCategory, onAddSubcategory, onClose, onSave, allowSplit = false }) {
  const catNames = categories ? Object.keys(categories) : [];
  // preset — boshqa joydan ochilganda boshlang'ich qiymatlar (bo'yoq ombori, ovozli yordamchi)
  const [date, setDate] = useState(initial?.date || preset?.date || todayStr());
  const [category, setCategory] = useState(initial?.category || (preset?.category && catNames.includes(preset.category) ? preset.category : catNames[0]) || "");
  const [subcategory, setSubcategory] = useState(initial?.subcategory || (preset?.category && categories?.[preset.category] ? preset.subcategory || categories[preset.category][0] : (categories?.[catNames[0]] || [])[0]) || "");
  const [amountStr, setAmountStr] = useState(initial ? fmt(initial.amount) : preset?.amount ? fmt(preset.amount) : "");
  const [paymentType, setPaymentType] = useState(initial?.paymentType || preset?.paymentType || "karta");
  const [note, setNote] = useState(initial?.note || preset?.note || "");
  // Kimga tegishli: joriy yo'nalish yoki «Umumiy» (ikkalasiga — oylik tushum ulushiga qarab bo'linadi)
  const curLine = useLine();
  const rules = useExpenseRules();
  // Umumiy rasxod qaysi yo'nalish kassasidan to'langan (kassa qoldig'i uchun; foyda — ulush bo'yicha)
  const [paidFrom, setPaidFrom] = useState(initial?.paidFrom === "UVONYX" ? "UVONYX" : "UVIXPRINT");
  // Xodim — har doim o'z yo'nalishi (umumiy rasxodni faqat rahbar kiritadi); rahbar — tanlaydi
  const [txLineSel, setTxLineSel] = useState(curLine.line !== "all" ? curLine.line : initial?.line || preset?.line || (!initial && ["UVIXPRINT", "UVONYX", "common"].includes(rules.categoryLines[category]) ? rules.categoryLines[category] : "common"));
  const lineOptions = [...new Set([...(curLine.line === "all" ? ["UVIXPRINT", "UVONYX"] : [curLine.line]), ...(initial?.line && initial.line !== "common" ? [initial.line] : []), "common"])];
  const [error, setError] = useState("");
  const late = useLateEntry(currentUser?.role === "admin", setError);
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [newSubOpen, setNewSubOpen] = useState(false);
  const [newSubName, setNewSubName] = useState("");
  const [linkedOrderId, setLinkedOrderId] = useState(initial?.relatedOrderId || "");
  const [orderQuery, setOrderQuery] = useState(() => {
    if (initial?.relatedOrderId) {
      const found = (orders || []).find((o) => o.id === initial.relatedOrderId);
      if (found) return `${found.customer} (${found.orderNumber})`;
    }
    return "";
  });
  const [showOrderSuggestions, setShowOrderSuggestions] = useState(false);

  const isBrak = category === "Brak";
  // 137-eskiz: «Material» — qaysi buyurtma(lar) uchun (ixtiyoriy). Bo'lib yozilsa — har buyurtmaga alohida rasxod,
  // qolgan qismi — umumiy (zaxiraga). Faqat yangi rasxodda (tahrirda — bitta yozuv).
  const isMaterial = category === "Material";
  const splitOn = allowSplit && !initial && isMaterial;
  const [alloc, setAlloc] = useState([]); // [{ key, orderId, amountStr }]
  const openOrders = useMemo(() => (orders || []).filter((o) => o && !o.deletedAt).slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).slice(0, 300), [orders]);
  const isPaint = category === "Kraska";
  // Oylik/avans: qaysi xodimniki. Xodim yo'nalishi rasxodga o'tadi; «Umumiy» xodim — bajargan ishi bo'yicha bo'linadi.
  const isStaff = category === "Xodimlar";
  const [employeeId, setEmployeeId] = useState(initial?.employeeId || preset?.employeeId || "");
  const staffList = (employees || []).filter((e) => e.role !== "admin");
  const pickEmployee = (id) => {
    setEmployeeId(id);
    const e = staffList.find((x) => x.id === id);
    if (e) setTxLineSel(e.line === "common" ? "common" : e.line === "UVONYX" ? "UVONYX" : "UVIXPRINT");
  };
  const empCommon = staffList.find((x) => x.id === employeeId)?.line === "common";
  // Bo'yoq omboriga kirim: qaysi bo'yoqdan necha litr olindi (bitta to'lovda bir nechta bo'yoq bo'lishi mumkin)
  const [paintItems, setPaintItems] = useState(null);
  const [paintLines, setPaintLines] = useState(() => (initial?.paintLines || []).map((l) => ({ itemId: l.itemId, liters: String(l.liters).replace(".", ",") })));
  useEffect(() => {
    if (!isPaint || paintItems) return;
    loadPaintItems().then((items) => {
      setPaintItems(items.filter((i) => i.active));
      setPaintLines((cur) => (cur.length ? cur : [{ itemId: guessPaintItem(subcategory, items), liters: "" }]));
    }).catch(() => setPaintItems([]));
  }, [isPaint, paintItems, subcategory]);
  useEffect(() => {
    // subkategoriya o'zgarsa — bitta bo'sh qatordagi bo'yoqni moslab qo'yamiz
    if (!paintItems) return;
    setPaintLines((cur) => (cur.length === 1 && !cur[0].liters ? [{ ...cur[0], itemId: guessPaintItem(subcategory, paintItems) || cur[0].itemId }] : cur));
  }, [subcategory, paintItems]);
  const setPaintLine = (i, k, v) => setPaintLines((cur) => cur.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const orderSuggestions = orderQuery.trim()
    ? (orders || []).filter((o) =>
        (o.customer || "").toLowerCase().includes(orderQuery.trim().toLowerCase()) ||
        (o.orderNumber || "").toLowerCase().includes(orderQuery.trim().toLowerCase())
      ).slice(0, 8)
    : (orders || []).slice(0, 8);
  function pickOrder(o) {
    setLinkedOrderId(o.id);
    setOrderQuery(`${o.customer} (${o.orderNumber})`);
    setShowOrderSuggestions(false);
  }

  function handleAmountChange(e) {
    const digits = e.target.value.replace(/\D/g, "");
    setAmountStr(digits ? fmt(parseInt(digits, 10)) : "");
  }
  function handleCategoryChange(cat) {
    setCategory(cat);
    setSubcategory((categories[cat] || [])[0] || "");
    // Kategoriyaning standart yo'nalishi (rahbar sozlagan) — faqat tavsiya, o'zgartirish mumkin
    const def = rules.categoryLines[cat];
    if (curLine.line === "all" && ["UVIXPRINT", "UVONYX", "common"].includes(def)) setTxLineSel(def);
  }
  function submitNewCategory() {
    const clean = newCatName.trim();
    if (!clean) return;
    if (catNames.includes(clean)) { setCategory(clean); setSubcategory((categories[clean] || [])[0] || ""); }
    else {
      onAddCategory(clean);
      setCategory(clean);
      setSubcategory("Umumiy");
    }
    setNewCatName("");
    setNewCatOpen(false);
  }
  function submitNewSubcategory() {
    const clean = newSubName.trim();
    if (!clean || !category) return;
    const existing = categories[category] || [];
    if (!existing.includes(clean)) onAddSubcategory(category, clean);
    setSubcategory(clean);
    setNewSubName("");
    setNewSubOpen(false);
  }

  function submit() {
    if (!date) return setError("Sanani tanlang");
    const amount = parseInt(amountStr.replace(/\s/g, ""), 10);
    if (!amount || amount <= 0) return setError("Summani to'g'ri kiriting (0 dan katta)");
    if (!category) return setError("Kategoriyani tanlang");
    if (isBrak && !linkedOrderId) return setError("Brak qaysi buyurtmaga tegishli ekanini tanlang");
    let cleanPaint = [];
    if (isPaint) {
      for (const l of paintLines) {
        const liters = Number(String(l.liters || "").replace(",", "."));
        if (!l.itemId && !l.liters) continue;
        if (!l.itemId) return setError("Bo'yoq omboriga: qaysi bo'yoq ekanini tanlang");
        if (!liters || liters <= 0 || liters > 5000) return setError("Bo'yoq omboriga: litrni to'g'ri kiriting");
        cleanPaint.push({ itemId: l.itemId, liters: Math.round(liters * 100) / 100 });
      }
    }
    const tx = {
      id: initial?.id || uid(),
      type: "chiqim",
      date,
      amount,
      paymentType,
      note: note.trim(),
      createdBy: initial?.createdBy || currentUser.name,
      createdAt: initial?.createdAt || new Date().toISOString(),
      category,
      subcategory,
      relatedOrderId: isBrak ? linkedOrderId : (initial?.relatedOrderId || undefined),
      // Brak — yo'nalishni buyurtmadan oladi
      line: isBrak ? undefined : txLineSel,
      paidFrom: !isBrak && txLineSel === "common" ? paidFrom : undefined,
      employeeId: isStaff && employeeId ? employeeId : undefined,
      ...(cleanPaint.length ? { paintLines: cleanPaint } : {}),
    };
    if (splitOn) {
      const parts = alloc.map((a) => ({ orderId: a.orderId, amount: parseInt(String(a.amountStr || "").replace(/\s/g, ""), 10) || 0 })).filter((a) => a.orderId || a.amount);
      if (parts.length) {
        if (parts.some((a) => !a.orderId)) return setError("Har qatorda buyurtmani tanlang");
        if (parts.some((a) => a.amount <= 0)) return setError("Har buyurtmaga summani kiriting");
        if (new Set(parts.map((a) => a.orderId)).size !== parts.length) return setError("Bitta buyurtma ikki marta tanlangan");
        const used = parts.reduce((s2, a) => s2 + a.amount, 0);
        if (used > amount) return setError(`Taqsimlangan summa (${fmt(used)}) jami summadan (${fmt(amount)}) ko'p`);
        const list = parts.map((a) => {
          const o = openOrders.find((x) => x.id === a.orderId);
          return { ...tx, id: uid(), amount: a.amount, relatedOrderId: a.orderId, line: undefined, paidFrom: undefined, note: [tx.note, o ? `Buyurtma ${o.orderNumber}` : ""].filter(Boolean).join(" · ") };
        });
        if (amount - used > 0) list.push({ ...tx, id: uid(), amount: amount - used, note: [tx.note, "umumiy (zaxiraga)"].filter(Boolean).join(" · ") });
        return late.ask(date, (d) => onSave(list.map((t) => ({ ...t, date: d }))));
      }
    }
    if (initial && initial.date === date && currentUser?.role === "admin") return onSave(tx); // tahrir: sanasi o'zgarmadi — o'z oyida qoladi
    late.ask(date, (d) => onSave({ ...tx, date: d }));
  }

  if (late.modal) return late.modal;
  return (
    <Modal title={(initial ? "Tahrirlash" : "Yangi") + " rasxod"} onClose={onClose}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Field label="Sana">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={getInputStyle()} />
        </Field>
        {isStaff && curLine.line === "all" && staffList.length > 0 && (
          <Field label="Xodim (ixtiyoriy)">
            <select value={employeeId} onChange={(e) => pickEmployee(e.target.value)} style={getInputStyle()} data-testid="tx-employee">
              <option value="">— Tanlanmagan</option>
              {staffList.map((e) => <option key={e.id} value={e.id}>{e.name}{e.line === "common" ? " · Umumiy" : e.line === "UVONYX" ? " · UVONYX" : " · UVIXPRINT"}</option>)}
            </select>
            {empCommon && txLineSel === "common" && <div style={{ fontSize: 11.5, color: THEME.muted, marginTop: 4 }}>Umumiy xodim: oylik yo'nalishlarga shu oyda bajargan vazifalari nisbatida bo'linadi (vazifa bo'lmasa — tushum ulushi).</div>}
          </Field>
        )}
        {!isBrak && curLine.line === "all" && (
          <Field label="Kimga tegishli">
            <div role="group" aria-label="Kimga tegishli" data-testid="tx-line" style={{ display: "flex", gap: 4, background: THEME.surface, borderRadius: 11, padding: 3 }}>
              {lineOptions.map((v) => {
                const on = txLineSel === v;
                const c = v === "common" ? THEME.text : lineColor(v, THEME.isDark);
                return (
                  <button key={v} type="button" onClick={() => setTxLineSel(v)} aria-pressed={on} data-line={v}
                    style={{ flex: 1, minHeight: 36, borderRadius: 9, border: 0, cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: 700, padding: "4px 6px",
                      background: on ? THEME.card : "transparent", color: on ? c : THEME.muted, boxShadow: on ? THEME.shadowSm : "none" }}>
                    {v === "common" ? "Umumiy (ikkalasi)" : curLine.line === "all" ? LINE_META[v].name : `Faqat ${LINE_META[v].name}`}
                  </button>
                );
              })}
            </div>
            {txLineSel === "common" && <div style={{ fontSize: 11.5, color: THEME.muted, marginTop: 4 }}>Ijara, svet, internet kabi — yo'nalishlarga oylik tushum ulushiga qarab bo'linadi.</div>}
            {txLineSel === "common" && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 12.5, color: THEME.muted }}>Qaysi kassadan to'landi:</span>
                <div role="group" aria-label="Qaysi kassadan" data-testid="tx-paid-from" style={{ display: "flex", gap: 4 }}>
                  {["UVIXPRINT", "UVONYX"].map((l) => (
                    <button key={l} type="button" onClick={() => setPaidFrom(l)} aria-pressed={paidFrom === l} data-line={l}
                      style={{ height: 30, padding: "0 10px", borderRadius: 8, cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 700, border: `1.5px solid ${paidFrom === l ? lineColor(l, THEME.isDark) : THEME.border}`, background: THEME.card, color: paidFrom === l ? lineColor(l, THEME.isDark) : THEME.muted }}>{LINE_META[l].name}</button>
                  ))}
                </div>
              </div>
            )}
          </Field>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Field label="Kategoriya">
            <div style={{ display: "flex", gap: 6 }}>
              <select value={category} onChange={(e) => handleCategoryChange(e.target.value)} style={getInputStyle()}>
                {catNames.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <button type="button" onClick={() => setNewCatOpen((v) => !v)} title="Yangi kategoriya" style={{ ...getIconBtn(), flexShrink: 0, padding: "0 10px" }}>
                <Plus size={14} />
              </button>
            </div>
            {newCatOpen && (
              <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                <input
                  autoFocus
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), submitNewCategory())}
                  placeholder="Yangi kategoriya nomi"
                  style={{ ...getInputStyle(), fontSize: 12.5 }}
                />
                <Button type="button" onClick={submitNewCategory} style={{ padding: "8px 12px", fontSize: 12 }}>Qo'shish</Button>
              </div>
            )}
          </Field>
          <Field label="Subkategoriya">
            <div style={{ display: "flex", gap: 6 }}>
              <select value={subcategory} onChange={(e) => setSubcategory(e.target.value)} style={getInputStyle()}>
                {(categories[category] || []).map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <button type="button" onClick={() => setNewSubOpen((v) => !v)} title="Yangi subkategoriya" style={{ ...getIconBtn(), flexShrink: 0, padding: "0 10px" }}>
                <Plus size={14} />
              </button>
            </div>
            {newSubOpen && (
              <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                <input
                  autoFocus
                  value={newSubName}
                  onChange={(e) => setNewSubName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), submitNewSubcategory())}
                  placeholder="Yangi subkategoriya nomi"
                  style={{ ...getInputStyle(), fontSize: 12.5 }}
                />
                <Button type="button" onClick={submitNewSubcategory} style={{ padding: "8px 12px", fontSize: 12 }}>Qo'shish</Button>
              </div>
            )}
          </Field>
        </div>
        {splitOn && (() => {
          const total = parseInt(String(amountStr || "").replace(/\s/g, ""), 10) || 0;
          const used = alloc.reduce((s2, a) => s2 + (parseInt(String(a.amountStr || "").replace(/\s/g, ""), 10) || 0), 0);
          const setRow = (key, patch) => setAlloc((cur) => cur.map((a) => (a.key === key ? { ...a, ...patch } : a)));
          return (
            <Field label="Qaysi buyurtma uchun? (ixtiyoriy)">
              <div data-testid="tx-split" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {alloc.map((a) => (
                  <div key={a.key} data-split-row="" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <select value={a.orderId} onChange={(e) => setRow(a.key, { orderId: e.target.value })} style={{ ...getInputStyle(), flex: 1, minWidth: 0 }} data-testid="split-order">
                      <option value="">— Buyurtma tanlang</option>
                      {openOrders.map((o) => <option key={o.id} value={o.id}>{o.orderNumber} · {o.customer}{o.title ? ` · ${o.title}` : ""}</option>)}
                    </select>
                    <input value={a.amountStr ? fmt(parseInt(String(a.amountStr).replace(/\s/g, ""), 10) || 0) : ""} inputMode="numeric" placeholder="Summa" data-testid="split-amount"
                      onChange={(e) => setRow(a.key, { amountStr: e.target.value.replace(/[^\d]/g, "") })} style={{ ...getInputStyle(), width: 130, textAlign: "right" }} />
                    <button type="button" aria-label="Olib tashlash" onClick={() => setAlloc((cur) => cur.filter((x) => x.key !== a.key))} style={{ ...getIconBtn(), flexShrink: 0 }}><X size={14} /></button>
                  </div>
                ))}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" data-testid="split-add" onClick={() => setAlloc((cur) => [...cur, { key: uid(), orderId: "", amountStr: cur.length ? "" : String(Math.max(0, total - used) || "") }])}
                    style={{ border: 0, background: "none", color: THEME.blue, fontWeight: 600, fontSize: 13, cursor: "pointer", padding: 0, display: "inline-flex", alignItems: "center", gap: 4, fontFamily: "inherit" }}><Plus size={14} />{alloc.length ? "Yana buyurtma" : "Buyurtmaga bog'lash"}</button>
                  {alloc.length > 0 && (
                    <span data-testid="split-sum" style={{ fontSize: 12.5, fontWeight: 600, color: used > total ? THEME.rose : used === total ? THEME.green : THEME.muted }}>
                      Taqsimlandi: {fmt(used)} / {fmt(total)}{used < total ? ` · qolgani ${fmt(total - used)} — umumiy` : ""}
                    </span>
                  )}
                </div>
                {alloc.length === 0 && <div style={{ fontSize: 12, color: THEME.muted }}>Bog'lanmasa — umumiy (zaxiraga) yoziladi. Bir nechta buyurtmaga bo'lib yozish mumkin.</div>}
              </div>
            </Field>
          );
        })()}
        {isBrak && (
          <Field label="Qaysi buyurtmaga tegishli?">
            <div style={{ position: "relative" }}>
              <Search size={14} style={{ position: "absolute", left: 10, top: 12, color: THEME.muted }} />
              <input
                value={orderQuery}
                onChange={(e) => { setOrderQuery(e.target.value); setLinkedOrderId(""); setShowOrderSuggestions(true); }}
                onFocus={() => setShowOrderSuggestions(true)}
                onBlur={() => setTimeout(() => setShowOrderSuggestions(false), 150)}
                placeholder="Mijoz yoki buyurtma № bo'yicha qidiring..."
                style={{ ...getInputStyle(), paddingLeft: 30, borderColor: linkedOrderId ? THEME.violet : undefined }}
              />
              {showOrderSuggestions && orderSuggestions.length > 0 && (
                <div style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 11, boxShadow: THEME.shadowLg, zIndex: 20, maxHeight: 200, overflowY: "auto", padding: 4 }} className="uvix-scroll">
                  {orderSuggestions.map((o) => (
                    <button
                      key={o.id}
                      onMouseDown={() => pickOrder(o)}
                      type="button"
                      style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, background: "none", border: "none", borderRadius: 8, padding: "8px 10px", cursor: "pointer", textAlign: "left" }}
                      className="uvix-row"
                    >
                      <span style={{ fontSize: 13, fontWeight: 600 }}>{o.customer}</span>
                      <span style={{ fontSize: 11.5, color: THEME.muted }}>{o.orderNumber}</span>
                    </button>
                  ))}
                </div>
              )}
              {showOrderSuggestions && orderQuery.trim() && orderSuggestions.length === 0 && (
                <div style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: 11, padding: "10px 14px", fontSize: 12, color: THEME.muted, zIndex: 20 }}>
                  Buyurtma topilmadi
                </div>
              )}
            </div>
            <div style={{ fontSize: 11, color: THEME.muted, marginTop: 4 }}>
              Bu summa shu buyurtmaning "Qo'shilgan qiymat" hisobidan avtomatik ayiriladi va buyurtmalar ro'yxatida ko'rsatiladi.
            </div>
          </Field>
        )}
        {isPaint && (
          <div data-testid="paint-intake" style={{ border: `1px solid ${THEME.border}`, borderRadius: 12, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700 }}>
              <Droplet size={15} style={{ color: THEME.violet }} /> Bo'yoq omboriga kirim
              <span style={{ fontWeight: 500, color: THEME.muted, fontSize: 11.5 }}>(qoldiqqa qo'shiladi)</span>
            </div>
            {paintItems == null ? <div style={{ fontSize: 12, color: THEME.muted }}>Yuklanmoqda…</div> : paintLines.map((l, i) => (
              <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 96px 30px", gap: 6, alignItems: "center" }}>
                <select value={l.itemId} onChange={(e) => setPaintLine(i, "itemId", e.target.value)} style={getInputStyle()} data-paintline-item={i}>
                  <option value="">— bo'yoqni tanlang —</option>
                  {paintItems.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
                </select>
                <div style={{ position: "relative" }}>
                  <input value={l.liters} onChange={(e) => setPaintLine(i, "liters", e.target.value.replace(/[^\d.,]/g, ""))} inputMode="decimal" placeholder="0" data-paintline-liters={i}
                    style={{ ...getInputStyle(), paddingRight: 22, textAlign: "right", fontWeight: 700 }} />
                  <span style={{ position: "absolute", right: 9, top: "50%", transform: "translateY(-50%)", fontSize: 12, color: THEME.muted }}>L</span>
                </div>
                <button type="button" onClick={() => setPaintLines((cur) => cur.filter((_, j) => j !== i))} title="Olib tashlash" style={{ ...getIconBtn(), padding: 0, width: 30, height: 30, display: "inline-flex", alignItems: "center", justifyContent: "center" }}><X size={13} /></button>
              </div>
            ))}
            {paintItems != null && (
              <button type="button" onClick={() => setPaintLines((cur) => [...cur, { itemId: "", liters: "" }])} style={{ alignSelf: "flex-start", border: 0, background: "none", color: THEME.violet, fontWeight: 700, fontSize: 12.5, cursor: "pointer", padding: 0, display: "inline-flex", alignItems: "center", gap: 4, fontFamily: "inherit" }}>
                <Plus size={13} /> Yana bo'yoq
              </button>
            )}
            <div style={{ fontSize: 11, color: THEME.muted }}>Omborga tegishli bo'lmasa (masalan, boshqa xarajat) — qatorni olib tashlang.</div>
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Field label="Summa (so'm)">
            <input value={amountStr} onChange={handleAmountChange} placeholder="0" inputMode="numeric" style={{ ...getInputStyle(), fontSize: 17, fontWeight: 700 }} />
          </Field>
          <Field label="To'lov turi">
            <PaymentTypeSelector value={paymentType} onChange={setPaymentType} />
          </Field>
        </div>
        <Field label="Izoh">
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Qo'shimcha izoh (ixtiyoriy)" style={{ ...getInputStyle(), resize: "vertical" }} />
        </Field>
        {error && <div style={{ color: THEME.rose, fontSize: 12.5 }}>{error}</div>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 4 }}>
          <Button variant="ghost" onClick={onClose}>Bekor qilish</Button>
          <Button onClick={submit}>Saqlash</Button>
        </div>
      </div>
    </Modal>
  );
}
