// backup.js — kunlik zaxira: Excel hisobot + baza fayli Telegram'ga.
//   • «Saqlandi» faqat fayl HAQIQATAN yetib borganda yoziladi (uvix:lastBackupDate, guruhdagi «Zaxira ✓»).
//   • Ketmasa — 5, 15, 30, keyin har 60 daqiqada qayta urinadi (yarim tundan keyin ham); 3-xatoda rahbarga bir marta ogohlantirish.
//   • 45 MB dan katta baza siqib (.gz) yuboriladi — Telegram botda chegara 50 MB. Tiklash .gz ni ham o'qiydi.
// Holat: uvix:backupState = { date, ok, excel, excelTries, tries, nextAt, error, alerted }
const zlib = require("zlib");
const KEY = "uvix:backupState";
const KEY_LAST = "uvix:lastBackupDate";
const WAIT_MIN = [5, 15, 30, 60];
const RAW_MAX = 45 * 1048576, TG_MAX = 49 * 1048576;

const prevDay = (d) => new Date(Date.parse(`${d}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);

function createBackup({ read, write, clock, now = () => Date.now(), dbBuffer, buildExcel, sendExcel, sendDb, isOff, hasRecipient = () => true, onSaved = () => {}, alert = () => {}, rawMax = RAW_MAX, tgMax = TG_MAX }) {
  let running = null;
  const last = () => read(KEY_LAST, null);
  const state = () => read(KEY, null);

  async function attempt(date) {
    const old = state();
    const st = old?.date === date ? { ...old } : { date, ok: false, excel: false, excelTries: 0, tries: 0 };
    if (!st.excel) {
      st.excelTries = (st.excelTries || 0) + 1;
      try { st.excel = isOff("dailyReport") || !!(await sendExcel(await buildExcel(), `UVIX_hisobot_${date}.xlsx`, `📊 Kunlik hisobot — ${date}`)); }
      catch (e) { console.error("Kunlik hisobot yuborilmadi:", e.message); }
    }
    if (!st.ok) {
      let error = "";
      if (isOff("backup")) st.ok = true, st.off = true;
      else {
        try {
          let buf = dbBuffer(), name = `uvix_backup_${date}.db`;
          if (buf.length > rawMax) { buf = zlib.gzipSync(buf); name += ".gz"; }
          if (buf.length > tgMax) error = `Baza juda katta (${Math.round(buf.length / 1048576)} MB) — Telegram 50 MB gacha oladi`;
          else if (!hasRecipient()) error = "Qabul qiluvchi yo'q — rahbar Telegram'ini UVIX botiga ulashi kerak";
          else if (await sendDb(buf, name, `🗄 Baza zaxirasi — ${date}`)) {
            st.ok = true;
            try { await onSaved(buf.length); } catch (e) { console.error("Zaxira xabari:", e.message); }
          } else error = "Telegram faylni qabul qilmadi yoki aloqa uzildi";
        } catch (e) { error = e.message || "noma'lum xato"; }
      }
      if (st.ok) { delete st.error; delete st.nextAt; if (!st.off) write(KEY_LAST, date); }
      else {
        st.tries = (st.tries || 0) + 1;
        st.error = error;
        st.nextAt = now() + WAIT_MIN[Math.min(st.tries, WAIT_MIN.length) - 1] * 60000;
        console.error(`Zaxira ketmadi (${st.tries}-urinish): ${error}`);
        if (st.tries >= 3 && !st.alerted) {
          st.alerted = true;
          try { await alert(`⚠️ <b>Zaxira ketmadi</b> (${date}, ${st.tries} marta urinildi)\n${error}\nUVIX har soatda yana urinadi.`); } catch (e) { console.error("Zaxira ogohlantirishi:", e.message); }
        }
      }
    }
    write(KEY, st);
    return st;
  }
  // Bir vaqtda faqat bitta yuborish
  function run(date) {
    if (!running) running = attempt(date).finally(() => { running = null; });
    return running;
  }
  // Har 5 daqiqada: vaqti kelganmi, bugungisi ketganmi
  async function tick(backupTime) {
    const { date: today, hm } = clock();
    let date = today;
    if (hm < backupTime) {
      const y = state(); // kechagisi ketmay qolgan bo'lsa — tongda ham urinadi
      date = prevDay(today);
      if (!y || y.date !== date || y.ok) return null;
    }
    const st = state()?.date === date ? state() : null;
    if (!st && last() === date) return null; // shu kungi zaxira eski versiyada ketgan
    if (st?.ok && (st.excel || st.excelTries >= 3)) return null;
    if (st?.nextAt && now() < st.nextAt) return null;
    return run(date);
  }
  // «Hoziroq yubor» — bugun ketgan bo'lsa ham qayta yuboradi
  async function sendNow() {
    if (running) await running;
    const date = clock().date;
    const old = state();
    write(KEY, { ...(old?.date === date ? old : {}), date, ok: false, excel: false, excelTries: 0, tries: old?.date === date ? old.tries || 0 : 0 });
    return run(date);
  }
  const status = () => { const st = state(); return { last: last(), error: st && !st.ok ? st.error || null : null, errorDate: st && !st.ok ? st.date : null }; };
  return { tick, sendNow, status };
}
const isGzip = (head) => head[0] === 0x1f && head[1] === 0x8b;
module.exports = { createBackup, isGzip };
