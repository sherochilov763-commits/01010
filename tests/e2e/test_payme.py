# «Karta rasxodlari» (Payme Excel): kartalar alohida, kalendar, Pul bilan sverka, Pulga faqat tugma bilan
import asyncio, json, os, tempfile
from openpyxl import Workbook
from common import *  # noqa: F401,F403
H = ["Дата платежа", "Время платежа", "Тип операции", "Имя поставщика", "Сумма платежа", "Состояние чека", "Комментарий к платежу", "Категория"]
def xlsx(name, rows):
    wb = Workbook(); ws = wb.active; ws.append(H)
    for d, t, s, n, c, k, *i in rows: ws.append([d, t, "Поступление" if i else "Списание", n, s, "Оплачен", c, k])
    p = os.path.join(tempfile.gettempdir(), name); wb.save(p); return p
A = xlsx("a8313.xlsx", [("20-10-2026", "10:15:00", 640000, "Ranglar", "Kraska oq", ""), ("20-10-2026", "18:40:00", 38000, "Taksi", "Taksi", ""), ("22-10-2026", "11:05:00", 1250000, "Xolst ombori", "Material", ""), ("24-10-2026", "12:00:00", 500000, "Bankomat", "", "Наличные"), ("25-10-2026", "09:30:00", 2700000, "Mijoz", "", "", 1)])
B = xlsx("b6305.xlsx", [("21-10-2026", "13:22:00", 96000, "Oshxona", "", "Магазин")])
BAD = xlsx("bad.xlsx", []); 
tx = lambda i, at, a, card, d="out": {"id": i, "line": "CARD", "tgId": i, "kind": "Platezh", "dir": d, "amount": a, "currency": "UZS", "card": card, "merchant": "PAYME", "at": at + ":00+05:00", "balance": 100, "sig": i}

