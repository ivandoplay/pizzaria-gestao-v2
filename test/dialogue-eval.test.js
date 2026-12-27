import test from "node:test";
import assert from "node:assert/strict";
import {gradeScenario,scenarios,configuredProviders,evalStep} from "../supabase/functions/_shared/dialogue-eval.js";
import {seed,catalogItem} from "../supabase/functions/_shared/core.js";
const scenario=id=>scenarios.find(s=>s.id===id);
test("judge rejects verbal success without correct cart",()=>{
 const r=gradeScenario(scenario("checkout"),{phase:"confirmed",items:[],method:"Pix",pixTiming:"delivery"},[{role:"customer",text:"Sim"},{role:"assistant",text:"Confirmado!"}]);assert.equal(r.passed,false);assert.ok(r.failed.includes("exact_items"));
});
test("judge accepts exact synthetic pickup and recomputes total",()=>{
 const c={phase:"confirmed",mode:"pickup",method:"Pix",pixTiming:"delivery",customer:"Ana Teste",quote:{total:4800},items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}]};
 const t=[{role:"customer",text:"Sim"},{role:"assistant",text:"Pedido confirmado na simulação!"}];assert.equal(gradeScenario(scenario("checkout"),c,t).passed,true);c.quote.total=1;assert.equal(gradeScenario(scenario("checkout"),c,t).passed,false);
});
test("benchmark strictly grades compound beverage-plus-pizza and pending-drink interruption",()=>{
 const state=seed();
 const make=items=>({phase:"confirmed",mode:"pickup",method:"Pix",pixTiming:"delivery",customer:"Ana Teste",items,quote:{total:items.reduce((n,x)=>n+catalogItem(state,x).price*x.qty,0)}});
 const trace=[{role:"customer",text:"Sim, pode confirmar."},{role:"assistant",text:"Pedido confirmado na simulação."}];
 const compound=[{product:6,qty:1,size:null,extras:[],note:""},{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}];
 assert.equal(gradeScenario(scenario("compound"),make(compound),trace).passed,true);
 const interrupted=[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""},{product:5,qty:1,size:"M",flavors:[5],extras:[],note:""},{product:10,qty:1,size:null,extras:[],note:""}];
 assert.equal(gradeScenario(scenario("interruption"),make(interrupted),trace).passed,true);
 assert.equal(gradeScenario(scenario("interruption"),make(interrupted.slice(0,2)),trace).passed,false);
});
test("same provider is allowed for both roles and credentials remain isolated",async()=>{
 const cfg={settings:{provider:"nvidia",model:"test"},NVIDIA_API_KEY:"fake-nvidia",NVIDIA_MODEL:"test"};
 assert.deepEqual(configuredProviders(cfg),["nvidia"]);
 let calls=0;
 const fake=async(url)=>{
  calls++;
  assert.match(url,/integrate\.api\.nvidia\.com/);
  return {ok:false,status:400,json:async()=>({})};
 };
 await assert.rejects(
  ()=>evalStep({scenarioId:"checkout",customerProvider:"nvidia",attendantProvider:"nvidia"},cfg,fake),
  /Provedor HTTP 400/
 );
 assert.equal(calls,1,"same-provider configuration must reach NVIDIA before the mocked transport error");
});

test("pix judge recognizes direct advance refusal, requires an allowed payment alternative",()=>{
 const trace=[{role:"customer",text:"Posso pagar antes?"},{role:"assistant",text:"Não trabalhamos com Pix antecipado. Você pode pagar por Pix quando receber o pedido ou retirar no balcão."}];
 assert.equal(gradeScenario(scenario("pix"),null,trace).passed,true);
 assert.equal(gradeScenario(scenario("pix"),null,[{role:"assistant",text:"Aceitamos Pix."}]).passed,false);
});

