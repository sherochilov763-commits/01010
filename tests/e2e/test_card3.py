# 169: Karta — to'liq ekran (ikki ustun), navbat rejimlari (Bittalab / Guruhlar / Ro'yxat), takliflar, klaviatura,
# «Bekor qilish», avto-qoidalar, «Hammasini ko'rildi»
import asyncio, datetime, json
from common import *  # noqa: F401,F403

now = datetime.datetime.now(datetime.timezone.utc)
at = lambda **kw: (now - datetime.timedelta(**kw)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
def it(i, d, amount, merchant, mins, **kw):
    return {"id": f"UVIXPRINT:777:{i}", "line": "UVIXPRINT", "tgId": i, "kind": "Platezh" if d == "out" else "Popolnenie", "dir": d, "amount": amount, "currency": "UZS", "card": "8313",
            "merchant": merchant, "at": at(minutes=mins), "balance": 1000000, "msgAt": at(minutes=mins), "sig": f"c3{i}", "receivedAt": at(minutes=mins), **kw}
ITEMS = [
    it(9, "in", 777000, "CLICK P2P, UZ", 5),
    it(8, "out", 64000, "KORZINKA, UZ", 10),
    it(7, "out", 58000, "KORZINKA, UZ", 20),
    it(6, "out", 92000, "KORZINKA, UZ", 30),
    it(5, "out", 780000, "STROYBAZA, UZ", 40),
    it(4, "out", 45000, "YANDEX GO, UZ", 50),
    it(2, "out", 70000, "KORZINKA, UZ", 60 * 24 * 3, personal=True),
    it(1, "out", 400000, "STROYBAZA, UZ", 60 * 24 * 4, txId="txs1", label="Material / Shisha"),
]
CARD = {"items": ITEMS, "meta": {"UVIXPRINT": {"chatId": "777", "name": "CardXabar", "found": True}}}
TX1 = {"id": "txs1", "type": "chiqim", "date": "2026-10-20", "amount": 400000, "paymentType": "karta", "category": "Material", "subcategory": "Shisha", "line": "UVONYX"}

async def main():
    adm = admin_token()
    r = api("/api/kv/uvix:transactions", token=adm)
    dbset("uvix:transactions", [TX1, *(json.loads(r["value"]) if r.get("value") else [])])
    lst = orders(adm)
    lst.append({"id": "c3o", "orderNumber": "UV-261031-333", "date": "2026-10-30", "customer": "Debt Teng", "subcategory": "UVIXPRINT", "title": "", "agreementUzs": 777000, "payments": [], "createdBy": "Administrator", "createdAt": "2026-10-30T10:00:00Z"})
    dbset("uvix:orders", lst)
    dbset("uvix:cardTx", CARD)
    card = lambda: {x["tgId"]: x for x in api("/api/card-tx", token=adm)["items"]}
    rules = lambda: api("/api/card-tx", token=adm).get("rules", [])
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 950}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append("D:" + str(e)))
        await dlogin(d, "Administrator", "0000")
        await d.evaluate("localStorage.removeItem('uvix:cardInbox'); localStorage.removeItem('uvix:cardQueueHidden')")
        await nav(d, "Karta"); await d.wait_for_timeout(1500)
        q = d.locator("[data-testid=card-queue]")
        qb = await q.bounding_box(); rb = await d.locator("[data-testid=card-row]").first.bounding_box()
        ok("to'liq ekran: navbat o'ngda, ro'yxat chapda (ikki ustun)", qb and rb and qb["x"] > rb["x"] + rb["width"] - 5, (qb, rb))
        ok("navbat: 6 ta", "Belgilash kerak · 6" in await q.inner_text())
        await d.screenshot(path=OUT + "card3_wide.png")
        # 1) kirim: qarzga aynan teng buyurtma taklifi → bog'lash → bekor qilish
        one = d.locator("[data-testid=inbox-one]")
        ok("kirim: taklif — qarzi teng buyurtma", await one.locator("[data-sug=link]").count() == 1 and "UV-261031-333" in await one.locator("[data-sug=link]").inner_text())
        await one.locator("[data-sug=link]").click(); await d.wait_for_timeout(1200)
        o = [x for x in orders(adm) if x["id"] == "c3o"][0]
        ok("bog'landi: karta to'lovi buyurtmaga", len([pp for pp in o.get("payments", []) if not pp.get("deletedAt")]) == 1 and card()[9].get("orderId") == "c3o")
        ok("«Bekor qilish» chiqdi", await d.locator("[data-testid=undo-toast]").count() == 1)
        await d.locator("[data-testid=undo-btn]").click(); await d.wait_for_timeout(1300)
        o = [x for x in orders(adm) if x["id"] == "c3o"][0]
        ok("bekor qilindi: to'lov o'chdi, yozuv yana navbatda", len([pp for pp in o.get("payments", []) if not pp.get("deletedAt")]) == 0 and not card()[9].get("orderId") and "Belgilash kerak · 6" in await q.inner_text())
        # 2) klaviatura: J → keyingisi (KORZINKA), taklif «Shaxsiy» (oxirgi safar), S + avto-qoida → Z bekor
        await d.locator("body").click(position={"x": 5, "y": 5}); await d.keyboard.press("j"); await d.wait_for_timeout(300)
        cur = await one.get_attribute("data-id")
        ok("J — keyingi yozuv (bekor qilingandan keyin 8 da edi → 7, KORZINKA)", cur == "UVIXPRINT:777:7", cur)
        ok("chiqim taklifi: Shaxsiy (oxirgi safar shunday)", await one.locator("[data-sug=personal]").first.get_attribute("data-idx") == "0")
        await d.keyboard.press("s"); await d.wait_for_timeout(1300)
        ok("S — shaxsiy + avto-qoida «korzinka»", card()[7].get("personal") is True and any(r["match"] == "korzinka" and r["act"] == "personal" for r in rules()), rules())
        await d.keyboard.press("z"); await d.wait_for_timeout(1500)
        ok("Z — bekor: shaxsiy emas, qoida o'chdi", not card()[7].get("personal") and not any(r["match"] == "korzinka" for r in rules()))
        # 3) STROYBAZA: oxirgi rasxod turkumi taklif → bir bosishda rasxod (UVONYX), qoida
        await d.locator("[data-testid=inbox-mode] [data-m=one]").click()
        for _ in range(6):
            if await one.get_attribute("data-id") == "UVIXPRINT:777:5": break
            await d.locator("[data-testid=card-queue-next]").click(); await d.wait_for_timeout(150)
        s0 = one.locator("[data-idx='0']")
        ok("STROYBAZA taklifi: Rasxod · Material / Shisha", "Material / Shisha" in await s0.inner_text())
        await s0.click(); await d.wait_for_timeout(1500)
        c5 = card()[5]
        txs = json.loads(api("/api/kv/uvix:transactions", token=adm)["value"])
        tx = [t for t in txs if t["id"] == c5.get("txId")]
        ok("rasxod yozildi: karta, Material/Shisha, UVONYX", len(tx) == 1 and tx[0]["paymentType"] == "karta" and tx[0]["category"] == "Material" and tx[0]["subcategory"] == "Shisha" and tx[0]["line"] == "UVONYX" and tx[0]["amount"] == 780000, tx)
        ok("avto-qoida: stroybaza → rasxod", any(r["match"] == "stroybaza" and r["act"] == "expense" for r in rules()))
        # 4) Guruhlar: KORZINKA × 3 → «Hammasi: Shaxsiy»
        await d.locator("[data-testid=inbox-mode] [data-m=grp]").click(); await d.wait_for_timeout(300)
        g = d.locator("[data-testid=inbox-groups] [data-group=korzinka]")
        ok("guruh: KORZINKA × 3", await g.count() == 1 and "× 3" in await g.inner_text())
        await d.screenshot(path=OUT + "card3_groups.png")
        await g.locator("[data-testid=grp-apply]").click(); await d.wait_for_timeout(1500)
        cc = card()
        ok("KORZINKA uchalasi shaxsiy", all(cc[i].get("personal") for i in (6, 7, 8)))
        # 5) Ro'yxat: hammasi → Ko'rildi
        await d.locator("[data-testid=inbox-mode] [data-m=list]").click(); await d.wait_for_timeout(300)
        n_left = await d.locator("[data-testid=inbox-list] [data-row]").count()
        await d.locator("[data-testid=list-all]").check(); await d.wait_for_timeout(200)
        ok("ommaviy panel", await d.locator("[data-testid=bulk-bar]").count() == 1 and f"{n_left} ta" in await d.locator("[data-testid=bulk-bar]").inner_text())
        await d.screenshot(path=OUT + "card3_list.png")
        await d.locator("[data-testid=bulk-seen]").click(); await d.wait_for_timeout(1500)
        cc = card()
        ok("ko'rildi: navbat bo'sh, yozuvlar belgilanmagan holda qoldi", await d.locator("[data-testid=card-queue][data-empty]").count() == 1 and cc[9].get("seen") and not cc[9].get("orderId"))
        await d.locator("text=Belgilanmagan").first.click(); await d.wait_for_timeout(300)
        ok("«Belgilanmagan» filtrida ko'rildi qilinganlar topiladi", await d.locator("[data-testid=card-row]").count() >= 2)
        # 6) avto-qoidalar ro'yxati
        await d.locator("[data-testid=card-rules] button").first.click(); await d.wait_for_timeout(200)
        ok("qoidalar ro'yxati: stroybaza, korzinka", await d.locator("[data-rule=stroybaza]").count() == 1 and await d.locator("[data-rule=korzinka]").count() == 1)
        await d.locator("[data-rule=korzinka] [data-testid=rule-del]").click(); await d.wait_for_timeout(1000)
        ok("qoida o'chirildi", not any(r["match"] == "korzinka" for r in rules()))
        # 7) telefonda: bitta ustun, navbat ro'yxatdan oldin
        dbset("uvix:cardTx", {**CARD, "items": [it(20, "out", 10000, "KAFE, UZ", 3)], "rules": []})
        m = await (await b.new_context(viewport={"width": 390, "height": 844}, timezone_id="Asia/Tashkent", has_touch=True, is_mobile=True)).new_page(); m.on("pageerror", lambda e: errs.append("M:" + str(e)))
        await mob_login(m, "Administrator", "0000"); await m.wait_for_timeout(2500)
        await m.evaluate("localStorage.removeItem('uvix:cardInbox')")
        await m.locator(".uvix-bottomnav [data-tab=__more]").click(); await m.wait_for_timeout(500)
        await m.locator("[data-tile=kassa]").click(); await m.wait_for_timeout(1500)
        await m.locator("[data-testid=pul-wallets] [data-w^='card:']").first.click(); await m.wait_for_timeout(1200)
        ok("telefon: surish kartochkasi", await m.locator("[data-testid=inbox-swipe]").count() == 1)
        mq = await m.locator("[data-testid=card-queue]").bounding_box(); w = await m.evaluate("document.documentElement.scrollWidth")
        ok("telefon: gorizontal aylanish yo'q", w <= 392, w)
        await m.locator("[data-testid=inbox-swipe]").scroll_into_view_if_needed(); await m.wait_for_timeout(300)
        sb = await m.locator("[data-testid=inbox-swipe]").bounding_box()
        await m.mouse.move(sb["x"] + sb["width"] / 2, sb["y"] + 30); await m.mouse.down(); await m.mouse.move(sb["x"] + 10, sb["y"] + 30, steps=8); await m.mouse.up(); await m.wait_for_timeout(1500)
        ok("chapga surish — shaxsiy", card()[20].get("personal") is True)
        await m.screenshot(path=OUT + "card3_phone.png")
        await b.close()
    ok("JS xatolar yo'q", not errs, errs)
    finish()

asyncio.run(main())
