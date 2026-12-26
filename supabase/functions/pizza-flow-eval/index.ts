import {authenticate,configuration,equalSecret,json,parse,cors} from "../_shared/common.js";
import {scenarios,configuredProviders,evalStep,runScenario,probe,probeIds} from "../_shared/dialogue-eval.js";
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return json({error:"Método não permitido"},405,true);
 try{
  // The queue secret already used for internal PizzaFlow jobs authorizes bounded, synthetic batches.
  // Browser operations require the existing authenticated administrator role.
  const bearer=(req.headers.get("authorization")||"").replace(/^Bearer /,"");
  const cfg=await configuration();
  const internal=await equalSecret(bearer,cfg.WEBHOOK_SECRET);
  if(!internal)await authenticate(req);
  const b=await parse(req,64000);
  if(b.operation==="list")return json({providers:configuredProviders(cfg),probeIds,scenarios:scenarios.map(({id,persona})=>({id,persona}))},200,true);
  if(!scenarios.some(s=>s.id===b.scenarioId)||b.customerProvider===b.attendantProvider||!configuredProviders(cfg).includes(b.customerProvider)||!configuredProviders(cfg).includes(b.attendantProvider))return json({error:"Cenário ou provedores inválidos"},400,true);
  if(b.operation==="step")return json(await evalStep(b,cfg),200,true);
  if(b.operation==="probe"&&probeIds.includes(b.scenarioId))return json(await probe(b,cfg),200,true);
  if(b.operation==="run"&&internal)return json(await runScenario(b,cfg),200,true);
  return json({error:"Operação inválida"},400,true);
 }catch(e){return json({error:e.status===401?"Sessão inválida":e.status===403?"Acesso negado":"Falha no laboratório; consulte configuração e disponibilidade dos provedores."},e.status===401?401:e.status===403?403:400,true)}
});
