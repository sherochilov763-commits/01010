# 171: «Pul» bo'limi — hamyonlar qatori (kartalar + naqd + bank), tez rasxod (Enter), Kirimlar/Rasxodlar tahlili
# (kalendar, filtr, ommaviy tuzatish, bog'lash, Excel), Kartalar (yashirish, nom, korxona). 172: Sozlamalar → Telegram guruh.
import asyncio, datetime, json
from common import *  # noqa: F401,F403

now = datetime.datetime.now(datetime.timezone.utc)
at = lambda **kw: (now - datetime.timedelta(**kw)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
def it(i, d, amount, merchant, mins, card="8313", **kw):
    return {"id": f"UVIXPRINT:555:{i}", "line": "UVIXPRINT", "tgId": i, "kind": "Platezh" if d == "out" else "Popolnenie", "dir": d, "amount": amount, "currency": "UZS", "card": card,
            "merchant": merchant, "at": at(minutes=mins), "balance": 2000000 if card == "8313" else 300000, "msgAt": at(minutes=mins), "sig": f"p{i}", "receivedAt": at(minutes=mins), **kw}
CARD = {"items": [it(3, "in", 650000, "CLICK P2P, UZ", 30), it(2, "out", 40000, "KAFE, UZ", 60), it(1, "out", 15000, "SHERIK KAFE, UZ", 90, card="4521")],
        "meta": {"UVIXPRINT": {"chatId": "555", "name": "CardXabar", "found": True}}}
TODAY = "2026-10-31"

async def main():
    adm = admin_token()
    dbset("uvix:cardTx", CARD)
    dbset("uvix:transactions", [{"id": "u1", "type": "chiqim", "date": TODAY, "amount": 33000, "paymentType": "naqd", "category": "", "line": "UVIXPRINT", "note": "nomalum chek", "createdBy": "Administrator", "createdAt": "2026-10-31T08:00:00Z"}])
    txs = lambda: json.loads(api("/api/kv/uvix:transactions", token=adm)["value"])
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 1440, "height": 950}, timezone_id="Asia/Tashkent", accept_downloads=True)
        d = await ctx.new_page(); d.on("pageerror", lambda e: errs.append("D:" + str(e)))
        await dlogin(d, "Administrator", "0000")
        await d.evaluate("localStorage.removeItem('uvix:pulTab'); localStorage.removeItem('uvix:pulWallet')")
        await nav(d, "Pul"); await d.wait_for_timeout(1500)
        ok("menyuda «Pul» (Karta alohida yo'q)", await d.locator(".uvix-nav-item", has_text="Karta").count() == 1 and await d.locator(".uvix-nav-item", has_text="Karta rasxodlari").count() == 1)
        ws = d.locator("[data-testid=pul-wallets]")
        ok("hamyonlar: 2 karta + naqd ×2 + bank ×2", await ws.locator("[data-w^='card:']").count() == 2 and await ws.locator("[data-w^='naqd:']").count() == 2 and await ws.locator("[data-w^='bank:']").count() == 2)
        ok("karta hamyonida qoldiq va «belgilash kerak» soni", "2 000 000" in await ws.locator("[data-w='card:8313']").inner_text() and await ws.locator("[data-w='card:8313'] [data-w-open]").count() == 1)
        await d.screenshot(path=OUT + "pul_wallets.png")
        # 201: «Tez rasxod» paneli yo'q — Naqd hamyonda «Kirim · Rasxod» tugmalari → o'ngdan oyna; Enter bilan
        ok("201: doim ochiq «Tez rasxod» yo'q", await d.locator("[data-testid=quick-expense]").count() == 0)
        await d.locator("[data-testid=wallet-out]").click(); await d.wait_for_timeout(300)
        qe = d.locator("[data-testid=quick-entry]")
        await qe.locator("[data-testid=qe-amount]").fill("70000")
        await qe.locator("[data-testid=qe-note]").fill("taksi Chilonzor")
        cat = qe.locator("[data-qe-cat]").first
        cname = await cat.get_attribute("data-qe-cat")
        await cat.click()
        await qe.locator("[data-testid=qe-common]").check()
        await qe.locator("[data-testid=qe-note]").press("Enter"); await d.wait_for_timeout(1200)
        t = [x for x in txs() if x.get("note") == "taksi Chilonzor"]
        ok("rasxod oynasi: Enter — umumiy, pul Naqd UVIX'dan", len(t) == 1 and t[0]["amount"] == 70000 and t[0]["line"] == "common" and t[0]["paidFrom"] == "UVIXPRINT" and t[0]["paymentType"] == "naqd" and t[0]["category"] == cname, t)
        ok("oyna yopildi, hamyonda «Yozildi … ↩ Bekor qilish»", await qe.count() == 0 and "70 000" in await d.locator("[data-testid=w-last]").inner_text())
        await d.keyboard.press("r"); await d.wait_for_timeout(300)
        ok("«R» tugmasi — rasxod oynasi", await d.locator("[data-testid=quick-entry] [data-qe-mode=out][aria-selected=true]").count() == 1)
        await d.keyboard.press("Escape"); await d.wait_for_timeout(200)
        ok("Esc — yopiladi", await d.locator("[data-testid=quick-entry]").count() == 0)
        # Karta hamyoni — CardView (bitta karta)
        await ws.locator("[data-w='card:8313']").click(); await d.wait_for_timeout(1500)
        if await d.locator("button:text-is('Hammasi')").count() > 1: await d.locator("button:text-is('Hammasi')").nth(1).click(); await d.wait_for_timeout(300)
        ok("karta hamyoni: faqat shu karta yozuvlari", await d.locator("[data-testid=card-row]").count() >= 1 and await d.locator("[data-testid=card-row]", has_text="SHERIK KAFE").count() == 0)
        # Rasxodlar
        await d.locator("[role=tab][data-tab=rx]").click(); await d.wait_for_timeout(900)
        an = d.locator("[data-testid=an-out]")
        ok("Rasxodlar tabida «Kategoriyasiz» soni", await d.locator("[role=tab][data-tab=rx] [data-tab-n]").count() == 1)
        ok("tahlil: ro'yxat + kategoriyalar + korxona", await an.locator("[data-an-row]").count() == 2 and await an.locator("[data-testid=an-cats] [data-an-cat]").count() >= 2 and await an.locator("[data-korx=UVONYX]").count() == 1)
        await an.locator("[data-testid=an-flag]").click(); await d.wait_for_timeout(300)
        ok("⚠ Kategoriyasiz filtri — 1 ta", await an.locator("[data-an-row]").count() == 1)
        await an.locator("[data-an-row=u1] input[type=checkbox]").check()
        await an.locator("[data-testid=an-bulk-cat]").select_option(cname); await d.wait_for_timeout(1200)
        ok("ommaviy: kategoriya qo'yildi", next(x for x in txs() if x["id"] == "u1")["category"] == cname)
        ok("hammasi kategoriyalangach belgi yo'qoladi, ro'yxat to'liq", await an.locator("[data-testid=an-flag]").count() == 0 and await an.locator("[data-an-row]").count() == 2)
        await an.locator("[data-testid=an-view] [data-v=cal]").click(); await d.wait_for_timeout(300)
        cell = an.locator(f"[data-testid=an-calendar] [data-day='{TODAY}']")
        ok("Vizual: bugun — summa", "103" in await cell.inner_text(), await cell.inner_text())
        await cell.click(); await d.wait_for_timeout(300)
        ok("kun bosilsa — shu kun yozuvlari; jami o'sha oy bilan bir xil", await an.locator("[data-testid=vz-clear]").count() == 1 and await an.locator("[data-testid=vz-panel] [data-vz-row]").count() >= 1)
        await d.screenshot(path=OUT + "pul_rasxodlar.png")
        await an.locator("[data-testid=an-more]").click(); await an.locator("[data-testid=an-excel]").click(); await d.wait_for_timeout(300)
        async with d.expect_download() as dl:
            await d.locator("[data-testid=an-excel-go]").click()
        ok("Excel yuklandi (rasxodlar-oktabr-2026.xlsx)", (await dl.value).suggested_filename.startswith("rasxodlar-oktabr-2026"), (await dl.value).suggested_filename)
        await d.keyboard.press("Escape"); await an.locator("[data-testid=vz-clear]").click(); await d.wait_for_timeout(300)
        vt = await an.locator("[data-testid=vz-total]").inner_text()
        async with d.expect_download() as dl:
            await an.locator("[data-testid=vz-excel]").click()
        f = await dl.value; pth = OUT + "rasxod-hisobot.xlsx"; await f.save_as(pth)
        import openpyxl; wb = openpyxl.load_workbook(pth, data_only=True); dig = lambda s: "".join(c for c in str(s) if c.isdigit())
        ok("rasmli Excel: jami ekrandagiga teng, rasmlar bor", f.suggested_filename == "rasxod-hisobot-oktabr-2026.xlsx" and dig(wb["Hisobot"]["B6"].value) == dig(vt) and len(wb["Hisobot"]._images) >= 1, (f.suggested_filename, wb["Hisobot"]["B6"].value, vt))
        await an.locator("[data-testid=an-view] [data-v=list]").click()
        # Kirimlar: bog'lanmagan karta kirimi → buyurtmaga
        await d.locator("[role=tab][data-tab=in]").click(); await d.wait_for_timeout(900)
        ai = d.locator("[data-testid=an-in]")
        ok("Kirimlar: «Bog'lanmagan» karta kirimi va Top mijozlar", await ai.locator("[data-an-row^='c:'][data-kind=card]").count() == 1 and await ai.locator("[data-testid=an-customers]").count() == 1)
        await ai.locator("[data-an-row^='c:'] input[type=checkbox]").check()
        await ai.locator("[data-testid=an-bulk-link]").click(); await d.wait_for_timeout(400)
        await d.locator("[data-testid=an-link-q]").fill("UV-261012-001"); await d.wait_for_timeout(300)
        await d.locator("[data-link-order]").first.click(); await d.wait_for_timeout(1500)
        k = [x for x in api("/api/card-tx", token=adm)["items"] if x["tgId"] == 3][0]
        o4 = order(adm, "UV-261012-001")
        ok("bog'landi: to'lov (karta 650 000) + karta yozuvi", k.get("orderId") == o4["id"] and any(p["amount"] == 650000 and p["paymentType"] == "karta" for p in o4["payments"]), k)
        ok("endi «Bog'lanmagan» yo'q", await ai.locator("[data-an-row^='c:']").count() == 0)
        await d.screenshot(path=OUT + "pul_kirimlar.png")
        # Kartalar: ikkinchi kartani yashirish, nom berish
        await d.locator("[role=tab][data-tab=cards]").click(); await d.wait_for_timeout(1000)
        cm = d.locator("[data-testid=cards-manager]")
        ok("Kartalar: 2 akkaunt joyi, 2 karta", await cm.locator("[data-acc]").count() == 2 and await cm.locator("[data-card-cfg]").count() == 2)
        await cm.locator("[data-card-cfg='8313'] [data-testid=card-name]").fill("Asosiy karta"); await cm.locator("[data-card-cfg='8313'] [data-testid=card-name]").press("Enter"); await d.wait_for_timeout(600)
        await cm.locator("[data-card-cfg='4521'] [data-testid=card-vis]").click(); await d.wait_for_timeout(800)
        cfg = api("/api/card-tx", token=adm).get("cards", {})
        ok("saqlandi: nom va yashirin", cfg.get("8313", {}).get("name") == "Asosiy karta" and cfg.get("4521", {}).get("hidden") is True, cfg)
        await d.screenshot(path=OUT + "pul_kartalar.png")
        await d.locator("[role=tab][data-tab=bal]").click(); await d.wait_for_timeout(600)
        ok("yashirilgan karta hamyonlarda yo'q, nomlisi nomi bilan", await ws.locator("[data-w='card:4521']").count() == 0 and "Asosiy karta" in await ws.locator("[data-w='card:8313']").inner_text())
        # 172: Sozlamalar → Telegram guruh
        await nav(d, "Sozlamalar"); await d.locator("[data-section=integratsiya]").click(); await d.wait_for_timeout(900)
        g = d.locator("[data-testid=tg-group-card]")
        ok("172: Telegram guruh kartasi — ulanmagan, 3 qadam, 6 mavzu", await g.get_attribute("data-connected") == "0" and await g.locator("[data-testid=tg-group-steps] li").count() == 3 and await g.locator("[data-topic]").count() == 6)
        ok("standart: Pul — har soatda, Davomat — kuniga 2", await g.locator("[data-topic=pul] [data-mode=hourly][aria-checked=true]").count() == 1 and await g.locator("[data-topic=att] [data-mode='2x'][aria-checked=true]").count() == 1)
        await g.locator("[data-topic=orders] [data-mode=hourly]").click(); await d.wait_for_timeout(700)
        ok("rejim saqlandi", api("/api/tg-group", token=adm)["topics"][1]["mode"] == "hourly")
        await d.screenshot(path=OUT + "tg_group_settings.png")
        await b.close()
        # Telefon: gorizontal aylanish yo'q
        b = await p.chromium.launch()
        m = await (await b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, timezone_id="Asia/Tashkent")).new_page(); m.on("pageerror", lambda e: errs.append("M:" + str(e)))
        await mob_login(m, "Administrator", "0000"); await m.wait_for_timeout(2500)
        await m.locator(".uvix-bottomnav [data-tab=__more]").click(); await m.wait_for_timeout(500)
        await m.locator("[data-tile=kassa]").click(); await m.wait_for_timeout(1500)
        ok("telefon: Pul — hamyonlar va Kirim | Rasxod", await m.locator("[data-testid=pul-wallets]").count() == 1 and await m.locator("[data-testid=wallet-out]").count() == 1)
        w = await m.evaluate("document.documentElement.scrollWidth")
        ok("telefon: gorizontal aylanish yo'q", w <= 392, w)
        await m.screenshot(path=OUT + "pul_mobile.png", full_page=True)
        await m.locator("[role=tab][data-tab=rx]").click(); await m.wait_for_timeout(800)
        w = await m.evaluate("document.documentElement.scrollWidth")
        ok("telefon: Rasxodlar — gorizontal aylanish yo'q", w <= 392, w)
        await m.screenshot(path=OUT + "pul_mobile_rx.png", full_page=True)
        await b.close()
    ok("JS xatolar yo'q", not errs, errs)
    finish()

asyncio.run(main())
