import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {cartTurnLegacyForTests as cartTurn,cartTurnAi} from "../supabase/functions/_shared/cart.js";
const s=seed(), cfg={provider:"gemini",fallback:"nvidia",emoji:false,upsell:true,ai_policy:{memory:true}},env={GEMINI_API_KEY:"fake",GEMINI_MODEL:"fake",NVIDIA_API_KEY:"fake",NVIDIA_MODEL:"fake",PF_SYNTHETIC_TEST_DATA:true};
const noFetch=async()=>{throw Error("unexpected fetch")};
const mock=order=>async(url,init)=>{
 const body=JSON.parse(init?.body||"{}");
 const message=[...(body.messages||[])].reverse().find(m=>m.role==="user")?.content||"";
 const evidence=String(message).slice(0,500);
 const actions=[];
 if(Array.isArray(order.items)&&order.items.length)actions.push({name:"cart.add_items",arguments:{items:order.items.map(item=>({...item,size:item.size??null,flavors:item.flavors||[],extras:item.extras||[],note:item.note||"",evidence}))}});
 const fields=Object.fromEntries(["customer","address","zone","mode","method","changeFor"].filter(key=>order[key]!=null).map(key=>[key,order[key]]));
 if(order.address&&!fields.mode)fields.mode="delivery";
 if(fields.zone)actions.push({name:"delivery.get_coverage",arguments:{neighborhood:fields.zone}});
 if(Object.keys(fields).length)actions.push({name:"checkout.set_details",arguments:{fields,evidence}});
 if(actions.length)actions.push({name:"cart.get_summary",arguments:{}});
 const ready=!!fields.customer&&!!fields.method&&(fields.mode==="pickup"||fields.mode==="dine_in"||!!fields.address);
 if(ready)actions.push({name:"checkout.request_confirmation",arguments:{}});
 const decision={intent:actions.length?"order_change":"conversation",reply:"OK",actions,clarification:null,dadosParciais:null};
 return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content:JSON.stringify(decision)}}]})};
};
const run=async(messages,state=s)=>{let cart=null;const out=[];for(const [text,order] of messages){const r=await cartTurn(state,cart,text,cfg,env,order?mock(order):noFetch);assert.equal(!!r.fallback,false,text);cart=r.cart;out.push(r)}return {cart,out}};
const pizza="Quero uma pizza grande metade calabresa metade portuguesa";
const delivery=[[pizza],["Não"],["Entrega"],["Ivan"],["Rua Exemplo"],["123"],["Centro"],["Dinheiro"],["100"]];
test("delivery, short name and address, cash change and idempotence",async()=>{const {cart,out}=await run([...delivery,["Pode confirmar"],["sim"]]);assert.equal(cart.customer,"Ivan");assert.equal(cart.address,"Rua Exemplo, 123");assert.equal(cart.quote.total,6260);assert.equal(cart.phase,"confirmed");assert.match(out[8].reply,/37,40/);assert.match(out[10].reply,/já foi confirmada/)});
test("menu with current size prices and pickup Pix",async()=>{const {cart,out}=await run([["Quais sabores vocês têm?"],["Grande"],["Calabresa"],["Não"],["Retirada"],["Maria"],["Pix"],["na retirada"],["Pode confirmar"]]);assert.match(out[1].reply,/48,00/);assert.equal(cart.quote.total,4800);assert.equal(cart.mode,"pickup");assert.equal(cart.phase,"confirmed");assert.match(out[7].reply,/Pix na retirada/)});
test("multiple fields out of order",async()=>{const {cart}=await run([[pizza],["Adicione uma Coca-Cola 2 litros, cliente fictício, Rua Teste 123 Centro, cartão",{intent:"update",items:[{product:1,qty:1,size:"G",flavors:[1,4],extras:[]},{product:10,qty:1}],customer:"Cliente fictício",address:"Rua Teste 123",zone:"Centro",method:"Cartão"}],["Pode confirmar"]]);assert.equal(cart.quote.total,7660);assert.equal(cart.phase,"confirmed")});
test("quote question invalidates ambiguous yes",async()=>{const {cart,out}=await run([...delivery,["Quanto custa Calabresa?"],["sim"],["sim"]]);assert.equal(out[10].cart.phase,"review");assert.equal(cart.phase,"confirmed")});
test("unknown zone, no silent default fee",async()=>{const {cart,out}=await run([...delivery.slice(0,6),["Bairro Desconhecido"],["Centro"],["Cartão"]]);assert.match(out[6].reply,/Não encontrei/);assert.equal(cart.quote.fee,500)});
test("insufficient change does not quote or confirm",async()=>{const {cart,out}=await run([...delivery.slice(0,8),["20"],["100"]]);assert.match(out[8].reply,/total é/);assert.equal(cart.phase,"review")});
test("cancel then new order",async()=>{const {cart}=await run([[pizza],["Cancelar pedido"],["Quero uma pizza grande de calabresa"]]);assert.equal(cart.items.length,1);assert.deepEqual(cart.items[0].flavors,[1])});
test("address street number is not house number",async()=>{const {cart,out}=await run([[pizza],["Não"],["Entrega"],["Ivan"],["Rua 7"],["123"],["Centro"],["Cartão"]]);assert.match(out[4].reply,/número do imóvel/);assert.equal(cart.address,"Rua 7, 123")});
test("preserve cart after generation failure",async()=>{const first=await cartTurn(s,null,pizza,cfg,env,noFetch);const r=await cartTurn(s,first.cart,"uma bebida qualquer",cfg,env,noFetch);assert.deepEqual(r.cart,first.cart);assert.equal(r.fallback,true)});
test("reject dropped item from provider",async()=>{const first=await cartTurn(s,null,pizza,cfg,env,noFetch);const r=await cartTurn(s,first.cart,"Adicione Coca-Cola 2 litros e quero retirar no balcão",cfg,env,mock({intent:"update",items:[{product:10,qty:1}]}));assert.equal(r.cart.items[0].product,1);assert.match(r.reply,/perder itens/)});
test("Pix only at pickup or delivery; advance request cannot authorize payment",async()=>{const {cart,out}=await run([[pizza],["Não"],["Retirada"],["Ana"],["Pix"],["Antecipado"]]);assert.equal(out[4].cart.phase,"review");assert.match(out[4].reply,/Pix na retirada/);assert.doesNotMatch(out[4].reply,/antecipadamente/);assert.equal(cart.pixTiming,"delivery");assert.equal(cart.phase,"collect");assert.match(out[5].reply,/somente na retirada/)});
test("changed catalog requires fresh review",async()=>{const {cart}=await run(delivery);const changed=structuredClone(s);changed.products[0].prices.G+=200;const r=await cartTurn(changed,cart,"confirmar",cfg,env,noFetch);assert.equal(r.cart.phase,"review");assert.match(r.reply,/valores foram atualizados/);assert.equal(r.cart.quote.total,6360)});
test("conversational provider is NVIDIA-only without cross-provider failover",async()=>{
 const calls=[];
 const nvidiaOnly={...cfg,provider:"nvidia",fallback:"nvidia",fallback_routes:{nvidia:["nvidia"]}};
 const r=await cartTurnAi(s,null,"Quero uma bebida",nvidiaOnly,{NVIDIA_API_KEY:"fake",NVIDIA_MODEL:"fake"},async(url)=>{
  calls.push(url);
  assert.match(url,/integrate\.api\.nvidia/);
  return {ok:true,json:async()=>({choices:[{message:{content:'{"reply":"Qual bebida?","order":null}'}}]})};
 });
 assert.ok(calls.length>=1);
 assert.equal(!!r.fallback,false);
});

