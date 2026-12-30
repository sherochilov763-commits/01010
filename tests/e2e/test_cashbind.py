# 191: Pul → Kirimlar: naqd «Boshqa kirim» qatorida «Bog'lash» → kartadagi chat oynasi → buyurtmaning naqd to'loviga aylanadi
import asyncio, datetime, json
from common import *  # noqa: F401,F403

TODAY = datetime.date.today().isoformat()

def kv(key, tok): return json.loads(api("/api/kv/" + key, token=tok).get("value") or "null")

async def main_noflush():
    adm = admin_token()
    orders = kv("uvix:orders", adm)
    o = {"id": "e2e-cb1", "orderNumber": "UV-261214-901", "customer": "Dilnoza Naqd", "subcategory": "UVIXPRINT", "date": TODAY, "agreementUzs": 550000, "payments": [], "createdAt": TODAY + "T05:00:00Z"}
    o2 = {"id": "e2e-cb2", "orderNumber": "UV-261214-902", "customer": "Onyx Mijoz", "subcategory": "UVONYX", "date": TODAY, "agreementUzs": 550000, "payments": [], "createdAt": TODAY + "T05:00:00Z"}
    o3 = {**o, "id": "e2e-cb3", "orderNumber": "UV-261102-904", "customer": "Malika Taqsim", "agreementUzs": 1200000}
    o4 = {**o, "id": "e2e-cb4", "orderNumber": "UV-261120-905", "customer": "Nodira Taqsim", "agreementUzs": 2000000}
    dbset("uvix:orders", [o, o2, o3, o4] + orders)
    inc = {"id": "e2e-inc1", "kind": "income", "date": TODAY, "to": {"line": "UVIXPRINT", "type": "naqd"}, "amount": 550000, "note": "Boshqa kirim", "via": "bot", "createdBy": "Sherzod", "createdAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")}
    inc2 = {**inc, "id": "e2e-inc2", "amount": 420000, "note": "Boshqa kirim"}
    inc3 = {**inc, "id": "e2e-inc3", "amount": 3000000, "note": "Eski naqd (prixod qilinmagan)"}
    dbset("uvix:transfers", [inc, inc2, inc3] + (kv("uvix:transfers", adm) or []))
    # 192: yangi mijoz — Telegram'da yozishgan, CRM'da buyurtmasi yo'q
    nowiso = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    msgs = kv("uvix:telegramMessages", adm) or {}
    msgs["779900"] = [{"id": "rz1", "tgId": 1, "text": "420 000 naqd olib keldim", "out": False, "date": nowiso}]
    dbset("uvix:telegramMessages", msgs)
    ct = kv("uvix:telegramContacts", adm) or {}
    ct["779900"] = {"name": "Ramiz Brauf", "username": "ramizbrrauf"}
    dbset("uvix:telegramContacts", ct)
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 950}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        await dlogin(d, "Administrator", "0000")
        await d.evaluate("localStorage.setItem('uvix:pulTab','in'); localStorage.setItem('uvix:pulInSub','an')")
        await nav(d, "Pul"); await d.wait_for_timeout(1500)
        row = d.locator("[data-an-row='i:e2e-inc1']")
        ok("Kirimlar: naqd «Boshqa kirim» qatori bor", await row.count() == 1)
        ok("qatorda «Bog'lash» tugmasi", await row.locator("[data-testid=an-row-bind]").count() == 1)
        ok("buyurtma to'lovi qatorida tugma yo'q", await d.locator("[data-kind=pay] [data-testid=an-row-bind]").count() == 0)
        await row.scroll_into_view_if_needed(); await d.screenshot(path=OUT + "cashbind_row.png")
        await row.locator("[data-testid=an-row-bind]").click(); await d.wait_for_timeout(300)
        ok("«Bog'lash» → tanlov: bitta buyurtmaga / taqsimlash", await d.locator("[data-testid=an-bind-menu] [data-bind-opt]").count() == 2)
        await d.locator("[data-testid=an-bind-menu] [data-bind-opt=one]").click(); await d.wait_for_timeout(1500)
        m = d.locator("[data-testid=bind-chat]")
        ok("oyna ochildi, naqd pul tanlangan", await m.count() == 1 and await m.locator("[data-pay='cash:e2e-inc1']").count() == 1)
        ok("ro'yxatda 💵 belgisi", "💵" in await m.locator("[data-pay='cash:e2e-inc1']").inner_text())
        ok("chatsiz — summasi mos qarzdor buyurtma oldindan tanlangan", await m.locator("[data-pick-order='e2e-cb1'][aria-pressed=true]").count() == 1)
        ok("boshqa kassa (ONYX) buyurtmasi ko'rsatilmaydi", await m.locator("[data-pick-order='e2e-cb2']").count() == 0)
        ok("naqdda «Yangi buyurtma» va «Shaxsiy» yo'q", await m.locator("[data-pick-order=new]").count() == 0 and await m.locator("[data-testid=bind-personal]").count() == 0)
        await d.screenshot(path=OUT + "cashbind_modal.png")
        await m.locator("[data-testid=bind-go]").click(); await d.wait_for_timeout(1500)
        ok("bog'landi — «Bekor qilish» paneli", "UV-261214-901" in await m.locator("[data-testid=bind-undo]").inner_text())
        oo = next(x for x in kv("uvix:orders", adm) if x["id"] == "e2e-cb1")
        pay = (oo.get("payments") or [None])[0]
        ok("buyurtmaga naqd to'lov (fakt) yozildi", pay and pay["amount"] == 550000 and pay["paymentType"] == "naqd" and pay.get("fact", {}).get("by") == "cash", pay)
        tr = next(x for x in kv("uvix:transfers", adm) if x["id"] == "e2e-inc1")
        ok("«Boshqa kirim» o'chirildi va bog'lanish yozildi", tr.get("deletedAt") and tr.get("linked", {}).get("orderId") == "e2e-cb1", tr)
        await d.screenshot(path=OUT + "cashbind_done.png")
        await m.locator("[data-testid=bind-undo] button").click(); await d.wait_for_timeout(1200)
        oo = next(x for x in kv("uvix:orders", adm) if x["id"] == "e2e-cb1")
        tr = next(x for x in kv("uvix:transfers", adm) if x["id"] == "e2e-inc1")
        ok("«Bekor qilish» → to'lov o'chdi, kirim qaytdi", all(x.get("deletedAt") for x in oo.get("payments") or []) and not tr.get("deletedAt"), (oo.get("payments"), tr))
        # qayta bog'lab, oynani yopamiz — ro'yxatda buyurtma to'lovi
        await m.locator("[data-pay='cash:e2e-inc1']").click(); await d.wait_for_timeout(800)
        # «Boshqa…» — buyurtma raqami bilan qidirib bog'lash (chat tanlangan bo'lsa ham)
        await m.locator("[data-pick-order=other]").click(); await m.locator("[data-testid=bind-other-q]").fill("261214-901"); await d.wait_for_timeout(400)
        await m.locator("[data-other-order='e2e-cb1']").click(); await m.locator("[data-testid=bind-go]").click(); await d.wait_for_timeout(1500)
        ok("«Boshqa…» qidiruvi orqali bog'landi", (next(x for x in kv("uvix:transfers", adm) if x["id"] == "e2e-inc1").get("linked") or {}).get("orderId") == "e2e-cb1")
        await d.keyboard.press("Escape"); await d.wait_for_timeout(800)
        payrows = " ".join(await d.locator("[data-kind=pay]").all_inner_texts())
        ok("ro'yxatda: «UV-261214-901 · Dilnoza Naqd» buyurtma to'lovi, «Boshqa kirim» yo'q", await d.locator("[data-an-row='i:e2e-inc1']").count() == 0 and "UV-261214-901" in payrows)
        await d.screenshot(path=OUT + "cashbind_after.png")
        # 192: chatda CRM buyurtmasi yo'q → «＋ Yangi buyurtma (shu puldan)»
        await d.locator("[data-an-row='i:e2e-inc2'] [data-testid=an-row-bind]").click(); await d.wait_for_timeout(300)
        await d.locator("[data-testid=an-bind-menu] [data-bind-opt=one]").click(); await d.wait_for_timeout(2000)
        m = d.locator("[data-testid=bind-chat]")
        ok("yangi mijoz chati (summa yozgan) tanlandi", "Ramiz" in await m.inner_text())
        ok("chatda buyurtma yo'q → «Yangi buyurtma» tanlangan", await m.locator("[data-pick-order=new][aria-pressed=true]").count() == 1)
        ok("yangi buyurtma — faqat shu kassa (UVIX)", await m.locator("[data-testid=bind-new] [data-line=UVONYX]").count() == 0)
        await m.locator("[data-testid=bind-new-title]").fill("Banner 2×1")
        await m.locator("[data-testid=bind-new-price]").fill("600000")
        await d.screenshot(path=OUT + "cashbind_new.png")
        await m.locator("[data-testid=bind-go]").click(); await d.wait_for_timeout(2000)
        no = next((x for x in kv("uvix:orders", adm) if x.get("customer") == "Ramiz Brauf"), None)
        pay = (no or {}).get("payments") or []
        ok("yangi buyurtma: Ramiz Brauf, 600 000, naqd to'lov 420 000 (fakt)", no and no.get("agreementUzs") == 600000 and len(pay) == 1 and pay[0]["amount"] == 420000 and pay[0]["paymentType"] == "naqd" and pay[0].get("fact", {}).get("by") == "cash", no)
        tr2 = next(x for x in kv("uvix:transfers", adm) if x["id"] == "e2e-inc2")
        ok("ikkinchi «Boshqa kirim» ham bog'landi", tr2.get("deletedAt") and tr2.get("linked", {}).get("split", [{}])[0].get("orderId") == (no or {}).get("id"))
        await d.locator("[data-testid=bind-chat] [data-testid=bind-undo] button").click(); await d.wait_for_timeout(1800)
        gone = next((x for x in kv("uvix:orders", adm) if x["id"] == (no or {}).get("id")), {})
        back = next(x for x in kv("uvix:transfers", adm) if x["id"] == "e2e-inc2")
        ok("bekor qilinsa: pul qaytadi, ochilgan buyurtma chiqindida (dublikat qolmaydi)", bool(gone.get("deletedAt")) and not back.get("deletedAt") and not back.get("linked"), (gone, back))
        await b.close()
    ok("sahifa xatolarsiz", not errs, errs)

