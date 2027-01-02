# Umumiy yordamchilar: haqiqiy backend (E2E_BASE) va Playwright bilan sinov
import asyncio, json, os, sqlite3, sys, urllib.request, urllib.error
from playwright.async_api import async_playwright  # noqa: F401 (to'plamlar shu yerdan oladi)

# Soxta vaqt (run.sh, libfaketime): server va Python testlar «bugun 20:00» da ishlaydi. Brauzerni libfaketime ostida
# ishga tushirib bo'lmaydi (taymerlari buziladi) — uni chiqarib, soatini Playwright orqali shu soxta vaqtga qo'yamiz.
FAKE_CLOCK = True  # vaqtga bog'liq bo'lmagan va taymerdagi xatoni tekshiradigan to'plam o'chirib qo'yishi mumkin (test_errors)
if os.environ.get("FAKETIME"):
    import datetime as _dt
    from playwright.async_api import Browser as _Browser, BrowserType as _BrowserType
    _FT_ENV = ("LD_PRELOAD", "FAKETIME", "DONT_FAKE_MONOTONIC", "FAKETIME_DONT_FAKE_MONOTONIC")
    _launch = _BrowserType.launch
    async def _launch_real(self, *a, **kw):
        kw.setdefault("env", {k: v for k, v in os.environ.items() if k not in _FT_ENV})
        return await _launch(self, *a, **kw)
    _BrowserType.launch = _launch_real
    _new_context = _Browser.new_context
    async def _new_context_ft(self, *a, **kw):
        ctx = await _new_context(self, *a, **kw)
        if not sys.modules[__name__].FAKE_CLOCK:
            return ctx
        # Soat vositasi `performance`ni almashtiradi — ilova esa «qayta yuklandimi»ni performance.getEntriesByType bilan biladi
        await ctx.add_init_script("try{window.__uvGE=performance.getEntriesByType.bind(performance)}catch(e){}")
        await ctx.clock.install(time=_dt.datetime.now(_dt.timezone.utc))  # Python ham soxta vaqtda; install — qayta yuklashda ham uzluksiz
        await ctx.add_init_script("try{if(window.__uvGE){const p=window.performance;if(p.getEntriesByType!==window.__uvGE)Object.defineProperty(p,'getEntriesByType',{value:window.__uvGE,configurable:true})}}catch(e){}")
        return ctx
    _Browser.new_context = _new_context_ft
    async def _new_page_ft(self, *a, **kw):
        ctx = await self.new_context(*a, **kw)
        pg = await ctx.new_page()
        pg.on("close", lambda _: asyncio.ensure_future(ctx.close()))
        return pg
    _Browser.new_page = _new_page_ft
    # Playwright drayveri (Node) ham libfaketime ostida qolmasin — aks holda ba'zi versiyalarda (1.56) clock.install
    # vaqtni drayver soatiga nisbatan hisoblab, brauzerga haqiqiy vaqtni beradi. Drayverni soxta vaqtsiz ishga tushiramiz.
    from playwright.async_api import async_playwright as _async_playwright
    class _PlaywrightNoFT:
        def __init__(self): self._cm = _async_playwright()
        async def __aenter__(self):
            saved = {k: os.environ.pop(k) for k in _FT_ENV if k in os.environ}
            try: return await self._cm.__aenter__()
            finally: os.environ.update(saved)
        async def __aexit__(self, *a): return await self._cm.__aexit__(*a)
    async_playwright = _PlaywrightNoFT

B = os.environ.get("E2E_BASE", "http://localhost:4990")
DB = os.environ.get("E2E_DB", "")
OUT = os.environ.get("E2E_OUT", os.path.join(os.path.dirname(__file__), "out")) + "/"
S = OUT
os.makedirs(OUT, exist_ok=True)

def api(path, body=None, token=None, method=None, raw=False):
    req = urllib.request.Request(B + path, data=json.dumps(body).encode() if body is not None else None, method=method or ("POST" if body is not None else "GET"),
                                 headers={"content-type": "application/json", **({"authorization": "Bearer " + token} if token else {})})
    try:
        with urllib.request.urlopen(req) as r:
            data = r.read(); return data if raw else json.loads(data)
    except urllib.error.HTTPError as e:
        return {"_code": e.code, **json.loads(e.read() or b"{}")}

