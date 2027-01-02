# Buyurtmalar kalendari (stol kalendari): asosi — to'lov tushgan kun; kartada faqat faktlar; karta bosilsa katta oynada ochiladi
import asyncio, json, re
from common import *  # noqa: F401,F403
J = re.search(r'"(data:image/jpeg;base64,[^"]+)"', open("test_smartorder.py").read()).group(1)
kv = lambda k, t: json.loads(api("/api/kv/" + k, token=t).get("value") or "null")
num = lambda s: "".join(c for c in s if c.isdigit())
P = lambda i, a, d, t="naqd", **x: {"id": i, "amount": a, "date": d, "paymentType": t, **x}

async def main():
    adm = admin_token(); base = kv("uvix:orders", adm); errs = []
    O = lambda i, no, title, cust, s, date, pays, **x: {"id": i, "orderNumber": no, "title": title, "customer": cust, "subcategory": "UVIXPRINT", "agreementUzs": s, "date": date, "payments": pays, "createdAt": date + "T05:00:00.000Z", "prodStage": "printing", **x}
    F = lambda i: {"fact": {"by": "cash", "ref": i}}
    dbset("uvix:orders", base + [
        O("dk1", "UV-DK-1", "Vitraj panno", "Dilshod aka", 1000000, "2026-10-20", [P("k1", 400000, "2026-10-28", "karta", **F("k1")), P("k2", 300000, "2026-10-30", **F("k2"))]),
        O("dk2", "UV-DK-2", "Vitraj eshik", "Malika opa", 800000, "2026-10-21", []),
        *[O(f"dx{i}", f"UV-DX-{i}", f"Ish {i}", "Oqim", 100000, "2026-10-29", [P(f"x{i}", 100000, "2026-10-30", **F(f"x{i}"))], prodStage="ready" if i == 1 else "printing") for i in range(1, 9)]])
    imp = api("/api/rip/import/start", {"file": "t.xlsx", "total": 3}, adm)["importId"]
    api(f"/api/rip/import/{imp}/rows", {"rows": [{"name": "a1.prn", "at": "2026-10-29T10:00", "w": 600, "h": 400, "thumb": J}, {"name": "a2.prn", "at": "2026-10-29T11:00", "w": 900, "h": 400, "thumb": J}, {"name": "b1.prn", "at": "2026-10-27T09:00", "w": 500, "h": 500}]}, adm); api(f"/api/rip/import/{imp}/finish", {}, adm)
    ids = {j["name"]: j["id"] for j in api("/api/rip/jobs", token=adm)["jobs"]}
    for o, no, l in [("dk1", "UV-DK-1", ["a1.prn", "a2.prn"]), ("dk2", "UV-DK-2", ["b1.prn"])]:
        api("/api/rip/jobs-many", {"ids": [ids[x] for x in l], "link": {"kind": "order", "orderId": o, "orderNumber": no}}, adm, "PUT")
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 1000}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        T = lambda k: d.locator(f"[data-testid={k}]")
        C = lambda n: T("orders-calendar").locator(f"[data-order-row='{n}']")
        day = lambda n: d.locator(f"[data-cal-day='2026-10-{n}']")
        await dlogin(d, "Administrator", "0000")
        await d.evaluate("localStorage.removeItem('uvix_orders_view_def')"); await nav(d, "Buyurtmalar"); await d.wait_for_timeout(1500)
        ok("bugun ochiladi, asosi — to'lov kuni", await T("dk-num").inner_text() == "31" and await T("dk-by").input_value() == "pay" and await day(31).get_attribute("aria-pressed") == "true")
        await d.screenshot(path=OUT + "dk_today.png")
        await day(28).click(); await d.wait_for_timeout(500)
        ok("ikki marta to'langan ish birinchi to'lov kunida; pul faqat shu kunniki", await C("UV-DK-1").count() == 1 and num(await T("dk-sum").inner_text()) == "400000", await T("dk-sum").inner_text())
        t = await C("UV-DK-1").inner_text(); ok("kartada faktlar: to'lov 28.10, 30.10, chop 29.10", "28.10, 30.10" in t and "29.10" in t, t)
        await day(27).click(); await d.wait_for_timeout(500)
        ok("to'lovsiz ish chop kunida, «To'lovsiz» belgisi bilan", await C("UV-DK-2").locator("[data-fact=free]").count() == 1 and "1 ta" in await T("dk-free").inner_text())
        await day(30).click(); await d.wait_for_timeout(900)
        ok("30-kun: 9 ta ish, 1 100 000", await d.locator("[data-testid=dk-cards] [data-order-row]").count() == 9 and num(await T("dk-sum").inner_text()) == "1100000", await T("dk-sum").inner_text())
        await d.locator(".dk-ar.r").click(); await d.wait_for_timeout(700)
        ok("strelka bilan suriladi", await T("dk-cards").evaluate("e => e.scrollLeft") > 100)
        await T("dk-cards").evaluate("e => { e.scrollLeft = 0 }"); await T("dk-cards").hover(); await d.mouse.wheel(0, 300); await d.wait_for_timeout(500)
        ok("sichqoncha g'ildiragi bilan suriladi", await T("dk-cards").evaluate("e => e.scrollLeft") > 100)
        await C("UV-DK-1").click(); await d.wait_for_timeout(700)
        f = await T("dk-facts").inner_text()
        ok("karta bosildi — katta oynada faktlar sanasi bilan", await T("dk-order").count() == 1 and all(x in f for x in ["28-oktabr", "30-oktabr", "29-oktabr", "2 ta fayl"]) and num(await T("dk-debt").inner_text()) == "300000", f)
        await d.screenshot(path=OUT + "dk_order.png")
        await T("dk-zoom").click(); await d.wait_for_timeout(500); ok("rasm to'liq ekranda", await d.locator(".uvix-pv").count() == 1); await d.keyboard.press("Escape"); await d.wait_for_timeout(400)
        ok("Escape faqat rasmni yopdi", await d.locator(".uvix-pv").count() == 0 and await T("dk-order").count() == 1)
        await T("dk-pay").click(); await d.wait_for_timeout(800); ok("«To'lov olish» oynasi ochiladi", await d.locator(".uvix-modal-backdrop").count() == 1); await d.locator(".uvix-modal-panel [aria-label=Yopish]").last.click(); await d.wait_for_timeout(500)
        await T("dk-more").click(); await d.wait_for_timeout(600); ok("«Batafsil» — to'liq karta", await T("order-panel").count() == 1); await d.screenshot(path=OUT + "dk_panel.png"); await d.locator("[data-testid=order-panel] [aria-label='Panelni yopish']").first.click(); await d.wait_for_timeout(400)
        await T("dk-stage").select_option("ready"); await d.wait_for_timeout(900); ok("rahbar holatni almashtira oladi", next(x for x in kv("uvix:orders", adm) if x["id"] == "dk1")["prodStage"] == "ready")
        await T("dk-back").click(); await d.wait_for_timeout(400); ok("orqaga — yana kun", await T("dk-day").count() == 1)
        await T("dk-by").select_option("print"); await d.wait_for_timeout(400); await day(29).click(); await d.wait_for_timeout(400)
        ok("«Chop etilgan kun»: ish 29-kunda", await C("UV-DK-1").count() == 1 and await C("UV-DX-1").count() == 0)
        await nav(d, "Dashboard"); await nav(d, "Buyurtmalar"); await d.wait_for_timeout(1000); ok("tanlov eslab qolinadi", await T("dk-by").input_value() == "print"); await T("dk-by").select_option("pay")
        await T("orders-search").fill("Vitraj"); await d.wait_for_timeout(700); ok("qidiruv hamma kundan topadi", await C("UV-DK-1").count() == 1 and await C("UV-DK-2").count() == 1 and "Topildi" in await T("dk-found").inner_text()); await T("orders-search").fill(""); await d.wait_for_timeout(400)
        await d.locator("[data-month-nav=prev]").click(); await d.locator("[data-month-nav=prev]").click(); await d.wait_for_timeout(700)
        ok("bo'sh kun: yozuv va «Yangi buyurtma»", "mavjud emas" in await T("dk-empty").inner_text() and "Avgust" in await T("dk-month").inner_text() and await T("dk-empty").locator("button").count() == 1)
        await T("dk-today").click(); await d.wait_for_timeout(500); ok("«Bugun» qaytaradi", await T("dk-num").inner_text() == "31")
        # Telefon
        m = await (await b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, timezone_id="Asia/Tashkent")).new_page(); m.on("pageerror", lambda e: errs.append(str(e)))
        await mob_login(m, "Administrator", "0000"); await m.evaluate("localStorage.removeItem('uvix_orders_view_def')")
        await m.wait_for_selector(".uvix-bottomnav"); await m.wait_for_timeout(1200)
        if await m.locator(".uvix-bottomnav [data-tab=orders]").count(): await m.locator(".uvix-bottomnav [data-tab=orders]").click()
        else: await m.locator(".uvix-bottomnav [data-tab=__more]").click(); await m.wait_for_timeout(700); await m.locator("[data-tile=orders]").click()
        await m.wait_for_timeout(1500)
        await m.locator("[data-cal-day='2026-10-30']").click(); await m.wait_for_timeout(700); await m.screenshot(path=OUT + "dk_m.png", full_page=True)
        ok("telefon: yon tomonga chiqib ketmaydi", await m.evaluate("document.documentElement.scrollWidth") <= 390)
        await m.locator("[data-testid=dk-cards] [data-order-row='UV-DK-1']").click(); await m.wait_for_timeout(1200); await m.screenshot(path=OUT + "dk_m_order.png")
        ok("telefon: karta bosilsa ish ko'rinadi", await m.locator("[data-testid=dk-order]").is_visible() and (await m.locator("[data-testid=dk-order]").bounding_box())["y"] < 400)
        await b.close()
    ok("xatosiz", not errs, errs)
    finish()
asyncio.run(main())
