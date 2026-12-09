# 166: Kassalar — naqd sanash (ilovada), «Hisobsiz farq», kassa boti sozlamasi, smetasiz buyurtma belgisi
import asyncio, datetime, json
from common import *  # noqa: F401,F403
TODAY = datetime.date.today().isoformat()

def kv(key, tok): return json.loads(api("/api/kv/" + key, token=tok)["value"])
f = lambda v: ("−" if v < 0 else "") + f"{abs(round(v)):,}".replace(",", " ")

async def main():
    adm = admin_token()
    lst = orders(adm)
    lst.append({"id": "bot1", "orderNumber": "UV-261031-077", "date": TODAY, "customer": "Jasur Bot", "subcategory": "UVIXPRINT", "title": "", "agreementUzs": 3000000, "smetaPending": True, "source": "bot",
                "payments": [{"id": "pb1", "amount": 1000000, "date": TODAY, "paymentType": "naqd", "createdBy": "Administrator", "batchId": "b1"}], "createdBy": "Administrator", "createdAt": TODAY + "T10:00:00Z", "prodStage": "design"})
    dbset("uvix:orders", lst)
    dbset("uvix:transactions", [])
    exp = api("/api/kassa/cash-day?line=UVIXPRINT", token=adm)
    ok("server: bugungi naqd hisobi (ertalab + kirim − chiqim = kutilgan)", exp.get("expected") == exp["open"] + exp["in"] - exp["out"] + exp["tr"] and exp["in"] >= 1000000, exp)
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1280, "height": 900}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append("D:" + str(e)))
        await dlogin(d, "Administrator", "0000")
        await nav(d, "Kassalar"); await d.wait_for_timeout(1200)
        strip = d.locator("[data-testid=cash-count]")
        ok("Naqd sanash bloki: ikkala yo'nalish, bugun sanalmagan", await strip.locator("[data-cash-line]").count() == 2 and await strip.locator("[data-counted='0']").count() == 2)
        before = await d.locator("[data-kassa-row='UVIXPRINT:naqd'] [data-bal]").inner_text()
        await d.locator("[data-testid=cash-count-UVIXPRINT]").click(); await d.wait_for_timeout(700)
        modal = d.locator("[data-testid=count-modal]")
        ok("modal: kassada bo'lishi kerak", f(exp["expected"]) in await modal.inner_text(), await modal.inner_text())
        await d.locator("[data-testid=count-amount]").fill(str(exp["expected"])); await d.wait_for_timeout(150)
        ok("mos summa — «Mos»", await d.locator("[data-testid=count-diff]").get_attribute("data-ok") == "1")
        await d.locator("[data-testid=count-amount]").fill(str(exp["expected"] - 20000)); await d.wait_for_timeout(150)
        ok("kam summa — farq −20 000", await d.locator("[data-testid=count-diff]").get_attribute("data-ok") == "0" and "−20 000" in await d.locator("[data-testid=count-diff]").inner_text())
        await d.locator("[data-testid=count-note]").fill("taksiga berildi")
        await d.screenshot(path=OUT + "cashcount_modal.png")
        await d.locator("[data-testid=count-save]").click(); await d.wait_for_timeout(1000)
        tr = kv("uvix:transfers", adm)
        ok("yozuv: kind=count, farq −20 000, sabab, ilovadan", len(tr) == 1 and tr[0]["kind"] == "count" and tr[0]["diff"] == -20000 and tr[0]["note"] == "taksiga berildi" and tr[0]["via"] == "app" and tr[0]["createdBy"] == "Administrator", tr)
        ok("blok: UVIXPRINT bugun sanalgan, farq bilan", await strip.locator("[data-cash-line=UVIXPRINT] [data-counted='1']").count() == 1 and "−20 000" in await strip.locator("[data-cash-line=UVIXPRINT]").inner_text())
        after = await d.locator("[data-kassa-row='UVIXPRINT:naqd'] [data-bal]").inner_text()
        tonum = lambda s: int(s.replace("−", "-").replace(" ", "").replace(" ", "") or 0)
        ok("naqd qoldiq farqqa kamaydi", tonum(after) == tonum(before) - 20000, (before, after))
        ok("«Ichki o'tkazmalar»da sanash ko'rinmaydi", await d.locator("[data-transfer]").count() == 0)
        await d.screenshot(path=OUT + "cashcount_after.png")
        await d.locator("[data-kassa-row='UVIXPRINT:naqd']").click(); await d.wait_for_timeout(600)
        mv = await d.locator("[data-testid=kassa-moves]").inner_text()
        ok("Harakatlar: «Hisobsiz farq» −20 000", "Hisobsiz farq" in mv and "taksiga berildi" in mv, mv[:400])
        # Sozlamalar: kechki sanash vaqti
        await nav(d, "Sozlamalar"); await d.locator("[data-section=integratsiya]").click(); await d.wait_for_timeout(900)
        card = d.locator("[data-testid=cash-count-settings]")
        ok("Sozlamalar: kechki naqd sanash (standart 20:00, yoqilgan)", await card.count() == 1 and await d.locator("[data-testid=cash-count-time]").input_value() == "20:00" and await d.locator("[data-testid=cash-count-on]").is_checked())
        await d.locator("[data-testid=cash-count-time]").fill("19:30"); await d.wait_for_timeout(900)
        ok("vaqt saqlandi", kv("uvix:settings", adm).get("cashCountTime") == "19:30", kv("uvix:settings", adm).get("cashCountTime"))
        # Smetasiz (bot) buyurtma — belgi
        await nav(d, "Buyurtmalar"); await d.wait_for_timeout(1200)
        row = d.locator("[data-order='UV-261031-077']")
        if await row.count():
            ok("ro'yxatda «smeta yo'q» belgisi", await row.first.locator("[data-smeta-pending]").count() == 1)
            await row.first.click(); await d.wait_for_timeout(700)
            ok("buyurtma panelida «Smeta to'ldirilmagan»", await d.locator("[data-testid=smeta-pending]").count() >= 1)
        else:
            ok("bot buyurtmasi ro'yxatda", False, "topilmadi")
        await b.close()
    # Huquq: operator kassani sanay olmaydi
    r = api("/api/kassa/count", {"line": "UVIXPRINT", "counted": 1}, api("/api/auth/login", {"employeeId": "aziza", "pin": "1234"})["token"])
    ok("operator: sanash taqiqlangan", r.get("_code") == 403, r)
    ok("JS xatolar yo'q", not errs, errs)
    finish()

asyncio.run(main())
