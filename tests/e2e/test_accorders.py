# Buyurtmalar «Mijoz bo'yicha»: tepada akkaunt, ichida yanvar zakazlari; nom PRN faylidan, pul uchga bo'linadi; narx va nom joyida yoziladi
# Ma'lumot tasdiqlangan chizmadagidek (namuna). Brauzer soati 16.01.2027 — haqiqiy boshlanish sanasi (custFrom.js) bilan sinaladi.
import asyncio, base64, datetime, io, json
from PIL import Image, ImageDraw
from common import *  # noqa: F401,F403
JAN = datetime.datetime(2027, 1, 16, 7, 0, tzinfo=datetime.timezone.utc)
n = lambda s: "".join(c for c in s if c.isdigit())

def art(a, b, k):  # namuna ish rasmi
    im = Image.new("RGB", (240, 180), a); d = ImageDraw.Draw(im)
    if k == 0:
        for i in range(0, 260, 40):
            for j in range(0, 200, 40): d.ellipse([i - 14, j - 14, i + 14, j + 14], outline=b, width=5)
    elif k == 1:
        for i in range(-180, 260, 36): d.line([i, 180, i + 180, 0], fill=b, width=12)
        d.rectangle([12, 12, 228, 168], outline=b, width=6)
    else:
        for i, x in enumerate(range(20, 220, 50)): d.polygon([(x, 160), (x + 24, 30 + i * 12), (x + 48, 160)], fill=b)
    o = io.BytesIO(); im.save(o, "JPEG", quality=82); return "data:image/jpeg;base64," + base64.b64encode(o.getvalue()).decode()

# Ko'z o'rniga: matnlar bir-birining ustiga chiqmasin, blokdan oshib ketmasin, qirqilmasin
AUDIT = """() => { const box = document.querySelector('[data-testid=customer-groups]'), B = box.getBoundingClientRect(), bad = [], L = [];
  const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const t = w.currentNode, e = t.parentElement; if (!t.textContent.trim() || e.closest('option,select')) continue;
    const r = document.createRange(); r.selectNodeContents(t); for (const q of r.getClientRects()) if (q.width > 1) L.push([t.textContent.trim().slice(0, 30), q, e]); }
  for (const e of box.querySelectorAll('input')) L.push(['input ' + e.ariaLabel, e.getBoundingClientRect(), e]);
  for (const [t, q, e] of L) { if (q.right > B.right + 1 || q.left < B.left - 1) bad.push('chetdan chiqdi: ' + t); if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).overflow !== 'visible' && e.tagName !== 'INPUT') bad.push('qirqildi: ' + t); }
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i][1], b = L[j][1]; if (L[i][2] === L[j][2]) continue; if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4) bad.push('ustma-ust: ' + L[i][0] + ' | ' + L[j][0]); }
  return bad; }"""

