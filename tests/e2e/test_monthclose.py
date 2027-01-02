# Pul: oyni yopish — banner, yopish oynasi, yopilgan oy, qoldiq belgisi, kechikkan yozuv, qayta ochish (kompyuter va telefon)
import asyncio, datetime, json
from common import *  # noqa: F401,F403
T = datetime.date.today(); TODAY = T.isoformat(); CUR = TODAY[:7]
PD = T.replace(day=1) - datetime.timedelta(days=1); PREV = PD.isoformat()[:7]; PDAY = PD.replace(day=20).isoformat()
M = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"]
PN, CN = M[PD.month - 1], M[T.month - 1]
def kv(key, tok): return json.loads(api("/api/kv/" + key, token=tok)["value"])
num = lambda s: int("".join(c for c in s.replace("−", "-") if c.isdigit() or c == "-") or 0)

async def main():
    adm = admin_token(); errs = []
    F = {"by": "cash", "via": "pul"}
    P = lambda i, d, a: {"id": i, "amount": a, "date": d, "paymentType": "naqd", "createdBy": "Administrator", "createdAt": d + "T06:20:00Z", "fact": F}
    dbset("uvix:orders", [{"id": "mc1", "orderNumber": "UV-MC-1", "date": PDAY, "customer": "Yopish Mijoz", "subcategory": "UVIXPRINT", "title": "", "agreementUzs": 9000000, "payments": [P("a", PDAY, 4850000), P("b", TODAY, 900000)], "createdBy": "Administrator"}])
    dbset("uvix:transactions", [{"id": "mt", "type": "chiqim", "date": TODAY, "amount": 250000, "paymentType": "naqd", "category": "Transport", "subcategory": "Taksi", "line": "UVIXPRINT", "createdBy": "Administrator", "createdAt": TODAY + "T07:00:00Z"}])
    dbset("uvix:transfers", [{"id": "op", "kind": "opening", "date": PREV + "-01", "to": {"line": "UVIXPRINT", "type": "naqd"}, "amount": 0, "createdAt": PREV + "-01T05:00:00Z"}])
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1280, "height": 900}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append("D:" + str(e)))
        await dlogin(d, "Administrator", "0000"); await nav(d, "Kassalar"); await d.wait_for_timeout(1200)
        tot = d.locator("[data-testid=kassa-hero-total]"); L = d.locator
        ok("yopilmagan: o'tgan oy puli qo'shilib turibdi", num(await tot.inner_text()) == 5500000, await tot.inner_text())
        t = await L("[data-testid=close-banner]").inner_text(); ok("banner: oy nomi va summasi", PN in t and "4 850 000" in t.replace("\u00a0", " "), t)
        await L("[data-testid=close-open]").click(); await d.wait_for_selector("[data-testid=close-total]"); await d.wait_for_timeout(300); await d.screenshot(path=OUT + "mc_modal.png")
        ok("oynada har kassaning summasi", "4 850 000" in (await L("[data-close-row='UVIXPRINT:naqd']").inner_text()).replace("\u00a0", " ") and num(await L("[data-testid=close-total]").inner_text()) == 4850000)
        ok("bosilmaguncha hech narsa yozilmadi", len(kv("uvix:transfers", adm)) == 1)
        await L("[data-testid=close-save]").click(); await d.wait_for_timeout(1200)
        ok("yangi oy noldan: faqat shu oy puli", num(await tot.inner_text()) == 650000 and CN in await L("[data-testid=kassa-hero-label]").inner_text(), await tot.inner_text())
        ok("banner yo'qoldi", await L("[data-testid=close-banner]").count() == 0)
        ok("hamyonda ham 650 000", num(await L("[data-w='naqd:UVIXPRINT'] [data-w-bal]").inner_text()) == 650000 and num(await L("[data-testid=w-balance] [data-w=close]").inner_text()) == 650000)
        await d.screenshot(path=OUT + "mc_new.png")
        await L("[data-testid=hero-prev]").click(); await d.wait_for_timeout(500); await d.screenshot(path=OUT + "mc_closed.png")
        ok("yopilgan oy o'z summasi bilan", num(await tot.inner_text()) == 4850000 and "yopilgan" in await L("[data-testid=closed-card]").inner_text() and await L("[data-testid=w-closed]").count() == 1)
        await L("[data-testid=close-rest]").click(); await d.wait_for_selector("[data-rest=move]"); await L("[data-rest=move]").click(); await L("[data-carry='UVIXPRINT:naqd']").fill("2000000"); await d.wait_for_timeout(150); await d.screenshot(path=OUT + "mc_rest.png")
        await L("[data-testid=close-save]").click(); await d.wait_for_timeout(1000)
        ok("o'tkazilgani yozildi", "2 000 000" in (await L("[data-testid=closed-card]").inner_text()).replace("\u00a0", " "), await L("[data-testid=closed-card]").inner_text())
        await L("[data-testid=close-back]").click(); await d.wait_for_timeout(400); ok("yangi oyga faqat yozilgan summa o'tdi", num(await tot.inner_text()) == 2650000, await tot.inner_text())
        # kechikkan rasxod
        await L("[data-testid=wallet-add]").click(); await d.wait_for_timeout(300); await L("[data-testid=wallet-add-expense]").click(); await d.wait_for_timeout(800)
        fm = L(".uvix-modal-panel").last
        await fm.locator("input[type=date]").fill(PDAY); await fm.locator("input[inputmode=numeric]").first.fill("100000"); await fm.get_by_text("Naqd", exact=True).first.click()
        await fm.get_by_role("button", name="Saqlash").click(); await d.wait_for_selector("[data-testid=late-modal]"); await d.wait_for_timeout(250); await d.screenshot(path=OUT + "mc_late.png")
        ok("javobsiz yozilmaydi", len(kv("uvix:transactions", adm)) == 1)
        await L("[data-late=keep]").click(); await d.wait_for_timeout(1300)
        tx = [x for x in kv("uvix:transactions", adm) if x["id"] != "mt"]; ok("o'z oyiga yozildi", len(tx) == 1 and tx[0]["date"] == PDAY and tx[0]["amount"] == 100000, tx)
        await nav(d, "Kassalar"); await d.wait_for_timeout(900); ok("yangi oy o'zgarmadi", num(await tot.inner_text()) == 2650000, await tot.inner_text())
        r = api("/api/kassa/close?month=" + PREV, token=adm); ok("yopilgan oy summasi yangilandi", r["sums"]["UVIXPRINT"]["naqd"] == 4750000, r)
        # telefon
        mctx = await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Asia/Tashkent", storage_state=await d.context.storage_state())
        m = await mctx.new_page(); m.on("pageerror", lambda e: errs.append("M:" + str(e)))
        await m.goto(d.url); await m.wait_for_timeout(1800)
        if await m.locator("[data-testid=kassa-hero-total]").count() == 0: await mob_login(m, "Administrator", "0000"); await nav(m, "Kassalar"); await m.wait_for_timeout(1000)
        ok("telefon: yangi oy va o'tgan oy tugmasi", num((await m.locator("[data-testid=kassa-hero-total]").inner_text()).split("so")[0]) == 2650000 and await m.locator("[data-testid=hero-prev]").count() == 1)
        await m.screenshot(path=OUT + "mc_phone.png"); await m.locator("[data-testid=hero-prev]").click(); await m.wait_for_timeout(500); await m.screenshot(path=OUT + "mc_phone_closed.png")
        ok("telefon: yon tomonga surilmaydi", await m.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
        # qayta ochish
        await L("[data-testid=hero-prev]").click(); await d.wait_for_timeout(300); await L("[data-testid=close-reopen]").click(); await d.wait_for_timeout(300)
        await L(".uvix-modal-panel").last.get_by_role("button", name="Qayta ochish").click(); await d.wait_for_timeout(1000)
        ok("qayta ochildi: avvalgi hisob", await L("[data-testid=close-banner]").count() == 1 and api("/api/kassa/cash-day?line=UVIXPRINT", token=adm)["expected"] == 5400000)
        await b.close()
    az = api("/api/auth/login", {"employeeId": "aziza", "pin": "1234"})["token"]
    ok("xodim oyni yopa olmaydi", api("/api/kassa/close", {"month": PREV}, az).get("_code") == 403)
    ok("JS xatolar yo'q", not errs, errs)
    finish()

asyncio.run(main())
