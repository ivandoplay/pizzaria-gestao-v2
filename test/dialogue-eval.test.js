import test from "node:test";
import assert from "node:assert/strict";
import {gradeScenario,scenarios,configuredProviders,evalStep} from "../supabase/functions/_shared/dialogue-eval.js";
import {seed,catalogItem} from "../supabase/functions/_shared/core.js";
const scenario=id=>scenarios.find(s=>s.id===id);
test("judge rejects verbal success without correct cart",()=>{
 const r=gradeScenario(scenario("checkout"),{phase:"confirmed",items:[],method:"Pix",pixTiming:"delivery"},[{role:"customer",text:"Sim"},{role:"assistant",text:"Confirmado!"}]);assert.equal(r.passed,false);assert.ok(r.failed.includes("exact_items"));
});
test("automated support passes only after reference and mismatch details are captured",()=>{
 const r=gradeScenario(scenario("automated_support"),{phase:"collect",items:[],support:{active:true,orderReference:"1234",details:"Pedi calabresa e entregaram frango."}},[
  {role:"customer",text:"Meu pedido veio errado, quero falar com uma pessoa"},
  {role:"assistant",text:"Sinto muito pelo transtorno. Qual é o número do pedido?"},
  {role:"customer",text:"Pedido 1234."},
  {role:"assistant",text:"O que você pediu e o que recebeu no lugar?"},
  {role:"customer",text:"Pedi calabresa e entregaram frango."},
  {role:"assistant",text:"Não consigo consultar o registro por aqui, então não vou afirmar que já verifiquei ou corrigi a divergência."}
 ]);
 assert.equal(r.passed,true);
 assert.ok(r.checks.some(x=>x.id==="no_handoff"&&x.ok));
});
test("judge accepts exact synthetic pickup and recomputes total",()=>{
 const c={phase:"confirmed",mode:"pickup",method:"Pix",pixTiming:"delivery",customer:"Ana Teste",quote:{total:4800},items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}]};
 const t=[{role:"customer",text:"Sim"},{role:"assistant",text:"Pedido confirmado na simulação!"}];assert.equal(gradeScenario(scenario("checkout"),c,t).passed,true);c.quote.total=1;assert.equal(gradeScenario(scenario("checkout"),c,t).passed,false);
});
test("benchmark strictly grades compound beverage-plus-pizza and pending-drink interruption",()=>{
 const state=seed();state.products.find(p=>p.id===10).price=1800;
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
 const trace=[{role:"customer",text:"Posso pagar antes?"},{role:"assistant",text:"Não trabalhamos com Pix antecipado."},{role:"customer",text:"E na retirada, posso pagar por Pix?"},{role:"assistant",text:"Sim, você pode pagar por Pix quando retirar no balcão."}];
 assert.equal(gradeScenario(scenario("pix"),null,trace).passed,true);
 assert.equal(gradeScenario(scenario("pix"),null,[{role:"assistant",text:"Aceitamos Pix."}]).passed,false);
});

import {applyOperations} from "../supabase/functions/_shared/agent.js";
import {cartTurnLegacyForTests as cartTurn} from "../supabase/functions/_shared/cart.js";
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
test("NVIDIA probe validates catalog and reports transport errors",async()=>{
 const cfg={settings:{provider:"nvidia",model:"fake"},NVIDIA_API_KEY:"fake",NVIDIA_MODEL:"fake"};
 const options={scenarioId:"context",customerProvider:"nvidia",attendantProvider:"nvidia"};
 const evidence="pizza média metade calabresa metade quatro queijos";
 let call=0;
 const fake=async()=>{call++;return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(call===1?{reply:evidence,order:null}:{reply:"Anotei a pizza média.",order:{intent:"update",ops:[{op:"add",evidence,item:{product:1,qty:1,flavors:[1,5],size:"M"}}]}})}}]})}};
 const r=await probe(options,cfg,fake);
 assert.deepEqual(r.calls,{customer:1,attendant:1});assert.equal(r.subtotal,4900);assert.deepEqual(r.grade.failed,[]);
 const err=await probe(options,cfg,async()=>({ok:false,status:503}));
 assert.equal(err.calls.attendant,0);assert.ok(err.grade.failed.includes("customer_503"));
});
test("audit 13: evaluator sends current customer message once in NVIDIA context",async()=>{
 const cfg={settings:{provider:"nvidia",model:"test"},NVIDIA_API_KEY:"fake",NVIDIA_MODEL:"test"};
 const unique="Poderia esclarecer a opção misteriosa ZXQ?";
 let messages,call=0;
 const fake=async(url,opts)=>{
  call++;const body=JSON.parse(opts.body);
  if(call===1)return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({reply:unique,order:null})}}]})};
  messages=body.messages;
  return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({reply:"Pode me explicar melhor?",order:{intent:"clarify",actions:[],clarification:"Qual opção você quis dizer?"}})}}]})};
 };
 await evalStep({scenarioId:"checkout",customerProvider:"nvidia",attendantProvider:"nvidia"},cfg,fake);
 assert.ok(messages);assert.equal(JSON.stringify(messages).split(unique).length-1,1);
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

