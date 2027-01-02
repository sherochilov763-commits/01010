# Hisobot → «Excel» konstruktori: surish (sichqoncha va barmoq), ish nomi, shablon, haqiqiy fayl; uchta o'xshash Excel olib tashlangan
import asyncio, datetime, io, json
from common import *  # noqa: F401,F403
import openpyxl

now = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=5)

async def main():
    adm = admin_token(); day = now.date().isoformat(); first = day[:8] + "02"
    imp = api("/api/rip/import/start", {"file": "t.xlsx", "total": 2}, adm)["importId"]
    api(f"/api/rip/import/{imp}/rows", {"rows": [{"name": n, "at": f"{day}T{t}", "w": w, "h": h, "dpi": "960×600"} for n, t, w, h in [("panel1.prn", "10:07", 2000, 800), ("egasiz.prn", "10:31", 1000, 600)]]}, adm)
    api(f"/api/rip/import/{imp}/finish", {}, adm)
    raw = json.loads(api("/api/kv/uvix:orders", token=adm)["value"])
    raw += [{"id": "xb1", "orderNumber": "XB-1", "date": first, "customer": "Konstruktor Mijoz", "subcategory": "UVIXPRINT", "title": "<b>Zal</b> devori", "agreementUzs": 4000000, "areaEst": 2.5, "manager": "Behruz", "payments": [{"id": "xp1", "amount": 1500000, "date": first, "paymentType": "naqd", "fact": {"by": "cash"}}]}]
    dbset("uvix:orders", raw)
    j = next(x for x in api("/api/rip/jobs", token=adm)["jobs"] if x["name"] == "panel1.prn")
    api(f"/api/rip/jobs/{j['id']}/link", {"kind": "order", "orderId": "xb1"}, adm, "PUT")
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        cx = await b.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Asia/Tashkent", accept_downloads=True)
        d = await cx.new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        await dlogin(d, "Administrator", "0000"); await nav(d, "Hisobot"); await d.wait_for_timeout(1000)
        I = lambda k, pg=d: pg.locator(f'[data-testid=xb] [data-id="{k}"]')
        heads = lambda pg=d: pg.evaluate("[...document.querySelectorAll('.xb .H th[data-k]')].map(x => x.dataset.k).join(' ')")
        live = lambda pg=d: pg.evaluate("[...document.querySelectorAll('.xb .H th:not(.c0)')].filter(e => e.textContent && !e.classList.contains('off')).map(e => [e.getBoundingClientRect().left, e.textContent]).sort((a, b) => a[0] - b[0]).map(e => e[1]).join('|')")
        await d.locator("[data-testid=an-tab] button", has_text="Excel").click(); await d.wait_for_selector(".xb .H"); await d.wait_for_timeout(500)
        await d.screenshot(path=OUT + "xb1.png")
        ok("akkauntlar jadvali chiqdi, qo'lda kvadrat ustuni bor", (await heads()).endswith("prn m2 hm") and await d.locator(".xb tr.A").count() > 0, await heads())
        ok("birinchi varaq jami bor", await d.locator(".xb tr.S").count() == 1)
        async def drag(a, z, fx=.5, fy=.5, shot=None, esc=False):
            r = await a.bounding_box(); q = await z.bounding_box(); await d.mouse.move(r["x"] + 30, r["y"] + 12); await d.mouse.down(); await d.wait_for_timeout(120)
            pk = await d.locator(".xb .H .pk").count(); await d.mouse.move(q["x"] + q["width"] * fx, q["y"] + q["height"] * fy, steps=14); await d.wait_for_timeout(330); lv = await live()
            if shot: await d.screenshot(path=OUT + shot)
            if esc: await d.keyboard.press("Escape")
            await d.mouse.up(); await d.wait_for_timeout(350); return pk, lv
        pk, lv = await drag(I("h-left"), I("h-who"), .1, .5, "xb2.png")
        ok("sarlavhani surish: ushlaganda ustun belgilandi, qo'ymasdan joyida ko'rindi, qo'yilgach saqlandi", pk == 1 and lv.startswith("Qoldi|Akkaunt") and (await heads()).startswith("left who"), (pk, lv, await heads()))
        pk, lv = await drag(I("f-jobs"), I("c-sum"), .5, .3, "xb3.png")
        ok("maydonni ro'yxatga surish", "Akkaunt|Ishlar soni|Kelishilgan narx" in lv and (await heads()).startswith("left who jobs sum"), (lv, await heads()))
        h0 = await heads(); await drag(I("c-mat"), I("c-who"), .5, .2, esc=True); ok("Escape — hech narsa o'zgarmadi", await heads() == h0)
        await drag(I("c-m2"), d.locator("[data-testid=xb] .tb"), .5, .5, "xb4.png"); ok("tashqariga tashlash — ustun olib tashlandi", " m2 " not in await heads(), await heads())
        await I("un").click(); ok("bekor qilish", await heads() == h0)
        # Ish nomi jadvalda
        await I("h-sum").click(); await d.wait_for_timeout(300)
        acc = d.locator(".xb tr.A", has_text="Konstruktor Mijoz")
        if not await d.locator(".xb [data-a=ed][data-v=xb1]").count(): await acc.click(); await d.wait_for_timeout(300)
        ok("ish nomi matn bo'lib chiqadi (HTML emas)", "<b>Zal</b> devori" in await d.locator(".xb [data-a=ed][data-v=xb1]").inner_text())
        await d.locator(".xb [data-a=ed][data-v=xb1]").click(); await d.locator(".xb .ni").fill("Yangi nom"); await d.keyboard.press("Enter"); await d.wait_for_timeout(300); await d.screenshot(path=OUT + "xb5.png")
        ok("nomi o'zgardi, qaytarish tugmasi bor; buyurtmaning o'zi tegilmadi", "Yangi nom" in await d.locator(".xb .jn.rn").inner_text() and await d.locator(".xb [data-a=rs]").count() == 1 and next(x for x in json.loads(api("/api/kv/uvix:orders", token=adm)["value"]) if x["id"] == "xb1")["title"] == "<b>Zal</b> devori")
        row = await d.locator(".xb tr.J", has_text="Yangi nom").inner_text(); ok("qo'lda kvadrat (2,50) PRN kvadrati (1,60) yonida", "2,50" in row and "1,60" in row, row)
        async with d.expect_download() as dl: await I("dl").click()
        await (await dl.value).save_as(OUT + "xb.xlsx"); wb = openpyxl.load_workbook(OUT + "xb.xlsx", data_only=True); ws = wb["Akkauntlar"]
        rows = [[c.value for c in r] for r in ws.iter_rows()]; k = (await heads()).split(" ")
        ok("fayl: ustunlar ekrandagidek, yangi nom va bog'lanmagan PRN bor", rows[0][:4] == ["Qoldi", "Akkaunt", "Ishlar soni", "Kelishilgan narx"] and any(r[1] == "Yangi nom" and r[k.index("hm")] == 2.5 for r in rows) and any("egasiz.prn" in r for r in wb["PRN fayllar"].iter_rows(values_only=True)), rows[:4])
        tot = await d.locator(".xb tr.S td").all_inner_texts(); ok("fayldagi jami ekrandagi bilan bir xil", str(rows[-1][k.index("sum")]) == "".join(c for c in tot[1 + k.index("sum")] if c.isdigit()), (rows[-1], tot))
        # Shablon: serverda saqlanadi, sahifa yangilansa ham turadi
        await I("sv").click(); await I("nm").fill("Mening shablonim"); await d.keyboard.press("Enter"); await d.wait_for_timeout(700)
        t = json.loads(dbget("uvix:excelTemplates")); ok("shablon serverda", len(t) == 1 and t[0]["n"] == "Mening shablonim" and t[0]["c"]["nm"] == {"xb1": "Yangi nom"}, t)
        for i, n in enumerate(["To'lovlar", "Rasxodlar", "Buyurtmalar"]):
            await I("p-add").click(); await d.locator(".xb .pop [data-a=add]", has_text=n).click(); await d.wait_for_timeout(250); ok(f"varaq: {n}", await d.locator(".xb .tab.on").inner_text() == n and await d.locator(".xb .H th[data-k]").count() > 3); await d.screenshot(path=OUT + f"xb6{i}.png")
        await d.reload(); await d.wait_for_timeout(2500); await nav(d, "Hisobot"); await d.wait_for_timeout(600); await d.locator("[data-testid=an-tab] button", has_text="Excel").click(); await d.wait_for_selector(".xb .H"); await d.wait_for_timeout(300)
        ok("yangilansa — saqlanmagan o'zgarish ham joyida (5 varaq)", await d.locator(".xb .tab").count() == 5, await d.locator(".xb .tab").count())
        await I("p-tpl").click(); await d.locator(".xb .pop [data-a=tpl]", has_text="Mening").click(); await d.wait_for_timeout(300); ok("saqlangan shablon ochiladi", await d.locator(".xb .tab").count() == 2 and (await heads()) == h0)
        await I("p-acc").click(); await d.wait_for_timeout(150); await d.keyboard.type("konstr"); await d.locator(".xb .al .r").first.click(); await d.wait_for_timeout(200); await d.screenshot(path=OUT + "xb7.png"); await d.keyboard.press("Escape")
        ok("akkaunt tanlash", await d.locator(".xb tr.A").count() == 1, await d.locator(".xb tr.A").count())
        await nav(d, "Buyurtmalar"); await d.wait_for_timeout(800); await d.locator("[data-testid=orders-filter]").click(); await d.wait_for_timeout(200); m = await d.locator("[data-testid=orders-filter-menu]").inner_text()
        ok("Buyurtmalar filtri: «Yuklab olish» yo'q, import joyida", "Yuklab olish" not in m and "Excel'dan import" in m, m); await d.keyboard.press("Escape")
        await nav(d, "Operatsiyalar"); await d.wait_for_timeout(800); x = d.locator("[data-testid=export-menu]").first; ok("Harakatlar: Excel yo'q, PDF qoldi", await x.count() == 1 and (await x.inner_text()).strip() == "PDF")
        async with d.expect_download() as dl: await x.click()
        ok("Harakatlar: PDF yuklanadi", (await dl.value).suggested_filename.endswith(".pdf"))
        # Qorong'i mavzu va telefon (barmoq bilan surish)
        dbset("uvix:appearance", {"v": 99, "mode": "dark"})
        mx = await b.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, timezone_id="Asia/Tashkent", color_scheme="dark"); m = await mx.new_page(); m.on("pageerror", lambda e: errs.append("tel " + str(e)))
        await mob_login(m, "Administrator", "0000"); await m.wait_for_timeout(2000)
        await m.locator(".uvix-bottomnav [data-tab=__more]").click(); await m.wait_for_timeout(500); await m.locator("[data-testid=more-search]").fill("hisobot"); await m.wait_for_timeout(300); await m.locator("[data-testid=more-sheet] button", has_text="Hisobot").first.click(); await m.wait_for_timeout(1200)
        await m.locator("[data-testid=an-tab] button", has_text="Excel").tap(); await m.wait_for_selector(".xb .H"); await m.wait_for_timeout(500); await m.screenshot(path=OUT + "xbm1.png")
        h0 = await heads(m); s = await mx.new_cdp_session(m); ev = lambda k, x=0, y=0: s.send("Input.dispatchTouchEvent", {"type": k, "touchPoints": [] if k == "touchEnd" else [{"x": x, "y": y}]})
        await I("cfg", m).tap(); await m.wait_for_timeout(300); r = await I("c-left", m).bounding_box(); q = await I("c-who", m).bounding_box()
        await ev("touchStart", r["x"] + 60, r["y"] + 20); await m.wait_for_timeout(300)
        for i in range(1, 11): await ev("touchMove", r["x"] + 60, r["y"] + 20 + (q["y"] - r["y"]) * i / 10); await m.wait_for_timeout(16)
        await m.wait_for_timeout(250); await m.screenshot(path=OUT + "xbm2.png"); await ev("touchEnd"); await m.wait_for_timeout(400)
        ok("telefon: barmoq bilan surish", (await heads(m)).startswith("left who"), (h0, await heads(m)))
        ok("telefon: yon tomonga chiqib ketmaydi", await m.evaluate("document.documentElement.scrollWidth") <= 390)
        await mx.close(); await cx.close()
        ok("JS xatosiz", not errs, errs); await b.close()
    finish()
asyncio.run(main())
