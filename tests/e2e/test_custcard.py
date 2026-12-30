# Mijoz kartasi (B ko'rinishi): ishlar va to'lovlar yonma-yon; tasdiqlanmagan to'lov qarzdan ayrilmaydi — hamma joyda bir xil
import asyncio, json
from common import *  # noqa: F401,F403
D = "2026-10-31"
kv = lambda k, t: json.loads(api("/api/kv/" + k, token=t).get("value") or "null")
n = lambda s: "".join(c for c in s if c.isdigit())

async def main():
    adm = admin_token()
    F = {"by": "card", "ref": "ccB", "card": "4521"}
    P = lambda i, a, **x: {"id": i, "amount": a, "date": D, "paymentType": "karta", "createdBy": "Administrator", "createdAt": D + "T06:00:00.000Z", **x}
    O = lambda i, t, s, pays: {"id": i, "orderNumber": "UV-261031-" + i[-3:], "customer": "Nodira Sinov", "title": t, "subcategory": "UVIXPRINT", "date": D, "agreementUzs": s, "payments": pays, "createdAt": D + "T05:00:00.000Z"}
    dbset("uvix:orders", [O("cc901", "Oyna", 774000, [P("p1", 774000, fact=F)]), O("cc902", "Xolstlar", 1026000, [P("p2", 726000, fact=F)]),
        O("cc903", "MDF eshik", 2400000, [P("p3", 1000000, fact={"by": "cash", "ref": "x3"}, paymentType="naqd"), P("p4", 500000, paymentType="naqd")])] + (kv("uvix:orders", adm) or []))
    dbset("uvix:transfers", [{"id": "ccop", "kind": "opening", "date": "2026-10-01", "to": {"line": "UVIXPRINT", "type": "naqd"}, "amount": 0, "createdAt": "2026-10-01T00:00:00.000Z"}] + [t for t in (kv("uvix:transfers", adm) or []) if t.get("kind") != "opening"])
    ok("server: hisob boshlangan sana", api("/api/pul-start", token=adm).get("start") == "2026-10-01")
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 950}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        G = lambda k: d.locator(f"[data-testid={k}]")
        await dlogin(d, "Administrator", "0000"); await nav(d, "Mijozlar"); await d.wait_for_timeout(900)
        await d.locator("[data-custtab=debt]").click(); await d.wait_for_timeout(400)
        row = d.locator("[data-debtor='Nodira Sinov']")
        ok("Qarzdorlar: qarz 1 700 000, 500 000 tasdiqlanmagan yozuvi", "1700000" in n(await row.inner_text()) and "tasdiqlanmagan" in await row.inner_text(), await row.inner_text())
        await row.get_by_text("Nodira Sinov").click(); await d.wait_for_timeout(900)
        S = lambda k: d.locator(f"[data-testid=cust-sum] [data-sum={k}]")
        ok("karta: jami 4 200 000 · to'langan 2 500 000 · qarzi 1 700 000", [n(await S(k).inner_text()) for k in ("total", "paid", "debt")] == ["4200000", "2500000", "1700000"])
        ok("tasdiqlanmagan 500 000 alohida qatorda", "500000" in n(await G("cust-waiting").inner_text()))
        ok("3 ta ish, 3 ta to'lov: bo'lingan karta puli bitta (1 500 000)", await d.locator("[data-job]").count() == 3 and await d.locator("[data-testid=work-money] [data-pay]").count() == 3 and "1500000" in n(await d.locator("[data-pay='f:card:ccB'] b").inner_text()))
        await d.screenshot(path=OUT + "cc_card.png")
        await d.locator("[data-pay='f:card:ccB']").click(); await d.wait_for_timeout(200)
        on = await d.locator("[data-job][aria-pressed=true]").evaluate_all("l => l.map(x => x.dataset.job).sort()")
        ok("to'lov bosilsa — shu pul tushgan ikki ish yonadi, qanchadan tushgani yoziladi", on == ["cc901", "cc902"] and "726 000" in (await d.locator("[data-job=cc902]").inner_text()).replace("\u00a0", " "), on)
        await d.screenshot(path=OUT + "cc_sel.png")
        await d.locator("[data-job=cc903]").click(); await d.wait_for_timeout(200)
        ok("ish bosilsa — uning ikki to'lovi; tasdiqlanmagani belgilangan", await d.locator("[data-testid=work-money] [data-pay][aria-pressed=true]").count() == 2 and await d.locator("[data-pay='p:p4'][data-waiting] [data-wait]").count() == 1)
        await G("job-pay").click(); await d.wait_for_timeout(500)
        t = await G("pays-waiting").inner_text()
        ok("to'lov oynasi: 500 000 tasdiqlanmagan, yana 900 000 yozsa bo'ladi", "500000" in n(t) and "900000" in n(t), t)
        await close_modal(d); await d.wait_for_timeout(400)
        await G("cust-pay").click(); await d.wait_for_timeout(500)
        ok("qarzi 2 ta ishda — umumiy to'lov oynasi", await d.get_by_text("ta qarzdor buyurtma").count() == 1)
        ph = await (await b.new_context(viewport={"width": 390, "height": 844}, timezone_id="Asia/Tashkent", has_touch=True, is_mobile=True)).new_page(); ph.on("pageerror", lambda e: errs.append(str(e)))
        await mob_login(ph, "Administrator", "0000"); await ph.goto(ph.url.split("#")[0].split("?")[0] + "?open=customers:debt"); await ph.wait_for_timeout(2500)
        if not await ph.locator("[data-debtor='Nodira Sinov']").count(): await nav(ph, "Mijozlar"); await ph.wait_for_timeout(900); await ph.locator("[data-custtab=debt]").click(); await ph.wait_for_timeout(400)
        await ph.locator("[data-debtor='Nodira Sinov']").get_by_text("Nodira Sinov").click(); await ph.wait_for_timeout(900)
        w = await ph.evaluate("(()=>{const m=document.querySelector('[data-testid=work-money]').getBoundingClientRect();return [document.documentElement.scrollWidth, Math.round(m.right)]})()")
        ok("telefon: bir ustun, yonga chiqmaydi", w[0] <= 390 and w[1] <= 390, w)
        await ph.locator("[data-job=cc903]").click(); await ph.wait_for_timeout(300)
        t = await ph.locator("[data-testid=inline-links]").inner_text()
        ok("telefon: ish bosilsa to'lovlari tagida yoziladi", "1 000 000" in t.replace("\u00a0", " ") and "Tasdiqlanmagan" in t, t)
        await ph.screenshot(path=OUT + "cc_mob.png")
        await b.close()
    ok("JS xatosi yo'q", not errs, errs)
    finish()

asyncio.run(main())
