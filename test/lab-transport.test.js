import test from "node:test";
import assert from "node:assert/strict";
import {createSemaphore,isTransient,createRateGate,rateLimitDelay,runWithRateGate,writeJsonCheckpoint,validateResumeCheckpoint} from "../scripts/pizza-flow-lab.mjs";
import {pacedLabFetch,evalStep,labProviderDiagnostic,diagnoseProvider} from "../supabase/functions/_shared/dialogue-eval.js";

test("lab transport: 25 simultaneous workers never exceed five in-flight requests",async()=>{
 const run=createSemaphore(5);let active=0,peak=0;
 const results=await Promise.all(Array.from({length:25},(_,i)=>run(async()=>{
  active++;peak=Math.max(peak,active);
  try{await new Promise(resolve=>setImmediate(resolve));return i;}
  finally{active--;}
 })));
 assert.equal(peak,5);
 assert.equal(active,0);
 assert.deepEqual(results,Array.from({length:25},(_,i)=>i));
});
test("lab transport: serialized writes release their slot even when a write fails",async()=>{
 const run=createSemaphore(1);let active=0,peak=0;
 const results=await Promise.allSettled(Array.from({length:25},(_,i)=>run(async()=>{
  active++;peak=Math.max(peak,active);
  try{await new Promise(resolve=>setImmediate(resolve));if(i===8)throw Error("write failed");return i;}
  finally{active--;}
 })));
 assert.equal(peak,1);
 assert.equal(results.filter(x=>x.status==="fulfilled").length,24);
 assert.equal(results[8].status,"rejected");
 assert.equal(active,0);
});
test("lab transport: transient transport failures are retryable but authentication and validation errors are not",()=>{
 for(const status of [429,500,502,503,504,546])assert.equal(isTransient({status}),true);
 for(const status of [400,401,403,404,409,422])assert.equal(isTransient({status}),false);
 assert.equal(isTransient({name:"TimeoutError"}),true);
 assert.equal(isTransient({name:"TypeError"}),true);
});

test("lab rate gate: all waiting workers respect the same cooldown and extensions",async()=>{
 let now=1000;const waits=[];
 const gate=createRateGate({now:()=>now,wait:async ms=>{waits.push(ms);now+=ms;}});
 gate.defer(60000);
 gate.defer(2000);
 await Promise.all(Array.from({length:25},()=>gate.ready()));
 assert.equal(now,61000);
 assert.deepEqual(waits,[60000]);
 gate.defer(90000);await gate.ready();assert.equal(now,151000);
});
test("lab rate gate: respects Retry-After and enforces a sixty second minimum",()=>{
 assert.equal(rateLimitDelay({retryAfter:"120"},0),120000);
 assert.equal(rateLimitDelay({retryAfter:"3"},0),60000);
 assert.equal(rateLimitDelay({data:{retryAfter:"180"}},0),180000);
 assert.equal(rateLimitDelay({},0),60000);
});

test("lab upstream pacing spaces each internal HTTP call and stops repeated requests to a throttled host",async()=>{
 let now=1000;const actual=[];
 const paced=pacedLabFetch(async url=>{actual.push([url,now]);return {status:actual.length===2?429:200,headers:{get:()=> "120"}};},5000,{now:()=>now,wait:async ms=>{now+=ms;}});
 const n="https://integrate.api.nvidia.com/v1/chat/completions",k="https://ai-gateway.kilo.ai/api/gateway/chat/completions";
 await paced(n);await paced(n);
 await assert.rejects(()=>paced(n),e=>e.status===429&&e.retryAfter==="120"&&e.labBlocked===true);
 await paced(k);
 assert.deepEqual(actual,[[n,1000],[n,6000],[k,11000]]);
});
test("lab resumed customer checkpoint does not call the client model again",async()=>{
 const cfg={NVIDIA_API_KEY:"fake",NVIDIA_MODEL:"fake",settings:{provider:"nvidia"}};
 const pendingCustomer={reply:"Quero uma Coca-Cola de 2 litros",provider:"nvidia",attempts:[{provider:"nvidia",ok:true}],httpOk:true,httpCalls:1};
 let calls=0;
 const result=await evalStep({scenarioId:"drink_only",customerProvider:"nvidia",attendantProvider:"nvidia",customerFallbackChain:["nvidia"],attendantFallbackChain:["nvidia"],session:{trace:[],cart:null,pendingCustomer},providerIntervalMs:500},cfg,async()=>{calls++;throw Error("unexpected upstream call");});
 assert.equal(calls,0);
 assert.equal(result.calls.customer,0);
 assert.equal(result.trace[0].text,pendingCustomer.reply);
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].product,10);
});

