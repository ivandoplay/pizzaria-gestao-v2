#!/usr/bin/env python3
# Pizza Flow — laboratório conversacional com cliente virtual NVIDIA
import getpass, json, os, sys, time, urllib.request, urllib.error
from datetime import datetime

SUPABASE_URL = "https://zazwnxzwfnsetkfzbual.supabase.co"
ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InphendueHp3Zm5zZXRrZnpidWFsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwMTUwMjMsImV4cCI6MjExMzU5MTAyM30.bmd6Qw4kIwZtrtlg_To1upmet40O3bAyTUK_23FJZLg"
FUNCTION_URL = SUPABASE_URL + "/functions/v1/pizza-flow-eval"

def request(url, payload, token=None):
    data=json.dumps(payload,ensure_ascii=False).encode()
    headers={"Content-Type":"application/json","apikey":ANON_KEY}
    if token: headers["Authorization"]="Bearer "+token
    req=urllib.request.Request(url,data=data,headers=headers,method="POST")
    try:
        with urllib.request.urlopen(req,timeout=120) as res:
            return json.loads(res.read().decode())
    except urllib.error.HTTPError as e:
        try: detail=e.read().decode()
        except: detail=str(e)
        raise RuntimeError("HTTP %s: %s"%(e.code,detail[:700]))