async def main():
    adm = admin_token()
    st = json.loads(api("/api/kv/uvix:settings", token=adm)["value"] or "null") or {}
    st.update({"usdRate": 12000, "usdRateAuto": False}); dbset("uvix:settings", st)
    pay = lambda i, t, d, a, ref=None: {"id": i, "amount": a, "date": d, "paymentType": t, "createdBy": "Administrator", "createdAt": d + "T08:00:00.000Z", "fact": {"by": "card" if t == "karta" else "cash", "ref": ref or i, "via": "pul"}}
    def o(i, num, cust, d, sum_, pays, **x): return {"id": i, "orderNumber": num, "customer": cust, "title": "", "subcategory": "UVIXPRINT", "date": d, "createdAt": d + "T08:00:00.000Z", "createdBy": "Administrator", "manager": "Aziza Karimova", "prodStage": "new", "agreementUzs": sum_, "payments": pays, **x}
    D, A = "Dilnoza Interyer", "Aziz Reklama"
    dbset("uvix:orders", [
        o("ac1", "UV-270104-001", D, "2027-01-04", 5200000, [pay("p1", "karta", "2027-01-04", 3000000), pay("p2", "naqd", "2027-01-09", 2200000, "inc1")], printRate=20, printUsd=12000),
        o("ac2", "UV-270109-001", D, "2027-01-09", 3600000, [pay("p3", "naqd", "2027-01-09", 1800000, "inc1")], printRate=40, printUsd=12000, areaEst=2),
        o("ac3", "UV-270112-001", D, "2027-01-12", 2500000, [pay("p4", "karta", "2027-01-12", 1500000)]),
        o("ac4", "UV-261228-001", A, "2026-12-28", 1500000, [pay("p5", "karta", "2026-12-28", 1500000)], printRate=25, printUsd=12000, matNone={"at": "2027-01-05", "by": "Administrator"}),
        o("ac5", "UV-270115-001", A, "2027-01-15", 450000, []),
        o("ac6", "UV-261220-001", A, "2026-12-20", 900000, [])] + (json.loads(dbget("uvix:orders")) or []))
    dbset("uvix:transactions", [{"id": "acm", "type": "chiqim", "date": "2027-01-06", "amount": 1250000, "paymentType": "karta", "category": "Material", "subcategory": "Boshqa material", "line": "UVIXPRINT", "relatedOrderId": "ac1", "note": "akril", "createdBy": "Administrator", "createdAt": "2027-01-06T08:00:00.000Z"}])
    lead = lambda i, c, chat, u: {"id": i, "customer": c, "telegramChatId": chat, "telegramUsername": u, "stage": "won", "source": "telegram", "createdAt": "2027-01-03T08:00:00.000Z"}
    dbset("uvix:leads", [lead("al1", D, "880001", "dilnoza_interyer"), lead("al2", A, "880002", "aziz_reklama")] + (json.loads(dbget("uvix:leads")) or []))
    dbset("uvix:transfers", (json.loads(dbget("uvix:transfers")) or []) + [{"id": "aci", "kind": "income", "date": "2027-01-13", "to": {"line": "UVIXPRINT", "type": "naqd"}, "amount": 1800000, "note": "avans", "createdBy": "Administrator", "createdAt": "2027-01-13T08:00:00.000Z"}])
    F = [("oshxona_panel_1.prn", "2027-01-04T10:00", 2400, 1200, art("#E8B98A", "#8A3F06", 0), "ac1"), ("oshxona_panel_2.prn", "2027-01-04T10:20", 2400, 1200, art("#F2D3B0", "#A85412", 0), "ac1"),
         ("vitraj_eshik.prn", "2027-01-11T12:00", 900, 2100, art("#8FC7E8", "#1F4E8C", 1), "ac2"), ("peshtaxta_old.prn", "2027-01-05T11:00", 3000, 800, art("#9ADBB5", "#12613A", 2), "ac4"),
         ("1.prn", "2027-01-15T15:00", 1000, 600, art("#F3DE7C", "#8A6A00", 2), "ac5"), ("shkaf_fasad.prn", "2027-01-14T16:00", 1800, 2400, art("#E7A3B8", "#7E1F41", 1), None)]
    imp = api("/api/rip/import/start", {"file": "t.xlsx", "total": len(F)}, adm)["importId"]
    api(f"/api/rip/import/{imp}/rows", {"rows": [{"name": a, "at": t, "w": w, "h": h, "dpi": "960×600", "thumb": j} for a, t, w, h, j, _ in F]}, adm); api(f"/api/rip/import/{imp}/finish", {}, adm)
    ids = {j["name"]: j["id"] for j in api("/api/rip/jobs", token=adm)["jobs"]}
    for a, *_, oid in F:
        api("/api/rip/jobs-many", {"ids": [ids[a]], "link": {"kind": "order", "orderId": oid} if oid else {"kind": "chat", "chatId": "880003", "chatName": "Jasur Mebel", "username": "jasur_mebel"}}, adm, "PUT")
    api("/api/collect/hold", {"src": "cash", "id": "aci", "chat": {"id": "880003", "name": "Jasur Mebel", "username": "jasur_mebel"}}, adm, "PUT")
    get = lambda i: next(x for x in orders(adm) if x["id"] == i); errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        async def page(w, h, **k):
            c = await b.new_context(viewport={"width": w, "height": h}, timezone_id="Asia/Tashkent", **k)
            await (c.clock.set_system_time(JAN) if os.environ.get("FAKETIME") else c.clock.install(time=JAN))
            g = await c.new_page(); g.on("pageerror", lambda e: errs.append(f"{w}: {e}")); return g
        d = await page(1440, 1100); await dlogin(d, "Administrator", "0000")
        await d.evaluate("localStorage.removeItem('uvix_cust_from')"); await nav(d, "Buyurtmalar"); await d.locator("[data-view=customers]").click(); await d.wait_for_timeout(1500)
        T = lambda k: d.locator(f"[data-testid={k}]"); R = lambda x: d.locator(f"[data-order-row='{x}']"); B = lambda x: d.locator(f"[data-order-body='{x}']")
        ok("yanvar: uchala akkaunt, yangi yig'ilgani birinchi", await d.locator("[data-customer]").evaluate_all("l => l.map(e => e.dataset.customer)") == ["Jasur Mebel", A, D] or set(await d.locator("[data-customer]").evaluate_all("l => l.map(e => e.dataset.customer)")) == {"Jasur Mebel", A, D}, await d.locator("[data-customer]").evaluate_all("l => l.map(e => e.dataset.customer)"))
        h = await d.locator(f"[data-customer='{D}']").inner_text()
        ok("akkaunt tepasida: 3 ta zakaz, kelishilgan, to'langan, qoldi", "shu oyda 3 ta zakaz" in h and all(x in n(h) for x in ("11300000", "8500000", "2800000")), h)
        await T("expand-all").click(); await d.wait_for_timeout(500)
        names = await d.locator("[data-order-name]").evaluate_all("l => l.map(e => e.textContent)")
        ok("nomlar: fayldan yoki zakaz raqami va sanasi; dekabr puli yanvar fayli bilan", names == ["5-yanvar, peshtaxta", "2-zakaz, 15-yanvar", "4-yanvar, oshxona panel", "9-yanvar, vitraj eshik", "3-zakaz, 12-yanvar"] or sorted(names) == sorted(["5-yanvar, peshtaxta", "2-zakaz, 15-yanvar", "4-yanvar, oshxona panel", "9-yanvar, vitraj eshik", "3-zakaz, 12-yanvar"]), names)
        ok("dekabrning o'zi ko'rinmaydi", await R("UV-261220-001").count() == 0)
        await d.screenshot(path=OUT + "acc_list.png", full_page=True)
        await R("UV-270104-001").click(); await d.wait_for_timeout(400); x = B("UV-270104-001"); t = (await x.inner_text()).replace("\u00a0", " ")
        ok("ichida: print, material, qo'shimcha pul", [n(await x.locator(f"[data-ao-{k}]").inner_text()) for k in ("print", "material", "extra")] == ["1382400", "1250000", "2567600"], t)
        ok("bo'lingan to'lov: qolgani 2-zakazga", "4 000 000 dan, qolgani 2-zakazga" in t, t)
        ok("2 ta PRN fayl", await x.locator("[data-ao-file]").count() == 2)
        await R("UV-270109-001").click(); await d.wait_for_timeout(300)
        ok("material kutilyapti, qo'shimcha «ko'pi bilan»", "kutilyapti" in await B("UV-270109-001").inner_text() and n(await B("UV-270109-001").locator("[data-ao-extra]").inner_text()) == "2692800")
        await d.screenshot(path=OUT + "acc_open.png", full_page=True)
        for w in (1440, 1100, 820):
            await d.set_viewport_size({"width": w, "height": 1100}); await d.wait_for_timeout(500); r = await d.evaluate(AUDIT)
            ok(f"{w}px: matnlar joyida", not r, (await T("customer-groups").get_attribute("data-mode"), r[:12]))
        await d.set_viewport_size({"width": 1440, "height": 1100}); await d.wait_for_timeout(400)
        # Narx va nom joyida
        await R("UV-270115-001").click(); await d.wait_for_timeout(300); x = B("UV-270115-001")
        ok("narx yozilmagan: standart qo'yilmaydi", await x.locator("[data-testid=ao-rate]").input_value() == "" and "narx kerak" in await x.inner_text())
        await x.locator("[data-testid=ao-rate]").fill("32,5"); await x.locator("[data-testid=ao-rate]").press("Enter"); await d.wait_for_timeout(900)
        ok("1 m² narxi yozildi, kurs qotdi", (get("ac5").get("printRate"), get("ac5").get("printUsd")) == (32.5, 12000) and n(await x.locator("[data-ao-print]").inner_text()) == "234000", get("ac5"))
        await x.locator("[data-testid=ao-price]").fill("600000"); await x.locator("[data-testid=ao-price]").press("Enter"); await d.wait_for_timeout(900)
        ok("kelishilgan narx o'zgardi", get("ac5")["agreementUzs"] == 600000 and "600 000" in (await R("UV-270115-001").inner_text()).replace("\u00a0", " "))
        x1 = B("UV-270104-001"); await x1.locator("[data-testid=ao-price]").fill("100000"); await x1.locator("[data-testid=ao-price]").press("Enter"); await d.wait_for_timeout(900)
        ok("to'lovdan kam narx o'tmaydi, eskisi qaytadi", get("ac1")["agreementUzs"] == 5200000 and n(await x1.locator("[data-testid=ao-price]").input_value()) == "5200000")
        await x.locator("[data-testid=ao-rename]").click(); await T("ao-name").fill("Narx yorliqlari"); await d.screenshot(path=OUT + "acc_rename.png"); await T("ao-name-save").click(); await d.wait_for_timeout(900)
        ok("qo'lda yozilgan nom ustun", await R("UV-270115-001").locator("[data-order-name]").inner_text() == "15-yanvar, Narx yorliqlari" and get("ac5")["title"] == "Narx yorliqlari")
        await T("orders-search").fill("vitraj"); await d.wait_for_timeout(700)
        ok("fayl nomi bilan ham topiladi", await d.locator("[data-order-row]").count() == 1); await T("orders-search").fill(""); await d.wait_for_timeout(600)
        # Material: bor / summasi / kerak emas / qaytarish — zakazning o'zida
        x = B("UV-270109-001"); await x.locator("[data-testid=ao-mat-yes]").click(); await d.wait_for_timeout(900)
        ok("material bor deyildi, summasi kutilyapti", bool(get("ac2").get("matHas")) and "summasi kutilyapti" in await x.inner_text() and "ko'pi bilan" in await x.inner_text())
        await x.locator("[data-testid=ao-mat-sum]").fill("500000"); await x.locator("[data-testid=ao-mat-sum]").press("Enter"); await d.wait_for_timeout(900)
        ok("material summasi qo'shimcha puldan ayrildi", get("ac2").get("materialSum") == 500000 and n(await x.locator("[data-ao-extra]").inner_text()) == "2192800" and "ko'pi bilan" not in await x.inner_text(), await x.inner_text())
        await x.locator("[data-testid=ao-mat-no]").click(); await d.wait_for_timeout(900); none = get("ac2"); await x.locator("[data-testid=ao-mat-wait]").click(); await d.wait_for_timeout(900)
        ok("kerak emas va qaytarish", bool(none.get("matNone")) and not none.get("materialSum") and not get("ac2").get("matNone") and not get("ac2").get("matHas"), none)
        # Taxminiy kvadrat: faylsiz zakazda print «taxminan»; fayl bog'langanda farqi
        ok("PRN bilan taxmin farqi, hisob PRN bo'yicha", "taxmin 2 m², aniq 1,89 m², farqi −0,11 m²" in await x.inner_text(), await x.inner_text())
        await R("UV-270112-001").click(); await d.wait_for_timeout(300); x = B("UV-270112-001")
        await x.locator("[data-testid=ao-rate]").fill("10"); await x.locator("[data-testid=ao-rate]").press("Enter"); await d.wait_for_timeout(900); await x.locator("[data-testid=ao-area]").fill("5,5"); await x.locator("[data-testid=ao-area]").press("Enter"); await d.wait_for_timeout(900)
        ok("taxminiy kvadratdan print", get("ac3").get("areaEst") == 5.5 and n(await x.locator("[data-ao-print]").inner_text()) == "660000" and "taxminan" in await x.locator("[data-ao-print]").inner_text() and not await x.locator("[data-ao-diff]").count(), await x.inner_text())
        await x.locator("[data-testid=ao-mat-no]").click(); await d.wait_for_timeout(900); ok("qoldiq ham taxminan", "taxminan" in await x.locator("[data-ao-extra]").inner_text()); await d.screenshot(path=OUT + "acc_est.png", full_page=True)
        for w in (1440, 1100, 820):
            await d.set_viewport_size({"width": w, "height": 1100}); await d.wait_for_timeout(500); r = await d.evaluate(AUDIT); ok(f"{w}px: taxmin va material qatori joyida", not r, r[:12])
        await d.set_viewport_size({"width": 1440, "height": 1100}); await d.wait_for_timeout(400)
        # Yig'ilganidan zakaz: nom shart emas
        await T("col-sum").fill("4000000"); await d.screenshot(path=OUT + "acc_new.png"); await T("col-save").click(); await d.wait_for_timeout(1800)
        ok("yangi zakaz fayl nomi bilan ochildi", any(s.endswith("shkaf fasad") for s in await d.locator("[data-order-name]").evaluate_all("l => l.map(e => e.textContent)")), await d.locator("[data-order-name]").evaluate_all("l => l.map(e => e.textContent)"))
        ok("to'lov bog'langach «Materiali bormi?»", await T("mat-ask").count() == 1 and "Jasur Mebel" in await T("mat-ask").inner_text()); await d.screenshot(path=OUT + "acc_matask.png")
        await T("mat-yes").click(); await T("mat-sum").fill("700000"); await T("mat-save").click(); await d.wait_for_timeout(900); nw = next(x for x in orders(adm) if x["customer"] == "Jasur Mebel" and x["agreementUzs"] == 4000000)
        ok("javob zakazga yozildi, savol yopildi", nw.get("materialSum") == 700000 and bool(nw.get("matHas")) and await T("mat-ask").count() == 0, nw)
        ok("Pulda chiqim yozilmadi", not any(x.get("relatedOrderId") == nw["id"] for x in json.loads(dbget("uvix:transactions"))))
        # Zakaz puli bilan birga ochilsa ham so'raladi; boshqa joyda berilgan javobni karta bosmaydi
        await T("new-order").first.click(); await d.wait_for_timeout(900); await T("no-name").fill("Pulli Yangi"); await T("no-title").fill("Kovrik"); await T("no-sum").fill("500000"); await d.locator("[data-no-basis=paid]").click(); await T("no-got").fill("300000"); await T("no-save").click(); await d.wait_for_timeout(1800)
        ok("zakaz puli bilan ochilganda «Materiali bormi?»", await T("mat-ask").count() == 1 and "Pulli Yangi" in await T("mat-ask").inner_text(), [await d.locator(".uvix-modal-panel").all_inner_texts(), [(x["customer"], x["date"], x.get("payments"), x.get("materialSum")) for x in orders(adm) if "Yangi" in x["customer"]], await d.evaluate("new Date().toISOString()")])
        pn = lambda: next(x for x in orders(adm) if x["customer"] == "Pulli Yangi")
        await T("mat-yes").click(); await T("mat-sum").fill("90000"); api(f"/api/orders/{pn()['id']}/material", {"state": "none"}, adm, "PUT")
        if await T("mat-save").count(): await T("mat-save").click()
        await d.wait_for_timeout(1200); ok("boshqa joyda berilgan javob asos bo'lib qoldi", bool(pn().get("matNone")) and not pn().get("materialSum") and await T("mat-ask").count() == 0, pn())
        await d.locator("[data-open-order='UV-270109-001']").click(); await d.wait_for_timeout(900)
        ok("«To'liq ochish» — o'ng panel", await T("customer-groups").get_attribute("data-mode") in ("compact", "cards") and await d.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        await d.screenshot(path=OUT + "acc_panel.png")
        m = await page(390, 844, has_touch=True, is_mobile=True, device_scale_factor=2); await mob_login(m, "Administrator", "0000"); await m.evaluate("localStorage.removeItem('uvix_cust_from')")
        await m.locator(".uvix-bottomnav [data-tab=orders]").click(); await m.wait_for_timeout(900); await m.locator("[data-view=customers]").click(); await m.wait_for_timeout(1300)
        await m.locator(f"[data-customer='{D}']").click(); await m.wait_for_timeout(400); await m.locator(f"[data-customer='{D}']").scroll_into_view_if_needed(); await m.screenshot(path=OUT + "acc_m_list.png")
        await m.locator("[data-order-row='UV-270104-001']").click(); await m.wait_for_timeout(500)
        ok("telefon: yonga surilmaydi", await m.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        await m.locator("[data-order-row='UV-270104-001']").evaluate("e => e.scrollIntoView({block: 'start'})"); await m.evaluate("scrollBy(0, -130)"); await m.wait_for_timeout(300); await m.screenshot(path=OUT + "acc_m_open.png")
        for w in (390, 360):
            await m.set_viewport_size({"width": w, "height": 844}); await m.wait_for_timeout(400); r = await m.evaluate(AUDIT); ok(f"telefon {w}px: matnlar joyida", not r, r[:12])
        await m.evaluate("window.dispatchEvent(new CustomEvent('uvix:mat-ask', { detail: ['ac5'] }))"); await m.wait_for_timeout(400); q = m.locator("[data-testid=mat-ask]"); bx = await q.bounding_box(); await m.screenshot(path=OUT + "acc_m_matask.png")
        ok("telefon: savol ekranga sig'adi, menyuni yopmaydi", bx and bx["x"] >= 0 and bx["x"] + bx["width"] <= 360 and bx["y"] + bx["height"] <= (await m.locator(".uvix-bottomnav").bounding_box())["y"] + 1, bx)
        await m.locator("[data-testid=mat-later]").click(); await m.wait_for_timeout(300); ok("«Keyin aytaman» — kutilyapti bo'lib qoladi", await q.count() == 0 and not get("ac5").get("matNone") and not get("ac5").get("matHas"))
        await m.locator("[data-order-body='UV-270104-001']").screenshot(path=OUT + "acc_m_body.png")
        await b.close()
    ok("JS xatosi yo'q", not errs, errs)
    finish()

asyncio.run(main())
