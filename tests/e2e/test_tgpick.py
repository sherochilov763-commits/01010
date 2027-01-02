# Kassa boti savollari: «Rasmi bilan tanlash» oynasi (/tg/tanlash) va Xodimlar → «Olgan puli»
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

async def main():
    adm = admin_token()
    aid = [e for e in api("/api/auth/employees")["employees"] if e["role"] == "admin"][0]["id"]
    st = json.loads(api("/api/kv/uvix:settings", token=adm)["value"] or "null") or {}
    st["telegramBotToken"] = BOT; dbset("uvix:settings", st)
    dbset("uvix:staffTg", {aid: {"chatId": "555", "name": "Administrator", "linkedAt": TODAY}})
    def order(i, name, due, area): return {"id": f"tp{i}", "orderNumber": f"UV-TP-{i}", "customer": name, "title": "Fartuk", "subcategory": "UVIXPRINT", "date": TODAY, "createdAt": NOW, "area": area, "agreementUzs": 1000000 + due, "manager": "Administrator", "payments": [{"id": f"tpp{i}", "amount": 1000000, "date": TODAY, "paymentType": "karta"}]}
    dbset("uvix:orders", [order(1, "Aziz Mebel", 600000, 12), order(2, "Kamron Cafe", 0, 6), order(3, "Dilshod Reklama", 0, 4.5)] + (json.loads(dbget("uvix:orders")) or []))
    q = lambda i, kind, **x: {"id": i, "empId": aid, "chatId": "555", "status": "open", "at": NOW, "kind": kind, "amount": 600000, "line": "UVIXPRINT", **x}
    dbset("uvix:transactions", [{"id": "tpx", "type": "chiqim", "date": TODAY, "amount": 600000, "paymentType": "naqd", "category": "Material", "subcategory": "Boshqa material", "line": "UVIXPRINT", "note": "akril", "createdBy": "Administrator", "createdAt": NOW},
        {"id": "tpw", "type": "chiqim", "date": TODAY, "amount": 1500000, "paymentType": "karta", "category": "Xodimlar", "subcategory": "Oylik", "employeeId": aid, "line": "UVIXPRINT", "note": "", "createdBy": "Administrator", "createdAt": NOW}] + (json.loads(dbget("uvix:transactions")) or []))
    dbset("uvix:cashAsk", {"since": TODAY, "items": [q("askin00001", "in"), q("askmat0001", "mat", src="tx", ref="tpx", date=TODAY)]})
    errs = []; H = "#tgWebAppData=" + urllib.parse.quote(init_data(555)) + "&tgWebAppVersion=8.0"
    async with async_playwright() as pw:
        b = await pw.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, timezone_id="Asia/Tashkent")
        await ctx.route("https://telegram.org/**", lambda r: r.abort())
        pg = await ctx.new_page(); pg.on("pageerror", lambda x: errs.append(str(x)))
        await pg.goto(B + "/tg/tanlash?ask=askin00001"); await pg.wait_for_selector(".tp-m:has-text('Telegramda ochiladi')", timeout=8000)
        ok("Telegramsiz ochilsa — ma'lumot chiqmaydi", await pg.locator(".tp-c").count() == 0)
        await pg.goto(B + "/tg/tanlash?ask=askin00001" + H); await pg.reload(); await pg.wait_for_selector(".tp-c", timeout=8000)
        ok("«Kimdan?»: summa va qarzdor birinchi", "600 000" in await pg.locator(".tp-top").inner_text() and "Aziz Mebel" in await pg.locator(".tp-c").first.inner_text(), await pg.locator(".tp-c").first.inner_text())
        ok("yon tomonga surilmaydi", await pg.evaluate("document.documentElement.scrollWidth<=innerWidth"))
        await pg.wait_for_timeout(300); await pg.screenshot(path=OUT + "tgpick_who.png")
        await pg.fill(".tp-top input", "kamron"); ok("qidirish", await pg.locator(".tp-c").count() == 1)
        await pg.fill(".tp-top input", "zzzz"); ok("topilmasa — aytiladi", await pg.locator("text=Topilmadi").count() == 1)
        await pg.fill(".tp-top input", ""); await pg.locator(".tp-c", has_text="Aziz Mebel").first.click(); await pg.wait_for_selector("text=Davomi botda", timeout=8000)
        a = next(x for x in json.loads(dbget("uvix:cashAsk"))["items"] if x["id"] == "askin00001")
        ok("tanlov botga o'tdi, hali hech narsa yozilmadi", a["stage"] == "note" and a["acc"]["name"] == "Aziz Mebel" and a["status"] == "open", a)
        await pg.goto(B + "/tg/tanlash?ask=askmat0001" + H); await pg.wait_for_selector(".tp-c", timeout=8000)
        ok("«Qaysi buyurtmaga?»: material kutayotganlar", "Material kutilyapti" in await pg.locator("h2").first.inner_text())
        await pg.screenshot(path=OUT + "tgpick_mat.png")
        await pg.locator(".tp-c", has_text="Dilshod Reklama").first.click(); await pg.wait_for_selector("text=Davomi botda", timeout=8000)
        t = next(x for x in json.loads(dbget("uvix:transactions")) if x["id"] == "tpx"); ok("material buyurtmaga bog'landi", t.get("relatedOrderId") == "tp3" and t["amount"] == 600000, t)
        await pg.goto(B + "/tg/tanlash?ask=askmat0001" + H); await pg.reload(); await pg.wait_for_selector("text=javob berib bo'lingan", timeout=8000); ok("yopilgan savol qayta ochilmaydi", True)
        await pg.goto(B + "/tg/kalendar" + H); await pg.wait_for_selector("[data-testid=tk-now]", timeout=8000); ok("kalendar oynasi joyida", True)
        for nm, w in (("phone", 390), ("desk", 1280)):
            p2 = await b.new_page(viewport={"width": w, "height": 860}, timezone_id="Asia/Tashkent"); p2.on("pageerror", lambda x: errs.append(str(x)))
            if nm == "desk": await dlogin(p2, "Administrator", "0000"); await nav(p2, "Xodimlar")
            else:
                await mob_login(p2, "Administrator", "0000"); await p2.wait_for_timeout(2500)
                await p2.locator(".uvix-bottomnav [data-tab=__more]").click(); await p2.wait_for_timeout(700)
                await p2.locator("[data-tile='employees']").click()
            await p2.wait_for_selector("[data-testid=staff-pay]", timeout=10000); await p2.locator(f"[data-staff-pay='{aid}']").click()
            ok(f"Olgan puli ({nm}): karta orqali oylik ham bor", "1 500 000" in await p2.locator("[data-testid=staff-pay]").inner_text(), await p2.locator("[data-testid=staff-pay]").inner_text())
            await p2.locator("[data-testid=staff-pay]").scroll_into_view_if_needed(); await p2.screenshot(path=OUT + f"staffpay_{nm}.png")
        await b.close()
    ok("JS xatosi yo'q", not errs, errs)
    finish()
asyncio.run(main())