def main():
    print("PIZZA FLOW | LABORATÓRIO DE CONVERSAÇÃO")
    print("O cliente virtual e o atendente usam NVIDIA. Nenhuma mensagem sai no WhatsApp.\n")
    email=input("E-mail do administrador Pizza Flow [ivanjeffersong8@gmail.com]: ").strip() or "ivanjeffersong8@gmail.com"
    password=getpass.getpass("Senha: ")
    auth=request(SUPABASE_URL+"/auth/v1/token?grant_type=password",{"email":email,"password":password})
    token=auth["access_token"]
    listing=request(FUNCTION_URL,{"operation":"list"},token)
    providers=listing.get("providers",[])
    if "nvidia" not in providers:
        raise RuntimeError("NVIDIA não aparece como provedor configurado: "+str(providers))
    version=listing.get("evaluatorVersion")
    if version != "2026-12-28-ai-autonomy-v3-lab":
        raise RuntimeError("Endpoint de avaliação desatualizado (versão: %s). Não execute a bateria contra esse motor. Atualize a Edge Function pizza-flow-eval primeiro." % (version or "não informada"))
    scenarios=listing.get("scenarios",[])
    if not scenarios: raise RuntimeError("O laboratório não retornou cenários.")
    created=request(FUNCTION_URL,{"operation":"create_run","evaluatorVersion":version},token)
    run_id=created.get("runId")
    if not run_id: raise RuntimeError("O Supabase não confirmou a criação da rodada.")
    print("\n%d cenários disponíveis. Rodada Supabase: %s\n"%(len(scenarios),run_id))
    report={"run_id":run_id,"started_at":datetime.now().astimezone().isoformat(),"provider":"nvidia","scenarios":[]}
    for index,scenario in enumerate(scenarios,1):
        sid=scenario["id"]
        print("="*64+"\n[%02d/%02d] %s"%(index,len(scenarios),sid))
        session=None; result=None; error=None
        scenario_calls={"customer":0,"attendant":0}
        scenario_elapsed_ms=0
        for step in range(14):
            try:
                result=request(FUNCTION_URL,{
                    "operation":"step","scenarioId":sid,"runId":run_id,
                    "customerProvider":"nvidia","attendantProvider":"nvidia",
                    "session":session
                },token)
                for role in ("customer","attendant"):
                    scenario_calls[role] += int((result.get("calls") or {}).get(role,0))
                scenario_elapsed_ms += int(result.get("elapsedMs") or 0)
                session={"trace":result.get("trace",[]),"cart":result.get("cart"),"handoff":result.get("handoff",False)}
                trace=result.get("trace",[])
                if trace:
                    item=trace[-2:] if step==0 else trace[-2:]
                    for turn in item:
                        who="CLIENTE" if turn.get("role")=="customer" else "PIZZA FLOW"
                        print("  %s: %s"%(who,turn.get("text","").replace("\n"," ")[:320]))
                if result.get("done"): break
                time.sleep(0.25)
            except Exception as e:
                error=str(e); print("  FALHA: "+error)
                try:
                    request(FUNCTION_URL,{"operation":"save_error","runId":run_id,"scenarioId":sid,
                                           "trace":(session or {}).get("trace",[]),
                                           "cart":(session or {}).get("cart"),
                                           "error":error[:1000],"calls":scenario_calls},token)
                except Exception as persist_error:
                    print("  AVISO: não foi possível persistir a falha: "+str(persist_error)[:180])
                break
        grade=(result or {}).get("grade",{})
        scenario_report={
            "id":sid,"trace":(result or {}).get("trace",[]),
            "cart":(result or {}).get("cart"),
            "done":bool((result or {}).get("done")),
            "reason":(result or {}).get("reason"),
            "grade":grade,"calls":scenario_calls,
            "elapsed_ms":scenario_elapsed_ms,
            "error":error
        }
        report["scenarios"].append(scenario_report)
        passed=grade.get("passed")
        coverage=grade.get("modelCoverage",{})
        print("  IA NVIDIA: cliente=%s | atendente=%s | HTTP atendente=%s"%(
            coverage.get("customer",0),coverage.get("attendant",0),coverage.get("attendantHttp",0)))
        print("  RESULTADO: %s | motivo=%s | falhas=%s"%(
            "APROVADO" if passed else "REPROVADO",
            scenario_report["reason"],",".join(grade.get("failed",[])) or "nenhuma"))
        print()
    completed=[x for x in report["scenarios"] if not x.get("error")]
    passed=sum(1 for x in completed if x.get("grade",{}).get("passed"))
    report["finished_at"]=datetime.now().astimezone().isoformat()
    latencies=sorted(int(x.get("elapsed_ms") or 0) for x in report["scenarios"])
    total_calls={role:sum(int((x.get("calls") or {}).get(role,0)) for x in report["scenarios"])
                 for role in ("customer","attendant")}
    p95=latencies[min(len(latencies)-1,max(0,int(len(latencies)*0.95+0.9999)-1))] if latencies else 0
    report["summary"]={"scenarios":len(report["scenarios"]),"completed":len(completed),
                       "passed":passed,"failed":len(completed)-passed,
                       "runtime_errors":len(report["scenarios"])-len(completed),
                       "total_model_calls":total_calls,
                       "total_elapsed_ms":sum(latencies),
                       "average_scenario_ms":round(sum(latencies)/len(latencies)) if latencies else 0,
                       "p95_scenario_ms":p95,
                       "model_coverage_failures":sum(1 for x in report["scenarios"] if not x.get("grade",{}).get("modelCovered"))}
    saved=request(FUNCTION_URL,{"operation":"finish_run","runId":run_id,"summary":report["summary"]},token)
    if not saved.get("saved"): raise RuntimeError("O Supabase não confirmou o fechamento da rodada.")
    filename="pizza-flow-relatorio-"+datetime.now().strftime("%Y%m%d-%H%M%S")+".json"
    with open(filename,"w",encoding="utf-8") as fp: json.dump(report,fp,ensure_ascii=False,indent=2)
    print("="*64)
    print("BATERIA CONCLUÍDA: %d/%d aprovados | %d erros de execução"%(
        passed,len(report["scenarios"]),report["summary"]["runtime_errors"]))
    print("Relatório completo: "+os.path.abspath(filename))
    print("Chamadas NVIDIA: cliente=%d | atendente=%d"%(
        total_calls["customer"],total_calls["attendant"]))
    print("Latência por cenário: média=%d ms | P95=%d ms"%(
        report["summary"]["average_scenario_ms"],p95))
    print("Falhas de cobertura de IA: %d"%report["summary"]["model_coverage_failures"])
    print("Ambiente: cliente virtual NVIDIA + atendente Pizza Flow/NVIDIA; catálogo fictício do avaliador.")
    print("Versão do avaliador: "+version)
    print("Isolamento: sem WhatsApp, sem pedidos reais, sem estoque e sem impressão.")

if __name__=="__main__":
    try: main()
    except KeyboardInterrupt: print("\nTeste interrompido pelo usuário."); sys.exit(130)
    except Exception as exc: print("\nERRO: "+str(exc)); sys.exit(1)
