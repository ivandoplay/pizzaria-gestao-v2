import {seed} from "../_shared/core.js";
import {cartTurnAi as cartTurn} from "../_shared/cart.js";
import {dialogueOutcome} from "../_shared/conversation.js";
import {authenticate,configuration,equalSecret,json,parse,cors} from "../_shared/common.js";
import {scenarios,configuredProviders,evalStep,runScenario,probe,probeIds} from "../_shared/dialogue-eval.js";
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
async function persistLab(path:string,method:string,body:unknown){
 const base=String(Deno.env.get("SUPABASE_URL")||"").replace(/\/+$/,"");
 const key=String(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"");
 if(!base||!key)throw Error("Persistência do laboratório indisponível");
 const response=await fetch(base+"/rest/v1/"+path,{method,headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error("Falha ao salvar evidência do laboratório ("+response.status+")");
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return json({error:"Método não permitido"},405,true);
 try{
  // The queue secret already used for internal PizzaFlow jobs authorizes bounded, synthetic batches.
  // Browser operations require the existing authenticated administrator role.
  const cfg=await configuration();
  const internal=req.headers.has("x-pf-audit-signature")&&await signedAudit(req.clone(),cfg.WEBHOOK_SECRET);
  const actor=internal?null:await authenticate(req);
  const b=await parse(req,64000);
  // Internal single-turn audit. No customer database, order commits or outbound messaging.
  if(internal&&b.operation==="turn"){
   const p=b.attendantProvider;
   if(!["nvidia","openrouter","kilo"].includes(p)||!configuredProviders(cfg).includes(p)||typeof b.text!=="string"||!b.text.trim()||b.text.length>1000||!Array.isArray(b.history)||b.history.length>16)return json({error:"Invalid audit turn"},400,true);
   const model=cfg[p.toUpperCase()+"_MODEL"]||(p==="nvidia"?cfg.settings.model:null);
   const env={[p.toUpperCase()+"_MODEL"]:model,[p.toUpperCase()+"_API_KEY"]:cfg[p.toUpperCase()+"_API_KEY"]};
   const settings={provider:p,agent_ops:true,test_mode:true,emoji:false,upsell:true,history:b.history,customerMemory:null,hours:{},instructions:"Somente simulação."};
   const statuses:number[]=[];
   const result=await cartTurn(seed(),b.cart,b.text,settings,env,async(url:string,options:RequestInit)=>{
    const r=await fetch(url,options);statuses.push(r.status);return r;
   });
   return json({...dialogueOutcome(result,b.cart,settings),statuses},200,true);
  }
  if(b.operation==="list")return json({evaluatorVersion:"2026-12-28-ai-autonomy-v3-lab",providers:configuredProviders(cfg),probeIds,scenarios:scenarios.map(({id,persona})=>({id,persona}))},200,true);
  if(b.operation==="create_run"){
   if(!actor?.id||b.evaluatorVersion!=="2026-12-28-ai-autonomy-v3-lab")return json({error:"Versão ou sessão inválida"},400,true);
   const id=crypto.randomUUID();
   await persistLab("pf_lab_runs","POST",{id,actor_id:actor.id,branch:"feat/ai-autonomous-tool-loop-20261228",evaluator_version:b.evaluatorVersion,status:"running"});
   return json({runId:id,status:"running"},200,true);
  }
  if(b.operation==="save_error"){
   if(!actor?.id||!/^[0-9a-f-]{36}$/i.test(String(b.runId||""))||!scenarios.some(s=>s.id===b.scenarioId))return json({error:"Execução ou cenário inválido"},400,true);
   await persistLab("pf_lab_scenarios?on_conflict=run_id,scenario_id","POST",{run_id:b.runId,scenario_id:b.scenarioId,trace:Array.isArray(b.trace)?b.trace:[],cart:b.cart||null,grade:{passed:false,failed:["runtime_error"]},calls:b.calls||{},elapsed_ms:0,error:String(b.error||"Falha de execução").slice(0,1000),done:true,updated_at:new Date().toISOString()});
   return json({saved:true},200,true);
  }
  if(b.operation==="finish_run"){
   if(!actor?.id||!/^[0-9a-f-]{36}$/i.test(String(b.runId||"")))return json({error:"Execução inválida"},400,true);
   await persistLab("pf_lab_runs?id=eq."+encodeURIComponent(b.runId)+"&actor_id=eq."+encodeURIComponent(actor.id),"PATCH",{status:"completed",finished_at:new Date().toISOString(),summary:b.summary||{}});
   return json({saved:true},200,true);
  }
  if(!scenarios.some(s=>s.id===b.scenarioId)||!configuredProviders(cfg).includes(b.customerProvider)||!configuredProviders(cfg).includes(b.attendantProvider))return json({error:"Cenário ou provedores inválidos"},400,true);
  if(b.operation==="step"){
   const result=await evalStep(b,cfg);
   if(b.runId){
    if(!/^[0-9a-f-]{36}$/i.test(String(b.runId)))return json({error:"Execução inválida"},400,true);
    await persistLab("pf_lab_scenarios?on_conflict=run_id,scenario_id","POST",{run_id:b.runId,scenario_id:b.scenarioId,trace:result.trace||[],cart:result.cart||null,grade:result.grade||{},calls:result.calls||{},elapsed_ms:result.elapsedMs||0,error:result.errorCode||null,done:!!result.done,updated_at:new Date().toISOString()});
   }
   return json(result,200,true);
  }
  if(b.operation==="probe"&&probeIds.includes(b.scenarioId))return json(await probe(b,cfg),200,true);
  if(b.operation==="run"&&internal)return json(await runScenario(b,cfg),200,true);
  return json({error:"Operação inválida"},400,true);
 }catch(e){
  // An upstream model failure is not a malformed client request. Expose only
  // the allowlisted status, never the provider body, credentials or prompt.
  const code=/^Provedor HTTP ([1-5]\d{2})$/.exec(String(e?.message||""));
  if(code&&e?.evalCalls){const status=Number(code[1]);return json({error:"Provedor do cliente virtual retornou HTTP "+status+".",providerStatus:status,providerRole:"customer",calls:e.evalCalls},status===429?429:502,true)}
  return json({error:e.status===401?"Sessão inválida":e.status===403?"Acesso negado":"Falha no laboratório; consulte configuração e disponibilidade dos provedores."},e.status===401?401:e.status===403?403:400,true)
 }
});

