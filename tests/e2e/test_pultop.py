# 217: Kirimlar / Rasxodlar tepasi — ikki qator + sariq «ochiq pullar» qatori; son naqd va kartani birga sanaydi; Filtr, Faqat shular, ⋯ Excel, summa bo'yicha qidiruv
import asyncio, datetime
from common import *  # noqa: F401,F403

now = datetime.datetime.now(datetime.timezone.utc)
iso = lambda **kw: (now - datetime.timedelta(**kw)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
TODAY = (now + datetime.timedelta(hours=5)).date()
OLD = (TODAY.replace(day=1) - datetime.timedelta(days=5)).isoformat()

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
    I = lambda i, a, n, d, line="UVIXPRINT": {"id": i, "kind": "income", "date": d, "to": {"line": line, "type": "naqd"}, "amount": a, "note": n, "createdBy": "Admin", "createdAt": d + "T07:00:00.000Z"}
    C = lambda n, a, dr, d=None, **x: {"id": f"UVIXPRINT:42:{n}", "line": "UVIXPRINT", "tgId": n, "kind": "x", "dir": dr, "amount": a, "currency": "UZS", "card": "8313", "merchant": f"M{n}", "at": d or iso(minutes=1), "balance": 1, "msgAt": iso(minutes=1), "sig": f"t{n}", "receivedAt": iso(minutes=1), **x}
    T = TODAY.isoformat()
    dbset("uvix:orders", [{"id": "o1", "orderNumber": "UV-1", "customer": "Bog'langan Mijoz", "subcategory": "UVIXPRINT", "date": T, "agreementUzs": 640000, "createdAt": iso(days=1), "payments": [{"id": "p1", "amount": 640000, "date": T, "paymentType": "naqd", "fact": {"by": "cash"}}]}])
    dbset("uvix:transfers", [I("i1", 1200000, "Zarina", T), I("i2", 300000, "Onyx kirim", T, "UVONYX"), I("i3", 90000, "Eski", OLD)])
    dbset("uvix:cardTx", {"items": [C(1, 2310000, "in"), C(2, 55000, "out"), C(3, 77000, "out", txId="t1"), C(4, 88000, "out", OLD + "T07:00:00.000Z")], "meta": {"UVIXPRINT": {"chatId": "42", "name": "CardXabar", "found": True}}})
    dbset("uvix:transactions", [{"id": "t1", "type": "chiqim", "date": T, "amount": 77000, "note": "Taksi", "category": "", "line": "UVIXPRINT", "paidFrom": "UVIXPRINT", "paymentType": "karta", "createdBy": "Admin"}])
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1280, "height": 950}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        await dlogin(d, "Administrator", "0000")
        await d.evaluate("localStorage.setItem('uvix:pulTab','in'); localStorage.setItem('uvix:pulInSub','an'); localStorage.setItem('uvix:pulAnView','list')")
        await nav(d, "Pul"); await d.wait_for_timeout(1800)
        a = d.locator("[data-testid=an-in]"); T_ = lambda k: a.locator(f"[data-testid={k}]"); rows = a.locator("[data-an-row]")
        t = await T_("an-open").inner_text()
        ok("sariq qator: shu oyda 3 ta (naqd + karta), jami 4 ta", "3 ta kirim bog'lanmagan" in t and "jami 4 ta" in t, t)
        box = await T_("an-filters").bounding_box()
        ok("filtrlar bitta qatorda", box["height"] < 50, box)
        await d.screenshot(path=OUT + "pultop_in.png")
        n = await rows.count()
        await T_("an-only-open").click(); await d.wait_for_timeout(300)
        ok("«Faqat shular» — aynan 3 ta qator", n == 4 and await rows.count() == 3, (n, await rows.count()))
        await a.locator("[data-fk=UVONYX]").click(); await d.wait_for_timeout(300)
        ok("ONYX tanlansa — son va ro'yxat bir xil (1)", "1 ta kirim" in await T_("an-open").inner_text() and await rows.count() == 1)
        await a.locator("[data-fk=all]").click(); await T_("an-only-open").click()
        await a.get_by_label("Qidirish").fill("1 200"); await d.wait_for_timeout(300)
        ok("summa bo'yicha qidiruv", await rows.count() == 1, await rows.count())
        await a.get_by_label("Qidirish").fill("")
        await T_("an-filter-btn").click(); await T_("an-fcat").select_option("Buyurtma to'lovi"); await d.wait_for_timeout(300)
        await d.screenshot(path=OUT + "pultop_filter.png")
        ok("Filtr ichida manba → 1 ta, tugmada «· 1»", await rows.count() == 1 and "1" in await T_("an-filter-btn").inner_text())
        await d.keyboard.press("Escape"); await d.wait_for_timeout(200)
        ok("Esc — filtr oynasi yopiladi", await T_("an-filter-pop").count() == 0)
        await a.locator("[data-clear=cat]").click(); await d.wait_for_timeout(200)
        ok("belgi bosilsa filtr o'chadi", await rows.count() == 4)
        await T_("an-more").click(); await T_("an-excel").click(); await d.wait_for_timeout(300)
        ok("⋯ → Excel oynasi", await d.locator("[data-testid=an-excel-go]").count() == 1)
        await d.keyboard.press("Escape"); await d.wait_for_timeout(300)
        if await d.locator("[data-testid=an-excel-go]").count(): await d.reload(); await d.wait_for_timeout(1500); await nav(d, "Pul"); await d.wait_for_timeout(1500)
        await a.locator("[data-v=cal]").click(); await d.wait_for_timeout(900)
        ok("Vizual: kun summasi to'liq, jami = naqd + karta + bank", await a.locator(f"[data-day='{T}']").get_attribute("data-sum") == "4450000" and "4450000" == "".join(c for c in await T_("vz-total").inner_text() if c.isdigit()), await a.locator(f"[data-day='{T}']").get_attribute("data-sum"))
        ok("Vizual: akkauntga bog'lanmaganlari — kunda belgi, pastda ro'yxat, ogohlantirish tugmasi", await a.locator(f"[data-day='{T}'] [data-vz-open='4']").count() == 1 and await T_("vz-unlinked").locator("[data-vz-row]").count() == 4 and await T_("vz-unlinked").locator("[data-testid=vz-bind]").count() == 3, await T_("vz-unlinked").inner_text())
        await d.screenshot(path=OUT + "pultop_cal.png")
        await T_("vz-unlinked").locator("[data-testid=vz-bind]").first.click(); await d.wait_for_timeout(1200)
        ok("Bog'lash — chat oynasi", await d.locator("[data-testid=bind-chat]").count() == 1)
        await d.reload(); await d.wait_for_timeout(1500); await d.evaluate("localStorage.setItem('uvix:pulAnView','list')"); await nav(d, "Pul"); await d.wait_for_timeout(1500)
        await d.locator("[role=tab][data-tab=rx]").click(); await d.wait_for_timeout(900)
        a = d.locator("[data-testid=an-out]")
        t = await T_("an-open").inner_text()
        ok("Rasxodlar: yozilmagan karta chiqimi 1, jami 2", "1 ta karta chiqimi" in t and "jami 2 ta" in t, t)
        ok("Kategoriyasiz belgisi ko'rinib turadi", "1" in await T_("an-flag").inner_text())
        await d.screenshot(path=OUT + "pultop_out.png")
        await T_("an-only-open").click(); await d.wait_for_timeout(300)
        ok("Rasxodlar: «Faqat shular» — karta chiqimi ro'yxati", await a.locator("[data-open-row]").count() == 1 and await T_("an-list").count() == 0)
        m = await (await b.new_context(viewport={"width": 390, "height": 844}, timezone_id="Asia/Tashkent", is_mobile=True, has_touch=True)).new_page(); m.on("pageerror", lambda e: errs.append("M:" + str(e)))
        await mob_login(m, "Administrator", "0000")
        for tab in ("in", "rx"):
            await m.evaluate("(t)=>{localStorage.setItem('uvix:pulTab',t); localStorage.setItem('uvix:pulInSub','an'); localStorage.setItem('uvix:pulAnView','list')}", tab)
            if tab == "in": await tile(m, "kassa")
            else: await m.locator("[role=tab][data-tab=rx]").click()
            await m.wait_for_timeout(1800)
            w = await m.evaluate("[...document.querySelectorAll('[data-testid=an-filters] *, [data-testid=an-open] *')].filter(e=>e.getBoundingClientRect().right>innerWidth).length")
            ok(f"telefon {tab}: hech narsa kesilmaydi", w == 0 and await m.locator("[data-testid=an-open]").count() == 1, w)
            await m.screenshot(path=OUT + f"pultop_mob_{tab}.png")
            await m.locator("[data-testid=an-view] [data-v=cal]").click(); await m.wait_for_timeout(900)
            ok(f"telefon {tab}: Vizual yon tomonga chiqib ketmaydi", await m.evaluate("document.documentElement.scrollWidth") <= 390 and await m.locator("[data-testid=vz]").count() == 1)
            await m.screenshot(path=OUT + f"viz_mob_{tab}.png", full_page=True)
        await b.close()
    ok("JS xatosi yo'q", not errs, errs)
    finish()

asyncio.run(main())