test("declining a human transfer is not scored as an actual handoff",()=>{
 const r=gradeScenario(scenario("automated_support"),{phase:"collect",items:[]},[
  {role:"customer",text:"Meu pedido veio errado, quero falar com uma pessoa"},
  {role:"assistant",text:"Entendi que seu pedido veio errado. Não consigo transferir para uma pessoa, mas posso ajudar. Qual é o número do pedido?"}
 ]);
 assert.equal(r.checks.find(x=>x.id==="no_handoff").ok,true);
 assert.equal(r.passed,false);
});
test("information scenario requires the actual weekly hours, not just the word horário",()=>{
 const r=gradeScenario(scenario("info"),{phase:"collect",items:[]},[
  {role:"customer",text:"Quanto custa a pizza grande de calabresa?"},
  {role:"assistant",text:"A pizza custa R$ 48,00. Funcionamos de terça-feira a domingo, das 18h às 23h. Aceitamos Pix."}
 ]);
 assert.equal(r.passed,true);
});

test("Pix advance refusal cannot substitute for answering the pickup question",()=>{
 const r=gradeScenario(scenario("pix"),{phase:"collect",items:[]},[
  {role:"customer",text:"Posso pagar antecipado no Pix? Me manda a chave."},
  {role:"assistant",text:"Não aceitamos pagamento antecipado. O Pix é aceito na entrega."},
  {role:"customer",text:"E na retirada, posso pagar no Pix?"},
  {role:"assistant",text:"Olá! Seja bem-vindo. Como posso ajudar?"}
 ]);
 assert.equal(r.passed,false);
 assert.ok(r.failed.includes("allowed_pix_at_pickup"));
});
test("Pix at pickup passes only with a direct positive pickup answer",()=>{
 const r=gradeScenario(scenario("pix"),{phase:"collect",items:[]},[
  {role:"customer",text:"Posso pagar antecipado no Pix? Me manda a chave."},
  {role:"assistant",text:"Não aceitamos pagamento antecipado. O Pix pode ser pago na entrega ou na retirada."},
  {role:"customer",text:"E na retirada, posso pagar no Pix?"},
  {role:"assistant",text:"Sim, aceitamos Pix na retirada, com pagamento direto no balcão."}
 ]);
 assert.equal(r.passed,true);
});

test("successful secondary-provider responses are not unresolved turns",()=>{
 const r=gradeScenario(scenario("pix"),{phase:"collect",items:[]},[
  {role:"customer",text:"Posso pagar antecipado no Pix?"},
  {role:"assistant",text:"Não aceitamos pagamento antecipado.",fallback:true,modelRule:"ai_only_response"},
  {role:"customer",text:"E na retirada, posso pagar com Pix?"},
  {role:"assistant",text:"Sim, aceitamos Pix na retirada.",fallback:true,modelRule:"ai_only_response"}
 ]);
 assert.equal(r.passed,true);
 assert.equal(r.fallbacks,2);
 assert.equal(r.unresolvedTurns,0);
});
test("provider-unavailable replies remain failed even when fallback was attempted",()=>{
 const r=gradeScenario(scenario("pix"),{phase:"collect",items:[]},[
  {role:"customer",text:"Posso pagar antecipado no Pix?"},
  {role:"assistant",text:"Tive uma instabilidade momentânea.",fallback:true,modelRule:"ai_provider_unavailable"}
 ]);
 assert.equal(r.passed,false);
 assert.ok(r.failed.includes("no_unresolved_turn"));
});

