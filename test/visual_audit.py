"""Visual audit: isolated demo, no external requests or production writes."""
import os, io, time, base64, subprocess, urllib.request
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright, expect
PORT="3901"
ROOT=f"http://127.0.0.1:{PORT}/"
OUT=Path("visual-audit")
OUT.mkdir(exist_ok=True)
server=subprocess.Popen(["node","server/static.js"],env={**os.environ,"PORT":PORT})
def action(page,name,id=None):
    selector=f'[data-action="{name}"]'+(f'[data-id="{id}"]' if id is not None else '')
    if name=="nav" and page.locator("#menuToggle").is_visible():
        page.locator("#menuToggle").click()
        page.locator("#adminDrawer "+selector).click()
    else:
        page.locator(selector).filter(visible=True).first.click()
def capture(page,label):
    page.wait_for_timeout(130)
    page.evaluate("window.scrollTo(0,0)")
    overflow=page.evaluate("""() => ({
      width: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      offenders: [...document.querySelectorAll('body *')].map(el => {
        const r=el.getBoundingClientRect();
        return {tag:el.tagName,id:el.id,cls:String(el.className?.baseVal ?? el.className ?? ''),left:Math.round(r.left),right:Math.round(r.right),width:Math.round(r.width),scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,text:(el.innerText||'').trim().slice(0,90)};
      }).filter(x => x.right>innerWidth+1 || x.left < -1 || x.scrollWidth>x.clientWidth+1).slice(0,16)
    })""")
    path=OUT/(label+".png")
    page.screenshot(path=str(path),animations="disabled")
    if overflow["scrollWidth"]>overflow["width"]+1:
        print("OVERFLOW",label,overflow)
        raise AssertionError(label+": overflow")
    return (label,path)
def sheet(name,images,width,cols):
    thumbs=[]
    for label,path in images:
        im=Image.open(path).convert("RGB")
        im.thumbnail((width,1000))
        thumbs.append((label,im.copy()))
    h=max(x.height for _,x in thumbs)+30
    out=Image.new("RGB",(cols*(width+12)+12,((len(thumbs)+cols-1)//cols)*(h+8)+12),"#e7e9ee")
    draw=ImageDraw.Draw(out)
    for i,(label,im) in enumerate(thumbs):
        x=12+i%cols*(width+12);y=12+i//cols*(h+8)
        draw.text((x,y),label,fill="#172033")
        out.paste(im,(x,y+24))
    buf=io.BytesIO()
    out.save(buf,format="JPEG",quality=83,optimize=True)
    (OUT/(name+".jpg")).write_bytes(buf.getvalue())
try:
    for _ in range(60):
        try: urllib.request.urlopen(ROOT,timeout=1).close();break
        except Exception: time.sleep(.25)
    with sync_playwright() as p:
        browser=p.chromium.launch(headless=True,args=["--no-sandbox"])
        for width,height in [(320,568),(390,844),(768,1024),(1280,800)]:
            ctx=browser.new_context(viewport={"width":width,"height":height},device_scale_factor=1,color_scheme="light")
            page=ctx.new_page()
            errors=[]
            page.on("pageerror",lambda e:errors.append(str(e)))
            # Render the real login markup without reaching external services.
            def login_route(route):
                response=route.fetch()
                import re
                body=re.sub(r'<meta[^>]*pf-runtime[^>]*>', "", response.text(), flags=re.I)
                route.fulfill(response=response,body=body)
            page.route(ROOT,login_route)
            page.goto(ROOT)
            login=capture(page,f"{width}-login")
            page.unroute(ROOT,login_route)
            page.goto(ROOT+"?demo=1")
            expect(page.locator("#actor")).to_be_visible()
            page.locator("#actor").select_option("1")
            screens=[login];ai=[]
            for tab in ["dashboard","tables","cash","delivery","print","catalog","stock","users","reports","whatsapp"]:
                action(page,"nav",tab)
                screens.append(capture(page,f"{width}-{tab}"))
            for tab in ["overview","conversas","galeria","personalidade","conexoes","laboratorio"]:
                action(page,"aiTab",tab)
                expect(page.locator('.wa-tabs button.wa-tab-active')).to_have_count(1)
                if tab=="personalidade": expect(page.locator(".wa-profile-card")).to_have_count(4)
                ai.append(capture(page,f"{width}-ai-{tab}"))
            action(page,"theme")
            for tab in ["overview","conversas","galeria","personalidade","conexoes","laboratorio"]:
                action(page,"aiTab",tab)
                ai.append(capture(page,f"{width}-ai-dark-{tab}"))
            for tab in ["dashboard","tables","cash","delivery","print","catalog","stock","users","reports","whatsapp"]:
                action(page,"nav",tab)
                screens.append(capture(page,f"{width}-dark-{tab}"))
            assert not errors,errors
            sheet(f"admin{width}",screens,250 if width==390 else 420,4 if width==390 else 3)
            sheet(f"ai{width}",ai,250 if width==390 else 420,3)
            print(f"PASS VISUAL {width}x{height}: {len(screens)+len(ai)} captures, no horizontal overflow, no uncaught JS errors")
            ctx.close()
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
