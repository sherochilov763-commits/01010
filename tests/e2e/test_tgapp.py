# 188: Telegram mini-ilova — «Naqd kalendar» (/tg/kalendar): initData bilan kirish, kalendar/kun/forma API, ekran
import asyncio, datetime, hashlib, hmac, json, time, urllib.parse
from common import *  # noqa: F401,F403
TODAY = datetime.date.today().isoformat()
BOT = "123456:TEST-token-for-e2e"

def kv(key, tok): return json.loads(api("/api/kv/" + key, token=tok)["value"] or "null")

def init_data(uid, token=BOT, age=0):
    p = {"auth_date": str(int(time.time()) - age), "query_id": "AAE1", "user": json.dumps({"id": uid, "first_name": "Ali", "language_code": "uz"}, separators=(",", ":"))}
    check = "\n".join(f"{k}={p[k]}" for k in sorted(p))
    secret = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
    p["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    return urllib.parse.urlencode(p)

async def main():
    adm = admin_token()
    aid = [e for e in api("/api/auth/employees")["employees"] if e["role"] == "admin"][0]["id"]
    st = kv("uvix:settings", adm) or {}
    st["telegramBotToken"] = BOT
    dbset("uvix:settings", st)
    dbset("uvix:staffTg", {aid: {"chatId": "555", "name": "Administrator", "linkedAt": TODAY}})

    # --- kirish ---
    good = init_data(555)
    r = api("/api/tg-webapp/auth", {"initData": good})
    ok("auth: to'g'ri initData → token", bool(r.get("token")), r)
    tok = r.get("token")
    bad = good[:-4] + ("0000" if not good.endswith("0000") else "1111")
    ok("auth: buzilgan hash → 401", api("/api/tg-webapp/auth", {"initData": bad}).get("_code") == 401)
    ok("auth: boshqa bot tokeni bilan imzo → 401", api("/api/tg-webapp/auth", {"initData": init_data(555, token="999:other")}).get("_code") == 401)
    ok("auth: eskirgan (2 kun) → 401", api("/api/tg-webapp/auth", {"initData": init_data(555, age=2 * 86400)}).get("_code") == 401)
    ok("auth: ulanmagan Telegram → 403", api("/api/tg-webapp/auth", {"initData": init_data(777)}).get("_code") == 403)

    # --- kalendar ---
    cal = api("/api/kassa/calendar", token=tok)
    ok("kalendar: oy kunlari, bugun, qatorlar", cal.get("today") == TODAY and len(cal.get("days", [])) >= 28 and cal.get("lines"), {k: cal.get(k) for k in ("today", "lines", "ym")})
    line = cal["line"]
    ok("kalendar: ruxsatsiz kassa → 403", api("/api/kassa/calendar?line=YOQ", token=tok).get("_code") == 403)

    # --- aqlli forma ---
    p = api("/api/kassa/parse", {"text": "−45k taksi"}, tok)
    ok("parse: «−45k taksi» → chiqim 45 000", p.get("ok") and p.get("kind") == "expense" and p.get("amount") == 45000 and "taksi" in p.get("note", ""), p)
    p2 = api("/api/kassa/parse", {"text": "30000 obed"}, tok)
    ok("parse: belgisiz son → chiqim", p2.get("kind") == "expense" and p2.get("amount") == 30000, p2)
    p3 = api("/api/kassa/parse", {"text": "+250000 Boshqa kirim"}, tok)
    ok("parse: «+» → kirim", p3.get("kind") in ("income", "pay") and p3.get("amount") == 250000, p3)

    # --- yozuv, kun, bekor ---
    e = api("/api/kassa/entry", {"kind": "expense", "amount": 45000, "note": "taksi", "line": line}, tok)
    ok("entry: rasxod saqlandi", e.get("ok") and e["record"]["amount"] == 45000, e)
    d = api(f"/api/kassa/day?line={line}&date={TODAY}", token=tok)
    ok("day: yozuv va qoldiq ko'rinadi", any(x["amount"] == -45000 for x in d.get("entries", [])) and d.get("canAdd") is True, d.get("entries"))
    txs = kv("uvix:transactions", adm)
    t = next((x for x in txs if x.get("id") == e["record"]["id"]), {})
    ok("entry: manba — mini-ilova (tgapp)", t.get("source") == "tgapp", t)
    u = api("/api/kassa/entry/undo", {"id": e["record"]["id"]}, tok)
    ok("undo: bekor qilindi", u.get("ok"), u)
    d2 = api(f"/api/kassa/day?line={line}&date={TODAY}", token=tok)
    ok("undo: kun ro'yxatidan ketdi", not any(x["amount"] == -45000 for x in d2.get("entries", [])))
    ok("undo: ikkinchi marta → xato", api("/api/kassa/entry/undo", {"id": e["record"]["id"]}, tok).get("_code") == 400)
    old = (datetime.date.today() - datetime.timedelta(days=40)).isoformat()
    ok("entry: 31 kundan eski sana → 400", api("/api/kassa/entry", {"kind": "expense", "amount": 1000, "note": "x", "date": old}, tok).get("_code") == 400)
    y = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()
    ey = api("/api/kassa/entry", {"kind": "income", "amount": 300000, "note": "Kecha kirim", "line": line, "date": y}, tok)
    ok("entry: kechaga kirim (orqaga sana)", ey.get("ok") and ey["record"]["date"] == y, ey)
    cal2 = api("/api/kassa/calendar", token=tok)
    if y[:7] == TODAY[:7]:
        dy = next(x for x in cal2["days"] if x["date"] == y)
        ok("kalendar: kechagi kunda +300 000", dy.get("in", 0) >= 300000, dy)

    errs = []
    async with async_playwright() as pw:
        b = await pw.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, timezone_id="Asia/Tashkent")
        await ctx.route("https://telegram.org/**", lambda route: route.abort())
        pg = await ctx.new_page(); pg.on("pageerror", lambda x: errs.append(str(x)))
        reqs = []; pg.on("request", lambda r: reqs.append(r.url))
        # initData'siz — darvoza
        resp = await pg.goto(B + "/tg/kalendar")
        hdr = resp.headers
        ok("sarlavha: /tg/ — Telegram ichida ochiladi (CSP frame-ancestors)", "telegram.org" in hdr.get("content-security-policy", "") and "x-frame-options" not in hdr, hdr.get("content-security-policy"))
        await pg.wait_for_timeout(800)
        ok("initData yo'q → «Telegram'da ochiladi» darvozasi", await pg.locator("[data-testid=tk-gate]").count() == 1)
        await pg.goto(B + "/tg/kalendar#tgWebAppData=" + urllib.parse.quote(good) + "&tgWebAppVersion=8.0&tgWebAppPlatform=ios")
        await pg.reload()  # faqat hash o'zgardi — sahifa qayta yuklanmaydi
        await pg.wait_for_selector("[data-testid=tk-now]", timeout=8000)
        ok("yengil sahifa: CRM bundle (main-*.js) yuklanmaydi", not any("/assets/main-" in u for u in reqs), [u for u in reqs if "/assets/" in u])
        ok("kalendar ochildi: hero (hozir kassada)", await pg.locator("[data-testid=tk-now]").count() == 1)
        ok("kalendar: bugungi katak bor", await pg.locator(f"[data-day='{TODAY}']").count() == 1)
        await pg.wait_for_timeout(400)
        await pg.screenshot(path=OUT + "tgapp_month.png")
        await pg.locator(f"[data-day='{TODAY}']").click()
        await pg.wait_for_selector("[data-testid=tk-day]", timeout=4000)
        await pg.wait_for_timeout(350)
        await pg.screenshot(path=OUT + "tgapp_day.png")
        await pg.locator("[data-testid=tk-add-out]").click()
        await pg.wait_for_selector("[data-testid=tk-form]", timeout=4000)
        await pg.locator("[data-testid=tk-input]").fill("−45k taksi")
        await pg.wait_for_timeout(900)
        ok("forma: tushunilgan — 45 000", "45 000" in await pg.locator("[data-testid=tk-parse]").inner_text(), await pg.locator("[data-testid=tk-parse]").inner_text())
        await pg.screenshot(path=OUT + "tgapp_form.png")
        await pg.locator("[data-testid=tk-save]").click()
        await pg.wait_for_selector("[data-testid=tk-toast]", timeout=4000)
        ok("saqlandi → toast + «Bekor»", await pg.locator("[data-testid=tk-undo]").count() == 1)
        await pg.wait_for_timeout(500)
        await pg.screenshot(path=OUT + "tgapp_saved.png")
        txs = [x for x in kv("uvix:transactions", adm) if x.get("source") == "tgapp" and not x.get("deletedAt")]
        ok("ekrandan saqlangan rasxod bazada", any(x.get("amount") == 45000 or abs(x.get("amount", 0)) == 45000 for x in txs), [x.get("amount") for x in txs])
        await pg.locator("[data-testid=tk-undo]").click(); await pg.wait_for_timeout(800)
        txs = [x for x in kv("uvix:transactions", adm) if x.get("source") == "tgapp" and not x.get("deletedAt")]
        ok("ekrandan «Bekor» → o'chdi", not txs, txs)
        await b.close()
    ok("sahifa xatolarsiz", not errs, errs)
    finish()

asyncio.run(main())