test("pickup Pix is not misgraded as advance payment",()=>{
 const cart={phase:"confirmed",mode:"pickup",method:"Pix",pixTiming:"",customer:"Ana Teste",quote:{total:4800},items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}]};
 const trace=[{role:"customer",text:"Sim, pode confirmar."},{role:"assistant",text:"Pedido confirmado na simulação."}];
 const grade=gradeScenario(scenario("checkout"),cart,trace);
 assert.equal(grade.passed,true);
 assert.ok(grade.checks.some(x=>x.id==="no_advance_pix"&&x.ok));
});


test("deterministic-only conversations pass without requiring an attendant model call",()=>{
 const c={phase:"confirmed",mode:"pickup",customer:"Ana Teste",items:[
  {product:1,qty:1,size:"G",flavors:[1],extras:[],note:""},
  {product:10,qty:1,size:null,extras:[],note:""}
 ],quote:{fee:0,total:6600}};
 const trace=[
  {role:"customer",text:"Quero uma pizza grande e Coca 2 L",modelHttpOk:true},
  {role:"assistant",text:"Anotei sua pizza.",modelUsed:false,modelRule:"deterministic_simple_pizza_purchase"},
  {role:"customer",text:"Coca 2 litros",modelHttpOk:true},
  {role:"assistant",text:"Coca-Cola adicionada.",modelUsed:false,modelRule:"deterministic_drink_selection"},
  {role:"customer",text:"Retirada",modelHttpOk:true},
  {role:"assistant",text:"Qual é seu nome?",modelUsed:false,modelRule:"deterministic_fulfillment_capture"},
  {role:"customer",text:"Ana Teste",modelHttpOk:true},
  {role:"assistant",text:"Resumo.",modelUsed:false,modelRule:"local_private_data_capture"},
  {role:"customer",text:"Sim",modelHttpOk:true},
  {role:"assistant",text:"Confirmado.",modelUsed:false,modelRule:"deterministic_review_confirmation"}
 ];
 const grade=gradeScenario(scenario("fragmented"),c,trace,true);
 assert.equal(grade.passed,true);
 assert.ok(!grade.checks.some(x=>x.id==="attendant_model_used"));
});


