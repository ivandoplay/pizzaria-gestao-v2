"""Agente Pizza Flow para Windows, protótipo para teste com térmica USB ESC/POS.
Não confunde envio ao spooler com impressão física. Nenhuma chave service_role.
"""
import json, os, time, urllib.request, urllib.error, logging
import win32print

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
GATEWAY=os.environ.get("PF_GATEWAY_URL","").rstrip("/")
GATEWAY_TOKEN=os.environ.get("PF_PRINT_TOKEN","")
URL=GATEWAY or os.environ["PF_SUPABASE_URL"].rstrip("/")
KEY=os.environ.get("PF_SUPABASE_PUBLISHABLE_KEY","")
EMAIL=os.environ.get("PF_AGENT_EMAIL","")
PASSWORD=os.environ.get("PF_AGENT_PASSWORD","")
PRINTER=os.environ.get("PF_PRINTER") or win32print.GetDefaultPrinter()
TOKEN=None
def request(path, body, authenticated=True):
    headers={"Content-Type":"application/json"}
    if GATEWAY: headers["Authorization"]="Bearer "+GATEWAY_TOKEN
    else:
        headers["apikey"]=KEY
        if authenticated: headers["Authorization"]="Bearer "+TOKEN
    req=urllib.request.Request(URL+path,data=json.dumps(body).encode(),headers=headers,method="POST")
    with urllib.request.urlopen(req,timeout=20) as response:
        raw=response.read()
        return json.loads(raw) if raw else None
def login():
    global TOKEN
    if GATEWAY:
        if len(GATEWAY_TOKEN)<16: raise ValueError("PF_PRINT_TOKEN inválido")
        return
    TOKEN=request("/auth/v1/token?grant_type=password",{"email":EMAIL,"password":PASSWORD},False)["access_token"]
def rpc(name, body):
    if GATEWAY:
        if name=="pf_print_claim": return request("/agent/claim",{})
        if name=="pf_print_ack": return request("/agent/ack",{"id":body["p_job"],"ok":body["p_ok"],"detail":body["p_detail"]})
        raise ValueError("RPC desconhecida")
    try:
        return request("/rest/v1/rpc/"+name,body)
    except urllib.error.HTTPError as e:
        if e.code!=401: raise
        login()
        return request("/rest/v1/rpc/"+name,body)
def clean(text):
    # Evita bytes ESC/POS de controle em observações do cliente.
    return "".join(c if c.isprintable() or c=="\n" else " " for c in str(text))
def print_job(job):
    text="\nPIZZA FLOW\n"+clean(job["title"])+"\n"+"-"*32+"\n"+"\n".join(clean(x) for x in job["lines"])+"\n"+"-"*32+"\nNÃO FISCAL\n\n\n"
    data=b"\x1b\x40"+text.encode("cp850",errors="replace")
    h=win32print.OpenPrinter(PRINTER)
    try:
        doc=win32print.StartDocPrinter(h,1,("Pizza Flow #"+str(job["id"]),None,"RAW"))
        try:
            win32print.StartPagePrinter(h)
            try:
                written=win32print.WritePrinter(h,data)
                if written!=len(data): raise IOError("Envio parcial ao spooler")
            finally:
                win32print.EndPagePrinter(h)
        finally:
            win32print.EndDocPrinter(h)
        return doc
    finally:
        win32print.ClosePrinter(h)
def main():
    login()
    logging.info("Agente iniciado para %s",PRINTER)
    while True:
        try:
            jobs=rpc("pf_print_claim",{}) or []
            if not jobs:
                time.sleep(2)
                continue
            job=jobs[0]
            try:
                doc=print_job(job)
            except Exception:
                logging.exception("Resultado físico incerto no job %s; conferir manualmente",job["id"])
                rpc("pf_print_ack",{"p_job":job["id"],"p_ok":False,"p_detail":"Erro no spooler; conferir papel"})
            else:
                rpc("pf_print_ack",{"p_job":job["id"],"p_ok":True,"p_detail":"Spooler Windows "+str(doc)})
        except Exception:
            logging.exception("Falha de comunicação; nenhuma reimpressão automática de job incerto")
            time.sleep(10)
if __name__=="__main__": main()