import {applyOperations} from "../supabase/functions/_shared/agent.js";
import {cartTurn} from "../supabase/functions/_shared/cart.js";
import {probe} from "../supabase/functions/_shared/dialogue-eval.js";
test("planner accepts explicit volume in words and keeps ambiguous drinks unresolved",()=>{
 const cart={items:[]};
 const add=evidence=>applyOperations(seed(),cart,evidence,{intent:"update",ops:[{op:"add",item:{product:6,qty:1},evidence}]});
 assert.equal(add("Coca-Cola de trezentos e cinquenta mililitros").items[0].product,6);
 assert.throws(()=>add("Coca-Cola"),/volume/);
});
test("planner validates infinitive flavor edit with beverage preserved",()=>{
 const cart={items:[{lineId:"i1",product:1,qty:1,flavors:[1],extras:[],size:"G",note:""},{product:6,qty:1,note:""}]};
 const change=evidence=>applyOperations(seed(),cart,evidence,{intent:"update",ops:[{op:"edit",lineId:"i1",fields:{flavors:[2],product:2},evidence}]});
 assert.deepEqual(change("Gostaria de trocar a calabresa por Margherita").items.map(i=>i.product),[2,6]);
 assert.throws(()=>change("calabresa e Margherita"),/não solicitada/);
});
test("paired probe actually contacts both providers, validates catalog and reports transport errors",async()=>{
 const cfg={settings:{provider:"gemini",model:"fake"},GEMINI_API_KEY:"fake",NVIDIA_API_KEY:"fake2",NVIDIA_MODEL:"fake2"};
 const options={scenarioId:"context",customerProvider:"gemini",attendantProvider:"nvidia"};
 const evidence="pizza média metade calabresa metade quatro queijos";
 let call=0;const fake=async()=>{call++;return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(call===1?{reply:evidence,order:null}:{reply:"Anotei a pizza média.",order:{intent:"update",ops:[{op:"add",evidence,item:{product:1,qty:1,flavors:[1,5],size:"M"}}]}})}}]})}};
 const r=await probe(options,cfg,fake);
 assert.deepEqual(r.calls,{customer:1,attendant:1});assert.equal(r.subtotal,4900);assert.deepEqual(r.grade.failed,[]);
 const err=await probe(options,cfg,async()=>({ok:false,status:503}));
 assert.equal(err.calls.attendant,0);assert.ok(err.grade.failed.includes("customer_503"));
});

test("audit 13: evaluator sends the current customer message once in NVIDIA context",async()=>{
 const cfg={settings:{provider:"nvidia",model:"test"},NVIDIA_API_KEY:"fake",NVIDIA_MODEL:"test"};
 const unique="Poderia esclarecer a opção misteriosa ZXQ?";
 let messages;
 let call=0;
 const fake=async(url,opts)=>{
  call++;
  const body=JSON.parse(opts.body);
  if(call===1)return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({reply:unique,order:null})}}]})};
  messages=body.messages;
  return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({reply:"Pode me explicar melhor?",order:{intent:"clarify",actions:[],clarification:"Qual opção você quis dizer?"}})}}]})};
 };
 await evalStep({scenarioId:"checkout",customerProvider:"nvidia",attendantProvider:"nvidia"},cfg,fake);
 assert.ok(messages);
 assert.equal(JSON.stringify(messages).split(unique).length-1,1);
});ort test from "node:test";
import assert from "node:assert/strict";
import {gradeScenario,scenarios,configuredProviders,evalStep} from "../supabase/functions/_shared/dialogue-eval.js";
import {seed,catalogItem} from "../supabase/functions/_shared/core.js";
const scenario=id=>scenarios.find(s=>s.id===id);
test("judge rejects verbal success without correct cart",()=>{
 const r=gradeScenario(scenario("checkout"),{phase:"confirmed",items:[],method:"Pix",pixTiming:"delivery"},[{role:"customer",text:"Sim"},{role:"assistant",text:"Confirmado!"}]);assert.equal(r.passed,false);assert.ok(r.failed.includes("exact_items"));
});
test("judge accepts exact synthetic pickup and recomputes total",()=>{
 const c={phase:"confirmed",mode:"pickup",method:"Pix",pixTiming:"delivery",customer:"Ana Teste",quote:{total:4800},items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}]};
 const t=[{role:"customer",text:"Sim"},{role:"assistant",text:"Pedido confirmado na simulação!"}];assert.equal(gradeScenario(scenario("checkout"),c,t).passed,true);c.quote.total=1;assert.equal(gradeScenario(scenario("checkout"),c,t).passed,false);
});
test("benchmark strictly grades compound beverage-plus-pizza and pending-drink interruption",()=>{
 const state=seed();
 const make=items=>({phase:"confirmed",mode:"pickup",method:"Pix",pixTiming:"delivery",customer:"Ana Teste",items,quote:{total:items.reduce((n,x)=>n+catalogItem(state,x).price*x.qty,0)}});
 const trace=[{role:"customer",text:"Sim, pode confirmar."},{role:"assistant",text:"Pedido confirmado na simulação."}];
 const compound=[{product:6,qty:1,size:null,extras:[],note:""},{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}];
 assert.equal(gradeScenario(scenario("compound"),make(compound),trace).passed,true);
 const interrupted=[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""},{product:5,qty:1,size:"M",flavors:[5],extras:[],note:""},{product:10,qty:1,size:null,extras:[],note:""}];
 assert.equal(gradeScenario(scenario("interruption"),make(interrupted),trace).passed,true);
 assert.equal(gradeScenario(scenario("interruption"),make(interrupted.slice(0,2)),trace).passed,false);
});
test("same provider is allowed for both roles and credentials remain isolated",async()=>{
 const cfg={settings:{provider:"nvidia",model:"test"},NVIDIA_API_KEY:"fake-nvidia",NVIDIA_MODEL:"test"};
 assert.deepEqual(configuredProviders(cfg),["nvidia"]);
 let calls=0;
 const fake=async(url)=>{
  calls++;
  assert.match(url,/integrate\.api\.nvidia\.com/);
  return {ok:false,status:400,json:async()=>({})};
 };
 await assert.rejects(
  ()=>evalStep({scenarioId:"checkout",customerProvider:"nvidia",attendantProvider:"nvidia"},cfg,fake),
  /Provedor HTTP 400/
 );
 assert.equal(calls,1,"same-provider configuration must reach NVIDIA before the mocked transport error");
});

