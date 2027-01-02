import test from "node:test";
import assert from "node:assert/strict";
import {reviewFingerprint,canCommitReviewedOrder,commitApproval,normalizeReviewCart,reviewReady} from "../supabase/functions/_shared/order-state.js";
import {gatewayFetch,durableLabStep,retryAfterMs,providerBudget,requestBudget,remainingQuotaDelay} from "../supabase/functions/_shared/engine-gateway.js";

const reviewed=()=>({phase:"review",awaiting:"review",items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],quote:{lines:[{name:"Calabresa",qty:1,price:4800,note:""}],subtotal:4800,fee:0,total:4800},customer:"Ana Teste",mode:"pickup",method:"Pix",pixTiming:"pickup",address:"",zone:"",changeFor:null});
test("V2 confirmation binds every commercial field and requires current standalone approval",async()=>{
 const cart=reviewed();cart.reviewFingerprint=await reviewFingerprint(cart);
 const next={...cart,phase:"confirmed",awaiting:""};
 assert.equal(await canCommitReviewedOrder(cart,next,"Sim, pode confirmar."),true);
 for(const patch of [{customer:"Maria Teste"},{mode:"dine_in"},{method:"Cartão"},{address:"Rua Exemplo 5"},{items:[{...cart.items[0],note:"Sem cebola"}]}]){
  assert.equal(await canCommitReviewedOrder(cart,{...next,...patch},"Sim"),false);
 }
 assert.equal(await canCommitReviewedOrder({...cart,reviewFingerprint:null},next,"Sim"),false);
 assert.equal(await canCommitReviewedOrder(cart,next,"Sim, mas quero mudar a pizza."),false);
 assert.equal(commitApproval("Pode confirmar?"),false);
});
test("gateway does not call upstream when another worker holds the provider lease",async()=>{
 let calls=0;
 const wrapped=gatewayFetch(async(name)=>{assert.equal(name,"pf_engine_provider_acquire");return {status:"deferred",reason:"capacity",retryMs:90000}},async()=>{calls++;});
 await assert.rejects(()=>wrapped("https://integrate.api.nvidia.com/v1/chat/completions"),e=>e.status===503&&e.retryAfter==="5"&&e.labBlocked);
 assert.equal(calls,0);
});
test("gateway releases the exact lease and passes sanitized upstream cooldown",async()=>{
 const events=[],operations=[];
 const rpc=async(name,args)=>{operations.push({name,args});return name.endsWith("acquire")?{status:"acquired",lease:"lease-one"}:{status:"released",cooldownMs:120000}};
 const wrapped=gatewayFetch(rpc,async()=>new Response("",{status:429,headers:{"Retry-After":"90"}}),{scope:"live",onEvent:e=>events.push(e)});
 const response=await wrapped("https://integrate.api.nvidia.com/v1/chat/completions");
 assert.equal(response.status,429);
 assert.equal(operations[0].args.p_scope,"live");
 assert.equal(operations[1].args.p_lease,"lease-one");
 assert.equal(operations[1].args.p_retry_ms,90000);
 assert.equal(events.at(-1).retryMs,120000);
 assert.equal(retryAfterMs("bad",0),0);
});
test("durable lab uses saved checkpoint and stages the utterance before completing",async()=>{
 const calls=[],checkpoint={trace:[],cart:null},pending={reply:"Quero uma pizza",provider:"nvidia"};
 const rpc=async(name,args)=>{calls.push({name,args});return name.endsWith("claim")?{status:"acquired",lease:"lease-one",session:checkpoint}:{status:"saved"}};
 const result={trace:[],cart:null,done:false,calls:{customer:1,attendant:1}};
 const value=await durableLabStep({rpc,actor:"actor",body:{runId:"run",scenarioId:"checkout",turn:0},execute:async(session,stage)=>{assert.deepEqual(session,checkpoint);await stage(pending);return result}});
 assert.deepEqual(value,result);
 assert.deepEqual(calls.map(x=>x.name),["pf_engine_lab_claim","pf_engine_lab_stage","pf_engine_lab_checkpoint"]);
 assert.deepEqual(calls[1].args.p_session.pendingCustomer,pending);
 assert.equal(calls[2].args.p_complete,true);
});
test("durable lab returns cached turn without generating a new client message",async()=>{
 const session={done:true,trace:[]};let generated=0;
 const result=await durableLabStep({rpc:async()=>({status:"cached",session}),actor:"actor",body:{runId:"run",scenarioId:"checkout",turn:0},execute:async()=>{generated++;}});
 assert.deepEqual(result,session);assert.equal(generated,0);
});
test("durable lab does not overwrite an uncertain completion",async()=>{
 const actions=[];
 const rpc=async(name)=>{actions.push(name);if(name.endsWith("claim"))return {status:"acquired",lease:"lease-one",session:null};throw Error("response lost")};
 await assert.rejects(()=>durableLabStep({rpc,actor:"actor",body:{runId:"run",scenarioId:"checkout",turn:0},execute:async()=>({done:true})}),/response lost/);
 assert.deepEqual(actions,["pf_engine_lab_claim","pf_engine_lab_checkpoint"]);
});

