"""Mobile browser smoke test using the isolated demo; no production writes."""
import os
import subprocess
import time
import urllib.request
from playwright.sync_api import sync_playwright, expect

PORT = "3899"
URL = "http://127.0.0.1:" + PORT + "/?demo=1"
server = subprocess.Popen(["node", "server/static.js"], env={**os.environ, "PORT": PORT})
def check_width(page, name):
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), "Horizontal overflow: " + name
    if page.locator("dialog[open]").count():
        assert page.locator("dialog").evaluate("(d)=>d.scrollWidth <= d.clientWidth + 1"), "Dialog overflow: " + name

def action(page, name, id=None):
    selector = '[data-action="' + name + '"]'
    if id is not None:
        selector += '[data-id="' + str(id) + '"]'
    if name == "nav" and page.locator("#mobileSection").is_visible():
        page.locator("#mobileSection").select_option(str(id))
        return
    page.locator(selector).filter(visible=True).first.click()

def submit(page):
    page.locator('dialog button[type="submit"]').click()
    expect(page.locator("dialog")).not_to_be_visible()

try:
    for _ in range(60):
        try:
            urllib.request.urlopen(URL, timeout=1).close()
            break
        except Exception:
            time.sleep(.25)
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-sandbox"])
        for width, height in [(320,568),(375,667),(390,844),(430,932),(768,1024),(667,375)]:
            context = browser.new_context(viewport={"width":width,"height":height}, is_mobile=True, has_touch=True, device_scale_factor=1)
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(URL)
            expect(page.locator("#actor")).to_be_visible()
            page.locator("#actor").select_option("2")
            action(page,"nav","cash")
            action(page,"open")
            submit(page)
            page.locator("#actor").select_option("3")
            expect(page.locator("h1")).to_have_text("Mesas e comandas")
            check_width(page,"map")
            action(page,"newTable")
            page.locator('dialog input[name="name"]').fill("Mesa Extra")
            check_width(page,"create table")
            submit(page)
            extra = page.get_by_role("button",name="Mesa Extra Livre R$ 0,00")
            expect(extra).to_be_visible()
            extra.click()
            action(page,"manageTable")
            page.locator('dialog input[name="name"]').fill("Mesa Jardim")
            check_width(page,"edit table")
            submit(page)
            expect(page.locator("h1")).to_have_text("Mesa Jardim")
            action(page,"manageTable")
            page.locator("#removeTable").click()
            check_width(page,"delete table")
            submit(page)
            expect(page.get_by_role("button",name="Mesa Jardim Livre R$ 0,00")).to_have_count(0)
            action(page,"tableFilter","free")
            action(page,"tableSelect",1)
            check_width(page,"table")
            action(page,"newOrder")
            action(page,"startPizza")
            check_width(page,"pizza sizes")
            page.locator('dialog input[name="size"][value="G"]').check()
            for id in [1,2,3]:
                page.locator('dialog input[name="flavor"][value="'+str(id)+'"]').check()
            expect(page.locator('dialog input[name="flavor"][value="4"]')).to_be_disabled()
            page.locator('dialog select[name="border"]').select_option("11")
            page.locator('dialog textarea[name="note"]').fill("Sem cebola")
            check_width(page,"pizza flavors")
            submit(page)
            action(page,"filter","Bebida")
            action(page,"addDraft",6)
            page.locator('dialog input[name="qty"]').fill("2")
            submit(page)
            action(page,"editDraft",1)
            page.locator('dialog input[name="qty"]').fill("3")
            submit(page)
            action(page,"jumpCart")
            check_width(page,"cart")
            action(page,"finishDraft")
            check_width(page,"review")
            submit(page)
            expect(page.locator("h1")).to_have_text("Mesa 01")
            check_width(page,"sent")
            action(page,"manageTable")
            expect(page.locator("#removeTable")).to_have_count(0)
            page.locator('dialog button[data-close]').first.click()
            page.locator('[data-action="cancel"]').last.click()
            check_width(page,"cancel")
            submit(page)
            action(page,"pay")
            check_width(page,"payment")
            page.locator('dialog select[name="mode"]').select_option("equal")
            page.locator('dialog select[name="personMethod0"]').select_option("Pix")
            page.locator('dialog select[name="personMethod1"]').select_option("Cartão")
            check_width(page,"split")
            page.locator('dialog select[name="mode"]').select_option("full")
            page.locator('dialog select[name="fullMethod"]').select_option("Pix")
            submit(page)
            expect(page.get_by_text("Nenhum pedido nesta mesa.")).to_be_visible()
            action(page,"backTables")
            action(page,"theme")
            check_width(page,"dark")
            assert not errors, errors
            print(f"PASS {width}x{height}: map, pizza, cart, cancel, pay, dark")
            context.close()
        for width, height in [(320,568),(390,844),(1280,800)]:
            context = browser.new_context(viewport={"width":width,"height":height}, is_mobile=width<500, has_touch=width<500)
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(URL)
            expect(page.locator("h1")).to_have_text("Visão geral")
            check_width(page,"admin dashboard")
            if width < 850:
                expect(page.locator("#mobileSection")).to_be_visible()
                expect(page.locator("#mobileSection option")).to_have_count(10)
                assert page.locator(".mobile-nav").evaluate("(el)=>el.scrollWidth <= el.clientWidth + 1")
            action(page,"nav","catalog")
            action(page,"catalogTab","sizes")
            check_width(page,"admin sizes")
            action(page,"pizzaSize","G")
            check_width(page,"admin size editor")
            page.locator('dialog button[data-close]').first.click()
            action(page,"catalogTab","Bebida")
            page.locator("#adminSearch").fill("coca")
            expect(page.locator(".admin-record")).to_have_count(2)
            action(page,"product")
            page.locator('dialog input[name="name"]').fill("Suco teste")
            page.locator('dialog input[name="price"]').fill("9.50")
            expect(page.locator('dialog input[name="control"]')).to_be_checked()
            check_width(page,"admin product")
            submit(page)
            page.locator("#adminSearch").fill("Suco teste")
            expect(page.locator(".admin-record")).to_have_count(1)
            action(page,"nav","stock")
            page.locator("#adminSearch").fill("Suco teste")
            action(page,"stock")
            page.locator('dialog input[name="qty"]').fill("10")
            page.locator('dialog input[name="reason"]').fill("Teste de entrada")
            check_width(page,"admin stock movement")
            submit(page)
            expect(page.locator(".stock-quantity strong")).to_have_text("10")
            action(page,"stock")
            page.locator('dialog select[name="mode"]').select_option("count")
            page.locator('dialog input[name="qty"]').fill("7")
            page.locator('dialog input[name="reason"]').fill("Contagem teste")
            submit(page)
            expect(page.locator(".stock-quantity strong")).to_have_text("7")
            action(page,"nav","users")
            check_width(page,"admin team")
            action(page,"editUser",3)
            page.locator('dialog input[name="name"]').fill("Garcom editado teste")
            check_width(page,"admin edit staff")
            submit(page)
            expect(page.get_by_role("heading",name="Garcom editado teste",exact=True)).to_be_visible()
            action(page,"toggleUser",3)
            check_width(page,"admin deactivate")
            page.locator('dialog button[data-close]').first.click()
            action(page,"nav","delivery")
            action(page,"zoneEdit",0)
            page.locator('dialog input[name="fee"]').fill("6.50")
            submit(page)
            action(page,"nav","print")
            check_width(page,"admin print")
            action(page,"nav","reports")
            page.locator("#reportPeriod").select_option("7")
            check_width(page,"admin reports")
            action(page,"nav","whatsapp")
            check_width(page,"admin WhatsApp")
            action(page,"theme")
            check_width(page,"admin dark")
            assert not errors, errors
            print(f"PASS ADMIN {width}x{height}: catalog, stock, users, fees, reports")
            context.close()
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
