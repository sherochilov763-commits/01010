// CashTemplatesCard.jsx — 183: Sozlamalar → Integratsiyalar → «Kassa boti — shablonlar».
// Botdagi «➖ Rasxod» / «➕ Prixod» tugmalarida chiqadigan tez yozuvlar; summa berilsa — 1 bosishda yoziladi.
// confirmOver — shu summadan katta yozuv botda «✓ Saqlash» bilan tasdiqlanadi (0 — hech qachon).
import { useEffect, useState } from "react";
import { Plus, Trash2, Wallet } from "lucide-react";
import { Button, Card, getInputStyle } from "../../components/ui.jsx";
import { fetchCashTemplates, saveCashTemplates } from "../../storage.js";
import { fmt } from "../../lib/format.js";
import { THEME } from "../../theme.js";

const num = (v) => Number(String(v || "").replace(/[^\d]/g, "")) || 0;

export function CashTemplatesCard({ categories = {} }) {
  const [cfg, setCfg] = useState(null);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);
  useEffect(() => { fetchCashTemplates().then(setCfg).catch((e) => setErr(e.message)); }, []);
  if (!cfg) return <Card data-testid="cash-tpl-card"><div style={{ fontSize: 13, color: err ? THEME.rose : THEME.muted }}>{err || "Yuklanmoqda…"}</div></Card>;
  const cats = Object.keys(categories || {}).filter((c) => c !== "Shaxsiy");
  const set = (i, patch) => { setSaved(false); setCfg({ ...cfg, items: cfg.items.map((t, j) => (j === i ? { ...t, ...patch } : t)) }); };
  const save = async (next = cfg) => { setErr(""); try { setCfg(await saveCashTemplates({ items: next.items, confirmOver: next.confirmOver })); setSaved(true); } catch (e) { setErr(e.message); } };
  const inp = { ...getInputStyle(), padding: "6px 8px", fontSize: 13 };
  const sorted = cfg.items.map((t, i) => ({ t, i }));
  return (
    <Card data-testid="cash-tpl-card">
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}><Wallet size={15} /><b style={{ fontSize: 13.5 }}>Kassa boti — tez yozuvlar (shablonlar)</b></div>
      <div style={{ fontSize: 12.5, color: THEME.muted, lineHeight: 1.5, marginBottom: 10 }}>
        Botning pastidagi <b style={{ color: THEME.text }}>➖ Rasxod · ➕ Prixod · 💵 Kassa</b> tugmalarida chiqadi. Summasi bor shablon 1 bosishda yoziladi, summasiz — faqat summa so'raladi.
        Yozuv darhol saqlanadi, ostida «↩ Bekor» (5 daqiqa). Bot bir xil xarajatni 3 marta ko'rsa, o'zi shablon taklif qiladi.
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {sorted.map(({ t, i }) => (
          <div key={t.id} data-tpl={t.id} style={{ display: "grid", gridTemplateColumns: "46px minmax(90px,1.2fr) 92px minmax(110px,1.3fr) minmax(90px,1fr) 104px 34px", gap: 6, alignItems: "center" }} className="uvix-tpl-row">
            <input value={t.emoji} onChange={(e) => set(i, { emoji: e.target.value.slice(0, 4) })} aria-label="Belgi" style={{ ...inp, textAlign: "center" }} />
            <input value={t.name} onChange={(e) => set(i, { name: e.target.value.slice(0, 24) })} aria-label="Nomi" placeholder="Nomi" style={inp} data-testid="tpl-name" />
            <select value={t.kind} onChange={(e) => set(i, { kind: e.target.value })} aria-label="Turi" style={inp}>
              <option value="out">Rasxod</option><option value="in">Prixod</option>
            </select>
            {t.kind === "out" ? (
              <select value={t.category} onChange={(e) => set(i, { category: e.target.value, subcategory: (categories[e.target.value] || [])[0] || e.target.value })} aria-label="Turkum" style={inp}>
                {!cats.includes(t.category) && <option value={t.category}>{t.category || "—"}</option>}
                {cats.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            ) : <span style={{ fontSize: 12, color: THEME.muted }}>Boshqa kirim</span>}
            {t.kind === "out" ? (
              <select value={t.subcategory} onChange={(e) => set(i, { subcategory: e.target.value })} aria-label="Bo'lim" style={inp}>
                {!(categories[t.category] || []).includes(t.subcategory) && <option value={t.subcategory}>{t.subcategory || "—"}</option>}
                {(categories[t.category] || []).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            ) : <span />}
            <input value={t.amount ? fmt(t.amount) : ""} onChange={(e) => set(i, { amount: num(e.target.value) || null })} placeholder="so'raladi" inputMode="numeric" aria-label="Summa" style={{ ...inp, textAlign: "right" }} data-testid="tpl-amount" />
            <button type="button" aria-label="O'chirish" title={`O'chirish${cfg.use?.[t.id] ? ` · ${cfg.use[t.id]} marta ishlatilgan` : ""}`} onClick={() => { setSaved(false); setCfg({ ...cfg, items: cfg.items.filter((_, j) => j !== i) }); }}
              style={{ border: 0, background: "none", color: THEME.muted, cursor: "pointer", display: "grid", placeItems: "center" }}><Trash2 size={15} /></button>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        <Button variant="ghost" data-testid="tpl-add" onClick={() => { setSaved(false); setCfg({ ...cfg, items: [...cfg.items, { id: `t${Date.now().toString(36)}`, emoji: "🔖", name: "", kind: "out", category: cats[0] || "Boshqa", subcategory: (categories[cats[0]] || [])[0] || "Boshqa", amount: null }] }); }}>
          <Plus size={14} /> Shablon qo'shish
        </Button>
        <span style={{ flex: 1 }} />
        <label style={{ fontSize: 12.5, color: THEME.muted, display: "inline-flex", alignItems: "center", gap: 6 }}>
          Tasdiq so'ralsin:
          <input value={cfg.confirmOver ? fmt(cfg.confirmOver) : "0"} onChange={(e) => { setSaved(false); setCfg({ ...cfg, confirmOver: num(e.target.value) }); }} inputMode="numeric" data-testid="tpl-limit" style={{ ...inp, width: 120, textAlign: "right" }} />
          so'mdan katta
        </label>
        <Button data-testid="tpl-save" onClick={() => save()}>{saved ? "✓ Saqlandi" : "Saqlash"}</Button>
      </div>
      {err && <div style={{ fontSize: 12.5, color: THEME.rose, marginTop: 8 }}>{err}</div>}
      <style>{"@media (max-width: 720px){.uvix-tpl-row{grid-template-columns:42px minmax(0,1fr) 96px 30px !important}.uvix-tpl-row>select{grid-column:span 2}}"}</style>
    </Card>
  );
}