test("gateway uses explicit RPM/TPM and records measured tokens without sending payload into RPC",async()=>{
 const ops=[],events=[];
 const fetcher=async()=>new Response(JSON.stringify({usage:{total_tokens:123},choices:[]}),{status:200,headers:{"x-ratelimit-remaining-tokens":"0","x-ratelimit-reset-tokens":"12s"}});
 const wrapped=gatewayFetch(async(name,args)=>{ops.push({name,args});return name.endsWith("acquire")?{status:"acquired",lease:"lease"}:{status:"released",cooldownMs:12000}},fetcher,{limits:()=>({rpm:30,tpm:10000}),onEvent:e=>events.push(e)});
 const res=await wrapped("https://integrate.api.nvidia.com/v1/chat/completions",{body:JSON.stringify({model:"test/model",messages:[{content:"SECRET_PROMPT"}],max_tokens:100}),headers:{Authorization:"SECRET_KEY"}});
 assert.equal((await res.json()).usage.total_tokens,123);
 assert.equal(ops[0].args.p_rpm,30);assert.equal(ops[0].args.p_tpm,10000);
 assert.equal(ops[0].args.p_model,"test/model");
 assert.ok(ops[0].args.p_estimated_tokens>=100);
 assert.equal(ops[1].args.p_actual_tokens,123);
 assert.equal(ops[1].args.p_quota_reset_ms,12000);
 assert.doesNotMatch(JSON.stringify({ops,events}),/SECRET/);
});
test("gateway waits for short spacing, not a full provider cooldown",async()=>{
 let now=0,attempts=0,actual=0;
 const wrapped=gatewayFetch(async(name)=>name.endsWith("acquire")?(++attempts===1?{status:"deferred",reason:"spacing",retryMs:1000}:{status:"acquired",lease:"lease"}):{status:"released"},async()=>{actual++;return new Response("{}",{status:200});},{now:()=>now,wait:async ms=>{now+=ms;},limits:()=>({rpm:0,tpm:0})});
 await wrapped("https://integrate.api.nvidia.com/v1/chat/completions");
 assert.equal(attempts,2);assert.equal(actual,1);assert.equal(now,1005);
});
test("gateway rejects impossible configured token budget without upstream calls",async()=>{
 let actual=0;
 const wrapped=gatewayFetch(async()=>({status:"rejected",reason:"request_exceeds_token_budget"}),async()=>{actual++;},{limits:()=>({rpm:0,tpm:10})});
 await assert.rejects(()=>wrapped("https://integrate.api.nvidia.com"),e=>e.status===422&&e.message==="GATEWAY_TOKEN_BUDGET");
 assert.equal(actual,0);
 assert.deepEqual(providerBudget("nvidia",name=>({"PF_NVIDIA_RPM":"60","PF_NVIDIA_TPM":"120000"}[name])),{rpm:60,tpm:120000});
 assert.throws(()=>providerBudget("nvidia",()=>"bad"),/GATEWAY_INVALID_LIMIT/);
 assert.equal(requestBudget({body:"{}"}).model,"unknown");
 assert.equal(remainingQuotaDelay(new Headers({"x-ratelimit-remaining-requests":"0","x-ratelimit-reset-requests":"5s"}),0),5000);
});
test("lab auth refresh is single flight across parallel workers",async()=>{
 const {createSessionToken}=await import("../scripts/pizza-flow-lab.mjs");
 let now=0,refreshes=0;
 const token=createSessionToken({access_token:"first",refresh_token:"refresh",expires_in:600},async()=>{refreshes++;await new Promise(resolve=>setImmediate(resolve));return {access_token:"second",refresh_token:"rotated",expires_in:600}},{now:()=>now});
 assert.equal(await token(),"first");now=500000;
 assert.deepEqual(await Promise.all(Array.from({length:25},()=>token())),Array(25).fill("second"));
 assert.equal(refreshes,1);
});
test("lab staging configuration refuses non-Supabase URLs and partial configuration",async()=>{
 const {labTarget}=await import("../scripts/pizza-flow-lab.mjs");
 assert.throws(()=>labTarget({PF_LAB_SUPABASE_URL:"https://example.invalid",PF_LAB_SUPABASE_ANON_KEY:"sb_publishable_fixture",PF_LAB_ADMIN_EMAIL:"admin@example.invalid"}),/URL de homologação inválida/);
 assert.throws(()=>labTarget({PF_LAB_SUPABASE_ANON_KEY:"sb_publishable_fixture"}),/juntos/);
 assert.equal(labTarget({PF_LAB_SUPABASE_URL:"https://fixture.supabase.co",PF_LAB_SUPABASE_ANON_KEY:"sb_publishable_fixture",PF_LAB_ADMIN_EMAIL:"admin@example.invalid"}).staging,true);
});

