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
        ok("ikkinchi «Boshqa kirim» ham bog'landi", tr2.get("deletedAt") and tr2.get("linked", {}).get("orderId") == (no or {}).get("id"))
        await b.close()
    ok("sahifa xatolarsiz", not errs, errs)

async def split_part():
    adm = admin_token()
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 950}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        await dlogin(d, "Administrator", "0000")
        await d.evaluate("localStorage.setItem('uvix:pulTab','in'); localStorage.setItem('uvix:pulInSub','an')")
        await nav(d, "Pul"); await d.wait_for_timeout(1500)
        await d.locator("[data-an-row='i:e2e-inc3'] [data-testid=an-row-bind]").click(); await d.wait_for_timeout(300)
        await d.locator("[data-testid=an-bind-menu] [data-bind-opt=split]").click(); await d.wait_for_timeout(600)
        m = d.locator("[data-testid=split-modal]")
        ok("➗ taqsimlash oynasi ochildi", await m.count() == 1)
        await m.locator("[data-split-row='0'] [data-split-order]").select_option("e2e-cb3"); await d.wait_for_timeout(200)
        ok("buyurtma tanlansa — summa qarzga teng o'zi yoziladi (1 200 000)", await m.locator("[data-split-row='0'] [data-split-amount]").input_value() == "1 200 000")
        await m.locator("[data-testid=split-add]").click()
        await m.locator("[data-split-row='1'] [data-split-q]").fill("Nodira Taq")
        await m.locator("[data-split-row='1'] [data-split-order]").select_option("e2e-cb4")
        await m.locator("[data-split-row='1'] [data-split-amount]").fill("900000")
        await m.locator("[data-testid=split-add-new]").click()
        r2 = m.locator("[data-split-row='2']")
        ok("yangi buyurtma qatori: qolgan summa (900 000) to'lovga o'zi yozildi", await r2.locator("[data-split-amount]").input_value() == "900 000")
        await r2.locator("[data-split-customer]").fill("Behruz Taqsim"); await r2.locator("[data-split-title]").fill("Banner 3×2"); await r2.locator("[data-split-price]").fill("1100000")
        await r2.locator("[data-split-date]").fill("2026-10-18")
        ok("qoldi 0 — «Hammasi taqsimlandi»", "Qoldi 0" in (await m.locator("[data-testid=split-sum]").inner_text()).replace("\n", " "))
        await d.screenshot(path=OUT + "split_modal.png")
        await m.locator("[data-testid=split-save]").click(); await d.wait_for_timeout(1500)
        ok("natija: 3 ta buyurtma", await d.locator("[data-testid=split-done]").count() == 1)
        os_ = kv("uvix:orders", adm)
        nb = next((x for x in os_ if x.get("customer") == "Behruz Taqsim"), None)
        ok("yangi buyurtma: 18-okt, narx 1 100 000, to'lov 900 000", nb and nb["date"] == "2026-10-18" and nb["agreementUzs"] == 1100000 and nb["payments"][0]["amount"] == 900000, nb)
        ok("Malika 1 200 000 va Nodira 900 000 to'lovlari (fakt)", [x["payments"][0]["amount"] for x in os_ if x["id"] in ("e2e-cb3", "e2e-cb4")] == [1200000, 900000])
        tr = next(x for x in kv("uvix:transfers", adm) if x["id"] == "e2e-inc3")
        ok("eski naqd kirimi o'chdi, taqsim yozildi", tr.get("deletedAt") and len(tr["linked"]["split"]) == 3)
        await d.screenshot(path=OUT + "split_done.png")
        await d.locator("[data-testid=split-undo]").click(); await d.wait_for_timeout(1500)
        tr = next(x for x in kv("uvix:transfers", adm) if x["id"] == "e2e-inc3")
        ok("↩ Bekor — kirim qaytdi, to'lovlar o'chdi", not tr.get("deletedAt") and all(p.get("deletedAt") for x in kv("uvix:orders", adm) if x["id"] in ("e2e-cb3", "e2e-cb4") for p in x["payments"]))
        # qisman taqsimlash — qolgani «Boshqa kirim»
        await d.locator("[data-an-row='i:e2e-inc3'] [data-testid=an-row-bind]").click(); await d.wait_for_timeout(300)
        await d.locator("[data-testid=an-bind-menu] [data-bind-opt=split]").click(); await d.wait_for_timeout(600)
        m = d.locator("[data-testid=split-modal]")
        await m.locator("[data-split-row='0'] [data-split-order]").select_option("e2e-cb4")
        await m.locator("[data-testid=split-save]").click(); await d.wait_for_timeout(1500)
        await d.locator("[data-testid=split-close]").click(); await d.wait_for_timeout(900)
        rest = [x for x in kv("uvix:transfers", adm) if x.get("splitFrom") == "e2e-inc3" and not x.get("deletedAt")]
        ok("qisman: 2 000 000 Nodira'ga, qolgan 1 000 000 «Boshqa kirim» bo'lib turibdi", len(rest) == 1 and rest[0]["amount"] == 1000000 and await d.locator(f"[data-an-row='i:{rest[0]['id']}']").count() == 1)
        await d.screenshot(path=OUT + "split_after.png")
        await b.close()
    ok("taqsimlash: sahifa xatolarsiz", not errs, errs)

async def all_():
    await main_noflush()
    await split_part()
    finish()

asyncio.run(all_())
