# 216: bog'lanmagan kirim ostida «mos buyurtma» taklifi: OK → bog'lanadi, «Bekor qilish» → qaytadi, «Boshqa» → hozirgi oyna; dalilsiz — taklif yo'q
import asyncio, datetime, json
from common import *  # noqa: F401,F403

now = datetime.datetime.now(datetime.timezone.utc)
iso = lambda **kw: (now - datetime.timedelta(**kw)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
TODAY = (now + datetime.timedelta(hours=5)).date().isoformat()
kv = lambda k, t: json.loads(api("/api/kv/" + k, token=t).get("value") or "null")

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
    O = lambda i, c, s, **x: {"id": i, "orderNumber": "UV-261215-" + i[-3:], "customer": c, "subcategory": "UVIXPRINT", "date": TODAY, "agreementUzs": s, "payments": [], "createdAt": iso(days=1), **x}
    dbset("uvix:orders", [O("ps901", "Zarina Vitraj", 3000000), O("ps902", "Bobur Karta", 2310000), O("ps903", "Boshqa Odam", 777000)] + (kv("uvix:orders", adm) or []))
    I = lambda i, a, n: {"id": i, "kind": "income", "date": TODAY, "to": {"line": "UVIXPRINT", "type": "naqd"}, "amount": a, "note": n, "createdBy": "Admin", "createdAt": iso(minutes=20)}
    dbset("uvix:transfers", [I("ps-i1", 1200000, "Zarina opa berdi"), I("ps-i2", 777000, "Boshqa kirim")])
    dbset("uvix:cardTx", {"items": [{"id": "UVIXPRINT:42:71", "line": "UVIXPRINT", "tgId": 71, "kind": "Popolnenie", "dir": "in", "amount": 2310000, "currency": "UZS", "card": "8313", "merchant": "CLICK P2P", "at": iso(minutes=15), "balance": 1, "msgAt": iso(minutes=15), "sig": "ps1", "receivedAt": iso(minutes=15)}],
                          "meta": {"UVIXPRINT": {"chatId": "42", "name": "CardXabar", "found": True}}})
    dbset("uvix:telegramMessages", {"779911": [{"id": "z1", "tgId": 1, "text": "2 310 000 tashladim", "out": False, "date": iso(minutes=13)}]})
    dbset("uvix:leads", (kv("uvix:leads", adm) or []) + [{"id": "psl", "customer": "Bobur Karta", "telegramChatId": "779911", "orderId": "ps902", "stage": "won", "createdAt": iso(days=2)}])
    order_ = lambda i: next(x for x in kv("uvix:orders", adm) if x["id"] == i)
    alive = lambda i: [p for p in order_(i)["payments"] if not p.get("deletedAt")]
    card = lambda: next(x for x in api("/api/card-tx", token=adm)["items"] if x["tgId"] == 71)
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 950}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        await dlogin(d, "Administrator", "0000")
        await d.evaluate("localStorage.setItem('uvix:pulTab','in'); localStorage.setItem('uvix:pulInSub','an')")
        await nav(d, "Pul"); await d.wait_for_timeout(2500)
        S = lambda k: d.locator(f"[data-testid=pay-suggest][data-for='{k}']")
        c, k = S("cash:ps-i1"), S("UVIXPRINT:42:71")
        ok("naqd: izohdagi ism bo'yicha taklif", await c.count() == 1 and "Zarina Vitraj" in await c.inner_text() and "ism mos" in await c.inner_text())
        ok("karta: chatda yozgan mijoz", await k.count() == 1 and "Bobur Karta" in await k.inner_text() and "2 310 000 tashladim" in await k.inner_text())
        ok("faqat summasi teng — taklif yo'q", await S("cash:ps-i2").count() == 0)
        ok("o'zi bog'lamaydi", not alive("ps901") and not alive("ps902") and not card().get("orderId"))
        await d.screenshot(path=OUT + "paysuggest.png")
        await c.locator("[data-suggest-other]").click(); await d.wait_for_timeout(1200)
        ok("«Boshqa» — hozirgi bog'lash oynasi", await d.locator("[data-testid=bind-chat]").count() == 1)
        await d.keyboard.press("Escape"); await d.wait_for_timeout(500)
        await c.locator("[data-suggest-ok]").click(); await d.wait_for_timeout(1300)
        ps = alive("ps901")
        ok("naqd OK → buyurtmaga 1 200 000 fakt to'lov", len(ps) == 1 and ps[0]["amount"] == 1200000 and ps[0]["paymentType"] == "naqd", ps)
        ok("taklif yo'qoldi", await c.count() == 0)
        await d.get_by_text("Bekor qilish").first.click(); await d.wait_for_timeout(2500)
        ok("Bekor qilish → to'lov qaytdi, taklif yana chiqdi", not alive("ps901") and await c.count() == 1, alive("ps901"))
        await k.locator("[data-suggest-ok]").click(); await d.wait_for_timeout(1800)
        ps = alive("ps902")
        ok("karta OK → to'lov va karta yozuvi bir-biriga bog'langan", len(ps) == 1 and ps[0].get("fact", {}).get("ref") == "UVIXPRINT:42:71" and card().get("orderId") == "ps902" and card().get("paymentId") == ps[0]["id"], (ps, card()))
        await d.get_by_text("Bekor qilish").first.click(); await d.wait_for_timeout(2500)
        ok("karta: Bekor qilish", not alive("ps902") and not card().get("orderId"), (alive("ps902"), card()))
        # Hamyonlar: naqd ro'yxati va karta sahifasi
        await d.evaluate("localStorage.setItem('uvix:pulTab','bal'); localStorage.setItem('uvix:pulWallet','')"); await d.reload(); await d.wait_for_timeout(1500)
        await nav(d, "Pul"); await d.wait_for_timeout(2500)
        n0 = await S("cash:ps-i1").count()
        await d.screenshot(path=OUT + "paysuggest_wallet.png")
        ok("Hamyon (naqd) ro'yxatida ham bor", n0 == 1, n0)
        await d.locator("[data-att=unbound]").click(); await d.wait_for_timeout(500)
        ok("«Bog'lanmagan kirim» ro'yxatida ham bor", await d.locator("[data-testid=w-att-list] [data-testid=pay-suggest]").count() == 1)
        await d.locator("[data-w='card:8313']").click(); await d.wait_for_timeout(2000)
        ok("Karta sahifasida ham bor", await k.count() == 1, await k.count())
        await d.screenshot(path=OUT + "paysuggest_card.png")
        await k.locator("[data-suggest-ok]").click(); await d.wait_for_timeout(1800)
        ok("Karta sahifasida OK → taklif yo'qoladi", card().get("orderId") == "ps902" and await k.count() == 0, card())
        await d.get_by_text("Bekor qilish").first.click(); await d.wait_for_timeout(2500)
        ok("Karta sahifasida Bekor qilish → qaytadi", not card().get("orderId") and not alive("ps902") and await k.count() == 1)
        m = await (await b.new_context(viewport={"width": 390, "height": 844}, timezone_id="Asia/Tashkent", is_mobile=True, has_touch=True)).new_page(); m.on("pageerror", lambda e: errs.append("M:" + str(e)))
        await mob_login(m, "Administrator", "0000")
        await m.evaluate("localStorage.setItem('uvix:pulTab','in'); localStorage.setItem('uvix:pulInSub','an')")
        await tile(m, "kassa"); await m.wait_for_timeout(2500)
        q = m.locator("[data-testid=pay-suggest]")
        ok("telefon: taklif bor, yon tomonga chiqib ketmaydi", await q.count() == 2 and await m.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), await q.count())
        if await q.count(): await q.first.scroll_into_view_if_needed()
        await m.screenshot(path=OUT + "paysuggest_mob.png")
        await b.close()
    r = api("/api/kassa/suggest", token=adm)
    ok("server javobi: 2 ta kirim", len(r["suggestions"]) == 2, r)
    ok("JS xatosi yo'q", not errs, errs)

    finish()

asyncio.run(main())
