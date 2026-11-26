# 142-eskiz: CRM → buyurtma bitta tugma (va doskada ish bosqichiga sudrash), Buyurtmalar «Oddiy» (standart) /
# «Batafsil» ko'rinishi — har xodimning o'zi uchun; «Xarajat» va «Foyda» buyurtmaga bog'langan rasxodlardan
import asyncio, datetime, json
from common import *  # noqa: F401,F403

now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
LEADS = [
    {"id": "ov_l1", "customer": "Tugma Mijoz", "phone": "+998901234500", "jobTitle": "Lightbox", "stage": "negotiation", "source": "telegram", "line": "UVIXPRINT", "createdAt": now, "createdBy": "Administrator", "manager": "Aziza Karimova"},
    {"id": "ov_l2", "customer": "Sudrash Mijoz", "phone": "+998901234501", "stage": "new", "source": "telegram", "line": "UVIXPRINT", "createdAt": now, "createdBy": "Administrator"},
]

async def heads(pg):
    return [x.strip() for x in await pg.locator("[data-testid=orders-card] table thead th").all_inner_texts()]

async def main():
    adm = admin_token()
    r = api("/api/kv/uvix:leads", token=adm)
    dbset("uvix:leads", LEADS + (json.loads(r["value"]) if r.get("value") else []))
    os_ = orders(adm)
    o = [x for x in os_ if x.get("orderNumber") == "UV-261012-001"][0]
    r = api("/api/kv/uvix:transactions", token=adm)
    txs = json.loads(r["value"]) if r.get("value") else []
    dbset("uvix:transactions", [
        {"id": "ovt1", "type": "chiqim", "date": o["date"], "amount": 300000, "paymentType": "naqd", "category": "Material", "subcategory": "Akril", "relatedOrderId": o["id"], "note": "test"},
        {"id": "ovt2", "type": "chiqim", "date": o["date"], "amount": 50000, "paymentType": "naqd", "category": "Transport", "relatedOrderId": o["id"], "note": "test"},
        *txs])
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append("D:" + str(e)))
        await dlogin(d, "Administrator", "0000")
        # ---------- CRM: «Buyurtmaga» tugmasi ----------
        await nav(d, "CRM"); await d.wait_for_timeout(1200)
        card = d.locator("[data-lead=ov_l1]").first
        ok("lid kartasida «Buyurtmaga» tugmasi", await card.locator("[data-testid=lead-to-order]").count() == 1)
        await card.locator("[data-testid=lead-to-order]").click(); await d.wait_for_timeout(900)
        sh = d.locator("[data-testid=quote-sheet2]")
        ok("tugma → Smeta / Buyurtma oynasi shu lid bilan", await sh.count() == 1 and "Tugma Mijoz" in await sh.inner_text())
        await d.screenshot(path=OUT + "ov_crm_btn.png")
        await d.locator("[data-testid=qs-close]").first.click(); await d.wait_for_timeout(500)
        # Doskada ish bosqichiga sudrash — lid ko'chmaydi, oyna ochiladi
        src = d.locator("[data-lead=ov_l2]").first
        await src.drag_to(d.locator("[data-stage=design]").first); await d.wait_for_timeout(900)
        ok("buyurtmasiz lidni «Jarayonda»ga sudrash → oyna ochiladi", await d.locator("[data-testid=quote-sheet2]").count() == 1 and "Sudrash Mijoz" in await d.locator("[data-testid=quote-sheet2]").inner_text())
        lst = json.loads(api("/api/kv/uvix:leads", token=adm)["value"])
        ok("lid bosqichi o'zgarmadi (buyurtmasiz ish bosqichi yo'q)", [l for l in lst if l["id"] == "ov_l2"][0]["stage"] == "new")
        await d.locator("[data-testid=qs-close]").first.click(); await d.wait_for_timeout(500)
        # ---------- Buyurtmalar: «Oddiy» standart ----------
        await nav(d, "Buyurtmalar"); await d.wait_for_timeout(1000)
        await d.locator("[data-view=list]").first.click(); await d.wait_for_timeout(600)
        h = await heads(d)
        ok("Oddiy: Holat, Material, Xarajat, Foyda ustunlari yo'q", not any(x in h for x in ["Holat", "Material", "Xarajat", "Foyda"]), h)
        ok("Oddiy: Summa, To'langan, Qarz bor", any("Summa" in x for x in h) and "Qarz" in h and "To'langan" in h, h)
        ok("Oddiy: bosqich filtrlari yo'q", await d.locator("[data-stage-filter]").count() == 0)
        await d.screenshot(path=OUT + "ov_simple.png")
        # ---------- Sozlamalar: «Batafsil» ----------
        await nav(d, "Sozlamalar"); await d.locator("[data-section=korinish]").click(); await d.wait_for_timeout(700)
        c = d.locator("[data-testid=orders-view-card]")
        ok("Sozlamalar → Ko'rinish: «Buyurtmalar ko'rinishi»", await c.count() == 1 and await c.locator("[data-ovmode=simple][aria-pressed=true]").count() == 1)
        await c.locator("[data-ovmode=detailed]").click(); await d.wait_for_timeout(800)
        pr = api("/api/me/orders-view", token=adm)["prefs"]
        ok("serverda saqlandi: hammasi yoqilgan", pr == {"stages": True, "cost": True, "debt": True, "people": True, "line": True}, pr)
        await nav(d, "Buyurtmalar"); await d.wait_for_timeout(1000)
        await d.locator("[data-view=list]").first.click(); await d.wait_for_timeout(600)
        h = await heads(d)
        ok("Batafsil: Holat, Material, Xarajat, Foyda bor", all(x in h for x in ["Holat", "Material", "Xarajat", "Foyda"]), h)
        await d.locator("[data-testid=orders-search]").fill("UV-261012-001"); await d.wait_for_timeout(600)
        row = d.locator("[data-order='UV-261012-001']")
        cost = (await row.locator("[data-testid=order-cost]").inner_text()).replace(" ", " ")
        ok("xarajat: Material 300 000, Transport 50 000", "Material 300 000" in cost and "Transport 50 000" in cost, cost)
        prof = (await row.locator("[data-testid=order-profit]").inner_text()).replace(" ", " ").replace(" ", "")
        ok("foyda = summa − 350 000", prof == str(o["agreementUzs"] - 350000), (prof, o["agreementUzs"]))
        await d.screenshot(path=OUT + "ov_detailed.png")
        # Bitta qism o'chiriladi — «moslangan»
        await nav(d, "Sozlamalar"); await d.locator("[data-section=korinish]").click(); await d.wait_for_timeout(500)
        await d.locator("[data-ovflag=cost]").click(); await d.wait_for_timeout(600)
        ok("bitta qism o'chirildi — rejim tugmalari belgilanmagan", await d.locator("[data-ovmode][aria-pressed=true]").count() == 0)
        await b.close()
        # ---------- Boshqa xodim — o'zining «Oddiy»si ----------
        b = await p.chromium.launch()
        op = await (await b.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Asia/Tashkent")).new_page(); op.on("pageerror", lambda e: errs.append("O:" + str(e)))
        await dlogin(op, "Aziza Karimova", "1234")
        await nav(op, "Buyurtmalar"); await op.wait_for_timeout(1000)
        await op.locator("[data-view=list]").first.click(); await op.wait_for_timeout(600)
        h = await heads(op)
        ok("operator: rahbarning sozlamasi ta'sir qilmaydi (Oddiy)", "Holat" not in h and "Xarajat" not in h, h)
        await b.close()
        # ---------- Telefon ----------
        b = await p.chromium.launch()
        m = await (await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id="Asia/Tashkent")).new_page(); m.on("pageerror", lambda e: errs.append("M:" + str(e)))
        await mob_login(m, "Aziza Karimova", "1234"); await m.wait_for_timeout(1500)
        await nav(m, "Buyurtmalar"); await m.wait_for_timeout(1000)
        if await m.locator("[data-view=list]").count(): await m.locator("[data-view=list]").first.click(); await m.wait_for_timeout(600)
        ok("telefon Oddiy: buyurtma qatorlarida bosqich belgisi yo'q", await m.locator("[data-stage]").count() == 0)
        ok("telefon: gorizontal aylantirish yo'q", await m.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        await m.screenshot(path=OUT + "ov_phone.png")
        await b.close()
    ok("JS xatolar yo'q", not errs, errs)
    finish()

asyncio.run(main())
