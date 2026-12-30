"""Mobile browser smoke test using the isolated demo; no production writes."""
# Smoke coverage for the current modular UI and salon cancellation flow.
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
    if page.locator("#modal[open]").count():
        assert page.locator("#modal").evaluate("(d)=>d.scrollWidth <= d.clientWidth + 1"), "Dialog overflow: " + name

def action(page, name, id=None):
    selector = '[data-action="' + name + '"]'
    if id is not None:
        selector += '[data-id="' + str(id) + '"]'
    if name == "nav" and page.locator("#menuToggle").is_visible():
        if not page.locator("#adminDrawer").is_visible():
            page.locator("#menuToggle").click()
        page.locator("#adminDrawer "+selector).click()
        expect(page.locator("#adminDrawer")).not_to_be_visible()
        return
    page.locator(selector).filter(visible=True).first.click()

def submit(page):
    page.locator('#modal button[type="submit"]').click()
    try:
        expect(page.locator("#modal")).not_to_be_visible()
    except AssertionError:
        print("MODAL STILL OPEN:", page.locator("#modal").inner_text())
        raise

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
            page.locator('#modal input[name="name"]').fill("Mesa Extra")
            check_width(page,"create table")
            submit(page)
            extra = page.get_by_role("button",name="Mesa Extra Livre R$ 0,00")
            expect(extra).to_be_visible()
            extra.click()
            action(page,"manageTable")
            page.locator('#modal input[name="name"]').fill("Mesa Jardim")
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
            page.locator('#modal input[name="size"][value="G"]').check()
            for id in [1,2,3]:
                page.locator('#modal input[name="flavor"][value="'+str(id)+'"]').check()
            expect(page.locator('#modal input[name="flavor"][value="4"]')).to_be_disabled()
            page.locator('#modal select[name="border"]').select_option("11")
            page.locator('#modal textarea[name="note"]').fill("Sem cebola")
            check_width(page,"pizza flavors")
            submit(page)
            action(page,"filter","Bebida")
            action(page,"addDraft",6)
            page.locator('#modal input[name="qty"]').fill("2")
            submit(page)
            action(page,"editDraft",1)
            page.locator('#modal input[name="qty"]').fill("3")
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
            page.locator('#modal button[data-close]').first.click()
            page.locator('[data-action="cancel"]').last.click()
            check_width(page,"cancel item")
            submit(page)
            action(page,"cancelSalonOrder",1)
            page.locator('#modal input[name="reason"]').fill("Cliente desistiu do restante")
            check_width(page,"cancel full tab")
            submit(page)
            expect(page.locator("h1")).to_have_text("Mesas e comandas")
            action(page,"tableSelect",1)
            expect(page.get_by_text("Nenhum pedido nesta mesa.")).to_be_visible()
            action(page,"newOrder")
            action(page,"addDraft",6)
            page.locator('#modal input[name="qty"]').fill("1")
            submit(page)
            action(page,"finishDraft")
            check_width(page,"second review")
            submit(page)
            action(page,"pay")
            check_width(page,"payment")
            page.locator('#modal select[name="mode"]').select_option("full")
            page.locator('#modal select[name="fullMethod"]').select_option("Pix")
            submit(page)
            expect(page.get_by_text("Nenhum pedido nesta mesa.")).to_be_visible()
            action(page,"backTables")
            action(page,"theme")
            check_width(page,"dark")
            assert not errors, errors
            print(f"PASS {width}x{height}: map, pizza, cart, cancel, pay, dark")
            context.close()
        for width, height in [(320,568),(390,844),(667,375),(1280,800)]:
            context = browser.new_context(viewport={"width":width,"height":height}, is_mobile=width<500, has_touch=width<500)
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(URL)
            expect(page.locator("h1")).to_have_text("Visão geral")
            check_width(page,"admin dashboard")
            expect(page.locator(".admin-top .admin-connection")).to_be_visible()
            expect(page.locator(".admin-top .admin-avatar")).to_be_visible()
            expect(page.locator(".admin-top #actor")).to_be_visible()
            assert page.locator(".admin-top").evaluate("(el)=>el.scrollWidth <= el.clientWidth + 1")
            if width < 850:
                expect(page.locator(".admin-top .brand img")).to_be_visible()
                assert page.locator(".admin-top").evaluate("(el)=>el.querySelector('.admin-top-meta').getBoundingClientRect().top >= el.querySelector('.admin-brand').getBoundingClientRect().bottom")
            expect(page.locator(".dashboard-toolbar .dashboard-period")).to_be_visible()
            expect(page.locator(".dashboard-tables").first).to_be_visible()
            expect(page.locator(".admin-kpis:not(.operation-kpis):not(.stock-kpis) .dashboard-metric")).to_have_count(3)
            expect(page.locator(".operation-kpis")).to_have_count(2)
            expect(page.locator(".operation-kpis").nth(0).locator(".dashboard-metric")).to_have_count(3)
            expect(page.locator(".operation-kpis").nth(1).locator(".dashboard-metric")).to_have_count(2)
            expect(page.locator(".stock-kpis .dashboard-metric")).to_have_count(2)
            expect(page.locator(".dashboard-section-title").first).to_contain_text("Desempenho de hoje")
            if width < 850:
                assert page.locator(".dashboard-title").evaluate("(el)=>el.getBoundingClientRect().left >= 12")
            page.locator(".dashboard-tables").first.click()
            expect(page.locator("h1")).to_have_text("Mesas e comandas")
            action(page,"nav","dashboard")
            if width < 850:
                expect(page.locator("#menuToggle")).to_be_visible()
                page.locator("#menuToggle").click()
                drawer = page.locator("#adminDrawer")
                expect(drawer).to_be_visible()
                expect(drawer.locator('[data-action="nav"]')).to_have_count(10)
                expect(drawer.locator('[aria-current="page"]')).to_have_text("Visão geral")
                expect(page.locator("#menuToggle")).to_have_attribute("aria-expanded","true")
                assert drawer.evaluate("(el)=>el.scrollWidth <= el.clientWidth + 1")
                page.keyboard.press("Escape")
                expect(drawer).not_to_be_visible()
                expect(page.locator("#menuToggle")).to_have_attribute("aria-expanded","false")
                page.locator("#menuToggle").click()
                drawer.locator('[data-action="closeDrawer"]').click()
                expect(drawer).not_to_be_visible()
                page.locator("#menuToggle").click()
                page.mouse.click(width-5,height//2)
                expect(drawer).not_to_be_visible()
            else:
                expect(page.locator("aside .nav-group")).to_have_count(3)
                expect(page.locator("#menuToggle")).not_to_be_visible()
            for section in ["tables","cash","catalog","stock","users","delivery","print","whatsapp","reports"]:
                action(page,"nav",section)
                expect(page.locator("h1").first).to_be_visible()
                heading = page.locator(".admin-page-head").first
                if heading.count():
                    expect(heading.locator(".dashboard-eyebrow")).to_be_visible()
                    if width < 850:
                        assert heading.evaluate("(el)=>el.getBoundingClientRect().left>=12")
                check_width(page,"admin heading "+section)
            action(page,"nav","catalog")
            action(page,"catalogTab","sizes")
            check_width(page,"admin sizes")
            expect(page.locator(".admin-page-toolbar [data-action=pizzaSize]")).to_be_visible()
            action(page,"pizzaSize","G")
            check_width(page,"admin size editor")
            page.locator('#modal button[data-close]').first.click()
            action(page,"catalogTab","Bebida")
            page.locator("#adminSearch").fill("coca")
            expect(page.locator(".admin-record")).to_have_count(2)
            action(page,"product")
            page.locator('#modal input[name="name"]').fill("Suco teste")
            page.locator('#modal input[name="price"]').fill("9.50")
            expect(page.locator('#modal input[name="control"]')).to_be_checked()
            check_width(page,"admin product")
            submit(page)
            page.locator("#adminSearch").fill("Suco teste")
            expect(page.locator(".admin-record")).to_have_count(1)
            action(page,"nav","stock")
            expect(page.locator(".admin-page-toolbar [data-action=product]")).to_be_visible()
            action(page,"product")
            expect(page.locator('#modal input[name="cost"]')).to_have_count(0)
            expect(page.locator('#modal input[name="control"]')).to_be_checked()
            check_width(page,"new stock product")
            page.locator('#modal button[data-close]').first.click()
            page.locator("#adminSearch").fill("Suco teste")
            action(page,"stock")
            page.locator('#modal input[name="qty"]').fill("10")
            page.locator('#modal input[name="reason"]').fill("Teste de entrada")
            check_width(page,"admin stock movement")
            submit(page)
            expect(page.locator(".stock-quantity strong")).to_have_text("10")
            action(page,"stock")
            page.locator('#modal select[name="mode"]').select_option("count")
            page.locator('#modal input[name="qty"]').fill("7")
            page.locator('#modal input[name="reason"]').fill("Contagem teste")
            submit(page)
            expect(page.locator(".stock-quantity strong")).to_have_text("7")
            action(page,"nav","users")
            check_width(page,"admin team")
            action(page,"user")
            page.locator('#modal input[name="name"]').fill("Novo garcom teste")
            page.locator('#modal input[name="username"]').fill("garcom.teste")
            page.locator('#modal input[name="password"]').fill("ExemploNaoReal123!")
            expect(page.locator('#modal select[name="role"] option[value="admin"]')).to_have_count(1)
            page.locator('#modal select[name="role"]').select_option("waiter")
            expect(page.locator('#modal input[name="email"]')).to_have_count(0)
            check_width(page,"admin username form")
            submit(page)
            expect(page.get_by_text("Usuário: garcom.teste",exact=True)).to_be_visible()
            action(page,"editUser",3)
            page.locator('#modal input[name="name"]').fill("Garcom editado teste")
            check_width(page,"admin edit staff")
            submit(page)
            expect(page.get_by_role("heading",name="Garcom editado teste",exact=True)).to_be_visible()
            action(page,"toggleUser",3)
            check_width(page,"admin deactivate")
            page.locator('#modal button[data-close]').first.click()
            action(page,"nav","delivery")
            action(page,"zoneEdit",0)
            page.locator('#modal input[name="fee"]').fill("6.50")
            submit(page)
            action(page,"nav","print")
            check_width(page,"admin print")
            action(page,"nav","reports")
            page.locator("#reportPeriod").select_option("7")
            check_width(page,"admin reports")
            expect(page.locator(".admin-page-toolbar #reportPeriod")).to_be_visible()
            expect(page.locator(".admin-page-toolbar [data-action=export]")).to_be_visible()
            if width < 850:
                assert page.locator(".admin-page-toolbar").evaluate("(el)=>Math.abs(el.children[0].getBoundingClientRect().top-el.children[1].getBoundingClientRect().top)<2")
            action(page,"nav","whatsapp")
            check_width(page,"admin WhatsApp")
            expect(page.locator(".wa-tabs button")).to_have_count(7)
            action(page,"aiTab","conexoes")
            check_width(page,"AI WhatsApp connection")
            expect(page.locator(".wa-conn-card")).to_have_count(1)
            check_width(page,"AI WhatsApp connection")
            action(page,"aiTab","motores")
            expect(page.locator(".wa-provider-card")).to_have_count(3)
            expect(page.get_by_role("button", name="Configurar motores")).to_be_visible()
            check_width(page,"AI provider management")
            action(page,"aiTab","personalidade")
            action(page,"settings")
            page.locator('#modal input[name="attendant_name"]').fill("Lia")
            expect(page.get_by_text("O motor principal e o secundário são configurados em Conexões. As chaves e os modelos ficam protegidos no cofre do servidor.")).to_be_visible()
            check_width(page,"AI configuration")
            submit(page)
            action(page,"aiTab","personalidade")
            expect(page.get_by_text("Lia",exact=True)).to_be_visible()
            check_width(page,"AI personality")
            action(page,"aiPolicy")
            expect(page.locator('#modal input[name="semantic"]')).to_be_checked()
            page.locator('#modal select[name="handoff_after"]').select_option("2")
            page.locator('#modal select[name="provider_attempts"]').select_option("1")
            check_width(page,"AI policy")
            submit(page)
            action(page,"aiPolicy")
            expect(page.locator('#modal select[name="handoff_after"]')).to_have_value("2")
            expect(page.locator('#modal select[name="provider_attempts"]')).to_have_value("1")
            page.locator('#modal button[data-close]').first.click()

            action(page,"aiTab","overview")
            expect(page.locator(".wa-hero .wa-hero-title")).to_be_visible()
            check_width(page,"AI assistant")
            action(page,"nav","cash")
            check_width(page,"admin cash")
            action(page,"nav","dashboard")
            check_width(page,"dashboard activity")
            action(page,"theme")
            check_width(page,"admin dark")
            assert not errors, errors
            print(f"PASS ADMIN {width}x{height}: catalog, stock, users, fees, reports")
            context.close()
        # Exercise the actual admin controls with a local cloud module, no credentials or network.
        for width,height in [(320,568),(1280,800)]:
            context=browser.new_context(viewport={"width":width,"height":height})
            page=context.new_page()
            errors=[]
            page.on("pageerror",lambda e:errors.append(str(e)))
            page.route("**/cloud.js",lambda route:route.fulfill(content_type="text/javascript",body="""
                import {seed} from "./core.js";
                export const URL="http://127.0.0.1",hasSession=()=>true;
                export async function snapshot(){const state=seed();return {state,actor:state.users[0],revision:1}}
                export async function edge(name,p){
                  if(name==="pizza-flow-admin"&&p.operation==="simulate"){
                    if(!["returning","none"].includes(p.memoryProfile))throw Error("Unexpected fictional memory profile");
                    if(p.cart!==null)throw Error("Unexpected persisted cart");
                    return {reply:"Perfil fictício: "+p.memoryProfile,cart:{items:[],phase:"collect",awaiting:""},fallback:false};
                  }
                  if(name!=="pizza-flow-eval")throw Error("Unexpected service");
                  if(p.operation==="list")return {providers:["openrouter","nvidia"],probeIds:["checkout"],scenarios:[{id:"checkout"}]};
                  if(p.operation==="probe")return {text:"Pedido por "+p.customerProvider,subtotal:4800,
                    elapsedMs:200,calls:{customer:1,attendant:1},ms:{customer:100,attendant:100},grade:{passed:true,failed:[]}};
                  if(p.operation!=="step"||p.session)throw Error("Unexpected session");
                  return {trace:[{role:"customer",text:"Olá"},{role:"assistant",text:"Teste "+p.attendantProvider}],
                    done:true,elapsedMs:125,calls:{customer:1,attendant:1},grade:{passed:true,failed:[]}};
                }
            """))
            page.goto(URL.replace("demo=1","fixture=admin"))
            action(page,"nav","whatsapp")
            action(page,"aiTab","conexoes")
            action(page,"aiSimulator")
            profile=page.locator('#modal select[name="memoryProfile"]')
            profile.select_option("returning")
            page.locator('#modal textarea[name="message"]').fill("Quero a de sempre")
            action(page,"simSend")
            expect(page.locator("#simLog")).to_contain_text("Perfil fictício: returning")
            expect(profile).to_be_disabled()
            check_width(page,"Synthetic memory simulator")
            action(page,"simReset")
            expect(profile).to_be_enabled()
            profile.select_option("none")
            page.locator('#modal textarea[name="message"]').fill("Olá")
            action(page,"simSend")
            expect(page.locator("#simLog")).to_contain_text("Perfil fictício: none")
            page.locator('#modal button[data-close]').first.click()
            action(page,"aiTab","laboratorio")
            check_width(page,"AI laboratory")
            action(page,"aiEval")
            expect(page.locator("#benchGo")).to_be_enabled()
            check_width(page,"Benchmark controls")
            page.locator("#benchGo").click()
            expect(page.locator("#benchStatus")).to_contain_text("2 de 2 conversas",timeout=14000)
            expect(page.locator("#benchTrace")).to_contain_text("Teste openrouter")
            expect(page.locator("#benchTrace")).to_contain_text("Teste nvidia")
            expect(page.locator("#benchScore article")).to_have_count(2)
            check_width(page,"Benchmark results")
            page.locator('select[name="kind"]').select_option("direct")
            page.locator("#benchGo").click()
            expect(page.locator("#benchTrace")).to_contain_text("Pedido por nvidia",timeout=14000)
            expect(page.locator("#benchScore article")).to_have_count(2)
            check_width(page,"Direct results")
            assert not errors, errors
            print(f"PASS BENCHMARK {width}x{height}")
            context.close()
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
