# RIP Arxiv: yo'nalish + izoh bitta oynada, yo'nalish filtri, Excel (rasm, mijoz avatari, buyurtma summasi bir marta)
import asyncio, base64, datetime, io, json, re
from common import *  # noqa: F401,F403

J = re.search(r'"(data:image/jpeg;base64,[^"]+)"', open("test_smartorder.py").read()).group(1)
now = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=5)

async def main():
    adm = admin_token()
    day = now.date().isoformat()
    imp = api("/api/rip/import/start", {"file": "t.xlsx", "total": 5}, adm)["importId"]
    api(f"/api/rip/import/{imp}/rows", {"rows": [{"name": n, "at": f"{day}T{t}", "w": w, "h": h, "dpi": "960×600", **({"thumb": J} if t < "11" else {})} for n, t, w, h in [("panel1.prn", "10:07", 2000, 800), ("panel2.prn", "10:31", 1000, 600), ("zal_oniks.prn", "11:00", 2800, 1200), ("kovrik.prn", "12:00", 600, 400), ("brak_ish.prn", "13:00", 1000, 1000)]]}, adm)
    api(f"/api/rip/import/{imp}/finish", {}, adm)
    dbset("uvix:telegramMessages", {"779001": [{"id": "z1", "tgId": 1, "text": "Salom", "out": False, "date": now.strftime("%Y-%m-%dT%H:%M:%S.000Z")}]})
    dbset("uvix:telegramContacts", {"779001": {"name": "Zarina Vitraj", "username": "zarina_v"}})
    orders = json.loads(api("/api/kv/uvix:orders", token=adm)["value"])
    o = next(x for x in orders if not x.get("deletedAt") and x.get("agreementUzs") and x.get("customer"))
    line = "UVONYX" if o.get("subcategory") == "UVONYX" else "UVIXPRINT"
    jobs = lambda: {j["name"]: j for j in api("/api/rip/jobs", token=adm)["jobs"]}
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        cx = await b.new_context(viewport={"width": 1440, "height": 1000}, timezone_id="Asia/Tashkent", accept_downloads=True)
        d = await cx.new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        await d.route("**/api/chat-avatars", lambda r: r.fulfill(json={"avatars": {"779001": J}, "pending": []}))
        await dlogin(d, "Administrator", "0000"); await nav(d, "RIP Arxiv"); await d.wait_for_timeout(1200)
        T = lambda k: d.locator(f"[data-testid={k}]")
        async def card(n): await d.locator("[data-testid=rip-card]", has_text=n).click(); await d.wait_for_timeout(300); await T("rip-link").click(); await d.wait_for_timeout(500)
        async def save(): await T("rip-picker-confirm").click(); await d.wait_for_timeout(900)
        await card("zal_oniks")
        await T("rip-note").fill("Zal devori"); await d.screenshot(path=OUT + "ri_pick.png"); await save(); await d.locator("[data-ask-line=UVONYX]").click(); await d.wait_for_timeout(900)
        j = jobs()["zal_oniks.prn"]
        ok("buyurtmasiz: yo'nalish va izoh saqlandi", j["line"] == "UVONYX" and j["note"] == "Zal devori" and not j["link"], j)
        ok("kartada belgi va izoh", await d.locator("[data-testid=rip-card] [data-rip-line=UVONYX]").count() == 1 and "Zal devori" in await d.locator("[data-testid=rip-card]", has_text="zal_oniks").inner_text())
        for n in ("panel1", "panel2"):
            await card(n); await d.locator("[data-testid=rip-picker] button:text-is('Hammasi')").click(); await T("rip-picker-search").fill(o["orderNumber"]); await d.wait_for_timeout(300); await T("rip-pick-order").first.click()
            ok(f"{n}: yo'nalish buyurtmadan qo'yildi", ("UVONYX" if line == "UVONYX" else "UVIX") in await T("rip-picker").locator("p").last.inner_text())
            await save()
        ok("buyurtmaga bog'landi", jobs()["panel1.prn"]["link"]["orderNumber"] == o["orderNumber"])
        await card("kovrik"); await T("rip-picker-tab-t").click(); await d.locator("[data-testid=rip-picker] button:text-is('Hammasi')").click(); await d.wait_for_timeout(700); await d.locator("[data-testid=rip-pick-chat]", has_text="Zarina").click(); await save()
        ok("belgi qo'yilmasa so'raydi, saqlamaydi", await T("rip-ask-line").count() == 1 and not jobs()["kovrik.prn"]["link"]); await d.screenshot(path=OUT + "ri_ask.png")
        await d.locator("[data-ask-line=UVIXPRINT]").click(); await d.wait_for_timeout(900)
        ok("javobdan keyin belgi bilan saqlandi", jobs()["kovrik.prn"]["line"] == "UVIXPRINT")
        ok("chatga bog'landi", jobs()["kovrik.prn"]["link"]["chatId"] == "779001")
        await card("kovrik"); ok("o'zgarish yo'q — saqlanmaydi", await T("rip-picker-confirm").is_disabled())
        await T("rip-line-change").click(); await d.locator("[data-ask-line=UVONYX]").click(); await d.wait_for_timeout(900)
        ok("yo'nalishni almashtirish, bog'lash joyida", jobs()["kovrik.prn"]["line"] == "UVONYX" and jobs()["kovrik.prn"]["link"])
        await card("panel1"); await T("rip-note").fill("Birinchi"); await save()
        j = jobs()["panel1.prn"]; ok("faqat izoh o'zgarsa bog'lash joyida", j["note"] == "Birinchi" and j["link"]["orderNumber"] == o["orderNumber"])
        await T("rip-lines").locator("[data-line=UVONYX]").click(); await d.wait_for_timeout(300)
        ok("UVONYX filtri", "zal_oniks" in " ".join(await T("rip-card").all_inner_texts()) and "brak_ish" not in " ".join(await T("rip-card").all_inner_texts()) and await T("rip-pill-ln").count() == 1)
        await d.screenshot(path=OUT + "ri_onyx.png")
        await T("rip-pill-ln").click(); await d.wait_for_timeout(300); await d.screenshot(path=OUT + "ri_all.png")
        api("/api/rip/jobs-many", {"ids": [jobs()['brak_ish.prn']['id']], "link": {"kind": "chat", "chatId": "779001", "chatName": "Zarina"}}, adm, "PUT")
        await T("rip-excel").click(); await d.wait_for_timeout(200); await d.screenshot(path=OUT + "ri_menu.png")
        async with d.expect_download() as dl: await d.locator("[data-excel=linked]").click()
        f = OUT + "ri.xlsx"; await (await dl.value).save_as(f)
        import openpyxl
        ws = openpyxl.load_workbook(f).active
        rows = [[c.value for c in r] for r in ws.iter_rows()]
        names = [r[2] for r in rows]
        ok("Excel: faqat bog'langanlar, ustunlar joyida", "zal_oniks.prn" not in names and {"panel1.prn", "panel2.prn", "kovrik.prn"} <= set(names) and rows[0][3] == "Mijoz" and rows[0][4].startswith("Buyurtma summasi"), rows)
        by = {r[2]: r for r in rows}
        ok("Excel: summa bir marta", by["panel1.prn"][4] == o["agreementUzs"] and by["panel2.prn"][4] == "shu buyurtma" and by["kovrik.prn"][4] == "—", rows)
        ok("Excel: sana o'zgarmadi, izoh bor", by["panel1.prn"][5].strftime("%H:%M") == "10:07" and by["panel1.prn"][11] == "Birinchi")
        import zipfile
        imgs = zipfile.ZipFile(f).read("xl/drawings/drawing1.xml").decode().count("<xdr:pic>")
        ok("Excel: ish rasmi va avatarlar", imgs == 5, imgs)
        dx = zipfile.ZipFile(f).read("xl/drawings/drawing1.xml").decode()
        ok("Excel: rasmlar katakka bog'langan (filtrda ustma-ust tushmaydi)", dx.count('<xdr:twoCellAnchor editAs="twoCell"') == 5 and "oneCellAnchor" not in dx and all(a == b for a, b in re.findall(r"<xdr:from>.*?<xdr:row>(\d+)</xdr:row>.*?<xdr:to>.*?<xdr:row>(\d+)</xdr:row>", dx)), dx[:600])
        # Rasmi yo'q fayllar ketma-ket, mijozi bir xil: avatar o'z mijoziniki bo'lib qoladi (exceljs ketma-ket bir xil rasmni adashtirardi)
        await d.reload(); await d.wait_for_timeout(2500)
        if not await T("rip-excel").count(): await nav(d, "RIP Arxiv"); await d.wait_for_timeout(1200)
        await T("rip-excel").click()
        async with d.expect_download() as dl: await d.locator("[data-excel=linked]").click()
        await (await dl.value).save_as(OUT + "ri4.xlsx")
        z = zipfile.ZipFile(OUT + "ri4.xlsx"); dx = z.read("xl/drawings/drawing1.xml").decode(); rel = dict(re.findall(r'Id="(rId\d+)"[^>]*Target="\.\./([^"]+)"', z.read("xl/drawings/_rels/drawing1.xml.rels").decode()))
        nm = {i: r[2].value for i, r in enumerate(openpyxl.load_workbook(OUT + "ri4.xlsx").active.iter_rows())}
        av = {nm[int(r)]: z.read("xl/" + rel[i]) for c, r, i in re.findall(r"<xdr:from><xdr:col>(\d+)</xdr:col>.*?<xdr:row>(\d+)</xdr:row>.*?r:embed=\"(rId\d+)\"", dx) if c == "3"}
        ok("Excel: rasmsiz ketma-ket fayllarda avatar o'z mijoziniki", set(av) == {"panel1.prn", "panel2.prn", "kovrik.prn", "brak_ish.prn"} and av["kovrik.prn"] == av["brak_ish.prn"] != av["panel2.prn"] == av["panel1.prn"], {k: len(v) for k, v in av.items()})
        await T("rip-excel").click()
        async with d.expect_download() as dl: await d.locator("[data-excel=all]").click()
        await (await dl.value).save_as(OUT + "ri2.xlsx")
        ok("Excel: hammasi — bog'lanmagani ham", "zal_oniks.prn" in [r[2].value for r in openpyxl.load_workbook(OUT + "ri2.xlsx").active.iter_rows()])
        tr = json.loads((api("/api/kv/uvix:transfers", token=adm) or {}).get("value") or "[]")
        dbset("uvix:transfers", [{"id": "hx1", "kind": "income", "date": day, "to": {"line": "UVIXPRINT", "type": "naqd"}, "amount": 330000, "note": "", "createdAt": now.strftime("%Y-%m-%dT%H:%M:%S.000Z")}, {"id": "hx2", "kind": "income", "date": day, "to": {"line": "UVIXPRINT", "type": "naqd"}, "amount": 210000, "note": "egasi noma'lum", "createdAt": now.strftime("%Y-%m-%dT%H:%M:%S.000Z")}] + tr)
        api("/api/collect/hold", {"src": "cash", "id": "hx1", "chat": {"id": "779001", "name": "Zarina"}}, adm, "PUT")
        await T("rip-excel").click(); await d.wait_for_timeout(200)
        ok("RIP Excel menyusi: eski «Mijozlar va to'lovlari» endi Pulda", await d.locator("[data-excel]").count() == 2)
        # Pul → Kirimlar → ⋯ → «Akkauntlar va PRN»: akkaunt asos, hamma puli va PRN'i bitta joyda
        await d.reload(); await d.wait_for_timeout(2000); await nav(d, "Pul"); await d.wait_for_timeout(900)
        await d.locator("[role=tab][data-tab=in]").click(); await d.wait_for_timeout(900)
        ai = d.locator("[data-testid=an-in]"); await ai.locator("[data-testid=an-more]").click(); await d.wait_for_timeout(200); await d.screenshot(path=OUT + "ri_menu2.png")
        async with d.expect_download() as dl: await ai.locator("[data-testid=an-excel-acc]").click()
        fn = (await dl.value).suggested_filename; await (await dl.value).save_as(OUT + "ri3.xlsx")
        ok("Akkauntlar Excel'i yuklandi", fn == f"akkauntlar-{day[:7]}.xlsx", fn)
        wf, wv = openpyxl.load_workbook(OUT + "ri3.xlsx"), openpyxl.load_workbook(OUT + "ri3.xlsx", data_only=True)
        A, B, C_ = [[[c.value for c in r] for r in wv[n].iter_rows()] for n in ("Akkauntlar", "Puli bog'lanmagan PRN", "PRNi yo'q pul")]
        paid = sum(x["amount"] for x in o.get("payments", []) if not x.get("deletedAt"))
        mine = next(r for r in A if r[1] == o["orderNumber"])
        ok("Akkauntlar: ish narxi va to'langani, PRN'lari ochiladi", mine[5] == o["agreementUzs"] and mine[6] == paid and {"panel1.prn", "panel2.prn", "kovrik.prn"} <= {r[0] for r in A}, A)
        ok("Akkauntlar: buyurtmasiz bog'langan pul akkauntining ostida", [r[6] for r in A if r[8] == "Buyurtmasi hali ochilmagan"] == [330000], A)
        jr = next(r for r in A if str(r[0]).startswith("Jami: "))
        ok("Akkauntlar: jamlar formula, natijasi saqlangan", all(c.data_type == "f" for c in [wf["Akkauntlar"].cell(A.index(jr) + 1, k) for k in (5, 6, 7, 8)]) and jr[6] == sum(r[6] for r in A if r[2] and isinstance(r[6], (int, float)) and r[4] is None), jr)
        ok("Bog'lanmagan PRN va egasi noma'lum kirim alohida varaqda", "zal_oniks.prn" in [r[0] for r in B] and "zal_oniks.prn" not in [r[0] for r in A] and [r[2] for r in C_ if str(r[3]).startswith("egasi noma'lum")] == [210000], [B, C_])
        await b.close(); b = await p.chromium.launch()
        m = await (await b.new_context(viewport={"width": 390, "height": 844}, timezone_id="Asia/Tashkent", is_mobile=True, has_touch=True)).new_page(); m.on("pageerror", lambda e: errs.append("M:" + str(e)))
        await mob_login(m, "Administrator", "0000"); await m.locator(".uvix-bottomnav [data-tab=__more]").click(); await m.wait_for_timeout(700); await m.locator("[data-tile=rip]").click(); await m.wait_for_timeout(1300)
        await m.locator("[data-testid=rip-row]", has_text="zal_oniks").click(); await m.wait_for_timeout(400); await m.locator("[data-testid=rip-link]").click(); await m.wait_for_timeout(600)
        ok("telefon: oyna sig'adi, «Saqlash» ko'rinadi", await m.evaluate("(()=>{const r=document.querySelector('[data-testid=rip-picker-confirm]').getBoundingClientRect();return r.bottom<=innerHeight&&r.right<=innerWidth})()"))
        await m.screenshot(path=OUT + "ri_mob.png")
        await b.close()
    ok("JS xatosi yo'q", not errs, errs)
    finish()

asyncio.run(main())
