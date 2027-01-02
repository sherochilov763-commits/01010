# Buyurtmalar «Mijoz bo'yicha»: Pul'da pul faqat mijozga bog'lanadi, RIP fayli bilan bir blokda yig'iladi, bitta tugma — buyurtma; guruhli Excel
import asyncio, json, re, zipfile
from common import *  # noqa: F401,F403
J = re.search(r'"(data:image/jpeg;base64,[^"]+)"', open("test_smartorder.py").read()).group(1)
D = "2026-10-31"
kv = lambda k, t: json.loads(api("/api/kv/" + k, token=t).get("value") or "null")
n = lambda s: "".join(c for c in s if c.isdigit())

async def main():
    adm = admin_token()
    dbset("uvix:telegramMessages", {"779001": [{"id": "z1", "tgId": 1, "text": "Pul tashladim", "out": False, "date": D + "T07:00:00.000Z"}]})
    dbset("uvix:telegramContacts", {"779001": {"name": "Zarina Vitraj", "username": "zarina_v"}})
    dbset("uvix:cardTx", {"items": [{"id": "cbx1", "dir": "in", "amount": 1200000, "currency": "UZS", "card": "4521", "kind": "Kirim", "merchant": "P2P", "at": D + "T07:20:00.000Z", "line": "UVIXPRINT"}], "meta": {}, "cards": {"4521": {"line": "UVIXPRINT"}}})
    dbset("uvix:transfers", (kv("uvix:transfers", adm) or []) + [{"id": "cbn1", "kind": "income", "date": D, "to": {"line": "UVIXPRINT", "type": "naqd"}, "amount": 500000, "note": "Zarina naqd", "createdBy": "Administrator", "createdAt": D + "T08:00:00.000Z"}])
    imp = api("/api/rip/import/start", {"file": "t.xlsx", "total": 3}, adm)["importId"]
    api(f"/api/rip/import/{imp}/rows", {"rows": [{"name": x, "at": f"{D}T{t}", "w": 600, "h": 400, "dpi": "960×600", "thumb": J} for x, t in [("p1.prn", "10:00"), ("p2.prn", "10:05"), ("keyingi.prn", "11:00")]]}, adm); api(f"/api/rip/import/{imp}/finish", {}, adm)
    ids = {j["name"]: j["id"] for j in api("/api/rip/jobs", token=adm)["jobs"]}
    api("/api/rip/jobs-many", {"ids": list(ids.values()), "link": {"kind": "chat", "chatId": "779001", "chatName": "Zarina Vitraj", "username": "zarina_v"}}, adm, "PUT")
    api("/api/collect/hold", {"src": "cash", "id": "cbn1", "chat": {"id": "779001", "name": "Zarina Vitraj", "username": "zarina_v"}}, adm, "PUT")
    before = len(orders(adm)); errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 1000}, timezone_id="Asia/Tashkent", accept_downloads=True)).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        T = lambda k: d.locator(f"[data-testid={k}]")
        await dlogin(d, "Administrator", "0000")
        # Pul: buyurtmasiz mijozga
        await d.evaluate("localStorage.setItem('uvix:pulTab','in'); localStorage.setItem('uvix:pulInSub','an')"); await nav(d, "Pul"); await d.wait_for_timeout(1500)
        await d.locator("[data-testid=an-bind-chat]").click(); await d.wait_for_timeout(1500)
        await d.locator("[data-pay=cbx1]").click(); await d.wait_for_timeout(400)
        await T("bind-q").fill("Zarina"); await d.wait_for_timeout(700); await d.locator("[data-chat='779001']").first.click(); await d.wait_for_timeout(600)
        await d.screenshot(path=OUT + "cb_bind.png")
        await T("bind-client").click(); await d.wait_for_timeout(900)
        h = api("/api/collect", token=adm)["holds"]
        ok("«Faqat mijozga»: pul mijozga yozildi, buyurtma ochilmadi", h.get("card:cbx1", {}).get("chatId") == "779001" and len(orders(adm)) == before, h)
        await d.locator("[data-pay=cbx1]").click(); await d.wait_for_timeout(600)
        ok("qatorda va oynada ko'rinadi", "buyurtma kutmoqda" in await d.locator("[data-pay=cbx1]").inner_text() and await T("bind-held").count() == 1)
        await d.keyboard.press("Escape"); await d.wait_for_timeout(400)
        # Buyurtmalar → Mijoz bo'yicha
        await nav(d, "Buyurtmalar"); await d.locator("[data-view=customers]").click(); await d.wait_for_timeout(1200)
        z = d.locator("[data-customer='Zarina Vitraj']")
        ok("mijoz birinchi blokda, «yangi yig'ilgan · 5»", await d.locator("[data-customer]").first.get_attribute("data-customer") == "Zarina Vitraj" and "5" in await z.locator("[data-new-mark]").inner_text(), await z.inner_text())
        await z.click(); await d.wait_for_timeout(300)
        ok("ichida 3 fayl va 2 pul", await d.locator("[data-col-file]").count() == 3 and await d.locator("[data-col-pay]").count() == 2)
        await d.locator(f"[data-col-file='{ids['keyingi.prn']}']").click()
        await T("col-save").click(); ok("narxsiz ochilmaydi", "summani" in await T("col-err").inner_text())
        await T("col-title").fill("Panno"); await T("col-sum").fill("1000000"); await T("col-save").click(); ok("summa puldan kam bo'lsa ochilmaydi", "1700000" in n(await T("col-err").inner_text()))
        await T("col-sum").fill("2000000"); ok("qarz oldindan ko'rinadi", "300000" in n(await T("col-rest").inner_text()))
        await d.screenshot(path=OUT + "cb_collect.png")
        await T("col-save").click(); await d.wait_for_timeout(1800)
        o = next((x for x in orders(adm) if x.get("title") == "Panno"), {})
        ok("buyurtma: 2 ta to'lov (fakt), chat ulangan", sorted(x["amount"] for x in o.get("payments", [])) == [500000, 1200000] and all(x.get("fact") for x in o["payments"]) and len(orders(adm)) == before + 1, o)
        ok("2 ta fayl buyurtmada, 1 tasi yig'ilganlarda qoldi", len(api("/api/rip/by-order", token=adm)["orders"].get(o["id"], [])) == 2 and await d.locator("[data-col-file]").count() == 1)
        r = d.locator(f"[data-order-row='{o['orderNumber']}']")
        await r.click(); await d.wait_for_timeout(300); body = d.locator(f"[data-order-body='{o['orderNumber']}']")
        ok("zakaz ichida to'lovlar, qatorda qoldi 300 000", await body.locator("[data-pay-line=ok]").count() == 2 and "300 000" in (await r.inner_text()).replace("\u00a0", " "), await r.inner_text())
        await d.screenshot(path=OUT + "cb_done.png")
        # Boshlanish sanasidan oldingi buyurtma va yig'ilganlar bu ko'rinishda yo'q, Ro'yxatda qoladi
        await d.evaluate("localStorage.setItem('uvix_cust_from','2026-11-01')"); await nav(d, "Pul"); await nav(d, "Buyurtmalar"); await d.locator("[data-view=customers]").click(); await d.wait_for_timeout(1200)
        ok("boshlanish sanasigacha: blok yo'q, orqaga yurilmaydi", await d.locator("[data-customer]").count() == 0 and await d.locator("[data-month-nav=prev]").is_disabled() and await d.locator("[data-month-label]").get_attribute("data-month-label") == "2026-11")
        await d.locator("[data-view=list]").click(); await d.wait_for_timeout(600)
        ok("Ro'yxatda o'sha buyurtma turibdi", await d.locator(f"[data-order='{o['orderNumber']}']").count() == 1)
        await d.evaluate("localStorage.setItem('uvix_cust_from','2000-01-01')"); await nav(d, "Pul"); await nav(d, "Buyurtmalar"); await d.locator("[data-view=customers]").click(); await d.wait_for_timeout(1000)
        async with d.expect_download() as dl: await T("orders-excel").click()
        f = OUT + "cb.xlsx"; await (await dl.value).save_as(f)
        import openpyxl
        ws = openpyxl.load_workbook(f).active; rows = [[c.value for c in x] for x in ws.iter_rows()]
        lv = [ws.row_dimensions[i].outlineLevel for i in range(1, ws.max_row + 1)]
        ok("Excel: ustunlar, mijoz qatori [+]/[−] tepada", rows[0][9] == "To'lovlar" and ws.sheet_properties.outlinePr.summaryBelow is False and lv[1] == 0 and lv[2] == 1 and lv[-1] == 0, (rows[0], lv))
        i = next(k for k, x in enumerate(rows) if x[4] == "Panno")
        ok("Excel: to'lovlar bitta katakda", "Karta 31.10 — 1 200 000" in str(rows[i][9]) and "Naqd 31.10 — 500 000" in str(rows[i][9]) and rows[i][8] == 2000000 and rows[i][10] == 1700000, rows[i])
        ok("Excel: jamilar formula", str(rows[i - 1][8]).startswith("=SUBTOTAL(9") and str(rows[-1][11]).startswith("=SUBTOTAL(9"), rows[-1])
        dx = zipfile.ZipFile(f).read("xl/drawings/drawing1.xml").decode()
        ok("Excel: rasmlar katakka bog'langan", dx.count('editAs="twoCell"') >= 4 and "oneCellAnchor" not in dx)
        # Har mijoz qatorlarida bir xil avatar (qo'shni mijozniki emas)
        z = zipfile.ZipFile(f); rel = dict(re.findall(r'Id="(\w+)"[^>]*?Target="\.\./(media/[^"]+)"', z.read("xl/drawings/_rels/drawing1.xml.rels").decode()))
        face = {}
        for a in re.findall(r"<xdr:twoCellAnchor.*?</xdr:twoCellAnchor>", dx, re.S):
            c, w = int(re.search(r"<xdr:col>(\d+)", a).group(1)), int(re.search(r"<xdr:row>(\d+)", a).group(1))
            if c == 1: face.setdefault(str(rows[w][1]).split("\n")[0], set()).add(z.read("xl/" + rel[re.search(r'r:embed="(\w+)"', a).group(1)]))
        ok("Excel: har mijozning hamma qatorida o'z avatari", len(face) >= 4 and all(len(v) == 1 for v in face.values()) and len({next(iter(v)) for v in face.values()}) == len(face), {k: len(v) for k, v in face.items()})
        # Mijoz bo'yicha Excel faqat rahbarga: xodim Buyurtmalarni ko'radi, tugmani — yo'q
        w = await (await b.new_context(viewport={"width": 1440, "height": 1000}, timezone_id="Asia/Tashkent")).new_page(); w.on("pageerror", lambda e: errs.append("W:" + str(e)))
        await dlogin(w, "Aziza", "1234"); await nav(w, "Buyurtmalar"); await w.wait_for_timeout(1000)
        ok("Excel tugmasi xodimga ko'rinmaydi, rahbarga ko'rinadi", await w.locator("[data-testid=orders-head]").count() == 1 and await w.locator("[data-testid=orders-excel]").count() == 0 and await T("orders-excel").count() == 1)
        ph = await (await b.new_context(viewport={"width": 390, "height": 844}, timezone_id="Asia/Tashkent", has_touch=True, is_mobile=True)).new_page(); ph.on("pageerror", lambda e: errs.append("M:" + str(e)))
        await mob_login(ph, "Administrator", "0000"); await ph.locator(".uvix-bottomnav [data-tab=orders]").click(); await ph.wait_for_timeout(900)
        await ph.locator("[data-view=customers]").click(); await ph.wait_for_timeout(1000); await ph.locator("[data-customer='Zarina Vitraj']").click(); await ph.wait_for_timeout(400)
        ok("telefon: sahifa yonga surilmaydi", await ph.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        await ph.screenshot(path=OUT + "cb_mob.png")
        await b.close()
    ok("JS xatosi yo'q", not errs, errs)
    finish()

asyncio.run(main())
