# 178/180: Pul → Kirimlar → kun bo'yicha bog'lash oynasi: shu kunning pullari, shu kuni yozishgan chatlar (summa yozgani tepada),
# suhbat + pul belgisi, buyurtmani tanlab «✓ Bog'lash», «＋ Yangi buyurtma (shu puldan)», chiqim → kategoriya.
import asyncio, datetime, hashlib, hmac, io, json, os, time
from common import *  # noqa: F401,F403

now = datetime.datetime.now(datetime.timezone.utc)
iso = lambda **kw: (now - datetime.timedelta(**kw)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
def it(i, d, amount, merchant, mins, card="8313"):
    return {"id": f"UVIXPRINT:42:{i}", "line": "UVIXPRINT", "tgId": i, "kind": "Platezh" if d == "out" else "Popolnenie", "dir": d, "amount": amount, "currency": "UZS", "card": card,
            "merchant": merchant, "at": iso(minutes=mins), "balance": 1000000, "msgAt": iso(minutes=mins), "sig": f"b{i}", "receivedAt": iso(minutes=mins)}

# 181: Telegram profil rasmi — serverning avatars/ papkasiga tayyor fayl qo'yamiz (testda Telegram ulanmagan)
def seed_avatar(chat_id):
    from PIL import Image
    f = "av" + hmac.new(b"e2e-test-secret", chat_id.encode(), hashlib.sha1).hexdigest()[:24] + ".jpg"
    d = os.path.join(os.path.dirname(DB), "avatars"); os.makedirs(d, exist_ok=True)
    buf = io.BytesIO(); Image.new("RGB", (64, 64), (200, 120, 60)).save(buf, "JPEG"); open(os.path.join(d, f), "wb").write(buf.getvalue())
    return f

async def main():
    adm = admin_token()
    avf = seed_avatar("777002")
    dbset("uvix:avatars", {"777002": {"f": avf, "at": int(time.time() * 1000)}, "777001": {"f": None, "at": int(time.time() * 1000)}, "777003": {"f": None, "at": int(time.time() * 1000)}})
    dbset("uvix:cardTx", {"items": [it(1, "in", 1500000, "UZCARD P2P, UZ", 60), it(2, "in", 350000, "CLICK P2P, UZ", 30), it(3, "out", 780000, "STROYBAZA, UZ", 45), it(5, "out", 500000, "P2P, UZ", 40)],
                          "meta": {"UVIXPRINT": {"chatId": "42", "name": "CardXabar", "found": True}}})
    dbset("uvix:telegramMessages", {
        "777002": [{"id": "j1", "tgId": 1, "text": "Avansni hozir tashlayman", "out": False, "date": iso(minutes=70)},
                   {"id": "jp", "tgId": 8, "text": "", "out": False, "date": iso(minutes=66), "mediaType": "photo", "mediaUrl": f"/api/avatars/{avf}"},
                   {"id": "jl", "tgId": 9, "text": "", "out": False, "date": iso(minutes=64), "mediaType": "photo", "mediaUrl": None, "lazy": True},
                   {"id": "j2", "tgId": 2, "text": "1 500 000 tashladim", "out": False, "date": iso(minutes=58)}],
        "777001": [{"id": "m1", "tgId": 3, "text": "Salom, narxi qancha?", "out": False, "date": iso(minutes=55)}],
        "777003": [{"id": "n1", "tgId": 4, "text": "350 ming o'tkazdim", "out": False, "date": iso(minutes=28)}],
        # 182: ta'minotchi — faktura rasmi va bizning «o'tkazdim» xabarimiz; usta — avans
        "777004": [{"id": "s1", "tgId": 11, "text": "", "out": False, "date": iso(minutes=60), "mediaType": "photo", "mediaUrl": "/api/photos/faktura412.jpg"},
                   {"id": "s2", "tgId": 12, "text": "780 000 o'tkazdim", "out": True, "date": iso(minutes=44)}],
        "777005": [{"id": "u1", "tgId": 13, "text": "avans 500 ming tashladim", "out": True, "date": iso(minutes=39)}],
    })
    dbset("uvix:telegramContacts", {"777001": {"name": "Malika Interior", "username": "malika_int"}, "777002": {"name": "Jahongir Tursunov", "username": "jahongir"}, "777004": {"name": "Shisha Sergeli"}, "777005": {"name": "Jasur (usta)"}, "777003": {"name": "Yangi Mijoz", "username": "yangi_m"}})
    dbset("uvix:staffTg", {"jasur": {"chatId": "777005", "name": "Jasur"}})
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
        ok("Kirimlar: «2 ta kirim bog'lanmagan» qatori", "2 ta" in await d.locator("[data-testid=an-open]").inner_text(), await d.locator("[data-testid=an-open]").inner_text())
        await d.locator("[data-testid=an-bind-chat]").click(); await d.wait_for_timeout(2000)
        m = d.locator("[data-testid=bind-chat]")
        ok("oyna: shu kunning 2 ta puli, birinchisi tanlangan (1 500 000)", await m.locator("[data-pay]").count() == 2)
        ok("shu kuni yozishgan chatlar: 5 ta; summa yozgani (Jahongir) tepada va tanlangan", await m.locator("[data-testid=bind-chats] [data-chat]").count() == 5 and await m.locator("[data-testid=bind-chats] [data-chat]").first.get_attribute("data-chat") == "777002" and "Jahongir" in await m.locator("[data-testid=bind-chat-name]").inner_text())
        ok("suhbatda pul belgisi va summa yozilgan xabar ramkada", await m.locator("[data-paymark=on]").count() == 1 and await m.locator("[data-msg-hit]").count() == 1)
        ok("buyurtma oldindan tanlangan (UV-261012-001, qarz 1 750 000)", await m.locator("[data-bind-order=o4][data-on='1']").count() == 1 and "1 750 000" in (await m.locator("[data-bind-order=o4]").inner_text()).replace("\u00a0", " "), await m.locator("[data-testid=bind-actions]").inner_text())
        await d.screenshot(path=OUT + "bind_day.png")
        # 181: avatar va rasmlar
        ok("avatar: Jahongir — Telegram rasmi, Malika — bosh harf", await m.locator("[data-chat='777002'] [data-avatar=photo]").count() == 1 and await m.locator("[data-chat='777001'] [data-avatar=letter]").count() == 1 and await m.locator("[data-testid=bind-head-avatar][data-avatar=photo]").count() == 1)
        ok("yuklanmagan rasm o'zi so'raladi (Telegram yo'q — «📷 Rasm» qoladi, aylanib turmaydi)", "Rasm" in await m.locator("[data-testid=bind-photo-wait]").inner_text() and "yuklanmoqda" not in await m.locator("[data-testid=bind-photo-wait]").inner_text())
        await m.locator("[data-testid=bind-photo]").click(); await d.wait_for_timeout(400)
        ok("rasm bosilsa kattalashadi", await d.locator("[data-testid=bind-lightbox] img").count() == 1)
        await d.screenshot(path=OUT + "bind_lightbox.png")
        await d.keyboard.press("Escape"); await d.wait_for_timeout(300)
        ok("Esc — faqat rasm yopiladi, oyna qoladi", await d.locator("[data-testid=bind-lightbox]").count() == 0 and await m.count() == 1)
        await m.locator("[data-testid=bind-go]").click(); await d.wait_for_timeout(1500)
        o4 = order(adm, "UV-261012-001")
        k = card(1)
        ok("bog'landi: o4 ga 1 500 000 karta to'lovi (✓ Fakt), karta yozuvi bog'langan", any(pp["amount"] == 1500000 and pp.get("fact", {}).get("by") == "card" for pp in o4["payments"]) and k.get("orderId") == "o4", (k, o4["payments"]))
        ok("pul chiziladi, keyingisi (350 000) tanlanadi, «Bekor qilish» bor", await m.locator("[data-pay][data-done='1']").count() == 1 and await m.locator("[data-testid=bind-undo]").count() == 1)
        # Yangi mijoz — yangi buyurtma shu puldan
        await m.locator("[data-testid=bind-chats] [data-chat='777003']").click(); await d.wait_for_timeout(900)
        ok("yangi mijoz: buyurtma oynachasi o'zi ochiq", await m.locator("[data-testid=bind-new]").count() == 1)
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
        await m.locator("[data-testid=bind-undo] button").click(); await d.wait_for_timeout(1800)
        left = [o for o in orders(adm) if o.get("customer") == "Yangi Mijoz" and not o.get("deletedAt")]
        ok("bekor qilinsa: karta yana ochiq, ochilgan buyurtma chiqindida (dublikat qolmaydi)", not left and not card(2).get("orderId"), (left, card(2)))
        await d.keyboard.press("Escape"); await d.wait_for_timeout(500)
        # Chiqim — Rasxodlar
        await d.locator("[role=tab][data-tab=rx]").click(); await d.wait_for_timeout(800)
        await d.locator("[data-testid=an-bind-chat]").click(); await d.wait_for_timeout(1500)
        m = d.locator("[data-testid=bind-chat]")
        # 182: summa yozilgan ta'minotchi chati o'zi tanlanadi, faktura — dalil
        ok("chiqim: ta'minotchi (o'z «o'tkazdim» xabarimiz) tanlandi, belgisi bor", "777004" in (await m.locator("[data-testid=bind-chats] [data-chat][data-amount-hit]").first.get_attribute("data-chat") or "") and await m.locator("[data-testid=bind-chat-name]").count() == 1 and await m.locator("[data-chat='777004'] [data-role=supplier]").count() == 1)
        ok("faktura rasmi dalil sifatida biriktiriladi; «Chatsiz» yo'li ham bor", await m.locator("[data-testid=bind-proof]").count() == 1 and await m.locator("[data-testid=bind-nochat]").count() == 1)
        ok("usta chati — «Usta» belgisi", await m.locator("[data-chat='777005'] [data-role=employee]").count() == 1)
        await d.screenshot(path=OUT + "bind_out.png")
        for _ in range(4):
            c = m.locator("[data-bind-order][data-on='1'] input[type=checkbox]")
            if not await c.count(): break
            await c.first.uncheck()
        cat = m.locator("[data-bind-cat]").first
        cname = await cat.get_attribute("data-bind-cat")
        await cat.click(); await m.locator("[data-testid=bind-go]").click(); await d.wait_for_timeout(1500)
        tx = [x for x in json.loads(api("/api/kv/uvix:transactions", token=adm)["value"]) if x.get("source") == "pul-chat"]
        ok("chiqim → rasxod (karta, Umumiy, kategoriya) va karta yozuvi bog'landi", len(tx) == 1 and tx[0]["amount"] == 780000 and tx[0]["paymentType"] == "karta" and tx[0]["category"] == cname and card(3).get("txId") == tx[0]["id"], tx)
        ok("rasxodda: kimga (ta'minotchi chati) va dalil (faktura)", tx and tx[0].get("telegramChatId") == "777004" and tx[0].get("counterRole") == "supplier" and tx[0].get("proofUrl") == "/api/photos/faktura412.jpg" and card(3).get("proofUrl") == "/api/photos/faktura412.jpg", tx)
        # keyingi chiqim — usta avansi: «Usta» va «Xodimlar» oldindan tanlanadi
        await d.wait_for_timeout(600)
        ok("usta: chat tanlandi, «Usta · Jasur» va ★ Xodimlar", await m.locator("[data-testid=bind-chat-name]").inner_text() != "" and await m.locator("[data-role=employee]").count() >= 1 and "★" in await m.locator("[data-bind-cat='Xodimlar']").inner_text())
        for _ in range(4):
            c = m.locator("[data-bind-order][data-on='1'] input[type=checkbox]")
            if not await c.count(): break
            await c.first.uncheck()
        await m.locator("[data-testid=bind-go]").click(); await d.wait_for_timeout(1500)
        tx = [x for x in json.loads(api("/api/kv/uvix:transactions", token=adm)["value"]) if x.get("source") == "pul-chat" and x["amount"] == 500000]
        ok("usta avansi → Xodimlar / Avans, xodimga bog'langan", tx and tx[0]["category"] == "Xodimlar" and tx[0].get("subcategory") == "Avans" and tx[0].get("employeeId") == "jasur", tx)
        await m.locator("[data-testid=bind-chat-name]").count()
        await d.keyboard.press("Escape"); await d.wait_for_timeout(500)
        await d.locator("[role=tab][data-tab=rx]").click(); await d.wait_for_timeout(600)
        ok("Rasxodlar ro'yxatida 🧾 dalil belgisi", await d.locator("[data-testid=an-proof]").count() >= 1)
        await d.keyboard.press("Escape"); await d.wait_for_timeout(500)
        # 181: Chatlar bo'limi — ro'yxat, sarlavha va xabar yonida avatar
        await nav(d, "Chatlar"); await d.wait_for_timeout(1500)
        ok("Chatlar ro'yxati: Jahongir — rasm, Malika — bosh harf", await d.locator("[data-chat='777002'] [data-testid=chat-avatar][data-avatar=photo]").count() == 1 and await d.locator("[data-chat='777001'] [data-testid=chat-avatar][data-avatar=letter]").count() == 1)
        await d.locator("[data-chat='777002']").first.click(); await d.wait_for_timeout(1500)
        ok("suhbat: sarlavhada rasm, mijozning ketma-ket xabarlaridan oxirgisi yonida avatar", await d.locator("[data-testid=chat-head-avatar][data-avatar=photo]").count() == 1 and await d.locator("[data-testid=msg-avatar]").count() >= 1)
        await d.screenshot(path=OUT + "chat_avatars.png")
        await b.close()
    ok("JS xatolar yo'q", not errs, errs)
    finish()

asyncio.run(main())
