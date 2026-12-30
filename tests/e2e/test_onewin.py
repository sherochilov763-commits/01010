# Bitta umumiy oyna: Kirim / Rasxod tugmasi, yozilgan rasxodni bo'lish va yechish, o'xshash buyurtmalar ro'yxati
import asyncio, json
from common import *  # noqa: F401,F403
TODAY = "2026-10-31"
kv = lambda k, t: json.loads(api("/api/kv/" + k, token=t).get("value") or "null")

async def main():
    adm = admin_token()
    O = lambda i, c, s, t, **x: {"id": i, "orderNumber": "UV-261031-" + i[-3:], "customer": c, "title": t, "subcategory": "UVIXPRINT", "date": TODAY, "agreementUzs": s, "payments": [], "createdAt": TODAY + "T05:00:00.000Z", **x}
    dbset("uvix:orders", [O("ow901", "Zafar xolst", 1026000, "Xolstlar"), O("ow902", "Zafar oyna", 774000, "Kaligrafiya"), O("ow903", "Zafar", 1800000, "Ikkalasi")] + (kv("uvix:orders", adm) or []))
    dbset("uvix:transactions", [{"id": "owt", "type": "chiqim", "date": TODAY, "amount": 500000, "paymentType": "naqd", "category": "Material", "line": "UVIXPRINT", "note": "e2e akril", "createdBy": "Administrator", "createdAt": TODAY + "T06:00:00.000Z"}] + (kv("uvix:transactions", adm) or []))
    mine = lambda: [t for t in kv("uvix:transactions", adm) if t.get("note") == "e2e akril" and not t.get("deletedAt")]
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 950}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        G = lambda k: d.locator(f"[data-testid={k}]")
        await dlogin(d, "Administrator", "0000"); await d.evaluate("localStorage.setItem('uvix:pulTab','rx')")
        await nav(d, "Pul"); await d.wait_for_timeout(1500)
        await d.locator("[data-kind=tx]", has_text="e2e akril").first.locator("[data-testid=an-row-bind]").click(); await d.wait_for_timeout(1300)
        ok("rasxod qatoridan o'sha oyna, «Rasxod» tomoni", await d.locator("[data-dir=out][aria-pressed=true]").count() == 1 and "e2e akril" in await d.locator("[data-testid=bind-pays] [aria-pressed=true]").inner_text())
        ok("o'zgarmaguncha saqlanmaydi", await G("bind-go").is_disabled())
        await G("bind-other").click(); await G("bind-other-q").fill("zafar"); await d.wait_for_timeout(300)
        await d.locator("[data-bind-order=ow901] input[type=checkbox]").check(); await d.locator("[data-bind-amt=ow901]").fill("300000")
        await d.locator("[data-bind-order=ow902] input[type=checkbox]").check(); await d.locator("[data-bind-amt=ow902]").fill("150000"); await d.wait_for_timeout(200)
        await d.screenshot(path=OUT + "ow_out.png")
        ok("qolgani «Umumiy»ga", "50 000" in (await G("bind-left").inner_text()).replace("\u00a0", " "))
        await G("bind-go").click(); await d.wait_for_timeout(1500)
        ok("3 qism: 300 000, 150 000, umumiy 50 000; jami o'sha", sorted(t["amount"] for t in mine()) == [50000, 150000, 300000], mine())
        ok("ro'yxatda bitta qator, «Saqlangan · 2 ta buyurtma»", await d.locator("[data-testid=bind-pays] [data-pay]", has_text="e2e akril").count() == 1 and "2 ta buyurtma" in await G("bind-saved").inner_text())
        await d.locator("[data-dir=in]").click(); await d.wait_for_timeout(600)
        ok("«Kirim» tomoniga shu oynaning o'zida o'tadi", await d.locator("[data-dir=in][aria-pressed=true]").count() == 1)
        await d.locator("[data-dir=out]").click(); await d.wait_for_timeout(600)
        await d.locator("[data-testid=bind-pays] [data-pay]", has_text="e2e akril").click(); await d.wait_for_timeout(500)
        await G("bind-clear").click(); await d.wait_for_timeout(1500)
        ok("yechildi: yana bitta 500 000, buyurtmasiz", [(t["id"], t["amount"], t.get("relatedOrderId")) for t in mine()] == [("owt", 500000, None)], mine())
        await d.keyboard.press("Escape"); await d.wait_for_timeout(400)
        await nav(d, "Buyurtmalar"); await d.wait_for_timeout(1500)
        await G("orders-dup").click(); await d.wait_for_timeout(400)
        g = d.locator("[data-dup*=ow903]")
        ok("o'xshash: bittasi qolgan ikkitasining yig'indisi", await g.count() == 1 and "yig'indisi" in await g.inner_text(), await G("dup-modal").inner_text())
        await d.screenshot(path=OUT + "ow_dup.png")
        await g.locator("[data-dup-order=ow903] [data-testid=dup-del]").click(); await d.wait_for_timeout(1200)
        os_ = {o["id"]: o for o in kv("uvix:orders", adm)}
        ok("faqat tanlangani chiqindida", os_["ow903"].get("deletedAt") and not os_["ow901"].get("deletedAt") and not os_["ow902"].get("deletedAt") and await d.locator("[data-dup*=ow903]").count() == 0)
        await b.close()
    ok("JS xatosi yo'q", not errs, errs)
    finish()

asyncio.run(main())
