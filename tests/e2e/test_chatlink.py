# 184: mijozni Telegram chatiga bog'lash — Chatlar → «Mavjud mijozga», mijoz kartasida «Bog'lash» / «Uzish»;
# kalit so'zlar: Kategoriyalar → «Bot uchun kalit so'zlar».
import asyncio, datetime, json
from common import *  # noqa: F401,F403

now = datetime.datetime.now(datetime.timezone.utc)
iso = lambda **kw: (now - datetime.timedelta(**kw)).strftime("%Y-%m-%dT%H:%M:%S.000Z")

def lead_of(adm, name):
    return next((l for l in json.loads(api("/api/kv/uvix:leads", token=adm)["value"]) if l.get("customer") == name), None)

async def main():
    adm = admin_token()
    dbset("uvix:telegramMessages", {
        "888001": [{"id": "a1", "tgId": 1, "text": "Pulni olib keldim", "out": False, "date": iso(minutes=30)}],
        "888002": [{"id": "b1", "tgId": 2, "text": "Salom", "out": False, "date": iso(minutes=20)}],
    })
    dbset("uvix:telegramContacts", {"888001": {"name": "Jasur Karimov"}, "888002": {"name": "Dilshod"}})
    leads = json.loads(api("/api/kv/uvix:leads", token=adm)["value"])
    leads.append({"id": "lj", "customer": "Jasur", "source": "Kassa boti", "stage": "negotiation", "orderId": "oj", "createdAt": iso(days=1), "createdBy": "Administrator"})
    orders = json.loads(api("/api/kv/uvix:orders", token=adm)["value"])
    orders.append({"id": "oj", "orderNumber": "UV-261031-009", "date": "2026-10-31", "customer": "Jasur", "subcategory": "UVIXPRINT", "agreementUzs": 3000000, "leadId": "lj", "createdBy": "Administrator", "createdAt": iso(days=1),
                   "payments": [{"id": "pj", "amount": 1000000, "date": "2026-10-31", "paymentType": "naqd", "createdBy": "Administrator", "createdAt": iso(days=1), "fact": {"by": "cash", "via": "bot"}}]})
    dbset("uvix:orders", orders)
    dbset("uvix:leads", leads)
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = await (await b.new_context(viewport={"width": 1440, "height": 950}, timezone_id="Asia/Tashkent")).new_page(); d.on("pageerror", lambda e: errs.append(str(e)))
        await dlogin(d, "Administrator", "0000")
        await nav(d, "Chatlar"); await d.wait_for_timeout(1500)
        await d.locator("[data-chat='888001']").first.click(); await d.wait_for_timeout(1200)
        ok("bog'lanmagan chatda «Mavjud mijozga» tugmasi", await d.locator("[data-testid=chat-link-existing]").count() >= 1)
        await d.locator("[data-testid=chat-link-existing]").first.click(); await d.wait_for_timeout(600)
        m = d.locator("[data-testid=link-chat-modal]")
        ok("oyna: chatsiz mijozlar, ismi mosi (Jasur) tepada va tanlangan", await m.locator("[data-link-opt]").first.get_attribute("aria-pressed") == "true" and "Jasur" in await m.locator("[data-link-opt]").first.inner_text())
        await d.screenshot(path=OUT + "chatlink_modal.png")
        await m.locator("[data-testid=link-go]").click(); await d.wait_for_timeout(1200)
        ok("bog'landi: Jasur ↔ 888001", (lead_of(adm, "Jasur") or {}).get("telegramChatId") == "888001", lead_of(adm, "Jasur"))
        ok("chatda endi «Mavjud mijozga» yo'q", await d.locator("[data-testid=chat-link-existing]").count() == 0)
        # Mijoz kartasi: uzish va qayta bog'lash
        await nav(d, "Mijozlar"); await d.wait_for_timeout(1200)
        await d.locator("[data-cust='Jasur']").first.click(); await d.wait_for_timeout(800)
        ok("mijoz kartasida «Telegram bog'langan»", await d.locator("[data-testid=cust-tg-linked]").count() == 1)
        await d.locator("[data-testid=cust-tg-unlink]").click(); await d.wait_for_timeout(900)
        ok("uzildi", not (lead_of(adm, "Jasur") or {}).get("telegramChatId") and await d.locator("[data-testid=cust-tg-link]").count() == 1)
        await d.locator("[data-testid=cust-tg-link]").click(); await d.wait_for_timeout(1500)
        m = d.locator("[data-testid=link-chat-modal]")
        ok("chat tanlash: bog'lanmagan chatlar, ismi mos (Jasur Karimov) tepada", "Jasur Karimov" in await m.locator("[data-link-opt]").first.inner_text())
        await m.locator("[data-testid=link-go]").click(); await d.wait_for_timeout(1200)
        ok("qayta bog'landi", (lead_of(adm, "Jasur") or {}).get("telegramChatId") == "888001")
        r = api("/api/chat-link/link", {"chatId": "888001", "customer": "Boshqa odam"}, adm)
        ok("bitta chat — bitta mijoz (server rad etadi)", "allaqachon" in json.dumps(r, ensure_ascii=False), r)
        await d.keyboard.press("Escape"); await d.wait_for_timeout(400)
        # Kalit so'zlar
        await nav(d, "Kategoriyalar"); await d.wait_for_timeout(1000)
        await d.locator("button:has-text('subkategoriya'):has-text('Xodimlar')").first.click(); await d.wait_for_timeout(500)
        inp = d.locator("[data-kw='Xodimlar|Avans']")
        ok("Kategoriyalar: «Bot uchun kalit so'zlar»", await inp.count() == 1)
        await inp.fill("avans, pul berdim"); await inp.press("Enter"); await d.wait_for_timeout(900)
        kw = api("/api/kassa/keywords", token=adm)["keywords"]
        ok("kalit so'zlar saqlandi", kw.get("Xodimlar|Avans") == ["avans", "pul berdim"], kw)
        await d.screenshot(path=OUT + "cat_keywords.png")
        await b.close()
    ok("JS xatolar yo'q", not errs, errs)
    finish()

asyncio.run(main())
