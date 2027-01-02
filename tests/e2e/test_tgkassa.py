# «UVIX kassa» mini-ilovasi (/tg/kassa): kirim, material (bo'lib ham), oylik, ochiq qolganlar — bot bilan bitta qoida
import asyncio, datetime, hashlib, hmac, json, time, urllib.parse
from common import *  # noqa: F401,F403
BOT = "123456:TEST-token-for-e2e"
TODAY = datetime.date.today().isoformat()
NOW = datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z")

def init_data(uid):
    p = {"auth_date": str(int(time.time())), "query_id": "AAE1", "user": json.dumps({"id": uid, "first_name": "Ali"}, separators=(",", ":"))}
    secret = hmac.new(b"WebAppData", BOT.encode(), hashlib.sha256).digest()
    p["hash"] = hmac.new(secret, "\n".join(f"{k}={p[k]}" for k in sorted(p)).encode(), hashlib.sha256).hexdigest()
    return urllib.parse.urlencode(p)
def col(k): return json.loads(dbget(k) or "null") or []
def mine(k, f): return [x for x in col(k) if f(x) and not x.get("deletedAt")]

async def main():
    adm = admin_token(); emps = api("/api/auth/employees")["employees"]
    aid = [e for e in emps if e["role"] == "admin"][0]["id"]
    st = json.loads(api("/api/kv/uvix:settings", token=adm)["value"] or "null") or {}
    st["telegramBotToken"] = BOT; dbset("uvix:settings", st)
    dbset("uvix:staffTg", {aid: {"chatId": "555", "name": "Administrator", "linkedAt": TODAY}})
    def order(i, name, due, area, **x): return {"id": f"ka{i}", "orderNumber": f"UV-KA-{i}", "customer": name, "title": "Fartuk", "subcategory": "UVIXPRINT", "date": TODAY, "createdAt": NOW, "area": area, "agreementUzs": 1000000 + due, "manager": "Administrator", "payments": [{"id": f"kap{i}", "amount": 1000000, "date": TODAY, "paymentType": "karta", "fact": {"by": "x"}}], **x}
    dbset("uvix:orders", [order(1, "Aziz Mebel", 600000, 12), order(2, "Kamron Cafe", 0, 6), order(3, "Dilshod Reklama", 300000, 4.5), order(4, "Dilshod Reklama", 200000, 3)] + col("uvix:orders"))
    q = lambda i, kind, **x: {"id": i, "empId": aid, "chatId": "555", "status": "open", "at": NOW, "kind": kind, "line": "UVIXPRINT", **x}
    dbset("uvix:cashAsk", {"since": TODAY, "items": [q("kaopen0001", "in", amount=350000), q("kaopen0002", "what", amount=90000)]})
    errs = []; H = "#tgWebAppData=" + urllib.parse.quote(init_data(555)) + "&tgWebAppVersion=8.0"
    async with async_playwright() as pw:
        b = await pw.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, timezone_id="Asia/Tashkent")
        await ctx.route("https://telegram.org/**", lambda r: r.abort())
        pg = await ctx.new_page(); pg.on("pageerror", lambda x: errs.append(str(x)))
        L = pg.locator
        async def shot(n): await pg.wait_for_timeout(320); await pg.screenshot(path=OUT + f"kassa_{n}.png")
        async def keys(n):
            for k in str(n): await L(f".ks-kp button:text-is('{k}')").click()
            await shot("sum"); await L(".ks-kp .cta").click()
        async def fits(n): ok(f"yon tomonga surilmaydi ({n})", await pg.evaluate("[...document.querySelectorAll('.ks *')].every(e=>e.closest('svg')||e.getBoundingClientRect().right<=innerWidth+1)"))
        await pg.goto(B + "/tg/kassa"); await pg.wait_for_selector("[data-testid=tk-gate]:has-text('Telegramda')", timeout=8000); ok("Telegramsiz ma'lumot chiqmaydi", await L("[data-testid=tk-now]").count() == 0)
        await pg.goto(B + "/tg/kassa" + H); await pg.reload(); await pg.wait_for_selector("[data-testid=tk-now]", timeout=8000)
        now0 = await L("[data-testid=tk-now]").inner_text(); ok("ochiq qolgan 2 ta ko'rinadi", "2 ta ish" in await L("[data-testid=ks-open]").inner_text()); await shot("home"); await fits("bosh")
        # kirim
        await L(".ks-act .G").click(); await keys(600000); await pg.wait_for_selector(".ks-g button"); await shot("who"); await fits("kimdan")
        f = await L(".ks-g button").first.inner_text(); ok("summasi mos qarzdor birinchi", "Aziz Mebel" in f and "Summasi mos" in f, f)
        await pg.fill("input[type=search]", "zzzz"); ok("topilmasa aytiladi", await L("text=Topilmadi").count() == 1); await pg.fill("input[type=search]", "aziz")
        await L(".ks-g button").first.click(); ok("qarzi yopilishi oldindan ko'rinadi", "Qarzi yopiladi" in await L(".ks-wh").inner_text()); ok("hali hech narsa yozilmadi", not mine("uvix:transfers", lambda x: x.get("via") == "tgapp"))
        await L(".ks-ch button", has_text="qolgan puli").click(); await shot("note"); await L(".ks-ft .cta").click(); await pg.wait_for_selector("[data-testid=ks-ok]"); await shot("ok")
        pays = [p for p in next(o for o in col("uvix:orders") if o["id"] == "ka1")["payments"] if not p.get("deletedAt")]; ok("buyurtmaga to'lov yozildi", sum(p["amount"] for p in pays) == 1600000 and "qolgan puli" in pays[-1]["comment"], pays[-1])
        await L("text=Davom etish").click(); await pg.wait_for_selector("[data-testid=ks-has]"); await shot("has"); await L("[data-testid=ks-has] .ks-op2").first.click()
        for k in "250000": await L(f".ks-kp button:text-is('{k}')").click()
        await shot("hassum"); await fits("material summasi"); await L("text=Yozish").click(); await pg.wait_for_selector("[data-testid=tk-toast]"); await pg.wait_for_timeout(500)
        o = next(o for o in col("uvix:orders") if o["id"] == "ka1"); ok("materiali summasi buyurtmaga yozildi, chiqim emas", o.get("materialSum") == 250000 and o.get("matHas") and not mine("uvix:transactions", lambda x: x.get("source") == "tgapp"), o.get("materialSum"))
        await L("[data-testid=tk-undo]").click(); await pg.wait_for_timeout(900); o = next(o for o in col("uvix:orders") if o["id"] == "ka1"); ok("material bekor qilindi, kirim qaytarilishi ham joyida", not o.get("matHas") and "+600 000" in await L("[data-testid=tk-toast]").inner_text())
        await pg.wait_for_selector("[data-testid=tk-toast]"); ok("bosh ekranda yozuv va yangi qoldiq", "Aziz Mebel" in await L(".ks-r").first.inner_text() and await L("[data-testid=tk-now]").inner_text() != now0); await shot("after")
        await L("[data-testid=tk-undo]").click(); await pg.wait_for_timeout(900); pays = [p for p in next(o for o in col("uvix:orders") if o["id"] == "ka1")["payments"] if not p.get("deletedAt")]
        ok("«Bekor qilish» hammasini qaytaradi", sum(p["amount"] for p in pays) == 1000000 and await L("[data-testid=tk-now]").inner_text() == now0)
        # ikki ishi bor mijoz
        await L(".ks-act .G").click(); await keys(500000); await pg.fill("input[type=search]", "dilshod"); await L(".ks-g button").first.click(); await pg.wait_for_selector(".ks-op2"); await shot("which"); await L(".ks-op2", has_text="Hammasiga").click(); await L(".ks-ft .cta").click(); await pg.wait_for_selector("[data-testid=ks-ok]")
        ok("ikkala ishining qarzi yopildi", all(sum(p["amount"] for p in o["payments"]) == o["agreementUzs"] for o in col("uvix:orders") if o["id"] in ("ka3", "ka4"))); await L("text=Davom etish").click()
        await L("[data-testid=ks-has] .ks-op2").nth(1).click(); await pg.wait_for_timeout(900); await L("text=Keyin aytaman").click(); await pg.wait_for_selector("[data-testid=tk-now]"); os = {o["id"]: o for o in col("uvix:orders")}; ok("ikki ishga ketma-ket so'raldi: yo'q va keyin", sum(1 for i in ("ka3", "ka4") if os[i].get("matNone")) == 1)
        # material: bo'lib yozish
        await L(".ks-act .R").click(); await keys(1800000); await shot("type"); await L("[data-v='Material']").click(); await pg.wait_for_selector(".ks-g button"); await shot("mat"); await L("text=Bo'lib yozish").click()
        await L("[data-v='ka1']").click(); await L("[data-v='ka2']").click(); await L("text=2 ta ishga bo'lish").click(); await shot("split"); await L(".ks-al input").first.fill("1000000")
        ok("qolgani oxirgisiga tushadi", await L(".ks-al input").last.input_value() == "800 000"); await L("text=Shunday yozish").click(); await pg.wait_for_selector("[data-testid=ks-ok]")
        t = mine("uvix:transactions", lambda x: x.get("source") == "tgapp"); ok("material ikki buyurtmaga, jami aynan", sorted((x["amount"], x.get("relatedOrderId")) for x in t) == [(800000, "ka2"), (1000000, "ka1")], t); await L("text=Tayyor").click()
        # xodimga
        await L(".ks-act .R").click(); await keys(500000); await L("[data-v='Xodimga']").click(); await pg.wait_for_selector(".ks-g button"); await shot("emp"); await L(".ks-g button").first.click(); await L("text=Avans").click(); await pg.wait_for_selector("[data-testid=ks-ok]")
        t = mine("uvix:transactions", lambda x: x.get("category") == "Xodimlar" and x.get("source") == "tgapp"); ok("avans xodim nomiga", len(t) == 1 and t[0].get("employeeId") and t[0]["subcategory"] == "Avans", t); await L("text=Tayyor").click()
        # ochiq qolganlar
        await L("[data-testid=ks-open]").click(); await shot("open"); await L("text=Kimdanligini tanlash").click(); await pg.wait_for_selector(".ks-g button"); ok("savolning summasi tayyor", "350 000" in await L(".ks-bar").inner_text())
        await L("text=Yangi mijoz").click(); await pg.fill("input[aria-label=Ismi]", "Nodir aka"); await shot("newc"); await L(".ks-ft .cta").click(); await L(".ks-ft .cta").click(); await pg.wait_for_selector("[data-testid=ks-ok]")
        a = next(x for x in json.loads(dbget("uvix:cashAsk"))["items"] if x["id"] == "kaopen0001"); ok("botdagi savol yopildi, mijoz ochildi", a["status"] == "done" and any(l["customer"] == "Nodir aka" for l in col("uvix:leads")), a)
        await L("text=Tayyor").click(); ok("ochiq qolganlarga qaytadi, bittasi qoldi", await L("[data-open]").count() == 1); await L("text=Hech narsa").click(); await pg.wait_for_selector("text=Hammasi joyida"); await shot("empty")
        # yorug' ko'rinish, kichik telefon
        await ctx.add_init_script("window.Telegram={WebApp:{initData:'',colorScheme:'light',ready(){},expand(){}}}")
        p2 = await ctx.new_page(); p2.on("pageerror", lambda x: errs.append(str(x))); await p2.set_viewport_size({"width": 360, "height": 640}); await p2.goto(B + "/tg/kassa" + H); await p2.wait_for_selector("[data-testid=tk-now]", timeout=8000); await p2.wait_for_timeout(400); await p2.screenshot(path=OUT + "kassa_light.png")
        ok("360 px: sig'adi", await p2.evaluate("document.documentElement.scrollWidth<=innerWidth"))
        await p2.locator("nav button", has_text="Kalendar").click(); await p2.wait_for_selector("[data-testid=tk-day]"); await p2.wait_for_timeout(500); await p2.screenshot(path=OUT + "kassa_light_cal.png")
        await b.close()
    ok("JS xatosi yo'q", not errs, errs)
    finish()
asyncio.run(main())
