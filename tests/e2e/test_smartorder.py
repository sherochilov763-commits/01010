# 218: Buyurtmalar tepasi va aqlli karta: yangi buyurtma (chat, ish, summa, asos), PRN bog'lash, Telegram ulash, RIP Arxivga ma'lumot qaytishi
import asyncio, datetime, json
from common import *  # noqa: F401,F403

now = datetime.datetime.now(datetime.timezone.utc)
iso = lambda **kw: (now - datetime.timedelta(**kw)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
kv = lambda k, t: json.loads(api("/api/kv/" + k, token=t).get("value") or "null")

OLD = ((now + datetime.timedelta(hours=5)).date().replace(day=1) - datetime.timedelta(days=8)).isoformat()

async def close_all(pg):
    # ochiq oyna yoki pastki varaq qolsa — yopiladi (keyingi bo'limga o'tishga xalaqit bermasin)
    for _ in range(4):
        if not await pg.locator(".uvix-modal-backdrop, .uvix-sheet-backdrop").count(): return
        btn = pg.locator(".uvix-modal-panel [aria-label=Yopish], .uvix-modal-panel button:has-text('Bekor qilish'), [aria-label=Yopish]").last
        if await btn.count() and await btn.is_visible(): await btn.click()
        else: await pg.keyboard.press("Escape")
        await pg.wait_for_timeout(500)

async def tile(pg, key):
    await close_all(pg); await pg.wait_for_timeout(600)
    for _ in range(3):  # oyna yopilgach «orqaga» yozuvi olinadi — «Yana» varag'i shunda yopilib qolsa, qayta ochiladi
        await pg.locator(".uvix-bottomnav [data-tab=__more]").click(); await pg.wait_for_timeout(700)
        if await pg.locator(f"[data-tile={key}]").count(): break
        print("  (tile topilmadi:", key, "| varaq:", await pg.locator("[data-testid=more-sheet]").count(), "| bor:", await pg.evaluate("[...document.querySelectorAll('[data-tile]')].map(e=>e.dataset.tile).join(',')"), "| oyna:", await pg.locator(".uvix-modal-backdrop").count(), ")")
    if not await pg.locator(f"[data-tile={key}]").count() and await pg.locator(f".uvix-bottomnav [data-tab={key}]").count():
        if await pg.locator("[data-testid=more-sheet]").count(): await pg.keyboard.press("Escape"); await pg.wait_for_timeout(500)
        await pg.locator(f".uvix-bottomnav [data-tab={key}]").click(); await pg.wait_for_timeout(1300); return
    await pg.locator(f"[data-tile={key}]").click(); await pg.wait_for_timeout(1300)

async def main():
    adm = admin_token()
    J = "data:image/jpeg;base64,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"
    imp = api("/api/rip/import/start", {"file": "t.xlsx", "total": 4}, adm)["importId"]
    day = (now + datetime.timedelta(hours=5)).date().isoformat()
    api(f"/api/rip/import/{imp}/rows", {"rows": [{"name": "mdf_panno.prn", "at": day + "T10:07", "w": 2000, "h": 800, "thumb": J}, {"name": "mdf_yon.prn", "at": day + "T10:31", "w": 2000, "h": 300}, {"name": "eski_ish.prn", "at": OLD + "T09:00", "w": 700, "h": 250}, {"name": "boshqa.prn", "at": day + "T09:00", "w": 500, "h": 500}]}, adm)
    api(f"/api/rip/import/{imp}/finish", {}, adm)
    dbset("uvix:telegramMessages", {"779001": [{"id": "z1", "tgId": 1, "text": "Salom", "out": False, "date": iso(minutes=9)}], "779002": [{"id": "z2", "tgId": 1, "text": "Narxi?", "out": False, "date": iso(minutes=5)}]})
    dbset("uvix:telegramContacts", {"779001": {"name": "Zarina Vitraj", "username": "zarina_v"}, "779002": {"name": "Sardor Ahmedov", "username": "sardor_a"}})
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 1000}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        await dlogin(d, "Administrator", "0000")
        await d.evaluate("localStorage.removeItem('uvix_orders_view_def')")
        await nav(d, "Buyurtmalar"); await d.wait_for_timeout(1500)
        T = lambda k: d.locator(f"[data-testid={k}]")
        ok("tepada: Kalendar | Ro'yxat | Mijoz bo'yicha, qidiruv, bitta Filtr", await T("orders-head").locator("[data-view]").count() == 3 and await T("orders-search").is_visible() and await T("orders-filter").count() == 1)
        ok("kalendar ochiq, oyda buyurtmalar bor", await T("orders-calendar").count() == 1 and await d.locator("[data-cal-day]:not([data-n='0'])").count() > 0)
        await T("orders-filter").click(); await d.locator("[data-filter=debt]").click(); await d.wait_for_timeout(300)
        ok("Filtr → Qarzdorlar: tugmada son va o'chiriladigan belgi", "1" in await T("orders-filter").inner_text() and "Qarzdorlar" in await T("orders-active").inner_text())
        await T("orders-active").locator("button").click()
        await d.screenshot(path=OUT + "so_list.png")
        # Yangi buyurtma
        await T("new-order").click(); await d.wait_for_timeout(1200)
        await T("no-save").click(); await d.wait_for_timeout(200)
        ok("bo'sh saqlanmaydi", "Mijozni tanlang" in await T("no-err").inner_text())
        await d.locator("[data-no-chat='779001']").click()
        ok("chat tanlansa ism o'zi yoziladi", await T("no-name").input_value() == "Zarina Vitraj" and "zarina_v" in await T("no-tg").inner_text())
        await T("no-title").fill("MDF panno"); await T("no-sum").fill("900000"); await d.locator("[data-no-basis=free]").click()
        await d.screenshot(path=OUT + "so_new.png")
        await T("no-save").click(); await d.wait_for_timeout(1800)
        o = next(x for x in kv("uvix:orders", adm) if x.get("title") == "MDF panno")
        ld = next(x for x in kv("uvix:leads", adm) if x["id"] == o["leadId"])
        ok("buyurtma ochildi: summa, to'lovsiz, Telegram ulangan", o["agreementUzs"] == 900000 and not o["payments"] and ld.get("telegramChatId") == "779001", (o["agreementUzs"], ld.get("telegramChatId")))
        ok("yangi buyurtma katta oynada ochildi", await T("dk-order").get_attribute("data-dk-order") == o["orderNumber"])
        await T("dk-more").click(); await d.wait_for_timeout(700)
        pn = T("order-panel")
        ok("«Batafsil» — karta: «To'lovsiz boshlandi», chat bor", await pn.count() == 1 and "To'lovsiz boshlandi" in await T("order-basis").inner_text() and await T("order-tg-open").count() == 1 and await T("order-tg-link").count() == 0)
        ok("«Batafsil» yopiq", not await T("order-more").evaluate("e => e.open"))
        # PRN bog'lash
        await T("order-rip-link").click(); await d.wait_for_timeout(1000)
        ok("buyurtma kunlaridan boshlanadi: 3 ta, eski fayl yo'q", await d.locator("[data-rip-pick]").count() == 3 and await d.locator("[data-rp-mode=near][aria-pressed=true]").count() == 1)
        bx = await d.locator(".uvix-modal-panel", has=T("rip-pick")).bounding_box()
        ok("oyna keng, karta ichida qisilmagan", bx["width"] > 900 and bx["x"] < 300, bx)
        await d.locator("[aria-label='Oldingi oy']").last.click(); await d.wait_for_timeout(200)
        ok("kalendar: oldingi oy — eski fayl", await d.locator("[data-rip-pick]").count() == 1 and await d.locator(f"[data-rp-day='{OLD}']").is_enabled())
        await d.locator("[data-rp-mode=near]").click(); await T("rip-pick-q").fill("250 700"); await d.wait_for_timeout(200)
        ok("o'lcham bilan qidirish — hamma oylardan", await d.locator("[data-rip-pick]").count() == 1 and "eski_ish" in await T("rp-list").inner_text())
        await T("rip-pick-q").fill(""); ok("tanlanmaguncha bog'lab bo'lmaydi", await T("rp-save").is_disabled())
        for nm in ("mdf_panno", "mdf_yon"): await d.locator("[data-rip-pick]", has_text=nm).click()
        ok("bir nechtasini belgilash", "2 ta tanlandi · 2,2 m²" in await T("rp-sum").inner_text(), await T("rp-sum").inner_text())
        await d.screenshot(path=OUT + "so_pick.png")
        await T("rp-save").click(); await d.wait_for_timeout(1500)
        t = await T("order-rip").inner_text()
        ok("ikkalasi birdan bog'landi, kartada o'lcham va m²", "2000 × 800 mm" in t and "2 ta fayl · 2,2 m²" in t and await T("rip-pick").count() == 0, t)
        await T("order-rip-link").click(); await d.wait_for_timeout(900)
        ok("bog'langan ish qayta taklif qilinmaydi", await d.locator("[data-rip-pick]").count() == 1)
        await d.keyboard.press("Escape"); await d.locator(".uvix-modal-panel [aria-label=Yopish]").click(); await d.wait_for_timeout(500)
        ok("oyna yopildi, karta ochiq qoldi", await T("rip-pick").count() == 0 and await pn.count() == 1)
        ok("ro'yxatda va kartada haqiqiy ish rasmi", await d.locator(f"[data-order-row='{o['orderNumber']}'] [data-thumb=rip]").count() == 1 and await pn.locator("[data-thumb=rip]").count() == 1)
        await d.screenshot(path=OUT + "so_card.png")
        rj = next(x for x in api("/api/rip/jobs", token=adm)["jobs"] if x["name"] == "mdf_panno.prn")
        ok("RIP Arxivda: mijoz, ish nomi, raqam", rj["link"]["client"] == "Zarina Vitraj" and rj["link"]["title"] == "MDF panno" and rj["link"]["orderNumber"] == o["orderNumber"], rj["link"])
        await pn.locator("[data-rip-off]").nth(0).click(); await d.wait_for_timeout(900)
        ok("bog'lashni bekor qilish", "1 ta fayl" in await T("order-rip-sum").inner_text())
        # To'lov bilan + karta/naqd
        await T("new-order").click(); await d.wait_for_timeout(900)
        await T("no-name").fill("Yangi Mijoz"); await T("no-title").fill("Kovrik"); await T("no-sum").fill("500000"); await d.locator("[data-no-basis=paid]").click(); await T("no-got").fill("200000")
        await T("no-save").click(); await d.wait_for_timeout(1800)
        k = next(x for x in kv("uvix:orders", adm) if x.get("title") == "Kovrik")
        ok("to'lov bilan: 200 000 naqd — fakt", len(k["payments"]) == 1 and k["payments"][0]["amount"] == 200000 and k["payments"][0].get("fact", {}).get("by") == "cash", k["payments"])
        # Puli bilan ochilgan zakazda ham «Materiali bormi?»; bu orada boshqa joyda berilgan javobni karta bosmaydi
        mk = lambda: next(x for x in kv("uvix:orders", adm) if x["id"] == k["id"])
        ok("zakaz puli bilan ochilganda «Materiali bormi?»", await T("mat-ask").count() == 1 and "Yangi Mijoz" in await T("mat-ask").inner_text())
        await T("mat-yes").click(); await T("mat-sum").fill("90000"); api(f"/api/orders/{k['id']}/material", {"state": "none"}, adm, "PUT")
        if await T("mat-save").count(): await T("mat-save").click()
        await d.wait_for_timeout(1200); ok("boshqa joydagi javob asos bo'lib qoldi, savol yopildi", bool(mk().get("matNone")) and not mk().get("materialSum") and await T("mat-ask").count() == 0, mk())
        await T("dk-more").click(); await d.wait_for_timeout(700)
        ok("kartada «Qisman to'langan», chat ulanmagan", "Qisman" in await T("order-basis").inner_text() and await T("order-tg-link").count() == 1)
        await T("order-tg-link").click(); await d.wait_for_timeout(1200)
        await d.locator("[data-link-opt='779002']").click(); await T("link-go").click(); await d.wait_for_timeout(1500)
        ok("Telegram chati kartadan ulandi", await T("order-tg-open").count() == 1 and next(x for x in kv("uvix:leads", adm) if x["id"] == k["leadId"]).get("telegramChatId") == "779002")
        await T("new-order").click(); await d.wait_for_timeout(600); await T("no-name").fill("Smetachi"); await T("no-smeta").click(); await d.wait_for_timeout(1500)
        ok("«Smeta bilan ochish» — hozirgi smeta", await T("new-order-form").count() == 0 and await d.locator("[data-testid^=qs-], [data-testid=quote-sheet]").count() > 0)
        await b.close()
        # Operator: avans qoidasi o'z kuchida; RIP bog'lash huquqi yo'q
        b = await p.chromium.launch()
        op = await (await b.new_context(viewport={"width": 1440, "height": 950}, timezone_id="Asia/Tashkent")).new_page(); op.on("pageerror", lambda e: errs.append("O:" + str(e)))
        await dlogin(op, "Aziza Karimova", "1234"); await nav(op, "Buyurtmalar"); await op.wait_for_timeout(1200)
        P = lambda k: op.locator(f"[data-testid={k}]")
        await P("new-order").click(); await op.wait_for_timeout(900)
        await P("no-name").fill("Op mijoz"); await P("no-title").fill("Idish"); await P("no-sum").fill("300000"); await op.locator("[data-no-basis=free]").click(); await P("no-save").click(); await op.wait_for_timeout(1200)
        ok("operator to'lovsiz ocholmaydi — rahbarga so'rov", await P("no-ask").count() == 1 and not any(x.get("title") == "Idish" for x in kv("uvix:orders", adm)))
        await P("no-ask").click(); await op.wait_for_timeout(1200)
        rq = api("/api/quotes/requests", token=adm)["requests"]
        ok("so'rov rahbarga tushdi", len(rq) == 1 and rq[0]["customer"] == "Op mijoz", rq)
        await b.close()
        b = await p.chromium.launch()
        m = await (await b.new_context(viewport={"width": 390, "height": 844}, timezone_id="Asia/Tashkent", is_mobile=True, has_touch=True)).new_page(); m.on("pageerror", lambda e: errs.append("M:" + str(e)))
        await mob_login(m, "Administrator", "0000"); await m.evaluate("localStorage.removeItem('uvix_orders_view_def')")
        await tile(m, "orders"); await m.wait_for_timeout(1500)
        ok("telefon: yon tomonga chiqmaydi", await m.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
        await m.screenshot(path=OUT + "so_mob.png")
        await m.locator(f"[data-order-row='{o['orderNumber']}']").click(); await m.wait_for_timeout(900); await m.locator("[data-testid=dk-more]").click(); await m.wait_for_timeout(900)
        ok("telefon: varaqda aqlli karta", await m.locator("[data-testid=order-sheet] [data-testid=order-rip]").count() == 1 and await m.locator("[data-testid=order-sheet] [data-testid=order-tg]").count() == 1)
        await m.screenshot(path=OUT + "so_mob_card.png")
        await m.locator("[data-testid=order-rip-link]").click(); await m.wait_for_timeout(1000)
        ok("telefon: PRN oynasi sig'adi", await m.evaluate("[...document.querySelectorAll('[data-testid=rip-pick] *')].every(e => e.getBoundingClientRect().right <= innerWidth)"))
        await m.screenshot(path=OUT + "so_mob_pick.png")
        await m.locator(".uvix-modal-panel [aria-label=Yopish]").click(); await m.wait_for_timeout(500)
        await m.keyboard.press("Escape"); await m.wait_for_timeout(500); await m.locator("[data-testid=new-order]").click(); await m.wait_for_timeout(1200)
        await m.screenshot(path=OUT + "so_mob_new.png")
        await b.close()
    ok("JS xatosi yo'q", not errs, errs)
    finish()

asyncio.run(main())
