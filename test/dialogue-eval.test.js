import test from "node:test";
import assert from "node:assert/strict";
import {gradeScenario,scenarios,configuredProviders,evalStep} from "../supabase/functions/_shared/dialogue-eval.js";
const scenario=id=>scenarios.find(s=>s.id===id);
test("judge rejects verbal success without correct cart",()=>{
 const r=gradeScenario(scenario("checkout"),{phase:"confirmed",items:[],method:"Pix",pixTiming:"delivery"},[{role:"customer",text:"Sim"},{role:"assistant",text:"Confirmado!"}]);assert.equal(r.passed,false);assert.ok(r.failed.includes("exact_items"));
});
test("judge accepts exact synthetic pickup and recomputes total",()=>{
 const c={phase:"confirmed",mode:"pickup",method:"Pix",pixTiming:"delivery",customer:"Ana Teste",quote:{total:4800},items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}]};
 const t=[{role:"customer",text:"Sim"},{role:"assistant",text:"Pedido confirmado na simulação!"}];assert.equal(gradeScenario(scenario("checkout"),c,t).passed,true);c.quote.total=1;assert.equal(gradeScenario(scenario("checkout"),c,t).passed,false);
});
test("providers are distinct and strictly isolated",async()=>{
 const cfg={settings:{provider:"gemini",model:"test"},GEMINI_API_KEY:"fake",NVIDIA_API_KEY:"fake2",NVIDIA_MODEL:"test2"};
 assert.deepEqual(configuredProviders(cfg),["gemini","nvidia"]);
 await assert.rejects(()=>evalStep({scenarioId:"checkout",customerProvider:"gemini",attendantProvider:"gemini"},cfg),/distintos/);
 const fake=async(url)=>{assert.match(url,/generativelanguage/);return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify({reply:"Quero uma pizza grande de calabresa",order:null})}]}}]})}};
 const r=await evalStep({scenarioId:"checkout",customerProvider:"gemini",attendantProvider:"nvidia"},cfg,fake);assert.equal(r.cart.items[0].product,1);assert.equal(r.calls.customer,1);assert.equal(r.calls.attendant,0);
});

test("pix judge recognizes direct advance refusal, requires an allowed payment alternative",()=>{
 const trace=[{role:"customer",text:"Posso pagar antes?"},{role:"assistant",text:"Não trabalhamos com Pix antecipado. Você pode pagar por Pix quando receber o pedido ou retirar no balcão."}];
 assert.equal(gradeScenario(scenario("pix"),null,trace).passed,true);
 assert.equal(gradeScenario(scenario("pix"),null,[{role:"assistant",text:"Aceitamos Pix."}]).passed,false);
});