test("lab diagnostics expose only safe throttle metadata and classify quota failures",async()=>{
 const response=new Response(JSON.stringify({error:{message:"Daily quota exhausted",private:"SECRET_VALUE"}}),{status:429,headers:{"Retry-After":"120","X-RateLimit-Remaining":"0","Authorization":"SECRET_KEY"}});
 const d=await labProviderDiagnostic(response);
 assert.equal(d.reason,"quota_or_billing");
 assert.equal(d.headers["retry-after"],"120");
 assert.equal(d.headers["x-ratelimit-remaining"],"0");
 assert.doesNotMatch(JSON.stringify(d),/SECRET/);
 assert.equal((await response.json()).error.message,"Daily quota exhausted");
});
test("lab provider diagnosis performs one synthetic request and never returns raw credentials or provider errors",async()=>{
 let calls=0;
 const result=await diagnoseProvider("nvidia",{NVIDIA_API_KEY:"secret",NVIDIA_MODEL:"fake",settings:{provider:"nvidia"}},async()=>{
  calls++;return new Response('{"error":{"message":"Too many requests","detail":"SECRET_KEY"}}',{status:429,headers:{"Retry-After":"30"}});
 });
 assert.equal(calls,1);
 assert.equal(result.ok,false);
 assert.equal(result.errorCode,"PROVIDER_HTTP_429");
 assert.equal(result.diagnostic.reason,"request_rate");
 assert.doesNotMatch(JSON.stringify(result),/secret/i);
});
test("lab admin authentication checks only identity and current active profile, not the dashboard snapshot",async()=>{
 const prior=globalThis.Deno;
 globalThis.Deno={env:{get:()=>""}};
 try{
  const {authenticateLabAdmin}=await import("../supabase/functions/_shared/common.js");
  const id="00000000-0000-4000-8000-000000000001";
  const req=new Request("https://example.invalid",{headers:{authorization:"Bearer synthetic"}});
  const calls=[];
  const actor=await authenticateLabAdmin(req,async path=>{
   calls.push(path);
   return path==="/auth/v1/user"?{id,user_metadata:{role:"cash"}}:[{id,role:"admin",active:true}];
  });
  assert.equal(actor.id,id);
  assert.equal(calls.length,2);
  assert.doesNotMatch(calls.join(" "),/snapshot/);
  for(const profile of [{id,role:"cash",active:true},{id,role:"admin",active:false},{id:"other",role:"admin",active:true}]){
   await assert.rejects(()=>authenticateLabAdmin(req,async path=>path==="/auth/v1/user"?{id,user_metadata:{role:"admin"}}:[profile]),e=>e.status===403);
  }
 }finally{if(prior===undefined)delete globalThis.Deno;else globalThis.Deno=prior;}
});

test("rate gate releases transport when a pause begins while waiting for a slot",async()=>{
 let now=0,acquires=0,holding=false;
 const gate=createRateGate({now:()=>now,wait:async ms=>{assert.equal(holding,false);now+=ms;}});
 const output=await runWithRateGate(gate,async task=>{
  acquires++;holding=true;
  try{if(acquires===1)gate.defer(60000);return await task();}
  finally{holding=false;}
 },()=>42);
 assert.equal(output,42);assert.equal(acquires,2);assert.equal(now,60000);
});
test("lab local checkpoint preserves the latest complete JSON turn",async()=>{
 const {mkdtemp,readFile,rm}=await import("node:fs/promises");
 const {tmpdir}=await import("node:os");
 const {join}=await import("node:path");
 const dir=await mkdtemp(join(tmpdir(),"pf-checkpoint-"));
 try{
  const path=join(dir,"scenario.json");
  await writeJsonCheckpoint(path,{turn:1,session:{trace:[]}});
  await writeJsonCheckpoint(path,{turn:2,session:{trace:[{text:"Pedido"}]}});
  assert.deepEqual(JSON.parse(await readFile(path,"utf8")),{turn:2,session:{trace:[{text:"Pedido"}]}});
 }finally{await rm(dir,{recursive:true,force:true});}
});
test("lab diagnostics recognize explicit RPM and TPM abbreviations",async()=>{
 for(const [message,reason] of [["TPM exceeded","token_rate"],["RPM exceeded","request_rate"]]){
  const d=await labProviderDiagnostic(new Response(JSON.stringify({error:{message}}),{status:429}));
  assert.equal(d.reason,reason);
 }
});

