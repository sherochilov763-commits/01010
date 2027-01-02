// tasks.js — Dizayner va Pechatchi vazifalari
//
// Vazifalar lid ichida saqlanadi:
//   lead.design = { assigneeId, format, fileType, deadline, notes, status, statusAt, startedAt, doneAt }
//   lead.print  = { assigneeId, quality, colorProfile, material, area, deadline, notes, status, ... }
// status: "unassigned" (pechatchi hali tayinlanmagan) | "new" | "in_progress" | "done"
//
// Smetadan yaratilgan buyurtmalarda vazifa buyurtmaning o'zida: order.design / order.print
// (har buyurtma alohida ishlanadi). Bunday vazifa id'si: "o:<orderId>:<kind>", leadId o'rnida "o:<orderId>".
//
// Ishchilar (dizayner/pechatchi) faqat shu yerdagi endpointlar orqali ishlaydi va
// ularga hech qachon summa, to'lov yoki telefon raqami yuborilmaydi.
const { applyOrderTaskStatus, syncLeadStage } = require("./production");
const { callRoute } = require("./task-buttons");
const rid = () => Math.random().toString(16).slice(2, 14).padEnd(12, "0");

const KINDS = ["design", "print"];
const STATUS = new Set(["new", "in_progress", "done"]);
const KIND_LABEL = { design: "dizayn", print: "pechat" };
const STATUS_LABEL = { new: "Yangi", in_progress: "Jarayonda", done: "Tugallandi" };

// Menejer eskirgan nusxani saqlasa ham, ishchilar kiritgan holat o'zgarishlari yo'qolmasin
function mergeLeadTaskState(incoming, current) {
  if (!Array.isArray(incoming)) return incoming;
  const byId = new Map((Array.isArray(current) ? current : []).map((l) => [l.id, l]));
  return incoming.map((lead) => {
    const db = lead && byId.get(lead.id);
    if (!db) return lead;
    const out = { ...lead };
    for (const k of KINDS) {
      const d = db[k];
      if (!d) continue;
      const inc = out[k];
      if (!inc) {
        if (d.autoCreated) out[k] = d; // server yaratgan (dizayn tugagach) — saqlab qolamiz
        continue;
      }
      if (d.statusAt && (!inc.statusAt || d.statusAt > inc.statusAt)) {
        out[k] = { ...inc, status: d.status, statusAt: d.statusAt, startedAt: d.startedAt, doneAt: d.doneAt };
      }
    }
    // Smeta va bog'langan buyurtmalar server tomonidan yoziladi — eskirgan nusxa ularni o'chirmasin
    if (db.quote && (!out.quote || (db.quote.updatedAt || "") > (out.quote.updatedAt || ""))) out.quote = db.quote;
    if (Array.isArray(db.orderIds) && (!Array.isArray(out.orderIds) || db.orderIds.length > out.orderIds.length)) out.orderIds = db.orderIds;
    if (db.orderId && !out.orderId) out.orderId = db.orderId;
    if (db.stageAutoAt && (!out.stageAutoAt || db.stageAutoAt > out.stageAutoAt)) {
      out.stage = db.stage;
      out.stageAutoAt = db.stageAutoAt;
      if (db.stageAt) out.stageAt = db.stageAt;
      if (db.closedAt) out.closedAt = db.closedAt; else delete out.closedAt;
      if (db.closeAsk) out.closeAsk = db.closeAsk; else delete out.closeAsk; // close-ask.js
      if (db.lostReason) out.lostReason = db.lostReason;
    }
    return out;
  });
}