def dbset(key, val):
    c = sqlite3.connect(DB); c.execute("insert or replace into kv_store(key,value) values(?,?)", (key, json.dumps(val))); c.commit(); c.close()

def dbget(key):
    c = sqlite3.connect(DB); r = c.execute("select value from kv_store where key=?", (key,)).fetchone(); c.close()
    return r[0] if r else "null"

# Chat xabarlari — alohida jadvalda (backend/chat-store.js). dbset("uvix:telegramMessages", {...}) baribir ishlaydi:
# server keyingi so'rovda uni jadvalga to'liq ko'chiradi. O'qish — shu yerdan: {chatId: [xabar, ...]} (eskisi birinchi)
def dbmsgs():
    c = sqlite3.connect(DB)
    try:
        rows = c.execute("select chat_id, data from chat_messages order by chat_id, date, id").fetchall()
    except sqlite3.OperationalError:
        rows = []
    legacy = c.execute("select value from kv_store where key='uvix:telegramMessages'").fetchone()
    c.close()
    if legacy: return json.loads(legacy[0])
    out = {}
    for cid, d in rows: out.setdefault(cid, []).append(json.loads(d))
    return out

OK = []
def ok(name, cond, info=""):
    OK.append((name, bool(cond))); print(("PASS " if cond else "FAIL ") + name, "" if cond else info, flush=True)
def finish():
    n = sum(1 for _, c in OK if c)
    print(f"\n{n}/{len(OK)} o'tdi")
    sys.exit(0 if n == len(OK) and OK else 1)

def admin_token():
    aid = [e for e in api("/api/auth/employees")["employees"] if e["role"] == "admin"][0]["id"]
    return api("/api/auth/login", {"employeeId": aid, "pin": "0000"})["token"]

LIST_DEFAULT = "localStorage.setItem('uvix_orders_view_def','list'), localStorage.setItem('uvix_cust_from','2000-01-01')"  # «Mijoz bo'yicha» 2027-yanvardan, testlar 2026-oktabrda; eski testlar «Ro'yxat» bilan boshlanadi

async def dlogin(pg, name, pin):
    await pg.goto(B); await pg.evaluate(LIST_DEFAULT); await pg.wait_for_selector("[data-testid=desktop-login]"); await pg.wait_for_timeout(400)
    await pg.locator("[data-testid=dl-person]").click(); await pg.wait_for_timeout(200)
    await pg.locator(".dl-options button", has_text=name).first.click(); await pg.wait_for_timeout(200)
    await pg.keyboard.type(pin); await pg.keyboard.press("Enter")
    await pg.wait_for_selector("[data-testid=desktop-login]", state="detached", timeout=10000); await pg.wait_for_timeout(1500)

async def mob_login(pg, name, pin):
    await pg.goto(B); await pg.evaluate(LIST_DEFAULT); await pg.wait_for_selector(".ul-person, .ul-pad", timeout=15000)
    if await pg.locator(".ul-person").count(): await pg.locator(".ul-person", has_text=name).click()
    for d in pin: await pg.locator(f".ul-key[aria-label='{d}']").click()
    await pg.locator(".ul-primary", has_text="Kirish").click()

