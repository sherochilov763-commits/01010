# 143c: shisha (fasl) fonida Dashboard — halqa, 12 oylik kapsula grafik, faol buyurtma, to'lov yig'ilishi; yon panel suzuvchi
import asyncio
from common import *  # noqa: F401,F403

async def main():
    adm = admin_token()
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append("D:" + str(e)))
        await dlogin(d, "Administrator", "0000")
        # oddiy rejimda yangi bloklar yo'q (standart tartib o'zgarmagan)
        ok("oddiy rejim: halqa bloki yo'q", await d.locator("[data-testid=dash-linerings]").count() == 0)
        r = api("/api/me/background", {"bg": {"kind": "season", "season": "qish", "glass": True, "anim": True}}, adm, method="PUT")
        ok("fasl foni yoqildi", r.get("bg", {}).get("kind") == "season", r)
        await d.reload(); await d.wait_for_timeout(2500)
        for t in ["dash-linerings", "dash-monthbars", "dash-activeorder", "dash-paygauge", "dash-tgchats"]:
            ok(f"shisha Dashboard: {t}", await d.locator(f"[data-testid={t}]").count() == 1)
        txt = await d.locator("[data-testid=dash-paygauge]").inner_text()
        ok("to'lov yig'ilishi foiz ko'rsatadi", "%" in txt, txt)
        ok("12 oylik grafikda 12 ustun", await d.locator("[data-testid=dash-monthbars] .uvix-capsule").count() == 12)
        await d.locator("[data-testid=dash-monthbars] button", has_text="6 oy").click(); await d.wait_for_timeout(300)
        ok("6 oy tugmasi — 6 ustun", await d.locator("[data-testid=dash-monthbars] .uvix-capsule").count() == 6)
        ok("qolgan bloklar arxivda (Diqqat, To'lovlar ko'rinmaydi)", await d.locator("[data-testid=dash-recent-payments], [data-testid=dash-attention]").count() == 0 and await d.locator("text=Diqqat talab qiladi").count() == 0)
        arc = d.locator("[data-testid=dash-archive]")
        ok("Arxiv tugmasi bor", await arc.count() == 1 and "Arxiv" in await arc.inner_text())
        await arc.click(); await d.wait_for_timeout(600)
        ok("Arxiv ochilsa — eski bloklar chiqadi", await d.locator("text=Diqqat talab qiladi").count() >= 1)
        await arc.click(); await d.wait_for_timeout(400)
        ok("Arxiv yopiladi", await d.locator("text=Diqqat talab qiladi").count() == 0)
        h = await d.evaluate("document.querySelector('.uvix-sidebar').getBoundingClientRect().height")
        ok("yon panel kalta (ekran balandligidan past)", h < 820, h)
        rad = await d.evaluate("getComputedStyle(document.querySelector('.uvix-sidebar')).borderRadius")
        ok("yon panel yumaloq suzuvchi", rad.startswith("22"), rad)
        await d.mouse.move(700, 400); await d.wait_for_timeout(400)
        await d.screenshot(path=OUT + "glassdash.png")
        await d.locator("[data-testid=dash-activeorder]").click(); await d.wait_for_timeout(900)
        ok("faol buyurtma bosilsa — buyurtma ochiladi", await d.locator("[data-testid=order-panel], [role=dialog]").count() >= 1)
        await b.close()
    api("/api/me/background", {"bg": None}, adm, method="PUT")
    ok("JS xatolar yo'q", not errs, errs)
    finish()

asyncio.run(main())
