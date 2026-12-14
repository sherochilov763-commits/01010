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

        # ---- 190: aqlli belgilar (⚡ 🔁 📌 💰) ----
        D = datetime.date.today()
        ago = lambda n: (D - datetime.timedelta(days=n)).isoformat()
        def mstart(k):  # k oy oldingi oyning 5-sanasi
            y, m = D.year, D.month - k
            while m < 1: m += 12; y -= 1
            return f"{y}-{m:02d}-05"
        seed = [{"id": f"e2e-ij{k}", "type": "chiqim", "date": mstart(k), "amount": 3000000, "paymentType": "naqd", "note": "ijara", "category": "Ijara", "subcategory": "Sex", "line": line, "createdBy": "Administrator", "createdAt": mstart(k) + "T05:00:00Z"} for k in (1, 2, 3)]
        seed += [{"id": f"e2e-tx{i}", "type": "chiqim", "date": ago(i), "amount": 150000, "paymentType": "naqd", "note": "taksi", "category": "Logistika", "subcategory": "Taxi", "line": line, "createdBy": "Administrator", "createdAt": ago(i) + "T06:00:00Z"} for i in range(3, 33)]
        seed += [{"id": "e2e-big", "type": "chiqim", "date": ago(2), "amount": 1100000, "paymentType": "naqd", "note": "plyonka", "category": "Material", "subcategory": "Boshqa material", "line": line, "createdBy": "Administrator", "createdAt": ago(2) + "T07:00:00Z"}]
        dbset("uvix:transactions", seed + kv("uvix:transactions", adm))
        cnt = [{"id": f"e2e-c{i}", "kind": "count", "date": ago(i), "line": line, "type": "naqd", "expected": 0, "counted": 0, "diff": -50000 - i * 10000, "note": "", "createdBy": "Administrator", "createdAt": ago(i) + "T15:00:00Z"} for i in (1, 2, 3)]
        dbset("uvix:transfers", cnt + kv("uvix:transfers", adm))
        c3 = api(f"/api/kassa/calendar?line={line}", token=tok)
        ins = c3.get("insights") or {}
        ok("📌 taklif: «ijara» har oy 5-sana, 3 000 000", (ins.get("suggest") or {}).get("amount") == 3000000 and ins["suggest"]["day"] == 5, ins.get("suggest"))
        ok("🔁 ogohlantirish: 3 kun ketma-ket farq", "3 kun ketma-ket farq" in ((ins.get("alert") or {}).get("text") or ""), ins.get("alert"))
        ax_day = next((x for x in c3["days"] if x["date"] == ago(2)), {})
        if ago(2)[:7] == TODAY[:7] and not c3.get("start") or (c3.get("start") or "") <= ago(32):
            ok("⚡ g'ayrioddiy kun belgisi", bool(ax_day.get("ax")), ax_day)
        await pg.reload(); await pg.wait_for_selector("[data-testid=tk-now]", timeout=8000); await pg.wait_for_timeout(400)
        ok("ekran: 🔁 ogohlantirish", await pg.locator("[data-testid=tk-alert]").count() == 1)
        ok("ekran: 📌 taklif kartasi", await pg.locator("[data-testid=tk-suggest]").count() == 1)
        await pg.screenshot(path=OUT + "tgapp2_hero.png")
        await pg.locator("[data-testid=tk-suggest-add]").click(); await pg.wait_for_timeout(900)
        rec = kv("uvix:cashRecurring", adm) or {}
        ok("📌 qo'shildi (uvix:cashRecurring)", any(x.get("name") == "ijara" and x.get("day") == 5 for x in rec.get("items", [])), rec)
        ok("📌 taklif yo'qoldi", await pg.locator("[data-testid=tk-suggest]").count() == 0)
        d5 = f"{TODAY[:7]}-05"
        ok("📌 kalendarda 5-sanada", await pg.locator(f"[data-day='{d5}'] .tk-tag").count() >= 1)
        await pg.screenshot(path=OUT + "tgapp2_month.png", full_page=True)
        await pg.locator(f"[data-day='{d5}']").click(); await pg.wait_for_selector("[data-testid=tk-pins]", timeout=4000)
        if d5 >= ago(31) and d5 <= TODAY:
            await pg.locator("[data-testid=tk-pin-pay]").click(); await pg.wait_for_timeout(900)
            ok("📌 «✓ To'landi» → rasxod yozildi", any(x.get("recurringId") and x.get("date") == d5 and not x.get("deletedAt") for x in kv("uvix:transactions", adm)))
            ok("📌 to'langach kun oynasidan ketdi", await pg.locator("[data-testid=tk-pins]").count() == 0)
        await pg.locator(".tk-back").click(position={"x": 20, "y": 20}); await pg.wait_for_timeout(300)
        if ago(2)[:7] == TODAY[:7] and ax_day.get("ax"):
            await pg.locator(f"[data-day='{ago(2)}']").click(); await pg.wait_for_selector("[data-testid=tk-ax]", timeout=4000); await pg.wait_for_timeout(300)
            ok("⚡ kun oynasida sabab: plyonka", "1 100 000" in await pg.locator("[data-testid=tk-ax]").inner_text())
            await pg.screenshot(path=OUT + "tgapp2_ax.png")
            await pg.locator("[data-testid=tk-ax-ok]").click(); await pg.wait_for_timeout(700)
            ok("⚡ «Normal» → belgi olib tashlandi", await pg.locator(f"[data-day='{ago(2)}'][data-ax='1']").count() == 0)
            await pg.locator(".tk-back").click(position={"x": 20, "y": 20}); await pg.wait_for_timeout(300)
        # 💰 qisman to'lov → «Qolgani qachon?»
        debt = api("/api/kassa/debtors", token=tok).get("debtors") or []
        ok("💰 qarzdor buyurtma bor", len(debt) > 0 and debt[0]["due"] > 1000, debt[:1])
        o = debt[0]; part = max(1000, (o["due"] // 2) // 1000 * 1000)
        await pg.locator("[data-testid=tk-fab]").click(); await pg.wait_for_selector("[data-testid=tk-form]")
        await pg.locator("[data-testid=tk-input]").fill(f"+{part}")
        await pg.wait_for_timeout(800)
        await pg.locator(f"[data-order='{o['id']}']").click(); await pg.wait_for_timeout(200)
        await pg.locator("[data-testid=tk-input]").fill(f"+{part}"); await pg.wait_for_timeout(800)
        await pg.locator("[data-testid=tk-save]").click()
        await pg.wait_for_selector("[data-testid=tk-promise]", timeout=5000); await pg.wait_for_timeout(300)
        ok("💰 «Qolgani qachon?» oynasi", "qolgani qachon" in (await pg.locator("[data-testid=tk-promise]").inner_text()).lower())
        await pg.screenshot(path=OUT + "tgapp2_promise.png")
        await pg.locator("[data-testid=tk-promise] button:has-text('Bir haftada')").click()
        await pg.locator("[data-testid=tk-promise-save]").click(); await pg.wait_for_timeout(900)
        pr = [x for x in (kv("uvix:cashPromises", adm) or []) if x.get("orderId") == o["id"] and not x.get("dropped")]
        wk = (D + datetime.timedelta(days=7)).isoformat()
        ok("💰 va'da yozildi: bir haftada, qolgan qarz", len(pr) == 1 and pr[0]["date"] == wk and pr[0]["amount"] == o["due"] - part, pr)
        if wk[:7] == TODAY[:7]:
            ok("💰 kalendarda sanasida", await pg.locator(f"[data-day='{wk}'] .tk-tag.vd").count() == 1)
            ok("💰 «Oy oxirigacha kutilmoqda»", "va'da" in await pg.locator("[data-testid=tk-expected]").inner_text())
        await pg.screenshot(path=OUT + "tgapp2_after.png", full_page=True)
        await b.close()
    ok("sahifa xatolarsiz", not errs, errs)
    finish()

asyncio.run(main())
