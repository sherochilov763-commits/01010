# 214 (P-6): bitta «qator amallari» — Hamyon (naqd), Rasxodlar, Harakatlar, Karta hamyoni
import asyncio
from playwright.async_api import async_playwright
import json
from common import *
TODAY = "2026-10-31"

async def main():
    adm = admin_token()
    dbset("uvix:transactions", [{"id": "ra1", "type": "chiqim", "date": TODAY, "amount": 150000, "paymentType": "naqd", "category": "Ijara", "line": "UVIXPRINT", "paidFrom": "UVIXPRINT", "note": "e2e rowact rasxod", "createdBy": "Administrator", "createdAt": TODAY + "T08:00:00Z"},
        {"id": "ra2", "type": "chiqim", "date": TODAY, "amount": 700000, "paymentType": "naqd", "category": "Xodimlar", "subcategory": "Oylik", "line": "common", "note": "e2e oylik", "createdBy": "Administrator", "createdAt": TODAY + "T08:05:00Z"}])
    kvj = lambda k: json.loads(api("/api/kv/" + k, token=adm)["value"])
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1400, "height": 950}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        await dlogin(d, "Administrator", "0000")
        await nav(d, "Kassalar"); await d.wait_for_timeout(1200)
        # Naqd hamyon ro'yxati
        await d.locator("[data-testid=pul-wallets] [data-w^='naqd:UVIX'], [data-testid=pul-wallets] [data-w^='naqd:']").first.click(); await d.wait_for_timeout(800)
        row = d.locator("[data-w-move]", has_text="e2e rowact rasxod").first
        ok("hamyon: ijara qatorida «Bog'lash» so'ralmaydi, ⋯ bor", await row.locator("[data-testid=an-row-bind]").count() == 0 and await row.locator("[data-testid=an-row-more]").count() == 1)
        await row.scroll_into_view_if_needed(); await d.wait_for_timeout(500) # sahifa surilsa menyu o'zi yopiladi
        await d.evaluate("""() => { window.__ev=[]; for (const k of ['scroll','resize','mousedown','click']) window.addEventListener(k, e => window.__ev.push(k+':'+Math.round(performance.now()%100000)+':'+(e.target.tagName||'doc')+'.'+String(e.target.className||'').slice(0,20)+':'+(e.target.dataset?.testid||'')+':'+Math.round(scrollY)), true); new MutationObserver(() => window.__ev.push('menu'+document.querySelectorAll('[data-testid=an-more-menu]').length)).observe(document.body,{childList:true}); }""")
        await row.locator("[data-testid=an-row-more]").click(); await d.wait_for_timeout(250)
        items = await d.evaluate("[...document.querySelectorAll('[data-testid=an-more-menu] [data-more]')].map(x=>x.dataset.more).join()")
        ok("rasxod menyusi: Tahrirlash · Buyurtmaga bog'lash · O'chirish", items == "edit,bind,del", items + " | " + " ".join(await d.evaluate("window.__ev")) + " | " + await row.inner_text())
        await d.locator("[data-testid=an-more-menu] [data-more=bind]").click(); await d.wait_for_timeout(500)
        ok("Buyurtmaga bog'lash oynasi ochildi", await d.locator("[data-testid=bind-chat] [data-dir=out][aria-pressed=true]").count() == 1 and "e2e rowact rasxod" in await d.locator("[data-testid=bind-pays] [aria-pressed=true]").inner_text())
        await d.keyboard.press("Escape"); await d.wait_for_timeout(300)
        # Rasxodlar sahifasi — xuddi shu amallar
        await d.locator("[role=tab][data-tab=rx]").first.click(); await d.wait_for_timeout(900)
        rr = d.locator("[data-kind=tx]", has_text="e2e rowact rasxod").first
        ok("Rasxodlar: ijarada faqat ⋯ (mijozga faqat material bog'lanadi)", await rr.locator("[data-testid=an-row-more]").count() == 1 and await rr.locator("[data-testid=an-row-bind]").count() == 0)
        # Oylik: «Bog'lash» → xodim tanlanadi (mijoz emas), jami «Kimga qancha berildi»da
        wr = d.locator("[data-kind=tx]", has_text="e2e oylik").first
        await wr.scroll_into_view_if_needed(); await d.wait_for_timeout(400)
        await wr.locator("[data-testid=an-row-bind]").click(); await d.wait_for_timeout(400)
        ok("oylik: xodim tanlash oynasi, chat oynasi emas", await d.locator("[data-testid=wage-picker]").count() == 1 and await d.locator("[data-testid=bind-chat]").count() == 0)
        emp = await d.locator("[data-wage-emp]").first.get_attribute("data-wage-emp")
        await d.locator("[data-wage-emp]").first.click(); await d.wait_for_timeout(1500)
        w = [t for t in kvj("uvix:transactions") if t.get("id") == "ra2"][0]
        ok("oylik: xodim rasxodga yozildi, pul o'z hamyonida", w.get("employeeId") == emp and w.get("paidFrom") == "UVIXPRINT" and w.get("amount") == 700000, w)
        ok("oylik: qatorda xodim ismi", await wr.locator("[data-testid=an-row-worker]").count() == 1)
        await d.locator("[data-testid=an-view] [data-v=cal], [data-v=cal]").first.click(); await d.wait_for_timeout(800)
        ok("Vizual: kimga qancha berildi", "700 000" in (await d.locator(f"[data-wage='{emp}']").inner_text()).replace("\u00a0", " "))
        await d.locator(f"[data-wage='{emp}']").click(); await d.wait_for_timeout(300)
        ok("ism bosilsa faqat o'shaniki", "e2e oylik" in await d.locator("[data-testid=vz-panel]").inner_text() and "e2e rowact" not in await d.locator("[data-testid=vz-panel]").inner_text())
        # Harakatlar jadvali
        await d.locator("[role=tab][data-tab=moves]").first.click(); await d.wait_for_timeout(900)
        hr = d.locator("[data-testid=kassa-moves] tr", has_text="e2e rowact rasxod").first
        ok("Harakatlar: qatorda ⋯", await hr.locator("[data-testid=an-row-more]").count() == 1)
        # O'chirish — tasdiq oynasi orqali
        await hr.locator("[data-testid=an-row-more]").click(); await d.wait_for_timeout(250)
        await d.locator("[data-testid=an-more-menu] [data-more=del]").click(); await d.wait_for_timeout(300)
        await d.locator(".uvix-modal-panel button", has_text="O'chirish").last.click(); await d.wait_for_timeout(1200)
        tx = [t for t in kvj("uvix:transactions") if t.get("note") == "e2e rowact rasxod"]
        ok("rasxod o'chirildi (deletedAt)", len(tx) == 1 and tx[0].get("deletedAt"), tx)
        ok("brauzer xatosiz", not errs, errs)
        await b.close()
    finish()

asyncio.run(main())
