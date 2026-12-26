// atomic.js — pul amallari «yo hammasi, yo hech biri»: bir nechta kalitga yozadigan amal (to'lov + kirim + jurnal)
// bitta SQLite tranzaksiyasida bajariladi. O'rtada xato bo'lsa — hammasi orqaga qaytadi.
//   run(fn)          — fn (sinxron!) tranzaksiya ichida; xato tashlasa — yozuvlar bekor
//   afterCommit(fn)  — xabarnomalar: faqat muvaffaqiyatli yozilgandan keyin ketadi (bekor bo'lsa — ketmaydi)
//   route(handler)   — so'rov uchun: javob 400+ bo'lsa ham hammasi bekor; javob faqat saqlangandan keyin yuboriladi
const ROLLBACK = Symbol("rollback");

function createAtomic(db) {
  let depth = 0;
  let after = [];
  function run(fn) {
    const mark = after.length;
    let out;
    depth++;
    try { out = db.transaction(fn)(); }
    catch (e) { after.length = mark; throw e; }
    finally { depth--; }
    if (!depth) {
      const jobs = after; after = [];
      for (const j of jobs) { try { j(); } catch (e) { console.error("Saqlangandan keyingi xabar:", e.message); } }
    }
    return out;
  }
  const afterCommit = (fn) => { if (depth) after.push(fn); else fn(); };
  function route(handler) {
    return (req, res, next) => {
      let code = 200, body, answered = false;
      const cap = { status(c) { code = c; return cap; }, json(b) { body = b; answered = true; return cap; } };
      try {
        run(() => { handler(req, cap); if (code >= 400) throw ROLLBACK; });
      } catch (e) {
        if (e !== ROLLBACK) {
          console.error("Pul amali bekor qilindi:", e.message);
          return next ? next(e) : res.status(500).json({ error: "server_error", message: "Serverda xato — hech narsa saqlanmadi" });
        }
      }
      return answered ? res.status(code).json(body) : undefined;
    };
  }
  return { run, afterCommit, route };
}
// Bazasiz (testlar) — oddiy bajarish
const plain = { run: (fn) => fn(), afterCommit: (fn) => fn(), route: (h) => h };
module.exports = { createAtomic, plain };