test("combined pizza customization and beverage refusal advances to fulfillment",async()=>{const {cart,out}=await run([["Quero uma pizza grande de calabresa"],["Coloca borda de catupiry e tira a cebola. Não quero bebida.",{intent:"update",items:[{product:1,qty:1,size:"G",flavors:[1],extras:[11],note:"sem cebola"}]}],["Retirada"],["Ana"],["Pix"],["na retirada"],["Pode confirmar"]]);assert.match(out[1].reply,/posso entregar.*retirar no balcão/);assert.equal(cart.customer,"Ana");assert.equal(cart.items[0].note,"sem cebola");assert.equal(cart.quote.total,5700);assert.equal(cart.phase,"confirmed")});

test("replay reported dialogue: no invented flavor or drink variant; natural confirmation after JSONB roundtrip",async()=>{
 let cart=null;const dialogue=["novo pedido","Quais os sabores de pizza","Eu quero uma pizza G","Quem falou que eu quero calabresa? Eu quero saber os sabores","Não quero de calabresa","Portuguesa","Quero uma coca-cola","2 litros","Retirada no balcão","Ivan","Dinheiro","pode sim","Pode sim"];
 const reverse=v=>Array.isArray(v)?v.map(reverse):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).reverse().map(k=>[k,reverse(v[k])])):v;
 for(let i=0;i<dialogue.length;i++){const r=await cartTurn(s,cart,dialogue[i],cfg,env,noFetch);assert.equal(!!r.fallback,false,dialogue[i]);cart=reverse(r.cart);if(i===1)assert.match(r.reply,/Calabresa/);if(i>=2&&i<=4){assert.equal(cart.items.length,0);assert.equal(cart.selectedSize,"G")}if(i===6){assert.equal(cart.items.length,1);assert.match(r.reply,/350 ml/);assert.match(r.reply,/2 L/)}if(i===10){assert.equal(cart.quote.total,8120);assert.equal(cart.phase,"review");assert.equal(cart.changeFor,null);assert.doesNotMatch(r.reply,/troco/i)}if(i===11)assert.equal(cart.phase,"confirmed");if(i===12)assert.match(r.reply,/já foi confirmada/)}
});
test("LLM cannot insert an unmentioned pizza flavor",async()=>{const r=await cartTurn(s,null,"Quero pedir uma pizza tamanho G por favor",cfg,env,mock({intent:"update",items:[{product:1,qty:1,size:"G",flavors:[1],extras:[]}]}));assert.equal(r.cart.items.length,0);assert.equal(r.cart.pendingPizza,true);assert.match(r.reply,/Qual sabor você prefere/)});
test("LLM cannot infer unspecified size",async()=>{const r=await cartTurn(s,null,"Quero calabresa",cfg,env,mock({intent:"update",items:[{product:1,qty:1,size:"G",flavors:[1],extras:[]}]}));assert.equal(r.cart.items[0].size,null);assert.match(r.reply,/Qual tamanho/)});

