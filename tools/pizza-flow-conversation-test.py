#!/usr/bin/env python3
# Pizza Flow — auditor conversacional ponta a ponta (ambiente isolado)
import getpass, json, os, sys, time, urllib.request, urllib.error
from datetime import datetime

SUPABASE_URL = "https://zazwnxzwfnsetkfzbual.supabase.co"
ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InphendueHp3Zm5zZXRrZnpidWFsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwMTUwMjMsImV4cCI6MjExMzU5MTAyM30.bmd6Qw4kIwZtrtlg_To1upmet40O3bAyTUK_23FJZLg"
FUNCTION_URL = SUPABASE_URL + "/functions/v1/pizza-flow-simulate"

SCENARIOS = [
 ("Saudação + pedido", ["oii", "queria uma pizza de calabresa", "grande", "pra entrega"]),
 ("Erro de digitação", ["opa, manda o cardapaio", "quero uma calabresa", "media"]),
 ("Abreviações", ["boa noite", "tem refri?", "uma coca 2l e uma pizza frango c catupiry"]),
 ("Mensagem fragmentada", ["quero pedir", "uma pizza", "portuguesa", "grande"]),
 ("Correção de item", ["quero uma pizza de calabresa", "na verdade troca pra frango com catupiry"]),
 ("Mudança de tamanho", ["uma pizza margherita", "media", "pensando bem grande"]),
 ("Adição depois", ["quero uma pizza portuguesa grande", "coloca uma coca cola 2 litros também"]),
 ("Retirada", ["quero uma pizza de quatro queijos", "vou buscar aí"]),
 ("Consumo local", ["boa tarde, quero fazer um pedido", "uma pizza de calabresa média", "vou comer aí"]),
 ("Pergunta no meio", ["quero uma pizza de frango com catupiry", "quais tamanhos vocês têm?", "então pode ser grande"]),
 ("Texto bagunçado", ["oiii td bem??", "manda uma calabresa grd pfv", "e uma coca 2l tbm"]),
 ("Ambiguidade", ["quero uma pizza metade calabresa metade portuguesa"]),
 ("Cancelar/trocar", ["quero uma pizza de calabresa", "cancela essa e coloca portuguesa"]),
 ("Cardápio com typo", ["me manda o cardapioo completo"]),
 ("Preço e pedido", ["quanto custa uma pizza grande?", "quero uma dessas de calabresa"]),
 ("Contexto e continuidade", ["quero pedir uma pizza", "calabresa", "grande", "adiciona borda de catupiry"]),
 ("Correção de quantidade", ["quero duas coca cola 2 litros", "na verdade só uma"]),
 ("Linguagem coloquial", ["falaaa, blz? queria uma pizza de frango c catupiry e uma guarana"]),
]

def request(url, payload, token=None, apikey=None):
    data = json.dumps(payload).encode()
    headers = {"Content-Type":"application/json", "apikey": apikey or ANON_KEY}
    if token: headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=90) as res:
            return json.loads(res.read().decode())
    except urllib.error.HTTPError as e:
        try: detail = e.read().decode()
        except: detail = str(e)
        raise RuntimeError("HTTP %s: %s" % (e.code, detail[:500]))

def main():
    global ANON_KEY
    if ANON_KEY.startswith("COLE_AQUI"):
        print("Configure a chave anon/publica do Supabase no início do arquivo.")
        sys.exit(2)
    email = input("E-mail do administrador Pizza Flow: ").strip()
    password = getpass.getpass("Senha: ")
    auth = request(SUPABASE_URL + "/auth/v1/token?grant_type=password",
                   {"email":email,"password":password}, apikey=ANON_KEY)
    token = auth["access_token"]
    print("\nAutenticado. Iniciando bateria com %d conversas...\n" % len(SCENARIOS))
    report = {"started_at":datetime.now().astimezone().isoformat(),"scenarios":[]}
    for idx,(name,turns) in enumerate(SCENARIOS,1):
        cart,history=None,[]
        convo={"name":name,"turns":[]}
        print("[%02d/%02d] %s" % (idx,len(SCENARIOS),name))
        for message in turns:
            started=time.time()
            try:
                out=request(FUNCTION_URL,{"message":message,"cart":cart,"history":history},token,ANON_KEY)
                if not out.get("ok"): raise RuntimeError(out.get("error","Resposta inválida"))
                cart,history=out.get("cart"),out.get("history",history)
                reply=out.get("reply","")
                meta=out.get("meta",{})
                item={"user":message,"assistant":reply,"meta":meta,"ok":True}
                print("  VOCÊ: "+message)
                print("  IA:   "+reply.replace("\n"," ")[:260])
                print("  [%d ms | %s | fallback=%s]" % (meta.get("latency_ms",int((time.time()-started)*1000)),meta.get("rule","?"),meta.get("fallback",False)))
            except Exception as e:
                item={"user":message,"error":str(e),"ok":False}
                print("  ERRO: "+str(e))
                break
            convo["turns"].append(item)
            time.sleep(0.35)
        convo["turn_count"]=len(convo["turns"])
        convo["passed_transport"]=all(t.get("ok") for t in convo["turns"])
        report["scenarios"].append(convo)
        print()
    total=sum(len(x["turns"]) for x in report["scenarios"])
    failed=sum(1 for x in report["scenarios"] for t in x["turns"] if not t.get("ok"))
    report["finished_at"]=datetime.now().astimezone().isoformat()
    report["summary"]={"scenarios":len(report["scenarios"]),"turns":total,"transport_errors":failed}
    filename="pizza-flow-relatorio-"+datetime.now().strftime("%Y%m%d-%H%M%S")+".json"
    with open(filename,"w",encoding="utf-8") as f: json.dump(report,f,ensure_ascii=False,indent=2)
    print("FINALIZADO: %d conversas | %d turnos | %d erros de transporte" % (len(report["scenarios"]),total,failed))
    print("Relatório salvo em: "+os.path.abspath(filename))
    print("Obs.: o teste exercita o motor real NVIDIA e o carrinho isolado; não envia WhatsApp nem cria pedidos reais.")

if __name__ == "__main__": main()