test("V2 integrates a complete pickup review with the existing commercial engine",async()=>{
 const {seed}=await import("../supabase/functions/_shared/core.js");
 const {cartTurnAi}=await import("../supabase/functions/_shared/cart.js");
 const settings={provider:"nvidia",test_mode:true,engine_v2:true,history:[],upsell:true};
 const noModel=async()=>{throw Error("explicit checkout should not require provider");};
 const state=seed();
 const a=await cartTurnAi(state,null,"Oi, quero uma pizza grande de calabresa, só uma, pra retirar no balcão. Meu nome é Ana Teste. Vou pagar Pix na retirada e não quero bebida.",settings,{},noModel);
 assert.equal(a.cart.phase,"review");
 assert.equal(a.cart.reviewFingerprint,await reviewFingerprint(a.cart));
 assert.equal(a.cart.pixTiming,"pickup");
 assert.match(a.reply,/Pagamento: Pix na retirada/);
 const b=await cartTurnAi(state,a.cart,"Sim.",settings,{},noModel);
 assert.equal(b.cart.phase,"confirmed");
 assert.equal(b.cart.quote.total,4800);
});
test("V2 refuses review fingerprint without complete checkout and preserves invalid advance Pix",()=>{
 const cart=reviewed();
 assert.equal(reviewReady(cart),true);
 assert.equal(reviewReady({...cart,customer:""}),false);
 assert.equal(reviewReady({...cart,mode:"delivery",address:"",zone:""}),false);
 assert.equal(normalizeReviewCart({...cart,mode:"dine_in",pixTiming:""}).pixTiming,"establishment");
 assert.equal(reviewReady(normalizeReviewCart({...cart,pixTiming:"advance"})),false);
});

test("V2 handles exact catalog purchase locally, but refuses to guess an unknown modifier",async()=>{
 const {seed}=await import("../supabase/functions/_shared/core.js");
 const {cartTurnAi}=await import("../supabase/functions/_shared/cart.js");
 const state=seed(),settings={provider:"nvidia",engine_v2:true,test_mode:true,history:[],upsell:true};
 let calls=0;
 const a=await cartTurnAi(state,null,"Quero uma pizza grande de calabresa",settings,{},async()=>{calls++;throw Error("unexpected");});
 assert.equal(calls,0);assert.equal(a.modelUsed,false);assert.equal(a.rule,"deterministic_v2_exact_purchase");
 assert.equal(a.cart.items.length,1);assert.equal(a.cart.items[0].size,"G");assert.match(a.reply,/48,00/);
 const b=await cartTurnAi(state,null,"Quero uma pizza grande de calabresa com ingrediente misterioso",settings,{},async()=>{throw Error("not configured");});
 assert.notEqual(b.rule,"deterministic_v2_exact_purchase");
});
test("scheduled capacity never spends the upstream failure budget",async()=>{
 const {retryCall}=await import("../scripts/pizza-flow-lab.mjs");
 let now=0,n=0;
 const result=await retryCall(async task=>task(),null,{operation:"step",scenarioId:"checkout"},()=>{},{invoke:async()=>{
  n++;
  if(n<=7)throw Object.assign(Error("pending"),{status:503,data:{errorCode:"GATEWAY_DEFERRED",retryAfter:"15"}});
  if(n===8)throw Object.assign(Error("upstream"),{status:502});
  return {done:true};
 },wait:async ms=>{now+=ms;},now:()=>now,jitter:()=>0,log:()=>{}});
 assert.equal(n,9);assert.equal(now,107000);assert.equal(result.done,true);
});
test("shared gateway cooldown is scheduling, not a new HTTP 429",async()=>{
 let actual=0;
 const wrapped=gatewayFetch(async()=>({status:"deferred",reason:"cooldown",retryMs:65000}),async()=>{actual++;},{limits:()=>({rpm:0,tpm:0})});
 await assert.rejects(()=>wrapped("https://integrate.api.nvidia.com"),e=>e.status===503&&e.message==="GATEWAY_DEFERRED"&&e.retryAfter==="65");
 assert.equal(actual,0);
});