async def split_part():
    adm = admin_token()
    # 194: chat asosida taqsimlash — Nodira (lid + buyurtma) va Behruz (CRM'da yo'q) chatlari
    nowiso = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    yiso = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=1)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    msgs = kv("uvix:telegramMessages", adm) or {}
    msgs["779901"] = [{"id": "nd0", "tgId": 1, "text": "Banner tayyor bo'ldimi?", "out": False, "date": yiso}, {"id": "nd1", "tgId": 2, "text": "Qolgan 900 ming naqd olib keldim", "out": False, "date": nowiso}]
    msgs["779902"] = [{"id": "bh1", "tgId": 1, "text": "Banner 3x2 uchun 900 ming berdim", "out": False, "date": nowiso}]
    dbset("uvix:telegramMessages", msgs)
    ct = kv("uvix:telegramContacts", adm) or {}
    ct["779901"] = {"name": "Nodira Taqsim", "username": "nodira_t"}; ct["779902"] = {"name": "Behruz Chat", "username": "behruz_c"}
    dbset("uvix:telegramContacts", ct)
    leads = kv("uvix:leads", adm) or []
    leads.append({"id": "lead-nd", "customer": "Nodira Taqsim", "telegramChatId": "779901", "orderId": "e2e-cb4", "stage": "won", "createdAt": nowiso, "createdBy": "Administrator"})
    dbset("uvix:leads", leads)
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 950}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        await d.route("**/api/telegram-user/folders", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"connected": True, "folders": [{"id": 0, "kind": "all", "title": "Barchasi", "chatIds": ["779901", "779902"]}, {"id": 5, "kind": "filter", "title": "Dekabr", "emoticon": "", "chatIds": ["779902", "779901"]}]})))
        await dlogin(d, "Administrator", "0000")
        await d.evaluate("localStorage.setItem('uvix:pulTab','in'); localStorage.setItem('uvix:pulInSub','an')")
        await nav(d, "Pul"); await d.wait_for_timeout(1500)
        await d.locator("[data-an-row='i:e2e-inc3'] [data-testid=an-row-bind]").click(); await d.wait_for_timeout(300)
        await d.locator("[data-testid=an-bind-menu] [data-bind-opt=split]").click(); await d.wait_for_timeout(500)
        ok("sodda taqsimlash oynasi, faqat shu kassa buyurtmalari", "3 000 000" in await d.locator("[data-testid=split-modal]").inner_text())
        await d.locator("[data-testid=split-chat]").click(); await d.wait_for_timeout(1800)  # «Suhbatni ko'rish» — chatli oyna
        m = d.locator("[data-testid=bind-chat]")
        # 195: Telegram papkasi («Dekabr» mijozlari) — chatlar ro'yxatida chip
        ok("📁 papkalar ustuni (Telegram'dagidek): Barchasi, Dekabr", await m.locator("[data-testid=bind-folders] [data-folder]").count() == 2 and "Dekabr" in await m.locator("[data-testid=bind-folders] [data-folder='5']").inner_text())
        await m.locator("[data-testid=bind-folders] [data-folder='5']").click(); await d.wait_for_timeout(400)
        ids = [await x.get_attribute("data-chat") for x in await m.locator("[data-testid=bind-chats] [data-chat]").all()]
        ok("papka tanlansa — faqat uning chatlari (Behruz, Nodira)", ids == ["779902", "779901"], ids)
        await d.screenshot(path=OUT + "bind_folder.png")
        # 197: davr filtri — kecha yozishganlar (faqat Nodira)
        yday = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()
        await m.locator("[data-testid=bind-period-btn]").click()
        await m.locator("[data-testid=bind-period-from]").fill(yday); await m.locator("[data-testid=bind-period-to]").fill(yday)
        await m.locator("[data-testid=bind-period-apply]").click(); await d.wait_for_timeout(800)
        ids = [await x.get_attribute("data-chat") for x in await m.locator("[data-testid=bind-chats] [data-chat]").all()]
        ok("📅 davr (kecha) + «Dekabr» papkasi — faqat kecha yozishgan Nodira", ids == ["779901"], ids)
        await d.screenshot(path=OUT + "bind_period.png")
        await m.locator("[data-testid=bind-period-clear]").click(); await d.wait_for_timeout(500)
        ok("davr olib tashlandi — papkaning ikkala chati qaytdi", await m.locator("[data-testid=bind-chats] [data-chat]").count() == 2)
        ok("taqsimlash — chat oynasining ichida (➗ rejim yoqilgan)", await m.locator("[data-testid=bind-mode] [data-mode=split][aria-pressed=true]").count() == 1 and await m.locator("[data-testid=split-panel]").count() == 1)
        ok("eski naqd tanlangan (3 000 000)", "3 000 000" in await m.locator("[data-testid=split-panel]").inner_text())
        # 1) chatsiz — qarzdor buyurtma
        if await m.locator("[data-testid=bind-chat-name]").count():
            await m.locator("[data-testid=bind-chats] [data-chat]").first.click()  # tanlangan chatni bekor qilish yo'q — chatsiz holatga o'tish uchun boshqa yo'l: «Boshqa…»
        await m.locator("[data-pick-order=other]").click(); await m.locator("[data-testid=bind-other-q]").fill("261102-904"); await d.wait_for_timeout(300)
        await m.locator("[data-other-order='e2e-cb3']").click()
        await m.locator("[data-testid=split-amt]").fill("1200000")
        await m.locator("[data-testid=split-add-part]").click(); await d.wait_for_timeout(200)
        ok("1-ulush: Malika 1 200 000 («Boshqa…» qidiruvi)", await m.locator("[data-split-part='e2e-cb3']").count() == 1 and "1 800 000" in await m.locator("[data-testid=split-left]").inner_text())
        # 2) Nodira chati — suhbat asos, uning buyurtmasi
        await m.locator("[data-testid=bind-chats] [data-chat='779901']").click(); await d.wait_for_timeout(1200)
        ok("Nodira chati: suhbat va uning buyurtmasi tanlangan", "900 ming" in await m.inner_text() and await m.locator("[data-pick-order='e2e-cb4'][aria-pressed=true]").count() == 1)
        await m.locator("[data-testid=conv-prev]").click(); await d.wait_for_timeout(900)
        ok("suhbat kuni ‹ — kechagi xabar («Banner tayyor bo'ldimi?»)", "Banner tayyor" in await m.inner_text())
        await m.locator("[data-testid=split-amt]").fill("900000")
        await m.locator("[data-testid=split-add-part]").click(); await d.wait_for_timeout(200)
        # 3) Behruz chati — CRM'da yo'q → yangi buyurtma shu chatdan
        await m.locator("[data-testid=bind-chats] [data-chat='779902']").click(); await d.wait_for_timeout(1200)
        ok("Behruz chati: «＋ Yangi buyurtma (shu chatdan)» tanlangan", await m.locator("[data-pick-order=new][aria-pressed=true]").count() == 1 and "shu chatdan" in await m.locator("[data-pick-order=new]").inner_text())
        await m.locator("[data-testid=bind-new-title]").fill("Banner 3×2"); await m.locator("[data-testid=bind-new-price]").fill("1100000")
        await m.locator("[data-testid=split-amt]").fill("900000")
        await m.locator("[data-testid=split-add-part]").click(); await d.wait_for_timeout(200)
        ok("3 ta ulush, qoldi 0", await m.locator("[data-split-part]").count() == 3 and "qoldi 0" in (await m.locator("[data-testid=split-left]").inner_text()).replace("\n", " "))
        await d.screenshot(path=OUT + "split_chat.png")
        await m.locator("[data-testid=split-go]").click(); await d.wait_for_timeout(1800)
        ok("taqsimlandi — «Bekor qilish» paneli", "3 ta buyurtma" in await m.locator("[data-testid=bind-undo]").inner_text())
        os_ = kv("uvix:orders", adm)
        nb = next((x for x in os_ if x.get("customer") == "Behruz Chat"), None)
        ok("yangi buyurtma chatdan: Behruz Chat, Telegram chat bog'langan, to'lov 900 000", nb and nb.get("telegramChatId") == "779902" and nb.get("customerTelegram") == "behruz_c" and nb["payments"][0]["amount"] == 900000 and nb["payments"][0].get("chatId") == "779902", nb)
        cb4 = next(x for x in os_ if x["id"] == "e2e-cb4")
        ok("Nodira to'lovida asos — chat 779901", any(pp.get("chatId") == "779901" and pp["amount"] == 900000 and not pp.get("deletedAt") for pp in cb4["payments"]))
        tr = next(x for x in kv("uvix:transfers", adm) if x["id"] == "e2e-inc3")
        ok("eski naqd kirimi o'chdi, 3 ta ulush yozildi", tr.get("deletedAt") and len(tr["linked"]["split"]) == 3)
        await m.locator("[data-testid=bind-undo] button").click(); await d.wait_for_timeout(1500)
        tr = next(x for x in kv("uvix:transfers", adm) if x["id"] == "e2e-inc3")
        ok("↩ Bekor — kirim qaytdi", not tr.get("deletedAt"))
        await b.close()
    # 197: Chatlar bo'limida davr filtri + API
    yday = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()
    tz = datetime.timezone(datetime.timedelta(hours=5))
    fr = datetime.datetime.fromisoformat(yday).replace(tzinfo=tz).astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    to = (datetime.datetime.fromisoformat(yday).replace(tzinfo=tz) + datetime.timedelta(days=1)).astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    act = api(f"/api/chat-tools/active?from={fr}&to={to}", token=adm).get("chats") or []
    ok("API: kecha yozishgan chatlar ichida Nodira bor, Behruz yo'q", any(c["chatId"] == "779901" for c in act) and not any(c["chatId"] == "779902" for c in act), act)
    ok("API: noto'g'ri davr → 400", api("/api/chat-tools/active?from=x&to=y", token=adm).get("_code") == 400)
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 950}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        await dlogin(d, "Administrator", "0000")
        await nav(d, "Chatlar"); await d.wait_for_timeout(1800)
        n0 = await d.locator("[data-chat]").count()
        await d.locator("[data-testid=chat-period-btn]").click()
        await d.locator("[data-testid=chat-period-from]").fill(yday); await d.locator("[data-testid=chat-period-to]").fill(yday)
        await d.locator("[data-testid=chat-period-apply]").click(); await d.wait_for_timeout(900)
        ids = [await x.get_attribute("data-chat") for x in await d.locator("[data-chat]").all()]
        ok("Chatlar: davr (kecha) — Nodira bor, Behruz yo'q, ro'yxat qisqardi", "779901" in ids and "779902" not in ids and len(ids) < n0, (len(ids), n0))
        ok("Chatlar: davrda «Arxiv» soni to'g'ri (arxivlanmagan chatlar sanalmaydi)", await d.locator("[data-filter=archive]").count() == 0)
        await d.screenshot(path=OUT + "chats_period.png")
        await d.locator("[data-testid=chat-period-clear]").click(); await d.wait_for_timeout(600)
        ok("Chatlar: davr olib tashlandi", await d.locator("[data-chat]").count() == n0)
        await b.close()
    ok("taqsimlash: sahifa xatolarsiz", not errs, errs)

async def all_():
    await main_noflush()
    await split_part()
    finish()

asyncio.run(all_())
