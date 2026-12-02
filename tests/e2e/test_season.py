# 143-eskiz: fasl fonlari (shisha + fasl urg'usi + animatsiya), jonli kirim xabari, sichqoncha nuri
import asyncio, datetime, json
from common import *  # noqa: F401,F403

async def main():
    adm = admin_token()
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append("D:" + str(e)))
        await dlogin(d, "Administrator", "0000")
        # ---------- Sozlamalar → Ko'rinish → «Fasl bo'yicha» ----------
        await nav(d, "Sozlamalar"); await d.locator("[data-section=korinish]").click(); await d.wait_for_timeout(700)
        await d.locator("[data-bg=season]").click(); await d.wait_for_timeout(900)
        bg = api("/api/me/background", token=adm)["bg"]
        ok("fasl foni saqlandi: shisha yoqilgan, avto, animatsiya", bg and bg["kind"] == "season" and bg["glass"] and bg["season"] == "auto" and bg["anim"], bg)
        s = await d.locator("[data-testid=app-bg]").get_attribute("data-season")
        ok("avto: joriy fasl tanlandi", s in ("qish", "bahor", "yoz", "kuz"), s)
        ok("shisha rejimi yoqildi", await d.locator(".uvix-glass").count() == 1)
        ok("fasl tanlagichi ko'rinadi", await d.locator("[data-testid=season-picker]").count() == 1)
        ok("fasl animatsiyasi qatlami bor", await d.locator("[data-testid=season-fx]").count() == 1)
        await d.locator("[data-season-pick=qish]").click(); await d.wait_for_timeout(800)
        ok("qish tanlandi — fon almashdi", await d.locator("[data-testid=app-bg]").get_attribute("data-season") == "qish" and "fasl-qish" in (await d.locator("[data-testid=app-bg]").get_attribute("style") or ""))
        ok("serverda qish", api("/api/me/background", token=adm)["bg"]["season"] == "qish")
        acc = await d.evaluate("getComputedStyle(document.querySelector('[data-season-pick=qish]')).borderColor")
        ok("qishning urg'u rangi (muzli ko'k)", acc.replace(" ", "") == "rgb(143,208,255)", acc)
        await d.screenshot(path=OUT + "season_settings.png")
        await d.locator("[data-season-pick=kuz]").click(); await d.wait_for_timeout(800)
        acc = await d.evaluate("getComputedStyle(document.querySelector('[data-season-pick=kuz]')).borderColor")
        ok("kuz — to'q sariq urg'u", acc.replace(" ", "") == "rgb(255,164,92)", acc)
        await d.locator("[data-testid=season-anim] input").click(); await d.wait_for_timeout(700)
        ok("animatsiya o'chirildi — qatlam yo'q", await d.locator("[data-testid=season-fx]").count() == 0 and api("/api/me/background", token=adm)["bg"]["anim"] is False)
        await d.locator("[data-testid=season-anim] input").click(); await d.wait_for_timeout(500)
        # 157: harakat tezligi — Yumshoq / iOS / Tez (shu qurilmada saqlanadi)
        ok("157: prujina tezligi tanlagichi bor (3 ta)", await d.locator("[data-testid=spring-picker] [data-spring]").count() == 3)
        ok("157: standart — iOS", await d.locator("[data-spring=ios][aria-pressed=true]").count() == 1)
        await d.locator("[data-spring=snappy]").click(); await d.wait_for_timeout(300)
        ok("157: «Tez» tanlandi va saqlandi", await d.evaluate("localStorage.getItem('uvix:spring')") == "snappy")
        await d.locator("[data-spring=ios]").click(); await d.wait_for_timeout(200)
        # ---------- Bosh sahifa shisha ustida ----------
        await d.evaluate("[...document.querySelectorAll('.uvix-nav-item')][0].click()"); await d.wait_for_timeout(1500)
        await d.mouse.move(400, 300); await d.wait_for_timeout(200)
        await d.screenshot(path=OUT + "season_dash.png")
        # ---------- Jonli kirim xabari ----------
        now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
        tx = {"id": "live1", "type": "kirim", "date": now[:10], "amount": 1200000, "paymentType": "naqd", "category": "Buyurtma", "note": "test", "createdBy": "Aziza Karimova", "createdAt": now}
        r = api("/api/kv/uvix:transactions/merge", {"upserts": [{"item": tx}]}, adm)
        ok("kirim serverga yozildi", not r.get("_code"), r)
        await d.evaluate("window.dispatchEvent(new Event('focus'))"); await d.wait_for_timeout(2500)
        t = d.locator("[data-testid=live-money-toast]")
        ok("boshqa xodim kirimi — pastda xabar", await t.count() == 1 and "1 200 000" in (await t.inner_text()).replace(" ", " ").replace(" ", " "), await t.all_inner_texts())
        await d.screenshot(path=OUT + "season_toast.png")
        await d.wait_for_timeout(5600)
        ok("xabar 5 soniyadan keyin yopiladi", await t.count() == 0)
        await b.close()
        # ---------- Telefon: fon va animatsiya yo'q ----------
        b = await p.chromium.launch()
        m = await (await b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, timezone_id="Asia/Tashkent")).new_page(); m.on("pageerror", lambda e: errs.append("M:" + str(e)))
        await mob_login(m, "Administrator", "0000"); await m.wait_for_timeout(1500)
        ok("telefon: fasl foni bor (153 — yengil rejim)", await m.locator("[data-testid=app-bg]").count() == 1 and await m.locator(".uvix-glass").count() == 1)
        ok("telefon: gorizontal aylantirish yo'q", await m.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        await b.close()
    api("/api/me/background", {"bg": None}, adm, method="PUT")
    ok("JS xatolar yo'q", not errs, errs)
    finish()

asyncio.run(main())
