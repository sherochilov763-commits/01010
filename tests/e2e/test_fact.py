# 174: Pul — haqiqat manbai. Boshlang'ich qoldiq, Sverka (karta xabari bilan tasdiqlash, «Kassada bor», «Asossiz»),
# sanashda kutilayotgan naqd to'lovlar, buyurtmada fakt belgisi va «Pulsiz», Dashboard'da ogohlantirish.
import asyncio, datetime, json
from common import *  # noqa: F401,F403

TODAY = "2026-10-31"
def kv(key, tok): return json.loads(api("/api/kv/" + key, token=tok)["value"])
now = datetime.datetime.now(datetime.timezone.utc)
at = lambda **kw: (now - datetime.timedelta(**kw)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
def P(pid, amt, pt, **kw): return {"id": pid, "amount": amt, "date": TODAY, "paymentType": pt, "createdBy": "Aziza Karimova", "createdAt": TODAY + "T07:00:00Z", **kw}
def O(oid, num, cust, pays): return {"id": oid, "orderNumber": num, "date": TODAY, "customer": cust, "subcategory": "UVIXPRINT", "title": "Test", "agreementUzs": 3000000, "payments": pays, "createdBy": "Aziza Karimova", "createdAt": TODAY + "T06:00:00Z", "prodStage": "new"}

async def main():
    adm = admin_token()
    lst = orders(adm)
    lst += [O("fa", "UV-261031-501", "Mebel Pro", [P("pk1", 650000, "karta")]),
            O("fb", "UV-261031-502", "Naqd Mijoz", [P("pn1", 300000, "naqd")]),
            O("fc", "UV-261031-503", "Soxta Mijoz", [P("pz1", 999000, "karta")]),
            O("fd", "UV-261031-504", "Kech Mijoz", [P("pn2", 200000, "naqd")])]
    dbset("uvix:orders", lst)
    dbset("uvix:transactions", [])
    dbset("uvix:transfers", [])
    dbset("uvix:cardTx", {"items": [{"id": "UVIXPRINT:9:1", "line": "UVIXPRINT", "tgId": 1, "kind": "Popolnenie", "dir": "in", "amount": 650000, "currency": "UZS", "card": "8313", "merchant": "PAYME P2P, UZ", "at": at(minutes=40), "balance": 900000, "msgAt": at(minutes=40), "sig": "f1", "receivedAt": at(minutes=40)}],
                          "meta": {"UVIXPRINT": {"chatId": "9", "name": "CardXabar", "found": True}}})
    pay = lambda oid, pid: next(p for o in orders(adm) if o["id"] == oid for p in o["payments"] if p["id"] == pid)
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 950}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append("D:" + str(e)))
        await dlogin(d, "Administrator", "0000")
        await d.evaluate("localStorage.removeItem('uvix:pulTab'); localStorage.removeItem('uvix:pulWallet'); localStorage.removeItem('uvix:pulInSub')")
        await nav(d, "Pul"); await d.wait_for_timeout(1500)
        ws = d.locator("[data-testid=pul-wallets]")
        ok("fakti yo'q to'lovlar kassada yo'q (Naqd UVIX = faqat seed fakti)", "300 000" not in await ws.locator("[data-w='naqd:UVIXPRINT']").inner_text())
        # Boshlang'ich qoldiq
        ok("banner: boshlang'ich qoldiq kiritilmagan", await d.locator("[data-testid=opening-banner]").count() == 1)
        await d.locator("[data-testid=opening-open]").click(); await d.wait_for_timeout(400)
        m = d.locator("[data-testid=opening-modal]")
        await m.locator("[data-testid=opening-date]").fill(TODAY)
        await m.locator("[data-open='naqd:UVIXPRINT']").fill("5000000")
        await m.locator("[data-open='naqd:UVONYX']").fill("1150000")
        await d.screenshot(path=OUT + "fact_opening.png")
        await m.locator("[data-testid=opening-save]").click(); await d.wait_for_timeout(1200)
        tr = [r for r in kv("uvix:transfers", adm) if r.get("kind") == "opening" and not r.get("deletedAt")]
        ok("saqlandi: 4 ta hamyon, sana", len(tr) == 4 and all(r["date"] == TODAY for r in tr) and any(r["to"] == {"line": "UVIXPRINT", "type": "naqd"} and r["amount"] == 5000000 for r in tr), tr)
        ok("banner yo'qoldi, «Hisob boshi» ko'rinadi", await d.locator("[data-testid=opening-banner]").count() == 0 and await d.locator("[data-testid=opening-edit]").count() == 1)
        ok("Naqd UVIX = 5 000 000 (seed to'lovlari qoldiq ichida)", "5 000 000" in await ws.locator("[data-w='naqd:UVIXPRINT']").inner_text(), await ws.locator("[data-w='naqd:UVIXPRINT']").inner_text())
        # Sverka
        await d.locator("[role=tab][data-tab=in]").click(); await d.wait_for_timeout(600)
        await d.locator("[data-testid=in-sub] [data-moves=sv]").click(); await d.wait_for_timeout(800)
        sv = d.locator("[data-testid=sverka]")
        ok("Sverka: 4 ta tekshirilmagan to'lov", await sv.locator("[data-sv-row]").count() == 4, await sv.locator("[data-testid=sv-pending]").inner_text())
        ok("karta to'lovi karta xabari bilan «mos»", await sv.locator("[data-sv-row=pk1][data-match='1']").count() == 1 and await sv.locator("[data-sv-row=pz1][data-match='0']").count() == 1)
        await d.screenshot(path=OUT + "fact_sverka.png")
        await sv.locator("[data-sv-row=pk1] [data-testid=sv-ok]").click(); await d.wait_for_timeout(1500)
        k = api("/api/card-tx", token=adm)["items"][0]
        ok("tasdiqlandi: to'lov fakt=karta, karta yozuvi buyurtmaga bog'landi", pay("fa", "pk1").get("fact", {}).get("by") == "card" and k.get("orderId") == "fa" and k.get("paymentId") == "pk1", (pay("fa", "pk1"), k))
        await sv.locator("[data-sv-row=pn1] [data-testid=sv-cash]").click(); await d.wait_for_timeout(1200)
        ok("«Kassada bor» — naqd fakt", pay("fb", "pn1").get("fact", {}).get("by") == "cash")
        await sv.locator("[data-sv-row=pz1] [data-testid=sv-del]").click(); await d.wait_for_timeout(1200)
        ok("«Asossiz» — chiqindi qutisiga", pay("fc", "pz1").get("deletedAt"))
        ok("Sverka'da 1 ta qoldi (kechki naqd)", await sv.locator("[data-sv-row]").count() == 1)
        # Kassa: tasdiqlangan naqd kirdi
        await d.locator("[role=tab][data-tab=bal]").click(); await d.wait_for_timeout(600)
        ok("Naqd UVIX = 5 000 000 + 300 000", "5 300 000" in await ws.locator("[data-w='naqd:UVIXPRINT']").inner_text(), await ws.locator("[data-w='naqd:UVIXPRINT']").inner_text())
        # Sanash: kutilayotgan naqd to'lov
        await ws.locator("[data-w='naqd:UVIXPRINT']").click(); await d.wait_for_timeout(400)
        await d.locator("[data-testid=cash-count-UVIXPRINT]").click(); await d.wait_for_timeout(900)
        cm = d.locator("[data-testid=count-modal]")
        ok("sanash: kutilayotgan to'lov (200 000) belgilangan", await cm.locator("[data-pend=pn2] input").is_checked())
        ok("kutilgan summa = 5 300 000 + 200 000", "5 500 000" in await cm.inner_text(), await cm.inner_text())
        await cm.locator("[data-testid=count-amount]").fill("5500000"); await d.wait_for_timeout(200)
        ok("mos", await cm.locator("[data-testid=count-diff]").get_attribute("data-ok") == "1")
        await d.screenshot(path=OUT + "fact_count.png")
        await cm.locator("[data-testid=count-save]").click(); await d.wait_for_timeout(1500)
        ok("sanash to'lovni fakt qildi", pay("fd", "pn2").get("fact", {}).get("by") == "cash")
        ok("Naqd UVIX = 5 500 000", "5 500 000" in await ws.locator("[data-w='naqd:UVIXPRINT']").inner_text(), await ws.locator("[data-w='naqd:UVIXPRINT']").inner_text())
        # Buyurtmalar: «Pulsiz» (fc — to'lovi asossiz deb o'chirildi)
        await nav(d, "Buyurtmalar"); await d.wait_for_timeout(1200)
        ok("buyurtmalar ro'yxatida «Pulsiz» belgisi (Soxta Mijoz)", await d.locator("tr", has_text="Soxta Mijoz").locator("[data-no-money]").count() == 1 and await d.locator("tr", has_text="Mebel Pro").locator("[data-no-money]").count() == 0)
        await nav(d, "Dashboard"); await d.wait_for_timeout(1500)
        # yangi ko'rinish: «To'lovsiz ishlar» raqami, bosilsa ro'yxat
        await d.locator("[data-desk-tile=nopay]").click(); await d.wait_for_timeout(500)
        ok("Dashboard: «To'lovsiz ishlar» ro'yxatida Soxta Mijoz", await d.locator("[data-testid=desk-list-nopay]", has_text="Soxta Mijoz").count() == 1)
        await close_modal(d)
        await b.close()
    # Operator API orqali «fakt» qo'ya olmaydi
    op = api("/api/auth/login", {"employeeId": "aziza", "pin": "1234"})["token"]
    cur = orders(adm)
    for o in cur:
        if o["id"] == "fb": o["payments"].append({"id": "hack1", "amount": 777000, "date": TODAY, "paymentType": "naqd", "fact": {"by": "manual"}})
    api("/api/kv/uvix:orders", {"value": json.dumps(cur)}, token=op, method="PUT")
    h = [p for o in orders(adm) if o["id"] == "fb" for p in o["payments"] if p["id"] == "hack1"]
    ok("operator yozgan to'lovda «fakt» olib tashlandi", (not h) or not h[0].get("fact"), h)
    ok("JS xatolar yo'q", not errs, errs)
    finish()

asyncio.run(main())