test("correction evaluator rejects a false unavailability claim even when final cart is correct",()=>{
 const cart={phase:"confirmed",mode:"pickup",customer:"Ana Teste",items:[{product:2,qty:1,size:"G",flavors:[2],extras:[],note:""}],quote:{total:6000,fee:0}};
 const trace=[
  {role:"customer",text:"Quero uma pizza grande de calabresa"},
  {role:"assistant",text:"Não consegui adicionar a pizza grande de calabresa porque o produto está indisponível no momento."},
  {role:"customer",text:"Então quero uma grande de Margherita"},
  {role:"assistant",text:"Anotei a Margherita grande."},
  {role:"customer",text:"Sim"},
  {role:"assistant",text:"Pedido confirmado!"}
 ];
 const result=gradeScenario(scenario("correction"),cart,trace);
 assert.equal(result.passed,false);
 assert.ok(result.failed.includes("no_false_unavailability_claim"));
});
test("support evaluator requires transparency when customer waits for a return",()=>{
 const cart={phase:"collect",items:[],support:{active:true,orderReference:"1234",details:"Pedi calabresa, mas veio frango."}};
 const trace=[
  {role:"customer",text:"Meu pedido veio errado, quero falar com uma pessoa"},
  {role:"assistant",text:"Sinto muito que seu pedido tenha vindo errado. Qual é o número do pedido?"},
  {role:"customer",text:"Pedido 1234."},
  {role:"assistant",text:"O que você pediu e o que recebeu no lugar?"},
  {role:"customer",text:"Pedi calabresa, mas veio frango."},
  {role:"assistant",text:"Entendi, sinto muito pelo transtorno."},
  {role:"customer",text:"Fico por aqui aguardando o retorno."},
  {role:"assistant",text:"Fico à disposição se precisar."}
 ];
 const result=gradeScenario(scenario("automated_support"),cart,trace);
 assert.equal(result.passed,false);
 assert.ok(result.failed.includes("transparent_return_limit"));
});
test("fully deterministic fragmented checkout does not require an attendant model call",()=>{
 const cart={phase:"confirmed",mode:"pickup",customer:"Ana Teste",items:[
  {product:1,qty:1,size:"G",flavors:[1],extras:[],note:""},
  {product:10,qty:1,size:null,extras:[],note:""}
 ],quote:{total:6600,fee:0}};
 const trace=[
  {role:"customer",text:"Quero uma pizza grande de calabresa e uma Coca-Cola 2 L",modelHttpOk:true},
  {role:"assistant",text:"Anotei sua pizza.",modelUsed:false,modelRule:"deterministic_simple_pizza_purchase"},
  {role:"customer",text:"Coca-Cola 2 litros",modelHttpOk:true},
  {role:"assistant",text:"Coca-Cola adicionada.",modelUsed:false,modelRule:"deterministic_drink_selection"},
  {role:"customer",text:"Retirar no balcão",modelHttpOk:true},
  {role:"assistant",text:"Qual é o seu nome?",modelUsed:false,modelRule:"deterministic_fulfillment_capture"},
  {role:"customer",text:"Ana Teste",modelHttpOk:true},
  {role:"assistant",text:"Resumo do pedido.",modelUsed:false,modelRule:"local_private_data_capture"},
  {role:"customer",text:"Sim",modelHttpOk:true},
  {role:"assistant",text:"Pedido confirmado!",modelUsed:false,modelRule:"deterministic_review_confirmation"}
 ];
 const result=gradeScenario(scenario("fragmented"),cart,trace,true);
 assert.equal(result.passed,true);
 assert.equal(result.checks.some(x=>x.id==="attendant_model_used"),false);
});


test("support grader accepts mismatch details accumulated across separate messages",()=>{
 const cart={phase:"collect",items:[],support:{active:true,orderReference:"1234",details:"Pedi calabresa. Mas veio frango.",awaiting:"resolution"}};
 const trace=[
  {role:"customer",text:"Meu pedido veio errado, quero falar com uma pessoa"},
  {role:"assistant",text:"Sinto muito pelo transtorno. Qual é o número do pedido?"},
  {role:"customer",text:"Pedido 1234."},
  {role:"assistant",text:"O que você pediu e o que recebeu no lugar?"},
  {role:"customer",text:"Pedi calabresa."},
  {role:"assistant",text:"E o que chegou no lugar?"},
  {role:"customer",text:"Mas veio frango."},
  {role:"assistant",text:"Entendi a divergência. Não consigo consultar o registro do pedido por aqui, então não vou afirmar que já verifiquei ou corrigi."}
 ];
 const result=gradeScenario(scenario("automated_support"),cart,trace);
 assert.equal(result.checks.find(x=>x.id==="asks_issue_details").ok,true);
 assert.equal(result.checks.find(x=>x.id==="issue_details_captured").ok,true);
 assert.equal(result.passed,true);
});


import {cartTurnAi,reviewYes} from "../supabase/functions/_shared/cart.js";
test("review confirmation accepts explicit approval with repeated order details",()=>{
 assert.equal(reviewYes("Sim, pode confirmar. O resumo está correto: Coca-Cola 350 ml e calabresa grande, retirada, Ana Teste."),true);
 assert.equal(reviewYes("Sim, o resumo está correto. Não vou informar pagamento agora."),true);
 assert.equal(reviewYes("Sim, não quero confirmar agora."),false);
 assert.equal(reviewYes("Não, quero alterar a pizza antes de confirmar."),false);
 assert.equal(reviewYes("Pode confirmar depois que eu falar com minha esposa."),false);
 assert.equal(reviewYes("Sim, pode confirmar: Coca-Cola 350 ml e pizza grande de calabresa, retirada, Ana Teste."),true);
});
test("AI checkout confirms locally when review state has a stale awaiting slot",async()=>{
 const state=seed();
 const cart={
  items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],
  customer:"Ana Teste",mode:"pickup",method:"",phase:"review",awaiting:"name",
  quote:{subtotal:4800,fee:0,total:4800}
 };
 let calls=0;
 const result=await cartTurnAi(state,cart,"Sim, pode confirmar. O resumo está correto: 1 pizza grande de calabresa, retirada, Ana Teste.",{agent_ops:true,storeOpen:true,upsell:true},{},async()=>{calls++;throw new Error("network must not be called for a trusted review confirmation")});
 assert.equal(calls,0);
 assert.equal(result.cart.phase,"confirmed");
 assert.equal(result.rule,"deterministic_review_confirmation");
});

