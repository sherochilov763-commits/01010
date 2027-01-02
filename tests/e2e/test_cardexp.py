# Karta rasxodlari: Payme Excel yuklash, kalendar, Pul bilan sverka, kim ko'radi (eskiz 02.01.2027)
import asyncio, json, re, zipfile
from xml.sax.saxutils import escape
from common import *  # noqa: F401,F403

HEAD = ["Дата платежа", "Время платежа", "Тип операции", "Имя поставщика", "Сумма платежа", "Категория", "Номер карты", "Комментарий к платежу", "Состояние чека"]
def xlsx(path, rows):
    cell = lambda v: f'<c t="inlineStr"><is><t>{escape(str(v))}</t></is></c>'
    sheet = '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + "".join("<row>" + "".join(map(cell, r)) + "</row>" for r in [HEAD, *rows]) + "</sheetData></worksheet>"
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z: z.writestr("xl/worksheets/sheet1.xml", sheet)
P = lambda d, t, s, n, c="", k="", inc=False, st="Оплачен": [d, t, "Поступление" if inc else "Списание", n, s, k, "860012******4321", c, st]
M = lambda i, at, amt, d="out": {"id": i, "line": "CARD", "tgId": 1, "dir": d, "amount": amt, "currency": "UZS", "card": "4321", "merchant": "PAYME, UZ", "at": at, "balance": 1, "sig": i, "kind": "Platezh"}

