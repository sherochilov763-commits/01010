// RipImportModal.jsx — «RIP hisobotini yuklash»: RIP kompyuteridagi UVIX RIP Arxiv dasturi chiqargan Excel fayl.
// 1) fayl tanlanadi → brauzer o'qiydi; 2) server bilan solishtiriladi: yangi / avval yuklangan / Qayta RIP gumoni;
// 3) «N ta faylni yuklash» — qatorlar kichik rasmlari bilan 20 tadan yuboriladi. Avval yuklangan ish ikki marta qo'shilmaydi,
// hech narsa o'chirilmaydi.
import { useEffect, useRef, useState } from "react";
import { FileSpreadsheet, X } from "lucide-react";
import { THEME } from "../../theme.js";
import { useIsMobile } from "../../components/ui.jsx";
import { addRipRows, checkRipRows, finishRipImport, startRipImport } from "../../storage.js";
import { parseRipExcel, thumbOf } from "./ripExcel.js";
import { ddmm } from "./ripLib.js";

const BATCH = 20;
const MON3 = ["yan", "fev", "mar", "apr", "may", "iyun", "iyul", "avg", "sen", "okt", "noy", "dek"];
const span = (a, b) => {
  if (!a) return "—";
  const fa = `${Number(a.slice(8, 10))}-${MON3[Number(a.slice(5, 7)) - 1]}`, fb = `${Number(b.slice(8, 10))}-${MON3[Number(b.slice(5, 7)) - 1]}`;
  return a.slice(0, 10) === b.slice(0, 10) ? fa : `${fa} – ${fb}`;
};