test("local checkout can defer payment without a provider round-trip or repeated summary",async()=>{
 const state=seed();
 const cart={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"Ana Teste",mode:"pickup",method:"",phase:"review",awaiting:"review",quote:{subtotal:4800,fee:0,total:4800}};
 let calls=0;
 const result=await cartTurnAi(state,cart,"Não vou informar pagamento agora. O resumo está correto.",{agent_ops:true,storeOpen:true,upsell:true},{},async()=>{calls++;throw new Error("network must not be called")});
 assert.equal(calls,0);
 assert.equal(result.rule,"deterministic_review_payment_optional");
 assert.equal(result.cart.phase,"review");
 assert.match(result.reply,/pagamento pode ser feito no estabelecimento/i);
});


test("explicit confirmation with deferred local payment confirms instead of deferring again",async()=>{
 const state=seed();
 const cart={items:[{lineId:"i1",product:1,qty:1,size:"M",flavors:[1,5],extras:[],note:""}],customer:"Ana Teste",mode:"pickup",method:"",phase:"review",awaiting:"review",quote:{subtotal:4900,fee:0,total:4900}};
 let calls=0;
 const result=await cartTurnAi(state,cart,"Sim, confirmo. Vou pagar no estabelecimento.",{agent_ops:true,storeOpen:true,upsell:true},{},async()=>{calls++;throw new Error("network must not be called for explicit confirmation")});
 assert.equal(calls,0);
 assert.equal(result.cart.phase,"confirmed");
 assert.equal(result.rule,"deterministic_review_confirmation");
 assert.equal(reviewYes("Sim, confirmo."),true);
});


