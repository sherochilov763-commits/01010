# 178/180: Pul → Kirimlar → kun bo'yicha bog'lash oynasi: shu kunning pullari, shu kuni yozishgan chatlar (summa yozgani tepada),
# suhbat + pul belgisi, buyurtmani tanlab «✓ Bog'lash», «＋ Yangi buyurtma (shu puldan)», chiqim → kategoriya.
import asyncio, datetime, json
from common import *  # noqa: F401,F403

now = datetime.datetime.now(datetime.timezone.utc)
iso = lambda **kw: (now - datetime.timedelta(**kw)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
def it(i, d, amount, merchant, mins, card="8313"):
    return {"id": f"UVIXPRINT:42:{i}", "line": "UVIXPRINT", "tgId": i, "kind": "Platezh" if d == "out" else "Popolnenie", "dir": d, "amount": amount, "currency": "UZS", "card": card,
            "merchant": merchant, "at": iso(minutes=mins), "balance": 1000000, "msgAt": iso(minutes=mins), "sig": f"b{i}", "receivedAt": iso(minutes=mins)}

async def main():
    adm = admin_token()
    dbset("uvix:cardTx", {"items": [it(1, "in", 1500000, "UZCARD P2P, UZ", 60), it(2, "in", 350000, "CLICK P2P, UZ", 30), it(3, "out", 780000, "STROYBAZA, UZ", 45)],
                          "meta": {"UVIXPRINT": {"chatId": "42", "name": "CardXabar", "found": True}}})
    dbset("uvix:telegramMessages", {
        "777002": [{"id": "j1", "tgId": 1, "text": "Avansni hozir tashlayman", "out": False, "date": iso(minutes=70)},
                   {"id": "j2", "tgId": 2, "text": "1 500 000 tashladim", "out": False, "date": iso(minutes=58)}],
        "777001": [{"id": "m1", "tgId": 3, "text": "Salom, narxi qancha?", "out": False, "date": iso(minutes=55)}],
        "777003": [{"id": "n1", "tgId": 4, "text": "350 ming o'tkazdim", "out": False, "date": iso(minutes=28)}],
    })
    dbset("uvix:telegramContacts", {"777001": {"name": "Malika Interior", "username": "malika_int"}, "777002": {"name": "Jahongir Tursunov", "username": "jahongir"}, "777003": {"name": "Yangi Mijoz", "username": "yangi_m"}})
    leads = json.loads(api("/api/kv/uvix:leads", token=adm)["value"])
    leads.append({"id": "lb2", "customer": "Jahongir Tursunov", "telegramChatId": "777002", "orderId": "o4", "stage": "won", "createdAt": iso(days=10), "createdBy": "Aziza Karimova"})
    dbset("uvix:leads", leads)
    card = lambda i: next(x for x in api("/api/card-tx", token=adm)["items"] if x["tgId"] == i)
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 950}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append("D:" + str(e)))
        await dlogin(d, "Administrator", "0000")
        await d.evaluate("localStorage.setItem('uvix:pulTab','in'); localStorage.setItem('uvix:pulInSub','an')")
        await nav(d, "Pul"); await d.wait_for_timeout(1500)
        ok("Kirimlar: «Chat orqali bog'lash · 2»", "2" in await d.locator("[data-testid=an-bind-chat]").inner_text())
        await d.locator("[data-testid=an-bind-chat]").click(); await d.wait_for_timeout(2000)
        m = d.locator("[data-testid=bind-chat]")
        ok("oyna: shu kunning 2 ta puli, birinchisi tanlangan (1 500 000)", await m.locator("[data-pay]").count() == 2)
        ok("shu kuni yozishgan chatlar: 3 ta; summa yozgani (Jahongir) tepada va tanlangan", await m.locator("[data-testid=bind-chats] [data-chat]").count() == 3 and await m.locator("[data-testid=bind-chats] [data-chat]").first.get_attribute("data-chat") == "777002" and "Jahongir" in await m.locator("[data-testid=bind-chat-name]").inner_text())
        ok("suhbatda pul belgisi va summa yozilgan xabar ramkada", await m.locator("[data-paymark=on]").count() == 1 and await m.locator("[data-msg-hit]").count() == 1)
        ok("buyurtma oldindan tanlangan (UV-261012-001, qarz 1 750 000)", await m.locator("[data-pick-order=o4][aria-pressed=true]").count() == 1 and "250 000" in await m.locator("[data-testid=bind-summary]").inner_text(), await m.locator("[data-testid=bind-summary]").inner_text())
        await d.screenshot(path=OUT + "bind_day.png")
        await m.locator("[data-testid=bind-go]").click(); await d.wait_for_timeout(1500)
        o4 = order(adm, "UV-261012-001")
        k = card(1)
        ok("bog'landi: o4 ga 1 500 000 karta to'lovi (✓ Fakt), karta yozuvi bog'langan", any(pp["amount"] == 1500000 and pp.get("fact", {}).get("by") == "card" for pp in o4["payments"]) and k.get("orderId") == "o4", (k, o4["payments"]))
        ok("pul chiziladi, keyingisi (350 000) tanlanadi, «Bekor qilish» bor", await m.locator("[data-pay][data-done='1']").count() == 1 and await m.locator("[data-testid=bind-undo]").count() == 1)
        # Yangi mijoz — yangi buyurtma shu puldan
        await m.locator("[data-testid=bind-chats] [data-chat='777003']").click(); await d.wait_for_timeout(900)
        await m.locator("[data-pick-order=new]").click(); await d.wait_for_timeout(200)
        await m.locator("[data-testid=bind-new-title]").fill("Shisha fartuk 3 m")
        await m.locator("[data-testid=bind-new-price]").fill("2000000")
        await d.screenshot(path=OUT + "bind_new.png")
        await m.locator("[data-testid=bind-go]").click(); await d.wait_for_timeout(2000)
        allo = orders(adm)
        no = [o for o in allo if o.get("customer") == "Yangi Mijoz"]
        ok("yangi buyurtma ochildi: 2 000 000, to'lov 350 000 ✓ Fakt (karta)", len(no) == 1 and no[0]["agreementUzs"] == 2000000 and no[0]["payments"][0]["amount"] == 350000 and no[0]["payments"][0].get("fact", {}).get("by") == "card", no)
        lead = [l for l in json.loads(api("/api/kv/uvix:leads", token=adm)["value"]) if l.get("customer") == "Yangi Mijoz"]
        ok("lid shu chatga bog'landi", lead and lead[0].get("telegramChatId") == "777003", lead)
        ok("karta yozuvi yangi buyurtmaga bog'landi", card(2).get("orderId") == (no[0]["id"] if no else None))
        await d.keyboard.press("Escape"); await d.wait_for_timeout(500)
        # Chiqim — Rasxodlar
        await d.locator("[role=tab][data-tab=rx]").click(); await d.wait_for_timeout(800)
        await d.locator("[data-testid=an-bind-chat]").click(); await d.wait_for_timeout(1500)
        m = d.locator("[data-testid=bind-chat]")
        await m.locator("[data-out-order=common]").click()
        cat = m.locator("[data-bind-cat]").first
        cname = await cat.get_attribute("data-bind-cat")
        await cat.click(); await m.locator("[data-testid=bind-go]").click(); await d.wait_for_timeout(1500)
        tx = [x for x in json.loads(api("/api/kv/uvix:transactions", token=adm)["value"]) if x.get("source") == "pul-chat"]
        ok("chiqim → rasxod (karta, Umumiy, kategoriya) va karta yozuvi bog'landi", len(tx) == 1 and tx[0]["amount"] == 780000 and tx[0]["paymentType"] == "karta" and tx[0]["category"] == cname and card(3).get("txId") == tx[0]["id"], tx)
        await b.close()
    ok("JS xatolar yo'q", not errs, errs)
    finish()

asyncio.run(main())
