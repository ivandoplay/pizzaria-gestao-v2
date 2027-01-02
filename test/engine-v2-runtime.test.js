import test from "node:test";
import assert from "node:assert/strict";
import {reviewFingerprint,canCommitReviewedOrder,commitApproval} from "../supabase/functions/_shared/order-state.js";
import {gatewayFetch,durableLabStep,retryAfterMs} from "../supabase/functions/_shared/engine-gateway.js";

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