function registerTaskRoutes(app, { getStmt, upsertStmt, readEmployees, requireAuth, isWorker, onOrderReady = () => {}, onTaskEvent = () => {} }) {
  const readJson = (key, fallback) => {
    const row = getStmt.get(key);
    if (!row) return fallback;
    try { return JSON.parse(row.value); } catch { return fallback; }
  };

  function taskNumber(lead, orders) {
    const order = lead.orderId ? orders.find((o) => o.id === lead.orderId) : null;
    if (order?.orderNumber) return order.orderNumber;
    return "L-" + String(lead.id || "").replace(/[^a-zA-Z0-9]/g, "").slice(-4).toUpperCase();
  }

  // Faqat ishga kerakli maydonlar — pul, telefon, izohdagi summalar yo'q
  function publicTask(lead, kind, orders, empById) {
    const t = lead[kind];
    const details = kind === "design"
      ? [["Format", t.format], ["Fayl turi", t.fileType]]
      : [["Sifat", t.quality], ["Rang profili", t.colorProfile], ["Material", t.material], ["Hajmi", t.area ? `${t.area} kv/m` : ""]];
    return {
      id: `${lead.id}:${kind}`,
      leadId: lead.id,
      thread: `l:${lead.id}`, // jamoa «Muhokama» chati
      watchers: Array.isArray(t.watchers) ? t.watchers : [],
      watcherNames: (Array.isArray(t.watchers) ? t.watchers : []).map((w) => empById.get(w)?.name).filter(Boolean),
      assignedBy: t.assignedBy || "",
      promise: lead.deadline || null, // mijozga va'da qilingan muddat
      orderId: lead.orderId || null, // QR yorliq skanerlanganda vazifani topish uchun
      kind,
      taskNo: taskNumber(lead, orders),
      jobTitle: lead.jobTitle || (kind === "design" ? "Maket tayyorlash" : "Bosma ish"),
      customer: lead.customer || "",
      status: t.status,
      assigneeId: t.assigneeId || null,
      assigneeName: (t.assigneeId && empById.get(t.assigneeId)?.name) || null,
      deadline: t.deadline || null,
      notes: t.notes || "",
      // Mijoz chatidan biriktirilgan rasmlar (faqat ilova ichidagi fayllar)
      refs: (Array.isArray(t.refs) ? t.refs : []).filter((r) => r && /^\/api\/photos\/[a-zA-Z0-9.]+$/.test(String(r.url || ""))).slice(0, 10).map((r) => ({ url: r.url, name: String(r.name || "").slice(0, 80), kind: r.kind === "document" ? "document" : "photo" })),
      details: details.filter(([, v]) => v).map(([label, value]) => ({ label, value: String(value) })),
      assignedAt: t.assignedAt || null,
      startedAt: t.startedAt || null,
      doneAt: t.doneAt || null,
    };
  }

  // Buyurtmaning o'z vazifasi (smetadan yaratilgan buyurtmalar)
  function publicOrderTask(order, kind, empById) {
    const t = order[kind];
    const details = kind === "design"
      ? [["Format", t.format], ["Fayl turi", t.fileType], ["Material", order.materialType]]
      : [["Sifat", t.quality], ["Rang profili", t.colorProfile], ["Material", t.material || order.materialType], ["Hajmi", (t.area || order.area) ? `${String(t.area || order.area).replace(".", ",")} kv/m` : ""]];
    const group = order.groupId && order.groupSize > 1 ? ` · ${order.groupIdx}/${order.groupSize}` : "";
    return {
      id: `o:${order.id}:${kind}`,
      leadId: `o:${order.id}`,
      thread: order.leadId ? `l:${order.leadId}` : `o:${order.id}`,
      watchers: Array.isArray(t.watchers) ? t.watchers : [],
      watcherNames: (Array.isArray(t.watchers) ? t.watchers : []).map((w) => empById.get(w)?.name).filter(Boolean),
      assignedBy: t.assignedBy || "",
      promise: null,
      orderId: order.id,
      kind,
      taskNo: (order.orderNumber || "") + group,
      jobTitle: order.title || (kind === "design" ? "Maket tayyorlash" : "Bosma ish"),
      customer: order.customer || "",
      line: order.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT",
      status: t.status,
      assigneeId: t.assigneeId || null,
      assigneeName: (t.assigneeId && empById.get(t.assigneeId)?.name) || null,
      deadline: t.deadline || null,
      notes: t.notes || "",
      refs: (Array.isArray(t.refs) ? t.refs : []).filter((r) => r && /^\/api\/photos\/[a-zA-Z0-9.]+$/.test(String(r.url || ""))).slice(0, 10).map((r) => ({ url: r.url, name: String(r.name || "").slice(0, 80), kind: r.kind === "document" ? "document" : "photo" })),
      details: details.filter(([, v]) => v).map(([label, value]) => ({ label, value: String(value) })),
      assignedAt: t.assignedAt || null,
      startedAt: t.startedAt || null,
      doneAt: t.doneAt || null,
    };
  }

  app.get("/api/tasks", requireAuth, (req, res) => {
    const leads = readJson("uvix:leads", []);
    const orders = readJson("uvix:orders", []);
    const empById = new Map(readEmployees().map((e) => [e.id, e]));
    const worker = isWorker(req.user);
    const tasks = [];
    for (const lead of Array.isArray(leads) ? leads : []) {
      for (const kind of KINDS) {
        const t = lead[kind];
        if (!t || !t.status) continue;
        const watching = worker && t.assigneeId !== req.user.id && Array.isArray(t.watchers) && t.watchers.includes(req.user.id);
        if (worker && t.assigneeId !== req.user.id && !watching) continue;
        if (!worker && req.lineScope && require("./lines").lineOfLead(lead) !== req.lineScope) continue;
        if (lead.stage === "lost" && t.status !== "done") continue; // bekor qilingan ish
        tasks.push({ ...publicTask(lead, kind, orders, empById), ...(watching ? { watching: true } : {}) });
      }
    }
    for (const order of Array.isArray(orders) ? orders : []) {
      if (!order || order.deletedAt) continue;
      for (const kind of KINDS) {
        const t = order[kind];
        if (!t || !t.status) continue;
        const watching = worker && t.assigneeId !== req.user.id && Array.isArray(t.watchers) && t.watchers.includes(req.user.id);
        if (worker && t.assigneeId !== req.user.id && !watching) continue;
        if (!worker && req.lineScope && (order.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT") !== req.lineScope) continue;
        // Xodim buyurtmani qo'lda keyingi holatga o'tkazgan bo'lsa — ochiq qolgan vazifa ro'yxatdan chiqadi
        const passed = kind === "design" ? ["material", "printing", "ready", "install", "delivered"] : ["ready", "install", "delivered"];
        if (t.status !== "done" && passed.includes(order.prodStage)) continue;
        tasks.push({ ...publicOrderTask(order, kind, empById), ...(watching ? { watching: true } : {}) });
      }
    }
    res.json({ tasks });
  });

  const statusRoute = (req, res) => {
    const { leadId, kind } = req.params;
    const { status } = req.body || {};
    if (!KINDS.includes(kind) || !STATUS.has(status)) return res.status(400).json({ error: "bad_request" });
    if (leadId.startsWith("o:")) return orderTaskStatus(req, res, leadId.slice(2), kind, status);
    const leads = readJson("uvix:leads", []);
    const lead = leads.find((l) => l.id === leadId);
    const t = lead?.[kind];
    if (!t || !t.status) return res.status(404).json({ error: "not_found", message: "Vazifa topilmadi" });
    const worker = isWorker(req.user);
    if (worker && t.assigneeId !== req.user.id) return res.status(403).json({ error: "forbidden", message: "Bu vazifa sizga biriktirilmagan" });
    if (t.status === "unassigned") return res.status(409).json({ error: "unassigned", message: "Vazifaga hali mas'ul tayinlanmagan" });
    if (worker) {
      const allowed = { new: ["in_progress"], in_progress: ["done", "new"], done: [] };
      if (!(allowed[t.status] || []).includes(status)) {
        return res.status(409).json({ error: "bad_transition", message: "Bu holatga o'tkazib bo'lmaydi" });
      }
    }

    const now = new Date().toISOString();
    t.status = status;
    t.statusAt = now;
    if (status === "in_progress" && !t.startedAt) t.startedAt = now;
    if (status === "done") t.doneAt = now;
    if (status !== "done") t.doneAt = null;

    let autoNote = "";
    if (kind === "design" && status === "done") {
      // Dizayn tugadi → ish avtomatik pechatchiga o'tadi
      if (lead.stage === "design" || lead.stage === "negotiation" || lead.stage === "new") {
        lead.stage = "printing";
        lead.stageAutoAt = now;
        lead.stageAt = now;
      }
      if (!lead.print) {
        lead.print = { status: "unassigned", statusAt: now, autoCreated: true };
        autoNote = " → pechatchi tayinlanishi kerak";
      } else if (lead.print.assigneeId && (!lead.print.status || lead.print.status === "unassigned")) {
        lead.print = { ...lead.print, status: "new", statusAt: now, assignedAt: now };
        autoNote = " → pechatchiga o'tdi";
      }
    }
    if (kind === "print" && status === "done" && lead.stage === "printing") {
      lead.stage = "won";
      lead.stageAutoAt = now;
      lead.stageAt = now;
      lead.closedAt = now;
      autoNote = " → Yopilgan";
    }
    upsertStmt.run("uvix:leads", JSON.stringify(leads));
    onTaskEvent(`l:${lead.id}`, `${req.user.name}: ${KIND_LABEL[kind]} — ${STATUS_LABEL[status].toLowerCase()}${autoNote}`);

    // O'zgarishlar tarixiga yozamiz (admin ko'radi)
    const audit = readJson("uvix:audit", []);
    if (Array.isArray(audit)) {
      audit.unshift({
        id: rid(),
        who: req.user.name,
        what: `${lead.customer}: ${KIND_LABEL[kind]} — ${STATUS_LABEL[status]}${autoNote}`,
        when: now,
      });
      upsertStmt.run("uvix:audit", JSON.stringify(audit.slice(0, 500)));
    }

    const empById = new Map(readEmployees().map((e) => [e.id, e]));
    res.json({ ok: true, task: publicTask(lead, kind, readJson("uvix:orders", []), empById) });
  };
  app.post("/api/tasks/:leadId/:kind/status", requireAuth, statusRoute);

  function orderTaskStatus(req, res, orderId, kind, status) {
    const orders = readJson("uvix:orders", []);
    const order = Array.isArray(orders) ? orders.find((o) => o && o.id === orderId && !o.deletedAt) : null;
    const t = order?.[kind];
    if (!t || !t.status) return res.status(404).json({ error: "not_found", message: "Vazifa topilmadi" });
    const worker = isWorker(req.user);
    if (worker && t.assigneeId !== req.user.id) return res.status(403).json({ error: "forbidden", message: "Bu vazifa sizga biriktirilmagan" });
    if (t.status === "unassigned") return res.status(409).json({ error: "unassigned", message: "Vazifaga hali mas'ul tayinlanmagan" });
    if (worker) {
      const allowed = { new: ["in_progress"], in_progress: ["done", "new"], done: [] };
      if (!(allowed[t.status] || []).includes(status)) return res.status(409).json({ error: "bad_transition", message: "Bu holatga o'tkazib bo'lmaydi" });
    }
    const now = new Date().toISOString();
    const { note, becameReady } = applyOrderTaskStatus(order, kind, status, now);
    upsertStmt.run("uvix:orders", JSON.stringify(orders));
    onTaskEvent(order.leadId ? `l:${order.leadId}` : `o:${order.id}`, `${req.user.name}: ${order.orderNumber || ""} ${KIND_LABEL[kind]} — ${STATUS_LABEL[status].toLowerCase()}${note}`);
    if (order.leadId) {
      const leads = readJson("uvix:leads", []);
      const lead = Array.isArray(leads) ? leads.find((l) => l && l.id === order.leadId) : null;
      if (lead && syncLeadStage(lead, orders, now)) upsertStmt.run("uvix:leads", JSON.stringify(leads));
    }
    const audit = readJson("uvix:audit", []);
    if (Array.isArray(audit)) {
      audit.unshift({ id: rid(), who: req.user.name, what: `${order.customer} (${order.orderNumber}): ${KIND_LABEL[kind]} — ${STATUS_LABEL[status]}${note}`, when: now });
      upsertStmt.run("uvix:audit", JSON.stringify(audit.slice(0, 500)));
    }
    if (becameReady) { try { onOrderReady(order); } catch (e) { console.error("Tayyor xabari:", e.message); } }
    const empById = new Map(readEmployees().map((e) => [e.id, e]));
    res.json({ ok: true, task: publicOrderTask(order, kind, empById) });
  }
  // Telegram tugmalari (task-buttons.js): id — «o:<buyurtma>:d|p» yoki «l:<lid>:d|p»; faqat vazifa egasi
  const parse = (id) => { const m = /^([ol]):(.+):([dp])$/.exec(id); return m && { src: m[1], id: m[2], kind: m[3] === "d" ? "design" : "print" }; };
  const find = (p) => { const l = readJson(p.src === "o" ? "uvix:orders" : "uvix:leads", []); return Array.isArray(l) ? l.find((x) => x && x.id === p.id && !x.deletedAt) : null; };
  return {
    get(id, emp) {
      const p = parse(id), t = p && find(p)?.[p.kind];
      if (!t || t.assigneeId !== emp.id) return null;
      return { new: "new", in_progress: "doing", done: "done" }[t.status] || null;
    },
    set(id, emp, state) {
      const p = parse(id);
      return callRoute(statusRoute, { params: { leadId: p.src === "o" ? `o:${p.id}` : p.id, kind: p.kind }, body: { status: state === "doing" ? "in_progress" : "done" }, user: emp });
    },
  };
}

module.exports = { registerTaskRoutes, mergeLeadTaskState, KINDS };
