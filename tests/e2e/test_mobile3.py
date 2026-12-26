# Telefon yangi ko'rinishi (26.12 eskizi): 7 bo'lim 390px da — yon tomonga toshmaydi, asosiy bloklar bor, kompyuter o'zgarmagan
import asyncio
from common import *  # noqa: F401,F403

OVER = "Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth"

async def login(pg, name, pin, sel):
    await pg.goto(B); await pg.evaluate(LIST_DEFAULT); await pg.wait_for_selector(".ul-person, .ul-pad", timeout=15000)
    if await pg.locator(".ul-person").count(): await pg.locator(".ul-person", has_text=name).click()
    for d in pin: await pg.locator(f".ul-key[aria-label='{d}']").click()
    await pg.locator(".ul-primary", has_text="Kirish").click()
    await pg.wait_for_selector(sel, timeout=15000); await pg.wait_for_timeout(1500)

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

async def no_over(pg, name):
    ov = await pg.evaluate(OVER)
    ok(f"{name}: yon tomonga toshmaydi", ov <= 1, ov)

async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Asia/Tashkent")
        m = await ctx.new_page(); m.on("pageerror", lambda e: errs.append("M:" + str(e)))
        await login(m, "Administrator", "0000", ".uvix-bottomnav")
        # 1. Dashboard
        if await m.locator(".uvix-bottomnav [data-tab=dashboard]").count(): await m.locator(".uvix-bottomnav [data-tab=dashboard]").first.click()
        else: await tile(m, "dashboard")
        await m.wait_for_timeout(1200)
        ok("Dashboard: yangi tepa qism (bugungi tushum)", await m.locator("[data-testid=ph-hero]").count() == 1)
        ok("Dashboard: oy tushumi grafigi", await m.locator("[data-testid=ph-rev] svg").count() == 1)
        ok("Dashboard: davr tugmalari joyida", await m.locator("[data-period]").count() >= 3)
        await no_over(m, "Dashboard"); await m.screenshot(path=S + "m3_dash.png", full_page=True)
        # 2. Kassa
        await tile(m, "kassa")
        ok("Kassa: jami pul (hero)", await m.locator("[data-testid=kassa-hero]").count() == 1)
        ok("Kassa: hamyonlar", await m.locator("[data-testid=pul-wallets] [data-w]").count() >= 2)
        await no_over(m, "Kassa"); await m.screenshot(path=S + "m3_kassa.png", full_page=True)
        # 6. Karta kirimi (Kassa → Kirim)
        kb = m.locator("[data-testid=wallet-in], [data-testid=wallet-kirim]")
        if await kb.count():
            await kb.first.click(); await m.wait_for_timeout(800)
            ok("Karta kirimi: o'lcham qatori ochildi", await m.locator("[data-io-row]").count() >= 1)
            await m.locator("[data-testid=io-add]").click(); await m.wait_for_timeout(300)
            ok("Karta kirimi: yangi qator qo'shildi", await m.locator("[data-io-row]").count() >= 2)
            await no_over(m, "Karta kirimi"); await m.screenshot(path=S + "m3_kirim.png")
            for _ in range(3):  # Kirim oynasi (va uning ostidagi ro'yxat) yopiladi
                if not await m.locator(".uvix-modal-backdrop").count(): break
                btn = m.locator(".uvix-modal-panel [aria-label=Yopish], .uvix-modal-panel button:has-text('Bekor qilish')").last
                if await btn.count(): await btn.click()
                else: await m.keyboard.press("Escape")
                await m.wait_for_timeout(500)
        else:
            ok("Karta kirimi: Kirim tugmasi topildi", False)
        # 3. Xodimlar
        await tile(m, "employees")
        ok("Xodimlar: guruhlangan ro'yxat", await m.locator("[data-testid=emp-mlist] [data-emp-row]").count() >= 3)
        await m.locator("[data-emp-row]").first.click(); await m.wait_for_timeout(500)
        ok("Xodimlar: bosilsa karta ochiladi", await m.locator("[data-testid=emp-sheet]").count() >= 1)
        await no_over(m, "Xodimlar"); await m.screenshot(path=S + "m3_emp.png")
        await m.keyboard.press("Escape"); await m.wait_for_timeout(400)
        # 4. Davomat
        await tile(m, "employees")  # Davomat — Xodimlar ichidagi yorliq
        await m.locator("[data-testid=section-tabs] [data-tab=attendance]").click(); await m.wait_for_timeout(1300)
        if await m.locator("[data-atttab=month]").count():
            await m.locator("[data-atttab=month]").click(); await m.wait_for_timeout(1200)
            ok("Davomat: Oy — xodim kartalari", await m.locator("[data-testid=att-mlist]").count() == 1)
        await no_over(m, "Davomat"); await m.screenshot(path=S + "m3_att.png", full_page=True)
        # 5. Bo'yoq
        await tile(m, "paint"); await m.wait_for_timeout(800)
        ids = await m.evaluate("[...document.querySelectorAll('[data-testid=paint-mlist] [data-paint]')].map(e=>e.dataset.paint)")
        ok("Bo'yoq: ixcham qatorlar", len(ids) >= 1, ids)
        if "w" in ids: ok("Bo'yoq: Oq birinchi", ids[0] == "w", ids)
        await no_over(m, "Bo'yoq"); await m.screenshot(path=S + "m3_paint.png", full_page=True)
        # 7. Sozlamalar
        await tile(m, "settings")
        ok("Sozlamalar: profil kartasi", await m.locator("[data-testid=settings-profile]").count() == 1)
        await no_over(m, "Sozlamalar"); await m.screenshot(path=S + "m3_set.png", full_page=True)

        # Kompyuter: telefon ko'rinishi chiqmaydi
        d = await (await b.new_context(viewport={"width": 1280, "height": 900}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append("D:" + str(e)))
        await dlogin(d, "Administrator", "0000")  # kompyuterda boshqa kirish oynasi
        ok("Kompyuter: telefon tepa qismi yo'q, kompyuterning yangi tepasi bor", await d.locator("[data-testid=ph-hero]").count() == 0 and await d.locator("[data-testid=desk-overview]").count() == 1)
        await d.screenshot(path=S + "m3_desk.png")
        ok("sahifa xatolarsiz", not errs, errs[:3])
        await b.close()
    finish()

asyncio.run(main())
