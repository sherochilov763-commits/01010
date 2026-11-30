# 152: Grafit (qorong'i) mavzuda Chatlar va CRM — «Telegram tun» ranglari; boshqa bo'limlar Grafit bo'lib qoladi
import asyncio
from common import *  # noqa: F401,F403

BG = "getComputedStyle(document.body).backgroundColor"

async def main():
    adm = admin_token()
    r = api("/api/me/appearance", {"appearance": {"v": 2, "mode": "dark", "colorScheme": "blue"}}, adm, method="PUT")
    ok("Grafit mavzu tanlandi", (r.get("appearance") or {}).get("mode") == "dark", r)
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        await dlogin(d, "Administrator", "0000"); await d.wait_for_timeout(800)
        dash = await d.evaluate(BG)
        ok("Dashboard — Grafit (o'zgarmagan)", dash.replace(" ", "") == "rgb(12,12,14)", dash)
        await nav(d, "CRM"); await d.wait_for_timeout(900)
        crm = await d.evaluate(BG)
        ok("CRM — Telegram tun foni", crm.replace(" ", "") == "rgb(14,22,33)", crm)
        await d.screenshot(path=OUT + "tgnight_crm.png")
        await nav(d, "Chatlar"); await d.wait_for_timeout(1200)
        ch = await d.evaluate(BG)
        ok("Chatlar — Telegram tun foni", ch.replace(" ", "") == "rgb(14,22,33)", ch)
        await d.screenshot(path=OUT + "tgnight_chats.png")
        await nav(d, "Buyurtmalar"); await d.wait_for_timeout(800)
        ok("Buyurtmalar — yana Grafit", (await d.evaluate(BG)).replace(" ", "") == "rgb(12,12,14)")
        await b.close()
    api("/api/me/appearance", {"appearance": None}, adm, method="PUT")
    ok("JS xatolar yo'q", not errs, errs)
    finish()

asyncio.run(main())