async def main():
    adm = admin_token(); errs = []
    cur = json.loads(api("/api/kv/uvix:orders", token=adm)["value"])
    dbset("uvix:cardTx", {"items": [tx("t1", "2026-10-20T10:16", 640000, "8313"), tx("t2", "2026-10-22T11:06", 1262000, "8313"), tx("t3", "2026-10-21T13:23", 96000, "6305"), tx("t4", "2026-10-23T09:00", 85000, "8313")], "cards": {}})
    n_tx = len(json.loads(api("/api/kv/uvix:transactions", token=adm).get("value") or "[]"))
    async with async_playwright() as p:
        b = await p.chromium.launch(); d = await (await b.new_context(viewport={"width": 1440, "height": 1000}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        T = lambda k: d.locator(f"[data-testid={k}]")
        async def up(card, f):
            await T("pm-up").click(); await d.locator(f"[data-pm-to='{card}']").click(); await T("pm-file").set_input_files(f); await d.wait_for_timeout(1500); m = await T("pm-msg").inner_text(); await d.locator(".uvix-modal-panel [aria-label=Yopish]").last.click(); await d.wait_for_timeout(400); return m
        fig = lambda: T("pm-figs").inner_text()
        await dlogin(d, "Administrator", "0000"); await d.wait_for_timeout(600)
        ok("menyuda alohida bo'lim, kichik «Payme» belgisi bilan", await d.locator(".uvix-nav-item", has_text="Karta rasxodlari").locator("[data-testid=nav-tag]").inner_text() == "Payme")
        await nav(d, "Karta rasxodlari"); await d.wait_for_timeout(900)
        ok("ikki karta alohida: 8313 va 6305", [await x.get_attribute("data-pm-card") for x in await d.locator("[data-pm-card]").all()] == ["8313", "6305"] and await T("pm-empty").count() == 1)
        m = await up("8313", BAD); ok("bo'sh fayl — tushunarli xato", "topilmadi" in m, m)
        m = await up("8313", A); ok("Excel yuklandi", "5 ta" in m, m)
        ok("oy to'lovi bor oyda ochiladi; naqd sarfga kirmaydi", "Oktabr 2026" in await T("pm-month").inner_text() and "1\u00a0928\u00a0000" in await fig() and "500\u00a0000" in await fig(), await fig())
        await d.locator("[data-pm-day='2026-10-20']").click(); await d.wait_for_timeout(300); ok("kun bosilsa o'sha kun to'lovlari", await T("pm-panel").locator("[data-pm-row]").count() == 2); await d.screenshot(path=OUT + "pm_cal.png")
        await T("pm-panel").locator("select").first.select_option("boshqa"); await d.wait_for_timeout(500)
        m = await up("8313", A); ok("takror fayl — yangi yo'q", "oldin yuklangan" in m, m)
        await d.locator("[data-pm-tab=sv]").click(); await d.wait_for_timeout(400); await d.screenshot(path=OUT + "pm_sv.png")
        ok("sverka: 3 ta xabarsiz, 1 farqli, 1 faqat Pulda", [await d.locator(f"[data-pm-f={k}]").inner_text() for k in ["miss", "diff", "pul", "ok"]] == ["Xabari kelmagan 3", "Summasi boshqa 1", "Faqat Pulda 1", "Mos keldi 1"])
        ok("yuklashning o'zi Pulga tegmadi", len(api("/api/card-tx", token=adm)["items"]) == 4)
        m = await up("6305", B); ok("6305 alohida", await d.locator("[data-pm-card='6305'][aria-pressed=true]").count() == 1 and await d.locator("[data-pm-f=ok]").inner_text() == "Mos keldi 1")
        await d.locator("[data-pm-card='8313']").click(); await d.locator("[data-pm-sv] button").first.click(); await d.wait_for_timeout(700)
        c = api("/api/card-tx", token=adm)["items"]; ok("«Pulga qo'shish» — bittasi", len(c) == 5 and [x["card"] for x in c if x.get("source") == "payme"] == ["8313"])
        await d.locator("[data-pm-f=add]").click(); await d.locator("[data-pm-sv] button").first.click(); await d.wait_for_timeout(700); ok("qaytarish ishlaydi", len(api("/api/card-tx", token=adm)["items"]) == 4)
        await d.locator("[data-pm-f=miss]").click(); await T("pm-all").click(); await T("pm-all-ok").click(); await d.wait_for_timeout(800); ok("hammasi tasdiq bilan qo'shildi", len(api("/api/card-tx", token=adm)["items"]) == 7)
        await d.locator("[data-pm-f=diff]").click(); await d.locator("[data-pm-sv] button").first.click(); await d.wait_for_timeout(700); ok("farqli to'lov bitta deb belgilandi", await d.locator("[data-pm-f=ok]").inner_text() == "Mos keldi 2")
        ok("rasxod va buyurtmalarga tegmadi", len(json.loads(api("/api/kv/uvix:transactions", token=adm).get("value") or "[]")) == n_tx and json.loads(api("/api/kv/uvix:orders", token=adm)["value"]) == cur)
        # Pulga o'tkazish: turi → kategoriya, tasdiq bilan; ikkinchi marta yozilmaydi; qaytariladi
        tx_ = lambda: [x for x in json.loads(api("/api/kv/uvix:transactions", token=adm).get("value") or "[]") if x.get("paymeId") and not x.get("deletedAt")]
        await d.locator("[data-pm-tab=tp]").click(); await d.wait_for_timeout(600); await d.screenshot(path=OUT + "tp.png", full_page=True)
        n = int("".join(c for c in await d.locator("[data-tp-n=go]").first.inner_text() if c.isdigit())); ok("tayyor to'lovlar bor, hali hech narsa yozilmagan", n >= 2 and not tx_(), n)
        await T("tp-go").click(); await T("tp-ok").click(); await d.wait_for_timeout(1200); made = tx_()
        ok("tasdiqdan keyin Pulga rasxod bo'lib yozildi: izohi va kategoriyasi bilan", len(made) == n and any(x["category"] == "Kraska" and "Kraska oq" in x["note"] for x in made) and all(x["paymentType"] == "karta" for x in made), made)
        ok("o'tganlari tayyorlardan chiqdi, yig'indi o'zgarmadi", await T("tp-go").count() == 0 and await d.locator("[data-tp-group=sent]").count() == 1); await d.screenshot(path=OUT + "tp2.png", full_page=True)
        await nav(d, "Pul"); await d.wait_for_timeout(1200); await d.locator("[role=tab][data-tab=rx]").click(); await d.wait_for_timeout(900); ok("Pul → Rasxodlarda ko'rinadi", await d.locator("[data-testid=an-out]", has_text="Kraska oq").count() == 1)
        await nav(d, "Karta rasxodlari"); await d.wait_for_timeout(900); await d.locator("[data-pm-tab=tp]").click(); await d.wait_for_timeout(400); await d.locator("[data-tp-group=sent] .tp-gh").click(); await d.locator("[data-tp-group=sent] [data-tp-row] button").first.click(); await d.wait_for_timeout(900); ok("qaytarish — bittasi Puldan chiqdi", len(tx_()) == n - 1)
        await d.reload(); await d.wait_for_timeout(2500); await nav(d, "Karta rasxodlari"); await d.wait_for_timeout(900); await d.locator("[data-pm-day='2026-10-20']").click(); await d.wait_for_timeout(300); ok("turi saqlangan", "boshqa" in [await s.input_value() for s in await T("pm-panel").locator("select").all()])
        ok("KV orqali o'qib bo'lmaydi", "value" not in api("/api/kv/uvix:cardPayme", token=adm) or not api("/api/kv/uvix:cardPayme", token=adm).get("value"))
        await nav(d, "Pul"); await d.wait_for_timeout(1500); await d.screenshot(path=OUT + "pm_pul.png")
        m = await (await b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, timezone_id="Asia/Tashkent")).new_page(); m.on("pageerror", lambda e: errs.append(str(e)))
        await mob_login(m, "Administrator", "0000"); await m.wait_for_selector(".uvix-bottomnav"); await m.wait_for_timeout(1500)
        await m.locator(".uvix-bottomnav [data-tab=__more]").click(); await m.wait_for_timeout(700); await m.locator("[data-tile=payme]").click(); await m.wait_for_timeout(1500); await m.screenshot(path=OUT + "pm_m.png", full_page=True)
        await m.locator("[data-pm-tab=sv]").click(); await m.locator("[data-pm-f=ok]").click(); await m.wait_for_timeout(400); await m.screenshot(path=OUT + "pm_m2.png")
        await m.locator("[data-pm-tab=tp]").click(); await m.wait_for_timeout(500); await m.screenshot(path=OUT + "tp_m.png", full_page=True)
        ok("telefon: yon tomonga chiqib ketmaydi", await m.evaluate("document.documentElement.scrollWidth") <= 390)
        await b.close()
    ok("xatosiz", not errs, errs)
    finish()
asyncio.run(main())