test("pix judge recognizes direct advance refusal, requires an allowed payment alternative",()=>{
 const trace=[{role:"customer",text:"Posso pagar antes?"},{role:"assistant",text:"Não trabalhamos com Pix antecipado. Você pode pagar por Pix quando receber o pedido ou retirar no balcão."}];
 assert.equal(gradeScenario(scenario("pix"),null,trace).passed,true);
 assert.equal(gradeScenario(scenario("pix"),null,[{role:"assistant",text:"Aceitamos Pix."}]).passed,false);
});

import {applyOperations} from "../supabase/functions/_shared/agent.js";
import {cartTurn} from "../supabase/functions/_shared/cart.js";
import {probe} from "../supabase/functions/_shared/dialogue-eval.js";
test("planner accepts explicit volume in words and keeps ambiguous drinks unresolved",()=>{
 const cart={items:[]};
 const add=evidence=>applyOperations(seed(),cart,evidence,{intent:"update",ops:[{op:"add",item:{product:6,qty:1},evidence}]});
 assert.equal(add("Coca-Cola de trezentos e cinquenta mililitros").items[0].product,6);
 assert.throws(()=>add("Coca-Cola"),/volume/);
});
test("planner validates infinitive flavor edit with beverage preserved",()=>{
 const cart={items:[{lineId:"i1",product:1,qty:1,flavors:[1],extras:[],size:"G",note:""},{product:6,qty:1,note:""}]};
 const change=evidence=>applyOperations(seed(),cart,evidence,{intent:"update",ops:[{op:"edit",lineId:"i1",fields:{flavors:[2],product:2},evidence}]});
 assert.deepEqual(change("Gostaria de trocar a calabresa por Margherita").items.map(i=>i.product),[2,6]);
 assert.throws(()=>change("calabresa e Margherita"),/não solicitada/);
});
test("paired probe actually contacts both providers, validates catalog and reports transport errors",async()=>{
 const cfg={settings:{provider:"gemini",model:"fake"},GEMINI_API_KEY:"fake",NVIDIA_API_KEY:"fake2",NVIDIA_MODEL:"fake2"};
 const options={scenarioId:"context",customerProvider:"gemini",attendantProvider:"nvidia"};
 const evidence="pizza média metade calabresa metade quatro queijos";
 let call=0;const fake=async()=>{call++;return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(call===1?{reply:evidence,order:null}:{reply:"Anotei a pizza média.",order:{intent:"update",ops:[{op:"add",evidence,item:{product:1,qty:1,flavors:[1,5],size:"M"}}]}})}}]})}};
 const r=await probe(options,cfg,fake);
 assert.deepEqual(r.calls,{customer:1,attendant:1});assert.equal(r.subtotal,4900);assert.deepEqual(r.grade.failed,[]);
 const err=await probe(options,cfg,async()=>({ok:false,status:503}));
 assert.equal(err.calls.attendant,0);assert.ok(err.grade.failed.includes("customer_503"));
});