test("replay 22h26: complete menu, mixed medium pizza, Coca 2L, cash pickup without change",async()=>{
 const {cart,out}=await run([["Novo pedido"],["Me diz o cardápio"],["Pizza M calabresa e portuguesa"],["Uma coca-cola"],["2L"],["Retirada"],["Ivan"],["Dinheiro"],["Sim"]]);
 assert.match(out[1].reply,/Calabresa/);assert.match(out[1].reply,/Água mineral/);assert.match(out[1].reply,/R\$/);assert.equal(out[1].cart.items.length,0);
 assert.equal(out[2].cart.items[0].size,"M");assert.deepEqual(out[2].cart.items[0].flavors,[1,4]);assert.match(out[2].reply,/48,00/);
 assert.equal(out[3].cart.items.length,1);assert.match(out[3].reply,/350 ml/);
 assert.equal(out[7].cart.phase,"review");assert.equal(out[7].cart.changeFor,null);assert.doesNotMatch(out[7].reply,/troco/i);assert.doesNotMatch(out[7].reply,/Subtotal:/);
 assert.equal(cart.quote.total,6200);assert.equal(cart.phase,"confirmed");
});
test("delivery cash still asks about change; no change option",async()=>{
 const {cart,out}=await run([...delivery.slice(0,8),["Não precisa"],["Pode sim"]]);assert.match(out[7].reply,/Precisa de troco/);assert.match(out[8].reply,/sem troco/);assert.equal(cart.changeFor,0);assert.equal(cart.phase,"confirmed");assert.equal(cart.quote.total,6260);
});
test("changing delivery to pickup removes previous change and fee; returning to delivery asks again",async()=>{
 const {cart,out}=await run([...delivery,["Retirada"],["Entrega"],["Rua Exemplo 123"],["Centro"],["Dinheiro"],["100"],["Sim"]]);
 assert.equal(out[9].cart.mode,"pickup");assert.equal(out[9].cart.quote.total,5760);assert.equal(out[9].cart.changeFor,null);assert.doesNotMatch(out[9].reply,/troco/i);
 assert.match(out[12].reply,/Como prefere pagar/);assert.match(out[13].reply,/Precisa de troco/);assert.equal(cart.quote.total,6260);assert.equal(cart.phase,"confirmed");
});
test("delivery cash amount must still cover updated total at confirmation",async()=>{
 const {cart}=await run([...delivery.slice(0,8),["63"]]);const changed=structuredClone(s);changed.products[0].prices.G+=200;
 const r=await cartTurn(changed,cart,"confirmar",cfg,env,noFetch);assert.equal(r.cart.phase,"collect");assert.equal(r.cart.changeFor,null);assert.match(r.reply,/troco/);
});