export function RipImportModal({ onClose, onDone }) {
  const phone = useIsMobile();
  const [file, setFile] = useState(null);
  const [parsed, setParsed] = useState(null);
  const [states, setStates] = useState(null);
  const [stage, setStage] = useState("pick"); // pick | read | ready | send | done
  const [prog, setProg] = useState(0);
  const [err, setErr] = useState("");
  const [result, setResult] = useState(null);
  const input = useRef(null);
  useEffect(() => { const k = (e) => e.key === "Escape" && stage !== "send" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose, stage]);

  async function choose(f) {
    if (!f) return;
    setFile(f); setErr(""); setParsed(null); setStates(null); setStage("read");
    try {
      const p = await parseRipExcel(f);
      if (!p.jobs.length) throw new Error("Faylda PRN ishlar topilmadi. Bu UVIX RIP Arxiv dasturining «RIP hisobot» fayli ekanini tekshiring.");
      const st = await checkRipRows(p.jobs.map(({ name, at, w, h }) => ({ name, at, w, h })));
      setParsed(p); setStates(st); setStage("ready");
    } catch (e) { setErr(e.message || "Faylni o'qib bo'lmadi"); setStage("pick"); }
  }
  const fresh = parsed ? parsed.jobs.filter((_, i) => states?.[i]?.state === "new") : [];
  const dup = states ? states.filter((s) => s.state === "dup").length : 0;
  const qayta = states ? states.filter((s) => s.state === "new" && s.qayta).length : 0;

  async function send() {
    if (!fresh.length) return;
    setStage("send"); setProg(0); setErr("");
    try {
      const { importId } = await startRipImport({ file: file?.name || "", from: parsed.from, to: parsed.to, total: parsed.jobs.length });
      for (let i = 0; i < fresh.length; i += BATCH) {
        const part = fresh.slice(i, i + BATCH);
        const rows = await Promise.all(part.map(async (j) => ({ name: j.name, at: j.at, w: j.w, h: j.h, dpi: j.dpi, note: j.note, thumb: await thumbOf(j.img) })));
        await addRipRows(importId, rows);
        setProg(Math.min(fresh.length, i + BATCH));
      }
      const r = await finishRipImport(importId);
      setResult(r); setStage("done");
      onDone?.(r);
    } catch (e) { setErr(e.message || "Yuklashda xato — qayta urinib ko'ring (yuklangani qoladi, takrorlanmaydi)"); setStage("ready"); }
  }

  const sample = parsed ? parsed.jobs.map((j, i) => ({ j, s: states?.[i] })).slice(-6).reverse() : [];
  const tag = (s) => {
    if (!s || s.state === "bad") return <span style={tg(THEME.chip, THEME.muted)}>O'qilmadi</span>;
    if (s.state === "dup") return <span style={tg(THEME.chip, THEME.muted)}>Oldin yuklangan</span>;
    if (s.qayta) return <span style={tg("#F1EBFC", "#6D28D9")}>Qayta RIP?</span>;
    return <span style={tg(THEME.violetSoft, THEME.violet)}>Yangi</span>;
  };
  const met = (label, value, tone) => (
    <div style={{ border: `1px solid ${tone ? tone[2] : THEME.border}`, background: tone ? tone[0] : THEME.card, borderRadius: 12, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 2 }}>
      <span style={{ fontSize: 12.5, color: tone ? tone[1] : THEME.muted, fontWeight: 500 }}>{label}</span>
      <b style={{ color: tone ? tone[1] : THEME.text, fontVariantNumeric: "tabular-nums" }}>{value}</b>
    </div>
  );
  const btn = { height: 36, border: `1px solid ${THEME.border}`, background: THEME.card, color: THEME.text, borderRadius: 10, padding: "0 12px", fontSize: 13, fontWeight: 500, cursor: "pointer" };

  return (
    <div role="presentation" onClick={() => stage !== "send" && onClose()} style={{ position: "fixed", inset: 0, background: THEME.isDark ? "rgba(0,0,0,0.6)" : "rgba(9,9,11,0.42)", zIndex: 320, display: "flex", justifyContent: "center", alignItems: phone ? "flex-end" : "flex-start", padding: phone ? 0 : "48px 16px", overflowY: "auto" }}>
      <div role="dialog" aria-modal="true" aria-label="RIP hisobotini yuklash" data-testid="rip-import" onClick={(e) => e.stopPropagation()}
        style={{ width: "100%", maxWidth: 620, background: THEME.card, border: `1px solid ${THEME.border}`, borderRadius: phone ? "16px 16px 0 0" : 14, boxShadow: THEME.shadowLg, display: "flex", flexDirection: "column", maxHeight: phone ? "92vh" : "none", overflowY: "auto" }}>
        <div style={{ padding: "14px 16px 12px", borderBottom: `1px solid ${THEME.border}`, display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ flex: 1 }}>
            <h3 style={{ margin: 0, fontSize: 17, color: THEME.text }}>RIP hisobotini yuklash</h3>
            <div style={{ fontSize: 12.5, color: THEME.muted }}>RIP kompyuteridagi UVIX RIP Arxiv dasturidan olingan Excel fayl</div>
          </div>
          <button type="button" onClick={onClose} disabled={stage === "send"} aria-label="Yopish" style={{ border: `1px solid ${THEME.border}`, background: THEME.card, borderRadius: 8, padding: 6, display: "flex", cursor: "pointer", color: THEME.muted }}><X size={15} /></button>
        </div>
        <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
          <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden data-testid="rip-import-file" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
          <div style={{ display: "flex", alignItems: "center", gap: 12, border: `1px dashed ${THEME.border2}`, borderRadius: 10, padding: "10px 12px" }}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (stage !== "send") choose(e.dataTransfer.files?.[0]); }}>
            <div style={{ width: 40, height: 40, borderRadius: 8, background: THEME.greenBg, color: THEME.greenText, display: "grid", placeItems: "center", flexShrink: 0 }}><FileSpreadsheet size={20} /></div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <b style={{ fontSize: 14, color: THEME.text, wordBreak: "break-word" }}>{file ? file.name : "Excel faylni tanlang yoki shu yerga tashlang"}</b>
              <div style={{ fontSize: 12.5, color: THEME.muted }}>
                {stage === "read" ? "O'qilmoqda…" : parsed ? `${parsed.jobs.length} ta PRN ish${parsed.bmp ? ` · ${parsed.bmp} ta .prn.bmp nusxa (rasm sifatida)` : ""}` : "«RIP hisobot» — .xlsx"}
              </div>
            </div>
            <button type="button" style={btn} disabled={stage === "send" || stage === "read"} onClick={() => input.current?.click()} data-testid="rip-import-choose">{file ? "Boshqa fayl" : "Fayl tanlash"}</button>
          </div>
          {parsed && states && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))", gap: 10 }}>
                {met("Davr", span(parsed.from, parsed.to))}
                {met("Yangi fayllar", `${fresh.length} ta`, [THEME.violetSoft, THEME.violet, THEME.violetSoft])}
                {met("Oldin yuklangan", dup ? `${dup} ta · o'tkaziladi` : "yo'q")}
                {met("Qayta RIP gumoni", `${qayta} ta`, ["#F7F3FE", "#6D28D9", "#E4D8FB"])}
              </div>
              <div style={{ border: `1px solid ${THEME.border}`, borderRadius: 12, overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <thead><tr>{["Fayl ichidan", "O'lcham", "Sana", ""].map((h) => <th key={h} style={{ textAlign: "left", fontWeight: 600, color: THEME.muted, fontSize: 12, padding: "8px 12px", borderBottom: `1px solid ${THEME.border}`, background: THEME.surface }}>{h}</th>)}</tr></thead>
                  <tbody>
                    {sample.map(({ j, s }, i) => (
                      <tr key={i}>
                        <td style={tdS()}>{j.name}</td>
                        <td style={{ ...tdS(), whiteSpace: "nowrap" }}>{j.w ? `${j.w} × ${j.h} mm` : "—"}</td>
                        <td style={{ ...tdS(), whiteSpace: "nowrap" }}>{ddmm(j.at.slice(0, 10))}</td>
                        <td style={tdS()}>{tag(s)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {parsed.jobs.length > sample.length && <div style={{ padding: "7px 12px", fontSize: 12, color: THEME.dim }}>va yana {parsed.jobs.length - sample.length} ta qator</div>}
              </div>
              {(parsed.noSize > 0 || parsed.withImg < parsed.jobs.length || parsed.bad > 0) && (
                <div style={{ fontSize: 12.5, color: THEME.amberText, background: THEME.amberBg, borderRadius: 10, padding: "8px 10px" }}>
                  {[parsed.noSize > 0 && `${parsed.noSize} ta ishning o'lchami yo'q (m² 0)`, parsed.withImg < parsed.jobs.length && `${parsed.jobs.length - parsed.withImg} ta ishda rasm yo'q`, parsed.bad > 0 && `${parsed.bad} ta qatorda sana o'qilmadi — o'tkaziladi`].filter(Boolean).join(" · ")}
                </div>
              )}
            </>
          )}
          {stage === "send" && (
            <div>
              <div style={{ fontSize: 12.5, color: THEME.muted, marginBottom: 6 }}>Yuklanmoqda: {prog} / {fresh.length}</div>
              <div style={{ height: 6, borderRadius: 3, background: THEME.chip, overflow: "hidden" }}><i style={{ display: "block", height: "100%", width: `${fresh.length ? (prog / fresh.length) * 100 : 0}%`, background: THEME.violet }} /></div>
            </div>
          )}
          {stage === "done" && result && (
            <div data-testid="rip-import-done" style={{ background: THEME.greenBg, color: THEME.greenText, borderRadius: 10, padding: "10px 12px", fontSize: 13 }}>
              Tayyor: <b>{result.added} ta yangi ish qo'shildi</b>{result.skipped ? `, ${result.skipped} tasi oldin bor edi` : ""}.
            </div>
          )}
          {err && <div role="alert" style={{ color: THEME.roseText, background: THEME.roseBg, borderRadius: 10, padding: "8px 10px", fontSize: 13 }}>{err}</div>}
        </div>
        <div style={{ padding: "11px 16px", borderTop: `1px solid ${THEME.border}`, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <p style={{ flex: "1 1 200px", margin: 0, fontSize: 12.5, color: THEME.muted }}>Oldin yuklangan fayllar ikki marta qo'shilmaydi. Hech narsa o'chirilmaydi.</p>
          {stage === "done" ? (
            <button type="button" onClick={onClose} style={{ ...btn, background: THEME.primarySolid, color: "#fff", border: 0, fontWeight: 600 }}>Yopish</button>
          ) : (
            <>
              <button type="button" style={btn} disabled={stage === "send"} onClick={onClose}>Bekor qilish</button>
              <button type="button" data-testid="rip-import-confirm" disabled={stage !== "ready" || !fresh.length} onClick={send}
                style={{ height: 36, border: 0, borderRadius: 10, background: stage === "ready" && fresh.length ? THEME.primarySolid : THEME.chip, color: stage === "ready" && fresh.length ? "#fff" : THEME.muted, fontWeight: 600, fontSize: 13, padding: "0 14px", cursor: stage === "ready" && fresh.length ? "pointer" : "default" }}>
                {stage === "send" ? "Yuklanmoqda…" : parsed && states ? (fresh.length ? `${fresh.length} ta faylni yuklash` : "Yangi fayl yo'q") : "Yuklash"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
const tdS = () => ({ padding: "7px 12px", borderBottom: `1px solid ${THEME.border}` });
function tg(bg, color) { return { fontSize: 10.5, fontWeight: 700, borderRadius: 5, padding: "1px 6px", whiteSpace: "nowrap", background: bg, color }; }
