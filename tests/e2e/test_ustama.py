# 161–163: smeta — avval kelishilgan narx, ichida xizmatlar, qolgani ustama; buyurtma tahrirlash = o'sha smeta;
# CRM: Muzokaradan keyingi bosqich faqat smeta → buyurtma orqali; Hisobot → «Xizmatlar va ustama»
import asyncio, json, datetime
from common import *  # noqa: F401,F403

NOW = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
def leads(tok): return json.loads(api("/api/kv/uvix:leads", token=tok)["value"])
def lead(tok, i): return [l for l in leads(tok) if l["id"] == i][0]
num = lambda s: int("".join(ch for ch in s if ch.isdigit()) or 0)

async def main():
    adm = admin_token()
    dbset("uvix:leads", [{"id": "us_l1", "customer": "Ustama Mijoz", "phone": "+998901234567", "stage": "negotiation", "source": "telegram", "line": "UVIXPRINT", "createdAt": NOW, "createdBy": "Administrator", "manager": "Administrator"}] + [l for l in leads(adm) if l.get("id") != "us_l1"])
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        await dlogin(d, "Administrator", "0000")
        # ---------- CRM: buyurtmasiz lid Muzokaradan keyingi bosqichga o'tmaydi ----------
        await nav(d, "CRM"); await d.wait_for_timeout(1200)
        await d.locator("[data-lead=us_l1]").first.click(); await d.wait_for_timeout(800)
        await d.locator("[data-testid=lead-panel-stage]").select_option("design"); await d.wait_for_timeout(900)
        sh = d.locator("[data-testid=quote-sheet2]")
        ok("163: «Dizayn»ga o'tkazilsa — smeta oynasi ochiladi", await sh.count() == 1)
        ok("163: lid «Muzokara»da qoldi", lead(adm, "us_l1")["stage"] == "negotiation", lead(adm, "us_l1")["stage"])
        # server ham to'sadi (to'g'ridan-to'g'ri yozish)
        L = leads(adm); [l.update(stage="won") for l in L if l["id"] == "us_l1"]
        api("/api/kv/uvix:leads", {"value": json.dumps(L)}, adm, method="PUT")
        ok("163: server — buyurtmasiz lid «Yopilgan»ga yozilmaydi", lead(adm, "us_l1")["stage"] == "negotiation", lead(adm, "us_l1")["stage"])
        # ---------- Smeta: kelishilgan narx tepada, qatorlar ichida, ustama ----------
        ok("163: tepada «Mijozga aytilgan narx»", await sh.locator("[data-testid=qs-agreed]").count() == 1)
        r1 = sh.locator("[data-testid=qs-row]").nth(0)
        await r1.locator("[data-testid=qs-calc] [data-v=lump]").click()
        await r1.locator("[data-testid=qs-name]").fill("Akril")
        await r1.locator("[data-testid=qs-price]").fill("1200000")
        ok("163: «Qo'shish»da 8 xil xizmat (lazer, yetkazish, o'lchov)", all([await sh.locator(f"[data-testid=qs-add] [data-add={k}]").count() == 1 for k in ["lazer", "yetkazish", "olchov"]]))
        await sh.locator("[data-testid=qs-add] [data-add=lazer]").click(); await d.wait_for_timeout(200)
        r2 = sh.locator("[data-testid=qs-row]").nth(1)
        await r2.locator("[data-testid=qs-qty]").fill("12"); await r2.locator("[data-testid=qs-price]").fill("15000")
        await sh.locator("[data-testid=qs-agreed]").fill("1600000"); await d.wait_for_timeout(200)
        ok("163: xizmatlar jami 1 380 000", num(await sh.locator("[data-testid=qs-items-total]").inner_text()) == 1380000)
        ok("163: ustama 220 000 (13,8%)", await sh.locator("[data-testid=qs-ustama]").get_attribute("data-v") == "220000" and "13,8%" in await sh.locator("[data-testid=qs-ustama]").inner_text())
        ok("163: jami (mijozga) = kelishilgan narx", num(await sh.locator("[data-testid=quote-total]").inner_text()) == 1600000)
        await sh.locator("[data-testid=qs-agreed]").fill("1300000"); await d.wait_for_timeout(200)
        ok("163: narx qatorlardan kam — «Chegirma»", "Chegirma" in await sh.locator("[data-testid=qs-ustama]").inner_text())
        await sh.locator("[data-testid=qs-agreed-cur] [data-v=usd]").click(); await d.wait_for_timeout(200)
        ok("163: narx $ da — kurs bloki chiqadi", await sh.locator("[data-testid=qs-rate]").count() == 1)
        await sh.locator("[data-testid=qs-agreed-cur] [data-v=uzs]").click()
        await sh.locator("[data-testid=qs-agreed]").fill("1600000")
        await sh.locator("[data-testid=qs-place]").fill("Chilonzor, 7-kvartal")
        await sh.locator("[data-testid=qs-mattype]").fill("Akril 3 mm")
        await sh.locator("[data-testid=qs-note]").fill("Oq fon, LED orqadan")
        await sh.locator("[data-testid=qs-adv]").fill("800000")
        await d.screenshot(path=OUT + "ustama_quote.png")
        await sh.locator("[data-testid=qs-create]").click(); await d.wait_for_timeout(1800)
        os_ = [o for o in orders(adm) if o.get("customer") == "Ustama Mijoz" and not o.get("deletedAt")]
        o = os_[0] if os_ else {}
        ok("163: buyurtma — kelishilgan narx 1 600 000, xizmatlar 1 380 000, ustama 220 000", o.get("agreementUzs") == 1600000 and o.get("itemsTotal") == 1380000 and o.get("ustama") == 220000 and o.get("agreed", {}).get("amount") == 1600000, {k: o.get(k) for k in ["agreementUzs", "itemsTotal", "ustama", "agreed"]})
        ok("163: buyurtmaga obyekt, material turi, kommentariya o'tdi", o.get("place") == "Chilonzor, 7-kvartal" and o.get("materialType") == "Akril 3 mm" and "LED" in (o.get("note") or ""), {k: o.get(k) for k in ["place", "materialType", "note"]})
        ok("163: lazer qatori buyurtmada", any(i["kind"] == "lazer" and i["total"] == 180000 for i in o.get("items", [])))
        Ld = lead(adm, "us_l1")
        ok("163: lid — buyurtmaga ulandi va smeta yopildi (konvert)", Ld["quote"]["status"] == "converted" and Ld["quote"]["total"] == 1600000 and Ld["quote"]["ustama"] == 220000, Ld.get("quote"))
        # ---------- Buyurtma oynasi: narx tarkibi + ustama; Tahrirlash = smeta oynasi ----------
        for _ in range(3):
            if await d.locator("[data-testid=lead-panel]").count() == 0: break
            await d.keyboard.press("Escape"); await d.wait_for_timeout(400)
        await nav(d, "Buyurtmalar"); await d.wait_for_timeout(1200)
        await d.locator(f"[data-order='{o['orderNumber']}']").first.click(); await d.wait_for_timeout(900)
        panel = d.locator("[data-testid=order-panel]")
        await panel.locator("[data-testid=order-more] summary").click(); await d.wait_for_timeout(200)
        ok("163: buyurtma oynasida ustama qatori", await panel.locator("[data-testid=order-ustama]").count() == 1 and "220 000" in (await panel.locator("[data-testid=order-ustama]").inner_text()).replace(" ", " "))
        ok("163: obyekt va kommentariya ko'rinadi", "Chilonzor" in await panel.inner_text() and "LED orqadan" in await panel.inner_text())
        await d.screenshot(path=OUT + "ustama_order.png")
        await panel.locator("button[aria-label=Tahrirlash]").first.click(); await d.wait_for_timeout(1000)
        sh = d.locator("[data-testid=quote-sheet2]")
        ok("163: «Tahrirlash» — o'sha smeta oynasi (eski forma emas)", await sh.count() == 1 and await sh.locator("[data-testid=qs-edit-banner]").count() == 1)
        ok("163: tahrirda qatorlar va narx joyida", await sh.locator("[data-testid=qs-row]").count() == 2 and num(await sh.locator("[data-testid=qs-agreed]").input_value()) == 1600000)
        ok("163: to'langan summa ko'rinadi (avans maydoni o'rniga)", num(await sh.locator("[data-testid=qs-paid]").inner_text()) == 800000 and await sh.locator("[data-testid=qs-adv]").count() == 0)
        await sh.locator("[data-testid=qs-agreed]").fill("1700000")
        await sh.locator("[data-testid=qs-matcost]").fill("450000")
        await d.screenshot(path=OUT + "ustama_edit.png")
        await sh.locator("[data-testid=qs-save-order]").click(); await d.wait_for_timeout(3000)
        o2 = [x for x in orders(adm) if x["id"] == o["id"]][0]
        ok("163: tahrir saqlandi — narx 1 700 000, ustama 320 000, to'lov saqlangan", o2.get("agreementUzs") == 1700000 and o2.get("ustama") == 320000 and sum(p["amount"] for p in o2.get("payments", [])) == 800000, {k: o2.get(k) for k in ["agreementUzs", "ustama"]})
        txr = api("/api/kv/uvix:transactions", token=adm)
        tx = [t for t in json.loads(txr.get("value") or "[]") if t.get("relatedOrderId") == o["id"] and t.get("category") == "Material" and not t.get("deletedAt")]
        ok("163: material xarajati buyurtmaga bog'lanib yozildi", len(tx) == 1 and tx[0]["amount"] == 450000)
        ok("163: lid smetasi ham yangilandi (bitta manba)", lead(adm, "us_l1")["quote"]["total"] == 1700000)
        # ---------- Hisobot → Xizmatlar va ustama ----------
        await nav(d, "Hisobot"); await d.wait_for_timeout(1200)
        await d.locator("[data-testid=an-tab] button", has_text="Xizmatlar va ustama").click(); await d.wait_for_timeout(800)
        sv = d.locator("[data-testid=an-services]")
        ok("163: «Xizmatlar va ustama» bo'limi", await sv.count() == 1)
        ok("163: ustama hisobda (≥ 320 000)", int(await sv.locator("[data-testid=sv-ustama]").get_attribute("data-v") or 0) >= 320000)
        ok("163: xizmatlar bo'yicha qatorlar (lazer, ustama)", await sv.locator("[data-sv-kind=lazer]").count() == 1 and await sv.locator("[data-sv-kind=ustama]").count() == 1)
        await d.screenshot(path=OUT + "ustama_report.png", full_page=True)
        await b.close()
    ok("JS xatolar yo'q", not errs, errs)
    finish()

asyncio.run(main())