test("turn runtime shares a finite request budget between providers",async()=>{
 const {createTurnBudget}=await import("../supabase/functions/_shared/autonomy.js");
 const budget=createTurnBudget({maxCalls:2,maxMs:55000});
 let actual=0;
 const wrapped=budget.wrap(async()=>{actual++;return {status:200};});
 await wrapped("https://integrate.api.nvidia.com/v1/chat/completions");
 await wrapped("https://openrouter.ai/api/v1/chat/completions");
 await assert.rejects(()=>wrapped("https://ai-gateway.kilo.ai/api/v1/chat/completions"),e=>e.code==="TURN_BUDGET_EXHAUSTED"&&e.budgetReason==="calls");
 assert.equal(actual,2);
 assert.equal(budget.snapshot().exhausted,"calls");
});
test("turn runtime refuses an upstream request after its shared deadline",async()=>{
 const {createTurnBudget}=await import("../supabase/functions/_shared/autonomy.js");
 let now=0,calls=0;
 const budget=createTurnBudget({maxCalls:6,maxMs:55000,now:()=>now});
 const wrapped=budget.wrap(async()=>{calls++;return {status:200};});
 await wrapped("https://integrate.api.nvidia.com");
 now=55000;
 await assert.rejects(()=>wrapped("https://integrate.api.nvidia.com"),e=>e.budgetReason==="deadline");
 assert.equal(calls,1);
 assert.equal(budget.snapshot().exhausted,"deadline");
});
test("turn runtime preserves the upstream abort signal",async()=>{
 const {createTurnBudget}=await import("../supabase/functions/_shared/autonomy.js");
 const controller=new AbortController();
 const budget=createTurnBudget({maxCalls:2,maxMs:55000});
 await budget.wrap(async(url,init)=>{
  assert.equal(init.signal.aborted,false);controller.abort();
  assert.equal(init.signal.aborted,true);
  return {status:200};
 })("https://integrate.api.nvidia.com",{signal:controller.signal});
});

test("resume accepts only a matching complete checkpoint and rejects a different run or revision",()=>{
 const expected={runId:"run-one",scenarioId:"checkout",labRevision:"audit-6",gitCommit:"commit-one"};
 const saved={...expected,turn:1,calls:{customer:1,attendant:2},session:{trace:[{role:"customer",text:"Quero uma pizza"},{role:"assistant",text:"Qual tamanho?"}],cart:{items:[]},done:false}};
 assert.deepEqual(validateResumeCheckpoint(saved,expected),saved);
 for(const field of ["runId","scenarioId","labRevision","gitCommit"]){
  assert.throws(()=>validateResumeCheckpoint({...saved,[field]:"other"},expected),/incompatível/);
 }
 assert.throws(()=>validateResumeCheckpoint({...saved,session:{trace:[{role:"customer",text:"incomplete"}]}},expected),/Histórico inválido/);
 assert.throws(()=>validateResumeCheckpoint({...saved,calls:{customer:-1,attendant:1}},expected),/Contadores inválidos/);
});
test("resume keeps an already generated pending client message without advancing the turn",()=>{
 const expected={runId:"run-one",scenarioId:"checkout",labRevision:"audit-6",gitCommit:"commit-one"};
 const pending={reply:"Meu nome é Ana Teste",provider:"nvidia"};
 const saved={...expected,turn:0,calls:{customer:1,attendant:1},session:{trace:[],pendingCustomer:pending}};
 assert.deepEqual(validateResumeCheckpoint(saved,expected).session.pendingCustomer,pending);
});