# Menyu A varianti (121-eskiz): bu bo'limlar ota bo'lim ichida — menyuda bo'lmasa, o'sha yo'l bilan ochiladi
# 171: «Kassalar» → «Pul»; Rasxod (rahbar/kassa huquqi bilan) → Pul ichidagi «Rasxodlar» tahlili; Karta → Pul → birinchi karta hamyoni
NAV_ALIAS = {"Kassalar": "Pul"}
NAV_INSIDE = {
    "Rasxod": ("Pul", ["[role=tab][data-tab=rx]"]),
    "Operatsiyalar": ("Pul", ["[role=tab][data-tab=moves]", "[data-moves=all]"]),
    "Karta": ("Pul", ["[role=tab][data-tab=bal]", "[data-testid=pul-wallets] [data-w^='card:']"]),
    "Davomat": ("Xodimlar", ["[data-testid=section-tabs] [data-tab=attendance]"]),
    "Kategoriyalar": ("Sozlamalar", ["[data-section=bolimlar]", "[data-testid=modules-section] button:has-text('Kategoriyalar')"]),
}
async def nav(pg, name):
    name = NAV_ALIAS.get(name, name)
    found = await pg.evaluate(f"(() => {{ const b = [...document.querySelectorAll('.uvix-nav-item')].find(b=>b.textContent.trim().startsWith({name!r}) && ({name!r} !== 'Karta' || !b.textContent.includes('rasxodlari'))); if (b) b.click(); return !!b; }})()")
    if not found and name in NAV_INSIDE:
        parent, steps = NAV_INSIDE[name]
        await nav(pg, parent)
        for sel in steps:
            await pg.locator(sel).first.click(); await pg.wait_for_timeout(700)
    elif not found:
        raise RuntimeError(f"menyuda yo'q: {name}")
    await pg.wait_for_timeout(1100)

# Yangi rasxod formasi: Rasxod bo'limi (operator) — «Yangi rasxod»; Pul (rahbar) — hamyon → «Kirim / chiqim» → rasxod formasi
async def new_expense(pg):
    b = pg.locator("button", has_text="Yangi rasxod")
    if await b.count():
        await b.first.click()
    else:
        await pg.locator("[role=tab][data-tab=bal]").first.click(); await pg.wait_for_timeout(500)
        cash = pg.locator("[data-testid=pul-wallets] [data-w^='naqd:']")
        if await cash.count(): await cash.first.click(); await pg.wait_for_timeout(300)
        await pg.locator("[data-testid=wallet-add]").click(); await pg.wait_for_timeout(300)
        await pg.locator("[data-testid=wallet-add-expense]").click()
    await pg.wait_for_timeout(600)

async def close_modal(pg):
    await pg.locator(".uvix-modal-panel [aria-label=Yopish]").last.click(); await pg.wait_for_timeout(500)

# ---- Buyurtma/jurnal yordamchilari ----
def orders(tok): return json.loads(api("/api/kv/uvix:orders", token=tok)["value"])
def order(tok, num): return [o for o in orders(tok) if o["orderNumber"] == num][0]
def audit(tok): return json.loads(api("/api/kv/uvix:audit", token=tok)["value"])
async def open_payments(pg, num):
    row = pg.locator("tr.uvix-row", has_text=num)
    await row.hover(); await row.locator("[aria-label=\"To'lovlar\"]").click(); await pg.wait_for_timeout(500)

# ---- Ishchi: «Surib yakunlang» va kartani o'ngga surish (5 soniya «Bekor qilish» bilan) ----
async def slide_done(pg, slider, commit=True):
    knob = slider.locator("[role=slider]")
    kb = await knob.bounding_box(); sb = await slider.bounding_box()
    y = kb["y"] + kb["height"] / 2
    await pg.mouse.move(kb["x"] + kb["width"] / 2, y); await pg.mouse.down()
    end = sb["x"] + sb["width"] - 10
    for i in range(1, 13): await pg.mouse.move(kb["x"] + kb["width"] / 2 + (end - kb["x"]) * i / 12, y); await pg.wait_for_timeout(15)
    await pg.mouse.up(); await pg.wait_for_timeout(300)
    if commit: await pg.wait_for_timeout(5600)

async def swipe_card(pg, card, commit=True):
    bb = await card.bounding_box()
    await pg.mouse.move(bb["x"] + 30, bb["y"] + bb["height"] / 2); await pg.mouse.down()
    for i in range(1, 8): await pg.mouse.move(bb["x"] + 30 + i * 20, bb["y"] + bb["height"] / 2); await pg.wait_for_timeout(20)
    await pg.mouse.up(); await pg.wait_for_timeout(400)
    if commit: await pg.wait_for_timeout(5600)
