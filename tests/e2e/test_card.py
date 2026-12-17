# Karta (CardXabar): faqat rahbar; chiqim → rasxod, kirim → buyurtma to'lovi, shaxsiy belgisi; telefon ko'rinishi
import asyncio, datetime, json
from common import *  # noqa: F401,F403

now = datetime.datetime.now(datetime.timezone.utc)
at = lambda **kw: (now - datetime.timedelta(**kw)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
def it(i, d, amount, merchant, bal, kind, **kw):
    return {"id": f"UVIXPRINT:999:{i}", "line": "UVIXPRINT", "tgId": i, "kind": kind, "dir": d, "amount": amount, "currency": "UZS", "card": "8313",
            "merchant": merchant, "at": kw.pop("when"), "balance": bal, "msgAt": now.isoformat(), "sig": f"s{i}", "receivedAt": at(minutes=2), **kw}
ITEMS = [
    it(4, "in", 1250000, "UZCARD P2P, UZ", 3772539.19, "Popolnenie", when=at(minutes=20)),
    it(3, "out", 320000, "KORZINKA, UZ", 2522539.19, "Platezh", when=at(hours=2)),
    it(2, "out", 249717, "PAYME P2P, UZ", 2842539.19, "Spisanie c karty", when=at(hours=3)),
    it(1, "out", 2022000, "ATB HAMKORBANK PAYME AJ, UZ", 3092256.19, "Platezh", when=at(days=1)),
]

async def main():
    dbset("uvix:cardTx", {"items": ITEMS, "meta": {"UVIXPRINT": {"chatId": "999", "name": "CardXabar", "found": True}}})
    adm = admin_token()
    op = api("/api/auth/login", {"employeeId": "aziza", "pin": "1234"})["token"]
    ok("operator karta ma'lumotini ko'ra olmaydi (403)", api("/api/card-tx", token=op).get("_code") == 403)
    ok("KV orqali ham yopiq", api("/api/kv/uvix:cardTx", token=adm).get("_code") == 403)
    r = api("/api/card-tx", token=adm)
    ok("rahbar: 4 ta yozuv, ichki maydon chiqmaydi", len(r["items"]) == 4 and "sig" not in r["items"][0], r)
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1280, "height": 900}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append("D:" + str(e)))
        await dlogin(d, "Administrator", "0000")
        await nav(d, "Karta"); await d.wait_for_timeout(1200)
        await d.locator("button", has_text="Hammasi").first.click(); await d.wait_for_timeout(300)
        # 214: Karta hamyonida ishlar ochiq turadi («Belgilanmagan») — ro'yxat uchun turdan ham «Hammasi»
        if await d.locator("button:text-is('Hammasi')").count() > 1: await d.locator("button:text-is('Hammasi')").nth(1).click(); await d.wait_for_timeout(300)
        await d.screenshot(path=OUT + "card_dbg.png")
        ok("ro'yxat: 4 qator", await d.locator("[data-testid=card-row]").count() == 4)
        ok("ulangan belgisi va qoldiq", await d.locator("text=CardXabar ulangan").count() == 1 and await d.locator("text=3 772 539.19 so'm").count() >= 1)
        ok("164: akkaunt qatori sahifa tepasida", await d.locator("[data-testid=card-account]").count() == 1)
        await d.locator("[data-testid=card-acc-menu]").click(); await d.wait_for_timeout(300)
        ok("164: «Akkaunt» menyusi — Almashtirish, Yangilash", await d.locator("[data-testid=card-acc-swap]").count() == 1 and await d.locator("[data-testid=card-acc-sync]").count() == 1)
        await d.locator("[data-testid=card-acc-swap]").click(); await d.wait_for_timeout(600)
        ok("164: «Almashtirish» — kirish oynasi", await d.locator(".uvix-modal-panel", has_text="Akkauntni almashtirish").count() == 1)
        await d.keyboard.press("Escape"); await d.wait_for_timeout(400)
        if await d.locator(".uvix-modal-panel").count(): await close_modal(d)
        await d.screenshot(path=OUT + "card_desktop.png")
        # Chiqim → rasxod
        await d.locator("[data-testid=card-row]", has_text="KORZINKA").click(); await d.wait_for_timeout(400)
        await d.locator(".uvix-modal-panel button", has_text="Rasxodga yozish").click(); await d.wait_for_timeout(600)
        await d.locator(".uvix-modal-panel button", has_text="Saqlash").last.click(); await d.wait_for_timeout(1500)
        tx = json.loads(api("/api/kv/uvix:transactions", token=adm)["value"])
        k = [x for x in api("/api/card-tx", token=adm)["items"] if x["tgId"] == 3][0]
        ok("rasxod yozildi (karta, 320 000) va yozuvga bog'landi", any(t["id"] == k.get("txId") and t["amount"] == 320000 and t["paymentType"] == "karta" for t in tx), (k, tx[:2]))
        ok("qatorda «Rasxod:» belgisi", await d.locator("[data-testid=card-row]", has_text="KORZINKA").locator("text=Rasxod:").count() == 1)
        # Kirim → buyurtma to'lovi
        await d.locator("[data-testid=card-row]", has_text="UZCARD P2P").click(); await d.wait_for_timeout(400)
        await d.locator(".uvix-modal-panel button", has_text="Buyurtmaga bog'lash").click(); await d.wait_for_timeout(500)
        await d.locator(".uvix-modal-panel input").fill("Jahongir"); await d.wait_for_timeout(300)
        await d.locator(".uvix-modal-panel button", has_text="UV-261012-001").click(); await d.wait_for_timeout(1500)
        o4 = order(adm, "UV-261012-001")
        ok("to'lov buyurtmaga qo'shildi (karta, 1 250 000)", any(p["amount"] == 1250000 and p["paymentType"] == "karta" for p in o4["payments"]), o4["payments"])
        k = [x for x in api("/api/card-tx", token=adm)["items"] if x["tgId"] == 4][0]
        ok("kirim buyurtmaga bog'landi", k.get("orderId") == "o4" and k.get("paymentId"), k)
        # Shaxsiy
        await d.locator("[data-testid=card-row]", has_text="PAYME P2P").click(); await d.wait_for_timeout(400)
        await d.locator(".uvix-modal-panel button", has_text="Shaxsiy").click(); await d.wait_for_timeout(800)
        k = [x for x in api("/api/card-tx", token=adm)["items"] if x["tgId"] == 2][0]
        ok("shaxsiy deb belgilandi", k.get("personal") is True, k)
        await d.locator("button", has_text="Belgilanmagan").click(); await d.wait_for_timeout(300)
        ok("«Belgilanmagan»: 1 ta qoldi", await d.locator("[data-testid=card-row]").count() == 1 or await d.locator("button", has_text="Belgilanmagan · 1").count() == 1)
        await b.close()
        b = await p.chromium.launch()
        m = await (await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Asia/Tashkent")).new_page(); m.on("pageerror", lambda e: errs.append("M:" + str(e)))
        await mob_login(m, "Administrator", "0000"); await m.wait_for_timeout(2500)
        await m.locator(".uvix-bottomnav [data-tab=__more]").click(); await m.wait_for_timeout(500)
        ok("171: telefon: «Yana» ichida Pul plitkasi (Karta shu ichida)", await m.locator("[data-tile=kassa]").count() == 1 and await m.locator("[data-tile=card]").count() == 0)
        await m.locator("[data-tile=kassa]").click(); await m.wait_for_timeout(1500)
        await m.locator("[data-testid=pul-wallets] [data-w^='card:']").first.click(); await m.wait_for_timeout(1200)
        await m.locator("button", has_text="Hammasi").first.click(); await m.wait_for_timeout(300)
        ok("telefon: gorizontal aylantirish yo'q", await m.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        await m.screenshot(path=OUT + "card_mobile.png", full_page=True)
        await b.close()
    # CardXabar boshqa (shaxsiy) akkauntda: ulash taklifi va kirish oynasi
    ok("karta akkaunti: holat (ulanmagan), operatorga yopiq", api("/api/card-tx/account", token=adm).get("status") == "disconnected" and api("/api/card-tx/account", token=op).get("_code") == 403)
    dbset("uvix:cardTx", {"items": [], "meta": {}})
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1280, "height": 900}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append("D2:" + str(e)))
        await dlogin(d, "Administrator", "0000")
        await nav(d, "Pul"); await d.wait_for_timeout(1200)
        ok("171: kartasiz — hamyonlarda «+ Karta ulash»", await d.locator("[data-testid=pul-wallets] [data-w^='card:']").count() == 0 and await d.locator("[data-testid=pul-add-card]").count() == 1)
        await d.locator("[data-testid=pul-add-card]").click(); await d.wait_for_timeout(900)
        ok("171: Kartalar — ikki akkaunt joyi (asosiy + ikkinchi), ulanmagan", await d.locator("[data-testid=cards-manager] [data-acc]").count() == 2 and await d.locator("[data-acc-status=disconnected]").count() == 2)
        await d.screenshot(path=OUT + "card_connect.png")
        await d.locator("[data-testid=acc-on-CARD2]").click(); await d.wait_for_timeout(600)
        ok("kirish oynasi: «Ikkinchi akkaunt — karta uchun Telegram»", await d.locator(".uvix-modal-panel", has_text="Ikkinchi akkaunt").count() == 1)
        await b.close()
    ok("JS xatolar yo'q", not errs, errs)
    finish()

asyncio.run(main())