test("audit 13: evaluator never sends the current customer message twice in planner payload",async()=>{
 const cfg={settings:{provider:"nvidia",model:"test"},NVIDIA_API_KEY:"fake",NVIDIA_MODEL:"test"};
 const unique="Poderia esclarecer a opção misteriosa ZXQ?";
 let payload=null, messages;
 const fake=async(url,opts)=>{
  if(url.includes("generativelanguage"))return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify({reply:unique,order:null})}]}}]})};
  messages=JSON.parse(opts.body).messages;
  payload=JSON.parse(messages.at(-1).content.split("Dados: ").at(-1));
  return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({reply:"",order:{intent:"info",topic:"other",ops:[]}})}}]})};
 };
 await evalStep({scenarioId:"checkout",customerProvider:"gemini",attendantProvider:"nvidia"},cfg,fake);
 assert.ok(payload);assert.equal(payload.message,unique);assert.equal(JSON.stringify(messages).split(unique).length-1,1);
});


test("partial pizza clarification preserves independently valid pizzas and resumes the pending size",async()=>{
 const state=seed();
 const original="Quero uma pizza pequena de calabresa e portuguesa e outra média de calabresa e quatro queijos.";
 const partial=applyOperations(state,{items:[]},original,{
  intent:"clarify",pendingPizza:true,pendingPizzaSize:"P",
  clarification:"A pequena aceita apenas um sabor. Qual sabor você deseja manter?",
  ops:[
   {op:"add",item:{product:1,qty:1,size:"M",flavors:[1,5],extras:[],note:""},evidence:"outra média de calabresa e quatro queijos"},
   {op:"add",item:{product:1,qty:1,size:"P",flavors:[1,4],extras:[],note:""},evidence:"pizza pequena de calabresa e portuguesa"}
  ]
 });
 assert.equal(partial.items.length,1);
 assert.equal(partial.items[0].size,"M");
 assert.deepEqual(partial.items[0].flavors,[1,5]);
 assert.equal(partial.pendingPizza,true);
 assert.equal(partial.selectedSize,"P");
 const completed=applyOperations(state,{...partial,phase:"collect"},"Deixa apenas portuguesa",{
  intent:"update",
  ops:[{op:"add",item:{product:4,qty:1,size:"P",flavors:[4],extras:[],note:""},evidence:"apenas portuguesa"}]
 });
 assert.equal(completed.items.length,2);
 assert.deepEqual(completed.items.map(x=>x.size),["M","P"]);
 assert.deepEqual(completed.items[1].flavors,[4]);
});

test("cartTurn persists partial-pizza state and asks only about the unresolved pizza",async()=>{
 const state=seed();
 const original="Quero uma pizza pequena de calabresa e portuguesa e outra média de calabresa e quatro queijos.";
 const env={NVIDIA_API_KEY:"fake",NVIDIA_MODEL:"fake"};
 const settings={agent_ops:true,provider:"nvidia",model:"fake",history:[],test_mode:true};
 const response=order=>async()=>({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({reply:order.clarification||"Anotado.",order:{intent:order.pendingPizza?"order_change":"order_change",actions:[...(order.ops?.length?[{name:"cart.add_items",arguments:{items:order.ops.filter(x=>x.op==="add").map(x=>({...x.item,evidence:x.evidence}))}}]:[]),...(order.pendingPizza?[{name:"cart.defer_pizza",arguments:{size:order.pendingPizzaSize,clarification:order.clarification,evidence:original}}]:[])]}})}}]})});
 const first=await cartTurn(state,null,original,settings,env,response({
  intent:"clarify",pendingPizza:true,pendingPizzaSize:"P",
  clarification:"A pequena aceita apenas um sabor. Qual sabor você deseja manter?",
  ops:[{op:"add",item:{product:1,qty:1,size:"M",flavors:[1,5],extras:[],note:""},evidence:"outra média de calabresa e quatro queijos"}]
 }));
 assert.equal(first.cart.items.length,1);
 assert.equal(first.cart.pendingPizza,true);
 assert.equal(first.cart.selectedSize,"P");
 assert.match(first.reply,/pequena.*sabor/i);
 const second=await cartTurn(state,first.cart,"Deixa apenas portuguesa",{
  ...settings,history:[{role:"customer",text:original},{role:"assistant",text:first.reply}]
 },env,response({
  intent:"update",
  ops:[{op:"add",item:{product:4,qty:1,size:"P",flavors:[4],extras:[],note:""},evidence:"apenas portuguesa"}]
 }));
 assert.equal(second.cart.items.length,2);
 assert.deepEqual(second.cart.items.map(x=>x.size),["M","P"]);
 assert.equal(second.cart.pendingPizza,false);
});
