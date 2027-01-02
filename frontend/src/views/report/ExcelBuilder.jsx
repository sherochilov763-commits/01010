// ExcelBuilder.jsx — Hisobot → «Excel»: bitta Excel konstruktori (faqat rahbar). Ma'lumot — CRM'ning o'zi, hisob — accRows.js.
import { useEffect, useRef, useState } from "react";
import { THEME } from "../../theme.js";
import { apiGet, apiSet, fetchCollect, fetchRipJobs, fetchTelegramChats } from "../../storage.js";
import { accReport } from "../../lib/accRows.js";
import { rangeOf } from "../../lib/xbModel.js";
import { mountBuilder } from "./xbUi.js";
import { XB_CSS, xbVars } from "./xbCss.js";

const KEY = "uvix:excelTemplates", DRAFT = "uvix_excel_draft";
const readDraft = () => { try { return JSON.parse(localStorage.getItem(DRAFT) || "null"); } catch { return null; } };

export function ExcelBuilder({ orders, transactions, leads, profiles }) {
  const box = useRef(null), ui = useRef(null), src = useRef({}), load = useRef(null);
  const [own, setOwn] = useState(null); // saqlangan shablonlar (server: hamma qurilmada bir xil)
  const [h, setH] = useState(600);
  Object.assign(src.current, { orders, transactions, leads, profiles });
  load.current = async () => {
    const s = src.current; s.error = ""; ui.current?.refresh();
    try {
      const [rip, got, chats] = await Promise.all([fetchRipJobs(), fetchCollect(), fetchTelegramChats().catch(() => [])]); // Telegram uzilgan bo'lsa ham hisobot chiqadi
      Object.assign(s, { jobs: rip.jobs || [], held: got.clients || [], open: got.open || [], names: Object.fromEntries(chats.map((c) => [String(c.chatId), { name: c.name, username: c.username }])) });
    } catch (e) { s.error = e?.message || "Ma'lumot kelmadi"; }
    s.memo = null; ui.current?.refresh();
  };
  useEffect(() => { let ok = true; apiGet(KEY).then((r) => { const v = r ? JSON.parse(r.value) : []; if (ok) setOwn(Array.isArray(v) ? v : []); }, () => ok && setOwn(false)); load.current(); return () => { ok = false; }; }, []);
  useEffect(() => { src.current.memo = null; ui.current?.refresh(); }, [orders, transactions, leads, profiles]);
  useEffect(() => { const fit = () => { const t = box.current?.getBoundingClientRect().top + (document.scrollingElement?.scrollTop || 0); setH(Math.max(460, window.innerHeight - Math.min(t || 0, 260) - (window.innerWidth < 900 ? 96 : 22))); }; fit(); window.addEventListener("resize", fit); return () => window.removeEventListener("resize", fit); }, [own]);
  useEffect(() => {
    if (own === null || !box.current) return undefined;
    const s = src.current;
    const report = (range) => { if (!s.jobs) return null; const k = range.join(); if (s.memo?.k !== k) s.memo = { k, rep: accReport({ jobs: s.jobs, orders: s.orders, transactions: s.transactions, leads: s.leads, profiles: s.profiles, held: s.held, open: s.open, names: s.names, range }) }; return s.memo.rep; };
    ui.current = mountBuilder(box.current, {
      own: own || [], draft: readDraft(), vars: xbVars, retry: () => load.current(),
      data: () => ({ report, transactions: s.transactions, orders: s.orders, error: s.error }),
      keep: (d) => { try { if (d) localStorage.setItem(DRAFT, JSON.stringify(d)); else localStorage.removeItem(DRAFT); } catch { /* xotira yopiq */ } },
      save: async (list) => { if (own === false) throw new Error("Shablonlar serverdan o'qilmadi, sahifani yangilang"); await apiSet(KEY, JSON.stringify(list)); },
      download: async (c, opened) => {
        const [{ default: lib }, { buildXb }, { saveBlob }] = await Promise.all([import("exceljs"), import("../../lib/xbBook.js"), import("../../lib/xlsxImages.js")]);
        const r = rangeOf(c), wb = buildXb(await lib, c, report(r), { transactions: s.transactions, orders: s.orders }, { opened });
        saveBlob(await wb.xlsx.writeBuffer(), `UVIX_excel_${r[0]}_${r[1]}.xlsx`);
      },
    });
    return () => { ui.current?.destroy(); ui.current = null; };
  }, [own]);
  return (
    <>
      <style>{XB_CSS}</style>
      <div ref={box} className="xb" data-testid="xb" style={{ height: h, colorScheme: THEME.isDark ? "dark" : "light" }} />
    </>
  );
}
