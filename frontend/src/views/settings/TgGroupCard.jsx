// TgGroupCard.jsx — 172: Sozlamalar → Integratsiyalar → «Telegram guruh». Bot xabarlari mavzuli guruhga:
// har mavzu uchun tartib (darhol / har soatda / kuniga 3 / kuniga 2 / o'chiq), jim vaqt, ulash yo'riqnomasi.
import { useEffect, useState } from "react";
import { Moon, Send } from "lucide-react";
import { Button, Card, getInputStyle } from "../../components/ui.jsx";
import { disconnectTgGroup, fetchTgGroup, saveTgGroup, testTgGroup } from "../../storage.js";
import { THEME } from "../../theme.js";

const MODE_LABEL = { instant: "darhol", hourly: "har soatda", "3x": "kuniga 3", "2x": "kuniga 2", off: "o'chiq" };

export function TgGroupCard() {
  const [g, setG] = useState(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => { fetchTgGroup().then(setG).catch((e) => setErr(e.message)); }, []);
  const save = async (patch) => { setErr(""); try { setG(await saveTgGroup(patch)); } catch (e) { setErr(e.message); } };
  if (!g) return <Card data-testid="tg-group-card"><div style={{ fontSize: 13, color: err ? THEME.rose : THEME.muted }}>{err || "Yuklanmoqda…"}</div></Card>;
  const seg = (on, onClick, label, extra) => (
    <button type="button" onClick={onClick} aria-pressed={on} {...extra}
      style={{ border: 0, borderRadius: 7, padding: "5px 9px", fontFamily: "inherit", fontSize: 12, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap", background: on ? THEME.card : "transparent", color: on ? THEME.text : THEME.muted, boxShadow: on ? THEME.shadowSm : "none" }}>{label}</button>
  );
  return (
    <Card data-testid="tg-group-card" data-connected={g.connected ? "1" : "0"}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
        <Send size={15} /><b style={{ fontSize: 13.5 }}>Telegram guruh</b>
        <span style={{ fontSize: 11.5, fontWeight: 700, padding: "2px 8px", borderRadius: 7, background: g.connected ? THEME.greenBg : THEME.chip, color: g.connected ? THEME.greenText : THEME.muted }}>
          {g.connected ? `✓ ${g.title || "Guruh"} ulangan` : "ulanmagan"}
        </span>
        {g.connected && <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          <Button variant="ghost" data-testid="tg-group-test" onClick={async () => { setMsg(""); try { const r = await testTgGroup(); setMsg(r.ok ? "Sinov xabari «⚙ Tizim» mavzusiga yuborildi" : "Yuborib bo'lmadi"); } catch (e) { setErr(e.message); } }}>Sinov xabari</Button>
          <Button variant="ghost" data-testid="tg-group-off" onClick={async () => { if (!window.confirm("Guruh uzilsinmi? Xabarlar yana shaxsiy chatga keladi.")) return; setG(await disconnectTgGroup()); }}>Uzish</Button>
        </span>}
      </div>
      <div style={{ fontSize: 12.5, color: THEME.muted, lineHeight: 1.5, marginBottom: 10 }}>
        Bot xabarlari mavzuli guruhga tushadi — har mavzu o'z bo'limida, mayda xabarlar yig'ma xulosa bo'lib keladi. Shaxsiy chat kassa yozish, kechki sanash va vazifalar uchun qoladi.
      </div>
      {g.problem && <div style={{ fontSize: 12.5, color: THEME.rose, marginBottom: 10 }}>Guruhga yuborib bo'lmadi: {g.problem}. Botni guruhga qayta qo'shib, /ulash yozing.</div>}
      {!g.connected && (
        <ol data-testid="tg-group-steps" style={{ margin: "0 0 12px", paddingLeft: 20, fontSize: 13, lineHeight: 1.7 }}>
          <li>Telegram'da guruh oching va <b>Mavzular</b>ni yoqing (Guruh sozlamalari → Topics).</li>
          <li>UVIX botni guruhga qo'shib, <b>admin</b> qiling («Mavzularni boshqarish» huquqi bilan).</li>
          <li>Guruhga <code style={{ background: THEME.chip, borderRadius: 5, padding: "1px 5px" }}>/ulash</code> yozing — bot mavzularni o'zi yaratadi.</li>
        </ol>
      )}
      <div style={{ fontSize: 12, fontWeight: 700, color: THEME.muted, margin: "4px 0 6px" }}>Mavzu va yuborish tartibi</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }} data-testid="tg-group-topics">
        {g.topics.map((t) => (
          <div key={t.key} data-topic={t.key} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ minWidth: 130, fontSize: 13 }}>{t.icon} {t.name}{t.queued ? <span style={{ color: THEME.muted, fontSize: 11.5 }}> · navbatda {t.queued}</span> : null}</span>
            <span role="radiogroup" aria-label={t.name} style={{ display: "inline-flex", background: THEME.chip, borderRadius: 9, padding: 2, flexWrap: "wrap" }}>
              {g.modes.map((m) => seg(t.mode === m, () => save({ modes: { [t.key]: m } }), MODE_LABEL[m] || m, { key: m, "data-mode": m, role: "radio", "aria-checked": t.mode === m }))}
            </span>
          </div>
        ))}
        {g.connected && (
          <div data-topic="naqd" data-ready={g.cash ? "1" : "0"} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ minWidth: 130, fontSize: 13 }}>💵 Naqd pul</span>
            <span style={{ fontSize: 12, color: THEME.muted }}>{g.cash ? "naqd kirim/chiqim shu mavzuda yoziladi (rahbar, katta menejer): «+250 000 Jahongir», «-45 000 taksi», /menu" : "mavzu bir daqiqada o'zi yaratiladi"}</span>
          </div>
        )}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
        <Moon size={14} /><span style={{ fontSize: 13 }}>Jim vaqt</span>
        <input type="time" value={g.quietFrom || ""} onChange={(e) => save({ quietFrom: e.target.value })} style={{ ...getInputStyle(), width: "auto", height: 34 }} aria-label="Jim vaqt boshi" data-testid="tg-quiet-from" />
        <span style={{ color: THEME.muted }}>–</span>
        <input type="time" value={g.quietTo || ""} onChange={(e) => save({ quietTo: e.target.value })} style={{ ...getInputStyle(), width: "auto", height: 34 }} aria-label="Jim vaqt oxiri" data-testid="tg-quiet-to" />
      </div>
      <div style={{ fontSize: 12, color: THEME.muted, marginTop: 6, lineHeight: 1.5 }}>Jim vaqtda kelganlar ertalab bitta «Tun xulosasi» bo'lib keladi. Tizim xatosi va katta summa (≥ 5 mln) baribir darhol. Har xabar oxirida teglar (#tolov, buyurtma raqami, mijoz) — Telegram qidiruvida bosib topiladi.</div>
      {(err || msg) && <div style={{ fontSize: 12.5, marginTop: 8, color: err ? THEME.rose : THEME.greenText }}>{err || msg}</div>}
    </Card>
  );
}