test("22h39 mixed pizza and ambiguous drink: keep both flavors, resolve by price, require size",async()=>{
 const {cart,out}=await run([["Novo pedido"],["Me diz o cardápio"],["Eu quero uma pizza calabresa e quatro queijos e uma coca-cola"],["A de 8 reais"],["G"],["Entrega"],["Ivan"],["Rua Exemplo 174"],["Centro"],["Pix"],["Na entrega"],["Pode confirmar"]]);
 assert.deepEqual(out[2].cart.items[0].flavors,[1,5]);assert.equal(out[2].cart.items[0].size,null);assert.equal(out[2].cart.pendingDrink,true);
 assert.equal(out[3].cart.items.length,2);assert.equal(out[3].cart.items[1].product,6);assert.match(out[3].reply,/Qual tamanho/);assert.equal(out[3].cart.phase,"collect");
 assert.equal(cart.quote.total,7180);assert.equal(cart.phase,"confirmed");
});
test("ambiguous drink cannot discard pizza; out-of-order size then drink",async()=>{
 const {cart,out}=await run([["Quero uma pizza calabresa e quatro queijos e uma coca-cola"],["M"],["350 ml"],["Retirada"],["Ivan"],["Dinheiro"],["Sim"]]);assert.equal(out[1].cart.pendingDrink,true);assert.equal(out[1].cart.items[0].size,"M");assert.equal(cart.quote.total,5700);assert.equal(cart.phase,"confirmed");
});
test("complaint and edit after review invalidate quote and allow adding pizza",async()=>{
 const {cart,out}=await run([["Quero uma pizza grande de calabresa"],["Uma coca-cola"],["350 ml"],["Retirada"],["Ivan"],["Dinheiro"],["Alterar"],["Alterar quero adicionar uma pizza"],["G"],["Portuguesa"],["Sim"]]);
 assert.equal(out[6].cart.quote,null);assert.equal(out[7].cart.pendingPizza,true);assert.equal(out[7].cart.items.length,2);assert.equal(cart.items.length,3);assert.equal(cart.quote.total,12320);assert.equal(cart.phase,"confirmed");
});
test("provider omission of requested pizza blocks checkout",async()=>{
 const r=await cartTurn(s,null,"Quero pedir pizza calabresa e portuguesa com uma Coca-Cola de 350 ml",cfg,env,mock({intent:"update",items:[{product:6,qty:1}]}));assert.equal(r.cart.phase,"collect");assert.equal(r.cart.pendingPizza,true);assert.equal(r.cart.quote,null);assert.match(r.reply,/pizza/);
});