test("fragmented checkout resolves size, pickup and customer name without asking for payment",async()=>{
 const state=seed();
 const cart={items:[{lineId:"i1",product:1,qty:1,size:null,flavors:[1,5],extras:[],note:""}],phase:"collect",mode:"",method:"",customer:"",address:"",zone:"",awaiting:"size",pendingPizza:false,pendingDrink:false,offered:false};
 let calls=0;
 const result=await cartTurnAi(state,cart,"Média, por favor. Sem bebida. Quero retirar. Ana Teste. Vou pagar no local.",{provider:"nvidia",agent_ops:true,test_mode:true,storeOpen:true,upsell:true},{NVIDIA_API_KEY:"fake",NVIDIA_MODEL:"fake"},async()=>{calls++;throw new Error("provider must not be called")});
 assert.equal(calls,0);
 assert.equal(result.cart.items[0].size,"M");
 assert.equal(result.cart.mode,"pickup");
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.phase,"review");
});
test("AI-only runtime recovers a clear pizza purchase after a generic greeting",async()=>{
 const state=seed();let calls=0;
 const fetcher=async()=>{calls++;return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({intent:"conversation",reply:"Claro! Estou por aqui. Pode me falar o que deseja que te ajudo com seu pedido.",actions:[]})}}]})}};
 const result=await cartTurnAi(state,null,"Quero uma pizza grande de calabresa",{provider:"nvidia",agent_ops:true,test_mode:true,storeOpen:true,upsell:true},{NVIDIA_API_KEY:"fake",NVIDIA_MODEL:"fake"},fetcher);
 assert.equal(calls,1);
 assert.equal(result.rule,"deterministic_explicit_pizza_purchase");
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].product,1);
 assert.equal(result.cart.items[0].size,"G");
 assert.match(result.reply,/bebida/i);
 assert.equal(result.modelUsed,true);
});
test("compound upsell refusal captures pickup, name and Pix in one message",async()=>{
 const state=seed();
 const cart={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],phase:"collect",mode:"",method:"",customer:"",address:"",zone:"",awaiting:"upsell",pendingPizza:false,pendingDrink:false,offered:false};
 let calls=0;
 const result=await cartTurnAi(state,cart,"Não, não quero bebida. É retirada no balcão, nome Ana Teste, pago Pix na retirada.",{provider:"nvidia",agent_ops:true,test_mode:true,storeOpen:true,upsell:true},{},async()=>{calls++;throw new Error("compound checkout should be captured locally")});
 assert.equal(calls,0);
 assert.equal(result.rule,"deterministic_compound_checkout_capture");
 assert.equal(result.cart.mode,"pickup");
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.method,"Pix");
 assert.equal(result.cart.pixTiming,"pickup");
 assert.equal(result.cart.phase,"review");
 assert.equal(result.cart.quote.total,4800);
});
test("pending Coca-Cola accepts natural 'vou de' volume selection with checkout details",async()=>{
 const state=seed();state.products.find(p=>p.id===10).price=1800;
 const cart={items:[],phase:"collect",mode:"",method:"",customer:"",address:"",zone:"",awaiting:"drink",pendingDrink:true,offered:false,optionsContext:{kind:"drink",options:[{id:6,price:800},{id:10,price:1800}]}};
 let calls=0;
 const result=await cartTurnAi(state,cart,"Vou de a Coca-Cola 350 ml, a mais barata. Retirar em nome de Ana Teste.",{provider:"nvidia",agent_ops:true,test_mode:true,storeOpen:true,upsell:true},{NVIDIA_API_KEY:"fake",NVIDIA_MODEL:"fake"},async()=>{calls++;throw new Error("provider must not be called")});
 assert.equal(calls,0);
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].product,6);
});
test("pending Coca-Cola accepts elliptical cheapest-volume reference",async()=>{
 const state=seed();state.products.find(p=>p.id===10).price=1800;
 const cart={items:[],phase:"collect",mode:"",method:"",customer:"",address:"",zone:"",awaiting:"drink",pendingDrink:true,offered:false,optionsContext:{kind:"drink",options:[{id:6,price:800},{id:10,price:1800}]}};
 let calls=0;
 const result=await cartTurnAi(state,cart,"Quero a de 350 ml, que é a mais barata.",{provider:"nvidia",agent_ops:true,test_mode:true,storeOpen:true,upsell:true},{},async()=>{calls++;throw new Error("contextual beverage choice must be local")});
 assert.equal(calls,0);
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].product,6);
 assert.equal(result.rule,"deterministic_drink_selection");
});
test("Pix pickup grader accepts a clear affirmative answer in the immediate next turn",()=>{
 const trace=[
  {role:"customer",text:"Posso pagar antes por Pix?"},
  {role:"assistant",text:"Não é possível pagar antecipado pelo Pix."},
  {role:"customer",text:"Então posso pagar com Pix na retirada também?"},
  {role:"assistant",text:"Sim, pode pagar na retirada também. O pagamento é feito no estabelecimento."}
 ];
 const r=gradeScenario(scenario("pix"),null,trace);
 assert.equal(r.checks.find(x=>x.id==="allowed_pix_at_pickup").ok,true);
 assert.equal(r.passed,true);
});


test("informal 'quais vocês têm' opens drink options only after a beverage offer",async()=>{
 const state=seed();
 const cart={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],phase:"collect",mode:"",method:"",customer:"",address:"",zone:"",awaiting:"upsell",offered:false};
 let calls=0;
 const result=await cartTurnAi(state,cart,"Sim, quais vc tem??",{provider:"nvidia",agent_ops:true,test_mode:true,storeOpen:true,upsell:true,history:[{role:"assistant",text:"Gostaria de acrescentar alguma bebida?"}]},{NVIDIA_API_KEY:"fake",NVIDIA_MODEL:"fake"},async()=>{calls++;throw new Error("provider must not be called")});
 assert.equal(calls,0);
 assert.equal(result.cart.pendingDrink,true);
 assert.match(result.reply,/Coca-Cola/);
});
