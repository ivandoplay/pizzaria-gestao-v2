import {seed} from "../_shared/core.js";
import {gatewayFetch,durableLabStep} from "../_shared/engine-gateway.js";
import {cartTurnAi as cartTurn} from "../_shared/cart.js";
import {dialogueOutcome} from "../_shared/conversation.js";
import {authenticateLabAdmin,configuration,equalSecret,json,parse,cors,rpc,select} from "../_shared/common.js";
import {LAB_REVISION,scenarios,configuredProviders,evalStep,runScenario,probe,probeIds,diagnoseProvider} from "../_shared/dialogue-eval.js";
// Internal synthetic audit uses a time-bound signature, not the raw webhook secret.
 // SQL pg_net serializes JSONB as text. Sign exactly those UTF-8 bytes, scoped to this endpoint.
async function signedAudit(req:Request,key:unknown){
 const ts=req.headers.get("x-pf-audit-ts")||"",sig=req.headers.get("x-pf-audit-signature")||"";
 if(typeof key!=="string"||key.length<32||!/^\d{10}$/.test(ts)||!/^[a-f0-9]{64}$/.test(sig)||Math.abs(Math.floor(Date.now()/1000)-Number(ts))>90)return false;
 const reader=req.body?.getReader();
 if(!reader)return false;
 let size=0;const chunks:Uint8Array[]=[];
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>64000){await reader.cancel();return false}chunks.push(value)}
 const bytes=new Uint8Array(size);let pos=0;for(const chunk of chunks){bytes.set(chunk,pos);pos+=chunk.byteLength}
 const enc=new TextEncoder(),prefix=enc.encode("pizza-flow-eval:v1:"+ts+":");
 const signed=new Uint8Array(prefix.length+size);signed.set(prefix);signed.set(bytes,prefix.length);
 const hmac=await crypto.subtle.importKey("raw",enc.encode(key),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const digest=new Uint8Array(await crypto.subtle.sign("HMAC",hmac,signed));
 const expected=Array.from(digest,x=>x.toString(16).padStart(2,"0")).join("");
 return equalSecret(sig,expected);
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return json({error:"Método não permitido"},405,true);
 try{
  // The queue secret already used for internal PizzaFlow jobs authorizes bounded, synthetic batches.
  // Browser operations require the existing authenticated administrator role.
  let cfg:Awaited<ReturnType<typeof configuration>>|undefined;
  let readyState:boolean|undefined;
  const engineReady=async()=>{if(readyState!==undefined)return readyState;try{const ready=await rpc("pf_engine_lab_ready");readyState=ready?.ready===true&&ready.schemaVersion===2;}catch{readyState=false;}return readyState;};
  const internal=req.headers.has("x-pf-audit-signature")&&await signedAudit(req.clone(),(cfg=await configuration()).WEBHOOK_SECRET);
  const actor=internal?null:await authenticateLabAdmin(req);
  const b=await parse(req,64000);
  if(internal&&!["turn","run"].includes(b.operation))return json({error:"Operação interna não autorizada"},403,true);
  // Internal single-turn audit. No customer database, order commits or outbound messaging.
  if(internal&&b.operation==="turn"){
   cfg??=await configuration();
   const p=b.attendantProvider;
   const available=configuredProviders(cfg);
   const fallback=typeof b.attendantFallback==="string"?b.attendantFallback:"";
   if(!available.includes(p)||typeof b.text!=="string"||!b.text.trim()||b.text.length>1000||!Array.isArray(b.history)||b.history.length>16|| (fallback!==""&&(!available.includes(fallback)||fallback===p)) || (b.forcePrimaryFailure===true&&!fallback))return json({error:"Invalid audit turn"},400,true);
   const env:Record<string,string>={};
   for(const name of ["nvidia","kilo","openrouter"]){
    env[name.toUpperCase()+"_MODEL"]=cfg[name.toUpperCase()+"_MODEL"];
    env[name.toUpperCase()+"_API_KEY"]=cfg[name.toUpperCase()+"_API_KEY"];
   }
   if(b.forcePrimaryFailure===true)env[p.toUpperCase()+"_MODEL"]="pizza-flow-invalid-provider-smoke-model";
   const statuses:number[]=[];
   const upstream=await engineReady()?gatewayFetch(rpc,fetch,{scope:"lab"}):fetch;
   const audit:unknown[]=[];
   const settings={provider:p,fallback,model:cfg[p.toUpperCase()+"_MODEL"],agent_ops:true,test_mode:true,emoji:false,upsell:true,history:b.history,customerMemory:null,hours:{},instructions:"Somente simulação.",
    onDecision:(entry:any)=>audit.push({type:"decision",provider:entry.provider,accepted:entry.accepted===true,intent:entry.intent||null,actionCount:entry.actionCount||0,reason:entry.reason||null,attempt:entry.attempt||null}),
    onToolEvent:(entry:any)=>audit.push({type:"tool",action:entry.action,ok:entry.result?.ok!==false,error:entry.result?.error||null,ready:entry.result?.ready===true,applied:entry.result?.applied?{items:entry.result.applied.items,hasCustomer:entry.result.applied.hasCustomer,hasAddress:entry.result.applied.hasAddress,hasZone:entry.result.applied.hasZone}:null})
   };
   const auditState=seed();const coke2l=auditState.products.find(p=>p.id===10);if(coke2l)coke2l.price=1800;
   const result=await cartTurn(auditState,b.cart,b.text,settings,env,async(url:string,options:RequestInit)=>{
    const r=await upstream(url,options);statuses.push(r.status);return r;
   });
   return json({...dialogueOutcome(result,b.cart,settings),statuses,audit},200,true);
  }
  if(b.operation==="list"){cfg??=await configuration();const durableReady=await engineReady();return json({labRevision:LAB_REVISION,durableReady,providers:configuredProviders(cfg),defaults:{customerProvider:cfg.settings?.fallback||cfg.settings?.provider||"nvidia",attendantProvider:cfg.settings?.provider||"nvidia"},providerChain:configuredProviders(cfg),probeIds,scenarios:scenarios.map(({id,persona})=>({id,persona}))},200,true);}
  if(b.operation==="diagnose"){
   cfg??=await configuration();
   if(!configuredProviders(cfg).includes(b.provider))return json({error:"Provedor não configurado"},400,true);
   return json(await diagnoseProvider(b.provider,cfg,(await engineReady())?gatewayFetch(rpc,fetch,{scope:"lab"}):fetch),200,true);
  }
  if(b.operation==="start_run"){
   if(b.metadata?.durable===true&&(!(await engineReady())||b.metadata.labRevision!==LAB_REVISION))return json({error:"Schema ou revisão Engine V2 indisponível"},409,true);
   const runId=await rpc("pf_test_start_run",{p_actor:actor.id,p_metadata:b.metadata||{}});
   return json({ok:true,runId},200,true);
  }
  if(b.operation==="run_status"){
   if(typeof b.runId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.runId))return json({error:"Execução inválida"},400,true);
   const rows=await select("pf_test_runs","select=id,status,metadata&id=eq."+encodeURIComponent(b.runId)+"&created_by=eq."+encodeURIComponent(actor.id)+"&limit=1");
   if(!Array.isArray(rows)||rows.length!==1)return json({error:"Execução não encontrada"},404,true);
   return json({runId:rows[0].id,status:rows[0].status,metadata:rows[0].metadata},200,true);
  }
  if(b.operation==="lab_progress"){
   if(typeof b.runId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.runId)||!scenarios.some(s=>s.id===b.scenarioId))return json({error:"Execução inválida"},400,true);
   return json(await rpc("pf_engine_lab_progress",{p_run:b.runId,p_actor:actor.id,p_scenario:b.scenarioId})||{nextTurn:0,session:null,calls:{customer:0,attendant:0}},200,true);
  }
  if(b.operation==="save_scenario"){
   if(typeof b.runId!=="string"||typeof b.scenarioId!=="string"||!scenarios.some(s=>s.id===b.scenarioId)||!b.result||typeof b.result!=="object")return json({error:"Relatório de cenário inválido"},400,true);
   await rpc("pf_test_save_scenario",{p_run:b.runId,p_actor:actor.id,p_scenario:b.scenarioId,p_result:b.result});
   return json({ok:true},200,true);
  }
  if(b.operation==="create_test_order"){
   if(typeof b.runId!=="string"||typeof b.scenarioId!=="string"||!scenarios.some(s=>s.id===b.scenarioId)||!b.cart||typeof b.cart!=="object")return json({error:"Pedido de teste inválido"},400,true);
   try{
    const rows=await select("pf_test_runs","select=metadata&id=eq."+encodeURIComponent(b.runId)+"&created_by=eq."+encodeURIComponent(actor.id)+"&status=eq.running&limit=1");
    if(!rows?.length)return json({error:"Execução inválida"},409,true);
    const session=rows[0].metadata?.durable===true?await rpc("pf_engine_lab_read",{p_run:b.runId,p_actor:actor.id,p_scenario:b.scenarioId}):null;
    if(rows[0].metadata?.durable===true&&(!session?.done||session.cart?.phase!=="confirmed"))return json({error:"Pedido durável ainda não confirmado"},409,true);
    const orderId=await rpc("pf_test_create_order",{p_run:b.runId,p_actor:actor.id,p_scenario:b.scenarioId,p_cart:session?.cart||b.cart});
    return json({ok:true,orderId},200,true);
   }catch(error){
    if([429,500,502,503,504].includes(error?.status)||["AbortError","TimeoutError","TypeError"].includes(error?.name))throw error;
    const message=String(error?.message||"");
    const allowed=["Execução de teste inválida","Carrinho não confirmado","Pedido incompleto","Entrega sem endereço ou pagamento","Bairro inválido","Taxa divergente","Troco não informado","Quantidade inválida","Produto inválido","Adicionais inválidos","Tamanho inválido","Sabores inválidos","Preço de sabor indisponível","Adicional inválido","Item não permite sabores/adicionais","Total divergente do catálogo"];
    const reason=allowed.find(x=>message.includes(x));
    return json({error:reason?"Pedido de teste não gravado: "+reason:"Pedido de teste não gravado. Verifique os dados do carrinho e o catálogo."},409,true);
   }
  }
  if(b.operation==="finish_run"){
   if(typeof b.runId!=="string"||!["completed","failed"].includes(b.status))return json({error:"Finalização inválida"},400,true);
   await rpc("pf_test_finish_run",{p_run:b.runId,p_actor:actor.id,p_status:b.status,p_summary:b.summary||{}});
   return json({ok:true},200,true);
  }
  if(b.operation==="cleanup_run"){
   if(typeof b.runId!=="string")return json({error:"Execução inválida"},400,true);
   return json(await rpc("pf_test_cleanup_run",{p_run:b.runId,p_actor:actor.id}),200,true);
  }
  cfg??=await configuration();
  const available=configuredProviders(cfg);
  const validChain=(chain,primary)=>chain===undefined||Array.isArray(chain)&&chain.length>=1&&chain.length<=3&&chain[0]===primary&&new Set(chain).size===chain.length&&chain.every(p=>available.includes(p));
  if(!scenarios.some(s=>s.id===b.scenarioId)||!available.includes(b.customerProvider)||!available.includes(b.attendantProvider)||!validChain(b.customerFallbackChain,b.customerProvider)||!validChain(b.attendantFallbackChain,b.attendantProvider))return json({error:"Cenário, provedores ou cadeia de fallback inválidos"},400,true);
  if(b.operation==="step"){
   if(b.durable===true){
    if(!actor||typeof b.runId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.runId)||!Number.isSafeInteger(b.turn)||b.turn<0||b.turn>13)return json({error:"Turno durável inválido"},400,true);
    const rows=await select("pf_test_runs","select=metadata&id=eq."+encodeURIComponent(b.runId)+"&created_by=eq."+encodeURIComponent(actor.id)+"&status=eq.running&limit=1");
    const meta=rows?.[0]?.metadata;
    if(!meta?.durable||meta.labRevision!==LAB_REVISION||!["customer","attendant"].every(role=>JSON.stringify(meta.providerChain?.[role])===JSON.stringify(role==="customer"?b.customerFallbackChain:b.attendantFallbackChain)))return json({error:"Execução incompatível com o modo durável"},409,true);
    const upstream=gatewayFetch(rpc,fetch,{intervalMs:b.providerIntervalMs,onEvent:(entry:unknown)=>console.log("PF_ENGINE_GATE",JSON.stringify(entry))});
    return json(await durableLabStep({rpc,actor:actor.id,body:b,execute:(session:unknown,onCustomer:any)=>evalStep({...b,session},cfg,upstream,{onCustomer})}),200,true);
   }
   return json(await evalStep(b,cfg,await engineReady()?gatewayFetch(rpc,fetch,{scope:"lab",intervalMs:b.providerIntervalMs}):fetch),200,true);
  }
  if(b.operation==="probe"&&probeIds.includes(b.scenarioId))return json(await probe(b,cfg,await engineReady()?gatewayFetch(rpc,fetch,{scope:"lab"}):fetch),200,true);
  if(b.operation==="run"&&internal)return json(await runScenario(b,cfg,await engineReady()?gatewayFetch(rpc,fetch,{scope:"lab"}):fetch),200,true);
  return json({error:"Operação inválida"},400,true);
 }catch(e){
  // An upstream model failure is not a malformed client request. Expose only
  // the allowlisted status, never the provider body, credentials or prompt.
  const message=String(e?.message||"");
  const provider=/^Provedor HTTP ([1-5]\d{2})$/.exec(message);
  const model=/^(MODEL_(?:LENGTH|EMPTY|JSON|SCHEMA))$/.exec(message);
  const timeout=["TimeoutError","AbortError"].includes(e?.name);
  const calls=e?.evalCalls||{customer:0,attendant:0};
  const providerAttempts=Array.isArray(e?.providerAttempts)?e.providerAttempts.slice(0,3):undefined;
  if(provider){
   const status=Number(provider[1]);
   return json({error:"Provedor "+(e?.providerRole==="attendant"?"do atendente":"do cliente virtual")+" retornou HTTP "+status+".",errorCode:"PROVIDER_HTTP_"+status,providerStatus:status,providerRole:e?.providerRole==="attendant"?"attendant":"customer",providerAttempts,providerDiagnostic:e?.providerDiagnostic,retryAfter:typeof e?.retryAfter==="string"?e.retryAfter.slice(0,64):null,pendingCustomer:e?.providerRole==="attendant"?e?.pendingCustomer:undefined,calls},status===429?429:502,true);
  }
  if(message==="GATEWAY_TOKEN_BUDGET"||message==="GATEWAY_INVALID_LIMIT")return json({error:"Orçamento configurado do provedor incompatível com a requisição.",errorCode:message,providerRole:e?.providerRole==="attendant"?"attendant":"customer",providerAttempts,calls,pendingCustomer:e?.pendingCustomer},422,true);
  if(message==="GATEWAY_DEFERRED")return json({error:"Gateway ocupado; o turno permanece pendente.",errorCode:message,providerRole:e?.providerRole==="attendant"?"attendant":"customer",providerAttempts,calls,retryAfter:e?.retryAfter||null,pendingCustomer:e?.pendingCustomer},503,true);
  if(message==="LAB_TURN_BUSY"||message==="LAB_TURN_CONFLICT"||message==="LAB_TURN_STALE")return json({error:"Turno ocupado ou incompatível com o checkpoint.",errorCode:message,retryAfter:e?.retryAfter||null},message==="LAB_TURN_CONFLICT"?409:503,true);
  if(message==="TURN_BUDGET_EXHAUSTED")return json({error:"Orçamento de processamento do turno esgotado.",errorCode:message,providerRole:"attendant",providerAttempts,calls,turnBudget:e?.turnBudget,pendingCustomer:e?.pendingCustomer},422,true);
  if(model)return json({error:"O cliente virtual recebeu uma resposta inválida do provedor.",errorCode:model[1],providerRole:e?.providerRole==="attendant"?"attendant":"customer",providerAttempts,calls},502,true);
  if(timeout)return json({error:"Tempo esgotado ao consultar o provedor.",errorCode:e?.providerRole==="attendant"?"ATTENDANT_PROVIDER_TIMEOUT":"CUSTOMER_PROVIDER_TIMEOUT",providerRole:e?.providerRole==="attendant"?"attendant":"customer",providerAttempts,calls,pendingCustomer:e?.providerRole==="attendant"?e?.pendingCustomer:undefined},504,true);
  const runtimeType=["TypeError","RangeError","SyntaxError","ReferenceError","URIError"].includes(e?.name)?e.name:"UNKNOWN";
  return json({error:e.status===401?"Sessão inválida":e.status===403?"Acesso negado":"Falha interna no laboratório.",errorCode:e.status===401?"UNAUTHORIZED":e.status===403?"FORBIDDEN":"LAB_RUNTIME",runtimeType},e.status===401?401:e.status===403?403:500,true)
 }
});