test("Coca-Cola variant accepts price-only, currency and written amounts",async()=>{
 for(const [msg,id] of [["8",6],["8,00",6],["8.00",6],["R$ 8",6],["a de 8",6],["a de oito reais",6],["oito",6],["coca de 8 reais",6],["prefiro a de R$ 8,00",6],["14",10],["14 reais",10],["R$14,00",10],["a de quatorze",10],["2 litros",10],["350 ml",6]]){
  const {cart}=await run([["Uma coca-cola"],[msg]]);assert.equal(cart.items.length,1,msg);assert.equal(cart.items[0].product,id,msg);assert.equal(cart.pendingDrink,false,msg);
 }
});
test("unknown price or same-price options require clarification without selecting",async()=>{
 const a=await run([["Uma coca-cola"],["9"]]);assert.equal(a.cart.items.length,0);assert.equal(a.cart.pendingDrink,true);assert.match(a.out[1].reply,/Não encontrei/);
 const changed=structuredClone(s);changed.products.find(p=>p.id===10).price=800;
 const b=await run([["Uma coca-cola"],["8"]],changed);assert.equal(b.cart.items.length,0);assert.equal(b.cart.pendingDrink,true);assert.match(b.out[1].reply,/mais de uma/);
});
test("price-only beverage reply preserves pending pizza and cannot close incomplete order",async()=>{
 const {cart,out}=await run([["Eu quero uma pizza calabresa e quatro queijos e uma coca-cola"],["8"],["Sim"],["M"]]);
 assert.equal(out[1].cart.items[1].product,6);assert.deepEqual(out[1].cart.items[0].flavors,[1,5]);assert.equal(out[2].cart.phase,"collect");assert.equal(out[2].cart.items[0].size,null);assert.equal(cart.items[0].size,"M");
});

test("Pix on delivery goes directly to review",async()=>{const {cart,out}=await run([...delivery.slice(0,7),["Pix"],["Pode sim"]]);assert.equal(out[7].cart.phase,"review");assert.match(out[7].reply,/Pix na entrega/);assert.doesNotMatch(out[7].reply,/antecipadamente|troco/);assert.equal(cart.phase,"confirmed")});
test("saved customer and address require fresh confirmation",async()=>{const config={...cfg,agent_ops:true,test_mode:false,customerMemory:{customer:"Ana",address:"Rua Fictícia 123",zone:"Centro"}};let c=null;const out=[];for(const text of ["Quero uma pizza grande de calabresa","Não","Entrega","Sim","Pix","Pode sim"]){const r=await cartTurn(s,c,text,config,env,noFetch);c=r.cart;out.push(r)}assert.equal(out[2].cart.awaiting,"savedAddress");assert.equal(out[2].cart.address,"");assert.equal(out[3].cart.address,"Rua Fictícia 123");assert.equal(out[3].cart.customer,"Ana");assert.equal(out[4].cart.phase,"review");assert.equal(c.phase,"confirmed")});
test("saved address rejected; ask new address instead",async()=>{const config={...cfg,agent_ops:true,test_mode:false,customerMemory:{customer:"Ana",address:"Rua Fictícia 123",zone:"Centro"}};let c=null;for(const text of ["Quero uma pizza grande de calabresa","Não","Entrega","Não","Rua Nova 456","Centro","Pix"]){const r=await cartTurn(s,c,text,config,env,noFetch);c=r.cart}assert.equal(c.address,"Rua Nova 456");assert.equal(c.phase,"review");assert.equal(c.pixTiming,"delivery")});
