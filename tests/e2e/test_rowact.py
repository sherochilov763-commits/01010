# 214 (P-6): bitta «qator amallari» — Hamyon (naqd), Rasxodlar, Harakatlar, Karta hamyoni
import asyncio
from playwright.async_api import async_playwright
import json
from common import *
TODAY = "2026-10-31"

async def main():
    adm = admin_token()
    dbset("uvix:transactions", [{"id": "ra1", "type": "chiqim", "date": TODAY, "amount": 150000, "paymentType": "naqd", "category": "Ijara", "line": "UVIXPRINT", "paidFrom": "UVIXPRINT", "note": "e2e rowact rasxod", "createdBy": "Administrator", "createdAt": TODAY + "T08:00:00Z"}])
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
        await row.locator("[data-testid=an-row-more]").click(); await d.wait_for_timeout(250)
        items = await d.evaluate("[...document.querySelectorAll('[data-testid=an-more-menu] [data-more]')].map(x=>x.dataset.more).join()")
        ok("rasxod menyusi: Tahrirlash · Buyurtmaga bog'lash · O'chirish", items == "edit,bind,del", items)
        await d.locator("[data-testid=an-more-menu] [data-more=bind]").click(); await d.wait_for_timeout(500)
        ok("Buyurtmaga bog'lash oynasi ochildi", await d.locator("[data-testid=bind-chat] [data-dir=out][aria-pressed=true]").count() == 1 and "e2e rowact rasxod" in await d.locator("[data-testid=bind-pays] [aria-pressed=true]").inner_text())
        await d.keyboard.press("Escape"); await d.wait_for_timeout(300)
        # Rasxodlar sahifasi — xuddi shu amallar
        await d.locator("[role=tab][data-tab=rx]").first.click(); await d.wait_for_timeout(900)
        rr = d.locator("[data-kind=tx]", has_text="e2e rowact rasxod").first
        ok("Rasxodlar: ijarada faqat ⋯ (mijozga faqat material bog'lanadi)", await rr.locator("[data-testid=an-row-more]").count() == 1 and await rr.locator("[data-testid=an-row-bind]").count() == 0)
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
