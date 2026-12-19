# 198: Pul → Kirimlar: «Boshqa kirim» ⋯ menyusi — tahrirlash, o'chirish (sabab majburiy), «O'chirilgan» ro'yxati va tiklash. Faqat rahbar.
import asyncio, datetime, json
from common import *  # noqa: F401,F403

TODAY = datetime.date.today().isoformat()

def kv(key, tok): return json.loads(api("/api/kv/" + key, token=tok).get("value") or "null")

async def main():
    adm = admin_token()
    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    a = {"id": "e2e-fx1", "kind": "income", "date": TODAY, "to": {"line": "UVIXPRINT", "type": "naqd"}, "amount": 1596000, "note": "133$ obshiy (100$) oldim", "via": "app", "createdBy": "Sherzod", "createdAt": now}
    b2 = {**a, "id": "e2e-fx2", "amount": 500000, "note": "Ikki marta kiritilgan"}
    dbset("uvix:transfers", [a, b2] + (kv("uvix:transfers", adm) or []))
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 950}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        await dlogin(d, "Administrator", "0000")
        await d.evaluate("localStorage.setItem('uvix:pulTab','in'); localStorage.setItem('uvix:pulInSub','an'); localStorage.setItem('uvix:pulAnView','list')")
        await nav(d, "Pul"); await d.wait_for_timeout(1500)
        row = d.locator("[data-an-row='i:e2e-fx1']")
        ok("Kirimlar: «Boshqa kirim» qatori bor", await row.count() == 1)
        ok("qatorda ⋯ tugmasi", await row.locator("[data-testid=an-row-more]").count() == 1)
        # 214 (P-6): amallar yozuv turiga bog'langan — buyurtma to'lovida ham ⋯ (Buyurtmani ochish), lekin tahrirlash yo'q
        pr = d.locator("[data-kind=pay]").first
        ok("buyurtma to'lovi qatorida ⋯ bor", await d.locator("[data-kind=pay]").count() == 0 or await pr.locator("[data-testid=an-row-more]").count() == 1)
        if await d.locator("[data-kind=pay]").count():
            await pr.locator("[data-testid=an-row-more]").click(); await d.wait_for_timeout(250)
            ok("to'lov menyusi: Buyurtmani ochish, tahrirlash yo'q", await d.locator("[data-testid=an-more-menu] [data-more=order]").count() == 1 and await d.locator("[data-testid=an-more-menu] [data-more=edit]").count() == 0)
            await d.mouse.click(5, 5); await d.wait_for_timeout(200)
        await row.locator("[data-testid=an-row-more]").click(); await d.wait_for_timeout(300)
        m = d.locator("[data-testid=an-more-menu]")
        ok("menyu: Tahrirlash / Bog'lash / O'chirish", [await m.locator(f"[data-more={k}]").count() for k in ("edit", "bind", "del")] == [1, 1, 1])
        await d.screenshot(path=OUT + "incfix_menu.png")
        # qatori ekran pastida bo'lsa ham menyu qirqilmaydi (tepaga ochiladi)
        await d.keyboard.press("Escape"); await d.mouse.click(5, 5); await d.wait_for_timeout(200)
        await row.evaluate("el => el.scrollIntoView({block: 'end'})"); await d.evaluate("window.scrollBy(0, 0)"); await d.wait_for_timeout(200)
        await d.set_viewport_size({"width": 1440, "height": int((await row.bounding_box())["y"] + 60)}); await d.wait_for_timeout(300)
        await row.locator("[data-testid=an-row-more]").click(); await d.wait_for_timeout(300)
        bb = await m.bounding_box(); vh = (d.viewport_size or {})["height"]
        ok("pastki qator: menyu to'liq ko'rinadi (O'chirish ham)", bb and bb["y"] >= 0 and bb["y"] + bb["height"] <= vh and await m.locator("[data-more=del]").is_visible(), (bb, vh))
        await d.screenshot(path=OUT + "incfix_menu_up.png")
        await d.set_viewport_size({"width": 1440, "height": 950}); await d.wait_for_timeout(300)
        await row.locator("[data-testid=an-row-more]").click(); await d.wait_for_timeout(300)
        await m.locator("[data-more=edit]").click(); await d.wait_for_timeout(300)
        await d.fill("[data-testid=inc-amount]", "1330000")
        await d.locator("[data-testid=inc-note]").click()
        eff = (await d.locator("[data-testid=inc-effect]").inner_text())
        ok("tahrir: kassaga ta'siri ko'rinadi (−266 000)", "266 000" in eff and "−" in eff, eff)
        ok("tahrir: sababsiz «Saqlash» o'chiq", await d.locator("[data-testid=inc-save]").is_disabled())
        await d.fill("[data-testid=inc-reason]", "Kurs xato yozilgan")
        await d.screenshot(path=OUT + "incfix_edit.png")
        await d.locator("[data-testid=inc-save]").click(); await d.wait_for_timeout(900)
        ok("tahrir: oyna yopildi", await d.locator("[data-testid=inc-edit]").count() == 0)
        ok("tahrir: qatorda yangi summa va «tahrirlangan»", "1 330 000" in await row.inner_text() and "tahrirlangan" in await row.inner_text())
        t = next(x for x in kv("uvix:transfers", adm) if x["id"] == "e2e-fx1")
        ok("tahrir: serverda summa va sabab", t["amount"] == 1330000 and t["edits"][-1]["reason"] == "Kurs xato yozilgan", t.get("edits"))
        ok("tahrir: Harakatlar jurnalida", any("Kirim tahrirlandi" in x["what"] and "Kurs xato" in x["what"] for x in kv("uvix:audit", adm)[:5]))
        # o'chirish
        r2 = d.locator("[data-an-row='i:e2e-fx2']")
        await r2.locator("[data-testid=an-row-more]").click(); await d.wait_for_timeout(300)
        await d.locator("[data-testid=an-more-menu] [data-more=del]").click(); await d.wait_for_timeout(300)
        ok("o'chirish: sababsiz tugma o'chiq", await d.locator("[data-testid=inc-del-go]").is_disabled())
        await d.locator("[data-reason='Dublikat']").click()
        await d.screenshot(path=OUT + "incfix_del.png")
        await d.locator("[data-testid=inc-del-go]").click(); await d.wait_for_timeout(900)
        ok("o'chirish: qator ro'yxatdan ketdi", await r2.count() == 0)
        chip = d.locator("[data-testid=an-removed]")
        ok("«O'chirilgan · 1» chipi chiqdi", await chip.count() == 1 and "1" in await chip.inner_text())
        await chip.click(); await d.wait_for_timeout(400)
        rr = d.locator("[data-an-row='x:e2e-fx2']")
        ok("O'chirilganlar: qator va sabab ko'rinadi", await rr.count() == 1 and "Dublikat" in await rr.inner_text())
        await d.screenshot(path=OUT + "incfix_removed.png")
        await rr.locator("[data-testid=an-restore]").click(); await d.wait_for_timeout(900)
        ok("tiklash: chip yo'qoldi, qator joyiga qaytdi", await chip.count() == 0 and await d.locator("[data-an-row='i:e2e-fx2']").count() == 1)
        t2 = next(x for x in kv("uvix:transfers", adm) if x["id"] == "e2e-fx2")
        ok("tiklash: serverda deletedAt yo'q, iz qoldi", not t2.get("deletedAt") and t2.get("restored", {}).get("was", {}).get("reason") == "Dublikat")
        await b.close()
    ok("sahifa xatolarsiz", not errs, errs)
    finish()

asyncio.run(main())