async def main():
    adm = admin_token(); errs = []
    f = OUT + "payme.xlsx"
    xlsx(f, [P("03-10-2026", "11:10:05", "1480000", "Ombor", "Material"), P("03-10-2026", "19:05:00", "42000", "Taksi", "Taksi"), P("15-10-2026", "12:00:00", "2400000", "Xodim", "Oylik"),
             P("16-10-2026", "09:20:00", "4800000", "Mijoz", inc=True), P("20-10-2026", "10:00:00", "1500000", "Bankomat", k="Наличные"), P("21-10-2026", "10:00:00", "5", "Bekor", st="Отменён")])
    old = json.loads(dbget("uvix:cardTx") or "null") or {}
    dbset("uvix:cardTx", {**old, "items": [M("x1", "2026-10-03T06:11:00.000Z", 1480000), M("x2", "2026-10-15T07:01:00.000Z", 2424000), M("x3", "2026-10-12T08:42:00.000Z", 85000)]})
    tx0 = dbget("uvix:transactions")
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 1000}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        T = lambda k: d.locator(f"[data-testid={k}]")
        await dlogin(d, "Administrator", "0000"); await nav(d, "Karta rasxodlari")
        ok("bo'sh holat: yuklash taklifi", "Hali to'lov yo'q" in await T("cardexp").inner_text())
        await T("cx-upload").click(); await d.wait_for_timeout(400); await T("cx-file").set_input_files(f); await d.wait_for_timeout(1200)
        t = await T("cx-res").inner_text(); ok("5 ta yuklandi, bekor qilingani olinmadi", "5 ta to'lov yuklandi" in t and "1 tasi olinmadi" in t, t)
        await T("cx-file").set_input_files(f); await d.wait_for_timeout(1000); ok("qayta yuklash — takror yo'q", "Yangi to'lov yo'q" in await T("cx-res").inner_text())
        await d.locator(".uvix-modal-panel [aria-label=Yopish]").last.click(); await d.wait_for_timeout(400)
        t = re.sub(r"\s", " ", await T("cx-figs").inner_text()); ok("jami: sarf 3 922 000, naqd 1 500 000 alohida", "3 922 000" in t and "1 500 000" in t and "5 422 000" in t, t)
        cut = "[...document.querySelectorAll('.cx-dy b, .cx-figs b, .cx-seg button, .cx-bx, .cx-act button')].filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > e.parentElement.getBoundingClientRect().right + 1).map(e => e.className + ':' + e.textContent).slice(0, 5)"
        w = await d.evaluate("[document.documentElement.scrollWidth, innerWidth]"); ok("kompyuterda sig'adi, yozuvlar kesilmaydi", w[0] <= w[1] + 1 and not await d.evaluate(cut), [w, await d.evaluate(cut)])
        await d.screenshot(path=OUT + "cx_cal.png", full_page=True)
        await d.locator("[data-cx-day='2026-10-03']").click(); await d.wait_for_timeout(300)
        ok("kun ro'yxati, Pulda yo'q belgisi", await d.locator("[data-cx-row]").count() == 2 and await d.locator(".cx-tag").count() == 1)
        await d.locator("[data-cx-row] select").first.select_option("reklama"); await d.wait_for_timeout(600)
        await d.reload(); await d.wait_for_timeout(1500); await nav(d, "Karta rasxodlari"); ok("tur saqlandi", await d.locator("[data-cx-kind=reklama]").count() == 1)
        await d.locator("[role=tab][data-tab=sv]").click(); await d.wait_for_timeout(700)
        n = lambda k: d.locator(f"[data-cx-f={k}]").inner_text()
        ok("sverka sonlari", [int((await n(k)).split()[-1]) for k in ("miss", "diff", "pul", "ok")] == [3, 1, 1, 1], [await n(k) for k in ("miss", "diff", "pul", "ok")])
        ok("sverkada yozuvlar kesilmaydi", not await d.evaluate(cut), await d.evaluate(cut))
        await d.screenshot(path=OUT + "cx_sverka.png", full_page=True)
        await d.locator("[data-cx-sv]", has_text="Taksi").locator("button").click(); await d.wait_for_timeout(700)
        items = json.loads(dbget("uvix:cardTx"))["items"]; a = [x for x in items if x.get("source") == "payme-excel"]
        ok("Pulga bitta yozuv qo'shildi, rasxod yaratilmadi", len(a) == 1 and a[0]["amount"] == 42000 and dbget("uvix:transactions") == tx0)
        await d.locator("[data-cx-f=diff]").click(); await d.locator("[data-cx-sv] button").first.click(); await d.wait_for_timeout(700); ok("summasi boshqasi bitta to'lov deb bog'landi", (await n("ok")).endswith(" 2"), await n("ok"))
        await d.locator("[data-cx-f=add]").click(); await d.locator("[data-cx-sv] button").first.click(); await d.wait_for_timeout(700); ok("qaytarish", len(json.loads(dbget("uvix:cardTx"))["items"]) == 3)
        await nav(d, "Pul"); ok("Pul ochiladi", await T("pul-wallets").count() == 1)
        # Boshqa rahbar: menyuda ham, serverda ham yo'q
        emps = json.loads(dbget("uvix:employees")); dbset("uvix:employees", emps + [{**next(e for e in emps if e["role"] == "admin"), "id": "adm2", "name": "Ikkinchi rahbar"}])
        t2 = api("/api/auth/login", {"employeeId": "adm2", "pin": "0000"}).get("token"); ok("boshqa rahbarga yopiq", bool(t2) and api("/api/card-exp", token=t2).get("_code") == 403 and api("/api/card-exp/access", token=t2) == {"allowed": False})
        ok("KV orqali o'qib bo'lmaydi", not api("/api/kv/uvix:cardExp", token=adm).get("value"))
        dbset("uvix:employees", emps)
        m = await (await b.new_context(viewport={"width": 390, "height": 844}, timezone_id="Asia/Tashkent", has_touch=True, is_mobile=True)).new_page(); m.on("pageerror", lambda e: errs.append(str(e)))
        await mob_login(m, "Administrator", "0000"); await m.wait_for_timeout(2500)
        await m.evaluate("(() => { const b = [...document.querySelectorAll('.uvix-nav-item')].find(b => b.textContent.includes('Karta rasxodlari')); b && b.click(); })()"); await m.wait_for_timeout(1500)
        w = await m.evaluate("[document.documentElement.scrollWidth, innerWidth]"); ok("telefonda sig'adi", await m.locator("[data-testid=cardexp]").count() == 1 and w[0] <= w[1] + 1, w)
        await m.screenshot(path=OUT + "cx_phone.png")
        await b.close()
    ok("sahifada xato yo'q", not errs, errs[:3]); finish()
asyncio.run(main())
