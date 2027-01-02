# Ishlarni vaqtida yopish: o'tgan oy ro'yxati, yopilgan kun o'z oyiga, CRM bosqichi = buyurtma holati, qaytarish
import asyncio, json
from common import *  # noqa: F401,F403
P = lambda d, a=1000000: [{"id": "p" + d + str(a), "amount": a, "date": d, "paymentType": "naqd"}]
def o(i, n, pays, st, d="2026-09-10"): return {"id": i, "leadId": "c" + i, "orderNumber": f"UV-2609{i}", "date": d, "customer": n, "subcategory": "UVIXPRINT", "title": f"Ish {i}", "agreementUzs": 1000000, "payments": pays, "createdBy": "Administrator", "createdAt": d + "T07:00:00Z", "prodStage": st, "prodAt": d + "T07:00:00Z", **({"readyAt": "2026-09-21T07:00:00Z"} if st == "ready" else {})}
def l(i, n, st, ids, d="2026-09-08"): return {"id": "c" + i, "customer": n, "stage": st, "orderIds": ids, "createdAt": d + "T07:00:00Z", "createdBy": "Administrator", "manager": "Aziza Karimova"}
async def main():
    adm = admin_token(); errs = []
    dbset("uvix:orders", orders(adm) + [o("71", "Baraka", P("2026-09-20"), "ready"), o("72", "Olam", P("2026-09-15", 400000), "printing"), o("73", "Nur", P("2026-09-18"), "printing"), o("75", "Texno", P("2026-10-30"), "ready", "2026-10-28")])
    dbset("uvix:leads", json.loads(api("/api/kv/uvix:leads", token=adm)["value"]) + [l("71", "Baraka", "ready", ["71"]), l("72", "Olam", "printing", ["72"]), l("73", "Nur", "printing", ["73"]), l("74", "Kamron", "negotiation", []), l("75", "Texno", "ready", ["75"], "2026-10-28")])
    L = lambda i: [x for x in json.loads(api("/api/kv/uvix:leads", token=adm)["value"]) if x["id"] == "c" + i][0]
    O = lambda i: [x for x in orders(adm) if x["id"] == i][0]
    async with async_playwright() as p:
        b = await p.chromium.launch(); d = await (await b.new_context(viewport={"width": 1440, "height": 950}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        T = lambda k: d.locator(f"[data-testid={k}]"); R = lambda i: d.locator(f"[data-close-row=c{i}]")
        await dlogin(d, "Administrator", "0000"); await nav(d, "CRM"); await T("close-strip").wait_for(timeout=9000)
        await d.screenshot(path=OUT + "close_crm.png"); ok("CRM tepasida ochiq ishlar", "ta ish" in await T("close-strip").inner_text(), await T("close-strip").inner_text())
        await T("close-open").click(); await T("close-review").wait_for(); await d.wait_for_timeout(500)
        ok("aniq bitgani oldindan «Yopildi»", await R("71").locator("[data-act=won][aria-pressed=true]").count() == 1 and await R("71").locator("[data-close-date]").input_value() == "2026-09-21")
        ok("qolganlari belgilanmagan; buyurtmasizda «Yopildi» yo'q", await R("72").locator("[aria-pressed=true]").count() == 0 and await R("74").locator("[data-act=won]").count() == 0)
        await R("72").locator("[data-act=go]").click(); await R("73").locator("[data-act=won]").click(); await R("74").locator("[data-act=lost]").click(); await d.screenshot(path=OUT + "close_modal.png")
        await T("close-save").click(); await d.wait_for_timeout(1800)
        ok("yopildi: CRM ham, buyurtma ham, sentabrga", L("71")["stage"] == "won" and L("71")["closedAt"][:10] == "2026-09-21" and O("71")["prodStage"] == "delivered" and L("73")["closedAt"][:7] == "2026-09" and L("74")["stage"] == "lost" and L("72")["stage"] == "printing", L("71"))
        await d.screenshot(path=OUT + "close_after.png"); await T("toast-undo").click(); await d.wait_for_timeout(1500); ok("qaytarish", L("71")["stage"] == "ready" and O("71")["prodStage"] == "ready" and L("74")["stage"] == "negotiation", L("71")["stage"])
        c = d.locator("[data-lead=c75]"); await c.locator("[data-testid=lead-close]").click(); await d.wait_for_timeout(1500); ok("kartadagi «Topshirildi, yopish» buyurtmani ham yopadi", L("75")["stage"] == "won" and O("75")["prodStage"] == "delivered" and L("75")["closedAt"][:10] == "2026-10-30", L("75"))
        h = d.locator("[data-lead=c72]"); await h.hover(); await h.locator("[aria-label='Keyingi bosqich']").click(); await d.wait_for_timeout(1500); ok("CRMda bosqich o'zgarsa, buyurtma ham", L("72")["stage"] == "ready" and O("72")["prodStage"] == "ready", O("72")["prodStage"])
        await d.evaluate("localStorage.setItem('uvix:ordersView','list')"); await d.reload(); await d.wait_for_timeout(2500); await nav(d, "Buyurtmalar"); await d.wait_for_timeout(900)
        await d.locator("tr.uvix-row", has_text="UV-260975").first.click(); await T("order-crm").wait_for(); await d.screenshot(path=OUT + "close_order.png")
        ok("buyurtmada ham «Topshirildi»", "Topshirildi" in await T("order-stage-chip").inner_text()); await T("order-crm").click(); await d.wait_for_timeout(1000); ok("buyurtmadan CRM kartasi ochiladi", await d.locator("[data-stage=ready]").count() > 0 and await d.get_by_text("Texno").count() > 1)
        m = await (await b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, timezone_id="Asia/Tashkent")).new_page(); m.on("pageerror", lambda e: errs.append(str(e)))
        await mob_login(m, "Administrator", "0000"); await m.wait_for_selector(".uvix-bottomnav"); await m.locator(".uvix-bottomnav").get_by_text("CRM").click(); await m.locator("[data-testid=close-open]").click(timeout=9000); await m.wait_for_timeout(700); await m.screenshot(path=OUT + "close_m.png"); ok("telefon: chiqib ketmaydi", await m.evaluate("document.documentElement.scrollWidth") <= 390)
        await b.close()
    ok("xatosiz", not errs, errs); finish()
asyncio.run(main())
